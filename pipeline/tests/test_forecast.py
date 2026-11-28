"""The declared protocol (docs/12-FORECAST-PROTOCOL.md): models, leakage, selection, metrics. Invented series unless a test says otherwise."""

from __future__ import annotations

import math
import random

import pytest
import xlrd

from wardline.ae_series import extract_ae, month_index, period_of
from wardline.forecast import (
    CANDIDATES,
    DEV_ORIGINS,
    HOLDOUT_ORIGINS,
    MODELS,
    ForecastError,
    Series,
    backtest,
    evaluate,
    metrics,
    origins,
    quantile,
    seasonal_scale,
    select,
)
from wardline.seasonal import days_in

from .test_ae_series import RAW, needs_series


def invented(first: str = "2015-06", last: str = "2026-10", seed: int = 7) -> dict[str, int]:
    rng = random.Random(seed)
    out = {}
    for k, i in enumerate(range(month_index(first), month_index(last) + 1)):
        p = period_of(i)
        rate = 1000 + 2 * k + 60 * math.sin(2 * math.pi * int(p[5:]) / 12) + rng.uniform(-15, 15)
        out[p] = round(rate * days_in(p))
    return out


def test_declared_split_sizes() -> None:
    dev, hold = origins(*DEV_ORIGINS), origins(*HOLDOUT_ORIGINS)
    assert len(dev) == 34 and len(hold) == 10
    assert period_of(month_index(dev[-1]) + 3) < period_of(
        month_index(hold[0]) + 1
    )  # development never touches the holdout


def test_naive_and_seasonal_naive_by_hand() -> None:
    s = Series.from_counts(
        {
            period_of(month_index("2020-01") + i): 100 * days_in(period_of(month_index("2020-01") + i))
            + i * days_in(period_of(month_index("2020-01") + i))
            for i in range(30)
        }
    )
    assert MODELS["M0"](s, 3)[0] == [129.0] * 3
    assert MODELS["M1"](s, 3)[0] == [118.0, 119.0, 120.0]
    ratio = ((127 + 128 + 129) / 3) / ((115 + 116 + 117) / 3)
    assert MODELS["M2"](s, 2)[0] == pytest.approx([118 * ratio, 119 * ratio])


@pytest.mark.parametrize("model", [m for m, _, _ in CANDIDATES])
def test_no_model_can_see_past_its_origin(model: str) -> None:
    counts = invented()
    origin = "2024-03"
    altered = {p: (v * 3 if p > origin else v) for p, v in counts.items()}
    original_rows = backtest(counts, model, [origin])[0]
    altered_rows = backtest(altered, model, [origin])[0]
    assert [r["forecast"] for r in original_rows] == [r["forecast"] for r in altered_rows]
    assert [r["actual"] for r in original_rows] != [r["actual"] for r in altered_rows]


def _perturb_holdout(counts: dict[str, int]) -> dict[str, int]:
    first_target = period_of(month_index(HOLDOUT_ORIGINS[0]) + 1)
    rng = random.Random(99)
    return {p: (round(v * rng.uniform(0.5, 1.5)) if p >= first_target else v) for p, v in counts.items()}


def _assert_holdout_cannot_change_the_choice(counts: dict[str, int]) -> None:
    before = evaluate(counts)
    after = evaluate(_perturb_holdout(counts))
    assert after["selected"] == before["selected"]
    assert after["development_score"] == before["development_score"]
    assert after["error_range"]["by_horizon"]["1"]["low"] == before["error_range"]["by_horizon"]["1"]["low"]
    # the perturbation really reached the holdout
    sel = before["selected"]
    assert (
        after["scores"][sel]["holdout"]["pooled"]["mae"] != before["scores"][sel]["holdout"]["pooled"]["mae"]
    )


def test_holdout_cannot_change_selection_invented() -> None:
    _assert_holdout_cannot_change_the_choice(invented())


@needs_series
def test_holdout_cannot_change_selection_real_series() -> None:
    book = xlrd.open_workbook(str(RAW), formatting_info=True)
    _assert_holdout_cannot_change_the_choice(extract_ae(book).values("EA_TOTAL"))


@needs_series
def test_published_result_on_the_real_series_is_reported_as_it_is() -> None:
    """Pins the evaluation outcome: the development-selected model does NOT beat seasonal naive on the holdout.
    If a change of data or code alters this, the pages and documents that say so must change with it."""
    book = xlrd.open_workbook(str(RAW), formatting_info=True)
    out = evaluate(extract_ae(book).values("EA_TOTAL"))
    assert out["selected"] == "M5"
    assert out["scores"]["M1"]["holdout"]["pooled"]["mae"] < out["scores"]["M5"]["holdout"]["pooled"]["mae"]
    assert (out["error_range"]["holdout_covered"], out["error_range"]["holdout_n"]) == (19, 30)
    assert [v["target"] for v in out["forward"]["values"]] == ["2026-11", "2026-12", "2027-01"]


def test_selection_rule_and_tie_break() -> None:
    def rows(error: float) -> list[dict[str, float]]:
        return [{"horizon": h, "actual": 100.0, "forecast": 100.0 - error} for h in (1, 2, 3)]

    chosen, score = select({"M1": rows(10.0), "M3": rows(9.0), "M5": rows(8.0)})
    assert chosen == "M5" and score == {"M1": 10.0, "M3": 9.0, "M5": 8.0}
    # within 0.5% of the best: the lower id wins
    assert select({"M3": rows(8.03), "M5": rows(8.0)})[0] == "M3"
    assert select({"M3": rows(8.06), "M5": rows(8.0)})[0] == "M5"


def test_metrics_by_hand() -> None:
    m = metrics([{"actual": 100, "forecast": 90.0}, {"actual": 200, "forecast": 230.0}], scale=10.0)
    assert (m["mae"], m["rmse"], m["wape_pct"], m["mase"], m["mean_error"]) == (
        20.0,
        22.3607,  # sqrt((10**2 + 30**2) / 2)
        13.333333,
        2.0,
        -10.0,
    )


def test_mase_scale_uses_only_months_up_to_the_cutoff() -> None:
    counts = {period_of(month_index("2020-01") + i): 1000 + i for i in range(36)}
    assert seasonal_scale(counts, "2021-06") == 12.0
    inflated = {p: (v * 10 if p > "2021-06" else v) for p, v in counts.items()}
    assert seasonal_scale(inflated, "2021-06") == 12.0


def test_quantile_matches_linear_interpolation() -> None:
    assert quantile([1, 2, 3, 4, 5], 0.1) == pytest.approx(1.4)
    assert quantile([5, 1], 0.5) == 3
    with pytest.raises(ForecastError):
        quantile([], 0.5)


def test_gaps_and_short_series_are_refused() -> None:
    counts = invented()
    del counts["2018-05"]
    with pytest.raises(ForecastError, match="gaps"):
        Series.from_counts(counts)
    with pytest.raises(ForecastError, match="holdout"):
        evaluate(invented(last="2026-09"))
