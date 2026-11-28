from __future__ import annotations

import pytest

from wardline.derive import (
    Derived,
    MeasureMismatch,
    NotObservedError,
    _computed,
    _observed,
    _ratio,
    days_in_month,
    derive_all,
)
from wardline.normalize import Extraction, Observation, extract

from .conftest import FY, fresh_workbook, needs_workbook


def obs(measure: str, value: int | None, status: str = "observed") -> Observation:
    return Observation(
        id=f"T|{measure}|{value}",
        table="T",
        measure=measure,
        dimension="total",
        categories=(),
        period_type="fiscal_year",
        period=FY,
        value=value,
        status=status,
        unit="count",
        row_kind="category",
        definition=measure,
        sheet="S",
        cell="A1",
        row_label="r",
        col_label="c",
    )


def by_key(derived: list[Derived], kind: str, **cats: str) -> list[Derived]:
    return [
        d for d in derived if d.kind == kind and all(dict(d.categories).get(k) == v for k, v in cats.items())
    ]


def one(derived: list[Derived], kind: str, period: str, measure: str | None = None, **cats: str) -> Derived:
    hits = [d for d in by_key(derived, kind, **cats) if d.period == period and measure in (None, d.measure)]
    assert len(hits) == 1, (kind, period, cats, len(hits))
    return hits[0]


# ---- calendar-day normalisation -------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("month", "days"),
    [("2025-02", 28), ("2024-02", 29), ("2000-02", 29), ("2100-02", 28), ("2025-04", 30), ("2025-12", 31)],
)
def test_days_in_month_is_leap_aware(month: str, days: int) -> None:
    assert days_in_month(month) == days


@needs_workbook
def test_daily_rate_is_count_over_calendar_days(derived: list[Derived]) -> None:
    oct_ = next(
        d for d in derived if d.kind == "daily_rate" and d.dimension == "total" and d.period == "2025-10"
    )
    feb = next(
        d for d in derived if d.kind == "daily_rate" and d.dimension == "total" and d.period == "2026-02"
    )
    assert oct_.value == pytest.approx(1_620_726 / 31, rel=1e-12)
    assert feb.value == pytest.approx(1_441_869 / 28, rel=1e-12)
    assert feb.extra == {"days": 28, "count": 1_441_869}
    assert oct_.formula.startswith("count / calendar days")


@needs_workbook
def test_february_is_lowest_by_count_but_not_by_daily_rate(derived: list[Derived]) -> None:
    """The verified finding: month length, not demand, explains February's low total."""
    count_rank = {d.period: int(d.value or 0) for d in by_key(derived, "rank", basis="count")}
    rate_rank = {d.period: int(d.value or 0) for d in by_key(derived, "rank", basis="per_day")}
    assert count_rank["2026-02"] == 12  # trough by count
    assert rate_rank["2026-02"] != 12 and rate_rank["2026-02"] < 12  # not the trough per day
    assert rate_rank["2025-08"] == 12  # August is the per-day trough
    assert count_rank["2025-10"] == 1 and rate_rank["2025-10"] == 1  # October leads on both
    assert sorted(count_rank.values()) == list(range(1, 13))


@needs_workbook
def test_season_groups_assign_december_to_the_following_winter(derived: list[Derived]) -> None:
    groups = {
        (dict(d.categories)["season"], dict(d.categories)["season_year"]): d
        for d in by_key(derived, "season_daily_rate")
    }
    assert set(groups) == {
        ("MAM", "2025"),
        ("JJA", "2025"),
        ("SON", "2025"),
        ("DJF", "2025-26"),
        ("MAM", "2026"),
    }
    complete = {k: g.extra["complete"] for k, g in groups.items()}
    assert complete == {
        ("JJA", "2025"): True,
        ("SON", "2025"): True,
        ("DJF", "2025-26"): True,
        ("MAM", "2025"): False,
        ("MAM", "2026"): False,
    }
    assert groups[("DJF", "2025-26")].extra["months"] == [
        "2025-12",
        "2026-01",
        "2026-02",
    ]  # December + the NEXT year's Jan/Feb
    mam_note = groups[("MAM", "2025")].note
    assert mam_note is not None and "2 of 3" in mam_note
    assert sum(g.extra["count"] for g in groups.values()) == 18_466_126  # the groups partition the year


@needs_workbook
def test_month_over_month_uses_adjacent_months_only(derived: list[Derived]) -> None:
    mom = {d.period: d.value for d in by_key(derived, "mom_change_pct", basis="count")}
    assert "2025-04" not in mom  # no previous month in the data: unavailable by omission, never zero
    assert len(mom) == 11
    assert mom["2025-05"] == pytest.approx((1_553_873 - 1_508_290) / 1_508_290 * 100)


# ---- annual change and composition -----------------------------------------------------------------------------------------


@needs_workbook
def test_year_over_year_matches_the_source(derived: list[Derived]) -> None:
    fae = next(
        d
        for d in derived
        if d.kind == "yoy_change_abs" and d.measure == "FAE" and d.dimension == "total" and d.period == FY
    )
    assert fae.value == -2730
    fce_pct = next(d for d in derived if d.kind == "yoy_change_pct" and d.measure == "FCE" and d.period == FY)
    assert fce_pct.value == pytest.approx(0.31679, abs=1e-4)
    cc = next(
        d for d in derived if d.kind == "yoy_change_abs" and d.measure == "CC_RECORDS" and d.period == FY
    )
    assert cc.value == -83


@needs_workbook
def test_shares_state_their_denominator_and_never_mix_measures(derived: list[Derived]) -> None:
    ordinary = one(derived, "share", FY, patient_class="ordinary")
    assert ordinary.value == pytest.approx(13_893_847 / 22_627_070)
    assert ordinary.extra["denominator_label"] == "FCE (published total, ST1)"
    female_table = one(derived, "share", FY, "FCE", sex="female", age_band="total", basis="table_total")
    female_headline = one(derived, "share", FY, "FCE", sex="female", age_band="total", basis="headline")
    assert female_table.value == pytest.approx(12_413_116 / 22_598_872)
    assert female_headline.value == pytest.approx(12_413_116 / 22_627_070)
    assert female_table.value != female_headline.value  # the two denominators genuinely differ
    for d in derived:
        assert d.extra.get("denominator_measure") in (None, d.measure)


@needs_workbook
def test_residual_and_gaps_are_derived_not_published(derived: list[Derived]) -> None:
    other = next(d for d in derived if d.kind == "residual_other" and d.period == FY)
    assert other.value == 1_910_553
    assert dict(other.categories) == {"admission_method": "other_residual"}
    assert other.note is not None and "Not a published category" in other.note
    assert one(derived, "not_in_table", FY, table="ST2").value == 28_198
    assert one(derived, "not_in_table", FY, table="ST7").value == 1_660
    assert one(derived, "not_allocated", FY, table="ST4").value == 577_969


@needs_workbook
def test_every_derived_input_resolves_to_a_real_id(extraction: Extraction, derived: list[Derived]) -> None:
    known = {o.id for o in extraction.observations} | {d.id for d in derived}
    missing = [(d.id, i) for d in derived for i in d.inputs if i not in known]
    assert missing == []  # full traceability: nothing derived from something that does not exist


@needs_workbook
def test_derivation_is_deterministic(extraction: Extraction) -> None:
    a = derive_all(extraction.observations, FY)
    b = derive_all(extraction.observations, FY)
    assert [d.to_json() for d in a] == [d.to_json() for d in b]
    assert [d.id for d in a] == sorted(d.id for d in a)


# ---- safety: mixing measures, zero denominators, missing months ------------------------------------------------------------------


def test_a_ratio_refuses_to_mix_fae_and_fce() -> None:
    with pytest.raises(MeasureMismatch):
        _ratio(
            "share",
            obs("FAE", 10),
            obs("FCE", 100),
            dimension="d",
            cats=(),
            denominator_label="x",
            period_type="fiscal_year",
            period=FY,
        )


@pytest.mark.parametrize(("den", "status"), [(0, "observed"), (None, "missing"), (None, "suppressed")])
def test_a_bad_denominator_gives_unavailable_never_zero_or_infinity(den: int | None, status: str) -> None:
    d = _ratio(
        "share",
        obs("FAE", 10),
        obs("FAE", den, status),
        dimension="d",
        cats=(),
        denominator_label="x",
        period_type="fiscal_year",
        period=FY,
    )
    assert d.value is None and d.status == "unavailable" and d.note is not None


def test_a_missing_numerator_gives_unavailable() -> None:
    d = _ratio(
        "share",
        obs("FAE", None, "suppressed"),
        obs("FAE", 100),
        dimension="d",
        cats=(),
        denominator_label="x",
        period_type="fiscal_year",
        period=FY,
    )
    assert d.value is None and d.status == "unavailable"


@pytest.mark.parametrize("status", ["missing", "suppressed", "not_applicable"])
def test_a_cell_that_is_not_observed_can_never_be_read_as_zero(status: str) -> None:
    with pytest.raises(NotObservedError):
        _observed(obs("FAE", None, status))
    assert _observed(obs("FAE", 7)) == 7.0
    assert _observed(obs("FAE", 0)) == 0.0  # a genuine published zero is still a value


def test_an_unavailable_derived_value_can_never_be_read_as_zero() -> None:
    unavailable = _ratio(
        "share",
        obs("FAE", 1),
        obs("FAE", 0),
        dimension="d",
        cats=(),
        denominator_label="x",
        period_type="fiscal_year",
        period=FY,
    )
    assert unavailable.status == "unavailable"
    with pytest.raises(NotObservedError):
        _computed(unavailable)


@needs_workbook
def test_a_missing_month_creates_no_fabricated_neighbours() -> None:
    wb = fresh_workbook()
    wb["Summary table 3"]["B15"].value = "*"  # June total suppressed
    ex = extract(wb, FY)
    derived = derive_all(ex.observations, FY)
    mom = {d.period for d in by_key(derived, "mom_change_pct", basis="count")}
    assert "2025-06" not in mom and "2025-07" not in mom  # both need June: unavailable, not interpolated
    ranks = by_key(derived, "rank", basis="count")
    assert len(ranks) == 11 and all(d.extra["of"] == 11 for d in ranks)
    assert "2025-06" not in {d.period for d in by_key(derived, "daily_rate") if d.dimension == "total"}
    jja = next(d for d in by_key(derived, "season_daily_rate") if dict(d.categories)["season"] == "JJA")
    assert jja.extra["complete"] is False  # a suppressed month makes the season incomplete


@needs_workbook
def test_the_period_daily_rate_is_total_count_over_total_days(derived: list[Derived]) -> None:
    d = one(derived, "period_daily_rate", FY, "FAE", scope="monthly_data")
    assert d.extra == {
        "months": 12,
        "count": 18_466_126,
        "days": 365,
    }  # FY 2025-26 has 365 days (Feb 2026 = 28)
    assert d.value == pytest.approx(18_466_126 / 365)
    assert len(d.inputs) == 12
