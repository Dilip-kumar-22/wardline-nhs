"""Serve a Wardline production build on this computer only (127.0.0.1), with the single-page-application fallback the
application's routes need (for example /present?route=5 must return index.html).

Usage:   python serve.py [port] [folder]        (defaults: 4173, the folder this file is in, or its dist/ subfolder)

Nothing here talks to the internet: the application, its data bundle and its fonts are all in the folder. Needs only
Python 3.9 or newer from python.org; no packages."""

from __future__ import annotations

import http.server
import os
import socketserver
import sys
from pathlib import Path


def build_handler(root: Path) -> type[http.server.SimpleHTTPRequestHandler]:
    class Handler(http.server.SimpleHTTPRequestHandler):
        extensions_map = {  # noqa: RUF012
            **http.server.SimpleHTTPRequestHandler.extensions_map,
            ".json": "application/json",
            ".js": "text/javascript",
            ".woff2": "font/woff2",
            ".woff": "font/woff",
            ".svg": "image/svg+xml",
        }

        def __init__(self, *args: object, **kwargs: object) -> None:
            super().__init__(*args, directory=str(root), **kwargs)  # type: ignore[arg-type]

        def do_GET(self) -> None:  # noqa: N802
            target = Path(self.translate_path(self.path.split("?", 1)[0].split("#", 1)[0]))
            if not target.exists() or (target.is_dir() and not (target / "index.html").exists()):
                self.path = "/index.html"  # an application route, not a file
            super().do_GET()

        def end_headers(self) -> None:
            self.send_header("Cache-Control", "no-store")
            super().end_headers()

        def log_message(self, format: str, *args: object) -> None:  # noqa: A002
            if os.environ.get("WARDLINE_SERVE_QUIET") != "1":
                super().log_message(format, *args)

    return Handler


def main(argv: list[str]) -> int:
    port = int(argv[0]) if argv else 4173
    here = Path(__file__).resolve().parent
    folder = Path(argv[1]).resolve() if len(argv) > 1 else (here / "dist" if (here / "dist" / "index.html").exists() else here)
    if not (folder / "index.html").exists():
        print(f"no index.html in {folder}: pass the folder that holds the built application", file=sys.stderr)
        return 2
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.ThreadingTCPServer(("127.0.0.1", port), build_handler(folder)) as server:
        print(f"Wardline is running at http://127.0.0.1:{port}/   (press Ctrl+C to stop)")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print("stopped")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
