# Requirements Document

## Introduction

The code spec adds a Code_Area: a scene where a visitor writes and runs their own Python with the Amazon Braket SDK, simulates atoms in the browser and checks their answers to small challenges. It is the next step after the example maps, Your_Map and the Lab: the visitor stops pressing Run on our maps and starts programming the atoms themselves.

The hard deadline is the night of November 30, 2026: built, tested and checked by the owner in the browser. If it is not green by then, the Code_Area stays off in the deployed site (Requirement 1.6). Part 1 (the Code_Worker, the Limits, the power screen and the boot terminal, the editor, the Examples, the Guide and the errors) is built first, part 2 (the Atom_Picture, the Challenges and their Check, the monitor animations and the end-to-end tests) after it.

The Engine, the map Worker, the Lab and the steering rules are defined in the engine, ui, tutor and experience specs. This spec adds to them and does not change any of their results. All rules of `.kiro/steering/honesty.md` apply, and the look follows the "Code area" section of `.kiro/steering/design.md`.

Out of scope: real hardware, accounts, a server, sharing code with other people, loading code from a link, an editor library, other languages than Python.

## Glossary

- **Code_Area**: The scene at `#/code` and `#/code/<id>`: the Power_Screen, then the Boot_Terminal, then the Item list, the Editor and the Output_Panel.
- **Power_Screen**: The first view of the Code_Area: a power button that starts Python. Nothing runs before it is pressed.
- **Boot_Terminal**: The terminal view while the Code_Worker starts, one line per real Boot_Stage.
- **Boot_Stage**: One real step of the Code_Worker's start: `python`, `braket`, `ahs`, `warmup`. Each ends with a message that carries its measured time.
- **Item**: One Example or one Challenge of the Code_Area. Each has an id, a title, a starting code and a Guide.
- **Example**: An Item that shows one idea and has no check: "Six atoms in a ring", "Move two atoms apart", "Your own graph".
- **Challenge**: An Item with a graph and a goal: find a largest set of points with no two joined, using a simulation. There are three.
- **Code_Worker**: A web worker that runs the visitor's code. It is a different worker from the map Worker, which runs the Engine for the maps.
- **Run**: One press of Run: the Editor's code, executed once in a fresh namespace of the Code_Worker.
- **Simulation**: One call of `LocalSimulator("braket_ahs").run(...)` during a Run.
- **Limits**: The most atoms, shots, steps and pulse length per Simulation, measured in the browser (design, Limits), and the most printed lines per Run.
- **Limit_Wrapper**: The wrapper around `LocalSimulator.run` (and `run_batch`) in the Code_Worker that refuses a program over the Limits before it runs and counts the Simulations and shots of the Run.
- **Run_Counts**: The number of Simulations and the total number of shots of one Run, counted by the Limit_Wrapper.
- **Real_Cut**: The distance under which two atoms almost never both light up at the end of the examples' pulse: where the push between two atoms equals the detuning at the end, `(C6 / (5 omega))^(1/6)`, about 6.4 µm.
- **Blockade_Radius**: `(C6 / omega)^(1/6)`, about 8.37 µm for the laser strength of the examples: the textbook radius, where the push equals the laser strength. The Engine passes it to the simulator for the maps (`blockade_radius=`); visitors' code does not, so it gets the Real_Cut.
- **Editor**: The plain text area with line numbers where the code is written.
- **Output_Panel**: The right column: the boot log, the Atom_Picture, the printed output and the Check_Line.
- **Atom_Picture**: The drawing made by `show_atoms`: the atoms of a program, in µm, with their glow and, when asked, lines between atoms closer than a given distance.
- **Guide**: The step-by-step explanation of one Item in a strip like the Tutor's: back, next, "step 2 of 6", each step with the code lines it talks about.
- **Guide_Claim**: A sentence of a Guide that says what a Run shows ("six numbers near 0.5"). Each one is checked on a native run in pytest.
- **Words_List**: The list of short definitions of the physics words, which can be opened at any time.
- **Check**: What `submit(picks)` does: the three checks of Requirement 7 and the Check_Line.
- **Check_Line**: The plain sentence that reports the Check.
- **Exact_Max**: The size of a maximum independent set of a Challenge's graph, found by trying every subset of points.
- **Reference_Solution**: For each Challenge, a program that solves it; run natively in pytest.
- **Code_Store**: The visitor's code per Item, the Guide step, the solved Challenges and the visit flag, kept in this browser's localStorage.
- **Engine**, **Worker**, **Lab**, **Tutor**, **Your_Map**, **Point**: As defined in the engine, ui, tutor and experience specs.

## Requirements

### Requirement 1: The scene, its routes and the build switch

**User Story:** As a visitor who has tried the maps and the lab, I want a place to program the atoms myself, so that I can try my own ideas.

#### Acceptance Criteria

1. THE app SHALL have the route `#/code` (the Code_Area with the last Item opened in this browser, or "Six atoms in a ring" on the first visit) and `#/code/<id>` (the Code_Area with that Item). An unknown id SHALL open `#/code` and replace the address.
2. THE Lab's "For developers" box SHALL link to the Code_Area with "Write your own code". The first page links to it later (a later spec); the route SHALL work without that link.
3. AT 1366 x 768 THE Code_Area SHALL have three columns: the Item list on the left, the Editor in the middle, the Output_Panel on the right, with no vertical page scroll. AT 375 px it SHALL be one column with no horizontal scroll and every control reachable.
4. THE Code_Area SHALL be darker like the Lab and SHALL use JetBrains Mono (experience spec, Requirement 36) for code and readouts, with the system monospace stack behind it.
5. THE Code_Area SHALL be on unless the build-time setting `VITE_CODE_AREA=0` is set, so the tests that need it off can still turn it off. In a default build (the one CI deploys, the smoke test and the layout check) `#/code` opens the Code_Area and the Lab shows the link "Write your own code". With `VITE_CODE_AREA=0`, `#/code` opens the Choose_Scene and no link is shown. Nothing at runtime SHALL change it.

### Requirement 2: The Code_Worker and memory

**User Story:** As the owner, I want visitors' code to run apart from the maps and without crashing a phone, so that it can never change a map result or take the tab down.

#### Acceptance Criteria

1. THE Code_Worker SHALL be a separate web worker from the map Worker, loading the same self-hosted Pyodide 0.27.7 and the same pinned wheels from the site. It SHALL make no request to another host.
2. THE Code_Worker SHALL start only when the visitor presses the power button (Requirement 10), never just from opening the route.
3. ENTERING the Code_Area SHALL terminate the map Worker; the map scenes SHALL start it again when they are shown. Leaving the Code_Area SHALL terminate the Code_Worker. Two Pyodides SHALL never run at the same time.
4. EACH Run SHALL execute the code in a fresh namespace: no name defined by an earlier Run SHALL exist in the next one. Imported modules stay between Runs; THE Words_List SHALL say that a change to a module lasts until Python is stopped, and that stopping starts Python fresh.
5. WHEN the visitor presses Stop, THE app SHALL terminate the Code_Worker and start a new one.
6. THE code of a Run SHALL be only the text in the Editor, which the visitor typed or got from the Item list. THE app SHALL NEVER load or run code from a link, the address, the hash or another site.
7. THE Code_Worker SHALL pass the printed lines, the Atom_Picture and the Check to the page as messages only; THE page SHALL show every text with `textContent`.
8. WHILE a Run goes on, THE Code_Area SHALL show the real elapsed time ("Running, 9 s. Stop"), and WHILE Python starts, "Python is starting (about 10 to 20 s on our test laptop)". There SHALL be no made-up progress bar.
9. WHILE Python restarts after Stop, THE Run button SHALL stay enabled. WHEN the visitor presses Run before Python is ready, THE Code_Area SHALL keep the code as it is at that moment, say "Python is still starting. Your run starts by itself when it is ready.", and start the Run by itself on `ready`. Stop SHALL cancel the waiting Run and start Python fresh again. A waiting Run SHALL never start twice.

### Requirement 3: Limits

**User Story:** As a visitor, I want a program that is too big to be refused with a clear message, so that my browser does not freeze for minutes.

#### Acceptance Criteria

1. THE Limits SHALL be the values measured in the design (Limits): at most 10 atoms, 1,000 shots, 1,000 steps and a 4 µs pulse per Simulation, and at most 2,000 printed lines per Run.
2. THE Limit_Wrapper SHALL refuse a Simulation over a Limit before it runs, with a plain sentence that says what to change, for example "This program has 14 atoms. The browser can simulate up to 10. Remove 4 atoms." or "This pulse is 20 µs long. The browser can simulate up to 4 µs. Make t smaller."
3. `LocalSimulator.run_batch` SHALL be refused with "Use run(...) here, one program at a time."
4. WHEN a Run prints more than the line Limit, THE Output_Panel SHALL keep the first lines up to the Limit and add "Output cut after 2,000 lines."
5. THE Limit_Wrapper SHALL count the Simulations and the shots of the Run (Run_Counts) for the Check, also when the Simulation comes from `atommap.api.run`.
5a. (Added after the QA report.) WHEN one printed line is longer than 20,000 characters, THE Output_Panel SHALL keep its first 20,000 characters and add "Line cut after 20,000 characters." once for the Run. A normal print is never cut (the examples and challenges print lines of under 100 characters; a list of 2,000 whole numbers is about 10,000).
5b. (Added after the QA report.) WHEN a program puts two atoms closer than 4 µm, THE Limit_Wrapper SHALL print one note per Run in place of Braket's raw warning (which shows a path inside the Braket package): "Atoms closer than 4 µm: Braket's simulator checks for this, because real neutral-atom devices typically need at least 4 µm between atoms. The simulation still runs." (It says only what the repo backs: that Braket checks. "Real devices typically need 4 µm" is the wording we kept; no device spec is in the repo.) The simulation SHALL still run. The 4 µm is the number of `.kiro/steering/physics.md` ("Atoms are at least 4 µm apart"), of `layout.MIN_SPACING_UM` and of Braket's local simulator (`rydberg.constants.MIN_DISTANCE = 4e-6`).
6. THE Code_Area SHALL show the Limits in plain words, with the measured time "on our test laptop". Because the time depends on where the atoms are, not only on how many there are, the text SHALL say so and give the range measured on the Challenges as written, not only on a ring. THE card or Guide of "No safe first pick" SHALL say once that this Challenge takes longer, with its measured time on our test laptop.

### Requirement 4: The Editor

**User Story:** As a visitor, I want a simple editor, so that I can change the code without learning a tool first.

#### Acceptance Criteria

1. THE Editor SHALL be a plain text area with line numbers next to it, with no editor library.
2. Tab SHALL insert 4 spaces and Shift+Tab SHALL remove up to 4 at the start of the line. Escape followed by Tab SHALL move the focus out of the Editor, and the Editor SHALL say so in its accessible description.
3. Ctrl+Enter (Cmd+Enter on macOS) and the Run button SHALL start a Run. Stop SHALL stop it. "Reset to the example" SHALL put back the Item's starting code after a confirmation.
4. THE Code_Store SHALL keep the code of each Item in this browser, saved while typing; every access SHALL be in a try/catch, and THE Code_Area SHALL work without storage.
5. THE Editor SHALL show the code lines of the current Guide step (Requirement 6) with a highlight that is not colour alone (a bar in the line-number column too).
6. THE Editor SHALL colour the code by kind (comment, string, number, keyword, call, class, operator), with the colours of the site, still without an editor library. THE colours SHALL come from one pure tokenizer that never throws, loses or adds a character, whatever the text (an unclosed string or bracket included). EVERY colour SHALL have a contrast of at least 4.5:1 on the Editor's ground and on a highlighted line. The highlight of the current Guide step SHALL stay under the colours, and selected text SHALL stay visible.
7. THE textarea SHALL stay the one real control: what it reads, selects, copies and undoes is unchanged, and its keys, its label and its description do not change. WHEN forced colours are active THE Editor SHALL show the textarea's own text in the system text colour, with no colouring layer behind it.

### Requirement 5: The two helpers

**User Story:** As a visitor, I want to see my atoms and check my answer with one line of code, so that I can focus on the idea.

#### Acceptance Criteria

1. EVERY Run SHALL have the names `show_atoms`, `submit` and `challenge` defined before the code starts.
2. `show_atoms(atoms, freq=None, blockade=None)` SHALL draw the atoms of an `AtomArrangement` or of a list of (x, y) positions in metres in the Output_Panel, in µm, with the glow of atom k equal to `freq[k]` (0 to 1) like the Lab. WHEN `blockade` (metres) is given, it SHALL draw a line between every two atoms closer than that, labelled like "lines: closer than 6.4 µm". It SHALL draw no blockade circles. A bad argument SHALL give a plain error.
3. `challenge` SHALL be the open Challenge's data: its points (x, y in metres), its edges, its r and its id; it SHALL be `None` on an Example.
4. `submit(picks)` SHALL run the Check of Requirement 7 on a list of point numbers of the open Challenge, show the Check_Line and return True when solved. On an Example it SHALL say "Open a challenge to submit an answer."

### Requirement 6: The Guide and the words

**User Story:** As someone who has never seen Python or atoms, I want each part explained in plain words, step by step, so that I know what everything is and whether it worked.

#### Acceptance Criteria

1. EVERY Item SHALL have a Guide of 3 to 8 steps in a strip like the Tutor's, with "Back", "Next" and "step N of M". Each step SHALL name the code lines it talks about, and the Editor SHALL highlight them.
2. THE first visit SHALL open "Six atoms in a ring" at step 1, which SHALL say what this place is, and ask to press Run first, then change one number and run again.
3. EVERY Example's Guide SHALL have, right after the step that asks to run, a step that says what the output means, with Guide_Claims about the numbers ("six numbers near 0.5, and 0 shots where two neighbours both lit up; in our test of 20,000 shots it never happened"). EVERY Guide_Claim SHALL be checked on a native run in pytest.
4. EVERY Example's Guide SHALL end with a "Try this" step: change one thing, guess what happens, run. "Move two atoms apart" SHALL have the step: change the end detuning from `5 * omega` to `2 * omega`, run again, and the cut moves out to about 7.5 µm.
5. EVERY physics word SHALL be explained in plain words the first time a Guide uses it: atom, lighting up (the Rydberg state), the blockade, a shot, the laser strength (Rabi frequency), the detuning, the pulse. THE same short definitions SHALL be in the Words_List, which can be opened at any time. "Blockade" SHALL explain both numbers: the Blockade_Radius 8.4 µm, which the maps' Engine gives the simulator directly, and the Real_Cut, about 6.4 µm for our pulse, which visitors' code gets.
6. EVERY Challenge card SHALL show the goal in one sentence, what counts as solved, and two hints, shown one at a time on request.
7. THE Guide and every text of the Code_Area SHALL follow the word rules of the app: plain English, "simulation" and never "quantum computer", no speed claims, no "AI", no winner words.
8. ATOM numbers in the Code_Area (the Atom_Picture, the Guide, the printed lists) SHALL stay 0-based, as Python indexes. THE first Guide step of each Example that shows atom numbers SHALL say once that Python counts from 0.

### Requirement 7: The Check

**User Story:** As a visitor, I want an honest check of my answer, so that "solved" means solved.

#### Acceptance Criteria

1. THE Check SHALL test that the picks are valid: every pick is a point of the Challenge, no point is picked twice, and no two picks are joined by an edge. An invalid set SHALL be named with its first problem.
2. THE Check SHALL compare the size of a valid set with the Exact_Max of the Challenge, found by trying every subset (at most 16 points).
3. THE Check SHALL report the Run_Counts of the Run. A Challenge SHALL count as solved only when the set is valid, its size equals the Exact_Max, and at least one Simulation ran in the same Run.
4. THE Check_Line SHALL say all three plainly, for example: "Your set: 3 atoms, no two neighbours. The most possible on this graph of 7 points is 3, checked by trying all 128 sets. Atoms used: 1 simulation, 100 shots. Solved." THE Check SHALL say that it checks that a simulation ran, not that the set came from its shots.
5. THE Code_Store SHALL keep the solved Challenges in this browser (shown later on the first page).
6. EVERY Challenge SHALL have a Reference_Solution that pytest runs natively and that the Check counts as solved.

### Requirement 8: The examples and the challenges

**User Story:** As a visitor, I want a few small programs that work, then three problems to solve, so that I learn by changing working code.

#### Acceptance Criteria

1. THE Examples SHALL be, in this order: "Six atoms in a ring" (the owner's program, 6 µm apart, ending with `show_atoms(atoms, freq, blockade)`; its first comment: "With this pulse, two atoms closer than about 6.4 µm almost never both light up at the end: the Rydberg blockade."); "Move two atoms apart" (two atoms from 4 to 12 µm in steps, printing how often both lit up at each distance; the switch shows between 6 and 7 µm); "Your own graph" (`atommap.api.run` on 5 or 6 points, printing each plan's picks and quantum share).
2. THE Challenges SHALL be "Ring of seven" (a ring of 7 points, Exact_Max 3), "The tangled eight" (8 fixed points with their lines, in metres with r) and "No safe first pick" (10 points on which the Engine's rule has no safe pick: no point whose neighbours are all joined), each within the Limits.
3. EVERY Challenge's points SHALL be placed so that a plain scale from metres to µm gives every edge at most 5.5 µm, every non-edge at least 8 µm and every pair at least 4 µm (design, Challenge data). pytest SHALL run each Challenge's atoms natively with the examples' pulse and 1,000 shots and check that two neighbours both light up in under 2 % of the shots and that the Reference_Solution still solves it.
4. EVERY Example SHALL run as written, natively in pytest and in the browser in the smoke test.

### Requirement 9: Errors in plain words

**User Story:** As a beginner, I want an error to tell me what to do, so that I am not stuck on a traceback.

#### Acceptance Criteria

1. A Python error SHALL be shown as one plain sentence with its line number in the Editor's code, for example "Python doesn't know the name `atom`. Check the spelling on line 12.", with the original last line of the traceback in small text under it.
2. THE plain sentence SHALL cover at least NameError, SyntaxError, IndentationError, TypeError, ValueError, AttributeError, IndexError, KeyError, ZeroDivisionError and ImportError, and a general sentence for any other error.
3. A Limit error SHALL say what to change (Requirement 3.2). For a LimitError THE Output_Panel SHALL show the sentence and the line number only, and SHALL NOT show the original line, because it repeats the sentence.
4. WHEN a Run prints nothing, shows no Atom_Picture and submits nothing, THE Output_Panel SHALL say "Your code ran but printed nothing. Add print(...) to see values."
5. AN error in the Code_Worker itself (it could not start) SHALL say so in plain words and offer "Try again".
6. (Added after the QA report.) `input()` SHALL give "This browser Python can't ask for typed input. Put the value in the code instead, like name = "Ada"." and starting a thread SHALL give "This browser Python runs on one thread, so it can't start a new one." The original last line of the traceback stays under the sentence (9.1).
7. (Added after the QA report.) A Run that ends in the middle of a line (the prompt of a failed `input()`, or `print(..., end="")`) SHALL NOT leave that text for the next Run: the line is ended when the Run ends, and the next Run prints only its own output.

### Requirement 10: The power screen and the boot terminal

**User Story:** As a visitor, I want to switch Python on myself and watch what really loads, so that it feels like a lab and stays honest.

#### Acceptance Criteria

1. `#/code` and `#/code/<id>` SHALL first show the Power_Screen: the Lab's background with its grid, a round power button in the middle (a real `<button>` named "Start Python", Enter and Space work, with a visible focus), under it a small light that is off and "PYTHON · OFF", then "Press to start Python in this browser." and, small, "Nothing runs until you press it. This is a simulation."
2. THE Code_Worker SHALL start only when the button is pressed.
3. ON press THE button SHALL sink slightly (scale about 0.94), its symbol and the light SHALL turn teal with a soft glow, and a teal ring SHALL fill around it (about 0.55 s). Then the screen SHALL come on like an old monitor: a thin teal line grows across the middle (about 0.25 s) and opens into the full terminal (about 0.3 s). No white flash.
4. THE Boot_Terminal SHALL show the header "ATOMMAP · CODE AREA · STARTING PYTHON", then one line per Boot_Stage (Python with the Python and Pyodide versions, the Braket SDK with its version, the local AHS simulator, the 2-atom warm-up). Each line SHALL type while its stage is already running (typing never adds time), followed by a dotted leader, a small character spinner and the real elapsed time counting up; WHEN the stage's message arrives the line SHALL end with "ok" and the measured time of that stage. Then the Limits line and, in amber, "Runs on this device only. This is a simulation." A thin scan line SHALL pass while it types; the cursor SHALL blink once a second; nothing SHALL flash.
5. EVERY line and time of the Boot_Terminal SHALL come from a real Boot_Stage message: no made-up steps, no "connecting to a quantum computer".
6. WHEN the Code_Worker is ready, after a short pause (about 0.8 s) the terminal SHALL fade out and the Code_Area fade in (about 0.4 s). The boot lines SHALL stay at the top of the Output_Panel as a small log with their real times.
7. A click or a key SHALL skip to the Code_Area at once; Python keeps loading and Run says it is waiting.
8. THE Code_Area's top bar SHALL have a "PYTHON · ON" pill with a small power symbol and the teal light, named "Turn Python off" for screen readers. Pressing it SHALL terminate the Code_Worker, switch the screen off like an old TV (it squeezes to a horizontal line in about 0.2 s, then to a dot in about 0.2 s), and fade the Power_Screen back in with "Python is off. Press the button to start it again." Leaving `#/code` SHALL do the same without the animation.
9. ON later visits THE Power_Screen SHALL still come first; THE lines SHALL appear without typing, each when its stage finishes.
10. WHERE `prefers-reduced-motion: reduce` is set, there SHALL be no press animation, no monitor line, no typing and no scan line: the lines appear as the stages finish, then the Code_Area.
11. A polite live region SHALL read each finished line once, not every typed character.

### Requirement 11: Tests

**User Story:** As the owner, I want everything in the Code_Area tested before it is shown, so that the examples run, the guide tells the truth, the challenges can be solved and the check is right.

#### Acceptance Criteria

1. pytest SHALL run every Example and every Reference_Solution natively, with the helpers defined as in the Code_Worker, and check every Guide_Claim on those runs.
2. pytest SHALL test the Check with property tests (valid sets, the Exact_Max against a second brute force, the solved rule), the Limit_Wrapper (refusals, `run_batch`, Run_Counts), the error explainer and the Challenge layouts (Requirement 8.3).
3. vitest SHALL test the limit and error messages, the Code_Store with a storage that throws or is missing, that every Guide step's lines point at real lines of its Item's code, and that the Boot_Terminal's lines and times come only from real Boot_Stage messages.
4. THE smoke test SHALL open `#/code` in a build with the Code_Area on, press the power button, run "Six atoms in a ring" and check both printed lines, the Atom_Picture and that no request went to another host.
5. THE layout check SHALL cover `#/code` at 1366 x 768 and at 375 px: the Power_Screen, the Boot_Terminal, idle, after a Run, with the Words_List open and with a Check_Line.
6. THE word tests SHALL cover every text of the Code_Area, including the Guides and the Words_List.
