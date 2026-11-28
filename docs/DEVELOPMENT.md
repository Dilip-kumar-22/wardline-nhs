# Development

## Requirements

* Node.js 24 and npm
* Python 3.13 (only for the data pipeline)
* Microsoft Edge for the browser tests (set `WARDLINE_BROWSER_CHANNEL=chrome` or `chromium` for another)

Commands below are for PowerShell on Windows, from the repository root.

## Front end

```powershell
cd frontend
npm ci
npm run dev
```

## Pipeline

```powershell
py -3.13 -m venv .venv
```

Use pip 26.2 or later (earlier versions mishandle some package addresses, CVE-2026-13346):

```powershell
.\.venv\Scripts\python.exe -m pip install --upgrade "pip>=26.2"
```

```powershell
.\.venv\Scripts\python.exe -m pip install -r pipeline\requirements.lock
```

```powershell
.\.venv\Scripts\python.exe -m pip install --no-deps -e pipeline
```

With the raw files in place ([DATA_SOURCES.md](DATA_SOURCES.md)), rebuild the bundles:

```powershell
cd pipeline
..\.venv\Scripts\python.exe -m wardline.cli build --mode official --out ..\frontend\public\data\official --generated-at 2026-11-27T06:29:50Z
```

```powershell
..\.venv\Scripts\python.exe -m wardline.cli build --mode series --generated-at 2026-11-26T15:47:24Z
```

The same timestamps reproduce the committed files byte for byte.

## Conventions

* Every figure states source, measure, period, filters and data status.
* No request leaves the application's own origin; fonts are bundled.
* New behaviour needs a test; a data change needs a rebuilt bundle.
