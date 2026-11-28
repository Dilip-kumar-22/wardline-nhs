"""Wardline pipeline command line.

Commands (each exists only because it is real and tested):

    audit-sources   re-verify local raw files against data/sources.json (offline)
    build           extract, validate and export a verified bundle (fails closed):
                    --mode official (HES annual workbook) or --mode series (A&E emergency admissions)
    fetch           download allow-listed https files with size/type/signature/hash checks
    register        record a file you placed in data/raw by hand (size + SHA-256 + provenance)

Exit codes: 0 ok; 1 a retrieved source failed verification; 2 manifest/usage error;
            3 --strict and a source is blocked; 4 build failed (nothing written); 5 a download failed.
"""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from datetime import UTC, datetime
from pathlib import Path

from . import __version__
from .export import BuildError, build_official
from .fetch import FetchError, UrllibTransport, fetch, register_source, safe_filename
from .series_export import build_series
from .sources import ManifestError, load_manifest, verify_local

EXIT_OK, EXIT_VERIFY_FAILED, EXIT_MANIFEST, EXIT_BLOCKED_STRICT, EXIT_BUILD_FAILED, EXIT_FETCH_FAILED = (
    0,
    1,
    2,
    3,
    4,
    5,
)


def _repo_root_default() -> Path:
    # pipeline/wardline/cli.py -> repository root
    return Path(__file__).resolve().parents[2]


def audit_sources(manifest: Path, root: Path, strict: bool) -> int:
    try:
        policy, sources = load_manifest(manifest)
    except ManifestError as exc:
        print(f"MANIFEST ERROR: {exc}", file=sys.stderr)
        return EXIT_MANIFEST

    hosts = ", ".join(sorted(policy.allowed_hosts))
    print(f"manifest {manifest}  (allowed hosts: {hosts}; max {policy.max_bytes:,} B)")
    failed = blocked = 0
    for source in sources:
        if source.is_retrieved:
            result = verify_local(source, root)
            tag = "OK     " if result.ok else "FAILED "
            failed += 0 if result.ok else 1
            print(f"{tag}{source.source_id}  {result.detail}")
        elif source.status.startswith("blocked"):
            blocked += 1
            print(f"BLOCKED {source.source_id}  {source.status}  (needs a person; see SOURCES.md section 8)")
        else:
            print(f"NOTE    {source.source_id}  {source.status}")

    print(f"\n{len(sources)} sources: {failed} failed verification, {blocked} blocked")
    if failed:
        return EXIT_VERIFY_FAILED
    if strict and blocked:
        return EXIT_BLOCKED_STRICT
    return EXIT_OK


def build_bundle(root: Path, out: Path, generated_at: str) -> int:
    try:
        result = build_official(root, out, generated_at)
    except BuildError as exc:
        print(f"BUILD FAILED (nothing written): {exc}", file=sys.stderr)
        return EXIT_BUILD_FAILED
    s = result.report.summary()
    print(f"built {result.manifest['dataset_id']}  mode={result.manifest['mode']}  -> {out}")
    print(
        f"validation: {s['assertions']} assertions; {s['hold']} hold; "
        f"{s['documented_source_gaps']} documented source gaps; "
        f"{len(s['unexpected_failures'])} unexpected failures"
    )
    for f in result.manifest["files"]:
        print(f"  {f['name']:<18} {f['bytes']:>8,} B  rows={f['rows']}  sha256 {f['sha256']}")
    return EXIT_OK


def build_series_bundle(root: Path, out: Path, generated_at: str) -> int:
    try:
        result = build_series(root, out, generated_at)
    except BuildError as exc:
        print(f"BUILD FAILED (nothing written): {exc}", file=sys.stderr)
        return EXIT_BUILD_FAILED
    cov = result.manifest["coverage"]
    print(f"built {result.manifest['dataset_id']}  -> {out}")
    print(
        f"months {cov['from']} to {cov['to']} ({cov['months']}); "
        f"{cov['estimated_months_excluded']} earlier workbook months excluded"
    )
    for check in result.extraction.checks:
        print(f"  {check['status']:<6} {check['id']}: {check['detail']}")
    for f in result.manifest["files"]:
        print(f"  {f['name']:<18} {f['bytes']:>9,} B  sha256 {f['sha256']}")
    return EXIT_OK


def fetch_urls(urls: list[str], manifest: Path, dest_root: Path, expect_sha256: str | None) -> int:
    try:
        policy, _sources = load_manifest(manifest)
    except ManifestError as exc:
        print(f"MANIFEST ERROR: {exc}", file=sys.stderr)
        return EXIT_MANIFEST
    failed = 0
    for url in urls:
        try:
            dest = dest_root / Path(safe_filename(url)).stem  # one new folder per source file
            result = fetch(url, dest, policy, UrllibTransport(), expected_sha256=expect_sha256)
        except FetchError as exc:
            failed += 1
            print(f"FAILED   {url}\n         {exc}", file=sys.stderr)
            continue
        print(f"{result.outcome.upper():<9}{result.path}  {result.bytes:,} B  sha256 {result.sha256}")
    return EXIT_FETCH_FAILED if failed else EXIT_OK


def read_url_list(path: Path) -> list[str]:
    lines = (ln.split("#", 1)[0].strip() for ln in path.read_text(encoding="utf-8").splitlines())
    return [ln for ln in lines if ln]


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="wardline", description="Wardline data pipeline")
    parser.add_argument("--version", action="version", version=f"wardline-pipeline {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)
    audit = sub.add_parser(
        "audit-sources", help="verify local raw files against data/sources.json (no network)"
    )
    audit.add_argument("--root", type=Path, default=_repo_root_default(), help="repository root")
    audit.add_argument(
        "--manifest", type=Path, default=None, help="manifest path (default: <root>/data/sources.json)"
    )
    audit.add_argument("--strict", action="store_true", help="exit 3 if any source is blocked")
    build = sub.add_parser(
        "build", help="extract, validate and export the verified official data bundle (fails closed)"
    )
    build.add_argument(
        "--mode",
        choices=["official", "series"],
        required=True,
        help="official = HES annual workbook; series = A&E emergency admissions (never mixed)",
    )
    build.add_argument("--root", type=Path, default=_repo_root_default(), help="repository root")
    build.add_argument(
        "--out",
        type=Path,
        default=None,
        help="output dir (default: <root>/frontend/public/data/<official|ae>)",
    )
    build.add_argument(
        "--generated-at",
        default=None,
        help="ISO-8601 UTC timestamp for the manifest (default: now); inject for reproducible tests",
    )
    fetch_p = sub.add_parser(
        "fetch",
        help="download allow-listed https files into new folders under data/raw (never bypasses protections)",
    )
    group = fetch_p.add_mutually_exclusive_group(required=True)
    group.add_argument("--url", help="one https://files.digital.nhs.uk/... URL")
    group.add_argument("--urls", type=Path, help="a text file with one URL per line (# comments allowed)")
    fetch_p.add_argument("--root", type=Path, default=_repo_root_default())
    fetch_p.add_argument(
        "--expect-sha256", default=None, help="refuse the file unless it has this SHA-256 (single --url only)"
    )
    reg = sub.add_parser("register", help="record a file you placed in data/raw by hand in data/sources.json")
    reg.add_argument("--root", type=Path, default=_repo_root_default())
    reg.add_argument("--file", type=Path, required=True)
    reg.add_argument("--source-id", required=True)
    reg.add_argument("--title", required=True, help="exact publication title")
    reg.add_argument("--release-date", required=True, help="ISO YYYY-MM-DD")
    reg.add_argument("--publication-url", required=True)
    reg.add_argument("--attachment-url", default=None)
    reg.add_argument("--schema", default=None, help="mapping family, e.g. hes-annual-summary-tables")
    return parser


def _build(args: argparse.Namespace) -> int:
    stamp = args.generated_at or datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    data = args.root / "frontend" / "public" / "data"
    if args.mode == "series":
        return build_series_bundle(args.root, args.out or data / "ae", stamp)
    return build_bundle(args.root, args.out or data / "official", stamp)


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "audit-sources":
        manifest = args.manifest or (args.root / "data" / "sources.json")
        return audit_sources(manifest, args.root, args.strict)
    if args.command == "fetch":
        manifest = args.root / "data" / "sources.json"
        urls = [args.url] if args.url else read_url_list(args.urls)
        return fetch_urls(urls, manifest, args.root / "data" / "raw", args.expect_sha256)
    if args.command == "register":
        try:
            entry = register_source(
                args.root / "data" / "sources.json",
                args.root,
                file=args.file,
                source_id=args.source_id,
                publication_title=args.title,
                release_date=args.release_date,
                publication_url=args.publication_url,
                attachment_url=args.attachment_url,
                schema=args.schema,
            )
        except (FetchError, ManifestError) as exc:
            print(f"REGISTER FAILED: {exc}", file=sys.stderr)
            return EXIT_MANIFEST
        print(f"registered {entry['source_id']}: {entry['bytes']:,} B  sha256 {entry['sha256']}")
        return EXIT_OK
    if args.command == "build":
        return _build(args)
    return EXIT_MANIFEST  # unreachable: argparse enforces a known command


if __name__ == "__main__":
    raise SystemExit(main())
