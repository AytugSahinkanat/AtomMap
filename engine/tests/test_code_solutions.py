"""The Reference_Solutions and the Challenge cards (code spec, task 7.3; Requirements 6.1, 6.6, 7.6).

Fast tests: each card has a goal, what counts as solved and two hints; the starting code of each
Challenge exists; the claims the Challenge Guides and the hints make are true on the graphs.
Slow tests (real simulator, run with `pytest -m slow -k code`): each starting code runs as written,
and each Reference_Solution in tests/code_solutions/ is counted as solved by the Check.
"""

from __future__ import annotations

import itertools
import json
from importlib import resources
from pathlib import Path

import pytest

from atommap.code import ITEMS, item_code, limits, run_user_code
from atommap.code.check import exact_max, load_challenges
from test_code_challenges import CHALLENGES, IDS, by_id, maximal_sizes, rule_result

SOLUTIONS = Path(__file__).parent / "code_solutions"
CLAIMS = json.loads(resources.files("atommap.code").joinpath("claims.json").read_text(encoding="utf-8"))
SEED = 20261130


def solution_code(cid: str) -> str:
    return (SOLUTIONS / (cid.replace("-", "_") + ".py")).read_text(encoding="utf-8")


def simplicial(c) -> list[int]:
    n, edges = c["n"], {tuple(e) for e in c["edges"]}
    nbr = {v: {b for a, b in edges if a == v} | {a for a, b in edges if b == v} for v in range(n)}
    return [v for v in range(n) if all(tuple(sorted(p)) in edges for p in itertools.combinations(sorted(nbr[v]), 2))]


# ---- fast: cards, files, claims ----


def test_the_three_challenges_are_items_in_the_list():
    assert [i["id"] for i in ITEMS if i["kind"] == "challenge"] == IDS
    assert [i["title"] for i in ITEMS if i["kind"] == "challenge"] == [c["title"] for c in CHALLENGES]


@pytest.mark.parametrize("c", CHALLENGES, ids=IDS)
def test_card_has_goal_solved_when_and_two_hints(c):
    assert c["goal"].strip().endswith(".") and len(c["goal"]) > 20
    assert "no two neighbours" in c["solved_when"] and "a simulation ran" in c["solved_when"]
    assert len(c["hints"]) == 2 and all(h.strip() for h in c["hints"]) and c["hints"][0] != c["hints"][1]


@pytest.mark.parametrize("cid", IDS)
def test_starting_code_and_solution_exist(cid):
    code = item_code(cid)
    assert code.count("# Your turn") == 1 and "picks = []" in code and "submit(picks)" in code
    assert "challenge.points" in code  # the same code for every Challenge: its atoms come from `challenge`
    compile(code, cid, "exec")
    compile(solution_code(cid), cid, "exec")
    assert "submit(" in solution_code(cid)


@pytest.mark.parametrize("cid", IDS)
def test_guide_claim_exact_max(cid):
    """Guide claim "the most atoms you can pick is N": N is the Check's Exact_Max and the stored one."""
    c = CLAIMS[f"{cid}-max"]
    assert c["text"] == f"the most atoms you can pick is {c['exact_max']}"
    assert exact_max(load_challenges()[cid]) == by_id(cid)["exact_max"] == c["exact_max"]


@pytest.mark.parametrize("cid", ["tangled-eight", "no-safe-first-pick"])
def test_guide_claim_the_rule(cid):
    """Guide claim about the engine's rule: it picks this many points of the graph, then is stuck."""
    c = CLAIMS[f"{cid}-rule"]
    picked, left = rule_result(by_id(cid))
    assert len(picked) == c["picked"]
    assert by_id(cid)["n"] == c["of"]
    assert f"of the {c['of']} points" in c["text"]
    assert len(left) >= 1  # stuck: points are left


def test_ring_of_seven_has_no_safe_pick_either_but_every_unextendable_set_is_largest():
    c = by_id("ring-of-seven")
    assert simplicial(c) == []
    assert maximal_sizes(c) == {c["exact_max"]}


def test_a_point_the_rule_picks_is_in_some_largest_set():
    """The Guide says picking a safe point never costs a bigger set."""
    for cid in IDS:
        c = by_id(cid)
        n, edges = c["n"], {tuple(e) for e in c["edges"]}
        for v in simplicial(c):
            best = max(
                len(s)
                for k in range(n + 1)
                for s in itertools.combinations(range(n), k)
                if v in s and all((a, b) not in edges for a, b in itertools.combinations(s, 2))
            )
            assert best == c["exact_max"], (cid, v)


def test_hint_claims():
    """Hints that say something about the graph are true."""
    tangled = by_id("tangled-eight")
    assert "fewer points than the most possible" in tangled["hints"][0]
    assert min(maximal_sizes(tangled)) < tangled["exact_max"]
    nosafe = by_id("no-safe-first-pick")
    assert "no first pick is safe" in nosafe["hints"][0]
    assert simplicial(nosafe) == []
    assert "almost never both light up" in by_id("ring-of-seven")["hints"][0]  # measured below, slow test


# ---- slow: the real simulator ----


def run(code: str, cid: str, keep: dict | None = None):
    import numpy as np

    np.random.seed(SEED)
    msgs: list = []
    try:
        out = run_user_code(code, cid, msgs.append, keep=keep)
    finally:
        limits.uninstall()
    return out, msgs


@pytest.mark.slow
@pytest.mark.parametrize("cid", IDS)
def test_starting_code_runs_as_written_and_is_not_solved_yet(cid):
    out, msgs = run(item_code(cid), cid)
    assert out["ok"], out.get("error")
    assert out["counts"] == {"simulations": 1, "shots": 100}
    checks = [m for m in msgs if m["type"] == "check"]
    assert len(checks) == 1 and checks[0]["result"]["solved"] is False
    assert any(m["type"] == "atoms" for m in msgs)


@pytest.mark.slow
@pytest.mark.parametrize("cid", IDS)
def test_reference_solution_is_solved(cid):
    out, msgs = run(solution_code(cid), cid)
    assert out["ok"], out.get("error")
    checks = [m["result"] for m in msgs if m["type"] == "check"]
    assert len(checks) == 1
    res = checks[0]
    assert res["solved"] is True and res["valid"] and res["size"] == res["exactMax"] == by_id(cid)["exact_max"]
    assert res["counts"]["simulations"] == 1 and "Solved." in res["line"]


@pytest.mark.slow
@pytest.mark.parametrize("cid", IDS)
def test_guide_claim_neighbours_almost_never_both_lit(cid):
    """Guide claim: two neighbours both lit up in under 2 % of the shots, in our test of 1,000 shots."""
    c = CLAIMS[cid]
    code = item_code(cid).replace("shots=100", f"shots={c['shots']}")
    assert code != item_code(cid)
    ns: dict = {}
    out, _ = run(code, cid, keep=ns)
    assert out["ok"], out.get("error")
    assert len(ns["lit"]) == c["shots"]
    both = sum(1 for shot in ns["lit"] if any(shot[a] and shot[b] for a, b in by_id(cid)["edges"]))
    print(f"{cid}: neighbours both lit in {both} of {c['shots']} shots")
    assert both / c["shots"] < c["both_max"]
