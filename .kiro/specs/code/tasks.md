# Implementation Plan: Code area

## Overview

Two parts, against the deadline of the night of November 30, 2026. Part 1: the Code_Worker, the Limits, the power screen and the boot terminal, the Editor, the Examples, the Guide and the errors. Part 2: the Atom_Picture, the Challenges and their Check, the monitor animations (the line on, the TV off) and the end-to-end tests. Then the owner checks it in the browser. The Code_Area is on by default since the release; `VITE_CODE_AREA=0` turns it off for the tests that need that.

The map Worker's request path must not move. After Task 1.1 (the shared boot) the owner runs `npm run record-results -- --check` in `web/`.

## Tasks

### Part 1

- [x] 1. The Code_Worker
  - [x] 1.1 Share the worker boot
    - Move loading Pyodide, the engine files, the wheels, fake numba and the Lean_Mode stubs from `worker/src/worker.ts` into `worker/src/boot.ts` (loaded with `importScripts`), with no change in behaviour or messages; copy `boot.js` into the site; the owner runs `record-results -- --check`
    - _Requirements: 2.1_
  - [x] 1.2 Write the Code_Worker
    - `worker/src/code-worker.ts`: the Boot_Stages with measured times and runtime versions, `ready` with the Limits, `boot_error`; the Run with a fresh namespace; batched stdout and stderr with the line Limit; `out`, `cut`, `atoms`, `done`; copy `code-worker.js` into the site
    - _Requirements: 2.1, 2.4, 2.7, 3.4_
  - [x] 1.3 Start and stop it from the page, and never two Pythons
    - `web/src/code/client.ts`; the Code_Worker starts on the power button only and is terminated when the visitor leaves `#/code`; Stop terminates it and starts a new one; entering `#/code` terminates the map Worker, the map scenes start it again
    - _Requirements: 2.2, 2.3, 2.5_

- [x] 2. The Limits and the Python side
  - [x] 2.1 Write `atommap.code`
    - `limits.py` (the Limits, the Limit_Wrapper on `run` and `run_batch`, the pulse length, Run_Counts), `__init__.py` (`prepare`, `run_user_code`), `errors.py` (`explain`), `helpers.py` (`show_atoms` with `blockade`, `challenge`; `submit` says to open a challenge until part 2)
    - _Requirements: 3.1, 3.2, 3.3, 3.5, 5.1, 5.2, 5.3, 9.1, 9.2, 9.3_
  - [x] 2.2 Write the three Examples as `items/*.py`
    - "Six atoms in a ring" (the owner's program, the new first comment, the cut computed in the code, `show_atoms(atoms, freq, blockade)`), "Move two atoms apart" (4 to 12 µm), "Your own graph" (`atommap.api.run` on a 6-point ring)
    - _Requirements: 8.1, 8.4_
  - [x] 2.3 Test the Python side
    - pytest: the Limit_Wrapper refuses, refuses `run_batch`, counts (Property 3, fake simulator); the error explainer; a fresh namespace per Run; every Example runs natively and its Guide_Claims hold (real simulator, slow)
    - _Requirements: 11.1, 11.2_

- [x] 3. The scene and the Editor
  - [x] 3.1 Add the route and the build switch
    - `#/code` and `#/code/<id>`, an unknown id goes to `#/code`; `CODE_AREA` from `VITE_CODE_AREA` in `settings.ts` (on unless `VITE_CODE_AREA=0`); "Write your own code" in the Lab's "For developers" box only while it is on
    - _Requirements: 1.1, 1.2, 1.5_
  - [x] 3.2 The power screen and the boot terminal
    - `web/src/code/power.ts`: the Power_Screen (a real button, the light, the texts), the press animation, the Boot_Terminal from real stage messages (typing, spinner, counting time, "ok" with the measured time, the limits and the amber line), the 0.8 s pause and the fade, the skip, the boot log in the Output_Panel, the "PYTHON · ON" pill, reduced motion, the live region; `bootLines` as a pure function. The monitor line and the TV-off squeeze come in part 2
    - _Requirements: 10.1, 10.2, 10.4, 10.5, 10.6, 10.7, 10.8, 10.9, 10.10, 10.11_
  - [x] 3.3 Lay out the scene
    - Three columns at 1366 x 768, one column at 375 px, the Lab's darker look with the monospace stack; the Item list, the Output_Panel with the printed lines, the `show_atoms` summary and the limits line; the real elapsed time while a Run goes on and while Python starts
    - _Requirements: 1.3, 1.4, 2.8, 3.6_
  - [x] 3.4 Build the Editor
    - Textarea, line numbers, the mirror for highlights with a bar in the number column, Tab and Shift+Tab, Escape then Tab, Ctrl/Cmd+Enter; Run and Stop, "Reset to the example"
    - _Requirements: 4.1, 4.2, 4.3, 4.5_
  - [x] 3.5 Keep the code in this browser
    - `web/src/code/store.ts`: the Code_Store with try/catch and a shape check, saved 500 ms after the last key
    - _Requirements: 4.4_

- [x] 4. The Guide, the words and the errors
  - [x] 4.1 Write the Guide strip and the Words_List
    - `guide.ts`, `guides.ts` (steps with line anchors and Claims; for each Example a "what the output means" step and a "Try this" step), `words.ts` (with both blockade numbers and "Python stays on"); the first visit opens "Six atoms in a ring" at step 1
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.7, 2.4_
  - [x] 4.2 Show errors in plain words
    - The sentence with its line, the original under it; the empty Run message; the worker start error with "Try again"
    - _Requirements: 9.1, 9.4, 9.5_
  - [x] 4.3 Test the page side
    - vitest: every anchor matches exactly one line (Property 5); the Claims match the pytest file; `bootLines` (Property 6); the Code_Store with a storage that throws, is missing or holds wrong data; the limit and error messages; the word tests over the Guides, the Words_List and the messages
    - _Requirements: 6.7, 11.3, 11.6_

- [x] 5. Checkpoint, part 1
  - All web tests, the fast and the code engine tests, both typechecks, the build, smoke and the layout check pass; the owner's `record-results --check` passed after Task 1.1

### Part 2

- [x] 6. The Atom_Picture
  - [x] 6.1 Draw `show_atoms`
    - `web/src/code/atom-picture.ts`: atoms in µm, the glow from `freq`, the atom numbers, lines between atoms closer than `blockade` with their label
    - _Requirements: 5.2_

- [x] 7. The Challenges and the Check
  - [x] 7.1 Make the Challenge data
    - A seeded script writes `challenges.json` once (ring of seven, the tangled eight, no safe first pick) under the rules of the design (Challenge data); pytest checks the rules, the stored Exact_Max, and runs each Challenge's atoms natively (1,000 shots, neighbours both lit under 2 %)
    - _Requirements: 8.2, 8.3_
  - [x] 7.2 Write the Check and `submit`
    - `check.py` (valid, Exact_Max by every subset, the Run_Counts, the solved rule, the Check_Line), `submit` in the helpers; the solved Challenges in the Code_Store
    - _Requirements: 5.4, 7.1, 7.2, 7.3, 7.4, 7.5_
  - [x] 7.3 Write the Reference_Solutions and the Challenge cards
    - `engine/tests/code_solutions/*.py`, solved in pytest; each card with the goal, what counts as solved and two hints shown one at a time; a Guide for each Challenge
    - _Requirements: 6.1, 6.6, 7.6_
  - [x] 7.4 Test the Check
    - pytest with hypothesis: Properties 1 and 2; every Reference_Solution is solved
    - _Requirements: 11.1, 11.2_

- [x] 8. The monitor animations
  - [x] 8.1 The line on and the TV off
    - The thin teal line that opens into the terminal after the press; the squeeze to a line and a dot when the pill turns Python off; both off with reduced motion
    - _Requirements: 10.3, 10.8_

- [x] 9. Tests and checkpoint
  - [x] 9.0 Fixes from the part 1 review
    - 1. Ring guide: the "what the output means" step and `claims.json` add "in our test of 20,000 shots it never happened" (natively: 10 runs of 100 shots and one run of 20,000 shots all gave 0); the claim test in `test_code_examples.py` stays at 0; the Claim in `guides.ts` equals `claims.json` (vitest)
    - 2. Boot wait text: "usually 8 to 16 s on our test laptop" becomes "about 10 to 20 s on our test laptop" in `messages.ts`, its vitest, and everywhere else it appears (runs took 9 s, 7.3 s after stop, 16 to 18 s in the headless run)
    - 3. LimitError: show the sentence and the line only, no original line; vitest for a LimitError and for another error (which keeps its original)
    - 4. Run while Python restarts after Stop: Run stays enabled; a Run pressed early is kept with the code of that moment, the status says "Python is still starting. Your run starts by itself when it is ready.", and it starts by itself on `ready`, once; Stop cancels it; vitest for press during start, a single start on ready, and Stop cancelling
    - 5. Atom numbers stay 0-based; the first Guide step of each Example that shows atom numbers says once that Python counts from 0; vitest checks the sentence is in that step only
    - _Requirements: 2.8, 2.9, 6.3, 6.8, 9.1, 9.3_
  - [x] 9.1 Smoke and layout
    - Default build; the smoke test presses the power button and runs "Six atoms in a ring" (the two printed lines, the Atom_Picture, no request to another host); the layout check covers the Power_Screen, the Boot_Terminal, idle, after a Run, the Words_List and a Check_Line at both sizes
    - _Requirements: 11.4, 11.5_
  - [x] 9.2 Final checkpoint
    - All web and engine tests, both typechecks, the build, smoke and the layout check pass; then the owner checks the Code_Area in the browser and decides on the release commit

- [x] 10. Syntax colours in the Editor
  - [x] 10.1 The tokenizer and the mirror
    - `web/src/code/highlight.ts` (`tokenize`, pure, no DOM); the mirror paints spans, the textarea text is transparent with a visible caret; colour tokens in `style.css`; `::selection`; forced colours; tab, shift+tab, ctrl/cmd+enter, undo, the store, the label and the help unchanged
    - _Requirements: 4.1, 4.5, 4.6, 4.7_
  - [x] 10.2 Tests and checks
    - vitest for each kind, the "#" in a string, keywords inside names, the numbers, a triple-quoted string over three lines, an unclosed string; a fast-check property that the token texts give back each line (Property 7); a DOM test that the mirror's text equals the textarea's value after `setValue` and after typing, and that the band marks the right lines; the layout check measures the seven colours (4.5:1) on the ground and on the highlighted line and saves a screenshot of "Six atoms in a ring" at 1366 x 768
    - _Requirements: 4.5, 4.6, 4.7_
## Notes

- No new dependencies: no editor library, the same pinned wheels; the fonts are the site's own files. Pyodide stays at 0.27.7.
- The Code_Area never touches `results.json`, `map-checks.json`, the fixtures or the map Worker's requests.
- The Limits come from the measurement in the design: 10 atoms, 1,000 shots, 1,000 steps and a 4 µs pulse per Simulation, 2,000 lines per Run (and 20,000 characters per line, added after the QA report).
- Fix round after the QA report (tests in `engine/tests`): `test_code_output_leak.py` (no text left for the next Run), `test_code_errors.py` (the `input()` and thread sentences), `test_code_spacing.py` (the 4 µm note, no raw warning, the simulation runs), `test_code_line_cap.py` (the 20,000 characters; the cut itself is in `worker/src/code-worker.ts`, its text `lineCutText` is tested in `web/src/code/code.test.ts`).
- Word rules as in the app: plain English, "simulation" not "quantum computer", no speed claims, no "AI", no winner words.
