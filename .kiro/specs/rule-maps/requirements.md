# Requirements Document
## Introduction
Two new built-in maps whose rule comes from a real rule that people have to follow: where trees can be planted in a park, and where billboards can stand along a freeway. They show what the question "how many can be picked when no two that are too close may both be picked" is good for outside the first maps. Both go in the "Rules from real life" Map_Group of the Maps_Page (the first page when this was written; changed by the pages spec) next to the wifi hall (experience spec, Requirement 33).
They are built on December 1, 2026, together with the first page change (experience spec, Requirements 26 to 38). A map that is not green that evening stays hidden, as the Code_Area does: the build-time setting `VITE_RULE_MAPS=1` and a passing Rule_Map_Check are both needed to list it.
The Engine, the request, the four plans, the Scoreboard, the Tutor, the Answer_Box and the Results_Page are as in the engine, ui, tutor and experience specs. This spec adds two fixtures, the scripts that make them, two map entries, their measured runs and their tests. It changes nothing for the other six maps, and their measured results must not move. All rules of `.kiro/steering/honesty.md` apply.
Out of scope: zoning, local sign ordinances, sight lines, soil, utilities, tree species, any data fetched while the app runs.
## Glossary
- **Rule_Map**: One of the two new maps, Park_Trees or Billboards.
- **Park_Trees**: The map of candidate tree planting spots in one real park in Minneapolis, with the Spacing_Rule of 10 m.
- **Billboards**: The map of candidate billboard sites along a real stretch of freeway in Minneapolis, with the rule of Minnesota Statutes 173.16, subd. 4(b)(1).
- **Ground_File**: The committed OpenStreetMap extract a Rule_Map is generated from (`fixtures/ground_park_trees.json`, `fixtures/ground_billboards.json`), made by `scripts/fetch_ground.py`.
- **Tree_Spot**: A candidate planting spot of Park_Trees, placed by the seeded generator.
- **Existing_Tree**: A `natural=tree` node of OpenStreetMap inside the park. It is drawn faintly and is not a Point.
- **Carriageway**: One direction of one freeway: the directed path of `highway=motorway` ways (one-way, one per direction in OpenStreetMap) that carry that freeway's `ref`. Where two freeways share a road (a concurrency), its ways belong to the Carriageway of each.
- **Along_Distance**: The distance between two Billboard_Sites measured along the centreline of a Carriageway they are both on.
- **Billboard_Site**: A candidate billboard site of Billboards: a point a few metres to the right of a Carriageway, facing the traffic on it.
- **Spacing_Rule**: The rule of a Rule_Map that says which two Points can't both be picked.
- **RULE_MAPS**: The build-time setting `VITE_RULE_MAPS=1`, read at build time like CODE_AREA.
- **Rule_Map_Check**: The Map_Check of a Rule_Map (experience spec, Glossary): seeds 1, 2 and 3 in the built site, the time of each run with all four plans, and the quantum share of each plan.
- **Point**, **Map_Card**, **Map_Group**, **Map_Tag**, **Map_Check**, **Released_Map**, **Results_Page**, **Results_File**, **Quantum_Share**, **Card_Chips**: As in the experience and ui specs.
## Requirements
### Requirement 1: Park trees, the rule
**User Story:** As a visitor, I want a map with a rule a city really uses for planting, so that I see the question in a park.
#### Acceptance Criteria
1. THE Spacing_Rule of Park_Trees SHALL be: two trees closer than 10 m can't both be planted, measured in a straight line in every direction.
2. THE README SHALL say why 10 m and cite the sources actually checked in the documents: 10 m is our choice and falls inside the City of Los Angeles "Tree Spacing Guidelines" (StreetsLA, street trees, 25 to 40 feet, by species) and the South Australian Department for Infrastructure and Transport OI19.8 "Street Tree Species Suitable for Adelaide Streetscapes" (8 to 15 m for large trees, by species). Vancouver's guideline could not be read and is not cited. EACH figure SHALL be checked against its source document before it is cited, and a figure that can't be confirmed SHALL be left out.
### Requirement 2: Park trees, the ground
**User Story:** As a visitor, I want the park to be a real place in the same city as the billboards, so that the map stays honest about what is real and what is made up.
#### Acceptance Criteria
1. THE park SHALL be one real `leisure=park` area in Minneapolis from OpenStreetMap, chosen by the rule of the design (Park choice) before any run, so that the Tree_Spots come to 150 to 300.
2. `scripts/fetch_ground.py park --way <id>` (or `--relation <id>`) SHALL fetch, in one Overpass request, the park's outline (with its holes), and inside it the paths (`highway=*` ways), the buildings, the water (`natural=water`, `waterway=*`, `natural=coastline`), the playgrounds and pitches (`leisure=playground`, `leisure=pitch`) and the Existing_Trees, project them to metres as `fetch_place.py` does, and write the Ground_File with the OpenStreetMap attribution (ODbL), the query and the data timestamp.
3. THE app SHALL fetch nothing while it runs. THE Ground_File and the fixture SHALL be committed files.
### Requirement 3: Park trees, the spots
**User Story:** As the owner, I want the candidate spots made by a script with a fixed seed, so that anyone can make the same map again and see that we did not place them by hand.
#### Acceptance Criteria
1. `fixtures/generate_park_trees.py`, like `generate_wifi_hall.py`, SHALL make the Tree_Spots from the Ground_File with seed 1: a square grid 7 m apart whose offset comes from the seed, each grid point moved by up to 1.5 m in a direction and distance drawn from the seed.
2. A Tree_Spot SHALL be kept only when it is inside the park (not in a hole) and at least 2 m from every path centreline, building, water area or line, playground and pitch.
3. AN Existing_Tree SHALL count as already planted, so the Spacing_Rule applies to it: a Tree_Spot SHALL be left out when it is closer than 10 m to an Existing_Tree. IF that leaves a park under 150 Tree_Spots, THE next park of the design's order SHALL be taken (Requirement 2.1).
4. THE fixture `fixtures/park_trees.json` SHALL hold the Tree_Spots (ids `spot001`, ... in grid order), r = 10, the park's name and OpenStreetMap id, the drawing layers (the outline, the paths, the buildings, the water, the Existing_Trees), the generator's settings and seed, the counts of spots kept and left out for each reason, and the source with the attribution.
5. THE generator SHALL give the same file for the same Ground_File and seed, byte for byte.
### Requirement 4: Park trees in the app
**User Story:** As a visitor, I want the park map to say plainly what is real and what is placed by a script, so that I trust it.
#### Acceptance Criteria
1. Park_Trees SHALL be a Place map with one round and straight-line edges: two Tree_Spots are joined when they are closer than 10 m. IT SHALL have no walls or walking Card_Chips.
2. THE map SHALL draw the park's outline, its paths, buildings and water as the background layer, the Existing_Trees faintly, and the Tree_Spots as Points.
3. THE Map_Card SHALL say, with the park's name and the counts from the fixture: "Candidate planting spots in <park>, Minneapolis, away from paths, buildings, water, playgrounds and pitches. Two trees closer than 10 m can't both be planted. Existing trees count as planted: no spot is within 10 m of one. The spots are placed by a script, the park is real." and carry the OpenStreetMap credit.
4. ITS Map_Tag SHALL be NEW when it is released (experience spec, Requirement 33.3).
### Requirement 5: Billboards, the rule
**User Story:** As a visitor, I want a map with a rule from a real law, so that I see the question in a place I would not expect it.
#### Acceptance Criteria
1. THE Spacing_Rule of Billboards SHALL be Minnesota Statutes 173.16, subd. 4(b)(1), as read on revisor.mn.gov: no advertising device closer than 500 feet to another on the same side of the same highway facing traffic in the same direction, on an interstate highway or freeway in a zoned or unzoned commercial or industrial area, within or outside an incorporated city. 500 feet = 152.4 m.
2. THE design SHALL quote subdivision 4(b) word for word, and the Map_Card's source line SHALL name "Minnesota Statutes 173.16, subd. 4(b)(1)".
3. THE map SHALL treat every Billboard_Site as being in a commercial or industrial area and SHALL say so on the source line. IT SHALL say that local zoning and city sign rules (which subd. 5 lets replace the state spacing), the exception for signs hidden by buildings (subd. 4(c)) and back-to-back or V-type pairs are not modelled.
4. THE stretch SHALL be inside an incorporated city, so the 500 feet from an interchange rule of subd. 4(d), which is for outside incorporated cities, does not apply. THE design SHALL say so.
### Requirement 6: Billboards, the ground
**User Story:** As a visitor, I want a real freeway with an interchange, so that the map shows how the law works where roads meet.
#### Acceptance Criteria
1. THE ground SHALL be a stretch of freeway in Minneapolis from OpenStreetMap with an interchange, chosen by the rule of the design (Freeway choice) before any run, with 150 to 323 Billboard_Sites.
2. `scripts/fetch_ground.py freeway` SHALL fetch the `highway=motorway` ways in the stretch's box with their nodes, `oneway` and `ref` tags, and the city's boundary (the `admin_level=8` boundary of Minneapolis), project them to metres and write the Ground_File with the attribution, the query and the data timestamp. Ramps (`highway=motorway_link`) SHALL not carry sites.
### Requirement 7: Billboards, the sites and the edges
**User Story:** As the owner, I want the map to follow the law exactly, so that two sites are joined only when the statute says they can't both stand.
#### Acceptance Criteria
1. `fixtures/generate_billboards.py` SHALL place Billboard_Sites along the right-hand side of each one-way Carriageway, about every 50 m and a fixed distance to the right of its centreline, each facing the traffic on it. Sites SHALL be placed once per road, also where two freeways share it. A site outside the city boundary SHALL be left out.
2. TWO Billboard_Sites SHALL be joined exactly when there is a Carriageway they are both on and their Along_Distance on it is less than 152.4 m.
3. TWO Billboard_Sites on different Carriageways (the other direction, or another freeway with no shared road) SHALL never be joined, even when they are close in a straight line.
4. THE fixture `fixtures/billboards.json` SHALL hold the sites (ids `site001`, ...), the explicit edges (like the walking edges of the place maps, not r), each site's road, Carriageways, along position and facing, the drawing layer (the carriageways and the ramps), the generator's settings and seed, the counts and the source with the attribution.
5. THE generator SHALL give the same file for the same Ground_File and settings, byte for byte.
### Requirement 8: Billboards in the app
**User Story:** As a visitor, I want the billboard map to tell me the law and what it leaves out, so that I can read the result.
#### Acceptance Criteria
1. Billboards SHALL be a Place map with one round and the fixture's edges. IT SHALL have no walls or walking Card_Chips. IN the Lab, r SHALL be read-only with the note "The lines follow the law: same carriageway, under 152.4 m along it. r can't change them."
2. THE map SHALL draw the carriageways and ramps as the background layer and each site as a Point with a small mark for the way it faces.
3. THE Map_Card SHALL say, with the counts from the fixture: "Possible billboard sites along <freeways> in Minneapolis. Two signs facing the same traffic closer than 500 feet (152.4 m) along the freeway can't both stand. The sites are placed by a script, the freeways are real." ITS source line SHALL say: "Rule: Minnesota Statutes 173.16, subd. 4(b)(1). Every site is treated as commercial or industrial land; zoning and city sign rules are not modelled. Map data © OpenStreetMap contributors (ODbL)."
4. WHEN the Rule_Map_Check gives the Hybrid a quantum share of 0 in all three seeds, THE Map_Card and the Answer_Box SHALL say that in our runs the safe rules made every pick on this map before the atoms got a turn, with the reason: each carriageway is a chain of sites, and the rules solve chains on their own, and SHALL invite the visitor to open the wifi hall to watch the atoms work. A share of 0 is an honest result and SHALL be shown (honesty rule 4). Changed by the pages spec (Requirement 1): the old wording said "the atoms weren't needed on this map"; the exact text is in the pages design's "Texts" section.
5. ITS Map_Tag SHALL be NEW when it is released.
### Requirement 9: Hidden until green
**User Story:** As the owner, I want a map that is not ready to stay off the live site, so that a half-checked map never shows.
#### Acceptance Criteria
1. A Rule_Map SHALL be a Released_Map only when RULE_MAPS is on in that build and its Rule_Map_Check passes (three ok seeds, 60 s or less each, made on the same fixture), with the rules of the US_Maps (experience spec, Requirement 13.5).
2. WHILE a Rule_Map is not released, its route SHALL open the Choose_Scene (the Maps_Page; the address becomes `#/maps`, changed by the pages spec, Requirement 4.4), its card and its Map_Switcher entry SHALL not be shown, and the Results_Page SHALL not show its measured runs.
3. THE CI deploy build SHALL not set RULE_MAPS. THE release SHALL be one commit that turns it on by default.
4. NOTHING SHALL change for the other six maps: their fixtures, requests, Map_Checks and the 30 measured runs of `results.json` SHALL stay byte for byte.
### Requirement 10: Measured runs, the Results_Page and the README
**User Story:** As a visitor, I want the new maps measured like the old ones, so that their numbers are not picked.
#### Acceptance Criteria
1. EACH Rule_Map SHALL have a Rule_Map_Check in `map-checks.json`, written by `npm run check-maps -- --only park_trees,billboards`, which leaves every other entry of that file as it is.
2. EACH Rule_Map SHALL have 10 measured runs in `results.json` (seeds 1 to 10, the Measured_Defaults, all four plans), as many as each first map, made under a protocol written down before they run and kept next to the first protocol. `npm run record-results -- --add rule-maps` SHALL write only them, and `npm run record-results -- --check` SHALL make and compare all 50 runs.
3. THE Results_Page SHALL show the new runs with their own protocol, date, commit and Chromium version, once the maps are released.
4. THE README SHALL describe each Rule_Map: its rule, its sources (Requirement 1.2, the statute), what is real and what is placed by a script, what is not modelled, and the commands that make its files. FOR Billboards it SHALL say, in two sentences: inside cities, subd. 5 lets the local sign rules replace the state spacing; Minneapolis has its own, and this map follows only the state rule.
### Requirement 11: Tests
**User Story:** As the owner, I want the new data and rules tested, so that the maps follow their rules exactly.
#### Acceptance Criteria
1. pytest SHALL test the Tree_Spots on a small hand-made park: every spot inside the outline and not in a hole, at least 2 m from paths, buildings, water, playgrounds and pitches, at least 10 m from every Existing_Tree, at most 1.5 m from its grid point, the grid 7 m apart, and the same seed giving the same spots.
2. pytest SHALL test the billboard edges on a small hand-made road network (two directions, a second freeway, a shared stretch and a ramp): joined exactly when on a shared Carriageway with an Along_Distance under 152.4 m, never across Carriageways even when close in a straight line, no site on a ramp, and the sites to the right of the direction of travel.
3. pytest SHALL check the shape of both committed fixtures and that running each generator on its committed Ground_File gives the committed fixture.
4. vitest SHALL test the loaders of both fixtures, that the counts on the cards come from the fixtures, the release rule of Requirement 9 (setting off, check missing, stale or slow), and the word tests over every new text.
5. THE smoke test, in a build with RULE_MAPS on, SHALL open both maps and run Park_Trees, and check the four cards and that no request leaves the origin.
6. THE layout check SHALL cover both maps at 1366 x 768 and 375 px, with their cards and the Billboards note.
