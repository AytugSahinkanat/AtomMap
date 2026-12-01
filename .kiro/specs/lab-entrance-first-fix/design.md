# Lab Entrance First Fix Bugfix Design

## Overview

When the lab address (`#/map/<slug>/lab`) is reached from outside the flow, `route()` in `web/src/main.ts` first runs `await openMap(r.map)`, a full scene swap that fades the plain map scene in. Only then does it run `await openLab(f)`, which plays the entrance. The visitor sees the map for about 550 ms before the flask covers it.

The fix makes the entrance the first thing on screen. For a lab address with `top !== "flow"` or `f.slug !== r.map`, `route()` no longer calls `openMap`. It calls `openLab` with the requested slug. `openLab` plays the entrance over whatever is on screen (a content page, the code area, another map, or nothing), and `onCovered` does the work that `openMap`'s `apply` does today, then calls `f.enterLab()`. The entrance's look and timing (`web/src/lab/entrance.ts`) stay as they are, and `web/src/daily` is not touched.

To make the order testable, the covered-step sequence moves into a small module, `web/src/lab/lab-way-in.ts`. `main.ts` has top-level side effects and cannot be imported by vitest. The module takes its collaborators as arguments, so a test can record the order of events with fakes.

## Glossary

- **Bug_Condition (C)**: A lab address reached while `top !== "flow"` or the flow shows another map. The plain map scene is shown before the entrance covers the screen.
- **Property (P)**: The plain map scene is never shown. The map is selected and the flow switched to the lab only inside `onCovered`.
- **Preservation**: Every route that is not the lab from outside the flow, and the look, timing, focus and announcement of the lab as they are now.
- **`route()`** in `web/src/main.ts`: the router. It handles the address, then picks `showPage`, `showCode`, `openMap` or `openLab`.
- **`openMap(slug)`** in `web/src/main.ts`: a `stage.swap` from the top element to the map scene (`apply`, `afterApply`, `enter`), then `f.playOpening`.
- **`openLab(f)`** in `web/src/main.ts`: `stage.hold` around `playEntrance(onCovered)`, then focus, announcement and `playEnter(f.parts("lab"))`.
- **`playEntrance(onCovered)`** in `web/src/lab/entrance.ts`: fades a fixed layer in over 200 ms, calls `onCovered` when the screen is the lab colour (at once with reduced motion), waits until 1000 ms, then fades the layer out over 240 ms.
- **`onCovered`**: the callback run while the layer is fully opaque. Nothing the visitor can see changes in the page behind it.
- **Outside the flow**: `top` is `"none"`, `"page"` or `"code"`, or `top` is `"flow"` and `f.slug` differs from the requested map.

## Bug Details

### Bug Condition

`route()` treats every address that needs a different screen as "open the map first". For `r.scene === "lab"` that is wrong: the lab does not need the map scene on screen. The branch awaits `openMap(r.map)`, which fades the page out, selects the map, mounts `f.el` and fades the map scene in. It then calls `openLab(f)`, so the entrance covers a scene that was shown for no reason.

**Formal Specification:**
```
FUNCTION isBugCondition(X)
  INPUT: X of type Navigation  // X.route, X.screen = state before the navigation
  OUTPUT: boolean

  RETURN X.route.scene = "lab"
     AND (X.screen.top <> "flow" OR X.screen.flow.slug <> X.route.map)
END FUNCTION
```

### Examples

- Home, click "Open the lab" (1366 x 768, live site 2510cbf): the home page fades out 0 to 350 ms, the map scene is fully visible at about 700 ms and stays until 1250 ms, the entrance covers it 1250 to 1480 ms, the lab panels are in at about 2.8 s. Expected: the entrance starts at once over the home page, and the map scene is never visible.
- Nav "Lab" or the path strip's continue link from a content page: same sequence as above.
- Code area, then a lab address: the code area fades out, the plain map scene shows, then the entrance. Expected: the entrance plays over the code area.
- Fresh load of `#/map/kadikoy/lab`: nothing on screen, the map scene shows, then the entrance. Expected: the entrance first.
- Flow shows `hall`, address `#/map/kadikoy/lab`: the plain Kadikoy scene shows, then the entrance. Expected: the entrance over the hall scene, Kadikoy selected under the cover.
- Edge, reduced motion: no layer. Expected: the lab at once, no map scene on the way.
- Not the bug: lab address while `top === "flow"`, same map, `f.scene` is `results` or `map` (3.1). Already goes straight to `openLab(f)`.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- The lab opened inside the flow (same map, results or map scene) plays the entrance over that scene and switches under the cover (3.1).
- The same lab, entrance look and timing, focus (`f.heading()`), announcement `The lab: <map title>`, and `playEnter(f.parts("lab"))` (3.2).
- Leaving the lab (button, Escape, back, forward) and the `labPushed` handling (3.3). From outside the flow `labPushed` stays `false`, as today.
- Run, results, map and page addresses from outside the flow still go through `openMap`, with the opening only for a card or the switcher. A run or results address without a run of this visit still shows the map scene (3.4).
- A lab address while a run is on screen keeps the run and replaces the address (3.5).
- Same requests, same worker start (`startWorker`, `ensureFlow` run before the branch), same engine, data and `web/src/daily` (3.6).
- Clicks are ignored while `stage.locked`, and only the latest address applies when it ends (3.7). `openLab` stays inside `stage.hold`.

**Scope:**
Every navigation with `isBugCondition` false takes the same code path as before. That covers pages, code, run, results and map addresses, and the lab address inside the flow.

## Hypothesized Root Cause

Confirmed by reading `route()`; no further hypothesis is open.

1. **Sequencing in `route()`**: the branch `if (top !== "flow" || f.slug !== r.map)` calls `await openMap(r.map)` for every scene, then checks `r.scene === "lab"` afterwards. The lab case is handled after the map swap instead of instead of it.
2. **`openLab` assumes the flow is on screen**: it only calls `f.enterLab()` in `onCovered`. It does not select the map, mount the flow or put the old screen away, so the caller had to run `openMap` first.

The entrance itself is correct. It covers whatever is on screen, so no change is needed in `entrance.ts`.

## Correctness Properties

Property 1: Bug Condition - The entrance comes before the map

_For any_ navigation where the bug condition holds (isBugCondition returns true), the fixed `route()` SHALL play the entrance over the screen that is showing, SHALL select the requested map and switch the flow to the lab only inside `onCovered`, SHALL NOT mount the plain map scene before `onCovered`, SHALL NOT play the map opening, and SHALL show the lab panels about 1 s after the entrance starts to fade out. With reduced motion it SHALL show the lab at once.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6**

Property 2: Preservation - Every other route and the lab itself

_For any_ navigation where the bug condition does NOT hold (isBugCondition returns false), the fixed `route()` SHALL behave as the original did: the same scene changes, requests, worker start, history handling, focus and announcement. For every navigation, the lab it shows, the entrance look and timing, and the way out of the lab SHALL be unchanged.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7**

## Fix Implementation

### Changes Required

**File**: `web/src/main.ts`

**Functions**: `route()`, `openLab()`

**Specific Changes**:

1. **`route()` lab branch**: replace the `openMap`-then-`openLab` sequence for the lab address.
   ```
   if (top !== "flow" || f.slug !== r.map) {
     if (r.scene === "lab") {
       labPushed = false;
       await openLab(f, r.map);   // r.map: outside the flow, the map is chosen under the cover
       return;
     }
     await openMap(r.map);
     if (r.scene !== "map") replaceRoute({ scene: "map", map: r.map });
     return;
   }
   ```
   The `f.scene === "run"` case in the third branch below is unchanged. A run on screen means the flow shows that map (`f.slug === r.map`) or `top !== "flow"`. For a run left by `showPage`/`showCode` the run was already stopped, so `enterLab` finds `map` or `results`, never `run`.

2. **`openLab(f, outside?: MapSlug)`**: pass an optional slug. When it is set, `onCovered` first runs the put-away steps, then `f.enterLab()`. When it is not set (inside the flow) `onCovered` is exactly as now.

3. **What `onCovered` does, in this order** (this is what `openMap`'s `apply` does today, minus the fade):

   | Step | In `openMap`'s `apply` | In `onCovered` (outside the flow) |
   |---|---|---|
   | 1 | `leaveCode()` | `leaveCode()`. Terminates the code area's Python and removes `code-open`. Must run before the flow is mounted, as today. |
   | 2 | `routing = true; f.select(slug); routing = false` | Same. `f.select` calls `endOpening(true)`, cancels a running run of the old map, and sets mode, chips and map. It calls `showMap(false, true)`, so the scene is `map` and `enterLab` is allowed. |
   | 3 | `host.clear()` | Same. The content page is taken out of the host. |
   | 4 | `stage.slot.replaceChildren(f.el)` | Same. Mounted under the cover. |
   | 5 | `top = "flow"` | Same. |
   | 6 | `stage.setStep("map")` | Skipped. `onCovered` ends with `stage.setStep(null)` as now. Calling both would show the steps bar for one frame under the cover for no reason. |
   | 7 | `stage.setChrome(false)` | Same. Removes the footer and announcement bar, as `openMap` does. |
   | 8 | not in `openMap` (`showPage` does it) | `document.documentElement.classList.remove("ground")`. `route()` already removes `ground` for lab addresses before the branch, so this is a no-op that documents the invariant. Not added as a second code path. |
   | 9 | not in `openMap` | `lab-open` is added by `f.enterLab()` through `refreshLab`/`setLabOpen` in `web/src/screens/map.ts`. No change in `main.ts`. `lab-open` is removed only by `showPage`/`showCode`, which run when the lab is left for a page. |
   | 10 | `afterApply: f.relayout()` | Not called. `f.enterLab()` sets `lastW = 0` and calls `layout()` itself, after the element is mounted. |
   | 11 | `takeOpenSource(slug, false)` (opening source, consumed) | `takeOpenSource(slug, false)` is still called once, and its result is dropped. This clears a pending Map_Switcher note the way `openMap` does. No opening is played. |
   | 12 | `fromCard = null` | Same. A card click for the same slug is not reused later. |

   After step 5 to 7 the sequence continues with the existing `f.enterLab(); routing = false; stage.setStep(null);`.

4. **After `playEntrance`**: unchanged. `stage.focusAndAnnounce(f.heading(), "The lab: <title>")`, then `playEnter(f.parts("lab"))` unless reduced motion. `stage.hold(…, 2800)` keeps its guard. The old screen's exit fade is not needed: it is under the opaque layer.

5. **Order in `route()` before the branch**: `leaveCode()` at the top of `route()` stays. It is a no-op when `top !== "code"` and idempotent otherwise. So step 1 in `onCovered` is a safety call for the same reason it exists in `openMap`. `startWorker()`, `ensureFlow()` and `mountApp()` are unchanged. `mountApp()` puts `stage.el` in `root`. On a fresh load, `stage.el` is mounted with an empty slot, and the page behind the entrance is the empty stage. The entrance covers it.

6. **Fresh load, what is behind the layer**: before `onCovered` the slot is empty and the top bar is shown. This is the page as it is before the first scene today (the bar appears before `openMap`'s swap). The layer covers it within 200 ms. This is not a layout problem to hide: the empty stage is the same as the first frames today.

**File**: `web/src/lab/lab-way-in.ts` (new, testable seam)

Exports `labWayIn(deps)`, which holds the ordered `onCovered` body of items 1 to 7 above plus `enterLab`. Its dependencies are passed in: `leaveCode`, `selectMap`, `clearHost`, `mount`, `setTop`, `setChrome`, `takeOpenSource`, `enterLab`, `setStep`. `main.ts` builds the dependency object once and `openLab` passes `labWayIn(...)` to `playEntrance`. The module has no DOM and no state, so vitest can drive it with fakes. No logic of the router moves; `route()` keeps the decision.

**File**: `web/src/lab/entrance.ts`: no change. If the tests show `playEntrance` calls `onCovered` before the layer is in the document, that is a defect to fix there, and it would still keep the look and timing.

**Not touched**: `web/src/daily`, the worker, the engine, data, `web/src/screens/map.ts`, `web/src/scenes/stage.ts`, `web/src/style.css`.

## Testing Strategy

### Validation Approach

First show the bug on the unfixed code. Then show that for every lab address from outside the flow the order is entrance first, map chosen under the cover, and that every other route is unchanged.

### Exploratory Bug Condition Checking

**Goal**: Show the bug before the fix and confirm the cause in `route()`.

**Test Plan**: Run the extended smoke check (below) on the build before the fix. Its new check must fail, and it must print the measured click-to-panels time.

**Test Cases**:
1. **Home to lab**: click "Open the lab" at 1366 x 768. Expect the map scene opacity above 0 while the layer is below 1 (fails on unfixed code).
2. **Counts**: the unfixed run should show `data-scene="map"` mounted for about 550 ms before the layer exists.
3. **Fresh load of the lab address** (fails on unfixed code).
4. **Reduced motion**: `data-scene="map"` appears on the way (fails on unfixed code).

**Expected Counterexamples**:
- The map scene is visible from about 370 ms to 1250 ms while the entrance layer is absent or not fully opaque.
- Cause: `route()` awaits `openMap` before `openLab`.

### Fix Checking

**Goal**: For all inputs where the bug condition holds, the fixed route shows the entrance first.

**Pseudocode:**
```
FOR ALL X WHERE isBugCondition(X) DO
  result := route'(X)
  ASSERT map_scene_never_visible_before(result, entrance_fully_opaque)
     AND flow_selected_and_switched_to_lab_inside(result, onCovered)
     AND no_map_opening_played(result)
END FOR
```

### Preservation Checking

**Goal**: For all inputs where the bug condition does not hold, the route is as before.

**Pseudocode:**
```
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT route(X) = route'(X)
END FOR
```

**Testing Approach**: The change to `route()` is one `if` inside the existing branch, guarded by `r.scene === "lab"`. Other scenes reach `openMap` as before. Property-based testing covers `labWayIn` (ordering for any starting `top`), and the smoke check covers the browser flow.

**Test Cases**:
1. **Lab inside the flow**: results to lab still plays the entrance over results (smoke, existing checks).
2. **Leave the lab**: Escape and "Leave the lab" return to results or map as now.
3. **Map card to map**: the opening still plays only for a card or the switcher.
4. **Run address without a run**: still shows the map scene.
5. **Pages and code**: nav checks of the smoke script pass unchanged.

### Unit Tests

New file `web/src/lab/lab-way-in.test.ts` (vitest, fakes only):

- **Order**: with fakes that push a name into a log, running `labWayIn(deps)` yields `leaveCode, selectMap(slug), clearHost, mount, setTop("flow"), setChrome(false), takeOpenSource(slug, false), enterLab, setStep(null)`. `enterLab` comes after `mount` and `setTop`. `leaveCode` is first.
- **Nothing before the cover**: build `openLab`'s flow with a fake `playEntrance` that records `"entrance-start"`, awaits, then calls `onCovered` and records `"covered"`. Assert that before `"covered"` the log has no `selectMap`, `mount`, `enterLab`, or `playOpening`. The test is what makes "the map scene is never shown before the entrance covers the screen" checkable without a browser.
- **Reduced motion**: a fake `playEntrance` that calls `onCovered` at once. Assert the same log order, no `playEnter`.
- **No opening**: assert `playOpening` is never called, and `takeOpenSource` is called exactly once with `(slug, false)`.
- **Switcher note consumed**: with the real `noteSwitcherChoice("hall")` then `labWayIn` for `hall`, a second `takeOpenSource("hall", false)` returns `"address"`.

### Property-Based Tests

With fast-check (already a dev dependency):

- For any `MapSlug` (`fc.constantFrom(...MAP_SLUGS)`) and any previous `top` (`"none" | "page" | "code" | "flow"`), the log from `labWayIn` has no `selectMap` or `mount` before `covered`, and exactly one of each after it, and ends with `enterLab` then `setStep(null)`.
- For any slug, the log is the same sequence regardless of which `top` the fakes report. Only `leaveCode` reads the old `top`.

### Integration Tests

The smoke check (`web/scripts/smoke.mjs`), extended with a `labEntranceFlow(reduced)` run at 1366 x 768, in the style of `openingFlow`:

- Go to `#/`, click "Open the lab" (the link to `#/map/kadikoy/lab` on home, found by its text), and sample every frame with `requestAnimationFrame` in the page until the lab panels are in. Each sample records, with `performance.now()` relative to the click:
  - `layer`: the computed opacity of `.lab-entrance` (0 if absent).
  - `mapVisible`: `main.mapflow` is in the document with `data-scene` other than `lab`, and the computed opacity of `.mapflow`, `.map-wrap` or `.map-side` is above 0, with `display` not `none`.
  - `panelsIn`: `main.mapflow[data-scene="lab"]` exists, `.lab-col` has computed opacity 1, and `.lab-entrance` is gone.
- Fail with a message naming the time if any sample has `mapVisible` and `layer < 1`. Also fail if `panelsIn` never happens within 10 s.
- Print `lab entrance: click to lab panels <ms> ms` and the time of the first sample where `layer` is 1.
- Repeat for a fresh load of `#/map/hall/lab` (fresh page, no click), and with `reducedMotion: "reduce"`. With reduced motion the check is that `data-scene` is never `map` or `results` after the click, and the lab panels appear.
- Home always has the "Open the lab" link (`#/map/kadikoy/lab` today). The check finds it by its text and clicks it. If the link is missing, the check FAILS with a message saying so. There is no fallback: no search for a link whose `href` ends with `/lab`, and no nav "Lab" link. A fallback could hide a broken home page.
- The existing checks run unchanged.

At the end: `npm test`, `npm run check`, the default build and `npm run smoke` pass. Nothing is committed. No claim about speed is made: the printed time is a measurement of this build on this machine.
