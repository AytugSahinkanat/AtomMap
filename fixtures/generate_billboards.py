"""Generate fixtures/billboards.json from the freeway Ground_File.

Offline, standard library only. The same Ground_File gives the same bytes.
The committed JSON is the source of truth; this script documents how it was made.

    python fixtures/generate_billboards.py [--ground fixtures/ground_billboards.json]
                                           [--out fixtures/billboards.json] [--count-only]

`--count-only` prints the counts and writes nothing. Without it the file is
written and the counts are printed too.

The rule: Minnesota Statutes 173.16, subd. 4(b)(1). Two signs facing the same
traffic on the same side of the same highway can't be closer than 500 feet
(152.4 m). Two sites are joined when some Carriageway holds both and their
distance along it is under 152.4 m.

Input: the Ground_File of kind "freeway" (see scripts/fetch_ground.py). Every
coordinate is metres east (x) and north (y) of its `origin`.

The algorithm, step by step
---------------------------
1. Directed ways. Motorway ways are read in order of id (numbers by value, other
   text by text). `oneway` "yes", "true" or "1": the nodes as given. "-1" or
   "reverse": the nodes reversed. Anything else (no, missing): the way is left out
   and counted in `two_way_ways_left_out`. Repeated neighbouring nodes are
   dropped. Nodes are the same node when their [x, y] are equal (the ground has
   no node ids).
2. Road pieces. For each node, `ins` is the number of ways arriving at it (it
   is not the first node of that way) and `outs` the number leaving it (it is not
   the last). A node with ins > 1 or outs > 1 is a cut node: main carriageways
   split or merge there, or a way's own interior node is shared with another
   way. Every way is cut at its interior cut nodes. Where one piece ends at a
   non-cut node and another starts there (a plain continuation from one way to
   the next) they are joined into one piece when they carry the same refs, and
   stay apart when the refs differ. Pieces are numbered road001, road002, ...
   in order of their first way, then of their place along it.
3. Refs. `ref` is split at ';', each part trimmed and normalised: "I-94", "i 94"
   and "I  94" become "I 94"; "I 35W" stays. A piece with no ref belongs to no
   Carriageway: it is drawn and gets no sites (reported by the CLI).
4. Carriageways. For each ref (in text order) the pieces carrying it, joined
   piece to piece where one ends at the node the next starts. Each separate
   directed path is one Carriageway, id `<ref without spaces>-<n>` (I94-1,
   I94-2; the two directions are two paths). A piece of a concurrency
   (ref "I 35W;I 94") is on the Carriageway of each ref. A ref that is not one
   simple path (a piece with two successors or two predecessors on it, or a
   loop) STOPS the run with a plain message naming the ref and the place; the
   generator does not choose. The `along` of a site is the distance from the
   Carriageway's start to the site on the centreline, in metres.
5. Sites. On each piece, from 25 m after its start, every 50 m while the site is
   at least 25 m before its end, 10 m to the right of the centreline (the right
   normal of the direction of travel), `facing_deg` the direction of travel in
   compass degrees clockwise from north, rounded to 0.1. The site belongs to the
   piece once; its `along` map has one entry for every Carriageway that holds the
   piece, rounded to 0.1. Ramps (motorway_link) get no sites. A site outside
   the city boundary (inside no ring of `city_boundary`, even-odd rule per
   ring) is left out and counted in `outside_city`. Ids site001, site002, ... in
   order of piece, then of position.
6. Edges. For each Carriageway the sites on it are sorted by along; two are
   joined when the rounded alongs (tenths of a metre) differ by less than 152.4 m.
   The union over all Carriageways, each pair once as [id_a, id_b] with the
   lower id first, sorted. Sites with no Carriageway in common are never joined,
   however close they are in a straight line.

lat and lon come from the origin with the inverse of fetch_place.project (the
same earth radius and equirectangular rule), rounded to 7 decimals.

The output has sorted keys, compact separators, and a final newline.
"""

from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path

EARTH_RADIUS_M = 6371008.8  # as scripts/fetch_place.py

SCRIPT_PATH = "fixtures/generate_billboards.py"
RULE = "Minnesota Statutes 173.16, subd. 4(b)(1)"
LIMIT_M = 152.4
SPACING_M = 50
FIRST_M = 25
OFFSET_M = 10

_FORWARD = ("yes", "true", "1")
_REVERSED = ("-1", "reverse")


class GroundError(ValueError):
    """The Ground_File can't be turned into a map. The message is plain words."""


# --- projection -----------------------------------------------------------

def unproject(x: float, y: float, origin: dict) -> tuple[float, float]:
    """Inverse of fetch_place.project: metres around `origin` to (lat, lon)."""
    lat0, lon0 = origin["lat"], origin["lon"]
    lat = lat0 + math.degrees(y / EARTH_RADIUS_M)
    lon = lon0 + math.degrees(x / (EARTH_RADIUS_M * math.cos(math.radians(lat0))))
    return round(lat, 7), round(lon, 7)


# --- helpers ----------------------------------------------------------------

def _id_key(wid) -> tuple:
    s = str(wid)
    try:
        return (0, int(s), s)
    except ValueError:
        return (1, 0, s)


def normalise_ref(token: str) -> str:
    token = " ".join(token.split())
    m = re.fullmatch(r"([A-Za-z]+)[ \-]*(\d+[A-Za-z]*)", token)
    if m:
        return f"{m.group(1).upper()} {m.group(2).upper()}"
    return token.upper()


def split_refs(ref) -> tuple[str, ...]:
    if not ref:
        return ()
    out = {normalise_ref(t) for t in str(ref).split(";") if t.strip()}
    return tuple(sorted(out))


def _dedupe(nodes) -> list[tuple[float, float]]:
    out: list[tuple[float, float]] = []
    for p in nodes:
        t = (float(p[0]), float(p[1]))
        if not out or out[-1] != t:
            out.append(t)
    return out


def _in_ring(x: float, y: float, ring) -> bool:
    inside = False
    n = len(ring)
    for i in range(n):
        x1, y1 = ring[i]
        x2, y2 = ring[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            inside = not inside
    return inside


def _jnum(v: float) -> float:
    """A float for JSON: a whole number stays a whole number."""
    return int(v) if float(v).is_integer() else v


def _pt(p) -> list:
    return [_jnum(round(p[0], 1)), _jnum(round(p[1], 1))]


# --- steps 1 and 2: ways and road pieces ------------------------------------

def _directed_ways(ground: dict) -> tuple[list[dict], int]:
    ways, left_out = [], 0
    for w in sorted(ground.get("motorways", []), key=lambda w: _id_key(w.get("id"))):
        nodes = _dedupe(w.get("nodes") or [])
        if len(nodes) < 2:
            continue
        one = (w.get("oneway") or "").strip().lower()
        if one in _FORWARD:
            pass
        elif one in _REVERSED:
            nodes.reverse()
        else:
            left_out += 1
            continue
        ways.append({"id": w.get("id"), "nodes": nodes, "refs": split_refs(w.get("ref"))})
    return ways, left_out


def _road_pieces(ways: list[dict]) -> list[dict]:
    ins: dict = {}
    outs: dict = {}
    for w in ways:
        n = len(w["nodes"])
        for i, node in enumerate(w["nodes"]):
            if i > 0:
                ins[node] = ins.get(node, 0) + 1
            if i < n - 1:
                outs[node] = outs.get(node, 0) + 1

    def cut(node) -> bool:
        return ins.get(node, 0) > 1 or outs.get(node, 0) > 1

    raw = []
    for w in ways:
        nodes, start = w["nodes"], 0
        for i in range(1, len(nodes) - 1):
            if cut(nodes[i]):
                raw.append({"nodes": nodes[start:i + 1], "refs": w["refs"]})
                start = i
        raw.append({"nodes": nodes[start:], "refs": w["refs"]})

    by_start: dict = {}
    for k, p in enumerate(raw):
        by_start.setdefault(p["nodes"][0], []).append(k)
    nxt: dict[int, int] = {}
    has_pred: set[int] = set()
    for k, p in enumerate(raw):
        end = p["nodes"][-1]
        if ins.get(end, 0) == 1 and outs.get(end, 0) == 1:
            cand = [j for j in by_start.get(end, []) if j != k]
            if len(cand) == 1 and raw[cand[0]]["refs"] == p["refs"] and cand[0] not in has_pred:
                nxt[k] = cand[0]
                has_pred.add(cand[0])

    pieces, seen = [], set()
    order = [k for k in range(len(raw)) if k not in has_pred] + list(range(len(raw)))
    for head in order:
        if head in seen:
            continue
        nodes = list(raw[head]["nodes"])
        seen.add(head)
        k = head
        while k in nxt and nxt[k] not in seen:
            k = nxt[k]
            seen.add(k)
            nodes.extend(raw[k]["nodes"][1:])
        pieces.append({"first": head, "nodes": nodes, "refs": raw[head]["refs"]})
    pieces.sort(key=lambda p: p["first"])
    for n, p in enumerate(pieces, 1):
        p["id"] = f"road{n:03d}"
        cum = [0.0]
        for a, b in zip(p["nodes"], p["nodes"][1:]):
            cum.append(cum[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
        p["cum"] = cum
        p["length"] = cum[-1]
    return pieces


# --- step 4: carriageways ---------------------------------------------------

def _carriageways(pieces: list[dict]) -> list[dict]:
    result = []
    for ref in sorted({r for p in pieces for r in p["refs"]}):
        mine = [p for p in pieces if ref in p["refs"]]
        succ: dict[str, list[dict]] = {}
        pred: dict[str, list[dict]] = {}
        for p in mine:
            for q in mine:
                if p["nodes"][-1] == q["nodes"][0]:
                    succ.setdefault(p["id"], []).append(q)
                    pred.setdefault(q["id"], []).append(p)
        for p in mine:
            for table, word in ((succ, "leave"), (pred, "arrive")):
                if len(table.get(p["id"], [])) > 1:
                    x, y = p["nodes"][-1] if word == "leave" else p["nodes"][0]
                    raise GroundError(
                        f"The carriageway of {ref} branches at x={x}, y={y} "
                        f"(road pieces {p['id']} and "
                        f"{', '.join(q['id'] for q in table[p['id']])}): "
                        "it is not one simple path, and the generator does not choose."
                    )
        slug = re.sub(r"[^A-Za-z0-9]", "", ref)
        done, n = set(), 0
        for head in [p for p in mine if p["id"] not in pred]:
            path, cur = [head], head
            while cur["id"] in succ:
                cur = succ[cur["id"]][0]
                path.append(cur)
            n += 1
            done.update(p["id"] for p in path)
            result.append({"id": f"{slug}-{n}", "ref": ref, "path": path})
        left = [p["id"] for p in mine if p["id"] not in done]
        if left:
            raise GroundError(
                f"The carriageway of {ref} loops back on itself (road pieces "
                f"{', '.join(left)}): it is not one simple path."
            )
    return result


# --- steps 5 and 6: sites and edges -----------------------------------------

def _sites_on(piece: dict) -> list[dict]:
    out, s, end = [], float(FIRST_M), piece["length"] - FIRST_M
    cum, nodes = piece["cum"], piece["nodes"]
    seg = 0
    while s <= end + 1e-9:
        while seg < len(nodes) - 2 and cum[seg + 1] <= s:
            seg += 1
        (x1, y1), (x2, y2) = nodes[seg], nodes[seg + 1]
        seg_len = cum[seg + 1] - cum[seg]
        dx, dy = (x2 - x1) / seg_len, (y2 - y1) / seg_len
        t = s - cum[seg]
        cx, cy = x1 + dx * t, y1 + dy * t
        facing = round(math.degrees(math.atan2(dx, dy)) % 360.0, 1)
        if facing >= 360.0:
            facing = 0.0
        out.append({
            "s": s,
            "x": round(cx + dy * OFFSET_M, 1),
            "y": round(cy - dx * OFFSET_M, 1),
            "facing_deg": facing,
        })
        s += SPACING_M
    return out


def _build(ground: dict) -> tuple[dict, dict]:
    if ground.get("kind") != "freeway":
        raise GroundError('The Ground_File is not of kind "freeway".')
    rings = [r for r in ground.get("city_boundary", []) if len(r) >= 4]
    if not rings:
        raise GroundError("The Ground_File has no city boundary, so no site can be checked.")
    origin = ground["origin"]

    ways, two_way = _directed_ways(ground)
    pieces = _road_pieces(ways)
    cws = _carriageways(pieces)

    offsets: dict[str, dict[str, float]] = {}  # piece id -> {cw id: start offset}
    for cw in cws:
        pos = 0.0
        cw["length"] = sum(p["length"] for p in cw["path"])
        for p in cw["path"]:
            offsets.setdefault(p["id"], {})[cw["id"]] = pos
            pos += p["length"]

    sites, outside, no_ref = [], 0, 0
    for p in pieces:
        if p["id"] not in offsets:
            no_ref += 1
            continue
        for s in _sites_on(p):
            if not any(_in_ring(s["x"], s["y"], r) for r in rings):
                outside += 1
                continue
            along = {c: round(off + s["s"], 1) for c, off in offsets[p["id"]].items()}
            lat, lon = unproject(s["x"], s["y"], origin)
            sites.append({
                "id": None, "x": _jnum(s["x"]), "y": _jnum(s["y"]), "lat": lat, "lon": lon,
                "road": p["id"], "facing_deg": _jnum(s["facing_deg"]),
                "along": {c: _jnum(a) for c, a in sorted(along.items())},
            })
    width = max(3, len(str(len(sites))))
    for i, s in enumerate(sites):
        s["id"] = f"site{i + 1:0{width}d}"

    pairs = set()
    for cw in cws:
        on = sorted((round(s["along"][cw["id"]] * 10), i)
                    for i, s in enumerate(sites) if cw["id"] in s["along"])
        limit = round(LIMIT_M * 10)
        for a in range(len(on)):
            b = a + 1
            while b < len(on) and on[b][0] - on[a][0] < limit:
                pairs.add((min(on[a][1], on[b][1]), max(on[a][1], on[b][1])))
                b += 1
    edges = [[sites[a]["id"], sites[b]["id"]] for a, b in sorted(pairs)]

    fixture = {
        "name": "billboards",
        "mode": "place",
        "kind": "billboard_site",
        "r": LIMIT_M,
        "rule": RULE,
        "points": sites,
        "edges": edges,
        "carriageways": [
            {"id": cw["id"], "ref": cw["ref"], "roads": [p["id"] for p in cw["path"]],
             "length_m": _jnum(round(cw["length"], 1))}
            for cw in cws
        ],
        "layers": {
            "carriageways": [[_pt(n) for n in p["nodes"]] for p in pieces],
            "ramps": [[_pt(n) for n in r["nodes"]] for r in
                      sorted(ground.get("ramps", []), key=lambda r: _id_key(r.get("id")))],
            "city_boundary": [[_pt(n) for n in r] for r in ground.get("city_boundary", [])],
        },
        "generator": {"script": SCRIPT_PATH, "spacing_m": SPACING_M, "first_m": FIRST_M,
                      "offset_m": OFFSET_M, "limit_m": LIMIT_M},
        "counts": {"sites": len(sites), "edges": len(edges), "carriageways": len(cws),
                   "outside_city": outside, "two_way_ways_left_out": two_way},
        "origin": ground["origin"],
        "bbox": ground["bbox"],
        "source": ground["source"],
    }
    notes = {"pieces": len(pieces), "pieces_without_ref": no_ref}
    return fixture, notes


def generate(ground: dict) -> dict:
    """The BillboardsFixture for a freeway Ground_File (a pure function)."""
    return _build(ground)[0]


def dumps(fixture: dict) -> str:
    return json.dumps(fixture, sort_keys=True, separators=(",", ":"), ensure_ascii=False) + "\n"


# --- command line ------------------------------------------------------------

def main(argv=None) -> int:
    here = Path(__file__).resolve().parent
    ap = argparse.ArgumentParser(description="Make fixtures/billboards.json from its Ground_File.")
    ap.add_argument("--ground", type=Path, default=here / "ground_billboards.json")
    ap.add_argument("--out", type=Path, default=here / "billboards.json")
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
    if not isinstance(ground, dict):
        print(f"The Ground_File {args.ground} is not a JSON object.", file=sys.stderr)
        return 1
    try:
        fixture, notes = _build(ground)
    except GroundError as e:
        print(str(e), file=sys.stderr)
        return 1
    for k, v in fixture["counts"].items():
        print(f"{k}: {v}")
    if notes["pieces_without_ref"]:
        print(f"road pieces with no ref (no sites): {notes['pieces_without_ref']}")
    if not args.count_only:
        args.out.write_text(dumps(fixture), encoding="utf-8", newline="\n")
        print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
