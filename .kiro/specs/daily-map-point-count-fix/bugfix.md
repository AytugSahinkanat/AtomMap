# Bugfix Requirements Document

## Introduction

`buildDailyMap` (web/src/daily/daily-map.ts) must give every Daily_Map 30 to 40 Points (experience spec, Requirement 11; "Property 6" in web/src/properties.test.ts). For the UTC date 2040-10-02 (seed 20401002) it builds a map of 28 Points: the cluster (9) + a chain of 3 + two rings of 5 + six singles. It is the only date from 2020-01-01 to 2040-12-31 that misses the range (7,671 dates checked with the app's own code). Property 6 draws 150 random dates from that range, so `npm test` and CI fail in about 2% of runs.

Cause, read from the code: the loop that adds parts keeps only options whose rest is "fillable by size" (`left - size <= slotsAfter * 6`). That test only checks the upper bound. It does not check that the rest can be made exactly from the sizes 1, 3, 4, 5 and 6 with the slots that remain. Here the loop reaches 27 Points with a target of 30 and two free slots. It picks a single, which leaves a rest of 2 and one slot. With one slot left, only a part of exactly the rest's size is allowed, and no part has size 2. No option is left, the loop hits `break`, and the map ends at 28. The user's guess is confirmed; it is a bit wider than stated (the dead end is "rest not exactly formable with the slots left", and the case of one slot is the one that shows up). I did not run the date here (installing `tsx` was not possible without a prompt), so the exact draw sequence is read from the code, and the 2040-10-02 numbers are the user's.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the part loop picks a part that leaves a rest which no mix of the sizes 1, 3, 4, 5 and 6 can fill exactly with the slots left (for seed 20401002: a rest of 2 with one slot left) THEN the system leaves the loop with no option and builds a Daily_Map with fewer than 30 Points (28 for 2040-10-02).

1.2 WHEN `buildDailyMap` returns such a map THEN the system breaks Requirement 11 and Property 6, and `npm test` and CI fail in about 2% of runs (when the 150 random dates include 2040-10-02).

### Expected Behavior (Correct)

2.1 WHEN the part loop would end below `DAILY_MIN_POINTS` THEN the system SHALL repair the part list so the map has between `DAILY_MIN_POINTS` (30) and `DAILY_MAX_POINTS` (40) Points, with every part in its own slot and the same part shapes and rules as today.

2.2 WHEN `buildDailyMap` is called with the seed of any UTC date from 2020-01-01 to 2040-12-31, including 20401002, THEN the system SHALL return a map with 30 to 40 Points, and the same seed SHALL give the same map every time.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the part loop does not end short (every date from 2020-01-01 to 2040-12-31 except 2040-10-02) THEN the system SHALL CONTINUE TO return exactly the same map as before: same Points, edges, parts and order, with no change to the random draws on the normal path (a fingerprint of all 7,671 maps taken before the fix is the check).

3.2 WHEN a map is built THEN the system SHALL CONTINUE TO keep one Tangled_Cluster of 8 to 12 Points, at most one part per slot, no edge between two parts, and the 120 x 80 m area with r = 10 m.

3.3 WHEN the fix is made THEN the system SHALL CONTINUE TO leave every file outside web/src/daily/daily-map.ts and web/src/daily/daily-map.test.ts unchanged, including failures that belong to the parallel `look` spec work.
