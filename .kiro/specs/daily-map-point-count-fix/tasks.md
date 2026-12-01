# Implementation Plan

## Overview

Fix `buildDailyMap` so 2040-10-02 gets 30 to 40 Points instead of 28, with every other date's map unchanged.

## Tasks

Scope: edit only `web/src/daily/daily-map.ts` and `web/src/daily/daily-map.test.ts`. Temporary scratch files are allowed inside `web/src/daily/` (vitest runs them, because `tsx` is not installed) and must be deleted before the final task. Fingerprints and logs go to `$env:TEMP`, not into the repo. Nothing is committed.

- [x] 1. Write bug condition exploration test and confirm the root cause by running the seed
  - **Property 1: Bug Condition** - Map has 30 to 40 Points
  - **CRITICAL**: This test MUST FAIL on unfixed code. Failure confirms the bug exists.
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: The test encodes the expected behavior, so it validates the fix when it passes after implementation
  - **GOAL**: Surface the counterexample and confirm the cause by running the seed, not only by reading the code
  - **Scoped PBT Approach**: The bug is deterministic and finite. Scope the property to the concrete failing seed 20401002, plus an exhaustive plain loop over all dates (no fast-check, so it is deterministic)
  - Bug condition from design: `isBugCondition(seed)` is true when the part loop ends with `total < DAILY_MIN_POINTS`
  - Read Property 6 in `web/src/properties.test.ts` first. Its checks are: the map is the same on two calls (`toEqual`), 30 to 40 Points (and at most `POINT_LIMIT`), and `partChecks(m)` equals `{ chain: true, ring: true, clusters: 1, clusterOk: true, crossEdges: 0 }` (a chain, a ring, exactly one cluster that passes its own check, no edges between parts)
  - `partChecks` is not exported and `properties.test.ts` must not be edited. Copy `partChecks` into `web/src/daily/daily-map.test.ts` unchanged (same code, same expected object), or reuse an equal helper already in that file. Do not weaken or reword any check
  - In `web/src/daily/daily-map.test.ts` add a regression test: `buildDailyMap(dailySeed(new Date(Date.UTC(2040, 9, 2))))` (seed 20401002) has 30 to 40 Points, passes `problems(...)`, and passes all of Property 6 (determinism, count, `partChecks` result)
  - In the same file add a test over every date from 2020-01-01 to 2040-12-31 (7,671 dates, a few seconds): each map passes all of Property 6, not only the 30 to 40 count. Report the failing date and the failing check in the assertion message
  - Run: `npm test -- daily-map` (from `web/`) on UNFIXED code
  - **EXPECTED OUTCOME**: Both tests FAIL, and only 2040-10-02 fails, with 28 Points. If another date fails any Property 6 check on unfixed code, stop and report it before any fix
  - Confirm the root cause by running the seed: in a temporary scratch test file in `web/src/daily/` (not committed), copy the part loop of `buildDailyMap` or log from a temporary local edit of `daily-map.ts` that is reverted before step 2. Record for seed 20401002: `target`, `kinds` at the `break`, `total`, `left`, `slotsAfter` and the empty `options`. Expected from the design: 9 small parts, `total` 28, one free slot, a rest of 2 left on the one-sided filter `left - SIZE[k] <= slotsAfter * 6`
  - If the run shows a different cause, stop and report it before any fix
  - Document the counterexample and the logged values. Confirm `daily-map.ts` is byte for byte unchanged and delete the scratch file
  - _Requirements: 1.1, 1.2_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Other maps are identical
  - **IMPORTANT**: Follow observation-first methodology
  - Non-bug condition: every date from 2020-01-01 to 2040-12-31 except 2040-10-02 (7,670 dates)
  - Observe on UNFIXED code: write a scratch vitest file in `web/src/daily/` (not committed) that builds the map of each of the 7,670 dates and hashes the JSON of points, edges, parts and order (for example SHA-256 of the joined JSON). Write the hash and the date count to `$env:TEMP\daily-map-fingerprint-before.txt`
  - Run it twice and confirm the same hash both times (the check itself is deterministic)
  - Also observe that the existing tests pass on unfixed code: the 2028 test, the ten Daily_Check dates, Property 6 in the daily test (60 runs), the fallback cluster test and the reachable-count test. `web/src/properties.test.ts` Property 6 may fail in about 2% of runs on unfixed code; note it, do not edit it
  - The preservation property: for all non-bug dates the fixed map equals the original map. The fingerprint is the test for it, run after the fix in task 3.3
  - **EXPECTED OUTCOME**: Fingerprint recorded and stable, existing daily tests pass on unfixed code
  - Mark the task complete when the fingerprint is recorded and the existing tests pass
  - _Requirements: 3.1, 3.2_

- [x] 3. Fix for the 28-Point map on 2040-10-02

  - [x] 3.1 Implement the fix
    - In `buildDailyMap`, after the part loop and before the slot shuffle, add `if (total < DAILY_MIN_POINTS)` that calls a pure helper `repairKinds(kinds, total, SLOTS_FREE)` with no `rnd`, so the draw count on the normal path stays the same
    - Do not change the loop's `options` filter, because that would change the `pick` draws on other dates
    - Helper steps while `total < DAILY_MIN_POINTS`, with `left = DAILY_MIN_POINTS - total`: add the largest kind with `SIZE <= left` when a slot is free; otherwise upgrade the last part that can grow to a larger kind of its own group (chain stays chain, ring or square stays ring or square, a single may become any kind), without exceeding `left`. Keep `kinds[0]` a chain and `kinds[1]` a ring or square. The repair changes a part's kind or size, so the result must still keep everything Property 6 checks: a chain, a ring, exactly one cluster that passes its own check, no edges between parts. Make the order of the two steps match the design and give a total of 30 for seed 20401002
    - Export the helper only if the unit tests in 3.4 need it
    - Add a code comment: why the filter is one-sided, and why the repair is a post-step
    - Never overshoot: each step adds at most `left`, so the total ends at 30
    - _Bug_Condition: isBugCondition(seed) where the part loop ends with total < DAILY_MIN_POINTS_
    - _Expected_Behavior: 30 <= points <= 40, at most one part per slot, same shapes and rules, same seed gives the same map_
    - _Preservation: maps for all other dates identical (points, edges, parts, order); no extra random draws on the normal path_
    - _Requirements: 2.1, 2.2, 3.1, 3.2, 3.3_

  - [x] 3.2 Verify bug condition exploration test now passes
    - **Property 1: Expected Behavior** - Map has 30 to 40 Points
    - **IMPORTANT**: Re-run the SAME tests from task 1. Do NOT write new ones
    - Run `npm test -- daily-map` from `web/`
    - **EXPECTED OUTCOME**: The 2040-10-02 regression test and the all-dates test PASS, including every Property 6 check on every date
    - Record the new Point count and the parts of the 2040-10-02 map
    - _Requirements: 2.1, 2.2_

  - [x] 3.3 Verify preservation tests still pass
    - **Property 2: Preservation** - Other maps are identical
    - **IMPORTANT**: Re-run the SAME scratch fingerprint from task 2. Do NOT write a new one
    - Compute the fingerprint of the same 7,670 maps on the fixed code and compare it with `$env:TEMP\daily-map-fingerprint-before.txt`
    - **EXPECTED OUTCOME**: The hashes are equal. If they differ, find the date, fix the code and rerun; do not change the old hash
    - Re-run the existing daily tests (2028, Daily_Check dates, Property 6, fallback cluster, reachable counts): all pass
    - Delete the scratch files from `web/src/daily/` (keep the text files in `$env:TEMP` for the report)

  - [x] 3.4 Add unit tests for the repair
    - In `web/src/daily/daily-map.test.ts`: 2040-10-02 gives the same map on two calls (deep equal), parts in distinct slots (12 parts at most), and all of Property 6 through the same `partChecks` copy from task 1: a chain, a ring, exactly one cluster that passes its own check, no edge between two parts (the existing `problems` helper covers some of this)
    - If `repairKinds` is exported: rest 2 with one slot free gives a total of 30; no step overshoots 30; an input at 30 or more comes back unchanged. Also check that the repaired kinds still contain a chain, a ring or square, and exactly one cluster, and that the maps built from them pass `partChecks`
    - Keep the exhaustive all-dates test from task 1 (a few seconds); it is a plain loop, not fast-check
    - _Requirements: 2.1, 2.2, 3.2_

- [x] 4. Checkpoint - run all checks and report
  - First delete every scratch file (in `web/src/daily/` and anywhere else in the repo). Fingerprint and log files stay in `$env:TEMP`, outside the repo
  - Run `git status`. The changed files must be exactly `web/src/daily/daily-map.ts`, `web/src/daily/daily-map.test.ts` and `.kiro/specs/daily-map-point-count-fix`. Nothing else, no untracked scratch file. If anything else shows up, find out why and remove or revert it (only changes made by this task) and run `git status` again. Report the output
  - Run `npm test` (all, from `web/`, single run) and `npm run check`
  - Failures outside the daily map belong to the `look` spec work in another chat (`.kiro/specs/look`). Do not fix them. Name each one (file, test, message)
  - Report: the root cause as confirmed by running seed 20401002 (logged `target`, `kinds`, `total`, `left`); the change in `daily-map.ts` (lines); the tests added in `daily-map.test.ts`; the numbers: Points for 2040-10-02 before (28) and after, dates checked (7,671), fingerprint of 7,670 maps before and after (equal or not), total tests passed and failed, `npm run check` result, and the run time of the all-dates test
  - Nothing is committed
  - _Requirements: 2.1, 2.2, 3.1, 3.2, 3.3_

## Notes

- Stay inside `web/src/daily`. Nothing else is touched. `web/src/properties.test.ts` is only read, never edited.
- Nothing is committed. Scratch files are deleted before task 4.
- Failures outside the daily map belong to the `look` spec work in another chat: name them, do not fix them.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "2"] },
    { "id": 1, "tasks": ["3.1"] },
    { "id": 2, "tasks": ["3.2", "3.3", "3.4"] },
    { "id": 3, "tasks": ["4"] }
  ]
}
```
