# Implementation Plan: Rule maps
## Overview
Built on December 1, 2026, together with the first page change (experience spec, Tasks 19 to 29). A map that is not green that evening stays hidden: RULE_MAPS stays off in the deploy, and the release is one commit that turns it on. The data comes first, because the park and the freeway box are chosen by their counts before any run.
Hand-run steps (network or long):
```
python scripts/fetch_ground.py park --way 42819182 --out fixtures/ground_park_trees.json   # then the next candidates if needed (design, Park choice)
python scripts/fetch_ground.py freeway 44.955,-93.285,44.972,-93.240 --city Minneapolis --out fixtures/ground_billboards.json
npm run check-maps -- --only park_trees,billboards   # in web/, the Rule_Map_Checks
npm run record-results -- --add rule-maps             # in web/, the 20 measured runs
npm run record-results -- --check                     # in web/, all 50 runs, at the end
```
## Tasks
- [x] 1. The grounds and the generators
  - [x] 1.1 Write `scripts/fetch_ground.py`
    - `park` (the outline with holes, paths, buildings, water, playgrounds and pitches, Existing_Trees) and `freeway` (motorway ways with `oneway` and `ref`, ramps, the city boundary); one Overpass request each, projected with `fetch_place.py`'s functions, the attribution, the query and the timestamp
    - _Requirements: 2.2, 6.2_
  - [x] 1.2 Write `fixtures/generate_park_trees.py`
    - The 7 m grid with a seeded offset, the 1.5 m jitter in a disc, the clearances, the 10 m from Existing_Trees, the counts per reason, byte-for-byte output
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_
  - [x] 1.3 Write `fixtures/generate_billboards.py`
    - Road pieces, Carriageways per ref (concurrencies in both), sites every 50 m from 25 m, 10 m to the right, facing, none on ramps or outside the city; the edges per Carriageway under 152.4 m; byte-for-byte output
    - _Requirements: 7.1, 7.2, 7.3, 7.4, 7.5_
  - [x] 1.4 Test the generators
    - `scripts/test_rule_maps.py`: Properties 1 and 2 (hypothesis), the example networks, Property 3 on the committed files, the fixture shapes
    - _Requirements: 11.1, 11.2, 11.3_
- [x] 2. Choose the grounds and make the fixtures
  - Fetch the park candidates in order (design, Park choice) and take the first with 150 to 300 spots; fetch the freeway box and adjust it to 150 to 323 sites; all before any run. Write the park, its id, area and count, and the final box and count into the design's notes. Commit both Ground_Files and fixtures
  - _Requirements: 2.1, 6.1_
- [x] 3. The maps in the app
  - [x] 3.1 Add the two entries
    - `park-trees` and `billboards` in `scenes/maps.ts` (Map_Group "rules", noun, short name, NEW), the router slugs, the loaders, the background layers (outline, paths, water, faint Existing_Trees; carriageways and ramps; the facing tick), the cards and the source line, the Lab's r note on Billboards
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 8.1, 8.2, 8.3, 8.5_
  - [x] 3.2 The release gate
    - `RULE_MAPS` in `settings.ts`, `ruleListed`, `fixtureMatches` with `edges`, no card, route or Results_Page block while off; `atomsNotNeededNote` with its reason (US texts unchanged when this task was done; the wording "the atoms were not needed" was changed by the pages spec to "the safe rules made every pick here before the atoms got a turn", with an invitation to open the wifi hall)
    - _Requirements: 8.4, 9.1, 9.2, 9.3, 9.4_
  - [x] 3.3 Test the app side
    - vitest: the loaders, the card counts from the fixtures, the Map_Caption numbers, the gate with the setting off and on and the check missing, stale or slow, the US notes word for word, the word tests
    - _Requirements: 11.4_
- [x] 4. Measure
  - [x] 4.1 The Rule_Map_Checks
    - `check-maps -- --only park_trees,billboards` (the other entries byte for byte); run it
    - _Requirements: 10.1_
  - [x] 4.2 The measured runs
    - `added` in `results.json` with the protocol of the design; `record-results -- --add rule-maps` (refuses if the first 30 would change) and `--check` over all 50; the Results_Page block shown while RULE_MAPS is on; run `--add`
    - _Requirements: 10.2, 10.3_
- [x] 5. Smoke, layout and the README
  - Smoke in a build with `VITE_RULE_MAPS=1`: open both, run Park_Trees; the layout check for both at both sizes; the README section for each map with its rule, its checked sources, what is real and placed, what is not modelled and its commands (written in the release commit)
  - _Requirements: 1.2, 10.4, 11.5, 11.6_
- [x] 6. Checkpoint
  - pytest (fast and `scripts/test_rule_maps.py`), vitest, both typechecks, the build with and without `VITE_RULE_MAPS=1`, smoke and the layout check pass; the owner runs `record-results -- --check`; a map that is not green stays hidden
## Notes
- No new dependencies: the generators use the standard library, like `generate_wifi_hall.py`.
- The other six maps don't change: their fixtures, requests, Map_Checks and the first 30 measured runs stay byte for byte.
- Honesty: the quantum share is always shown, also 0%; the cards say what is real (the park, the freeway, the rule) and what is placed by a script (the candidates).
## Task Dependency Graph
```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1"] },
    { "id": 1, "tasks": ["1.2", "1.3"] },
    { "id": 2, "tasks": ["1.4", "2"] },
    { "id": 3, "tasks": ["3.1"] },
    { "id": 4, "tasks": ["3.2"] },
    { "id": 5, "tasks": ["3.3", "4.1"] },
    { "id": 6, "tasks": ["4.2"] },
    { "id": 7, "tasks": ["5"] },
    { "id": 8, "tasks": ["6"] }
  ]
}
```
