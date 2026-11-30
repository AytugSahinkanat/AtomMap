"""Fetch the ground of a Rule_Map: one real park, or one stretch of freeway.

Run by hand (needs the network; the tests never do):

    python scripts/fetch_ground.py park --way 42819182 --out fixtures/ground_park_trees.json
    python scripts/fetch_ground.py park --relation 123456 --out fixtures/ground_park_trees.json
    python scripts/fetch_ground.py freeway 44.955,-93.285,44.972,-93.240 --city Minneapolis --out fixtures/ground_billboards.json

`--endpoint URL` forces one Overpass endpoint. Without it the endpoints and the
retries are the ones of fetch_place.py (lz4.overpass-api.de first, never
overpass.openstreetmap.fr). This script imports the projection, the endpoint
list, the retry loop and the download function from fetch_place.py; it holds
no copy of them, and so it sends the same user agent.

One Overpass request per run, then the pure functions below (`parse_park`,
`parse_freeway`, which take the parsed JSON response and return the ground),
then one JSON file. Standard library only. `run` takes `fetch=` so tests can
replace the download and never touch the network.

Ground_File format (read by fixtures/generate_park_trees.py and
fixtures/generate_billboards.py)
-----------------------------------------------------------------
The file is JSON with sorted keys, compact separators and a final newline.
The same Overpass response gives the same bytes. All coordinates are metres:
x east and y north of `origin`, rounded to 0.1 (fetch_place's `project`).
Every list is sorted by OSM id (trees by x, then y). A ring is closed (its
last point equals its first) and has at least 4 points. A point is [x, y].

Both kinds:
    v        1
    kind     "park" | "freeway"
    origin   {"lat", "lon"}   the projection origin (fetch_place's `centroid`)
    bbox     {"south", "west", "north", "east"}  degrees
    counts   see below
    source   {"attribution": "© OpenStreetMap contributors", "licence": "ODbL 1.0",
              "licence_url", "overpass_endpoint", "query" (the exact Overpass text),
              "osm_data_timestamp" (osm3s.timestamp_osm_base), "fetched_at" (date),
              "script": "scripts/fetch_ground.py", "script_args": [...]}

kind "park": the park is one OSM element, given by --way <id> or --relation <id>
(exactly one, a positive integer). origin is the mean of the outline's vertices; bbox is the
outline's box in degrees.
    park         {"name", "osm_id": "relation/123" or "way/123", "area_m2"}
                 name is the `name` tag of the element, or "" when it has none
                 (the printout then says "no name tag").
                 area_m2 is the outer rings minus the holes, in the projection.
    outline      [ring, ...]  outer rings of the park (one for a way)
    holes        [ring, ...]  inner rings of a multipolygon park
    paths        [[point, ...], ...]  highway=* ways except highway=motorway,
                 cut to the park (the parts inside the outline and outside the
                 holes; a way that leaves and returns gives several lines)
    buildings    [ring, ...]  building=* ways, and the outer rings of building
                 relations. A polygon is kept whole when it touches the park
                 (any overlap with the outline, not in a hole entirely).
    water        [ring, ...]  natural=water, same rules as buildings (inner
                 rings of a water relation are not read)
    water_lines  [[point, ...], ...]  waterway=* and natural=coastline ways, cut
                 to the park like the paths
    play         [ring, ...]  leisure=playground and leisure=pitch, as buildings
    trees        [point, ...]  natural=tree nodes inside the park (the
                 Existing_Trees), sorted
    counts       {"paths", "buildings", "water", "water_lines", "play", "trees",
                  "open_rings_skipped"}  open_rings_skipped is the number of
                 building, water or play outlines whose ways did not close into
                 a ring and were left out. An outline of the park itself that
                 does not close stops the run instead.

kind "freeway": origin is the centre of the box; bbox is the box given.
    motorways      [{"id", "ref", "name", "oneway", "nodes": [point, ...]}, ...]
                   every highway=motorway way that touches the box, whole
                   (not cut to the box). "oneway", "ref" and "name" are the tag
                   text as written ("yes", "-1", "no"; "I 35W;I 94"), or null
                   when the way has no such tag. A way with oneway=-1 is NOT
                   reversed here: its nodes are in the order of the data.
    ramps          same shape, highway=motorway_link ways
    city_boundary  [ring, ...]  outer rings of the admin_level=8 boundary of
                   the city named by --city (inner rings are not read)
    city           {"name", "osm_id"}
    counts         {"motorways", "ramps", "oneway_yes", "oneway_minus_1",
                    "oneway_no", "oneway_missing", "boundary_rings"}
                   (the oneway counts are over the motorway ways)

The park: the element must carry leisure=park. A way must be closed. A relation
must have type=multipolygon and its rings must close. Otherwise no file is
written and the message says why. When Overpass returns no such element the
message is "no way <id> found" (or "no relation <id> found"). The query asks for
leisure=park, so an element with another tag is reported the same way.

The city boundary is found from the centre of the box: is_in(centre), then the
relation with boundary=administrative, admin_level=8 and a `name` equal to the
--city text. Asking for a relation with the box would miss it, because the box
lies wholly inside the city and no member of the relation is in it.
"""

from __future__ import annotations

import argparse
import datetime
import json
import math
import re
import sys
import time
from pathlib import Path

import fetch_place as fp

SCRIPT_PATH = "scripts/fetch_ground.py"
GROUND_VERSION = 1

_POLY_LAYERS = ("buildings", "water", "play")


# --- queries --------------------------------------------------------------

def _box(bbox: dict) -> str:
    return f"({bbox['south']},{bbox['west']},{bbox['north']},{bbox['east']})"


def box_centre(bbox: dict) -> tuple[float, float]:
    """Centre of the box in degrees, rounded to 6 decimals (no float noise)."""
    return (
        round((bbox["south"] + bbox["north"]) / 2, 6),
        round((bbox["west"] + bbox["east"]) / 2, 6),
    )


def _anchored_name(name: str) -> str:
    """`^name$` as an Overpass regex inside a QL string: regex characters taken literally."""
    rx = "^" + re.sub(r"([.^$*+?()\[\]{}|\\])", r"\\\1", name) + "$"
    return rx.replace("\\", "\\\\").replace('"', '\\"')


def build_park_query(kind: str, osm_id: int) -> str:
    """The exact Overpass text of the park request. It is stored in the file.

    `kind` is "way" or "relation".
    """
    return (
        f"[out:json][timeout:{fp.OVERPASS_TIMEOUT_S}];\n"
        f'{kind}({osm_id})["leisure"="park"]->.parks;\n'
        ".parks out geom;\n"
        ".parks map_to_area->.a;\n"
        "(\n"
        '  node(area.a)["natural"="tree"];\n'
        '  way(area.a)["highway"]["highway"!="motorway"];\n'
        '  way(area.a)["building"];\n'
        '  relation(area.a)["building"];\n'
        '  way(area.a)["natural"="water"];\n'
        '  relation(area.a)["natural"="water"];\n'
        '  way(area.a)["waterway"];\n'
        '  way(area.a)["natural"="coastline"];\n'
        '  way(area.a)["leisure"~"^(playground|pitch)$"];\n'
        '  relation(area.a)["leisure"~"^(playground|pitch)$"];\n'
        ");\n"
        "out geom;\n"
    )


def build_freeway_query(bbox: dict, city: str) -> str:
    """The exact Overpass text of the freeway request. It is stored in the file."""
    box = _box(bbox)
    lat, lon = box_centre(bbox)
    return (
        f"[out:json][timeout:{fp.OVERPASS_TIMEOUT_S}];\n"
        f"is_in({lat},{lon})->.inside;\n"
        "(\n"
        f'  way["highway"="motorway"]{box};\n'
        f'  way["highway"="motorway_link"]{box};\n'
        f'  rel(pivot.inside)["boundary"="administrative"]["admin_level"="8"]["name"~"{_anchored_name(city)}"];\n'
        ");\n"
        "out geom;\n"
    )


# --- geometry -------------------------------------------------------------

def _latlons(geometry) -> list[tuple[float, float]]:
    return [(g["lat"], g["lon"]) for g in (geometry or []) if "lat" in g and "lon" in g]


def assemble_rings(pieces: list[list[tuple]]) -> tuple[list[list[tuple]], int]:
    """Join coordinate pieces end to end into closed rings.

    Returns (rings, open_count). A piece that is already closed is a ring.
    Pieces are joined where an end of one equals an end of another, in the
    order given, so the same input gives the same rings. `open_count` is the
    number of pieces left over that could not be closed.
    """
    rings: list[list[tuple]] = []
    rest: list[list[tuple]] = []
    for p in pieces:
        if len(p) >= 4 and p[0] == p[-1]:
            rings.append(list(p))
        elif len(p) >= 2:
            rest.append(list(p))
    open_count = 0
    while rest:
        cur = rest.pop(0)
        while cur[0] != cur[-1]:
            for k, p in enumerate(rest):
                if p[0] == cur[-1]:
                    cur.extend(p[1:])
                elif p[-1] == cur[-1]:
                    cur.extend(reversed(p[:-1]))
                else:
                    continue
                del rest[k]
                break
            else:
                break
        if cur[0] == cur[-1] and len(cur) >= 4:
            rings.append(cur)
        else:
            open_count += 1
    return rings, open_count


def _dedupe(points: list[list[float]]) -> list[list[float]]:
    out: list[list[float]] = []
    for p in points:
        if not out or out[-1] != p:
            out.append(p)
    return out


def _project_line(coords, origin) -> list[list[float]]:
    return _dedupe([list(fp.project(lat, lon, origin)) for lat, lon in coords])


def _project_ring(coords, origin) -> list[list[float]] | None:
    pts = _project_line(coords, origin)
    if pts and pts[0] != pts[-1]:
        pts.append(list(pts[0]))
    return pts if len(pts) >= 4 else None


def ring_area(ring: list[list[float]]) -> float:
    """Area of a closed ring, positive (shoelace)."""
    s = 0.0
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        s += x1 * y2 - x2 * y1
    return abs(s) / 2


def _in_ring(p, ring) -> bool:
    x, y = p
    inside = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        if (y1 > y) != (y2 > y) and x < x1 + (y - y1) * (x2 - x1) / (y2 - y1):
            inside = not inside
    return inside


def _seg_t(a, b, c, d) -> float | None:
    """t on segment a-b where it meets segment c-d (None when it does not)."""
    rx, ry = b[0] - a[0], b[1] - a[1]
    sx, sy = d[0] - c[0], d[1] - c[1]
    den = rx * sy - ry * sx
    if den == 0:
        return None
    t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den
    u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den
    return t if 0 <= t <= 1 and 0 <= u <= 1 else None


class Region:
    """The park: outer rings minus holes, in metres."""

    def __init__(self, outer: list, holes: list):
        self.outer, self.holes = outer, holes
        self.rings = outer + holes
        pts = [p for r in self.rings for p in r]
        self.box = (
            min(p[0] for p in pts), min(p[1] for p in pts),
            max(p[0] for p in pts), max(p[1] for p in pts),
        )

    def contains(self, p) -> bool:
        return any(_in_ring(p, r) for r in self.outer) and not any(
            _in_ring(p, r) for r in self.holes
        )

    def _box_hit(self, pts) -> bool:
        x0, y0, x1, y1 = self.box
        return not (
            max(p[0] for p in pts) < x0 or min(p[0] for p in pts) > x1
            or max(p[1] for p in pts) < y0 or min(p[1] for p in pts) > y1
        )

    def clip_line(self, line: list[list[float]]) -> list[list[list[float]]]:
        """The parts of a polyline that are inside the park."""
        if len(line) < 2 or not self._box_hit(line):
            return []
        runs: list[list[list[float]]] = []
        cur: list[list[float]] = []
        for a, b in zip(line, line[1:]):
            ts = {0.0, 1.0}
            for ring in self.rings:
                for c, d in zip(ring, ring[1:]):
                    t = _seg_t(a, b, c, d)
                    if t is not None:
                        ts.add(t)
            ts_sorted = sorted(ts)
            for t0, t1 in zip(ts_sorted, ts_sorted[1:]):
                tm = (t0 + t1) / 2
                mid = (a[0] + tm * (b[0] - a[0]), a[1] + tm * (b[1] - a[1]))
                if not self.contains(mid):
                    if len(cur) >= 2:
                        runs.append(cur)
                    cur = []
                    continue
                p0 = [fp.round_m(a[0] + t0 * (b[0] - a[0])), fp.round_m(a[1] + t0 * (b[1] - a[1]))]
                p1 = [fp.round_m(a[0] + t1 * (b[0] - a[0])), fp.round_m(a[1] + t1 * (b[1] - a[1]))]
                if p0 == p1:
                    continue
                if not cur or cur[-1] != p0:
                    if len(cur) >= 2:
                        runs.append(cur)
                    cur = [p0]
                cur.append(p1)
        if len(cur) >= 2:
            runs.append(cur)
        return runs

    def touches(self, ring: list[list[float]]) -> bool:
        """True when a polygon overlaps the park outline (or lies inside it)."""
        if not self._box_hit(ring):
            return False
        if any(self.contains(p) for p in ring):
            return True
        if any(_in_ring(p, ring) for r in self.outer for p in r):
            return True
        for r in self.outer:
            for c, d in zip(r, r[1:]):
                for a, b in zip(ring, ring[1:]):
                    if _seg_t(a, b, c, d) is not None:
                        return True
        return False


# --- park -----------------------------------------------------------------

def _tags(el: dict) -> dict:
    return el.get("tags") or {}


def _sorted_elements(response: dict) -> list[dict]:
    try:
        elements = response["elements"]
        response["osm3s"]["timestamp_osm_base"]
    except (KeyError, TypeError):
        raise ValueError("unexpected Overpass response: no osm3s timestamp or elements")
    return sorted(elements, key=lambda e: (e["type"], e["id"]))


def _polygon_rings(el: dict, roles: tuple[str, ...]) -> tuple[list[list[tuple]], int]:
    """Closed lat/lon rings of a way or of the chosen member roles of a relation."""
    if el["type"] == "way":
        return assemble_rings([_latlons(el.get("geometry"))])
    pieces = [
        _latlons(m.get("geometry"))
        for m in el.get("members", [])
        if m.get("type") == "way" and (m.get("role") or "") in roles
    ]
    return assemble_rings(pieces)


def _park_outline(el: dict) -> tuple[list[list[tuple]], list[list[tuple]]]:
    """(outer rings, inner rings) in lat/lon. A ring that does not close is an error."""
    label = f"{el['type']}/{el['id']}"
    outer, bad = _polygon_rings(el, ("outer", ""))
    inner, bad_in = ([], 0) if el["type"] == "way" else _polygon_rings(el, ("inner",))
    if bad or bad_in or not outer:
        what = "is not a closed way" if el["type"] == "way" else "does not close into rings"
        raise ValueError(
            f"{label} {what} ({bad + bad_in} open pieces); the data cannot be used as it is. "
            "No file written."
        )
    return outer, inner


def parse_park(response: dict, kind: str, osm_id: int) -> tuple[dict, str]:
    """Overpass response -> (ground without `source`, osm timestamp).

    `kind` is "way" or "relation". Raises ValueError with a plain message when the
    element is missing, is not leisure=park, is a relation that is not a
    multipolygon, or does not close into rings.
    """
    elements = _sorted_elements(response)
    timestamp = response["osm3s"]["timestamp_osm_base"]
    park_el = next((e for e in elements if e["type"] == kind and e["id"] == osm_id), None)
    if park_el is None:
        raise ValueError(
            f"no {kind} {osm_id} found (it does not exist or is not tagged leisure=park). "
            "No file written."
        )
    if _tags(park_el).get("leisure") != "park":
        raise ValueError(f"{kind}/{osm_id} is not tagged leisure=park. No file written.")
    if kind == "relation" and _tags(park_el).get("type") != "multipolygon":
        raise ValueError(f"relation/{osm_id} is not a type=multipolygon relation. No file written.")
    outer_ll, inner_ll = _park_outline(park_el)
    park_ids = {(kind, osm_id)}

    all_vertices = [p for r in outer_ll for p in r[:-1]]
    origin = fp.centroid(all_vertices)
    outer = [_project_ring(r, origin) for r in outer_ll]
    holes = [_project_ring(r, origin) for r in inner_ll]
    outer = [r for r in outer if r]
    holes = [r for r in holes if r]
    region = Region(outer, holes)
    area = sum(ring_area(r) for r in outer) - sum(ring_area(r) for r in holes)

    paths: list = []
    water_lines: list = []
    trees: list = []
    layers: dict[str, list] = {k: [] for k in _POLY_LAYERS}
    open_skipped = 0
    for el in elements:
        if (el["type"], el["id"]) in park_ids:
            continue
        t = _tags(el)
        if el["type"] == "node":
            if t.get("natural") == "tree" and "lat" in el and "lon" in el:
                p = list(fp.project(el["lat"], el["lon"], origin))
                if region.contains(p):
                    trees.append(p)
            continue
        layer = None
        if el["type"] == "way" and t.get("highway") and t.get("highway") != "motorway":
            line = _project_line(_latlons(el.get("geometry")), origin)
            paths.extend(region.clip_line(line))
            continue
        if el["type"] == "way" and (t.get("waterway") or t.get("natural") == "coastline"):
            line = _project_line(_latlons(el.get("geometry")), origin)
            water_lines.extend(region.clip_line(line))
            continue
        if t.get("building"):
            layer = "buildings"
        elif t.get("natural") == "water":
            layer = "water"
        elif t.get("leisure") in ("playground", "pitch"):
            layer = "play"
        if layer is None:
            continue
        rings, bad = _polygon_rings(el, ("outer", ""))
        open_skipped += bad
        for r in rings:
            pr = _project_ring(r, origin)
            if pr and region.touches(pr):
                layers[layer].append(pr)
    trees = sorted(set(map(tuple, trees)))
    ground = {
        "v": GROUND_VERSION,
        "kind": "park",
        "origin": {"lat": origin[0], "lon": origin[1]},
        "bbox": {
            "south": min(p[0] for p in all_vertices), "west": min(p[1] for p in all_vertices),
            "north": max(p[0] for p in all_vertices), "east": max(p[1] for p in all_vertices),
        },
        "park": {
            "name": _tags(park_el).get("name", ""),
            "osm_id": f"{park_el['type']}/{park_el['id']}",
            "area_m2": round(area, 1),
        },
        "outline": outer,
        "holes": holes,
        "paths": paths,
        "buildings": layers["buildings"],
        "water": layers["water"],
        "water_lines": water_lines,
        "play": layers["play"],
        "trees": [list(p) for p in trees],
        "counts": {
            "paths": len(paths),
            "buildings": len(layers["buildings"]),
            "water": len(layers["water"]),
            "water_lines": len(water_lines),
            "play": len(layers["play"]),
            "trees": len(trees),
            "open_rings_skipped": open_skipped,
        },
    }
    return ground, timestamp


# --- freeway --------------------------------------------------------------

def _road(el: dict, origin) -> dict | None:
    nodes = _project_line(_latlons(el.get("geometry")), origin)
    if len(nodes) < 2:
        return None
    t = _tags(el)
    return {
        "id": el["id"],
        "ref": t.get("ref"),
        "name": t.get("name"),
        "oneway": t.get("oneway"),
        "nodes": nodes,
    }


def parse_freeway(response: dict, city: str, bbox: dict) -> tuple[dict, str]:
    """Overpass response -> (ground without `source`, osm timestamp).

    Raises ValueError with a plain message when there are no motorway ways or
    no boundary of the city.
    """
    elements = _sorted_elements(response)
    timestamp = response["osm3s"]["timestamp_osm_base"]
    origin = fp.centroid([(bbox["south"], bbox["west"]), (bbox["north"], bbox["east"])])

    motorways, ramps = [], []
    boundaries = []
    for el in elements:
        t = _tags(el)
        if el["type"] == "way" and t.get("highway") in ("motorway", "motorway_link"):
            road = _road(el, origin)
            if road:
                (motorways if t["highway"] == "motorway" else ramps).append(road)
        elif (
            el["type"] == "relation"
            and t.get("boundary") == "administrative"
            and t.get("admin_level") == "8"
            and t.get("name") == city
        ):
            boundaries.append(el)
    if not motorways:
        raise ValueError("no highway=motorway ways found in the box. No file written.")
    if not boundaries:
        lat, lon = box_centre(bbox)
        raise ValueError(
            f"no admin_level=8 boundary named {city!r} contains the box centre {lat},{lon}. "
            "No file written."
        )
    best = None
    for el in boundaries:
        rings_ll, bad = _polygon_rings(el, ("outer", ""))
        if bad or not rings_ll:
            continue
        rings = [r for r in (_project_ring(x, origin) for x in rings_ll) if r]
        area = sum(ring_area(r) for r in rings)
        if best is None or area > best[0]:
            best = (area, el, rings)
    if best is None:
        raise ValueError(
            f"the boundary of {city!r} does not close into rings; the data cannot be used as it is"
        )
    _, b_el, rings = best
    ow = [m["oneway"] for m in motorways]
    ground = {
        "v": GROUND_VERSION,
        "kind": "freeway",
        "origin": {"lat": origin[0], "lon": origin[1]},
        "bbox": dict(bbox),
        "motorways": motorways,
        "ramps": ramps,
        "city_boundary": rings,
        "city": {"name": _tags(b_el).get("name", city), "osm_id": f"relation/{b_el['id']}"},
        "counts": {
            "motorways": len(motorways),
            "ramps": len(ramps),
            "oneway_yes": ow.count("yes"),
            "oneway_minus_1": ow.count("-1"),
            "oneway_no": ow.count("no"),
            "oneway_missing": ow.count(None),
            "boundary_rings": len(rings),
        },
    }
    return ground, timestamp


# --- output ---------------------------------------------------------------

def summary_lines(ground: dict) -> list[str]:
    """The counts to print, one line each."""
    c = ground["counts"]
    if ground["kind"] == "park":
        p = ground["park"]
        return [
            f"park: {p['name'] or '(no name tag)'} ({p['osm_id']}), area {p['area_m2']} m2",
            f"paths {c['paths']}, buildings {c['buildings']}, water {c['water']}, "
            f"water lines {c['water_lines']}, playgrounds and pitches {c['play']}, "
            f"existing trees {c['trees']}",
            f"outlines left out because they did not close: {c['open_rings_skipped']}",
        ]
    return [
        f"freeway: {c['motorways']} motorway ways, {c['ramps']} ramps",
        f"motorway ways with oneway=yes {c['oneway_yes']}, oneway=-1 {c['oneway_minus_1']}, "
        f"oneway=no {c['oneway_no']}, no oneway tag {c['oneway_missing']}",
        f"city boundary: {c['boundary_rings']} rings ({ground['city']['name']}, "
        f"{ground['city']['osm_id']})",
    ]


def dumps(ground: dict) -> str:
    """The file text: sorted keys, compact, final newline."""
    return json.dumps(ground, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"


# --- arguments and run ----------------------------------------------------

def _positive_int(text: str) -> int:
    if not re.fullmatch(r"[0-9]+", text) or int(text) < 1:
        raise argparse.ArgumentTypeError(f"{text!r} is not a positive whole number")
    return int(text)


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="fetch_ground.py",
        description="Fetch the ground of a Rule_Map from OpenStreetMap (Overpass).",
    )
    sub = parser.add_subparsers(dest="cmd", required=True)
    park = sub.add_parser("park", help="one leisure=park, by OpenStreetMap way or relation id")
    which = park.add_mutually_exclusive_group(required=True)
    which.add_argument("--way", type=_positive_int, metavar="ID", help="OSM way id of a closed leisure=park way")
    which.add_argument(
        "--relation", type=_positive_int, metavar="ID", help="OSM relation id of a leisure=park multipolygon"
    )
    free = sub.add_parser("freeway", help="motorways, ramps and the city boundary in a box")
    free.add_argument("bbox", type=fp._parse_bbox, help="south,west,north,east")
    free.add_argument("--city", required=True, help="city name, for example Minneapolis")
    for p in (park, free):
        p.add_argument("--out", type=Path, required=True, help="output file")
        p.add_argument(
            "--endpoint",
            default=None,
            help="use only this Overpass endpoint URL (default: the fetch_place.py list)",
        )
    args = parser.parse_args(argv)
    if args.endpoint is not None and not re.match(r"^https?://\S+$", args.endpoint):
        parser.error("--endpoint must be an http(s) URL")
    return args


def run(
    argv: list[str],
    fetch=fp.fetch_overpass,
    today: datetime.date | None = None,
    sleep=time.sleep,
) -> int:
    """Whole script. Returns the exit code (0 ok, 1 failed). Argument errors exit with 2."""
    args = parse_args(argv)
    if args.cmd == "park":
        park_kind, park_id = ("way", args.way) if args.way else ("relation", args.relation)
        query = build_park_query(park_kind, park_id)
    else:
        query = build_freeway_query(args.bbox, args.city)
    try:
        endpoints = (args.endpoint,) if args.endpoint else fp.OVERPASS_ENDPOINTS
        response, endpoint_used = fp.fetch_with_retries(query, endpoints, fetch, sleep)
        if args.cmd == "park":
            ground, timestamp = parse_park(response, park_kind, park_id)
        else:
            ground, timestamp = parse_freeway(response, args.city, args.bbox)
    except (OSError, ValueError) as err:
        print(f"fetch_ground {args.cmd}: {err}", file=sys.stderr)
        return 1
    ground["source"] = {
        "attribution": fp.ATTRIBUTION,
        "licence": fp.LICENCE,
        "licence_url": fp.LICENCE_URL,
        "overpass_endpoint": endpoint_used,
        "query": query,
        "osm_data_timestamp": timestamp,
        "fetched_at": (today or datetime.datetime.now(datetime.timezone.utc).date()).isoformat(),
        "script": SCRIPT_PATH,
        "script_args": list(argv),
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(dumps(ground), encoding="utf-8", newline="\n")
    for line in summary_lines(ground):
        print(line)
    print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(run(sys.argv[1:]))
