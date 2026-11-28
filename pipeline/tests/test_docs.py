"""tools/release/check_docs.py: the published documentation must not point at things that are not there.

The checker is exercised on synthetic repositories, including broken ones, and on the distributed documentation.
"""

from __future__ import annotations

import importlib.util
from pathlib import Path
from types import ModuleType

import pytest

ROOT = Path(__file__).resolve().parents[2]


def load_checker() -> ModuleType:
    spec = importlib.util.spec_from_file_location("check_docs", ROOT / "tools" / "release" / "check_docs.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


CHECKER = load_checker()


def repository(tmp_path: Path, readme: str) -> list[str]:
    (tmp_path / "docs").mkdir()
    (tmp_path / "docs" / "METHODS.md").write_text(
        "# Methods\n\n## Seasonal index\n\ntext\n", encoding="utf-8"
    )
    (tmp_path / "frontend" / "src").mkdir(parents=True)
    (tmp_path / "frontend" / "src" / "App.tsx").write_text("export {};\n", encoding="utf-8")
    (tmp_path / "README.md").write_text(readme, encoding="utf-8")
    found: list[str] = CHECKER.check(tmp_path)
    return found


def test_good_references_pass(tmp_path: Path) -> None:
    text = (
        "# Title\n\n[methods](docs/METHODS.md#seasonal-index), [here](#title), see `docs/METHODS.md` and src/App.tsx.\n"
        "Place the file in `data/raw/nhs/x.xlsx`; the build writes `frontend/dist/index.html`.\n"
        "Pattern `docs/<name>.md`; web https://example.org/docs/missing.md and [web](https://example.org/a.md).\n"
        "```\ncd frontend\nnode src/App.tsx\n```\n"
    )
    assert repository(tmp_path, text) == []


@pytest.mark.parametrize(
    ("text", "message"),
    [
        ("[gone](docs/GONE.md)\n", "link to a missing file"),
        ("[section](docs/METHODS.md#no-such-heading)\n", "link to a missing anchor"),
        ("[here](#nowhere)\n", "link to a missing anchor"),
        (
            "Not ready (12 of 36 months, `docs/04-ANALYTICS-ML.md`).\n",
            "path that is not in the repository: docs/04-ANALYTICS-ML.md",
        ),
        (
            "See evidence/synthetic-review/ for a fictional fixture.\n",
            "path that is not in the repository: evidence/synthetic-review/",
        ),
        (
            "```\npython tools/release/missing.py .\n```\n",
            "path that is not in the repository: tools/release/missing.py",
        ),
        ("a dash â€“ gone wrong\n", "damaged characters"),
        ("cafÃ©\n", "damaged characters"),
        ("lost � byte\n", "damaged characters"),
    ],
    ids=[
        "link",
        "anchor",
        "own-anchor",
        "prose-path",
        "folder",
        "command-path",
        "mojibake-dash",
        "mojibake-accent",
        "replacement-character",
    ],
)
def test_each_kind_of_broken_reference_is_reported(tmp_path: Path, text: str, message: str) -> None:
    assert any(message in problem for problem in repository(tmp_path, text))


def test_real_unicode_is_left_alone(tmp_path: Path) -> None:
    assert repository(tmp_path, "Café, 12 km — ± 3 × 2, Âme.\n") == []


def test_handbook_anchors_and_code_paths_are_checked(tmp_path: Path) -> None:
    (tmp_path / "frontend" / "public").mkdir(parents=True)
    (tmp_path / "frontend" / "public" / "handbook.html").write_text(
        '<h2 id="a">A</h2><a href="#a">ok</a><a href="#b">broken</a><code>docs/GONE.md</code><script>x="docs/ALSO.md"</script>',
        encoding="utf-8",
    )
    found = CHECKER.check(tmp_path)
    assert sorted(found) == [
        "frontend/public/handbook.html: link to a missing anchor: #b",
        "frontend/public/handbook.html: path that is not in the repository: docs/GONE.md",
    ]


def test_the_published_documentation_is_sound() -> None:
    assert CHECKER.check(ROOT) == []
