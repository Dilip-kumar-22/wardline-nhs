from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import pytest

from wardline.sources import (
    ManifestError,
    Policy,
    Source,
    is_allowed_url,
    load_manifest,
    sha256_file,
    verify_local,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
POLICY = Policy(
    allowed_hosts=frozenset({"files.digital.nhs.uk", "digital.nhs.uk"}),
    https_only=True,
    max_bytes=50 * 1024 * 1024,
    allowed_content_types=frozenset({"text/csv"}),
    user_agent="test",
)


def valid_manifest() -> dict[str, Any]:
    return {
        "schema_version": "0.1",
        "policy": {
            "allowed_hosts": ["files.digital.nhs.uk"],
            "https_only": True,
            "max_bytes": 1000,
            "allowed_content_types": ["text/csv"],
            "user_agent": "test",
        },
        "sources": [
            {
                "source_id": "S1",
                "status": "retrieved",
                "attachment_url": "https://files.digital.nhs.uk/x.csv",
                "local_path": "data/raw/s1/x.csv",
                "sha256": "00",
                "bytes": 1,
                "license": {"name": "OGL"},
            },
            {"source_id": "S2", "status": "blocked_cloudflare_challenge"},
        ],
    }


def write_manifest(tmp_path: Path, data: dict[str, Any]) -> Path:
    path = tmp_path / "sources.json"
    path.write_text(json.dumps(data), encoding="utf-8")
    return path


# ---- URL allow-list ---------------------------------------------------------------------------------
@pytest.mark.parametrize(
    "url",
    [
        "https://files.digital.nhs.uk/94/B80261/hosp-epis-stat-admi-summary-tabs-2025-26.xlsx",
        "https://digital.nhs.uk/data-and-information/publications/statistical/x",
        "https://FILES.DIGITAL.NHS.UK/x.csv",
        "https://files.digital.nhs.uk:443/x.csv",
    ],
)
def test_allows_official_https_urls(url: str) -> None:
    assert is_allowed_url(url, POLICY)


@pytest.mark.parametrize(
    ("url", "why"),
    [
        ("http://files.digital.nhs.uk/x.csv", "plain http"),
        ("https://files.digital.nhs.uk@evil.example/x.csv", "userinfo trick: real host is evil.example"),
        ("https://evil.example@files.digital.nhs.uk/x.csv", "credentials in URL"),
        ("https://files.digital.nhs.uk.evil.example/x.csv", "look-alike suffix"),
        ("https://evil-files.digital.nhs.uk/x.csv", "unlisted sibling host"),
        ("https://evil.example/files.digital.nhs.uk/x.csv", "allowed host only in the path"),
        ("https://files.digital.nhs.uk:8443/x.csv", "non-default port"),
        ("ftp://files.digital.nhs.uk/x.csv", "non-http scheme"),
        ("//files.digital.nhs.uk/x.csv", "scheme-relative"),
        ("file:///C:/Windows/win.ini", "local file"),
        ("javascript:alert(1)", "script scheme"),
        ("https://[::1/x.csv", "malformed host"),
        ("", "empty"),
    ],
)
def test_rejects_unsafe_urls(url: str, why: str) -> None:
    assert not is_allowed_url(url, POLICY), why


# ---- hashing and local verification -----------------------------------------------------------------
def test_sha256_matches_the_published_test_vector(tmp_path: Path) -> None:
    f = tmp_path / "abc.bin"
    f.write_bytes(b"abc")
    assert sha256_file(f) == "BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD"


def make_source(content: bytes, local_path: str = "data/raw/s1/x.bin", **over: Any) -> Source:
    record: dict[str, Any] = {
        "source_id": "S1",
        "status": "retrieved",
        "local_path": local_path,
        "bytes": len(content),
        "sha256": hashlib.sha256(content).hexdigest().upper(),
    }
    record.update(over)
    return Source("S1", "retrieved", record)


def place(tmp_path: Path, content: bytes) -> None:
    target = tmp_path / "data" / "raw" / "s1" / "x.bin"
    target.parent.mkdir(parents=True)
    target.write_bytes(content)


def test_verify_ok(tmp_path: Path) -> None:
    place(tmp_path, b"hello")
    assert verify_local(make_source(b"hello"), tmp_path).ok


def test_verify_missing_file(tmp_path: Path) -> None:
    result = verify_local(make_source(b"hello"), tmp_path)
    assert result.status == "missing"


def test_verify_detects_same_size_tampering(tmp_path: Path) -> None:
    place(tmp_path, b"hellp")  # one byte different, same length
    assert verify_local(make_source(b"hello"), tmp_path).status == "hash_mismatch"


def test_verify_detects_size_change(tmp_path: Path) -> None:
    place(tmp_path, b"hello!!")
    assert verify_local(make_source(b"hello"), tmp_path).status == "size_mismatch"


def test_verify_refuses_paths_outside_raw(tmp_path: Path) -> None:
    (tmp_path / "data" / "raw").mkdir(parents=True)
    (tmp_path / "secret.bin").write_bytes(b"hello")
    for evil in ("secret.bin", "data/raw/../../secret.bin", "../secret.bin"):
        assert verify_local(make_source(b"hello", local_path=evil), tmp_path).status == "unsafe_path", evil


# ---- manifest loading -------------------------------------------------------------------------------
def test_loads_a_valid_manifest(tmp_path: Path) -> None:
    policy, sources = load_manifest(write_manifest(tmp_path, valid_manifest()))
    assert policy.allowed_hosts == {"files.digital.nhs.uk"}
    assert [s.source_id for s in sources] == ["S1", "S2"]
    assert sources[0].is_retrieved
    assert not sources[1].is_retrieved


@pytest.mark.parametrize(
    "mutate",
    [
        lambda d: d.pop("policy"),
        lambda d: d.update(schema_version="9.9"),
        lambda d: d["policy"].update(allowed_hosts=[]),
        lambda d: d["policy"].update(allowed_hosts=["Files.Digital.NHS.uk"]),
        lambda d: d["policy"].update(max_bytes=0),
        lambda d: d["sources"].append({"source_id": "S1", "status": "blocked"}),
        lambda d: d["sources"][0].pop("sha256"),
        lambda d: d["sources"][0].pop("license"),
        lambda d: d["sources"].append("not an object"),
    ],
    ids=[
        "no-policy",
        "bad-version",
        "empty-hosts",
        "uppercase-host",
        "zero-max",
        "duplicate-id",
        "no-sha",
        "no-licence",
        "non-object",
    ],
)
def test_rejects_malformed_manifests(tmp_path: Path, mutate: Any) -> None:
    data = valid_manifest()
    mutate(data)
    with pytest.raises(ManifestError):
        load_manifest(write_manifest(tmp_path, data))


def test_rejects_unreadable_or_non_json(tmp_path: Path) -> None:
    with pytest.raises(ManifestError):
        load_manifest(tmp_path / "missing.json")
    bad = tmp_path / "bad.json"
    bad.write_text("{not json", encoding="utf-8")
    with pytest.raises(ManifestError):
        load_manifest(bad)


def test_the_repository_manifest_is_valid_and_honest() -> None:
    policy, sources = load_manifest(REPO_ROOT / "data" / "sources.json")
    by_id = {s.source_id: s for s in sources}
    retrieved = [s for s in sources if s.is_retrieved]
    assert [s.source_id for s in retrieved] == [
        "NHS-ANNUAL-2526-SUMMARY-TABS",
        "NHSE-AE-MONTHLY-TIMESERIES-2026-10",
        "NHSE-AE-DEFINITIONS-V5",
        "NHSE-AE-CRS-IMPACT",
        "NHSE-AE-COMMENTARY-2026-03",
        "NHSE-MAR-COMMISSIONER-TIMESERIES-2020-05",
    ]
    assert by_id["NHS-MONTHLY-INDEX"].status == "blocked_cloudflare_challenge"
    for s in retrieved:
        assert is_allowed_url(str(s.record["attachment_url"]), policy)
        assert s.record["license"]["name"] == "Open Government Licence v3.0"
    # the second series is registered as a different measure, never as HES
    assert "NOT the same measure" in str(by_id["NHSE-AE-MONTHLY-TIMESERIES-2026-10"].record["comparability"])
    # every blocked source records why, and none pretends to have a file
    for s in sources:
        if s.status.startswith("blocked"):
            assert "attachment_url" not in s.record
            assert "sha256" not in s.record
