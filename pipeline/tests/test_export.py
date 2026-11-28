"""Bundle export: determinism, hashes, contract, fail-closed behaviour. Builds use a temporary output directory;
the repository's committed bundle is only READ (and compared against a fresh rebuild)."""

from __future__ import annotations

import copy
import hashlib
import json
import shutil
from pathlib import Path
from typing import Any

import pytest
from jsonschema import Draft202012Validator, ValidationError

from wardline.cli import EXIT_BUILD_FAILED, EXIT_OK, main
from wardline.export import DATA_FILES, BuildError, build_official

from .conftest import RAW, REPO_ROOT, needs_workbook

STAMP = "2026-11-24T12:00:00Z"
COMMITTED = REPO_ROOT / "frontend" / "public" / "data" / "official"
SCHEMA = json.loads((REPO_ROOT / "contracts" / "wardline-bundle.schema.json").read_text(encoding="utf-8"))


def validator(name: str) -> Draft202012Validator:
    return Draft202012Validator({"$ref": f"#/$defs/{name}", "$defs": SCHEMA["$defs"]})


def tiny_repo(tmp_path: Path) -> Path:
    """A minimal repo root (manifest, contracts, the real raw file) that a test may break in isolation."""
    root = tmp_path / "repo"
    (root / "data" / "raw" / "nhs-annual-2025-26").mkdir(parents=True)
    shutil.copyfile(RAW, root / "data" / "raw" / "nhs-annual-2025-26" / RAW.name)
    shutil.copyfile(REPO_ROOT / "data" / "sources.json", root / "data" / "sources.json")
    shutil.copytree(REPO_ROOT / "contracts", root / "contracts")
    return root


@needs_workbook
def test_two_builds_are_byte_identical(tmp_path: Path) -> None:
    a = build_official(REPO_ROOT, tmp_path / "a", STAMP)
    b = build_official(REPO_ROOT, tmp_path / "b", STAMP)
    for name in (*DATA_FILES, "manifest.json"):
        assert (tmp_path / "a" / name).read_bytes() == (tmp_path / "b" / name).read_bytes(), name
    assert a.manifest == b.manifest


@needs_workbook
def test_only_the_generation_timestamp_differs_between_builds(tmp_path: Path) -> None:
    build_official(REPO_ROOT, tmp_path / "a", "2026-01-01T00:00:00Z")
    build_official(REPO_ROOT, tmp_path / "b", "2026-12-31T23:59:59Z")
    for name in DATA_FILES:
        assert (tmp_path / "a" / name).read_bytes() == (tmp_path / "b" / name).read_bytes()
    ma = json.loads((tmp_path / "a" / "manifest.json").read_text(encoding="utf-8"))
    mb = json.loads((tmp_path / "b" / "manifest.json").read_text(encoding="utf-8"))
    ma.pop("generated_at")
    mb.pop("generated_at")
    assert ma == mb


@needs_workbook
def test_manifest_hashes_and_sizes_match_the_files_on_disk(tmp_path: Path) -> None:
    result = build_official(REPO_ROOT, tmp_path / "out", STAMP)
    assert {f["name"] for f in result.manifest["files"]} == set(DATA_FILES)
    for f in result.manifest["files"]:
        data = (tmp_path / "out" / f["name"]).read_bytes()
        assert hashlib.sha256(data).hexdigest().upper() == f["sha256"]
        assert len(data) == f["bytes"]
    assert (tmp_path / "out" / "observations.json").read_bytes().endswith(b"\n")
    assert b"\r" not in (tmp_path / "out" / "observations.json").read_bytes()  # LF only


@needs_workbook
def test_the_bundle_satisfies_the_published_contract(tmp_path: Path) -> None:
    build_official(REPO_ROOT, tmp_path / "out", STAMP)
    for name, file in (
        ("observations_file", "observations.json"),
        ("derived_file", "derived.json"),
        ("definitions_file", "definitions.json"),
        ("validation_file", "validation.json"),
        ("manifest", "manifest.json"),
    ):
        validator(name).validate(json.loads((tmp_path / "out" / file).read_text(encoding="utf-8")))


@needs_workbook
def test_the_contract_can_fail(tmp_path: Path) -> None:
    """A contract that cannot reject anything proves nothing. Each mutation below must be refused."""
    build_official(REPO_ROOT, tmp_path / "out", STAMP)
    good: dict[str, Any] = json.loads((tmp_path / "out" / "observations.json").read_text(encoding="utf-8"))

    def broken(edit: Any) -> dict[str, Any]:
        bad = copy.deepcopy(good)
        edit(bad["rows"])
        return bad

    mutations = {
        "missing value must be null (never zero)": lambda rows: rows[0].update(status="missing", value=0),
        "observed value must be a non-negative number": lambda rows: rows[0].update(
            status="observed", value=-1
        ),
        "unknown measure": lambda rows: rows[0].update(measure="PATIENTS"),
        "unknown status": lambda rows: rows[0].update(status="estimated"),
        "extra field": lambda rows: rows[0].update(extra_field=1),
        "period in neither fiscal-year nor month form": lambda rows: rows[0].update(period="2025/26"),
        "month row with a fiscal-year-style period": lambda rows: rows[0].update(
            period_type="month", period="2025-26"
        ),
        "impossible month": lambda rows: rows[0].update(period_type="month", period="2025-13"),
        "no provenance": lambda rows: rows[0].pop("src"),
    }
    for label, edit in mutations.items():
        with pytest.raises(ValidationError):
            validator("observations_file").validate(broken(edit))
        assert label  # the label documents which rule each mutation targets


@needs_workbook
def test_the_committed_bundle_is_exactly_what_the_pipeline_produces(tmp_path: Path) -> None:
    """Guards drift between generated data and its source: regenerate and compare byte for byte."""
    if not COMMITTED.is_dir():
        pytest.skip("no committed bundle yet")
    build_official(REPO_ROOT, tmp_path / "fresh", STAMP)
    for name in DATA_FILES:
        assert (COMMITTED / name).read_bytes() == (tmp_path / "fresh" / name).read_bytes(), (
            f"{name} is stale: run `python -m wardline.cli build --mode official`"
        )
    committed = json.loads((COMMITTED / "manifest.json").read_text(encoding="utf-8"))
    fresh = json.loads((tmp_path / "fresh" / "manifest.json").read_text(encoding="utf-8"))
    committed.pop("generated_at")
    fresh.pop("generated_at")
    assert committed == fresh


# ---- fail closed ---------------------------------------------------------------------------------------------------------------------


@needs_workbook
def test_a_tampered_source_file_writes_nothing(tmp_path: Path) -> None:
    root = tiny_repo(tmp_path)
    raw = root / "data" / "raw" / "nhs-annual-2025-26" / RAW.name
    data = bytearray(raw.read_bytes())
    data[200] ^= (
        0xFF  # flip one byte in the middle (the final zip bytes are zero padding, so a tail edit changes nothing)
    )
    raw.write_bytes(bytes(data))
    out = tmp_path / "out"
    with pytest.raises(BuildError, match="hash_mismatch|size_mismatch"):
        build_official(root, out, STAMP)
    assert not out.exists()


@needs_workbook
def test_unreviewed_source_gaps_write_nothing(tmp_path: Path) -> None:
    root = tiny_repo(tmp_path)
    gaps_file = root / "contracts" / "documented-gaps.json"
    gaps = json.loads(gaps_file.read_text(encoding="utf-8"))
    gaps["gaps"][0]["expected_gap"] += 1  # the documentation no longer matches the source
    gaps_file.write_text(json.dumps(gaps), encoding="utf-8")
    out = tmp_path / "out"
    with pytest.raises(BuildError, match="GAP-ST1-METHOD"):
        build_official(root, out, STAMP)
    assert not out.exists()


@needs_workbook
def test_a_failed_build_leaves_an_existing_good_bundle_untouched(tmp_path: Path) -> None:
    root = tiny_repo(tmp_path)
    out = tmp_path / "out"
    build_official(root, out, STAMP)
    before = {p.name: p.read_bytes() for p in out.iterdir()}
    raw = root / "data" / "raw" / "nhs-annual-2025-26" / RAW.name
    raw.write_bytes(b"not a workbook")
    with pytest.raises(BuildError):
        build_official(root, out, STAMP)
    assert {p.name: p.read_bytes() for p in out.iterdir()} == before


@needs_workbook
def test_stale_files_are_removed_after_a_successful_build(tmp_path: Path) -> None:
    out = tmp_path / "out"
    out.mkdir()
    (out / "old-synthetic.json").write_text("{}", encoding="utf-8")
    build_official(REPO_ROOT, out, STAMP)
    assert not (out / "old-synthetic.json").exists()
    assert sorted(p.name for p in out.iterdir()) == sorted([*DATA_FILES, "manifest.json"])


@needs_workbook
def test_cli_build_success_and_failure_exit_codes(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert (
        main(["build", "--mode", "official", "--out", str(tmp_path / "ok"), "--generated-at", STAMP])
        == EXIT_OK
    )
    out = capsys.readouterr().out
    assert "0 unexpected failures" in out and "documented source gaps" in out

    root = tiny_repo(tmp_path)
    (root / "data" / "raw" / "nhs-annual-2025-26" / RAW.name).write_bytes(b"x")
    code = main(["build", "--mode", "official", "--root", str(root), "--out", str(tmp_path / "bad")])
    assert code == EXIT_BUILD_FAILED
    assert "BUILD FAILED (nothing written)" in capsys.readouterr().err
    assert not (tmp_path / "bad").exists()


def test_fixture_mode_is_not_implemented_and_therefore_cannot_be_mixed_in() -> None:
    with pytest.raises(SystemExit) as exc:
        main(["build", "--mode", "fixture"])
    assert exc.value.code == 2
