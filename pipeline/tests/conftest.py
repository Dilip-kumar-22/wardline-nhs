"""Shared fixtures. The real NHS workbook is the parser's ground truth (hash-pinned by data/sources.json); tests that
need it skip with an explicit reason if it has not been acquired, and mutate an IN-MEMORY copy, never the raw file."""

from __future__ import annotations

from pathlib import Path

import pytest
from openpyxl import load_workbook
from openpyxl.workbook.workbook import Workbook

from wardline.derive import Derived, derive_all
from wardline.ingest import WorkbookIdentity, open_verified_workbook
from wardline.normalize import Extraction, extract
from wardline.sources import load_manifest
from wardline.validate import ValidationReport, validate

REPO_ROOT = Path(__file__).resolve().parents[2]
RAW = REPO_ROOT / "data" / "raw" / "nhs-annual-2025-26" / "hosp-epis-stat-admi-summary-tabs-2025-26.xlsx"
GAPS = REPO_ROOT / "contracts" / "documented-gaps.json"
FY = "2025-26"

needs_workbook = pytest.mark.skipif(
    not RAW.is_file(),
    reason="real NHS workbook not present: re-acquire per SOURCES.md / MANUAL_DATA_ACQUISITION.md",
)


def fresh_workbook() -> Workbook:
    """A new in-memory copy of the real workbook (cached values), safe to mutate."""
    return load_workbook(RAW, data_only=True)


@pytest.fixture(scope="session")
def identity_and_wb() -> tuple[Workbook, WorkbookIdentity]:
    if not RAW.is_file():
        pytest.skip("real NHS workbook not present")
    _policy, sources = load_manifest(REPO_ROOT / "data" / "sources.json")
    source = next(s for s in sources if s.is_retrieved)
    return open_verified_workbook(source, REPO_ROOT)


@pytest.fixture(scope="session")
def identity(identity_and_wb: tuple[Workbook, WorkbookIdentity]) -> WorkbookIdentity:
    return identity_and_wb[1]


@pytest.fixture(scope="session")
def extraction(identity_and_wb: tuple[Workbook, WorkbookIdentity]) -> Extraction:
    wb, ident = identity_and_wb
    return extract(wb, ident.fiscal_year)


@pytest.fixture(scope="session")
def derived(extraction: Extraction) -> list[Derived]:
    return derive_all(extraction.observations, extraction.fiscal_year)


@pytest.fixture(scope="session")
def report(extraction: Extraction, derived: list[Derived], identity: WorkbookIdentity) -> ValidationReport:
    return validate(extraction, derived, identity, GAPS)
