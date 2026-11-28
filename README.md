# Wardline: hospital admission activity and seasonal demand in England

A research dashboard and data pipeline built on published NHS England statistics, made for a university course project.

**Wardline is not clinical software, does not describe individual patients and is not endorsed by NHS England.** Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

## Two datasets, never combined

| Dataset | What it counts | Coverage used | Used for |
|---|---|---|---|
| Hospital Episode Statistics, admitted patient care summary tables 2025-26 | Finished admission episodes, finished consultant episodes, critical-care records | Annual totals for ten years; monthly values for 2025-26 only | Description. **Not forecast** |
| Monthly A&E attendances and emergency admissions (October 2026 edition) | Emergency admissions returned by providers | June 2015 to October 2026 | Recurring monthly pattern and a forecast test |

An episode is not a person, and the two collections are not the same measure.

## What it shows

* In 2025-26, February had the fewest admission episodes by count, but August had the fewest per calendar day.
* In the emergency admissions series, over seven comparable years outside the 2020-21 disruption, August was below its moving-average trend every time and November above it every time.
* A forecasting protocol written before evaluation chose ridge regression. On later, unseen months it **did not beat** the simplest seasonal baseline (average error 7,247 against 6,047 admissions a month).

Each figure in the application states its source, measure, period and limits, and offers the same numbers as a table and CSV.

## Run it

Needs Node.js 24 and a Chromium-based browser.

```powershell
cd frontend
npm ci
npm run dev
```

Then open the address it prints (usually `http://localhost:5173`). The data bundles are included; Python is needed only to rebuild them. See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Documents

| Document | Contents |
|---|---|
| [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | What each view and the presentation mode do |
| [docs/METHODOLOGY.md](docs/METHODOLOGY.md) | Measures, calculations, seasonal description, forecast protocol |
| [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) | Files used, where they come from, fingerprints |
| [docs/DATA_DICTIONARY.md](docs/DATA_DICTIONARY.md) | Fields and columns |
| [docs/LIMITATIONS.md](docs/LIMITATIONS.md) | What the project cannot say |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | How the parts fit together |
| [docs/TESTING.md](docs/TESTING.md) | The checks and how to run them |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Building the static site |
| `frontend/public/handbook.html` | The full handbook, a single file that works offline |

## AI assistance

Claude provided substantial assistance with the original implementation, tests and documentation. Codex assisted with engineering review, targeted code and documentation fixes, verification and release preparation. The project maintainers are responsible for the published work.

## Licence

The project's own code and documentation are available under the [MIT License](LICENSE).

The licence does **not** cover material that belongs to others:

* NHS England data and publications, and the data bundles derived from them: Open Government Licence v3.0 (logos excluded);
* the libraries and fonts the application and handbook include, which keep their own licences ([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); every build writes their texts to `third-party-licences.txt`).
