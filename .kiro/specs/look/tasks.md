# Implementation Plan: Look (big screens)

## Overview
One overnight round, in the owner's order: this spec, then the frame (1), the Top_Bar and announcement (2), Home (3), colours and type (4), the footer (5), the map cards (6), the side panel (7), Kiro (8), then the checks (9).

## Tasks
- [x] 1. The frame
  - Full-width ground with the two glows, the Content_Box, the rails from the Top_Bar to the footer, the footer at the bottom of a short page, no rails on phones
  - _Requirements: 1.1 to 1.6_
- [x] 2. Top bar and announcement
  - [x] 2.1 `links.ts` and the Top_Bar (height, Source link, tagline rule)
    - _Requirements: 2.1, 2.2, 2.3_
  - [x] 2.2 `announcement.ts` and `stage.setChrome`
    - _Requirements: 2.4, 2.5_
- [x] 3. Home
  - Two columns, the hero height, the title with its gradient, the lines and buttons, the bigger panel, "Your path" with progress bars
  - _Requirements: 3.1 to 3.9_
- [x] 4. Colours and type
  - Tokens, the primary button, page titles and lead lines
  - _Requirements: 4.1 to 4.3_
- [x] 5. The footer
  - `footer.ts`, its columns and bottom line
  - _Requirements: 5.1 to 5.8_
- [x] 6. Map cards
  - [x] 6.1 `card-count.ts` and the card layout (preview on top, label, grid columns)
    - _Requirements: 6.1 to 6.3_
- [x] 7. Side panel
  - "On this page" only, 210 px, hidden without sections; the pages spec updated
  - _Requirements: 7.1 to 7.3_
- [x] 8. Kiro
  - [x] 8.1 Steering `design.md`
  - [x] 8.2 Hooks: `web` target and the Post Task Execution hook, the tutor hook fixed, the engine hook checked, the log lines
  - [x] 8.3 The reviewer agent
  - [x] 8.4 The rule-maps spec headings
    - _Requirements: 8.1 to 8.5_
- [x] 9. Tests and checks
  - vitest, smoke and layout check changes; run npm test, both typechecks, the default build, smoke and the layout check
  - _Requirements: 9.1 to 9.3_

## Notes
- Nothing is committed. `web/src/daily` is not touched; a failing daily test belongs to the other chat.
- No run, request, engine, worker, fixture, `results.json` or `map-checks.json` changes.

## Task Dependency Graph
```json
{
  "waves": [
    { "id": 0, "tasks": ["1", "2.1", "4"] },
    { "id": 1, "tasks": ["2.2", "3", "5"] },
    { "id": 2, "tasks": ["6.1", "7"] },
    { "id": 3, "tasks": ["8.1", "8.2", "8.3", "8.4"] },
    { "id": 4, "tasks": ["9"] }
  ]
}
```
