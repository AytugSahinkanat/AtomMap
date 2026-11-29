"""Every Example runs as written, and every Guide_Claim holds on a native run (code spec,
Requirements 6.3, 8.4, 11.1; Property 4). Real simulator, so marked slow like the other tests that
call it; run them with `pytest -m slow -k code`.

The claims and their numbers are in atommap/code/claims.json; the same sentences are said word for
word by web/src/code/guides.ts (checked by vitest).
"""

from __future__ import annotations

import json
from importlib import resources

import pytest

from atommap.code import ITEMS, item_code, limits, run_user_code

pytestmark = pytest.mark.slow

CLAIMS = json.loads(resources.files("atommap.code").joinpath("claims.json").read_text(encoding="utf-8"))


def run(item_id: str, code: str | None = None):
    """Run an Item as the Code_Worker does; return its namespace, its messages and the result."""
    msgs: list = []
    ns: dict = {}
    try:
        out = run_user_code(item_code(item_id) if code is None else code, item_id, msgs.append, keep=ns)
    finally:
        limits.uninstall()
    assert out["ok"], out.get("error")
    return ns, msgs, out


def test_every_example_runs_as_written():
    for item in ITEMS:
        if item["kind"] != "example":
            continue
        msgs: list = []
        out = run_user_code(item_code(item["id"]), item["id"], msgs.append)
        limits.uninstall()
        assert out["ok"], (item["id"], out.get("error"))
        assert out["counts"]["simulations"] >= 1, item["id"]


def test_ring_claim():
    c = CLAIMS["ring"]
    ns, msgs, out = run("ring")
    assert len(ns["freq"]) == 6
    assert all(c["freq_min"] <= f <= c["freq_max"] for f in ns["freq"]), ns["freq"]
    assert ns["both"] <= c["both_max"]
    assert msgs[-1]["type"] == "atoms" and len(msgs[-1]["positions_um"]) == 6
    assert msgs[-1]["blockade_um"] == pytest.approx(6.4, abs=0.05)
    assert out["counts"] == {"simulations": 1, "shots": 100}


def test_two_atoms_claim():
    c = CLAIMS["two-atoms"]
    ns, _, out = run("two-atoms")
    both = ns["both_lit"]
    assert all(both[d] <= c["upto6_max"] for d in (4, 5, 6)), both
    assert all(both[d] >= c["from7_min"] for d in range(7, 13)), both
    assert out["counts"]["simulations"] == 9


def test_two_atoms_try_this_claim():
    """The Try this step: end the sweep at 2 omega and the switch moves out to between 7 and 8 µm."""
    c = CLAIMS["two-atoms-try"]
    code = item_code("two-atoms")
    assert code.count("end = 5 * omega") == 1
    ns, _, _ = run("two-atoms", code.replace("end = 5 * omega", f"end = {c['end']}"))
    both = ns["both_lit"]
    assert both[7] <= c["at7_max"], both
    assert both[8] >= c["at8_min"], both


def test_your_graph_claim():
    c = CLAIMS["your-graph"]
    ns, _, out = run("your-graph")
    plans = ns["reply"]["result"]["competitors"]
    assert {name: len(p["rounds"][0]["picks"]) for name, p in plans.items()} == {name: c["picks"] for name in plans}
    assert out["counts"]["simulations"] >= 1  # the engine's own simulator calls are counted too
