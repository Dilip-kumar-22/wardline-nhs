# 12 - Forecast protocol for the emergency-admissions series (written before evaluation)

Status: written on 2026-11-26, **before** any forecast, error or model comparison was computed. Disclosure: while checking the downloaded file, fiscal-year totals of the series (including the months later used as the holdout) had been printed; no model had been fitted and no error computed.

Applies to the NHS England monthly A&E series only. The HES finished admission episode series stays unforecast (12 of 36 required months, `docs/04-ANALYTICS-ML.md`).

## Series
* Measure: **total emergency admissions** (via A&E plus other), England, provider basis, per calendar month.
* Months used: reported months only, June 2015 onwards (earlier months are publisher estimates).
* Modelled quantity: admissions **per calendar day** (count divided by days in the month), so that month length is not learned as a pattern. Forecasts are converted back to monthly counts with the number of days of the target month. All errors are reported on monthly counts.
* No imputation. A missing or non-numeric month stops the build.
* The COVID-19 disruption is declared as **March 2020 to March 2021** and is handled only through the candidate definitions below.

## Horizons and splits
* Horizons: 1, 2 and 3 months ahead. Multi-step forecasts use only information available at the origin (recursive where a model needs lags).
* **Development rolling origin:** origins October 2022 to July 2025 (34 origins), expanding window; each origin forecasts months o+1 to o+3, so all targets lie between November 2022 and October 2025 and the same origins serve every horizon.
* **Final holdout:** origins October 2025 to July 2026 (10 origins), targets November 2025 to October 2026. The holdout is read once, after the model has been selected.

## Candidates (fixed in advance)
| Id | Model |
|---|---|
| M0 | Naive: the last observed per-day rate |
| M1 | Seasonal naive: the per-day rate of the same month one year earlier |
| M2 | Level-adjusted seasonal naive: M1 multiplied by the ratio of the mean rate of the last 3 observed months to the mean rate of the same 3 months one year earlier |
| M3 | Holt-Winters, additive damped trend and additive season (period 12), fitted on all months up to the origin |
| M4 | M3 fitted only on months from April 2021 up to the origin |
| M5 | Ridge regression on the per-day rate with month-of-year indicators, a linear time trend, lag 1, lag 12 and a disruption indicator; penalty chosen from {0.1, 1, 10} inside each training window |

**Amendment 1 (2026-11-26, still before any evaluation).** M4's window is shorter than two years at the first development origins (19 months at October 2022). When a Holt-Winters window has fewer than 24 months, the season is initialised from its first 12 months and the initial trend is zero.

Parameters are re-estimated at every origin from data up to that origin only:
* Holt-Winters smoothing parameters are chosen by a fixed grid (alpha in {0.1, 0.2, ..., 0.9}, beta in {0.01, 0.05, 0.1, 0.2}, gamma in {0.05, 0.1, 0.2, 0.3, 0.5}, phi in {0.8, 0.9, 0.98}) minimising the one-step squared error within the training window. Initial level, trend and season come from the first two years of that window.
* Ridge penalty: chosen by leave-last-12-months-out error inside the training window. Predictors are standardised using training data only; the intercept is not penalised.

## Selection rule
The selected model is the candidate with the lowest **development** mean absolute error, averaged over horizons 1 to 3. A tie (within 0.5%) goes to the lower id (the simpler model). The holdout plays no part. A test perturbs every holdout value and requires the same selection.

## Reporting
* For every candidate, on development and holdout, per horizon and pooled: mean absolute error, root mean squared error, weighted absolute percentage error, and mean absolute scaled error (scaled by the in-sample seasonal naive error on counts up to the first holdout origin). Every candidate is shown, including any that lose to the baselines.
* **Empirical error range:** for the selected model, the 10th and 90th percentiles of its development errors (actual minus forecast) per horizon. Its observed coverage on the holdout is reported as a count. It is described as an empirical range, not a calibrated confidence interval.
* **Forward values:** after evaluation, the selected model is refitted on all data to October 2026 and used for November 2026 to January 2027. They are labelled as model extrapolations from this data, not NHS forecasts and not operational advice.

## What this cannot show
Retrospective evaluation on the current file (values as revised, not as first published); one national series; no clinical or operational validation; the effect of any change in how same-day emergency care is recorded is unknown.

## Amendment 2 (2026-11-26, AFTER evaluation)
The forward values above follow the rule written before evaluation: they come from the selected model. The project's analysis specification (`docs/04-ANALYTICS-ML.md`) also says to prefer the baseline when a model does not outperform seasonal naive on comparable validation, which this protocol had not carried over. Seasonal naive values for the same months are therefore added, and are marked preferred when the selected model did not beat seasonal naive on the holdout. Selection, errors and the selected model's values are unchanged. Raised by the independent review of paper version 2.

