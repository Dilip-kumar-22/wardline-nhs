# Wardline: run the application

This folder is the production build of Wardline: a static web application and its two verified data bundles. It needs no
installation and no internet connection.

**Wardline is an educational research project on published NHS England hospital activity. It is not clinical software and
is not endorsed by NHS England.** Contains public sector information licensed under the Open Government Licence v3.0.
Data: NHS England, *Hospital Admitted Patient Care and Adult Critical Care Activity: Summary table - 2025-26*, and the
*A&E Attendances and Emergency Admissions* monthly time series (October 2026). The two are never combined.

## Start it

Needs Python 3.9 or newer (from python.org). In a terminal opened in this folder:

```powershell
python serve.py
```

Then open `http://127.0.0.1:4173/` in Microsoft Edge or Google Chrome. For the full-screen presentation open
`http://127.0.0.1:4173/present?route=5` and press `F`.

To use another port: `python serve.py 8080`. Stop with Ctrl+C. The server listens on this computer only.

Do not open `index.html` by double-clicking it: the browser blocks the data files when a page is opened from disk, and
the application will show a data error instead of numbers. That is deliberate: it will not draw numbers it could not
verify.

## What you are running

| Item | Where |
|---|---|
| The application | `index.html` and `assets/` |
| The hospital episode data bundle (JSON files and a manifest with a SHA-256 for each) | `data/official/` |
| The monthly emergency admissions bundle, a separate measure | `data/ae/` |
| The handbook, one file that also works offline | `handbook.html` |
| The server | `serve.py` (Python standard library only) |
| Licences of the bundled libraries and fonts | `third-party-licences.txt` |
| The project's own licence (public edition) and what it does not cover | `LICENSE`, `THIRD_PARTY_NOTICES.md` |

The browser re-verifies the SHA-256 of every data file and a strict schema before it draws anything. If the application
shows an error about the data, a file was altered or damaged: extract the archive again.

## Build it yourself

The source archive (`wardline-source-*.zip`) rebuilds this from the publishers' files; its
`docs/DEVELOPMENT.md` gives the steps, and `SHA256SUMS.txt` lets you check what you were given.
