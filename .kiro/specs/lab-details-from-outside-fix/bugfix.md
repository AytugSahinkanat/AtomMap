# Bug fix: lab details from outside the flow

**Bug.** `#/map/billboards/lab` from outside the flow (fresh load, or `#/maps` then the address) showed the walking note and r = 150. Park_Trees showed r = 150 instead of 10. Inside the flow it was right.

**Cause.** `labWayIn` calls `selectMap` and then `enterLab` at once, under the entrance cover. `enterLab` read `state.placeFixture` (and `hero`), which load async after the select, so they were still null. Before f40cdfb the map scene swap gave the load time to finish first. Confirmed: the old build fails the new browser check on exactly these values.

**Fix.** `lab/lab-map-sync.ts`: `enter()` shows what is known, and `changed()` (called from the state subscription and after the hall loads) sets the lab's map details again once, when the map data arrives while the lab is open. It also sets the r field then, unless a run on screen owns it.

**Why not wait under the cover.** Waiting would stretch the entrance on a slow connection (the cover would hold until the fixture arrives), changing its timing. The lab updating itself leaves the entrance's look and timing as they are, and also covers data that arrives after the cover lifts. The cost: for a moment the note may show the default before it corrects itself, and that happens behind the entrance on a normal connection.

**Tests.** `lab/lab-map-sync.test.ts` (the order). `scripts/smoke.mjs` `labDetailsFlow`: billboards, park-trees and kadikoy from inside, fresh load, and `#/maps` then the address; note, r value and read-only must be equal, and billboards must say "follow the law".
