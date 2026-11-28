"""Bundle export: deterministic JSON the frontend validates and hash-checks before showing anything.

Deterministic = sorted keys, stable row order, LF newlines, no timestamps inside data files. The only time-varying
value is `manifest.generated_at` (documented, injectable). The build fails closed: if any validation assertion fails
unexpectedly, NOTHING is written.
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
from .derive import Derived, derive_all
from .ingest import WorkbookIdentity, open_verified_workbook
from .normalize import Extraction, extract
from .sources import load_manifest
from .validate import ValidationReport, validate

BUNDLE_SCHEMA_VERSION = "1.0"
SCHEMA_KEY = "hes-annual-summary-tables"
DATA_FILES = ("observations.json", "derived.json", "definitions.json", "validation.json")


class BuildError(RuntimeError):
    """The bundle could not be built (verification, extraction or validation failed). Nothing was written."""


# Plain-language glosses written by Wardline. They are NOT quotations of NHS definitions (the HES Data Dictionary was
# not retrievable: SOURCES.md Q2); each says so. They contain no published values.
DEFINITIONS: dict[str, Any] = {
    "measures": {
        "FAE": {
            "name": "Finished admission episode",
            "gloss": "A count of hospital admissions. It is not a count of unique patients: one person admitted twice is two admissions.",
            "not": ["unique patients"],
        },
        "FCE": {
            "name": "Finished consultant episode",
            "gloss": "A count of periods of care under one consultant. A single admission may involve more than one consultant, so FCEs exceed FAEs. It is not a count of unique patients.",
            "not": ["unique patients", "admissions"],
        },
        "CC_RECORDS": {
            "name": "Adult critical care records",
            "gloss": "Records the source categorises as critical care. A separate measure from admissions and episodes.",
            "not": ["admissions", "unique patients"],
        },
        "CC_AVG_LOS": {
            "name": "Average critical-care length of stay",
            "gloss": "Average length of stay in days, as published by NHS England for critical-care records.",
            "not": [],
        },
        "ONS_POPULATION": {
            "name": "ONS population",
            "gloss": "The Office for National Statistics population NHS England uses as the denominator of the published rates. It is not an activity measure.",
            "not": ["activity"],
        },
    },
    "categories": {
        "admission_method": {
            "elective": "Planned admission (NHS label 'Elective'). Code-level membership not retrieved (Q2).",
            "emergency": "Unplanned admission (NHS label 'Emergency'). Code-level membership not retrieved (Q2).",
            "other": "NHS label 'Other', published in ST3 and ST4. In ST3 it equals FAE minus Elective minus Emergency exactly, so it behaves as the remainder. Code-level membership not retrieved (Q2).",
            "other_residual": "DERIVED by Wardline for years where ST1 publishes only Elective and Emergency: FAE - Elective - Emergency. Not a published category.",
        },
        "sex": {
            "male": "Published column",
            "female": "Published column",
            "total": "Male + Female only. The publication's headline total is larger than this; the source does not say why.",
        },
        "patient_class": {"ordinary": "Ordinary (inpatient) episodes", "day_case": "Day-case episodes"},
        "imd_decile": {"1": "Most deprived 10% of areas", "10": "Least deprived 10% of areas"},
    },
    "caveats": [
        "Episodes and admissions are not unique patients; aggregate patterns do not identify individual risk.",
        "Counts are affected by coding and service changes. Observational: no causal inference.",
        "England only (NHS hospitals and NHS-funded independent-sector activity).",
    ],
}

LIMITATIONS = [
    "Only one fiscal year (2025-26) of monthly hospital episodes (FAE) is available, so recurrence, year-over-year monthly change, month-of-year profiles and forecasts of them are unavailable (MANUAL_DATA_ACQUISITION.md). The monthly emergency-admissions series is a separate measure and does not fill that gap.",
    "The workbook does not state whether the annual release is final or provisional; its status is unconfirmed (SOURCES.md Q1).",
    "Four relationships in the source do not reconcile (documented, sized, preserved; see validation).",
    "Admission-method code definitions were not retrieved (SOURCES.md Q2); 'Other' is shown as published.",
    "Aggregated hospital activity only. No patient-level data exists in this project.",
]


def dumps(obj: Any) -> str:
    return json.dumps(obj, indent=1, sort_keys=True, ensure_ascii=False) + "\n"


def dumps_rows(head: dict[str, Any], rows: list[dict[str, Any]]) -> str:
    """Header fields, then ONE compact row per line: valid JSON, small, and diff/grep friendly. Deterministic."""
    compact = {"sort_keys": True, "ensure_ascii": False, "separators": (",", ":")}
    prefix = json.dumps(head, **compact)[:-1]  # type: ignore[arg-type]
    lines = ",\n".join(json.dumps(r, **compact) for r in rows)  # type: ignore[arg-type]
    return f'{prefix},"rows":[\n{lines}\n]}}\n'


@dataclass(frozen=True)
class BuildResult:
    out_dir: Path
    manifest: dict[str, Any]
    report: ValidationReport


def _payloads(
    extraction: Extraction, derived: list[Derived], report: ValidationReport, identity: WorkbookIdentity
) -> dict[str, str]:
    head = {
        "schema_version": BUNDLE_SCHEMA_VERSION,
        "source_id": identity.source_id,
        "fiscal_year": extraction.fiscal_year,
    }
    return {
        "observations.json": dumps_rows(head, [o.to_json() for o in extraction.observations]),
        "derived.json": dumps_rows(head, [d.to_json() for d in derived]),
        "definitions.json": dumps({**head, **DEFINITIONS, "tables": list(extraction.tables)}),
        "validation.json": dumps({**head, **report.to_json()}),
    }


def _rows(name: str, text: str) -> int | None:
    data = json.loads(text)
    return (
        len(data["rows"])
        if "rows" in data
        else (len(data["assertions"]) if "assertions" in data else len(data.get("tables", [])) or None)
    )


def build_official(repo_root: Path, out_dir: Path, generated_at: str) -> BuildResult:
    try:
        _policy, sources = load_manifest(repo_root / "data" / "sources.json")
    except ValueError as exc:
        raise BuildError(f"manifest: {exc}") from exc
    chosen = [s for s in sources if s.is_retrieved and s.record.get("schema") == SCHEMA_KEY]
    if len(chosen) != 1:
        raise BuildError(
            f"expected exactly one retrieved source with schema {SCHEMA_KEY!r}, found {len(chosen)}"
        )
    source = chosen[0]
    try:
        wb, identity = open_verified_workbook(source, repo_root)
        extraction = extract(wb, identity.fiscal_year)
    except ValueError as exc:  # IngestError, LayoutDriftError, CellValueError are all ValueErrors
        raise BuildError(f"{type(exc).__name__}: {exc}") from exc
    derived = derive_all(extraction.observations, identity.fiscal_year)
    report = validate(extraction, derived, identity, repo_root / "contracts" / "documented-gaps.json")
    if report.unexpected_failures:
        details = "; ".join(f"{a.id}: {a.detail}" for a in report.unexpected_failures)
        raise BuildError(f"validation failed, nothing written: {details}")

    payloads = _payloads(extraction, derived, report, identity)
    months = sorted({o.period for o in extraction.observations if o.period_type == "month"})
    files = [
        {
            "name": name,
            "sha256": hashlib.sha256(text.encode("utf-8")).hexdigest().upper(),
            "bytes": len(text.encode("utf-8")),
            "rows": _rows(name, text),
        }
        for name, text in sorted(payloads.items())
    ]
    manifest: dict[str, Any] = {
        "schema_version": BUNDLE_SCHEMA_VERSION,
        "dataset_id": f"wardline-official-{identity.fiscal_year}-annual-summary-tables",
        "mode": "official_final",
        "release_status_verified": False,
        "release_status_note": "Treated as final per the project specification; the workbook does not state final or provisional (SOURCES.md Q1).",
        "generated_at": generated_at,
        "parser_version": f"wardline-pipeline {__version__}",
        "source": {
            "source_id": identity.source_id,
            "publication_title": identity.title,
            "release_date": identity.publication_date,
            "filename": identity.filename,
            "sha256": identity.sha256,
            "bytes": identity.bytes,
            "attachment_url": source.record["attachment_url"],
            "publication_url": source.record.get("publication_url"),
            "accessed_utc": source.record.get("accessed_utc"),
            "licence": identity.licence,
            "licence_url": source.record["license"]["url"],
            "geography": source.record.get("geography"),
        },
        "coverage": {
            "fiscal_year": identity.fiscal_year,
            "annual_years": sorted(
                {
                    o.period
                    for o in extraction.observations
                    if o.table == "ST1" and o.period_type == "fiscal_year"
                }
            ),
            "monthly": {"from": months[0], "to": months[-1], "months": len(months), "measure": "FAE"},
        },
        "validation": report.summary(),
        "limitations": LIMITATIONS,
        "files": files,
    }
    manifest_text = dumps(manifest)

    # Write to a sibling temp dir, then move files into place; the manifest goes LAST so a half-finished
    # replacement fails the frontend's hash check instead of showing a mixture.
    tmp = out_dir.parent / f".{out_dir.name}.tmp-{os.getpid()}"
    if tmp.exists():
        shutil.rmtree(tmp)
    tmp.mkdir(parents=True)
    try:
        for name, text in payloads.items():
            (tmp / name).write_bytes(text.encode("utf-8"))
        (tmp / "manifest.json").write_bytes(manifest_text.encode("utf-8"))
        out_dir.mkdir(parents=True, exist_ok=True)
        for name in (*payloads, "manifest.json"):
            os.replace(tmp / name, out_dir / name)
        for stale in out_dir.iterdir():
            if stale.is_file() and stale.name not in {*payloads, "manifest.json"}:
                stale.unlink()
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return BuildResult(out_dir, manifest, report)
