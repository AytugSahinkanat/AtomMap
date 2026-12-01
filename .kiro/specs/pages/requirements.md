# Requirements Document

## Introduction

The pages spec splits the crowded first page into separate pages, adds a "where am I" layer (a clearer Nav and a side panel with the sections of the page), adds a short page transition between those pages, and changes how the app talks about the atoms. It changes text, layout, routing and animation only. No run, request, Engine, Worker, fixture, `results.json` or `map-checks.json` changes. The six-map request snapshot test must still pass.

Part 1 changes the framing. The numbers stay exactly as they are. AtomMap teaches where atoms help and where the classical rules are enough, so "the atoms were not needed" becomes what happened plus an invitation to watch the atoms on the wifi hall, and the Measured_Page gets a computed Summary. The paper (Schuetz et al., Phys. Rev. Research 8, 033296 (2026), doi:10.1103/nh3b-1wv5) is cited as the README cites it. The README has no notes on what the paper found, and the repository has no `docs/` folder, so this spec claims nothing about the paper's results.

Parts 2 to 4 give each part of the old first page its own page, add the Side_Panel and the Page_Transition. Every existing animation stays as it is.

The experience and rule-maps specs pinned several of the requirements changed here. Requirement 17 updates them so they stay true. All rules of `.kiro/steering/honesty.md` and `.kiro/steering/design.md` apply. The owner's steering file `honesty.md` gets one example line changed (Requirement 17.4).

Out of scope: the Map_Scene, Run_Scene, Results_Scene, Lab and Code_Area (apart from their links back to the maps), any new map, any change to the Engine or to the measured runs, and any statement about the paper's findings.

## Glossary

- **Home_Page**: The page at `#/`: the Top_Bar, the hero and the Path_Strip, and nothing else.
- **How_Page**: The page at `#/how`: the How_It_Works tabs and their pictures.
- **Maps_Page**: The page at `#/maps`: the eyebrow, "Choose a map", the question line, the Map_Group tabs and the Map_Cards. It is the Choose_Scene of the experience spec.
- **Measured_Page**: The page at `#/results`, "What we measured". It is the Results_Page of the ui spec.
- **Content_Page**: One of Home_Page, How_Page, Maps_Page and Measured_Page. The map Scenes, the Lab and the Code_Area are not Content_Pages.
- **Page_Host**: The part of the main thread that shows one Content_Page at a time inside the Stage, owns the Side_Panel and plays the Page_Transition.
- **Page_Heading**: The one `h1` of a Content_Page.
- **Page_Section**: One entry of the "On this page" list of a Content_Page: a label and a target. It is an anchor section (the target is a heading further down the page) or a tab section (the target is a tab of the page).
- **Side_Panel**: The slim sticky panel beside the content of a Content_Page on wide screens. It lists the site's pages with the current one marked and, under the current page, its Page_Sections.
- **On_This_Page**: The `details` disclosure under the Page_Heading on narrow screens, with the same Page_Sections as the Side_Panel.
- **Active_Section**: The Page_Section that is highlighted: the one being read (anchor sections) or the one selected (tab sections).
- **Page_Marker**: The small bar in the Side_Panel that marks the current page and glides to the new item on a Page_Transition.
- **Page_Transition**: The short fade-out of the old Content_Page and fade-in with a small rise of the new one, when the visitor moves from one Content_Page to another.
- **Summary**: The block at the top of the Measured_Page that states, for each map in the file, how much of the hybrid's picks the atoms made, counted from `results.json`.
- **Summary_Line**: One line of the Summary.
- **Narrow**: A viewport 60rem wide or narrower.
- **Wide**: A viewport wider than 60rem.
- **Choose_Scene**, **Map_Card**, **Map_Group**, **Path_Strip**, **How_It_Works**, **Results_Page**, **Top_Bar**, **Nav**, **Page_Ground**, **Container_Transform**, **Map_Opening**, **Scene_Steps**, **Map_Switcher**, **Answer_Box**, **Quantum_Share**, **Released_Map**, **Rule_Map**, **Look_Tokens**, **Surface**, **Glass**, **Plate**, **Hero_Ring**, **Wordmark**: As in the experience and rule-maps specs.

## Requirements

### Requirement 1: Where the atoms help and where the rules are enough

**User Story:** As a curious visitor, I want the app to tell me what happened when the atoms were not needed and where to watch them work, so that an empty quantum share reads as a lesson and not as a failure.

#### Acceptance Criteria

1. THE Map_Card and the Answer_Box of each map whose Map_Check gives the Hybrid a Quantum_Share of 0 in all three seeds SHALL show the note of its map, word for word as in the design's "Texts" section, which says that in our runs the safe rules made every pick before the atoms got a turn and invites the visitor to open the wifi hall to watch the atoms work.
2. THE note of each US_Map and of Billboards SHALL keep that map's reason (the points line up along the streets or along each carriageway, and the rules solve such chains).
3. THE note of Park_Trees SHALL give no reason beyond what happened and the invitation.
4. WHEN the Hybrid's Stats say the atoms were not needed, THE Scoreboard card of the Hybrid SHALL show "the rules finished before the atoms got a turn" in place of "atoms weren't needed on this map".
5. WHEN the Hybrid's Stats say the atoms were not needed, THE Tutor's closing sentence of Step 7 SHALL read "Quantum share: 0%. The rules finished before the atoms got a turn." and SHALL use only numbers of that run.
6. THE Quantum_Share SHALL stay on every Scoreboard card and in every note, also when it is 0%.
7. THE app SHALL NOT show the phrases "the atoms were not needed", "atoms weren't needed" or "The atoms weren't needed" in any text it writes, except inside the committed `results.json` protocol text, which is shown as written.
8. EVERY text of this requirement SHALL contain none of "beat", "win", "winner", "won", "lose", "lost", "better", "worse", "best", "faster", "speed", "quantum computer".

### Requirement 2: The measured table says what the column means

**User Story:** As a visitor reading the table of runs, I want the column to say what happened, so that I do not read "not needed" as "useless".

#### Acceptance Criteria

1. THE Measured_Page SHALL label the column that held "Atoms not needed" as "Rules finished alone".
2. FOR a run with `atoms_not_needed` true, THE cell of that column SHALL read "yes", and otherwise "no".
3. THE Measured_Page SHALL say under the table caption that the column "Rules finished alone" is called "atoms not needed" in the protocol text.
4. THE label change SHALL NOT change `web/public/results.json`, `web/scripts/record-lib.mjs` or any run.

### Requirement 3: The Summary

**User Story:** As a visitor, I want a short computed summary above the raw tables, so that I see what the atoms did on each map before I read 30 rows.

#### Acceptance Criteria

1. THE Measured_Page SHALL show the Summary before the Protocol, with the heading "Summary" and the line "Counted from the tables below. All results are simulation."
2. THE Summary SHALL have one Summary_Line for each map that has runs in `results.json` (the first runs, and the runs of an added block only when that block is shown, as the Measured_Page shows it now).
3. WHEN every ok run of a map has a Hybrid Quantum_Share of 0, THE Summary_Line SHALL read "<Map>: the rules finished alone in all <n> runs".
4. WHEN no ok run of a map has a Hybrid Quantum_Share of 0, THE Summary_Line SHALL read "<Map>: the atoms made <min> to <max>% of the hybrid's picks (<n> runs)", and "<Map>: the atoms made <v>% of the hybrid's picks (<n> runs)" when min and max are equal.
5. WHEN some ok runs of a map have a Hybrid Quantum_Share of 0 and some do not, THE Summary_Line SHALL read "<Map>: the rules finished alone in <z> of <n> runs; in the other <k> the atoms made <min> to <max>% of the hybrid's picks", with min and max over the runs that are not 0.
6. WHEN a run of a map is not ok, THE Summary_Line SHALL end with "; <k> runs did not finish and are not counted" and SHALL count only ok runs for min, max, z and n.
7. EVERY number in a Summary_Line SHALL be computed from `results.json`, with percentages written with at most one decimal and no trailing ".0".
8. THE Summary SHALL then show three plain sentences, word for word as in the design's "Texts" section, on why the atoms get work on dense tangled maps and the rules are often enough on chains and sparse maps, and that the page is about where atoms fit and not a score, followed by the paper's citation as the README writes it.
9. THE Summary SHALL make no statement about what the paper found.
10. THE raw tables SHALL stay below the Summary, one `details` element per block of runs, closed by default, with a summary text that names the block and its run count.

### Requirement 4: Pages and routes

**User Story:** As a visitor, I want each part of the old first page on its own address, so that I can link to it, use the back button on it and see one thing at a time.

#### Acceptance Criteria

1. THE UI SHALL give the Home_Page the route `#/`, the How_Page `#/how`, the Maps_Page `#/maps` and the Measured_Page `#/results`.
2. THE routes `#/map/<map>`, `#/map/<map>/run`, `#/map/<map>/results`, `#/map/<map>/lab`, `#/code` and `#/code/<id>` SHALL keep working as before.
3. IF a hash names no route, THEN THE UI SHALL show the Home_Page and replace the address with `#/`.
4. IF a hash names a map slug that is not a Released_Map, THEN THE UI SHALL show the Maps_Page and replace the address with `#/maps`.
5. WHEN the visitor uses the browser's back or forward button between Content_Pages, THE UI SHALL show the Content_Page of the new route and play the Page_Transition.
6. THE parse and format functions of the router SHALL satisfy `parseRoute(formatRoute(r))` equal to `r` for every route.
7. THE Content_Pages SHALL start the Worker in the background as the Choose_Scene did, except the Measured_Page, which SHALL work without starting it.

### Requirement 5: The Home_Page

**User Story:** As a first-time visitor, I want the first page to be only the idea and a way in, so that it is not crowded.

#### Acceptance Criteria

1. THE Home_Page SHALL show the Top_Bar, the hero (its texts, its buttons, the Hero_Ring and following an atom) and the Path_Strip, and nothing else. Changed by the look spec (Requirement 3): the Home_Page also has the footer, the announcement bar and no Side_Panel.
2. THE hero title SHALL be the Page_Heading of the Home_Page.
3. THE hero's "Start with a map" button SHALL be a link to `#/maps`.
4. THE Path_Strip's "continue" link of step 1 SHALL be a link to `#/maps`.
5. THE hero SHALL show a quiet link "How it works" to `#/how` next to its small line "A simulation, no quantum hardware. Everything runs on your device and nothing is sent anywhere."
6. AT 1366 x 768 THE Home_Page SHALL show the Top_Bar, the hero and the titles of the Path_Strip cards in the first screen, and WHEN the page is taller than the viewport, THE layout check SHALL report its height. Changed by the look spec (Requirement 3.3): at 1366 x 768 the whole hero is inside the first 768 px, and at 1920 x 1080 the "Your path" cards start above 1080 px; the Path_Strip titles are no longer required in the first screen at 1366 x 768.
7. AT 375 px wide THE Home_Page SHALL not scroll sideways.

### Requirement 6: The How_Page

**User Story:** As a visitor, I want the four steps on their own page, so that I can read how the app works without the rest.

#### Acceptance Criteria

1. THE How_Page SHALL show the eyebrow "HOW IT WORKS", the Page_Heading "Four steps on a real map" and the four How_It_Works tabs with their pictures.
2. THE How_Page SHALL load the How_File and `results.json` numbers as the How_It_Works section did, and keep every rule of experience Requirement 32.
3. WHEN the How_Page is shown again in a visit, THE selected step SHALL be the one selected before.

### Requirement 7: The Maps_Page

**User Story:** As a visitor, I want the maps on their own page, so that I choose one without the hero in the way.

#### Acceptance Criteria

1. THE Maps_Page SHALL show the eyebrow "MAPS", the Page_Heading "Choose a map", the question line, the Map_Group tabs and the Map_Cards, and keep every rule of experience Requirements 2 and 33.
2. WHEN a Map_Card is activated on the Maps_Page, THE UI SHALL open its Map_Scene with the Container_Transform, and the Map_Opening SHALL play the first time that map opens in a visit.
3. THE "1 Choose a map" crumb of the Scene_Steps SHALL link to `#/maps`.
4. WHEN the visitor goes back from a Map_Scene, THE UI SHALL show the Maps_Page.
5. THE Map_Switcher and every other way back from a map SHALL land on `#/maps`.
6. THE links "Back to the maps" of the Code_Area SHALL go to `#/maps`, and the link of the Measured_Page SHALL read "Back to the maps" and go to `#/maps`.

### Requirement 8: Headings, focus and ground

**User Story:** As a keyboard or screen reader user, I want each page to open at its top with its heading focused, so that I always know where I am.

#### Acceptance Criteria

1. EACH Content_Page SHALL have exactly one `h1`: the hero title on the Home_Page, "Four steps on a real map" on the How_Page, "Choose a map" on the Maps_Page and "What we measured" on the Measured_Page.
2. WHEN a Content_Page is shown, THE UI SHALL scroll the window to its top at once, move the keyboard focus to its Page_Heading without scrolling, and announce the page in the polite live region.
3. THE Page_Ground (rails, section lines with + ticks, hatch) SHALL be shown on every Content_Page and on no other Scene. Changed by the look spec (Requirement 1): the ground spans the whole window and the rails sit on the edges of the Content_Box (`min(100% - 2 x gutter, 100rem)`), from the Top_Bar to the footer; no rails at 640 px or narrower.
4. WHILE a Content_Page is shown, THE Top_Bar SHALL show the full Wordmark and the Tag_Line.
5. WHEN the Measured_Page finishes loading its data, THE UI SHALL move the focus to its Page_Heading again only when the focus is on the document body or inside the page.

### Requirement 9: The Nav

**User Story:** As a visitor, I want the Nav to name every place and mark where I am, so that I can move around from the top.

#### Acceptance Criteria

1. THE Wordmark link SHALL go to `#/`.
2. THE Nav SHALL list, in this order: "Maps" (`#/maps`), "How it works" (`#/how`), "Lab" (the Lab link of experience Requirement 28.3), "Code" (`#/code`, only while CODE_AREA is on) and "What we measured" (`#/results`), shown in capitals by the CSS.
3. THE Nav item of the current page SHALL have `aria-current="page"`: Maps on the Maps_Page and on the map Scenes, How it works on the How_Page, What we measured on the Measured_Page. WHILE the Home_Page is shown, THE Wordmark link SHALL have `aria-current="page"` and no Nav item SHALL.
4. AT 375 px THE Nav SHALL keep scrolling sideways inside its pill, and WHEN the current item is not fully inside the pill, THE pill SHALL scroll it into view, with only the pill moving and never the page.
5. THE Nav SHALL NOT show "Code" while CODE_AREA is off.

### Requirement 10: The side panel on wide screens

**User Story:** As a visitor on a laptop, I want a slim panel beside the page that shows the pages and where I am on this one, so that I can jump around.

#### Acceptance Criteria

1. WHILE the viewport is Wide, THE Side_Panel SHALL be shown beside the content of each Content_Page, sticky near the top of the window, as a Surface from the Look_Tokens, 12.5rem wide. Changed by the look spec (Requirement 7): 210 px wide, and shown only on a page that has Page_Sections (not on the Home_Page).
2. THE Side_Panel SHALL be one `nav` with an accessible name, with real links: the site's pages in the order of the Nav with "Home" first, the current page marked with `aria-current="page"`, and under the current page its Page_Sections in a list labelled "On this page". Changed by the look spec (Requirement 7): the panel shows only "On this page" (the Page_Sections, the current one marked); the page list is gone because the Top_Bar has it. Its accessible name is "On this page".
3. THE Page_Sections SHALL be: on the Home_Page none; on the How_Page the four steps, labelled with the number and title of each step; on the Maps_Page the Map_Groups that are shown, labelled as their tabs; on the Measured_Page "Summary", "Protocol", "First <n> runs" (n counted from the file) and, for each shown block of added runs, "Runs added later".
4. AT 1366 x 768 THE content of every Content_Page SHALL fit beside the Side_Panel without sideways scroll. Changed by the look spec: also at 1920 x 1080.
5. THE Side_Panel SHALL NOT be shown on the map Scenes, the Run_Scene, the Results_Scene, the Lab or the Code_Area, and SHALL NOT be shown while the viewport is Narrow.
6. EVERY link of the Side_Panel SHALL have a visible focus ring, and the Side_Panel SHALL NOT trap the focus.
7. THE current-page marking and the Active_Section marking SHALL use shape or weight as well as colour.

### Requirement 11: The disclosure on narrow screens

**User Story:** As a visitor on a phone, I want the same sections in a small disclosure under the title, so that I can jump to a section without a side panel.

#### Acceptance Criteria

1. WHILE the viewport is Narrow, THE On_This_Page SHALL be shown under the Page_Heading of each Content_Page that has Page_Sections, as a `details` element closed by default with the summary text "On this page".
2. THE On_This_Page SHALL hold a `nav` labelled "On this page" with the same Page_Sections and the same behaviour as the Side_Panel.
3. WHILE the viewport is Wide, THE On_This_Page SHALL not be shown.
4. WHEN a Page_Section is chosen in the On_This_Page, THE On_This_Page SHALL close.

### Requirement 12: Highlight and jump

**User Story:** As a visitor, I want the section I am reading to be highlighted and a click to take me there, so that I never lose my place.

#### Acceptance Criteria

1. WHILE a Content_Page with anchor sections is shown, THE Page_Host SHALL set the Active_Section by the rule of the design's "Active section rule": the last section whose top edge is at or above a line at 30% of the viewport height, the first section when none is, and the last section when the end of the page is in view.
2. THE Page_Host SHALL watch the sections with an IntersectionObserver and SHALL recompute the Active_Section from the real positions each time the observer reports.
3. WHILE a Content_Page with tab sections is shown (How_Page, Maps_Page), THE Active_Section SHALL be the selected step or the selected Map_Group, and SHALL follow every change of that selection, whoever makes it.
4. WHEN an anchor section is chosen, THE UI SHALL scroll to that section's heading (smoothly, or at once with `prefers-reduced-motion: reduce`), move the focus to that heading, and keep the chosen section active for 600 ms.
5. WHEN a tab section is chosen, THE UI SHALL select that step or group, scroll to the tab bar, and move the focus to the selected tab.
6. THE link of a Page_Section SHALL point to the route of its own page, and choosing it SHALL NOT change the address.
7. THE Active_Section SHALL have `aria-current="location"`.

### Requirement 13: The page transition

**User Story:** As a visitor, I want a short calm change between the pages, so that the app feels connected and not jumpy.

#### Acceptance Criteria

1. WHEN the visitor moves from one Content_Page to another, THE old page SHALL fade out in 100 ms and THE new page SHALL fade in over 180 ms while it rises 8 px, so the transition takes 280 ms at most.
2. THE Top_Bar and the Side_Panel SHALL NOT move or fade during the Page_Transition, and THE Page_Marker SHALL glide to the new current page in 220 ms. Changed by the look spec (Requirement 7): the Page_Marker is removed together with the page list; the Nav marks the current page.
3. THE browser's back and forward buttons SHALL play the same Page_Transition.
4. WHEN a new route arrives while a Page_Transition runs, THE Page_Host SHALL show the page of the latest route only, never two pages at once, and SHALL finish on the page of the last route requested.
5. WHEN the old page is leaving, THE Page_Host SHALL make it inert, and WHEN the new page is mounted, THE Page_Host SHALL move the focus to the new page's Page_Heading, so the focus is never left in a page that is gone.
6. WHERE `prefers-reduced-motion: reduce` is set, THE Page_Host SHALL show the new page at once, with no fade, rise or marker glide.
7. THE Page_Transition SHALL end in the same final layout as a change without motion.
8. THE Page_Transition SHALL run only between two Content_Pages. A change between a Content_Page and a map Scene, the Lab or the Code_Area SHALL keep the scene transition of the experience spec.

### Requirement 14: Existing animations stay

**User Story:** As the owner, I want every animation that exists to keep working, so that splitting the pages costs the app nothing.

#### Acceptance Criteria

1. THE Container_Transform from a Map_Card of the Maps_Page SHALL grow the card's preview into the map box as before, in 520 ms.
2. THE Map_Opening SHALL play from the Maps_Page the first time per visit, from a card or the Map_Switcher, and never from an address.
3. THE scene transitions of the map flow, the Lab's flask entrance, the Code_Area's power-on and monitor SHALL keep their timings.
4. THE Hero_Ring replay SHALL start only while the Home_Page is shown and its Plate is in view, and WHEN the Home_Page is left, THE replay SHALL pause without changing a pause the visitor made.
5. WHEN the Home_Page is shown again, THE Hero_Ring SHALL keep its state: a replay that ended stays at its last frame, and a replay the visitor paused stays paused.
6. WHERE `prefers-reduced-motion: reduce` is set, THE Hero_Ring SHALL show its last frame as before.

### Requirement 15: Scope and honesty

**User Story:** As the owner, I want this change to touch words, layout, routes and motion only, so that no number or run moves.

#### Acceptance Criteria

1. THE change SHALL NOT alter any run, request, Engine file, Worker file, fixture, `web/public/results.json` or `web/src/data/map-checks.json`.
2. THE six-map request snapshot test SHALL still pass.
3. EVERY number on screen that this spec adds SHALL be computed from our files (`results.json`, the fixtures, the How_File, the Map_Checks) and none SHALL be typed into a text.
4. EVERY result on the new pages SHALL stay labelled as a simulation, and the app SHALL NOT use the words "quantum computer", a speed claim or a winner word in any new text.
5. THE app SHALL make no request to another origin.
6. THE change SHALL leave nothing committed by the agent that makes it.

### Requirement 16: Tests and checks

**User Story:** As a developer, I want the new parts tested, so that the routes, the numbers and the words stay true.

#### Acceptance Criteria

1. vitest SHALL test: `parseRoute` and `formatRoute` for every route in the routes table including unknown and unlisted ones; the links of Requirement 5 and 7; the Nav items with CODE_AREA on and off and their `aria-current`; the Page_Sections of every Content_Page; the Active_Section rule as a property test; the Page_Transition state machine as a property test; the Summary against `results.json` for every map; and the word test over every new or changed text.
2. THE smoke test SHALL check: the Wordmark and the hero on `#/`; a page change to `#/maps` and to `#/how` by the Nav; a map opened from `#/maps` with its Map_Opening; both Rule_Maps; 0 requests to another origin; no page error.
3. THE layout check SHALL cover the Home_Page, the How_Page, the Maps_Page and the Measured_Page at 1366 x 768 and 375 px, with no sideways scroll, the Side_Panel on wide screens, the On_This_Page on narrow screens, one state in the middle of a Page_Transition, and the map Scenes at 1366 x 768 as before. Changed by the look spec (Requirement 9.3): also at 1920 x 1080, with the frame, the rails and the footer.
4. WHEN the work is done, THE agent SHALL run `npm test`, `npm run check` in `web/` and in `worker/`, the default build (the Rule_Maps are on by default), the smoke test and the layout check, and report every result.

### Requirement 17: The specs stay true

**User Story:** As the owner, I want the older specs to say what the app now does, so that nobody builds from a requirement that changed.

#### Acceptance Criteria

1. THE experience spec SHALL be updated where its requirements, design or tasks pin what this spec changes: Requirements 1.2, 1.4, 13.4, 27, 28.1, 28.2, 29.3, 29.4, 29.11, 31.4, 32.1, 38.3 and 38.4, the glossary entries Choose_Scene, Nav, Page_Ground, How_It_Works and Top_Bar, and the design's Routes, Top_Bar, hero and Path_Strip sections, each with a short "Changed by the pages spec" note.
2. THE rule-maps spec SHALL be updated where it pins the note wording (Requirement 8.4 and its design and task notes), with the same kind of note.
3. THE experience Requirement 29.11 (the first screen shows the Top_Bar, the hero and the top of the Path_Strip, and the Choose_Scene scrolls) and 29.4 ("Start with a map" scrolls to the maps section and focuses the selected tab) SHALL be replaced by the criteria of Requirements 5.3, 5.6 and 8.2 of this spec.
4. THE owner's file `.kiro/steering/honesty.md` SHALL get one changed line: the example in rule 4, from `("atoms weren't needed on this map")` to `("the rules finished before the atoms got a turn")`. THE README line that quotes the same example SHALL change the same way. NO other line of either file SHALL change.
