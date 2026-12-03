# Hooks Not Firing Fix Bugfix Design

## Overview

Three hooks live in `.kiro/hooks/`. Only `run-fast-tests.json` (engine) has ever logged an IDE-fired run (62 lines, last on 1 Dec 2026). `run-tutor-tests.json` and `run-web-tests.json` never logged one. The two lines with `file=unknown` (tutor 2026-12-03T23:26:48, web 2026-12-03T23:27:04) came from hand runs of `scripts/hook_tests.py`. They are not hook fires. They do not count as proof and do not count in the README.

Approach, smallest change first:

1. Web hook: replace the invalid trigger `PostTaskExecution` with `PostTaskExec`. One field, one file.
2. Tutor hook: the cause is unknown. Find it by live checks (below) before changing anything. Change only what the evidence points to.
3. Engine hook: investigate only. `run-fast-tests.json` stays byte-for-byte unchanged.
4. Prove each fix with one real trigger. Update the README hooks line with real counts. No commit.

## Glossary

- **Bug_Condition (C)**: A hook should fire for an event and no log line from the IDE appears.
- **Property (P)**: After the event, exactly one new line for that hook appears in `hook-runs.log`, written by `scripts/hook_tests.py` run by the IDE (its `file=` is the saved path, not `unknown`, for file hooks).
- **Preservation**: The engine hook file, `scripts/hook_tests.py`, the 62 engine log lines and all app code stay unchanged.
- **IDE-fired line**: A log line written because the IDE ran the hook command. For PostFileSave hooks it carries the real path in `file=`.
- **Hand line**: A log line from running the script in a terminal. The two `file=unknown` lines are hand lines.
- **PostFileSave / PostTaskExec**: v1 trigger names. `PostTaskExecution` is not a v1 name.

## Bug Details

### Bug Condition

The bug shows when a spec task finishes, or when a file under `web/src/tutor` is saved. The hook declaration is either using an invalid trigger name (web), or has a cause not yet known (tutor), such as a matcher that does not match the path the IDE passes, hooks not reloaded, or an event type that agent edits do not produce.

**Formal Specification:**
```
FUNCTION isBugCondition(event)
  INPUT: event of type { kind, path? }
  OUTPUT: boolean

  RETURN (event.kind = "spec task finished"
          AND hookFileExists("run-web-tests.json")
          AND NOT ideFiredLogLineAppended("atommap-web-tests"))
      OR (event.kind = "file saved"
          AND event.path MATCHES tutorMatcher
          AND NOT ideFiredLogLineAppended("atommap-tutor-tests"))
END FUNCTION
```

The engine hook is not in C yet. Whether agent edits of engine files belong in C is open (check L2 below).

### Examples

- A spec task (E59 and later) finishes. Expected: one `atommap-web-tests` line. Actual: none.
- `web/src/tutor/<file>.ts` is edited and saved (E58 and later). Expected: one `atommap-tutor-tests` line with that path. Actual: none.
- Commit b1085d4 edited `engine/src/atommap/code/errors.py`, `limits.py`, `__init__.py`. Expected if agent edits fire: three lines. Actual: none.
- `python scripts\hook_tests.py tutor` by hand: logs a `file=unknown` line. Expected and correct, and not a hook fire.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- `run-fast-tests.json` is byte-for-byte unchanged (record its SHA-256 before and after).
- `scripts/hook_tests.py` is unchanged unless a live check proves it is the cause (the hand runs say it is not).
- The 62 engine log lines stay intact. Nothing is rewritten, deleted or added by hand.
- `git diff` for `web/src/tutor` is empty after the proof save. The proof spec task changes no app code.
- No engine, web, worker or fixture change. No commit.

**Scope:**
Everything except the `trigger` field of `run-web-tests.json`, a tutor hook change that the evidence demands, the proof task line in this spec's `tasks.md`, and the README hooks line.

The expected correct behavior is in Correctness Properties (Property 1).

## Hypothesized Root Cause

1. **Invalid trigger name (web, high confidence)**: `PostTaskExecution` is not in the v1 list, which has `PostTaskExec`. The hook is never matched to any event. This also explains why it never fired while the hand run works.

2. **Tutor matcher does not match the path (tutor, open)**: the pattern is `^.*web[/\\]src[/\\]tutor[/\\].*$`. It looks right for both `web/src/tutor/x.ts` and `...\web\src\tutor\x.ts`. If the IDE passes a path in another form (for example a URI such as `file:///c%3A/...`, where the separators are forward slashes and still match, or a path with another root), the regex should still match. So this is less likely, but it must be checked against the real path, not assumed.

3. **Event source (tutor and engine, open)**: the engine hook fired for a period (26 Nov to 1 Dec) and then stopped, including for the agent edits in commit b1085d4. The tutor edits in E58 and later were probably agent edits too. If agent edits do not produce PostFileSave in the current IDE or session, both are explained and the tutor hook may not be broken at all.

4. **Hooks loaded once per session (open)**: hook files may be read at session start. The tutor and web hook files may have been created or edited after the session started, or the IDE may need a reload. The engine hook, created first, fired early on.

5. **File type or folder filter (open)**: `.ts` files may not produce the event while `.py` files do. A save of a different file type under `web/src/tutor` (if any exists) would separate this from cause 2.

## Correctness Properties

Property 1: Bug Condition - Hook fires for its event

_For any_ event where the bug condition holds (a spec task finishes with the web hook declared, or a file under `web/src/tutor` is saved), the fixed hook files SHALL cause the IDE to run `scripts/hook_tests.py` and append exactly one line to `.kiro/hooks/hook-runs.log` for that hook (`atommap-web-tests` or `atommap-tutor-tests`), with the real saved path in `file=` for the tutor hook.

**Validates: Requirements 2.1, 2.2, 2.5**

Property 2: Preservation - Everything else unchanged

_For any_ input where the bug condition does NOT hold (engine saves, hand runs of `scripts/hook_tests.py`, existing log lines, app code), the fixed code SHALL behave as before: `run-fast-tests.json` is unchanged, the script still runs the suite, prints one summary line, logs one line and exits with the test exit code, the 62 engine lines are intact, and `git diff` shows no change outside the hook files, this spec, and the README hooks line.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**

## Fix Implementation

### Changes Required

**File**: `.kiro/hooks/run-web-tests.json`

**Specific Changes**:
1. Change `"trigger": "PostTaskExecution"` to `"trigger": "PostTaskExec"`. Nothing else in the file.

**File**: `.kiro/hooks/run-tutor-tests.json`

**Specific Changes**:
1. None until live checks L1 and L3 give a cause. Then only the change that fixes that cause. Candidates: a matcher that matches the observed path form; a reload step (no file change); or, if the evidence shows agent edits never fire PostFileSave, no file change and a report to the user (the hook works for editor saves).

**File**: `.kiro/hooks/run-fast-tests.json`

**Specific Changes**:
1. None. Compare SHA-256 before and after the whole work.

**File**: `README.md` ("Built with Kiro" hooks line)

**Specific Changes**:
1. At the end, read `hook-runs.log` and count per hook, telling hand lines (`file=unknown`) from IDE-fired lines. Write those counts. Today: engine 62 (47 PASS, 15 FAIL), tutor 0 IDE-fired, web 0 IDE-fired, plus 2 hand lines. Replace the tutor and web numbers with what the proofs give. No invented number.

**File**: `.kiro/specs/hooks-not-firing-fix/tasks.md`

**Specific Changes**:
1. Include one one-line no-op task for the web proof (for example "Record that the web hook proof task ran"). It edits no file outside the spec.

### Live Checks

Order matters. Take a baseline first: line count of `hook-runs.log`, SHA-256 of the three hook files, and `git status`. After every check, re-read the log and report what appeared. Allow a short wait (the hook timeout is 180 s for tutor) before saying nothing fired.

- **L1 (tutor, matcher vs real path)**: Check the hook loads (Kiro hooks panel or the hooks list shows "Run tutor tests on save" as enabled). Test the matcher offline against both path forms with a small throwaway `python -c` call (no file written): `web/src/tutor/x.ts`, `c:\Users\User\Documents\AtomMap\web\src\tutor\x.ts`, and a `file:///c%3A/.../web/src/tutor/x.ts` form. If any real form fails to match, cause 2 is confirmed.
- **L2 (engine, do agent edits fire PostFileSave?)**: Make one agent edit that adds then removes a blank line in one engine `.py` file (for example `engine/src/atommap/__main__.py`, the last file seen in the log). Expect a new `atommap-engine-fast-tests` line with that path for each save that fires. Net `git diff` for that file must end empty. Outcomes:
  - Line appears: the engine hook still fires on agent edits. Cause 3 is refuted for the engine. The gap in b1085d4 needs another explanation to report (for example the hook was not loaded then).
  - No line appears: ask the user to make one editor save of the same file (a manual save, not by the agent) and check the log again. A line only after the editor save shows that agent edits do not count. Report this as a finding. The engine hook file is not changed either way.
- **L3 (tutor, same split)**: Make the proof edit under `web/src/tutor` (add then remove a blank line in one existing file, with two agent edits). If no line appears, ask the user for one editor save of the same file. Compare with L2:
  - Engine fires on agent edits and tutor does not: the cause is in the tutor hook (matcher, loading, file type). Use L1 and L4.
  - Neither fires on agent edits, both fire on editor saves: cause 3. Nothing is broken in the tutor hook. Report it; the proof is the editor save line.
  - Neither fires at all: the IDE is not firing PostFileSave. Apply stop rule 2.5.
- **L4 (tutor, file type)**: Only if L3 shows engine fires and tutor does not, and L1 matches. Repeat the proof on a different existing file type under `web/src/tutor`, if one exists, to separate cause 5 from cause 4. Reload the hooks (or the window) once and retry to test cause 4.

Stop rule (2.5): if after L1 to L4 and one reload a trigger still does not fire from inside the IDE, stop, report what was tried and the log state, and do not write or fake any line.

## Testing Strategy

### Validation Approach

First surface the bug on the unfixed files, then confirm each fix with one real trigger, then confirm preservation. The IDE trigger itself is the test; there is no unit harness for hook dispatch. Logic stays in `engine/` and `scripts/`, and neither changes.

### Exploratory Bug Condition Checking

**Goal**: Confirm or refute the root causes before editing.

**Test Plan**: Take the baseline. Run L1 and L2. Run L3 on the unfixed tutor file. Do not fix the web trigger name before the baseline is recorded.

**Test Cases**:
1. **Web trigger name**: compare `PostTaskExecution` against the documented v1 names (search the Kiro hooks docs once and cite the page). Expected: not a v1 name.
2. **Tutor matcher offline**: run the regex on the three path forms (L1). May show a mismatch.
3. **Engine agent-edit check**: L2. Shows whether agent edits fire PostFileSave.
4. **Tutor proof edit on unfixed hook**: L3. Fails (no line) on unfixed state, as the bug report says.

**Expected Counterexamples**:
- No new tutor line after a save under `web/src/tutor`.
- Possible causes: matcher against the real path, agent edits not producing the event, hooks not reloaded, file type.

### Fix Checking

**Goal**: For every event where C holds, the fixed hook writes the line.

**Pseudocode:**
```
FOR ALL event WHERE isBugCondition(event) DO
  before := lineCount(hook-runs.log)
  trigger(event)           // one real trigger from inside the IDE
  ASSERT lineCount(hook-runs.log) = before + 1
  ASSERT newLine.hook = expectedHook(event)
  ASSERT newLine.file != "unknown"    // for the tutor hook
END FOR
```

- **Web proof**: add a one-line no-op task to this spec's `tasks.md`, run it through the spec task flow, then read the log. Expected: one new `atommap-web-tests` line. The 2 hand lines are not counted as this proof.
- **Tutor proof**: add then remove a blank line in one file under `web/src/tutor`, then read the log. Expected: new `atommap-tutor-tests` lines carrying the real path (one per fired save). `git diff web/src/tutor` must be empty at the end.

### Preservation Checking

**Goal**: Everything outside the fix is unchanged.

**Pseudocode:**
```
FOR ALL input WHERE NOT isBugCondition(input) DO
  ASSERT originalBehavior(input) = fixedBehavior(input)
END FOR
```

**Testing Approach**: The preserved items are concrete files, so check them directly instead of with generated inputs. Property-based tests do not apply here; the engine's existing hypothesis suite is untouched and not rerun for this fix beyond what the engine hook itself runs in L2.

**Test Cases**:
1. **Engine hook file**: SHA-256 of `run-fast-tests.json` equal before and after.
2. **Old log lines**: the first 62 engine lines equal the baseline copy line for line (compare to the baseline read, which is in the log's own history; no copy file is committed).
3. **Script unchanged**: `git diff scripts/hook_tests.py` empty.
4. **No stray changes**: `git status` shows only the hook file(s) changed, this spec folder, the README, and `hook-runs.log`. `git diff` for the engine and `web/src/tutor` is empty. No commit made.

### Unit Tests

- Offline regex check of the tutor matcher on the three path forms (L1), run once by hand, nothing saved.
- Parse each hook JSON file and check `trigger` is in the v1 list (`PostFileSave`, `PostTaskExec`).

### Property-Based Tests

- None added. The fix is a config change and the hook dispatch lives in the IDE. Adding a hypothesis test for a JSON field would not prove the IDE fires the hook.

### Integration Tests

- One real spec task through the IDE, then the new `atommap-web-tests` line.
- One real save under `web/src/tutor`, then the new `atommap-tutor-tests` line with the real path.
- Final README check: counts per hook from `hook-runs.log`, hand lines and IDE-fired lines told apart, the label "simulation" not needed (no quantum result is shown there).
