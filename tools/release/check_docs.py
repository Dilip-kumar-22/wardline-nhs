"""Fail on a documentation reference that leads nowhere, and on text damaged by a wrong encoding.

    python tools/release/check_docs.py <repository folder>

Checked: every Markdown file, CITATION.cff and the public handbook.
  * Markdown links and images to local files, and #anchors to headings of the target document;
  * file and folder paths written in prose, inline code or command blocks (for example ``docs/12-FORECAST-PROTOCOL.md``);
  * in the handbook, #anchors within the page and paths written in code;
  * mojibake: UTF-8 read as another encoding, and the replacement character.
Not checked: web addresses, and paths that exist only after a command has run (listed in GENERATED) or are placeholders.
"""

from __future__ import annotations

import html
import re
import sys
from pathlib import Path

SKIP_FOLDERS = {
    ".git",
    ".venv",
    "node_modules",
    "dist",
    "dist-pages",
    "test-results",
    "playwright-report",
    "data/raw",
    ".pytest_cache",
    ".ruff_cache",
    ".mypy_cache",
    "__pycache__",
}
# paths a reader creates by following the instructions; each is a folder prefix or a file name
GENERATED = (
    "data/raw/",
    "frontend/dist",
    "dist/",
    "dist-pages",
    "node_modules",
    ".venv",
    "venv/",
    "test-results",
    "playwright-report",
    "third-party-licences.txt",
    "SHA256SUMS",
    "PUBLICATION_MANIFEST",
    "data/manual-urls.txt",
)
# folders a command in the documentation is run from, besides the document's own folder and the repository root
WORKING_FOLDERS = (
    "",
    "frontend",
    "frontend/src",
    "pipeline",
    "frontend/public",
)  # the handbook also names front-end files from the source folder (app/App.tsx)
EXTENSIONS = "md|py|tsx?|mjs|cjs|js|json|ya?ml|ps1|toml|lock|txt|html|css|cff|xlsx?|csv|pdf|svg"
PATH_TOKEN = re.compile(
    rf"(?<![\w/\\.@:-])((?:\.\.?[/\\])*(?:[\w.-]+[/\\])+[\w.-]*\.(?:{EXTENSIONS}))(?![\w/\\])"
)
FOLDER_TOKEN = re.compile(
    r"(?<![\w/\\.@:-])((?:frontend|pipeline|docs|tools|contracts|data|evidence|deliverables|publication|reference|templates|\.github)(?:/[\w.-]+)*/)(?![\w.<{*])"
)
URL = re.compile(r"(?:https?|mailto|file):\S+?(?=[)\]\s\"'<`]|$)")
LINK = re.compile(
    r"!?\[(?:[^\]\\]|\\.)*\]\(\s*<?([^)\s>]+)>?(?:\s+\"[^\"]*\")?\s*\)|^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?\s*$",
    re.M,
)
MOJIBAKE = re.compile("â€|Ã[\u0080-¿—©¨ª¶¼]|Â[ ·°±£©]|ï»¿|�")


def documents(root: Path) -> list[Path]:
    found = []
    for path in sorted(root.rglob("*")):
        relative = path.relative_to(root)
        rel = relative.as_posix()
        if any(part.startswith(".") and part != ".github" for part in relative.parts[:-1]):
            continue
        if not path.is_file() or any(
            rel == s or rel.startswith(s + "/") or f"/{s}/" in f"/{rel}" for s in SKIP_FOLDERS
        ):
            continue
        if path.suffix.lower() == ".md" or rel in {"CITATION.cff", "frontend/public/handbook.html"}:
            found.append(path)
    return found


def slug(heading: str) -> str:
    """The anchor GitHub gives a heading."""
    text = re.sub(r"<[^>]+>|`", "", heading)
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text).strip().lower()
    return re.sub(r"[^\w\- ]", "", text).replace(" ", "-")


def anchors(path: Path) -> set[str]:
    text = path.read_text(encoding="utf-8", errors="replace")
    if path.suffix.lower() != ".md":
        return set(re.findall(r'\bid="([^"]+)"', text))
    seen: dict[str, int] = {}
    result = set(re.findall(r'<a [^>]*(?:id|name)="([^"]+)"', text))
    fenced = False
    for line in text.split("\n"):
        if line.lstrip().startswith(("```", "~~~")):
            fenced = not fenced
        match = None if fenced else re.match(r"#{1,6}\s+(.*)", line)
        if match:
            base = slug(match[1])
            result.add(base if base not in seen else f"{base}-{seen[base]}")
            seen[base] = seen.get(base, 0) + 1
    return result


def exists(root: Path, document: Path, reference: str) -> bool:
    reference = reference.replace("\\", "/")
    if any(g in reference for g in GENERATED) or re.search(r"[<>*{}$]|YYYY", reference):
        return True
    bases = [document.parent] + [root / folder for folder in WORKING_FOLDERS]
    return any((base / reference).exists() for base in bases)


def check_link(root: Path, document: Path, target: str) -> str | None:
    if re.match(r"[a-z][a-z0-9+.-]*:", target, re.I):
        return None
    path_part, _, anchor = target.partition("#")
    destination = (document.parent / path_part.replace("%20", " ")).resolve() if path_part else document
    if path_part and not destination.exists():
        return f"link to a missing file: {target}"
    if destination.is_dir() or not anchor or destination.suffix.lower() not in {".md", ".html"}:
        return None
    return None if anchor in anchors(destination) else f"link to a missing anchor: {target}"


def check(root: Path) -> list[str]:
    root = root.resolve()
    problems: list[str] = []
    for document in documents(root):
        rel = document.relative_to(root).as_posix()
        text = document.read_text(encoding="utf-8", errors="replace")
        for number, line in enumerate(text.split("\n"), 1):
            if bad := MOJIBAKE.search(line):
                problems.append(
                    f"{rel}:{number}: damaged characters: ...{line[max(0, bad.start() - 30) : bad.end() + 30].strip()}..."
                )
        if document.suffix.lower() == ".html":
            # only the written content: the embedded scripts and styles are not documentation
            body = re.sub(r"<(script|style)\b.*?</\1>", "", text, flags=re.S)
            ids = set(re.findall(r'\bid="([^"]+)"', text))
            problems += [
                f"{rel}: link to a missing anchor: #{a}"
                for a in sorted(set(re.findall(r'href="#([^"]*)"', body)))
                if a and a not in ids
            ]
            written = "\n".join(
                html.unescape(re.sub(r"<[^>]+>", " ", code))
                for code in re.findall(r"<code\b[^>]*>(.*?)</code>", body, re.S)
            )
        else:
            for match in LINK.finditer(text):
                if found := check_link(root, document, match[1] or match[2]):
                    problems.append(f"{rel}:{text.count(chr(10), 0, match.start()) + 1}: {found}")
            written = LINK.sub(" ", text)
        cleaned = URL.sub(" ", written)
        for token in sorted(
            {m[1] for pattern in (PATH_TOKEN, FOLDER_TOKEN) for m in pattern.finditer(cleaned)}
        ):
            if not exists(root, document, token):
                problems.append(f"{rel}: path that is not in the repository: {token}")
    return problems


def main(argv: list[str]) -> int:
    if len(argv) != 1 or not Path(argv[0]).is_dir():
        print(__doc__)
        return 2
    root = Path(argv[0])
    problems = check(root)
    for problem in problems:
        print(problem)
    print(
        f"{'FAILED' if problems else 'passed'}: {len(documents(root.resolve()))} documents, {len(problems)} problem(s)"
    )
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
