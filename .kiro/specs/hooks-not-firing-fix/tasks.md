# Implementation Plan

## Overview

Short plan for the hooks-not-firing-fix spec. Checks come first, then the one-field web fix, the proof task, a tutor fix only if the evidence names a cause, and the README line last.

## Tasks

- [ ] 1. Write bug condition exploration (baseline and live checks, before any fix)
  - **Property 1: Bug Condition** - Hook does not fire for its event
  - **IMPORTANT**: This is a live check, not a unit test. The IDE trigger is the test. No hypothesis test is added (see design, Property-Based Tests).
  - **GOAL**: Record the unfixed state and surface which cause applies
  - Baseline first, before editing any hook: line count of `.kiro/hooks/hook-runs.log`, SHA-256 of the three hook files (keep the `run-fast-tests.json` hash), `git status`
  - Check the web trigger name `PostTaskExecution` against the Kiro hooks docs once, and cite the page. Expected: not a v1 name
  - L1: test the tutor matcher offline with a throwaway `python -c` (no file written) on `web/src/tutor/x.ts`, the `c:\...\web\src\tutor\x.ts` form and a `file:///c%3A/.../web/src/tutor/x.ts` form. Check the tutor hook shows as enabled in the hooks panel
  - L2: one agent edit that adds then removes a blank line in `engine/src/atommap/__main__.py`. Re-read the log (allow a short wait). If no line appears, ask the user for one editor save of the same file and re-read. Report whether agent edits fire PostFileSave. Net `git diff` for that file must be empty. Do not touch `run-fast-tests.json`
  - L3: same add-then-remove edit on one existing file under `web/src/tutor` (unfixed tutor hook). If no line appears, ask the user for one editor save and re-read. Use the L2 vs L3 split in the design to name a cause. Run L4 (other file type, one reload) only if the design says so
  - **EXPECTED OUTCOME**: no new tutor line from agent edits, which confirms the bug. Write down the cause the evidence names, or "no cause found"
  - Do not write or fake a log line. Hand runs with `file=unknown` do not count
  - _Requirements: 1.1, 1.2, 1.3, 2.3, 2.4_

- [ ] 2. Write preservation checks (before any fix)
  - **Property 2: Preservation** - Everything else unchanged
  - **IMPORTANT**: Observation first. Record the values below on the unfixed state, so the final task can compare
  - Record: SHA-256 of `run-fast-tests.json`, the 62 engine log lines (47 PASS, 15 FAIL) and the 2 hand lines (`file=unknown`), `git diff scripts/hook_tests.py` empty, `git diff` for `engine/` and `web/src/tutor` empty
  - Parse each hook JSON and confirm the `trigger` values (expected on unfixed state: engine and tutor `PostFileSave`, web `PostTaskExecution`)
  - **EXPECTED OUTCOME**: all values recorded, `git diff` empty for the protected paths
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

- [ ] 3. Fix hooks not firing

  - [ ] 3.1 Rename the web trigger
    - In `.kiro/hooks/run-web-tests.json` change `"trigger": "PostTaskExecution"` to `"trigger": "PostTaskExec"`. Change nothing else in the file
    - _Bug_Condition: isBugCondition(event) where event.kind = "spec task finished" and the web hook uses an invalid trigger name_
    - _Expected_Behavior: one new `atommap-web-tests` line per finished spec task_
    - _Preservation: `run-fast-tests.json` unchanged, `scripts/hook_tests.py` unchanged_
    - _Requirements: 2.1, 3.1, 3.2_

  - [x] 3.2 Record that the web hook proof task ran
    - No-op. Edits no file outside this spec. Its only purpose is to fire the PostTaskExec hook. Run it after 3.1 (reload hooks first if the baseline checks showed hooks load once per session)
    - After it finishes, re-read `hook-runs.log` (allow a short wait). Expect exactly one new `atommap-web-tests` line. If none appears, apply the stop rule: report what was tried, write no line
    - _Requirements: 2.1, 2.5_

  - [ ] 3.3 Fix the tutor hook only if the live checks named a cause
    - If L1 to L4 named a cause in the hook file (for example a matcher that misses the real path form), change only that. If the cause is a reload, or agent edits do not fire PostFileSave, change no file and report it to the user
    - Proof: add then remove a blank line in one file under `web/src/tutor`. Expect new `atommap-tutor-tests` lines with the real path in `file=`. If only an editor save fires, say so in the report. `git diff web/src/tutor` must end empty
    - If no trigger fires after L1 to L4 and one reload, stop and report. Write no line
    - _Bug_Condition: isBugCondition(event) where event.kind = "file saved" and event.path matches the tutor matcher_
    - _Expected_Behavior: one new `atommap-tutor-tests` line per fired save, `file` is not `unknown`_
    - _Preservation: engine hook byte-for-byte unchanged, no app code change_
    - _Requirements: 2.2, 2.4, 2.5, 3.4_

  - [ ] 3.4 Verify the bug condition checks now pass
    - **Property 1: Expected Behavior** - Hook fires for its event
    - **IMPORTANT**: Re-use the evidence from 3.2 and 3.3. Do not write a new test
    - Confirm one new `atommap-web-tests` line from 3.2 and the tutor result from 3.3 (a line with the real path, or a reported finding or stop)
    - _Requirements: 2.1, 2.2, 2.3, 2.5_

  - [ ] 3.5 Verify preservation still holds
    - **Property 2: Preservation** - Everything else unchanged
    - Re-check the values from task 2: SHA-256 of `run-fast-tests.json` equal, first 62 engine lines and the 2 hand lines intact, `git diff scripts/hook_tests.py` empty, `git diff` empty for `engine/` and `web/src/tutor`, `git status` shows only hook files, this spec, the log and the README. No commit
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5_

- [ ] 4. Checkpoint - Ensure all checks pass
  - Ensure the web proof line exists, the tutor outcome is reported, and preservation holds. Ask the user if questions arise.

- [ ] 5. Update the README "Built with Kiro" hooks line
  - Read `hook-runs.log` and count per hook, leaving out the two hand-run `file=unknown` lines (tutor 2026-12-03T23:26:48, web 2026-12-03T23:27:04). Report engine PASS and FAIL counts too
  - Write those real counts into the hooks line. No invented number. Do not commit
  - _Requirements: 1.4, 2.6, 3.5_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "2"] },
    { "id": 1, "tasks": ["3.1"] },
    { "id": 2, "tasks": ["3.2", "3.3"] },
    { "id": 3, "tasks": ["3.4", "3.5"] },
    { "id": 4, "tasks": ["4"] },
    { "id": 5, "tasks": ["5"] }
  ]
}
```n
## Notes

- No commit. No faked or hand-written log lines.
- 
un-fast-tests.json stays unchanged (SHA-256 check).
