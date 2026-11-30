"""Offline tests for fixtures/generate_park_trees.py and fixtures/generate_billboards.py.
No network. Distances and the statute rule are recomputed here by brute force, not with
the generators' own helpers. Run from the repository root:
    engine/.venv/Scripts/python -m pytest scripts/test_rule_maps.py -q      (Windows)
    engine/.venv/bin/python -m pytest scripts/test_rule_maps.py -q          (macOS, Linux)

Branching refs (Billboards): the generator stops with a plain message when a ref is not one
simple path. The random networks here are built so that this never happens (every freeway
has its own ref and its own place; a concurrency is one shared way where a second freeway
merges and leaves, and the shared way carries both refs). A network that does branch is
tested on its own and must give the plain message (test_branching_ref_stops_with_a_plain_message).
"""
from __future__ import annotations
import json
import math
import random
import sys
from pathlib import Path
import pytest
from hypothesis import HealthCheck, given, settings, strategies as st
ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "fixtures"
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(FIXTURES))
import generate_billboards as gb  # noqa: E402
import generate_park_trees as gp  # noqa: E402
NO_GROUND = "no committed Ground_File yet"
GROUND_PARK = FIXTURES / "ground_park_trees.json"
GROUND_BILL = FIXTURES / "ground_billboards.json"
FIXTURE_PARK = FIXTURES / "park_trees.json"
FIXTURE_BILL = FIXTURES / "billboards.json"
SOURCE = {
    "attribution": "© OpenStreetMap contributors", "licence": "ODbL 1.0",
    "licence_url": "https://opendatacommons.org/licenses/odbl/1-0/",
    "overpass_endpoint": "https://example.invalid/api", "query": "[out:json];",
    "osm_data_timestamp": "2026-11-30T00:00:00Z", "fetched_at": "2026-11-30",
    "script": "scripts/fetch_ground.py", "script_args": ["park", "--way", "1"],
}
ORIGIN = {"lat": 41.0, "lon": 29.0}
BBOX = {"south": 40.99, "west": 28.99, "north": 41.01, "east": 29.01}
PBT = settings(max_examples=150, deadline=None, suppress_health_check=list(HealthCheck))
# --- shared helpers -----------------------------------------------------------
def is_num(v) -> bool:
    return isinstance(v, (int, float)) and not isinstance(v, bool)
def check_text(text: str) -> None:
    """Sorted keys, compact, one final newline."""
    assert text.endswith("\n") and not text.endswith("\n\n")
    assert "\r" not in text
    data = json.loads(text)
    assert text == json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"
def rect(x0, y0, x1, y1) -> list:
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]
def pip(px, py, ring) -> bool:
    inside = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > py) != (y2 > py) and px < (x2 - x1) * (py - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside
def seg_dist(px, py, a, b) -> float:
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = dx * dx + dy * dy
    t = 0.0 if L == 0 else max(0.0, min(1.0, ((px - a[0]) * dx + (py - a[1]) * dy) / L))
    return math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy))
def line_dist(px, py, line) -> float:
    if len(line) == 1:
        return math.hypot(px - line[0][0], py - line[0][1])
    return min(seg_dist(px, py, a, b) for a, b in zip(line, line[1:]))
def poly_clear(px, py, ring, d) -> bool:
    """Outside the polygon and at least d from its boundary."""
    return not pip(px, py, ring) and line_dist(px, py, ring) >= d - 1e-9
# --- Tree_Spots: hand-made parks -----------------------------------------------
def park_ground(outline_rect=(0, 0, 80, 70), hole=None, paths=(), buildings=(), water=(),
                water_lines=(), play=(), trees=()) -> dict:
    x0, y0, x1, y1 = outline_rect
    return {
        "kind": "park", "park": {"name": "Test Park", "osm_id": "relation/1", "area_m2": (x1 - x0) * (y1 - y0)},
        "origin": dict(ORIGIN), "bbox": dict(BBOX), "outline": [rect(x0, y0, x1, y1)],
        "holes": [hole] if hole else [], "paths": [list(p) for p in paths],
        "buildings": list(buildings), "water": list(water), "water_lines": [list(w) for w in water_lines],
        "play": list(play), "trees": [list(t) for t in trees], "source": dict(SOURCE),
    }
def fixed_park() -> dict:
    return park_ground(
        hole=rect(30, 25, 45, 40),
        paths=[[[0, 10], [80, 12]]],
        buildings=[rect(60, 40, 70, 50)],
        water=[rect(5, 50, 15, 60)],
        water_lines=[[[20, 0], [22, 70]]],
        play=[rect(50, 5, 58, 12)],
        trees=[[10, 30], [65, 20]],
    )
@st.composite
def parks(draw):
    ix = st.integers
    x0, y0 = draw(ix(0, 20)), draw(ix(0, 20))
    w, h = draw(ix(25, 80)), draw(ix(25, 80))
    hole = None
    if draw(st.booleans()):
        hx, hy = x0 + draw(ix(4, 8)), y0 + draw(ix(4, 8))
        hole = rect(hx, hy, hx + draw(ix(3, w - 16)), hy + draw(ix(3, h - 16)))
    pt = st.tuples(ix(0, 100), ix(0, 100)).map(list)
    line = st.lists(pt, min_size=2, max_size=3)
    shape = st.one_of(
        st.tuples(ix(0, 90), ix(0, 90), ix(2, 25), ix(2, 25)).map(lambda t: rect(t[0], t[1], t[0] + t[2], t[1] + t[3])),
        st.lists(pt, min_size=3, max_size=3).map(lambda ps: ps + [ps[0]]),
    )
    return park_ground(
        (x0, y0, x0 + w, y0 + h), hole,
        paths=draw(st.lists(line, max_size=3)),
        buildings=draw(st.lists(shape, max_size=2)),
        water=draw(st.lists(shape, max_size=2)),
        water_lines=draw(st.lists(line, max_size=2)),
        play=draw(st.lists(shape, max_size=2)),
        trees=draw(st.lists(pt, max_size=6)),
    )
def grid_points(fx: dict) -> list[tuple[float, float]]:
    """The grid, recomputed from the outline and the fixture's offset (rows south to north)."""
    ox, oy = fx["generator"]["offset"]
    pts = [p for r in fx["layers"]["outline"] for p in r]
    minx, maxx = min(p[0] for p in pts), max(p[0] for p in pts)
    miny, maxy = min(p[1] for p in pts), max(p[1] for p in pts)
    out, j = [], 0
    while miny + oy + j * 7 <= maxy:
        i = 0
        while minx + ox + i * 7 <= maxx:
            out.append((minx + ox + i * 7, miny + oy + j * 7))
            i += 1
        j += 1
    return out
def check_spots(ground: dict, seed: int) -> None:
    fx = gp.generate(ground, seed)
    L = fx["layers"]
    assert gp.dumps(fx) == gp.dumps(gp.generate(ground, seed))  # same seed, same bytes
    ox, oy = fx["generator"]["offset"]
    rng = random.Random(seed)
    assert (ox, oy) == (rng.random() * 7, rng.random() * 7) and 0 <= ox < 7 and 0 <= oy < 7
    grid = grid_points(fx)
    assert fx["counts"]["grid"] == len(grid)
    assert all(abs(b[0] - a[0] - 7) < 1e-9 for a, b in zip(grid, grid[1:]) if a[1] == b[1])
    c = fx["counts"]
    dropped = sum(c[k] for k in gp.REASONS)
    assert c["spots"] + dropped == c["grid"] and c["spots"] == len(fx["points"])
    assert c["existing_trees"] == len(L["trees"])
    last = -1
    for n, s in enumerate(fx["points"], 1):
        x, y = s["x"], s["y"]
        assert s["id"] == f"spot{n:03d}"
        assert any(pip(x, y, r) for r in L["outline"])
        assert not any(pip(x, y, r) for r in L["holes"])
        assert all(line_dist(x, y, p) >= 2 - 1e-9 for p in L["paths"])
        for key in ("buildings", "water", "play"):
            assert all(poly_clear(x, y, r, 2) for r in L[key]), key
        assert all(line_dist(x, y, w) >= 2 - 1e-9 for w in L["water_lines"])
        assert all(math.hypot(x - t[0], y - t[1]) >= 10 - 1e-9 for t in L["trees"])
        # at most 1.5 m from its grid point (+ the rounding of x and y to 0.1 m)
        near = [k for k, g in enumerate(grid) if math.hypot(x - g[0], y - g[1]) <= 1.5 + 0.0708]
        assert len(near) == 1
        assert near[0] > last  # grid order
        last = near[0]
    # the dropped spots really fail a rule is covered by the counts adding up; a kept spot
    # is never dropped wrongly only if the clearances hold, checked above
@settings(PBT)
@given(parks(), st.integers(0, 10**6))
def test_property_1_tree_spots_keep_their_clearances(ground, seed):
    # **Validates: Requirements 3.1, 3.2, 3.3, 3.5, 11.1**
    check_spots(ground, seed)
def test_tree_spots_on_a_fixed_park_with_every_layer():
    fx = gp.generate(fixed_park(), 1)
    assert fx["counts"]["spots"] > 10
    for seed in (1, 2, 3):
        check_spots(fixed_park(), seed)
    assert gp.dumps(gp.generate(fixed_park(), 1)) != gp.dumps(gp.generate(fixed_park(), 2))
def test_tree_spots_every_drop_reason_happens_on_the_fixed_park():
    c = gp.generate(fixed_park(), 1)["counts"]
    for k in gp.REASONS:
        assert c[k] > 0, k
# --- Billboards: hand-made networks ---------------------------------------------
BOUNDARY = [rect(-200000, -200000, 200000, 200000)]
def bill_ground(motorways, ramps=()) -> dict:
    return {"kind": "freeway", "origin": dict(ORIGIN), "bbox": dict(BBOX), "motorways": motorways,
            "ramps": [dict(r) for r in ramps], "city_boundary": [list(r) for r in BOUNDARY],
            "source": dict(SOURCE)}
def way(wid, nodes, ref, oneway="yes") -> dict:
    return {"id": wid, "nodes": [list(n) for n in nodes], "ref": ref, "oneway": oneway}
def site_index(fx) -> dict:
    return {s["id"]: s for s in fx["points"]}
def expected_edges(fx) -> set:
    """The statute rule on the fixture's own along values, by brute force."""
    out = set()
    for cw in fx["carriageways"]:
        on = [(s["id"], round(s["along"][cw["id"]] * 10)) for s in fx["points"] if cw["id"] in s["along"]]
        for i, (a, ta) in enumerate(on):
            for b, tb in on[i + 1:]:
                if abs(ta - tb) < 1524:
                    out.add((min(a, b), max(a, b)))
    return out
def piece_candidates(fx, s) -> list:
    """(s along the piece) for each segment of the site's road piece where the site stands
    10 m to the right of the centreline and the facing matches the segment's direction."""
    piece = fx["layers"]["carriageways"][int(s["road"][4:]) - 1]
    out, cum = [], 0.0
    for a, b in zip(piece, piece[1:]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        seg = math.hypot(dx, dy)
        if seg > 0:
            ux, uy = dx / seg, dy / seg
            t = (s["x"] - a[0]) * ux + (s["y"] - a[1]) * uy
            cross = ux * (s["y"] - a[1]) - uy * (s["x"] - a[0])  # < 0: right of travel
            facing = math.degrees(math.atan2(dx, dy)) % 360
            gap = abs((facing - s["facing_deg"] + 180) % 360 - 180)
            if -0.1 <= t <= seg + 0.1 and abs(cross + 10) <= 0.2 and gap <= 0.1:
                out.append(cum + t)
        cum += seg
    return out
def check_billboards(fx: dict) -> None:
    sites = site_index(fx)
    assert list(sites) == [f"site{n:03d}" for n in range(1, len(sites) + 1)] or len(sites) > 999
    got = {tuple(e) for e in fx["edges"]}
    assert got == expected_edges(fx)
    assert fx["edges"] == sorted(fx["edges"]) and all(a < b for a, b in fx["edges"])
    assert fx["counts"]["edges"] == len(fx["edges"]) and fx["counts"]["sites"] == len(sites)
    for a, b in got:  # never across carriageways with no shared road
        assert set(sites[a]["along"]) & set(sites[b]["along"])
    cws = {cw["id"]: cw for cw in fx["carriageways"]}
    pieces = fx["layers"]["carriageways"]
    plen = [sum(math.hypot(q[0] - p[0], q[1] - p[1]) for p, q in zip(pc, pc[1:])) for pc in pieces]
    for s in sites.values():
        assert int(s["road"][4:]) <= len(pieces)  # a road piece, not a ramp
        assert set(s["along"]) <= set(cws)
        ok = False
        for sp in piece_candidates(fx, s):
            if 25 - 0.2 <= sp <= plen[int(s["road"][4:]) - 1] - 25 + 0.2 and all(
                abs(a - (sum(plen[int(r[4:]) - 1] for r in cws[c]["roads"][:cws[c]["roads"].index(s["road"])]) + sp)) <= 0.3
                for c, a in s["along"].items()
            ):
                ok = True
        assert ok, f"{s['id']} is not 10 m to the right of its road piece"
@st.composite
def networks(draw):
    ix = st.integers
    ways, ramps, counter = [], [], [0]
    def new_id() -> int:
        counter[0] += 1
        return counter[0] * 7
    def spell1(ref: str) -> str:
        kind, num = ref.split(" ")
        return draw(st.sampled_from([ref, f"{kind}-{num}", f"{kind.lower()} {num}", f"{kind}  {num}"]))
    def spell(ref: str) -> str:
        return ";".join(spell1(r) for r in ref.split(";"))
    def make(nodes, ref):  # nodes in the direction of travel
        if draw(st.booleans()):
            return way(new_id(), nodes, spell(ref), draw(st.sampled_from(["yes", "true", "1"])))
        return way(new_id(), list(reversed(nodes)), spell(ref), draw(st.sampled_from(["-1", "reverse"])))
    def chain(nodes, ref, cut_flags):
        parts, start = [], 0
        for k in range(1, len(nodes) - 1):
            if cut_flags[k]:
                parts.append(nodes[start:k + 1])
                start = k
        parts.append(nodes[start:])
        return [make(p, ref) for p in parts]
    for k in range(draw(ix(1, 3))):
        base = k * 40000
        m = draw(ix(2, 6))
        P = [(base, 0)]
        for _ in range(m):
            P.append((P[-1][0] + draw(ix(30, 300)), P[-1][1] + draw(ix(-200, 200))))
        ref = f"I {100 + k}"
        cuts = [draw(st.booleans()) for _ in P]
        i = draw(ix(0, m - 1)) if draw(st.booleans()) else None
        if i is None:  # a plain freeway, one carriageway
            ways += chain(P, ref, cuts)
        else:  # a second freeway merges at P[i], shares P[i]..P[i+1] and leaves
            ways += chain(P[:i + 1], ref, cuts[:i + 1]) if i >= 1 else []
            ways += chain(P[i + 1:], ref, cuts[i + 1:]) if i + 1 < m else []
            both = f"{ref};US {k + 1}"
            ways.append(make([P[i], P[i + 1]], both))
            q1 = (P[i][0] - draw(ix(30, 300)), P[i][1] + 5000 + draw(ix(-200, 200)))
            q2 = (P[i + 1][0] + draw(ix(30, 300)), P[i + 1][1] + 5000 + draw(ix(-200, 200)))
            ways.append(make([q1, P[i]], f"US {k + 1}"))
            ways.append(make([P[i + 1], q2], f"US {k + 1}"))
        if i is None and draw(st.booleans()):  # the other direction, 7 m north, its own nodes
            Q = [(x, y + 7) for x, y in reversed(P)]
            ways += chain(Q, ref, [draw(st.booleans()) for _ in Q])
        for _ in range(draw(ix(0, 2))):  # two-way ways are left out
            x = base + draw(ix(0, 500))
            ways.append(way(new_id(), [(x, 9000), (x + 100, 9000)], ref, "no"))
        for _ in range(draw(ix(0, 2))):  # ramps
            x, y = base + draw(ix(0, 800)), draw(ix(-300, 300))
            ramps.append({"id": new_id(), "nodes": [[x, y], [x + draw(ix(10, 200)), y + draw(ix(-100, 100))]]})
    shuffled = draw(st.permutations(ways))
    return bill_ground(shuffled, ramps)
@settings(PBT)
@given(networks())
def test_property_2_billboard_edges_follow_the_statute(ground):
    # **Validates: Requirements 7.1, 7.2, 7.3, 11.2**
    fx = gb.generate(ground)
    check_billboards(fx)
    assert fx["counts"]["two_way_ways_left_out"] == sum(1 for w in ground["motorways"] if w["oneway"] == "no")
    # ramps change nothing but their own layer
    bare = gb.generate({**ground, "ramps": []})
    assert bare["points"] == fx["points"] and bare["edges"] == fx["edges"]
    # the same Ground_File gives the same bytes
    assert gb.dumps(gb.generate(ground)) == gb.dumps(fx)
def test_example_two_directions_a_second_freeway_and_a_ramp():
    ground = bill_ground(
        [
            way(1, [(0, 0), (1000, 0)], "I 94"),
            way(2, [(0, -40), (1000, -40)], "I 94", "-1"),  # travels west
            way(3, [(500, -500), (500, 500)], "I 35"),  # crosses I 94 with no shared node
        ],
        ramps=[{"id": 9, "nodes": [[1000, 0], [1100, 50]]}],
    )
    fx = gb.generate(ground)
    check_billboards(fx)
    assert [cw["id"] for cw in fx["carriageways"]] == ["I35-1", "I94-1", "I94-2"]
    sites = fx["points"]
    east = [s for s in sites if s["road"] == "road001"]
    west = [s for s in sites if s["road"] == "road002"]
    assert len(east) == len(west) == 20 and len(fx["edges"]) == 3 * 54
    assert all(s["y"] == -10 for s in east) and all(s["y"] == -30 for s in west)  # right of travel
    edges = {tuple(e) for e in fx["edges"]}
    close = [(e, w) for e in east for w in west if math.hypot(e["x"] - w["x"], e["y"] - w["y"]) <= 21]
    assert close, "the two directions need sites about 20 m apart"
    assert all((min(e["id"], w["id"]), max(e["id"], w["id"])) not in edges for e, w in close)
    assert {s["road"] for e in fx["edges"] for s in [site_index(fx)[e[0]]]} == {"road001", "road002", "road003"}
    assert all(site_index(fx)[a]["road"] == site_index(fx)[b]["road"] for a, b in fx["edges"])
    assert all(s["road"] in {"road001", "road002", "road003"} for s in sites)  # none on the ramp
    assert len(fx["layers"]["ramps"]) == 1
def test_example_a_shared_stretch():
    ground = bill_ground([
        way(1, [(0, 0), (300, 0)], "I 94"),
        way(2, [(300, 0), (600, 0)], "I 35W;I 94"),
        way(3, [(600, 0), (900, 0)], "I 94"),
        way(4, [(300, 300), (300, 0)], "I 35W"),
        way(5, [(600, 0), (600, 300)], "I 35W"),
    ])
    fx = gb.generate(ground)
    check_billboards(fx)
    assert [cw["id"] for cw in fx["carriageways"]] == ["I35W-1", "I94-1"]
    ids = site_index(fx)
    by_road = {r: [s for s in fx["points"] if s["road"] == r] for r in {s["road"] for s in fx["points"]}}
    shared = [s for s in fx["points"] if len(s["along"]) == 2]
    assert shared and all(set(s["along"]) == {"I35W-1", "I94-1"} for s in shared)
    edges = {tuple(e) for e in fx["edges"]}
    a1 = [s for s in fx["points"] if set(s["along"]) == {"I94-1"} and s["x"] < 300]
    b1 = [s for s in fx["points"] if set(s["along"]) == {"I35W-1"} and s["x"] < 300]
    b2 = [s for s in fx["points"] if set(s["along"]) == {"I35W-1"} and s["x"] > 600]
    a2 = [s for s in fx["points"] if set(s["along"]) == {"I94-1"} and s["x"] > 600]
    assert a1 and b1 and b2 and a2 and by_road
    pair = lambda p, q: (min(p["id"], q["id"]), max(p["id"], q["id"])) in edges  # noqa: E731
    assert not any(pair(a, b) for a in a1 for b in b1 + b2)  # close in a straight line, no shared road
    assert not any(pair(a, b) for a in a2 for b in b1)
    assert pair(a1[-1], shared[0]) and pair(b1[-1], shared[0])  # joined on the stretch they share
    assert ids
def test_sites_just_under_and_at_the_limit_along_a_carriageway():
    def run(first_len: float):
        ground = bill_ground([
            way(1, [(0, 0), (first_len, 0)], "I 94"),
            way(2, [(first_len, 0), (first_len + 160, 0)], "I 94;I 35W"),  # a different ref keeps it a separate piece
        ])
        fx = gb.generate(ground)
        check_billboards(fx)
        a = next(s for s in fx["points"] if s["road"] == "road001")
        later = sorted((s for s in fx["points"] if s["road"] == "road002"), key=lambda s: s["along"]["I94-1"])
        tenths = lambda s: round(s["along"]["I94-1"] * 10)  # noqa: E731
        edges = {tuple(e) for e in fx["edges"]}
        return a, later, tenths, edges
    a, later, tenths, edges = run(51.9)
    assert [tenths(s) - tenths(a) for s in later[:3]] == [519, 1019, 1519]
    assert (a["id"], later[2]["id"]) in edges and (a["id"], later[1]["id"]) in edges
    a, later, tenths, edges = run(52.4)
    assert [tenths(s) - tenths(a) for s in later[:3]] == [524, 1024, 1524]
    assert (a["id"], later[1]["id"]) in edges
    assert (a["id"], later[2]["id"]) not in edges  # 152.4 m exactly does not join
def test_branching_ref_stops_with_a_plain_message(tmp_path):
    ground = bill_ground([
        way(1, [(0, 0), (100, 0)], "I 94"),
        way(2, [(100, 0), (200, 0)], "I 94"),
        way(3, [(100, 0), (200, 50)], "I 94"),
    ])
    with pytest.raises(gb.GroundError) as e:
        gb.generate(ground)
    assert "I 94" in str(e.value) and "branches" in str(e.value) and "Traceback" not in str(e.value)
    ground_file, out = tmp_path / "g.json", tmp_path / "out.json"
    ground_file.write_text(json.dumps(ground), encoding="utf-8")
    assert gb.main(["--ground", str(ground_file), "--out", str(out)]) == 1
    assert not out.exists()
# --- both generators refuse in plain words ---------------------------------------
@pytest.mark.parametrize("module", [gp, gb])
def test_missing_or_broken_ground_files_give_a_plain_message(module, tmp_path, capsys):
    out = tmp_path / "out.json"
    bad = tmp_path / "bad.json"
    bad.write_text("{not json", encoding="utf-8")
    wrong = tmp_path / "wrong.json"
    wrong.write_text(json.dumps({"kind": "nothing"}), encoding="utf-8")
    for ground in (tmp_path / "missing.json", bad, wrong):
        assert module.main(["--ground", str(ground), "--out", str(out)]) == 1
        err = capsys.readouterr().err
        assert err.strip() and "Traceback" not in err
        assert not out.exists()
def test_billboards_without_a_city_boundary_is_refused_in_plain_words():
    ground = bill_ground([way(1, [(0, 0), (200, 0)], "I 94")])
    ground["city_boundary"] = []
    with pytest.raises(gb.GroundError, match="no city boundary"):
        gb.generate(ground)
# --- fixture shapes --------------------------------------------------------------
def check_park_shape(fx: dict, text: str | None = None) -> None:
    if text is not None:
        check_text(text)
    assert set(fx) == {"name", "mode", "kind", "r", "park", "origin", "bbox", "points", "layers",
                       "generator", "counts", "source"}
    assert (fx["name"], fx["mode"], fx["kind"], fx["r"]) == ("park_trees", "place", "tree_spot", 10)
    assert isinstance(fx["park"]["name"], str) and isinstance(fx["park"]["osm_id"], str)
    assert is_num(fx["park"]["area_m2"]) and set(fx["park"]) == {"name", "osm_id", "area_m2"}
    assert set(fx["origin"]) == {"lat", "lon"} and set(fx["bbox"]) == {"south", "west", "north", "east"}
    assert all(is_num(v) for v in [*fx["origin"].values(), *fx["bbox"].values()])
    for n, p in enumerate(fx["points"], 1):
        assert set(p) == {"id", "x", "y", "lat", "lon"} and p["id"] == f"spot{n:03d}"
        assert all(is_num(p[k]) for k in ("x", "y", "lat", "lon"))
    L = fx["layers"]
    assert set(L) == {"outline", "holes", "paths", "buildings", "water", "water_lines", "play", "trees"}
    for k, v in L.items():
        assert isinstance(v, list), k
        for item in v:
            assert isinstance(item, list)
            if k == "trees":
                assert len(item) == 2 and all(is_num(c) for c in item)
            else:
                assert all(len(pt) == 2 and all(is_num(c) for c in pt) for ring in [item] for pt in ring)
    g = fx["generator"]
    assert set(g) == {"script", "seed", "grid_m", "jitter_m", "clear_m", "tree_clear_m", "offset"}
    assert (g["script"], g["seed"], g["grid_m"], g["jitter_m"], g["clear_m"], g["tree_clear_m"]) == (
        "fixtures/generate_park_trees.py", 1, 7, 1.5, 2, 10)
    assert len(g["offset"]) == 2 and all(is_num(v) for v in g["offset"])
    c = fx["counts"]
    assert set(c) == {"spots", "grid", "outside", "in_hole", "near_path", "near_building", "near_water",
                      "near_play", "near_tree", "existing_trees"}
    assert all(isinstance(v, int) for v in c.values())
    assert c["spots"] == len(fx["points"]) and c["spots"] + sum(c[k] for k in gp.REASONS) == c["grid"]
    s = fx["source"]
    for k in ("attribution", "licence", "licence_url", "query", "osm_data_timestamp", "fetched_at", "script"):
        assert isinstance(s[k], str), k
    assert s["licence"] == "ODbL 1.0" and isinstance(s["script_args"], list)
def check_billboards_shape(fx: dict, text: str | None = None) -> None:
    if text is not None:
        check_text(text)
    assert set(fx) == {"name", "mode", "kind", "r", "rule", "points", "edges", "carriageways", "layers",
                       "generator", "counts", "origin", "bbox", "source"}
    assert (fx["name"], fx["mode"], fx["kind"], fx["r"]) == ("billboards", "place", "billboard_site", 152.4)
    assert fx["rule"] == "Minnesota Statutes 173.16, subd. 4(b)(1)"
    ids = [p["id"] for p in fx["points"]]
    assert ids == [f"site{n:03d}" for n in range(1, len(ids) + 1)] or len(ids) > 999
    cw_ids = {cw["id"] for cw in fx["carriageways"]}
    for p in fx["points"]:
        assert set(p) == {"id", "x", "y", "lat", "lon", "road", "facing_deg", "along"}
        assert all(is_num(p[k]) for k in ("x", "y", "lat", "lon", "facing_deg"))
        assert 0 <= p["facing_deg"] < 360 and isinstance(p["road"], str)
        assert p["along"] and set(p["along"]) <= cw_ids and all(is_num(v) for v in p["along"].values())
    assert all(isinstance(e, list) and len(e) == 2 and e[0] in ids and e[1] in ids for e in fx["edges"])
    for cw in fx["carriageways"]:
        assert set(cw) == {"id", "ref", "roads", "length_m"} and isinstance(cw["roads"], list)
        assert isinstance(cw["ref"], str) and is_num(cw["length_m"])
    assert set(fx["layers"]) == {"carriageways", "ramps", "city_boundary"}
    assert fx["generator"] == {"script": "fixtures/generate_billboards.py", "spacing_m": 50, "first_m": 25,
                               "offset_m": 10, "limit_m": 152.4}
    c = fx["counts"]
    assert set(c) == {"sites", "edges", "carriageways", "outside_city", "two_way_ways_left_out"}
    assert (c["sites"], c["edges"], c["carriageways"]) == (len(ids), len(fx["edges"]), len(fx["carriageways"]))
    assert set(fx["origin"]) == {"lat", "lon"} and set(fx["bbox"]) == {"south", "west", "north", "east"}
    assert fx["source"]["licence"] == "ODbL 1.0"
def test_park_trees_fixture_shape_from_a_hand_made_ground():
    fx = gp.generate(fixed_park(), 1)
    check_park_shape(fx, gp.dumps(fx))
def test_billboards_fixture_shape_from_a_hand_made_ground():
    ground = bill_ground(
        [way(1, [(0, 0), (400, 0)], "I 94"), way(2, [(0, 30), (400, 30)], "I 94", "-1")],
        ramps=[{"id": 5, "nodes": [[0, 0], [50, 50]]}],
    )
    fx = gb.generate(ground)
    assert fx["points"] and fx["edges"]
    check_billboards_shape(fx, gb.dumps(fx))
def test_billboards_ids_have_three_digits_at_least_and_widen_after_999():
    ground = bill_ground([way(1, [(0, 0), (60000, 0)], "I 94")])  # 1200 sites
    fx = gb.generate(ground)
    assert fx["points"][0]["id"] == "site0001" and fx["points"][-1]["id"] == "site1200"
# --- the committed files: skipped until they exist ---------------------------------
def need(*paths: Path) -> None:
    if not all(p.exists() for p in paths):
        pytest.skip(NO_GROUND)
def test_property_3_park_trees_reproduces_from_its_ground_file():
    # **Validates: Requirements 3.5, 11.3**
    need(GROUND_PARK, FIXTURE_PARK)
    ground = json.loads(GROUND_PARK.read_text(encoding="utf-8"))
    assert gp.dumps(gp.generate(ground, 1)).encode("utf-8") == FIXTURE_PARK.read_bytes()
def test_property_3_billboards_reproduces_from_its_ground_file():
    # **Validates: Requirements 7.5, 11.3**
    need(GROUND_BILL, FIXTURE_BILL)
    ground = json.loads(GROUND_BILL.read_text(encoding="utf-8"))
    assert gb.dumps(gb.generate(ground)).encode("utf-8") == FIXTURE_BILL.read_bytes()
def test_committed_park_trees_shape():
    need(FIXTURE_PARK)
    text = FIXTURE_PARK.read_bytes().decode("utf-8")
    check_park_shape(json.loads(text), text)
def test_committed_billboards_shape():
    need(FIXTURE_BILL)
    text = FIXTURE_BILL.read_bytes().decode("utf-8")
    check_billboards_shape(json.loads(text), text)
