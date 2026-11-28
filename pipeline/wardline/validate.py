"""Validation and reconciliation over the NORMALISED data (not raw cells).

ASSERT-type checks can fail. The four known source gaps are asserted against a contract tied to the source's
SHA-256 (contracts/documented-gaps.json): each must still exist and be exactly the documented size, so a changed
file or a new release is caught rather than silently inheriting the documentation. Informational values are not
counted. `unexpected_failures` fails the build closed.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .derive import Derived, Index
from .ingest import WorkbookIdentity
from .normalize import OBSERVED, Extraction, Observation
from .schema import MEASURES

PASS, FAIL, DOCUMENTED_GAP = "pass", "fail", "documented_gap"
MONTHS_REQUIRED = 12


@dataclass(frozen=True)
class Assertion:
    id: str
    description: str
    status: str
    detail: str
    inputs: tuple[str, ...] = ()

    def to_json(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "description": self.description,
            "status": self.status,
            "detail": self.detail,
            "inputs": list(self.inputs),
        }


@dataclass(frozen=True)
class ValidationReport:
    assertions: tuple[Assertion, ...]

    @property
    def unexpected_failures(self) -> list[Assertion]:
        return [a for a in self.assertions if a.status == FAIL]

    def summary(self) -> dict[str, Any]:
        return {
            "assertions": len(self.assertions),
            "hold": sum(a.status == PASS for a in self.assertions),
            "documented_source_gaps": sum(a.status == DOCUMENTED_GAP for a in self.assertions),
            "unexpected_failures": [a.id for a in self.unexpected_failures],
        }

    def to_json(self) -> dict[str, Any]:
        return {"summary": self.summary(), "assertions": [a.to_json() for a in self.assertions]}


class NotObserved(ValueError):
    """A reconciliation needed a cell that is missing, suppressed or not applicable."""


def _val(o: Observation) -> int | float:
    if o.status != OBSERVED or o.value is None:
        raise NotObserved(f"{o.id} is {o.status}, not an observed number")
    return o.value


def validate(
    extraction: Extraction, derived: list[Derived], identity: WorkbookIdentity, gaps_path: Path
) -> ValidationReport:
    """Run every assertion. A cell that cannot be reconciled because it is not observed FAILS the build closed
    with a recorded assertion; it is never summed as zero and never crashes with a raw traceback."""
    out: list[Assertion] = []
    try:
        _validate_into(out, extraction, derived, identity, gaps_path)
    except NotObserved as exc:
        out.append(
            Assertion(
                "R00",
                "every cell needed for reconciliation is an observed number (a missing or suppressed cell is never summed as zero)",
                FAIL,
                str(exc),
            )
        )
    return ValidationReport(tuple(out))


def _validate_into(
    out: list[Assertion],
    extraction: Extraction,
    derived: list[Derived],
    identity: WorkbookIdentity,
    gaps_path: Path,
) -> None:
    fy = extraction.fiscal_year
    ix = Index(extraction.observations)

    def check(aid: str, description: str, ok: bool, detail: str, inputs: tuple[str, ...] = ()) -> None:
        out.append(Assertion(aid, description, PASS if ok else FAIL, detail, inputs))

    # ---- structure ---------------------------------------------------------------------------------------------------
    ids = [o.id for o in extraction.observations]
    check(
        "S01",
        "observation ids are unique (no duplicate keys)",
        len(ids) == len(set(ids)),
        f"{len(ids)} observations, {len(set(ids))} unique",
    )
    bad_status = [o.id for o in extraction.observations if (o.status == OBSERVED) != (o.value is not None)]
    check(
        "S02",
        "a value is present if and only if the status is observed (null is never zero)",
        not bad_status,
        f"offenders: {bad_status[:3] or 'none'}",
    )
    negatives = [o.id for o in extraction.observations if o.value is not None and o.value < 0]
    check("S03", "no negative values", not negatives, f"offenders: {negatives[:3] or 'none'}")
    check(
        "S04",
        "every measure is a known, distinct measure",
        {o.measure for o in extraction.observations} <= set(MEASURES),
        str(sorted({o.measure for o in extraction.observations})),
    )
    months = sorted({o.period for o in extraction.observations if o.period_type == "month"})
    start = int(fy[:4])
    expected_months = [f"{start}-{m:02d}" for m in range(4, 13)] + [
        f"{start + 1}-{m:02d}" for m in range(1, 4)
    ]
    check(
        "S05",
        f"monthly coverage is exactly the {MONTHS_REQUIRED} contiguous months of the fiscal year (no gaps)",
        months == expected_months,
        f"{months[:1]}..{months[-1:]} ({len(months)})",
    )
    for table in ("ST1", "ST5", "ST6"):
        yrs = sorted(
            {o.period for o in extraction.observations if o.table == table and o.period_type == "fiscal_year"}
        )
        starts = [int(y[:4]) for y in yrs]
        check(
            f"S06-{table}",
            f"{table} fiscal years are contiguous",
            starts == list(range(starts[0], starts[0] + len(starts))) and yrs[-1] == fy,
            f"{yrs[0]}..{yrs[-1]} ({len(yrs)})",
        )

    # ---- reconciliation of published totals ------------------------------------------------------------------------------
    def total(
        table: str,
        measure: str,
        dim: str,
        ptype: str,
        period: str,
        cats: tuple[tuple[str, str], ...] = (),
        unit: str = "count",
    ) -> Observation:
        return ix.one(table, measure, dim, ptype, period, cats, unit)

    cols = {
        "total": (),
        "elective": (("admission_method", "elective"),),
        "emergency": (("admission_method", "emergency"),),
        "other": (("admission_method", "other"),),
    }
    st3_dim = {
        "total": "total",
        "elective": "admission_method",
        "emergency": "admission_method",
        "other": "admission_method",
    }
    for name, cats in cols.items():
        published_obs = total("ST3", "FAE", st3_dim[name], "fiscal_year", fy, cats)
        parts = [total("ST3", "FAE", st3_dim[name], "month", m, cats) for m in expected_months]
        month_sum = sum(int(_val(p)) for p in parts)
        check(
            f"R01-{name}",
            f"ST3: the 12 monthly {name} values sum to the published Total row",
            month_sum == _val(published_obs),
            f"sum {month_sum}; published {_val(published_obs)}",
            (published_obs.id,),
        )
    bad = [
        m
        for m in expected_months
        if sum(
            int(_val(total("ST3", "FAE", "admission_method", "month", m, (("admission_method", k),))))
            for k in ("elective", "emergency", "other")
        )
        != _val(total("ST3", "FAE", "total", "month", m))
    ]
    check(
        "R02",
        "ST3: Elective + Emergency + Other equals FAEs in every month",
        not bad,
        f"mismatching months: {bad or 'none'}",
    )
    st1_fae = total("ST1", "FAE", "total", "fiscal_year", fy)
    st1_ele = total("ST1", "FAE", "admission_method", "fiscal_year", fy, cols["elective"])
    st1_emg = total("ST1", "FAE", "admission_method", "fiscal_year", fy, cols["emergency"])
    check(
        "R03",
        "ST3 published totals (FAE, Elective, Emergency) equal ST1's figures for the same year",
        (
            _val(total("ST3", "FAE", "total", "fiscal_year", fy)),
            _val(total("ST3", "FAE", "admission_method", "fiscal_year", fy, cols["elective"])),
            _val(total("ST3", "FAE", "admission_method", "fiscal_year", fy, cols["emergency"])),
        )
        == (_val(st1_fae), _val(st1_ele), _val(st1_emg)),
        f"ST1 FAE {_val(st1_fae)}, Elective {_val(st1_ele)}, Emergency {_val(st1_emg)}",
    )
    check(
        "R04",
        "ST3 'Other' total equals FAE - Elective - Emergency (so 'Other' reconciles as the remainder)",
        _val(total("ST3", "FAE", "admission_method", "fiscal_year", fy, cols["other"]))
        == _val(st1_fae) - _val(st1_ele) - _val(st1_emg),
        "asserted on published values",
    )
    for table, measure, label in (
        ("ST2", "FCE", "FCE age x sex"),
        ("ST7", "CC_RECORDS", "critical-care age x sex"),
    ):
        rows = [
            o
            for o in extraction.observations
            if o.table == table
            and dict(o.categories)["age_band"] != "total"
            and dict(o.categories)["sex"] == "total"
        ]
        bands = [dict(o.categories)["age_band"] for o in rows]
        wrong = [
            b
            for b in bands
            if _val(
                total(table, measure, "age_by_sex", "fiscal_year", fy, (("age_band", b), ("sex", "male")))
            )
            + _val(
                total(table, measure, "age_by_sex", "fiscal_year", fy, (("age_band", b), ("sex", "female")))
            )
            != _val(
                total(table, measure, "age_by_sex", "fiscal_year", fy, (("age_band", b), ("sex", "total")))
            )
        ]
        check(
            f"R05-{table}-row",
            f"{label}: Male + Female equals Total in every age row",
            not wrong,
            f"{len(bands)} rows; offenders: {wrong or 'none'}",
        )
        for sex in ("male", "female", "total"):
            age_sum = sum(
                int(
                    _val(
                        total(
                            table, measure, "age_by_sex", "fiscal_year", fy, (("age_band", b), ("sex", sex))
                        )
                    )
                )
                for b in bands
            )
            published_total = _val(
                total(table, measure, "age_by_sex", "fiscal_year", fy, (("age_band", "total"), ("sex", sex)))
            )
            check(
                f"R05-{table}-{sex}",
                f"{label}: the age rows sum to the published Total row ({sex})",
                age_sum == published_total,
                f"sum {age_sum}; published {published_total}",
            )
    eth = sum(int(_val(o)) for o in ix.where(table="ST4", measure="FAE", dimension="ethnicity", unit="count"))
    check(
        "R06",
        "ST4: the ethnicity rows (including Unknown) sum to ST1's FAE",
        eth == _val(st1_fae),
        f"sum {eth}; ST1 {_val(st1_fae)}",
    )
    imd_bad = []
    for decile in range(1, 11):
        dcat = (("imd_decile", str(decile)),)
        parts = [
            total("ST4", "FAE", "imd_decile_by_method", "fiscal_year", fy, (*dcat, ("admission_method", k)))
            for k in ("emergency", "elective", "other")
        ]
        if sum(int(_val(p)) for p in parts) != _val(
            total("ST4", "FAE", "imd_decile", "fiscal_year", fy, dcat)
        ):
            imd_bad.append(decile)
    check(
        "R07",
        "ST4: Emergency + Elective + Other equals FAEs in every IMD decile",
        not imd_bad,
        f"offending deciles: {imd_bad or 'none'}",
    )
    st5_years = sorted({o.period for o in ix.where(table="ST5", unit="count")})
    bad5 = [
        y
        for y in st5_years
        if _val(total("ST5", "FCE", "patient_class", "fiscal_year", y, (("patient_class", "ordinary"),)))
        + _val(total("ST5", "FCE", "patient_class", "fiscal_year", y, (("patient_class", "day_case"),)))
        != _val(total("ST1", "FCE", "total", "fiscal_year", y))
    ]
    check(
        "R08",
        "ST5: Ordinary + Day case equals ST1's FCE in every year",
        not bad5,
        f"offending years: {bad5 or 'none'}",
    )
    off = []
    for y in st5_years:
        for name in ("ordinary", "day_case"):
            published_share = _val(
                total(
                    "ST5", "FCE", "patient_class", "fiscal_year", y, (("patient_class", name),), "proportion"
                )
            )
            computed = _val(
                total("ST5", "FCE", "patient_class", "fiscal_year", y, (("patient_class", name),))
            ) / _val(total("ST1", "FCE", "total", "fiscal_year", y))
            tolerance = (
                5e-4 if round(float(published_share), 3) == published_share else 1e-9
            )  # one source year stores 3-dp shares
            if abs(published_share - computed) > tolerance:
                off.append(f"{y}/{name}")
    check(
        "R09",
        "ST5: the published shares match the shares recomputed from counts (3-dp tolerance only for the year the source rounds)",
        not off,
        f"offenders: {off or 'none'}",
    )
    cc = _val(total("ST6", "CC_RECORDS", "total", "fiscal_year", fy))
    for kind in ("weekday_start", "weekday_discharge"):
        days = [
            o
            for o in ix.where(table="ST8", measure="CC_RECORDS", dimension=kind)
            if dict(o.categories)["weekday"] != "total"
        ]
        check(
            f"R10-{kind}",
            f"ST8: the seven {kind.split('_')[1]}-day counts sum to the published total and to ST6",
            sum(int(_val(o)) for o in days)
            == cc
            == _val(total("ST8", "CC_RECORDS", kind, "fiscal_year", fy, (("weekday", "total"),))),
            f"sum {sum(int(_val(o)) for o in days)}; ST6 {cc}",
        )
    rate_bad = []
    for dim in ("ethnicity", "imd_decile"):
        for o in ix.where(table="ST4", measure="FAE", dimension=dim, unit="per_100k"):
            if o.status != OBSERVED:
                continue
            cats = o.categories
            fae, pop = (
                total("ST4", "FAE", dim, "fiscal_year", fy, cats),
                total("ST4", "ONS_POPULATION", dim, "fiscal_year", fy, cats, "population"),
            )
            if abs(_val(fae) / _val(pop) * 100_000 - _val(o)) > 1e-12 * max(1.0, float(_val(o))):
                rate_bad.append(o.id)
    check(
        "R11",
        "ST4: each published admissions-per-100k rate equals FAEs / ONS population x 100,000",
        not rate_bad,
        f"offenders: {rate_bad or 'none'}",
    )
    na = [o.id for o in ix.where(table="ST4", dimension="ethnicity") if o.status == "not_applicable"]
    check(
        "R12",
        "ST4: the source's '-' markers are not_applicable (null), never zero",
        all(
            ix.one(
                "ST4",
                "ONS_POPULATION",
                "ethnicity",
                "fiscal_year",
                fy,
                (("ethnicity", "unknown"),),
                "population",
            ).value
            is None
            for _ in [0]
        )
        and len(na) == 2,
        f"{len(na)} not_applicable cells (Unknown ethnicity: population and rate)",
    )

    # ---- derived values --------------------------------------------------------------------------------------------------------
    rates = [d for d in derived if d.kind == "daily_rate"]
    check(
        "D01",
        "daily rate x calendar days reproduces the monthly count exactly",
        all(abs((d.value or 0) * d.extra["days"] - d.extra["count"]) < 1e-6 for d in rates),
        f"{len(rates)} daily rates",
    )
    for basis in ("count", "per_day"):
        ranks = sorted(
            int(d.value or 0) for d in derived if d.kind == "rank" and dict(d.categories)["basis"] == basis
        )
        check(
            f"D02-{basis}",
            f"monthly ranks by {basis} are a permutation of 1..12",
            ranks == list(range(1, MONTHS_REQUIRED + 1)),
            str(ranks),
        )
    seasons = [d for d in derived if d.kind == "season_daily_rate"]
    check(
        "D03",
        "season groups partition the year: their counts sum to the fiscal-year FAE and every month is used once",
        sum(d.extra["count"] for d in seasons) == _val(st1_fae)
        and sum(len(d.extra["months"]) for d in seasons) == MONTHS_REQUIRED,
        f"{len(seasons)} groups",
    )
    mixed = [d.id for d in derived if d.extra.get("denominator_measure") not in (None, d.measure)]
    check(
        "D04",
        "no ratio mixes measures (FAE, FCE and critical-care records are never combined)",
        not mixed,
        f"offenders: {mixed or 'none'}",
    )

    # ---- documented source gaps (contract tied to the source hash) ----------------------------------------------------------
    contract = json.loads(gaps_path.read_text(encoding="utf-8"))
    applies = contract["applies_to"]
    if applies["sha256"].upper() != identity.sha256.upper() or applies["source_id"] != identity.source_id:
        check(
            "G00",
            "the documented-gaps contract applies to this exact source file",
            False,
            f"contract is for {applies['sha256']}, source is {identity.sha256}: review the gaps before trusting this release",
        )
    else:
        for gap in contract["gaps"]:
            spec = gap["derived"]
            match = [
                d
                for d in derived
                if d.kind == spec["kind"]
                and d.period == spec["period"]
                and dict(d.categories) == spec["categories"]
            ]
            if len(match) != 1 or match[0].value is None:
                check(gap["id"], gap["relationship"], False, "the derived gap value is missing")
                continue
            observed = int(match[0].value)
            if observed == gap["expected_gap"] and observed > 0:
                out.append(
                    Assertion(
                        gap["id"],
                        f"documented source gap: {gap['relationship']}",
                        DOCUMENTED_GAP,
                        f"gap {observed:,} {gap['measure']} (documented {gap['expected_gap']:,}); cause: "
                        + (
                            "not stated by the source"
                            if gap["cause_status"] == "inference"
                            else gap["cause_status"]
                        ),
                        match[0].inputs,
                    )
                )
            else:
                check(
                    gap["id"],
                    f"documented source gap: {gap['relationship']}",
                    False,
                    f"observed gap {observed:,}, documented {gap['expected_gap']:,}: the source changed or the documentation is wrong",
                )
