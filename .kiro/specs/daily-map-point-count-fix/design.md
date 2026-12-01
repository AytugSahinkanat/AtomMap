# Daily Map Point Count Bugfix Design

## Overview

`buildDailyMap(seed)` in `web/src/daily/daily-map.ts` must return 30 to 40 Points (experience spec, Requirement 11; Property 6 in `web/src/properties.test.ts`). For UTC date 2040-10-02 (seed 20401002) it returns 28. It is the only failing date of the 7,671 dates from 2020-01-01 to 2040-12-31.

The part loop filters its options with `left - SIZE[k] <= slotsAfter * 6`. That checks only the upper bound. A rest that cannot be made exactly from the sizes 1, 3, 4, 5 and 6 is still allowed (a rest of 2 with one slot left). The next iteration then has no option and the loop does `break` short of the target.

The fix is a repair step that runs only after the loop, and only when `total < DAILY_MIN_POINTS`. It uses no random draws and changes the part list deterministically. On every other date the repair is skipped, so the draws, the shuffle, the placement and the output are identical to today.

## Glossary

- **Bug_Condition (C)**: The part loop ends with `total < DAILY_MIN_POINTS`.
- **Property (P)**: The map has `DAILY_MIN_POINTS` to `DAILY_MAX_POINTS` Points, every part in its own slot.
- **Preservation**: Maps for all inputs outside C stay byte for byte the same (points, edges, parts, order).
- **buildDailyMap**: The function in `web/src/daily/daily-map.ts` that builds the Daily_Map from a Daily_Seed.
- **kinds**: The list of small part kinds (`chain3`, `chain4`, `ring5`, `ring6`, `square`, `single`) the loop builds. The cluster is separate.
- **SIZE**: Points per kind: single 1, chain3 3, chain4 4, square 4, ring5 5, ring6 6.
- **SLOTS_FREE**: 10 slots for small parts (12 slots minus the 2 of the cluster).
- **Repair**: The new deterministic step that raises `total` to at least 30 without a random draw.

## Bug Details

### Bug Condition

The bug shows when the loop picks a part that leaves a rest not formable exactly from the sizes 1, 3, 4, 5, 6 with the slots left. With one slot left the rest must equal a size, so a rest of 2 is a dead end. `options` is then empty and the loop breaks with `total < target`. When `target` is 30 this is also below the minimum.

**Formal Specification:**
```
FUNCTION isBugCondition(seed)
  INPUT: seed of type integer (YYYYMMDD)
  OUTPUT: boolean

  state := run the part loop of buildDailyMap(seed)
  RETURN state.total < DAILY_MIN_POINTS
END FUNCTION
```

A loop that ends short of `target` but still at 30 or more is not a bug (the map is valid) and stays untouched.

### Examples

- Seed 20401002: cluster 9, chain3, ring5, ring5 and six singles give 28, one slot free, rest 2. Expected 30 to 40. Actual 28.
- Any date where the loop reaches `target` (all other 7,670 dates): no change.
- A loop that ends at 31 with a target of 32: valid, no repair, no change.
- Rest 1 with no slot left after a repair step: the repair must upgrade a part instead of adding one.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- The random draws on the normal path: `row`, `col`, the cluster draws, `target`, the two `pick` calls, the options `pick` per iteration, the shuffle and the placement draws keep their order and count.
- The cluster rules (8 to 12 Points, connected, two or more reachable counts, or the fixed fallback), one part per slot, no edge between parts, 120 x 80 m area, r = 10 m.
- Part shapes, ids (`d01`, `d02`, ...), slot order, edges from `buildStraightEdges`.
- Every file other than `daily-map.ts` and `daily-map.test.ts`.

**Scope:**
All seeds for which the loop ends at 30 or more are unaffected, including the 7,670 dates other than 2040-10-02.

## Hypothesized Root Cause

1. **One-sided feasibility filter** (confirmed by reading the code): `left - SIZE[k] <= slotsAfter * 6` bounds the rest from above only. It does not check that the rest is exactly formable.
   - The size set has no 2, so rest 2 is formable only with two or more slots.
   - With one slot left, the rest must equal one of the sizes 1, 3, 4, 5, 6 (or 0).
2. **Unconditional `break` when `options` is empty**: no recovery path.
3. **Unverified by tests**: Property 6 samples 150 of 7,671 dates, so one bad date shows up in about 2% of runs.

The 2040-10-02 draw sequence is read from the code and the numbers come from the report. The exploratory test below confirms it.

## Correctness Properties

Property 1: Bug Condition - Map has 30 to 40 Points

_For any_ seed where the bug condition holds (the part loop ends below 30 Points), the fixed `buildDailyMap` SHALL return a map with between `DAILY_MIN_POINTS` and `DAILY_MAX_POINTS` Points, at most one part per slot, and the same part shapes and rules as today, and the same seed SHALL give the same map every time.

**Validates: Requirements 2.1, 2.2**

Property 2: Preservation - Other maps are identical

_For any_ seed where the bug condition does NOT hold, the fixed `buildDailyMap` SHALL produce the same map as the original function (same Points, edges, parts and order), because the repair is skipped and no random draw changes.

**Validates: Requirements 3.1, 3.2, 3.3**

## Fix Implementation

### Changes Required

**File**: `web/src/daily/daily-map.ts`

**Function**: `buildDailyMap`

**Specific Changes**:
1. **Repair step after the part loop, before the slot shuffle**: `if (total < DAILY_MIN_POINTS) repair(kinds, total)`. It runs after all draws that decide `kinds` and before the shuffle, so the shuffle and placement draws are the same count. On the normal path the `if` is false and nothing runs.
2. **Pure helper `repairKinds(kinds, total, slotsFree)`** (not exported, or exported for tests), no `rnd`. Loop while `total < DAILY_MIN_POINTS`, with `left = DAILY_MIN_POINTS - total`:
   - Upgrade first when a part can grow: scan `kinds` from the last to the first and pick the first part with a kind `k2` where `SIZE[k] < SIZE[k2] <= SIZE[k] + left`. Take the largest such `k2` (ties: the order `ring6, ring5, chain4, square, chain3, single`). Replace the part, add the difference to `total`. A chain stays a chain and a ring or square stays in its group (chain3 to chain4; single to chain3, ring5, ring6; ring5 to ring6; and so on). The first two entries keep their group (chain, then ring/square), since a single may become any kind and a chain only chain3 or chain4.
   - Otherwise, when a slot is free (`kinds.length < slotsFree`), add the largest kind with `SIZE <= left`.
   - Otherwise stop (cannot happen, see below).
   - For 2040-10-02: the free slot takes a single (29), then the first-from-last upgrade gives ring5 to ring6 or chain3 to chain4 (+1), total 30. The ladder is deterministic, so the same seed always gives the same map.
3. **Never overshoots**: each step adds at most `left`, so `total <= DAILY_MIN_POINTS` after repair, below the maximum of 40.
4. **Always ends** (argument for the comment and the test): `kinds[0]` is chain3 or chain4 and `kinds[1]` is a ring or square, so there is always a part to upgrade until the total is large. The cluster has 8 or more Points and 10 slots hold at least 8 + 10 * 1 plus upgrades. A test over every date asserts it.
5. **Comment** in the code: why the filter is one-sided and why the repair is a post-step (to keep the normal-path draws).

No change to the filter itself: changing it would change `options` and thus the `pick` draws on other dates.

## Testing Strategy

### Validation Approach

First surface the counterexample on unfixed code, then check the fix and that every other date is unchanged. All new tests go in `web/src/daily/daily-map.test.ts`.

### Exploratory Bug Condition Checking

**Goal**: Show 2040-10-02 gives 28 Points on the unfixed code and confirm the dead end is rest 2 with one slot left.

**Test Plan**: Write the regression test and run it before editing `daily-map.ts`. Optionally log `kinds` and `left` at the `break` in a scratch run (not committed).

**Test Cases**:
1. **2040-10-02 regression**: `buildDailyMap(20401002).points.length` is between 30 and 40 (fails on unfixed code, 28).
2. **All dates scan**: every date from 2020-01-01 to 2040-12-31 passes all of Property 6 (same map on two calls, 30 to 40 Points, a chain, a ring, exactly one cluster that passes its own check, no edge between parts), using a copy of `partChecks` from `web/src/properties.test.ts` (fails on unfixed code for one date).
3. **Dead end shape**: the 2040-10-02 map before the fix has 9 small parts and one free slot (read from `parts`).

**Expected Counterexamples**:
- 28 Points for seed 20401002 and no other seed.
- Cause: the one-sided filter and the `break` on empty `options`.

### Fix Checking

**Goal**: For every seed where the bug condition holds, the fixed function returns 30 to 40 Points.

**Pseudocode:**
```
FOR ALL seed WHERE isBugCondition(seed) DO
  result := buildDailyMap_fixed(seed)
  ASSERT 30 <= result.points.length <= 40
  ASSERT result.parts.length <= 12 AND slots distinct
  ASSERT buildDailyMap_fixed(seed) deep-equals result
END FOR
```

### Preservation Checking

**Goal**: For every seed where the bug condition does NOT hold, the fixed function returns the original map.

**Pseudocode:**
```
FOR ALL seed WHERE NOT isBugCondition(seed) DO
  ASSERT buildDailyMap_original(seed) = buildDailyMap_fixed(seed)
END FOR
```

**Testing Approach**: Property-based testing is recommended where the input domain is large. Here the domain is finite (7,671 dates), so the check is exhaustive. Before editing, take a fingerprint (a hash of the JSON of every map from 2020-01-01 to 2040-12-31 except 2040-10-02) on the unfixed code. After the fix, compute it again and compare. The fingerprint is a one-off check from a scratch script (not committed, or committed only as one hash constant if the user wants).

**Test Plan**: Observe on unfixed code, then compare after the fix.

**Test Cases**:
1. **Fingerprint of 7,670 maps**: equal before and after the fix.
2. **Existing tests**: the 2028 test, the Daily_Check dates 2026-12-01 to 2026-12-10, and Property 6 still pass.
3. **Cluster fallback and reachable-count tests**: unchanged and pass.

### Unit Tests

- 2040-10-02 regression: 30 to 40 Points, parts in distinct slots, and all of Property 6 (chain, ring, exactly one valid cluster, no edge between two parts).
- Same call twice gives deep-equal maps for 2040-10-02.
- Repair helper (if exported): rest 2 with one slot left gives total 30; no step overshoots 30; an input at 30 or more is returned unchanged.

### Property-Based Tests

- The existing Property 6 (150 random dates) stays. It is the one that failed in about 2% of runs.
- Exhaustive loop over every date from 2020-01-01 to 2040-12-31 (7,671 maps, a few seconds): all of Property 6 on each map, not only the 30 to 40 count. The repair changes a part's kind or size, so it must keep the chain, the ring, the single valid cluster and the absence of edges between parts. This is a plain loop, not fast-check, so it is deterministic.

### Integration Tests

- Run `npm test` (all) and `npm run check`. Failures outside the daily map belong to the `look` spec work in another chat. Do not fix them; name them in the report.
- Nothing is committed.
