# Bugfix Requirements Document

## Introduction

When the lab address (`#/map/<slug>/lab`) is reached from outside the map flow, the plain map scene of that map fades in and stays on screen for about half a second. Only then does the lab entrance (the flask) play. The owner sees "the map, then about a second later the animation". It happens for every way in from outside the flow: home's "Open the lab", the nav's "Lab", the path strip's continue link, the code area, and a fresh load of the lab address. It also applies when the flow shows another map.

Measured at 1366 x 768, home to "Open the lab", on the live site (2510cbf) and on the look round build (the same within 10 ms): the home page fades out from 0 to 350 ms, the map scene is fully visible at about 700 ms and stays until 1250 ms, the entrance layer covers it from 1250 to 1480 ms, the flow switches to the lab at about 1520 ms, and the lab panels are all in at about 2.8 s.

Cause, confirmed by reading `route()` in `web/src/main.ts`: when `top !== "flow"` or `f.slug !== r.map`, the branch first awaits `openMap(r.map)`, a full scene swap (fade out, `f.select`, fade in of the map scene, then the map opening), and only afterwards awaits `openLab(f)`, which calls `playEntrance`. The entrance then covers a map scene that was shown for no reason.

Scope: the fix is in the routing (`web/src/main.ts`) and, only if needed, in the entrance. No change to runs, requests, the engine, the worker, any data, `web/src/daily`, or the entrance's own look and timing.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN the lab address is reached from a content page (home, how, maps, measured), for example by "Open the lab", the nav's "Lab" or the path strip's continue link, THEN the system swaps to the plain map scene of that map first and plays the entrance only after the swap has ended.

1.2 WHEN the lab address is reached from the code area THEN the system shows the plain map scene first and plays the entrance after it.

1.3 WHEN the lab address is loaded fresh (no flow on screen) THEN the system shows the plain map scene first and plays the entrance after it.

1.4 WHEN the lab address is reached while the flow shows another map THEN the system swaps to the plain scene of the requested map first and plays the entrance after it.

1.5 WHEN the lab address is reached from outside the flow THEN the system leaves the plain map scene visible for about 550 ms (700 to 1250 ms) before the entrance layer starts to cover it, and the lab panels are in only at about 2.8 s.

### Expected Behavior (Correct)

2.1 WHEN the lab address is reached from a content page THEN the system SHALL play the entrance over the page on screen, and SHALL select the map and switch the flow to the lab only inside `onCovered`, once the screen is the lab colour, without ever showing the plain map scene.

2.2 WHEN the lab address is reached from the code area THEN the system SHALL play the entrance over the code area and SHALL select the map and switch to the lab under the cover, without showing the plain map scene.

2.3 WHEN the lab address is loaded fresh THEN the system SHALL play the entrance first and SHALL select the map and switch to the lab under the cover, without showing the plain map scene.

2.4 WHEN the lab address is reached while the flow shows another map THEN the system SHALL play the entrance over the map on screen and SHALL select the requested map and switch to the lab under the cover.

2.5 WHEN the lab address is reached from outside the flow THEN the system SHALL NOT mount the plain map scene on its own, SHALL NOT play the map opening on the way to the lab, and SHALL show the lab panels in about 1 s after the entrance starts to fade out, calm, as required by 15.2. Any chrome, page ground or other state of the page left (the footer, the announcement, `ground`, the code area's Python) SHALL be put away under the cover the way `showPage`, `openMap` and `showCode` put it away today.

2.6 WHEN the lab address is reached from outside the flow and reduced motion is on THEN the system SHALL show the lab at once, with no map scene shown on the way.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN the lab is opened inside the flow (results or map scene of the same map, "Open the lab") THEN the system SHALL CONTINUE TO play the entrance over that scene and switch to the lab under the cover, with the panels coming in as now.

3.2 WHEN the lab address is reached from outside the flow THEN the system SHALL CONTINUE TO show the same lab, the same entrance look and timing, the same focus and announcement ("The lab: <map title>"), and the lab panels coming in as now.

3.3 WHEN the lab is left ("Leave the lab", Escape, back or forward) THEN the system SHALL CONTINUE TO close the lab and bring the results or map scene back as now, including the `labPushed` history handling.

3.4 WHEN a run, results, map or page address is reached from outside the flow THEN the system SHALL CONTINUE TO open the map scene through `openMap` (with the map opening only for a card or the switcher), and a run or results address without a run of this visit SHALL CONTINUE TO show the map scene.

3.5 WHEN the lab address is reached while a run is on screen THEN the system SHALL CONTINUE TO keep the run (the address is replaced by the run address).

3.6 WHEN any route is handled THEN the system SHALL CONTINUE TO make the same requests, start the worker as now, run the same engine code, and leave the data and `web/src/daily` untouched.

3.7 WHEN a transition runs THEN the system SHALL CONTINUE TO ignore clicks (`stage.locked`) and apply only the latest address when it ends.

## Bug Condition

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type Navigation  // X.route, X.screen = state before the navigation
  OUTPUT: boolean

  RETURN X.route.scene = "lab"
     AND (X.screen.top <> "flow" OR X.screen.flow.slug <> X.route.map)
END FUNCTION
```

```pascal
// Property: Fix Checking
FOR ALL X WHERE isBugCondition(X) DO
  result <- route'(X)
  ASSERT map_scene_never_visible_before(result, entrance_fully_opaque)
     AND flow_selected_and_switched_to_lab_inside(result, onCovered)
     AND no_map_opening_played(result)
END FOR

// Property: Preservation Checking
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT route(X) = route'(X)
END FOR
```

Counterexample: from home, click "Open the lab" at 1366 x 768. The map scene has opacity above 0 from about 370 ms to 1250 ms while the entrance layer is not fully opaque.

## Verification Required

- A vitest showing that, for the lab address reached from a content page, the map scene is never shown before the entrance covers the screen (the flow is selected and switched to the lab inside `onCovered`, and the stage never mounts the plain map scene on its own).
- The smoke check, extended: from home, click "Open the lab", sample every frame until the lab panels are in, and fail if the map scene is visible (opacity above 0) while the entrance layer is not fully opaque. It prints the time from the click to the lab panels.
- At the end: `npm test`, `npm run check`, the default build and the smoke check pass. Nothing is committed.
