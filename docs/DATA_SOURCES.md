# Data sources

The raw files are **not** in this repository. The generated bundles in `frontend/public/data/` are, and `data/sources.json` records each file's size and SHA-256 so a download can be checked.

| Source | File | SHA-256 |
|---|---|---|
| NHS England, *Hospital Admitted Patient Care and Adult Critical Care Activity: Summary table 2025-26* (published 24 September 2026) | [hosp-epis-stat-admi-summary-tabs-2025-26.xlsx](https://files.digital.nhs.uk/94/B80261/hosp-epis-stat-admi-summary-tabs-2025-26.xlsx) | `8E1C131D37DF0E5463C2C2836425B8D18A7B6AB2A23C1C599239B5144F255C8F` |
| NHS England, *A&E Attendances and Emergency Admissions*, monthly time series, October 2026 (published 12 November 2026) | `Monthly-AE-Time-Series-October-2026-Es49Qw.xls`, from the [statistics page](https://www.england.nhs.uk/statistics/statistical-work-areas/ae-waiting-times-and-activity/) | `87F27F8A75170DBA088E45D4DF8A4236CD6EFE21AE4594EBD0E057AC98986B31` |

Both are used under the Open Government Licence v3.0. Logos are excluded. The population rates in Summary table 4 are calculated by NHS England using Office for National Statistics data, also public sector information under that licence.

The A&E analysis excludes the 58 workbook months before June 2015. Publisher Note 1.0 identifies November 2010 through May 2015 as estimates from weekly data. The forecast protocol records the original analysis cutoff and uses a broader description of the estimate period.

## Getting the files

Download them in your browser into the folders named in `data/sources.json` (`local_path`), then check them:

```powershell
cd pipeline
python -m wardline.cli audit-sources
```

The audit checks every file the register lists. Four of them (the A&E definitions, a methods note, a commentary and a retired monthly series) are not needed to build the bundles; until you fetch them too, the audit reports them as missing.

The publishers' pages may show an automated bot check. Use your own browser; the pipeline does not try to get past such checks.

Publishers revise these series. A newer edition will have a different fingerprint and the pipeline will refuse it until it is registered deliberately (`python -m wardline.cli register --help`).

## What was not available

Monthly hospital episode tables for earlier years were not retrieved, so no multi-year analysis of FAEs is made.
