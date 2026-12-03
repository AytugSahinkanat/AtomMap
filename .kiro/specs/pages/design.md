# Design Document

## Overview

The pages spec turns the first page of AtomMap into four Content_Pages (Home_Page, How_Page, Maps_Page, Measured_Page), adds a "where am I" layer (a Nav with an `aria-current` marker and a Side_Panel with the sections of the page), plays a short Page_Transition between the Content_Pages, and replaces "the atoms were not needed" with a lesson. It changes text, layout, routing and animation only (Requirement 15).

Design decisions:

- **One Page_Host, one Stage.** All four Content_Pages mount inside the existing Stage, so the Top_Bar is one instance for all of them. The Measured_Page no longer makes its own Top_Bar and no longer replaces the whole app root.
- **Pages are made once and kept.** Each Content_Page is built the first time it is shown and detached when it is left. The hero's replay, the selected step and the selected Map_Group therefore survive a trip to another page. Pages get `show()` and `hide()` hooks.
- **Pure models first.** Routes, the page list, the Page_Sections, the Active_Section rule, the Page_Transition state machine and the Summary are pure functions with property tests. The DOM code only calls them.
- **Content to content uses its own transition, everything else keeps the scene transition.** The Page_Transition is a plain Web Animations API fade on the page element. It does not use `stage.swap`, the snapshot copies or the input shield, so a second click is never ignored and nothing is copied.
- **Tab sections follow the tab, anchor sections follow the scroll.** On the How_Page and the Maps_Page the sections are tabs of the page itself, so the highlight follows the selection. Only the Measured_Page has sections that are read by scrolling, so only it uses the IntersectionObserver.
- **The atoms text is one source.** `atomsNotNeededNote` stays the single source of the map notes, `ATOMS_NOT_NEEDED_TEXT` of the Hybrid card, and one sentence in `tutor/sentences.ts`.

## Architecture

```mermaid
flowchart LR
    subgraph web[web/ main thread]
      R[scenes/router.ts] --> M[main.ts route]
      M -->|content to content| PH[scenes/page-host.ts]
      M -->|from a Scene| ST[scenes/stage.ts swap]
      ST --> PH
      PH --> PT[scenes/page-transition.ts reducer]
      PH --> SP[scenes/side-panel.ts]
      SP --> PM[scenes/page-model.ts]
      PH --> HP[scenes/home-page.ts]
      PH --> WP[scenes/how-page.ts]
      PH --> CP[scenes/choose.ts Maps_Page]
      PH --> MP[screens/results.ts Measured_Page]
      MP --> SU[data/measured-summary.ts]
      TB[scenes/top-bar.ts Nav] --> R
    end
```

### Files

| Path | Purpose | New or changed |
|---|---|---|
| `scenes/router.ts` | Routes `home`, `how`, `choose` (Maps_Page), `measured`, `code` and the map Scenes; `pageOf(route)` | changed |
| `scenes/page-model.ts` | Pure: `PAGES`, `pageList`, `Section`, `sectionsFor`, `pickActiveSection`, page timings | new |
| `scenes/page-transition.ts` | Pure: the Page_Transition reducer | new |
| `scenes/page-host.ts` | DOM: layout, page slot, mounting, animation effects, focus, scroll to top | new |
| `scenes/side-panel.ts` | DOM: Side_Panel, On_This_Page, Page_Marker, the scroll watcher | new |
| `scenes/home-page.ts` | The Home_Page: hero and Path_Strip | new |
| `scenes/how-page.ts` | The How_Page: heading and How_It_Works | new |
| `scenes/choose.ts` | The Maps_Page only (hero, Path_Strip and How_It_Works leave it) | changed |
| `scenes/hero.ts` | h1 title, link buttons, "How it works" link, `setActive` for the replay, no `startWithMap` | changed |
| `scenes/path-strip.ts` | Step 1 link is `#/maps` | changed |
| `scenes/how-it-works.ts` | Its section becomes the page's body; its heading is no longer hidden | changed |
| `scenes/top-bar.ts` | Nav items, `currentPart`, pill scroll, no `scrollToMaps` | changed |
| `scenes/stage.ts` | Step 1 crumb links to `#/maps` | changed |
| `screens/results.ts` | Measured_Page: Summary, `details`, label, headings, ids, `createMeasuredPage` | changed |
| `data/measured-summary.ts` | Pure: the Summary_Lines | new |
| `data/map-checks.ts`, `scoreboard-model.ts`, `tutor/sentences.ts` | The new atoms wording | changed |
| `code/code-area.ts`, `code/power.ts` | "Back to the maps" links go to `#/maps` | changed |
| `main.ts` | Routing for Content_Pages, no `resultsBar`, ground class, worker rule | changed |
| `style.css` | `.page-layout`, `.side-panel`, `.on-this-page`, `.page-marker`, h1 of the hero, Summary | changed |

## Components and Interfaces

### Routes

```ts
type Route =
  | { scene: "home" }
  | { scene: "how" }
  | { scene: "choose" }                      // the Maps_Page, #/maps
  | { scene: "measured" }
  | { scene: "code"; item: string | null }
  | { scene: "map" | "run" | "results" | "lab"; map: MapSlug };

type PageId = "home" | "how" | "maps" | "measured";
function pageOf(r: Route): PageId | null;     // null for the map Scenes and the code area
```

| Hash | Route | Page | Notes |
|---|---|---|---|
| `""`, `#`, `#/` | `home` | Home_Page | Also trailing slash |
| `#/how` | `how` | How_Page | |
| `#/maps` | `choose` | Maps_Page | |
| `#/results` | `measured` | Measured_Page | unchanged |
| `#/map/<slug>` | `map` | Map_Scene | unchanged |
| `#/map/<slug>/run` | `run` | Run_Scene | unchanged |
| `#/map/<slug>/results` | `results` | Results_Scene | unchanged |
| `#/map/<slug>/lab` | `lab` | Lab | unchanged |
| `#/code`, `#/code/<id>` | `code` | Code_Area | unchanged, unknown while CODE_AREA is off |
| anything else, including an unknown slug | `home` | Home_Page | the address is replaced by `#/` |
| a known slug that is not a Released_Map | `choose` | Maps_Page | the address is replaced by `#/maps`; this keeps rule-maps Requirement 9.2 |

`formatRoute({scene:"choose"})` is `#/maps` and `formatRoute({scene:"home"})` is `#/`. Every existing caller of `formatRoute({scene:"choose"})` therefore leads to the Maps_Page without a change. `main.ts` keeps `route()` as the only place that reacts to the address.

### Page components

```ts
interface ContentPage {
  id: PageId;
  el: HTMLElement;                       // the page's root (inside .page-slot)
  h1(): HTMLElement | null;              // the one Page_Heading, tabindex -1
  sections(): Section[];                 // the Page_Sections now
  onSections(cb: () => void): void;      // the sections changed (Measured_Page after load)
  onActive(cb: (id: string) => void): void;  // tab sections: the selection changed
  goTo(s: Section): void;                // tab sections: select, scroll to the tab bar, focus the tab
  show(): void;                          // after mount: refresh data, start loads, resume the hero
  hide(): void;                          // before removal: pause the hero
  ready?: Promise<void>;                 // Measured_Page: data loaded
  enterParts(): HTMLElement[];           // parts that come in when a Scene change brings the page
}
```

| Page | File | h1 | Body |
|---|---|---|---|
| Home_Page | `scenes/home-page.ts` | hero title (`<h1 class="hero-title">`) | `createHero`, `createPathStrip` |
| How_Page | `scenes/how-page.ts` | "Four steps on a real map" | eyebrow "HOW IT WORKS", `createHowItWorks` |
| Maps_Page | `scenes/choose.ts` | "Choose a map" | eyebrow "MAPS", question, tabs, cards |
| Measured_Page | `screens/results.ts` (`createMeasuredPage`) | "What we measured" | Summary, Protocol, tables |

Each page root is a `main` element with the classes `scene` and `scene-<name>` (`scene-home`, `scene-how`, `scene-maps`; the Measured_Page keeps `screen results`). Each page keeps the classes `ground-line` on its sections, so the Page_Ground stays. The hero keeps its `aria-label="AtomMap"` on the section; the h1 is inside it.

### The Page_Host and its layout

```
div.stage
  div.page-layout.ground-col            (the one element a Scene change exits and enters)
    aside.side-panel.surface            (Wide only; persistent across Page_Transitions)
    div.page-slot                       (holds exactly one page root, or none)
      main.scene.<page> ...
```

`page-host.ts` exports `createPageHost({stage, pages, panel})` with:

- `showNow(id)`: mount without animation (used inside `stage.swap` `apply`, and for the first show).
- `request(id)`: the Page_Transition entry point (Requirement 13). `main.ts` calls it when the current top is a Content_Page.
- `el`: the `.page-layout` element, which `topEls()` returns while a Content_Page is on screen.
- `current()`: the PageId on screen or null.

Mounting a page does, in this order: replace the slot's child, `window.scrollTo(0, 0)` (instant), `page.show()`, `panel.setPage(id, sections, active)`, `focus(h1, {preventScroll: true})` and the live announcement `${page title}`. Leaving a page does `page.hide()` first.

`history.scrollRestoration = "manual"` is set at boot, so back and forward always open a page at its top (Requirement 8.2).

### Side panel model (pure)

```ts
type Section =
  | { kind: "anchor"; id: string; label: string; target: string }   // target: id of the heading element
  | { kind: "tab"; id: string; label: string };                     // id: the step "1".."4" or the Map_Group id

interface PageLink { part: "home" | NavPart; label: string; href: string; current: boolean }

function pageList(page: PageId | null, home, isListed, codeArea): PageLink[];
function sectionsFor(page: PageId, ctx: SectionCtx): Section[];
```

`SectionCtx` holds what the sections depend on: `shownGroups` (the Map_Groups with a Released_Map), `steps` (the `STEPS` of `howitworks/data.ts`), and `measured: {firstRuns: number; addedBlockIds: string[]} | null` (null while the file is loading or failed).

`pageList` is `[Home] + navItems(...)`, so the panel and the Nav cannot drift. The `current` flag is true for the item of the page shown ("Home" on the Home_Page).

`sectionsFor`:

| Page | Sections |
|---|---|
| home | none |
| how | four `tab` sections, id `"1"` to `"4"`, label `${STEPS[i].number} ${STEPS[i].title}` ("01 Read the map") |
| maps | one `tab` section per shown Map_Group, id the group id, label `GROUPS[i].label` ("Real places") |
| measured | `anchor` sections `measured-summary` "Summary", `measured-protocol` "Protocol", `measured-first` `First ${n} runs`, then one `measured-added-<block id>` per shown added block, labelled "Runs added later" (when there are two or more blocks: "Runs added later: <block id>") |
| measured, no data | none |

The DOM links of the panel have `href` equal to the route of their own page (`#/results`, `#/how`, `#/maps`), so a click that is not intercepted (new tab) opens the page, and an intercepted click never changes the address (Requirement 12.6).

### Active section rule (exact)

```ts
function pickActiveSection(
  sections: { id: string; top: number }[],   // in page order; top = getBoundingClientRect().top of the heading's section
  line: number,                              // 0.3 * window.innerHeight
  atBottom: boolean,                         // the end-of-page sentinel is in view
): string | null
```

1. If `sections` is empty: `null`.
2. Else if `atBottom`: the id of the last section.
3. Else: the id of the last section with `top <= line`; when no section has `top <= line`, the id of the first section.

The DOM watcher in `side-panel.ts` (anchor pages only):

- one IntersectionObserver per section element with `rootMargin: "-30% 0px -69% 0px"` and `threshold: [0, 1]` (a band 1% of the viewport high at 30% from the top);
- one more observer on a 1 px `div.page-end` sentinel after the content, default root, which sets `atBottom`;
- every callback recomputes `pickActiveSection` from the real `getBoundingClientRect().top` of each section element, so a section that was skipped during a fast scroll cannot leave a stale highlight;
- a `resize` listener recomputes;
- after a click the chosen id stays active for 600 ms (`pinnedUntil`), then the next callback decides;
- with no IntersectionObserver in the browser the active section is the first.

Tab sections: `page.onActive(cb)` reports the selected step or group. The page calls it from the selection function that tab clicks, arrow keys and `goTo` all use, so the highlight follows the selection whoever changed it.

### Side panel and On_This_Page (DOM)

```html
<aside class="side-panel surface">
  <nav aria-label="This site">
    <span class="page-marker" aria-hidden="true"></span>
    <ul class="panel-pages">
      <li><a href="#/" aria-current="page">Home</a></li>
      <li><a href="#/maps">Maps</a>
        <p class="panel-sub">On this page</p>        <!-- only under the current page, only when it has sections -->
        <ul class="panel-sections"> <li><a href="#/maps" aria-current="location">Real places</a></li> ... </ul>
      </li> ...
```

The On_This_Page is `<details class="on-this-page surface"><summary>On this page</summary><nav aria-label="On this page"><ul>…</ul></nav></details>`, inserted by the host right after the page's h1 (`h1.after(details)`), only when the page has sections. CSS shows the aside only above 60rem and the details only at 60rem or below, with `display: none`, so the hidden one is out of the accessibility tree.

Layout (Wide): `.page-layout { display: grid; grid-template-columns: 12.5rem minmax(0, 1fr); gap: 1.25rem; align-items: start; }`, the aside `position: sticky; top: 0.75rem; max-height: calc(100vh - 1.5rem); overflow-y: auto`. The page scrolls in the document (`document.scrollingElement`), so sticky works. At 1366 px the column is 72rem (1152 px), the content gets 932 px minus its own padding. Narrow: `.page-layout { display: block }` and the aside is `display: none`. Changed by the look spec: the grid is `210px minmax(0, 1fr)` inside the Content_Box (up to 100 rem), `.page-layout:has(> .side-panel[hidden])` has one column, and the page list and the Page_Marker are removed.

Page_Marker: a 2 px wide bar positioned with `transform: translateY(<top of the current link>)` and `height` of that link, `transition: transform 220ms var(--ease-out)`, no transition with reduced motion. The panel updates the marker after every `setPage` and after fonts load and on resize.

Active section marking: `aria-current="location"`, weight 500, a 2 px bar left of the link (`::before`), not colour alone.

Click on a section link (`click` handler, `preventDefault`):

- `anchor`: `document.getElementById(target).scrollIntoView({behavior: reduced ? "auto" : "smooth", block: "start"})` (the headings have `scroll-margin-top: 0.75rem`), then `focus({preventScroll: true})` on the heading (tabindex -1), then pin the id for 600 ms.
- `tab`: `page.goTo(section)`: select the step or group, `tablist.scrollIntoView(block "start")`, focus the selected tab with `preventScroll`.
- In the On_This_Page the `details` also closes (`open = false`).

### Transition model (state machine)

```ts
type Phase = "idle" | "leaving" | "entering";
interface PT { phase: Phase; shown: PageId | null; target: PageId | null }
type Ev =
  | { t: "request"; page: PageId; reduced: boolean }
  | { t: "leaveDone" } | { t: "enterDone" };
type Effect =
  | { e: "startLeave" } | { e: "cancelLeave" } | { e: "cancelEnter" }
  | { e: "swap"; page: PageId }      // unmount the old page, mount the new one, focus its h1
  | { e: "startEnter" };
function step(s: PT, ev: Ev): { state: PT; effects: Effect[] };
```

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> leaving: request(other page)
    idle --> idle: request(same page) / nothing
    leaving --> leaving: request(other page) / target = latest
    leaving --> idle: request(page being left) / cancelLeave
    leaving --> entering: leaveDone / swap(target), startEnter
    entering --> leaving: request(other page) / cancelEnter, startLeave
    entering --> entering: request(same page) / nothing
    entering --> idle: enterDone
```

Rules:

- With `reduced` true, `request` in `idle` gives `swap(page)` and stays `idle` (no animation).
- `request` of a different page in `leaving` only changes `target`. The effect list is empty, so the fade already running goes on and the swap lands on the latest target.
- `leaveDone` after the target was changed to the page being left is not possible: that case becomes `cancelLeave` and `idle` at once.
- `swap` is the only effect that changes which page is mounted, and it replaces the mounted page, so at most one page is ever in the slot.
- `shown` is always the mounted page. After the machine settles (`idle`), `shown` equals the target of the last `request` (Property 6).
- Stale events: the host numbers each animation and ignores a `leaveDone` or `enterDone` of an animation it has cancelled.

Host effects (`page-host.ts`), with `EASE_OUT` and `EASE_IN` from `transitions.ts`:

| Effect | Action |
|---|---|
| `startLeave` | old page root gets `inert`; `animate([{opacity:1},{opacity:0}], {duration: 100, easing: EASE_IN, fill: "forwards"})`; on `finished` send `leaveDone`; a 500 ms guard timer sends it too |
| `cancelLeave` | `anim.cancel()`; remove `inert`; the page shows as it was |
| `swap(page)` | `old.hide()`; replace the slot child; `window.scrollTo(0,0)`; `new.show()`; `panel.setPage(...)`; focus the new h1 (`preventScroll`); announce |
| `startEnter` | `animate([{opacity:0, transform:"translateY(8px)"},{opacity:1, transform:"translateY(0)"}], {duration: 180, easing: EASE_OUT, fill: "backwards"})`; on `finished` send `enterDone` |
| `cancelEnter` | `anim.cancel()` (the element returns to its plain CSS state), then the next `startLeave` runs |

Durations: `PAGE_LEAVE_MS = 100`, `PAGE_ENTER_MS = 180`, `PAGE_RISE_PX = 8`; the sum is 280 ms. The Top_Bar and the panel are outside `.page-slot`, so they do not take part. The panel's `setPage` runs at `swap`, which moves the Page_Marker with its own 220 ms transition and rebuilds the sections list.

Focus: the old page is `inert` from `startLeave`, and at `swap` the focus moves to the new h1, so it is never left inside a removed page. Between those moments the focus sits on the document body, or stays in the Top_Bar when the visitor clicked a Nav link.

Not used by the Page_Transition: `stage.locked`, the `stage-shield` and `snapshot` copies. A second click is therefore never ignored.

Scene changes: `main.ts` decides. `route()` for a Content_Page does:

```
if top === "page":  host.request(pageId); return          // Page_Transition
else:               stage.swap({ exit: topEls(), apply: showNow(pageId) ... })   // as before
```

`topEls()` returns `[host.el]` while a Content_Page is on screen. From a Content_Page to a map Scene the old `stage.swap` runs with the `.page-layout` as the exit part, and the Container_Transform and the Map_Opening work as before (the Maps_Page is `top === "page"` and `fromCard` is checked against `host.current() === "maps"`).

The hero: `hero.setActive(false)` is called from the Home_Page's `hide()`, `setActive(true)` from `show()`. While inactive, the frame loop does not advance (the same check as `document.hidden`) and no timer is left running; `pausedByVisitor` is not touched. `show()` calls `schedule()` only when the replay was playing. The first start still comes from the IntersectionObserver at 50% on the Plate, which only fires while the Home_Page is attached. The ResizeObserver redraws on re-attach.

### The Summary (pure)

```ts
interface SummaryLine { map: string; name: string; text: string }
function summaryLines(file: ResultsFile, listed: (map: string) => boolean, name?: (map: string) => string): SummaryLine[];
function formatRange(min: number, max: number): string;   // "8.6 to 20.6%" or "3.8%"
```

Computation: take the runs of the first block and of every block that `listedAddedBlocks(file.added, listed)` keeps. Group by `run.map` in order of first appearance. For each map: `ok` = runs with `status === "ok"`; `bad` = the others; `shares` = `ok.map(r => r.quantum_share.Hybrid)`; `zeros` = shares equal to 0; `rest` = shares not 0; `n = ok.length`; `z = zeros.length`.

- `n === 0`: text `${name}: no run finished` (the line says what is true; nothing is computed).
- `rest.length === 0`: `${name}: the rules finished alone in all ${n} runs`.
- `z === 0`: `${name}: the atoms made ${formatRange(min, max)} of the hybrid's picks (${n} runs)`.
- else: `${name}: the rules finished alone in ${z} of ${n} runs; in the other ${rest.length} the atoms made ${formatRange(min(rest), max(rest))} of the hybrid's picks`.
- When `bad.length > 0`, `; ${bad.length} runs did not finish and are not counted` is added at the end ("1 run did not finish" for one).

`formatRange` rounds to one decimal, drops a trailing ".0", and writes `${a} to ${b}%` when a differs from b, else `${a}%`. The names are the file's map names ("Wifi hall", "Wifi hall, sparse control", "Kadıköy, Istanbul"); for the added blocks `park_trees` is "Park trees" and `billboards` is "Billboards", and any other fixture name is its words with the first letter in capitals. The function reads nothing but its arguments.

With the committed file the lines are:

- Wifi hall: the atoms made 8.6 to 20.6% of the hybrid's picks (10 runs)
- Wifi hall, sparse control: the atoms made 3.8 to 6.1% of the hybrid's picks (10 runs)
- Kadıköy, Istanbul: the atoms made 4 to 9.7% of the hybrid's picks (10 runs)
- Park trees: the rules finished alone in all 10 runs
- Billboards: the rules finished alone in all 10 runs

(Written here only to show the shape. The app computes them; no line is typed in.)

### Measured_Page structure

```
main.screen.results
  h1  What we measured
  a.back-link  Back to the maps  (#/maps)
  p.results-notice            (only for example data)
  section#measured-summary    h2 Summary, p intro, ul.summary-lines, 3 p why, p.citation
  section#measured-protocol   h2 Protocol, protocol text, scope, settings dl, h3 How these runs were made
  section#measured-first      h2 First <n> runs, details > summary + table
  section#measured-added-<id> h2 Runs added later, protocol text, h3 How these runs were made, details > summary + table
  p reproducibility, p ideal-simulation, p citation
```

`renderHowMade` makes an `h3` instead of an `h2`. The table caption gets one more sentence (Requirement 2.3). The `details` summary texts: `Show the ${n} runs` for the first block and `Show the ${n} added runs` for an added block, with n the number of rows in that table. The ids are constants shared by the renderer and by `sectionsFor("measured")`.

`createMeasuredPage()` shows the loading state, calls `showResults`, then sets its `ready` promise and tells `onSections`. `sections()` returns `[]` until the file is shown.

### Nav

`navItems(labMap, codeArea)` (changed after the QA report: it used to take the Home_Store) returns, in order: `maps` "Maps" `#/maps`, `how` "How it works" `#/how`, `lab` "Lab" `#/map/<map>/lab` inside a map, else `#/lab` (the page "Choose a map for the lab", a fifth Content_Page `labpick`; experience spec, Requirement 28.3), `code` "Code" `#/code` (only while `codeArea`), `measured` "What we measured" `#/results`. `NavPart` gains `"how"`.

`currentPart(route)`: `home` gives `null`; `how` gives `"how"`; `choose`, `map`, `run` and `results` give `"maps"`; `lab` gives `"lab"`; `code` gives `"code"`; `measured` gives `"measured"`. The Wordmark link gets `aria-current="page"` when the route is `home` and none otherwise.

The `maps` click handler that scrolled (`scrollToMaps`) is removed with `scrollToMaps` itself. After each `build()` the Top_Bar scrolls the current link into view inside the pill with `scrollLeftFor` (`map-tabs.ts`) with a 6 px margin, moving only `nav.scrollLeft`, smoothly unless reduced motion.

The tag line shows on every Content_Page: the stage calls `setStep(null)`, which sets the bar to full size, as it does for the Choose_Scene now.

### Links that change

| Where | Was | Becomes |
|---|---|---|
| Hero "Start with a map" | button that scrolls | `<a class="btn-primary hero-btn" href="#/maps">` |
| Path_Strip step 1 "continue" | button that scrolls | `<a class="path-link" href="#/maps">` |
| Scene_Steps "1 Choose a map" | `#/` | `#/maps` |
| Measured_Page back link | `#/`, "Back to the map" | `#/maps`, "Back to the maps" |
| Code_Area and its power screen "Back to the maps" | `#/` | `#/maps` |
| Nav "Maps" | `#/` plus a scroll | `#/maps` |
| Hero | none | new quiet link "How it works" to `#/how`, in `div.hero-fine` next to `p.hero-note` |

`startWithMap`, `mapsFocusTarget`, `scrollToMaps` and their tests go away. The hero loses its `mapsSection` option.

### Texts

Every new or changed text, word for word. Strings set in code are exported constants so the word test can read them.

**Part 1: atoms wording**

| Place | Constant | Text |
|---|---|---|
| Note, stops | `atomsNotNeededNote("stops")` | In our runs the safe rules made every pick here before the atoms got a turn. The stops line up along the streets, and the rules solve such chains on their own. To watch the atoms work, open the wifi hall. |
| Note, stations | `atomsNotNeededNote("stations")` | In our runs the safe rules made every pick here before the atoms got a turn. The stations line up along the streets, and the rules solve such chains on their own. To watch the atoms work, open the wifi hall. |
| Note, billboards | `atomsNotNeededNote("billboards")` | In our runs the safe rules made every pick here before the atoms got a turn. The sites line up along each carriageway, and the rules solve such chains on their own. To watch the atoms work, open the wifi hall. |
| Note, park | `atomsNotNeededNote("park")` | In our runs the safe rules made every pick here before the atoms got a turn. To watch the atoms work, open the wifi hall. |
| Hybrid card | `ATOMS_NOT_NEEDED_TEXT` | the rules finished before the atoms got a turn |
| Tutor Step 7 | in `sentences.ts` | Quantum share: 0%. The rules finished before the atoms got a turn. |
| Table column | `headers()` | Rules finished alone |
| Table cell | `renderRunRow` | yes / no |
| Caption sentence | added to the table caption | The column "Rules finished alone" is called "atoms not needed" in the protocol text. |

**Measured_Page**

| Place | Text |
|---|---|
| Summary heading | Summary |
| Summary intro | Counted from the tables below. All results are simulation. |
| Why 1 | The atoms get work to do on dense, tangled maps like the wifi hall, and even there they make only a minority of the picks. |
| Why 2 | On chains and sparse maps, the safe rules often make every pick first, and the atoms never get a turn. |
| Why 3 | This page is about where atoms fit, not about a score. |
| Citation line | Method: qReduMIS, <CITATION>. This is our own implementation. (`CITATION` from `scoreboard-model.ts`: "Schuetz et al., Phys. Rev. Research 8, 033296 (2026), doi:10.1103/nh3b-1wv5") |
| Protocol heading | Protocol |
| First block heading | First <n> runs |
| Added block heading | Runs added later |
| First `details` summary | Show the <n> runs |
| Added `details` summary | Show the <n> added runs |
| Back link | Back to the maps |

Two guards keep "Why 1" true. A vitest asserts that the committed file has a "Wifi hall" map and that every Hybrid Quantum_Share in it is under 50. If either fails, the sentence is not shown and the test says why.

**Pages and navigation**

| Place | Text |
|---|---|
| Home h1 | Pick as many points as you can on a real map. (`HERO_TITLE`) |
| Hero link | How it works |
| How eyebrow | HOW IT WORKS |
| How h1 | Four steps on a real map |
| Maps eyebrow, h1 | MAPS, Choose a map |
| Nav | Maps, How it works, Lab, Code, What we measured |
| Panel page list | Home, Maps, How it works, Lab, Code, What we measured |
| Panel nav name | This site |
| Panel sub heading and `details` summary and nav name | On this page |
| Live announcements | Home, How it works, Choose a map, What we measured |

### Page headings (h1)

| Page | h1 |
|---|---|
| Home_Page | the hero title: "Pick as many points as you can on a real map." |
| How_Page | "Four steps on a real map" |
| Maps_Page | "Choose a map" |
| Measured_Page | "What we measured" |

The old How_It_Works `h2` (hidden) becomes a visible `h2` only inside the page when a step needs it; the page's `h1` replaces it, so the section no longer has its own hidden heading. The hero's `p.hero-title` becomes `h1.hero-title` with the same CSS, and `h1` global rules are overridden by the class.

## Data Models

```ts
type PageId = "home" | "how" | "maps" | "measured";

interface PageDef {            // PAGES, in Nav order with home first
  id: PageId; label: string; href: string; h1: string; announce: string;
}

type Section =
  | { kind: "anchor"; id: string; label: string; target: string }
  | { kind: "tab"; id: string; label: string };

interface SectionCtx {
  shownGroups: HomeTab[];
  steps: readonly { number: string; title: string }[];
  measured: { firstRuns: number; addedBlockIds: string[] } | null;
}

interface PT { phase: "idle" | "leaving" | "entering"; shown: PageId | null; target: PageId | null }
interface SummaryLine { map: string; name: string; text: string }
```

No stored data changes. The Home_Store, Local_Progress and the Code_Store keep their keys and shapes.

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Routes round trip

*For any* route made of a page, a code item or a map slug with a scene, `parseRoute(formatRoute(r))` equals `r`.

**Validates: Requirements 4.1, 4.2, 4.6**

### Property 2: Every hash gives a route, and unknown ones give home

*For any* string used as a hash, `parseRoute` returns a valid route, and *for any* string that is not one of the routes of the table, the route is `home`. *For any* known map slug that is not listed, the Maps_Page is shown.

**Validates: Requirements 4.3, 4.4**

### Property 3: At most one Nav item is current

*For any* route, CODE_AREA setting and Home_Store, the Nav has at most one item with `aria-current="page"`; the map Scenes mark Maps, the Home_Page marks none, and "Code" is in the Nav exactly when CODE_AREA is on.

**Validates: Requirements 9.2, 9.3, 9.5**

### Property 4: The Page_Sections follow the page

*For any* set of shown Map_Groups, any run count and any list of added block ids, `sectionsFor` gives none for the Home_Page, four tab sections for the How_Page, exactly the shown Map_Groups for the Maps_Page, and for the Measured_Page "Summary", "Protocol", the first-runs entry and one entry per added block, with ids that are all different.

**Validates: Requirements 10.2, 10.3**

### Property 5: The Active_Section rule

*For any* list of sections in page order with non-decreasing tops, any line and any `atBottom`, `pickActiveSection` returns null only for an empty list, returns an id of the list otherwise, returns the last id when `atBottom` is true, and otherwise returns the last section whose top is at or above the line (the first when there is none). *For any* increasing sequence of lines the returned index never decreases.

**Validates: Requirements 12.1**

### Property 6: Latest request wins and one page at a time

*For any* sequence of requests (any pages, reduced motion on or off) and animation-end events applied to the Page_Transition machine, the number of mounted pages is at most one at every step, and once the machine has settled the shown page equals the page of the last request.

**Validates: Requirements 13.4, 13.5, 13.6**

### Property 7: The Summary equals an independent count

*For any* set of runs with Hybrid shares in 0 to 100 and statuses ok, failed or bad, `summaryLines` gives one line per map in order of first appearance; the counts in a line equal a direct count of the ok runs; the range in a line is the minimum and maximum of the non-zero shares and both are shares that occur in the runs; and a map whose ok runs all have share 0 gets the "rules finished alone in all n runs" form.

**Validates: Requirements 3.2, 3.3, 3.4, 3.5, 3.6, 3.7**

### Property 8: No banned word in any text of this spec

*For any* text in the list of new and changed texts (notes, card text, tutor sentence, Summary lines made from any runs, page headings, panel labels), the lower-cased words contain none of "beat", "win", "winner", "won", "lose", "lost", "better", "worse", "best", "faster", "speed", and the text does not contain "quantum computer", "the atoms were not needed" or "atoms weren't needed".

**Validates: Requirements 1.7, 1.8, 15.4**

## Error Handling

| Case | Behaviour |
|---|---|
| Unknown hash | Home_Page, address replaced by `#/` (4.3) |
| Known slug, not a Released_Map | Maps_Page, address replaced by `#/maps` (4.4) |
| `results.json` fails to load or fails validation | Measured_Page shows the error as now, with no Summary and no sections; the panel lists pages only |
| A map in the file has no ok run | Its Summary_Line says "no run finished"; no number is made up |
| The How_File or the hero shots fail to load | The pages show their existing plain notices (experience Requirements 29 and 32); the page still opens |
| No IntersectionObserver | The first section is active; clicks still scroll and focus |
| An animation never settles | A 500 ms guard sends the missing event, so the machine cannot stay in `leaving` or `entering` |
| `prefers-reduced-motion: reduce` | `swap` at once, no `animate` call, no marker transition, instant scroll |
| Storage throws | As before: the Home_Store falls back to the first Map_Group and the wifi hall for the Lab link |
| A Page_Transition and a Scene change at once | `route()` for a Scene waits for `stage.locked` as before; a Content_Page request while a Scene transition runs waits the same way, and the latest address counts |

## Testing Strategy

Property-based tests use fast-check, which the project already uses, with at least 100 runs each. Each is tagged `Feature: pages, Property N: <title>`. Each property is one test.

Unit and example tests (vitest):

- Routes: the table above, trailing slashes, `#/map/nonsense` (home), `#/map/park-trees` with the Rule_Maps off (maps).
- Links: the hero "Start with a map" and the Path_Strip step 1 link are `#/maps`; the hero link "How it works" is `#/how`; the Scene_Steps crumb is `#/maps`; the Measured_Page back link; the Code_Area links.
- Nav: items and hrefs with CODE_AREA on and off, `aria-current`, the Wordmark's `aria-current` on home, the pill scroll with `scrollLeftFor`.
- Pages: each page has exactly one `h1` with its text; the Home_Page holds nothing but the hero and the Path_Strip; the Maps_Page holds the tabs and the cards; the How_Page holds the four tabs.
- Side panel: its list equals `[Home] + navItems`; sections per page; `aria-current="location"` on the active section; the On_This_Page has the same links and closes on a click; section links keep the address.
- Wording: the exact text of each note, the Hybrid card, the Tutor sentence and the column label; no old phrase left in `web/src` outside `results.json`'s protocol text.
- Summary against the file: the Summary lines of the committed `results.json` equal the lines built by an independent count in the test; the guards for "Why 1".
- Scope: the six-map request snapshot test and the existing `results.json` and `map-checks.json` tests pass unchanged; `git diff --stat` shows no change to them.

Browser checks:

- Smoke (`web/scripts/smoke.mjs`): the Wordmark and the hero on `#/`; the Nav changes the page to `#/maps` and to `#/how`; a map is opened from `#/maps` and its Map_Opening plays; both Rule_Maps; 0 requests to another origin; no page error. With reduced motion no `Element.animate` call happens.
- Layout check (`web/scripts/layout-check.mjs`): the four Content_Pages at 1366 x 768 and 375 px, no sideways scroll, the Side_Panel present at 1366 and the On_This_Page at 375, the Home_Page's first screen, one state in the middle of a Page_Transition (a Nav click, 110 ms later: one page root in the slot, the Top_Bar and the panel in the same place), and the map Scenes at 1366 x 768 as before.

Property-based testing does not apply to the layout, the animation timing or the focus behaviour. They use the browser checks and example tests.

## Decisions

Decisions made without the owner, as the brief asked.

1. **Route naming.** The Maps_Page keeps the route scene name `choose` (the Choose_Scene of the older specs); `home` and `how` are new. This keeps `StepScene`, `main.ts` and the old specs' words valid.
2. **Unknown hash.** An unknown hash goes to the Home_Page and the address becomes `#/`. A known but unlisted map slug goes to `#/maps`, so rule-maps Requirement 9.2 stays true.
3. **Home h1.** The hero title becomes the h1 of the Home_Page. The How_Page's h1 is "Four steps on a real map", written for this spec.
4. **Pages built once.** Pages are kept and reused, so the hero replay state, the selected step and the selected Map_Group survive a visit to another page.
5. **Measured_Page inside the Stage.** It uses the app's one Top_Bar instead of its own. `resultsBar` goes away. It still does not start the Worker.
6. **Worker.** Home, How and Maps start the Worker in the background (as the Choose_Scene did); Measured does not.
7. **"Picked every point" is wrong.** The brief's example sentence says the rules "picked every point". Picks are a subset of the points, so the note says the rules "made every pick". "In our runs" stays because the Map_Check has three seeds.
8. **The invitation is plain text.** "To watch the atoms work, open the wifi hall." is not a link, so the note stays one string for the card and the Answer_Box.
9. **Hybrid card and Tutor wording.** The card says "the rules finished before the atoms got a turn". The Tutor sentence of Step 7 gets the same words. Step 1's "The rules made all N picks on their own." stays.
10. **Table cell.** The cell reads "yes" or "no". The protocol text in `results.json` still says "atoms not needed" and is shown as written, so the table caption says that the column is that one.
11. **The paper.** The README has no notes on the paper's findings and `docs/` does not exist, so the brief's sentences that the paper reports the same and that the hybrid matched its classical informer are left out. The Summary cites the paper as the README does and says only what our runs show. If the owner adds a paper note to the README later, a sentence can be added.
12. **"Why" sentences are guarded.** A test asserts that the wifi hall is in the file and that every Hybrid share is under 50, so the sentence "even there they make only a minority of the picks" cannot become false unnoticed.
13. **Summary scope.** A Summary_Line is made for every map in the file. The Rule_Maps' lines show only for listed maps, as the added block is shown now. Runs that are not ok are not counted and are named.
14. **Section ids and headings.** "How these runs were made" becomes an h3 inside Protocol, so the panel lists exactly Summary, Protocol, First <n> runs, Runs added later. The first block gets the visible heading "First <n> runs" (n counted).
15. **Raw tables in `details`.** One `details` per block, closed by default, so the Summary and the Protocol are what the visitor sees first.
16. **Page list.** The Side_Panel lists Home, Maps, How it works, Lab, Code (while CODE_AREA is on) and What we measured: the Nav plus Home, built from `navItems` so they cannot drift. Changed by the look spec (Requirement 7): the page list left the Side_Panel. `pageList` stays in `page-model.ts` for the word test; the footer's Explore column is built from `navItems`.
17. **Home has a panel.** On a wide screen the Home_Page shows the Side_Panel with the page list only. If the hero and the Path_Strip do not fit the first screen at 1366 x 768, the layout check reports the height and the task trims paddings; it does not remove the panel. Changed by the look spec: the Home_Page has no Side_Panel (it has no Page_Sections), so there is no page list to show there.
18. **Highlight on tab pages.** On the How_Page and the Maps_Page the sections are tabs of the page, so the highlight follows the selection. On the Measured_Page it follows the scroll with the rule of "Active section rule".
19. **Click on a tab section.** It selects the step or group, scrolls to the tab bar and focuses the tab. On an anchor section it scrolls to the heading and focuses the heading.
20. **Section links keep the address.** A section link points at the page's own route and its click is intercepted, so the hash router never sees a section.
21. **Active line.** 30% of the viewport height, with a 600 ms pin after a click, and the last section when the end of the page is in view.
22. **Narrow disclosure.** It exists only on pages that have sections and lists the sections only; the Nav pill already covers the pages on a phone. It closes when a section is chosen.
23. **Transition shape.** Out 100 ms, in 180 ms with an 8 px rise, 280 ms in all. It is sequential, not a crossfade, so two pages are never on screen. It does not lock input: the latest route wins.
24. **Content to Scene changes keep the scene transition.** The Page_Transition runs only between two Content_Pages.
25. **Scroll.** Every Content_Page opens at the top, also on back and forward (`history.scrollRestoration = "manual"`).
26. **Back link wording.** The Measured_Page back link now goes to the Maps_Page, so its label becomes "Back to the maps".
27. **Hero start button.** "Start with a map" becomes a link, because it now navigates. `startWithMap`, `mapsFocusTarget` and `scrollToMaps` are removed together with experience Requirement 29.4.
28. **Steering and README example.** The honesty rule 4 example line and the README line that quotes it change to "the rules finished before the atoms got a turn". Nothing else in either file changes.
29. **Pages and the Tag_Line.** The Tag_Line shows on all four Content_Pages, not only on two.
