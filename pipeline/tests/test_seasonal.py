"""Multi-year seasonal description on small invented series with hand-worked expectations (never real NHS values)."""

from __future__ import annotations

import calendar

import pytest

from wardline.ae_series import month_index, period_of
from wardline.seasonal import analyse, days_in, disrupted, fiscal_year, season_year


def flat(first: str, last: str, per_day: int = 100) -> dict[str, int]:
    return {
        p: per_day * days_in(p)
        for p in (period_of(i) for i in range(month_index(first), month_index(last) + 1))
    }


def test_calendar_helpers() -> None:
    assert days_in("2024-02") == 29 and days_in("2023-02") == 28
    assert fiscal_year("2025-03") == "2024-25" and fiscal_year("2025-04") == "2025-26"
    assert (
        season_year("2024-12") == 2025 and season_year("2025-01") == 2025 and season_year("2025-11") == 2025
    )
    assert (
        disrupted("2020-03")
        and disrupted("2021-03")
        and not disrupted("2021-04")
        and not disrupted("2020-02")
    )


def test_a_flat_series_has_index_one_everywhere() -> None:
    out = analyse(flat("2022-04", "2026-03"))
    assert {row["index"] for row in out["matrix"] if row["index"] is not None} == {1.0}
    assert out["primary_years"] == ["2023-24", "2024-25"]  # six months are needed on each side
    assert all(p["mean"] == 1.0 and p["years_above_1"] == 0 and p["years"] == 2 for p in out["month_profile"])


def test_growth_without_seasonality_shows_no_season() -> None:
    # the flaw of the earlier method (ADR-022): 3.5% a year and no season gave "autumn high, winter low" every year
    months = [period_of(i) for i in range(month_index("2015-06"), month_index("2019-02") + 1)]
    series = {p: round(15000 * 1.035 ** (i / 12) * days_in(p)) for i, p in enumerate(months)}
    out = analyse(series)
    assert all(abs(p["mean"] - 1) < 0.0005 for p in out["month_profile"])
    assert all(abs(s["mean"] - 1) < 0.0005 for s in out["season_profile"])


def test_month_length_is_removed_by_the_per_day_rate() -> None:
    # February has fewer admissions but the same daily rate, so its index stays 1
    out = analyse(flat("2022-04", "2025-03"))
    feb = next(r for r in out["matrix"] if r["period"] == "2024-02")
    mar = next(r for r in out["matrix"] if r["period"] == "2024-03")
    assert feb["count"] == 2900 and mar["count"] == 3100
    assert feb["index"] == mar["index"] == 1.0


def test_a_raised_august_is_found_with_its_hand_worked_index() -> None:
    series = flat("2022-04", "2025-03")
    series["2023-08"] = 200 * 31
    out = analyse(series)
    aug = next(r for r in out["matrix"] if r["period"] == "2023-08")
    # centred average at August 2023: eleven inner months at 100 except August itself at 200, ends at 100 with half weight
    assert aug["trend"] == pytest.approx((10 * 100 + 200 + 0.5 * 100 + 0.5 * 100) / 12, abs=0.005)
    assert aug["index"] == pytest.approx(200 / ((10 * 100 + 200 + 100) / 12), abs=5e-5)
    assert out["extremes"]["peak_month_counts"] == {"8": 1}


def test_december_belongs_to_the_following_winter_and_incomplete_seasons_are_flagged() -> None:
    out = analyse(flat("2022-04", "2025-03"))
    djf_2023 = next(s for s in out["seasons"] if s["season_year"] == 2023 and s["season"] == "DJF")
    assert djf_2023["months"] == ["2022-12", "2023-01", "2023-02"] and djf_2023["complete"]
    first_mam = next(s for s in out["seasons"] if s["season_year"] == 2022 and s["season"] == "MAM")
    assert (
        first_mam["months"] == ["2022-04", "2022-05"]
        and not first_mam["complete"]
        and first_mam["index"] is None
    )
    last = next(s for s in out["seasons"] if s["season_year"] == 2025 and s["season"] == "MAM")
    assert last["months"] == ["2025-03"] and not last["complete"]


def test_months_without_six_neighbours_have_no_index_and_their_years_are_not_summarised() -> None:
    out = analyse(flat("2022-04", "2025-03"))
    assert [(f["fiscal_year"], f["complete"], f["comparable"]) for f in out["fiscal_years"]] == [
        ("2022-23", True, False),
        ("2023-24", True, True),
        ("2024-25", True, False),
    ]
    first = out["matrix"][0]
    assert first["index"] is None and first["trend"] is None
    assert out["primary_years"] == ["2023-24"]


def test_months_whose_average_touches_the_disruption_are_kept_out_of_the_main_summary() -> None:
    series = flat("2017-04", "2023-09")
    series["2020-04"] = 10 * 30  # inside the declared disruption
    out = analyse(series)
    flags = {r["period"]: r["affected"] for r in out["matrix"]}
    assert flags["2019-09"] and flags["2021-09"] and not flags["2019-08"] and not flags["2021-10"]
    assert out["primary_years"] == ["2018-19", "2022-23"]
    assert out["all_complete_years"] == ["2018-19", "2019-20", "2020-21", "2021-22", "2022-23"]
    april = next(p for p in out["month_profile"] if p["month"] == 4)
    april_all = next(p for p in out["month_profile_all_years"] if p["month"] == 4)
    assert april["min"] == 1.0 and april_all["min"] < 0.2


def test_year_on_year_uses_the_same_month_and_both_bases() -> None:
    series = flat("2022-04", "2025-03")
    series["2024-02"] = 100 * calendar.monthrange(2024, 2)[1]  # 29 days
    row = next(r for r in analyse(series)["year_on_year"] if r["period"] == "2024-02")
    assert row["per_day_pct"] == 0.0
    assert row["count_pct"] == pytest.approx((2900 / 2800 - 1) * 100, abs=0.01)


def test_a_gap_is_an_error_not_an_interpolation() -> None:
    series = flat("2022-04", "2025-03")
    del series["2022-07"]
    with pytest.raises(ValueError, match="gaps"):
        analyse(series)
