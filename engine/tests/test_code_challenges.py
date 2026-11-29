"""The Challenge data (code spec, Requirements 8.2, 8.3; design "Challenge data").

The fast tests check the rules on challenges.json and its stored Exact_Max (a brute force written
here, apart from the one in scripts/make_challenges.py). The slow test runs each Challenge's atoms
on the real simulator with the examples' pulse, 1,000 shots, and no blockade_radius, as a visitor's
program does. Settings were fixed before the first run: 1,000 shots, 400 steps, under 2 %.
"""

from __future__ import annotations

import itertools
import json
import math
from importlib import resources

import numpy as np
import pytest

from atommap.graph import ConflictGraph
from atommap.log import DecisionLog
from atommap.rules import apply_rules
from atommap.simulator import STEPS, build_program

DATA = json.loads(resources.files("atommap.code").joinpath("challenges.json").read_text(encoding="utf-8"))
CHALLENGES = DATA["challenges"]
IDS = ["ring-of-seven", "tangled-eight", "no-safe-first-pick"]
SHOTS = 1000
MAX_BOTH_SHARE = 0.02


def dist_um(c, i, j):
    (x1, y1), (x2, y2) = c["points"][i], c["points"][j]
    return math.hypot(x1 - x2, y1 - y2) * 1e6


def brute_max(c):
    n, edges = c["n"], {tuple(e) for e in c["edges"]}
    best = 0
    for k in range(n + 1):
        for subset in itertools.combinations(range(n), k):
            if all((a, b) not in edges for a, b in itertools.combinations(subset, 2)):
                best = max(best, k)
    return best


def maximal_sizes(c):
    n, edges = c["n"], {tuple(e) for e in c["edges"]}
    nbr = {v: {b for a, b in edges if a == v} | {a for a, b in edges if b == v} for v in range(n)}
    sizes = set()
    for k in range(n + 1):
        for s in itertools.combinations(range(n), k):
            ss = set(s)
            if all(not (nbr[v] & ss) for v in ss) and all(v in ss or nbr[v] & ss for v in range(n)):
                sizes.add(k)
    return sizes


def rule_result(c):
    ids = tuple(str(i) for i in range(c["n"]))
    graph = ConflictGraph(ids, frozenset((str(a), str(b)) for a, b in c["edges"]))
    left = set(ids)
    picked = apply_rules(graph, left, DecisionLog("place"), 1)
    return picked, left


def by_id(cid):
    return next(c for c in CHALLENGES if c["id"] == cid)


def test_three_challenges_in_order():
    assert [c["id"] for c in CHALLENGES] == IDS


@pytest.mark.parametrize("c", CHALLENGES, ids=IDS)
def test_layout_rules(c):
    n = c["n"]
    assert n == len(c["points"]) <= 10
    pairs = list(itertools.combinations(range(n), 2))
    edges = {tuple(e) for e in c["edges"]}
    assert edges == {(i, j) for i, j in pairs if math.hypot(
        c["points"][i][0] - c["points"][j][0], c["points"][i][1] - c["points"][j][1]) < c["r"]}
    for i, j in pairs:
        d = dist_um(c, i, j)
        assert d >= 4.0 - 1e-6, (i, j, d)
        if (i, j) in edges:
            assert d <= 5.5 + 1e-6, (i, j, d)
        else:
            assert d >= 8.0 - 1e-6, (i, j, d)
    # connected
    seen, todo = {0}, [0]
    while todo:
        v = todo.pop()
        for a, b in edges:
            for x, y in ((a, b), (b, a)):
                if x == v and y not in seen:
                    seen.add(y)
                    todo.append(y)
    assert len(seen) == n
    # 0.1 µm grid
    for x, y in c["points"]:
        assert abs(x * 1e7 - round(x * 1e7)) < 1e-6 and abs(y * 1e7 - round(y * 1e7)) < 1e-6


@pytest.mark.parametrize("c", CHALLENGES, ids=IDS)
def test_stored_exact_max(c):
    assert c["exact_max"] == brute_max(c) >= 3


def test_ring_of_seven_shape():
    c = by_id("ring-of-seven")
    assert c["n"] == 7 and len(c["edges"]) == 7 and c["exact_max"] == 3
    assert all(abs(dist_um(c, i, (i + 1) % 7) - 5.0) < 0.1 for i in range(7))


def test_tangled_eight_rule_helps_but_not_fully():
    c = by_id("tangled-eight")
    picked, left = rule_result(c)
    assert c["n"] == 8 and len(picked) >= 1 and len(left) >= 1
    assert len(maximal_sizes(c)) > 1  # the order of picks changes the count


def test_no_safe_first_pick():
    c = by_id("no-safe-first-pick")
    picked, left = rule_result(c)
    assert c["n"] == 10 and picked == [] and len(left) == 10
    assert len(maximal_sizes(c)) > 1


@pytest.mark.slow
@pytest.mark.parametrize("c", CHALLENGES, ids=IDS)
def test_atoms_keep_neighbours_apart_natively(c):
    from braket.devices import LocalSimulator

    positions_um = [(x * 1e6, y * 1e6) for x, y in c["points"]]
    np.random.seed(20261130)
    result = LocalSimulator("braket_ahs").run(build_program(positions_um), shots=SHOTS, steps=STEPS).result()
    lit = [[1 - int(s) for s in m.post_sequence] for m in result.measurements]
    assert len(lit) == SHOTS
    both = sum(1 for shot in lit if any(shot[a] and shot[b] for a, b in c["edges"]))
    print(f"{c['id']}: neighbours both lit in {both} of {SHOTS} shots")
    assert both / SHOTS < MAX_BOTH_SHARE, both
