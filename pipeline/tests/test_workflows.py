"""The CI workflow must not be able to deploy unless every check of the same commit passed.

Reads the workflow files that ship in the public repository, checks their rules, and simulates GitHub's job ordering (a job
runs only if every job it needs succeeded and its own condition holds) to show that a failed check stops deployment.
This is a local policy test: it runs nothing on GitHub.
"""

from __future__ import annotations

import copy
import re
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[2]
WORKFLOWS = ROOT / ".github" / "workflows"
CHECK_JOBS = ("frontend", "pipeline", "site", "browser")
REQUIRED_COMMANDS = (
    "npm run lint",
    "npm run typecheck",
    "npm test",
    "npm run build",
    "npm run test:e2e",
    "check_docs.py",
    "ruff check",
    "mypy",
    "pytest",
)
PINNED = re.compile(r"^[\w.-]+/[\w./-]+@[0-9a-f]{40}$")
CONDITION = "github.event_name == 'workflow_dispatch' && inputs.deploy && github.ref == 'refs/heads/main'"
Workflows = dict[str, dict[str, Any]]


def load() -> Workflows:
    assert WORKFLOWS.is_dir(), f"no workflow folder in {WORKFLOWS}"
    return {p.name: yaml.safe_load(p.read_text(encoding="utf-8")) for p in sorted(WORKFLOWS.glob("*.y*ml"))}


def steps(job: dict[str, Any]) -> list[dict[str, Any]]:
    return list(job.get("steps", []))


def needs(job: dict[str, Any]) -> list[str]:
    value = job.get("needs", [])
    return [value] if isinstance(value, str) else list(value)


def ancestors(jobs: dict[str, Any], name: str) -> set[str]:
    found: set[str] = set()
    todo = needs(jobs[name])
    while todo:
        current = todo.pop()
        if current not in found and current in jobs:
            found.add(current)
            todo += needs(jobs[current])
    return found


def uses(job: dict[str, Any], action: str) -> list[dict[str, Any]]:
    return [s for s in steps(job) if str(s.get("uses", "")).startswith(action + "@")]


def deploying(workflows: Workflows) -> list[tuple[str, str]]:
    """(file, job) of every job that publishes to Pages or holds the permission to."""
    return [
        (name, job_name)
        for name, wf in workflows.items()
        for job_name, job in wf["jobs"].items()
        if uses(job, "actions/deploy-pages") or "pages" in job.get("permissions", wf.get("permissions", {}))
    ]


def problems(workflows: Workflows) -> list[str]:
    found: list[str] = []
    for name, wf in workflows.items():
        if wf.get("permissions") != {"contents": "read"}:
            found.append(f"{name}: the default token permission is not read-only contents")
        for job_name, job in wf["jobs"].items():
            if "continue-on-error" in job or any("continue-on-error" in s for s in steps(job)):
                found.append(
                    f"{name}/{job_name}: continue-on-error would let a failed check count as success"
                )
            for step in steps(job):
                if "uses" in step and not PINNED.match(str(step["uses"])):
                    found.append(f"{name}/{job_name}: {step['uses']} is not pinned to a commit")
            writes = {k for k, v in job.get("permissions", {}).items() if v == "write"}
            if writes and not uses(job, "actions/deploy-pages"):
                found.append(
                    f"{name}/{job_name}: only the deploy job may hold write permission, it holds {sorted(writes)}"
                )

    targets = deploying(workflows)
    if len(targets) != 1:
        return [*found, f"expected exactly one deploying job, found {targets}"]
    name, deploy = targets[0]
    jobs = workflows[name]["jobs"]
    required = ancestors(jobs, deploy)
    found += [
        f"{name}: deployment does not wait for the '{job}' check" for job in CHECK_JOBS if job not in required
    ]
    if jobs[deploy].get("permissions") != {"pages": "write", "id-token": "write"}:
        found.append(f"{name}/{deploy}: deploy permissions must be exactly pages and id-token write")
    for job_name in sorted(required | {deploy}):
        if re.search(r"(always|failure|cancelled)\(\)", str(jobs[job_name].get("if", ""))):
            found.append(f"{name}/{job_name}: its condition ignores the result of the jobs it needs")
    if str(jobs[deploy].get("if", "")) != CONDITION:
        found.append(f"{name}/{deploy}: deployment must be a hand-started run on main with deploy ticked")

    # the site that is deployed is the site that was tested: one upload, downloaded by both, never rebuilt
    built = [s["with"]["name"] for s in uses(jobs.get("site", {}), "actions/upload-artifact")]
    tested = [s["with"]["name"] for s in uses(jobs.get("browser", {}), "actions/download-artifact")]
    packagers = [j for j in required if uses(jobs[j], "actions/upload-pages-artifact")]
    shipped = [s["with"]["name"] for j in packagers for s in uses(jobs[j], "actions/download-artifact")]
    if not (built == tested == shipped == ["site"]):
        found.append(
            f"{name}: built {built}, tested {tested}, deployed {shipped} are not the same single artifact"
        )
    if any("npm run build" in str(s.get("run", "")) for j in packagers for s in steps(jobs[j])):
        found.append(f"{name}: the packaging job rebuilds the site instead of deploying the tested one")

    commands = "\n".join(str(s.get("run", "")) for j in required for s in steps(jobs[j]))
    found += [f"{name}: no required check runs '{c}'" for c in REQUIRED_COMMANDS if c not in commands]
    return found


def holds(condition: str, event: str, ref: str, deploy_ticked: bool) -> bool:
    facts = {"github.event_name": event, "github.ref": ref}
    for clause in (c.strip() for c in condition.split("&&")):
        equality = re.fullmatch(r"(github\.event_name|github\.ref) == '([^']*)'", clause)
        if equality:
            if facts[equality[1]] != equality[2]:
                return False
        elif clause == "inputs.deploy":
            if not deploy_ticked:
                return False
        elif clause != "always()":
            raise ValueError(f"condition this test cannot evaluate: {clause}")
    return True


def deploys(
    workflows: Workflows,
    failing: str | None = None,
    event: str = "workflow_dispatch",
    ref: str = "refs/heads/main",
    ticked: bool = True,
) -> bool:
    """Whether any job publishes to Pages, following GitHub's rule: skipped unless every needed job succeeded."""

    def run(jobs: dict[str, Any], done: dict[str, str], name: str) -> str:
        if name not in done:
            condition = str(jobs[name].get("if", ""))
            upstream = [run(jobs, done, n) for n in needs(jobs[name])]
            ready = "always()" in condition or all(r == "success" for r in upstream)
            if ready and (not condition or holds(condition, event, ref, ticked)):
                done[name] = "failure" if name == failing else "success"
            else:
                done[name] = "skipped"
        return done[name]

    return any(
        run(wf["jobs"], {}, name) == "success"
        for wf in workflows.values()
        for name, job in wf["jobs"].items()
        if uses(job, "actions/deploy-pages")
    )


def test_the_shipped_workflows_follow_the_deployment_rules() -> None:
    assert problems(load()) == []


def test_a_hand_started_run_on_main_deploys_when_every_check_passes() -> None:
    assert deploys(load())


@pytest.mark.parametrize("check", CHECK_JOBS)
def test_a_failed_check_stops_deployment(check: str) -> None:
    assert check in load()["ci.yml"]["jobs"]
    assert not deploys(load(), failing=check)


@pytest.mark.parametrize(
    ("event", "ref", "ticked"),
    [
        ("push", "refs/heads/main", False),
        ("pull_request", "refs/pull/1/merge", False),
        ("workflow_dispatch", "refs/heads/other", True),
        ("workflow_dispatch", "refs/heads/main", False),
    ],
    ids=["push-to-main", "pull-request", "other-branch", "not-ticked"],
)
def test_nothing_else_deploys(event: str, ref: str, ticked: bool) -> None:
    assert not deploys(load(), event=event, ref=ref, ticked=ticked)


# ---- negative controls: each way of weakening the gate is reported ---------------------------------------------------
def drop_need(job: str) -> Callable[[Workflows], None]:
    def change(wf: Workflows) -> None:
        wf["ci.yml"]["jobs"]["package"]["needs"].remove(job)

    return change


def ignore_failures(wf: Workflows) -> None:
    wf["ci.yml"]["jobs"]["deploy"]["if"] = "always() && " + CONDITION


def tolerate_python_failure(wf: Workflows) -> None:
    wf["ci.yml"]["jobs"]["pipeline"]["steps"][-1]["continue-on-error"] = True


def widen_permission(wf: Workflows) -> None:
    wf["ci.yml"]["jobs"]["frontend"]["permissions"] = {"pages": "write"}


def unpin(wf: Workflows) -> None:
    wf["ci.yml"]["jobs"]["frontend"]["steps"][0]["uses"] = "actions/checkout@v7"


def rebuild_before_deploy(wf: Workflows) -> None:
    wf["ci.yml"]["jobs"]["package"]["steps"].insert(0, {"run": "npm run build"})


def deploy_on_push(wf: Workflows) -> None:
    for job in ("package", "deploy"):
        del wf["ci.yml"]["jobs"][job]["if"]


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (drop_need("pipeline"), "does not wait for the 'pipeline' check"),
        (drop_need("browser"), "does not wait for the 'browser' check"),
        (ignore_failures, "ignores the result"),
        (tolerate_python_failure, "continue-on-error"),
        (widen_permission, "only the deploy job may hold write permission"),
        (unpin, "is not pinned"),
        (rebuild_before_deploy, "rebuilds the site"),
        (deploy_on_push, "hand-started"),
    ],
)
def test_weakening_the_gate_is_reported(change: Callable[[Workflows], None], message: str) -> None:
    broken = copy.deepcopy(load())
    change(broken)
    assert any(message in p for p in problems(broken)), problems(broken)


def test_without_the_dependency_a_failed_python_check_would_deploy() -> None:
    broken = copy.deepcopy(load())
    drop_need("pipeline")(broken)
    assert deploys(broken, failing="pipeline")


# the two workflows of release candidate r5, as reviewed: checks and deployment ran independently
R5 = {
    "ci.yml": """
on: {push: {branches: [main]}, pull_request: {}}
permissions: {contents: read}
jobs:
  frontend: {runs-on: ubuntu-latest, steps: [{run: npm run lint}, {run: npm test}, {run: npm run build}]}
  pipeline: {runs-on: ubuntu-latest, steps: [{run: python -m ruff check .}, {run: python -m mypy}, {run: python -m pytest -q}]}
""",
    "pages.yml": """
on: {push: {branches: [main]}, workflow_dispatch: {}}
permissions: {contents: read, pages: write, id-token: write}
jobs:
  build: {runs-on: ubuntu-latest, steps: [{run: npm test}, {run: npm run build}]}
  deploy: {needs: build, runs-on: ubuntu-latest, steps: [{uses: 'actions/deploy-pages@v5'}]}
""",
}


def test_the_r5_design_fails_this_policy_and_would_deploy_past_a_failed_python_check() -> None:
    old = {name: yaml.safe_load(text) for name, text in R5.items()}
    assert problems(old)
    assert deploys(old, failing="pipeline", event="push", ticked=False)
