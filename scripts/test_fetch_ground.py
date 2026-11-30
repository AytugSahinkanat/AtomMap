"""Offline tests for scripts/fetch_ground.py: hand-made Overpass-style responses and an
injected fetch. No network. Run from the repository root:
    engine/.venv/Scripts/python -m pytest scripts/test_fetch_ground.py -q      (Windows)
    engine/.venv/bin/python -m pytest scripts/test_fetch_ground.py -q          (macOS, Linux)
"""
from __future__ import annotations
import datetime
import json
import sys
from pathlib import Path
import pytest
SCRIPTS = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPTS))
import fetch_ground as fg  # noqa: E402
import fetch_place as fp  # noqa: E402
DAY = datetime.date(2026, 11, 30)
TIMESTAMP = "2026-11-30T00:00:00Z"
S, W, N, E = 40.990, 29.030, 40.992, 29.032  # the park square, degrees
HS, HW, HN, HE = 40.9908, 29.0308, 40.9912, 29.0312  # the hole
def g(lat: float, lon: float) -> dict:
    return {"lat": lat, "lon": lon}
def response(elements: list[dict]) -> dict:
    return {"osm3s": {"timestamp_osm_base": TIMESTAMP}, "elements": elements}
def square(s, w, n, e) -> list[dict]:
    return [g(s, w), g(s, e), g(n, e), g(n, w), g(s, w)]
def park_response(reverse: bool = False) -> dict:
    # The outer ring comes as two ways that must be joined; the hole is one closed way.
    south_half = [g(S, W), g(S, E), g(N, E)]
    north_half = [g(N, E), g(N, W), g(S, W)]
    park = {
        "type": "relation", "id": 123,
        "tags": {"leisure": "park", "name": "Test Park", "type": "multipolygon"},
        "members": [
            {"type": "way", "ref": 11, "role": "outer", "geometry": south_half},
            {"type": "way", "ref": 12, "role": "outer", "geometry": north_half},
            {"type": "way", "ref": 13, "role": "inner", "geometry": square(HS, HW, HN, HE)},
        ],
    }
    path = {  # crosses the park west to east through the middle, starts and ends outside
        "type": "way", "id": 200, "tags": {"highway": "footway"},
        "geometry": [g(40.9910, 29.029), g(40.9910, 29.033)],
    }
    motorway = {"type": "way", "id": 201, "tags": {"highway": "motorway"},
                "geometry": [g(40.9910, 29.029), g(40.9910, 29.033)]}
    building = {"type": "way", "id": 300, "tags": {"building": "yes"},
                "geometry": square(40.9914, 29.0314, 40.9916, 29.0316)}
    far_building = {"type": "way", "id": 301, "tags": {"building": "yes"},
                    "geometry": square(41.0, 29.05, 41.0002, 29.0502)}
    pond = {"type": "way", "id": 400, "tags": {"natural": "water"},
            "geometry": square(40.9902, 29.0302, 40.9904, 29.0304)}
    stream = {"type": "way", "id": 401, "tags": {"waterway": "stream"},
              "geometry": [g(40.9916, 29.0302), g(40.9916, 29.0318)]}
    pitch = {"type": "way", "id": 500, "tags": {"leisure": "pitch"},
             "geometry": square(40.9916, 29.0302, 40.9918, 29.0304)}
    trees = [
        {"type": "node", "id": 1, "lat": 40.9915, "lon": 29.0305, "tags": {"natural": "tree"}},
        {"type": "node", "id": 2, "lat": 40.9910, "lon": 29.0310, "tags": {"natural": "tree"}},  # in the hole
        {"type": "node", "id": 3, "lat": 40.9950, "lon": 29.0310, "tags": {"natural": "tree"}},  # outside
    ]
    els = [park, path, motorway, building, far_building, pond, stream, pitch] + trees
    return response(list(reversed(els)) if reverse else els)
PARK_ARGS = ["park", "--relation", "123"]
def run_park(tmp_path: Path, resp: dict, extra: list[str] | None = None, calls: list | None = None,
             argv: list[str] | None = None):
    out = tmp_path / "ground.json"
    out.unlink(missing_ok=True)
    def fetch(query, endpoint):
        if calls is not None:
            calls.append((query, endpoint))
        return resp
    argv = (argv or PARK_ARGS) + ["--out", str(out)] + (extra or [])
    code = fg.run(argv, fetch=fetch, today=DAY, sleep=lambda s: None)
    return code, out
def test_park_ring_assembly_with_a_hole_and_layers(tmp_path):
    code, out = run_park(tmp_path, park_response())
    assert code == 0
    ground = json.loads(out.read_text(encoding="utf-8"))
    assert ground["kind"] == "park" and ground["v"] == 1
    assert ground["park"]["osm_id"] == "relation/123" and ground["park"]["name"] == "Test Park"
    assert len(ground["outline"]) == 1 and len(ground["holes"]) == 1
    ring = ground["outline"][0]
    assert ring[0] == ring[-1] and len(ring) == 5  # two ways joined into one closed ring
    hole_area = fg.ring_area(ground["holes"][0])
    outer_area = fg.ring_area(ring)
    assert ground["park"]["area_m2"] == pytest.approx(outer_area - hole_area, abs=0.2)
    # the path is cut where the hole is, so two lines; the motorway is not a path
    assert len(ground["paths"]) == 2
    xs = [p[0] for line in ground["paths"] for p in line]
    assert min(xs) >= min(p[0] for p in ring) - 0.2 and max(xs) <= max(p[0] for p in ring) + 0.2
    assert ground["counts"] == {
        "paths": 2, "buildings": 1, "water": 1, "water_lines": 1, "play": 1,
        "trees": 1, "open_rings_skipped": 0,
    }
    assert ground["source"]["osm_data_timestamp"] == TIMESTAMP
    assert ground["source"]["attribution"] == "© OpenStreetMap contributors"
    assert ground["source"]["licence"] == "ODbL 1.0"
def way_park_response(tags=None, closed=True, name="Way Park") -> dict:
    ring = square(S, W, N, E)
    if not closed:
        ring = ring[:-1]
    t = {"leisure": "park"} if tags is None else tags
    if name:
        t = {**t, "name": name}
    tree = {"type": "node", "id": 1, "lat": 40.991, "lon": 29.031, "tags": {"natural": "tree"}}
    return response([{"type": "way", "id": 42, "tags": t, "geometry": ring}, tree])


def test_park_by_way(tmp_path):
    code, out = run_park(tmp_path, way_park_response(), argv=["park", "--way", "42"])
    ground = json.loads(out.read_text(encoding="utf-8"))
    assert code == 0 and ground["park"]["osm_id"] == "way/42" and ground["park"]["name"] == "Way Park"
    assert ground["holes"] == [] and len(ground["outline"]) == 1 and ground["counts"]["trees"] == 1


def test_park_without_name_tag_has_empty_name_and_says_so(tmp_path, capsys):
    code, out = run_park(tmp_path, way_park_response(name=""), argv=["park", "--way", "42"])
    assert code == 0 and json.loads(out.read_text(encoding="utf-8"))["park"]["name"] == ""
    assert "(no name tag)" in capsys.readouterr().out


def test_park_errors_write_no_file(tmp_path, capsys):
    rel = park_response()
    rel_wrong_type = json.loads(json.dumps(rel))
    rel_wrong_type["elements"][0]["tags"]["type"] = "site"
    cases = [
        (["park", "--way", "42"], way_park_response(tags={"leisure": "garden"}), "not tagged leisure=park"),
        (["park", "--way", "42"], way_park_response(closed=False), "not a closed way"),
        (["park", "--way", "43"], way_park_response(), "no way 43 found"),
        (["park", "--relation", "9"], park_response(), "no relation 9 found"),
        (["park", "--relation", "123"], rel_wrong_type, "not a type=multipolygon"),
    ]
    for argv, resp, text in cases:
        code, out = run_park(tmp_path, resp, argv=argv)
        assert code == 1 and not out.exists()
        assert text in capsys.readouterr().err


def test_park_arguments_are_one_positive_id(tmp_path):
    out = str(tmp_path / "x.json")
    for argv in (
        ["park", "--out", out],
        ["park", "--way", "1", "--relation", "2", "--out", out],
        ["park", "--way", "0", "--out", out],
        ["park", "--way", "-5", "--out", out],
        ["park", "--way", "abc", "--out", out],
        ["park", "Some Park", "--out", out],
    ):
        with pytest.raises(SystemExit) as exc:
            fg.parse_args(argv)
        assert exc.value.code == 2
    assert fg.parse_args(["park", "--way", "7", "--out", out]).way == 7
def test_projection_is_fetch_places(tmp_path):
    code, out = run_park(tmp_path, park_response())
    ground = json.loads(out.read_text(encoding="utf-8"))
    origin = (ground["origin"]["lat"], ground["origin"]["lon"])
    assert origin == fp.centroid([(S, W), (S, E), (N, E), (N, W)])
    assert ground["outline"][0][0] == list(fp.project(S, W, origin))
    ground2, _ = fg.parse_park(park_response(), "relation", 123)
    assert ground2["trees"] == [list(fp.project(40.9915, 29.0305, origin))]
def test_file_is_byte_stable_and_sorted(tmp_path):
    _, out1 = run_park(tmp_path, park_response())
    first = out1.read_bytes()
    _, out2 = run_park(tmp_path, park_response(reverse=True))  # same data, other order, same path
    assert out2.read_bytes() == first
    text = first.decode("utf-8")
    assert text.endswith("\n") and not text.endswith("\n\n")
    obj = json.loads(text)
    assert text == json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"
def test_endpoint_order_and_user_agent_are_fetch_places(tmp_path):
    calls: list = []
    def failing(query, endpoint):
        calls.append(endpoint)
        raise OSError("down")
    out = tmp_path / "x.json"
    code = fg.run(PARK_ARGS + ["--out", str(out)], fetch=failing, today=DAY, sleep=lambda s: None)
    assert code == 1 and not out.exists()
    assert calls == list(fp.OVERPASS_ENDPOINTS) * fp.RETRY_ROUNDS
    assert calls[0].startswith("https://lz4.overpass-api.de")
    assert not any("overpass.openstreetmap.fr" in c for c in calls)
    assert fg.fp.fetch_overpass is fp.fetch_overpass  # the same download, so the same user agent
    assert fg.run.__defaults__[0] is fp.fetch_overpass
    # --endpoint forces one
    calls.clear()
    fg.run(PARK_ARGS + ["--out", str(out), "--endpoint", "https://example.org/api"],
           fetch=failing, today=DAY, sleep=lambda s: None)
    assert set(calls) == {"https://example.org/api"}
def test_no_park_found_writes_no_file(tmp_path, capsys):
    code, out = run_park(tmp_path, response([]))
    assert code == 1 and not out.exists()
    assert "no relation 123 found" in capsys.readouterr().err
def test_park_query_has_the_pieces(tmp_path):
    q = fg.build_park_query("relation", 123)
    assert 'relation(123)["leisure"="park"]->.parks;' in q and "Kadikoy" not in q
    assert fg.build_park_query("way", 42).count('way(42)["leisure"="park"]') == 1
    assert '"natural"="tree"' in q and '"highway"!="motorway"' in q and "coastline" in q
    code, out = run_park(tmp_path, park_response())
    assert json.loads(out.read_text(encoding="utf-8"))["source"]["query"] == q
def freeway_response() -> dict:
    lat0, lon0 = 44.96, -93.26
    def way(i, tags, coords):
        return {"type": "way", "id": i, "tags": tags, "geometry": [g(a, b) for a, b in coords]}
    ways = [
        way(10, {"highway": "motorway", "oneway": "yes", "ref": "I 35W;I 94", "name": "Freeway"},
            [(lat0, lon0), (lat0, lon0 + 0.002)]),
        way(11, {"highway": "motorway", "oneway": "-1", "ref": "I 94"},
            [(lat0 + 0.0003, lon0), (lat0 + 0.0003, lon0 + 0.002)]),
        way(12, {"highway": "motorway", "oneway": "no"}, [(lat0 + 0.0006, lon0), (lat0 + 0.0006, lon0 + 0.002)]),
        way(13, {"highway": "motorway"}, [(lat0 + 0.0009, lon0), (lat0 + 0.0009, lon0 + 0.002)]),
        way(20, {"highway": "motorway_link", "oneway": "yes"}, [(lat0, lon0), (lat0 - 0.001, lon0)]),
    ]
    b0, b1 = 44.95, 44.97
    c0, c1 = -93.28, -93.24
    boundary = {
        "type": "relation", "id": 900,
        "tags": {"boundary": "administrative", "admin_level": "8", "name": "Minneapolis"},
        "members": [
            {"type": "way", "ref": 1, "role": "outer", "geometry": [g(b0, c0), g(b0, c1), g(b1, c1)]},
            {"type": "way", "ref": 2, "role": "outer", "geometry": [g(b1, c1), g(b1, c0), g(b0, c0)]},
        ],
    }
    return response(ways + [boundary])
FREE_ARGS = ["freeway", "44.955,-93.285,44.972,-93.240", "--city", "Minneapolis"]
def test_freeway_keeps_oneway_and_ref_as_written(tmp_path, capsys):
    out = tmp_path / "f.json"
    code = fg.run(FREE_ARGS + ["--out", str(out)], fetch=lambda q, e: freeway_response(),
                  today=DAY, sleep=lambda s: None)
    assert code == 0
    ground = json.loads(out.read_text(encoding="utf-8"))
    by_id = {m["id"]: m for m in ground["motorways"]}
    assert by_id[10]["oneway"] == "yes" and by_id[10]["ref"] == "I 35W;I 94"
    assert by_id[11]["oneway"] == "-1"  # kept, not reversed
    assert by_id[11]["nodes"][0][0] < by_id[11]["nodes"][1][0]  # still in data order
    assert by_id[12]["oneway"] == "no" and by_id[13]["oneway"] is None
    assert [r["id"] for r in ground["ramps"]] == [20]
    assert ground["counts"] == {
        "motorways": 4, "ramps": 1, "oneway_yes": 1, "oneway_minus_1": 1,
        "oneway_no": 1, "oneway_missing": 1, "boundary_rings": 1,
    }
    assert len(ground["city_boundary"]) == 1 and ground["city_boundary"][0][0] == ground["city_boundary"][0][-1]
    origin = fp.centroid([(44.955, -93.285), (44.972, -93.240)])
    assert (ground["origin"]["lat"], ground["origin"]["lon"]) == origin
    printed = capsys.readouterr().out
    assert "4 motorway ways, 1 ramps" in printed and "oneway=-1 1" in printed
def test_freeway_errors_in_plain_words(tmp_path, capsys):
    resp = freeway_response()
    no_motorway = response([e for e in resp["elements"] if e["tags"].get("highway") != "motorway"])
    no_boundary = response([e for e in resp["elements"] if e["type"] == "way"])
    for bad, text in ((no_motorway, "no highway=motorway"), (no_boundary, "no admin_level=8 boundary")):
        out = tmp_path / "bad.json"
        code = fg.run(FREE_ARGS + ["--out", str(out)], fetch=lambda q, e, b=bad: b,
                      today=DAY, sleep=lambda s: None)
        assert code == 1 and not out.exists()
        assert text in capsys.readouterr().err

BOX = {"south": 44.955, "west": -93.285, "north": 44.972, "east": -93.240}
def test_freeway_query_finds_the_boundary_from_the_box_centre():
    q = fg.build_freeway_query(BOX, "Minneapolis")
    assert fg.box_centre(BOX) == (44.9635, -93.2625)
    assert "is_in(44.9635,-93.2625)->.inside;" in q
    assert 'rel(pivot.inside)["boundary"="administrative"]["admin_level"="8"]["name"~"^Minneapolis$"];' in q
    assert not any(line.strip().startswith("relation[") for line in q.splitlines())
    assert 'way["highway"="motorway"](44.955,-93.285,44.972,-93.24);' in q
    assert 'way["highway"="motorway_link"](44.955,-93.285,44.972,-93.24);' in q
    assert q.endswith(");\nout geom;\n")
    # the centre is computed from the box, with no float noise
    other = {"south": 0.1, "west": 0.2, "north": 0.3, "east": 0.7}
    assert "is_in(0.2,0.45)->.inside;" in fg.build_freeway_query(other, "X")
    # a name with regex characters is taken literally
    assert '"name"~"^St\\\\. Paul \\\\(old\\\\)$"' in fg.build_freeway_query(BOX, "St. Paul (old)")
def test_freeway_stores_the_new_query_and_parses_a_pivot_response(tmp_path):
    # rel(pivot.inside) + out geom: a relation whose outer ways carry geometry, plus
    # non-way members (node, relation) that must be ignored; the box lies inside the ring.
    resp = freeway_response()
    boundary = resp["elements"][-1]
    boundary["members"] += [
        {"type": "node", "ref": 5, "role": "admin_centre", "lat": 44.96, "lon": -93.26},
        {"type": "relation", "ref": 6, "role": "subarea"},
    ]
    out = tmp_path / "f.json"
    code = fg.run(FREE_ARGS + ["--out", str(out)], fetch=lambda q, e: resp, today=DAY, sleep=lambda s: None)
    ground = json.loads(out.read_text(encoding="utf-8"))
    assert code == 0 and ground["city"] == {"name": "Minneapolis", "osm_id": "relation/900"}
    assert ground["source"]["query"] == fg.build_freeway_query(BOX, "Minneapolis")
    assert "rel(pivot.inside)" in ground["source"]["query"]
    assert ground["counts"]["boundary_rings"] == 1
def test_freeway_missing_boundary_names_the_centre(tmp_path, capsys):
    resp = response([e for e in freeway_response()["elements"] if e["type"] == "way"])
    out = tmp_path / "f.json"
    code = fg.run(FREE_ARGS + ["--out", str(out)], fetch=lambda q, e: resp, today=DAY, sleep=lambda s: None)
    assert code == 1 and not out.exists()
    assert "no admin_level=8 boundary named 'Minneapolis' contains the box centre 44.9635,-93.2625" in capsys.readouterr().err
