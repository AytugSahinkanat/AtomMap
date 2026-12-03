# Requirements Document

## Introduction

The experience spec turns the one-screen app into a short guided visit. A visitor chooses a map, learns how to read it, watches a run in which every flash on screen comes from the real simulation, and then reads the results. It also adds a way to try the puzzle by hand, a map of the day to come back for, the two US maps, and a lab for people who want to change the settings.

The deadline is December 4, 2026. The lab (Requirements 15 to 18) is built after the main flow and before the optional UI property tests. It stays in. If time runs short, the cuts happen inside the lab, in this order: first "Download run log" (Requirement 16.6), then the guided experiment cards (Requirement 16.5).

Requirements 26 to 38 (the look: one look in every Scene, a new first page, the map groups, the map opening and two self-hosted fonts) are built on December 1, 2026, after the code area is green, and frozen that evening.
The Engine, Worker, Competitors, Stats, Decision_Log and progress events are defined in the engine spec. The map screen, Scoreboard, Plan_Selector, export, Your_Map and Results_Page are defined in the ui spec. The Tutor (the explanation strip) is defined in the tutor spec. This spec changes how these parts are arranged and adds to them. It does not repeat them. All rules of `.kiro/steering/honesty.md` apply, and the look follows `.kiro/steering/design.md` as updated by Requirement 20.

Out of scope: accounts, a server, sharing results with other people, real hardware, other languages, sound.

## Glossary

- **Stage**: The area of the page that shows one Scene at a time.
- **Scene**: One page-like view of the Stage. There are four: Choose_Scene, Map_Scene, Run_Scene and Results_Scene.
- **Choose_Scene**: Scene 1, where the visitor chooses a map. It is the Maps_Page at `#/maps`: the eyebrow "MAPS", "Choose a map", the question line, the Map_Group tabs and the Map_Cards. Changed by the pages spec: the hero, the Path_Strip and How_It_Works moved to the Home_Page and the How_Page, and the route is `#/maps`.
- **Map_Scene**: Scene 2, the chosen map with the How_To_Read items and the run button.
- **Run_Scene**: Scene 3, the map while a run is in progress.
- **Results_Scene**: Scene 4, the finished map with the Scoreboard and the Tutor.
- **Scene_Steps**: The row "1 Choose a map, 2 Read the map, 3 Run, 4 Results" that shows which Scene is current.
- **Map_Card**: A card on the Choose_Scene that stands for one map.
- **Card_Preview**: The small live picture of a map's Points and edges inside its Map_Card.
- **Card_Chips**: The small setting controls inside a Map_Card (walls on or off, walking or straight line, r).
- **How_To_Read**: The three short icon items of the Map_Scene that explain a dot, a line and the run.
- **Container_Transform**: The transition in which the Card_Preview grows into the map box of the Map_Scene.
- **Map_Entrance**: The short entrance played when a map is opened from outside the map flow without a Map_Card (see Requirement 4.7): a folded paper map draws itself and an amber map pin drops onto it (no magnifying glass), and "OPENING " and the map's name settle in under it.
- **Lab_Choice_Page**: The Content_Page at `#/lab`, "Choose a map for the lab": the Maps_Page's tabs and cards, where a card opens that map's lab with the lab entrance. It is where every way into the lab goes that is not inside a map.
- **Run_Number**: The Seed of a run as the visitor sees it, for example "Run #4821".
- **Group**: A Tile part that one Simulator call runs, as in the engine spec (at most 10 Points).
- **Shots_Event**: A new progress event with the repaired shots of one Simulator call: for each shot, the Points of the Group that are kept after repair.
- **Atom**: A Point of the Group on the atoms, drawn as a glowing sphere while its Group is simulated.
- **Blockade_Halo**: A circle of radius r/2 around an Atom. Two halos overlap exactly when the two Points are closer than r, so they cannot both light up.
- **Laser_Sweep**: A band of light that passes over the Group while it is simulated.
- **Shot_Replay**: The fast replay of the Shots_Event of a Group: the Atoms kept in each shot flash, and each Atom's glow builds up to its real frequency.
- **Shot_Histogram**: A small bar chart of how often each Atom of the Group was kept, filled in during the Shot_Replay.
- **Hand_Pick**: The set of Points the visitor picks by hand on a map.
- **Clash**: Two Points of the Hand_Pick that are joined by an edge.
- **Valid_Picks**: The Points of the Hand_Pick that are in no Clash.
- **Free_Points**: The Points that are not in the Hand_Pick and have no edge to any Point of the Hand_Pick, so each one could still be added alone without a Clash.
- **You_Line**: The line on the Results_Scene with the visitor's Valid_Picks for that map, for example "You: 23".
- **Daily_Map**: A map made from the UTC date, the same for every visitor on that date.
- **Daily_Seed**: The number made from the UTC date that builds the Daily_Map and is its Run_Number.
- **Local_Progress**: The visitor's best Valid_Picks per Daily_Map and the streak of days played, kept in the browser's localStorage.
- **Streak**: The number of UTC days in a row, up to today, on which the visitor made a Hand_Pick or a run on the Daily_Map.
- **US_Maps**: The two place maps "San Francisco bus stops (Mission)" (fixture `place_sf_bus_stops.json`) and "New York bike-share stations (Greenwich Village)" (fixture `place_nyc_bike_share.json`).
- **Map_Check**: A committed measurement of a place map in the built site: seeds 1, 2 and 3, the time of each run with all four plans, and the quantum share of each plan. Every run is reported, and none is rerun.
- **Daily_Check**: A committed measurement of the Daily_Map in the built site for the fixed dates 2026-12-01 to 2026-12-10: for each date one run with its Daily_Seed, the time with all four plans and the four totals. Every run is reported, and none is rerun.
- **Tangled_Cluster**: The part of the Daily_Map with 8 to 12 Points in which the order of picks matters: under the Rule_Pick_Process, at least two different final counts can be reached.
- **Rule_Pick_Process**: Repeat until no Point is left: apply the Classical_Rules (the simplicial rule) until no rule pick is possible, then pick any one of the Points left and remove its neighbours. It is the shape of every loop-based plan, with any choice of the non-rule picks.
- **Simulator_Ready**: The state in which the Worker has loaded the Engine and the Simulator and can start a run.
- **Lab**: The optional full-screen view for changing the settings of a run and comparing runs.
- **Lab_Settings**: An optional `settings` object in the Engine request with `shots` and `top_share` only.
- **Measured_Defaults**: The settings of every measured run: no `settings` object, which means 100 shots per Group and a Top_Group share of 40%.
- **Lab_Run**: A run started from the Lab.
- **Lab_History**: The table of the Lab_Runs of the current visit.
- **Lab_Label**: The text "Lab settings: shots N, top group P%. Not the measured defaults." shown on every Lab_Run result.
- **Engine**, **Worker**, **Point**, **Round**, **Tile**, **Competitor**, **Quantum_Share**, **Result_Label**, **Stats**, **Seed**, **Classical_Rules**, **Top_Group**: As defined in the engine, ui and tutor specs.
- **Scoreboard**, **Plan_Selector**, **Tutor**, **Your_Map**, **Point_Limit**, **Results_Page**, **Results_File**, **Hero_Map**, **Place_Preset**, **Street_Fixture**: As defined in the ui and tutor specs.

- **Look_Tokens**: The CSS custom properties in `web/src/style.css` for the Plate, the Surface, the Glass, the Grain, the Page_Ground and the buttons (Requirement 26). Every Scene uses them instead of one-off values.
- **Plate**: The background behind every canvas that shows data: two soft colour glows, the 24 px grid and a dark vertical gradient, with a soft vignette at the edges.
- **Surface**: The background of every card and panel: a dark vertical gradient, a thin light border and a 1 px light line inside its top edge.
- **Glass**: A see-through dark layer, with a blur of what is behind it where the browser supports it, for text that sits on a Plate.
- **Grain**: A faint noise texture over each Scene, drawn from an inline SVG. It makes no request.
- **Page_Ground**: The 1 px rails left and right of the content column, the 1 px line and the two + ticks at the start of each section, and the faint hatch outside the rails, on each Content_Page (Home_Page, How_Page, Maps_Page and Measured_Page). Changed by the pages spec: it was on the Choose_Scene and the Results_Page.
- **Top_Bar**: The bar at the top of every Scene and every Content_Page (not the Lab or the Code_Area, which have their own bars): the Brand_Mark, the Wordmark, the Tag_Line (the four Content_Pages only), the Scene_Steps (map Scenes only) and the Nav. Changed by the pages spec: the Tag_Line shows on the Home_Page, How_Page, Maps_Page and Measured_Page, and the Measured_Page uses this one Top_Bar.
- **Brand_Mark**: The logo: one atom's blockade, drawn as a dashed ring in accent purple around a lit teal atom, a dark outlined atom inside the ring and a second lit teal atom outside it. Also the site's `favicon.svg`.
- **Wordmark**: "AtomMap" in Space Grotesk 500.
- **Tag_Line**: "SIMULATED ATOMS · REAL MAPS" in the monospace font.
- **Nav**: The links Maps, How it works, Lab, Code (only while CODE_AREA is on) and What we measured, in a Glass pill. Changed by the pages spec: "How it works" is new, and Maps goes to `#/maps`.
- **Released_Map**: A map that the Choose_Scene lists. A US_Map is released only while its Map_Check passes (Requirement 13.5). Park trees and billboards are not released yet.
- **Hero_Ring**: The six atoms on a Plate on the Home_Page (pages spec; it was the Choose_Scene) that replay the Hero_Shots.
- **Hero_Shots**: The committed file `web/public/hero-shots.json`: 100 shots of the Code_Area's "Six atoms in a ring" program, recorded natively from Braket's local AHS simulator with a fixed seed, with the program's numbers and the package versions.
- **Follow_Atom**: The state of the Hero_Ring in which one atom is selected and the replay walks only through the recorded shots in which that atom lit up.
- **Path_Strip**: The three "your path" cards under the hero, with counts of what the visitor did in this browser.
- **Home_Store**: The localStorage entry `atommap.home.v1`: the Released_Maps with a finished run in this browser, the experiment cards done, the last map with a finished run, and the selected Map_Group.
- **How_It_Works**: The section with four steps as tabs and, for each step, a Plate with Kadıköy drawn from real data. Changed by the pages spec: it is the body of the How_Page at `#/how`, not a section of the Choose_Scene.
- **How_File**: The committed file `web/public/how-it-works.json`: one group of the measured Kadıköy run with Run_Number 1 (its points and their real frequencies), the picks of the four plans, their totals and their Quantum_Shares, recorded in the built site.
- **Map_Group**: One of the three tabs of the maps section: "Real places", "Spacing rules" and "Your own".
- **Map_Tag**: The small label on a Map_Card: MEASURED, NEW, YOURS or DAILY. A Map_Tag is a label. A Card_Chip is a setting.
- **Map_Switcher**: The menu behind the map's name in the Map_Scene and the Results_Scene, with the Released_Maps in their Map_Groups.
- **Map_Opening**: The map drawing itself from its own data, from the centre outward, the first time a map opens in a visit.
- **Map_Caption**: The Glass caption at the top left of the map box during the Map_Opening, with the map's name, its point count and its edge count.
## Requirements

### Requirement 1: Scenes and routes

**User Story:** As a first-time visitor, I want the app to move through a few clear pages, so that I always know where I am and what to do next.

#### Acceptance Criteria

1. THE Stage SHALL show exactly one Scene at a time: Choose_Scene, Map_Scene, Run_Scene or Results_Scene.
2. THE UI SHALL give each Scene its own hash route: `#/maps` for the Choose_Scene, `#/map/<map>` for the Map_Scene, `#/map/<map>/run` for the Run_Scene and `#/map/<map>/results` for the Results_Scene, where `<map>` is the map's slug.
3. WHEN the visitor uses the browser's back or forward button, THE UI SHALL show the Scene of the new route.
4. IF the route names a Run_Scene or Results_Scene for which no run of this visit exists, THEN THE UI SHALL show the Map_Scene of that map, and IF the map slug is not a Released_Map, THEN THE UI SHALL show the Choose_Scene and replace the address with `#/maps`. IF the hash names no route or an unknown map slug, THEN THE UI SHALL show the Home_Page and replace the address with `#/`. Changed by the pages spec (Requirements 4.3 and 4.4): `#/` is the Home_Page, and the Choose_Scene is at `#/maps`.
5. WHEN the visitor leaves the Run_Scene through the back button while a run is in progress, THE UI SHALL stop that run and show the Map_Scene.
6. THE route `#/results` SHALL keep showing the Results_Page, and every Scene SHALL keep its link to it.
7. THE Scene_Steps SHALL be shown on the Map_Scene, the Run_Scene and the Results_Scene, with the current Scene marked in text and by its look, and SHALL NOT be shown on the Choose_Scene.
8. WHEN a Scene opens, THE UI SHALL move the keyboard focus to that Scene's heading and announce its name in a polite live region.

### Requirement 2: Choose a map

**User Story:** As a first-time visitor, I want to see all maps at once and start with one click, so that I can pick the one that interests me.

#### Acceptance Criteria

1. THE Choose_Scene SHALL fill the Stage with the title "Choose a map", one line that states the question every map asks (how many points can be picked when no two that are too close may both be picked), and the Map_Cards.
2. THE Choose_Scene SHALL show one Map_Card for each of: the wifi hall, Kadıköy cafés, the two US_Maps, Your_Map, and the Daily_Map (Requirement 11).
3. EACH Map_Card SHALL show its map's name, a one-line description, a Card_Preview drawn from the map's own Points and edges, and its Card_Chips: walls on or off for the wifi hall, walking or straight line for the place maps, and r for Your_Map.
4. WHEN the visitor changes a Card_Chip, THE Card_Preview SHALL redraw with the new edges, and THE choice SHALL be kept when the Map_Scene of that map opens.
5. WHEN the visitor activates a Map_Card outside its Card_Chips (click, tap, Enter or Space), THE UI SHALL open the Map_Scene of that map without any further button.
6. THE Map_Cards SHALL be operable by keyboard, with one tab stop per card plus one per Card_Chip, and each card SHALL have a text label that names the map and its point count.
7. THE Map_Card of each US_Map SHALL show the note of Requirement 13.4.

### Requirement 3: Read the map

**User Story:** As a first-time visitor, I want three short hints instead of a paragraph, so that I understand the map at a glance.

#### Acceptance Criteria

1. THE Map_Scene SHALL show the chosen map, its label line (as in the ui spec, for example "Wifi hall, 70 access points. Results are a simulation."), its distance toggle, the run button, the Hand_Pick controls (Requirement 9) and the How_To_Read items.
2. THE How_To_Read items SHALL be exactly three, each one short line with a small icon: a dot is a place you could pick; a line means the two are too close, so only one of the two can be picked; run it and watch the atoms.
3. THE Map_Scene SHALL NOT show the Tutor's idle paragraph. The Tutor SHALL appear on the Results_Scene as in the tutor spec.
4. THE Map_Scene of a place map SHALL show the "© OpenStreetMap contributors" attribution with the licence link, and the source and fetch date from the Street_Fixture, as in the ui spec.
5. THE Map_Scene of a US_Map SHALL show the map's story line from its fixture.

### Requirement 4: Transitions

**User Story:** As a visitor, I want the pages to change smoothly and calmly, so that the app feels polished without getting in my way.

#### Acceptance Criteria

1. WHEN a Scene changes, THE outgoing Scene SHALL fade out while it scales down slightly and blurs, in about 260 ms.
2. WHEN a Scene opens, ITS parts SHALL come in one after another, each fading in while it rises about 14 px, in about 460 ms each, 60 ms apart, with an ease-out curve and no overshoot or bounce.
3. WHEN a Map_Card opens its Map_Scene, THE Card_Preview SHALL grow smoothly into the map box of the Map_Scene (Container_Transform, about 520 ms), and the map SHALL appear inside it. This holds for every card, also for a place map whose data is still loading (its box is on screen as an empty plate meanwhile).
4. WHILE a transition runs, THE UI SHALL ignore clicks, taps and key presses that would start another transition or a run.
5. WHERE the visitor's system sets `prefers-reduced-motion: reduce`, THE UI SHALL switch Scenes at once, with no fade, scale, blur, rise or Container_Transform.
6. EVERY transition SHALL end in the same final layout as a switch without motion.
7. WHEN a map is opened from outside the map flow with no Map_Card under the click (the home page buttons and the Path_Strip, the Nav, the address bar or a fresh load of `#/map/<slug>`, Your map and Today's map included), THE UI SHALL first play the Map_Entrance: the screen fades to the map ground in about 200 ms, a folded paper map draws itself (its outline and fold lines draw on in violet, teal land shapes fill in, a magnifying glass glides over it and an amber map pin drops in where it stops) with "OPENING " and the map's name in upper case under it, the Map_Scene is put in place under that cover, and the layer fades out in about 240 ms while the map comes in, about 1 s in all, calm, with no bounce. The layer SHALL be `aria-hidden`, focus and the announcement SHALL be as for any Map_Scene, and the Map_Scene SHALL NOT be visible before the layer is fully opaque.
8. THE Map_Entrance SHALL NOT play for a click on a Map_Card (its Container_Transform stays as it is), for a move inside the map flow (Map, Run and Results Scenes, and the Map_Switcher), for a lab address (the lab entrance plays alone), or WHERE the visitor's system sets `prefers-reduced-motion: reduce` (the map appears at once). The Map_Opening plays after it for the same ways in as before.

### Requirement 5: Run numbers instead of seeds

**User Story:** As a first-time visitor, I want to press Run without being asked for a "seed", and to see that results vary, so that I am not stopped by jargon.

#### Acceptance Criteria

1. THE Map_Scene and the Results_Scene SHALL NOT show a seed input.
2. WHEN the visitor presses Run on a map other than the Daily_Map, THE UI SHALL choose the Run_Number itself, as a random integer from 1 to 9999 drawn by the browser.
3. WHEN a run finishes, THE Results_Scene SHALL show its Run_Number as "Run #N" and a "Repeat this run" control that starts a new run with the same Run_Number, map and settings.
4. THE "Run again" control of the Results_Scene SHALL start a new run with a new random Run_Number.
5. ON the Daily_Map, THE Run_Number SHALL always be the Daily_Seed, and "Run again" SHALL be replaced by "Repeat this run".
6. THE seed input SHALL exist only in the Lab, with the note "Same number, same result."
7. THE exports (ui spec Requirement 7) SHALL keep writing the Seed, which is the Run_Number.

### Requirement 6: Engine shots event

**User Story:** As a UI developer, I want the Engine to send the real repaired shots of each Group, so that the run animation replays real data and invents nothing.

This is an Engine prerequisite of Requirement 7. The Engine spec is updated by the first task of this spec.

#### Acceptance Criteria

1. WHEN a real Simulator call of a Group finishes, THE Engine SHALL send a Shots_Event right after that Group's `frequencies` event, with the Competitor, the Round, the step, the Group's Point ids in Group order and, for each shot, the indexes into that list of the Points kept after repair.
2. THE Shots_Event SHALL list the same shots, in the same order, that the frequencies of that Group were computed from, so that for every Point the share of shots that keep it equals its frequency in the `frequencies` event.
3. THE Engine SHALL make no random draw for the Shots_Event that it does not also make without it.
4. THE Engine SHALL NOT send a Shots_Event for a cache hit or a single-Point part, the same as for the `frequencies` event.
5. FOR ALL generated requests, THE Engine SHALL return the same result text with progress events enabled as with them disabled (the existing emit property, extended to the Shots_Event).

### Requirement 7: The run, shown from real data

**User Story:** As a visitor, I want to watch the atoms work on each group, so that I see what the quantum part actually does.

#### Acceptance Criteria

1. WHILE a run is in progress, THE Run_Scene SHALL draw the Hybrid Competitor's events only, as the ui spec does now.
2. WHEN a `simulate` event arrives, THE Run_Scene SHALL draw the Points of its Group as Atoms with their Blockade_Halos of radius r/2 in map units, and a Laser_Sweep over the Group.
3. WHEN the Shots_Event of that Group arrives, THE Run_Scene SHALL play its Shot_Replay: in each replayed shot exactly the Atoms kept in that shot flash, each Atom's glow rises to (shots that kept it so far) / (shots replayed so far), and the Shot_Histogram shows the same counts.
4. WHEN the Shot_Replay ends, EACH Atom's glow and bar SHALL equal its frequency in the `frequencies` event of that Group.
5. WHEN an atom pick event arrives, THE picked Atom SHALL collapse into a locked Point with a pulse and its `removed` neighbours SHALL fade, and WHEN a rule pick arrives, THE Point SHALL lock with the short pulse of the ui spec.
6. THE Run_Scene SHALL draw nothing that has no event behind it: no extra shots, no made-up frequencies, no halo for a Point that is not in the current Group.
7. THE speed control and the skip button SHALL keep working, and skip SHALL end in the same final state as a full replay.
8. WHERE `prefers-reduced-motion: reduce` is set, THE Run_Scene SHALL NOT step round by round and SHALL have no "Next round" and no "Skip to the end". IT SHALL show only the status line of the run (text, no sweep, flashes, pulses or fades), and THE Results_Scene SHALL come when the run is done, with the same results as with normal motion (changed after the QA report, by the owner's decision).
9. IF a Group has no Shots_Event (for example a cached Group), THEN THE Run_Scene SHALL show its frequencies without a Shot_Replay and say "results reused from an earlier step" in the status line.

### Requirement 8: Results scene

**User Story:** As a visitor, I want the results on their own page, so that the scoreboard and the explanation have room.

#### Acceptance Criteria

1. THE Results_Scene SHALL show the finished map, the Scoreboard with the Plan_Selector, the Tutor, the You_Line when there is a Hand_Pick (Requirement 10), the Run_Number controls of Requirement 5, the export buttons and the "Open the lab" button of Requirement 15.
2. THE Scoreboard SHALL keep every rule of the ui spec: four equal cards, Quantum_Share always shown, splits and skipped Tiles always shown, the Result_Label, the citation and "One run proves nothing."

### Requirement 9: Try it yourself

**User Story:** As a visitor, I want to try the puzzle by hand, so that I feel how hard it is before the atoms do it.

#### Acceptance Criteria

1. ON the Map_Scene of any map, THE visitor SHALL be able to add a Point to the Hand_Pick or remove it by clicking or tapping it, or by pressing Enter or Space on it in the accessible Point list.
2. THE Map_Scene SHALL draw the Points of the Hand_Pick with a distinct mark, and the Points in a Clash in red together with the edge between them, with shape or line style as well as colour.
3. THE Map_Scene SHALL show the number of Valid_Picks and, when it is not 0, the number of Clashes, and a hint with the number of Free_Points: "You could still add N more without a clash." or, when N is 0, "No point can be added without a clash."
4. THE Map_Scene SHALL offer a "Clear my picks" control.
5. THE Hand_Pick SHALL be kept per map and per distance setting until the visitor clears it or the page is reloaded, and changing the distance setting SHALL show that setting's own Hand_Pick.
6. ON Your_Map, WHILE the Hand_Pick mode is on, a click SHALL pick or unpick a Point instead of adding or removing one, and THE Map_Scene SHALL offer one toggle "Edit points / Pick points" to switch between the two.
7. THE Valid_Picks, Clashes and Free_Points SHALL be computed from the same edges that the run request uses.

### Requirement 10: Your pick next to the four plans

**User Story:** As a visitor, I want to see my own count next to the four plans, so that I can compare without being told I won or lost.

#### Acceptance Criteria

1. WHEN a run finishes on a map with a non-empty Hand_Pick for the same distance setting, THE Results_Scene SHALL show the You_Line "You: N" with N the Valid_Picks, followed by "(K clashes not counted)" when there are Clashes.
2. THE You_Line SHALL be shown next to the Scoreboard, outside the four cards, and SHALL NOT change the look of any card.
3. THE You_Line and every text about it SHALL use neutral words only, and SHALL NOT contain "beat", "win", "winner", "won", "lose", "lost", "better", "worse" or "best".
4. THE Tutor SHALL NOT mention the Hand_Pick.

### Requirement 11: Map of the day

**User Story:** As a returning visitor, I want a new small map every day, the same for everyone, so that I have a reason to come back and can compare fairly.

#### Acceptance Criteria

1. THE UI SHALL build the Daily_Map from the Daily_Seed of the current UTC date, so that every visitor sees the same Points, edges, r and Run_Number on that date.
2. THE Daily_Seed SHALL be the integer YYYYMMDD of the UTC date.
3. THE Daily_Map SHALL have between 30 and 40 Points, no more than the Point_Limit, in its own drawing area of 120 × 80 m with r = 10 m (larger than Your_Map's 90 × 60 m), and SHALL contain at least one chain (a path the Classical_Rules can solve), at least one ring of 4 to 6 Points in which no Point is simplicial (a part the Classical_Rules alone cannot finish), and exactly one Tangled_Cluster. No edge SHALL join two of its parts.
4. THE Daily_Map SHALL be different for different dates (at most 1 equal map pair in 366 consecutive dates).
5. THE Choose_Scene SHALL show the Daily_Map as its own Map_Card titled "Today's map" with the date, and the Map_Card SHALL show the Local_Progress when there is any.
6. THE Daily_Map SHALL run in Place mode with one Round and straight-line edges, with the Run_Number fixed to the Daily_Seed (Requirement 5.5).
7. THE Tangled_Cluster SHALL have 8 to 12 Points, be connected, take one or two slots of the Daily_Map, and reach at least two different final counts under the Rule_Pick_Process, checked by trying every choice of non-rule picks.
8. NO text of the app SHALL promise or suggest that the plans or the visitor get different counts on the Daily_Map. THE UI SHALL only show the numbers of the run.
9. THE Daily_Check SHALL be made with `npm run check-maps` for the dates 2026-12-01 to 2026-12-10, fixed before measuring, and SHALL report every run. Each run with all four plans SHALL take 60 seconds or less in the built site. IF a run takes longer, THEN THE check SHALL report it as over the limit and change nothing, so that the owner and the developer look at the numbers before any change to the Daily_Map.

### Requirement 12: Local progress

**User Story:** As a returning visitor, I want my best count and my streak remembered on this device, so that I see my progress without an account.

#### Acceptance Criteria

1. WHEN the visitor's Valid_Picks on a Daily_Map are higher than the stored best for that date, THE UI SHALL store the new best in localStorage.
2. WHEN the visitor makes a Hand_Pick or a run on the Daily_Map, THE UI SHALL mark that UTC date as played and update the Streak.
3. THE UI SHALL wrap every localStorage read and write in a try/catch, and IF localStorage is missing, full or blocked, or holds data of the wrong shape, THEN THE UI SHALL work as without Local_Progress and show no error to the visitor.
4. THE UI SHALL send nothing to any server. Local_Progress SHALL never leave the browser.
5. THE Local_Progress SHALL keep at most the last 60 dates.

### Requirement 13: The two US maps

**User Story:** As a visitor, I want two real US maps next to Kadıköy, so that I see a case where the rules alone are enough.

#### Acceptance Criteria

1. THE UI SHALL offer the US_Maps as place maps, each loaded from its committed fixture, with its name, its r from the fixture (244 m and 305 m), its walking edges, its story line and its source, and the "© OpenStreetMap contributors" attribution with the licence link.
2. THE fixture loader SHALL read r and the walking limit from each fixture, and SHALL NOT assume 150 m.
3. NO text, file name, fixture value or export of the app SHALL contain an operator or brand name of the two US systems.
4. WHERE the Map_Check of a US_Map shows that the rules made every pick (Quantum_Share 0% for the Hybrid) in all three seeds, THE Map_Card and the Map_Scene of that map SHALL say so in plain words: in our runs the safe rules made every pick on this map before the atoms got a turn, because the stops or stations line up along streets and the rules solve such chains on their own, and the text invites the visitor to open the wifi hall to watch the atoms work. The text SHALL read as a contrast with the hall and Kadıköy, not as a failure. Changed by the pages spec (Requirement 1): the old wording "the atoms were not needed" is gone; the exact texts are in the pages design's "Texts" section.
5. THE text of Requirement 13.4 SHALL be taken from the committed Map_Check, and SHALL NOT be shown for a map whose Map_Check is missing, is for another version of the fixture, or does not show 0% in all three seeds.
6. A US_Map SHALL be shown in the app only when its Map_Check shows that seeds 1, 2 and 3 each finished all four plans in 60 seconds or less in the built site. This rule was fixed before measuring. THE Map_Check SHALL be made again after every new fetch of a US fixture, and SHALL report every run.
7. THE Results_Page SHALL stay as it is, and SHALL add one sentence that its measured protocol covers the wifi hall, the sparse wifi hall and Kadıköy only.

### Requirement 14: Map data fixes

**User Story:** As the project owner, I want clean names in the US fixtures, so that no brand appears and stops at one crossing become one point.

These fixes are done before this spec's other tasks, so that the owner can rerun both fetches.

#### Acceptance Criteria

1. WHEN `scripts/fetch_place.py` builds a bike_share fixture, IT SHALL remove an operator or brand prefix before the station name, and SHALL stop without writing a file when an operator or brand word is still in a name.
2. WHEN `scripts/fetch_place.py` merges bus stops, IT SHALL treat a crossing with its streets in the other order as the same name ("Mission Street & 16th Street" and "16th Street & Mission Street"), with all stops of a group still within 40 m of each other.
3. THE CI engine job SHALL run `scripts/test_fetch_place.py`.

### Requirement 15: Opening and leaving the lab

**User Story:** As a curious visitor or a developer, I want a separate lab that feels like a lab, so that I can dig in without cluttering the normal visit.

#### Acceptance Criteria

1. THE Results_Scene SHALL show an "Open the lab" button with a small flask icon, and THE Lab SHALL be closed by default and reachable only through that button or its route `#/map/<map>/lab`.
2. WHEN the visitor opens the Lab, THE UI SHALL play the lab entrance in about 1 second: the screen fades to the darker lab colour, a line drawing of an Erlenmeyer flask appears in the middle (accent purple outline, teal liquid), the liquid rises, three small teal bubbles float up, and "ENTERING THE LAB" settles in under it.
3. AFTER the entrance, THE Lab SHALL fill the screen with a darker background and a faint measurement grid, monospace labels, three columns (instruments with controls, the map, readouts) whose panels rise in one after another, and a top bar with a small flask icon, the text "ATOMMAP LAB · <map name> · RUN <n>" and the text "Lab settings, not the measured defaults."
4. EACH panel title SHALL have a small line icon (flask, sliders, test tubes or gauge), drawn as inline SVG in the steering palette or taken from an open icon set whose licence is noted in the repository, with no new dependency.
5. WHEN the visitor presses "Leave the lab" or Escape, THE Lab panels SHALL fade out and the Results_Scene SHALL come back in, with the focus on the "Open the lab" button.
6. WHEN the Lab opens, THE focus SHALL move to the Lab's heading.
7. WHERE `prefers-reduced-motion: reduce` is set, THE Lab SHALL open and close at once, with no entrance animation.
8. THE Lab motion SHALL have no bounce and nothing cartoonish.

### Requirement 16: Lab controls

**User Story:** As a curious visitor, I want to change a few settings and see what happens, so that I learn what each part of the method does.

#### Acceptance Criteria

1. THE Lab SHALL offer, each with a short plain instruction next to it: the Run_Number as a seed input with the note "Same number, same result.", the map's r, the shots per Group (integer, 10 to 200, default 100) and the Top_Group share (10% to 100%, default 40%), and a "Run again" button.
2. IF a typed value is outside its range or not a number, THEN THE Lab SHALL show a plain-words message next to that control and SHALL NOT start a run.
3. WHERE the map uses walking edges, THE r control SHALL be read-only with the note that the walking distances were measured on the streets for that r, and that switching to straight line allows changing it.
4. THE Lab SHALL show the Lab_History: one row per Lab_Run of this visit, with the Run_Number, r, shots, Top_Group share, the four totals and the Hybrid's Quantum_Share, in the order they were made.
5. THE Lab SHALL show a few guided experiments as short cards, each with one sentence of what to try and one of what to look for, at least: change the seed (one run proves nothing); 10 shots (the atoms' advice gets noisier); Top_Group 100% (pick at random among all points); Top_Group 10% (always follow the strongest atom); a bigger r (more lines, more tangles, more work for the atoms). Activating a card SHALL set its controls and SHALL NOT start a run by itself.
6. THE Lab SHALL offer "Copy request" (the exact JSON text sent to the Engine for the shown run) and "Download run log" (all progress events and the result of that run as one JSON file).
7. THE Lab SHALL show a "For developers" box that says the Engine is a Python package, shows how to call `atommap.api.run` with a request in a few lines, and links to the README.
8. THE Lab readouts SHALL show, for the shown run, the four totals, the Quantum_Share of each plan, splits and skipped Tiles, all from that run's result.

### Requirement 17: Engine lab settings

**User Story:** As a developer, I want the Engine to accept a small optional settings object, so that the Lab can change shots and the Top_Group share without changing the measured defaults.

#### Acceptance Criteria

1. THE Engine SHALL accept an optional `settings` object in the request with only the keys `shots` (integer, 10 to 200) and `top_share` (number, 0.1 to 1.0).
2. IF `settings` has another key, a value of the wrong type or a value outside its range, THEN THE Engine SHALL return a ValidationError with a plain message that names the key and the allowed values.
3. WHEN `settings` is absent, THE Engine SHALL behave exactly as before this spec.
4. FOR ALL generated requests, THE result text with no `settings` SHALL equal the result text with `settings` `{"shots": 100, "top_share": 0.4}` (defaults property).
5. THE `shots` setting SHALL set the number of shots of every Simulator call of the run, and THE `top_share` setting SHALL be passed to every loop-based Competitor of the run (Hybrid, Annealing_Rules, Coin_Flip_Rules), so that the four Competitors keep running under the same conditions. Coin_Flip_Rules has no ranking and already picks among all remaining Points, so `top_share` does not change its picks; this is its definition and is not changed.
6. THE measurement scripts and the Results_Page SHALL always use the Measured_Defaults, and `web/scripts/record-results.mjs` SHALL refuse a request with a `settings` object.
7. THE recorded Tutor runs in `web/test-data/tutor` SHALL still reproduce exactly from the native Engine without `settings`.

### Requirement 18: Lab results are labelled

**User Story:** As a visitor, I want every lab result to say that it used other settings, so that I never mistake it for a measured result.

#### Acceptance Criteria

1. EVERY Lab_Run result SHALL show the Lab_Label on the Scoreboard and on the first line of the Tutor, and in both exports.
2. THE Tutor SHALL keep using only the numbers of that run, also for a Lab_Run.
3. THE Lab_Label SHALL be shown even when the Lab settings equal the defaults, because a Lab_Run may also change the seed or r.
4. WHEN the visitor leaves the Lab after a Lab_Run, THE Results_Scene SHALL show that Lab_Run with its Lab_Label until a normal run replaces it.

### Requirement 19: README

**User Story:** As a developer, I want to know how to use the Engine and how to add my city, so that I can build on AtomMap.

#### Acceptance Criteria

1. THE README SHALL have a section "Build on AtomMap" with the request and result format and a Python example of about 10 lines that calls `atommap.api.run`.
2. THE README SHALL have a section "Add your city" with one `scripts/fetch_place.py` command for each `--kind`.
3. EVERY command and code example in these sections SHALL be run once in this repository before it is written down.

### Requirement 20: Steering update

**User Story:** As the project owner, I want the motion rule written down, so that the rich animation stays honest.

#### Acceptance Criteria

1. THE `.kiro/steering/design.md` SHALL say that motion may be rich when it shows real data, SHALL never be decoration or show made-up data, and that reduced motion always works.
2. THE `.kiro/steering/design.md` SHALL list the new transition timings of Requirement 4, the lab look of Requirement 15 (darker background, faint grid) and that the Lab, and only the Lab, may use the system monospace font stack (no web fonts).

### Requirement 21: Layout and accessibility

**User Story:** As a visitor on a laptop or a phone, I want every Scene to fit and work, so that I can use the app anywhere.

#### Acceptance Criteria

1. EVERY Scene and the Lab SHALL fit a 1366 x 768 viewport (inner size) without vertical page scroll, in every state of the layout check.
2. EVERY Scene and the Lab SHALL work at a 375 px wide viewport without horizontal scroll, with every control reachable.
3. EVERY control SHALL be reachable and operable by keyboard with a visible focus indicator and a text label, as in the ui spec.
4. THE Atoms, Blockade_Halos, Hand_Pick marks and Clash marks SHALL use shape or line style as well as colour.

### Requirement 22: Tests

**User Story:** As a developer, I want the new parts tested, so that the numbers on screen are trustworthy.

#### Acceptance Criteria

1. THE existing Tutor, Results_Page and Engine properties SHALL keep passing.
2. THE Engine SHALL have tests that the Lab_Settings are validated with plain errors, a property that no `settings` and the default `settings` give the same result text, a property that the Shots_Event matches the `frequencies` event of the same Group, and the existing emit property extended to the Shots_Event.
3. THE UI SHALL have a property test that the Valid_Picks, Clashes and Free_Points equal a brute-force count on small random maps.
4. THE UI SHALL have tests that the Daily_Map is the same for the same date, differs across dates, and meets Requirements 11.3 and 11.7 for every date of a full year.
5. THE UI SHALL have tests that Local_Progress survives a localStorage that throws, is missing or holds wrong data, and that the app still works.
6. THE UI SHALL have a test that the Shot_Replay end state equals the `frequencies` event, and that skip and a full replay end in the same state.
7. THE layout check SHALL cover every Scene and the Lab at 1366 x 768 and at 375 px.
8. THE UI SHALL have a test that the You_Line and the Lab texts contain no banned word.

### Requirement 23: Loading in the background

**User Story:** As a first-time visitor, I want to see the maps right away instead of a 30-second loading screen, so that I can look around and try the puzzle by hand while the simulator loads.

This replaces the Loading_Screen of the ui spec (its Requirement 1) in the normal flow.

#### Acceptance Criteria

1. WHEN the page opens, THE UI SHALL show the Choose_Scene at once and start loading the Engine in the Worker in the background.
2. THE Map_Cards, the Card_Previews, the Map_Scene and the Hand_Pick SHALL work before Simulator_Ready.
3. WHILE the Simulator is not ready, THE run button of the Map_Scene SHALL be disabled, SHALL show the loading progress (the percent and the plain-words stage of the Worker's progress events, as on the old Loading_Screen), and THE Map_Scene SHALL show the hint "Try it by hand while the simulator gets ready."
4. WHEN Simulator_Ready is reached, THE run button SHALL become enabled and say "Run", and the hint SHALL go away, with a polite announcement for screen readers.
5. IF loading fails, THEN THE run button SHALL stay disabled and THE Map_Scene SHALL show the error in plain words, as the old Loading_Screen did, and the Choose_Scene, the Map_Cards and the Hand_Pick SHALL keep working.
6. THE Results_Page SHALL keep working without waiting for the Worker.

### Requirement 24: The answer box
**User Story:** As a visitor, I want the results to answer the map's question in plain words, so that I do not have to work out the answer from four cards.
#### Acceptance Criteria
1. WHEN a run finishes, THE Results_Scene SHALL show the Answer_Box with the headline "Answer: you can pick N of these M <noun>, with no two <rule>.", with <noun> and <rule> from the map: "cafés" and "within a 150 m walk" (or "closer than 150 m" in a straight line) on Kadıköy, "bus stops" and "stations" with their own r on the US_Maps, "points" and "closer than r m" on Your_Map and the Daily_Map.
2. ON the channel plan, THE headline SHALL read "Answer: N of M access points get a 2.4 GHz channel: a on channel 1, b on 6, c on 11. The other K use 5 GHz only."
3. N SHALL be the size of the Answer_Set. THE UI SHALL check each plan's sets against the edges of the run request (no edge inside a Round's set, no Point in two Rounds, the count equal to the plan's total) and SHALL count only plans that pass. A plan that fails the check or did not finish SHALL be named in the box with the reason.
4. WHEN the Valid_Picks of the Hand_Pick of the same map and distance setting are more than every plan's count, THE Answer_Set SHALL be the Hand_Pick, and THE box SHALL say "Your own pick has N points with no clash, more than the plans found in this run." On the channel plan the Hand_Pick is one set, not three channels, so it SHALL NOT be compared.
5. THE box SHALL name the plans that found N ("Found by annealing + rules.") and give the others' counts ("Atoms alone found 25, atoms + rules (hybrid) 31, coin flip + rules 33."), with neutral words only: found, picked, more, fewer. IT SHALL NOT contain "beat", "win", "winner", "won", "lose", "lost", "better", "worse" or "best".
6. ONLY WHEN every Point outside the Answer_Set has an edge to a Point of it (on the channel plan: to a Point of each Round's set), THE box SHALL say "Every other one is <near> one of them. Click a point to see which." (on the channel plan: "Each of the other K clashes with an access point on every channel. Click a point to see which."). A click or Enter on a Point SHALL then name its neighbours in the Answer_Set.
7. THE box SHALL always say "This is the most found in this run. It is not proven to be the most possible."
8. THE box SHALL offer "Show them on the map", which selects the plan of the Answer_Set on the map through the Plan_Selector (or draws the Hand_Pick), so that the export buttons then export exactly that plan; the Hybrid stays the default view.
9. THE box SHALL offer "Show the list", folded by default, with the ids of the Answer_Set, or their names on place maps, by channel on the channel plan.
10. ON a Lab_Run, THE box SHALL show the Lab_Label.
11. EVERY number in the box SHALL come from the run; THE UI SHALL compute nothing beyond counting and checking the sets. THE Tutor SHALL stay as it is.
12. THE Results_Scene with the box SHALL fit 1366 x 768 without vertical page scroll and work at 375 px without horizontal scroll.

### Requirement 25: Map zoom
**User Story:** As a visitor on a dense map (323 cafés in a small box, a wide GeoJSON on Your_Map), I want to zoom in and move around, so that I can see and click one point.
#### Acceptance Criteria
1. THE map of the Map_Scene, the Run_Scene, the Results_Scene and the Lab SHALL zoom with the mouse wheel around the cursor and with a two-finger pinch on touch screens. The Card_Previews of the Choose_Scene SHALL NOT zoom.
2. WHILE the map is zoomed in, dragging with the mouse or one finger SHALL pan it. AT 1x a one-finger drag SHALL scroll the page as before.
3. THE map SHALL have three buttons "+", "−" and "Fit", with the accessible names "Zoom in", "Zoom out" and "Fit the whole map", reachable by keyboard, at least 40 CSS px on phones, and placed so that they never cover the map's own notes (the OpenStreetMap credit and the Your_Map hint).
4. THE zoom SHALL go from 1x (the fit view of the ui spec, the smallest) to 8x, and the pan SHALL be clamped so that the map always covers its box.
5. THE view SHALL go back to the fit view on every Scene change and whenever the map box changes size.
6. EVERYTHING drawn on the map SHALL follow the view: streets, walls, lines, Points, picks, Clashes, Atoms and their glow, Blockade_Halos, the Tutor's ring, the plan shown by "Show them on the map", Your_Map's frame, and the screen positions of the accessible Point list. Dots, rings and line widths SHALL keep their screen size; things that stand for a real distance (the Blockade_Halo of r/2) SHALL scale with the zoom.
7. A press that moves less than 5 CSS px SHALL act as a click, on release: the Hand_Pick, "why this point", editing Your_Map and picking Points SHALL work as before, with a hit radius of 12 screen px at every zoom. A longer move SHALL pan and SHALL NOT pick or edit anything. A click on Your_Map in edit mode SHALL add the Point at the metres under the cursor in the zoomed view, inside the 90 x 60 m area as before.
8. WHERE `prefers-reduced-motion: reduce` is set, THE buttons SHALL change the view at once, with no animated zoom.
9. THE zoom SHALL NOT change the request, the run, the results, the exports, "Copy request" or the run log.
### Requirement 26: One look in every Scene
**User Story:** As a visitor, I want every screen to look finished, with depth behind the content instead of a flat colour, so that the app feels like one careful product.
#### Acceptance Criteria
1. `web/src/style.css` SHALL define the Look_Tokens once, and every Scene, the Lab, the Results_Page and the Code_Area SHALL use them instead of one-off backgrounds, borders and radii:
   - Plate: `radial-gradient(120% 90% at 8% 0%, rgba(127,119,221,.24), transparent 55%)`, `radial-gradient(80% 70% at 100% 100%, rgba(93,202,165,.11), transparent 60%)`, the Lab's 24 px grid in both directions at about 7%, over `linear-gradient(180deg, #131737, #080a15)`; radius 14 px.
   - Surface: `linear-gradient(180deg, #151935, #0f1229)`, a 1 px border `rgba(232,230,245,.09)` and a 1 px inset top highlight `rgba(255,255,255,.06)`; radius 12 px for cards.
   - Glass: `rgba(8,10,21,.62)` with `backdrop-filter: blur(9px)` and a 1 px border `rgba(232,230,245,.11)`; radius 10 px.
   - Grain: an inline SVG noise (feTurbulence, a tile of about 180 px) at about 5% opacity over each Scene.
2. EVERY canvas that shows data SHALL sit on a Plate with a soft vignette at its edges, and the canvas itself SHALL be transparent: the map of the Map_Scene, the Run_Scene and the Results_Scene, the Lab's map, the Card_Previews, the Hero_Ring, the How_It_Works pictures and the Code_Area's Atom_Picture. The Container_Transform copy SHALL show the same Plate, so the card does not change colour while it grows.
3. WHAT sits on a Plate SHALL be Glass: the Map_Caption, the Answer_Box where it overlaps the map, the Tutor strip, the hero caption, the How_It_Works captions and glass Scoreboard, the Code_Area's Output_Panel and its boot log.
4. EVERY card and panel SHALL be a Surface: the Scoreboard cards and their inner panels, the Lab panels, the Code_Area's columns and its Item list, the Path_Strip cards and the Map_Cards.
5. BUTTONS and the Nav SHALL use the monospace font of Requirement 36 in capitals, 12 px, letter spacing 0.08em. THE primary button SHALL have the dark label `#0b0d17` on `linear-gradient(180deg, #8c85ea, #7770dc)` (about 6.1:1 at the top and 4.7:1 at the bottom) with a 1 px inset highlight `rgba(255,255,255,.3)` and the glow `0 8px 22px -12px rgba(127,119,221,.85)`. A secondary button SHALL be a Surface. THE eyebrows (for example "HOW IT WORKS") SHALL be the same monospace capitals in teal, with a small dot. THE dot is drawn by the css (`::before`), so the eyebrow text has no leading bullet.
6. THE colours of the steering SHALL stay. THE Lab and the Code_Area SHALL keep their darker ground. THERE SHALL be no heavy drop shadow. NOTHING SHALL glow teal as decoration: a glowing atom only ever shows real data.
7. TEXT on Glass, on a Plate, on a Surface and on a button SHALL have a contrast of at least 4.5:1, and large text (24 px or more) at least 3:1, against the lightest (for light text) or darkest (for dark text) background pixel behind it. THE layout check SHALL measure this (Requirement 38.5).
8. WHERE the browser has no `backdrop-filter`, or where the design drops the blur on phones, THE Glass SHALL be its colour only, and the contrast of 26.7 SHALL still hold.
9. THE Grain and the Page_Ground SHALL be CSS and inline SVG only, make no request and take no pointer events. They SHALL not move.
10. THE look SHALL NOT change any request, run, result, export, `results.json` or `map-checks.json`.
### Requirement 27: The page ground
**User Story:** As a visitor, I want each page to have a quiet structure behind it, so that every page reads as one designed sheet.
#### Acceptance Criteria
1. ON each Content_Page (the Home_Page, the How_Page, the Maps_Page and the Measured_Page), THE content SHALL sit in a column with 1 px rails left and right in `rgba(143,140,184,.13)`. Changed by the pages spec (Requirement 8.3): it was the Choose_Scene and the Results_Page, and the ground is on no other Scene. Changed by the look spec (Requirement 1): the column is the Content_Box (up to 100 rem) with the rails on its edges, from the Top_Bar to the footer.
2. EACH section of those pages SHALL start with a 1 px line across the column, with a small + tick (9 px) where it meets each rail.
3. OUTSIDE the rails THE page SHALL show a faint hatch at -45° (1 px lines every 9 px, at about 3% opacity).
4. AT 60 rem wide or narrower, THE rails, the ticks and the hatch SHALL not be shown. Changed by the look spec: at 640 px or narrower (not 60 rem).
### Requirement 28: Top bar, brand and navigation
**User Story:** As a visitor, I want a clear name, a mark and a way to every part of the app from the top, so that I always know where I am and can move around.
#### Acceptance Criteria
1. THE Top_Bar SHALL show the Brand_Mark, the Wordmark (Space Grotesk 500, about 21 px) and, on each Content_Page, the Tag_Line "SIMULATED ATOMS · REAL MAPS". THE Brand_Mark SHALL also be the site's `favicon.svg`. Changed by the pages spec (decision 29): the Tag_Line shows on the Home_Page, How_Page, Maps_Page and Measured_Page, not only on two pages. Changed by the look spec (Requirement 2): the Top_Bar is full width with a bottom line, 72 px (above 1440 px) or 64 px tall on the Content_Pages, and has a "Source ↗" link; the Tag_Line hides at 1180 px or less.
2. THE Nav SHALL be a Glass pill with "Maps" (`#/maps`), "How it works" (`#/how`), "Lab", "Code" (only while CODE_AREA is on, Requirement 1.5 of the code spec) and "What we measured" (`#/results`). THE current part SHALL have `aria-current="page"`, and the Wordmark link (to `#/`) SHALL have it on the Home_Page. Changed by the pages spec (Requirement 9): the Maps link goes to its own page and no longer scrolls, and "How it works" is new.
3. "Lab" SHALL open the lab of the map being looked at when the visitor is inside a map, and ask for a map first otherwise (the owner's decision of 2 December, after the QA report; it replaces "the last map with a finished run, else the wifi hall"):
   - Inside a map (the Map_Scene, the Run_Scene, the Results_Scene or the lab itself; also Your map and Today's map; also before any run), the Nav's "Lab" SHALL open `#/map/<that map>/lab`.
   - From anywhere else (the Nav on any other page, the footer "Lab", the home page's "Open the lab", the Path_Strip's lab card, a plain `#/lab` address), "Lab" SHALL open the Lab_Choice_Page. It has its own heading "Choose a map for the lab", the same look as the Maps_Page (tabs and cards), the side panel and the footer of the other pages; a card opens `#/map/<that map>/lab` with the lab entrance. The Home_Store's last map is no longer read for this.
   - Escape, "Leave the lab" and the browser's back button keep working as before.
4. WHEN the Lab opens without a run in this visit, IT SHALL open as its route does now (Requirement 15.1): no run shown, the readouts empty, the history saying "Each lab run adds a row here.", and the run button reading "Run" until the first Lab_Run. Nothing SHALL suggest that a run took place.
5. ON the Map_Scene, the Run_Scene and the Results_Scene, THE Top_Bar SHALL keep the Scene_Steps, and those Scenes SHALL still fit 1366 x 768 (Requirement 21.1). THE Lab and the Code_Area SHALL keep their own bars. Changed by the look spec: the Top_Bar is the same on every Scene; on these Scenes it keeps its compact height and only its inner width differs.
6. AT 375 px THE Nav SHALL be one row under the Wordmark. IF it does not fit, IT SHALL scroll sideways inside its pill, and the page SHALL not scroll sideways.
### Requirement 29: The hero
**User Story:** As a first-time visitor, I want to understand in a few seconds what this is and see the atoms do their part with real data, so that I want to try a map.
#### Acceptance Criteria
1. THE Home_Page (`#/`) SHALL be the hero followed by the Path_Strip, and nothing else: the hero is two columns at 1366 px, one column at 60 rem or narrower. Changed by the pages spec (Requirement 5.1): the hero was the start of the Choose_Scene.
2. THE left column SHALL show the eyebrow "AMAZON BRAKET LOCAL SIMULATOR · IN YOUR BROWSER", the title "Pick as many points as you can on a real map." in Space Grotesk 400 (about 32 to 56 px, letter spacing -0.035em, line height 1.04), then in teal "Watch simulated atoms help with the hard part.", then in muted text "Two close atoms can't both light up. Two close places can't both be picked. AtomMap uses the first rule to help with the second, on Wi-Fi halls, cafés, bus stops and your own maps." Once park trees is a Released_Map, the list SHALL read "on Wi-Fi halls, cafés, bus stops, park trees and your own maps."
3. UNDER it SHALL be the buttons "Start with a map" (primary), "Open the lab" (secondary, the target of 28.3) and "Write your own code" (secondary, `#/code`, only while CODE_AREA is on), and in small text "A simulation, no quantum hardware. Everything runs on your device and nothing is sent anywhere." with a quiet link "How it works" to `#/how` next to it. Changed by the pages spec (Requirement 5.5): the quiet link is new.
4. "Start with a map" SHALL be a link to `#/maps`. WHEN a Content_Page is shown, THE UI SHALL scroll the window to its top at once, move the focus to its heading without scrolling, and announce the page in the polite live region. Changed by the pages spec: this replaces the old criterion that the button scrolls to the maps section and focuses the selected tab; see pages Requirements 5.3 and 8.2.
5. THE right column SHALL be the Hero_Ring on a Plate: six atoms at the program's positions, numbered 1 to 6, a thin line between every two atoms closer than the program's cut, no halo circles, and bars "how often each atom lit up". THE Plate SHALL carry the label "SIMULATION" (honesty rule 2).
6. THE Hero_Ring SHALL replay the 100 Hero_Shots at 2.5 shots a second, in the replay order stored in the file. IN each shot exactly the atoms lit in that shot SHALL brighten, and each atom's glow and bar SHALL build up to how often it really lit up. AFTER the last shot the glow and the bars SHALL equal the frequencies of the file.
7. A Glass caption SHALL count the replay, with every number from the Hero_Shots: "Six atoms, 100 real shots recorded from Braket's local simulator. Shot 37 of 100. Neighbours lit up together in 0 shots: the blockade. Point at an atom to follow it." "Neighbours lit up together" SHALL count the shots so far in which two neighbouring atoms were both lit. WHEN that count is not 0, THE sentence SHALL be "Neighbours lit up together in N shots so far." without "the blockade". ON a touch screen the last sentence SHALL be "Tap an atom to follow it."
8. THE replay SHALL start the first time the Plate is in view, play once and hold the last frame. A button on the Plate SHALL pause and play it ("Pause the replay", "Play the replay"; WCAG 2.2.2), and after the end it SHALL read "Replay". THE replay SHALL pause while the page is hidden.
9. WHERE `prefers-reduced-motion: reduce` is set, THE Hero_Ring SHALL show the last frame at once, with no brightening, and the caption SHALL say "All 100 shots." instead of "Shot N of 100."
10. THE Hero_Shots SHALL be made by `scripts/record_hero_shots.py`, which runs the Code_Area's `engine/src/atommap/code/items/ring.py` natively through `atommap.code.run_user_code`, with `numpy.random.seed(1)` set right before. Seed 1 is fixed before the first recording, and the file SHALL be kept whatever it shows (honesty rule 8). THE file SHALL hold the 100 shots in Braket's own order, the replay order (a fixed shuffle with seed 1, with a sentence in the file saying that Braket groups the shots by outcome and that their order carries no meaning), the frequencies, the atom positions, the program's numbers (atoms, distance, laser strength, pulse length, steps, shots, C6, the cut) and the versions of the Braket SDK, the local simulator and numpy.
11. AT 1366 x 768 THE Home_Page SHALL show the Top_Bar, the hero and the titles of the Path_Strip cards in the first screen, and WHEN the page is taller than the viewport, THE layout check SHALL report its height. AT 375 px it SHALL not scroll sideways. Changed by the pages spec: this replaces the old criterion that the first screen shows the top of the Path_Strip and the Choose_Scene scrolls; see pages Requirements 5.6 and 5.7. Changed by the look spec (Requirement 3.3): the first screen shows the whole hero at 1366 x 768 and the "Your path" cards above 1080 px at 1920 x 1080.
### Requirement 30: Following an atom
**User Story:** As a curious visitor, I want to follow one atom and see what its neighbours did, so that I can see the blockade for myself in the real shots.
#### Acceptance Criteria
1. THE visitor SHALL select an atom of the Hero_Ring by pointing at it (mouse), by tapping it (touch; a second tap on it stops following) or with the arrow keys (the canvas is focusable; Left and Up go to the previous atom, Right and Down to the next one, around the ring; the first arrow selects atom 1). Escape, leaving the canvas with the mouse and moving the focus away SHALL stop following.
2. WHILE an atom is followed, THE replay SHALL walk only through the recorded shots in which that atom lit up, in the replay order, so it lights up in every shot shown. ITS two neighbours SHALL get a dashed ring, the followed atom a white ring, and its two lines SHALL turn accent purple.
3. THE bars SHALL switch to "when atom 3 lit up": for each atom, how often it lit up in those shots (so the followed atom's bar is full, and its neighbours' bars show what they really did).
4. THE caption SHALL say "Atom 3 lit up in 57 of the 100 recorded shots. Replaying those: 7 of 57. Its neighbours 2 and 4 lit up with it in 0: the blockade." Every number SHALL come from the Hero_Shots. "Lit up with it" SHALL count the shots in which the followed atom and at least one of its two neighbours were both lit. WHEN that count is not 0, THE sentence SHALL end "lit up with it in N." without "the blockade". AN atom that lit up in no shot SHALL get "Atom 3 lit up in 0 of the 100 recorded shots, so there is nothing to replay."
5. NOTHING SHALL light up in a shot in which it did not light up.
6. A polite live region SHALL say once per selection "Following atom 3: it lit up in 57 of 100 shots, and its neighbours 2 and 4 lit up with it in 0." and SHALL NOT read every shot.
7. WHERE `prefers-reduced-motion: reduce` is set, following SHALL show the last frame of that atom's shots at once, and the caption SHALL leave out "Replaying those: N of M."
8. THE pause button of 29.8 SHALL also pause and play the followed replay.
### Requirement 31: Your path
**User Story:** As a returning visitor, I want to see what I have already done and what to try next, so that I come back to the next step without a list of rules.
#### Acceptance Criteria
1. UNDER the hero, THE Path_Strip SHALL show three Surface cards: "STEP 1" "Explore the maps" with "N of M maps run", "STEP 2" "Experiment in the lab" with "N of 5 experiments", and "STEP 3" "Write your own code" with "N of 3 challenges solved". THE third card SHALL not be shown while CODE_AREA is off.
2. M SHALL be the number of Released_Maps. N SHALL be the Released_Maps with at least one finished run (a normal run or a Lab_Run) in this browser.
3. AN experiment SHALL count as done when a Lab_Run finishes with the values its card's "Set it up" filled in, unchanged. THE challenges SHALL be counted from the Code_Area's own store (its `solved` list), read only.
4. THE first card that is not complete SHALL have a quiet "continue" link: step 1 to the Maps_Page (`#/maps`; changed by the pages spec, Requirement 5.4: it scrolled to the maps section), step 2 to the Lab (28.3), step 3 to `#/code`. WHEN every card is complete, NO link and nothing else SHALL be added.
5. THE counts SHALL be kept only in this browser, in the Home_Store, next to Local_Progress: every access in a try/catch with a shape check; without storage, or with storage that throws or holds wrong data, the strip SHALL show zeros and the app SHALL work.
6. THERE SHALL be no streaks, badges, points or winner words on the Path_Strip.
### Requirement 32: How it works
**User Story:** As a visitor without a physics background, I want four short steps, each shown on a real map, so that I know what the app does before I open a map.
#### Acceptance Criteria
1. THE How_Page (`#/how`, h1 "Four steps on a real map") SHALL have the section "How it works" (eyebrow "HOW IT WORKS"; changed by the pages spec, Requirement 6.1: it was a section of the Choose_Scene), two columns at 1366 px and one column at 60 rem or narrower: on the left four steps as tabs, "01 Read the map", "02 Run the atoms", "03 Compare four plans", "04 Experiment in the lab"; on the right a Plate with Kadıköy drawn for the selected step.
2. THE steps SHALL be real tabs (`role="tablist"`, the arrow keys, Home and End). THE selected step SHALL be bright, with its one-line description under it. THE titles of the other steps SHALL be dimmer, in `#66629e` (about 3.5:1), at 24 px or more on every screen size, so they count as large text (3:1, Requirement 26.7). THE small parts (the step numbers "01" to "04" and the descriptions) SHALL stay in muted `#8f8cb8` (about 6.1:1). THERE SHALL be no auto-advance.
3. THE pictures SHALL come only from real data: step 01 the 323 cafés and their walking lines from the fixture; step 02 one real group of the measured run with Run_Number 1, drawn as atoms with the glow of their real frequencies; step 03 that run's picks of atoms + rules on the map, with a Glass Scoreboard listing the four plans in the Scoreboard's order and style with their totals; step 04 the same in the Lab look, with the four Quantum_Shares, also when they are 0% (honesty rule 4).
4. THE run SHALL be the measured Kadıköy run with seed 1 from `results.json` (fixed in advance, honesty rule 8), and THE Plate SHALL say "A REAL RUN · #1" on Glass. ITS totals and shares SHALL equal that row of `results.json`.
5. EACH step SHALL have a Glass caption with numbers from the fixture, the How_File and `results.json` only.
6. THE How_File SHALL be made by `web/scripts/record-how-it-works.mjs`, which runs that run in the built site as `record-results` does (the app's own `buildRequest`, Measured_Defaults, the four plans, with progress events). IT SHALL write the file only when the run's totals and shares equal the `results.json` row, and SHALL NOT write `results.json`. THE group SHALL be the first group the atoms + rules plan simulated (fixed in advance).
### Requirement 33: Map groups and map cards
**User Story:** As a visitor, I want the maps sorted into a few kinds, so that I can find the real places, the rule-based maps and my own.
#### Acceptance Criteria
1. THE maps section SHALL have the eyebrow "MAPS", the heading "Choose a map" with the question line of Requirement 2.1, and a tab bar in a Glass pill with three Map_Groups: "Real places" (Kadıköy cafés, San Francisco bus stops, New York bike-share stations), "Spacing rules" (the wifi hall, and park trees and billboards once they are Released_Maps) and "Your own" (Your map, Today's map). THE labels SHALL be shown in capitals.
2. THE Map_Groups SHALL be real tabs (`role="tablist"`, the arrow keys). THE selected Map_Group SHALL be kept in the Home_Store. A Map_Group with no Released_Map SHALL not be shown.
3. EACH Map_Card SHALL be a Surface with its Card_Preview on a Plate, its title in Space Grotesk 500, its Map_Tags and its one line. THE Map_Tags SHALL be MEASURED (teal) on the maps of the Results_Page (the wifi hall and Kadıköy), NEW (amber) on a map marked new in `scenes/maps.ts`, YOURS on Your map and DAILY on Today's map.
4. THE Card_Chips, the notes of the US_Maps and the rest of Requirement 2 SHALL stay. Requirement 2.2 SHALL hold over all Map_Groups together.
### Requirement 34: The map switcher
**User Story:** As a visitor on a map, I want to change to another map without going back to the first page, so that comparing maps is quick.
#### Acceptance Criteria
1. ON the Map_Scene and the Results_Scene, THE map's name in the side panel heading SHALL be a button that opens the Map_Switcher: the Released_Maps in their three Map_Groups, the current map marked. Each map SHALL carry the name of its card on the Maps_Page (the `name` of the one list of maps, not a second list of shorter names).
2. CHOOSING a map SHALL open its Map_Scene with its Card_Chips as last set in this visit. Escape or a click outside SHALL close the menu and give the focus back to the button.
3. ON the Run_Scene and in the Lab, THE map's name SHALL be plain text with no menu.
4. THE Map_Switcher SHALL be operable by keyboard and SHALL say what it is ("Change the map").
### Requirement 35: The map opening
**User Story:** As a visitor opening a map, I want to see it build itself from its own data, so that I know what I am looking at before I start.
#### Acceptance Criteria
1. AFTER the Container_Transform, or after a map is chosen in the Map_Switcher, THE map SHALL draw itself from its own data, from the centre outward: the background layer first (the streets, or the hall's walls) in about 0.7 s; then from 0.6 s the Points, each fading in with a small teal ring that grows and fades in about 0.6 s; then the edges, fading in from 1.25 s in about 0.4 s. THE whole Map_Opening SHALL take about 1.7 s.
2. WHILE it draws, THE Map_Caption SHALL show on Glass at the top left, made from the map data shown, never typed in, for example "Kadıköy · 323 cafés · 2,096 pairs within a 150 m walk". ITS point and pair counts SHALL equal the Points and edges drawn.
3. A map without streets or walls SHALL skip that layer.
4. THE Map_Opening SHALL play the first time each map opens in a visit and SHALL NOT play later in the visit, on the Run_Scene, the Results_Scene or in the Lab, or when the map opens straight from an address (a link, a reload, back or forward).
5. A click, a tap or a key (other than Tab and Shift) SHALL skip to the end at once. THAT click or tap SHALL NOT pick a Point, and that key SHALL do nothing else.
6. THE end of the Map_Opening SHALL look exactly like the map without it.
7. THE Map_Opening SHALL draw incrementally (no redraw of all 2,096 Kadıköy edges every frame) and SHALL be smooth on Kadıköy (Requirement 38.4). THE zoom SHALL stay at the fit view during it.
8. WHERE `prefers-reduced-motion: reduce` is set, THERE SHALL be no Map_Opening.
### Requirement 36: Two self-hosted fonts
**User Story:** As a visitor, I want a distinct name and clear headings and readouts, so that the app has its own voice, without any request to another site.
#### Acceptance Criteria
1. THE app SHALL use Space Grotesk 400 and 500 for the Wordmark and the headings, and JetBrains Mono 400 and 500 for the Lab, the Code_Area, buttons, the Nav, eyebrows, Map_Tags, the Tag_Line and readouts. BODY text SHALL stay in the system ui stack.
2. THE fonts SHALL be woff2 files served from the site itself, in the latin and latin-ext subsets (Kadıköy, ş, ğ, ı, İ), with `font-display: swap`, the system ui stack behind Space Grotesk and the system monospace stack behind JetBrains Mono.
3. THEIR OFL licences SHALL be in the repository next to the files, with the source, the version and a hash of every file.
4. THE app SHALL make no request to another host for fonts or anything else; the smoke test's "0 requests to another origin" SHALL still pass.
5. THE two-weights rule SHALL stay: only 400 and 500.
6. TEXT drawn on a canvas in one of these fonts SHALL be drawn again when the fonts have loaded.
### Requirement 37: Steering update for the look
**User Story:** As the project owner, I want the new look written into the steering, so that later work keeps to it.
#### Acceptance Criteria
1. ON the build day, `.kiro/steering/design.md` SHALL get the text of the design's "Steering text" word for word: Type and shape (the two fonts, where each goes, self-hosted, the fallbacks, monospace capitals for buttons and the Nav), Colours and surfaces (Plates, Surfaces, Glass, Grain and the Page_Ground allowed; still no heavy drop shadows; a glowing atom only ever shows real data), Motion (the Map_Opening, the hero replay and following an atom) and Brand (the Brand_Mark, the Wordmark and the Tag_Line).
2. ON the same day THE places of the code spec that say "no web font" SHALL change as listed in the design.
3. NEITHER SHALL be changed before the build day.
### Requirement 38: Tests of the look
**User Story:** As the owner, I want the new parts tested, so that the numbers on the first page are true and the look does not break a Scene.
#### Acceptance Criteria
1. vitest SHALL test: the Path_Strip counts from the Home_Store (missing, throwing, wrong shape); the Nav and the hero buttons without the code links while CODE_AREA is off; the Map_Caption numbers equal the map data for every Released_Map; the shape of the Hero_Shots; following an atom (the shots replayed are exactly the shots in which it lit up, the neighbour count equals a direct count); the How_It_Works numbers equal the How_File, the fixture and `results.json`.
2. pytest SHALL test that the Hero_Shots equal a fresh run of the same program with the same seed.
3. THE smoke test SHALL check on the Home_Page (`#/`; changed by the pages spec, Requirement 16.2: it was the Choose_Scene): the Wordmark, the hero caption counting, following an atom by keyboard changes the caption, the fonts load from the same origin, 0 requests to another origin, no page error; and that opening Kadıköy plays the Map_Opening and that a click skips it without picking a Point.
4. THE layout check SHALL cover the Home_Page, the How_Page, the Maps_Page and the Measured_Page at 1366 x 768 and 375 px, with and without the code links (changed by the pages spec, Requirement 16.3: it was the Choose_Scene); How_It_Works on each step; a map in the middle of its Map_Opening; one state of each Scene, the Lab, the Results_Page and the Code_Area with the new Surfaces; and SHALL record the frame times of the Kadıköy Map_Opening and of the hero replay.
5. THE layout check SHALL measure the contrast of 26.7 on at least: the hero caption, the Map_Caption, a How_It_Works caption, a dim How_It_Works tab, a muted line on a Surface and the primary button.
6. THE word tests SHALL cover every new text: the hero, the captions, the Path_Strip, How_It_Works, the Map_Groups, the Map_Tags, the Map_Switcher and the Nav.
