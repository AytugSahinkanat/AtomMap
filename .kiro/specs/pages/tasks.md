# Implementation Plan: Pages

## Overview

The order is the owner's: part 1 (the atoms wording, the Measured_Page label and Summary), part 2 (separate pages and links), part 3 (Nav and Side_Panel), part 4 (Page_Transition), then the checks, the spec updates and a final checkpoint. Every task is for one agent and can be done without questions: the exact texts are in the design's "Texts" section and every open point is decided in its "Decisions" section.

Every task below leaves these untouched: runs, requests, the Engine, the Worker, fixtures, `web/public/results.json` and `web/src/data/map-checks.json`. The six-map request snapshot test must keep passing after every task. Nothing is committed.

Commands (from `web/` unless said otherwise):

```
npm test                    # vitest run
npm run check               # tsc, in web/ and in worker/
npm run build               # the default build, Rule_Maps on
npm run smoke
npm run layout-check
```

## Tasks

- [x] 1. Part 1: the atoms, from a verdict to a lesson
  - [x] 1.1 Change the atoms wording in the notes, the Hybrid card and the Tutor
    - In `web/src/data/map-checks.ts` change `atomsNotNeededNote` to the four texts of the design's Texts table; the `NotNeededReason` type stays; `ruleAnswerNote` keeps working
    - In `web/src/scoreboard-model.ts` set `ATOMS_NOT_NEEDED_TEXT` to "the rules finished before the atoms got a turn"; fix the comment in `web/src/screens/scoreboard.ts`
    - In `web/src/tutor/sentences.ts` change the Step 7 sentence to "Quantum share: X%. The rules finished before the atoms got a turn." (the number still comes from the run) and fix the comments there
    - Update the tests that name the old text: `data/us-maps.test.ts`, `data/rule-gate.test.ts`, `scenes/rule-maps.test.ts` (the "word for word" block), `scoreboard-model.test.ts`, `screens/scoreboard.test.ts`, `tutor/sentences.recorded.test.ts`; add the four notes, the card text and the Tutor sentence to the word list of `words.test.ts`
    - Add a test that no file under `web/src` outside tests and `results.json` contains "the atoms were not needed", "atoms weren't needed" or "The atoms weren't needed"
    - Write **Property 8** as a fast-check test over the list of new and changed texts (banned words, "quantum computer", the old phrases); comment `Feature: pages, Property 8: No banned word in any text of this spec`
    - Do not edit `web/scripts/smoke.mjs` or `layout-check.mjs` here (task 5.1 and 5.2 do)
    - Files: `web/src/data/map-checks.ts`, `web/src/scoreboard-model.ts`, `web/src/screens/scoreboard.ts`, `web/src/tutor/sentences.ts`, the tests above, `web/src/words.test.ts`
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 15.1, 15.2, 15.4_

  - [x] 1.2 Add the Summary, the column label and the new Measured_Page structure
    - New `web/src/data/measured-summary.ts` with `summaryLines` and `formatRange` exactly as in the design's "The Summary"; no number typed in
    - In `web/src/screens/results.ts`: header "Rules finished alone", cell "yes" or "no", the caption sentence about "atoms not needed", `renderHowMade` as an `h3`, the Summary section (heading, intro, lines, the three "Why" sentences, the citation line with `CITATION`), the section ids `measured-summary`, `measured-protocol`, `measured-first`, `measured-added-<id>` (export them as constants), the heading "First <n> runs", one closed `details` per block with the summary texts of the design, the back link "Back to the maps" with href `#/maps` (`BACK_LABEL`), and the Summary shown before the Protocol
    - Add the guard of the design's Decision 12: a test that the committed file has "Wifi hall" and every Hybrid share is under 50
    - Update `screens/results.test.ts` for the new label, headings and `details`; keep the protocol-text test, which still finds "atoms not needed" because the file is unchanged
    - Write **Property 7** (the Summary equals an independent count) and an example test that the lines of the committed `results.json` equal the independent count, for all five maps (the Rule_Maps' lines only when listed); comment `Feature: pages, Property 7: The Summary equals an independent count`
    - Add a few lines of CSS for `.summary-lines`, the `details` and the `h3` in `web/src/style.css`
    - Files: `web/src/data/measured-summary.ts`, `web/src/data/measured-summary.test.ts`, `web/src/screens/results.ts`, `web/src/screens/results.test.ts`, `web/src/style.css`
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 3.10, 7.6, 15.3_

- [x] 2. Part 2: separate pages and links
  - [x] 2.1 Routes for the four Content_Pages
    - In `web/src/scenes/router.ts` add the routes `home` and `how`, make `choose` the `#/maps` route, send unknown hashes to `home`, add `PageId` and `pageOf`, keep every other route; `formatRoute({scene:"choose"})` is `#/maps` and `formatRoute({scene:"home"})` is `#/`
    - Update `scenes/router.test.ts` and every test or code that built `formatRoute({scene:"choose"})` expecting `#/` (grep `"choose"` and `'#/'` in `web/src`)
    - Write **Property 1** (routes round trip) and **Property 2** (every hash gives a route; unknown gives home; an unlisted slug gives the Maps_Page, tested through the function main.ts uses to decide); comments `Feature: pages, Property 1: Routes round trip` and `Feature: pages, Property 2: Every hash gives a route, and unknown ones give home`
    - Files: `web/src/scenes/router.ts`, `web/src/scenes/router.test.ts`, other tests the grep finds
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 4.1, 4.2, 4.3, 4.4, 4.6_

  - [x] 2.2 The Home_Page: hero and Path_Strip
    - New `web/src/scenes/home-page.ts` (implements `ContentPage` of the design): `createHero` and `createPathStrip` only; `h1()` is the hero title
    - In `scenes/hero.ts`: `p.hero-title` becomes `h1.hero-title` (same look, `tabindex -1`); "Start with a map" becomes `<a class="btn-primary hero-btn" href="#/maps">` (`heroButtons` gets `href: "#/maps"` for `start`); add `div.hero-fine` holding `p.hero-note` and the quiet link "How it works" to `#/how`; add `setActive(on)` that pauses and resumes the replay loop without touching `pausedByVisitor`; remove `startWithMap`, `mapsFocusTarget`, the `mapsSection` option and their types
    - In `scenes/path-strip.ts`: the step 1 link is `<a href="#/maps">`; remove its `toMaps` option
    - Update `scenes/hero.test.ts` and `scenes/path-strip.test.ts` (remove the scroll tests, add the link tests); a hero test that `setActive(false)` stops frames and that a visitor's pause survives `setActive(true)`
    - Test that the Home_Page element holds exactly one h1 and nothing but the hero and the Path_Strip
    - Files: `web/src/scenes/home-page.ts`, `scenes/hero.ts`, `scenes/path-strip.ts`, `scenes/hero.test.ts`, `scenes/path-strip.test.ts`, a new `scenes/home-page.test.ts`, `web/src/style.css`
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.7, 8.1, 14.4, 14.5, 14.6_

  - [x] 2.3 The How_Page and the Maps_Page
    - New `web/src/scenes/how-page.ts` (eyebrow "HOW IT WORKS", h1 "Four steps on a real map", `createHowItWorks`, `load()` on `show()`); in `scenes/how-it-works.ts` remove the hidden `h2` and the eyebrow (the page owns them) and report the selected step through `onActive`
    - In `scenes/choose.ts` remove the hero, the Path_Strip and How_It_Works; the Maps_Page keeps the eyebrow "MAPS", the h1, the question, the tabs and the cards; implement `ContentPage`; report the selected Map_Group through `onActive`; `goTo` selects the group, scrolls to the tab bar and focuses the tab
    - Make the Scene_Steps crumb "1 Choose a map" link to `#/maps` in `scenes/stage.ts`
    - Update the tests that built the old Choose_Scene with the hero; keep the Map_Card, chip, tab and Map_Group tests; add: each page has one h1 with the design's text
    - Files: `web/src/scenes/how-page.ts`, `scenes/how-it-works.ts`, `scenes/choose.ts`, `scenes/stage.ts`, the tests of those files, `web/src/style.css`
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 5.1, 6.1, 6.2, 6.3, 7.1, 7.3, 8.1_

  - [x] 2.4 Mount the Content_Pages in the Stage with the Page_Host (no animation yet)
    - New `web/src/scenes/page-host.ts` with `createPageHost`, `showNow`, `current`, `el`; the `.page-layout` and `.page-slot` structure of the design; mounting does scroll to top, `show()`/`hide()`, focus the h1 without scrolling, and announce; `history.scrollRestoration = "manual"`
    - Turn the Measured_Page into `createMeasuredPage()` in `screens/results.ts` (loading state, `ready`, `sections()` empty until loaded, re-focus the h1 after load only when the focus is on the body or inside the page)
    - In `main.ts`: `Top` becomes `"none" | "page" | "flow" | "code"`; all four pages are shown through the host (from a Scene with `stage.swap`, `topEls()` returns `[host.el]`); remove `resultsBar`; the `ground` class on `html` for the four pages only; `stage.setStep(null)`; `startWorker()` for home, how and maps and not for measured; an unknown hash replaces the address with `#/`, an unlisted slug with `#/maps`; `fromCard` is valid when the Maps_Page is current; `route()` keeps waiting on `stage.locked` for Scene changes
    - Change the "Back to the maps" links in `code/code-area.ts` and `code/power.ts` to `#/maps`; update their tests
    - Content to content changes are plain `showNow` swaps in this task (task 4.2 adds the animation)
    - Files: `web/src/scenes/page-host.ts`, `web/src/main.ts`, `web/src/screens/results.ts`, `web/src/code/code-area.ts`, `web/src/code/power.ts`, their tests, `web/src/style.css`
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 4.1, 4.3, 4.4, 4.5, 4.7, 7.2, 7.4, 7.5, 7.6, 8.2, 8.3, 8.4, 8.5, 14.1, 14.2, 14.3_

- [x] 3. Part 3: Nav and Side_Panel
  - [x] 3.1 The Nav
    - In `web/src/scenes/top-bar.ts`: `navItems` gives Maps `#/maps`, How it works `#/how`, Lab, Code (CODE_AREA only), What we measured; `NavPart` gets `"how"`; `currentPart` returns `null` for home; the Wordmark link gets `aria-current="page"` on home; remove `scrollToMaps` and its click handler; scroll the current link into view inside the pill with `scrollLeftFor` after each build (only the pill moves)
    - Update `scenes/top-bar.test.ts` and `scenes/code-links-off.test.ts`; add **Property 3** (at most one Nav item is current; map Scenes mark Maps; Code only with CODE_AREA); comment `Feature: pages, Property 3: At most one Nav item is current`
    - Files: `web/src/scenes/top-bar.ts`, `scenes/top-bar.test.ts`, `scenes/code-links-off.test.ts`, `web/src/style.css`
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 9.1, 9.2, 9.3, 9.4, 9.5, 8.4_

  - [x] 3.2 The page model: sections and the Active_Section rule
    - New `web/src/scenes/page-model.ts` with `PAGES`, `pageList`, `Section`, `sectionsFor`, `pickActiveSection` exactly as in the design
    - New `scenes/page-model.test.ts`: the list equals `[Home] + navItems`; sections per page with the committed data; **Property 4** (the Page_Sections follow the page) and **Property 5** (the Active_Section rule); comments `Feature: pages, Property 4: The Page_Sections follow the page` and `Feature: pages, Property 5: The Active_Section rule`
    - Add every panel label and page title to the word test
    - Files: `web/src/scenes/page-model.ts`, `web/src/scenes/page-model.test.ts`, `web/src/words.test.ts`
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 10.2, 10.3, 12.1_

  - [x] 3.3 The Side_Panel and the On_This_Page
    - New `web/src/scenes/side-panel.ts`: the aside with one `nav` ("This site"), the page list with the current page marked, the sections under it with the sub heading "On this page", the Page_Marker, the On_This_Page `details` (inserted after the h1 by the host), `aria-current="location"` on the active section, shape and weight marking
    - The scroll watcher for anchor pages exactly as in "Active section rule": IntersectionObserver with `rootMargin: "-30% 0px -69% 0px"`, the `page-end` sentinel, recompute from real positions, 600 ms pin after a click
    - Click behaviour: anchor sections scroll (smooth, instant with reduced motion) and focus the heading; tab sections call `page.goTo`; section links keep the address (`preventDefault`, href is the page's own route); the `details` closes on a choice
    - Wire it in `page-host.ts` (`setPage`, `onSections`, `onActive`) and give the Measured_Page headings their ids and `tabindex -1`
    - CSS in `style.css`: `.page-layout` grid at Wide with a 12.5rem aside, sticky, Surface; Narrow shows only the `details`; the Measured_Page and the other pages fit beside the panel at 1366 px without sideways scroll
    - Tests (jsdom, with a fake IntersectionObserver): the panel's links and labels, the active section after a fake observer callback, a click on each kind of section, the `details` closes, no section link changes `location.hash`, the panel is absent on the Home_Page's section list but present with the page list
    - Files: `web/src/scenes/side-panel.ts`, `web/src/scenes/side-panel.test.ts`, `web/src/scenes/page-host.ts`, `web/src/screens/results.ts`, `web/src/style.css`
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.7, 11.1, 11.2, 11.3, 11.4, 12.1, 12.2, 12.3, 12.4, 12.5, 12.6, 12.7_

- [x] 4. Part 4: the Page_Transition
  - [x] 4.1 The Page_Transition state machine
    - New `web/src/scenes/page-transition.ts` with `step`, `PT`, `Ev`, `Effect` exactly as in the design, and the constants `PAGE_LEAVE_MS = 100`, `PAGE_ENTER_MS = 180`, `PAGE_RISE_PX = 8`
    - New `scenes/page-transition.test.ts`: **Property 6** (latest request wins and at most one page mounted; random requests, `leaveDone` and `enterDone` in any order, stale events ignored); example tests for each arrow of the diagram; the durations add up to 300 ms or less; comment `Feature: pages, Property 6: Latest request wins and one page at a time`
    - Files: `web/src/scenes/page-transition.ts`, `web/src/scenes/page-transition.test.ts`
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 13.1, 13.4, 13.6_

  - [x] 4.2 Play the Page_Transition in the Page_Host
    - Add `request(id)` to `page-host.ts` driven by `step`: `startLeave` (inert, 100 ms fade, 500 ms guard), `cancelLeave`, `swap`, `startEnter` (180 ms fade with 8 px rise, fill backwards), `cancelEnter`; numbered animations so stale events are ignored; no `stage.locked`, no shield, no snapshot
    - In `main.ts`, `route()` calls `host.request(id)` when the current top is a Content_Page, so the browser's back and forward play it too; a change to or from a Scene keeps `stage.swap`
    - The Page_Marker glides 220 ms to the new item (CSS transition on `transform`); with `prefers-reduced-motion: reduce` there is no `animate` call, no marker transition and the swap is at once
    - The hero replay pauses on `hide()` and resumes on `show()` as in task 2.2; verify the Container_Transform, the Map_Opening, the Lab entrance and the Code_Area power-on still run (existing tests plus the smoke and layout checks of tasks 5.1 and 5.2)
    - Tests: with fake `animate`, a request plays a leave then an enter; a second request during `leaving` ends on the second page with one page in the slot; the focus is on the new h1 after `swap`; with reduced motion no `animate` call
    - Files: `web/src/scenes/page-host.ts`, `web/src/main.ts`, `web/src/scenes/page-host.test.ts`, `web/src/style.css`
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 14.1, 14.2, 14.3, 14.4, 14.5, 14.6_

- [x] 5. Checks and spec updates
  - [x] 5.1 Update the smoke test
    - In `web/scripts/smoke.mjs`: open `#/` and check the Wordmark and the hero (caption counting, following an atom, fonts); change the page by the Nav to `#/maps` and to `#/how` and check the h1 and `aria-current`; open a map from `#/maps` and check its Map_Opening and that a click skips it; both Rule_Maps; the Hybrid card and Answer_Box now show the new texts (replace the regexes for "the atoms were not needed" and "atoms weren't needed on this map" with the new notes); the pages that did `goto(origin + "/")` and waited for "Choose a map" go to `#/maps`; 0 requests to another origin; no page error; with reduced motion no `Element.animate` call
    - Files: `web/scripts/smoke.mjs`
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 16.2, 1.1, 1.4, 14.2, 15.5_

  - [x] 5.2 Update the layout check
    - In `web/scripts/layout-check.mjs`: the Home_Page, the How_Page (each step), the Maps_Page and the Measured_Page at 1366 x 768 and 375 px (no sideways scroll; the Side_Panel present and not overlapping the content at 1366; the On_This_Page present and the panel absent at 375; the Home_Page's first screen shows the Top_Bar, the hero and the Path_Strip titles, and its height is reported); one state in the middle of a Page_Transition (a Nav click, then 110 ms: one page root in `.page-slot`, the Top_Bar and the panel at the same place as before); the map Scenes at 1366 x 768 as before; the Billboards card regex for the new note; the pages that waited for "Choose a map" at `/` go to `#/maps`; the existing contrast checks keep their targets, now on the pages that hold them
    - Files: `web/scripts/layout-check.mjs`
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 16.3, 5.6, 5.7, 10.4, 11.1, 13.2, 13.4_

  - [x] 5.3 Update the older specs, the steering example line and the README line
    - In `.kiro/specs/experience/requirements.md`, `design.md` and `tasks.md`: change what Requirement 17.1 lists, each with a short "Changed by the pages spec" note and the criterion text made true; replace 29.4 and 29.11 by the criteria of pages Requirements 5.3, 5.6 and 8.2 (say so in the note); update the glossary entries and the Routes, Top_Bar, hero and Path_Strip design sections
    - In `.kiro/specs/rule-maps/requirements.md` (Requirement 8.4), and its `design.md` and `tasks.md` notes where they quote the old wording: the new wording with the same kind of note
    - In `.kiro/steering/honesty.md`: change only the example in rule 4 to `("the rules finished before the atoms got a turn")`; in `README.md` change only the same example on its "Honest by design" line
    - Run `validate_spec_format` on every spec file changed
    - Files: `.kiro/specs/experience/*.md`, `.kiro/specs/rule-maps/*.md`, `.kiro/steering/honesty.md`, `README.md`
    - No change to runs, requests, engine, worker, fixtures, results.json, map-checks.json
    - _Requirements: 17.1, 17.2, 17.3, 17.4_

- [x] 6. Final checkpoint
  - From `web/`: `npm test`; `npm run check` in `web/` and in `worker/`; `npm run build` (default build, Rule_Maps on); `npm run smoke`; `npm run layout-check`; confirm `git status` shows no change to the Engine, the Worker, fixtures, `web/public/results.json` or `web/src/data/map-checks.json`; report every result and every layout number, including the Home_Page height; do not commit
  - Ensure all tests pass, ask the user if questions arise.
  - _Requirements: 15.1, 15.2, 15.5, 15.6, 16.4_

## Notes

- Tests are required: the property and unit tests named in Requirement 16 are part of the tasks that make the code, not separate tasks, and none is optional.
- Each task references the requirements it covers and the files it touches. A task that finds a file or test outside its list that pins the old behaviour fixes it in the same task and says so in its report.
- The older specs are updated only in task 5.3, so tasks 1 to 4 describe the app as the new design says.
- The agent that runs the tasks does not commit.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1"] },
    { "id": 1, "tasks": ["1.2", "4.1"] },
    { "id": 2, "tasks": ["2.2", "3.2"] },
    { "id": 3, "tasks": ["2.3"] },
    { "id": 4, "tasks": ["2.4"] },
    { "id": 5, "tasks": ["3.1"] },
    { "id": 6, "tasks": ["3.3"] },
    { "id": 7, "tasks": ["4.2"] },
    { "id": 8, "tasks": ["5.1"] },
    { "id": 9, "tasks": ["5.2"] },
    { "id": 10, "tasks": ["5.3"] }
  ]
}
```
