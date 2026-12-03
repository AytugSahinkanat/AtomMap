# Design Document: Code area

## Overview

The Code_Area is one more scene of the app at `#/code`. It has its own worker, the Code_Worker, which boots the same self-hosted Pyodide and the same pinned wheels as the map Worker and then runs the visitor's Python. Everything the visitor's code can do with the atoms goes through Braket's `LocalSimulator("braket_ahs")`, which the Code_Worker wraps to enforce the Limits and to count what ran. The Python side of the Code_Area (the helpers, the Limit_Wrapper, the Check, the error explainer, the Examples and the Challenges) is a subpackage of the Engine, `atommap.code`, so the same code runs in the browser and in pytest. The page side is DOM only: the Power_Screen, the Boot_Terminal, the Item list, the Editor, the Guide strip and the Output_Panel.

Principles:

- **Apart from the maps.** A separate worker, never the map Worker, and never both at once. User code cannot reach the map Worker, its Engine instance or any map result.
- **Honest by construction.** Every terminal line and time, every number in the Check_Line, every glow in the Atom_Picture and every Guide_Claim comes from what really ran. The Check says what it checks and what it does not.
- **Logic in Python.** The rules (Limits, Check, Exact_Max, errors) live in `atommap.code`, the worker only passes messages, and the page only shows them (structure steering).
- **No new dependencies, no new hosts.** The same wheels, no editor library. The fonts are the site's own files (experience spec, Requirement 36).

## Architecture

```mermaid
graph TD
  R[main.ts router: #/code, #/code/id] --> CA[code/code-area.ts: the scene]
  CA --> PW[code/power.ts: Power_Screen, Boot_Terminal, the pill]
  CA --> ED[code/editor.ts: textarea, line numbers, highlight]
  CA --> GD[code/guide.ts + guides.ts + words.ts]
  CA --> OP[output panel: boot log, printed lines, Atom_Picture, Check_Line]
  CA --> CS[code/store.ts: Code_Store]
  CA -- messages --> CW[worker/src/code-worker.ts]
  CW -- importScripts --> BT[worker/src/boot.ts, shared with worker.ts]
  CW -- Pyodide + wheels --> PY[atommap.code: helpers, limits, check, errors, items]
  PY --> BR[braket LocalSimulator braket_ahs, wrapped]
```

### Files

| File | Role |
|---|---|
| `worker/src/boot.ts` | The boot both workers share: load Pyodide, install the engine files, verify and install the wheels, fake numba, the Lean_Mode stubs. Moved out of `worker.ts` without a change in behaviour. |
| `worker/src/code-worker.ts` | The Code_Worker: the Boot_Stages, the Run, stdout capture with the line Limit, the messages |
| `engine/src/atommap/code/__init__.py` | `prepare(item_id)` (the namespace of a Run), `run_user_code(code, item_id, emit)` |
| `engine/src/atommap/code/limits.py` | The Limits, the Limit_Wrapper on `LocalSimulator.run` and `run_batch`, Run_Counts |
| `engine/src/atommap/code/helpers.py` | `show_atoms`, `submit`, the `challenge` object |
| `engine/src/atommap/code/check.py` | `check(challenge, picks, counts)`, `exact_max` (every subset) |
| `engine/src/atommap/code/errors.py` | `explain(exc, code)` |
| `engine/src/atommap/code/items/*.py` | The starting code of each Item, as plain `.py` files |
| `engine/src/atommap/code/challenges.json` | The Challenge data (part 2) |
| `engine/tests/code_solutions/*.py` | The Reference_Solutions (pytest only, not in the bundle) |
| `engine/tests/test_code_*.py` | pytest for all of the above |
| `web/src/code/*.ts` | `code-area.ts`, `power.ts`, `editor.ts`, `guide.ts`, `guides.ts`, `words.ts`, `store.ts`, `client.ts` (the Code_Worker client), `messages.ts` (the plain texts), `atom-picture.ts` (part 2) |

The engine bundle already ships every file under `engine/src/atommap/`, so `code/items/*.py` reach the site; the page reads an Item's starting code from `engine/atommap/code/items/<id>.py` on the same origin. The code in the app, in pytest and in the repository is one file. The build copies `boot.js` and `code-worker.js` next to `worker.js`.

`boot.ts` is a classic script like `worker.ts`; each worker loads it with `importScripts(new URL("boot.js", self.location.href))`, so the built site and the repository layout (smoke.html) both work. Its progress messages and percents for the map Worker are the same as before. After this move the owner runs `npm run record-results -- --check`.

## Components and Interfaces

### Routes and the build switch

`router.ts` gets `{ scene: "code"; item: string | null }` for `#/code` and `#/code/<id>`. `settings.ts` gets `CODE_AREA = import.meta.env.VITE_CODE_AREA !== "0"`, read at build time. While it is false the router treats `#/code` as unknown (Choose_Scene) and the Lab shows no link. `CODE_AREA` is on unless `VITE_CODE_AREA=0`, so the tests that need it off can still turn it off. The smoke test, the layout check and the CI deploy build use the default (on). Nothing at runtime can change it.

### Two Pythons never at once

Measured 2026-11-30 in the built site (Chromium 159): one worker's WebAssembly memory is **149 MB** after boot, still 149 MB after 10-atom runs, and **215 MB** after a 12-atom run (WebAssembly memory does not shrink). Two workers would hold about 300 MB or more, too much for a phone tab. So:

- Entering `#/code` terminates the map Worker (`main.ts` `stopWorker()`). A map run cannot be going on then: leaving a run already restarts the worker.
- The map scenes start the map Worker again when they are shown (`startWorker()` in `route()`, as now).
- The Code_Worker starts only when the power button is pressed, and is terminated when the visitor leaves `#/code` or presses the pill.

### Code_Worker messages

Page to worker: `{type: "run", code, item}`. Stop and the pill are `worker.terminate()`; Stop starts a new worker at once (as `restartWorker` does for the map Worker), the pill does not.

Worker to page:

| Message | When |
|---|---|
| `{type: "stage_start", stage}` | A Boot_Stage begins: `python`, `braket`, `ahs`, `warmup`. |
| `{type: "stage_done", stage, ms, detail}` | It finished; `ms` measured in the worker; `detail` holds what was read at runtime ("3.12.7 (pyodide 0.27.7)", "1.127.8", "2 atoms, 10 shots"). |
| `{type: "ready", limits, loadMs}` | Boot done; `limits` read from `atommap.code.limits` (atoms, shots, steps, pulse_us, lines, line_chars). |
| `{type: "line_cut", chars}` | A printed line passed `line_chars` (20,000): it was cut, once per Run; the page adds "Line cut after 20,000 characters." (3.5a). |
| `{type: "boot_error", message}` | The worker could not start (Requirement 9.5). |
| `{type: "out", lines}` | Printed lines, batched, until the line Limit; then one `{type: "cut"}`. |
| `{type: "atoms", positions_um, freq, blockade_um}` | One per `show_atoms` call (the last one is drawn). |
| `{type: "check", result}` | One per `submit` call (part 2). |
| `{type: "done", ok, counts, ms, error?}` | The Run ended; `counts` are the Run_Counts; `error` is `explain(...)` output. |

stdout and stderr are captured with Pyodide's `setStdout`/`setStderr` and capped at the line Limit in the worker, so a loop that prints a million lines cannot flood the page.

### Fresh namespace

Each Run does `exec(compile(code, "<your code>", "exec"), prepare(item_id))`, where `prepare` returns a new dict with `__name__ = "__main__"`, `show_atoms`, `submit` and `challenge`. Names from an earlier Run are gone. Imported modules stay imported, which makes the second Run fast; the Limit_Wrapper is installed again before every Run, so a Run that replaced `LocalSimulator.run` cannot keep that for the next one. A change a Run makes to a module lasts until Python is stopped (the Words_List says so).

### Limits (measured)

All in the built site's own Pyodide, Chromium 159, the owner's laptop, with the owner's ring program as a visitor writes it (`LocalSimulator("braket_ahs").run(program, shots=..., steps=...)`, no `blockade_radius`, so the full state space), one run each. The laptop was much faster in the second series than in the first (the worker started in 8 s instead of 15 s); both series are kept.

| Atoms | Shots | Steps | Pulse | First series | First series, again | Second series |
|---|---|---|---|---|---|---|
| 6 | 100 | 400 | 4 µs | 1.7 s | 1.4 s | |
| 8 | 100 | 400 | 4 µs | 9.9 s | 9.7 s | |
| 10 | 100 | 400 | 4 µs | 13.6 s | 12.5 s | 4.8 s, 4.8 s, 4.8 s |
| 10 | 1,000 | 400 | 4 µs | | 12.5 s | |
| 10 | 100 | 1,000 | 4 µs | | | 6.4 s, 6.5 s |
| 10 | 100 | 400 | 8 µs | | | 12.6 s |
| 10 | 100 | 1,000 | 8 µs | | | 9.4 s |
| 12 | 100 | 400 | 4 µs | 36.3 s | 33.3 s | 14.4 s |
| 12 | 100 | 1,000 | 4 µs | | | 40.9 s |
| 12 | 1,000 | 400 | 4 µs | 35.6 s | | |
| 14 | 100 | 400 | 4 µs | 145.2 s | | |

The worker itself took 14 to 16 s to start in the first series and 8 to 9 s in the second. Natively (the owner, a ring of 10, 100 shots): 3.0 s at 100 steps, 2.4 s at 400, 3.2 s at 1,000, and 14.0 s with a 20 µs pulse.

### The Challenges as written (measured)

In the built site, Chromium, the owner's laptop, Python switched on with the power button (boot 10.2 s), each Challenge's starting code as written, run 3 times in a row without a restart. `web/scripts/measure-challenges.mjs` made the runs; it fixes its settings before the first run and keeps every run in `web/scripts/code-challenge-times.json`. The time is the "Ran for N s." line the page shows. This is how long a visitor waits on this laptop, not a speed comparison.

| Challenge | Atoms | Edges | Run 1 | Run 2 | Run 3 | Owner's browser runs |
|---|---|---|---|---|---|---|
| Ring of seven | 7 | 7 | 1.1 s | 1.0 s | 1.0 s | 1.2 s |
| The tangled eight | 8 | 9 | 4.7 s | 4.7 s | 4.7 s | 5.5 s |
| No safe first pick | 10 | 14 | 26.6 s | 27.1 s | 27.3 s | 31.1 s, 32.4 s (the engine tests were running on the same laptop) |
| No safe first pick, as written (29 Nov evening, nothing else running, Chromium 159.0.8154.6, Python ready in 13.9 s) | 10 | 14 | | | | 25.8 s |
| No safe first pick, every point x1.25 (only the positions changed; same conditions) | 10 | 14 | | | | 5.1 s |

The last column holds the owner's earlier runs of the same code in the browser, kept as they were. The ring of 10 in the first table took 4.8 s at the same atom count, so where the atoms are matters: "No safe first pick" has the same 10 atoms but took 25.8 to 32.4 s, where the ring of 10 took 4.8 to 13.6 s. Natively (the owner, 100 shots): ring of 10 2.4 s, "No safe first pick" 12.3 s, and the same points spread out x1.25 2.5 s. The two runs of 31.1 and 32.4 s were made while the engine tests ran on the same laptop. With nothing else running, the Challenge as written took 25.8 s and the same code with every point x1.25 took 5.1 s in the browser, so "because of where its atoms are" has a browser run behind it. Every run on this laptop is between 25.8 and 32.4 s. The Challenge's points stay as they are: they follow the placement rules and pytest checks them. The Limits panel and the card of "No safe first pick" use these numbers.

The Limits:

- **10 atoms per Simulation.** 12 atoms took 33 to 41 s at the slow series and at Braket's default 1,000 steps. How long 10 atoms take depends on where they are, not only on how many (see "The Challenges as written" below): 4.8 to 13.6 s for a ring of 10, 25.8 to 32.4 s for "No safe first pick". The Limits panel says "5 to 33 s, depending on where the atoms are".
- **1,000 shots per Simulation.** Shots cost almost nothing next to the time evolution.
- **1,000 steps per Simulation**, Braket's default, so copied Braket code runs unchanged.
- **A 4 µs pulse**, the examples' length. A longer pulse costs time (8 µs: up to 2.6x in the browser; 20 µs: about 6x natively), and Braket's local simulator allows up to 20 µs.
- **2,000 printed lines per Run.**
- **20,000 characters per printed line** (added after the QA report, where one 5,000,000-character line was kept whole). The examples and challenges print lines of under 100 characters, `str(["1010101010"] * 1000)` (1,000 shots of 10 atoms as text) is about 14,000 and `str(list(range(2000)))` about 10,000, so a normal print is never cut. The worker cuts in `printed`, the number comes from `LIMITS["line_chars"]`.
- **Atoms closer than 4 µm** are not refused: the wrapper prints a plain note once per Run and hides Braket's raw warning (3.5b). Where 4 µm comes from: `physics.md`, `layout.MIN_SPACING_UM`, `braket.analog_hamiltonian_simulator.rydberg.constants.MIN_DISTANCE`.

The Limit_Wrapper replaces `braket.devices.LocalSimulator.run` for the Run. For an AHS program it counts the filled sites of `program.register`, reads `shots` and `steps` (Braket's defaults when they are not given) and the pulse length (the last time point of every time series in the Hamiltonian), refuses a program over a Limit with `LimitError(sentence)` before the simulator starts, and adds 1 Simulation and its shots to the Run_Counts. `run_batch` raises `LimitError("Use run(...) here, one program at a time.")`. The wrapper also covers the Engine's own simulator call, so `atommap.api.run` in "Your own graph" is limited and counted the same way (the Engine simulates at most 10 atoms in one call, with a 4 µs pulse and 400 steps).

The Limits protect visitors from a program that freezes the tab; they are not a security boundary. The code is the visitor's own and runs only in their own browser tab; a determined visitor can call the simulator another way. That is why Stop always works (it terminates the worker) and why nothing a Run does reaches the maps.

### The blockade numbers

Two atoms push each other with `C6 / d^6` when both are lit. `R_b = (C6 / omega)^(1/6) = 8.37 µm` is where the push equals the laser strength (physics steering): the Blockade_Radius. The Engine passes it to the simulator (`blockade_radius=8.37e-6`) for the maps, so there the cut is 8.37 µm by construction. A visitor's program does not pass it, so the full simulation shows the Real_Cut: the sweep ends at a detuning of `5 omega`, and two atoms end up both lit when their push is smaller than that, `(C6 / (5 omega))^(1/6) = 6.4 µm`. The owner measured it natively (two atoms, 1,000 shots, 400 steps): both lit at 5 and 6 µm in 0.00 of the shots, at 7 µm and beyond in 1.00; with the sweep ending at `2 omega` the switch moves to between 7 and 8 µm (theory 7.5 µm), at `1 omega` it spreads out from 8 µm upwards (theory 8.4 µm).

The examples compute the cut in their own code, `blockade = (C6 / (5 * omega)) ** (1 / 6)`, so the formula is there to read; `show_atoms(..., blockade=blockade)` draws lines between atoms closer than it.

### The helpers

- `show_atoms(atoms, freq=None, blockade=None)`: accepts an `AtomArrangement` (filled sites, metres) or a list of `(x, y)` in metres. Positions are sent in µm. `freq` is a list of numbers 0 to 1, one per atom, or None (no glow). `blockade` is a distance in metres or None. Over 10 atoms, a wrong length of `freq`, a value outside 0 to 1 or a negative `blockade` give a plain `ValueError` sentence. The Atom_Picture (part 2) draws each atom as a dot with the Lab's teal glow and its number, and a thin line between every two atoms closer than `blockade`, labelled "lines: closer than 6.4 µm". No circles. In part 1 the Output_Panel shows a one-line text summary of each `show_atoms` call.
- `challenge`: a frozen object with `id`, `title`, `points` (list of `(x, y)` in metres), `edges` (pairs of point numbers), `r` and `n`. None on an Example.
- `submit(picks)`: runs `check(challenge, picks, counts_so_far)` and sends the result; returns True when solved (part 2).

### The Check (part 2)

`check(challenge, picks, counts)`:

1. Valid: every pick is an int point number of the Challenge, none twice, no two joined by an edge. The first problem is named ("Points 2 and 3 are neighbours, so they can't both be picked.").
2. Size against `exact_max(challenge)`: the largest independent set found by trying all `2^n` subsets (n at most 16, here 7 to 10). It is also stored in `challenges.json`; a test checks the two agree.
3. Atoms used: the Run_Counts so far in this Run.

Solved = valid and size = Exact_Max and at least 1 Simulation. The Check_Line: "Your set: 3 atoms, no two neighbours. The most possible on this graph of 7 points is 3, checked by trying all 128 sets. Atoms used: 1 simulation, 100 shots. Solved." When not solved it says which part is missing. The first Check_Line of a visit adds "The check makes sure a simulation ran in this run, not that your set came from its shots."

### Challenge data (part 2)

`challenges.json` holds the three Challenges. Rules, checked by a test:

- At most 10 points (the atom Limit), connected, edges exactly the pairs closer than `r` (a unit-disk graph, like the maps).
- Scaled to the Real_Cut with the plain scale the Guide uses (`scale = 6e-6 / ...`, written in the challenge's Guide): every edge at most 5.5 µm, every non-edge at least 8 µm, every pair at least 4 µm.
- pytest runs each Challenge's atoms natively with the examples' pulse and 1,000 shots: two neighbours both lit in under 2 % of the shots, and the Reference_Solution solves it. (Natively the ring of seven at 6 µm gave a largest set in 999 of 1,000 shots: Challenge 1 is a gentle start.)
- "Ring of seven": 7 points on a circle, each joined to its two neighbours (Exact_Max 3, 128 sets).
- "The tangled eight": 8 points where the Engine's rule makes some safe picks but not all, and the order of picks changes the count.
- "No safe first pick": 10 points where no point is simplicial, so the Engine's rule cannot make a single pick and only a simulation can start.

### The Editor

A `<textarea>` with `spellcheck=false`, `autocapitalize=off`, `wrap=off`, the monospace stack, and a line-number column beside it. Under the textarea sits a mirror `<pre>` with the same text and font that paints the Guide's highlighted lines behind the transparent textarea; its scroll follows the textarea. The highlighted lines' numbers get a bar, so the highlight is not colour alone. Keys: Tab inserts 4 spaces (or indents the selected lines), Shift+Tab removes up to 4, Ctrl/Cmd+Enter runs; after Escape the next Tab leaves the textarea (its description says "Press Escape, then Tab, to leave the editor."). No editor library.

**Syntax colours** (Requirement 4.6, 4.7). web/src/code/highlight.ts has one pure function, `tokenize(text)`, with no DOM: it returns, for each line of `text.split("\n")`, a list of tokens `{ kind, text }`, and the texts of a line joined are exactly that line (Property 7). The kinds are comment, string, number, keyword, call (a name right before "("), class (a capital letter and then a lower-case letter), operator and plain. A keyword is a whole name only (`format` and `import_x` are not keywords); a "#" inside a string starts no comment; a triple-quoted string carries its state from line to line; an unclosed string is coloured to the end of its line (a triple-quoted one to the end of the text) and never touches the lines after it; a bracket is plain, so an unclosed one cannot break anything. The mirror paints each token as a `<span class="tok tok-<kind>">` (plain text has no span); the mirror's own text colour is the plain colour, and the textarea's text is transparent with `caret-color` set, so the caret stays visible. The mirror and the textarea keep one font, one padding and one scroll. The violet band stays on the mirror's line `div`, under the spans. `.code-text::selection` has a see-through background, so the coloured text under it stays readable. With `forced-colors: active` the mirror is hidden and the textarea's text is `CanvasText`. The colours are tokens in `style.css` (`--tok-keyword` #9b8cff weight 500, `--tok-string` #52e0b4, `--tok-number` #ffb86b, `--tok-comment` #8f8cb8 italic, `--tok-call` #7cc7ff, `--tok-class` #f3d98a, `--tok-operator` #c9c6e8; plain is `--text`); the layout check measures each on #07080f and on the highlighted line.
### The Guide and the words

`guides.ts` holds, per Item, a list of steps `{text, lines: string[], claim?}`. `lines` are short anchors (a unique piece of a code line, like `"n, side = 6, 6e-6"`) resolved to line numbers in the Item's starting code. A vitest test checks that every anchor matches exactly one line of the Item's `.py` file. When the visitor has changed the code and an anchor matches nothing, the step shows without a highlight. The strip has Back, Next and "step N of M", like the Tutor strip, and its own polite live region.

Each Example's Guide has: what this is, the code parts with their words, Run, **what the output means** (the Guide_Claims), and **Try this**. The Guide_Claims are mirrored in `engine/tests/test_code_examples.py`, which runs each Example natively and checks them: "Six atoms in a ring": every frequency between 0.3 and 0.7, and 0 shots with two neighbours both lit (the step adds "in our test of 20,000 shots it never happened"; the claim test stays at 0); "Move two atoms apart": both lit in under 5 % of the shots at 6 µm and over 95 % at 7 µm; "Your own graph": every plan picks 3 points (the largest set of the 6-point ring). Atom numbers stay 0-based everywhere in the Code_Area; the first step of an Example's Guide that shows atom numbers says once: "Python counts from 0, so the first atom is atom 0." A test checks that this sentence is in the first such step of each Example and nowhere else. Atom numbers stay 0-based everywhere in the Code_Area; the first step of an Example's Guide that shows atom numbers says once: "Python counts from 0, so the first atom is atom 0." A test checks that this sentence is in the first such step of each Example and nowhere else. A test also checks that each Claim's numbers in `guides.ts` match the ones in the pytest file.

`words.ts` holds the Words_List: atom, lighting up (the Rydberg state), the blockade (both numbers, Requirement 6.5), a shot, the laser strength (Rabi frequency), the detuning, the pulse, the AHS program, and "Python stays on" (modules stay between Runs; Stop or the pill starts Python fresh). A Guide step that uses a word for the first time in the visit shows its definition inline; "Words" opens the list as a `<details>` panel.

The first visit opens "Six atoms in a ring" at step 1: "This is the code area. Here you program the atoms yourself, in Python, and the simulation runs in your browser. Press Run first. Then change one number and run again."

### Errors

`errors.explain(exc, code)` turns an exception into `{sentence, line, original}`: the line is the last traceback frame in `<your code>` (or the SyntaxError's line), the original is the traceback's last line. Sentences, for example: NameError "Python doesn't know the name `atom`. Check the spelling on line 12."; SyntaxError "Python can't read line 7. Look for a missing bracket, comma or colon."; IndentationError "The spaces at the start of line 9 don't match the lines around it."; TypeError, ValueError, AttributeError, IndexError, KeyError, ZeroDivisionError and ImportError each have one; any other error "Something went wrong on line N." Two have their own sentence (added after the QA report): `input()` (an EOFError, or the OSError [Errno 29] the browser gives, on a line of the visitor's code that calls `input(`) and "can't start new thread" (9.6); the original line stays under both. A Run's stdout is wrapped for the Run (`_LineTail`): if the last text written did not end a line, a newline is written when the Run ends, so the browser's whole-line stdout does not keep the rest for the next Run (9.7). A LimitError keeps its own sentence and shows no original line (it would repeat the sentence): the Output_Panel shows the sentence and the line only. An empty Run gets "Your code ran but printed nothing. Add print(...) to see values."

### The power screen and the boot terminal

`power.ts` draws the Power_Screen (Requirement 10.1): a round `<button>` "Start Python" with a power symbol (inline SVG, `currentColor`), the light, "PYTHON · OFF" and the two lines. Pressing it (click, Enter or Space) starts the Code_Worker at once and plays the press (part 1) and the monitor line (part 2); the worker's stages run meanwhile, so the animation never adds time.

The Boot_Terminal shows the header and one line per Boot_Stage, built only from `stage_start` and `stage_done` messages:

```
ATOMMAP · CODE AREA · STARTING PYTHON
> python ........................ ⠋ 3.1 s     (while it runs)
> python 3.12.7 (pyodide 0.27.7) ........ ok 5.2 s
> amazon braket sdk 1.127.8 ............. ok 2.3 s
> local ahs simulator ................... ok 0.6 s
> warm-up: 2 atoms, 10 shots ............ ok 0.4 s
> limits: 10 atoms, 1,000 shots, 1,000 steps, 4 µs per simulation
> runs on this device only. this is a simulation.
```

(The versions and times above are examples; they come from the messages.) A line's name types in (about 25 ms a character) when its `stage_start` arrives; the spinner and the counting time run until its `stage_done`, which writes the measured `ms`. A pure function `bootLines(messages, now)` builds the lines; a vitest checks that it shows nothing without a message and that every time shown is a measured `ms` (or, for a running stage, `now` minus its start). On ready, after 0.8 s, the terminal fades out and the Code_Area fades in (0.4 s); the boot lines stay at the top of the Output_Panel as a small log. A click or a key skips to the Code_Area at once. Later visits (the Code_Store's visit flag) show the names without typing. Reduced motion: no press animation, monitor line, typing or scan line. A polite live region reads each finished line once.

The top bar's pill "PYTHON · ON" (named "Turn Python off") terminates the Code_Worker and shows the Power_Screen again with "Python is off. Press the button to start it again." (the TV-off squeeze comes in part 2).

### While it runs

The Run button becomes "Stop" and the status reads "Running, 9 s." with the real elapsed time (a 1 s timer from the moment the run message was sent). While Python starts: "Python is starting (about 10 to 20 s on our test laptop)." No progress bar, no percent.

While Python restarts after Stop, Run stays enabled. A Run pressed before `ready` is kept with the code as it was at that moment, the status says "Python is still starting. Your run starts by itself when it is ready.", and the page sends it on `ready`. Stop cancels a waiting Run. A vitest test covers: press during start, it starts once on ready; Stop cancels it.

### The Code_Store

`localStorage` key `atommap.code.v1`: `{v: 1, code: {itemId: text}, solved: [challengeId], step: {itemId: n}, visited: true, last: itemId}`. Every access in a try/catch with a shape check; without storage the Code_Area works and forgets on reload. The code is saved 500 ms after the last key.

## Data Models

- `Item = { id, kind: "example" | "challenge", title, file, guide: Step[] }`, with the starting code in `items/<file>.py`.
- `Step = { text, lines: string[], claim?: string }`.
- `Challenge (json) = { id, title, goal, solved_when, hints: [string, string], n, points: [[x, y]], edges: [[i, j]], r, exact_max }`.
- `CheckResult = { valid, problem, size, exactMax, sets, counts: {simulations, shots}, solved, line }`.

## Correctness Properties

### Property 1: The Check is exact
*For any* graph of up to 12 points and any list of picks, `check` calls a set valid exactly when it has no repeated point, no unknown point and no edge inside it, and `exact_max` equals a second brute force that builds every independent set by adding points one at a time.

### Property 2: Solved means all three
*For any* Challenge, picks and Run_Counts, `solved` is true exactly when the set is valid, its size is the Exact_Max and at least one Simulation was counted.

### Property 3: The Limit_Wrapper refuses before running and counts what ran
*For any* AHS program with 1 to 14 atoms, any shots, steps and pulse length, the wrapper raises a LimitError without calling the simulator when a Limit is passed, and otherwise calls it once and adds exactly 1 Simulation and its shots to the Run_Counts.

### Property 4: The Examples run and the Guide tells the truth
Each Example runs natively and every Guide_Claim holds on that run; each Reference_Solution submits a set that the Check calls solved.

### Property 5: The Guide points at real lines
Every anchor of every Guide step matches exactly one line of its Item's starting code.

### Property 6: The Boot_Terminal shows only what happened
For any sequence of Boot_Stage messages, `bootLines` shows a line only for a stage with a `stage_start`, marks it ok only after its `stage_done`, and shows that message's `ms`.

### Property 7: The colouring loses nothing

*For any* text, `tokenize` returns one list of tokens per line of `text.split("\n")`, and the token texts of each list joined give back that line exactly. No token is empty.

**Validates: Requirements 4.6**
## Error Handling

| Case | Behaviour |
|---|---|
| A Python error in the code | The plain sentence with its line, the original under it (9.1); for a LimitError the sentence and the line only (9.3) |
| A program over a Limit, or `run_batch` | Refused before it runs, with what to change (3.2, 3.3) |
| More than 2,000 printed lines | The first 2,000 and "Output cut after 2,000 lines." (3.4) |
| A printed line over 20,000 characters | Its first 20,000 characters and "Line cut after 20,000 characters." once (3.5a) |
| Two atoms closer than 4 µm | A plain note once per Run, the simulation runs, no raw Braket warning (3.5b) |
| A Run ends in the middle of a line | The line is ended, nothing is left for the next Run (9.7) |
| A Run that takes long | The real elapsed time; Stop terminates the worker and starts a new one (2.5, 2.8) |
| The Code_Worker cannot start | A plain message and "Try again" (9.5) |
| localStorage missing, full or blocked | The Code_Area works, the code is forgotten on reload (4.4) |
| `submit` on an Example | "Open a challenge to submit an answer." (5.4) |

## Testing Strategy

- **pytest** (`engine/tests/test_code_*.py`): every Example runs and its Guide_Claims hold (real simulator, marked slow like the other real-simulator tests, run at every checkpoint with `-m slow -k code`); the Limit_Wrapper refuses, refuses `run_batch` and counts (Property 3, with a fake simulator, fast); the error explainer on each error type (fast); a fresh namespace per Run (fast). Part 2: the Check (Properties 1 and 2), the Challenge layouts and Reference_Solutions.
- **vitest**: the limit and error messages, the Code_Store (storage that throws, is missing, holds wrong data), Property 5, Property 6, the Claims in `guides.ts` against the pytest file, and the word tests over every Guide step, the Words_List and the messages.
- **smoke** (part 2, in the default build; with `VITE_CODE_AREA=0` it says it skipped this part): `#/code`, press the power button, wait for ready, run "Six atoms in a ring", check the two printed lines, the Atom_Picture with 6 atoms, no page error, no request to another host. 
- **layout check** (part 2): the Power_Screen, the Boot_Terminal, idle, after a Run, the Words_List open, a Check_Line, at 1366 x 768 and 375 px.
- **record-results --check** by the owner after the boot is shared between the workers (task 1.1).
