# Data dictionary

## Hospital episode values (`frontend/public/data/official/observations.json`)

| Field | Meaning |
|---|---|
| `id` | Unique id from table, measure, unit, dimension, period and categories |
| `table` | Source summary table `ST1` to `ST8` |
| `measure` | What is counted; measures are never interchanged |
| `dimension`, `categories` | How the table splits the measure |
| `period_type`, `period` | Fiscal year (2025-26) or month (2025-08) |
| `value` | The published number; null unless `status` is `observed` (missing is never zero) |
| `status` | `observed`, `missing`, `suppressed` or `not_applicable` |
| `unit`, `row_kind`, `definition` | Unit; category or published total; description |
| `src` | Sheet, cell and headings in the workbook |

### Source columns

| Table | Block | Column | Header | Measure | Unit |
|---|---|---|---|---|---|
| ST1 | annual-headlines | B | FCEs | FCE | count |
| ST1 | annual-headlines | C | FAEs | FAE | count |
| ST1 | annual-headlines | D | Elective | FAE | count |
| ST1 | annual-headlines | E | Emergency | FAE | count |
| ST2 | fce-age-by-sex | B | Male | FCE | count |
| ST2 | fce-age-by-sex | C | Female | FCE | count |
| ST2 | fce-age-by-sex | D | Total | FCE | count |
| ST3 | fae-by-month-and-method | B | FAEs | FAE | count |
| ST3 | fae-by-month-and-method | C | Elective | FAE | count |
| ST3 | fae-by-month-and-method | D | Emergency | FAE | count |
| ST3 | fae-by-month-and-method | E | Other | FAE | count |
| ST4 | fae-by-ethnicity | B | FAEs | FAE | count |
| ST4 | fae-by-ethnicity | C | ONS Population | ONS_POPULATION | population |
| ST4 | fae-by-ethnicity | D | Admissions per 100k popn | FAE | per_100k |
| ST4 | fae-by-imd-decile | B | FAEs | FAE | count |
| ST4 | fae-by-imd-decile | C | ONS population | ONS_POPULATION | population |
| ST4 | fae-by-imd-decile | D | Admissions per 100k popn | FAE | per_100k |
| ST4 | fae-by-imd-decile | E | Emergency | FAE | count |
| ST4 | fae-by-imd-decile | F | Elective | FAE | count |
| ST4 | fae-by-imd-decile | G | Other | FAE | count |
| ST5 | fce-by-patient-class | B | Ordinary episodes | FCE | count |
| ST5 | fce-by-patient-class | C | Day Cases | FCE | count |
| ST5 | fce-by-patient-class | D | Ordinary episodes | FCE | proportion |
| ST5 | fce-by-patient-class | E | Day Cases | FCE | proportion |
| ST6 | critical-care-annual | B | Number of critical care records | CC_RECORDS | count |
| ST7 | critical-care-age-by-sex | B | Male | CC_RECORDS | count |
| ST7 | critical-care-age-by-sex | C | Female | CC_RECORDS | count |
| ST7 | critical-care-age-by-sex | D | Total | CC_RECORDS | count |
| ST8 | critical-care-start-day | B | Critical Care records | CC_RECORDS | count |
| ST8 | critical-care-start-day | C | Average length of stay | CC_AVG_LOS | days |
| ST8 | critical-care-discharge-day | D | Critical Care records | CC_RECORDS | count |
| ST8 | critical-care-discharge-day | E | Average length of stay | CC_AVG_LOS | days |

## Monthly emergency admissions (`frontend/public/data/ae/observations.json`)

Fields: `id`, `measure`, `period` (month), `days`, `value`, `status` (`reported`), `unit` (`count`), `src` (sheet, cell, header).

| Measure | Name | Meaning |
|---|---|---|
| `EA_OTHER` | Other emergency admissions | Emergency admissions not via A&E, for example direct from a GP or clinic. |
| `EA_TOTAL` | Total emergency admissions | Emergency admissions via A&E plus other emergency admissions, as returned by providers. A count of admissions, not of people, and not the HES finished admission episode. |
| `EA_VIA_AE` | Emergency admissions via A&E | Emergency admissions of patients leaving any A&E department type with an emergency admission code. |
| `EA_VIA_T1` | Via Type 1 A&E | Major, consultant-led, 24-hour A&E departments. |
| `EA_VIA_T2` | Via Type 2 A&E | Single-specialty A&E departments. |
| `EA_VIA_T34` | Via Type 3 and 4 | Other A&E departments, minor injury units and urgent treatment centres. |

`analysis.json` holds per-day rates, the moving-average trend and seasonal index per month, and season and
month profiles; `forecast.json` holds the evaluation described in `12-FORECAST-PROTOCOL.md`.
