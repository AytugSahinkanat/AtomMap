# Design Document

## Overview

The experience spec rearranges the existing app into four Scenes, adds two Engine additions (a Shots_Event and optional Lab_Settings), a run animation that replays the real shots, a Hand_Pick mode, a Daily_Map with Local_Progress, the two US_Maps and a Lab.

Design decisions:

- **Scenes 2 to 4 share one map.** The Map_Scene, Run_Scene and Results_Scene have the same layout: the Scene_Steps on top, the map on the left and a side panel on the right. The map element (static canvas, dynamic canvas, accessible Point list) is created once per map and moved between these Scenes, not rebuilt. Only the side panel and the overlays change. This keeps the canvas state, gives the Container_Transform a fixed target and avoids redrawing thousands of street segments on every Scene change.
- **One router, one stage.** `scenes/router.ts` turns the hash into a route object and back (pure functions). `scenes/stage.ts` owns the current Scene, runs the transitions and blocks input while one runs. `main.ts` keeps the `#/results` route for the Results_Page.
- **Animation from events only.** The Shots_Event is the only new data the animation needs. Everything on screen during a run comes from `simulate`, `frequencies`, `shots` and `pick` events. Playback stays a pure reducer, which now also expands a Shots_Event into replay steps.
- **The Engine changes are additive.** Without `settings` and with emit off, the Engine's result text does not change. The Shots_Event comes from the repaired shots the Engine already computes for the frequencies.
- **Pure logic in small modules.** Routes, Hand_Pick stats, Daily_Map, Local_Progress, Run_Numbers and the replay reducer are pure functions with property tests. The DOM code only calls them.
- **The Lab is a separate overlay route.** It reuses the worker, `buildRequest` and the Scoreboard model, and adds nothing to the normal visit unless it is opened. It is built after the main flow and before the optional UI property tests. If time runs short, "Download run log" is cut first, then the experiment cards.
- **The simulator loads in the background.** The first page shows at once (the Home_Page; changed by the pages spec, it was the Choose_Scene). The run button shows the loading progress and waits for the Worker. Hand_Pick works during the wait.

## Architecture

```mermaid
flowchart LR
    subgraph web[web/ main thread]
      R[scenes/router.ts] --> ST[scenes/stage.ts + transitions.ts]
      ST --> CS[choose.ts]
      ST --> MS[map-scene.ts]
      ST --> RS[run-scene.ts]
      ST --> RES[results-scene.ts]
      ST --> LAB[lab/lab.ts]
      MS & RS & RES --> MV[map-view.ts: canvases + a11y]
      MS --> HP[hand-pick.ts]
      CS --> DM[daily/daily-map.ts]
      CS --> LP[daily/progress.ts]
      RS --> PB[render/playback.ts + shot-replay.ts]
      RES --> SB[scoreboard + tutor strip]
    end
    MV --> REQ[screens/map-request.ts buildRequest]
    REQ --> W[worker]
    W --> ENG[atommap.api.run]
```

New or changed files in `web/src/`:

| Path | Purpose |
|---|---|
| `scenes/router.ts` | `parseRoute(hash)`, `formatRoute(route)`, route types. Pure |
| `scenes/stage.ts`, `scenes/transitions.ts` | The app bar with the Scene_Steps, mounting Scenes, the exit and enter animations, the Container_Transform, the input lock |
| `scenes/choose.ts` | The Choose_Scene (the Maps_Page) and its Map_Cards. Changed by the pages spec: the hero, the Path_Strip and How_It_Works are no longer in it; they are in `scenes/home-page.ts` and `scenes/how-page.ts` |
| `scenes/card-preview.ts` | Draws a small preview of a map's Points and edges |
| `scenes/maps.ts` | The list of maps (name, title, chip kind, preview loader) and the chip state shared by the cards and the Map_Scene |
| `screens/map.ts` | The shared map of Scenes 2 to 4 and their panels: the side panel of the Map_Scene, the run bar and Scoreboard of the Run_Scene, the Tutor, Scoreboard and legend of the Results_Scene |
| `hand-pick.ts` | Valid_Picks, Clashes and Free_Points. Pure |
| `run-number.ts` | Random Run_Numbers, the Daily_Seed. Pure apart from `crypto.getRandomValues` |
| `daily/daily-map.ts` | Builds the Daily_Map from a Daily_Seed. Pure |
| `daily/progress.ts` | Local_Progress with a storage argument. Pure apart from the storage it is given |
| `render/shot-replay.ts` | Expands a Shots_Event into replay steps and folds them. Pure |
| `render/atoms-layer.ts` | Draws Atoms, Blockade_Halos, the Laser_Sweep and flashes on the dynamic canvas |
| `render/histogram.ts` | The Shot_Histogram (DOM, with a text alternative) |
| `data/map-checks.json` | The committed Map_Checks of the US_Maps |
| `answer.ts` | The Answer_Box texts and the Answer_Set from the run. Pure |
| `lab/lab.ts`, `lab/entrance.ts`, `lab/history.ts`, `lab/experiments.ts`, `lab/icons.ts` | The Lab |

`screens/map.ts` stays one module (built in task 6.4): it already owned the canvases, the a11y list, `layout()`, the run and the Scoreboard, all closely tied. It now makes its map element once and arranges the panels of Scenes 2 to 4 around it, reports each scene change before and after it (`sceneWillChange`, `sceneDidChange`), and offers `select(slug)`, `stopRun()`, `heading()` and `parts(scene)` to the stage. Its old toolbar moved into the Map_Scene side panel; the mode radios are gone (the Choose_Scene chooses the map). `screens/map-request.ts` keeps `buildRequest` as the only place that builds requests, with one new optional argument for Lab_Settings.

## Components and Interfaces

### Routes

```ts
type Route =
  | { scene: "home" }                 // #/ (pages spec)
  | { scene: "how" }                  // #/how (pages spec)
  | { scene: "choose" }               // the Maps_Page, #/maps (pages spec)
  | { scene: "map" | "run" | "results" | "lab"; map: MapSlug }
  | { scene: "measured" };            // the existing #/results page

parseRoute("#/map/hall/run")  -> { scene: "run", map: "hall" }
formatRoute({ scene: "map", map: "sf-bus" }) -> "#/map/sf-bus"
formatRoute({ scene: "choose" }) -> "#/maps"
```

Changed by the pages spec: `#/` is the Home_Page, `#/how` the How_Page and `#/maps` the Choose_Scene (the Maps_Page); see the pages design's "Routes".

Slugs: `hall`, `kadikoy`, `sf-bus`, `nyc-bike`, `your-map`, `today`. An unknown hash, slug or scene gives `{ scene: "home" }` and the address becomes `#/`; a known slug that is not a Released_Map gives `{ scene: "choose" }` and the address becomes `#/maps` (changed by the pages spec: it was `{ scene: "choose" }` for both). Routes are the only state in the URL. Map choices, Hand_Picks and runs live in memory, so a reload starts a fresh visit (Requirement 1.4 sends a stale run or results route to the Map_Scene).

`stage.ts` listens to `hashchange`. A route change while a transition runs is queued and applied when it ends (only the latest one). Leaving `run` through back stops the run in the worker as the ui spec's stop does now.

### Transitions

`transitions.ts` uses the Web Animations API (`element.animate`), no library.

| Move | Animation |
|---|---|
| Exit | the Scene root: opacity 1 to 0, scale 1 to 0.98, blur 0 to 4 px, 260 ms, ease-in |
| Enter | each element with `data-enter` in document order: opacity 0 to 1 and translateY 14 px to 0, 460 ms, delay 60 ms × index, `cubic-bezier(0.22, 1, 0.36, 1)` (ease-out, no overshoot) |
| Container_Transform | FLIP: measure the Card_Preview box and the map box, place a fixed-position copy of the preview over the card, animate its left, top, width and height to the map box in 520 ms with the same ease-out, then show the real map and remove the copy |

While any animation runs, `stage.locked` is true, a transparent overlay takes pointer events, and the keydown handler of the Stage ignores Enter, Space and the run shortcuts. The lock ends when every animation's `finished` promise settles, or after 1.2 s as a guard. With `prefers-reduced-motion: reduce`, `transitions.ts` skips all animations and swaps at once. Every animation ends at the element's CSS state (`fill: "backwards"` only holds the first frame during a delay), so the final layout equals the layout without motion (Requirement 4.6).

Outgoing parts are animated as snapshots: a copy of each part is laid over it (fixed position, inside `display: contents` copies of its ancestors so the CSS rules still match, canvases copied), the real DOM changes at once, and the copy fades out. So no state change waits for an exit animation, and a run starts the moment Run is pressed. Inside the map flow (Map_Scene, Run_Scene, Results_Scene) the map stays put: only the parts that differ between the two scenes go out and come in. The Container_Transform copy is a panel box holding the preview as an image with `object-fit: contain`, so the points never stretch while it grows.

The back button during a run stops it. The worker cannot stop a run halfway, so it finishes the dropped run; the client drops every message of that run, and a run started meanwhile waits until the dropped one has ended. The status line then says "Finishing the run you stopped first. Your run starts right after it."

### Loading in the background

The Loading_Screen of the ui spec is no longer shown in the normal flow. `main.ts` mounts the Stage and shows the page of the address at once (the Home_Page at `#/`; changed by the pages spec, it was the Choose_Scene), and starts the Worker at the same moment. The cards need only the fixtures, which are plain same-origin JSON files, so they do not wait for the Worker.

`state.ts` keeps the loading state as now (`loadPercent`, `loadStage`, `loadError`) and adds `ready: boolean`. The Map_Scene's run button reads it:

| State | Run button | Hint |
|---|---|---|
| loading | disabled, "Getting the simulator ready… 42%", the stage sentence of the old Loading_Screen under it (for example "loading a quantum simulator into your browser"), a thin progress bar inside the button | "Try it by hand while the simulator gets ready." |
| ready | enabled, "Run" | none; the live region says "The simulator is ready." once |
| error | disabled, "The simulator could not load" | the plain-words error of the old Loading_Screen |

The stage sentences and the error text come from `screens/loading.ts`, which keeps its pure parts (stage to sentence) and loses its screen. Hand_Pick, the Card_Previews, Your_Map editing and the Results_Page work in every state. A run route opened before `ready` shows the Map_Scene (Requirement 1.4).

### Choose_Scene and Map_Cards

`scenes/maps.ts` lists the maps in this order: wifi hall, Kadıköy cafés, San Francisco bus stops (Mission), New York bike-share stations (Greenwich Village), Your map, Today's map. Each entry has a slug, name, description, chip set and a loader that returns the Points and edges for a chip state.

Each Map_Card is a `<article>` with a heading, a description, a Card_Preview `<canvas>` (about 220 × 130 CSS px), its Card_Chips as small radio groups or a number input, and, for the US_Maps and the Daily_Map, a note line. The card body is one `<button>` covering the card except the chips, so a click or Enter on it opens the Map_Scene, and the chips stay separate controls (Requirement 2.5, 2.6). Its accessible name is "Open <name>, <N> points".

Card_Preview draws the edges and Points only (no streets, no walls), with `fitView` of the static layer, one batched path. Fixtures are loaded once and cached. The place fixtures are large, so the previews of Kadıköy and the US_Maps draw after their fixture loads. Until then the card shows "Loading the map…" in the preview box. The chip state of each map is kept in memory and passed to the Map_Scene.

Layout: at 1366 × 768 the cards sit in a 3 × 2 grid under the title. At 375 px they are one column and the Stage scrolls inside its own box (the page itself does not scroll sideways).

### Map_Scene

Side panel: the map's title (the scene heading), the label line, the distance toggle (kept in sync with the Card_Chip), the three How_To_Read items (inline SVG icons: a dot, two dots with a line, an atom with a play mark), the Hand_Pick readout and "Clear my picks", the run button and, for the US_Maps, the story line and the note of Requirement 13.4. Place maps keep their attribution line from the ui spec.

On Your map the "Points as text" panel is folded into a `<details>` element (closed by default, its summary is a keyboard control), and on a laptop the side panel scrolls inside its own box rather than make the page taller than the window. The Tutor's idle text is no longer shown (Requirement 3.3). `buildIdle` stays in `sentences.ts` for its tests and is not called by the Map_Scene.

### Run_Numbers

```ts
randomRunNumber(): number              // 1..9999 from crypto.getRandomValues
dailySeed(date: Date): number          // UTC YYYYMMDD, e.g. 20261204
```

The Results_Scene shows "Run #N" and two controls: "Repeat this run" (same N, map, chips and settings) and "Run again" (a new N). On the Daily_Map "Run again" is hidden. The Scoreboard's seed input and run-again form move out of the Scoreboard into the Results_Scene panel. The Lab has the only seed input (Requirement 5.6).

### Engine: Shots_Event

`simulator.part_frequencies` already loops over the shots and repairs each one with the Tile's seeded rng. It becomes:

```python
def part_shots(simulator, layout, edges, seed, shots=SHOTS) -> tuple[dict[str, float], list[list[int]]]:
    """Frequencies and, per shot, the indexes (into layout.ids) of the Points kept after repair."""

def part_frequencies(...) -> dict[str, float]:
    return part_shots(...)[0]          # unchanged result, same rng calls
```

`FrequencyCache.part_frequencies` stores the kept lists of the latest real call in `last_kept` (next to `last_shots`). In `loop.py`, right after the `frequencies` event:

```python
emit({"kind": "shots", "round": round, "step": step,
      "tile": list(part.ids), "kept": cache.last_kept})
```

`atoms_alone.py` computes its event frequencies in `_shot_frequencies` with its own rng. It returns the kept lists from the same loop and emits a `shots` event with them. No other rng call is added. `api.py` documents the new kind. The emit wrapper adds `type` and `competitor` as for the other kinds.

Size: a hero run has a few hundred Simulator calls, each at most 100 shots × at most 10 indexes, so well under 1 MB of messages per run.

### Engine: Lab_Settings

`model.validate_request` reads an optional `settings` object:

```python
@dataclass(frozen=True)
class Settings:
    shots: int = SHOTS          # 10..200
    top_share: float = TOP_SHARE   # 0.1..1.0

Request.settings: Settings | None   # None when absent, so a request without it runs exactly the old path
```

Errors are ValidationErrors with kind `invalid_settings` and messages such as "settings.shots must be an integer from 10 to 200, got 5" or "settings has an unknown key: steps. Allowed keys: shots, top_share". A boolean is not an integer.

Plumbing:

- `Simulator.run_tile(positions_um, seed, shots=SHOTS)`: the Braket simulator passes `shots` to `run`, and the test fake draws `shots` rows. The default keeps every existing call the same.
- When the request has `settings`, `run_competitors` wraps the Simulator once (`_ShotsSimulator`), so every call of the run, in the loop and in Atoms_Alone, asks for `settings.shots`. Without `settings` nothing is wrapped and every call is the old two-argument call. `settings.top_share` goes to `run_round` (Hybrid, Annealing_Rules, Coin_Flip_Rules). `top_group_size(n, share)` keeps `max(1, round(share * n))`. Coin_Flip_Rules has no ranking and picks among all remaining Points, so the share does not change it.
- The result text does not echo `settings`, so a request with the default `settings` gives the same text as one without (Property 3). The UI knows its own request and shows the Lab_Label from it.

`web/scripts/record-results.mjs` and `measure-limit.mjs` stop with a message when a request has `settings` (Requirement 17.6). `record-results.mjs` gets a `--check` flag that makes the 30 measured runs again and compares them with `results.json` without writing, to show that they still reproduce.

### Run animation

Playback (`render/playback.ts`) keeps its buffer, rAF loop and pure reducer. New pieces:

- **Replay steps.** When the reducer meets a `shots` event of the Hybrid, `shot-replay.ts` turns it into steps `{kind: "shot", tile, kept, index}` for index 0..n-1, queued before the next event. The speed control sets how many replay steps are due per frame (the default plays 100 shots in about 1.5 s). Skip applies all remaining steps without drawing.
- **Fold.** `foldShots(tile, keptLists, upTo)` gives each Point's count and glow `count / upTo`. After the last step this equals the `frequencies` event exactly, because both come from the same kept lists (Property 7). The reducer sets the glow target from the fold, not from the `frequencies` event, during a replay. When there is no `shots` event for a Group (cache hit), the `frequencies` event sets the glow at once and the status line says "results reused from an earlier step".
- **Atoms layer.** `render/atoms-layer.ts` draws on the dynamic canvas, for the current Group only: each Atom as a filled sphere sprite (teal, from the glow sprites) with a thin ring, its Blockade_Halo as a dashed circle of radius `(r / 2) × view.scale` (dashed so it is not colour alone), the Laser_Sweep as a soft vertical band moving left to right across the Group's bounding box during the time from the `simulate` event to the first replay step (at most 600 ms), and the flash of the Atoms kept in the current shot as a short brightening of their sphere (one frame of full glow, then back to the fold value).
- **Collapse.** An atom pick draws a pulse ring that shrinks into the locked shape (300 ms), and the `removed` neighbours fade (ui spec). A rule pick keeps the short pulse of the ui spec.
- **Histogram.** `render/histogram.ts` is a small DOM panel in the Run_Scene side panel: one bar per Atom (at most 10) with its id and "k of n", updated once per frame. It has `role="img"` and an `aria-label` that is updated at the end of each replay ("p03 kept in 52 of 100 shots, ...").
- **Reduced motion.** No sweep, no flashes, no pulse, no fade. Each Group shows its Atoms, halos, final glow and histogram at once, and there are no steps: with reduced motion the run does not step round by round (changed after the QA report). The Run_Scene shows its status line only, and the Results_Scene comes when the run is done.
- **Honesty.** The layer draws a halo only for Points of the current Group, flashes only Points listed in the current replay step, and never draws a glow that is not the fold or a `frequencies` value (Requirement 7.6). Steering rule of Requirement 20.

### Hand_Pick

```ts
interface HandPickStats { valid: number; clashes: [string, string][]; free: number; freeIds: string[] }
handPickStats(ids: string[], edges: [string, string][], picked: ReadonlySet<string>): HandPickStats
```

- `clashes`: the edges with both ends picked, sorted.
- `valid`: picked Points in no clash.
- `free`: Points not picked with no edge to any picked Point (Glossary). The hint counts each such Point alone. It is the number of single Points that fit now, not a promise of how many fit together.

The Map_Scene keeps one `Set` per map and distance setting. A click on the dynamic canvas uses `nearestPoint` (12 px) as now. On Your_Map an "Edit points / Pick points" toggle chooses whether a click edits the map or the Hand_Pick. Drawing: a picked Point gets a filled diamond; a Point in a clash gets a red diamond with a cross, and the clash edge is drawn red and dashed. The edges come from the same `buildRequest` edges as the run (Requirement 9.7).

You_Line: `You: ${valid}` plus ` (${clashes.length} clashes not counted)` when there are clashes. It sits under the four cards in the Scoreboard column, in the muted text colour, in a box without a border, so it never looks like a fifth card or a winner.

### Answer_Box

`answer.ts` is pure: `buildAnswer(input)` gets the mode, the map's words, the Point ids (and names on place maps), the edges of the run request, `result.competitors`, the Valid_Picks of the Hand_Pick (null on the channel plan or without one) and the Lab_Label, and returns every text of the box and the Answer_Set by Round. `whichLine(answer, id)` gives the line for a clicked Point and the ids to ring.

- Each finished plan's sets are read from `rounds[].picks` and checked: no edge of the request inside one Round's set, no Point in two Rounds, the count equal to `stats.total_picks`. A plan that fails is named with its reason and not counted.
- N is the largest count of a passing plan. The plan shown is the Hybrid when it found N, else the first in card order. The Hand_Pick takes its place only with strictly more Valid_Picks, and never on the channel plan (one set, not three channels).
- Maximality is checked on the Answer_Set: every other Point has an edge into it (channel plan: into each Round's set). Only then the "Every other one ..." line and "Click a point to see which." are shown.
- Words per map (`<noun>`, `<pair>`, `<near>`): Kadıköy "cafés", "within a 150 m walk", "within a 150 m walk of" (straight line: "closer than 150 m", "closer than 150 m to"); the US_Maps "bus stops" and "stations" with r from the fixture; Your_Map and the Daily_Map "points", "closer than r m".
- The box sits under the map, above "One run proves nothing." The map's height already takes the room under it into account, so the box makes the map shorter and the scene still fits 1366 x 768. "Show the list" is a `<details>` with a scrolling list of at most about four lines; opening it lays the map out again.
- "Show them on the map" calls the Plan_Selector (`scoreboard.selectPlan`), so the map, the legend, the Tutor's plan line and the exports all follow, as for a click on the card. For a Hand_Pick answer it draws the Valid_Picks as diamonds on the final map; the exports stay with the plans.
- A click or Enter on a Point after a finished run keeps the Tutor's "why" as before and also writes the box's which line. The box rings the neighbours only while the map shows a plan other than the Hybrid, so it never draws over the Tutor's own ring.
- The Lab_Label comes in through the input; until the Lab exists (task 14) it is always null.
### Map zoom

`render/zoom.ts` is pure. A zoom is `{k, tx, ty}` applied to the fit view in screen space: `screen' = k * screen + t`. It is again a `View`: `scale * k`, `offsetX * k + tx` and `height - k * height + k * offsetY - ty` (`zoomedView`), so `toScreenX`, `toWorldX`, the static drawing and the halo radius `(r / 2) * view.scale` work unchanged. `zoomAt(z, factor, x, y, w, h)` keeps the point under (x, y) still, `clampZoom` keeps `k` in 1 to 8 and `t` in `[w - k w, 0] x [h - k h, 0]`, so the map always covers its box. `FIT = {k: 1, tx: 0, ty: 0}` is the fit view exactly.

The static layer keeps its fit view and draws through the zoom; a new size resets the zoom to FIT. The dynamic layer gets new screen positions with `movePoints` (its picks, glow, rings and marks are kept, they are per Point). `render/gestures.ts` is a pure pointer machine: a press that moves less than 5 px is a tap (handled on release), more is a pan; two pointers pinch. map.ts binds it to the dynamic canvas, with the wheel. At 1x the canvas has `touch-action: pan-x pan-y`, so one finger scrolls the page; zoomed in it has `touch-action: none`. The three buttons sit in a row in the bottom left corner of the map box (the credit is bottom right, the hint top left); "+" and "−" zoom by 2x around the centre, "Fit" goes back to 1x, with a 200 ms ease-out unless reduced motion is set.
### Daily_Map

`buildDailyMap(seed)` with `mulberry32(seed)` (already in `your-map/editor.ts`):

- Area 120 × 80 m, r = 10 m, straight-line edges, Place mode, one Round.
- The area is cut into 4 × 3 slots of 30 × 26.7 m. A component is placed in a slot so that its bounding box keeps at least r/2 from the slot border. Two components are then at least r apart, so no edge joins them. The largest box that fits is 20 × 16.7 m.
- Component kinds, sized to fit that box: a **chain** of 3 or 4 Points in a zigzag (step 7.5 m, turn angle 100°, so second neighbours are 11.5 m apart, more than r; 4 Points span about 17 × 5 m); a **ring** of 5 Points (radius 6.8 m) or 6 Points (radius 8 m), both with an 8 m chord, so the next-but-one Points are 12.9 m and 13.9 m apart; a **square** of 4 Points with an 8 m side (diagonal 11.3 m, more than r); a **single** Point.
- **The Tangled_Cluster.** Separate chains, rings and squares are too easy: one pick on a ring leaves a path that the rules finish at the maximum, so every plan, even coin flip + rules, gets the maximum and all four tie every day. So each Daily_Map also has exactly one Tangled_Cluster of 8 to 12 Points in two neighbouring slots of one row (60 × 26.7 m, so its box is up to 50 × 16.7 m). Its Points are drawn uniformly in that box, at least 4 m apart (so they do not overlap on screen). A draw is kept only when the cluster is connected and the Rule_Pick_Process can reach at least two different final counts on it (below). Otherwise the generator draws again, up to 400 times, and then falls back to one fixed hand-made cluster that meets the same test.
- **Rule_Pick_Process check (`reachableCounts`).** On at most 12 Points the check is exact. A state is the set of Points left (a 12-bit mask). In each state the simplicial rule is applied until it stops, in the Engine's scan order (request order, restart after each action). Then the check branches over every Point left as the next non-rule pick. With memo on the mask, there are at most 4096 states. The result is the set of final counts any loop-based plan could reach, whatever its non-rule picks. The cluster needs at least two values in that set. That says the order of picks can change the count. It does not say that the plans will differ on a given day, and no text says so (Requirement 11.8).
- At least one chain, at least one ring or square, and the one Tangled_Cluster. The other ten slots get chains, rings, squares and singles, drawn from the generator until the total is 30 to 40. Each component gets a random rotation, redrawn until its box fits (rotation 0 after 8 tries). Then the slot order is shuffled (the cluster keeps two neighbouring slots), and empty slots stay empty.
- Ids `d01`, `d02`, ... in slot order. The result: `{ seed, r, points, edges, area, parts }`, where `parts` lists each component's kind and ids (for the tests).

Why this meets Requirements 11.3 and 11.7: a chain's end Point has one neighbour, so it is simplicial and the rules solve the chain. In a ring or square of 4 or more Points every Point has two neighbours that are not joined, so no Point is simplicial and the rules alone cannot finish it (the Classical_Rules are the single simplicial rule, `rules.py`). The Tangled_Cluster passes `reachableCounts` by construction. The test checks all of this on the graph for every date of a year.

The Daily_Map is a map entry with slug `today`. Its Run_Number is `dailySeed(today)`. "Today" is read once when the Choose_Scene opens. A visitor who stays past midnight UTC keeps that map until the next Choose_Scene.

### Local_Progress

```ts
interface Progress { v: 1; days: Record<string /* YYYY-MM-DD */, { best: number }> }
loadProgress(storage: Storage | null): Progress            // empty on any error or wrong shape
recordDaily(p: Progress, date: string, valid: number): Progress  // played, best = max
streak(p: Progress, today: string): number                 // consecutive days ending today or yesterday
saveProgress(storage: Storage | null, p: Progress): void   // try/catch, keeps the last 60 dates
```

Key `atommap.progress.v1`. `window.localStorage` itself is read in a try/catch, because some browsers throw on access. A shape check accepts only `{v: 1, days: {date: {best: integer >= 0}}}`. Anything else is treated as empty and replaced on the next save. Nothing is sent anywhere (Requirement 12.4). The streak counts a day as played when it has an entry. It counts back from today, or from yesterday when today is not played yet, so the card can say "3-day streak, play today to keep it".

### US_Maps and Map_Checks

`settings.ts` `PLACES` gets the two US_Maps with their display names. The fixture loader reads `r` from the fixture (150, 244 or 305) and checks `kind`, `story` and `names` or `merge` when present. `buildRequest` sends `graph: {r: fixture.r, edges}` for walking and `graph: {r: fixture.r}` for straight line. Export file names use the slugs `sf-bus` and `nyc-bike`.

`web/scripts/check-maps.mjs` (`npm run check-maps`, run by hand) runs seeds 1, 2 and 3 of each US_Map in the built site with the app's `buildRequest`. It writes `web/src/data/map-checks.json`:

```json
{ "date": "...", "commit": "...", "chromium": "...",
  "maps": { "sf_bus_stops": { "fixture": {"osm_data_timestamp": "...", "points": 55, "walking_edges": 70},
                              "runs": [{"seed": 1, "seconds": 4.1, "quantum_share": {"Hybrid": 0, ...}, "ok": true}, ...] } } }
```

Every run goes into the file, also a failed or slow one, and no run is repeated. The owner runs the script again after each new fetch of a US fixture.

The same script makes the **Daily_Check**: for each fixed date 2026-12-01 to 2026-12-10 (fixed in the script before measuring) it builds the Daily_Map with the app's own `buildDailyMap` and `buildRequest`, runs it once with its Daily_Seed, and writes a `daily` entry: `{date, seed, points, edges, seconds, ok, totals: {...}}`. A run over 60 s is written with `"over_limit": true`, and the script prints a plain line about it and changes nothing. The Daily_Map is not changed automatically. The owner and the developer look at the numbers first (Requirement 11.9). The Daily_Check does not gate the Daily_Map card in the app.

The app imports this file at build time. A US_Map is listed only when its entry exists, matches the loaded fixture (`osm_data_timestamp`, point and edge counts) and has three ok runs of 60 s or less (Requirement 13.6). The "atoms not needed here" note is shown only when all three runs have a Hybrid Quantum_Share of 0 (Requirement 13.5). Its text: "In our runs the safe rules made every pick here before the atoms got a turn. The stops line up along the streets, and the rules solve such chains on their own. To watch the atoms work, open the wifi hall." ("stations" for the bike map). Changed by the pages spec (Requirement 1): the old text said "so the atoms were not needed". The Results_Page gets one sentence under its protocol: "The measured protocol covers the wifi hall, the sparse wifi hall and Kadıköy only." (Requirement 13.7).

### Lab

Route `#/map/<map>/lab`, reachable from the Results_Scene's "Open the lab" button.

**Entrance** (`lab/entrance.ts`, about 1 s, Web Animations API): a full-screen layer fades to the lab background (`#07080f`) in 200 ms. An inline SVG Erlenmeyer flask (accent purple `#7f77dd` stroke, 1.5 px) draws its outline with a stroke-dash animation (300 ms). The teal (`#5dcaa5`) liquid rises by scaling a clipped rectangle from the bottom (300 ms). Three teal bubbles (circles) float up and fade (400 ms, 80 ms apart). The text "ENTERING THE LAB" (monospace, letter-spaced) fades in and rises 6 px (300 ms, starting at 600 ms). Then the entrance layer fades out while the lab panels enter with the Scene enter animation. Reduced motion: no entrance, the Lab appears at once.

**Layout:** a top bar (flask icon, "ATOMMAP LAB · <map name> · RUN <n>", "Lab settings, not the measured defaults.", "Leave the lab"), then three columns at 1366 px: instruments (controls and experiments) 22 rem, the map in the middle (the same map view), readouts and history 24 rem. One column at 60 rem or narrower. The background has a faint grid: a CSS background of two 1 px line patterns every 24 px at about 6% opacity. Labels and readouts use `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` (system fonts only). Panels use the panel colour, one shade darker in the Lab.

**Icons** (`lab/icons.ts`): four small line icons (flask, sliders, test tubes, gauge), drawn by hand as inline SVG `<path>`s, 16 × 16, stroke `currentColor`, used in the button and the panel titles. No icon set is copied, so no licence file is needed. If a set is used later, its licence goes into `docs/` with a note in the README.

**Controls** (`lab/lab.ts`), each with one line of instruction:

| Control | Range | Instruction |
|---|---|---|
| Seed | integer | "Same number, same result." |
| r (metres) | 2 to 400 | "How close is too close. A bigger r draws more lines." Read-only on walking maps, with "Walking distances were measured on the streets for r = N m. Switch to straight line to change it." |
| Shots per group | 10 to 200, default 100 | "How many times each group is simulated. Fewer shots, noisier advice." |
| Top group | 10% to 100%, default 40% | "The share of best-lit points the next pick is drawn from." |

"Run again" builds the request with `buildRequest(choice, seed, { shots, top_share })`. Errors are shown next to the control (Requirement 16.2).

**Experiments** (`lab/experiments.ts`): five cards (seed, 10 shots, top group 100%, top group 10%, bigger r), each with "Try: ..." and "Look for: ...", and a "Set it up" button that fills the controls (Requirement 16.5).

**History** (`lab/history.ts`): an in-memory array of `{runNumber, r, shots, topShare, totals, hybridShare}` for this visit, shown as a table with column headers and a caption.

**Export:** "Copy request" writes the exact JSON text sent to the worker with `navigator.clipboard.writeText` (with a text-area fallback). "Download run log" saves `{request, events, result}` as `atommap-<map>-run<n>-log.json`.

**For developers:** a short box with three lines of Python (`from atommap import api`, `print(api.run(request_json))`) and a link to the README section "Build on AtomMap".

**Labels:** a Lab_Run's result carries `lab: {shots, top_share}` in the UI's own run record (not from the Engine). The Scoreboard adds the Lab_Label under the cards. The Tutor's first line becomes "The run is finished. These results are a simulation with lab settings (shots N, top group P%), not the measured defaults." Exports add `lab_settings` (CSV column and GeoJSON member). The Tutor sentences themselves are unchanged and still read only that run's Facts (Requirement 18.2).

**Leaving:** "Leave the lab" or Escape fades the panels out (exit animation), routes to `#/map/<map>/results` and focuses the "Open the lab" button. The last Lab_Run stays on the Results_Scene with its Lab_Label (Requirement 18.4).

## Data Models

```ts
type MapSlug = "hall" | "kadikoy" | "sf-bus" | "nyc-bike" | "your-map" | "today";

interface MapEntry {
  slug: MapSlug; name: string; description: string;
  chips: ChipSpec[];                     // walls, distance or r
  load(chips: ChipState): Promise<{ points: Pt[]; edges: [string, string][]; choice: MapChoice }>;
  note?: string;                         // US_Maps (from map-checks.json), Daily_Map (progress)
}

interface RunRecord {                    // UI memory only
  map: MapSlug; chips: ChipState; runNumber: number;
  lab?: { shots: number; top_share: number };
  request: StartPayload; events: RunEvent[]; result: unknown;
}

// Engine event (new)
interface ShotsEvent { type: "run"; kind: "shots"; competitor: string; round: number; step: number;
                       tile: string[]; kept: number[][] }

// Engine request (new optional field)
interface StartPayload { /* existing */ settings?: { shots?: number; top_share?: number } }
```

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: The shots match the frequencies

*For any* valid request and Seed, run with the fake Simulator, every `shots` event is preceded by a `frequencies` event of the same Competitor, Round, step and Group, and for every Point of the Group the share of `kept` lists that contain its index equals its frequency.

**Validates: Requirements 6.1, 6.2, 6.4**

### Property 2: Progress events do not change the result (extended)

*For any* valid request and Seed, the result text with `emit=None` equals the result text with an `emit` that collects every event, including the `shots` events.

**Validates: Requirements 6.3, 6.5**

### Property 3: Default settings change nothing

*For any* valid request and Seed, the result text without `settings` equals the result text with `settings` `{"shots": 100, "top_share": 0.4}`, with emit off and with emit on.

**Validates: Requirements 17.3, 17.4**

### Property 4: Bad settings are refused with a reason

*For any* `settings` object with an unknown key, a value of the wrong type or a value outside its range, `api.run` returns a ValidationError of kind `invalid_settings` whose message names the key, and makes no Simulator call.

**Validates: Requirements 17.1, 17.2**

### Property 5: Hand_Pick numbers equal a brute-force count

*For any* small map (up to 12 Points, random edges) and any Hand_Pick, `handPickStats` gives the same Valid_Picks, Clashes and Free_Points as a brute-force check of every pair and every Point.

**Validates: Requirements 9.3, 9.7**

### Property 6: The Daily_Map is fixed by its date and has all three kinds of parts

*For any* UTC date in 2020 to 2040, `buildDailyMap(dailySeed(date))` gives the same map on every call, has 30 to 40 Points within the Point_Limit, has at least one component with a simplicial Point and no cycle (a chain), at least one component of 4 to 6 Points with no simplicial Point (a ring or square), and exactly one connected Tangled_Cluster of 8 to 12 Points on which `reachableCounts` has at least two values, and has no edge between two components.

**Validates: Requirements 11.1, 11.2, 11.3, 11.7**

### Property 10: The reachable counts are right

*For any* graph of up to 8 Points, `reachableCounts` equals the set of final counts found by a slower brute force that follows every order of non-rule picks without memo, and its largest value equals the size of a maximum independent set found by trying every subset.

**Validates: Requirements 11.7**

### Property 7: The shot replay ends at the real frequencies

*For any* Group of up to 10 Points and any list of kept index lists, folding all replay steps gives, for every Point, exactly its share of kept lists, and the glow after skip equals the glow after a full replay.

**Validates: Requirements 7.3, 7.4, 7.7**

### Property 8: Local_Progress never breaks the app

*For any* storage that throws on read or write, returns any string, or is missing, `loadProgress`, `recordDaily`, `streak` and `saveProgress` never throw, and a well-formed progress saved to a working storage loads back equal (round trip).

**Validates: Requirements 12.3, 12.5**

### Property 9: Routes round-trip

*For any* valid route, `parseRoute(formatRoute(route))` equals the route, and *for any* string `parseRoute` returns a valid route (unknown input gives the Home_Page; changed by the pages spec, it was the Choose_Scene).

**Validates: Requirements 1.2, 1.4**

### Property 11: Following an atom replays exactly its shots
*For any* Hero_Shots file (6 atoms, any 0/1 shots, any permutation as `order`) and any atom k, `followSequence(file, k)` is the subsequence of `order` of the shots with atom k lit, so every frame of it has atom k lit, and `followStats(file, k).withNeighbour` equals a direct count of the shots with atom k and at least one of its two neighbours lit. The full replay's last frame equals `freq`.
**Validates: Requirements 29.6, 30.2, 30.4, 30.5, 38.1**
### Property 12: The Map_Caption tells the map's own numbers
*For any* map data (Points, edges, r, kind, noun, mode), the numbers in `mapCaption` are the number of Points, the number of edges and r, in that order, formatted with thousands separators.
**Validates: Requirements 35.2, 38.1**
### Property 13: The Home_Store never breaks the first page
*For any* value in `atommap.home.v1` (any JSON, any text, a storage that throws or is missing), `loadHome` returns a valid store, the Path_Strip counts are between 0 and their totals, and `labTarget` is a Released_Map.
**Validates: Requirements 28.3, 31.2, 31.5, 38.1**
## Notes from tasks 8 and 9

- The atoms are drawn by `render/dynamic-layer.ts` (`setAtoms`, `setHandPick`). There is no separate `atoms-layer.ts`: one canvas, one draw per frame.
- The replay is opt-in (`PlayerDeps.replay`). A Hybrid `frequencies` event is applied together with the `shots` event after it, so the glow builds from the replayed shots. The sweep takes `min(600, 7500 / speed)` ms. The replay runs at 4 × speed shots per second (100 shots in about 1 s at the default 25).
- A flash lasts 140 ms, and each atom flashes at most every 333 ms (steering design.md). The glow and the histogram count every shot.
- Blockade_Halos (radius r/2 on screen) are drawn only where the edges follow straight-line distance: Your_Map, place maps with straight line, the hall with walls off. With walls on or walking distance the Group's real edges are drawn as dashed lines instead, because a circle would show a blockade the atoms do not have.
- The atom pick collapses from 1.6× to the locked size. Rule picks keep the short pulse.
- Requirement 7.9: the Engine sends no event at all for a Group answered from the cache, so the "results reused from an earlier step" line only shows for a `frequencies` event with no `shots` event after it. The UI handles that case and a test covers it.
- Reduced motion does not step (changed after the QA report; it used to step one Round at a time with "Next round"). `run.ts` takes the events in as they arrive (`absorb`, its own cursor and state), updates only the status line and the "Round n." announcement, draws nothing on the map, hides the speed and skip bar, and moves focus to the status line. When the result is in and every event is applied, `tryFinish` draws the final map once, without tweens, exactly as normal motion does, and the Results_Scene follows with the same results.
- The Hand_Pick of Your_Map is kept per r. Points removed by an edit drop out of the stats, because the stats only count ids on the map.
- The Shot_Histogram and the You_Line sit in the Scoreboard column, under the cards. The You_Line is plain muted text and uses the Hand_Pick as it was when the run started.
- Skip (both motion settings): after skip, every event that arrives later is applied at once in `wake`, with no sweep, replay or flash, and the loop does not run. The Results_Scene follows the result at once (smoke checks it within 5 s of the worker's result message). `PlaybackState.lastShots` keeps the last Group's shots, so the histogram ends with the same bars after a skip, a full replay or a reduced-motion run.

## Notes from task 10

- **The Tangled_Cluster is drawn in a 25 m wide part of its two-slot box**, at a random spot, not over the full 49.8 m. Measured on random draws: spread over the full box, about 0.4% of draws reached two counts (most are thin strings), so the fallback cluster was used on 276 of the 366 days of 2028. In a 25 m box about 8% of draws pass, and no day of 2028 needs the fallback. The cluster still takes two neighbouring slots (Requirement 11.7 allows one or two).
- Parts keep r/2 + 0.1 m from the slot border, because coordinates are rounded to 0.1 m after placement. The cluster is drawn and checked in its final, rounded coordinates, so rounding cannot change one of its edges.
- The fallback cluster is 10 Points found once by a seeded search and written in `daily-map.ts`. Its reachable counts are 3 and 4, and every pair is at least 0.6 m away from r.
- Today's map runs like Your map: the edges are sent with the request, mode place, one Round, r = 10 m, Run_Number = Daily_Seed. Export file names use `today-YYYY-MM-DD`.
- A run on Today's map marks the day as played with 0. The card shows "Your highest today: N" only for N > 0, and the streak line. N is the largest Valid_Picks of the day, which can differ from the pick on screen now, so the card says "best" (the owner's choice; the banned list of Requirement 10.3 is for the You_Line).
- "Today" is read in `choose.refresh()`, each time the Choose_Scene opens (`daily/today.ts`).
- The seed input is gone from the Map_Scene and the Results_Scene. `seed.ts` (parseSeed) stays for the Lab's seed input. "Open the lab" (Requirement 8.1) comes with the Lab tasks.

## Notes from task 11

- The committed Map_Check (2026-11-27, 16 runs, all ok, none over 60 s) lists both US_Maps and gives both the "rules made every pick before the atoms got a turn" note (worded "the atoms were not needed" when this task was done; changed by the pages spec): the Hybrid's quantum share was 0% in all three seeds of each.
- A Map_Check made on another fetch of a fixture (timestamp, point or edge count, or r differs) hides the card, and a direct route to the map shows a plain error instead of the map.
- `npm run check-maps -- --dry-run` makes one US run and one daily run and writes nothing, to test the script.
- With six cards the Choose_Scene no longer fit 1366 x 768 (931 px). On wide screens the cards are now more compact: the preview is 6.5rem high instead of 9rem (about 104 px, not the 130 px of the Choose_Scene design), with smaller gaps and note text. It now fits exactly.
- Answer_Box: on the channel plan the Hand_Pick is not compared (one set against three channels); the You_Line still shows it. The Lab_Label input is null until the Lab exists. The box rings a clicked Point's neighbours only while a plan other than the Hybrid is on the map; with the Hybrid the Tutor's own ring stays.
- Since Run_Numbers are random, smoke runs the hall with a different Seed each time, so its total time varies with the Seed (about 40 to 110 s here). Its check of the Results_Scene timing does not depend on the Seed.
## Notes from tasks 12 and 13

- "Show the list": one list item per Point, in a focusable region with a visible scrollbar. On a laptop screen the open list makes the map shorter (down to 160 px instead of 240 px while it is open) and then gives up the rest of the room itself (`fitList`, at least about three lines), so the page stays at 768 px on every map.
- Tutor names: `tutor/names.ts` swaps the written-out ids (the first rule pick, the most lit points, the atom pick, the why Point and its picked neighbour, and "about ...") for the Point's name on place maps, the id when there is none. The Facts and the rings keep the ids, so the sentences need the same facts as before and the missing-facts tests are unchanged.
- "cafés" is the place noun of Kadıköy everywhere in the app text.
- Layout check: part 1 is Your map as before; part 2 is the Choose_Scene, the Map_Scene, Run_Scene, Results_Scene and the open list of the hall, Kadıköy, both US_Maps and Today's map, and the Results_Page. The runs happen at 1366 x 768 and the scenes are checked again at 375 x 667 by resizing. At 375 every visible control must lie inside the width. The Lab joins with task 14.
- Smoke and the layout check fix the Run_Number to 1 in their test page (they stub `crypto.getRandomValues` for one-number requests). Smoke runs twice, with normal and with reduced motion; with reduced motion no `Element.animate` call may happen, the Run_Scene has no "Next round" and no "Skip to the end" button, and the Results_Scene comes by itself.
## Notes from task 14, part 1

- The lab is a fourth scene of the map flow (`FlowScene` "lab"), so it shares the map view and the run code: a Lab_Run plays on the same map, with the shot replay, and its histogram sits in the lab's "Atoms" panel. The run bar moves into the right column while the lab is open.
- A Lab_Run's settings (`runLab`: shots, top share, r) are set when the run starts, so the Scoreboard shows the Lab_Label from its first moment. On the Results_Scene "Repeat this run" and "Run again" keep the lab settings ("same map and settings"); the Back button to the map ends them, and the Map_Scene's Run is a normal run.
- r: a new r applies when "Run again" is pressed, not while typing. The map redraws its lines for that run, so the drawn edges are always the edges of the run on screen. On walking maps r is read-only.
- Leaving the lab during a Lab_Run stops it (the worker is replaced, as for back during a run) and goes to the Map_Scene. Leaving without a run on screen goes to the Map_Scene too.
- `#/map/<map>/lab` opened directly opens the lab over that map with no run shown ("No run yet.").
- The exports of a Lab_Run add `-lab` to the file name, a `lab_settings` CSV column with the Lab_Label on every row, and a `lab_settings` member (shots, top_share, r, label) in the GeoJSON.
- The hidden Point list for screen readers reads the Point names on place maps, the id otherwise.
## Notes from task 14, part 2

- On a wide screen the lab's map and its two columns use the whole window height. The map box takes the full height and the map is drawn to fit inside it. The side columns are 19.5 rem and 21.5 rem instead of 22 and 24, so the map gets more width. The columns scroll on their own when their content is longer.
- After a Lab_Run, keyboard focus goes back to "Run again" (the button is disabled during the run).
- The top group note says "the most often lit points" instead of "best-lit": "best" is a banned word.
- Experiments: five cards (another run number, 10 shots, top group 100%, top group 10%, a bigger r). "Set it up" fills the instruments, moves focus to the run button and never starts a run. On walking maps the bigger-r card says why it cannot be used.
- History: one row per Lab_Run of the visit: run, r, shots, top group, the four totals as "a/h/n/c" with a key line under the table, and the hybrid's quantum share.
- Copy request copies `JSON.stringify` of the request, the exact text the worker hands to the engine. Download run log saves `{request, events, result}` as `atommap-<map>-run<n>[-lab]-log.json`. Both are for the run on screen.
- For developers: the install line and `python -m atommap request.json` (engine spec, Requirement 13), the same call from Python, the note that native and browser results can differ a little, and a link to the README section "Use the engine with your own data" (written with task 16).
## Look (Requirements 26 to 38)
Built on December 1, 2026, after the Code_Area is green, and frozen that evening. The source is the owner's approved draft (version 11), with every decision written out in Requirements 26 to 38. The ideas behind the content (plates, surfaces, glass, a quiet page structure) come from sites the owner likes. Their look and brand are not copied.
Principles:
- **Depth behind the content, never in the data.** The Plate, the Surface, the Glass, the Grain and the Page_Ground are backgrounds. They never add a glowing atom, a halo or a number. A glowing atom only ever shows real data.
- **Every number on the first page is recorded or measured.** The hero replays recorded shots, How_It_Works draws a measured run, the Path_Strip counts what the visitor did. Each has a file or a store and a test that checks it.
- **Tokens, not one-off values.** One place in `style.css` defines each background; every Scene uses it.
- **No new host, no new runtime dependency.** The fonts are files on the site. The Grain is an inline SVG.
### Look_Tokens
```css
:root {
  --plate:
    radial-gradient(120% 90% at 8% 0%, rgba(127,119,221,.24), transparent 55%),
    radial-gradient(80% 70% at 100% 100%, rgba(93,202,165,.11), transparent 60%),
    linear-gradient(rgba(143,140,184,.07) 1px, transparent 1px) 0 0 / 24px 24px,
    linear-gradient(90deg, rgba(143,140,184,.07) 1px, transparent 1px) 0 0 / 24px 24px,
    linear-gradient(180deg, #131737, #080a15);
  --plate-radius: 14px;
  --vignette: radial-gradient(ellipse at center, transparent 58%, rgba(4,5,12,.45) 100%);
  --surface: linear-gradient(180deg, #151935, #0f1229);
  --surface-border: rgba(232,230,245,.09);
  --surface-top: inset 0 1px 0 rgba(255,255,255,.06);
  --card-radius: 12px;
  --glass: rgba(8,10,21,.62);
  --glass-border: rgba(232,230,245,.11);
  --glass-radius: 10px;
  --rail: rgba(143,140,184,.13);
  --font-display: "Space Grotesk", system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
```
Classes on top of them: `.plate` (the Plate, `position: relative`, a `::after` with `--vignette`, `pointer-events: none`), `.surface` (gradient, border, the top line as an inset box-shadow, which is not a drop shadow), `.glass` (`background: var(--glass)`, the border, `backdrop-filter: blur(9px)` inside `@supports (backdrop-filter: blur(1px))`), `.btn-primary`, `.btn-secondary` (a Surface), `.eyebrow` (monospace capitals, 12 px, 0.08em, teal, a 5 px dot before it). The Lab and the Code_Area keep `#07080f` with their grid as the page ground; their panels become Surfaces and their maps Plates.
The Grain is one fixed layer, `body::after`, `inset: 0`, `pointer-events: none`, `opacity: .05`, with a data-URI SVG background (`<feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/>` on a 180 x 180 tile). It makes no request and does not move.
Where each token goes (Requirements 26.2 to 26.4):
| Part | Token |
|---|---|
| `.map-wrap` (Map, Run, Results Scenes and the Lab), Card_Preview box, Container_Transform copy, Hero_Ring, How_It_Works picture, the Code_Area's Atom_Picture | Plate |
| Map_Caption, the Answer_Box where it overlaps the map, the Tutor strip, the hero caption, How_It_Works captions and its glass Scoreboard, the Code_Area's Output_Panel and its boot log | Glass |
| Scoreboard cards and their inner panels, Lab panels, Code_Area columns and Item list, Path_Strip cards, Map_Cards | Surface |
The canvases stop painting a background: the static layer and the Card_Preview clear to transparent, and the Plate shows through. Exports are data files (CSV, GeoJSON, JSON), so nothing exported changes. The only image made from a canvas is the Container_Transform copy (`transitions.ts`), and its box gets the `.plate` class.
### Page_Ground
`html.ground` is set by `main.ts` on the four Content_Pages (Home_Page, How_Page, Maps_Page, Measured_Page) and on no other Scene. Changed by the pages spec: it was the Choose_Scene and the Results_Page. The content column (`.ground-col`, max 72 rem) has `border-left` and `border-right` in `--rail` and the page colour behind it. Each section starts with `.ground-line`: a 1 px top border across the column and two 9 px "+" ticks at the rails, each drawn as two 1 px linear gradients in a 9 x 9 box centred on the rail. Outside the column the body shows `repeating-linear-gradient(-45deg, rgba(143,140,184,.03) 0 1px, transparent 1px 9px)`. At 60 rem or narrower `html.ground` draws no rails, ticks or hatch.
### Top_Bar, Brand_Mark and Nav
`scenes/top-bar.ts` builds the bar. `stage.ts` keeps the Scene_Steps, the slot, the live region and the shield, and puts the Scene_Steps into the bar. The Measured_Page (the Results_Page) is mounted inside the Stage by the Page_Host and uses the same one bar. Changed by the pages spec: it no longer builds its own bar.
The Brand_Mark (`web/favicon.svg` and inline in the bar, 28 px), viewBox `0 0 32 32`:
- a dashed circle at (12, 16), r 9.5, stroke `#7f77dd` at 55% opacity, width 1.4, dash 2.2 2.2: the blockade of the atom in its centre;
- a lit atom at (12, 16), r 3.2, fill `#5dcaa5`;
- a dark atom at (17.5, 12), r 2.6, fill `#0b0d17`, stroke `#8f8cb8` 1.2: inside the ring, so it can't light up;
- a second lit atom at (25, 20), r 3.2, fill `#5dcaa5`: 13.6 units from the first, outside the ring.
The atoms of the mark are flat fills with no glow: the mark is a symbol, not data.
The Wordmark is "AtomMap" in Space Grotesk 500, 21 px, letter spacing -0.02em, with the Tag_Line, on each Content_Page (changed by the pages spec: it was the Choose_Scene and the Results_Page); on the map Scenes 17 px with no Tag_Line, so the bar stays at most 40 px high and those Scenes still fit 1366 x 768. The Tag_Line is JetBrains Mono 500, 11 px, 0.14em, muted.
The Nav is `<nav aria-label="Main">` in a Glass pill with links in JetBrains Mono capitals:
| Link | Target |
|---|---|
| Maps | `#/maps` (changed by the pages spec: it was `#/` plus a scroll to the maps section; the Nav no longer scrolls) |
| How it works | `#/how` (new, pages spec) |
| Lab | `#/map/<map>/lab` inside a map, else `#/lab` (the Lab_Choice_Page) |
| Code | `#/code`, only while CODE_AREA is on |
| What we measured | `#/results` |
`labMapOf(route, isListed)` (pure, in `top-bar.ts`) is the map of a map Scene (map, run, results or lab) when it is a Released_Map, else `null`; `navItems(labMap, codeArea)` gives `#/map/<labMap>/lab` for a map and `#/lab` for `null`. The footer, the hero button and the Path_Strip card use `#/lab` (`LAB_PICK_HASH`). `labTarget` (the last map with a finished run, else the hall) is gone. The Lab_Choice_Page is the fifth Content_Page (`labpick`, route `{ scene: "labpick" }`): `createChooseScene(deps, LAB_VARIANT)` in `choose.ts`, the Maps_Page's code with its own heading, eyebrow "LAB", question, ids (`lab-pick-…`) and card names ("Open the lab of …"); `main.ts` opens `#/map/<slug>/lab` from a card, and `route()` plays the lab entrance over the page (`labWayIn`, as for any lab address from outside). The Lab route already opens with no run shown (Requirement 15.1). The only change is the run button: it reads "Run" while the Lab_History is empty and "Run again" after the first Lab_Run. Answer to the open question: the lab works without a finished run. The worker loads as on any map, the controls show the Measured_Defaults, and nothing is shown as a result until a Lab_Run has finished.
At 375 px the Nav is a full-width row under the Wordmark. Its pill scrolls sideways when it is too narrow (`overflow-x: auto`); the page does not.
### The hero
Changed by the pages spec: the hero is on the Home_Page (`scenes/home-page.ts`, with the Path_Strip and nothing else), not at the top of the Choose_Scene. Its title is the page's `h1`. "Start with a map" is `<a class="btn-primary hero-btn" href="#/maps">` and no longer scrolls (`startWithMap`, `mapsFocusTarget` and the `mapsSection` option are removed). A quiet link "How it works" to `#/how` sits next to the small line "A simulation, no quantum hardware. ...". The replay pauses when the Home_Page is left (`setActive(false)`) and resumes when it is shown again, without touching a pause the visitor made. The Wordmark link has `aria-current="page"` on the Home_Page and the Nav marks no item there.
Files: `scenes/hero.ts` (DOM and canvas), `hero/replay.ts` (pure), `web/public/hero-shots.json` (data), `scripts/record_hero_shots.py` (makes the data).
```ts
interface HeroShots {
  v: 1;
  seed: 1;
  source: "engine/src/atommap/code/items/ring.py";
  versions: { braket_sdk: string; simulator: string; numpy: string; python: string };
  program: { atoms: 6; side_m: number; omega: number; t_s: number; steps: number; shots: 100; c6: number; cut_m: number };
  positions_um: [number, number][];   // atom k at index k
  shots: (0 | 1)[][];                  // 100 x 6, 1 = lit, in Braket's own order
  order: number[];                     // the replay order, a permutation of 0..99
  order_note: string;                  // the sentence below, word for word
  freq: number[];                      // how often each atom lit up, = column means of shots
}
neighbours(k, n): [number, number]           // (k - 1) mod n and (k + 1) mod n, around the ring
lines(file): [number, number][]              // pairs closer than program.cut_m, from the positions
frame(file, seq: number[], i): { lit: boolean[]; counts: number[]; shown: number; neighboursBoth: number }
followSequence(file, k): number[]            // file.order filtered to shots with shots[s][k] === 1
followStats(file, k): { lit: number; withNeighbour: number }
heroCaption(state), followCaption(state), followAnnouncement(file, k)
```
Atoms are shown as 1 to 6 (index + 1). The lines come from the positions and the cut (6 µm sides and a 6.4 µm cut give the six ring lines; the next atoms, 10.4 µm away, get none), so they are read from the data and never drawn by hand.
**Braket's shot order.** Braket's local simulator returns the shots grouped by outcome (`measurements += [shot for _ in range(count)]`), so replaying them in that order would show all shots of one pattern in a row. The file keeps Braket's order as recorded and adds `order`, a permutation from `numpy.random.default_rng(1)`, made after the run. The replay uses `order`. The order of shots carries no physical meaning; only the set of shots does. `order_note` holds, word for word: "Braket's local simulator returns the shots grouped by outcome. The replay order is a fixed shuffle of them (numpy default_rng(1)). The order of the shots carries no meaning; only the set of shots does." Every count on screen is a count over shots already replayed.
**Recording.** `record_hero_shots.py` reads `items/ring.py`, calls `numpy.random.seed(1)` and then `atommap.code.run_user_code(code, "ring", emit=lambda m: None, keep=ns)`. The only random call in that run is Braket's `np.random.multinomial` (`rydberg_simulator_helpers.sample_state`), so the seed fixes the shots. It reads `ns["result"].measurements` (lit = 1 - post_sequence, as the example does), `ns["atoms"]`, `omega`, `t`, `C6`, `blockade`, writes the file with sorted keys and a final newline, and prints the frequencies and the neighbour count. Seed 1 is decided here, before the first recording, and the file is committed whatever it shows.
**The replay.** One step every 400 ms (2.5 shots a second). The atoms lit in the shot brighten for 250 ms with the map's atom sprite, then fall back to their glow so far (counts / shown), so an atom brightens at most 2.5 times a second (steering: at most 3). The bars are DOM elements under the canvas (`<ol>` with "Atom 1: 0.56" as text). An IntersectionObserver starts the replay the first time the Plate is half in view; `visibilitychange` pauses it. The pause button is a Glass button in the Plate's top right corner. After shot 100 the last frame stays and the button reads "Replay". Reduced motion: the last frame at once, no brightening, caption "All 100 shots.". The atom numbers are canvas text in JetBrains Mono, drawn again after `document.fonts.ready`.
**Captions** (numbers from `frame` and `followStats`, words fixed):
- Replay: "Six atoms, 100 real shots recorded from Braket's local simulator. Shot {i} of 100. Neighbours lit up together in {b} shots: the blockade. Point at an atom to follow it." With b > 0: "Neighbours lit up together in {b} shots so far." With b = 1: "in 1 shot". On touch: "Tap an atom to follow it."
- Following: "Atom {k} lit up in {n} of the 100 recorded shots. Replaying those: {j} of {n}. Its neighbours {a} and {c} lit up with it in {w}: the blockade." With w > 0: "... lit up with it in {w}." With n = 0: "Atom {k} lit up in 0 of the 100 recorded shots, so there is nothing to replay."
- Live region, once per selection: "Following atom {k}: it lit up in {n} of 100 shots, and its neighbours {a} and {c} lit up with it in {w}."
The canvas has `tabindex="0"` and the label "Six simulated atoms. Use the arrow keys to follow one atom, Escape to stop."
### Follow_Atom
Mouse: `pointermove` selects the nearest atom within 18 px (screen), `pointerleave` stops. Touch: a tap (under 5 px of movement) on an atom toggles it. Keys on the focused canvas: Left and Up previous, Right and Down next, around the ring; the first arrow selects atom 1; Escape stops; `blur` stops. A new selection starts its replay at the first of its shots. The followed atom gets a white 1.5 px ring, its two neighbours a dashed teal ring (shape as well as colour, Requirement 21.4), and its two lines turn accent purple. The bars title becomes "when atom {k} lit up", and each bar is the share of the followed shots in which that atom was lit. Stopping goes back to the full replay, which carries on from where it was.
### Path_Strip and Home_Store
```ts
interface HomeStore { v: 1; ran: string[]; experiments: string[]; lastMap: string | null; tab: "places" | "rules" | "own" | null }
loadHome(storage: StoreLike | null): HomeStore     // empty on any error or wrong shape
saveHome(storage: StoreLike | null, h: HomeStore): void   // try/catch, never throws
recordRun(h, slug): HomeStore                        // adds slug to ran, sets lastMap
recordExperiment(h, id): HomeStore
pathCounts(h, listed: MapSlug[], solved: string[], codeArea: boolean): { maps: [n, m]; experiments: [n, 5]; challenges: [n, 3] | null; next: 1 | 2 | 3 | null }
```
Key `atommap.home.v1`, next to `atommap.progress.v1`, with the same rules as Local_Progress (Requirement 12.3): `window.localStorage` read in a try/catch, a shape check, unknown slugs and ids dropped on load. `main.ts` calls `recordRun` when any run finishes (the same hook as `onFinished`), normal or Lab_Run. The Lab keeps the id of the experiment card whose "Set it up" was pressed last. Any change to a control clears it, and a Lab_Run that finishes while it is set calls `recordExperiment`. The challenges come from the Code_Area's own store (`loadStore(browserStore()).solved`, filtered to the three challenge ids), read only, never written here.
Card texts: "STEP 1" "Explore the maps" "{n} of {m} maps run"; "STEP 2" "Experiment in the lab" "{n} of 5 experiments"; "STEP 3" "Write your own code" "{n} of 3 challenges solved". The first incomplete card gets the link "continue". The link of step 1 is `<a href="#/maps">` (changed by the pages spec: it scrolled to the maps section, and the `toMaps` option is removed). Only Released_Maps count. Today m is 6: the wifi hall, Kadıköy, the two US_Maps (while their Map_Checks pass), Your map and Today's map. It becomes 8 when park trees and billboards are released (rule maps spec).
### How_It_Works
Changed by the pages spec: it is the body of the How_Page (`scenes/how-page.ts`, `#/how`, h1 "Four steps on a real map", eyebrow "HOW IT WORKS"). It is no longer a section of the Choose_Scene, and its hidden `h2` is gone because the page's `h1` replaces it.
Files: `scenes/how-it-works.ts` (tabs and Plate), `howitworks/data.ts` (pure: load and check the How_File), `web/public/how-it-works.json`, `web/scripts/record-how-it-works.mjs`.
```ts
interface HowFile {
  v: 1;
  made: { date: string; commit: string; chromium: string; pyodide: string };
  map: "kadikoy"; mode: "walking"; run_number: 1; settings: "measured defaults";
  group: { competitor: "Hybrid"; round: number; step: number; ids: string[]; freq: Record<string, number> };
  plans: Record<"Atoms_Alone" | "Hybrid" | "Annealing_Rules" | "Coin_Flip_Rules", { total: number; share: number; picks: string[] }>;
}
```
`record-how-it-works.mjs` reuses `record-lib.mjs` (the server, the Playwright driver, the app's `buildRequest`), runs Kadıköy, walking, seed 1, Measured_Defaults, the four plans with progress events, and takes the first `simulate` event of the Hybrid with the `frequencies` event that follows it, and each plan's picked ids from its rounds (as "Show them on the map" reads them). It compares the four totals and shares with the Kadıköy seed-1 row of `results.json` (today 63, 75, 75, 74 and 100%, 4%, 0%, 0%) and writes nothing if one differs. It never writes `results.json`. About 4 KB.
The steps (tab label, one-line description, picture, caption):
| Step | Description | Picture | Caption |
|---|---|---|---|
| 01 Read the map | "Each dot is a place. A line joins two places that are too close to both be picked." | the 323 cafés, the walking edges, the streets dim | "Kadıköy · 323 cafés · 2,096 pairs within a 150 m walk." |
| 02 Run the atoms | "A small group of points becomes atoms. The simulation shows how often each one lights up." | zoomed to the group's box: its cafés as atoms with the glow of their real frequencies, the others dim | "One group of {n} cafés from run #1, as atoms. The glow is how often each lit up in the simulation's shots." |
| 03 Compare four plans | "Four plans pick on the same map, side by side, each with the share of picks that came from the atoms." | the picks of atoms + rules; a Glass Scoreboard with the four plans in the Scoreboard's order, names and style | "Run #1 on the map: the {t} picks of atoms + rules. The four totals are in the box." |
| 04 Experiment in the lab | "Change the shots, the run number or the distance, and see what changes." | the same in the Lab look, the four Quantum_Shares as the same teal bars | "How many picks came from the atoms in run #1: atoms alone {a}%, atoms + rules {h}%, annealing + rules {n}%, coin flip + rules {c}%." |
"A REAL RUN · #1" sits on Glass in the Plate's top left corner of steps 02 to 04. Each picture is drawn once into its own canvas and kept. The tabs are a `role="tablist"` with roving tabindex and automatic activation. The selected step's title is `#e8e6f5` with an accent bar. The other titles are `#66629e` (about 3.5:1) and at least 24 px at every screen size, so they are large text (3:1). The step numbers and the descriptions stay muted `#8f8cb8` (about 6.1:1).
### Map_Groups, Map_Tags and the Map_Switcher
`scenes/maps.ts` entries get `group: "places" | "rules" | "own"`, `shortName` ("Kadıköy", "San Francisco", "New York", "Wifi hall", "Your map", "Today's map") and `isNew: boolean` (true for park trees and billboards when they are released, rule maps spec; false for the six other maps). MEASURED is not hand-set: `measuredMaps(results)` reads the map names of `results.json` (the wifi hall and Kadıköy; the sparse control has no card). The tab bar is a `role="tablist"` in a Glass pill; each panel is a grid of Map_Cards (3 per row at 1366 px, 1 at 375 px). The Map_Tags are JetBrains Mono capitals, 11 px, in a 1 px outline of their colour (teal, amber, muted, muted), so they are text and outline as well as colour. The section keeps the heading "Choose a map" and the question line of Requirement 2.1, under the eyebrow "MAPS".
The Map_Switcher (`scenes/map-switcher.ts`) is a disclosure, not an ARIA menu: the heading's map name is a `<button aria-expanded aria-controls>` with the hidden label "Change the map", and it opens a Glass popup with the three Map_Groups as headed lists of links (`#/map/<slug>`, the current one with `aria-current`). Escape and a click outside close it and focus the button. Each link is labelled with the card's `name` (the field of the one `MAPS` list, so "Kadıköy cafés", "Park trees", "Billboards"; there is no second list of short names, `shortName` stays for the Map_Caption). Choosing a map goes through the router like a card, without the Container_Transform. On the Run_Scene and in the Lab the name is plain text.
### Map_Entrance
The way into a map from outside the map flow, made like the lab entrance (`lab/entrance.ts`, which is unchanged). `scenes/map-entrance.ts` draws the layer and `scenes/map-way-in.ts` holds the rule and the covered step; `main.ts` `openMap` calls them.
- **When** (`playsMapEntrance`): the way in has no Map_Card under the click, no map flow is on screen (`top` is not `flow`: a page, the code area, or nothing yet on a fresh load), the address is not a lab address, and the visitor has not asked for reduced motion. So it plays for the home buttons and Path_Strip, the Nav, the address bar and a fresh load, Your map and Today's map included. It does not play for a card click, for a move inside the flow (Map, Run, Results), for the Map_Switcher (the flow is on screen), for a lab address (`openLab` plays the lab entrance alone) or with reduced motion.
- **Card clicks keep the Container_Transform.** The map box growing out of the card was kept on purpose (the owner prefers it). A card click takes the old `stage.swap` path, byte for byte.
- **Every card grows into its map.** A place map's box used to be hidden until its data arrived, so the transition measured a box of width 0 and played no copy (Park trees, Kadıköy, the US maps). While a place map loads, its box now shows as an empty plate (`is-loading`: canvases hidden, height as a map normally gets), sized again when the map is laid out under the transition. The data draws into it when it arrives. The hall's transform is unchanged. A new map scene (card, entrance or switcher) also starts at the top of the page, so a card clicked low on the maps page does not open the map scrolled down.
- **The picture** is a folded paper map in the flask's line-art language, inline SVG in a 120 x 72 box shown at 168 x 101: four panels in a zig-zag fold, the outer edges slightly tilted. There is no magnifying glass any more (the owner's wish after the QA report); the pin and everything else keep their times. The panels are a touch lighter than the ground (`#141836`).
- **Timeline** (ms, `MAP_ENTRANCE`): the layer fades to the map ground `#0b0d17` with the 24 px grid (0 to 200). The outline draws on in violet `#7f77dd` (120, 320), then the three fold lines (300, 40 apart, 180 each) while the panels fade in (200, 250). The four teal land shapes fill in from the bottom, like the flask's liquid (400, 60 apart, 220 each). The amber `#ef9f27` teardrop pin with a round hole drops straight down at its spot (800, 200; ease-out, no bounce). The text settles in (550, 300). At 1000 the layer fades out (240) while the map parts come in as in any Scene change. The cover, the start of the fade-out and the fade-out are the lab entrance's numbers. A test pins that and checks that every step ends by 1000.
- **Reduced motion:** the entrance is not played and `openMap` takes the old path: the map appears at once.
- **The layer** is `aria-hidden`. The input is locked by `stage.hold` (guard 2800 ms), focus and the announcement are as for a swap. It shows no data, and uses SVG and the Web Animations API only. No change to runs, requests, the engine, data or the Map_Opening.
- **Shared machinery:** none beyond `EASE_OUT`. The lab entrance's file was left alone so its look and timing cannot move; the two share the rhythm, not the code.
- **Tests:** `map-way-in.test.ts` (when it plays, the covered order, the timeline); `smoke.mjs` `mapEntranceFlow` (fresh load of your-map and park-trees, a link from home: the map scene is never visible before the layer is fully opaque, the text and `aria-hidden`; a card click plays the container copy and no entrance; reduced motion plays none).

### Map_Opening
Files: `render/opening.ts` (pure plan), the player in `screens/map.ts`, `scenes/map-caption.ts` (pure).
Plan, in screen space at the fit view, with c the centre of the map box and dmax the largest distance of a Point or street midpoint from c:
- background: drawn inside a circle around c whose radius grows from 0 to dmax over 0 to 0.7 s (ease-out);
- Point p: starts at 0.6 + 0.5 · d(p, c) / dmax s; the dot fades in over 0.2 s; a teal ring grows from 4 to 14 px and fades from 0.6 to 0 over 0.6 s, so the last ring ends at 1.7 s;
- edges: all at once, alpha from 0 to 1 over 1.25 to 1.65 s.
**Incremental drawing.** At the start the static layer draws the background and the edges once each into two offscreen canvases, with the same code as its normal draw, split in two. Each frame then clears the static canvas and draws two images: the background clipped to the growing circle, and the edges with their alpha. That is two `drawImage` calls a frame whatever the number of edges (2,096 on Kadıköy, plus 1,285 street lines). The dynamic layer draws only the Points and rings that have started. At the end, and on a skip, both layers do their normal draw, so the end is the map without the Map_Opening (Requirement 35.6).
**When.** `opened: Set<MapSlug>` in memory. It plays when the map came from a Map_Card (after the Container_Transform) or from the Map_Switcher, its slug is not in `opened`, and reduced motion is off. A route from an address (reload, link, back, forward) adds the slug without playing. The zoom is held at FIT, and a gesture skips instead.
**Skip.** While it plays, a capture-phase `pointerdown` on the map box and a capture-phase `keydown` on the document (not Tab or Shift) end it, with `preventDefault` and `stopPropagation`, and the press's `pointerup` and `click` are swallowed as well, so the gesture machine never sees it and no Point is picked.
**Map_Caption** (`mapCaption(entry, chips, data)`, numbers from the Points and edges drawn, with thousands separators):
| Map | Caption |
|---|---|
| place map, walking | "{shortName} · {N} {noun} · {E} pairs within a {r} m walk" |
| place map, straight line | "{shortName} · {N} {noun} · {E} pairs closer than {r} m" |
| wifi hall | "Wifi hall · {N} access points · {E} pairs too close to share a channel" |
| Your map | "Your map · {N} points · {E} pairs closer than {r} m" |
| Today's map | "Today's map · {N} points · {E} pairs closer than {r} m" |
Kadıköy walking gives "Kadıköy · 323 cafés · 2,096 pairs within a 150 m walk", which matches the fixture (323 points, r 150, 2,096 walking edges). The caption fades out at the end of the Map_Opening. While it shows, the Your_Map hint waits.
**Smooth.** The layout check records the frame times of the Kadıköy Map_Opening with `requestAnimationFrame` (Requirement 38.4). The rule, fixed now: p95 at most 25 ms at 1366 x 768 without throttling. The run with 4x CPU throttling at 375 px is recorded and reported, not gated.
### Fonts
Source: the pinned npm packages `@fontsource/space-grotesk@5.3.0` and `@fontsource/jetbrains-mono@5.3.0` (OFL-1.1, Google Fonts builds). The files are copied from those tarballs (npm integrity `sha512-ksnGizDP…` and `sha512-fqDfB5I9…`), not added as dependencies, into `web/public/fonts/`, with `LICENSE-space-grotesk.txt`, `LICENSE-jetbrains-mono.txt` (the packages' LICENSE files) and `fonts.json` (package, version, npm integrity, and the sha256 of each file). A vitest checks the hashes. The `@font-face` rules are written in `style.css` with fontsource's `unicode-range` for latin and latin-ext and `font-display: swap`. Fontsource's own CSS is not imported, since it brings every subset.
Sizes, measured from the 5.3.0 tarballs on November 30:
| File | KB |
|---|---|
| space-grotesk latin 400 / 500 | 13.1 / 13.0 |
| space-grotesk latin-ext 400 / 500 | 12.0 / 12.0 |
| jetbrains-mono latin 400 / 500 | 20.7 / 21.3 |
| jetbrains-mono latin-ext 400 / 500 | 7.2 / 7.4 |
| all eight | 106.7 |
A browser loads a subset only when the page uses a character in its range: a page in plain English loads at most the four latin files (68.1 KB). Kadıköy's ö and ı are in fontsource's latin range. ş, ğ and İ load the latin-ext files. Two notes for the build: JetBrains Mono is about 9% wider than Consolas, so the Lab and the Code_Area columns are checked by the layout check; the Code_Area's textarea and its mirror get the same font, so the highlight stays under its line when the font swaps in.
### Glass and Grain on phones
Measured on the build day in the layout check at 375 px with 4x CPU throttling (Chromium DevTools Protocol), during 10 s of the hero replay, with the blur on and off and the Grain on and off. The rule, fixed now: if the blur raises the p95 frame time by more than 4 ms or above 33 ms, the Glass has no blur at 40 rem or narrower (its colour only, Requirement 26.8). The same rule applies to the Grain: if it fails, phones get the Grain only inside the Plates, not as a fixed layer. The numbers go into the notes of this design.
### "Start with a map" on a phone
Changed by the pages spec: it no longer scrolls. It is a link to `#/maps`; the Maps_Page opens at the top of the window (`window.scrollTo(0, 0)`, at once) and its h1 "Choose a map" gets the focus without scrolling (pages Requirement 8.2). The Top_Bar does not stick, so the eyebrow, the heading, the tab bar and the top of the first card are on screen.
### Steering text
Applied word for word to `.kiro/steering/design.md` on December 1 (Requirement 37), not before, because that file holds the Code_Area's uncommitted changes. The sections below replace "Type and shape" and add "Colours and surfaces" after "Colours", bullets to "Motion", "Brand" at the end, and change one bullet of "Code area".
**Replaces "## Type and shape":**
```
## Type and shape
- Two fonts, self-hosted from the site: Space Grotesk (400 and 500) for the wordmark and headings, JetBrains Mono (400 and 500) for the lab, the code area, buttons, the nav, eyebrows, map tags, the tag line and readouts.
- Body text stays in the system ui stack. Behind Space Grotesk: the system ui stack. Behind JetBrains Mono: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`. `font-display: swap`.
- The font files are woff2 in `web/public/fonts/`, latin and latin-ext, with their OFL licences. No request to another host, ever.
- Buttons and the nav: JetBrains Mono capitals, 12 px, letter spacing 0.08em. Eyebrows the same, in teal, with a small dot.
- Two weights only: 400 and 500.
- Numbers use tabular figures.
- Rounded corners: 10 px for glass and buttons, 12 px for cards, 14 px for plates.
```
**Added after "## Colours":**
```
## Colours and surfaces
- Plates behind every canvas that shows data: two soft glows (accent at the top left, teal at the bottom right), the 24 px grid at about 7%, over a dark vertical gradient, with a soft vignette. The canvas itself is transparent.
- Surfaces for every card and panel: a dark vertical gradient, a 1 px light border at 9% and a 1 px light line inside the top edge.
- Glass for text on a plate: a see-through dark layer with a 9 px blur where the browser has it, and a 1 px light border.
- A faint grain over each scene, from an inline SVG. On the first page and "What we measured", 1 px rails, + ticks at each section line and a faint hatch outside the rails, not on phones.
- These gradients are allowed. Still no heavy drop shadows.
- A glowing atom only ever shows real data. Nothing glows as decoration.
- Text on glass, plates, surfaces and buttons keeps at least 4.5:1, large text (24 px or more) at least 3:1.
- The primary button: the dark label `#0b0d17` on a gradient from `#8c85ea` to `#7770dc`.
```
**Added to "## Motion":**
```
- The map opening, the first time a map opens in a visit from a card or the map switcher: the background draws from the centre outward (about 0.7 s), the points fade in from 0.6 s with a small teal ring that grows and fades (about 0.6 s), the lines fade in from 1.25 s (about 0.4 s), about 1.7 s in all. A glass caption with the map's real counts. A click or a key skips it and picks nothing. Never on run, results or lab, never from a link.
- The hero replays 100 recorded shots at 2.5 shots a second, once, with a pause button. Each atom brightens only in a shot where it really lit up, and its glow builds up to how often it really lit up.
- Following an atom replays only the recorded shots in which it lit up. Its neighbours get a dashed ring.
- With `prefers-reduced-motion`: no map opening, no replay; the last frame at once.
```
**Changes in "## Code area":** the bullet "Code, line numbers, terminal lines and readouts use the system monospace stack. No web font, no editor library." becomes "Code, line numbers, terminal lines and readouts use JetBrains Mono. No editor library."
**Added at the end:**
```
## Brand
- The mark: one atom's blockade. A dashed ring in accent purple at about 55% around a lit teal atom, a dark outlined atom inside the ring (it can't light up) and a second lit teal atom outside it. Flat fills, no glow: it is a symbol, not data. Also the favicon.
- The wordmark: "AtomMap" in Space Grotesk 500, about 21 px (17 px on the map scenes).
- The tag line: "SIMULATED ATOMS · REAL MAPS", JetBrains Mono capitals, muted.
```
### Code spec wording changes
Applied on December 1 together with the steering (Requirement 37.2), not before:
| File | Now | Becomes |
|---|---|---|
| `.kiro/specs/code/requirements.md`, Introduction | "… other languages than Python, a web font (it may come with the first page change, a later spec)." | "… other languages than Python." |
| `.kiro/specs/code/requirements.md`, 1.4 | "… SHALL use the system monospace stack for code and readouts, and no web font." | "… SHALL use JetBrains Mono (experience spec, Requirement 36) for code and readouts, with the system monospace stack behind it." |
| `.kiro/specs/code/design.md`, Principles | "The same wheels, no editor library, no web font." | "The same wheels, no editor library. The fonts are the site's own files (experience spec, Requirement 36)." |
| `.kiro/specs/code/tasks.md`, Notes | "no editor library, no web font, the same pinned wheels" | "no editor library, the same pinned wheels; the fonts are the site's own files" |
The Code_Area's CSS lives in `web/src/style.css` (its `--mono` on `.code-scene` becomes `var(--font-mono)`), so no file under `web/src/code/` changes for the look.
### Open questions and decisions
Answered in this design: how the Lab link works without a run (Top_Bar section); where "Start with a map" lands on a phone (its section); the font sizes (106.7 KB for all eight files, at most 68.1 KB for a page in plain English); the cost of the blur and the Grain on phones (a measurement and a rule fixed now).
Decided by the owner after the review:
1. The Path_Strip counts only Released_Maps: "N of 6" now, 8 once park trees and billboards are released.
2. The dimmer How_It_Works step titles are `#66629e` (about 3.5:1), at 24 px or more on every screen size, so they are large text (3:1). The step numbers and the descriptions stay muted `#8f8cb8` (about 6.1:1). `#3a3f6b` (about 1.9:1) is too low.
3. The primary button is the dark label `#0b0d17` on `#8c85ea` to `#7770dc`: about 6.1:1 at the top and 4.7:1 at the bottom. A white label would give about 3.2:1 at the top.
4. The hero numbers the atoms 1 to 6, because it is for everyone. The Code_Area stays 0-based, because people index in Python, and its guide says once that Python counts from 0 (a note for code part 2; this spec does not change the code spec).
5. The replay order is the fixed shuffle with seed 1, with `order_note` in the file.
6. The Hero_Shots pytest is a slow test that runs on the owner's laptop, like the other slow ones.
7. The Map_Opening plays after the Map_Switcher too, with the same rule: the first time a map opens in a visit.
8. NEW: park trees and billboards get it when they are released (rule maps spec). No other map has it.
9. The cut order is agreed: first the Map_Switcher, then How_It_Works step 04, then the Page_Ground hatch. The fonts, the tokens, the hero and the Map_Opening stay.
## Error Handling

| Case | Behaviour |
|---|---|
| Stale or unknown route | Map_Scene of that map, or the Choose_Scene (1.4) |
| Back during a run | Run stopped in the worker, Map_Scene shown (1.5) |
| Fixture of a map fails to load | Its card shows the reason in plain words and cannot be opened. The other cards work |
| A US_Map's Map_Check missing, stale or over 60 s | The map is not listed. No note is shown (13.5, 13.6) |
| `shots` event missing for a Group | Frequencies shown at once, status says the results were reused (7.9) |
| localStorage throws, is missing or holds wrong data | Progress treated as empty, no message, app works (12.3) |
| Lab value out of range | Message next to the control, no run (16.2) |
| Engine refuses `settings` | Plain ValidationError message in the Lab, no run |
| Clipboard not allowed | "Copy request" selects the text in a box and says "Press Ctrl+C to copy" |
| A transition does not finish | The input lock ends after 1.2 s anyway |
| The simulator fails to load | Run button disabled with the plain-words error on the Map_Scene; cards, Hand_Pick and the Results_Page keep working (23.5) |
| A Daily_Check run takes over 60 s | Written with `over_limit: true`, nothing changed, the owner and the developer look at the numbers (11.9) |

| `hero-shots.json` missing or of the wrong shape | The hero Plate shows "The recorded shots could not be loaded." and no atoms. Nothing is drawn from made-up data (29.10) |
| `how-it-works.json` missing or its totals differ from `results.json` | Steps 02 to 04 say "This step's recorded run could not be loaded." Step 01 still draws from the fixture (32.3) |
| A font file fails to load | The system stack behind it is used; nothing else changes (36.2) |
| The Home_Store throws, is missing or holds wrong data | The Path_Strip shows zeros, the Lab link goes to the wifi hall, the first Map_Group is selected (31.5) |
| A key or click during the Map_Opening | The Map_Opening ends; the input does nothing else (35.5) |
## Testing Strategy

Property-based tests (at least 100 runs each unless stated; comment `Feature: experience, Property N: <title>`):

- Properties 1 to 4: `hypothesis` in `engine/tests/` with the fake Simulator and `OPENBLAS_NUM_THREADS=1`. The existing emit property gets the `shots` kind (Property 2). The fake Simulator gets the `shots` argument.
- Properties 5 to 10: `vitest` with `fast-check` in `web/`. Property 6 also runs as an example test over all 366 days of 2028 (a leap year) and checks that at most one pair of those dates gives an equal map, and over the ten Daily_Check dates. The fallback cluster has its own example test.

Unit and example tests:

- Engine: `settings` validation messages for each key; the recorded Tutor runs in `web/test-data/tutor` reproduce exactly from the native Engine without `settings` (Requirement 17.7); `record-results.mjs` and `measure-limit.mjs` refuse a request with `settings`.
- Run numbers: range 1 to 9999, the Daily_Seed of a few fixed dates.
- Scenes: the Scene_Steps are absent on the Choose_Scene and present on the others; the input lock blocks a second transition; reduced motion switches at once (Playwright, with `reducedMotion: "reduce"`).
- Words: the You_Line, the Lab texts, the US_Map notes and the How_To_Read items contain no banned word (the Tutor's banned list plus "beat", "win", "won", "lose", "lost", "better", "worse", "best") and no brand name.
- US_Maps: the loader accepts the two fixtures with their r; `map-checks.json` gates the listing and the note (missing, stale, slow, nonzero share).
- Layout: `web/scripts/layout-check.mjs` is extended to every Scene and the Lab at 1366 × 768 (no vertical page scroll) and 375 px (no sideways scroll, every control reachable).
- Smoke: the Playwright smoke test checks that the Choose_Scene shows before the Worker is ready, then goes to the wifi hall card, waits for the run button to be enabled, presses Run, skips, and on the Results_Scene checks four cards, and that no request leaves the origin.
- The 30 measured runs: `npm run record-results -- --check` (run by hand, it takes long) makes them again and compares with `results.json`. The owner runs it right after the Engine tasks (Tasks 2 and 3), so a moved number shows up early, and again at the end.
- The look (Requirements 26 to 38): vitest for Properties 11 to 13 (fast-check), the shape of the Hero_Shots and the How_File, the How_It_Works numbers against the How_File, the Kadıköy fixture and the seed-1 row of `results.json`, the How_File picks as independent sets of the walking edges with sizes equal to the totals, the Nav and the hero buttons with CODE_AREA off and on, the font hashes in `fonts.json`, and the word tests over every new text. pytest (slow, real simulator): `test_hero_shots.py` reruns the recording and compares the file exactly. Smoke and the layout check as in Requirement 38.3 to 38.5. The contrast check takes a screenshot of the element with its text made transparent, then compares the text colour with the lightest (or, for dark text, the darkest) pixel behind it. The Map_Opening's end is checked by comparing a screenshot after a skip with one of the same map opened with reduced motion. No request or Engine change, so `record-results --check` is not needed for the look; the How_File's own script checks its run against `results.json`.

## Notes from tasks 19 to 28

- **The token table, applied (task 27).** In `style.css` the Look_Tokens block now gives the Plate to `.plate`, `.map-wrap` (Map, Run, Results Scenes and the Lab) and `.atom-picture`, each with the vignette as `::after`. The canvases (and the Atom_Picture's svg, the Container_Transform image) sit above the vignette (`z-index: 1`), so the vignette darkens only the ground, never a point. The canvases already cleared to transparent. Glass: `.glass`, the Tutor strip, the Code_Area's Output_Panel and its boot log, the map credit and the Your_Map hint on the map. The Answer_Box sits under the map, not on it, so it is a Surface. Surface: the Scoreboard cards and panel, the legend, the histogram, the map side panel, the run bar, the Answer_Box, the Lab panels, the Code_Area's panels, guide and card, the Results_Page notice and table box. The four Scoreboard cards share one rule; the selected card keeps its accent border only (the Plan_Selector), as before. Errors keep their accent border on a Surface.

- **Smoke and layout, measured (task 28.2).** Chromium (Playwright 1.65.1) against the built site, 1366 x 768 and 375 x 667, no changes to `style.css`. Every rule held.
  - *Smoke.* On the Choose_Scene: the Wordmark "AtomMap"; the hero caption counts (shot 1, then shot 2; with reduced motion "All 100 shots."); ArrowRight on the ring follows atom 1 (bars title "when atom 1 lit up", the caption changes); 5 font files (Space Grotesk 400 and 500, JetBrains Mono 400 and 500) all from the site's origin with status 200; 539 requests, 0 to another origin; no page error. Opening Kadıköy plays the Map_Opening (`data-opening` "playing", then "done" after about 1.8 s). A click at a spot that picks a Point on the finished map, made during a second opening, ends it without a pick (Your pick: 0 before and after). With reduced motion the opening never plays and no `Element.animate` runs. The old hall flow of smoke had stopped finding its card after task 25 (the wifi hall is in the "Spacing rules" tab); it now selects that tab first.
  - *Layout.* The Choose_Scene, with the code links on and off, at both sizes: no sideways scroll, hero, bar and Path_Strip in the first screen at 1366. The "off" variant is a second vite build with `VITE_CODE_AREA=0` into `web/dist-nocode` (git-ignored), served in front of `dist/`; it has no link to `#/code` and no "Write your own code" button. How_It_Works, each of the four steps, at both sizes: no sideways scroll, plate and caption inside the viewport, canvas drawn (4,735 to 31,547 drawn pixels). A map in the middle of its Map_Opening at about 0.9 s: `data-opening` "playing", the Map_Caption "Kadıköy · 323 cafés · 2,096 pairs within a 150 m walk", canvases drawn, no overflow. One state of each Scene, the Lab, the Code_Area, and the Results_Page (now also at 1366, without the height rule) passed the overflow checks.
  - *Frame times* (`requestAnimationFrame` intervals, `window.__openingFrames` for the opening): Kadıköy Map_Opening at 1366 x 768, no throttling: 103 frames, p95 16.7 ms, max 16.8 ms (rule: at most 25 ms, passed). At 375 px with 4x CPU throttling (reported, not gated): 86 to 97 frames, p95 33.3 to 49.9 ms over two runs, max up to 66.7 ms. At 375 px unthrottled: p95 16.7 ms. Hero replay over 8 s: 1366 x 768 unthrottled 481 frames, p95 16.7 ms; 375 px with 4x throttling 481 frames, p95 16.7 ms (reported; the phone rule for the blur and the Grain stays in `measure-glass.mjs`).
  - *Contrast* (the lightest, or for dark text the darkest, rendered pixel behind the text; sampled from a screenshot with the text made transparent, so the Plate, the blur, the Grain and the ground are in it; the hero replay and the opening are sampled at one moment, the opening at about 0.3 s and 0.7 s): hero caption 14.89 (1366) and 14.85 (375); Map_Caption 13.67 and 12.03 (1366), 13.37 and 8.54 (375); How_It_Works captions 14.82 to 15.19 (1366) and 14.75 to 14.93 (375); dim How_It_Works tab title (24 px, needs 3) 3.30 (1366) and 3.28 (375); muted line on a Surface 5.22 (Path_Strip) and 5.05 (Map_Card line) at 1366, 5.21 and 5.06 at 375; primary button label 5.03 (1366) and 4.99 (375), against the darkest pixel (124,116,222) of its gradient. The dim tab has the least room (0.28 over its limit): the Grain lifts the lightest background pixel to about rgb(18,21,31).
  - *Code_Area line numbers.* The colour was `#5a5888` (about 3.04:1 on `#07080f`); after the owner's second review it is `#7a77b0`, 4.85:1 by calculation from the two colours, still dimmer than the muted `#8f8cb8`. `layout-check.mjs` now samples the line numbers from rendered pixels at both sizes (needs 4.5:1); measured 4.65:1 at 1366 and 4.67:1 at 375 (the Grain lifts the darkest background pixel to about rgb(13,15,20)).
  - *A false alarm worth knowing.* A first run showed 3.63:1 for the Map_Caption at about 1.1 s. The sample had been taken after the opening ended, while the caption was fading out, so the map showed through. The check now only counts a sample taken while `data-opening` is "playing" and the caption is not leaving, before and after the screenshot.
- **Buttons.** Every button is JetBrains Mono capitals, 12 px, 0.08em. The app's filled buttons (map flow, Tutor, Code_Area) use the primary gradient of 26.5; the quiet ones (the Lab's set-up and tool buttons, "Leave the lab", the Code_Area's quiet and stop buttons, the "PYTHON · ON" pill) are Surfaces. The zoom buttons sit on the map, so they are Glass. The Map_Switcher's name stays a heading in its own font.
- **Fonts.** `.code-scene { --mono: var(--font-mono) }`, and every other `ui-monospace …` stack in the file is `var(--font-mono)`, so the Code_Area's textarea and its mirror share `--code-font` and the highlight stays under its line.
- **Contrast (26.7), computed against the lightest pixel.** The Plate's lightest pixel is the accent glow at the top left with a grid line, rgb(52, 53, 101). There muted `#8f8cb8` is 3.60:1 and fails, so text straight on a Plate (the card-preview status, the ring's bar title, the Atom_Picture caption) uses `--muted-on-plate: #aaa7d2` (4.97:1). The path-strip link `#b3adf2` is 8.33:1 on the Surface top and 5.54:1 on the Plate's lightest pixel. Muted text on a Surface: 5.41:1 at the top, 4.60:1 on its 1 px top line. Muted text on Glass over the lightest Plate pixel without blur (26.8): 5.34:1. The primary label `#0b0d17`: 6.14:1 at the top, 4.74:1 at the bottom.
- **Glass and Grain on phones, measured on November 29, 2026.** `web/scripts/measure-glass.mjs` (numbers in `web/scripts/glass-measurements.json`): built site, Chromium headless (Playwright 1.65.1), 375 x 667, 4x CPU throttling, 10 s of the hero replay, each variant 3 times, interleaved. p95 frame time, ms: all on 16.7 / 16.8 / 16.8, blur off 16.8 / 16.7 / 16.8, Grain off 16.8 / 16.7 / 16.8. The medians are 16.8 ms for all three, so the blur and the Grain each add 0.0 ms and the p95 stays under 33 ms. Both pass the rule, and phones keep the blur and the fixed Grain. A limit of the measurement: headless Chromium throttles the main thread, not the compositor, so it does not measure a real phone's GPU. The rule was fixed for this setup, so the result stands. Task 28.2 can run the same script on other devices.
- **A fix outside the look (task 27).** `scenes/choose.ts` built the cards before `measured` was declared, so the Choose_Scene stopped with "Cannot access before initialization" in the built site. The declaration now comes before the cards.
