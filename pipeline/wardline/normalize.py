"""Deterministic extraction: workbook cells -> typed, provenance-carrying observations.

Every Observation records the sheet, cell, row label and column header it came from. Cell values are parsed
strictly: a missing value is `missing` (never 0), the NHS `-` marker is `not_applicable`, suppression
markers are `suppressed`; anything else that is not a clean non-negative number is an error, not a guess.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Any

from openpyxl.workbook.workbook import Workbook
from openpyxl.worksheet.worksheet import Worksheet

from .ingest import LayoutDriftError, norm
from .schema import (
    COUNT_UNITS,
    ETHNICITY,
    FLOAT_UNITS,
    IMD_DECILE,
    MONTH_NAMES,
    TABLES,
    WEEKDAYS,
    Block,
    Table,
)

MAX_SAFE_INTEGER = 9_007_199_254_740_991

SUPPRESSED = frozenset({"*", "[c]", "[x]", "c", "x", "suppressed", "supp"})
NOT_APPLICABLE = frozenset({"-", "–", "—", "[z]", "z", "n/a", "na"})
MISSING = frozenset({":", "..", "[u]"})

OBSERVED, MISSING_STATUS, SUPPRESSED_STATUS, NOT_APPLICABLE_STATUS = (
    "observed",
    "missing",
    "suppressed",
    "not_applicable",
)


class CellValueError(ValueError):
    """A cell holds something that is neither a clean number nor a recognised status marker."""


def parse_cell(raw: object, unit: str) -> tuple[str, int | float | None]:
    """Return (status, value). Missing/suppressed/not-applicable are NEVER zero."""
    if raw is None or (isinstance(raw, str) and raw.strip() == ""):
        return MISSING_STATUS, None
    if isinstance(raw, bool):
        raise CellValueError(f"boolean {raw!r} is not a count")
    if isinstance(raw, str):
        token = raw.strip().lower()
        if token in SUPPRESSED:
            return SUPPRESSED_STATUS, None
        if token in NOT_APPLICABLE:
            return NOT_APPLICABLE_STATUS, None
        if token in MISSING:
            return MISSING_STATUS, None
        raise CellValueError(f"non-numeric text {raw!r} (numbers stored as text are rejected, not coerced)")
    if not isinstance(raw, (int, float)):
        raise CellValueError(f"unsupported cell type {type(raw).__name__}")
    number = float(raw)
    if not math.isfinite(number):
        raise CellValueError("NaN/infinite value")
    if number < 0:
        raise CellValueError(f"negative value {raw!r}")
    if unit in COUNT_UNITS:
        if not number.is_integer():
            raise CellValueError(f"count {raw!r} is not a whole number")
        if int(number) > MAX_SAFE_INTEGER:
            raise CellValueError(f"count {raw!r} exceeds the safe integer range")
        return OBSERVED, int(number)
    if unit == "proportion" and number > 1:
        raise CellValueError(f"proportion {raw!r} is above 1")
    assert unit in FLOAT_UNITS
    return OBSERVED, number


@dataclass(frozen=True)
class Observation:
    id: str
    table: str
    measure: str
    dimension: str
    categories: tuple[tuple[str, str], ...]
    period_type: str  # fiscal_year | month
    period: str  # '2025-26' | '2025-04'
    value: int | float | None
    status: str
    unit: str
    row_kind: str  # category | published_total
    definition: str
    sheet: str
    cell: str
    row_label: str
    col_label: str

    def to_json(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "table": self.table,
            "measure": self.measure,
            "dimension": self.dimension,
            "categories": dict(self.categories),
            "period_type": self.period_type,
            "period": self.period,
            "value": self.value,
            "status": self.status,
            "unit": self.unit,
            "row_kind": self.row_kind,
            "definition": self.definition,
            "src": {
                "sheet": self.sheet,
                "cell": self.cell,
                "row_label": self.row_label,
                "col_label": self.col_label,
            },
        }


@dataclass(frozen=True)
class Extraction:
    observations: tuple[Observation, ...]
    tables: tuple[dict[str, Any], ...]
    fiscal_year: str


_FY = re.compile(r"^(\d{4})-(\d{2})$")


def _fy_start(fiscal_year: str) -> int:
    m = _FY.match(fiscal_year)
    if not m or (int(m.group(1)) + 1) % 100 != int(m.group(2)):
        raise LayoutDriftError(f"malformed fiscal year {fiscal_year!r}")
    return int(m.group(1))


def month_iso(month_name: str, fiscal_year: str) -> str:
    """ADR-006: Apr-Dec belong to the fiscal year's start year, Jan-Mar to the next."""
    if month_name not in MONTH_NAMES:
        raise LayoutDriftError(f"unknown month name {month_name!r}")
    start = _fy_start(fiscal_year)
    index = MONTH_NAMES.index(month_name)  # 0 = April
    calendar_month = (index + 3) % 12 + 1
    year = start if calendar_month >= 4 else start + 1
    return f"{year:04d}-{calendar_month:02d}"


def age_band(label: str) -> str:
    """'0 - 4' (ST2) and '0-4' (ST7) are the same band; 'Unknown' is a category, not null."""
    text = norm(label)
    if text == "Unknown":
        return "unknown"
    if text == "90+":
        return "90+"
    m = re.fullmatch(r"(\d{1,2})\s*-\s*(\d{1,2})", text)
    if not m:
        raise LayoutDriftError(f"unrecognised age band {label!r}")
    return f"{int(m.group(1))}-{int(m.group(2))}"


def _axis(block: Block, label: str, fiscal_year: str) -> tuple[str, str, tuple[tuple[str, str], ...]]:
    """Row label -> (period_type, period, categories)."""
    text = norm(label)
    if block.axis == "fiscal_year":
        if not _FY.match(text):
            raise LayoutDriftError(f"expected a fiscal-year label, got {label!r}")
        return "fiscal_year", text, ()
    if block.axis == "month":
        return "month", month_iso(text, fiscal_year), ()
    if block.axis == "age_band":
        return "fiscal_year", fiscal_year, (("age_band", age_band(text)),)
    if block.axis == "ethnicity":
        if text not in ETHNICITY:
            raise LayoutDriftError(f"unknown ethnicity label {label!r}")
        return "fiscal_year", fiscal_year, (("ethnicity", ETHNICITY[text]),)
    if block.axis == "imd_decile":
        if text not in IMD_DECILE:
            raise LayoutDriftError(f"unknown IMD decile label {label!r}")
        return "fiscal_year", fiscal_year, (("imd_decile", IMD_DECILE[text]),)
    if block.axis == "weekday":
        if text not in WEEKDAYS:
            raise LayoutDriftError(f"unknown weekday label {label!r}")
        return "fiscal_year", fiscal_year, (("weekday", text.lower()),)
    raise LayoutDriftError(f"unknown row axis {block.axis!r}")


def _total_axis(block: Block, fiscal_year: str) -> tuple[str, str, tuple[tuple[str, str], ...]]:
    key = {"age_band": "age_band", "weekday": "weekday"}.get(block.axis)
    return "fiscal_year", fiscal_year, ((key, "total"),) if key else ()


def _expect(ws: Worksheet, cell: str, text: str) -> None:
    got = norm(ws[cell].value) if ws[cell].value is not None else ""
    if got != text:
        raise LayoutDriftError(f"{ws.title}!{cell}: expected {text!r}, found {got!r}")


def observation_id(
    table: str,
    measure: str,
    unit: str,
    dimension: str,
    period_type: str,
    period: str,
    cats: tuple[tuple[str, str], ...],
) -> str:
    """The deterministic, human-readable key of an observation (also how derivations cite their inputs)."""
    cat = "|".join(f"{k}={v}" for k, v in sorted(cats))
    return f"{table}|{measure}|{unit}|{dimension}|{period_type}:{period}" + (f"|{cat}" if cat else "")


def _extract_block(table: Table, block: Block, ws: Worksheet, fiscal_year: str) -> list[Observation]:
    for cell, text in block.expects:
        _expect(ws, cell, text)
    for column in block.columns:
        _expect(ws, column.header_cell, column.header_text)
    _expect(ws, f"A{block.first_row}", block.first_label)
    _expect(ws, f"A{block.last_row}", block.last_label)
    if block.total_row is not None:
        _expect(ws, f"A{block.total_row}", "Total")

    rows = list(range(block.first_row, block.last_row + 1))
    if block.total_row is not None:
        rows.append(block.total_row)
    out: list[Observation] = []
    for row in rows:
        label = norm(ws[f"A{row}"].value)
        is_total = row == block.total_row
        period_type, period, base_cats = (
            _total_axis(block, fiscal_year) if is_total else _axis(block, label, fiscal_year)
        )
        for column in block.columns:
            cell = f"{column.col}{row}"
            try:
                status, value = parse_cell(ws[cell].value, column.unit)
            except CellValueError as exc:
                raise CellValueError(f"{ws.title}!{cell}: {exc}") from exc
            cats = tuple(sorted(base_cats + column.fixed))
            out.append(
                Observation(
                    id=observation_id(
                        table.table_id,
                        column.measure,
                        column.unit,
                        column.dimension,
                        period_type,
                        period,
                        cats,
                    ),
                    table=table.table_id,
                    measure=column.measure,
                    dimension=column.dimension,
                    categories=cats,
                    period_type=period_type,
                    period=period,
                    value=value,
                    status=status,
                    unit=column.unit,
                    row_kind="published_total" if is_total else "category",
                    definition=column.definition,
                    sheet=table.sheet,
                    cell=cell,
                    row_label=label,
                    col_label=column.header_text,
                )
            )
    return out


def extract(wb: Workbook, fiscal_year: str) -> Extraction:
    """Extract every mapped table; raises LayoutDriftError / CellValueError, never guesses."""
    _fy_start(fiscal_year)
    observations: list[Observation] = []
    tables: list[dict[str, Any]] = []
    for table in TABLES:
        ws = wb[table.sheet]
        title = norm(ws["A3"].value)
        if not title.startswith(table.title_prefix):
            raise LayoutDriftError(
                f"{table.sheet}!A3: expected a title starting {table.title_prefix!r}, found {title!r}"
            )
        blocks_meta: list[dict[str, Any]] = []
        for block in table.blocks:
            observations.extend(_extract_block(table, block, ws, fiscal_year))
            blocks_meta.append(
                {
                    "name": block.name,
                    "rows": f"{block.first_row}-{block.last_row}"
                    + (f"+{block.total_row}" if block.total_row else ""),
                    "columns": [
                        {"col": c.col, "header": c.header_text, "measure": c.measure, "unit": c.unit}
                        for c in block.columns
                    ],
                }
            )
        tables.append(
            {
                "id": table.table_id,
                "sheet": table.sheet,
                "title": title,
                "description": norm(ws["A5"].value),
                "coverage_note": norm(ws["A8"].value),
                "blocks": blocks_meta,
            }
        )
    return Extraction(tuple(sorted(observations, key=lambda o: o.id)), tuple(tables), fiscal_year)
