# Methodology

## Measures

* **Finished admission episode (FAE):** the first period of admitted patient care under one consultant within one provider, counted in the year it finishes. Not a person.
* **Finished consultant episode (FCE):** a period of care under one consultant. FCE and FAE are never added or substituted.
* **Critical-care records:** a separate collection.
* **Emergency admissions (series):** providers' counts of emergency admissions through A&E departments or by other routes. Not an FAE.

## Hospital episode description

* Per calendar day = monthly count / days in that month.
* Missing, suppressed and not applicable stay distinct from zero.
* "Other" admission method is shown as published (monthly) or as the remainder (annual), and labelled.
* One year of monthly values describes that year only. No recurrence claim and no forecast.

## Seasonal description of the series

* Each month's admissions per day is divided by a centred 12-month moving average of admissions per day, so changes in level are not mistaken for seasons.
* Months whose average touches March 2020 to March 2021, declared as disrupted before looking at the profile, are left out of the main results; the application can include them.
* Seasons are meteorological; December belongs to the following winter.
* No significance test is applied: results are counts of years or seasons above or below the trend.
* An earlier version compared each month with its own year's average. That mistook growth during a year for a season; it was replaced after review, and a test now requires a growth-only series to show no season.

## Forecast protocol

The protocol was written before any error was computed ([12-FORECAST-PROTOCOL.md](12-FORECAST-PROTOCOL.md)).

* Target: emergency admissions per calendar day, converted back to monthly counts; one to three months ahead.
* Candidates: naive, seasonal naive, level-adjusted seasonal naive, additive damped Holt-Winters (all data, and from April 2021), ridge regression.
* Choice: lowest average error over rolling development origins. A later holdout is read once and cannot change the choice.
* Errors: MAE, RMSE, WAPE, MASE. An empirical range from development errors is shown with its observed coverage; it is not a calibrated interval.

**Result.** Ridge regression was chosen on development months; on the holdout seasonal naive had the smaller error. Both are reported and the choice was not changed. Because it was not beaten, seasonal naive is the preferred value for the months ahead; the application shows both.

The Holt-Winters and ridge code is written with NumPy; its forecasts were compared once with statsmodels and scikit-learn and agreed to within rounding.
