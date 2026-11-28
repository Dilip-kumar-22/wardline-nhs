"""Reconciliation and mutation tests. Every assertion in validate.py must be able to FAIL: each mutation below edits ONE
source cell in an in-memory copy of the real workbook and proves the matching assertion fires (G0's mutation test,
extended to the new extraction logic). The raw file is never modified."""

from __future__ import annotations

import dataclasses
import json
from collections.abc import Callable
from pathlib import Path

import pytest
from openpyxl.workbook.workbook import Workbook

from wardline.derive import derive_all
from wardline.ingest import WorkbookIdentity
from wardline.normalize import extract
from wardline.validate import ValidationReport, validate

from .conftest import FY, GAPS, fresh_workbook, needs_workbook

DOCUMENTED = {
    "GAP-ST1-METHOD": 1_910_553,
    "GAP-ST2-SEX": 28_198,
    "GAP-ST4-IMD": 577_969,
    "GAP-ST7-SEX": 1_660,
}


def run(
    identity: WorkbookIdentity, edit: Callable[[Workbook], None] | None = None, gaps: Path = GAPS
) -> ValidationReport:
    wb = fresh_workbook()
    if edit:
        edit(wb)
    ex = extract(wb, FY)
    return validate(ex, derive_all(ex.observations, FY), identity, gaps)


def failing(report: ValidationReport) -> set[str]:
    return {a.id for a in report.unexpected_failures}


def set_cell(sheet: str, cell: str, delta: int) -> Callable[[Workbook], None]:
    def edit(wb: Workbook) -> None:
        wb[sheet][cell].value = wb[sheet][cell].value + delta

    return edit


@needs_workbook
def test_the_real_workbook_validates_with_no_unexpected_failures(report: ValidationReport) -> None:
    s = report.summary()
    assert s["unexpected_failures"] == []
    assert s["documented_source_gaps"] == 4
    assert s["hold"] >= 30  # assertions that can fail and hold
    assert s["assertions"] == s["hold"] + s["documented_source_gaps"]


@needs_workbook
def test_the_four_documented_gaps_have_exactly_the_documented_sizes(report: ValidationReport) -> None:
    gaps = {a.id: a for a in report.assertions if a.status == "documented_gap"}
    assert set(gaps) == set(DOCUMENTED)
    for gid, size in DOCUMENTED.items():
        assert f"gap {size:,}" in gaps[gid].detail, gid


@needs_workbook
def test_inferred_causes_are_labelled_as_inferences(report: ValidationReport) -> None:
    detail = {a.id: a.detail for a in report.assertions if a.status == "documented_gap"}
    # the contract keeps the inference labelled as one; what a reader sees says only that the source gives no cause
    assert detail["GAP-ST2-SEX"].endswith("cause: not stated by the source")
    assert detail["GAP-ST7-SEX"].endswith("cause: not stated by the source")
    contract = json.loads(GAPS.read_text(encoding="utf-8"))
    causes = {g["id"]: g["cause"] for g in contract["gaps"]}
    assert causes["GAP-ST2-SEX"].startswith("INFERENCE, not stated by the source")
    assert causes["GAP-ST4-IMD"].startswith("Not stated by the source")


@needs_workbook
@pytest.mark.parametrize(
    ("label", "edit", "must_fail"),
    [
        ("ST3 April FAEs +1", set_cell("Summary table 3", "B13", 1), {"R01-total", "R02", "D03"}),
        ("ST3 March Elective +1", set_cell("Summary table 3", "C24", 1), {"R01-elective", "R02"}),
        ("ST3 published Total Emergency +1", set_cell("Summary table 3", "D25", 1), {"R01-emergency", "R03"}),
        (
            "ST1 2025-26 FAE +1",
            set_cell("Summary table 1", "C22", 1),
            {"R03", "R04", "R06", "GAP-ST1-METHOD", "GAP-ST4-IMD"},
        ),
        ("ST1 2025-26 Emergency +1", set_cell("Summary table 1", "E22", 1), {"R03", "R04", "GAP-ST1-METHOD"}),
        ("ST2 Male 0-4 +1", set_cell("Summary table 2", "B12", 1), {"R05-ST2-row", "R05-ST2-male"}),
        ("ST2 published Female total +1", set_cell("Summary table 2", "C32", 1), {"R05-ST2-female"}),
        ("ST4 Asian FAEs +1", set_cell("Summary table 4", "B14", 1), {"R06", "R11"}),
        ("ST4 decile 3 Emergency +1", set_cell("Summary table 4", "E24", 1), {"R07"}),
        ("ST4 published rate +1", set_cell("Summary table 4", "D12", 1), {"R11"}),
        ("ST5 2025-26 Day cases +1", set_cell("Summary table 5", "C22", 1), {"R08", "R09"}),
        (
            "ST5 published share edited",
            set_cell("Summary table 5", "D22", 0),
            set(),
        ),  # no-op control: must stay green
        (
            "ST6 2025-26 +1",
            set_cell("Summary table 6", "B21", 1),
            {"R10-weekday_start", "R10-weekday_discharge", "GAP-ST7-SEX"},
        ),
        ("ST7 Female 90+ +1", set_cell("Summary table 7", "C30", 1), {"R05-ST7-row", "R05-ST7-female"}),
        ("ST8 Monday start +1", set_cell("Summary table 8", "B13", 1), {"R10-weekday_start"}),
    ],
)
def test_mutation_is_detected(
    identity: WorkbookIdentity, label: str, edit: Callable[[Workbook], None], must_fail: set[str]
) -> None:
    got = failing(run(identity, edit))
    assert must_fail <= got, f"{label}: expected {sorted(must_fail)} to fail, got {sorted(got)}"
    if not must_fail:
        assert got == set(), f"{label}: the control mutation must not change the result"


@needs_workbook
def test_unchanged_workbook_passes_the_mutation_baseline(identity: WorkbookIdentity) -> None:
    assert failing(run(identity)) == set()


@needs_workbook
def test_a_closed_gap_is_reported_not_silently_accepted(identity: WorkbookIdentity) -> None:
    """If NHS fixed a source discrepancy, the documentation is stale: the build must say so."""

    def close_st2_gap(wb: Workbook) -> None:
        ws = wb["Summary table 2"]
        ws["D32"].value = wb["Summary table 1"]["B22"].value  # make ST2 Total equal the headline FCE

    assert "GAP-ST2-SEX" in failing(run(identity, close_st2_gap))


@needs_workbook
def test_a_different_source_file_cannot_inherit_the_gap_documentation(identity: WorkbookIdentity) -> None:
    other = dataclasses.replace(identity, sha256="0" * 64)
    assert "G00" in failing(run(other))


@needs_workbook
def test_a_suppressed_month_is_caught_as_a_coverage_failure_not_summed_as_zero(
    identity: WorkbookIdentity,
) -> None:
    def suppress_june(wb: Workbook) -> None:
        wb["Summary table 3"]["B15"].value = "*"

    got = failing(run(identity, suppress_june))
    # the missing month breaks the reconciliation loudly (a suppressed cell has no value to sum); it is never read as 0
    assert got, "a suppressed month must not pass silently"


@needs_workbook
def test_documented_gap_contract_is_tied_to_the_workbook_hash() -> None:
    contract = json.loads(GAPS.read_text(encoding="utf-8"))
    sources = json.loads((GAPS.parents[1] / "data" / "sources.json").read_text(encoding="utf-8"))["sources"]
    retrieved = next(s for s in sources if s["status"] == "retrieved")
    assert contract["applies_to"]["sha256"] == retrieved["sha256"]
