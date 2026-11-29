"""The Check (code spec, task 7.4; Requirements 7.1 to 7.4; design Properties 1 and 2).

Fast tests, no simulator. Property 1: valid and exact_max against independent references.
Property 2: solved exactly when valid, size == Exact_Max and at least one simulation counted.
"""
from __future__ import annotations

import itertools

import pytest
from hypothesis import given, settings, strategies as st

from atommap.code.check import NOTE, Challenge, check, exact_max, load_challenges


def make(n: int, edges) -> Challenge:
    return Challenge(
        id="t", title="t", points=tuple((float(i), 0.0) for i in range(n)),
        edges=tuple(edges), r=1.0, n=n,
    )


@st.composite
def graphs(draw):
    n = draw(st.integers(0, 12))
    if n < 2:
        return make(n, [])
    pairs = list(itertools.combinations(range(n), 2))
    chosen = draw(st.lists(st.sampled_from(pairs), unique=True, max_size=min(len(pairs), 30)))
    flipped = [(b, a) if draw(st.booleans()) else (a, b) for a, b in chosen]
    return make(n, flipped)


def adjacent(ch: Challenge) -> set[frozenset]:
    return {frozenset(e) for e in ch.edges}


def reference_max(ch: Challenge) -> int:
    """Every independent set, built by adding one point at a time."""
    adj = adjacent(ch)
    level = {frozenset()}
    best = 0
    seen = {frozenset()}
    while level:
        nxt = set()
        for s in level:
            for v in range(ch.n):
                if v in s or any(frozenset((v, u)) in adj for u in s):
                    continue
                t = s | {v}
                if t not in seen:
                    seen.add(t)
                    nxt.add(t)
        if nxt:
            best = len(next(iter(nxt)))
        level = nxt
    return best


def reference_valid(ch: Challenge, picks: list[int]) -> bool:
    if len(set(picks)) != len(picks):
        return False
    if any(not 0 <= p < ch.n for p in picks):
        return False
    adj = adjacent(ch)
    return not any(frozenset(p) in adj for p in itertools.combinations(picks, 2))


@st.composite
def graph_and_picks(draw):
    g = draw(graphs())
    picks = draw(st.lists(st.integers(-2, g.n + 2), max_size=14))
    return g, picks


COUNTS = st.one_of(
    st.none(),
    st.fixed_dictionaries({"simulations": st.integers(0, 3), "shots": st.integers(0, 3000)}),
)


@settings(max_examples=150, deadline=None)
@given(graph_and_picks())
def test_property_1_valid_is_exact(gp):
    """**Validates: Requirements 7.1**"""
    g, picks = gp
    res = check(g, picks, None)
    assert res["valid"] == reference_valid(g, picks)
    assert (res["problem"] is None) == res["valid"]


@settings(max_examples=100, deadline=None)
@given(graphs())
def test_property_1_exact_max_matches_second_brute_force(g):
    """**Validates: Requirements 7.2**"""
    assert exact_max(g) == reference_max(g)
    assert check(g, [], None)["exactMax"] == reference_max(g)


@settings(max_examples=150, deadline=None)
@given(graph_and_picks(), COUNTS)
def test_property_2_solved_means_all_three(gp, counts):
    """**Validates: Requirements 7.3**"""
    g, picks = gp
    res = check(g, picks, counts)
    sims = 0 if counts is None else counts["simulations"]
    expected = reference_valid(g, picks) and len(picks) == reference_max(g) and sims >= 1
    assert res["solved"] == expected


@settings(max_examples=60, deadline=None)
@given(graphs(), st.integers(0, 2))
def test_property_2_a_maximum_set_solves_with_a_simulation(g, sims):
    """**Validates: Requirements 7.3**"""
    adj = adjacent(g)
    best = reference_max(g)
    for combo in itertools.combinations(range(g.n), best):
        if not any(frozenset(p) in adj for p in itertools.combinations(combo, 2)):
            res = check(g, list(combo), {"simulations": sims, "shots": 10 * sims})
            assert res["solved"] == (sims >= 1)
            return


# ---- non-int picks ----

@pytest.mark.parametrize("bad", [True, False, 1.0, 0.5, "1", None, (1,)])
def test_non_int_picks_are_invalid_and_named(bad):
    g = make(4, [(0, 1)])
    res = check(g, [2, bad], {"simulations": 1, "shots": 5})
    assert res["valid"] is False and res["solved"] is False
    assert res["problem"] == f"{bad!r} is not a point number. Use whole numbers like 0, 1, 2."
    assert res["size"] == 0


def test_picks_that_are_not_a_list():
    res = check(make(3, []), 5, None)
    assert res["valid"] is False
    assert "list of point numbers" in res["problem"]


def test_picks_accepts_tuples_and_ranges():
    g = make(4, [(0, 1)])
    assert check(g, (0, 2), None)["valid"]
    assert check(g, range(2, 4), None)["valid"]


# ---- the Check_Line texts (7.4) ----

def line(g, picks, counts):
    return check(g, picks, counts)["line"]


RING7 = make(7, [(i, (i + 1) % 7) for i in range(7)])


def test_line_solved():
    assert line(RING7, [0, 2, 4], {"simulations": 1, "shots": 100}) == (
        "Your set: 3 atoms, no two neighbours. "
        "The most possible on this graph of 7 points is 3, checked by trying all 128 sets. "
        "Atoms used: 1 simulation, 100 shots. Solved."
    )


def test_line_plural_and_singular():
    s = line(RING7, [0], {"simulations": 2, "shots": 1})
    assert s.startswith("Your set: 1 atom, no two neighbours.")
    assert "Atoms used: 2 simulations, 1 shot." in s


def test_line_valid_but_too_small():
    s = line(RING7, [0, 2], {"simulations": 1, "shots": 100})
    assert s.endswith("Not solved yet: your set has 2, the most possible is 3.")


def test_line_right_size_but_no_simulation():
    for counts in (None, {"simulations": 0, "shots": 0}):
        s = line(RING7, [0, 2, 4], counts)
        assert "Atoms used: none, no simulation ran in this run." in s
        assert s.endswith(
            "Not solved yet: run a simulation in the same run (LocalSimulator(...).run(...)), then submit."
        )


def test_line_invalid_sets():
    c = {"simulations": 1, "shots": 100}
    assert line(RING7, [0, 1], c) == (
        "Your set is not valid. Points 0 and 1 are neighbours, so they can't both be picked. "
        "Atoms used: 1 simulation, 100 shots. Not solved yet."
    )
    assert "Point 3 is picked twice." in line(RING7, [3, 3], c)
    assert "Point 7 is not on this graph. The points are numbered 0 to 6." in line(RING7, [7], c)
    assert "Point -1 is not on this graph." in line(RING7, [-1], c)


def test_note_says_what_is_not_checked():
    assert check(RING7, [0], None)["note"] == NOTE
    assert "not that your set came from its shots" in NOTE


def test_counts_accepts_objects():
    class C:
        simulations = 1
        shots = 7
    assert check(RING7, [0, 2, 4], C())["solved"] is True


# ---- the shipped Challenges ----

def test_stored_exact_max_agrees_with_the_brute_force():
    import json
    from importlib import resources

    data = json.loads(resources.files("atommap.code").joinpath("challenges.json").read_text(encoding="utf-8"))
    chs = load_challenges()
    assert len(chs) == len(data["challenges"]) > 0
    for c in data["challenges"]:
        assert exact_max(chs[c["id"]]) == c["exact_max"] == reference_max(chs[c["id"]])
