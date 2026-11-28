"""Explicit, layout-asserted mapping of the NHS HES annual *Summary Tables* workbook.

Nothing here is inferred at run time: every table, header cell, data range, row axis and value column is
declared, and `normalize.extract` asserts each header against the workbook before reading a single number, so a
changed layout fails loudly (LayoutDriftError) instead of silently shifting columns. The mapping was written
from the observed 2025-26 release (SOURCES.md section 1) and is verified against its SHA-256.

Measures are never interchangeable: FAE (finished admission episodes), FCE (finished consultant episodes) and
CC_RECORDS (adult critical-care records) are distinct. ONS_POPULATION is a denominator for published rates,
not an activity measure.
"""

from __future__ import annotations

from dataclasses import dataclass

EXPECTED_SHEETS: tuple[str, ...] = ("Title sheet", "Contents", *(f"Summary table {i}" for i in range(1, 9)))

MEASURES = ("FAE", "FCE", "CC_RECORDS", "CC_AVG_LOS", "ONS_POPULATION")
COUNT_UNITS = frozenset({"count", "population"})  # integer-valued units
FLOAT_UNITS = frozenset({"per_100k", "proportion", "days"})


@dataclass(frozen=True)
class Column:
    col: str
    header_cell: str
    header_text: str
    measure: str
    dimension: str
    fixed: tuple[tuple[str, str], ...]
    unit: str
    definition: str


@dataclass(frozen=True)
class Block:
    name: str
    axis: str  # fiscal_year | month | age_band | ethnicity | imd_decile | weekday
    first_row: int
    last_row: int
    total_row: int | None
    first_label: str
    last_label: str
    columns: tuple[Column, ...]
    expects: tuple[tuple[str, str], ...] = ()


@dataclass(frozen=True)
class Table:
    table_id: str
    sheet: str
    title_prefix: str
    blocks: tuple[Block, ...]


def _c(
    col: str,
    header_cell: str,
    header: str,
    measure: str,
    dimension: str,
    fixed: tuple[tuple[str, str], ...] = (),
    unit: str = "count",
    definition: str | None = None,
) -> Column:
    return Column(col, header_cell, header, measure, dimension, fixed, unit, definition or measure)


_METHOD = "ADMISSION_METHOD"
_AGE = "AGE_BAND"

TABLES: tuple[Table, ...] = (
    Table(
        "ST1",
        "Summary table 1",
        "Summary table 1:",
        (
            Block(
                "annual-headlines",
                "fiscal_year",
                13,
                22,
                None,
                "2016-17",
                "2025-26",
                (
                    _c("B", "B12", "FCEs", "FCE", "total"),
                    _c("C", "C12", "FAEs", "FAE", "total"),
                    _c(
                        "D",
                        "D12",
                        "Elective",
                        "FAE",
                        "admission_method",
                        (("admission_method", "elective"),),
                        definition=_METHOD,
                    ),
                    _c(
                        "E",
                        "E12",
                        "Emergency",
                        "FAE",
                        "admission_method",
                        (("admission_method", "emergency"),),
                        definition=_METHOD,
                    ),
                ),
                expects=(("D11", "FAEs by Admission method"),),
            ),
        ),
    ),
    Table(
        "ST2",
        "Summary table 2",
        "Summary table 2:",
        (
            Block(
                "fce-age-by-sex",
                "age_band",
                12,
                31,
                32,
                "0 - 4",
                "Unknown",
                (
                    _c("B", "B11", "Male", "FCE", "age_by_sex", (("sex", "male"),), definition=_AGE),
                    _c("C", "C11", "Female", "FCE", "age_by_sex", (("sex", "female"),), definition=_AGE),
                    _c("D", "D11", "Total", "FCE", "age_by_sex", (("sex", "total"),), definition=_AGE),
                ),
                expects=(("A11", "Age (years)"),),
            ),
        ),
    ),
    Table(
        "ST3",
        "Summary table 3",
        "Summary table 3:",
        (
            Block(
                "fae-by-month-and-method",
                "month",
                13,
                24,
                25,
                "April",
                "March",
                (
                    _c("B", "B12", "FAEs", "FAE", "total"),
                    _c(
                        "C",
                        "C12",
                        "Elective",
                        "FAE",
                        "admission_method",
                        (("admission_method", "elective"),),
                        definition=_METHOD,
                    ),
                    _c(
                        "D",
                        "D12",
                        "Emergency",
                        "FAE",
                        "admission_method",
                        (("admission_method", "emergency"),),
                        definition=_METHOD,
                    ),
                    _c(
                        "E",
                        "E12",
                        "Other",
                        "FAE",
                        "admission_method",
                        (("admission_method", "other"),),
                        definition=_METHOD,
                    ),
                ),
                expects=(("C11", "Admission method"), ("A12", "Month")),
            ),
        ),
    ),
    Table(
        "ST4",
        "Summary table 4",
        "Summary table 4:",
        (
            Block(
                "fae-by-ethnicity",
                "ethnicity",
                12,
                17,
                None,
                "White",
                "Unknown",
                (
                    _c("B", "B11", "FAEs", "FAE", "ethnicity", definition="ETHNICITY"),
                    _c(
                        "C",
                        "C11",
                        "ONS Population",
                        "ONS_POPULATION",
                        "ethnicity",
                        unit="population",
                        definition="ONS_POPULATION",
                    ),
                    _c(
                        "D",
                        "D11",
                        "Admissions per 100k popn",
                        "FAE",
                        "ethnicity",
                        unit="per_100k",
                        definition="RATE_PER_100K",
                    ),
                ),
                expects=(("A11", "Ethnicity"),),
            ),
            Block(
                "fae-by-imd-decile",
                "imd_decile",
                22,
                31,
                None,
                "Most deprived 10%",
                "Least deprived 10%",
                (
                    _c("B", "B20", "FAEs", "FAE", "imd_decile", definition="IMD_DECILE"),
                    _c(
                        "C",
                        "C20",
                        "ONS population",
                        "ONS_POPULATION",
                        "imd_decile",
                        unit="population",
                        definition="ONS_POPULATION",
                    ),
                    _c(
                        "D",
                        "D20",
                        "Admissions per 100k popn",
                        "FAE",
                        "imd_decile",
                        unit="per_100k",
                        definition="RATE_PER_100K",
                    ),
                    _c(
                        "E",
                        "E21",
                        "Emergency",
                        "FAE",
                        "imd_decile_by_method",
                        (("admission_method", "emergency"),),
                        definition="IMD_DECILE",
                    ),
                    _c(
                        "F",
                        "F21",
                        "Elective",
                        "FAE",
                        "imd_decile_by_method",
                        (("admission_method", "elective"),),
                        definition="IMD_DECILE",
                    ),
                    _c(
                        "G",
                        "G21",
                        "Other",
                        "FAE",
                        "imd_decile_by_method",
                        (("admission_method", "other"),),
                        definition="IMD_DECILE",
                    ),
                ),
                expects=(("A20", "IMD Decile"), ("E20", "Admission method")),
            ),
        ),
    ),
    Table(
        "ST5",
        "Summary table 5",
        "Summary table 5:",
        (
            Block(
                "fce-by-patient-class",
                "fiscal_year",
                13,
                22,
                None,
                "2016-17",
                "2025-26",
                (
                    _c(
                        "B",
                        "B12",
                        "Ordinary episodes",
                        "FCE",
                        "patient_class",
                        (("patient_class", "ordinary"),),
                        definition="PATIENT_CLASS",
                    ),
                    _c(
                        "C",
                        "C12",
                        "Day Cases",
                        "FCE",
                        "patient_class",
                        (("patient_class", "day_case"),),
                        definition="PATIENT_CLASS",
                    ),
                    _c(
                        "D",
                        "D12",
                        "Ordinary episodes",
                        "FCE",
                        "patient_class",
                        (("patient_class", "ordinary"),),
                        unit="proportion",
                        definition="PATIENT_CLASS",
                    ),
                    _c(
                        "E",
                        "E12",
                        "Day Cases",
                        "FCE",
                        "patient_class",
                        (("patient_class", "day_case"),),
                        unit="proportion",
                        definition="PATIENT_CLASS",
                    ),
                ),
                expects=(("B11", "FCEs"), ("D11", "FCEs (%)")),
            ),
        ),
    ),
    Table(
        "ST6",
        "Summary table 6",
        "Summary table 6:",
        (
            Block(
                "critical-care-annual",
                "fiscal_year",
                12,
                21,
                None,
                "2016-17",
                "2025-26",
                (_c("B", "B11", "Number of critical care records", "CC_RECORDS", "total"),),
                expects=(("A11", "Year"),),
            ),
        ),
    ),
    Table(
        "ST7",
        "Summary table 7",
        "Summary table 7:",
        (
            Block(
                "critical-care-age-by-sex",
                "age_band",
                12,
                31,
                32,
                "0-4",
                "Unknown",
                (
                    _c("B", "B11", "Male", "CC_RECORDS", "age_by_sex", (("sex", "male"),), definition=_AGE),
                    _c(
                        "C",
                        "C11",
                        "Female",
                        "CC_RECORDS",
                        "age_by_sex",
                        (("sex", "female"),),
                        definition=_AGE,
                    ),
                    _c("D", "D11", "Total", "CC_RECORDS", "age_by_sex", (("sex", "total"),), definition=_AGE),
                ),
                expects=(("A11", "Age (years)"),),
            ),
        ),
    ),
    Table(
        "ST8",
        "Summary table 8",
        "Summary table 8:",
        (
            Block(
                "critical-care-start-day",
                "weekday",
                13,
                19,
                20,
                "Monday",
                "Sunday",
                (
                    _c(
                        "B",
                        "B12",
                        "Critical Care records",
                        "CC_RECORDS",
                        "weekday_start",
                        definition="WEEKDAY",
                    ),
                    _c(
                        "C",
                        "C12",
                        "Average length of stay",
                        "CC_AVG_LOS",
                        "weekday_start",
                        unit="days",
                        definition="CC_AVG_LOS",
                    ),
                ),
                expects=(("B11", "Start day"),),
            ),
            Block(
                "critical-care-discharge-day",
                "weekday",
                13,
                19,
                20,
                "Monday",
                "Sunday",
                (
                    _c(
                        "D",
                        "D12",
                        "Critical Care records",
                        "CC_RECORDS",
                        "weekday_discharge",
                        definition="WEEKDAY",
                    ),
                    _c(
                        "E",
                        "E12",
                        "Average length of stay",
                        "CC_AVG_LOS",
                        "weekday_discharge",
                        unit="days",
                        definition="CC_AVG_LOS",
                    ),
                ),
                expects=(("D11", "Discharge day"),),
            ),
        ),
    ),
)

# Explicit label -> canonical category mappings (asserted, never guessed).
ETHNICITY = {
    "White": "white",
    "Mixed": "mixed",
    "Asian": "asian",
    "Black": "black",
    "Any other ethnic group": "other",
    "Unknown": "unknown",
}
# IMD decile 1 = most deprived ... 10 = least deprived (the order the table prints them in).
IMD_DECILE = {
    "Most deprived 10%": "1",
    "More deprived 10-20%": "2",
    "More deprived 20-30%": "3",
    "More deprived 30-40%": "4",
    "More deprived 40-50%": "5",
    "Less deprived 40-50%": "6",
    "Less deprived 30-40%": "7",
    "Less deprived 20-30%": "8",
    "Less deprived 10-20%": "9",
    "Least deprived 10%": "10",
}
WEEKDAYS = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")
MONTH_NAMES = (
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
    "January",
    "February",
    "March",
)
