"""Workbook identification: nothing is parsed until the file is proven to be the manifest's file."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path

from openpyxl import load_workbook
from openpyxl.workbook.workbook import Workbook

from .schema import EXPECTED_SHEETS
from .sources import Source, verify_local


class IngestError(ValueError):
    """The workbook is not the verified source file (missing, tampered, or not the expected publication)."""


class LayoutDriftError(IngestError):
    """A header or label is not where the explicit schema says it must be."""


@dataclass(frozen=True)
class WorkbookIdentity:
    source_id: str
    filename: str
    sha256: str
    bytes: int
    title: str
    publication_date: str  # ISO
    fiscal_year: str  # '2025-26'
    licence: str


_ORDINAL = re.compile(r"Publication date:\s*(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})")
_MONTHS = {
    m: i
    for i, m in enumerate(
        [
            "January",
            "February",
            "March",
            "April",
            "May",
            "June",
            "July",
            "August",
            "September",
            "October",
            "November",
            "December",
        ],
        1,
    )
}


def norm(text: object) -> str:
    """Collapse all whitespace (incl. newlines) so cell text compares stably."""
    return re.sub(r"\s+", " ", str(text)).strip()


def parse_publication_date(text: str) -> str:
    m = _ORDINAL.search(norm(text))
    if not m or m.group(2) not in _MONTHS:
        raise IngestError(f"cannot parse publication date from {text!r}")
    return f"{int(m.group(3)):04d}-{_MONTHS[m.group(2)]:02d}-{int(m.group(1)):02d}"


def identify(wb: Workbook, source: Source, *, sha256: str, size: int) -> WorkbookIdentity:
    """Check sheet inventory, title, publication date and licence against the manifest."""
    if tuple(wb.sheetnames) != EXPECTED_SHEETS:
        raise LayoutDriftError(f"sheets are {wb.sheetnames}, expected {list(EXPECTED_SHEETS)}")
    hidden = [ws.title for ws in wb.worksheets if ws.sheet_state != "visible"]
    if hidden:
        raise LayoutDriftError(f"unexpected hidden sheets: {hidden}")
    title_sheet = wb["Title sheet"]
    title = norm(title_sheet["A8"].value)
    expected_title = norm(source.record.get("publication_title", ""))
    if title != expected_title:
        raise IngestError(f"title {title!r} does not match the manifest's {expected_title!r}")
    fy = re.search(r"(\d{4}-\d{2})$", title)
    if not fy:
        raise IngestError(f"no fiscal year at the end of the title {title!r}")
    published = parse_publication_date(str(title_sheet["A10"].value))
    if published != source.record.get("release_date"):
        raise IngestError(
            f"publication date {published} does not match the manifest's {source.record.get('release_date')}"
        )
    licence = norm(title_sheet["A34"].value)
    if "Open Government Licence v3.0" not in licence:
        raise IngestError("the title sheet does not state the Open Government Licence v3.0")
    return WorkbookIdentity(
        source_id=source.source_id,
        filename=Path(str(source.record["local_path"])).name,
        sha256=sha256,
        bytes=size,
        title=title,
        publication_date=published,
        fiscal_year=fy.group(1),
        licence="Open Government Licence v3.0",
    )


def open_verified_workbook(source: Source, repo_root: Path) -> tuple[Workbook, WorkbookIdentity]:
    """Verify size + SHA-256 against the manifest, then open read-only-in-effect (cached values only)."""
    result = verify_local(source, repo_root)
    if not result.ok:
        raise IngestError(f"{source.source_id}: {result.status}: {result.detail}")
    path = (repo_root / str(source.record["local_path"])).resolve()
    wb = load_workbook(path, data_only=True)  # cached values; nothing in the file is ever evaluated
    identity = identify(
        wb, source, sha256=str(source.record["sha256"]).upper(), size=int(source.record["bytes"])
    )
    return wb, identity
