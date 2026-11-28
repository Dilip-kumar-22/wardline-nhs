from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pytest

from wardline.cli import EXIT_BLOCKED_STRICT, EXIT_MANIFEST, EXIT_OK, EXIT_VERIFY_FAILED, main

REPO_ROOT = Path(__file__).resolve().parents[2]
RAW = REPO_ROOT / "data" / "raw" / "nhs-annual-2025-26" / "hosp-epis-stat-admi-summary-tabs-2025-26.xlsx"
REAL_SHA = "8E1C131D37DF0E5463C2C2836425B8D18A7B6AB2A23C1C599239B5144F255C8F"


def tiny_root(tmp_path: Path, content: bytes, declared: bytes) -> Path:
    (tmp_path / "data" / "raw" / "s1").mkdir(parents=True)
    (tmp_path / "data" / "raw" / "s1" / "x.bin").write_bytes(content)
    manifest = {
        "schema_version": "0.1",
        "policy": {
            "allowed_hosts": ["files.digital.nhs.uk"],
            "https_only": True,
            "max_bytes": 1000,
            "allowed_content_types": [],
            "user_agent": "t",
        },
        "sources": [
            {
                "source_id": "S1",
                "status": "retrieved",
                "attachment_url": "https://files.digital.nhs.uk/x.bin",
                "local_path": "data/raw/s1/x.bin",
                "sha256": hashlib.sha256(declared).hexdigest().upper(),
                "bytes": len(declared),
                "license": {"name": "OGL"},
            },
            {"source_id": "S2", "status": "blocked_cloudflare_challenge"},
        ],
    }
    (tmp_path / "data" / "sources.json").write_text(json.dumps(manifest), encoding="utf-8")
    return tmp_path


def test_audit_passes_and_reports_blocked_sources(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = tiny_root(tmp_path, b"hello", b"hello")
    assert main(["audit-sources", "--root", str(root)]) == EXIT_OK
    out = capsys.readouterr().out
    assert "OK     S1" in out
    assert "BLOCKED S2" in out


def test_audit_fails_on_tampered_raw_file(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    root = tiny_root(tmp_path, b"hellp", b"hello")
    assert main(["audit-sources", "--root", str(root)]) == EXIT_VERIFY_FAILED
    assert "FAILED S1" in capsys.readouterr().out


def test_strict_mode_fails_while_any_source_is_blocked(tmp_path: Path) -> None:
    root = tiny_root(tmp_path, b"hello", b"hello")
    assert main(["audit-sources", "--root", str(root), "--strict"]) == EXIT_BLOCKED_STRICT


def test_missing_manifest_is_a_manifest_error(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["audit-sources", "--root", str(tmp_path)]) == EXIT_MANIFEST
    assert "MANIFEST ERROR" in capsys.readouterr().err


def test_unknown_command_is_rejected() -> None:
    with pytest.raises(SystemExit) as exc:
        main(["frobnicate"])  # commands that do not exist are rejected (fetch/register arrive later in G2)
    assert exc.value.code == 2


@pytest.mark.skipif(
    not RAW.is_file(), reason="real NHS workbook not present: re-acquire per SOURCES.md section 8"
)
def test_the_real_raw_workbook_still_matches_the_manifest(capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["audit-sources", "--root", str(REPO_ROOT)]) == EXIT_OK
    out = capsys.readouterr().out
    assert f"sha256 {REAL_SHA}" in out
    assert "BLOCKED NHS-MONTHLY-INDEX" in out
