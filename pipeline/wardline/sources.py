"""Source manifest: loading, URL allow-listing and local-file verification.

The downloader uses `is_allowed_url`. The `verify_local` function checks a raw file against the SHA-256
in `data/sources.json` without a network request. See docs/DATA_SOURCES.md for retrieval and verification.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

SUPPORTED_SCHEMA_VERSIONS = frozenset({"0.1"})
RETRIEVED = "retrieved"
_CHUNK = 1 << 20


class ManifestError(ValueError):
    """The source manifest is malformed or violates the policy contract."""


@dataclass(frozen=True)
class Policy:
    allowed_hosts: frozenset[str]
    https_only: bool
    max_bytes: int
    allowed_content_types: frozenset[str]
    user_agent: str


@dataclass(frozen=True)
class Source:
    source_id: str
    status: str
    record: dict[str, Any]

    @property
    def is_retrieved(self) -> bool:
        return self.status == RETRIEVED


@dataclass(frozen=True)
class VerifyResult:
    source_id: str
    status: str  # ok | missing | size_mismatch | hash_mismatch | unsafe_path
    detail: str

    @property
    def ok(self) -> bool:
        return self.status == "ok"


def _require(mapping: dict[str, Any], key: str, kind: type, where: str) -> Any:
    value = mapping.get(key)
    if not isinstance(value, kind):
        raise ManifestError(f"{where}: '{key}' must be {kind.__name__}")
    return value


def load_manifest(path: Path) -> tuple[Policy, list[Source]]:
    """Parse and validate the manifest. Raises ManifestError; never returns a partially valid result."""
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ManifestError(f"cannot read manifest {path}: {exc}") from exc
    if not isinstance(data, dict):
        raise ManifestError("manifest root must be an object")
    if data.get("schema_version") not in SUPPORTED_SCHEMA_VERSIONS:
        raise ManifestError(f"unsupported schema_version {data.get('schema_version')!r}")

    p = _require(data, "policy", dict, "manifest")
    hosts = _require(p, "allowed_hosts", list, "policy")
    if not hosts or not all(isinstance(h, str) and h == h.lower() and h for h in hosts):
        raise ManifestError("policy.allowed_hosts must be a non-empty list of lower-case host names")
    max_bytes = _require(p, "max_bytes", int, "policy")
    if max_bytes <= 0:
        raise ManifestError("policy.max_bytes must be positive")
    policy = Policy(
        allowed_hosts=frozenset(hosts),
        https_only=bool(p.get("https_only", True)),
        max_bytes=max_bytes,
        allowed_content_types=frozenset(_require(p, "allowed_content_types", list, "policy")),
        user_agent=_require(p, "user_agent", str, "policy"),
    )

    sources: list[Source] = []
    seen: set[str] = set()
    for i, rec in enumerate(_require(data, "sources", list, "manifest")):
        if not isinstance(rec, dict):
            raise ManifestError(f"sources[{i}] must be an object")
        sid = _require(rec, "source_id", str, f"sources[{i}]")
        if sid in seen:
            raise ManifestError(f"duplicate source_id {sid!r}")
        seen.add(sid)
        status = _require(rec, "status", str, sid)
        if status == RETRIEVED:
            for key in ("attachment_url", "local_path", "sha256", "bytes", "license"):
                if key not in rec:
                    raise ManifestError(f"{sid}: a retrieved source must record '{key}'")
        sources.append(Source(source_id=sid, status=status, record=rec))
    return policy, sources


def is_allowed_url(url: str, policy: Policy) -> bool:
    """True only for an https URL on an allow-listed host: exact host match, no credentials, default port.

    Rejects the classic bypasses: userinfo tricks (`https://allowed.host@evil.example/`), look-alike
    suffixes (`allowed.host.evil.example`), non-default ports and plain http.
    """
    try:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        port = parts.port
    except ValueError:
        return False
    if policy.https_only and parts.scheme != "https":
        return False
    if parts.scheme not in {"http", "https"}:
        return False
    if parts.username is not None or parts.password is not None:
        return False
    if port not in {None, 443}:
        return False
    return host in policy.allowed_hosts


def sha256_file(path: Path) -> str:
    """Upper-case hex SHA-256 (the manifest's convention), streamed so large files are fine."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(_CHUNK), b""):
            digest.update(chunk)
    return digest.hexdigest().upper()


def verify_local(source: Source, repo_root: Path) -> VerifyResult:
    """Re-check a retrieved source's local raw file against the manifest (size, then SHA-256)."""
    sid = source.source_id
    raw_root = (repo_root / "data" / "raw").resolve()
    target = (repo_root / str(source.record["local_path"])).resolve()
    if not target.is_relative_to(raw_root):
        return VerifyResult(sid, "unsafe_path", f"{source.record['local_path']} resolves outside data/raw")
    if not target.is_file():
        return VerifyResult(
            sid, "missing", f"{source.record['local_path']} not found (re-acquire per SOURCES.md)"
        )
    actual_size = target.stat().st_size
    if actual_size != source.record["bytes"]:
        return VerifyResult(
            sid, "size_mismatch", f"{actual_size} bytes on disk, manifest says {source.record['bytes']}"
        )
    actual = sha256_file(target)
    expected = str(source.record["sha256"]).upper()
    if actual != expected:
        return VerifyResult(sid, "hash_mismatch", f"sha256 {actual} on disk, manifest says {expected}")
    return VerifyResult(sid, "ok", f"{actual_size:,} bytes, sha256 {actual}")
