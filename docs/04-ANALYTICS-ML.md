# 04 — Analysis and forecasting specification

> Public edition of the specification written before the analysis, which the forecast protocol (`12-FORECAST-PROTOCOL.md`) refers to. A section that mapped the work to a course is left out. It records what was intended, not what was built; [METHODOLOGY.md](METHODOLOGY.md) says what was done. For example, the models are implemented with NumPy, and no analysis notebook was produced.

## Descriptive analyses (core)

Compute all results from normalized verified data, not from prose or hardcoded findings. Each result carries measure, source, scope, period, coverage and formula. Separate demo mode and real mode in analysis and exports. Keep a notebook or reproducible CLI report, with data quality summary, tables and figures.

- Monthly count `y_t`; monthly daily rate `y_t / days_in_month` only for complete calendar-month observations. Show count and rate distinction. No inference about daily demand variability from monthly counts.
- Month-over-month change `(y_t - y_(t-1)) / y_(t-1) * 100` only adjacent comparable months and positive denominator; year-over-year analogous with 12-month lag. Gaps produce unavailable, not zero or compressed time.
- Season mapping DJF, MAM, JJA, SON for England. December belongs to following winter year for seasonal-year groups. Use complete seasons or explicitly flag incomplete. Compare seasons via daily rates or compatible complete totals; unequal season length matters. For month-of-year profiles, show sample count and mean/median across comparable years, and distinguish year trend from seasonal pattern. Explore pandemic sensitivity with an explicitly labelled inclusion/exclusion analysis, not arbitrary cherry-picking.
- Peak/trough observations tied to time range and metric; tie handling deterministic. For age/specialty/sex/admission method, use actual category definitions, denominators, unknown/suppressed data and scope. Only compare across periods if categories and measures compatible.
- Show source limitations: episodes ≠ unique patients, aggregate patterns do not identify individual risk, counts affected by coding and service changes, provisional releases revised, England not whole UK, observational analysis cannot establish causality or operational capacity. Never claim winter excess without computing it.

## Forecast (optional AI/ML enhancement)

### Readiness gate
Require continuous comparable monthly FAE series, >=36 complete observed months as a practical minimum and preferably 60+; at least two full annual cycles in training and adequate holdout/rolling-origin evaluations. Confirm measure, scope, revision and missingness. If inadequate, disable forecast and explain reason. Do not impute suppressed observations without explicit defensible methodology; preferably exclude a series with critical gaps. User-imported/fixture forecasts can be offered only as visibly labeled experimentation, not official evidence.

### Models and validation
1. Baseline A: naive last observation. Baseline B: seasonal naive `forecast(t) = observation(t-12)` for supported horizons. Baseline C optional trailing mean (computed from training only).
2. Compare one simple interpretable model such as regularized linear regression with month-of-year sine/cosine, trend and lag features (lag 1, 12) or exponential smoothing. Only add tree models if evidence justifies. Use scikit-learn/statsmodels with pinned versions and reason about overfit. Avoid unnecessary deep learning/LLMs. All features known at forecast origin; multi-step predictions must be recursive or direct per horizon without using actual future values.
3. Chronological split; keep final 6–12 months as holdout where feasible, use rolling-origin validation in earlier data, evaluate 1–3 month horizons on matched origins, and tune only on training/validation. Refit selected model on all observations only after evaluating holdout; label evaluation cutoff separately from final fit cutoff. No random split, future leakage, fitting scaler/imputer on holdout, or using future revisions as if known at historic origin. If vintage data unavailable, disclose retrospective evaluation rather than claim real-time performance.
4. Report MAE and RMSE in admission episodes, horizon-specific scores and actual vs predicted holdout. Optionally sMAPE with documented zero handling. If model doesn't outperform seasonal naive on comparable validation, prefer baseline and honestly report that result. Do not optimize solely for a flattering number.
5. Display observed vs forecast with distinct marks, forecast start/cutoff, horizon, algorithm, metrics, data vintage and caveat. Only show uncertainty band if interval method and empirical coverage have been evaluated; otherwise state unavailable. No clinical recommendations or false precision. Round display appropriately, retain precision internally, ensure nonnegative outputs using a justified method and evaluate the same post-processing in holdout.

## Research outputs
An analysis report with source IDs, scope, computed results, formula version and diagnostics; a reproducible notebook or report; forecast results with per-origin predictions and metrics as generated data files; visual-ready JSON; findings register with evidence and limitations. Report conclusions only after real data verified.
