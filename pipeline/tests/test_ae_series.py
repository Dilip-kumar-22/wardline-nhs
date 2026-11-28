"""The A&E series parser: real file as ground truth, mutations applied to an in-memory proxy of it."""

from __future__ import annotations

from typing import Any

import pytest
import xlrd

from wardline.ae_series import COLUMNS, HEADER_ROW, SeriesError, extract_ae, load_ae
from wardline.sources import load_manifest

from .conftest import REPO_ROOT

RAW = (
    REPO_ROOT
    / "data"
    / "raw"
    / "nhs-ae-monthly-timeseries-2026-10"
    / "Monthly-AE-Time-Series-October-2026-Es49Qw.xls"
)
needs_series = pytest.mark.skipif(not RAW.is_file(), reason="A&E time series not present: see SOURCES.md")


class _Cell:
    def __init__(self, ctype: int, value: Any) -> None:
        self.ctype, self.value = ctype, value


class _Sheet:
    def __init__(self, sheet: Any, overrides: dict[tuple[int, int], Any], visibility: int) -> None:
        self._sheet, self._overrides, self.visibility, self.nrows = sheet, overrides, visibility, sheet.nrows

    def cell(self, r: int, c: int) -> Any:
        if (r, c) in self._overrides:
            return _Cell(*self._overrides[(r, c)])
        return self._sheet.cell(r, c)

    def cell_value(self, r: int, c: int) -> Any:
        return self.cell(r, c).value


class _Book:
    def __init__(
        self,
        book: Any,
        overrides: dict[tuple[int, int], Any] | None = None,
        names: list[str] | None = None,
        visibility: int = 0,
    ) -> None:
        self._book, self._overrides, self._names, self._visibility = book, overrides or {}, names, visibility
        self.datemode = book.datemode

    def sheet_names(self) -> list[str]:
        return self._names or list(self._book.sheet_names())

    def sheet_by_name(self, name: str) -> _Sheet:
        return _Sheet(
            self._book.sheet_by_name(name), self._overrides if name == "Activity" else {}, self._visibility
        )


@pytest.fixture(scope="module")
def book() -> Any:
    return xlrd.open_workbook(str(RAW), formatting_info=True)


def _row_of(book: Any, year: int, month: int) -> int:
    sheet = book.sheet_by_name("Activity")
    for r in range(HEADER_ROW + 1, sheet.nrows):
        when = xlrd.xldate_as_datetime(sheet.cell_value(r, 1), book.datemode)
        if (when.year, when.month) == (year, month):
            return r
    raise AssertionError("month not found")


@needs_series
def test_reads_reported_months_with_hand_checked_values(book: Any) -> None:
    ex = extract_ae(book)
    totals = ex.values("EA_TOTAL")
    assert (ex.first, ex.last, len(totals), ex.estimated_months_excluded) == ("2015-06", "2026-10", 137, 58)
    assert ex.published == "2026-11-12"
    # read by eye from the workbook rows
    assert totals["2015-06"] == 458_790
    assert totals["2020-04"] == 326_581
    assert totals["2026-10"] == 556_247
    assert ex.values("EA_VIA_AE")["2026-10"] == 415_625 and ex.values("EA_OTHER")["2026-10"] == 140_622
    assert len(ex.observations) == 137 * len(COLUMNS)
    assert all(c["status"] == "holds" for c in ex.checks)


@needs_series
def test_every_observation_cites_its_cell(book: Any) -> None:
    ex = extract_ae(book)
    sheet = book.sheet_by_name("Activity")
    for o in ex.observations[::97]:
        col = ord(o.cell[0]) - ord("A")
        row = int(o.cell[1:]) - 1
        assert round(sheet.cell_value(row, col)) == o.value
        assert COLUMNS[col][0] == o.measure


@needs_series
@pytest.mark.parametrize(
    ("case", "match"),
    [
        ("renamed_header", "header"),
        ("swapped_headers", "header"),
        ("missing_value", "missing is never zero"),
        ("text_value", "not a number"),
        ("fraction", "whole"),
        ("negative", "whole"),
        ("type_sum", "published total via A&E"),
        ("grand_total", "total emergency admissions"),
        ("duplicate_month", "not consecutive"),
        ("skipped_month", "not consecutive"),
        ("extra_sheet", "sheets are"),
        ("hidden", "hidden"),
        ("stale_publication", "should end at"),
    ],
)
def test_fails_closed(book: Any, case: str, match: str) -> None:
    sheet = book.sheet_by_name("Activity")
    r = _row_of(book, 2019, 1)
    number = xlrd.XL_CELL_NUMBER
    kwargs: dict[str, Any] = {}
    overrides: dict[tuple[int, int], Any] = {}
    if case == "renamed_header":
        overrides[(HEADER_ROW, 11)] = (xlrd.XL_CELL_TEXT, "Total Emergency Admissions (revised)")
    elif case == "swapped_headers":
        a, b = sheet.cell_value(HEADER_ROW, 9), sheet.cell_value(HEADER_ROW, 10)
        overrides[(HEADER_ROW, 9)] = (xlrd.XL_CELL_TEXT, b)
        overrides[(HEADER_ROW, 10)] = (xlrd.XL_CELL_TEXT, a)
    elif case == "missing_value":
        overrides[(r, 11)] = (xlrd.XL_CELL_EMPTY, "")
    elif case == "text_value":
        overrides[(r, 11)] = (xlrd.XL_CELL_TEXT, "500000")
    elif case == "fraction":
        overrides[(r, 10)] = (number, sheet.cell_value(r, 10) + 0.5)
    elif case == "negative":
        overrides[(r, 7)] = (number, -1.0)
    elif case == "type_sum":
        overrides[(r, 6)] = (number, sheet.cell_value(r, 6) + 1)
    elif case == "grand_total":
        overrides[(r, 11)] = (number, sheet.cell_value(r, 11) + 1)
    elif case == "duplicate_month":
        overrides[(r, 1)] = (xlrd.XL_CELL_DATE, sheet.cell_value(r - 1, 1))
    elif case == "skipped_month":
        overrides[(r, 1)] = (xlrd.XL_CELL_DATE, sheet.cell_value(r + 1, 1))
    elif case == "extra_sheet":
        kwargs["names"] = [*book.sheet_names(), "Extra"]
    elif case == "hidden":
        kwargs["visibility"] = 1
    elif case == "stale_publication":
        overrides[(6, 2)] = (xlrd.XL_CELL_TEXT, "10th December 2026")
        overrides[(6, 1)] = (xlrd.XL_CELL_TEXT, "Published:")
    with pytest.raises(SeriesError, match=match):
        extract_ae(_Book(book, overrides, **kwargs))


@needs_series
def test_manifest_mismatch_stops_the_load() -> None:
    _policy, sources = load_manifest(REPO_ROOT / "data" / "sources.json")
    source = next(s for s in sources if s.source_id == "NHSE-AE-MONTHLY-TIMESERIES-2026-10")
    tampered = type(source)(source.source_id, source.status, {**source.record, "sha256": "0" * 64})
    with pytest.raises(SeriesError, match="hash_mismatch"):
        load_ae(tampered, REPO_ROOT)
    wrong_date = type(source)(
        source.source_id, source.status, {**source.record, "release_date": "2026-10-01"}
    )
    with pytest.raises(SeriesError, match="publication date"):
        load_ae(wrong_date, REPO_ROOT)
