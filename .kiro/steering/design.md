---
inclusion: fileMatch
fileMatchPattern: "web/**"
---

# Design

Look: "night lab". Dark, calm, science not horror. Kiroween dark mode, but serious.

## Colours

- Background `#0b0d17`
- Panels `#11142a`
- Borders `#262a4d`, thin (0.5 to 1 px)
- Text `#f1effb`
- Muted text `#a19ec9`
- Accent `#9b8cff` for buttons and focus
- Teal `#52e0b4` for eyebrows, links on hover and the page title gradient. The map keeps its own data palette (atoms `#5dcaa5`, plan and channel colours), with shapes.
- Text contrast at least AA on the dark background

## Colours and surfaces

- Plates behind every canvas that shows data: two soft glows (accent at the top left, teal at the bottom right), the 24 px grid at about 7%, over a dark vertical gradient, with a soft vignette. The canvas itself is transparent.
- Surfaces for every card and panel: a dark vertical gradient, a 1 px light border at 9% and a 1 px light line inside the top edge.
- Glass for text on a plate: a see-through dark layer with a 9 px blur where the browser has it, and a 1 px light border.
- A faint grain over each scene, from an inline SVG. On the first page and "What we measured", 1 px rails, + ticks at each section line and a faint hatch outside the rails, not on phones.
- These gradients are allowed. Still no heavy drop shadows.
- A glowing atom only ever shows real data. Nothing glows as decoration.
- Text on glass, plates, surfaces and buttons keeps at least 4.5:1, large text (24 px or more) at least 3:1.
- The primary button: the dark label `#0b0d17` on a gradient from `#ab9fff` to `#8576f5`.

## Frame (the four content pages, big screens)

- One content box for the top bar, the pages and the footer: `min(100% - 2 x gutter, 100rem)`, gutter `clamp(16px, 4vw, 72px)`. Inside the rails the content has `clamp(16px, 2.2vw, 44px)` padding. Phones (640 px or less): no rails, the gutter alone.
- The page ground spans the whole window: the hatch outside the rails and two soft glows over `#0b0d17` (violet at the top left, `rgba(155,140,255,.20)`; teal at the top right, `rgba(82,224,180,.10)`). The 1 px rails sit on the content box edges and run from the top bar to the footer, whatever the page height. A short page puts the footer at the bottom of the window.
- Top bar: full width with a bottom line, 72 px above 1440 px of window width and 64 px at or below. Brand, nav pill, "Source ↗". The tagline hides at 1180 px or less, the source link on phones. On the map scenes the bar keeps its compact height so those scenes fit 1366 x 768; only its inner width differs.
- Type scale: home title Space Grotesk 500, `clamp(40px, 5vw, 96px)`, line height .98, letter spacing -0.045em; page titles of how, maps and measured `clamp(36px, 3.4vw, 62px)`; lead lines `clamp(16px, 1.1vw, 19px)`; hero body `clamp(16px, 1.05vw, 19px)`, line height 1.6, at most 58ch; buttons 13 px mono capitals, padding 16px 22px.
- Footer and top bar: only real links, and every outside link comes from one list in the code (`web/src/scenes/links.ts`). Outside links open in a new tab with `rel="noopener noreferrer"` and are plain links: the page makes 0 requests to another origin.
- Announcement bar: above the top bar, 36 px, on the content pages only (it would cost the map scenes their 768), shown only when both rule maps are listed (computed, the rule of their cards). Every number in it is computed.
- Side panel: on how, maps and measured it shows only "On this page" (210 px, sticky). No page list (the top nav has it), no panel on home.
- The footer is on the four content pages and nowhere else: not on a map scene, the lab or the code area. It carries no name.
- Map cards: the preview on top (16:10) with a count label ("323 cafés · 2,096 pairs") computed from the loaded map; three per row above 980 px, two at 980 px or less, one on phones.

## Map

- Atoms glow teal `#5dcaa5`. Glow strength = how often the atom was picked in the shots. Soft blur.
- No flashing for effect. The one exception is the shot replay: an atom kept in a replayed shot brightens for a moment, because that shot really kept it. Flashes stay on the small atoms, never a large area or the whole screen. An atom flashes at most 3 times a second (the usual safe limit for flashing), and never with `prefers-reduced-motion`.
- Channels use colour AND shape, for colour blind users:
  - 1: purple circle
  - 6: amber `#ef9f27` triangle
  - 11: teal square
  - 5 GHz only: hollow grey circle
- Tiles are dashed "stitch" outlines (the Frankenstein nod), shown only while the atoms work on them.
- Conflict lines are very thin and dim. They are background.

## Scoreboard

- The 4 cards look exactly the same. No winner colour, no crown, no glow on the hybrid.
- The quantum share bar is the same teal on all cards.

## Type and shape

- Two fonts, self-hosted from the site: Space Grotesk (400 and 500) for the wordmark and headings, JetBrains Mono (400 and 500) for the lab, the code area, buttons, the nav, eyebrows, map tags, the tag line and readouts.
- Body text stays in the system ui stack. Behind Space Grotesk: the system ui stack. Behind JetBrains Mono: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`. `font-display: swap`.
- The font files are woff2 in `web/public/fonts/`, latin and latin-ext, with their OFL licences. No request to another host, ever.
- Buttons and the nav: JetBrains Mono capitals, 12 px, letter spacing 0.08em. Eyebrows the same, in teal, with a small dot.
- Two weights only: 400 and 500.
- Numbers use tabular figures.
- Rounded corners: 10 px for glass and buttons, 12 px for cards, 14 px for plates.

## Motion

- Motion may be rich when it shows real data: the atoms of a group, their blockade halos, the laser sweep while a group is simulated, the replay of the real shots, the glow building up to the real frequency. It is never decoration, and it never shows made-up data: no extra shots, no invented frequencies, no halo on a point that is not on the atoms.
- Scene changes: the outgoing scene fades out while it scales down slightly (to 0.98) and blurs, about 260 ms. The parts of the new scene come in one after another, each fading in while it rises about 14 px, about 460 ms each, 60 ms apart, ease-out, no bounce or overshoot.
- A map card opens its map with a container transform: the card preview grows into the map box, about 520 ms, same ease-out.
- No clicks while a transition runs.
- A picked point locks in with a small pulse. Its neighbours fade out.
- The map opening, the first time a map opens in a visit from a card or the map switcher: the background draws from the centre outward (about 0.7 s), the points fade in from 0.6 s with a small teal ring that grows and fades (about 0.6 s), the lines fade in from 1.25 s (about 0.4 s), about 1.7 s in all. A glass caption with the map's real counts. A click or a key skips it and picks nothing. Never on run, results or lab, never from a link.
- The hero replays 100 recorded shots at 2.5 shots a second, once, with a pause button. Each atom brightens only in a shot where it really lit up, and its glow builds up to how often it really lit up.
- Following an atom replays only the recorded shots in which it lit up. Its neighbours get a dashed ring.
- With `prefers-reduced-motion`: no map opening, no replay; the last frame at once.
- With `prefers-reduced-motion`: no pulses, no glow animation, no scene transitions. Show the final state only. This always works, in every scene and in the lab.

## Lab

- Darker than the rest of the app: background `#07080f`, with a faint measurement grid (1 px lines every 24 px, about 6% opacity).
- Monospace labels and readouts (see Type and shape). Small line icons in the palette: flask, sliders, test tubes, gauge.
- Entering it may take about 1 s (the flask fills, three bubbles rise). Calm, no bounce, nothing cartoonish.

## Code area

- The lab's darker look: background `#07080f` with the faint measurement grid. Three columns at 1366 px (examples and challenges, the editor, the atoms with the output and the check), one column on phones.
- Code, line numbers, terminal lines and readouts use JetBrains Mono. No editor library.
- The editor is calm: muted line numbers, the current guide step's lines highlighted with a faint accent band and a bar in the number column (not colour alone). The code has syntax colours in the site's palette (tokens in `style.css`, each at least 4.5:1 on the editor ground and on the highlighted line); the band stays under them and the textarea stays the one real control.
- The atom picture follows the map: teal atoms whose glow is how often they lit up, atom numbers next to the dots, and thin lines between atoms closer than the distance the code gives (no blockade circles: at our pulse they would claim a blockade that is not there).
- The way in is a power button: a dark power screen with the lab's grid, a round "Start Python" button, a small light that is off and "PYTHON · OFF". Python starts only when it is pressed. The press sinks the button slightly, the symbol and the light turn teal with a soft glow, a teal ring fills (about 0.55 s); then the screen comes on like an old monitor, a thin teal line that opens into the terminal. No white flash.
- The boot terminal is honest: one line per real loading step (Python, the Braket SDK, the local AHS simulator, a real warm-up simulation), typed while that step already runs, with a small spinner and the real elapsed time, then "ok" and the measured time. Then the limits and, in amber, "runs on this device only. this is a simulation." Nothing made up, never "connecting to a quantum computer". A thin teal scan line while it types, the cursor blinks once a second, nothing flashes. Later visits show the lines without typing. A click or a key skips.
- A "PYTHON · ON" pill in the top bar turns Python off: the screen squeezes to a line, then a dot, like an old TV, and the power screen comes back.
- With `prefers-reduced-motion`: no press animation, no monitor line, no typing, no scan line, no squeeze. The lines simply appear as the steps finish.
- Errors and checks are plain sentences first, with the original Python line small under them.

## Words

- Plain English, short sentences, no hype.
- Say "simulation", not "quantum computer".

## Brand

- The mark: one atom's blockade. A dashed ring in accent purple at about 55% around a lit teal atom, a dark outlined atom inside the ring (it can't light up) and a second lit teal atom outside it. Flat fills, no glow: it is a symbol, not data. Also the favicon.
- The wordmark: "AtomMap" in Space Grotesk 500, about 21 px (17 px on the map scenes).
- The tag line: "SIMULATED ATOMS · REAL MAPS", JetBrains Mono capitals, muted.
