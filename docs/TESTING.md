# Testing

## Front end

```powershell
cd frontend
npm run lint
npm run typecheck
npm test
npm run test:e2e
```

`test:e2e` runs in Microsoft Edge against two production builds:

* the ordinary one, served on port 4173: every view for console errors, overflow at ten widths, automated accessibility scans in four themes, Windows high contrast, layout stability, presentation mode and keyboard behaviour; and the public handbook opened from disk;
* the GitHub Pages one (sub-path `/wardline-nhs/`, hash routes), served on port 4175 the way Pages serves it: the skip link on several routes, deep links and reload, and the handbook online.

Set `WARDLINE_E2E_PORT` and `WARDLINE_PAGES_PORT` if Windows reserves those ports. Set `WARDLINE_PAGES_DIST` to test an already built Pages site instead of building one.

## Pipeline

```powershell
cd pipeline
..\.venv\Scripts\python.exe -m pytest -q
..\.venv\Scripts\python.exe -m ruff check .
..\.venv\Scripts\python.exe -m mypy
```

Tests that compare with the raw files are **skipped** when those files are absent; a pass with skips does not check them. Place the files first ([DATA_SOURCES.md](DATA_SOURCES.md)) to run everything.

## Repository checks

`python tools/release/check_docs.py .` (also part of the pipeline tests) fails on a broken link, anchor or file path in the documentation. `pipeline/tests/test_workflows.py` fails if the deployment workflow could publish without every check passing.

## What the tests do not cover

Screen readers, real browser zoom, Firefox and Safari, real phones, a real run of the workflow on GitHub (until the repository exists), and whether the interpretation in the text is right.
