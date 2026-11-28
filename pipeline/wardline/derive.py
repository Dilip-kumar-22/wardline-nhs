"""Derived analytics. Every value carries its formula and the ids of the observations it was computed from, so
nothing displayed is untraceable. A ratio refuses to mix measures: FAE, FCE and critical-care records are
distinct (MeasureMismatch), and a zero or missing denominator yields `unavailable`, never 0 or infinity.
"""

from __future__ import annotations

import calendar
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Any

from .normalize import OBSERVED, Observation, observation_id

SEASONS = {
    12: "DJF",
    1: "DJF",
    2: "DJF",
    3: "MAM",
    4: "MAM",
    5: "MAM",
    6: "JJA",
    7: "JJA",
    8: "JJA",
    9: "SON",
    10: "SON",
    11: "SON",
}
COMPUTED, UNAVAILABLE = "computed", "unavailable"


class MeasureMismatch(ValueError):
    """A derivation tried to combine two different measures (e.g. FAE over FCE)."""


class NotObservedError(ValueError):
    """A derivation needed a number from a cell that is missing, suppressed or not applicable."""


def _observed(o: Observation) -> float:
    """The number of an observed cell. A cell that is not observed raises; it is never read as zero."""
    if o.status != OBSERVED or o.value is None:
        raise NotObservedError(f"{o.id}: status {o.status} has no value to compute with")
    return float(o.value)


def _computed(d: Derived) -> float:
    """The number of a derived value that was computed. An unavailable one raises; it is never read as zero."""
    if d.status != COMPUTED or d.value is None:
        raise NotObservedError(f"{d.id}: status {d.status} has no value to compute with")
    return float(d.value)


@dataclass(frozen=True)
class Derived:
    id: str
    kind: str
    measure: str
    dimension: str
    categories: tuple[tuple[str, str], ...]
    period_type: str
    period: str
    value: int | float | None
    unit: str
    formula: str
    inputs: tuple[str, ...]
    status: str = COMPUTED
    note: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)

    def to_json(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "kind": self.kind,
            "measure": self.measure,
            "dimension": self.dimension,
            "categories": dict(self.categories),
            "period_type": self.period_type,
            "period": self.period,
            "value": self.value,
            "unit": self.unit,
            "formula": self.formula,
            "inputs": list(self.inputs),
            "status": self.status,
            "note": self.note,
            "extra": self.extra,
        }


class Index:
    def __init__(self, observations: Iterable[Observation]) -> None:
        self.all: tuple[Observation, ...] = tuple(observations)
        self._by_id = {o.id: o for o in self.all}

    def one(
        self,
        table: str,
        measure: str,
        dimension: str,
        period_type: str,
        period: str,
        cats: tuple[tuple[str, str], ...] = (),
        unit: str = "count",
    ) -> Observation:
        key = observation_id(table, measure, unit, dimension, period_type, period, tuple(sorted(cats)))
        try:
            return self._by_id[key]
        except KeyError:
            raise KeyError(f"no observation {key!r}") from None

    def where(
        self,
        *,
        table: str,
        measure: str | None = None,
        dimension: str | None = None,
        period_type: str | None = None,
        unit: str | None = None,
    ) -> list[Observation]:
        return [
            o
            for o in self.all
            if o.table == table
            and (measure is None or o.measure == measure)
            and (dimension is None or o.dimension == dimension)
            and (period_type is None or o.period_type == period_type)
            and (unit is None or o.unit == unit)
        ]


def days_in_month(iso_month: str) -> int:
    year, month = int(iso_month[:4]), int(iso_month[5:7])
    return calendar.monthrange(year, month)[1]  # leap-aware


def _next_month(iso: str) -> str:
    y, m = int(iso[:4]), int(iso[5:7])
    return f"{y + (m == 12):04d}-{m % 12 + 1:02d}"


def _did(
    kind: str, measure: str, dimension: str, period_type: str, period: str, cats: tuple[tuple[str, str], ...]
) -> str:
    cat = "|".join(f"{k}={v}" for k, v in sorted(cats))
    return f"D|{kind}|{measure}|{dimension}|{period_type}:{period}" + (f"|{cat}" if cat else "")


def _ratio(
    kind: str,
    num: Observation,
    den: Observation,
    *,
    dimension: str,
    cats: tuple[tuple[str, str], ...],
    denominator_label: str,
    period_type: str,
    period: str,
) -> Derived:
    if num.measure != den.measure:
        raise MeasureMismatch(f"{kind}: numerator {num.measure} over denominator {den.measure}")
    value: float | None = None
    if num.status == OBSERVED and den.status == OBSERVED and num.value is not None and den.value:
        value = num.value / den.value
    return Derived(
        id=_did(kind, num.measure, dimension, period_type, period, cats),
        kind=kind,
        measure=num.measure,
        dimension=dimension,
        categories=tuple(sorted(cats)),
        period_type=period_type,
        period=period,
        value=value,
        unit="proportion",
        formula="numerator / denominator",
        inputs=(num.id, den.id),
        status=COMPUTED if value is not None else UNAVAILABLE,
        note=None if value is not None else "numerator or denominator not observed, or denominator is zero",
        extra={"denominator_label": denominator_label, "denominator_measure": den.measure},
    )


def _difference(
    kind: str,
    measure: str,
    a: Observation,
    subtract: list[Observation],
    *,
    dimension: str,
    cats: tuple[tuple[str, str], ...],
    period_type: str,
    period: str,
    formula: str,
    note: str,
) -> Derived:
    parts = [a, *subtract]
    value: int | None = None
    if all(o.status == OBSERVED and o.value is not None for o in parts) and a.value is not None:
        value = int(a.value - sum(o.value for o in subtract if o.value is not None))
    return Derived(
        id=_did(kind, measure, dimension, period_type, period, cats),
        kind=kind,
        measure=measure,
        dimension=dimension,
        categories=tuple(sorted(cats)),
        period_type=period_type,
        period=period,
        value=value,
        unit="count",
        formula=formula,
        inputs=tuple(o.id for o in parts),
        status=COMPUTED if value is not None else UNAVAILABLE,
        note=note,
    )


def derive_all(observations: Iterable[Observation], fiscal_year: str) -> list[Derived]:
    ix = Index(observations)
    out: list[Derived] = []
    fy = fiscal_year

    # ---- monthly (ST3): daily rates, ranks, month-over-month, seasons -----------------------------------------
    monthly = [o for o in ix.where(table="ST3", period_type="month") if o.status == OBSERVED]
    for o in monthly:
        days = days_in_month(o.period)
        out.append(
            Derived(
                _did("daily_rate", o.measure, o.dimension, "month", o.period, o.categories),
                "daily_rate",
                o.measure,
                o.dimension,
                o.categories,
                "month",
                o.period,
                _observed(o) / days,
                "per_day",
                "count / calendar days in the month (leap-aware)",
                (o.id,),
                extra={"days": days, "count": o.value},
            )
        )
    totals = sorted((o for o in monthly if o.dimension == "total"), key=lambda o: o.period)
    rate_of = {d.period: d for d in out if d.kind == "daily_rate" and d.dimension == "total"}
    for basis in ("count", "per_day"):

        def metric(o: Observation, basis: str = basis) -> float:
            return _observed(o) if basis == "count" else _computed(rate_of[o.period])

        ranked = sorted(
            totals, key=lambda o: (-metric(o, basis), o.period)
        )  # ties: earliest month ranks higher
        for rank, o in enumerate(ranked, 1):
            out.append(
                Derived(
                    _did("rank", o.measure, "total", "month", o.period, (("basis", basis),)),
                    "rank",
                    o.measure,
                    "total",
                    (("basis", basis),),
                    "month",
                    o.period,
                    rank,
                    "rank",
                    "rank by value descending (1 = highest); ties broken by earliest month",
                    (o.id,) if basis == "count" else (o.id, rate_of[o.period].id),
                    extra={"of": len(ranked), "is_peak": rank == 1, "is_trough": rank == len(ranked)},
                )
            )
    for prev, cur in zip(totals, totals[1:], strict=False):
        if _next_month(prev.period) != cur.period or not prev.value:
            continue  # gaps and zero denominators give 'unavailable' by omission, never zero
        for basis in ("count", "per_day"):
            a = _observed(prev) if basis == "count" else _computed(rate_of[prev.period])
            b = _observed(cur) if basis == "count" else _computed(rate_of[cur.period])
            out.append(
                Derived(
                    _did("mom_change_pct", cur.measure, "total", "month", cur.period, (("basis", basis),)),
                    "mom_change_pct",
                    cur.measure,
                    "total",
                    (("basis", basis),),
                    "month",
                    cur.period,
                    (b - a) / a * 100.0,
                    "percent",
                    "(this month - previous month) / previous month * 100, adjacent months only",
                    (prev.id, cur.id),
                )
            )
    groups: dict[tuple[str, str], list[Observation]] = {}
    for o in totals:
        year, month = int(o.period[:4]), int(o.period[5:7])
        season = SEASONS[month]
        label = (
            (f"{year}-{(year + 1) % 100:02d}" if month == 12 else f"{year - 1}-{year % 100:02d}")
            if season == "DJF"
            else str(year)
        )
        groups.setdefault((season, label), []).append(
            o
        )  # December belongs to the FOLLOWING winter (docs/04-ANALYTICS-ML.md)
    for (season, label), members in sorted(groups.items(), key=lambda kv: kv[1][0].period):
        days = sum(days_in_month(m.period) for m in members)
        count = sum(int(_observed(m)) for m in members)
        complete = len(members) == 3
        out.append(
            Derived(
                _did(
                    "season_daily_rate",
                    "FAE",
                    "total",
                    "fiscal_year",
                    fy,
                    (("season", season), ("season_year", label)),
                ),
                "season_daily_rate",
                "FAE",
                "total",
                tuple(sorted((("season", season), ("season_year", label)))),
                "fiscal_year",
                fy,
                count / days,
                "per_day",
                "sum of monthly counts / sum of calendar days in the months present",
                tuple(m.id for m in members),
                note=None
                if complete
                else f"incomplete season: {len(members)} of 3 months present in the data",
                extra={
                    "months": [m.period for m in members],
                    "complete": complete,
                    "count": count,
                    "days": days,
                },
            )
        )

    # mean per-day rate over the months actually present: the reference line for the per-day view
    if totals:
        total_days = sum(days_in_month(o.period) for o in totals)
        total_count = sum(int(_observed(o)) for o in totals)
        scope = (("scope", "monthly_data"),)
        out.append(
            Derived(
                _did("period_daily_rate", "FAE", "total", "fiscal_year", fy, scope),
                "period_daily_rate",
                "FAE",
                "total",
                scope,
                "fiscal_year",
                fy,
                total_count / total_days,
                "per_day",
                "sum of monthly counts / sum of calendar days over the months present",
                tuple(o.id for o in totals),
                extra={"months": len(totals), "count": total_count, "days": total_days},
            )
        )
    # ---- annual change (ST1, ST6) -------------------------------------------------------------------------------
    annual_series = [
        ("ST1", "FCE", "total", ()),
        ("ST1", "FAE", "total", ()),
        ("ST1", "FAE", "admission_method", (("admission_method", "elective"),)),
        ("ST1", "FAE", "admission_method", (("admission_method", "emergency"),)),
        ("ST6", "CC_RECORDS", "total", ()),
    ]
    for table, measure, dim, cats in annual_series:
        series = sorted(
            (
                o
                for o in ix.where(table=table, measure=measure, dimension=dim, period_type="fiscal_year")
                if o.categories == cats
            ),
            key=lambda o: o.period,
        )
        for prev, cur in zip(series, series[1:], strict=False):
            if prev.status != OBSERVED or cur.status != OBSERVED or not prev.value or cur.value is None:
                continue
            out.append(
                Derived(
                    _did("yoy_change_abs", measure, dim, "fiscal_year", cur.period, cats),
                    "yoy_change_abs",
                    measure,
                    dim,
                    cats,
                    "fiscal_year",
                    cur.period,
                    cur.value - prev.value,
                    "count",
                    "this FY - previous FY",
                    (prev.id, cur.id),
                )
            )
            out.append(
                Derived(
                    _did("yoy_change_pct", measure, dim, "fiscal_year", cur.period, cats),
                    "yoy_change_pct",
                    measure,
                    dim,
                    cats,
                    "fiscal_year",
                    cur.period,
                    (cur.value - prev.value) / prev.value * 100.0,
                    "percent",
                    "(this FY - previous FY) / previous FY * 100",
                    (prev.id, cur.id),
                )
            )
    # ---- annual admission-method residual and shares (ST1): ST1 publishes only Elective and Emergency ------------------
    years = sorted(
        {o.period for o in ix.where(table="ST1", measure="FAE", dimension="total", period_type="fiscal_year")}
    )
    for y in years:
        fae = ix.one("ST1", "FAE", "total", "fiscal_year", y)
        ele = ix.one("ST1", "FAE", "admission_method", "fiscal_year", y, (("admission_method", "elective"),))
        emg = ix.one("ST1", "FAE", "admission_method", "fiscal_year", y, (("admission_method", "emergency"),))
        out.append(
            _difference(
                "residual_other",
                "FAE",
                fae,
                [ele, emg],
                dimension="admission_method",
                cats=(("admission_method", "other_residual"),),
                period_type="fiscal_year",
                period=y,
                formula="FAE - Elective - Emergency",
                note="Derived residual: ST1 does not publish an 'Other' column. Not a published category.",
            )
        )
        for name, o in (("elective", ele), ("emergency", emg)):
            out.append(
                _ratio(
                    "share",
                    o,
                    fae,
                    dimension="admission_method",
                    cats=(("admission_method", name), ("basis", "annual")),
                    denominator_label="FAE (published total)",
                    period_type="fiscal_year",
                    period=y,
                )
            )

    # ---- monthly method shares (ST3) ------------------------------------------------------------------------------------
    for tot in totals:
        for name in ("elective", "emergency", "other"):
            part = ix.one(
                "ST3", "FAE", "admission_method", "month", tot.period, (("admission_method", name),)
            )
            out.append(
                _ratio(
                    "share",
                    part,
                    tot,
                    dimension="admission_method",
                    cats=(("admission_method", name), ("basis", "monthly")),
                    denominator_label="FAE in the month (published)",
                    period_type="month",
                    period=tot.period,
                )
            )

    # ---- patient class (ST5) as a share of the published FCE total (ST1) -----------------------------------------------
    for y in sorted({o.period for o in ix.where(table="ST5", period_type="fiscal_year", unit="count")}):
        fce = ix.one("ST1", "FCE", "total", "fiscal_year", y)
        for name in ("ordinary", "day_case"):
            out.append(
                _ratio(
                    "share",
                    ix.one("ST5", "FCE", "patient_class", "fiscal_year", y, (("patient_class", name),)),
                    fce,
                    dimension="patient_class",
                    cats=(("patient_class", name),),
                    denominator_label="FCE (published total, ST1)",
                    period_type="fiscal_year",
                    period=y,
                )
            )

    # ---- age and sex (ST2 FCE, ST7 critical care): shares of the TABLE total, plus the explicit gap to the headline -----
    for table, measure, headline_table, headline_dim in (
        ("ST2", "FCE", "ST1", "total"),
        ("ST7", "CC_RECORDS", "ST6", "total"),
    ):
        total = ix.one(
            table, measure, "age_by_sex", "fiscal_year", fy, (("age_band", "total"), ("sex", "total"))
        )
        headline = ix.one(headline_table, measure, headline_dim, "fiscal_year", fy)
        bands = sorted(
            {
                dict(o.categories)["age_band"]
                for o in ix.where(table=table, measure=measure, dimension="age_by_sex")
                if dict(o.categories)["age_band"] != "total"
            }
        )
        for band in bands:
            o = ix.one(
                table, measure, "age_by_sex", "fiscal_year", fy, (("age_band", band), ("sex", "total"))
            )
            out.append(
                _ratio(
                    "share",
                    o,
                    total,
                    dimension="age_by_sex",
                    cats=(("age_band", band), ("sex", "total"), ("basis", "table_total")),
                    denominator_label=f"{measure} in this table (published Total row)",
                    period_type="fiscal_year",
                    period=fy,
                )
            )
        for sex in ("male", "female"):
            o = ix.one(table, measure, "age_by_sex", "fiscal_year", fy, (("age_band", "total"), ("sex", sex)))
            out.append(
                _ratio(
                    "share",
                    o,
                    total,
                    dimension="age_by_sex",
                    cats=(("age_band", "total"), ("sex", sex), ("basis", "table_total")),
                    denominator_label=f"{measure} in this table (Male + Female)",
                    period_type="fiscal_year",
                    period=fy,
                )
            )
            out.append(
                _ratio(
                    "share",
                    o,
                    headline,
                    dimension="age_by_sex",
                    cats=(("age_band", "total"), ("sex", sex), ("basis", "headline")),
                    denominator_label=f"{measure} headline total ({headline_table})",
                    period_type="fiscal_year",
                    period=fy,
                )
            )
        out.append(
            _difference(
                "not_in_table",
                measure,
                headline,
                [total],
                dimension="age_by_sex",
                cats=(("table", table),),
                period_type="fiscal_year",
                period=fy,
                formula=f"{measure} headline ({headline_table}) - {measure} table Total ({table})",
                note="Episodes in the headline total but in neither the Male nor the Female column. The cause is not stated by the source.",
            )
        )

    # ---- ethnicity and IMD (ST4): shares of the FAE headline, and the IMD episodes not allocated to a decile ----------
    fae_fy = ix.one("ST1", "FAE", "total", "fiscal_year", fy)
    for o in ix.where(table="ST4", measure="FAE", dimension="ethnicity", unit="count"):
        cat = dict(o.categories)["ethnicity"]
        out.append(
            _ratio(
                "share",
                o,
                fae_fy,
                dimension="ethnicity",
                cats=(("ethnicity", cat),),
                denominator_label="FAE (published total, ST1)",
                period_type="fiscal_year",
                period=fy,
            )
        )
    deciles = ix.where(table="ST4", measure="FAE", dimension="imd_decile", unit="count")
    for o in deciles:
        cat = dict(o.categories)["imd_decile"]
        out.append(
            _ratio(
                "share",
                o,
                fae_fy,
                dimension="imd_decile",
                cats=(("imd_decile", cat),),
                denominator_label="FAE (published total, ST1)",
                period_type="fiscal_year",
                period=fy,
            )
        )
    out.append(
        _difference(
            "not_allocated",
            "FAE",
            fae_fy,
            deciles,
            dimension="imd_decile",
            cats=(("table", "ST4"),),
            period_type="fiscal_year",
            period=fy,
            formula="FAE headline (ST1) - sum of the ten IMD deciles (ST4)",
            note="Episodes not allocated to any IMD decile in the table; the source does not say why.",
        )
    )
    return sorted(out, key=lambda d: d.id)
