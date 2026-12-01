# Design Document: Look (big screens)

## Overview
A frame around the four Content_Pages, built from CSS and four small modules. The frame never touches a run, a request or a result. All the new numbers on screen (the card count labels, "Two" in the announcement, the path progress bars) are computed from data the app already has.

## Architecture
```mermaid
graph TD
  S[stage.ts: .app] --> A[announcement.ts]
  S --> F[.frame: top-bar.ts + .stage slot]
  S --> FT[footer.ts]
  L[links.ts: REPO, OUTSIDE_LINKS, paperHref] --> FT
  L --> F
  M[main.ts: showPage / openMap / showCode] -->|stage.setChrome| S
  C[card-count.ts] --> CH[choose.ts]
  SP[side-panel.ts: On this page only] --> PH[page-host.ts]
```

## Components and Interfaces
| Module | Interface | Role |
|---|---|---|
| `web/src/scenes/links.ts` | `REPO`, `OUTSIDE_LINKS`, `paperHref()`, `COPYRIGHT_YEAR`, `OUTSIDE_REL` | The one list of outside links (id, label, href). The footer and the Top_Bar read it; a test checks that every `https:` href in the DOM is in it. |
| `web/src/scenes/footer.ts` | `footerColumns(home, isListed, codeArea)`, `createFooter(opts)` | Pure model of the three link columns, then the DOM. Explore comes from `navItems`, so it cannot drift from the Nav. |
| `web/src/scenes/announcement.ts` | `announcementShown(isListed)`, `announcementText(n)`, `createAnnouncement(opts)` | The bar above the Top_Bar. Shown only when `park-trees` and `billboards` are both listed. "Two" is `numberWord(RULE_SLUGS.length)`. |
| `web/src/scenes/card-count.ts` | `cardCountLabel(slug, count, pairs)` | "323 cafés · 2,096 pairs" with `toLocaleString("en-US")`. Nouns come from `settings.ts` (`placeOf`) and a small table for the wifi hall, Your map and Today's map. |
| `web/src/scenes/stage.ts` | `setChrome(on)` | Shows the announcement and the footer on a Content_Page and hides them on every other Scene. Called by `main.ts` where the page ground is set or removed. |
| `web/src/scenes/side-panel.ts` | unchanged API | Builds only the "On this page" nav; hidden when the page has no sections (Home, the Measured_Page before its data loads). |
| `web/src/scenes/path-strip.ts` | `stripCards` gets `progress` | `done / total` as a share; 0 when nothing is done. |
| `web/src/scenes/hero.ts` | title gets a `span.hero-gradient` around "real map." | The text content of the h1 is unchanged. |

### The DOM of `.app`
```
div.app
  div.announce            (hidden except on a Content_Page; only when both rule maps are listed)
  div.frame               (rails are its ::before and ::after, only under html.ground)
    header.app-bar        (full width, bottom line; content padded to the Content_Box)
    div.stage             (the scene slot, as before)
  div.visually-hidden     (live region, as before)
  div.stage-shield
  footer.site-footer      (hidden except on a Content_Page)
```
`html.ground` (set by `main.ts` on the four Content_Pages, as before) switches the frame on: `.app` becomes a column with `min-height: 100vh`, `.frame` takes the free height (`flex: 1 0 auto`) so the footer sits at the bottom of a short page, and the rails run on the Content_Box edges over the whole `.frame` height, from the Top_Bar to the footer.

### Measures
- `--gutter: clamp(16px, 4vw, 72px)`, `--box: min(100% - 2 * var(--gutter), 100rem)`, `--inset: clamp(16px, 2.2vw, 44px)`.
- Rail edge: `calc((100% - var(--box)) / 2)`; content padding there is the edge plus `--inset`. The Top_Bar uses the same padding, so its content lines up with the pages.
- Top_Bar height: 72 px above 1440 px, 64 px at or below it (Content_Pages). The Map_Scenes keep the compact bar (about 44 px) so they still fit 1366 x 768; only the inner width differs (72 rem, as before).
- Hero: `min-height: calc(100vh - var(--announce-h) - var(--bar-h) - 64px)`. `--announce-h` is 36 px (0 when the announcement is not shown), `--bar-h` as above.

## Decisions
1. **Map Scene bar keeps its compact height.** The 64 px bar would cost about 20 px on the map Scenes, and the Lab and Results_Scene are tight at 768. The bar is the same bar (same brand, Nav, Source link, bottom line) but with the compact height and the Scene_Steps, as before.
2. **How has no lead line.** The How_Page has an eyebrow and a title only, so only its title gets the new size.
3. **Measured lead.** The Summary intro paragraph is the lead line of the Measured_Page.
4. **Panel on Home.** Home has no Page_Sections, so the panel is `hidden` and the grid has one column. The Measured_Page panel appears when its data loads (the sections exist then).
5. **No page marker.** With the page list gone, the Page_Marker (the bar that glided to the current page) is removed; the Nav's marked link is the "where am I".
6. **Copyright year** is a constant in `links.ts` that a test compares with the LICENSE file.
7. **Brand mark and canvases** keep their drawn colours. The tokens apply to CSS. The data palette (plan colours, channel colours, atoms) is unchanged.

## Testing Strategy
vitest (native, with jsdom-free pure models plus the Chromium DOM tests that already exist) for the models, the links, the README anchors, the counts for all 8 cards, the announcement rule and the chrome per Scene; the word tests over every new text; the smoke and layout scripts for what only a browser shows (heights, rails, contrast).
