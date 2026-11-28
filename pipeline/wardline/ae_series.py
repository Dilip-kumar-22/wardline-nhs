"""NHS England monthly A&E time series -> canonical monthly emergency-admission observations.

This is a SECOND measure (ADR-020). It is never merged with the HES finished admission episodes of the annual workbook:
different collection, different basis, different definition. Only reported months (June 2015 onwards) are kept; the
earlier workbook months are excluded and counted. The publisher identifies November 2010 to May 2015 as estimates
apportioned from weekly data.

Everything fails closed: unknown layout, a hidden sheet, a missing or non-whole value, a gap in the months, or totals that
do not equal their parts stop the build.
"""

from __future__ import annotations

import calendar
import re
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Any

import xlrd

from .sources import Source, verify_local

SCHEMA_KEY = "nhse-ae-monthly-timeseries"
FIRST_REPORTED = "2015-06"
EXPECTED_SHEETS = ("Activity", "Performance", "Booking", "Notes", "Chart Data", "Charts")
TITLE_PREFIX = "A&E Attendances & Emergency Admission"
HEADER_ROW = 13  # 0-based row of the column headers on the Activity sheet
PERIOD_COL = 1
# column index -> (measure id, exact header text)
COLUMNS: dict[int, tuple[str, str]] = {
    6: ("EA_VIA_T1", "Emergency Admissions via Type 1 A&E"),
    7: ("EA_VIA_T2", "Emergency Admissions via Type 2 A&E"),
    8: ("EA_VIA_T34", "Emergency Admissions via Type 3 and 4 A&E"),
    9: ("EA_VIA_AE", "Total Emergency Admissions via A&E"),
    10: ("EA_OTHER", "Other Emergency Admissions (i.e not via A&E)"),
    11: ("EA_TOTAL", "Total Emergency Admissions"),
}
MEASURES: dict[str, dict[str, str]] = {
    "EA_TOTAL": {
        "name": "Total emergency admissions",
        "gloss": "Emergency admissions via A&E plus other emergency admissions, as returned by providers. A count of admissions, not of people, and not the HES finished admission episode.",
    },
    "EA_VIA_AE": {
        "name": "Emergency admissions via A&E",
        "gloss": "Emergency admissions of patients leaving any A&E department type with an emergency admission code.",
    },
    "EA_OTHER": {
        "name": "Other emergency admissions",
        "gloss": "Emergency admissions not via A&E, for example direct from a GP or clinic.",
    },
    "EA_VIA_T1": {"name": "Via Type 1 A&E", "gloss": "Major, consultant-led, 24-hour A&E departments."},
    "EA_VIA_T2": {"name": "Via Type 2 A&E", "gloss": "Single-specialty A&E departments."},
    "EA_VIA_T34": {
        "name": "Via Type 3 and 4",
        "gloss": "Other A&E departments, minor injury units and urgent treatment centres.",
    },
}


class SeriesError(ValueError):
    """The file is not what the schema expects, or its values break a required property. Nothing is built."""


@dataclass(frozen=True)
class MonthObservation:
    period: str  # YYYY-MM
    measure: str
    value: int
    cell: str
    col_label: str

    @property
    def id(self) -> str:
        return f"AE|{self.measure}|{self.period}"

    def to_json(self) -> dict[str, Any]:
        year, month = (int(p) for p in self.period.split("-"))
        return {
            "id": self.id,
            "measure": self.measure,
            "period": self.period,
            "days": calendar.monthrange(year, month)[1],
            "value": self.value,
            "status": "reported",
            "unit": "count",
            "src": {"sheet": "Activity", "cell": self.cell, "col_label": self.col_label},
        }


@dataclass(frozen=True)
class SeriesExtraction:
    observations: tuple[MonthObservation, ...]
    published: str  # ISO date from the sheet header
    title: str
    estimated_months_excluded: int
    first: str
    last: str
    checks: tuple[dict[str, str], ...]

    def values(self, measure: str) -> dict[str, int]:
        return {o.period: o.value for o in self.observations if o.measure == measure}


def _column_letter(index: int) -> str:
    return chr(ord("A") + index)


def month_index(period: str) -> int:
    y, m = (int(p) for p in period.split("-"))
    return y * 12 + (m - 1)


def period_of(index: int) -> str:
    return f"{index // 12:04d}-{index % 12 + 1:02d}"


_PUBLISHED = re.compile(r"Published:?\s*(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)\s+(\d{4})", re.I)


def _published_date(text: str) -> str:
    m = _PUBLISHED.search(text)
    names = {n.lower(): i for i, n in enumerate(calendar.month_name) if n}
    if not m or m.group(2).lower() not in names:
        raise SeriesError(f"cannot parse the publication date from {text!r}")
    return date(int(m.group(3)), names[m.group(2).lower()], int(m.group(1))).isoformat()


def _text(sheet: Any, row: int, col: int) -> str:
    return re.sub(r"\s+", " ", str(sheet.cell_value(row, col))).strip()


def _whole(sheet: Any, row: int, col: int) -> int:
    cell = sheet.cell(row, col)
    if cell.ctype != xlrd.XL_CELL_NUMBER:
        raise SeriesError(
            f"{_column_letter(col)}{row + 1}: not a number ({cell.value!r}); missing is never zero"
        )
    number = float(cell.value)
    if number < 0 or abs(number - round(number)) > 1e-6:
        raise SeriesError(f"{_column_letter(col)}{row + 1}: {number!r} is not a whole non-negative count")
    return round(number)


def _check_layout(book: Any) -> None:
    if tuple(book.sheet_names()) != EXPECTED_SHEETS:
        raise SeriesError(f"sheets are {book.sheet_names()}, expected {list(EXPECTED_SHEETS)}")
    sheet = book.sheet_by_name("Activity")
    if sheet.visibility != 0:
        raise SeriesError("the Activity sheet is hidden")
    if not _text(sheet, 1, 2).startswith(TITLE_PREFIX):
        raise SeriesError(f"unexpected title {_text(sheet, 1, 2)!r}")
    if _text(sheet, HEADER_ROW, PERIOD_COL) != "Period":
        raise SeriesError("the header row is not where the schema says (no 'Period' column)")
    for col, (_measure, header) in COLUMNS.items():
        found = _text(sheet, HEADER_ROW, col)
        if found != header:
            raise SeriesError(f"column {_column_letter(col)} header is {found!r}, expected {header!r}")


def _month_rows(book: Any, sheet: Any) -> tuple[list[tuple[int, str]], list[tuple[int, str]]]:
    """(every monthly row, the reported ones). Months must be consecutive and start of month."""
    rows: list[tuple[int, str]] = []
    for r in range(HEADER_ROW + 1, sheet.nrows):
        if sheet.cell(r, PERIOD_COL).ctype in (xlrd.XL_CELL_DATE, xlrd.XL_CELL_NUMBER):
            when = xlrd.xldate_as_datetime(sheet.cell_value(r, PERIOD_COL), book.datemode)
            if when.day != 1:
                raise SeriesError(f"B{r + 1}: {when.date()} is not a month start")
            rows.append((r, f"{when.year:04d}-{when.month:02d}"))
        elif any(str(sheet.cell_value(r, c)).strip() for c in COLUMNS):
            raise SeriesError(f"row {r + 1} has values but no month")
    if not rows:
        raise SeriesError("no monthly rows")

    indices = [month_index(p) for _, p in rows]
    for a, b in zip(indices, indices[1:], strict=False):
        if b != a + 1:
            raise SeriesError(f"months are not consecutive: {period_of(a)} is followed by {period_of(b)}")
    reported = [(r, p) for r, p in rows if p >= FIRST_REPORTED]
    if not reported or reported[0][1] != FIRST_REPORTED:
        raise SeriesError(f"the reported months do not start at {FIRST_REPORTED}")

    return rows, reported


def extract_ae(book: Any) -> SeriesExtraction:
    """Read an opened xlrd book. Pure: no file access, so layout and value failures are directly testable."""
    _check_layout(book)
    sheet = book.sheet_by_name("Activity")
    published = _published_date(f"{_text(sheet, 6, 1)} {_text(sheet, 6, 2)}")

    rows, reported = _month_rows(book, sheet)

    observations: list[MonthObservation] = []
    for r, period in reported:
        values = {measure: _whole(sheet, r, col) for col, (measure, _h) in COLUMNS.items()}
        via = values["EA_VIA_T1"] + values["EA_VIA_T2"] + values["EA_VIA_T34"]
        if via != values["EA_VIA_AE"]:
            raise SeriesError(
                f"{period}: Type 1 + 2 + 3/4 = {via}, published total via A&E = {values['EA_VIA_AE']}"
            )
        if values["EA_VIA_AE"] + values["EA_OTHER"] != values["EA_TOTAL"]:
            raise SeriesError(f"{period}: via A&E + other != total emergency admissions")
        for col, (measure, header) in COLUMNS.items():
            observations.append(
                MonthObservation(period, measure, values[measure], f"{_column_letter(col)}{r + 1}", header)
            )

    last = reported[-1][1]
    pub_year, pub_month = (int(x) for x in published.split("-")[:2])
    expected_last = period_of(pub_year * 12 + pub_month - 2)
    if last != expected_last:
        raise SeriesError(
            f"the last month is {last}, but a file published {published} should end at {expected_last}"
        )

    n = len(reported)
    checks = (
        {
            "id": "AE-CONTIGUOUS",
            "status": "holds",
            "detail": f"{len(rows)} consecutive months from {rows[0][1]} to {last}",
        },
        {
            "id": "AE-REPORTED-WHOLE",
            "status": "holds",
            "detail": f"{n} reported months x {len(COLUMNS)} measures are whole non-negative numbers",
        },
        {
            "id": "AE-VIA-SUM",
            "status": "holds",
            "detail": f"Type 1 + 2 + 3/4 equals the published total via A&E in all {n} months",
        },
        {
            "id": "AE-TOTAL-SUM",
            "status": "holds",
            "detail": f"via A&E + other equals total emergency admissions in all {n} months",
        },
        {
            "id": "AE-LAST-MONTH",
            "status": "holds",
            "detail": f"the file published {published} ends with {last}",
        },
    )
    return SeriesExtraction(
        observations=tuple(sorted(observations, key=lambda o: (o.measure, o.period))),
        published=published,
        title=_text(sheet, 1, 2),
        estimated_months_excluded=len(rows) - n,
        first=reported[0][1],
        last=last,
        checks=checks,
    )


def load_ae(source: Source, repo_root: Path) -> SeriesExtraction:
    """Verify size and SHA-256 against the manifest, then read. Nothing in the file is evaluated."""
    result = verify_local(source, repo_root)
    if not result.ok:
        raise SeriesError(f"{source.source_id}: {result.status}: {result.detail}")
    path = (repo_root / str(source.record["local_path"])).resolve()
    book = xlrd.open_workbook(str(path), formatting_info=True)
    extraction = extract_ae(book)
    if extraction.published != source.record.get("release_date"):
        raise SeriesError(
            f"publication date {extraction.published} does not match the manifest's {source.record.get('release_date')}"
        )
    return extraction
