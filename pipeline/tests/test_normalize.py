from __future__ import annotations

import pytest
from openpyxl.workbook.workbook import Workbook

from wardline.ingest import LayoutDriftError
from wardline.normalize import (
    MAX_SAFE_INTEGER,
    CellValueError,
    Extraction,
    age_band,
    extract,
    month_iso,
    parse_cell,
)

from .conftest import FY, fresh_workbook, needs_workbook

# ---- parse_cell: no workbook needed ---------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw", "unit", "expected"),
    [
        (5, "count", ("observed", 5)),
        (5.0, "count", ("observed", 5)),  # a whole float is a count
        (0, "count", ("observed", 0)),  # a genuine zero is observed, never confused with missing
        (None, "count", ("missing", None)),
        ("", "count", ("missing", None)),
        ("   ", "count", ("missing", None)),
        (":", "count", ("missing", None)),
        ("-", "count", ("not_applicable", None)),
        ("–", "count", ("not_applicable", None)),
        ("z", "count", ("not_applicable", None)),
        ("*", "count", ("suppressed", None)),
        ("[c]", "count", ("suppressed", None)),
        ("X", "count", ("suppressed", None)),
        (28756.77366126645, "per_100k", ("observed", 28756.77366126645)),
        (0.644, "proportion", ("observed", 0.644)),
        (5, "days", ("observed", 5.0)),
        (MAX_SAFE_INTEGER, "count", ("observed", MAX_SAFE_INTEGER)),
    ],
)
def test_parse_cell_statuses(raw: object, unit: str, expected: tuple[str, int | float | None]) -> None:
    assert parse_cell(raw, unit) == expected


@pytest.mark.parametrize(
    ("raw", "unit", "why"),
    [
        (-1, "count", "negative"),
        (-0.5, "per_100k", "negative rate"),
        (1.5, "count", "fractional count"),
        (MAX_SAFE_INTEGER + 2, "count", "beyond the safe integer range"),
        (float("nan"), "count", "NaN"),
        (float("inf"), "per_100k", "infinity"),
        ("12,345", "count", "number stored as text is rejected, not coerced"),
        ("abc", "count", "arbitrary text"),
        ("=1+1", "count", "formula-like text is data, never evaluated"),
        (True, "count", "boolean"),
        (1.2, "proportion", "proportion above 1"),
        ([1], "count", "unsupported type"),
    ],
)
def test_parse_cell_rejects(raw: object, unit: str, why: str) -> None:
    with pytest.raises(CellValueError):
        parse_cell(raw, unit)


@pytest.mark.parametrize(
    ("label", "band"),
    [
        ("0 - 4", "0-4"),
        ("0-4", "0-4"),
        ("75 - 79", "75-79"),
        ("90+", "90+"),
        ("Unknown", "unknown"),
        ("5  -  9", "5-9"),
    ],
)
def test_age_band_normalisation_unifies_st2_and_st7_spellings(label: str, band: str) -> None:
    assert age_band(label) == band


def test_age_band_rejects_unrecognised_labels() -> None:
    with pytest.raises(LayoutDriftError):
        age_band("old")


@pytest.mark.parametrize(
    ("name", "iso"),
    [("April", "2025-04"), ("December", "2025-12"), ("January", "2026-01"), ("March", "2026-03")],
)
def test_month_mapping_follows_the_fiscal_year(name: str, iso: str) -> None:
    assert month_iso(name, FY) == iso  # ADR-006: Apr-Dec -> start year, Jan-Mar -> start year + 1


def test_month_mapping_rejects_bad_input() -> None:
    with pytest.raises(LayoutDriftError):
        month_iso("Smarch", FY)
    with pytest.raises(LayoutDriftError):
        month_iso("April", "2025-27")


# ---- extraction against the real, hash-pinned workbook -------------------------------------------------------------------


@needs_workbook
def test_extraction_shape(extraction: Extraction) -> None:
    obs = extraction.observations
    assert len(obs) == 378
    assert len({o.id for o in obs}) == 378  # unique keys
    assert [t["id"] for t in extraction.tables] == [f"ST{i}" for i in range(1, 9)]
    assert {o.measure for o in obs} == {"FAE", "FCE", "CC_RECORDS", "CC_AVG_LOS", "ONS_POPULATION"}
    assert list(obs) == sorted(obs, key=lambda o: o.id)  # deterministic order


@needs_workbook
def test_headline_values_match_hand_typed_source_figures(extraction: Extraction) -> None:
    by_id = {o.id: o.value for o in extraction.observations}
    assert by_id["ST1|FAE|count|total|fiscal_year:2025-26"] == 18_466_126
    assert by_id["ST1|FCE|count|total|fiscal_year:2025-26"] == 22_627_070
    assert by_id["ST6|CC_RECORDS|count|total|fiscal_year:2025-26"] == 234_806
    assert by_id["ST1|FAE|count|admission_method|fiscal_year:2025-26|admission_method=elective"] == 10_012_719
    assert by_id["ST3|FAE|count|total|month:2025-10"] == 1_620_726
    assert by_id["ST3|FAE|count|total|month:2026-02"] == 1_441_869
    assert by_id["ST3|FAE|count|admission_method|month:2025-04|admission_method=other"] == 156_915
    assert by_id["ST2|FCE|count|age_by_sex|fiscal_year:2025-26|age_band=75-79|sex=total"] == 2_280_481
    assert by_id["ST2|FCE|count|age_by_sex|fiscal_year:2025-26|age_band=total|sex=female"] == 12_413_116


@needs_workbook
def test_st2_and_st7_age_bands_use_one_spelling(extraction: Extraction) -> None:
    bands = {
        t: {dict(o.categories)["age_band"] for o in extraction.observations if o.table == t}
        for t in ("ST2", "ST7")
    }
    assert bands["ST2"] == bands["ST7"]
    assert "0-4" in bands["ST2"] and "0 - 4" not in bands["ST2"]
    assert {"unknown", "total", "90+"} <= bands["ST2"]


@needs_workbook
def test_months_are_iso_and_cover_the_fiscal_year(extraction: Extraction) -> None:
    months = sorted({o.period for o in extraction.observations if o.period_type == "month"})
    assert months == [
        "2025-04",
        "2025-05",
        "2025-06",
        "2025-07",
        "2025-08",
        "2025-09",
        "2025-10",
        "2025-11",
        "2025-12",
        "2026-01",
        "2026-02",
        "2026-03",
    ]


@needs_workbook
def test_not_applicable_is_null_never_zero(extraction: Extraction) -> None:
    na = [o for o in extraction.observations if o.status == "not_applicable"]
    assert {o.id for o in na} == {
        "ST4|ONS_POPULATION|population|ethnicity|fiscal_year:2025-26|ethnicity=unknown",
        "ST4|FAE|per_100k|ethnicity|fiscal_year:2025-26|ethnicity=unknown",
    }
    assert all(o.value is None for o in na)
    assert [o for o in extraction.observations if o.status != "observed" and o.value is not None] == []


@needs_workbook
def test_published_totals_are_flagged_and_categories_are_not(extraction: Extraction) -> None:
    totals = [o for o in extraction.observations if o.row_kind == "published_total"]
    assert {o.table for o in totals} == {"ST2", "ST3", "ST7", "ST8"}
    assert all(
        o.row_kind == "category" for o in extraction.observations if o.table in {"ST1", "ST4", "ST5", "ST6"}
    )


@needs_workbook
def test_every_observation_round_trips_to_its_recorded_source_cell(extraction: Extraction) -> None:
    """Traceability proof: re-read each observation's sheet/cell from the workbook; the parsed value must equal it."""
    wb = fresh_workbook()
    for o in extraction.observations:
        status, value = parse_cell(wb[o.sheet][o.cell].value, o.unit)
        assert (status, value) == (o.status, o.value), o.id


@needs_workbook
def test_table_metadata_is_read_from_the_workbook_not_typed_in(extraction: Extraction) -> None:
    st3 = next(t for t in extraction.tables if t["id"] == "ST3")
    assert st3["title"] == "Summary table 3: FAEs by Month and Admission Method, 2025-26"
    assert "Finished Admission Episodes" in st3["description"]


# ---- the schema fails loudly on layout drift and bad cells (in-memory mutations) ----------------------------------------


def mutate(sheet: str, cell: str, value: object) -> Workbook:
    wb = fresh_workbook()
    wb[sheet][cell].value = value
    return wb


@needs_workbook
@pytest.mark.parametrize(
    ("sheet", "cell", "value"),
    [
        ("Summary table 3", "A12", "Mon"),  # header label moved/renamed
        ("Summary table 3", "B12", "Admissions"),
        ("Summary table 3", "A13", "Apr"),  # first row label changed
        ("Summary table 3", "A25", "Sum"),  # total row label
        ("Summary table 2", "A11", "Age"),
        ("Summary table 2", "C11", "Women"),
        ("Summary table 1", "D12", "Planned"),
        ("Summary table 4", "E21", "Urgent"),
        ("Summary table 3", "A3", "Summary table 9: something else"),  # table title no longer matches
        ("Summary table 1", "A13", "2015-16"),  # first fiscal-year row changed
    ],
)
def test_layout_drift_is_detected(sheet: str, cell: str, value: object) -> None:
    with pytest.raises(LayoutDriftError):
        extract(mutate(sheet, cell, value), FY)


@needs_workbook
@pytest.mark.parametrize(
    ("sheet", "cell", "value"),
    [
        ("Summary table 3", "B13", -5),
        ("Summary table 3", "B13", 1500.5),
        ("Summary table 3", "B13", "lots"),
        ("Summary table 3", "B13", "1,508,290"),
        ("Summary table 3", "C14", "=SUM(A1:A2)"),
        ("Summary table 5", "D13", 7.5),
    ],
)
def test_malformed_cells_raise_with_their_location(sheet: str, cell: str, value: object) -> None:
    with pytest.raises(CellValueError, match=cell):
        extract(mutate(sheet, cell, value), FY)


@needs_workbook
def test_suppressed_and_missing_cells_are_preserved_as_such_not_zero() -> None:
    wb = fresh_workbook()
    wb["Summary table 3"]["C14"].value = "*"
    wb["Summary table 3"]["D14"].value = None
    wb["Summary table 3"]["E14"].value = "-"
    ex = extract(wb, FY)
    got = {
        o.cell: (o.status, o.value)
        for o in ex.observations
        if o.table == "ST3" and o.cell in {"C14", "D14", "E14"}
    }
    assert got == {"C14": ("suppressed", None), "D14": ("missing", None), "E14": ("not_applicable", None)}


@needs_workbook
def test_missing_sheet_is_an_error() -> None:
    wb = fresh_workbook()
    del wb["Summary table 6"]
    with pytest.raises(KeyError):
        extract(wb, FY)
