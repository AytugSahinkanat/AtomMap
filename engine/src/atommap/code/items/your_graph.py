# Your own graph: put points anywhere, choose the distance r, and let the AtomMap engine run its
# four plans on it, the same as on the maps.
import json
from atommap import api

points = [(0, 0), (30, 0), (45, 26), (30, 52), (0, 52), (-15, 26)]   # metres: six points on a ring
r = 40                                                               # closer than 40 m: a line

request = {
    "mode": "place",
    "seed": 1,
    "graph": {"r": r},
    "points": [{"id": f"p{i}", "x": x, "y": y} for i, (x, y) in enumerate(points)],
}
reply = json.loads(api.run(json.dumps(request)))
for name, plan in reply["result"]["competitors"].items():
    picks = plan["rounds"][0]["picks"]
    share = plan["stats"]["quantum_share"]
    print(f"{name}: picked {len(picks)}, {picks}, quantum share {share:.0%}")

show_atoms([(x * 1e-6 / 10, y * 1e-6 / 10) for x, y in points])   # 10 m on the map = 1 µm here
