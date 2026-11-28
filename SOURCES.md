# SOURCES

Audit date: **2026-11-24** · Auditor: project team, AI-assisted (see README) · Machine-readable twin: [`data/sources.json`](data/sources.json)
The [source registry](data/sources.json) records retrieval status and file fingerprints. See the [data sources guide](docs/DATA_SOURCES.md) for reproduction steps.

## 0. Bottom line

| Question | Answer (with evidence) |
|---|---|
| Real NHS data retrieved? | **Yes — one file**: the 2025-26 annual *Summary Tables* workbook, parsed and reconciled (§1–§7). |
| Monthly FAE data exist in it? | **Yes, but for one fiscal year only** (Summary table 3: April 2025 – March 2026, 12 rows). Not a multi-year monthly series. |
| Multi-year monthly series retrieved? | **No — BLOCKED.** Every landing page that carries attachment URLs is behind a Cloudflare interactive challenge (§8). Nothing was fabricated. |
| Seasonality (recurrence across years) establishable from retrieved data? | **No.** 1 comparable year < two comparable years needed to assess recurrence. Seasonal view runs in descriptive mode until more monthly years are acquired. |
| Forecast readiness? | **Fails** (12 monthly observations < 36 required, `docs/04-ANALYTICS-ML.md`). Forecast stays disabled. |
| Do the prototype's annual headline cards match the source? | **All numeric headline values match** (7 of 9 rows in §6); 1 narrative sentence cannot be verified at source (summary report blocked); 1 prototype caveat is unnecessary. |
| Licence | Open Government Licence v3.0 (workbook title sheet). Attribution to NHS England HES required; logos excluded. |

## 1. Retrieved source — SRC-1

| Field | Value |
|---|---|
| Source ID | `NHS-ANNUAL-2526-SUMMARY-TABS` |
| Title (Title sheet A8) | *Hospital Admitted Patient Care and Adult Critical Care Activity: Summary table - 2025-26* |
| Publisher / author | NHS England — Secondary Care Open Data and Publications (Title sheet A26) |
| Publication date | 24 September 2026 (Title sheet A10). HTTP `Last-Modified` 22 Sep 2026 10:53:11 GMT |
| URL | `https://files.digital.nhs.uk/94/B80261/hosp-epis-stat-admi-summary-tabs-2025-26.xlsx` (the prototype's URL — still valid 2026-11-24; not assumed permanent) |
| File | `hosp-epis-stat-admi-summary-tabs-2025-26.xlsx` · 99,129 bytes · ZIP signature `50 4B 03 04` · `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet` |
| SHA-256 | `8E1C131D37DF0E5463C2C2836425B8D18A7B6AB2A23C1C599239B5144F255C8F` |
| Retrieved | 2026-11-24T10:05:56Z → `data/raw/nhs-annual-2025-26/` (git-ignored, immutable) |
| Geography | England — NHS hospitals + NHS-funded independent-sector activity (every table header) |
| Release status | **UNVERIFIED.** The workbook never says "final" or "provisional". Needs the (blocked) *About this publication* page. Until then the mode label is `official_final (pending confirmation)`. |
| Rounding / suppression | None stated anywhere in the workbook (case-insensitive scan for round/suppress/provisional/final/revis returned no caveat text). Counts are exact integers as published. |
| Reuse | **OGL v3.0** — free re-use in any format, excluding logos (Title sheet A34). UI, exports and report must credit NHS England / HES (§10) and must not use the NHS logo. |

### Workbook inventory (10 sheets, all visible, 0 hidden)

| Sheet | Dimension | Content (grain) | Periods | Breakdown |
|---|---|---|---|---|
| Title sheet | A8:I45 | provenance, licence, contacts | — | — |
| Contents | A3:L40 | table of contents | — | — |
| **Summary table 1** | A3:L27 | FCEs, FAEs, FAEs by **Elective** and **Emergency** (no "Other" column) | FY 2016-17 … 2025-26 (10) | admission method (2 of 3) |
| **Summary table 2** | A3:N33 | FCEs by 5-year age band × sex | FY 2025-26 | age (19 bands + Unknown) × Male/Female |
| **Summary table 3** | A3:L32 | **FAEs by calendar month** × admission method | Apr 2025 – Mar 2026 (12) | Elective / Emergency / **Other** + FAEs total |
| **Summary table 4** | A3:P39 | FAEs by ethnicity (with ONS population + rate/100k); FAEs by IMD decile × admission method (+ rate) | FY 2025-26 | ethnicity (5 + Unknown); IMD decile (10) × Emergency/Elective/Other |
| **Summary table 5** | A3:L23 | FCEs by patient classification | FY 2016-17 … 2025-26 (the *Contents* sheet says "2015-16 to 2025-26" but the first data row is 2016-17 — a source labelling inconsistency; the data win) | Ordinary / Day case (count + share) |
| Summary table 6 | A3:L22 | adult critical-care records | FY 2016-17 … 2025-26 | — |
| Summary table 7 | A3:I36 | critical-care records by age × sex | FY 2025-26 | age (19 + Unknown) × Male/Female |
| Summary table 8 | A3:O22 | critical-care records + mean LOS by start day / discharge day | FY 2025-26 | day of week |

Not in this workbook (annual publication *attachments* mentioned in public search snippets but **not retrieved**): ICB-of-responsibility,
primary/secondary diagnosis, external-cause and provider tables; specialty counts. Specialty and diagnosis views are therefore **unavailable**.

## 2. Data dictionary (as observed, not assumed)

| Term | Meaning in the source | Rules for Wardline |
|---|---|---|
| **FAE** | Finished Admission Episode (ST1/ST3/ST4) | Count of admission episodes, **not** unique patients. 2025-26 = **18,466,126**. |
| **FCE** | Finished Consultant Episode (ST1/ST2/ST5) | Separate measure; 2025-26 = **22,627,070**. Never conflate with FAE or people. |
| Critical care record | Adult critical care records (ST6–ST8) | Third measure; kept out of admissions. |
| Fiscal year | `2025-26` = 1 April 2025 – 31 March 2026 | Labels are strings; FY ≠ calendar year. |
| Month (ST3) | Month **names only** ("April" … "March"), no year | Year must be derived from the FY: Apr–Dec → 2025, Jan–Mar → 2026. Mapping rule is part of the parser contract. |
| Admission method | `Elective`, `Emergency`, `Other` (ST3, ST4 IMD); only `Elective`/`Emergency` in ST1 | Code-level definitions (HES Data Dictionary) **not retrieved** — category membership unverified. "Other" in ST3 reconciles exactly with `FAEs − Elective − Emergency`, i.e. it behaves as a residual. |
| Age band | ST2 uses `0 - 4` (spaces); ST7 uses `0-4` (no spaces); both end `90+` and `Unknown` | Normalise spacing in the parser; `Unknown` is a category, not null. |
| Sex | Male, Female only | ST2/ST7 totals are below the headline totals (§5) because some episodes are in neither column; *why* is not stated in the workbook (likely other/unknown sex — inference). |
| `-` (ST4 ONS population for Unknown ethnicity) | source "not applicable" marker | Parse as `not_applicable`, never `0`. |
| ST5 shares | 2019-20 stored as `0.644/0.356` (3 dp); other years unrounded | Compute shares from counts; do not trust the stored shares. |

## 3. Sample rows (aggregates only)

ST3 *FAEs by month and admission method, 2025-26* (rows 13–15 and total):

| Month | FAEs | Elective | Emergency | Other |
|---|---:|---:|---:|---:|
| April | 1,508,290 | 813,815 | 537,560 | 156,915 |
| May | 1,553,873 | 836,990 | 553,237 | 163,646 |
| June | 1,543,814 | 841,665 | 543,669 | 158,480 |
| **Total** | **18,466,126** | **10,012,719** | **6,542,854** | **1,910,553** |

ST1 *2025-26 vs 2024-25*: FCEs 22,627,070 vs 22,555,615; FAEs 18,466,126 vs 18,468,856; Elective 10,012,719 vs 9,960,610; Emergency 6,542,854 vs 6,614,976.

## 4. Availability matrix (what each view can honestly show today)

| Measure × dimension | 2016-17 … 2024-25 | 2025-26 annual | Apr 2025 – Mar 2026 monthly | Other months / years |
|---|:---:|:---:|:---:|:---:|
| FAE total | ✅ annual (ST1) | ✅ | ✅ (ST3) | ❌ blocked |
| FCE total | ✅ annual (ST1) | ✅ | ❌ | ❌ |
| FAE × admission method | ◐ Elective + Emergency only (ST1) | ✅ (ST1; ST3/ST4 incl. Other) | ✅ (ST3) | ❌ |
| FCE × age × sex | ❌ | ✅ (ST2) | ❌ | ❌ |
| FAE × ethnicity / IMD | ❌ | ✅ (ST4) | ❌ | ❌ |
| FCE × ordinary/day case | ✅ annual (ST5) | ✅ | ❌ | ❌ |
| Critical-care records | ✅ annual (ST6) | ✅ (ST6–ST8) | ❌ | ❌ |
| FAE × specialty / diagnosis / provider / ICB | ❌ not retrieved | ❌ not retrieved | ❌ | ❌ |
| **Joint** age × sex × month, age × method, etc. | ❌ **no joint source — must not be constructed** | | | |

✅ retrieved & parsed · ◐ partial · ❌ unavailable (blocked or absent). Cross-tabulating independent marginals is prohibited by the project's rules.

## 5. Reconciliation — what the numbers say about the source itself

The reconciliation asserts the sheet layout first (exit 2 on drift), then runs **33 assertions** that can fail: **29 hold**, and **4 relationships do not hold** — documented source gaps, reported not corrected, each with its exact size pinned by an additional assertion (included in the 29). **0 unexpected failures.** A further 22 *informational values* (daily rates, deltas, shares) are printed but are **not counted as checks** because they cannot fail.
**Mutation test:** on temp copies, 5 deliberate one-cell edits (ST3 ±1, ST1 +1, ST2 +1, ST5 +1) are each caught with exit 3, a renamed header is caught as layout drift (exit 2), and the unmodified copy passes (exit 0). The raw file's SHA-256 was unchanged afterwards.

| Relationship | Result | Consequence for Wardline |
|---|---|---|
| ST1 `Elective + Emergency = FAE` | ❌ residual **1,910,553** (2025-26); 1.73–1.99 million every year | Admission-method categories in ST1 are **not exhaustive**. Use published totals; show "Other" only from ST3/ST4, labelled as published-residual. |
| ST2 `Total = ST1 FCE` | ❌ ST2 total 22,598,872 vs headline 22,627,070 (**28,198** FCEs missing) | Male + Female = Total, so these 28,198 FCEs are in neither column. **Inference, not stated by the source:** they are episodes whose sex is not recorded as male or female. Sex shares must state the ST2 denominator (female 54.928 % of ST2 total; 54.860 % of headline FCE — both display as 54.9 %). |
| ST4 `Σ IMD deciles = FAE` | ❌ 17,888,157 vs 18,466,126 (**577,969** unallocated) | Do not present IMD deciles as covering all FAEs; show the gap as "not allocated to a decile" or footnote it. |
| ST7 `Total = ST6` | ❌ 233,146 vs 234,806 (**1,660**) | Same pattern in critical care (Male + Female = Total; cause again an inference, not stated). State the ST7 denominator. |
| ST3 12 months → totals; E+E+O = FAEs each month; ST3 totals = ST1 2025-26 (FAE, Elective, Emergency) | ✅ all hold | ST3 is internally consistent and ties to ST1. |
| ST2 Σ ages = totals; ST4 ethnicity Σ = FAE; ST4 per-decile E+E+O = FAEs; ST5 Ordinary+Day = FCE (all 10 yrs); ST6 = ST8 totals; ST8 Σ days = total | ✅ all hold | — |

**Independent spot-checks** — PowerShell arithmetic on hand-typed source cells, a different runtime from the Python script
(script and output kept privately):
Oct 2025 `1,620,726 / 31 = 52,281.48`/day · Feb 2026 `1,441,869 / 28 = 51,495.32`/day · Aug 2025 `1,478,453 / 31 = 47,692.03`/day ·
Σ twelve months = 18,466,126 · ordinary share 61.404 % · female share 54.928 % · the three gaps 1,910,553 / 28,198 / 577,969 · 2.73× (20–39 F:M).
The same figures were also re-derived from the workbook by an independent verifier agent with its own code.

**A finding that shapes the product:** by *count*, the observed trough is **February** (1,441,869) and the peak **October** (1,620,726).
By *per-day rate* the peak is still October (52,281/day) but the trough is **August** (47,692/day). February's per-day rate (51,495) is
*above* the year's mean of 18,466,126 / 365 = 50,592/day, so its low count comes from having 28 days. This is why counts and rates are never
interchanged (`docs/04-ANALYTICS-ML.md`). It is one year, so it is descriptive only: no seasonal or causal claim.

## 6. Prototype headline verification

| Prototype card | Source value | Verdict |
|---|---|---|
| FAE 18.5m, −2,730 vs prior FY | 18,466,126; 18,466,126 − 18,468,856 = −2,730 (ST1) | ✅ |
| FCE 22.6m, +0.3 % | 22,627,070; +0.317 % (ST1) | ✅ |
| Critical-care records 234,806, −83 | 234,806; 234,806 − 234,889 = −83 (ST6) | ✅ |
| Ordinary 61.4 % / day case 38.6 % of FCEs | 13,893,847 / 22,627,070 = 61.404 %; 8,733,223 → 38.596 % (ST5) | ✅ |
| Female 54.9 %, 12.4 m | 12,413,116; 54.928 % of ST2 total (ST2) | ✅ (denominator = ST2 total, not headline FCE) |
| Largest age band 75–79, 2.3 m | 2,280,481 (ST2, largest *known* band) | ✅ |
| "Females 20–39 nearly three times males" | computed 2,814,795 / 1,031,102 = **2.73×** (ST2) | ◐ ratio consistent; the narrative sentence originates in the summary report, which is blocked — not verified at source |
| "Published 24 September 2026" | Title sheet A10 | ✅ |
| "Remaining share 45.1 % is a complement, not male-only" | Male count **is** published (10,185,756 = 45.07 % of ST2 total) | The caveat is unnecessary — Wardline will show the published male count |

## 7. What is **not** known yet (open questions)

| # | Question | Blocked by | Needed for |
|---|---|---|---|
| Q1 | Is the annual publication "final"? Revision policy? What does the **data quality note** (referenced on every table sheet: "see the data quality note accompanying this publication") say about coverage and coding? | *About this publication* page and data-quality note (gated; note not retrieved) | Mode label `official_final`; limitations text |
| Q2 | Code-level definitions of Elective/Emergency/Other | HES Data Dictionary / About page (gated) | Pathways view definitions; exclusivity proof |
| Q3 | Prior-year (2016-17 … 2024-25) monthly FAE × method tables *(and `NHS-MONTHLY-2627-JUL`, the newer provisional snapshot listed in `docs/DATA_SOURCES.md`, whose page existence is not independently confirmed)* | Prior annual workbooks' URLs (gated pages); 2024-25 confirmed to contain *"FAEs by Month and Admission Method, 2024-25"* per public search snippet | Seasonal recurrence, year-over-year, forecast readiness |
| Q4 | Provisional monthly open-data CSVs (incl. M13 full-year snapshots) | Gated landing pages | Cross-check; years not in annual tables; revision study |
| Q5 | Specialty / diagnosis / provider / ICB annual tables | Gated landing page attachment list | P1 views |

## 8. Why retrieval is blocked, and the manual acquisition procedure

`digital.nhs.uk` returns **HTTP 403 + Cloudflare "Just a moment…"** to scripted clients (honest UA, and the in-app browser alike). This is
bot detection; Wardline does not bypass or solve it, does not spoof a browser, and does not route through third-party mirrors.

**Human steps (≈10 minutes; a person passes the check normally in Chrome/Edge):**

1. Open the annual publication page and the monthly index (URLs in `data/sources.json`). On each, open the *Resources / Download* section.
2. **Easiest:** copy the attachment links (right-click → copy link address). They are on `files.digital.nhs.uk` and are *not* gated, so the pipeline can then
   download them with checksums. Put the list into `data/manual-urls.txt`.
3. **Alternative:** save the files yourself into a **new, empty** folder per publication under `data/raw/` (e.g. `data/raw/nhs-annual-2024-25/`) and register each file with `python -m wardline.cli register`, giving the publication, release date and page URL.
4. Priority targets: (a) **Summary Tables workbook for 2024-25, 2023-24, 2022-23, 2021-22, 2019-20, 2018-19** (each should contain *FAEs by Month and Admission Method*); (b) the **M13** provisional monthly snapshots (April–March) and their open-data CSV; (c) *About this publication* text for 2025-26 (final status, admission-method definitions); (d) any specialty/diagnosis attachments.
5. Until then: the Overview, Patients, Pathways and Evidence views run on **real 2025-26 annual data**; Seasonal runs **descriptively on 12 real months**; Forecast is **disabled**; a clearly labelled **fixture mode** remains available for UI/testing only.

## 9. Sources discovered but deliberately not used

| Source | Reason |
|---|---|
| `data.gov.uk` catalogue → 37 legacy `hscic.gov.uk` CSVs (Apr 2013 – May 2016) | Stale (catalogue date 2/2018), different layout, not comparable, provisional; not downloaded |
| `nhsd-proxy.openprescribing.net` (mirror of NHS pages) | Third party, not NHS-controlled; breaks provenance; routes around NHS bot controls |
| `gov.uk` statistics release-calendar pages | Announcements only; no attachments |

## 10. Mandatory attribution (for UI, exports, report)

> Contains public sector information licensed under the Open Government Licence v3.0. Source: Hospital Episode Statistics (HES), NHS England — *Hospital Admitted Patient Care and Adult Critical Care Activity, 2025-26*, published 24 September 2026. Wardline is an independent educational project and is not endorsed by NHS England. Counts are episodes, not unique patients.
