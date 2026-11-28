# Architecture

```
public NHS files (not in the repository)      data/sources.json (size, SHA-256, licence, URL)
        │                                              │
        ▼                                              ▼
pipeline/wardline  (Python, runs offline)   refuses a file that does not match its record
   HES:    ingest -> schema -> normalize -> derive -> validate -> export
   series: ae_series -> seasonal -> forecast -> series_export
        │
        ▼
frontend/public/data/official/   and   frontend/public/data/ae/    (static JSON + manifest of SHA-256)
        │
        ▼
frontend (React + TypeScript, Vite)  re-hashes every file and validates every row before drawing
```

* **No server, database or API.** The application is static files. It makes no request to any other origin.
* **Fail closed.** A moved column, a changed file, a total that does not add up or a hash mismatch stops the step. Nothing falls back to a default or an invented value.
* **Two bundles.** Each has its own schema, loader and limitations. Views that use the second series load it only when opened.

## Source layout

| Path | Contents |
|---|---|
| `pipeline/wardline/` | `sources`, `fetch`, `ingest`, `schema`, `normalize`, `derive`, `validate`, `export` (hospital episodes); `ae_series`, `seasonal`, `forecast`, `series_export` (series); `cli` |
| `pipeline/tests/` | Unit and mutation tests; some need the raw files and skip without them |
| `frontend/src/data/` | `bundle.ts`, `schema.ts`, `dataset.ts` (hospital episodes); `series.ts` (series) |
| `frontend/src/features/` | One folder per view, and the presentation mode |
| `frontend/src/charts/` | SVG and HTML chart components |
| `contracts/` | JSON schema of the hospital episode bundle and the documented source gaps |

The pipeline writes deterministic output: the same input and the same `--generated-at` value give byte-identical files.
