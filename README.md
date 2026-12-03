# AtomMap

**Pick as many points as you can on a real map, and watch simulated atoms help with the hard part.**

AtomMap asks one question on every map: how many points can you pick when no two that are too close may both be picked? You can try it by hand, then watch simulated Rydberg atoms help with the tangled parts while simple rules do the rest. Four methods run on the same map, side by side, and every result is explained with the numbers of that run. Everything runs in your browser tab.

**Live app:** https://aytugsahinkanat.github.io/AtomMap/
**What we measured:** https://aytugsahinkanat.github.io/AtomMap/#/results

All results are a simulation (Amazon Braket's local simulator for neutral-atom analog Hamiltonian simulation, running in Pyodide). No quantum hardware is used.

## Try it

The first page is the idea and a way in. "Start with a map" opens the Maps page (`#/maps`), and "How it works" has its own page (`#/how`). Pick a map on the Maps page. Each card shows a preview and its distance setting.

| Map | Points | Too close means |
|---|---|---|
| Wifi hall | 70 access points | closer than 20 m (walls on: still hearing each other through the walls). Three rounds, one per 2.4 GHz channel (1, 6, 11); the rest use 5 GHz only |
| Kadıköy cafés | 323 real cafés from OpenStreetMap | within a 150 m walk on the streets (or in a straight line) |
| San Francisco bus stops (Mission) | 57 stops | within a 244 m walk (800 ft) |
| New York bike-share stations (Greenwich Village) | 56 stations | within a 305 m walk (1,000 ft) |
| Your map | up to 100 points you draw, paste or upload (CSV or GeoJSON) | closer than the r you choose |
| Today's map | 30 to 40 points, a new map every day, the same for everyone | closer than 10 m |
| Park trees (Loring Park, Minneapolis), route `#/map/park-trees` | 241 planting spots | closer than 10 m in a straight line |
| Billboards (Minneapolis freeways), route `#/map/billboards` | 304 billboard sites | closer than 500 feet (152.4 m) along the road |

On the two US maps the safe rules made every pick in our runs before the atoms got a turn, and the app says so: the stops and stations line up along the streets, and the rules solve such chains on their own. The hall and Kadıköy are where the atoms get work.

A visit goes through four steps:

1. **Choose a map.**
2. **Read the map.** A dot is a place you could pick, a line joins two that are too close. While the simulator loads you can **try it by hand**: click points to pick them, and the app counts your picks and shows clashes in red. On Today's map your highest count and your streak stay in this browser.
3. **Run.** The atoms appear for each group the simulator works on. You see the real shots replayed (an atom lights up when a shot kept it) and a bar chart of how often each atom was kept. Change the replay rate or skip to the end. With reduced motion on in your system there is no replay and no steps: the results come when the run is done.
4. **Results.**
   - **The answer** in plain words, for example "Answer: you can pick 74 of these 323 cafés, with no two within a 150 m walk", with the plans that found it and the others' counts. "Show them on the map" draws that plan, "Show the list" names the points. This is the most found in that run. It is not proven to be the most possible.
   - **Scoreboard.** Four plans for the same map: atoms alone, atoms + rules (hybrid), annealing + rules and coin flip + rules, each with its quantum share (the percent of picks that came from the atoms). Click a card title to see that plan on the map.
   - **Explanation.** It walks through the run step by step, using only that run's numbers. Click any point to see why it was or wasn't picked.
   - **Run numbers.** Each run has a number, for example "Run #4821". "Repeat this run" gives the same result, "Run again" tries a new number. One run proves nothing.
   - **Export** the plan on the map as CSV or GeoJSON.

**The lab** ("Open the lab" on the results): change the run number, r, the shots per group and the share of top points the next atom pick is drawn from, then run again. Five short experiments set the controls for you, a history table keeps your lab runs, and "Copy request" gives you the exact request the engine got. The Lab link in the top bar opens the lab of the map you are looking at, also before a run. From any other page it first asks "Choose a map for the lab". Every lab result is labelled as the app shows it, for example "Lab settings: shots 100, top group 40%. Not the measured defaults." (with the numbers of that run).

## How it works

The method is qReduMIS (Schuetz et al., Phys. Rev. Research 8, 033296 (2026), doi:10.1103/nh3b-1wv5), applied to the maximum independent set problem. This is our own implementation.

1. A simple rule picks points that are always safe to pick.
2. The rest is cut into groups of at most 10 points.
3. Each group is laid out as atoms and simulated 100 times. Two atoms that are close can't both be excited (the Rydberg blockade), which is the map's own rule.
4. Points that light up often fit their group well. One of the top 40% is picked, the rules continue, and the loop repeats.

## Honest by design

These rules live in [`.kiro/steering/honesty.md`](.kiro/steering/honesty.md) and apply to the app, the docs and the explanation:

- No speed claims. The classical results are always shown next to the quantum-assisted one.
- Every result is labelled as a simulation.
- The simulation is ideal: no noise, no atoms that drop out, no readout errors. Real devices have all three, so their shots are messier.
- The quantum share is always shown, including 0% ("the rules finished before the atoms got a turn").
- The explanation only uses numbers from the run. The answer says "This is the most found in this run. It is not proven to be the most possible."
- Measurements follow a protocol fixed before the first run, and every run is published.

## What we measured

30 runs in the browser build: 3 maps × seeds 1 to 10, with the protocol fixed in advance. All 30 runs finished and passed the checks. The full table is on the [results page](https://aytugsahinkanat.github.io/AtomMap/#/results) and in [`web/public/results.json`](web/public/results.json). The measured protocol covers the wifi hall, the sparse wifi hall and Kadıköy only.

| Map | Quantum share of the hybrid | Hybrid compared with annealing + rules |
|---|---|---|
| Wifi hall | 8.6% to 20.6% (median about 15%) | more in 1 of 10 seeds, the same in 4, fewer in 5 |
| Wifi hall, sparse control | 3.8% to 6.1% | more in 4, the same in 2, fewer in 4 |
| Kadıköy, Istanbul | 4.0% to 9.7% | more in 1, the same in 4, fewer in 5 |

Atoms + rules picked more points than atoms alone in all 30 runs. A desktop Python run of the same 30 requests matched the browser in 17 of 30 runs. In the others, the hybrid's numbers differed slightly because of floating-point details in the simulation and in the atom layout.

The two US maps and Today's map have their own check, [`web/src/data/map-checks.json`](web/src/data/map-checks.json): every run with all four plans, timed in the built site. A US map is shown only when seeds 1 to 3 each finished within 60 seconds on the same version of its data.

## Rule maps: park trees and billboards

Two more maps use a spacing rule. Billboards use a state law (Minnesota). Park trees use a distance we chose, 10 m, inside two published street tree guidelines (see "Why 10 m" below). They are on the Maps page like the other maps (see [`.kiro/specs/rule-maps`](.kiro/specs/rule-maps)). In both, the real place comes from OpenStreetMap and the candidate points are placed by a script, and the map card says which is which.

### Park trees (Loring Park, Minneapolis)

**The rule.** Two trees closer than 10 m can't both be planted. The distance is a straight line, the same in every direction.

**Why 10 m.** 10 m is our choice. It falls inside the range of two published street tree guidelines, which we read in the documents themselves:
- City of Los Angeles, Bureau of Street Services, Urban Forestry Division, [Tree Spacing Guidelines](https://streets.lacity.gov/sites/default/files/2026-05/UFD-Tree-Spacing-Guidelines-05012026.pdf) (revision of 1 May 2026). For street trees, the recommended distance depends on the species and runs from 25 to 40 feet (7.6 to 12.2 m). 10 m is about 33 feet.
- South Australian Department for Infrastructure and Transport, [Street Tree Species Suitable for Adelaide Streetscapes](https://dit.sa.gov.au/__data/assets/pdf_file/0015/1412052/OI19.8-Street-tree-species-list.pdf) (OI19.8, version 1, issued 20 September 2024). For Adelaide streetscapes, the spacing is 8 to 15 m for large trees, by species.

Both are about street trees, not parks, and neither says 10 m. Other cities publish their own spacing. Vancouver's guideline could not be read, so it is not cited.

**What is real.** The park's outline, its paths, buildings, water, playgrounds and pitches, and the 570 trees already standing in it, all from OpenStreetMap, as of 30 November 2026.

**What a script places.** The 241 candidate spots. `fixtures/generate_park_trees.py` lays a grid 7 m apart, with seed 1 for its offset. It moves each grid point by up to 1.5 m, drawn from the seed, and keeps a spot only if it is inside the park, at least 2 m from every path, building, water area, playground and pitch, and at least 10 m from every existing tree. Existing trees count as planted, so no spot is within 10 m of one. The same ground file and seed give the same file, byte for byte. The map has 241 spots and 283 pairs closer than 10 m.

**What is not modelled.** Soil, utilities, tree species and sight lines. The data can't show where the lawns are, so the spots are "away from paths, buildings, water, playgrounds and pitches", not "on lawns". The existing trees are drawn faintly and are never picked or counted.

**How the park was chosen.** Before any run, by a count rule: the 12 named parks in the billboard box, largest first, and the first one with 150 to 300 spots. Loring Park was the first of the 12, with 241. The list, the counts and two other parks counted in the same sitting are in the [design notes](.kiro/specs/rule-maps/design.md) ("Park choice" and "Notes from task 2").

**Make it again** (the first command needs the network and Overpass; the second runs offline):

```bash
python scripts/fetch_ground.py park --way 42819182 --out fixtures/ground_park_trees.json
python fixtures/generate_park_trees.py
```

### Billboards (Minneapolis freeways)

**The rule.** Minnesota Statutes 173.16, subd. 4(b)(1), as read on [revisor.mn.gov](https://www.revisor.mn.gov/statutes/cite/173.16) on 30 November 2026: no sign closer than 500 feet (152.4 m) to another on the same side of the same highway, facing traffic in the same direction. Two sites are joined only when they are on the same carriageway, with less than 152.4 m between them along it. A site on the other direction of a freeway is never joined, even when it is close in a straight line. Subdivision 4(b) word for word:

> (b) No advertising device shall be erected closer to any other such advertising device on the same side of the same highway facing traffic proceeding in the same direction than (1) 500 feet on any interstate highway or freeway in a zoned or unzoned commercial or industrial area within or outside an incorporated city, (2) 300 feet on a primary highway in a zoned commercial or industrial area outside an incorporated city, (3) 400 feet on a primary highway in an unzoned commercial or industrial area outside an incorporated city, (4) 100 feet on a primary highway inside an incorporated city; provided, however, that this provision shall not prevent the erection of double-faced, back-to-back, or V-type advertising devices with a maximum of two signs per facing; provided further, however, that such spacing requirements shall not apply as between any off-premise advertising device permitted under the provisions of Laws 1971, chapter 883.

The map uses clause (1).

**What is real.** The freeways I-94, I-35W, MN 55 and MN 65 and their ramps, and the Minneapolis boundary, from OpenStreetMap as of 30 November 2026, in the box 44.957,-93.280,44.970,-93.244 (south, west, north, east).

**What a script places.** The 304 sites. `fixtures/generate_billboards.py` puts one every 50 m along the right-hand side of each one-way carriageway, 10 m to the right of its centreline, facing the traffic on it. Ramps carry no sites, and a site outside the city boundary is left out. The 304 sites have 852 pairs. The 10 m offset only changes the drawing, because the pairs are measured along the carriageway.

**What is not modelled.**
- Zoning. Every site is treated as commercial or industrial land.
- Subd. 4(c), signs hidden from each other by buildings. Sight lines are not modelled.
- Back-to-back and V-type pairs, which the law allows. A site is one sign facing one way.
- Local rules. Inside cities, subd. 5 lets the local sign rules replace the state spacing. Minneapolis has its own, and this map follows only the state rule.

The rule of subd. 4(d), 500 feet from an interchange, is for interstate highways outside incorporated cities. The whole stretch is inside Minneapolis, so it does not apply.

**Make it again:**

```bash
python scripts/fetch_ground.py freeway 44.957,-93.280,44.970,-93.244 --city Minneapolis --out fixtures/ground_billboards.json
python fixtures/generate_billboards.py
```

**The box.** It was fixed before any run: start from 44.955,-93.285,44.972,-93.240, and if that gives more than 323 sites (Kadıköy's size), shrink all four sides toward the centre in steps of 5% and take the first box with 150 to 323 sites. The start gave 390 sites and the 80% box gave 304; every step is in the [design notes](.kiro/specs/rule-maps/design.md).

### What we measured on the rule maps

All numbers are a simulation in the browser, not real hardware. These are 20 runs, 10 per map, written next to the first 30 in [`web/public/results.json`](web/public/results.json) (the `added` block), made on 30 November 2026 on commit `0b9d76f` (with local changes), Chromium 159.0.8154.6 and Pyodide 0.27.7. The protocol was fixed before any run: the built site, seeds 1 to 10 for each map, the measured defaults, all four plans. Every run is written and none was repeated. These runs come after the first 30 and do not change them. The 20 runs were made on 30 Nov 2026 (the block's date; the file was written at 00:09 on 1 Dec, Turkey time) from the working tree on top of commit 0b9d76f, before the rule-map code was committed; the release commit holds that same code.

| Plan | Park trees (241 spots) | Billboards (304 sites) |
|---|---|---|
| Atoms alone | 117 in 9 runs, 118 in 1 | 59 in 1 run, 60 in 2, 61 in 3, 62 in 3, 63 in 1 |
| Atoms + rules (hybrid) | 125 in all 10 runs | 79 in all 10 runs |
| Annealing + rules | 125 in all 10 runs | 79 in all 10 runs |
| Coin flip + rules | 125 in all 10 runs | 79 in all 10 runs |
| Quantum share of the hybrid | 0% in all 10 runs | 0% in all 10 runs |

On both maps the rules made every pick in our runs, so the rules finished before the atoms got a turn, as on the two US maps. On Billboards the reason is that each carriageway is a chain of sites, and the rules solve chains on their own. On Park trees it happened and we have no reason to give. Atoms alone has no rules, so its picks leave gaps and its total is lower.

**Time.** In the Rule_Map_Check ([`web/src/data/map-checks.json`](web/src/data/map-checks.json)), one run with all four plans took 18.0 to 18.5 s on Park trees and 21.4 to 21.8 s on Billboards (seeds 1 to 3). The 20 measured runs took 22 to 59 s each (Park trees seed 9: 58.7 s) in the browser on our test laptop. These per-run times come from the owner's console output; `results.json` keeps no time. They are waiting times on one laptop, not a speed comparison.

## Code area
Write your own Amazon Braket Python and run it in your browser: `#/code` on the site, or "Write your own code" in the Lab. Python starts only when you press the power button (about 10 to 20 s on our test laptop). Nothing leaves your device, and everything it shows is a simulation, not real hardware. The simulation is ideal: no noise, no atoms that drop out, no readout errors. Real devices have all three, so their shots are messier.

Three examples show one idea each:
- Six atoms in a ring: your first simulation, the blockade on a ring.
- Move two atoms apart: where does the blockade stop?
- Your own graph: the AtomMap engine on points you choose.

Three challenges ask for a set of points with no two neighbours: Ring of seven, The tangled eight and No safe first pick. Press submit and the check does three things. It tests that your set is valid (no two neighbours), compares its size with the most possible, found by trying every subset, and reports how many simulations and shots your run used. A challenge counts as solved only when the set is valid, has the most points possible, and at least one simulation ran in the same run. The check tests that a simulation ran. It cannot tell whether your set came from its shots.

Limits per simulation: 10 atoms, 1,000 shots, 1,000 steps and a 4 µs pulse. A run shows up to 2,000 lines, and one line is cut after 20,000 characters (the page says so). Two atoms closer than 4 µm still run, with a note: Braket's simulator checks for this, because real neutral-atom devices typically need at least 4 µm between atoms. The time depends on where the atoms are, not only on how many there are. On our test laptop (Chromium 159, one machine) a 10-atom simulation took 5 to 33 s in the browser. The challenges as written took 1.0 to 1.1 s (Ring of seven), 4.7 s (The tangled eight) and 26 to 32 s (No safe first pick). With nothing else running, No safe first pick took 25.8 s, and the same code with every point 1.25 times farther out took 5.1 s. The runs are in [`web/scripts/code-challenge-times.json`](web/scripts/code-challenge-times.json) and in [`.kiro/specs/code/design.md`](.kiro/specs/code/design.md). These are waiting times on one laptop, not a speed comparison.
## Build on AtomMap

The engine is one Python package, [`engine/`](engine), and the web app runs the same code in the browser. You send it a request as JSON and get the four plans back as JSON.

### Use the engine with your own data

Install it from a copy of this repository (Python 3.12):

```bash
pip install ./engine
python -m atommap request.json                    # prints the result JSON
python -m atommap request.json --out result.json  # writes it to a file instead
python -m atommap - < request.json                # reads the request from standard input
```

In PowerShell, use `Get-Content request.json | python -m atommap -` for the last line. A request the engine rejects prints its plain error, for example `ValidationError: Missing required items: graph`, and exits with code 1.

The easy way to get a request: open the lab in the app, run a map, press **Copy request** and save it as `request.json`. The command then runs the same request on your computer. Native and browser results can differ a little, because of floating-point details in the simulation and in the atom layout.

**The request**

```json
{
  "mode": "place",
  "seed": 1,
  "graph": {"r": 40, "edges": [["p0", "p1"]]},
  "points": [{"id": "p0", "x": 30, "y": 0}, {"id": "p1", "x": 9.3, "y": 28.5}]
}
```

- `mode`: `"place"` (one round) or `"channel_plan"` (three rounds, channels 1, 6 and 11).
- `seed`: any whole number. The same request with the same seed gives the same result on the same machine.
- `points`: ids and local coordinates in metres.
- `graph.r`: the distance in metres. Without `edges`, two points closer than r are joined. With `edges`, exactly those pairs are joined (walking distances, walls).
- `settings` (optional, only for experiments): `{"shots": 10 to 200, "top_share": 0.1 to 1.0}`. Without it the engine uses the measured defaults, 100 shots and 40%.

**The result**

`{"ok": true, "result": {"meta": {"citation": ..., "label": "simulation"}, "competitors": {...}}}`, with one entry per plan (`Atoms_Alone`, `Hybrid`, `Annealing_Rules`, `Coin_Flip_Rules`). Each has `rounds` (a list of `{"channel", "picks"}`), a `decision_log` of every pick and its source, `five_ghz_only` (channel plans only), and `stats` (`total_picks`, `quantum_share`, `quantum_picks`, `picks_per_round`, splits, skipped groups and more). A rejected request gives `{"ok": false, "error": {"type": ..., "message": ...}}`.

**From Python**

```python
import json
from atommap import api

# Five points on a ring, 35 m apart: no point is a safe pick for the rules, so the atoms go first.
ring = [(30, 0), (9.3, 28.5), (-24.3, 17.6), (-24.3, -17.6), (9.3, -28.5)]
request = {
    "mode": "place",                # one round ("channel_plan" gives three wifi channels)
    "seed": 1,                      # same seed, same result
    "graph": {"r": 40},             # two points closer than 40 m can't both be picked
    "points": [{"id": f"p{i}", "x": x, "y": y} for i, (x, y) in enumerate(ring)],
}
reply = json.loads(api.run(json.dumps(request)))
for name, plan in reply["result"]["competitors"].items():
    print(name, plan["rounds"][0]["picks"], "quantum share", plan["stats"]["quantum_share"])
```

On our machine this printed two picks for each plan, with a quantum share of 0.5 for the hybrid and 1.0 for atoms alone. `api.run(request_json, emit)` also takes a function that gets every progress event of the run (the groups on the atoms, their shots and every pick), which is what the web app animates.

### Add your city

[`scripts/fetch_place.py`](scripts/fetch_place.py) fetches points and streets from OpenStreetMap (Overpass) once and writes a map file with the walking distances. There is one command per kind of point:

```bash
python scripts/fetch_place.py lisbon_baixa 38.707,-9.142,38.714,-9.132 --kind cafe --out my_maps/place_lisbon_baixa.json
python scripts/fetch_place.py sf_bus_stops 37.755,-122.425,37.770,-122.405 --kind bus_stop --out my_maps/place_sf_bus_stops.json
python scripts/fetch_place.py nyc_bike_share 40.720,-74.005,40.735,-73.985 --kind bike_share --out my_maps/place_nyc_bike_share.json
```

The box is `south,west,north,east`. The rule is 150 m for cafés, 244 m for bus stops and 305 m for bike-share stations, and it is stored in the file as `r`. Without `--out` the file goes to `fixtures/place_<name>.json`, where the app's own maps live. Keep a small box: Overpass is a shared free service, and a fetch takes from half a minute to a few minutes.

To run your map with the engine, turn the file into a request:

```python
import json, sys

fixture = json.load(open(sys.argv[1], encoding="utf-8"))
request = {
    "mode": "place",
    "seed": 1,
    "graph": {"r": fixture["r"], "edges": fixture["walking_edges"]},  # walking distance, as in the app
    "points": [{"id": p["id"], "x": p["x"], "y": p["y"]} for p in fixture["points"]],
}
json.dump(request, open("request.json", "w"))
```

Save it as `to_request.py`, then run `python to_request.py my_maps/place_lisbon_baixa.json` and `python -m atommap request.json --out result.json`. The Lisbon box above has 76 cafés. Our run of it took about 15 seconds, and the hybrid found 33, all of them picked by the rules (a quantum share of 0%).

Every command and example in this section was run once in this repository before it was written down.

## Built with Kiro

AtomMap was built spec first with [Kiro](https://kiro.dev). Counted from the files in the repository:

- **Eleven spec folders** in [`.kiro/specs`](.kiro/specs).
  - Eight feature specs, each with requirements, design and tasks: `engine` (the Python engine), `ui` (the first web app), `tutor` (the fixed sentences that explain a run), `experience` (the scenes, the shot replay, trying it by hand, the daily map, the US maps, the answer and the lab), `pages` (home, how it works, maps and what we measured, with the side panel), `look` (fonts, colours and surfaces), `rule-maps` (park trees and billboards) and `code` (the code area).
  - Three bug fix specs, each with a `bugfix.md`: `daily-map-point-count-fix` (the daily map must have 30 to 40 points), `lab-entrance-first-fix` (the lab entrance plays before the plain map shows) and `lab-details-from-outside-fix` (the lab shows the right r and note when opened from outside the flow). The last one has only its `bugfix.md`, no design or tasks.
- **Six steering files** in [`.kiro/steering`](.kiro/steering):
  - `honesty.md`: always included.
  - `product.md`, `structure.md` and `tech.md`: no front matter, so Kiro includes them always.
  - `design.md`: included when a file under `web/` is in play (`fileMatch`, `web/**`).
  - `physics.md`: included when a file under `engine/` is in play (`fileMatch`, `engine/**/*`).
- **Three hooks** in [`.kiro/hooks`](.kiro/hooks):
  - `run-fast-tests.json`: after a save of an engine Python file, runs the fast engine tests (not the slow ones).
  - `run-tutor-tests.json`: after a save of a file under `web/src/tutor`, runs the tutor tests.
  - `run-web-tests.json`: after each spec task finishes, runs the whole web test suite.
  - What the log shows: [`hook-runs.log`](.kiro/hooks/hook-runs.log) has 62 runs, all of the engine hook (47 passed, 15 failed), from 26 November to 1 December 2026. It has no run of the tutor hook and none of the web hook, so we have no log that these two ever ran.
  - The web hook's trigger name was wrong (PostTaskExecution instead of PostTaskExec), so Kiro never registered it. Fixed on 3 December 2026 in the bug fix spec hooks-not-firing-fix; no run of it is logged yet.
- **One custom agent**, `text-reviewer` in [`.kiro/agents`](.kiro/agents): read-only (it can read files, it cannot write or run commands). It checks the texts a visitor can read against the honesty rules and the word tests, and answers with a list.
- **Property-based tests** with Hypothesis (engine) and fast-check (UI), plus checks on recorded real simulator runs.
- **CI before every deploy** ([`.github/workflows/pages.yml`](.github/workflows/pages.yml)): the web tests, a Playwright smoke test of the built site (it runs the wifi hall with normal and with reduced motion and checks that no request leaves the site), the fast engine tests and the map script tests. The site is deployed only when all of them pass.

## Run it locally

Requirements: Python 3.12, Node 22.12 or newer (vitest 5.1.1 lists 22.12+, 24 and 26+, so skip Node 23 and 25).

```bash
# engine tests
cd engine
python -m venv .venv
source .venv/bin/activate            # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -e ".[test]"
OPENBLAS_NUM_THREADS=1 pytest -m "not slow"   # PowerShell: $env:OPENBLAS_NUM_THREADS = "1"; pytest -m "not slow"

# web app
cd ../worker && npm ci
cd ../web && npm ci
npm run build                        # builds web/dist (downloads Pyodide once and checks its packages against the hashes in its lock file)
npm test                             # vitest
npx playwright install chromium      # once, for the smoke test
npm run smoke -- --no-build          # loads web/dist in Chromium and runs the wifi hall
npm run layout-check -- --no-build   # every scene and the lab at 1366 x 768 and 375 px
```

The engine tests take a few minutes. `-m "not slow"` skips the tests that call the real Braket simulator. The web build needs `py -3`, `python3` or `python` on the path and uses only the Python standard library, so it needs no virtual environment. `npm run smoke` on its own builds first. If Chromium is missing, the smoke test prints `SMOKE SKIPPED` and exits 0, which means it tested nothing.

Serve `web/dist` with any static file server, for example `python -m http.server 8000 --directory web/dist` from the repository root, then open http://localhost:8000/.

## Repository layout

```
engine/            Python package (the whole engine): src/atommap, tests/
worker/            TypeScript web worker, a thin wrapper around the engine
web/               the UI: src/ (scenes, map, scoreboard, explanation, lab), scripts/, public/results.json
fixtures/          map data as committed files: wifi hall, Kadıköy cafés, the two US maps, with their streets
wheels/            self-hosted pinned Python wheels, served to Pyodide
scripts/           build-time scripts, run by hand (fetch_place.py, fetch_pyodide.py, ...)
.github/workflows/ the GitHub Pages deploy workflow
.kiro/             steering/ (6 files), specs/ (11 folders: 8 feature specs and 3 bug fix specs), hooks/ (3 hooks) and agents/ (the text-reviewer)
```

All logic lives in `engine/`. `worker/` and `web/` hold no MIS algorithm. `pyodide/` is created by `npm run build` and is not committed.

## Data and licence

- Code: MIT, see [LICENSE](LICENSE).
- Café, stop, station and street data: © OpenStreetMap contributors, ODbL 1.0, fetched once with [`scripts/fetch_place.py`](scripts/fetch_place.py). The source and date are stored in each fixture.
- Method: Schuetz et al., Phys. Rev. Research 8, 033296 (2026), doi:10.1103/nh3b-1wv5.
