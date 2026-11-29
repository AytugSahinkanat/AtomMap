"""The Check of a Challenge (code spec, Requirement 7; design "The Check").

``check(challenge, picks, counts)`` does three things:

1. valid: every pick is a whole point number of the Challenge, none twice, no two joined by an edge;
2. size against ``exact_max``: the largest independent set, found by trying every subset;
3. atoms used: the Run_Counts so far in this Run.

Solved means valid, size equal to the Exact_Max, and at least one Simulation in the same Run.
The Check does not look at where the picks came from: it checks that a simulation ran, not that the
set came from its shots (``NOTE`` says so).
"""

from __future__ import annotations

import json
import operator
from dataclasses import dataclass
from importlib import resources
from typing import Any, Optional

#: The Check says what it does not check (Requirement 7.4). The page shows it with the first Check_Line.
NOTE = "The check makes sure a simulation ran in this run, not that your set came from its shots."


@dataclass(frozen=True)
class Challenge:
    """A Challenge's data as the visitor's code sees it (``challenge``). Positions are in metres."""

    id: str
    title: str
    points: tuple[tuple[float, float], ...]
    edges: tuple[tuple[int, int], ...]
    r: float
    n: int


def load_challenges() -> dict[str, Challenge]:
    """The Challenges of ``challenges.json``, by id."""
    data = json.loads(resources.files(__package__).joinpath("challenges.json").read_text(encoding="utf-8"))
    out: dict[str, Challenge] = {}
    for c in data["challenges"]:
        out[c["id"]] = Challenge(
            id=c["id"],
            title=c["title"],
            points=tuple((float(x), float(y)) for x, y in c["points"]),
            edges=tuple((int(a), int(b)) for a, b in c["edges"]),
            r=float(c["r"]),
            n=int(c["n"]),
        )
    return out


def exact_max(challenge: Challenge) -> int:
    """The size of a maximum independent set, found by trying every subset of the points."""
    n = challenge.n
    masks = [0] * n
    for a, b in challenge.edges:
        masks[a] |= 1 << b
        masks[b] |= 1 << a
    best = 0
    for subset in range(1 << n):
        size = bin(subset).count("1")
        if size <= best:
            continue
        rest = subset
        ok = True
        while rest:
            low = rest & -rest
            v = low.bit_length() - 1
            if masks[v] & subset:
                ok = False
                break
            rest ^= low
        if ok:
            best = size
    return best


def _counts(counts: Any) -> dict[str, int]:
    if counts is None:
        return {"simulations": 0, "shots": 0}
    if isinstance(counts, dict):
        return {"simulations": int(counts.get("simulations", 0)), "shots": int(counts.get("shots", 0))}
    return {"simulations": int(counts.simulations), "shots": int(counts.shots)}


def _problem(challenge: Challenge, picks: Any) -> tuple[Optional[str], list[int]]:
    """The first problem of a set of picks (None when valid) and the picks as ints."""
    try:
        items = list(picks)
    except TypeError:
        return "picks must be a list of point numbers, for example submit([0, 2, 4]).", []
    numbers: list[int] = []
    for p in items:
        if isinstance(p, bool):
            return f"{p!r} is not a point number. Use whole numbers like 0, 1, 2.", []
        try:
            numbers.append(operator.index(p))
        except TypeError:
            return f"{p!r} is not a point number. Use whole numbers like 0, 1, 2.", []
    seen: set[int] = set()
    for v in numbers:
        if not 0 <= v < challenge.n:
            return f"Point {v} is not on this graph. The points are numbered 0 to {challenge.n - 1}.", numbers
        if v in seen:
            return f"Point {v} is picked twice.", numbers
        seen.add(v)
    for a, b in sorted(tuple(sorted(e)) for e in challenge.edges):
        if a in seen and b in seen:
            return f"Points {a} and {b} are neighbours, so they can't both be picked.", numbers
    return None, numbers


def _count_words(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def check(challenge: Challenge, picks: Any, counts: Any) -> dict[str, Any]:
    """Check a set of point numbers. Returns the CheckResult of the design, with its Check_Line."""
    problem, numbers = _problem(challenge, picks)
    valid = problem is None
    size = len(numbers) if valid else 0
    best = exact_max(challenge)
    sets = 2 ** challenge.n
    used = _counts(counts)
    ran = used["simulations"] >= 1
    solved = valid and size == best and ran

    if ran:
        atoms_used = (
            f"Atoms used: {_count_words(used['simulations'], 'simulation', 'simulations')}, "
            f"{_count_words(used['shots'], 'shot', 'shots')}."
        )
    else:
        atoms_used = "Atoms used: none, no simulation ran in this run."

    if valid:
        first = f"Your set: {_count_words(size, 'atom', 'atoms')}, no two neighbours."
    else:
        first = f"Your set is not valid. {problem}"
    most = f"The most possible on this graph of {challenge.n} points is {best}, checked by trying all {sets} sets."

    if solved:
        verdict = "Solved."
    elif not valid:
        verdict = "Not solved yet."
    elif size != best:
        verdict = f"Not solved yet: your set has {size}, the most possible is {best}."
    else:
        verdict = "Not solved yet: run a simulation in the same run (LocalSimulator(...).run(...)), then submit."

    parts = [first, most, atoms_used, verdict] if valid else [first, atoms_used, verdict]
    return {
        "valid": valid,
        "problem": problem,
        "size": size,
        "exactMax": best,
        "sets": sets,
        "counts": used,
        "solved": solved,
        "line": " ".join(parts),
        "note": NOTE,
    }
