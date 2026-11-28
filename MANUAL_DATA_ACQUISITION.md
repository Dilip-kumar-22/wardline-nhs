# MANUAL DATA ACQUISITION — what Wardline still needs from NHS England

Prepared 2026-11-24 (Mission 02). Companion to [SOURCES.md](SOURCES.md) §7–§8 and [data/sources.json](data/sources.json). **Status: the only NHS file held is the 2025-26 annual workbook. Everything below is outstanding.**

## 1. Why this is manual

`digital.nhs.uk` publication pages return a Cloudflare interactive challenge (HTTP 403, "Just a moment…") to scripted clients and to the in-app browser. The attachment URLs on `files.digital.nhs.uk` are **not** gated, but they are only discoverable from those pages. Wardline will not solve or bypass the challenge, spoof a browser, or use third-party mirrors. A person opening the page in an ordinary browser passes normally.

Official routes already exhausted (no attachment links): GOV.UK content API and release pages (they carry only a link back to the gated NHS page), the data.gov.uk catalogue (legacy 2013–16 CSVs only). The GOV.UK API **was** useful for one thing: it verifies the exact official NHS page URL of each monthly snapshot (§3).

## 2. Two ways to hand files over (either is fine)

**A. Paste the attachment links (easiest, ≈ 1 minute per page).** On each page below, find *Resources / Download*, right-click each `.xlsx` / `.csv` / `.zip` → *Copy link address*. Paste them into the chat, or into `data/manual-urls.txt` (one URL per line; `#` starts a comment). Links must be `https://files.digital.nhs.uk/…`. Wardline then downloads them with an allow-listed host, a size limit, a content-type and file-signature check, and a SHA-256 that is recorded in the manifest.

**B. Save the files yourself.** Create a **new, empty** folder per publication under `data/raw/` and save the files into it **without renaming**:
```
data/raw/nhs-annual-2024-25/            <- Summary Tables workbook(s) for 2024-25
data/raw/nhs-monthly-m13-2023-24/       <- every attachment of that M13 page
data/raw/nhs-annual-2025-26-about/      <- saved "About this publication" page (PDF or HTML)
```
Then tell Wardline the publication title, release date and page URL. Do not edit, re-save in Excel, or convert files: the SHA-256 must match what NHS published.

Why a new folder per publication: each folder is one immutable, hash-recorded source. Raw files are git-ignored (public data, but provenance lives in `data/sources.json`).

## 3. What is needed, in priority order

*URL status*: **VERIFIED** = returned by the official GOV.UK content API on 2026-11-24; **LISTED** = appeared in public search results, page not opened; **PATTERN** = inferred from the verified pattern and **not confirmed**. Expected filenames are **PATTERN** unless the file is already held.

`P` = `https://digital.nhs.uk/data-and-information/publications/statistical`

### Tier 1 — essential (unlocks seasonality, year-over-year and the forecast readiness check)

| # | Publication | Period | Official page | URL status | Expected attachment | Why it matters |
|---|---|---|---|---|---|---|
| E1 | *Hospital Admitted Patient Care and Adult Critical Care Activity* — Summary Tables | FY 2024-25 | `P/hospital-admitted-patient-care-activity/2024-25` | LISTED (child pages `/2024-25/summary-reports---admitted-patient-care` and `/about-this-publication` seen) | `hosp-epis-stat-admi-summary-tabs-2024-25.xlsx` (PATTERN, from the held 2025-26 file) | A public search snippet says it contains *"FAEs by Month and Admission Method, 2024-25"*: a **second final monthly year**, comparable to the held one |
| E2 | same | FY 2023-24 | `P/hospital-admitted-patient-care-activity/2023-24` | PATTERN | `…-summary-tabs-2023-24.xlsx` (PATTERN) | third monthly year |
| E3 | same | FY 2022-23 | `P/hospital-admitted-patient-care-activity/2022-23` | PATTERN | `…-summary-tabs-2022-23.xlsx` (PATTERN) | fourth monthly year → **48 months with 2025-26**, above the 36-month forecast minimum |
| E4 | same publication, *About this publication* | FY 2025-26 | `P/hospital-admitted-patient-care-activity/2025-26/about-this-publication` | from `docs/DATA_SOURCES.md` (NHS-ABOUT-2526) | web page: save as PDF/HTML, or paste its text | Resolves **Q1** (is it "final"? revisions?), **Q2** (admission-method code definitions) and the data-quality note |
| E5 | *Provisional Monthly HES for APC, Outpatient and A&E* — M13 | Apr 2024 – Mar 2025 | `P/provisional-monthly-hospital-episode-statistics-for-admitted-patient-care-outpatient-and-accident-and-emergency-data/april-2024---march-2025-month-13` | LISTED | open-data CSV(s) and monthly report (names unknown until the page is opened) | fallback/cross-check for E1 if the annual workbook lacks monthly detail; **provisional**, not final |
| E6 | same series — M13 | Apr 2023 – Mar 2024 | `…/april-2023---march-2024-m13` | **VERIFIED** (first published 2024-06-13) | as E5 | as E5 for E2 |
| E7 | same series — M13 | Apr 2022 – Mar 2023 | `…/april-2022---march-2023-m13` | **VERIFIED** (published 2023-06-08; the earlier non-M13 page `…/april-2022---march-2023` was published 2023-05-18) | as E5 | as E5 for E3 |
| E8 | same series — M13 | Apr 2025 – Mar 2026 | `…/april-2025---march-2026-m13` (LISTED) and `…/april-2025---march-2026` (**VERIFIED**, published 2026-05-14) | mixed | as E5 | **revision study**: provisional M13 vs the held final 2025-26 months |

E1–E3 are the minimum for a multi-year monthly series. E5–E7 are only needed if E1–E3 do not contain the monthly table, or to quantify provisional-vs-final revision. **Never mix snapshots**: one coherent source per financial year is chosen and the rule is documented.

### Tier 2 — supplementary

| # | Publication | Period | Official page | URL status | Purpose |
|---|---|---|---|---|---|
| S1 | Annual Summary Tables workbook | FY 2021-22 | `P/hospital-admitted-patient-care-activity/2021-22` | PATTERN | longer annual/monthly history |
| S2 | same | FY 2019-20 | `P/hospital-admitted-patient-care-activity/2019-20` | PATTERN | pre-pandemic baseline |
| S3 | same | FY 2018-19 | `P/hospital-admitted-patient-care-activity/2018-19` | PATTERN | docs/DATA_SOURCES.md's target range starts here |
| S4 | same | FY 2020-21 | `P/hospital-admitted-patient-care-activity/2020-21` | PATTERN | pandemic year; for an explicitly labelled inclusion/exclusion sensitivity analysis (docs/04-ANALYTICS-ML.md) |
| S5 | M12/M13 snapshots | FY 2021-22 | `http://digital.nhs.uk/pubs/hesapr21mar22` and `…/pubs/m13hesapr21mar22` | **VERIFIED** (2022-05-17, 2022-06-21) | as above. Legacy short links; they redirect on the live site |
| S6 | M12/M13 snapshots | FY 2020-21 | `http://digital.nhs.uk/pubs/hesapr20mar21m12`, `…m13` | **VERIFIED** (2021-05-13, 2021-06-15) | pandemic sensitivity |
| S7 | M12/M13 snapshots | FY 2019-20 | `http://digital.nhs.uk/pubs/hesapr19mar20m12`, `…m13` | **VERIFIED** (2020-05-14, 2020-06-16) | pre-pandemic |
| S8 | M12/M13 snapshots | FY 2018-19 | `http://digital.nhs.uk/pubs/hesapr18mar19m12`, `…m13` | **VERIFIED** (2019-05-09, 2019-06-17) | pre-pandemic |
| S9 | Summary report — admitted patient care | FY 2025-26 | `P/hospital-admitted-patient-care-activity/2025-26/summary-reports---admitted-patient-care` | from `docs/DATA_SOURCES.md` | narrative for the sentences the prototype quotes (e.g. the sex/age maternity remark), which are unverified at source |
| S10 | HES Data Dictionary — Admission Method | n/a | `https://digital.nhs.uk/data-and-information/data-tools-and-services/data-services/hospital-episode-statistics/hospital-episode-statistics-data-dictionary` | **read from the held workbook** (Title sheet A23) | code-level definitions of elective / emergency / other |
| S11 | Annual publication "Resources" list (specialty, diagnosis, provider, ICB tables) | FY 2025-26 | `P/hospital-admitted-patient-care-activity/2025-26` | read from the held workbook (Title sheet B11) | unlocks the specialty/diagnosis/provider views (docs/ARCHITECTURE.md P1). Filenames unknown until the page is opened |

## 4. What happens when files arrive

1. Wardline records each file in `data/sources.json` (URL or page, SHA-256, bytes, retrieval time, licence) and runs `python -m wardline.cli audit-sources`.
2. The extractor maps the new workbook(s) with the same explicit, layout-asserted schema; any drift fails loudly instead of shifting columns.
3. The validated multi-year monthly series flows into the bundle. The **seasonal recurrence, year-over-year and forecast views unlock automatically** once the readiness checks pass (≥ 2 complete comparable years; ≥ 36 months for forecasting). Until then they show explicit unavailable states.
4. Final-vs-provisional, revisions and the selection rule are stated on the Data & methods view.

## 5. Current status (update as items arrive)

| # | Status | Date | Notes |
|---|---|---|---|
| (held) FY 2025-26 Summary Tables | **retrieved** | 2026-11-24 | `hosp-epis-stat-admi-summary-tabs-2025-26.xlsx`, SHA-256 `8E1C131D…5C8F` |
| E1 – E8 | outstanding | | |
| S1 – S11 | outstanding | | |

## 6. Cost of waiting

Nothing independent is blocked: the app, pipeline and views for the annual tables and the one real monthly year are built from the held file. What stays **unavailable by design** until E1–E3 arrive: recurring-seasonality claims, month-of-year profiles, year-over-year monthly change, a forecast, and any statement about long-term monthly patterns.
