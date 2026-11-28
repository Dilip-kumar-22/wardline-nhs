"""Multi-year seasonal description of a monthly count series (docs/04-ANALYTICS-ML.md). Description only: no significance test, no cause.

Definitions
* per_day = monthly count / calendar days in that month.
* trend = centred 2x12 moving average of per_day (FPP3 section 3.3): the six months before and after, the two outermost at
  half weight. The first and last six months of a series have no trend value.
* Seasonal index = a month's per_day / its trend. It removes the level and the movement of the level, so what is left can
  be compared across years. (Until 2026-11-26 each month was divided by its own year's average, which leaves the growth
  inside a year in the result: a series with growth and no seasonality then showed "winter low, autumn high". See
  docs/DESIGN_DECISIONS.md ADR-022.)
* A month is AFFECTED when its trend window (six months either side) touches the declared COVID-19 disruption, March 2020
  to March 2021. Affected months are shown but left out of the main summaries.
* Fiscal year = April to March. It is COMPARABLE when all 12 months have an index, and PRIMARY when also none is affected.
* Seasons are meteorological: DJF, MAM, JJA, SON. December belongs to the FOLLOWING winter. A season's index is its
  admissions divided by the admissions the trend gives for the same days; it needs all three months.
* Every main summary is also given with the affected years included (sensitivity).
"""

from __future__ import annotations

import calendar
from collections.abc import Mapping
from typing import Any

from .ae_series import month_index, period_of

DISRUPTION = ("2020-03", "2021-03")
SEASON_OF = {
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
SEASONS = ("DJF", "MAM", "JJA", "SON")
HALF = 6  # months either side of the centred moving average
METHOD = "per-day admissions divided by their centred 2x12-month moving average"
FISCAL_MONTHS = (4, 5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3)


def days_in(period: str) -> int:
    y, m = (int(p) for p in period.split("-"))
    return calendar.monthrange(y, m)[1]


def disrupted(period: str) -> bool:
    return DISRUPTION[0] <= period <= DISRUPTION[1]


def fiscal_year(period: str) -> str:
    y, m = (int(p) for p in period.split("-"))
    start = y if m >= 4 else y - 1
    return f"{start}-{(start + 1) % 100:02d}"


def season_year(period: str) -> int:
    """The calendar year of the January of that season-year (December counts towards the next one)."""
    y, m = (int(p) for p in period.split("-"))
    return y + 1 if m == 12 else y


def centred_trend(values: list[float]) -> list[float | None]:
    """Centred 2x12 moving average; None where six months on either side are not available."""
    out: list[float | None] = [None] * len(values)
    for i in range(HALF, len(values) - HALF):
        ends = 0.5 * values[i - HALF] + 0.5 * values[i + HALF]
        out[i] = (ends + sum(values[i - HALF + 1 : i + HALF])) / 12
    return out


def _r(x: float, places: int = 6) -> float:
    """Six places for indices: they are shown as percentages to one decimal, and four places rounded twice moved four
    published values by 0.1 point."""
    return round(x, places)


def _summary(values: list[float]) -> dict[str, Any]:
    return {
        "years": len(values),
        "mean": _r(sum(values) / len(values)),
        "min": _r(min(values)),
        "max": _r(max(values)),
        "years_above_1": sum(1 for v in values if v > 1),
    }


def analyse(series: Mapping[str, int]) -> dict[str, Any]:
    """`series` maps YYYY-MM to a count. Returns plain JSON-ready structures with every input traceable by period."""
    if not series:
        raise ValueError("empty series")
    periods = sorted(series)
    expected = [period_of(i) for i in range(month_index(periods[0]), month_index(periods[-1]) + 1)]
    if periods != expected:
        raise ValueError("the series has gaps")

    rates = [series[p] / days_in(p) for p in periods]
    trend: dict[str, float] = {}
    affected: set[str] = set()
    for i, (p, value) in enumerate(zip(periods, centred_trend(rates), strict=True)):
        window = periods[max(0, i - HALF) : i + HALF + 1]
        if window[0] <= DISRUPTION[1] and window[-1] >= DISRUPTION[0]:
            affected.add(p)
        if value is not None:
            trend[p] = value
    index = {p: (series[p] / days_in(p)) / trend[p] for p in trend}

    by_fy: dict[str, list[str]] = {}
    for p in periods:
        by_fy.setdefault(fiscal_year(p), []).append(p)

    fiscal_years: list[dict[str, Any]] = []
    matrix: list[dict[str, Any]] = []
    for fy, months in sorted(by_fy.items()):
        total = sum(series[p] for p in months)
        days = sum(days_in(p) for p in months)
        fiscal_years.append(
            {
                "fiscal_year": fy,
                "months": len(months),
                "complete": len(months) == 12,
                "comparable": len(months) == 12 and all(p in index for p in months),
                "disrupted": any(disrupted(p) for p in months),
                "affected": any(p in affected for p in months),
                "total": total,
                "per_day": _r(total / days, 2),
            }
        )
        for p in months:
            matrix.append(
                {
                    "period": p,
                    "fiscal_year": fy,
                    "month": int(p[5:]),
                    "count": series[p],
                    "per_day": _r(series[p] / days_in(p), 2),
                    "trend": _r(trend[p], 2) if p in trend else None,
                    "index": _r(index[p]) if p in index else None,
                    "disrupted": disrupted(p),
                    "affected": p in affected,
                }
            )

    every = {f["fiscal_year"] for f in fiscal_years if f["comparable"]}
    primary = {f["fiscal_year"] for f in fiscal_years if f["comparable"] and not f["affected"]}
    if not primary:
        raise ValueError("no comparable fiscal year outside the disruption")

    def profile(years: set[str]) -> list[dict[str, Any]]:
        return [
            {
                "month": m,
                **_summary(
                    [row["index"] for row in matrix if row["month"] == m and row["fiscal_year"] in years]
                ),
            }
            for m in FISCAL_MONTHS
        ]

    def extremes(years: set[str]) -> dict[str, dict[str, int]]:
        peak: dict[str, int] = {}
        trough: dict[str, int] = {}
        for fy in sorted(years):
            rows = [row for row in matrix if row["fiscal_year"] == fy]
            hi = max(rows, key=lambda r: (r["index"], -r["month"]))
            lo = min(rows, key=lambda r: (r["index"], r["month"]))
            peak[str(hi["month"])] = peak.get(str(hi["month"]), 0) + 1
            trough[str(lo["month"])] = trough.get(str(lo["month"]), 0) + 1
        return {"peak_month_counts": peak, "trough_month_counts": trough}

    season_rows: dict[tuple[int, str], list[str]] = {}
    for p in periods:
        season_rows.setdefault((season_year(p), SEASON_OF[int(p[5:])]), []).append(p)
    seasons: list[dict[str, Any]] = []
    for (year, season), months in sorted(
        season_rows.items(), key=lambda kv: (kv[0][0], SEASONS.index(kv[0][1]))
    ):
        complete = len(months) == 3
        total = sum(series[p] for p in months)
        comparable = complete and all(p in trend for p in months)
        expected_total = sum(trend[p] * days_in(p) for p in months) if comparable else None
        seasons.append(
            {
                "season_year": year,
                "season": season,
                "months": sorted(months),
                "complete": complete,
                "disrupted": any(disrupted(p) for p in months),
                "affected": any(p in affected for p in months),
                "total": total,
                "per_day": _r(total / sum(days_in(p) for p in months), 2),
                "index": _r(total / expected_total) if expected_total else None,
            }
        )

    season_profile: list[dict[str, Any]] = []
    for season in SEASONS:
        clean = [
            s["index"]
            for s in seasons
            if s["season"] == season and s["index"] is not None and not s["affected"]
        ]
        if clean:
            season_profile.append({"season": season, **_summary(clean)})

    year_on_year: list[dict[str, Any]] = []
    for p in periods:
        prior = period_of(month_index(p) - 12)
        if prior in series:
            now_rate, then_rate = series[p] / days_in(p), series[prior] / days_in(prior)
            year_on_year.append(
                {
                    "period": p,
                    "count_pct": _r((series[p] / series[prior] - 1) * 100, 2),
                    "per_day_pct": _r((now_rate / then_rate - 1) * 100, 2),
                    "disrupted": disrupted(p) or disrupted(prior),
                }
            )

    return {
        "method": METHOD,
        "disruption_window": list(DISRUPTION),
        "primary_years": sorted(primary),
        "all_complete_years": sorted(every),
        "fiscal_years": fiscal_years,
        "matrix": matrix,
        "month_profile": profile(primary),
        "month_profile_all_years": profile(every),
        "extremes": extremes(primary),
        "seasons": seasons,
        "season_profile": season_profile,
        "year_on_year": year_on_year,
    }
