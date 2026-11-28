"""The second bundle: deterministic, hash-listed, and written only when everything holds."""

from __future__ import annotations

import hashlib
import json
import shutil
from pathlib import Path

import pytest

from wardline.export import BuildError
from wardline.series_export import DATA_FILES, PROTOCOL, build_series

from .conftest import REPO_ROOT
from .test_ae_series import RAW, needs_series

STAMP = "2026-11-26T00:00:00Z"


def _root(tmp_path: Path) -> Path:
    root = tmp_path / "repo"
    (root / "data").mkdir(parents=True)
    shutil.copyfile(REPO_ROOT / "data" / "sources.json", root / "data" / "sources.json")
    target = root / RAW.relative_to(REPO_ROOT)
    target.parent.mkdir(parents=True)
    shutil.copyfile(RAW, target)
    (root / PROTOCOL).parent.mkdir(parents=True)
    shutil.copyfile(REPO_ROOT / PROTOCOL, root / PROTOCOL)
    return root


@needs_series
def test_two_builds_are_byte_identical_and_hashes_match(tmp_path: Path) -> None:
    root = _root(tmp_path)
    a = build_series(root, tmp_path / "a", STAMP)
    build_series(root, tmp_path / "b", STAMP)
    names = sorted(p.name for p in (tmp_path / "a").iterdir())
    assert names == sorted([*DATA_FILES, "manifest.json"])
    for name in names:
        assert (tmp_path / "a" / name).read_bytes() == (tmp_path / "b" / name).read_bytes()
    manifest = json.loads((tmp_path / "a" / "manifest.json").read_text(encoding="utf-8"))
    for entry in manifest["files"]:
        body = (tmp_path / "a" / entry["name"]).read_bytes()
        assert (len(body), hashlib.sha256(body).hexdigest().upper()) == (entry["bytes"], entry["sha256"])
    assert manifest["coverage"]["months"] == 137 and manifest["validation"] == {"assertions": 5, "hold": 5}
    observations = json.loads((tmp_path / "a" / "observations.json").read_text(encoding="utf-8"))
    assert len(observations["rows"]) == 137 * 6
    assert a.manifest["source"]["sha256"] == manifest["source"]["sha256"]


@needs_series
def test_committed_bundle_equals_a_fresh_build(tmp_path: Path) -> None:
    committed = REPO_ROOT / "frontend" / "public" / "data" / "ae"
    stamp = json.loads((committed / "manifest.json").read_text(encoding="utf-8"))["generated_at"]
    build_series(_root(tmp_path), tmp_path / "fresh", stamp)
    for name in (*DATA_FILES, "manifest.json"):
        assert (tmp_path / "fresh" / name).read_bytes() == (committed / name).read_bytes(), name


@needs_series
def test_tampered_file_writes_nothing(tmp_path: Path) -> None:
    root = _root(tmp_path)
    target = root / RAW.relative_to(REPO_ROOT)
    target.write_bytes(target.read_bytes() + b"x")
    with pytest.raises(BuildError, match="size_mismatch"):
        build_series(root, tmp_path / "out", STAMP)
    assert not (tmp_path / "out").exists()


def test_no_source_is_a_build_error(tmp_path: Path) -> None:
    (tmp_path / "data").mkdir()
    manifest = json.loads((REPO_ROOT / "data" / "sources.json").read_text(encoding="utf-8"))
    manifest["sources"] = [s for s in manifest["sources"] if s.get("schema") != "nhse-ae-monthly-timeseries"]
    (tmp_path / "data" / "sources.json").write_text(json.dumps(manifest), encoding="utf-8")
    with pytest.raises(BuildError, match="exactly one retrieved source"):
        build_series(tmp_path, tmp_path / "out", STAMP)
