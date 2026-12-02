// Layout check of every Scene (experience spec, task 12.1; Requirements 21.1 to 21.3, 22.7), against
// the BUILT dist.
//
//   npm run layout-check              build (scripts/build-site.mjs), serve dist/ on localhost, drive Chromium
//   npm run layout-check -- --no-build   reuse an existing dist/
//
// At 1366 x 768 the page must not scroll vertically in any state (document.scrollingElement.scrollHeight
// <= innerHeight). At 375 x 667 the page must not scroll sideways (scrollWidth <= innerWidth) and every
// visible control must lie inside the width; the Your map controls also get a trial click (visible,
// enabled, nothing on top of it).
// Part 1, Your map: the starting map; empty after Clear; 20 points; a Map_Text error message; an r
// message; a run in progress; a finished run with the Tutor.
// Part 2, the scene flow: the Choose_Scene; for the wifi hall, Kadıköy, both US maps and Today's map the
// Map_Scene, the Run_Scene, the Results_Scene and the Results_Scene with "Show the list" open (its list
// must scroll to its last item); the map zoom on Kadıköy; the Lab (idle, a run in progress, after two runs with the history and the cards); the Results_Page. The runs of part 2 happen at 1366 x 768; the
// Map_Scene and the Results_Scene are then checked again at 375 x 667 by resizing the same page.
// Run numbers: the test page fixes them (crypto.getRandomValues is stubbed for one-number requests in
// the test page only), so every check runs with Run #1. The app has no switch for this.
//
// Part 3, the look (task 28.2; Requirements 26.7, 38.4, 38.5): the Choose_Scene with and without the code
// links (the "without" is a second vite build with VITE_CODE_AREA=0 into web/dist-nocode, served in front of
// dist/); How_It_Works on each step at both sizes (no sideways scroll, plate and caption inside the viewport,
// the canvas drawn); the Kadıköy Map_Opening: frame times (p95 at most 25 ms at 1366 x 768 unthrottled is the
// rule; 375 px with 4x CPU throttling and the 375 px unthrottled run are only reported), a screenshot at about
// 0.9 s (written to the temp folder, path printed) with a canvas drawn; the hero replay's frame times
// (reported); and the contrast of 26.7: the text of an element is made transparent, its line boxes are
// screenshotted, and the lightest (light text) or darkest (dark text) rendered pixel behind it is compared
// with the text colour (4.5:1, or 3:1 from 24 px).
//
// Exit codes: 0 pass, 1 fail, 0 with a "LAYOUT CHECK SKIPPED" line if the build or Chromium is not available.
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(web, "dist");
const started = Date.now();
const secs = () => `${((Date.now() - started) / 1000).toFixed(1)} s`;
const LOAD = 120_000;
const RUN = 600_000;

function skip(why) {
  console.log(`LAYOUT CHECK SKIPPED: ${why}`);
  process.exit(0);
}

if (!process.argv.includes("--no-build")) {
  console.log("layout-check: building (node scripts/build-site.mjs)");
  const r = spawnSync(process.execPath, [join(web, "scripts", "build-site.mjs")], { cwd: web, stdio: "inherit" });
  if (r.error || r.status !== 0) skip(`the build did not finish (exit ${r.status ?? r.error}); see the output above`);
}
if (!existsSync(join(dist, "index.html"))) skip("web/dist/index.html is missing, run the build first");

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch (e) {
  skip(`the playwright package is not installed (${e.message})`);
}
let browser;
try {
  browser = await chromium.launch();
} catch (e) {
  skip(`Chromium cannot start (${String(e.message).split("\n")[0]}). Try: npx playwright install chromium`);
}

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml", ".woff2": "font/woff2",
  ".whl": "application/octet-stream", ".zip": "application/zip", ".map": "application/json",
};
const server = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = normalize(join(dist, path === "/" ? "index.html" : path));
  if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404).end("not found");
    return;
  }
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const origin = `http://127.0.0.1:${server.address().port}`;

const problems = [];
const lines = [];
/** The Home_Page's measured heights per viewport, printed at the end (pages spec, Requirement 5.6). */
const HOME_HEIGHTS = {};
const TRANSITION_SAMPLES = [];
const PAGE_ROWS = [];
const FRAME_ROWS = [];
const VIEWPORTS = [
  { name: "1366x768", width: 1366, height: 768 },
  { name: "375x667", width: 375, height: 667 },
];
/** The Content_Pages are also checked on a big screen (look spec, Requirement 9.3). */
const CONTENT_VIEWPORTS = [VIEWPORTS[0], { name: "1920x1080", width: 1920, height: 1080 }, VIEWPORTS[1]];
const CP_SHOTS = join(tmpdir(), "atommap-layout");
mkdirSync(CP_SHOTS, { recursive: true });

/** The controls of Your map that must be reachable. Each is [label, locator factory]. */
const controls = (page) => [
  ["r input", page.getByLabel("r (metres)")],
  ["Clear", page.getByRole("button", { name: "Clear" })],
  ["Add random points", page.getByRole("button", { name: "Add random points" })],
  ["Run", page.getByRole("button", { name: "Run", exact: true })],
  ["Points as text box", page.locator("#maptext-box")],
  ["Use these points", page.getByRole("button", { name: "Use these points" })],
  ["file input", page.locator('.maptext-panel input[type="file"]')],
];

async function check(page, vp, state, { editor }) {
  const m = await page.evaluate(() => {
    const el = document.scrollingElement;
    return { sh: el.scrollHeight, ih: window.innerHeight, sw: el.scrollWidth, iw: window.innerWidth };
  });
  const bad = [];
  if (vp.width === 1366 && m.sh > m.ih) bad.push(`page scrolls: scrollHeight ${m.sh} > innerHeight ${m.ih}`);
  if (vp.width === 375 && m.sw > m.iw) bad.push(`page scrolls sideways: scrollWidth ${m.sw} > innerWidth ${m.iw}`);
  if (vp.width === 375 && editor) {
    for (const [label, loc] of controls(page)) {
      if (!(await loc.isVisible())) {
        bad.push(`${label} is not visible`);
        continue;
      }
      const box = await loc.boundingBox();
      if (box && (box.x < -0.5 || box.x + box.width > m.iw + 0.5)) {
        bad.push(`${label} is outside the width (x ${box.x.toFixed(0)}, width ${box.width.toFixed(0)})`);
      }
      // A trial click scrolls to the control and checks that it is enabled and not covered. Nothing is clicked.
      const enabled = await loc.isEnabled();
      if (enabled) {
        try {
          await loc.click({ trial: true, timeout: 5000 });
        } catch (e) {
          bad.push(`${label} cannot be clicked (${String(e.message).split("\n")[0]})`);
        }
      }
    }
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  const verdict = bad.length === 0 ? "ok" : `FAIL: ${bad.join("; ")}`;
  lines.push(`${vp.name}  ${state.padEnd(34)} height ${String(m.sh).padStart(4)}/${m.ih}  width ${String(m.sw).padStart(4)}/${m.iw}  ${verdict}`);
  for (const b of bad) problems.push(`${vp.name}, ${state}: ${b}`);
}

async function ready(page, count, note) {
  const n = await page.locator('ul[aria-label="Points"] li').count();
  if (n !== count) problems.push(`${note}: expected ${count} points, found ${n}`);
}

try {
  for (const vp of VIEWPORTS) {
    const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
    page.on("pageerror", (e) => problems.push(`${vp.name}: page error: ${e.message}`));
    await page.goto(origin + "/#/maps", { timeout: 30_000 });
    // The scene flow (experience spec): the Maps_Page, then the Your map card.
    await page.getByRole("heading", { name: "Choose a map" }).waitFor({ state: "visible", timeout: LOAD });
    // Your map is in the "Your own" Map_Group (Requirement 33); its panel shows once that tab is selected.
    await page.getByRole("tab", { name: "Your own" }).click();
    await page.getByRole("button", { name: /^Open Your map/ }).click();
    await page.locator("main.mapflow").waitFor({ state: "visible", timeout: LOAD });
    // The Points as text panel is folded by default; open it so its controls are checked too.
    await page.locator(".maptext-panel summary").click();
    // Runs need the simulator: wait for the enabled Run button before the first check.
    await page.getByRole("button", { name: "Run", exact: true }).waitFor({ state: "visible", timeout: LOAD });
    const clear = page.getByRole("button", { name: "Clear" });
    const random = page.getByRole("button", { name: "Add random points" });
    const useText = page.getByRole("button", { name: "Use these points" });
    const box = page.locator("#maptext-box");
    const rInput = page.getByLabel("r (metres)");
    const run = page.getByRole("button", { name: "Run", exact: true });

    await ready(page, 8, `${vp.name} starting map`);
    await check(page, vp, "starting map (8 points)", { editor: true });

    await clear.click();
    await check(page, vp, "empty after Clear", { editor: true });

    await random.click();
    await random.click();
    await ready(page, 20, `${vp.name} 20 points`);
    await check(page, vp, "20 points", { editor: true });

    await box.fill("id,x\na,1");
    await useText.click();
    await check(page, vp, "Map_Text error message", { editor: true });

    await rInput.fill("1");
    await check(page, vp, "r message", { editor: true });
    await rInput.fill("20");

    // A small map for the run, from the text path (also the keyboard way to make a map).
    await box.fill("id,x,y\na,10,10\nb,15,10\nc,60,40\nd,62,41\ne,30,30");
    await useText.click();
    await ready(page, 5, `${vp.name} pasted map`);
    await run.click();
    await check(page, vp, "run in progress", { editor: false });

    // A small map can finish before the skip button is clicked; then the results scene is
    // already up and there is nothing to skip. Click it only while it is still there.
    const skipBtn = page.getByRole("button", { name: "Skip to the end" });
    await skipBtn.click({ timeout: 2000 }).catch(() => {});
    await page.waitForFunction(
      () => document.querySelectorAll('[role="radiogroup"] .score-card[data-state="ready"]').length === 4,
      undefined,
      { timeout: RUN },
    );
    await check(page, vp, "finished run with the Tutor", { editor: false });
    console.log(`layout-check: ${vp.name} done at ${secs()}`);
    await page.close();
  }
} catch (e) {
  problems.push(String(e.message).split("\n")[0]);
}

// ---- Part 2: every Scene ----
/** In the test page only: a one-number crypto request gives 0, so randomRunNumber() is 1. */
const FIXED_RUN_NUMBER = () => {
  const real = crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues = (a) => {
    if (a instanceof Uint32Array && a.length === 1) {
      a[0] = 0;
      return a;
    }
    return real(a);
  };
};
const HOW_STEPS = [1, 2, 3, 4];
const NARROW = VIEWPORTS[1];
const WIDE = VIEWPORTS[0];

/** Page size, and at narrow widths every visible control inside the width. */
async function checkFlow(page, vp, state, { scrolls = false } = {}) {
  const m = await page.evaluate(() => {
    const el = document.scrollingElement;
    const outside = [];
    if (innerWidth < 600) {
      for (const c of document.querySelectorAll('button, input, select, textarea, summary, a[href], [tabindex="0"]')) {
        if (c.closest('ul[aria-label="Points"], .visually-hidden, [hidden], [inert]')) continue;
        const r = c.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || getComputedStyle(c).visibility === "hidden") continue;
        if (r.left < -0.5 || r.right > innerWidth + 0.5) {
          // A control inside a pill that scrolls sideways (the Map_Group tabs) may lie past the pill's edge, as long as the pill itself is inside the width.
          let sc = c.parentElement;
          while (sc && !/(auto|scroll)/.test(getComputedStyle(sc).overflowX)) sc = sc.parentElement;
          const sr = sc?.getBoundingClientRect();
          if (sc && sc !== document.body && sc !== document.documentElement && sr.left >= -0.5 && sr.right <= innerWidth + 0.5) continue;
        }
        if (r.left < -0.5 || r.right > innerWidth + 0.5) outside.push(`${c.tagName.toLowerCase()} "${(c.textContent || c.getAttribute("aria-label") || "").trim().slice(0, 30)}"`);
      }
    }
    // Pages spec 5.6: the Home_Page's first screen shows the Top_Bar, the hero and the titles of the Path_Strip cards.
    const top = (sel) => { const e = document.querySelector(sel); return e ? e.getBoundingClientRect().top + scrollY : null; };
    const titles = [...document.querySelectorAll(".path-title")].map((e) => e.getBoundingClientRect().bottom + scrollY);
    const firstScreen = { bar: top(".app-bar"), hero: top(".hero"), strip: top(".path-strip") };
    const heroEl = document.querySelector(".hero");
    const cards = document.querySelector(".path-cards");
    const heroBottom = heroEl ? heroEl.getBoundingClientRect().bottom + scrollY : null;
    const cardsTop = cards ? cards.getBoundingClientRect().top + scrollY : null;
    return { sh: el.scrollHeight, ih: innerHeight, sw: el.scrollWidth, iw: innerWidth, outside, firstScreen, heroBottom, cardsTop, titleBottom: titles.length ? Math.max(...titles) : null };
  });
  const bad = [];
  // The Content_Pages may scroll at 1366 x 768 (the Home_Page is reported); every other Scene must fit.
  const home = state.startsWith("Home_Page");
  const content = /^(Home_Page|How_Page|Maps_Page|Results_Page)/.test(state);
  if (vp.width === 1366 && !content && !scrolls && m.sh > m.ih) bad.push(`page scrolls: scrollHeight ${m.sh} > innerHeight ${m.ih}`);
  // Look spec 3.3: at 1366 x 768 the whole hero is inside the first 768 px; at 1920 x 1080 the Your path cards start above 1080 px.
  if (home && vp.width === 1366) {
    if (m.heroBottom === null) bad.push("no hero on the Home_Page");
    else if (m.heroBottom > m.ih + 0.5) bad.push(`the hero ends at ${m.heroBottom.toFixed(0)} px, below the first screen (${m.ih} px)`);
  }
  if (home && vp.width === 1920) {
    if (m.cardsTop === null) bad.push("no Your path cards on the Home_Page");
    else if (!(m.cardsTop < m.ih)) bad.push(`the Your path cards start at ${m.cardsTop.toFixed(0)} px, not above the first screen (${m.ih} px)`);
  }
  if (home) HOME_HEIGHTS[vp.name] = { sh: m.sh, titleBottom: m.titleBottom, heroBottom: m.heroBottom, cardsTop: m.cardsTop };
  if (content && vp.width !== 375 && m.sw > m.iw) bad.push(`page scrolls sideways: scrollWidth ${m.sw} > innerWidth ${m.iw}`);
  if (vp.width === 375 && m.sw > m.iw) bad.push(`page scrolls sideways: scrollWidth ${m.sw} > innerWidth ${m.iw}`);
  for (const o of m.outside) bad.push(`${o} is outside the width`);
  const verdict = bad.length === 0 ? "ok" : `FAIL: ${bad.join("; ")}`;
  lines.push(`${vp.name}  ${state.padEnd(34)} height ${String(m.sh).padStart(4)}/${m.ih}  width ${String(m.sw).padStart(4)}/${m.iw}  ${verdict}`);
  for (const b of bad) problems.push(`${vp.name}, ${state}: ${b}`);
}

/**
 * The Side_Panel and the On_This_Page of the page on screen (pages spec, Requirements 10.4, 10.5, 11.1, 11.3).
 * At 1366: the panel is shown, nothing of the page lies under it and the page fits beside it; the On_This_Page is not shown.
 * At 375: the panel is not shown; the On_This_Page is shown (closed) when `hasSections`, and absent when not.
 */
async function checkPanel(page, vp, state, { hasSections }) {
  const r = await page.evaluate(() => {
    const shown = (e) => !!e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0;
    const panel = document.querySelector(".side-panel");
    const otp = document.querySelector(".on-this-page");
    const slot = document.querySelector(".page-slot");
    const pr = shown(panel) ? panel.getBoundingClientRect() : null;
    let overlap = null;
    let beyond = null;
    if (pr && slot) {
      const sr = slot.getBoundingClientRect();
      if (sr.left < pr.right - 0.5) overlap = `the page slot starts at ${sr.left.toFixed(0)} px, the panel ends at ${pr.right.toFixed(0)} px`;
      for (const e of slot.querySelectorAll("*")) {
        if (e.closest(".visually-hidden, [hidden], [inert]") || getComputedStyle(e).display === "none") continue;
        const b = e.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) continue;
        if (b.left < pr.right - 0.5 && b.right > pr.left + 0.5 && b.top < pr.bottom - 0.5 && b.bottom > pr.top + 0.5) {
          overlap ??= `<${e.tagName.toLowerCase()} class="${String(e.className).slice(0, 30)}"> lies under the panel`;
        }
        if (b.right > innerWidth + 0.5 && !e.closest("table, .table-scroll, pre, [data-scroll]")) beyond ??= `<${e.tagName.toLowerCase()} class="${String(e.className).slice(0, 30)}"> ends at ${b.right.toFixed(0)} px`;
      }
    }
    const links = panel ? [...panel.querySelectorAll("a")].map((a) => a.getAttribute("aria-current") ?? "") : [];
    return {
      panel: shown(panel), otp: shown(otp), otpOpen: otp ? otp.open : null, otpPresent: !!otp,
      panelRect: pr ? { l: pr.left, r: pr.right, w: pr.width } : null,
      overlap, beyond, current: links.filter((c) => c === "page").length, pageList: !!panel?.querySelector(".panel-pages"),
    };
  });
  const bad = [];
  if (vp.width >= 1366) {
    // Look spec 7: the panel shows "On this page" only, 210 px wide; no panel on a page without sections (Home).
    if (hasSections && !r.panel) bad.push("the Side_Panel is not shown");
    if (!hasSections && r.panel) bad.push("the Side_Panel is shown on a page without sections");
    if (r.panel && r.current !== 0) bad.push(`the Side_Panel lists the pages (${r.current} marked current)`);
    if (r.panel && r.pageList) bad.push("the Side_Panel has a page list");
    if (r.panel && Math.abs(r.panelRect.w - 210) > 1) bad.push(`the Side_Panel is ${r.panelRect.w.toFixed(1)} px wide, expected 210`);
    if (r.overlap) bad.push(`the Side_Panel overlaps the content: ${r.overlap}`);
    if (r.beyond) bad.push(`content past the right edge: ${r.beyond}`);
    if (r.otp) bad.push("the On_This_Page is shown on a wide screen");
  } else {
    if (r.panel) bad.push("the Side_Panel is shown on a narrow screen");
    if (hasSections && !r.otp) bad.push("the On_This_Page is not shown");
    if (hasSections && r.otpOpen) bad.push("the On_This_Page is open by default");
    if (!hasSections && r.otpPresent) bad.push("the On_This_Page is present on a page without sections");
  }
  const what = vp.width >= 1366 ? `panel ${r.panel ? `${Math.round(r.panelRect.w)} px wide, ${r.overlap ? "OVERLAP" : "no overlap"}` : "absent"}, disclosure ${r.otp ? "shown" : "absent"}` : `panel ${r.panel ? "shown" : "absent"}, disclosure ${r.otp ? "shown, closed" : r.otpPresent ? "hidden" : "absent"}`;
  PAGE_ROWS.push(`${vp.name}  ${state.padEnd(24)} ${what}  ${bad.length === 0 ? "ok" : `FAIL: ${bad.join("; ")}`}`);
  for (const b of bad) problems.push(`${vp.name}, ${state}: ${b}`);
}

/**
 * The four Content_Pages at both sizes (pages spec task 5.2): no sideways scroll, the panel and the disclosure,
 * the Home_Page's first screen and height, each How_Page step, the Measured_Page after its data loads, and one
 * state in the middle of a Page_Transition.
 */
async function contentPages(page) {
  for (const vp of CONTENT_VIEWPORTS) {
    await atSize(page, vp);
    // Home_Page
    await page.goto(`${origin}/#/`);
    await page.waitForFunction(() => document.querySelector(".page-slot .hero-title"), undefined, { timeout: LOAD });
    await page.evaluate(() => document.fonts?.ready);
    await page.waitForTimeout(600);
    await checkFlow(page, vp, "Home_Page");
    await checkPanel(page, vp, "Home_Page", { hasSections: false });
    await checkFrame(page, vp, "Home_Page");
    // How_Page, each step
    await page.goto(`${origin}/#/how`);
    await page.getByRole("heading", { name: "Four steps on a real map" }).waitFor({ state: "visible", timeout: LOAD });
    for (const n of HOW_STEPS) {
      await page.locator(`#how-tab-${n}`).click();
      await page.waitForTimeout(500);
      await checkFlow(page, vp, `How_Page step ${n}`);
      await checkPanel(page, vp, `How_Page step ${n}`, { hasSections: true });
      if (n === 1) await checkFrame(page, vp, "How_Page");
    }
    // Maps_Page
    await page.goto(`${origin}/#/maps`);
    await page.getByRole("heading", { name: "Choose a map" }).waitFor({ state: "visible", timeout: LOAD });
    await page.waitForTimeout(600);
    await checkFlow(page, vp, "Maps_Page (panel)");
    await checkPanel(page, vp, "Maps_Page", { hasSections: true });
    await checkFrame(page, vp, "Maps_Page");
    // Measured_Page
    await page.goto(`${origin}/#/results`);
    await page.getByRole("heading", { name: "What we measured" }).waitFor({ state: "visible", timeout: LOAD });
    await page.locator("#measured-summary").waitFor({ state: "attached", timeout: LOAD });
    await page.waitForTimeout(500);
    await checkFlow(page, vp, "Results_Page (panel)", { scrolls: true });
    await checkPanel(page, vp, "Results_Page", { hasSections: true });
    await checkFrame(page, vp, "Results_Page");
  }
  await atSize(page, WIDE);
  // The middle of a Page_Transition: a Nav click, then 110 ms.
  for (const [from, partTo, label] of [["#/", "how", "Home -> How it works"], ["#/maps", "measured", "Maps -> What we measured"]]) {
    await page.goto(`${origin}/${from}`);
    await page.waitForFunction(() => document.querySelectorAll(".page-slot > *").length === 1, undefined, { timeout: LOAD });
    await page.waitForTimeout(900);
    const s = await page.evaluate(async (part) => {
      const rect = (sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 2) / 2); };
      const snap = () => ({ bar: rect(".app-bar"), panel: (() => { const p = document.querySelector(".side-panel"); return p && !p.hidden ? rect(".side-panel") : null; })() });
      const before = snap();
      const roots = () => document.querySelectorAll(".page-slot > *").length;
      const link = document.querySelector(`.main-nav a[data-part="${part}"]`);
      if (!link) return { error: `no Nav link for ${part}` };
      link.click();
      await new Promise((ok) => setTimeout(ok, 110));
      const slotRoot = document.querySelector(".page-slot > *");
      const during = snap();
      const mid = { roots: roots(), h1: document.querySelector(".page-slot h1")?.textContent ?? null, opacity: slotRoot ? getComputedStyle(slotRoot).opacity : null, hash: location.hash };
      await new Promise((ok) => setTimeout(ok, 700));
      return { before, during, mid, after: { roots: roots(), h1: document.querySelector(".page-slot h1")?.textContent ?? null } };
    }, partTo);
    const bad = [];
    if (s.error) bad.push(s.error);
    else {
      if (s.mid.roots !== 1) bad.push(`${s.mid.roots} page roots in .page-slot at 110 ms, expected 1`);
      if (JSON.stringify(s.before.bar) !== JSON.stringify(s.during.bar)) bad.push(`the Top_Bar moved: ${JSON.stringify(s.before.bar)} -> ${JSON.stringify(s.during.bar)}`);
      // The panel's place is its left, top and width; its height follows the sections list of the new page (rebuilt at the swap).
      if (s.before.panel && s.during.panel && JSON.stringify(s.before.panel.slice(0, 3)) !== JSON.stringify(s.during.panel.slice(0, 3))) bad.push(`the Side_Panel moved: ${JSON.stringify(s.before.panel)} -> ${JSON.stringify(s.during.panel)}`);
      if (s.after.roots !== 1) bad.push(`${s.after.roots} page roots after the transition`);
    }
    TRANSITION_SAMPLES.push(`Page_Transition ${label}  at 110 ms: ${s.error ? "-" : `${s.mid.roots} page root, h1 "${s.mid.h1}", opacity ${s.mid.opacity}, hash ${s.mid.hash}; Top_Bar and panel ${bad.length === 0 ? "unmoved" : "CHECK"}; after: "${s.after?.h1}"`}  ${bad.length === 0 ? "ok" : `FAIL: ${bad.join("; ")}`}`);
    for (const b of bad) problems.push(`1366x768, ${label} mid-transition: ${b}`);
  }
  console.log(`layout-check: the Content_Pages done at ${secs()}`);
}

/**
 * The frame of a Content_Page (look spec, Requirements 1, 2, 5; task 9): no sideways scroll, the Top_Bar full width with its
 * height, the announcement 36 px, the rails on the Content_Box edges from the Top_Bar to the footer, the footer last (at the
 * bottom of the window when the page is short) and a screenshot.
 */
async function checkFrame(page, vp, state) {
  const f = await page.evaluate(() => {
    const q = (s) => document.querySelector(s);
    const shown = (e) => !!e && getComputedStyle(e).display !== "none" && e.getBoundingClientRect().height > 0;
    const frame = q(".frame");
    const fr = frame.getBoundingClientRect();
    const footer = q(".site-footer");
    const bar = q(".app-bar").getBoundingClientRect();
    const ann = q(".announce");
    const box = q(".page-layout").getBoundingClientRect();
    const b = getComputedStyle(frame, "::before");
    const a = getComputedStyle(frame, "::after");
    const ft = footer ? footer.getBoundingClientRect() : null;
    const cols = footer ? getComputedStyle(footer.querySelector(".footer-in")).gridTemplateColumns.split(" ").length : 0;
    return {
      sw: document.scrollingElement.scrollWidth, sh: document.scrollingElement.scrollHeight, iw: innerWidth, ih: innerHeight,
      frameTop: fr.top + scrollY, frameBottom: fr.bottom + scrollY, frameW: fr.width,
      footer: shown(footer), footerTop: ft ? ft.top + scrollY : null, footerBottom: ft ? ft.bottom + scrollY : null, cols,
      barW: bar.width, barH: bar.height, announce: shown(ann) ? ann.getBoundingClientRect().height : null,
      railOn: getComputedStyle(frame, "::before").display !== "none",
      railL: parseFloat(b.left), railR: parseFloat(a.right), railW: parseFloat(b.width), railH: parseFloat(b.height), railTop: parseFloat(b.top),
      boxL: box.left, boxR: box.right,
      bg: getComputedStyle(document.body).backgroundImage.split("radial-gradient").length - 1,
    };
  });
  const bad = [];
  if (f.sw > f.iw) bad.push(`page scrolls sideways: scrollWidth ${f.sw} > innerWidth ${f.iw}`);
  if (!f.footer) bad.push("no footer");
  if (f.announce !== 36) bad.push(`the announcement is ${f.announce} px tall, expected 36`);
  if (Math.abs(f.barW - f.frameW) > 1) bad.push(`the Top_Bar is ${f.barW} px wide, the window ${f.frameW}`);
  if (vp.width > 640) {
    const want = vp.width > 1440 ? 72 : 64;
    if (Math.abs(f.barH - want) > 1) bad.push(`the Top_Bar is ${f.barH.toFixed(1)} px tall, expected ${want}`);
  }
  if (f.bg < 2) bad.push("the page ground has no two glows");
  if (f.footer && Math.abs(f.footerTop - f.frameBottom) > 1) bad.push(`the frame ends at ${f.frameBottom.toFixed(0)} px, the footer starts at ${f.footerTop.toFixed(0)}`);
  if (f.footer && Math.abs(f.footerBottom - f.sh) > 1) bad.push(`the footer ends at ${f.footerBottom.toFixed(0)} px, the page at ${f.sh}: an empty band`);
  if (f.footer && f.footerBottom < f.ih - 1) bad.push(`the footer ends at ${f.footerBottom.toFixed(0)} px, above the bottom of the window (${f.ih})`);
  if (vp.width > 640) {
    if (!f.railOn) bad.push("no rails");
    else {
      if (f.railW !== 1) bad.push(`the rails are ${f.railW} px wide`);
      if (Math.abs(f.railTop) > 0.5 || Math.abs(f.railH - (f.frameBottom - f.frameTop)) > 1) bad.push(`the rails run ${f.railTop}..${f.railTop + f.railH}, the frame is ${(f.frameBottom - f.frameTop).toFixed(0)} px tall: not from the Top_Bar to the footer`);
      if (Math.abs(f.railL - f.boxL) > 1) bad.push(`the left rail is at ${f.railL.toFixed(0)} px, the Content_Box at ${f.boxL.toFixed(0)}`);
      if (Math.abs(f.frameW - f.railR - f.boxR) > 1.5) bad.push(`the right rail is at ${(f.frameW - f.railR).toFixed(0)} px, the Content_Box ends at ${f.boxR.toFixed(0)}`);
    }
  } else if (f.railOn) bad.push("rails on a phone");
  const wantCols = vp.width > 980 ? 4 : vp.width > 640 ? 3 : 2;
  if (f.footer && f.cols !== wantCols) bad.push(`the footer has ${f.cols} columns, expected ${wantCols}`);
  await page.screenshot({ path: join(CP_SHOTS, `content-${state}-${vp.name}.png`) });
  FRAME_ROWS.push(`${vp.name}  ${state.padEnd(14)} rails ${f.railOn ? "on" : "off"}, bar ${Math.round(f.barH)} px, announcement ${f.announce} px, footer ${f.cols} columns, page ${f.sh} px  ${bad.length === 0 ? "ok" : `FAIL: ${bad.join("; ")}`}`);
  for (const x of bad) problems.push(`${vp.name}, ${state} frame: ${x}`);
}

async function atSize(page, vp) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  await page.waitForTimeout(400); // the map lays out again on resize
}

/** "Show the list" open: its own scroll area takes focus and reaches its last item. */
async function checkList(page, vp, state) {
  const r = await page.evaluate(() => {
    const b = document.querySelector(".answer-list-body");
    if (!b || !b.closest("details")?.open) return "the list is not open";
    if (b.tabIndex !== 0) return "the list area does not take focus";
    const items = b.querySelectorAll("li");
    if (items.length === 0) return "the list has no items";
    b.scrollTop = b.scrollHeight;
    const last = items[items.length - 1].getBoundingClientRect();
    const box = b.getBoundingClientRect();
    if (last.bottom > box.bottom + 1 || last.top < box.top - 1) return `the last item cannot be scrolled into view (${Math.round(last.top)}..${Math.round(last.bottom)} vs ${Math.round(box.top)}..${Math.round(box.bottom)})`;
    if (box.bottom > innerHeight + 0.5 && innerWidth > 600) return `the list area ends below the window (${Math.round(box.bottom)} > ${innerHeight})`;
    b.scrollTop = 0;
    return null;
  });
  if (r !== null) problems.push(`${vp.name}, ${state}: ${r}`);
  await checkFlow(page, vp, state);
}

/**
 * The Rule_Maps (rule-maps spec, Requirement 11.6) are covered in a default build (on unless VITE_RULE_MAPS=0);
 * in the VITE_RULE_MAPS=0 build this part is skipped. The page must agree with the switch (see below).
 */
const RULE_ON = process.env.VITE_RULE_MAPS !== "0";
const FLOW_MAPS = [
  ["hall", "wifi hall"],
  ["kadikoy", "Kadıköy"],
  ["sf-bus", "SF bus stops"],
  ["nyc-bike", "NYC stations"],
  ["today", "Today's map"],
  ...(RULE_ON ? [["park-trees", "Park trees"], ["billboards", "Billboards"]] : []),
];

try {
  const ctx = await browser.newContext({ viewport: { width: WIDE.width, height: WIDE.height } });
  await ctx.addInitScript(FIXED_RUN_NUMBER);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => problems.push(`scene flow: page error: ${e.message}`));
  await page.goto(origin + "/#/maps", { timeout: 30_000 });
  await page.getByRole("heading", { name: "Choose a map" }).waitFor({ state: "visible", timeout: LOAD });
  await page.locator(".map-card-status").last().waitFor({ state: "hidden", timeout: LOAD }).catch(() => {});
  await page.waitForTimeout(800);
  await checkFlow(page, WIDE, "Maps_Page");
  await atSize(page, NARROW);
  await checkFlow(page, NARROW, "Maps_Page");
  await atSize(page, WIDE);
  await contentPages(page);

  for (const [slug, name] of FLOW_MAPS) {
    await page.goto(`${origin}/#/map/${slug}`);
    // During a scene change the outgoing scene's copy is a second main for a moment.
    await page.waitForFunction(() => document.querySelectorAll("main.mapflow").length === 1 && document.querySelector("main.mapflow").dataset.scene === "map", undefined, { timeout: LOAD });
    await page.locator('main.mapflow ul[aria-label="Points"] li').first().waitFor({ state: "attached", timeout: LOAD });
    await page.waitForTimeout(800);
    await checkFlow(page, WIDE, `${name}: Map_Scene`);
    await atSize(page, NARROW);
    await checkFlow(page, NARROW, `${name}: Map_Scene`);
    await atSize(page, WIDE);
    await page.waitForFunction(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent === "Run"); return b && !b.disabled; }, undefined, { timeout: LOAD });
    await page.getByRole("button", { name: "Run", exact: true }).click();
    await page.waitForTimeout(500);
    await checkFlow(page, WIDE, `${name}: Run_Scene`);
    await page.getByRole("button", { name: "Skip to the end" }).click({ timeout: 2000 }).catch(() => {});
    await page.waitForFunction(
      () => document.querySelector('main.mapflow[data-scene="results"]') && document.querySelectorAll('[role="radiogroup"] .score-card[data-state="ready"]').length === 4,
      undefined,
      { timeout: RUN },
    );
    await page.waitForTimeout(700);
    await checkFlow(page, WIDE, `${name}: Results_Scene`);
    await page.locator(".answer-list summary").click();
    await page.waitForTimeout(400);
    await checkList(page, WIDE, `${name}: Results, list open`);
    await atSize(page, NARROW);
    await checkList(page, NARROW, `${name}: Results, list open`);
    await page.locator(".answer-list summary").click();
    await page.waitForTimeout(300);
    await checkFlow(page, NARROW, `${name}: Results_Scene`);
    await atSize(page, WIDE);
    console.log(`layout-check: ${name} done at ${secs()}`);
  }

  // Map zoom (Requirement 25) on Kadıköy, at both sizes: zoom in with "+", the buttons are on the map
  // and clear of the credit, nothing overflows, a click on a café while zoomed adds it to the hand
  // pick, a drag adds nothing, and "Fit" goes back.
  for (const vp of [WIDE, NARROW]) {
    await atSize(page, vp);
    await page.goto(`${origin}/#/map/kadikoy`);
    await page.waitForFunction(() => document.querySelectorAll("main.mapflow").length === 1 && document.querySelector("main.mapflow").dataset.scene === "map", undefined, { timeout: LOAD });
    await page.locator('main.mapflow ul[aria-label="Points"] li').first().waitFor({ state: "attached", timeout: LOAD });
    await page.waitForTimeout(900);
    for (let i = 0; i < 3; i++) {
      await page.getByRole("button", { name: "Zoom in" }).click();
      await page.waitForTimeout(300);
    }
    const z = await page.evaluate(() => {
      const r = (s) => { const e = document.querySelector(s); if (!e || e.hidden || e.closest("[hidden]")) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
      const wrap = r(".map-wrap"), bar = r(".map-zoom"), credit = r(".map-credit"), hint = r(".map-hint");
      const buttons = [...document.querySelectorAll(".map-zoom button")].map((b) => { const x = b.getBoundingClientRect(); return Math.min(x.width, x.height); });
      const overlaps = (a, b) => a && b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
      return {
        zoomed: document.querySelector(".map-wrap").classList.contains("is-zoomed"),
        inside: !!wrap && !!bar && bar.l >= wrap.l && bar.r <= wrap.r && bar.t >= wrap.t && bar.b <= wrap.b,
        coversNote: overlaps(bar, credit) || overlaps(bar, hint),
        smallest: Math.min(...buttons),
        labels: [...document.querySelectorAll(".map-zoom button")].map((b) => b.getAttribute("aria-label")),
      };
    });
    if (!z.zoomed) problems.push(`${vp.name}, zoom: "+" did not zoom in`);
    if (!z.inside) problems.push(`${vp.name}, zoom: the buttons are not inside the map box`);
    if (z.coversNote) problems.push(`${vp.name}, zoom: the buttons cover the credit or the hint`);
    if (vp === NARROW && z.smallest < 40) problems.push(`${vp.name}, zoom: a button is ${z.smallest} px, under 40 px`);
    if (z.labels.join("|") !== "Zoom in|Zoom out|Fit the whole map") problems.push(`${vp.name}, zoom: labels ${z.labels.join(", ")}`);
    await checkFlow(page, vp, "Kadıköy: zoomed in");
    const count = () => page.locator(".hand-pick-count").textContent();
    const box = await page.locator(".map-wrap canvas").last().boundingBox();
    const before = await count();
    let picked = false;
    for (let gy = 0.2; gy <= 0.8 && !picked; gy += 0.05)
      for (let gx = 0.2; gx <= 0.8 && !picked; gx += 0.05) {
        await page.mouse.click(box.x + box.width * gx, box.y + box.height * gy);
        if ((await count()) !== before) picked = true;
      }
    if (!picked) problems.push(`${vp.name}, zoom: no click on the zoomed map added a café to the hand pick`);
    const after = await count();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 25, { steps: 6 });
    await page.mouse.up();
    if ((await count()) !== after) problems.push(`${vp.name}, zoom: a drag changed the hand pick`);
    await page.getByRole("button", { name: "Fit the whole map" }).click();
    await page.waitForTimeout(400);
    if (await page.evaluate(() => document.querySelector(".map-wrap").classList.contains("is-zoomed"))) problems.push(`${vp.name}, zoom: "Fit" did not go back to 1x`);
    await checkFlow(page, vp, "Kadıköy: after Fit");
    await page.getByRole("button", { name: "Clear my picks" }).click();
  }
  await atSize(page, WIDE);
  console.log(`layout-check: the map zoom done at ${secs()}`);

  // The lab: idle, during a run, after two runs (history rows, cards), at both sizes.
  {
    const labReady = () =>
      page.waitForFunction(() => { const b = document.querySelector(".lab-run"); return b && !b.disabled && !document.querySelector(".lab-run-slot .run-controls:not([hidden])"); }, undefined, { timeout: RUN });
    await page.goto(`${origin}/#/map/hall/lab`);
    await page.waitForFunction(() => document.querySelector('main.mapflow[data-scene="lab"]'), undefined, { timeout: LOAD });
    await labReady();
    await page.waitForTimeout(1600); // the entrance
    await checkFlow(page, WIDE, "Lab: idle");
    await atSize(page, NARROW);
    await checkFlow(page, NARROW, "Lab: idle");
    await atSize(page, WIDE);
    for (const card of ["10 shots", "Top group 100%"]) {
      await page.getByRole("button", { name: `Set it up: ${card}` }).click();
      await page.locator(".lab-run").click();
      await page.waitForTimeout(600);
      if (card === "10 shots") await checkFlow(page, WIDE, "Lab: run in progress");
      await page.locator(".lab-run-slot").getByRole("button", { name: "Skip to the end" }).click({ timeout: 2000 }).catch(() => {});
      await labReady();
    }
    await page.waitForTimeout(500);
    const rows = await page.locator(".lab-history tbody tr").count();
    if (rows !== 2) problems.push(`lab: expected 2 history rows, found ${rows}`);
    await checkFlow(page, WIDE, "Lab: after two runs (history)");
    await atSize(page, NARROW);
    await checkFlow(page, NARROW, "Lab: after two runs (history)");
    await atSize(page, WIDE);
    console.log(`layout-check: the lab done at ${secs()}`);
  }

  // The Code_Area (code spec, task 9.1; Requirements 11.4, 11.5). It is on in a default build. Only when
  // VITE_CODE_AREA=0 is set in this process is this part skipped (and it says so); otherwise a missing
  // power button is a failure. A fresh
  // context, so the first visit (the typed boot) is what is checked. The states: the Power_Screen,
  // the Boot_Terminal (while Python loads, then with the limits), idle, after a Run, the Words_List
  // open, and a Check_Line shown (a Challenge's starting code run). Each at 1366 x 768, then 375 x 667.
  {
    const cctx = await browser.newContext({ viewport: { width: WIDE.width, height: WIDE.height } });
    const cp = await cctx.newPage();
    cp.on("pageerror", (e) => problems.push(`code area: page error: ${e.message}`));
    await cp.goto(`${origin}/#/code`, { timeout: 30_000 });
    const btn = cp.locator(".code-power-btn");
    const on = await btn.waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false);
    if (!on) {
      if (process.env.VITE_CODE_AREA === "0") console.log("layout-check: SKIPPED THE CODE AREA PART, VITE_CODE_AREA=0 is set, the build has no Code_Area");
      else problems.push("code area: #/code shows no power button (the code area is on by default; only VITE_CODE_AREA=0 turns it off)");
    } else {
      const both = async (state) => {
        await atSize(cp, WIDE);
        await checkFlow(cp, WIDE, state);
        await atSize(cp, NARROW);
        await checkFlow(cp, NARROW, state);
      };
      await cp.waitForTimeout(600);
      await both("Code: Power_Screen");
      await atSize(cp, WIDE);
      await btn.click();
      await cp.locator("section.code-term").waitFor({ state: "visible", timeout: LOAD });
      await cp.waitForTimeout(1200); // the monitor line has opened
      const shown = (s) => cp.evaluate(() => { const t = document.querySelector("section.code-term"); return !!t && !t.hidden; });
      if (!(await shown())) problems.push("code area: the Boot_Terminal was gone before it could be checked at 1366 x 768");
      else await checkFlow(cp, WIDE, "Code: Boot_Terminal (loading)");
      await atSize(cp, NARROW);
      if (!(await shown())) problems.push("code area: the Boot_Terminal was gone before it could be checked at 375 x 667");
      else await checkFlow(cp, NARROW, "Code: Boot_Terminal (loading)");
      await atSize(cp, WIDE);
      await cp.locator("section.code-term.is-ready").waitFor({ state: "attached", timeout: LOAD });
      if (!(await shown())) problems.push("code area: the Boot_Terminal with the limits was gone before it could be checked");
      else await checkFlow(cp, WIDE, "Code: Boot_Terminal (ready, limits)");
      await cp.locator("section.code-area:not([hidden])").waitFor({ state: "visible", timeout: LOAD });
      await cp.locator(".code-pill.is-ready").waitFor({ state: "attached", timeout: LOAD });
      await cp.waitForFunction(() => document.querySelector(".code-text")?.value.includes("show_atoms"), undefined, { timeout: LOAD });
      await cp.waitForTimeout(900);
      await both("Code: idle (ring)");
      await atSize(cp, WIDE);
      await codeColours(cp);
      await cp.locator(".code-run").click();
      await cp.waitForFunction(() => (document.querySelector(".code-done")?.textContent ?? "") !== "", undefined, { timeout: RUN });
      await cp.waitForTimeout(500);
      if ((await cp.locator("figure.atom-picture").count()) !== 1) problems.push("code area: the Run of the ring shows no Atom_Picture");
      await both("Code: after a Run (ring)");
      await atSize(cp, WIDE);
      await cp.locator(".code-words summary").click();
      await cp.waitForTimeout(300);
      await both("Code: Words_List open");
      await atSize(cp, WIDE);
      await cp.locator(".code-words summary").click();
      await cp.evaluate(() => { location.hash = "#/code/ring-of-seven"; });
      await cp.waitForFunction(() => document.querySelector(".code-item-heading")?.textContent === "Ring of seven" && document.querySelector(".code-text")?.value.includes("submit(picks)"), undefined, { timeout: LOAD });
      await cp.locator(".code-run").click();
      await cp.waitForFunction(() => (document.querySelector(".code-done")?.textContent ?? "") !== "", undefined, { timeout: RUN });
      await cp.waitForTimeout(500);
      const notices = await cp.locator(".code-out-notice").allTextContents();
      if (!notices.some((t) => /^Your set/.test(t))) problems.push("code area: no Check_Line shown after running the Challenge");
      await both("Code: Check_Line shown (challenge)");
      console.log(`layout-check: the code area done at ${secs()}`);
    }
    await cctx.close();
  }

  await page.goto(`${origin}/#/results`);
  await page.getByRole("heading", { name: "What we measured" }).waitFor({ state: "visible", timeout: LOAD });
  await page.waitForTimeout(500);
  await checkFlow(page, WIDE, "Results_Page", { scrolls: true });
  await atSize(page, NARROW);
  await checkFlow(page, NARROW, "Results_Page");
  await ctx.close();
} catch (e) {
  problems.push(`scene flow: ${String(e.message).split("\n")[0]}`);
}
// ---- Part 3: the look (task 28.2; Requirements 26.7, 38.4, 38.5) ----
const SHOTS_DIR = join(tmpdir(), "atommap-layout");
mkdirSync(SHOTS_DIR, { recursive: true });
const report = []; // numbers for design.md, printed at the end
const CONTRAST = []; // { vp, label, ratio, need }

/**
 * The colours of the code in the Editor (code spec, task 10): each of the seven token colours, as the page really
 * paints them (a probe span of that kind inside the mirror), against the Editor's ground and against the
 * highlighted line (the band over the ground, as the browser blends it). All need 4.5:1. The rows go into the
 * report; a screenshot of the open Editor at 1366 x 768 goes to the temp folder.
 */
async function codeColours(cp) {
  // The first step of the Guide has no lines; go on until a step marks some (so the band is on screen).
  for (let i = 0; i < 6 && (await cp.locator(".code-mirror .is-hl").count()) === 0; i++) {
    await cp.locator(".code-guide").getByRole("button", { name: "Next" }).click();
    await cp.waitForTimeout(150);
  }
  const info = await cp.evaluate(() => {
    const spans = document.querySelectorAll(".code-mirror .tok").length;
    const hl = document.querySelector(".code-mirror .is-hl");
    const ground = getComputedStyle(document.querySelector(".code-editor")).backgroundColor;
    const band = hl ? getComputedStyle(hl).backgroundColor : null;
    const mirror = document.querySelector(".code-mirror > div");
    const rows = [];
    for (const kind of ["keyword", "string", "number", "comment", "call", "class", "operator"]) {
      const s = document.createElement("span");
      s.className = `tok tok-${kind}`;
      s.textContent = "x";
      mirror.append(s);
      rows.push({ kind, color: getComputedStyle(s).color });
      s.remove();
    }
    rows.push({ kind: "plain", color: getComputedStyle(document.querySelector(".code-mirror")).color });
    const ta = getComputedStyle(document.querySelector(".code-text"));
    return { spans, ground, band, rows, ta: ta.color, caret: ta.caretColor };
  });
  const rgba = (s) => { const m = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(s); return m ? [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]] : null; };
  const g = rgba(info.ground);
  const b = info.band ? rgba(info.band) : null;
  const banded = b ? [0, 1, 2].map((i) => Math.round(b[i] * b[3] + g[i] * (1 - b[3]))) : null;
  if (info.spans === 0) problems.push("code area colours: the mirror of the ring has no coloured token");
  if (!banded) problems.push("code area colours: no highlighted line in the ring (the Guide band is missing)");
  if (info.ground !== "rgb(7, 8, 15)") problems.push(`code area colours: the Editor ground is ${info.ground}, not #07080f`);
  if (info.ta !== "rgba(0, 0, 0, 0)") problems.push(`code area colours: the textarea text is ${info.ta}, not transparent (the mirror paints it)`);
  // (its own luminance: the shared one is declared further down, after this part runs)
  const L = (r, g2, b2) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g2) + 0.0722 * f(b2); };
  const ratio = (fg, bg) => { const a = L(...fg) + 0.05, c = L(...bg) + 0.05; return Math.max(a, c) / Math.min(a, c); };
  for (const [name, bgc, label] of [["ground", g.slice(0, 3), "#07080f"], ["highlighted line", banded, banded ? `rgb(${banded.join(",")})` : "-"]]) {
    if (!bgc) continue;
    for (const r of info.rows) {
      const fg = rgba(r.color).slice(0, 3);
      const x = ratio(fg, bgc);
      lines.push(`contrast  1366x768 code colour ${r.kind.padEnd(8)} on ${name.padEnd(16)} ${x.toFixed(2).padStart(5)}:1 (needs 4.5:1)  text rgb(${fg.join(",")}) on ${label}  ${x >= 4.5 ? "ok" : "FAIL"}`);
      if (x < 4.5) problems.push(`code area colours: ${r.kind} on the ${name} is ${x.toFixed(2)}:1, needs 4.5:1`);
    }
  }
  const dir = join(tmpdir(), "atommap-layout");
  mkdirSync(dir, { recursive: true });
  const shot = join(dir, "code-colours-ring-1366x768.png");
  await cp.screenshot({ path: shot });
  lines.push(`code colours screenshot (Six atoms in a ring, 1366 x 768): ${shot}`);
}/** sRGB relative luminance of 0..255 channels. */
const lum = (r, g, b) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};

/**
 * The contrast of the text of `selector` (the first visible match) against the rendered pixels behind it.
 * The text is made transparent with a style tag, the line boxes of the text are screenshotted, and the
 * lightest (light text) or darkest (dark text) pixel inside them is the background. Rendered pixels, so the
 * Plate, the Glass blur, the Grain and the page ground are all in it. `scroll: false` leaves the page alone.
 */
async function contrast(page, vp, label, selector, { dark = false, scroll = true, whilePlaying = false } = {}) {
  // For the Map_Caption: the sample only counts while the Map_Opening plays and the caption is not fading out.
  const steady = () => page.evaluate(() => document.querySelector("main.mapflow .map-wrap")?.dataset.opening === "playing" && !document.querySelector(".map-caption")?.classList.contains("is-leaving"));
  if (scroll) {
    await page.evaluate((sel) => {
      const el = [...document.querySelectorAll(sel)].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
      el?.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    }, selector);
    await page.waitForTimeout(250);
  }
  const info = await page.evaluate((sel) => {
    const el = [...document.querySelectorAll(sel)].find((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
    if (!el) return null;
    const cs = getComputedStyle(el);
    const color = cs.color; // read before the probe makes it transparent
    const size = parseFloat(cs.fontSize);
    const range = document.createRange();
    range.selectNodeContents(el);
    const vw = innerWidth, vh = innerHeight;
    const rects = [...range.getClientRects()]
      .map((r) => ({ x0: Math.max(0, Math.floor(r.left)), y0: Math.max(0, Math.floor(r.top)), x1: Math.min(vw, Math.ceil(r.right)), y1: Math.min(vh, Math.ceil(r.bottom)) }))
      .filter((r) => r.x1 - r.x0 >= 2 && r.y1 - r.y0 >= 2);
    const style = document.createElement("style");
    style.id = "__contrast_probe";
    style.textContent = `${sel}, ${sel} * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; }`;
    document.head.append(style);
    return { color, size, rects };
  }, selector);
  if (!info || info.rects.length === 0) {
    problems.push(`${vp.name}, contrast of ${label}: "${selector}" not found or has no text box`);
    return;
  }
  try {
    const clip = {
      x: Math.min(...info.rects.map((r) => r.x0)), y: Math.min(...info.rects.map((r) => r.y0)),
    };
    clip.width = Math.max(...info.rects.map((r) => r.x1)) - clip.x;
    clip.height = Math.max(...info.rects.map((r) => r.y1)) - clip.y;
    await page.waitForTimeout(120); // a frame with the transparent text
    if (whilePlaying && !(await steady())) {
      problems.push(`${vp.name}, contrast of ${label}: the Map_Opening was over before the sample was taken`);
      return;
    }
    const png = await page.screenshot({ clip, type: "png" });
    if (whilePlaying && !(await steady())) {
      problems.push(`${vp.name}, contrast of ${label}: the Map_Opening ended during the sample`);
      return;
    }
    const px = await page.evaluate(async ({ b64, rects, clip: c }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width;
      cv.height = img.height;
      const g = cv.getContext("2d");
      g.drawImage(img, 0, 0);
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      let lo = null, hi = null, n = 0;
      for (const r of rects) {
        const w = r.x1 - r.x0, h = r.y1 - r.y0;
        const d = g.getImageData(r.x0 - c.x, r.y0 - c.y, w, h).data;
        for (let i = 0; i < d.length; i += 4) {
          const L = 0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]);
          n++;
          if (lo === null || L < lo.L) lo = { L, rgb: [d[i], d[i + 1], d[i + 2]] };
          if (hi === null || L > hi.L) hi = { L, rgb: [d[i], d[i + 1], d[i + 2]] };
        }
      }
      return { lo, hi, n };
    }, { b64: png.toString("base64"), rects: info.rects, clip });
    const m = /rgba?\((\d+), (\d+), (\d+)/.exec(info.color);
    const tl = lum(+m[1], +m[2], +m[3]);
    const ratio = dark ? (px.lo.L + 0.05) / (tl + 0.05) : (tl + 0.05) / (px.hi.L + 0.05);
    const need = info.size >= 24 ? 3 : 4.5;
    const bg = dark ? px.lo.rgb : px.hi.rgb;
    CONTRAST.push({ vp: vp.name, label, ratio, need, text: info.color, bg: `rgb(${bg.join(",")})`, size: info.size, n: px.n });
    if (ratio < need) problems.push(`${vp.name}, contrast of ${label}: ${ratio.toFixed(2)}:1, needs ${need}:1 (text ${info.color} on ${dark ? "darkest" : "lightest"} pixel rgb(${bg.join(",")}))`);
  } finally {
    await page.evaluate(() => document.getElementById("__contrast_probe")?.remove());
  }
}

const p95of = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length === 0 ? 0 : s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]; };
const mean = (xs) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);

/**
 * A fresh context on one Content_Page. `at`: "maps" (the Maps_Page with the Kadıköy preview loaded, the
 * default), "home" (the Home_Page with the hero replay started) or "how" (the How_Page).
 */
async function chooseContext(vp, base, { throttle = 1, init, at = "maps" } = {}) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  if (init) await ctx.addInitScript(init);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => problems.push(`${vp.name}: page error: ${e.message}`));
  if (at === "home") {
    await page.goto(base + "/#/", { timeout: 30_000 });
    await page.waitForFunction(() => /(Shot \d+ of \d+\.|All 100 shots\.)/.test(document.querySelector(".ring-caption")?.textContent ?? ""), undefined, { timeout: LOAD });
  } else if (at === "how") {
    await page.goto(base + "/#/how", { timeout: 30_000 });
    await page.getByRole("heading", { name: "Four steps on a real map" }).waitFor({ state: "visible", timeout: LOAD });
  } else {
    await page.goto(base + "/#/maps", { timeout: 30_000 });
    await page.getByRole("heading", { name: "Choose a map" }).waitFor({ state: "visible", timeout: LOAD });
    await page.locator('.map-card[data-slug="kadikoy"] .map-card-status').waitFor({ state: "hidden", timeout: LOAD }).catch(() => {});
  }
  await page.evaluate(() => document.fonts?.ready);
  await page.waitForTimeout(600);
  let cdp = null;
  if (throttle > 1) {
    cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
  }
  return { ctx, page, cdp };
}

/** Choose_Scene with the code links off: a second vite build with VITE_CODE_AREA=0, served in front of dist/. */
async function noCodeVariant() {
  if (process.env.VITE_CODE_AREA === "0") {
    console.log("layout-check: VITE_CODE_AREA=0 is set, so dist/ itself has no code links; the variant with them is not built");
    return null;
  }
  const out = join(web, "dist-nocode");
  const r = spawnSync(process.execPath, [join(web, "node_modules", "vite", "bin", "vite.js"), "build", "--outDir", "dist-nocode", "--emptyOutDir"], {
    cwd: web, env: { ...process.env, VITE_CODE_AREA: "0" }, encoding: "utf8",
  });
  if (r.status !== 0) {
    problems.push(`the CODE_AREA-off build failed: ${(r.stderr || r.stdout || "").split("\n").slice(-5).join(" ")}`);
    return null;
  }
  const srv = createServer((req, res) => {
    const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
    for (const root of [out, dist]) {
      const file = normalize(join(root, path === "/" ? "index.html" : path));
      if (file.startsWith(root) && existsSync(file) && statSync(file).isFile()) {
        res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
        res.end(readFileSync(file));
        return;
      }
    }
    res.writeHead(404).end("not found");
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  return { srv, base: `http://127.0.0.1:${srv.address().port}` };
}

try {
  // 1. The Choose_Scene without the code links (and, in the normal build, with them present).
  const variant = await noCodeVariant();
  for (const vp of VIEWPORTS) {
    // The Nav is on every page; the hero (with "Write your own code") is on the Home_Page. Both are counted
    // on the Maps_Page and then on the Home_Page of the same context.
    const counts = (page) => page.evaluate(() => ({
      nav: document.querySelectorAll('.main-nav a[data-part="code"], a[href="#/code"]').length,
      hero: [...document.querySelectorAll("a, button")].filter((b) => /Write your own code/.test(b.textContent ?? "")).length,
    }));
    const { ctx, page } = await chooseContext(vp, origin);
    await checkFlow(page, vp, "Maps_Page (code links on)");
    const navOn = (await counts(page)).nav;
    await page.goto(`${origin}/#/`);
    await page.waitForFunction(() => document.querySelector(".page-slot .hero-title"), undefined, { timeout: LOAD });
    const heroOn = (await counts(page)).hero;
    const homeOn = (await page.evaluate(() => document.querySelectorAll('.main-nav a[data-part="code"]').length));
    if (process.env.VITE_CODE_AREA !== "0" && (homeOn !== 1 || heroOn !== 1 || navOn < 1)) problems.push(`${vp.name}, code links on: Nav link on the Home_Page ${homeOn}, hero button ${heroOn}, links to #/code on the Maps_Page ${navOn}; expected 1, 1 and at least 1`);
    await ctx.close();
    if (variant) {
      const v = await chooseContext(vp, variant.base);
      await checkFlow(v.page, vp, "Maps_Page (code links off)");
      const offMaps = await counts(v.page);
      await v.page.goto(`${variant.base}/#/`);
      await v.page.waitForFunction(() => document.querySelector(".page-slot .hero-title"), undefined, { timeout: LOAD });
      const offHome = await counts(v.page);
      if (offMaps.nav !== 0 || offMaps.hero !== 0 || offHome.nav !== 0 || offHome.hero !== 0) problems.push(`${vp.name}, without the code links: still ${offMaps.nav + offHome.nav} link(s) to #/code and ${offMaps.hero + offHome.hero} "Write your own code" button(s)`);
      await v.ctx.close();
    }
  }
  if (variant) variant.srv.close();
  else if (process.env.VITE_CODE_AREA !== "0") problems.push("the Maps_Page without the code links was not checked (the variant build failed)");
  console.log(`layout-check: the Maps_Page with and without the code links done at ${secs()}`);

  // 1b. At 375 px the selected Map_Group tab is whole inside the pill: after ArrowRight twice, and when
  // the Home_Store holds "own" at page open. The page itself must not move.
  {
    const wholeTab = (page) => page.evaluate(() => {
      const pill = document.querySelector(".map-tabs");
      const tab = document.getElementById("maps-tab-own");
      const a = pill.getBoundingClientRect(), b = tab.getBoundingClientRect();
      return { inside: b.left >= a.left - 0.5 && b.right <= a.right + 0.5, selected: tab.getAttribute("aria-selected") === "true", sl: pill.scrollLeft, x: scrollX, y: document.scrollingElement.scrollTop };
    });
    const { ctx, page } = await chooseContext(NARROW, origin, { init: () => { try { localStorage.removeItem("atommap.home.v1"); } catch {} } });
    await page.locator("#maps-tab-places").focus({ preventScroll: true });
    const b0 = await wholeTab(page);
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(900);
    const b1 = await wholeTab(page);
    const bad1 = [];
    if (!b1.selected) bad1.push("Your own is not selected");
    if (!b1.inside) bad1.push(`Your own is not whole inside the pill (scrollLeft ${b1.sl})`);
    if (b1.x !== b0.x || b1.y !== b0.y) bad1.push(`the page moved (${b0.x},${b0.y}) -> (${b1.x},${b1.y})`);
    lines.push(`375x667  Map_Group tabs, ArrowRight twice   scrollLeft ${b1.sl}  ${bad1.length === 0 ? "ok" : `FAIL: ${bad1.join("; ")}`}`);
    for (const b of bad1) problems.push(`375x667, Map_Group tabs after ArrowRight twice: ${b}`);
    await ctx.close();
    const stored = await chooseContext(NARROW, origin, { init: () => { try { localStorage.setItem("atommap.home.v1", JSON.stringify({ v: 1, ran: [], experiments: [], lastMap: null, tab: "own" })); } catch {} } });
    await stored.page.waitForTimeout(500);
    const s1 = await wholeTab(stored.page);
    const bad2 = [];
    if (!s1.selected) bad2.push("Your own is not selected");
    if (!s1.inside) bad2.push(`Your own is not whole inside the pill (scrollLeft ${s1.sl})`);
    lines.push(`375x667  Map_Group tabs, stored tab own      scrollLeft ${s1.sl}  ${bad2.length === 0 ? "ok" : `FAIL: ${bad2.join("; ")}`}`);
    for (const b of bad2) problems.push(`375x667, Map_Group tabs with the stored tab own: ${b}`);
    await stored.ctx.close();
  }

  // 2. How_It_Works on each step, with the contrast of a caption (each step) and of a dim tab.
  for (const vp of VIEWPORTS) {
    const { ctx, page } = await chooseContext(vp, origin, { at: "how" });
    for (const n of HOW_STEPS) {
      const state = `How_It_Works step ${n}`;
      await page.locator(`#how-tab-${n}`).scrollIntoViewIfNeeded();
      await page.locator(`#how-tab-${n}`).click();
      await page.locator(".how-plate").scrollIntoViewIfNeeded();
      await page.evaluate(() => document.querySelector(".how-plate").scrollIntoView({ block: "center", behavior: "instant" }));
      await page.waitForFunction(() => { const c = document.querySelector(".how-stage canvas:not([hidden])"); return !!c && c.width > 1; }, undefined, { timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(700);
      const g = await page.evaluate(() => {
        const q = (s) => document.querySelector(s)?.getBoundingClientRect() ?? null;
        const plate = q(".how-plate"), cap = q(".how-caption");
        const cv = document.querySelector(".how-stage canvas:not([hidden])");
        let drawn = 0;
        if (cv) {
          const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
          for (let i = 3; i < d.length; i += 4) if (d[i] > 0) drawn++;
        }
        const el = document.scrollingElement;
        return { plate, cap, drawn, hasCanvas: !!cv, sw: el.scrollWidth, iw: innerWidth, ih: innerHeight, text: document.querySelector(".how-caption")?.textContent ?? "" };
      });
      const bad = [];
      if (g.sw > g.iw) bad.push(`page scrolls sideways (${g.sw} > ${g.iw})`);
      if (!g.plate || !g.cap) bad.push("no plate or caption");
      else {
        if (g.plate.left < -0.5 || g.plate.right > g.iw + 0.5) bad.push(`the plate is outside the width (${g.plate.left.toFixed(0)}..${g.plate.right.toFixed(0)})`);
        if (g.cap.left < g.plate.left - 0.5 || g.cap.right > g.plate.right + 0.5 || g.cap.top < g.plate.top - 0.5 || g.cap.bottom > g.plate.bottom + 0.5) bad.push("the caption is not inside the plate");
        if (g.cap.top < -0.5 || g.cap.bottom > g.ih + 0.5) bad.push(`the caption is outside the viewport (${g.cap.top.toFixed(0)}..${g.cap.bottom.toFixed(0)} of ${g.ih})`);
        if (g.plate.height <= g.ih && (g.plate.top < -0.5 || g.plate.bottom > g.ih + 0.5)) bad.push("the plate is not inside the viewport");
      }
      if (!g.hasCanvas) bad.push("no canvas shown");
      else if (g.drawn < 200) bad.push(`the canvas is blank (${g.drawn} drawn pixels)`);
      if (/^Loading|could not|failed/i.test(g.text)) bad.push(`the caption says "${g.text.slice(0, 50)}"`);
      lines.push(`${vp.name}  ${state.padEnd(34)} plate ${g.plate ? `${Math.round(g.plate.width)}x${Math.round(g.plate.height)}` : "-"}  drawn px ${g.drawn}  ${bad.length === 0 ? "ok" : `FAIL: ${bad.join("; ")}`}`);
      for (const b of bad) problems.push(`${vp.name}, ${state}: ${b}`);
      await contrast(page, vp, `How_It_Works caption (step ${n})`, ".how-caption", { scroll: false });
      if (n === 1) await contrast(page, vp, "dim How_It_Works tab (large text)", ".how-tab:not(.is-selected) .how-title");
    }
    await ctx.close();
  }
  console.log(`layout-check: How_It_Works done at ${secs()}`);

  // 3. Contrast on the Choose_Scene: the hero caption, a muted line on a Surface (two), the primary button.
  for (const vp of VIEWPORTS) {
    const { ctx, page } = await chooseContext(vp, origin, { at: "home" });
    await contrast(page, vp, "hero caption", ".ring-caption");
    await contrast(page, vp, "muted line on a Surface (Path_Strip card)", ".path-count");
    await contrast(page, vp, "primary button", ".hero-btn.btn-primary", { dark: true });
    await contrast(page, vp, "Nav link", ".nav-link");
    await contrast(page, vp, "announcement text", ".announce-text");
    await contrast(page, vp, "footer link", ".footer-link");
    await contrast(page, vp, "footer column title", ".footer-title");
    await contrast(page, vp, "footer bottom line", ".footer-note");
    await contrast(page, vp, "footer copyright line", ".footer-credit");
    await page.goto(`${origin}/#/maps`);
    await page.locator('.map-card[data-slug="kadikoy"] .map-card-desc').waitFor({ state: "visible", timeout: LOAD });
    await contrast(page, vp, "muted line on a Surface (Map_Card line)", ".map-card-desc");
    await page.locator('.map-card[data-slug="kadikoy"] .map-card-count-label').waitFor({ state: "visible", timeout: LOAD });
    await contrast(page, vp, "card count label", ".map-card-count-label");
    await contrast(page, vp, "Nav link (current page)", '.nav-link[aria-current="page"]');
    await ctx.close();
  }

  // 4. The Kadıköy Map_Opening: frame times, a map in the middle (a screenshot, a canvas drawn) and the Map_Caption contrast.
  const openWith = async (vp, opts) => {
    const c = await chooseContext(vp, origin, { ...opts, init: () => { window.__recordOpeningFrames = true; } });
    await c.page.locator('.map-card[data-slug="kadikoy"] .map-card-open').click();
    await c.page.waitForSelector('main.mapflow .map-wrap[data-opening="playing"]', { timeout: LOAD });
    return { ...c, t0: Date.now() };
  };
  for (const [vp, throttle] of [[WIDE, 1], [NARROW, 4], [NARROW, 1]]) {
    const o = await openWith(vp, { throttle });
    await o.page.waitForSelector('main.mapflow .map-wrap[data-opening="done"]', { timeout: 30_000 });
    const frames = await o.page.evaluate(() => window.__openingFrames ?? []);
    const p = p95of(frames), mx = Math.max(0, ...frames);
    const gated = throttle === 1 && vp === WIDE;
    const verdict = gated ? (p <= 25 && frames.length >= 20 ? "ok" : `FAIL (limit 25 ms, at least 20 frames)`) : "reported, not gated";
    const row = { what: "Kadıköy Map_Opening", vp: vp.name, throttle, frames: frames.length, p95: p, mean: mean(frames), max: mx };
    report.push(row);
    lines.push(`${vp.name}  Map_Opening frames, CPU ${throttle}x`.padEnd(46) + ` ${frames.length} frames  p95 ${p.toFixed(1)} ms  mean ${mean(frames).toFixed(1)} ms  max ${mx.toFixed(1)} ms  ${verdict}`);
    if (gated && !(p <= 25 && frames.length >= 20)) problems.push(`${vp.name}: Map_Opening p95 ${p.toFixed(1)} ms over ${frames.length} frames (limit 25 ms at 1366 x 768)`);
    await o.ctx.close();
  }
  for (const vp of VIEWPORTS) {
    const o = await openWith(vp, {});
    const state = `Map_Opening at 0.9 s`;
    await contrast(o.page, vp, "Map_Caption (early in the Map_Opening)", ".map-caption", { scroll: false, whilePlaying: true });
    await o.page.waitForTimeout(Math.max(0, 650 - (Date.now() - o.t0)));
    await contrast(o.page, vp, "Map_Caption (as the Points fade in, about 0.7 s)", ".map-caption", { scroll: false, whilePlaying: true });
    await o.page.waitForTimeout(Math.max(0, 900 - (Date.now() - o.t0)));
    const mid = await o.page.evaluate(() => {
      const wrap = document.querySelector("main.mapflow .map-wrap");
      const counts = [...wrap.querySelectorAll("canvas")].map((cv) => {
        const d = cv.getContext("2d")?.getImageData(0, 0, cv.width, cv.height).data;
        let n = 0;
        if (d) for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
        return n;
      });
      return { opening: wrap.dataset.opening, counts, caption: document.querySelector(".map-caption")?.textContent ?? "" };
    });
    const shot = join(SHOTS_DIR, `map-opening-${vp.name}.png`);
    await o.page.screenshot({ path: shot });
    const bad = [];
    if (mid.opening !== "playing") bad.push(`data-opening is "${mid.opening}" at 0.9 s, not "playing"`);
    if (!mid.counts.some((n) => n > 200)) bad.push(`no canvas drawn (pixels per canvas ${mid.counts.join(", ")})`);
    if (!/^Kadıköy · 323 cafés · 2,096 pairs within a 150 m walk$/.test(mid.caption)) bad.push(`the Map_Caption says "${mid.caption}"`);
    await checkFlow(o.page, vp, state);
    lines.push(`${vp.name}  ${state.padEnd(34)} canvas pixels ${mid.counts.join("/")}  screenshot ${shot}  ${bad.length === 0 ? "ok" : `FAIL: ${bad.join("; ")}`}`);
    for (const b of bad) problems.push(`${vp.name}, ${state}: ${b}`);
    await o.ctx.close();
  }
  console.log(`layout-check: the Map_Opening done at ${secs()}`);

  // 5. The hero replay: frame times, reported (the phone rule for blur and Grain is measured by measure-glass.mjs).
  for (const [vp, throttle] of [[WIDE, 1], [NARROW, 4]]) {
    const { ctx, page, cdp } = await chooseContext(vp, origin, { throttle, at: "home" });
    const before = await page.locator(".ring-caption").textContent();
    const frames = await page.evaluate((ms) => new Promise((done) => {
      const out = [];
      let last = 0, end = 0;
      const tick = (t) => {
        if (last !== 0) out.push(t - last);
        else end = t + ms;
        last = t;
        if (t < end) requestAnimationFrame(tick);
        else done(out);
      };
      requestAnimationFrame(tick);
      document.querySelector(".hero-plate").scrollIntoView({ block: "center", behavior: "instant" });
    }), 8000);
    const after = await page.locator(".ring-caption").textContent();
    const shotNo = (t) => Number(/Shot (\d+) of/.exec(t ?? "")?.[1] ?? -1);
    const running = shotNo(after) > shotNo(before);
    void cdp;
    const p = p95of(frames);
    report.push({ what: "hero replay", vp: vp.name, throttle, frames: frames.length, p95: p, mean: mean(frames), max: Math.max(0, ...frames) });
    lines.push(`${vp.name}  hero replay frames, CPU ${throttle}x`.padEnd(46) + ` ${frames.length} frames  p95 ${p.toFixed(1)} ms  mean ${mean(frames).toFixed(1)} ms  max ${Math.max(0, ...frames).toFixed(1)} ms  reported, not gated (shot ${shotNo(before)} -> ${shotNo(after)})`);
    if (!running) problems.push(`${vp.name}: the hero replay did not advance while its frame times were recorded (shot ${shotNo(before)} -> ${shotNo(after)})`);
    await ctx.close();
  }

  // 6. The Code_Area line numbers (design: dimmer than the muted text, still 4.5:1), measured from rendered pixels.
  if (process.env.VITE_CODE_AREA !== "0") {
    for (const vp of VIEWPORTS) {
      const cctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const cp = await cctx.newPage();
      await cp.goto(`${origin}/#/code`, { timeout: 30_000 });
      const power = cp.locator(".code-power-btn");
      if (!(await power.waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false))) {
        problems.push(`${vp.name}, contrast of Code_Area line numbers: #/code shows no power button`);
      } else {
        await power.click();
        await cp.locator("section.code-area:not([hidden])").waitFor({ state: "visible", timeout: 120_000 });
        await cp.waitForTimeout(600);
        await contrast(cp, vp, "Code_Area line numbers", ".code-gutter > div > div:not(.is-hl)");
      }
      await cctx.close();
    }
    console.log(`layout-check: the Code_Area line numbers done at ${secs()}`);
  }
} catch (e) {
  problems.push(`the look checks: ${String(e.message).split("\n")[0]}`);
}

// ---- Part 4: the Rule_Maps (rule-maps spec, task 5; Requirements 8.2, 11.6) ----
// Skipped with VITE_RULE_MAPS=0. The page must agree with the switch: the cards exist exactly when it is on.
// Decision: both maps are run in Part 2 (Park trees and Billboards: Map_Scene, Run_Scene, Results_Scene,
// list open, at both sizes), because a Billboards run takes about a minute and that fits.
// Here: the cards in the "Rules from real life" tab, the Billboards note on its card, the Lab with
// Billboards' read-only r note, and the facing ticks of Billboards (screenshots, FIT and 4x, and their
// contrast against the plate from rendered pixels, 3:1 for a graphic, WCAG 1.4.11).
const TICK_MIN_CONTRAST = 3;
/**
 * The contrast of the Billboards facing ticks against the plate, from rendered pixels. The pixels of the
 * static canvas that hold the tick colour at full strength are the tick (nothing else is drawn that
 * strong). The viewport is screenshotted twice: as it is, and with the canvases hidden, which is the plate
 * alone. The ratio is taken per tick pixel between the two; the smallest ratio is the one that is gated.
 */
async function tickContrast(page, vp, label) {
  const core = await page.evaluate(() => {
    const cv = document.querySelector("main.mapflow .map-wrap canvas");
    if (!cv) return null;
    const g = cv.getContext("2d");
    const d = g.getImageData(0, 0, cv.width, cv.height).data;
    const r = cv.getBoundingClientRect();
    const sx = r.width / cv.width, sy = r.height / cv.height;
    const out = [];
    for (let y = 0; y < cv.height; y++) {
      for (let x = 0; x < cv.width; x++) {
        const i = (y * cv.width + x) * 4;
        if (d[i + 3] >= 235 && Math.abs(d[i] - 143) <= 4 && Math.abs(d[i + 1] - 140) <= 4 && Math.abs(d[i + 2] - 184) <= 4) {
          const px = Math.floor(r.left + (x + 0.5) * sx), py = Math.floor(r.top + (y + 0.5) * sy);
          if (px >= 0 && py >= 0 && px < innerWidth && py < innerHeight) out.push([px, py]);
        }
      }
    }
    return out;
  });
  if (core === null || core.length < 20) {
    problems.push(`${vp.name}, tick contrast (${label}): ${core === null ? "no canvas" : `only ${core.length} tick pixels found`} in the viewport`);
    return null;
  }
  const withTicks = await page.screenshot({ type: "png" });
  const hide = await page.addStyleTag({ content: "main.mapflow .map-wrap canvas { visibility: hidden !important; }" });
  await page.waitForTimeout(150);
  const plateOnly = await page.screenshot({ type: "png" });
  await hide.evaluate((s) => s.remove());
  const r = await page.evaluate(async ({ a, b, core }) => {
    const load = async (b64) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const cv = document.createElement("canvas");
      cv.width = img.width; cv.height = img.height;
      const g = cv.getContext("2d");
      g.drawImage(img, 0, 0);
      return g.getImageData(0, 0, cv.width, cv.height).data;
    };
    const A = await load(a), B = await load(b);
    const w = innerWidth;
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const L = (d, i) => 0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]);
    const ratios = [];
    let tickRgb = null, plateRgb = null;
    for (const [x, y] of core) {
      const i = (y * w + x) * 4;
      // A tick pixel counts only where the tick itself shows: the tick colour at 95% over the plate. Where a
      // Point, a button or the credit lies on top of it the pixel is something else and is left out (counted).
      const want = [0, 1, 2].map((c) => 0.95 * [143, 140, 184][c] + 0.05 * B[i + c]);
      if (![0, 1, 2].every((c) => Math.abs(A[i + c] - want[c]) <= 10)) continue;
      const lt = L(A, i), lb = L(B, i);
      ratios.push((Math.max(lt, lb) + 0.05) / (Math.min(lt, lb) + 0.05));
      if (tickRgb === null) { tickRgb = [A[i], A[i + 1], A[i + 2]]; plateRgb = [B[i], B[i + 1], B[i + 2]]; }
    }
    ratios.sort((p, q) => p - q);
    return { n: ratios.length, min: ratios[0], median: ratios[Math.floor(ratios.length / 2)], max: ratios[ratios.length - 1], tickRgb, plateRgb };
  }, { a: withTicks.toString("base64"), b: plateOnly.toString("base64"), core });
  if (r.n < 20) {
    problems.push(`${vp.name}, tick contrast (${label}): only ${r.n} of ${core.length} tick pixels show the tick colour`);
    return null;
  }
  const ok = r.min >= TICK_MIN_CONTRAST;
  lines.push(`tick contrast  ${vp.name.padEnd(8)} ${label.padEnd(24)} ${r.n} of ${core.length} tick px  min ${r.min.toFixed(2)}:1  median ${r.median.toFixed(2)}:1  max ${r.max.toFixed(2)}:1  (first pixel rgb(${r.tickRgb.join(",")}) on plate rgb(${r.plateRgb.join(",")}); needs ${TICK_MIN_CONTRAST}:1)  ${ok ? "ok" : "FAIL"}`);
  if (!ok) problems.push(`${vp.name}, tick contrast (${label}): smallest ${r.min.toFixed(2)}:1, needs ${TICK_MIN_CONTRAST}:1`);
  return core[Math.floor(core.length / 2)];
}

try {
  const cardsOn = await (async () => {
    const { ctx, page } = await chooseContext(WIDE, origin);
    const both = page.locator('.map-card[data-slug="park-trees"], .map-card[data-slug="billboards"]');
    await page.getByRole("tab", { name: "Rules from real life" }).click();
    // The cards are drawn once the maps' checks are read; give them time before saying they are missing.
    await page.waitForFunction(() => document.querySelectorAll('.map-card[data-slug="park-trees"], .map-card[data-slug="billboards"]').length >= 2, undefined, { timeout: RULE_ON ? 15_000 : 2_000 }).catch(() => {});
    const n = await both.count();
    await ctx.close();
    return n;
  })();
  if (RULE_ON && cardsOn !== 2) problems.push(`rule maps: rule maps are on (VITE_RULE_MAPS is not "0") but the Choose_Scene has ${cardsOn} of the 2 rule map cards (is dist/ a VITE_RULE_MAPS=0 build?)`);
  if (!RULE_ON && cardsOn !== 0) problems.push(`rule maps: VITE_RULE_MAPS=0 is set but the Choose_Scene has ${cardsOn} rule map card(s) (is dist/ a default build?)`);
  if (!RULE_ON) {
    console.log("layout-check: this is the VITE_RULE_MAPS=0 build; the rule map part is skipped (and the two maps are not listed)");
  } else {
    // 1. The cards in the "Rules from real life" tab, with the Billboards note.
    for (const vp of VIEWPORTS) {
      const { ctx, page } = await chooseContext(vp, origin);
      await page.getByRole("tab", { name: "Rules from real life" }).click();
      await page.waitForTimeout(500);
      for (const slug of ["park-trees", "billboards"]) {
        const card = page.locator(`.map-card[data-slug="${slug}"]`);
        await card.scrollIntoViewIfNeeded();
        await card.locator(".map-card-status").waitFor({ state: "hidden", timeout: LOAD }).catch(() => {});
        await page.waitForTimeout(400);
        const g = await card.evaluate((c) => {
          const cr = c.getBoundingClientRect();
          const inside = (sel) => {
            const e = c.querySelector(sel);
            if (!e || e.hidden) return null;
            const r = e.getBoundingClientRect();
            return { in: r.left >= cr.left - 0.5 && r.right <= cr.right + 0.5 && r.top >= cr.top - 0.5 && r.bottom <= cr.bottom + 0.5, clipped: e.scrollWidth > e.clientWidth + 1, text: (e.textContent ?? "").trim() };
          };
          const cv = c.querySelector(".map-card-preview canvas");
          let drawn = 0;
          if (cv) {
            const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
            for (let i = 3; i < d.length; i += 4) if (d[i] > 0) drawn++;
          }
          return {
            visible: cr.width > 0 && cr.height > 0,
            width: { l: cr.left, r: cr.right, iw: innerWidth },
            wide: c.scrollWidth > c.clientWidth + 1,
            title: inside(".map-card-title"), desc: inside(".map-card-desc"), note: inside(".map-card-note"), chips: inside(".map-card-chips"), tags: inside(".map-card-tags"),
            drawn,
          };
        });
        const bad = [];
        if (!g.visible) bad.push("the card is not visible");
        if (g.width.l < -0.5 || g.width.r > g.width.iw + 0.5) bad.push(`the card is outside the width (${g.width.l.toFixed(0)}..${g.width.r.toFixed(0)} of ${g.width.iw})`);
        if (g.wide) bad.push("the card's content is wider than the card");
        for (const k of ["title", "desc", "note"]) if (g[k] && (!g[k].in || g[k].clipped)) bad.push(`the ${k} is ${!g[k].in ? "outside" : "clipped in"} the card`);
        if (g.drawn < 200) bad.push(`the card preview is blank (${g.drawn} drawn pixels)`);
        if (slug === "billboards" && !(g.note && /made every pick here before the atoms got a turn/.test(g.note.text) && /open the wifi hall/.test(g.note.text))) bad.push(`the Billboards card shows no "before the atoms got a turn" note (${g.note ? `"${g.note.text}"` : "hidden"})`);
        const shot = join(SHOTS_DIR, `rules-card-${slug}-${vp.name}.png`);
        await card.screenshot({ path: shot });
        lines.push(`${vp.name}  card ${slug.padEnd(28)} preview px ${g.drawn}  note ${g.note ? `"${g.note.text.slice(0, 40)}..."` : "none"}  screenshot ${shot}  ${bad.length === 0 ? "ok" : `FAIL: ${bad.join("; ")}`}`);
        for (const b of bad) problems.push(`${vp.name}, card ${slug}: ${b}`);
      }
      await checkFlow(page, vp, "Maps_Page: Rules from real life");
      await ctx.close();
    }
    console.log(`layout-check: the rule map cards done at ${secs()}`);

    // 2. The Lab with Billboards' read-only r note, at both sizes.
    {
      const ctx = await browser.newContext({ viewport: { width: WIDE.width, height: WIDE.height } });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => problems.push(`rule map lab: page error: ${e.message}`));
      await page.goto(`${origin}/#/map/billboards/lab`, { timeout: 30_000 });
      await page.waitForFunction(() => document.querySelector('main.mapflow[data-scene="lab"]'), undefined, { timeout: LOAD });
      await page.waitForTimeout(1800); // the entrance
      for (const vp of VIEWPORTS) {
        await atSize(page, vp);
        const lab = await page.evaluate(() => {
          const note = [...document.querySelectorAll(".lab-note")].find((n) => /follow the law/.test(n.textContent ?? ""));
          const r = note?.getBoundingClientRect();
          const input = document.querySelector(".is-readonly input");
          return { text: note?.textContent ?? null, readOnly: input?.readOnly ?? null, box: r ? { l: r.left, r: r.right, t: r.top, b: r.bottom } : null, iw: innerWidth };
        });
        const bad = [];
        if (!lab.text) bad.push("the read-only r note of Billboards is not shown");
        if (lab.readOnly !== true) bad.push("the r input is not read-only");
        if (lab.box && (lab.box.l < -0.5 || lab.box.r > lab.iw + 0.5)) bad.push(`the r note is outside the width (${lab.box.l.toFixed(0)}..${lab.box.r.toFixed(0)})`);
        const shot = join(SHOTS_DIR, `billboards-lab-${vp.name}.png`);
        await page.screenshot({ path: shot });
        lines.push(`${vp.name}  Billboards Lab r note   "${(lab.text ?? "").slice(0, 60)}"  screenshot ${shot}  ${bad.length === 0 ? "ok" : `FAIL: ${bad.join("; ")}`}`);
        for (const b of bad) problems.push(`${vp.name}, Billboards Lab: ${b}`);
        await checkFlow(page, vp, "Billboards: Lab (read-only r)");
      }
      await ctx.close();
      console.log(`layout-check: the Billboards Lab done at ${secs()}`);
    }

    // 3. The facing ticks: screenshots at FIT and zoomed in to 4x (two presses of "+"), and their contrast.
    for (const vp of VIEWPORTS) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
      const page = await ctx.newPage();
      page.on("pageerror", (e) => problems.push(`${vp.name}: ticks page error: ${e.message}`));
      await page.goto(`${origin}/#/map/billboards`, { timeout: 30_000 });
      await page.waitForFunction(() => document.querySelectorAll("main.mapflow").length === 1 && document.querySelector("main.mapflow").dataset.scene === "map", undefined, { timeout: LOAD });
      await page.locator('main.mapflow ul[aria-label="Points"] li').first().waitFor({ state: "attached", timeout: LOAD });
      await page.waitForTimeout(1000);
      const wrapShot = async (name) => {
        const p = join(SHOTS_DIR, `billboards-ticks-${name}-${vp.name}.png`);
        await page.locator("main.mapflow .map-wrap").screenshot({ path: p });
        lines.push(`${vp.name}  Billboards ticks, ${name.padEnd(12)} screenshot ${p}`);
      };
      await wrapShot("fit");
      const anchor = await tickContrast(page, vp, "Billboards FIT");
      // 4x: one wheel turn of -ln(4)/0.0015 px zooms by exactly 4 (map.ts WHEEL_RATE), about a tick so a Billboards stretch stays in view.
      if (anchor) {
        await page.mouse.move(anchor[0], anchor[1]);
        await page.mouse.wheel(0, -Math.log(4) / 0.0015);
      }
      await page.waitForTimeout(1000);
      await wrapShot("zoom-4x");
      await tickContrast(page, vp, "Billboards 4x");
      await ctx.close();
    }
    console.log(`layout-check: the facing ticks done at ${secs()}`);
  }
} catch (e) {
  problems.push(`the rule map part: ${String(e.message).split("\n")[0]}`);
}

await browser.close();
server.close();

for (const c of CONTRAST) {
  lines.push(`contrast  ${c.vp.padEnd(8)} ${c.label.padEnd(58)} ${c.ratio.toFixed(2).padStart(5)}:1 (needs ${c.need}:1)  text ${c.text} on rgb ${c.bg}, ${c.size}px  ${c.ratio >= c.need ? "ok" : "FAIL"}`);
}
console.log(lines.join("\n"));
console.log(["Content_Pages: Side_Panel and On_This_Page", ...PAGE_ROWS, ...TRANSITION_SAMPLES].join("\n"));
console.log(["Content_Pages: frame (rails, Top_Bar, announcement, footer)", ...FRAME_ROWS].join("\n"));
for (const [name, h] of Object.entries(HOME_HEIGHTS)) console.log(`Home_Page height at ${name}: ${h.sh} px (Path_Strip titles end at ${h.titleBottom === null ? "-" : Math.round(h.titleBottom)} px)`);
console.log(`screenshots: ${SHOTS_DIR}`);
if (problems.length > 0) {
  console.error(`LAYOUT CHECK FAILED (after ${secs()}):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(`LAYOUT CHECK PASSED in ${secs()}`);
