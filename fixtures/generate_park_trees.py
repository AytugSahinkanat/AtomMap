"""Generate fixtures/park_trees.json: the Tree_Spots of one real park.

Offline, standard library only, seeded. The same Ground_File and seed give the
same bytes. The Ground_File (fixtures/ground_park_trees.json, kind "park") is
made by scripts/fetch_ground.py; its format is described there.

    python fixtures/generate_park_trees.py [--ground fixtures/ground_park_trees.json]
                                            [--out fixtures/park_trees.json]
                                            [--count-only]

--count-only prints the counts line and writes nothing (used to compare park
candidates before one is chosen). The counts line is printed in both modes.

The algorithm (design: Tree_Spots), all in the projected metres of the ground:
  1. random.Random(seed); offset (ox, oy) drawn once, each from [0, 7).
  2. A square grid 7 m apart, axis aligned, starting at the outline's bounding
     box minimum plus the offset, every point inside the box; rows south to
     north, west to east.
  3. For EVERY grid point (dropped or not): an angle from [0, 2 pi) and a
     distance 1.5 * sqrt(u), u from [0, 1): uniform in a 1.5 m disc.
  4. A spot is kept when it is inside the outline and not in a hole, at least
     2 m from every path, building, water area, water line, playground and
     pitch (inside one counts as distance 0), and at least 10 m from every
     Existing_Tree. A dropped spot counts under its first failed reason, in the
     order outside, in_hole, near_path, near_building, near_water, near_play,
     near_tree.
  5. Ids spot001, ... for the kept spots in grid order. Coordinates rounded to
     0.1 m; lat/lon by the inverse of fetch_place's projection.
"""

from __future__ import annotations

import argparse
import json
import math
import random
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import fetch_place as fp  # noqa: E402  (the projection lives there)

SCRIPT_PATH = "fixtures/generate_park_trees.py"
GRID_M = 7.0
JITTER_M = 1.5
CLEAR_M = 2.0
TREE_CLEAR_M = 10.0
R_M = 10
CELL = 16.0  # spatial hash cell, at least the largest clearance

REASONS = ("outside", "in_hole", "near_path", "near_building", "near_water", "near_play", "near_tree")


# --- projection -----------------------------------------------------------

def unproject(x: float, y: float, origin: dict) -> tuple[float, float]:
    """Inverse of fetch_place.project: metres east/north of origin to (lat, lon)."""
    lat0, lon0 = origin["lat"], origin["lon"]
    lat = lat0 + math.degrees(y / fp.EARTH_RADIUS_M)
    lon = lon0 + math.degrees(x / (fp.EARTH_RADIUS_M * math.cos(math.radians(lat0))))
    return round(lat, 7), round(lon, 7)


# --- geometry -------------------------------------------------------------

def _cell(v: float) -> int:
    return math.floor(v / CELL)


def _seg_dist(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    dx, dy = bx - ax, by - ay
    L = dx * dx + dy * dy
    t = 0.0 if L == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def _in_ring(px: float, py: float, ring: list) -> bool:
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > py) != (yj > py) and px < (xj - xi) * (py - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


class Rings:
    """Polygons with bounding boxes: inside test and distance to the boundary."""

    def __init__(self, rings: list):
        self.rings = rings
        self.boxes = [
            (min(p[0] for p in r), min(p[1] for p in r), max(p[0] for p in r), max(p[1] for p in r))
            for r in rings
        ]
        self.lines = Lines([r for r in rings])

    def inside(self, px: float, py: float) -> bool:
        for r, (x0, y0, x1, y1) in zip(self.rings, self.boxes):
            if x0 <= px <= x1 and y0 <= py <= y1 and _in_ring(px, py, r):
                return True
        return False

    def near(self, px: float, py: float, d: float) -> bool:
        """True when the point is inside a ring or closer than d to a boundary."""
        return self.inside(px, py) or self.lines.near(px, py, d)


class Lines:
    """Polylines in a spatial hash; `near` is distance < d (d <= CELL)."""

    def __init__(self, lines: list):
        self.cells: dict[tuple[int, int], list] = {}
        for line in lines:
            for a, b in zip(line, line[1:]):
                x0, x1 = sorted((a[0], b[0]))
                y0, y1 = sorted((a[1], b[1]))
                for cx in range(_cell(x0 - CELL), _cell(x1 + CELL) + 1):
                    for cy in range(_cell(y0 - CELL), _cell(y1 + CELL) + 1):
                        self.cells.setdefault((cx, cy), []).append((a[0], a[1], b[0], b[1]))
            if len(line) == 1:  # degenerate one-point line
                self.cells.setdefault((_cell(line[0][0]), _cell(line[0][1])), []).append(
                    (line[0][0], line[0][1], line[0][0], line[0][1])
                )

    def near(self, px: float, py: float, d: float) -> bool:
        for ax, ay, bx, by in self.cells.get((_cell(px), _cell(py)), ()):
            if _seg_dist(px, py, ax, ay, bx, by) < d:
                return True
        return False


class Points:
    def __init__(self, pts: list):
        self.cells: dict[tuple[int, int], list] = {}
        for p in pts:
            self.cells.setdefault((_cell(p[0]), _cell(p[1])), []).append(p)

    def near(self, px: float, py: float, d: float) -> bool:
        cx, cy = _cell(px), _cell(py)
        for ix in (cx - 1, cx, cx + 1):
            for iy in (cy - 1, cy, cy + 1):
                for p in self.cells.get((ix, iy), ()):
                    if math.hypot(px - p[0], py - p[1]) < d:
                        return True
        return False


# --- generator ------------------------------------------------------------

def generate(ground: dict, seed: int = 1) -> dict:
    """The ParkTreesFixture (a dict) for a park Ground_File."""
    outline = ground["outline"]
    holes = ground["holes"]
    rng = random.Random(seed)
    ox = rng.random() * GRID_M
    oy = rng.random() * GRID_M

    outer = Rings(outline)
    hole_rings = Rings(holes)
    paths = Lines(ground["paths"])
    buildings = Rings(ground["buildings"])
    water = Rings(ground["water"])
    water_lines = Lines(ground["water_lines"])
    play = Rings(ground["play"])
    trees = Points(ground["trees"])

    xs = [p[0] for r in outline for p in r]
    ys = [p[1] for r in outline for p in r]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    nx = int(math.floor((maxx - (minx + ox)) / GRID_M)) + 1 if maxx >= minx + ox else 0
    ny = int(math.floor((maxy - (miny + oy)) / GRID_M)) + 1 if maxy >= miny + oy else 0

    counts = {k: 0 for k in REASONS}
    grid = 0
    points = []
    for j in range(ny):
        gy = miny + oy + j * GRID_M
        for i in range(nx):
            gx = minx + ox + i * GRID_M
            grid += 1
            ang = rng.random() * 2 * math.pi
            dist = JITTER_M * math.sqrt(rng.random())
            x = round(gx + dist * math.cos(ang), 1)
            y = round(gy + dist * math.sin(ang), 1)
            if not outer.inside(x, y):
                reason = "outside"
            elif hole_rings.inside(x, y):
                reason = "in_hole"
            elif paths.near(x, y, CLEAR_M):
                reason = "near_path"
            elif buildings.near(x, y, CLEAR_M):
                reason = "near_building"
            elif water.near(x, y, CLEAR_M) or water_lines.near(x, y, CLEAR_M):
                reason = "near_water"
            elif play.near(x, y, CLEAR_M):
                reason = "near_play"
            elif trees.near(x, y, TREE_CLEAR_M):
                reason = "near_tree"
            else:
                reason = None
            if reason:
                counts[reason] += 1
                continue
            lat, lon = unproject(x, y, ground["origin"])
            points.append({"id": f"spot{len(points) + 1:03d}", "x": x, "y": y, "lat": lat, "lon": lon})

    out_counts = {"spots": len(points), "grid": grid, **counts, "existing_trees": len(ground["trees"])}
    return {
        "name": "park_trees",
        "mode": "place",
        "kind": "tree_spot",
        "r": R_M,
        "park": ground["park"],
        "origin": ground["origin"],
        "bbox": ground["bbox"],
        "points": points,
        "layers": {
            "outline": outline,
            "holes": holes,
            "paths": ground["paths"],
            "buildings": ground["buildings"],
            "water": ground["water"],
            "water_lines": ground["water_lines"],
            "play": ground["play"],
            "trees": ground["trees"],
        },
        "generator": {
            "script": SCRIPT_PATH,
            "seed": seed,
            "grid_m": 7,
            "jitter_m": 1.5,
            "clear_m": 2,
            "tree_clear_m": 10,
            "offset": [ox, oy],
        },
        "counts": out_counts,
        "source": ground["source"],
    }


def dumps(fixture: dict) -> str:
    """The file text: sorted keys, compact, final newline."""
    return json.dumps(fixture, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"


def counts_line(counts: dict) -> str:
    dropped = " ".join(f"{k}={counts[k]}" for k in REASONS)
    return (
        f"spots={counts['spots']} grid={counts['grid']} dropped: {dropped} "
        f"existing_trees={counts['existing_trees']}"
    )


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--ground", type=Path, default=ROOT / "fixtures" / "ground_park_trees.json")
    ap.add_argument("--out", type=Path, default=ROOT / "fixtures" / "park_trees.json")
    ap.add_argument("--count-only", action="store_true", help="print the counts, write nothing")
    args = ap.parse_args(argv)

    try:
        ground = json.loads(args.ground.read_text(encoding="utf-8"))
    except OSError as e:
        print(f"Can't read the Ground_File {args.ground}: {e.strerror or e}", file=sys.stderr)
        return 1
    except ValueError as e:
        print(f"The Ground_File {args.ground} is not valid JSON: {e}", file=sys.stderr)
        return 1
    if not isinstance(ground, dict) or ground.get("kind") != "park":
        print(f"{args.ground} is not a park Ground_File", file=sys.stderr)
        return 1
    fixture = generate(ground, 1)
    print(counts_line(fixture["counts"]))
    if not args.count_only:
        args.out.parent.mkdir(parents=True, exist_ok=True)
        args.out.write_text(dumps(fixture), encoding="utf-8", newline="\n")
        print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
