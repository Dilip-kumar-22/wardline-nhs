"""Source I/O (docs/DATA_SOURCES.md): allow-list, redirects, size limits, content type, signatures, hashes, no partial files,
no overwrite. The network is replaced by a fake transport; nothing here touches the internet."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping
from pathlib import Path

import pytest

from wardline.fetch import FetchError, fetch, register_source, safe_filename
from wardline.sources import Policy, load_manifest

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
POLICY = Policy(
    allowed_hosts=frozenset({"files.digital.nhs.uk"}),
    https_only=True,
    max_bytes=1000,
    allowed_content_types=frozenset({XLSX, "text/csv", "application/zip"}),
    user_agent="test-agent",
)
URL = "https://files.digital.nhs.uk/ab/CDEF12/data-2025-26.xlsx"
GOOD = b"PK\x03\x04" + b"x" * 100


class FakeResponse:
    def __init__(
        self, status: int = 200, body: bytes = GOOD, headers: Mapping[str, str] | None = None
    ) -> None:
        self.status = status
        self.headers = {"content-type": XLSX, **(headers or {})}
        self._body = body
        self.closed = False

    def read(self, size: int) -> bytes:
        chunk, self._body = self._body[:size], self._body[size:]
        return chunk

    def close(self) -> None:
        self.closed = True


class FakeTransport:
    def __init__(self, *responses: FakeResponse | Exception) -> None:
        self._queue = list(responses)
        self.requested: list[tuple[str, str]] = []

    def open(self, url: str, *, timeout: float, user_agent: str) -> FakeResponse:
        self.requested.append((url, user_agent))
        item = self._queue.pop(0)
        if isinstance(item, Exception):
            raise item
        return item


def run(tmp_path: Path, transport: FakeTransport, url: str = URL, **kw: object) -> Path:
    return fetch(url, tmp_path / "raw" / "src", POLICY, transport, **kw).path  # type: ignore[arg-type]


def leftovers(tmp_path: Path) -> list[str]:
    root = tmp_path / "raw"
    return sorted(p.relative_to(root).as_posix() for p in root.rglob("*")) if root.exists() else []


def test_a_good_download_is_saved_hashed_and_identified(tmp_path: Path) -> None:
    transport = FakeTransport(FakeResponse())
    result = fetch(URL, tmp_path / "raw" / "src", POLICY, transport)
    assert result.outcome == "downloaded" and result.path.name == "data-2025-26.xlsx"
    assert result.sha256 == hashlib.sha256(GOOD).hexdigest().upper() and result.bytes == len(GOOD)
    assert transport.requested == [(URL, "test-agent")]  # honest, configured user agent
    assert not list((tmp_path / "raw" / "src").glob("*.part"))


@pytest.mark.parametrize(
    "bad",
    [
        "http://files.digital.nhs.uk/x/data.xlsx",
        "https://evil.example/data.xlsx",
        "https://files.digital.nhs.uk@evil.example/data.xlsx",
        "https://files.digital.nhs.uk:8443/data.xlsx",
        "file:///C:/data.xlsx",
    ],
)
def test_urls_off_the_allow_list_are_refused_before_any_request(tmp_path: Path, bad: str) -> None:
    transport = FakeTransport()
    with pytest.raises(FetchError, match="allow-listed"):
        run(tmp_path, transport, bad)
    assert transport.requested == [] and leftovers(tmp_path) == []


def test_a_redirect_to_an_unlisted_host_is_refused(tmp_path: Path) -> None:
    transport = FakeTransport(FakeResponse(302, b"", {"location": "https://evil.example/data.xlsx"}))
    with pytest.raises(FetchError, match="redirect to a URL that is not allow-listed"):
        run(tmp_path, transport)
    assert len(transport.requested) == 1 and leftovers(tmp_path) == []


def test_an_allow_listed_redirect_is_followed_and_each_hop_is_checked(tmp_path: Path) -> None:
    transport = FakeTransport(
        FakeResponse(301, b"", {"location": "/moved/data-2025-26.xlsx"}), FakeResponse()
    )
    assert run(tmp_path, transport).is_file()
    assert transport.requested[1][0] == "https://files.digital.nhs.uk/moved/data-2025-26.xlsx"


def test_redirect_loops_are_bounded(tmp_path: Path) -> None:
    hop = FakeResponse(302, b"", {"location": URL})
    with pytest.raises(FetchError, match="redirects"):
        run(tmp_path, FakeTransport(hop, hop, hop, hop, hop))


def test_http_errors_and_cloudflare_challenges_save_nothing(tmp_path: Path) -> None:
    with pytest.raises(FetchError, match="HTTP 403"):
        run(
            tmp_path,
            FakeTransport(FakeResponse(403, b"<html>Just a moment...</html>", {"content-type": "text/html"})),
        )
    assert leftovers(tmp_path) == []


def test_a_wrong_content_type_is_refused(tmp_path: Path) -> None:
    with pytest.raises(FetchError, match="content type"):
        run(
            tmp_path,
            FakeTransport(
                FakeResponse(200, b"<html>challenge</html>", {"content-type": "text/html; charset=UTF-8"})
            ),
        )
    assert leftovers(tmp_path) == []


def test_a_declared_oversize_file_is_refused_without_reading_it(tmp_path: Path) -> None:
    with pytest.raises(FetchError, match="declared size"):
        run(tmp_path, FakeTransport(FakeResponse(200, GOOD, {"content-length": "999999"})))


def test_an_undeclared_oversize_stream_is_aborted_and_leaves_no_partial_file(tmp_path: Path) -> None:
    with pytest.raises(FetchError, match="exceeds"):
        run(tmp_path, FakeTransport(FakeResponse(200, b"PK\x03\x04" + b"x" * 5000)))
    assert leftovers(tmp_path) == []


def test_a_bad_file_signature_is_refused(tmp_path: Path) -> None:
    with pytest.raises(FetchError, match="signature"):
        run(tmp_path, FakeTransport(FakeResponse(200, b"<html>not a zip</html>")))
    assert leftovers(tmp_path) == []


def test_an_empty_body_is_refused(tmp_path: Path) -> None:
    with pytest.raises(FetchError, match="empty"):
        run(tmp_path, FakeTransport(FakeResponse(200, b"")))


def test_a_hash_mismatch_is_refused_and_nothing_is_kept(tmp_path: Path) -> None:
    with pytest.raises(FetchError, match="does not match"):
        run(tmp_path, FakeTransport(FakeResponse()), expected_sha256="0" * 64)
    assert leftovers(tmp_path) == []


def test_the_expected_hash_is_accepted_case_insensitively(tmp_path: Path) -> None:
    assert run(
        tmp_path, FakeTransport(FakeResponse()), expected_sha256=hashlib.sha256(GOOD).hexdigest().lower()
    ).is_file()


def test_a_timeout_or_network_error_is_a_clean_failure(tmp_path: Path) -> None:
    with pytest.raises(FetchError, match="timed out"):
        run(tmp_path, FakeTransport(TimeoutError("slow")))


def test_an_identical_existing_file_is_reported_not_rewritten(tmp_path: Path) -> None:
    first = fetch(URL, tmp_path / "raw" / "src", POLICY, FakeTransport(FakeResponse()))
    mtime = first.path.stat().st_mtime_ns
    again = fetch(URL, tmp_path / "raw" / "src", POLICY, FakeTransport(FakeResponse()))
    assert again.outcome == "already_present" and first.path.stat().st_mtime_ns == mtime


def test_a_different_existing_file_is_never_overwritten(tmp_path: Path) -> None:
    first = fetch(URL, tmp_path / "raw" / "src", POLICY, FakeTransport(FakeResponse()))
    original = first.path.read_bytes()
    with pytest.raises(FetchError, match="refusing to overwrite"):
        fetch(
            URL, tmp_path / "raw" / "src", POLICY, FakeTransport(FakeResponse(200, b"PK\x03\x04" + b"y" * 50))
        )
    assert first.path.read_bytes() == original
    assert sorted(p.name for p in (tmp_path / "raw" / "src").iterdir()) == ["data-2025-26.xlsx"]


def test_a_non_empty_destination_is_refused(tmp_path: Path) -> None:
    dest = tmp_path / "raw" / "src"
    dest.mkdir(parents=True)
    (dest / "something-else.xlsx").write_bytes(GOOD)
    with pytest.raises(FetchError, match="new or empty directory"):
        fetch(URL, dest, POLICY, FakeTransport(FakeResponse()))


@pytest.mark.parametrize(
    "url",
    [
        "https://files.digital.nhs.uk/a/..%2F..%2Fwin.xlsx",
        "https://files.digital.nhs.uk/a/b/",
        "https://files.digital.nhs.uk/a/.hidden.xlsx",
        "https://files.digital.nhs.uk/a/payload.exe",
        "https://files.digital.nhs.uk/a/" + "n" * 200 + ".xlsx",
    ],
)
def test_unsafe_file_names_and_types_are_refused(url: str) -> None:
    with pytest.raises(FetchError):
        safe_filename(url)


# ---- registering a manually placed file ---------------------------------------------------------------------------------------------


def make_repo(tmp_path: Path) -> tuple[Path, Path]:
    root = tmp_path / "repo"
    (root / "data" / "raw" / "nhs-annual-2024-25").mkdir(parents=True)
    manifest = root / "data" / "sources.json"
    manifest.write_text(
        json.dumps(
            {
                "schema_version": "0.1",
                "policy": {
                    "allowed_hosts": ["files.digital.nhs.uk"],
                    "https_only": True,
                    "max_bytes": 1000,
                    "allowed_content_types": [XLSX],
                    "user_agent": "t",
                },
                "sources": [{"source_id": "BLOCKED-1", "status": "blocked_cloudflare_challenge"}],
            }
        ),
        encoding="utf-8",
    )
    return root, manifest


def test_registering_a_manual_file_records_hash_size_and_provenance(tmp_path: Path) -> None:
    root, manifest = make_repo(tmp_path)
    f = root / "data" / "raw" / "nhs-annual-2024-25" / "hosp-epis-stat-admi-summary-tabs-2024-25.xlsx"
    f.write_bytes(GOOD)
    before = f.read_bytes()
    entry = register_source(
        manifest,
        root,
        file=f,
        source_id="NHS-ANNUAL-2425-SUMMARY-TABS",
        publication_title="Summary tables 2024-25",
        release_date="2025-09-25",
        publication_url="https://digital.nhs.uk/x",
    )
    assert entry["sha256"] == hashlib.sha256(GOOD).hexdigest().upper() and entry["bytes"] == len(GOOD)
    assert entry["acquisition"] == "manual_placement" and entry["status"] == "retrieved"
    assert entry["local_path"] == "data/raw/nhs-annual-2024-25/hosp-epis-stat-admi-summary-tabs-2024-25.xlsx"
    assert entry["release_status"] == "UNVERIFIED"  # never claimed final without confirmation
    _policy, sources = load_manifest(manifest)  # the manifest is still valid
    assert [s.source_id for s in sources] == ["BLOCKED-1", "NHS-ANNUAL-2425-SUMMARY-TABS"]
    assert f.read_bytes() == before  # the raw file is never touched


def test_registering_refuses_files_outside_raw_and_bad_dates(tmp_path: Path) -> None:
    root, manifest = make_repo(tmp_path)
    outside = tmp_path / "elsewhere.xlsx"
    outside.write_bytes(GOOD)
    with pytest.raises(FetchError, match="inside data/raw"):
        register_source(
            manifest,
            root,
            file=outside,
            source_id="X",
            publication_title="t",
            release_date="2025-01-01",
            publication_url="https://digital.nhs.uk/x",
        )
    inside = root / "data" / "raw" / "nhs-annual-2024-25" / "f.xlsx"
    inside.write_bytes(GOOD)
    with pytest.raises(FetchError, match="ISO"):
        register_source(
            manifest,
            root,
            file=inside,
            source_id="X",
            publication_title="t",
            release_date="25/09/2025",
            publication_url="https://digital.nhs.uk/x",
        )
