"""Write engine/src/atommap/code/challenges.json, the three Challenges of the code area.

Run once from the repo root:

    python scripts/make_challenges.py

It refuses to overwrite an existing file (delete it first to make it again). The choices below were
fixed before the first run; the script takes the first seed (0, 1, 2, ...) that passes, never a
hand-picked one.

Points are in metres at the real scale (the plain scale is 1: atoms are placed at these positions).
An edge joins two points closer than r = 6.5e-6 m. Rules (code spec, design "Challenge data"):
at most 10 points, connected, every edge at most 5.5 µm, every non-edge at least 8 µm, every pair
at least 4 µm, positions on the 0.1 µm grid.

  ring-of-seven       7 points on a circle, neighbours 5.0 µm apart. Exact_Max 3.
  tangled-eight       8 points, at least 9 edges, the Engine's simplicial rule picks something but
                      leaves points over, and some maximal set is smaller than the maximum.
  no-safe-first-pick  10 points, at least 12 edges, no simplicial point (the rule can't pick),
                      and some maximal set is smaller than the maximum.
"""

from __future__ import annotations

import itertools
import json
import math
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "engine" / "src"))

from atommap.graph import ConflictGraph  # noqa: E402
from atommap.log import DecisionLog  # noqa: E402
from atommap.rules import apply_rules  # noqa: E402

OUT = ROOT / "engine" / "src" / "atommap" / "code" / "challenges.json"
R = 6.5e-6
EDGE_MAX_UM, GAP_MIN_UM, PAIR_MIN_UM = 5.5, 8.0, 4.0
MAX_SEED = 200000


def edges_of(points: list[tuple[float, float]], r: float = R) -> list[list[int]]:
    return [
        [i, j]
        for i, j in itertools.combinations(range(len(points)), 2)
        if math.dist(points[i], points[j]) < r
    ]


def independent_sets(n: int, edges: list[list[int]]):
    adj = [0] * n
    for a, b in edges:
        adj[a] |= 1 << b
        adj[b] |= 1 << a
    for mask in range(1 << n):
        if all(not (mask >> v & 1) or not (adj[v] & mask) for v in range(n)):
            yield mask, adj


def exact_max(n: int, edges: list[list[int]]) -> int:
    return max(bin(m).count("1") for m, _ in independent_sets(n, edges))


def has_small_maximal_set(n: int, edges: list[list[int]]) -> bool:
    best = exact_max(n, edges)
    for mask, adj in independent_sets(n, edges):
        if bin(mask).count("1") < best and all(
            mask >> v & 1 or adj[v] & mask for v in range(n)
        ):
            return True
    return False


def connected(n: int, edges: list[list[int]]) -> bool:
    seen, todo = {0}, [0]
    while todo:
        v = todo.pop()
        for a, b in edges:
            for x, y in ((a, b), (b, a)):
                if x == v and y not in seen:
                    seen.add(y)
                    todo.append(y)
    return len(seen) == n


def rule_picks(n: int, edges: list[list[int]]) -> tuple[list[str], set[str]]:
    ids = tuple(str(i) for i in range(n))
    graph = ConflictGraph(ids, frozenset((str(a), str(b)) for a, b in edges))
    available = set(ids)
    picked = apply_rules(graph, available, DecisionLog("place"), 1)
    return picked, available


def layout_ok(points: list[tuple[float, float]]) -> bool:
    for p, q in itertools.combinations(points, 2):
        d = math.dist(p, q) * 1e6
        if d < PAIR_MIN_UM - 1e-9 or EDGE_MAX_UM + 1e-9 < d < GAP_MIN_UM - 1e-9:
            return False
    return True


def grow(seed: int, n: int) -> list[tuple[float, float]] | None:
    """Place points one by one next to an earlier point, on the 0.1 µm grid."""
    rng = random.Random(seed)
    pts = [(0.0, 0.0)]
    while len(pts) < n:
        for _ in range(300):
            ax, ay = pts[rng.randrange(len(pts))]
            ang = rng.uniform(0, 2 * math.pi)
            d = rng.uniform(PAIR_MIN_UM, EDGE_MAX_UM) * 1e-6
            cand = (round(ax + d * math.cos(ang), 7), round(ay + d * math.sin(ang), 7))  # 0.1 µm grid
            if layout_ok(pts + [cand]):
                pts.append(cand)
                break
        else:
            return None
    return pts


def search(n: int, accept) -> tuple[int, list[tuple[float, float]]]:
    for seed in range(MAX_SEED):
        pts = grow(seed, n)
        if pts is None:
            continue
        edges = edges_of(pts)
        if connected(n, edges) and exact_max(n, edges) >= 3 and has_small_maximal_set(n, edges) and accept(n, edges):
            return seed, pts
    raise SystemExit(f"no layout for n={n} in {MAX_SEED} seeds")


def accept_tangled(n: int, edges: list[list[int]]) -> bool:
    picked, left = rule_picks(n, edges)
    return len(edges) >= 9 and len(picked) >= 1 and len(left) >= 1


def accept_no_safe(n: int, edges: list[list[int]]) -> bool:
    picked, _ = rule_picks(n, edges)
    return len(edges) >= 12 and not picked


def card(id_, title, goal, hints, points, seed):
    edges = edges_of(points)
    n = len(points)
    return {
        "id": id_,
        "title": title,
        "goal": goal,
        "solved_when": "Your set is valid (no two neighbours), has the most points possible, and a simulation ran in the same run.",
        "hints": hints,
        "n": n,
        "points": [[x, y] for x, y in points],
        "edges": edges,
        "r": R,
        "exact_max": exact_max(n, edges),
        "seed": seed,
    }


def main() -> int:
    if OUT.exists():
        print(f"error: {OUT} exists; delete it to make it again", file=sys.stderr)
        return 1
    side = 5.0e-6
    ring_r = side / (2 * math.sin(math.pi / 7))
    ring = [
        (round(ring_r * math.cos(2 * math.pi * k / 7), 7), round(ring_r * math.sin(2 * math.pi * k / 7), 7))
        for k in range(7)
    ]
    s8, p8 = search(8, accept_tangled)
    s10, p10 = search(10, accept_no_safe)
    cards = [
        card(
            "ring-of-seven", "Ring of seven",
            "Pick as many of the 7 atoms as you can, with no two neighbours picked.",
            ["In a simulation, two neighbours almost never both light up, so the atoms lit in one shot are a good first guess.", "Look at the shots the code prints. Take the atoms of one shot, then add atoms while you can."],
            ring, None,
        ),
        card(
            "tangled-eight", "The tangled eight",
            "Pick as many of the 8 points as you can, with no two joined by a line.",
            ["A set you can't add to is not always the biggest: some of them have fewer points than the most possible.", "Let a simulation show which points can be picked together, then try swapping one pick for two."],
            p8, s8,
        ),
        card(
            "no-safe-first-pick", "No safe first pick",
            "Pick as many of the 10 points as you can, with no two joined by a line.",
            ["No point has all its neighbours joined to each other, so no first pick is safe by rule.", "Start from a simulation, then fix the set by hand."],
            p10, s10,
        ),
    ]
    OUT.write_text(json.dumps({"r": R, "challenges": cards}, indent=2) + "\n", encoding="utf-8")
    for c in cards:
        print(c["id"], "n", c["n"], "edges", len(c["edges"]), "exact_max", c["exact_max"], "seed", c["seed"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
