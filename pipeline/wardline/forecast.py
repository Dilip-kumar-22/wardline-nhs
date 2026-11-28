"""Forecast evaluation of the monthly emergency-admissions series, exactly as docs/12-FORECAST-PROTOCOL.md declares it.

Every model sees only data up to its origin. Models work on the per-calendar-day rate; errors are on monthly counts.
The model is selected on development errors only; the holdout is computed afterwards and cannot change the choice.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

import numpy as np

from .ae_series import month_index, period_of
from .seasonal import days_in, disrupted

HORIZONS = (1, 2, 3)
DEV_ORIGINS = ("2022-10", "2025-07")
HOLDOUT_ORIGINS = ("2025-10", "2026-07")
M4_START = "2021-04"
ALPHAS = tuple(round(0.1 * i, 1) for i in range(1, 10))
BETAS = (0.01, 0.05, 0.1, 0.2)
GAMMAS = (0.05, 0.1, 0.2, 0.3, 0.5)
PHIS = (0.8, 0.9, 0.98)
RIDGE_PENALTIES = (0.1, 1.0, 10.0)
SEASON = 12
TIE = 0.005
RANGE_QUANTILES = (0.10, 0.90)

CANDIDATES: tuple[tuple[str, str, str], ...] = (
    ("M0", "Naive", "The last observed per-day rate."),
    ("M1", "Seasonal naive", "The per-day rate of the same month one year earlier."),
    (
        "M2",
        "Level-adjusted seasonal naive",
        "Seasonal naive scaled by the last three months against the same three a year earlier.",
    ),
    (
        "M3",
        "Holt-Winters (all data)",
        "Additive damped trend and additive 12-month season, fitted on every month up to the origin.",
    ),
    (
        "M4",
        "Holt-Winters (from April 2021)",
        "The same model fitted only on months after the declared disruption.",
    ),
    (
        "M5",
        "Ridge regression",
        "Month indicators, linear trend, lags 1 and 12 and a disruption indicator, with a ridge penalty.",
    ),
)


class ForecastError(ValueError):
    """The series cannot support the declared protocol."""


@dataclass(frozen=True)
class Series:
    periods: tuple[str, ...]
    rates: tuple[float, ...]

    @classmethod
    def from_counts(cls, counts: Mapping[str, int]) -> Series:
        periods = tuple(sorted(counts))
        expected = tuple(period_of(i) for i in range(month_index(periods[0]), month_index(periods[-1]) + 1))
        if periods != expected:
            raise ForecastError("the series has gaps; nothing is imputed")
        return cls(periods, tuple(counts[p] / days_in(p) for p in periods))

    def upto(self, origin: str) -> Series:
        i = self.periods.index(origin)
        return Series(self.periods[: i + 1], self.rates[: i + 1])


Model = Callable[[Series, int], tuple[list[float], dict[str, Any]]]


def naive(history: Series, horizon: int) -> tuple[list[float], dict[str, Any]]:
    return [history.rates[-1]] * horizon, {}


def seasonal_naive(history: Series, horizon: int) -> tuple[list[float], dict[str, Any]]:
    if len(history.rates) < SEASON:
        raise ForecastError("seasonal naive needs 12 months")
    return [history.rates[len(history.rates) - SEASON + h] for h in range(horizon)], {}


def level_adjusted_seasonal_naive(history: Series, horizon: int) -> tuple[list[float], dict[str, Any]]:
    if len(history.rates) < SEASON + 3:
        raise ForecastError("level-adjusted seasonal naive needs 15 months")
    recent = sum(history.rates[-3:]) / 3
    year_before = sum(history.rates[-15:-12]) / 3
    ratio = recent / year_before
    base, _ = seasonal_naive(history, horizon)
    return [b * ratio for b in base], {"ratio": ratio}


def hw_initial(y: Sequence[float]) -> tuple[float, float, list[float], int]:
    """(level, trend, season[12], first index of the recursion)."""
    level = sum(y[:SEASON]) / SEASON
    trend = (sum(y[SEASON : 2 * SEASON]) / SEASON - level) / SEASON if len(y) >= 2 * SEASON else 0.0
    return level, trend, [y[i] - level for i in range(SEASON)], SEASON


def hw_run(
    y: Sequence[float], alpha: float, beta: float, gamma: float, phi: float
) -> tuple[float, float, float, list[float]]:
    """Run the additive damped Holt-Winters recursion (Hyndman & Athanasopoulos, FPP3 section 8.3, component form).

    level_t = alpha (y_t - season_{t-m}) + (1 - alpha)(level_{t-1} + phi trend_{t-1})
    trend_t = beta (level_t - level_{t-1}) + (1 - beta) phi trend_{t-1}
    season_t = gamma (y_t - level_{t-1} - phi trend_{t-1}) + (1 - gamma) season_{t-m}
    Returns (one-step squared error, level, trend, season ring).
    """
    level, trend, season, start = hw_initial(y)
    sse = 0.0
    for t in range(start, len(y)):
        s = season[t % SEASON]
        base = level + phi * trend
        error = y[t] - (base + s)
        sse += error * error
        new_level = alpha * (y[t] - s) + (1 - alpha) * base
        trend = beta * (new_level - level) + (1 - beta) * phi * trend
        season[t % SEASON] = gamma * (y[t] - base) + (1 - gamma) * s
        level = new_level
    return sse, level, trend, season


def hw_forecast(
    level: float, trend: float, season: Sequence[float], phi: float, n: int, horizon: int
) -> list[float]:
    out = []
    damped = 0.0
    for h in range(1, horizon + 1):
        damped += phi**h
        out.append(level + damped * trend + season[(n + h - 1) % SEASON])
    return out


def holt_winters(history: Series, horizon: int) -> tuple[list[float], dict[str, Any]]:
    y = history.rates
    if len(y) <= SEASON:
        raise ForecastError("Holt-Winters needs more than 12 months")
    best: tuple[float, float, float, float, float] | None = None
    for a in ALPHAS:
        for b in BETAS:
            for g in GAMMAS:
                for p in PHIS:
                    sse = hw_run(y, a, b, g, p)[0]
                    if best is None or sse < best[0]:
                        best = (sse, a, b, g, p)
    assert best is not None
    sse, a, b, g, p = best
    _, level, trend, season = hw_run(y, a, b, g, p)
    params = {
        "alpha": a,
        "beta": b,
        "gamma": g,
        "phi": p,
        "months_fitted": len(y),
        "first_month": history.periods[0],
    }
    return hw_forecast(level, trend, season, p, len(y), horizon), params


def holt_winters_recent(history: Series, horizon: int) -> tuple[list[float], dict[str, Any]]:
    i = history.periods.index(M4_START)
    return holt_winters(Series(history.periods[i:], history.rates[i:]), horizon)


def _features(period: str, t: int, lag1: float, lag12: float) -> list[float]:
    month = int(period[5:])
    dummies = [1.0 if month == m else 0.0 for m in range(2, 13)]
    return [*dummies, t / SEASON, lag1, lag12, 1.0 if disrupted(period) else 0.0]


def _ridge_fit(rows: np.ndarray, target: np.ndarray, penalty: float) -> Callable[[list[float]], float]:
    mean = rows.mean(axis=0)
    std = rows.std(axis=0)
    std[std == 0] = 1.0
    z = (rows - mean) / std
    centred = target - target.mean()
    beta = np.linalg.solve(z.T @ z + penalty * np.eye(z.shape[1]), z.T @ centred)
    intercept = float(target.mean())

    def predict(x: list[float]) -> float:
        return intercept + float(((np.asarray(x) - mean) / std) @ beta)

    return predict


def ridge(history: Series, horizon: int) -> tuple[list[float], dict[str, Any]]:
    y = list(history.rates)
    n = len(y)
    if n < 3 * SEASON:
        raise ForecastError("ridge regression needs 36 months")
    rows = np.asarray([_features(history.periods[t], t, y[t - 1], y[t - SEASON]) for t in range(SEASON, n)])
    target = np.asarray(y[SEASON:])

    def holdback_error(penalty: float) -> float:
        cut = len(target) - SEASON
        predict = _ridge_fit(rows[:cut], target[:cut], penalty)
        return float(np.mean([abs(target[i] - predict(list(rows[i]))) for i in range(cut, len(target))]))

    penalty = min(RIDGE_PENALTIES, key=lambda p: (holdback_error(p), p))
    predict = _ridge_fit(rows, target, penalty)
    path = y[:]
    out = []
    for h in range(1, horizon + 1):
        t = n - 1 + h
        period = period_of(month_index(history.periods[-1]) + h)
        value = predict(_features(period, t, path[t - 1], path[t - SEASON]))
        path.append(value)
        out.append(value)
    return out, {"penalty": penalty, "months_fitted": n}


MODELS: dict[str, Model] = {
    "M0": naive,
    "M1": seasonal_naive,
    "M2": level_adjusted_seasonal_naive,
    "M3": holt_winters,
    "M4": holt_winters_recent,
    "M5": ridge,
}


def origins(first: str, last: str) -> list[str]:
    return [period_of(i) for i in range(month_index(first), month_index(last) + 1)]


def backtest(
    counts: Mapping[str, int], model_id: str, split_origins: Sequence[str]
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Forecast every origin of a split. Each model receives ONLY the months up to that origin."""
    series = Series.from_counts(counts)
    rows: list[dict[str, Any]] = []
    params: dict[str, Any] = {}
    for origin in split_origins:
        rates, params = MODELS[model_id](series.upto(origin), len(HORIZONS))
        for h in HORIZONS:
            target = period_of(month_index(origin) + h)
            if target not in counts:
                raise ForecastError(f"target {target} is not in the series")
            forecast = max(0.0, rates[h - 1]) * days_in(target)
            rows.append(
                {
                    "model": model_id,
                    "origin": origin,
                    "horizon": h,
                    "target": target,
                    "actual": counts[target],
                    "forecast": round(forecast, 2),
                }
            )
    return rows, params


def seasonal_scale(counts: Mapping[str, int], until: str) -> float:
    """In-sample mean absolute seasonal-naive error on counts, up to and including `until` (MASE denominator)."""
    periods = [p for p in sorted(counts) if p <= until]
    diffs = [
        abs(counts[p] - counts[period_of(month_index(p) - SEASON)])
        for p in periods
        if period_of(month_index(p) - SEASON) in counts
    ]
    if not diffs:
        raise ForecastError("no seasonal differences for the MASE scale")
    return sum(diffs) / len(diffs)


def metrics(rows: Sequence[Mapping[str, Any]], scale: float) -> dict[str, float]:
    errors = [row["actual"] - row["forecast"] for row in rows]
    n = len(errors)
    mae = sum(abs(e) for e in errors) / n
    return {
        "n": n,
        # stored with enough places that a displayed figure is rounded only once
        "mae": round(mae, 4),
        "rmse": round(math.sqrt(sum(e * e for e in errors) / n), 4),
        "wape_pct": round(sum(abs(e) for e in errors) / sum(row["actual"] for row in rows) * 100, 6),
        "mase": round(mae / scale, 6),
        "mean_error": round(sum(errors) / n, 4),
    }


def _score_table(rows: Sequence[Mapping[str, Any]], scale: float) -> dict[str, Any]:
    return {
        "pooled": metrics(rows, scale),
        "by_horizon": {str(h): metrics([r for r in rows if r["horizon"] == h], scale) for h in HORIZONS},
    }


def select(development: Mapping[str, Sequence[Mapping[str, Any]]]) -> tuple[str, dict[str, float]]:
    """Lowest development MAE averaged over horizons; a tie within 0.5% goes to the lower (simpler) id."""
    score = {
        model: sum(
            sum(abs(r["actual"] - r["forecast"]) for r in rows if r["horizon"] == h)
            / sum(1 for r in rows if r["horizon"] == h)
            for h in HORIZONS
        )
        / len(HORIZONS)
        for model, rows in development.items()
    }
    best = min(score.values())
    chosen = sorted(m for m, s in score.items() if s <= best * (1 + TIE))[0]
    return chosen, {m: round(s, 4) for m, s in sorted(score.items())}


def quantile(values: Sequence[float], q: float) -> float:
    ordered = sorted(values)
    if not ordered:
        raise ForecastError("no values")
    position = q * (len(ordered) - 1)
    low = math.floor(position)
    high = math.ceil(position)
    return ordered[low] + (ordered[high] - ordered[low]) * (position - low)


def evaluate(counts: Mapping[str, int]) -> dict[str, Any]:
    """Run the whole protocol. Order matters: development, then selection, then holdout, then range and forward values."""
    dev_origins = origins(*DEV_ORIGINS)
    holdout_origins = origins(*HOLDOUT_ORIGINS)
    last = max(counts)
    if last < period_of(month_index(holdout_origins[-1]) + max(HORIZONS)):
        raise ForecastError(f"the series ends at {last}; the declared holdout needs later months")
    scale = seasonal_scale(counts, holdout_origins[0])

    development = {m: backtest(counts, m, dev_origins)[0] for m, _, _ in CANDIDATES}
    selected, dev_score = select(development)

    holdout: dict[str, list[dict[str, Any]]] = {}
    last_params: dict[str, Any] = {}
    for m, _, _ in CANDIDATES:
        holdout[m], last_params[m] = backtest(counts, m, holdout_origins)

    error_range = {}
    covered = total = 0
    for h in HORIZONS:
        dev_errors = [r["actual"] - r["forecast"] for r in development[selected] if r["horizon"] == h]
        low, high = quantile(dev_errors, RANGE_QUANTILES[0]), quantile(dev_errors, RANGE_QUANTILES[1])
        inside = [
            r for r in holdout[selected] if r["horizon"] == h and low <= r["actual"] - r["forecast"] <= high
        ]
        count_h = sum(1 for r in holdout[selected] if r["horizon"] == h)
        covered += len(inside)
        total += count_h
        error_range[str(h)] = {
            "low": round(low, 4),
            "high": round(high, 4),
            "holdout_covered": len(inside),
            "holdout_n": count_h,
        }

    series = Series.from_counts(counts)
    rates, forward_params = MODELS[selected](series, len(HORIZONS))
    forward = []
    for h in HORIZONS:
        target = period_of(month_index(last) + h)
        value = max(0.0, rates[h - 1]) * days_in(target)
        forward.append(
            {
                "target": target,
                "horizon": h,
                "forecast": round(value, 0),
                "range_low": round(value + error_range[str(h)]["low"], 0),
                "range_high": round(value + error_range[str(h)]["high"], 0),
            }
        )

    # docs/04-ANALYTICS-ML.md: when a model does not beat seasonal naive on comparable validation, prefer the baseline (protocol amendment 2)
    beaten = (
        _score_table(holdout[selected], scale)["pooled"]["mae"]
        < _score_table(holdout["M1"], scale)["pooled"]["mae"]
    )
    base_rates, _ = MODELS["M1"](series, len(HORIZONS))
    baseline_values = []
    for h in HORIZONS:
        target = period_of(month_index(last) + h)
        baseline_values.append(
            {"target": target, "horizon": h, "forecast": round(base_rates[h - 1] * days_in(target), 0)}
        )

    return {
        "protocol": "docs/12-FORECAST-PROTOCOL.md",
        "horizons": list(HORIZONS),
        "development": {"origins": [dev_origins[0], dev_origins[-1]], "n_origins": len(dev_origins)},
        "holdout": {"origins": [holdout_origins[0], holdout_origins[-1]], "n_origins": len(holdout_origins)},
        "candidates": [{"id": m, "name": name, "description": text} for m, name, text in CANDIDATES],
        "mase_scale": round(scale, 1),
        "development_score": dev_score,
        "selected": selected,
        "scores": {
            m: {
                "development": _score_table(development[m], scale),
                "holdout": _score_table(holdout[m], scale),
                "params_at_last_origin": last_params[m],
            }
            for m, _, _ in CANDIDATES
        },
        "forecasts": [dict(r, split="development") for m, _, _ in CANDIDATES for r in development[m]]
        + [dict(r, split="holdout") for m, _, _ in CANDIDATES for r in holdout[m]],
        "error_range": {
            "quantiles": list(RANGE_QUANTILES),
            "by_horizon": error_range,
            "holdout_covered": covered,
            "holdout_n": total,
            "meaning": "Empirical range of development errors (actual minus forecast). Not a calibrated confidence interval.",
        },
        "forward": {
            "origin": last,
            "model": selected,
            "params": forward_params,
            "values": forward,
            "baseline_values": baseline_values,
            "preferred": selected if beaten else "M1",
        },
    }
