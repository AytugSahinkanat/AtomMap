# Design Document: Rule maps
## Overview
Two Place maps whose edges come from a real rule: Park_Trees (no two trees closer than 10 m) and Billboards (Minnesota Statutes 173.16, subd. 4(b)(1)). Each has the same path as the other built-in maps: a fetch script and a seeded generator, committed fixtures with the OpenStreetMap attribution, a Rule_Map_Check, ten measured runs in `results.json`, the Results_Page and the README. Both sit in the "Rules from real life" Map_Group next to the wifi hall (experience spec, Requirement 33) and get the Map_Opening (experience spec, Requirement 35) like every map.
Principles:
- **The ground is real, the candidates are placed by a script, and the card says which is which.**
- **The edges follow the rule exactly**, including where the rule is stricter than distance (Billboards joins only sites on the same Carriageway).
- **Every choice is made before any run.** The park, the freeway stretch, the seeds, the spacing of the candidates and the protocol of the measured runs are fixed in this design or by a rule written here, and then the numbers are kept whatever they show (honesty rule 8).
- **The other six maps don't move.** Nothing of their fixtures, requests, Map_Checks or measured runs changes.
- **Not green, not shown.** RULE_MAPS and a passing Rule_Map_Check are both needed.
## Architecture
```mermaid
graph TD
  F[scripts/fetch_ground.py park / freeway] --> G[fixtures/ground_*.json, OSM extract]
  G --> P[fixtures/generate_park_trees.py, seed 1] --> PT[fixtures/park_trees.json]
  G --> B[fixtures/generate_billboards.py] --> BB[fixtures/billboards.json]
  PT --> M[web/src/scenes/maps.ts: park-trees, billboards]
  BB --> M
  M --> CK[npm run check-maps -- --only park_trees,billboards -> map-checks.json]
  M --> RR[npm run record-results -- --add rule-maps -> results.json, added block]
  CK --> GATE[listed only with RULE_MAPS and a passing check]
```
| File | Role |
|---|---|
| `scripts/fetch_ground.py` | One Overpass request per ground (park by OpenStreetMap id with `--way` or `--relation`, or freeway), projected to metres with `fetch_place.py`'s functions, written as a Ground_File. Network, run by hand. |
| `fixtures/ground_park_trees.json`, `fixtures/ground_billboards.json` | The committed OpenStreetMap extracts. Inputs of the generators; not copied into the site. |
| `fixtures/generate_park_trees.py`, `fixtures/generate_billboards.py` | Seeded, offline, standard library only, like `generate_wifi_hall.py`. |
| `fixtures/park_trees.json`, `fixtures/billboards.json` | The map fixtures the app loads. |
| `scripts/test_rule_maps.py` | pytest for both generators (hand-made grounds, and the committed fixtures reproduce). Offline, so it runs in CI next to `test_fetch_place.py`. |
| `web/src/scenes/maps.ts` | Two entries, slugs `park-trees` and `billboards`, Map_Group "rules". |
| `web/src/settings.ts` | `RULE_MAPS = import.meta.env.VITE_RULE_MAPS !== "0"`. |
| `web/src/data/map-checks.ts` | The gate, extended to fixtures with explicit `edges`. |
| `web/scripts/check-maps.mjs`, `record-results.mjs`, `record-lib.mjs` | `--only` and `--add rule-maps`. |
| `web/scripts/build-site.mjs` | Copies the two map fixtures, not the Ground_Files; prints "rule maps: on/off". |
## Components and Interfaces
The scripts and files of the Architecture table meet the app in a few small interfaces. Each one is a function or a constant that exists in the code, so a reader can follow a map from its fixture to its card.
| Interface | Where | What it does |
|---|---|---|
| `RULE_MAPS: boolean` | `web/src/settings.ts` | `import.meta.env.VITE_RULE_MAPS !== "0"`. On unless the build is made with `VITE_RULE_MAPS=0`. |
| `ruleListed(name, on?, file?)` | `web/src/scenes/maps.ts` | True when `RULE_MAPS` is on and the committed Rule_Map_Check of `park_trees` or `billboards` has no `runsProblem` (three ok seeds, 60 s or less each). `on` and `file` are for tests. |
| `fixtureMatches(check, fixture)` | `web/src/data/map-checks.ts` | The check must be made on this version of the fixture, now also for fixtures with explicit `edges`. A mismatch makes the loader throw `MapGateError`, and the card is hidden. |
| `MapEntry.load(state)` | `web/src/scenes/maps.ts` | Returns `CardData`: the points, the edges (`f.edges ?? []`, because the rule maps carry their own), the count, the description and, for Park_Trees, `countLabel` ("241 spots"). |
| `parkCardText(park, r)`, `billboardsCardText(freeways, r)`, `BILLBOARDS_SOURCE` | `web/src/scenes/maps.ts` | The card texts. The park name, the freeway names and r come from the fixture, never from a typed number. |
| `freewayNames(refs)` | `web/src/scenes/maps.ts` | "I-94, I-35W, MN 55 and MN 65": the refs of the Carriageways, once each, in the design's order. |
| `mapCheck(name)`, `atomsNotNeeded(check)`, `atomsNotNeededNote(noun)` | `web/src/data/map-checks.ts` | The Map_Check lookup and the "the safe rules made every pick here before the atoms got a turn" note, shown when the check says the atoms were not needed. |
| `fetch_ground.py park\|freeway` | `scripts/` | One Overpass request, written as a Ground_File. Network, run by hand. |
| `generate_park_trees.py`, `generate_billboards.py` | `fixtures/` | Offline and seeded: the same Ground_File gives the same bytes. |
| `check-maps --only`, `record-results --add rule-maps` | `web/scripts/` | The Rule_Map_Checks and the 20 measured runs; `--add` refuses to run if the first 30 runs would change. |
The data flows one way: Ground_File to fixture to `MapEntry.load` to card, scene and Results_Page. Nothing in the app writes to a fixture.
## Park_Trees
### The rule and its sources
Two trees closer than 10 m can't both be planted, in a straight line (the rule is measured in every direction). 10 m is our choice. It falls inside two sources checked in the documents themselves: the City of Los Angeles, Bureau of Street Services, "Tree Spacing Guidelines" (street trees, by species, 25 to 40 feet; 10 m is about 33 ft), and the South Australian Department for Infrastructure and Transport, "Street Tree Species Suitable for Adelaide Streetscapes" (OI19.8, Adelaide streetscapes, 8 to 15 m for large trees, by species). Vancouver's guideline could not be read and is not cited. The README names both with title, publisher and link (Requirement 1.2).
### Park choice
The candidates are every named leisure=park in the billboard box (44.955 to 44.972 N, -93.285 to -93.240 W) whose bounding box is at least 1 ha, from a Nominatim search for "park" in that box (bounded, read on 30 Nov 2026), ordered by bounding-box area, largest first, ties by OSM way id. The park is the first with 150 to 300 tree spots (seed 1). Under 1 ha a park can't hold 150 spots at 49 m² a spot. The list:
1. Loring Park, way 42819182, 20.83 ha
2. Currie Park, way 34403395, 4.97 ha
3. Elliot Park, way 27346775, 4.17 ha
4. Peavey Field, way 59706847, 4.05 ha
5. East Phillips Park, way 47652678, 3.73 ha
6. Washburn Fair Oaks Park, way 119006067, 3.51 ha
7. Murphy Square, way 42857471, 1.58 ha
8. On the Plaza, way 461216642, 1.58 ha
9. Triangle Park, way 603467505, 1.58 ha
10. Phillips Park, way 1265038919, 1.50 ha
11. Franklin Steele Square, way 122795124, 1.37 ha
12. Stevens Square Park, way 841560190, 1.16 ha
If none fits, the build stops and the owner chooses. (Bounding-box area = lat span × 111,320 m × lon span × 111,320 m × cos 44.965°.)
The chosen park, its OpenStreetMap id, its area and its count go into this design's notes.
### Tree_Spots
`generate_park_trees.py` (standard library, `random.Random(1)`):
1. Read the Ground_File: the outline (outer rings and holes), the paths (polylines), the buildings, water, playgrounds and pitches (polygons), the water lines (rivers, the coastline) and the Existing_Trees (points), all in metres around the park's centroid.
2. The grid: spacing 7 m, axis-aligned in the projected metres, offset `(ox, oy)` drawn once from `[0, 7)` each. Every grid point inside the outline's bounding box.
3. The jitter: for each grid point, in grid order (rows south to north, west to east), an angle from `[0, 2π)` and a distance `1.5 · sqrt(u)` with u from `[0, 1)`, so the spots are uniform in a 1.5 m disc. The random draws are made for every grid point, also for those that are dropped, so a change in one area does not move the spots elsewhere.
4. Keep a spot when: inside the outline and not inside a hole; at least 2 m from every path centreline, building, water area, water line, playground and pitch (inside one counts as distance 0); at least 10 m from every Existing_Tree. Each dropped spot is counted under its first failed reason.
5. Ids `spot001`, ... in grid order. Coordinates rounded to 0.1 m, keys sorted, a final newline.
An Existing_Tree counts as already planted, so the map's own rule applies to it: no spot is closer than 10 m to one, the same distance as between two new trees. That leaves out more spots than a 5 m gap would, so a tree-rich park may fall under 150; then the park order takes the next candidate, as planned (Park choice). Existing_Trees are not Points: they are fixed, so they are never picked or counted in a plan's total.
Playgrounds and pitches are kept in the 2 m clearance next to the paths, buildings and water. The card says exactly that ("away from paths, buildings, water, playgrounds and pitches") and does not claim the spots are on lawns, which the data can't show.
Edges are not stored: like the wifi hall and Your map, the app builds them with `buildStraightEdges(points, 10)` (closer than 10 m). On the 7 m grid with 1.5 m jitter, two grid neighbours are 4 to 10 m apart (almost always joined), two diagonal neighbours 6.9 to 12.9 m (sometimes), and spots two steps apart at least 11 m (never). The owner's native run of a made-up 90 x 60 m park (96 spots, seed 1) gave: atoms alone 26, hybrid 31, annealing + rules 28, coin flip + rules 30, hybrid quantum share 0.194. The real park gives its own numbers.
### In the app
Place mode, one round, `r = 10`, straight line, no Card_Chips. The background layer draws the outline (a thin line), the paths and the buildings like the café map's streets, the water in a darker fill, and the Existing_Trees as small hollow muted circles at about 35% opacity (not teal, not Points: they never glow). Noun: "planting spots". Short name for the Map_Caption: the park's name ("<park> · <N> planting spots · <E> pairs closer than 10 m", numbers from the data). In the Lab r can be changed as on the wifi hall.
Card: "Candidate planting spots in <park>, Minneapolis, away from paths, buildings, water, playgrounds and pitches. Two trees closer than 10 m can't both be planted. Existing trees count as planted: no spot is within 10 m of one. The spots are placed by a script, the park is real." with "<N> spots" from the fixture and the credit "© OpenStreetMap contributors".
## Billboards
### The rule
Minnesota Statutes 173.16, read on revisor.mn.gov on November 30, 2026. Subdivision 4(b), word for word:
> (b) No advertising device shall be erected closer to any other such advertising device on the same side of the same highway facing traffic proceeding in the same direction than (1) 500 feet on any interstate highway or freeway in a zoned or unzoned commercial or industrial area within or outside an incorporated city, (2) 300 feet on a primary highway in a zoned commercial or industrial area outside an incorporated city, (3) 400 feet on a primary highway in an unzoned commercial or industrial area outside an incorporated city, (4) 100 feet on a primary highway inside an incorporated city; provided, however, that this provision shall not prevent the erection of double-faced, back-to-back, or V-type advertising devices with a maximum of two signs per facing; provided further, however, that such spacing requirements shall not apply as between any off-premise advertising device permitted under the provisions of Laws 1971, chapter 883.
The map uses clause (1): 500 feet = 152.4 m, on the same side of the same highway, facing traffic in the same direction. What the map does not model, and says so (Requirement 5.3):
- **Zoning.** Every site is treated as commercial or industrial land. The section's title is "Advertising device in business area".
- **Local control, subd. 5(a).** "Whenever a bona fide county or local zoning authority has made a legitimate determination of customary usage and in the judgment of the commissioner, reasonably provides for size, lighting and spacing control of advertising devices, such determination shall be accepted in lieu of the provisions of this chapter in the zoned commercial and industrial areas within the geographical jurisdiction of such authority." So inside Minneapolis the city's own sign rules may apply instead. The map applies the state rule as written and does not model Minneapolis's sign code.
- **Hidden signs, subd. 4(c).** The spacing does not apply between structures separated by buildings or other obstructions so that only one is visible at a time. Sight lines are not modelled.
- **Pairs on one structure.** Back-to-back and V-type pairs are allowed by the proviso; a site is one structure facing one direction.
- **Interchanges, subd. 4(d).** "On interstate highways outside of incorporated cities, no advertising device may be located adjacent to or within 500 feet of an interchange, …" The stretch is inside Minneapolis, an incorporated city, so this rule does not apply, and every site is checked to be inside the city's boundary.
### Freeway choice
The motorways around the south side of downtown Minneapolis in the final box: I-94, I-35W, MN 55 and MN 65, both directions, with their interchanges, and a concurrency where I-94 and MN 55 run on one road. It is fully inside Minneapolis.
The rule, fixed now: start with the box 44.955 to 44.972 N, 93.285 to 93.240 W. `fetch_ground.py freeway` fetches it, `generate_billboards.py` counts the sites, and the box is changed, before any run, until the sites are 150 to 323 (Kadıköy's 323 points is the cap). If the starting box gives more than 323 sites, all four sides move toward the box centre by the same share of the width and of the height, in steps of 5% (the box at 95%, 90%, ... of its width and height), each corner rounded to 3 decimals, and the first step with 150 to 323 sites is the box. Every step's count is written in the notes, also those over 323. With centre c = midpoint of the starting box, width w and height h, at share s: south = round(c_lat - s*h/2, 3), north = round(c_lat + s*h/2, 3), west = round(c_lon - s*w/2, 3), east = round(c_lon + s*w/2, 3). If the starting box gives fewer than 150 sites, it is grown as before. The final box, the freeway names on the card and the count go into this design's notes. At 50 m a site, that is about 7.5 to 16 km of carriageway in total, for example 2 to 4 km of each freeway in each direction.
### Carriageways
From the Ground_File's `highway=motorway` ways (OpenStreetMap draws a divided freeway as two one-way ways; `oneway=-1` is reversed, a two-way motorway way is left out and counted):
1. **Roads.** The ways are cut where the main carriageways split or merge (a node with more than one motorway way in or out), giving road pieces. Sites are placed once per road piece, so a shared road gets one row of sites.
2. **Carriageways.** Each ref on a `highway=motorway` way gets its Carriageways (here `I 94`, `I 35W`, `MN 55`, `MN 65`; a way tagged `ref=I 94;MN 55` belongs to both), the directed path of road pieces that carry it, in the direction of travel. A road piece of a concurrency belongs to both Carriageways. Each site gets its along position on every Carriageway that contains its road piece.
3. **Sites.** On each road piece, from 25 m after its start, every 50 m while at least 25 m before its end, a site 10 m to the right of the centreline (the right normal of the direction of travel, about half a three-lane carriageway plus a few metres), facing the direction of travel. Sites on ramps: none. Sites outside the Minneapolis boundary: left out and counted. The 10 m offset only changes the drawing: the edges are measured along the carriageway's centreline (step 4), so any offset gives the same edges. The atom layout works from the positions together with the explicit edges, so it does not depend on the offset either.
4. **Edges.** For each Carriageway, the sites on it sorted by along position; two sites are joined when their along positions differ by less than 152.4 m. The edges are the union over all Carriageways, each pair once, sorted. Two sites with no Carriageway in common are never joined.
With 50 m spacing a site is joined to the next three on its Carriageway (50, 100 and 150 m), not the fourth (200 m). Each Carriageway on its own is a unit interval graph: the rules (the simplicial rule) solve it without the atoms, because its first site is always simplicial. Where two Carriageways share a road the chains are glued there; the rules most likely solve that too. The Rule_Map_Check measures it. If the Hybrid's share is 0 in all three seeds, the card and the Answer_Box say so with the reason (Requirement 8.4).
### In the app
Place mode, one round, the fixture's edges (the same request path as the walking edges of the place maps), r = 152.4 in the request as the place maps pass their r. No Card_Chips. In the Lab r is read-only with "The lines follow the law: same carriageway, under 152.4 m along it. r can't change them." The background layer draws the carriageways (thin) and the ramps (thinner, dimmer). Each site is a Point with a 6 px tick in its facing direction (a line, not a triangle, which is channel 6's shape). Noun: "billboard sites". Map_Caption: "Minneapolis freeways · <N> billboard sites · <E> pairs closer than 500 feet along the road".
Card: "Possible billboard sites along I-94, I-35W, MN 55 and MN 65 in Minneapolis. Two signs facing the same traffic closer than 500 feet (152.4 m) along the freeway can't both stand. The sites are placed by a script, the freeways are real." Source line: "Rule: Minnesota Statutes 173.16, subd. 4(b)(1). Every site is treated as commercial or industrial land; zoning and city sign rules are not modelled. Map data © OpenStreetMap contributors (ODbL)."
The note when the rules made every pick: `atomsNotNeededNote` gets the reason as an argument. The US texts keep their reason sentence ("The stops line up along the streets, and the rules solve such chains on their own."). Billboards: "In our runs the safe rules made every pick here before the atoms got a turn. The sites line up along each carriageway, and the rules solve such chains on their own. To watch the atoms work, open the wifi hall." Park_Trees gets the first sentence and the invitation only, with no reason, if it ever has 0: the design knows no reason for it.
Changed by the pages spec (Requirement 1): the old text said "so the atoms were not needed" and had no invitation. The four exact texts are in the pages design's "Texts" section.
## Hidden until green
```ts
export const RULE_MAPS: boolean = import.meta.env.VITE_RULE_MAPS !== "0";
ruleListed(name): boolean = RULE_MAPS && runsProblem(mapCheck(name)) === null
```
The load checks `fixtureMatches` as the US maps do. Its fixture id gets `edges` (the number of edges of the map as shown: straight edges for the park, the fixture's edges for Billboards) next to `walking_edges`. The US entries keep `walking_edges` and are read as before. A Rule_Map that is not listed has no card, no Map_Switcher entry, and its route goes to the Choose_Scene (`isListed`). `results.json`'s added block is shown on the Results_Page only while RULE_MAPS is on. The release commit sets the default to on. The README part is written in that commit.

The release turned the default on (`VITE_RULE_MAPS=0` turns it off), so the gate in the deploy is now the Rule_Map_Check alone.
## Measured runs
`results.json` keeps its first 30 runs and its header byte for byte, and gets:
```ts
added: [{
  id: "rule-maps"; protocol: { text: string }; date: string; commit: string; chromium: string; pyodide: string;
  runs: Run[];   // the same shape as the first 30: seed, map, picks, quantum_share, atoms_not_needed, splits, skipped_tiles, status
}]
```
A run's `map` is the fixture's `name`, `"park_trees"` or `"billboards"` (as in `check-maps --only park_trees,billboards`), and the Results_Page shows a block's runs of a map only while that map is listed (`ruleListed`), and nothing of the block, not even its protocol, while none of its maps is.
The protocol text, written now, before any run:
> Fixed before any run. Where: the built site, in Chromium driven by Playwright, with the same worker.js and Pyodide a visitor gets. One worker, runs one after the other. Maps, in this order: Park trees (straight line, r 10 m) and Billboards (the fixture's edges, Minnesota Statutes 173.16, subd. 4(b)(1)). Seeds 1 to 10 for each map, 20 runs in total, in that order. Each request is built by the app's own request builder with no settings (the measured defaults) and all four plans. Every run is written, none is repeated. These runs come after the first 30 and do not change them.
`record-results -- --add rule-maps` makes only these 20 and writes the `added` block. It refuses if the block exists (use `--check`) or if the rest of the file would change. `record-results -- --check` makes all 50 and compares. `check-maps -- --only park_trees,billboards` writes only those two entries of `map-checks.json` (seeds 1 to 3, the 60 s limit), and the US entries and the Daily_Check stay byte for byte.
## Size and run time
No run of either map exists yet, because the data is not made yet. What is fixed now:
- **At or under Kadıköy's size:** at most 323 Points and at most 2,096 edges (Kadıköy's fixture). Park_Trees: 150 to 300 spots with about 2 to 3 edges a spot, so about 300 to 900 edges. Billboards: 150 to 323 sites with about 3 edges a site, so about 450 to 1,000.
- **The time is measured, not guessed:** the Rule_Map_Check gives the time of each of seeds 1 to 3 in the built site, and a map over 60 s is not listed (the US rule). The US maps took 3.5 to 5.5 s. `results.json` keeps no time for Kadıköy, so there is no Kadıköy number to compare with.
- Park_Trees will likely take longer per Point than Kadıköy, because the atoms make more of its picks (0.194 on the made-up park against 0.04 to 0.097 on Kadıköy), and each atom pick is a simulation. Billboards will likely be quick, like the US maps.
## Data Models
```ts
interface ParkTreesFixture {
  name: "park_trees"; mode: "place"; kind: "tree_spot"; r: 10;
  park: { name: string; osm_id: string; area_m2: number };   // osm_id like "way/27346775"
  origin: { lat: number; lon: number }; bbox: { south: number; west: number; north: number; east: number };
  points: { id: string; x: number; y: number; lat: number; lon: number }[];
  layers: { outline: number[][][]; holes: number[][][]; paths: number[][][]; buildings: number[][][]; water: number[][][]; water_lines: number[][][]; play: number[][][]; trees: number[][] };
  generator: { script: "fixtures/generate_park_trees.py"; seed: 1; grid_m: 7; jitter_m: 1.5; clear_m: 2; tree_clear_m: 10; offset: [number, number] };
  counts: { spots: number; grid: number; outside: number; in_hole: number; near_path: number; near_building: number; near_water: number; near_play: number; near_tree: number; existing_trees: number };
  source: { attribution: string; licence: "ODbL 1.0"; licence_url: string; query: string; osm_data_timestamp: string; fetched_at: string; script: string; script_args: string[] };
}
interface BillboardsFixture {
  name: "billboards"; mode: "place"; kind: "billboard_site"; r: 152.4; rule: "Minnesota Statutes 173.16, subd. 4(b)(1)";
  points: { id: string; x: number; y: number; lat: number; lon: number; road: string; facing_deg: number; along: Record<string, number> }[];
  edges: [string, string][];
  carriageways: { id: string; ref: string; roads: string[]; length_m: number }[];
  layers: { carriageways: number[][][]; ramps: number[][][]; city_boundary: number[][][] };
  generator: { script: "fixtures/generate_billboards.py"; spacing_m: 50; first_m: 25; offset_m: 10; limit_m: 152.4 };
  counts: { sites: number; edges: number; carriageways: number; outside_city: number; two_way_ways_left_out: number };
  origin: {...}; bbox: {...}; source: {...};
}
```
## Correctness Properties
### Property 1: Tree_Spots keep their clearances
*For any* small park (an outline with holes, paths, buildings, water, play areas and trees) and any seed, every Tree_Spot is inside the outline and not in a hole, at least 2 m from every path, building, water and play area, at least 10 m from every Existing_Tree, and at most 1.5 m from its grid point, and the grid points are 7 m apart. The same seed gives the same spots.
**Validates: Requirements 3.1, 3.2, 3.3, 3.5, 11.1**
### Property 2: Billboard edges follow the statute
*For any* small network of one-way motorway ways (with concurrencies, splits, merges and ramps), two sites are joined exactly when some Carriageway contains both and their Along_Distance on it is under 152.4 m. No site is on a ramp, and every site is to the right of its direction of travel.
**Validates: Requirements 7.1, 7.2, 7.3, 11.2**
### Property 3: The committed fixtures reproduce
Running each generator on its committed Ground_File gives its committed fixture byte for byte.
**Validates: Requirements 3.5, 7.5, 11.3**
## Error Handling
| Case | Behaviour |
|---|---|
| No park candidate gives 150 to 300 spots | The build stops; the owner chooses (Park choice) |
| The freeway box can't give 150 to 323 sites | The build stops; the owner chooses |
| A Rule_Map_Check is missing, stale or over 60 s | The map is not listed, nothing else changes (9.1) |
| RULE_MAPS off | No card, no route, no Results_Page block (9.2) |
| `record-results --add` would change the first 30 runs | It refuses and writes nothing (10.2) |
| A fixture fails to load | Its card shows the reason in plain words, as for the other maps |
## Testing Strategy
- **pytest, offline** (`scripts/test_rule_maps.py`, in CI next to `test_fetch_place.py`): Properties 1 and 2 with hypothesis on small hand-made grounds (at least 100 examples each), the example networks of Requirement 11.2 (two directions, a second freeway, a shared stretch, a ramp, two sites 20 m apart across the median that are not joined), Property 3 on the committed files, the fixture shapes.
- **vitest:** the two loaders, the card texts and counts from the fixtures, the Map_Caption numbers, `ruleListed` with RULE_MAPS off and on and the check missing, stale or slow, `atomsNotNeededNote` keeping the US texts word for word, the word tests over every new text.
- **smoke** (a build with `VITE_RULE_MAPS=1`): open both maps, run Park_Trees, four cards, 0 requests to another origin. In a build without it, the smoke test says it skipped this part.
- **layout check:** both maps at 1366 x 768 and 375 px, with their cards in the "Rules from real life" group and the Billboards note.
- **record-results --check** (by hand): all 50 runs.
## Open questions and decisions
Decided by the owner after the review:
1. **Existing_Trees count as planted.** Every spot closer than 10 m to an Existing_Tree is left out, not only those within 5 m, and the card says "Existing trees count as planted: no spot is within 10 m of one." If that leaves the first park under 150 spots, the park order takes the next one.
2. **No "lawns".** Playgrounds and pitches stay in the 2 m clearance, and the card reads "Candidate planting spots in <park>, Minneapolis, away from paths, buildings, water, playgrounds and pitches."
3. **The site offset is 10 m.** It only changes the drawing, because the edges are measured along the carriageway (Carriageways, step 3).
4. **Minneapolis's own sign code.** The README says, in two sentences: inside cities, subd. 5 lets the local sign rules replace the state spacing; Minneapolis has its own, and this map follows only the state rule.
5. **The tree spacing sources.** Checked in the documents: StreetsLA "Tree Spacing Guidelines" (25 to 40 feet) and SA DIT OI19.8 (8 to 15 m for large trees). Vancouver's guideline could not be read and is not cited. The 10 m rule itself is unchanged (Requirement 1.2).
Still open until the data exists on December 1:
6. **The park (decided):** one of the 12 Minneapolis candidates of Park choice, in that order (Loring Park first), the first with 150 to 300 spots under the 10 m tree rule. Loring Park, 241 spots; see "Notes from task 2".
7. **The freeway box (decided):** the motorways (I-94, I-35W, MN 55 and MN 65) around the south side of downtown, starting from 44.955 to 44.972 N, 93.285 to 93.240 W, adjusted before any run to 150 to 323 sites. Final box 44.957,-93.280,44.970,-93.244, 304 sites; see "Notes from task 2".
8. **The run time** in the browser: the Rule_Map_Check measures it, and a map over 60 s stays hidden.


## Notes from task 2 (data chosen 30 Nov 2026)

### Park

Fetched on 2026-11-30. `osm_data_timestamp` of each Ground_File:

| Park | Ground_File | osm_data_timestamp | fetched_at |
|---|---|---|---|
| Loring Park | `fixtures/ground_park_trees.json` | 11/30/2026 09:40:48 | 2026-11-30 |
| Currie Park | `park02_currie.json` (not committed) | 11/30/2026 09:47:50 | 2026-11-30 |
| Elliot Park | `park03_elliot.json` (not committed) | 11/30/2026 09:56:01 | 2026-11-30 |

The three candidates counted in that sitting:

- **Loring Park**, way/42819182, area 140717.7 m² (the outline's area from the fetch; the Park choice list gives 20.83 ha for the bounding box), paths 136, buildings 4, water 1, water lines 0, playgrounds and pitches 18, existing trees 570, outlines left out 0. spots=241 grid=4148 dropped: outside=1290 in_hole=0 near_path=439 near_building=13 near_water=625 near_play=96 near_tree=1444 existing_trees=570.
- **Currie Park**, way/34403395, area 21293.1 m², paths 27, buildings 2, water 0, playgrounds and pitches 3, existing trees 0. spots=197 grid=960 dropped: outside=527 near_path=99 near_building=51 near_play=86.
- **Elliot Park**, way/27346775, area 26952.8 m², paths 19, buildings 1, water 0, playgrounds and pitches 5, existing trees 0. spots=233 grid=832 dropped: outside=284 near_path=67 near_building=21 near_play=227.

By the rule the park is Loring Park, the first candidate, with 241 spots. Currie Park and Elliot Park were fetched in the same sitting and also fall in the 150 to 300 range. They are not used. Their counts are written here so nothing fetched is hidden. Their Ground_Files are not committed.

### Freeway

Ground_File `fixtures/ground_billboards.json`: osm_data_timestamp 11/30/2026 10:14:17, fetched_at 2026-11-30 (the 80% box). The starting box fetch (`freeway.json`, not committed): osm_data_timestamp 11/30/2026 09:31:35, fetched_at 2026-11-30.

The starting box fetch: 87 motorway ways (all oneway=yes), 119 ramps, boundary Minneapolis relation/136712 (1 ring). Sites 390, edges 1113, carriageways 10, outside_city 0, two-way ways left out 0, 2 road pieces with no ref. That is over 323, so the box shrinks by the rule. Every step:

| Share | Box (S,W,N,E) | Motorway ways | Sites | Edges |
|---|---|---|---|---|
| 100% | 44.955,-93.285,44.972,-93.240 | 87 | 390 | 1113 |
| 95% | 44.955,-93.284,44.972,-93.241 | 86 | 373 | 1062 |
| 90% | 44.956,-93.283,44.971,-93.242 | 79 | 329 | 927 |
| 85% | 44.956,-93.282,44.971,-93.243 | 79 | 329 | 927 |
| 80% | 44.957,-93.280,44.970,-93.244 | 74 | 304 | 852 |

The 85% row equals the 90% row after rounding. All steps: 10 carriageways, 0 outside the city, 0 two-way ways, 2 road pieces without ref, no branch. Steps 95% to 85% were counted offline from the starting fetch (the file keeps ways whole; selecting by "a node inside or a segment crossing" and by "a node inside only" gave the same counts at every step). The 80% box was then fetched for real and gave the same 304 sites, 852 edges, 10 carriageways.

Final box 44.957,-93.280,44.970,-93.244. Sites 304, edges 852. The carriageways, as read from `fixtures/billboards.json`:

| Carriageway | Ref | Length (m) |
|---|---|---|
| I35W-1 | I 35W | 2809.8 |
| I35W-2 | I 35W | 2826.5 |
| I94-1 | I 94 | 3356.8 |
| I94-2 | I 94 | 3229.1 |
| MN55-1 | MN 55 | 731.4 |
| MN55-2 | MN 55 | 934.1 |
| MN55-3 | MN 55 | 1549.4 |
| MN55-4 | MN 55 | 1953.9 |
| MN65-1 | MN 65 | 803.1 |
| MN65-2 | MN 65 | 816.5 |

So the freeways are I 94, I 35W, MN 55 and MN 65. The fixture also carries MN 55 and MN 65, which the first text of Freeway choice did not name (see the note below). The two road pieces with no ref carry no sites.

The first text named only the two interstates. The Carriageway rule always took every ref on a highway=motorway way, so the fetched box brought in MN 55 and MN 65 too. The text was changed to match the data before any run; no rule changed.

Sites per ref, from ixtures/billboards.json:

| Refs on the site | Sites |
|---|---|
| I 35W only | 110 |
| I 94 only | 61 |
| I 94 and MN 55 together | 69 |
| MN 55 only | 32 |
| MN 65 only | 32 |
| Total | 304 |

No site carries both I 94 and I 35W in this box.

## Notes from task 5
The 20 runs were made on 30 Nov 2026 (the block's date; the file was written at 00:09 on 1 Dec, Turkey time) from the working tree on top of commit 0b9d76f, before the rule-map code was committed; the release commit holds that same code. (The `added` block of `results.json` holds `date` 2026-11-30 and `commit` "0b9d76f... dirty"; the block is left as it is.)
