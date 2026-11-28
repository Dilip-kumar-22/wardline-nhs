# Deployment

The application is static files; any static web server can host `frontend/dist`.

## Local production build

```powershell
cd frontend
npm run build
```

```powershell
npm run preview
```

## A sub-path (GitHub Pages)

GitHub Pages serves a project site under `/<repository>/` and cannot rewrite unknown paths to `index.html`. Build with the base path and hash routes:

```powershell
$env:WARDLINE_BASE = '/wardline-nhs/'; $env:WARDLINE_ROUTER = 'hash'; npm run build
```

Routes then look like `/wardline-nhs/#/seasonal`. The handbook is at `/wardline-nhs/handbook.html`.

Check such a build locally before enabling anything (serves it the way Pages does, with no rewrite of unknown paths):

```powershell
node ../tools/release/pages-smoke.mjs dist /wardline-nhs/ .
```

The browser tests also build this variant and test it (`npm run test:e2e`, project `pages-site`).

## Deploying with GitHub Actions

`.github/workflows/ci.yml` runs every check on each push and pull request. It does **not** deploy then.

To deploy, after Pages has been enabled with source **GitHub Actions** in the repository settings, a maintainer opens **Actions → checks and deploy → Run workflow** on `main` and ticks **deploy**. Deployment starts only if the front-end, pipeline, site-build and browser jobs of that same run all pass, and it publishes the very site artifact the browser job tested; nothing is rebuilt. These rules are tested in `pipeline/tests/test_workflows.py`.

Hosted runs cannot rebuild the data from the publishers' raw files, which are not in the repository. They check the committed data bundles against their manifests.

To go back to an earlier version, revert the change on `main` and run the workflow again.

## After deploying

Open every view, check that no figure shows a data error, and compare one headline value with the source file.
