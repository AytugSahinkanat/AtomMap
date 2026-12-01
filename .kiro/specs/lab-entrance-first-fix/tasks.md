# Implementation Plan

## Overview

Make the lab entrance the first thing on screen when the lab address is reached from outside the flow. `route()` stops calling `openMap` for that case. `openLab` plays the entrance over the screen that is showing, and the map is selected and the flow switched to the lab only inside `onCovered`.

## Tasks

Scope: edit `web/src/main.ts`, add `web/src/lab/lab-way-in.ts` and `web/src/lab/lab-way-in.test.ts`, and extend `web/scripts/smoke.mjs`. Do not touch `web/src/daily`, `web/src/lab/entrance.ts` (unless a test proves a defect there), the worker, the engine, data, `web/src/screens/map.ts`, `web/src/scenes/stage.ts` or `web/src/style.css`. Logs go to `$env:TEMP`, not into the repo. Nothing is committed.

- [x] 1. Write bug condition exploration test: extend the smoke check and run it on the UNFIXED build
  - **Property 1: Bug Condition** - The entrance comes before the map
  - **CRITICAL**: This check MUST FAIL on unfixed code. Failure confirms the bug exists.
  - **DO NOT attempt to fix the check or the code when it fails**
  - **NOTE**: The check encodes the expected behavior, so it validates the fix when it passes after implementation
  - **GOAL**: Surface the counterexample (map scene visible while the entrance layer is not opaque) and confirm the cause in `route()`
  - **Scoped PBT Approach**: The bug is deterministic. Scope the property to the concrete failing navigation: home, click "Open the lab", 1366 x 768. Add the fresh load of `#/map/hall/lab` and the reduced motion case
  - Read `web/scripts/smoke.mjs` first and write the new `labEntranceFlow(reduced)` in the style of `openingFlow`. Leave the existing checks unchanged
  - From home, click the "Open the lab" link by its text (home always has it; it points to `#/map/kadikoy/lab` today). If the link is missing, the check FAILS with a message saying so. No fallback: no search for an `href` ending in `/lab`, no nav "Lab" link
  - Sample every frame with `requestAnimationFrame` in the page until the lab panels are in. Each sample records, with `performance.now()` relative to the click:
    - `layer`: computed opacity of `.lab-entrance` (0 if absent)
    - `mapVisible`: `main.mapflow` is in the document with `data-scene` other than `lab`, and the computed opacity of `.mapflow`, `.map-wrap` or `.map-side` is above 0, with `display` not `none`
    - `panelsIn`: `main.mapflow[data-scene="lab"]` exists, `.lab-col` has computed opacity 1, and `.lab-entrance` is gone
  - Fail with a message naming the time if any sample has `mapVisible` and `layer < 1`. Fail if `panelsIn` never happens within 10 s
  - Print `lab entrance: click to lab panels <ms> ms` and the time of the first sample where `layer` is 1
  - Repeat for a fresh load of `#/map/hall/lab` (fresh page, no click)
  - Repeat with `reducedMotion: "reduce"`: fail if `data-scene` is ever `map` or `results` after the click, and fail if the lab panels never appear
  - Build the UNFIXED app with the default build and run the smoke check (`npm run smoke` from `web/`; read `web/package.json` for the exact scripts). Save the output to `$env:TEMP\lab-entrance-before.txt`
  - **EXPECTED OUTCOME**: The new check FAILS. Expected counterexample from the design: the map scene is visible from about 370 ms to 1250 ms while the layer is absent or not opaque, and the lab panels are in at about 2.8 s. Record the measured click-to-panels time
  - Confirm the cause by reading `route()` in `web/src/main.ts` on the unfixed code: the branch `top !== "flow" || f.slug !== r.map` awaits `openMap(r.map)` before `openLab(f)`. If the run shows a different cause, stop and report it before any fix
  - If an existing smoke check fails on unfixed code, stop and report it before any fix
  - Mark the task complete when the check is written, run, and the failure is documented
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

- [x] 2. Write preservation tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Every other route and the lab itself
  - **IMPORTANT**: Follow observation-first methodology
  - Non-bug condition: every navigation except the lab address from outside the flow (pages, code, run, results and map addresses, and the lab address inside the flow with the same map)
  - Observe on UNFIXED code: run `npm test` and `npm run check` from `web/` (single run). Record the numbers of tests passed and failed, and the `check` result, in `$env:TEMP\lab-entrance-baseline.txt`. Name any failure that already exists (file, test, message); do not fix it
  - Observe on UNFIXED code: the existing smoke checks pass (nav, pages, code, results to lab inside the flow, leave the lab with Escape and the button, card to map opening, run address without a run). They are the preservation tests for the browser flow and stay unchanged
  - The unit and property tests of `labWayIn` in task 3.2 cover the ordering for any starting `top`. They have no old counterpart, so the baseline here is the existing suite and the existing smoke checks
  - **EXPECTED OUTCOME**: Baseline recorded. The existing tests and smoke checks pass on unfixed code (other than the new lab entrance check from task 1)
  - Mark the task complete when the baseline is recorded
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

- [x] 3. Fix for the plain map scene showing before the lab entrance

  - [x] 3.1 Add the `lab-way-in` module and its tests
    - Create `web/src/lab/lab-way-in.ts`. Export `labWayIn(deps)`, a function with no DOM and no state that returns the `onCovered` body. Dependencies passed in: `leaveCode`, `selectMap`, `clearHost`, `mount`, `setTop`, `setChrome`, `takeOpenSource`, `enterLab`, `setStep`
    - Order inside the returned function: `leaveCode()`, `selectMap(slug)`, `clearHost()`, `mount()`, `setTop("flow")`, `setChrome(false)`, `takeOpenSource(slug, false)` (result dropped), `enterLab()`, `setStep(null)`. `setStep("map")` is not called. No opening is played
    - Create `web/src/lab/lab-way-in.test.ts` (vitest, fakes only, each fake pushes its name into a log):
      - **Order**: the log is exactly `leaveCode, selectMap(slug), clearHost, mount, setTop("flow"), setChrome(false), takeOpenSource(slug, false), enterLab, setStep(null)`. `enterLab` comes after `mount` and `setTop`. `leaveCode` is first
      - **Nothing before the cover**: a fake `playEntrance` records `"entrance-start"`, awaits, calls `onCovered`, records `"covered"`. Before `"covered"` the log has no `selectMap`, `mount`, `enterLab` or `playOpening`
      - **Reduced motion**: a fake `playEntrance` that calls `onCovered` at once gives the same order and no `playEnter`
      - **No opening**: `playOpening` is never called, and `takeOpenSource` is called exactly once with `(slug, false)`
      - **Switcher note consumed**: with the real `noteSwitcherChoice("hall")`, then `labWayIn` for `hall`, a second `takeOpenSource("hall", false)` returns `"address"`
      - **Property (fast-check, already a dev dependency)**: for any `MapSlug` (`fc.constantFrom(...MAP_SLUGS)`) and any previous `top` (`"none" | "page" | "code" | "flow"`), the log has no `selectMap` or `mount` before `covered`, exactly one of each after it, and ends with `enterLab` then `setStep(null)`. The log is the same sequence for every `top`; only `leaveCode` reads the old `top`
    - Run `npm test -- lab-way-in` from `web/`. **EXPECTED OUTCOME**: all pass
    - _Bug_Condition: isBugCondition(X) where X.route.scene = "lab" and (X.screen.top <> "flow" or X.screen.flow.slug <> X.route.map)_
    - _Expected_Behavior: flow_selected_and_switched_to_lab_inside(result, onCovered) and no_map_opening_played(result)_
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

  - [x] 3.2 Change `route()` and `openLab()` in `web/src/main.ts`
    - Read `route()`, `openMap`, `openLab` and `showPage`/`showCode` first
    - In `route()`, inside the branch `top !== "flow" || f.slug !== r.map`: when `r.scene === "lab"`, set `labPushed = false`, `await openLab(f, r.map)` and return. Other scenes keep `await openMap(r.map)` and the `replaceRoute` line as now
    - Change `openLab(f, outside?: MapSlug)`. When `outside` is set, `onCovered` is `labWayIn(...)` built from a dependency object made once in `main.ts`: `leaveCode`; `selectMap` wraps `routing = true; f.select(slug); routing = false`; `clearHost` is `host.clear()`; `mount` is `stage.slot.replaceChildren(f.el)`; `setTop` sets `top = "flow"`; `setChrome` is `stage.setChrome(false)`; `takeOpenSource`; `enterLab` is `f.enterLab()`; `setStep` is `stage.setStep`. `fromCard = null` is reset in the same place as in `openMap`. When `outside` is not set (inside the flow), `onCovered` is exactly as now
    - Keep `routing = false` and `stage.setStep(null)` at the end of the covered step as today
    - Keep everything after `playEntrance`: `stage.focusAndAnnounce(f.heading(), "The lab: <title>")`, `playEnter(f.parts("lab"))` unless reduced motion, and `stage.hold(…, 2800)` with its guard
    - Leave `leaveCode()` at the top of `route()`, `startWorker()`, `ensureFlow()` and `mountApp()` as they are. Do not call `f.relayout()` (`f.enterLab()` lays out itself). Do not add a second code path for `ground`: `route()` already removes it for lab addresses
    - Do not edit `web/src/lab/entrance.ts`, `web/src/daily` or any file not listed in the scope. If a test shows `playEntrance` calls `onCovered` before the layer is in the document, stop and report it, then fix it there without changing look or timing
    - Run `npm run check` from `web/` and fix type errors in the files changed here
    - _Bug_Condition: isBugCondition(X) from design_
    - _Expected_Behavior: expectedBehavior(result) from design: entrance over the screen showing, map selected and flow switched to the lab only inside onCovered, plain map scene never mounted before it, no map opening, panels about 1 s after the fade-out starts, reduced motion shows the lab at once_
    - _Preservation: every route with isBugCondition false takes the same code path as before; the lab, entrance look and timing, focus, announcement, leaving the lab, labPushed, run kept when on screen, stage.locked and latest-address handling unchanged_
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

  - [x] 3.3 Verify bug condition exploration check now passes
    - **Property 1: Expected Behavior** - The entrance comes before the map
    - **IMPORTANT**: Re-run the SAME `labEntranceFlow` check from task 1. Do NOT write a new one
    - Make the default build and run the smoke check. Save the output to `$env:TEMP\lab-entrance-after.txt`
    - **EXPECTED OUTCOME**: The check PASSES for the click from home, the fresh load and reduced motion. No sample has `mapVisible` with `layer < 1`. Record the printed `click to lab panels` time and the time the layer reached 1
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_

  - [x] 3.4 Verify preservation tests still pass
    - **Property 2: Preservation** - Every other route and the lab itself
    - **IMPORTANT**: Re-run the SAME suite and smoke checks from task 2. Do NOT write new ones
    - Run `npm test` and `npm run check` from `web/` and compare with `$env:TEMP\lab-entrance-baseline.txt`
    - **EXPECTED OUTCOME**: Same failures as the baseline (none expected), plus the new `lab-way-in` tests passing. All existing smoke checks pass
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

- [x] 4. Checkpoint - final runs and report
  - Delete every scratch file in the repo. Logs stay in `$env:TEMP`
  - Run `git status`. The changed files must be exactly `web/src/main.ts`, `web/src/lab/lab-way-in.ts`, `web/src/lab/lab-way-in.test.ts`, `web/scripts/smoke.mjs` and `.kiro/specs/lab-entrance-first-fix`. Nothing under `web/src/daily`, no other file, no untracked scratch file. If anything else shows up, find out why and revert only changes made by this task, then run `git status` again. Report the output
  - Run `npm test` (single run), `npm run check`, the default build and the smoke check, all from `web/`
  - Failures that were already in the baseline or belong to other specs: name each one (file, test, message). Do not fix them
  - Report:
    - **Root cause**, as confirmed on the unfixed build: `route()` awaited `openMap(r.map)` (fade out, `f.select`, fade in of the map scene) before `openLab(f)` played `playEntrance`. Include the measured times from `lab-entrance-before.txt`
    - **Change**: the lines changed in `web/src/main.ts`, the new `web/src/lab/lab-way-in.ts`, and the new smoke check in `web/scripts/smoke.mjs`
    - **Tests added**: the cases in `lab-way-in.test.ts`
    - **Numbers**: map scene visible window before and after (ms), click-to-lab-panels time before and after (ms, a measurement of this build on this machine, not a speed claim), tests passed and failed before and after, `npm run check` result, default build result, and smoke check result
  - Nothing is committed
  - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7_

## Notes

- `web/src/daily` is not touched.
- `web/src/lab/entrance.ts`, the worker, the engine and the data are not touched.
- Nothing is committed. Scratch files are deleted before task 4.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "2"] },
    { "id": 1, "tasks": ["3.1"] },
    { "id": 2, "tasks": ["3.2"] },
    { "id": 3, "tasks": ["3.3", "3.4"] },
    { "id": 4, "tasks": ["4"] }
  ]
}
```
