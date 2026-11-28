"""Bounded, allow-listed, verified downloads and manual-file registration (docs/DATA_SOURCES.md acquisition strategy).

Every hop (including each redirect) must be an allow-listed https URL. The body is streamed with a hard size limit,
checked for content type and file signature, hashed, and only then moved into place; a partial file never remains
and an existing file is never overwritten with different bytes. The network is reached only through `Transport`,
so every rule is tested offline. The pipeline never attempts to defeat bot protection: a challenge page is simply a
failed download (wrong content type / HTTP 403), reported as such.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import urllib.error
import urllib.request
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Protocol
from urllib.parse import unquote, urljoin, urlsplit

from .sources import ManifestError, Policy, is_allowed_url, load_manifest, sha256_file

REDIRECTS = frozenset({301, 302, 303, 307, 308})
SIGNATURES = {".xlsx": b"PK\x03\x04", ".zip": b"PK\x03\x04", ".xls": b"\xd0\xcf\x11\xe0", ".pdf": b"%PDF"}
EXTENSIONS = frozenset({".xlsx", ".xls", ".csv", ".zip", ".pdf"})
CHUNK = 64 * 1024
MAX_NAME = 150


class FetchError(RuntimeError):
    """A download was refused or failed verification. Nothing was left behind."""


class Response(Protocol):
    @property
    def status(self) -> int: ...

    @property
    def headers(self) -> Mapping[str, str]: ...  # lower-case keys

    def read(self, size: int) -> bytes: ...

    def close(self) -> None: ...


class Transport(Protocol):
    def open(self, url: str, *, timeout: float, user_agent: str) -> Response: ...


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_args: Any, **_kwargs: Any) -> None:
        return None  # surface 3xx so each hop is validated against the allow-list


class _UrllibResponse:
    def __init__(self, raw: Any, status: int, headers: Mapping[str, str]) -> None:
        self._raw, self.status, self.headers = raw, status, headers

    def read(self, size: int) -> bytes:
        data: bytes = self._raw.read(size)
        return data

    def close(self) -> None:
        self._raw.close()


class UrllibTransport:
    """The real network transport (stdlib only). Not used in tests."""

    def open(self, url: str, *, timeout: float, user_agent: str) -> Response:
        opener = urllib.request.build_opener(_NoRedirect)
        request = urllib.request.Request(url, headers={"User-Agent": user_agent})  # noqa: S310 - allow-listed https only
        try:
            raw = opener.open(request, timeout=timeout)
        except urllib.error.HTTPError as err:  # 3xx/4xx/5xx arrive here when redirects are disabled
            return _UrllibResponse(err, err.code, {k.lower(): v for k, v in err.headers.items()})
        except (urllib.error.URLError, TimeoutError, OSError) as err:
            raise FetchError(f"network error: {err}") from err
        return _UrllibResponse(raw, raw.status, {k.lower(): v for k, v in raw.headers.items()})


@dataclass(frozen=True)
class FetchResult:
    path: Path
    sha256: str
    bytes: int
    url: str
    content_type: str
    outcome: str  # downloaded | already_present


def safe_filename(url: str) -> str:
    name = unquote(Path(urlsplit(url).path).name)
    cleaned = re.sub(r"[^A-Za-z0-9._ -]", "_", name).strip()
    if (
        not cleaned
        or cleaned.startswith(".")
        or len(cleaned) > MAX_NAME
        or "/" in name
        or "\\" in name
        or ".." in name
    ):
        raise FetchError(f"unsafe or empty file name derived from the URL: {name!r}")
    if Path(cleaned).suffix.lower() not in EXTENSIONS:
        raise FetchError(
            f"file type {Path(cleaned).suffix!r} is not accepted (allowed: {sorted(EXTENSIONS)})"
        )
    return cleaned


def _check_signature(first: bytes, suffix: str) -> None:
    if suffix in SIGNATURES and not first.startswith(SIGNATURES[suffix]):
        raise FetchError(f"content does not look like {suffix} (bad file signature): not saved")
    if suffix == ".csv":
        if b"\x00" in first:
            raise FetchError("content does not look like text CSV (NUL bytes): not saved")
        try:
            first.decode("utf-8-sig")
        except UnicodeDecodeError:
            try:
                first.decode("cp1252")
            except UnicodeDecodeError as exc:
                raise FetchError("content is not decodable text: not saved") from exc


def fetch(  # noqa: PLR0912, PLR0915
    url: str,
    dest_dir: Path,
    policy: Policy,
    transport: Transport,
    *,
    expected_sha256: str | None = None,
    max_redirects: int = 3,
    timeout: float = 30.0,
) -> FetchResult:
    if not is_allowed_url(url, policy):
        raise FetchError(f"URL is not an allow-listed https URL: {url}")
    name = safe_filename(url)
    suffix = Path(name).suffix.lower()
    final = dest_dir / name
    if dest_dir.exists() and any(p.name != name for p in dest_dir.iterdir()):
        raise FetchError(f"destination {dest_dir} must be a new or empty directory (one source per folder)")
    part = dest_dir / f"{name}.part"

    current = url
    response: Response | None = None
    for _hop in range(max_redirects + 1):
        try:
            response = transport.open(current, timeout=timeout, user_agent=policy.user_agent)
        except TimeoutError as exc:
            raise FetchError(f"timed out: {exc}") from exc
        if response.status in REDIRECTS:
            location = response.headers.get("location", "")
            response.close()
            current = urljoin(current, location)
            if not is_allowed_url(current, policy):
                raise FetchError(f"redirect to a URL that is not allow-listed: {current}")
            continue
        break
    else:
        raise FetchError(f"more than {max_redirects} redirects")
    assert response is not None
    try:
        if response.status != 200:
            raise FetchError(f"HTTP {response.status} from {current} (no file saved)")
        content_type = response.headers.get("content-type", "").split(";")[0].strip().lower()
        if content_type not in policy.allowed_content_types:
            raise FetchError(
                f"content type {content_type!r} is not allowed (a challenge or error page is never saved)"
            )
        declared = response.headers.get("content-length")
        if declared is not None and declared.isdigit() and int(declared) > policy.max_bytes:
            raise FetchError(f"declared size {declared} exceeds the {policy.max_bytes:,} byte limit")
        digest = hashlib.sha256()
        total = 0
        first = b""
        dest_dir.mkdir(parents=True, exist_ok=True)
        try:
            with part.open("wb") as handle:
                while chunk := response.read(CHUNK):
                    total += len(chunk)
                    if total > policy.max_bytes:
                        raise FetchError(f"download exceeds the {policy.max_bytes:,} byte limit; aborted")
                    if len(first) < 4096:
                        first += chunk[: 4096 - len(first)]
                    digest.update(chunk)
                    handle.write(chunk)
            if total == 0:
                raise FetchError("empty download")
            _check_signature(first, suffix)
            actual = digest.hexdigest().upper()
            if expected_sha256 and actual != expected_sha256.upper():
                raise FetchError(
                    f"sha256 {actual} does not match the expected {expected_sha256.upper()}: not saved"
                )
            if final.exists():
                if sha256_file(final) == actual:
                    return FetchResult(final, actual, total, current, content_type, "already_present")
                raise FetchError(f"{final.name} already exists with different content: refusing to overwrite")
            os.replace(part, final)
            return FetchResult(final, actual, total, current, content_type, "downloaded")
        finally:
            part.unlink(missing_ok=True)
            if dest_dir.exists() and not any(dest_dir.iterdir()):
                dest_dir.rmdir()  # never leave an empty directory behind from a failed attempt
    except TimeoutError as exc:
        raise FetchError(f"timed out: {exc}") from exc
    finally:
        response.close()


# ---- registering a file a person placed by hand ---------------------------------------------------------------------------------


def register_source(
    manifest_path: Path,
    repo_root: Path,
    *,
    file: Path,
    source_id: str,
    publication_title: str,
    release_date: str,
    publication_url: str,
    attachment_url: str | None = None,
    schema: str | None = None,
) -> dict[str, Any]:
    """Record a manually placed raw file (size + SHA-256 + provenance) in data/sources.json. Never alters the file."""
    raw_root = (repo_root / "data" / "raw").resolve()
    target = file.resolve()
    if not target.is_file() or not target.is_relative_to(raw_root):
        raise FetchError("the file must exist inside data/raw/")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", release_date):
        raise FetchError("release date must be ISO YYYY-MM-DD")
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    entry: dict[str, Any] = {
        "source_id": source_id,
        "status": "retrieved",
        "acquisition": "manual_placement" if attachment_url is None else "downloaded",
        "publication_title": publication_title,
        "publication_url": publication_url,
        "attachment_url": attachment_url,
        "filename": target.name,
        "local_path": target.relative_to(repo_root.resolve()).as_posix(),
        "release_date": release_date,
        "accessed_utc": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "bytes": target.stat().st_size,
        "sha256": sha256_file(target),
        "license": {
            "name": "Open Government Licence v3.0",
            "url": "http://www.nationalarchives.gov.uk/doc/open-government-licence",
            "basis": "assumed for NHS England publications; confirm on the publication page",
        },
        "release_status": "UNVERIFIED",
    }
    if schema:
        entry["schema"] = schema
    sources: list[dict[str, Any]] = manifest["sources"]
    replaced = [i for i, s in enumerate(sources) if s["source_id"] == source_id]
    previous = list(sources)
    if replaced:
        sources[replaced[0]] = entry
    else:
        sources.append(entry)
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    try:
        load_manifest(manifest_path)
    except ManifestError:
        manifest["sources"] = previous
        manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        raise
    return entry
