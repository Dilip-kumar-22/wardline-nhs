"""Export the second data bundle: monthly emergency admissions, their multi-year description and the forecast evaluation.

Same contract as the HES bundle (ADR-013/014): deterministic JSON, per-file SHA-256 in a manifest written last, nothing
written unless every check holds. Kept in its own directory with its own manifest so the two measures can never be mixed.
"""

from __future__ import annotations

import hashlib
import json
import os
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from . import __version__
from .ae_series import MEASURES, SCHEMA_KEY, SeriesError, SeriesExtraction, load_ae
from .export import BuildError, dumps, dumps_rows
from .forecast import ForecastError, evaluate
from .seasonal import analyse
from .sources import Source, load_manifest

SERIES_SCHEMA_VERSION = "1.1"  # 1.1: trend-adjusted seasonal index (ADR-022)
KIND = "emergency-admissions-monthly"
DATA_FILES = ("analysis.json", "forecast.json", "observations.json", "validation.json")
PROTOCOL = "docs/12-FORECAST-PROTOCOL.md"
TARGET_MEASURE = "EA_TOTAL"

LIMITATIONS = [
    "This is the NHS England monthly A&E collection, not Hospital Episode Statistics. Its emergency admissions are not the HES finished admission episodes and the two are never added or compared as one measure.",
    "Counts of admissions returned by providers, not of unique patients; England only.",
    "Seasonal comparisons are against a centred 12-month moving average: the first and last six months have no value, and months within six months of the disruption are left out of the main summaries.",
    "The series starts in June 2015. The 58 earlier workbook months are excluded. The publisher identifies November 2010 to May 2015 as estimated from weekly data.",
    "Values are as published and revised in the file used, not as first published; the publisher revises material errors twice a year.",
    "March 2020 to March 2021 is treated as COVID-19 disruption and shown separately.",
    "How same-day emergency care is recorded has been changing; its effect on this series has not been quantified.",
    "Descriptive patterns do not establish causes. Forecast values are model extrapolations, not NHS forecasts and not operational advice.",
]


@dataclass(frozen=True)
class SeriesBuild:
    out_dir: Path
    manifest: dict[str, Any]
    extraction: SeriesExtraction


def _source(sources: list[Source]) -> Source:
    chosen = [s for s in sources if s.is_retrieved and s.record.get("schema") == SCHEMA_KEY]
    if len(chosen) != 1:
        raise BuildError(
            f"expected exactly one retrieved source with schema {SCHEMA_KEY!r}, found {len(chosen)}"
        )
    return chosen[0]


def payloads(extraction: SeriesExtraction, source_id: str, protocol_sha256: str) -> dict[str, str]:
    head = {"schema_version": SERIES_SCHEMA_VERSION, "source_id": source_id, "kind": KIND}
    totals = extraction.values(TARGET_MEASURE)
    analysis = analyse(totals)
    forecast = evaluate(totals)
    forecast["protocol_sha256"] = protocol_sha256
    return {
        "analysis.json": dumps({**head, "measure": TARGET_MEASURE, **analysis}),
        "forecast.json": dumps({**head, "measure": TARGET_MEASURE, **forecast}),
        "observations.json": dumps_rows(head, [o.to_json() for o in extraction.observations]),
        "validation.json": dumps({**head, "assertions": list(extraction.checks)}),
    }


def build_series(repo_root: Path, out_dir: Path, generated_at: str) -> SeriesBuild:
    try:
        _policy, sources = load_manifest(repo_root / "data" / "sources.json")
        source = _source(sources)
        extraction = load_ae(source, repo_root)
        protocol = (repo_root / PROTOCOL).read_bytes().replace(b"\r\n", b"\n")
        protocol_sha = hashlib.sha256(protocol).hexdigest().upper()
        files = payloads(extraction, source.source_id, protocol_sha)
    except (SeriesError, ForecastError, ValueError, OSError) as exc:
        raise BuildError(f"{type(exc).__name__}: {exc}") from exc

    record = source.record
    analysis = json.loads(files["analysis.json"])
    manifest: dict[str, Any] = {
        "schema_version": SERIES_SCHEMA_VERSION,
        "kind": KIND,
        "dataset_id": f"wardline-ae-emergency-admissions-to-{extraction.last}",
        "generated_at": generated_at,
        "parser_version": f"wardline-pipeline {__version__}",
        "source": {
            "source_id": source.source_id,
            "publication_title": record["publication_title"],
            "publisher": record["publisher"],
            "release_date": extraction.published,
            "filename": record["filename"],
            "sha256": str(record["sha256"]).upper(),
            "bytes": record["bytes"],
            "attachment_url": record["attachment_url"],
            "publication_url": record["publication_url"],
            "accessed_utc": record["accessed_utc"],
            "licence": record["license"]["name"],
            "licence_url": record["license"]["url"],
            "geography": record["geography"],
        },
        "coverage": {
            "from": extraction.first,
            "to": extraction.last,
            "months": len(extraction.values(TARGET_MEASURE)),
            "estimated_months_excluded": extraction.estimated_months_excluded,
            "complete_fiscal_years": analysis["all_complete_years"],
            "measure": TARGET_MEASURE,
        },
        "definitions": MEASURES,
        "limitations": LIMITATIONS,
        "validation": {
            "assertions": len(extraction.checks),
            "hold": sum(1 for c in extraction.checks if c["status"] == "holds"),
        },
        "files": [
            {
                "name": name,
                "sha256": hashlib.sha256(text.encode("utf-8")).hexdigest().upper(),
                "bytes": len(text.encode("utf-8")),
            }
            for name, text in sorted(files.items())
        ],
    }
    manifest_text = dumps(manifest)

    tmp = out_dir.parent / f".{out_dir.name}.tmp-{os.getpid()}"
    if tmp.exists():
        shutil.rmtree(tmp)
    tmp.mkdir(parents=True)
    try:
        for name, text in files.items():
            (tmp / name).write_bytes(text.encode("utf-8"))
        (tmp / "manifest.json").write_bytes(manifest_text.encode("utf-8"))
        out_dir.mkdir(parents=True, exist_ok=True)
        for name in (*files, "manifest.json"):
            os.replace(tmp / name, out_dir / name)
        for stale in out_dir.iterdir():
            if stale.is_file() and stale.name not in {*files, "manifest.json"}:
                stale.unlink()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return SeriesBuild(out_dir, manifest, extraction)
