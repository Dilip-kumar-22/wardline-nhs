# Design decisions

This page summarizes the design choices behind the dashboard. See the [forecast protocol](12-FORECAST-PROTOCOL.md), [analysis specification](04-ANALYTICS-ML.md) and [3D investigation](11-THREE-D-INVESTIGATION.md) for the methods and evaluation.

| Number | Decision |
|---|---|
| ADR-002 | The dataset mode shown on screen is derived from the verified manifest, never set by hand |
| ADR-004 | The pipeline never tries to get past a publisher's bot protection; a person downloads those files |
| ADR-006 | Suppressed, missing and not-applicable cells are distinct and never read as zero |
| ADR-013 | Bundles are deterministic: the same input and build time give byte-identical files |
| ADR-020 | The monthly emergency admissions series is a second, separate bundle, never merged with hospital episodes |
| ADR-022 | Seasonal comparisons are against a centred 12-month moving average; an earlier version compared each month with its own year's average, which mistook growth for season |
| ADR-023 | Seasonal naive forward values are shown beside the chosen model's and preferred, because the model did not beat them on the holdout |

Three-dimensional views and a CSV importer were considered and deferred: a 3D surface would hide the small recurring differences behind the 2020 fall, and an importer would add a second, unverified data mode.
