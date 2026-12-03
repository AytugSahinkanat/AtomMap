# Requirements Document: Look (big screens)

## Introduction
On a big screen the site should look like a finished website. Today it sits in a narrow column (72 rem) with empty space beside and below it, the title stops at 56 px and there is no footer. The owner approved a design draft; its numbers are in the requirements below. This spec changes look, layout, text and the Kiro setup only. No run, request, engine, worker, fixture, `results.json`, `map-checks.json` or Daily_Map code changes (the Daily_Map in `web/src/daily` is fixed in another chat and is not touched here). The six-map request snapshot test must still pass.

## Glossary
- **Content_Page**: Home, How, Maps and Measured (pages spec). They carry the frame, the announcement and the footer.
- **Map_Scene**: the map, run and results Scenes of one map. The Lab and the Code_Area keep their own look.
- **Frame**: the full-width ground, the Content_Box, the rails, the Top_Bar and the footer of a Content_Page.
- **Content_Box**: `min(100% - 2 x gutter, 100rem)`, gutter `clamp(16px, 4vw, 72px)`. Inside the rails the content has `clamp(16px, 2.2vw, 44px)` padding.
- **Outside_Links**: the one list in `web/src/scenes/links.ts` that holds every link to another origin.

## Requirements

### Requirement 1: The frame
**User Story:** As a visitor with a big screen, I want the page to use the window, so that the site does not look like a column in an empty room.
1. ON each Content_Page THE page ground SHALL span the whole window width: the faint hatch, and two soft glows over `#0b0d17`: violet at the top left (a radial gradient of about 1100 x 640 px at 6% -8%, `rgba(155,140,255,.20)`) and teal at the top right (about 900 x 660 px at 94% 10%, `rgba(82,224,180,.10)`).
2. THE Top_Bar, the pages and the footer SHALL share one Content_Box.
3. THE rails SHALL sit on the Content_Box edges and run without a break from the Top_Bar down to the footer, whatever the page height.
4. WHEN a page is shorter than the window THE footer SHALL sit at the bottom of the window, with no empty band under the page.
5. AT 640 px or narrower THERE SHALL be no rails, the gutter alone.
6. THE Map_Scenes, the Lab and the Code_Area SHALL keep their layout, take only the new colour values, and still fit 1366 x 768 as before.

### Requirement 2: Top bar and announcement
1. THE Top_Bar SHALL be full width with a bottom line, 72 px tall above 1440 px of window width and 64 px at or below it, on the Content_Pages.
2. IT SHALL show the brand (logo, AtomMap, the Tag_Line; the Tag_Line hides at 1180 px or less), the Nav pill (12.5 px mono, the current page marked) and a "Source ↗" link to the repository, opening in a new tab with `rel="noopener noreferrer"`. THE Source link SHALL hide on phones (the footer has it).
3. THE Top_Bar SHALL be the same on every Scene. On the Map_Scenes only its inner width changes.
4. ON the Content_Pages ONLY, an announcement bar above the Top_Bar SHALL be 36 px tall, 11.5 px mono uppercase, centred: a "NEW" chip, "Two maps whose spacing follows a law or published guidelines: park trees and billboards" and "Open the maps →" (`#/maps`). On phones the text SHALL be "Two new rule maps".
5. THE announcement SHALL be shown only when both rule maps are listed, computed by the rule of their cards.

### Requirement 3: Home
1. THE Home_Page SHALL have no side panel.
2. THE hero's minimum height SHALL be the window height minus the announcement and the Top_Bar, minus 64 px, so on a wide screen the top of "Your path" shows at the bottom of the first screen.
3. AT 1366 x 768 THE whole hero (the eyebrow to the small line, and the simulation panel) SHALL be inside the first 768 px. AT 1920 x 1080 THE "Your path" cards SHALL start above 1080 px.
4. ABOVE 980 px THE hero SHALL have two columns (text 1.16fr, panel .84fr, gap `clamp(28px, 4vw, 84px)`); AT 980 px or less one column.
5. THE title SHALL be Space Grotesk 500, `clamp(40px, 5vw, 96px)`, line height .98, letter spacing -0.045em, `text-wrap: balance`. "real map." SHALL have a teal to violet gradient (`background-clip: text`) and a plain colour under forced colours.
6. THE line under the title SHALL be Space Grotesk 400, `clamp(20px, 1.7vw, 31px)`, teal. THE body text SHALL be `clamp(16px, 1.05vw, 19px)`, line height 1.6, muted, at most 58ch wide.
7. THE buttons SHALL be 13 px mono uppercase, padding 16px 22px, radius 10 px, in one row above 980 px and full width, one under the other, on phones.
8. THE simulation panel SHALL take the right column with the same real shots, replay, pause and follow as now, only bigger (the ring area about 1.5 : 1).
9. "Your path": a small eyebrow "Your path" above the three cards, card titles `clamp(19px, 1.4vw, 24px)`, and a thin progress bar under each count whose width is computed from that same count (0 when nothing is done).

### Requirement 4: Colours and type
1. THE tokens SHALL change: `--accent` `#9b8cff`, `--teal` `#52e0b4`, `--muted` `#a19ec9`, `--text` `#f1effb`; THE primary button gradient SHALL be `#ab9fff` to `#8576f5` with the dark text `#0b0d17`.
2. THE plan colours and the channel colours on the maps and the Scoreboard SHALL stay (their own palette, with shapes).
3. THE page titles of How, Maps and Measured SHALL be `clamp(36px, 3.4vw, 62px)` and their lead line `clamp(16px, 1.1vw, 19px)`.
4. EVERY contrast row of the layout check SHALL still pass, with new rows for the footer links, the footer bottom line, the announcement text, the card count label and the Nav.

### Requirement 5: Footer
1. THE footer SHALL be on the four Content_Pages and not on the Map_Scenes, the Lab or the Code_Area.
2. IT SHALL be full width with a top line and `linear-gradient(180deg, rgba(14,16,34,.94), #080a14)`, its content in the Content_Box: four columns above 980 px (brand 1.5fr, then three of 1fr), three at 980 px or less with the brand on top, two on phones.
3. THE brand column SHALL show the logo and AtomMap, then the question every map asks and "Simulated atoms help with the hard part."
4. EXPLORE SHALL list Maps, How it works, Lab, Code and What we measured, with the same hrefs and on/off rules as the Nav. LEARN SHALL list "Read the README ↗", "Use the engine with your own data ↗", and "The method: qReduMIS, Schuetz et al. (Phys. Rev. Research, 2026) ↗" (the DOI of the citation constant the Measured_Page uses; the authors are named because honesty rule 5 cites the paper as Schuetz et al.). PROJECT SHALL list "Source code ↗", "Specs, steering and hooks ↗" (`/tree/main/.kiro`), "Built with Kiro ↗" (the README anchor `#built-with-kiro`) and "MIT License ↗" (`/blob/main/LICENSE`).
5. THE bottom line SHALL say "A simulation, no quantum hardware. Everything runs on your device and nothing is sent anywhere." and "Map data © OpenStreetMap contributors (ODbL) · © 2026 · MIT License". It SHALL carry no name.
6. OUTSIDE links SHALL open in a new tab with `rel="noopener noreferrer"` and be plain links, so the page makes 0 requests to another origin.
7. COLUMN titles SHALL be 11.5 px mono uppercase, muted; links 15 px.
8. THE year SHALL equal the year of the LICENSE file (a test reads it).

### Requirement 6: Map cards
1. THE preview SHALL go on top of the card (16:10), then the title with its tag, the description, the chips, the note and the credit.
2. A small label on the preview's lower left SHALL read "{points} {noun} · {pairs} pairs", computed from the map the card loaded, with a thousands separator ("323 cafés · 2,096 pairs"). It SHALL follow the card's own setting (walking or straight line, walls on or off, r on Your map). THE preview SHALL leave room under the points so the label covers none of them.
3. THREE cards per row above 980 px, two at 980 px or less, one on phones.

### Requirement 7: Side panel
1. ON How, Maps and Measured THE panel SHALL show only "On this page" (the sections, the current one marked), 210 px wide and sticky. The page list leaves the panel because the Top_Bar has it.
2. THE narrow-screen "On this page" disclosure SHALL stay as it is.
3. THIS changes pages Requirements 10 and 11 and Requirement 5.1 of Home; the pages spec is updated.

### Requirement 8: Kiro
1. `.kiro/steering/design.md` SHALL hold the frame rules: the Content_Box, the type scale, the colour tokens, "footer and Top_Bar: only real links, and every outside link comes from one list in the code", the announcement rule and the side panel rule.
2. A hook SHALL run the web tests after each spec task (Post Task Execution); `scripts/hook_tests.py` SHALL have a `web` target that logs `atommap-web-tests`.
3. THE tutor hook SHALL log its runs; the engine hook SHALL still fire on an engine `.py` edit.
4. A read-only reviewer agent in `.kiro/agents` SHALL list every user-visible text added or changed in the working tree that breaks `.kiro/steering/honesty.md` or the word rules of `web/src/words.test.ts`. It SHALL never edit files and run no commands.
5. THE rule-maps spec SHALL have the headings "Components and Interfaces" (design) and "Task Dependency Graph" (tasks), with real content.

### Requirement 9: Tests and checks
1. vitest: the word tests over every new text; every footer and Top_Bar outside href in Outside_Links and every inside href a route the router knows; the README headings the two README anchors point to; the card count labels equal the loaded map's points and pairs for all 8 cards and follow walking/straight and walls on/off; the announcement only with both rule maps listed; no footer and no announcement on the Map_Scenes, the Lab or the Code_Area.
2. Smoke: the footer on the four Content_Pages and not on a Map_Scene, the Lab or the Code_Area; 0 requests to another origin; no page error.
3. Layout check: the four Content_Pages at 1366 x 768, 1920 x 1080 and 375 with no sideways scroll; the hero inside the first 768 px at 1366 x 768; "Your path" above 1080 at 1920 x 1080; the rails reach the footer; the new contrast rows; the Map_Scenes still fit 1366 x 768; screenshots.
