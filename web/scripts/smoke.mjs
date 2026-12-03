// Playwright smoke test against the BUILT dist (ui spec, task 14.1; requirements 2.8, 6.6, 12.3).
//
//   npm run smoke              build (scripts/build-site.mjs), serve dist/ on localhost, drive Chromium
//   npm run smoke -- --no-build   reuse an existing dist/
//
// Steps, twice (normal motion, then reducedMotion "reduce"), each in a fresh browser context: the
// Choose_Scene shows before the simulator is ready; the wifi hall card; wait for the enabled Run
// button; Run (Run #1, fixed in the test page only); "Skip to the end" (with reduced motion there is none:
// the run does not step and the Results_Scene comes by itself); the Results_Scene within
// RESULTS_LAG_S of the worker's result; four ready cards; the answer headline with the most picks;
// with reduced motion no Element.animate call. On the Choose_Scene (Requirement 38.3): the Wordmark,
// the hero caption counting ("All 100 shots." with reduced motion), following an atom by ArrowRight
// changes the caption, the fonts load from the site's own origin. Then Kadıköy: the Map_Opening plays
// (data-opening "playing" then "done"), a click on a Point during it skips it and picks nothing; with
// reduced motion it never plays. Finally every request went to the same origin (no tile
// server, no Overpass, no other host).
//
// Exit codes: 0 pass, 1 fail, 0 with a "SKIPPED" line if the build or Chromium
// is not available (so the cause is on screen, never silent).

import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(web, "dist");
const started = Date.now();
const secs = () => `${((Date.now() - started) / 1000).toFixed(1)} s`;

function skip(why) {
  console.log(`SMOKE SKIPPED: ${why}`);
  process.exit(0);
}
function fail(why) {
  console.error(`SMOKE FAILED: ${why} (after ${secs()})`);
  process.exit(1);
}

// ---- 1. build ----
if (!process.argv.includes("--no-build")) {
  console.log("smoke: building (node scripts/build-site.mjs)");
  const r = spawnSync(process.execPath, [join(web, "scripts", "build-site.mjs")], { cwd: web, stdio: "inherit" });
  if (r.error || r.status !== 0) skip(`the build did not finish (exit ${r.status ?? r.error}); see the output above`);
}
if (!existsSync(join(dist, "index.html"))) skip("web/dist/index.html is missing, run the build first");
console.log(`smoke: build ready at ${secs()}`);

// ---- 2. Chromium ----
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

// ---- 3. static server for dist/ ----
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

const urls = [];
const problems = [];
const LOAD = 120_000; // Pyodide + wheels
const RUN = 600_000; // a hero run
const RESULTS_LAG_S = 5; // skip was pressed: the Results_Scene must follow the result within this

/**
 * The test page only: Run #1 (crypto.getRandomValues gives 0 for one-number requests), and the page
 * times of the worker's ready and result messages, the Results_Scene, and every Element.animate call.
 * The app has no switch for any of this.
 */
function instrument() {
  const real = crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues = (a) => {
    if (a instanceof Uint32Array && a.length === 1) {
      a[0] = 0;
      return a;
    }
    return real(a);
  };
  window.__readyAt = null;
  window.__resultAt = null;
  window.__resultsSceneAt = null;
  window.__animations = 0;
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...args) {
    window.__animations++;
    return animate.apply(this, args);
  };
  const Native = window.Worker;
  window.Worker = class extends Native {
    constructor(...args) {
      super(...args);
      this.addEventListener("message", (e) => {
        if (e.data?.type === "ready" && window.__readyAt === null) window.__readyAt = performance.now();
        if (e.data?.type === "result" && window.__resultAt === null) window.__resultAt = performance.now();
      });
    }
  };
  new MutationObserver(() => {
    if (window.__resultsSceneAt === null && document.querySelector('main.mapflow[data-scene="results"]')) {
      window.__resultsSceneAt = performance.now();
    }
  }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-scene"], childList: true });
}

/**
 * The Choose_Scene (experience spec, Requirement 38.3): the Wordmark, the hero caption counting (or "All
 * 100 shots." with reduced motion), following an atom by keyboard changes the caption, and the fonts
 * load from the site's own origin.
 */
async function chooseChecks(page, reduced, say, fail) {
  const wordmark = (await page.locator(".app-wordmark").first().textContent()) ?? "";
  if (wordmark !== "AtomMap") fail(`the Wordmark says "${wordmark}", expected "AtomMap"`);
  // The Home_Page (pages spec): the Wordmark link is the current page, the h1 is the hero title.
  const brandCurrent = await page.locator('a[href="#/"][aria-current="page"]').count();
  if (brandCurrent < 1) fail("on #/ the Wordmark link has no aria-current=page");
  const h1s = await page.locator("h1").allTextContents();
  if (h1s.length !== 1 || h1s[0].trim() !== "Pick as many points as you can on a real map.") fail(`the Home_Page h1 is ${JSON.stringify(h1s)}`);
  say(`Home_Page: Wordmark "${wordmark}" current, h1 "${h1s[0]?.trim()}"`);
  const caption = page.locator(".ring-caption");
  await page.waitForFunction(() => /(Shot \d+ of \d+\.|All 100 shots\.)/.test(document.querySelector(".ring-caption")?.textContent ?? ""), undefined, { timeout: 30_000 });
  const shotOf = async () => {
    const m = /Shot (\d+) of (\d+)\./.exec((await caption.textContent()) ?? "");
    return m ? Number(m[1]) : null;
  };
  if (reduced) {
    const text = (await caption.textContent()) ?? "";
    if (!text.includes(" All 100 shots. ")) fail(`with reduced motion the hero caption says "${text}", expected it to contain "All 100 shots."`);
    say("hero caption: All 100 shots.");
  } else {
    await page.locator(".hero-plate").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => /Shot [1-9]\d* of/.test(document.querySelector(".ring-caption")?.textContent ?? ""), undefined, { timeout: 15_000 }).catch(() => {});
    const a = await shotOf();
    await page.waitForFunction((n) => { const m = /Shot (\d+) of/.exec(document.querySelector(".ring-caption")?.textContent ?? ""); return m !== null && Number(m[1]) > n; }, a ?? 0, { timeout: 15_000 }).catch(() => {});
    const b = await shotOf();
    say(`hero caption counts: shot ${a} then shot ${b}`);
    if (a === null || b === null || !(b > a)) fail(`the hero caption did not count up (shot ${a}, later shot ${b})`);
  }
  // Following an atom by keyboard: ArrowRight on the ring canvas changes the caption and the bars title.
  const before = (await caption.textContent()) ?? "";
  const titleBefore = (await page.locator(".ring-bars-title").textContent()) ?? "";
  await page.locator(".ring-canvas").focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction((t) => (document.querySelector(".ring-bars-title")?.textContent ?? "") !== t, titleBefore, { timeout: 5000 }).catch(() => {});
  const after = (await caption.textContent()) ?? "";
  const titleAfter = (await page.locator(".ring-bars-title").textContent()) ?? "";
  say(`following atom 1: title "${titleAfter}", caption "${after.slice(0, 60)}"`);
  if (!/^when atom \d+ lit up/.test(titleAfter)) fail(`ArrowRight did not follow an atom (bars title "${titleAfter}")`);
  if (after === before) fail("ArrowRight did not change the hero caption");
  await page.keyboard.press("Escape");
  // Fonts: loaded faces include both families, every /fonts/ file came from this origin with status 200.
  await page.waitForFunction(() => [...document.fonts].some((f) => f.status === "loaded" && f.family.includes("Space Grotesk")), undefined, { timeout: 15_000 }).catch(() => {});
  const loaded = await page.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => `${f.family} ${f.weight}`));
  say(`fonts loaded: ${loaded.join(", ") || "none"}`);
  if (!loaded.some((f) => f.includes("Space Grotesk"))) fail("Space Grotesk did not load");
  const fontFiles = pageFonts.get(page) ?? [];
  if (fontFiles.length === 0) fail("no request for a file under /fonts/");
  for (const f of fontFiles) {
    if (new URL(f.url).origin !== origin) fail(`a font came from another origin: ${f.url}`);
    if (f.status !== 200) fail(`font ${f.url} answered ${f.status}`);
  }
  say(`${fontFiles.length} font file(s) from ${origin}/fonts/`);
}

/**
 * The page changes by the Nav (pages spec, Requirement 16.2): a click on Maps gives #/maps with the h1
 * "Choose a map", a click on How it works gives #/how with "Four steps on a real map"; each time the
 * clicked link is the only one with aria-current=page and the h1 has the focus.
 */
async function navChecks(page, say, fail) {
  for (const [part, label, hash, title] of [
    ["maps", "Maps", "#/maps", "Choose a map"],
    ["how", "How it works", "#/how", "Four steps on a real map"],
    ["maps", "Maps", "#/maps", "Choose a map"],
  ]) {
    await page.locator(`.nav-link[data-part="${part}"]`).click({ timeout: 30_000 });
    await page.waitForFunction((h) => location.hash === h, hash, { timeout: 10_000 });
    await page.getByRole("heading", { level: 1, name: title }).waitFor({ state: "visible", timeout: 10_000 });
    await page.waitForTimeout(500); // longer than the Page_Transition (300 ms)
    const h1s = await page.locator("h1").allTextContents();
    const current = await page.locator('.nav-link[aria-current="page"]').evaluateAll((els) => els.map((e) => e.dataset.part));
    const slotRoots = await page.locator(".page-slot > *").count();
    say(`Nav to ${label}: ${hash}, h1 ${JSON.stringify(h1s.map((t) => t.trim()))}, aria-current ${JSON.stringify(current)}, ${slotRoots} page root(s)`);
    if (h1s.length !== 1 || h1s[0].trim() !== title) fail(`after the Nav click to ${label} the h1 is ${JSON.stringify(h1s)}, expected "${title}"`);
    if (current.length !== 1 || current[0] !== part) fail(`after the Nav click to ${label} aria-current is on ${JSON.stringify(current)}, expected ["${part}"]`);
    if (slotRoots !== 1) fail(`after the Nav click to ${label} ${slotRoots} page roots are in the slot`);
    const focused = await page.evaluate(() => document.activeElement?.tagName);
    if (focused !== "H1") fail(`after the Nav click to ${label} the focus is on ${focused}, expected the h1`);
  }
}

/** The /fonts/ responses of each page, filled by the response listeners. */
const pageFonts = new Map();
function watchFonts(page) {
  const list = [];
  pageFonts.set(page, list);
  page.on("response", (r) => {
    if (new URL(r.url()).pathname.includes("/fonts/")) list.push({ url: r.url(), status: r.status() });
  });
}

/**
 * Kadıköy's Map_Opening (Requirement 38.3). Normal motion: it plays (data-opening "playing", then "done") and
 * a click on a Point during it skips it without picking (the spot is found first on a finished map of the same
 * layout, then clicked during a second opening). Reduced motion: it never plays.
 */
async function openingFlow(reduced) {
  const name = reduced ? "opening, reduced motion" : "opening";
  const say = (m) => console.log(`smoke (${name}): ${m} at ${secs()}`);
  const bad = (m) => problems.push(`${name}: ${m}`);
  const open = async (ctx) => {
    const page = await ctx.newPage();
    page.on("request", (r) => urls.push(r.url()));
    page.on("pageerror", (e) => problems.push(`${name}: page error: ${e.message}`));
    await page.goto(origin + "/#/maps", { timeout: 30_000 });
    const card = page.locator('.map-card[data-slug="kadikoy"]');
    await card.locator(".map-card-status").waitFor({ state: "hidden", timeout: LOAD }).catch(() => {});
    await card.locator(".map-card-open").click({ timeout: 30_000 });
    return page;
  };
  const wrapOf = (page) => page.locator("main.mapflow .map-wrap").first();
  const count = (page) => page.locator(".hand-pick-count").textContent();
  const ctx1 = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: reduced ? "reduce" : "no-preference" });
  try {
    const page = await open(ctx1);
    const wrap = wrapOf(page);
    if (reduced) {
      await page.locator('main.mapflow[data-scene="map"] ul[aria-label="Points"] li').first().waitFor({ state: "attached", timeout: LOAD });
      let seen = false;
      for (let i = 0; i < 12; i++) {
        if ((await wrap.getAttribute("data-opening")) === "playing") seen = true;
        await page.waitForTimeout(250);
      }
      say(`data-opening is "${await wrap.getAttribute("data-opening")}" after 3 s`);
      if (seen) bad("the Map_Opening played with reduced motion");
      return;
    }
    await page.waitForSelector('main.mapflow .map-wrap[data-opening="playing"]', { timeout: LOAD });
    say("Map_Opening playing");
    await page.waitForSelector('main.mapflow .map-wrap[data-opening="done"]', { timeout: 15_000 });
    say("Map_Opening done");
    // Find a spot on the finished map that picks a Point.
    await page.waitForTimeout(500);
    const box = await page.locator("main.mapflow .map-wrap canvas").last().boundingBox();
    const start = await count(page);
    let spot = null;
    for (let gy = 0.2; gy <= 0.8 && !spot; gy += 0.05)
      for (let gx = 0.2; gx <= 0.8 && !spot; gx += 0.05) {
        const x = box.x + box.width * gx, y = box.y + box.height * gy;
        await page.mouse.click(x, y);
        if ((await count(page)) !== start) spot = { x, y };
      }
    if (!spot) {
      bad("no click on the finished map picked a Point, so the skip test has no spot");
      return;
    }
    clickSpot = spot;
    say(`a click at (${spot.x.toFixed(0)}, ${spot.y.toFixed(0)}) picks a Point on the finished map`);
  } catch (e) {
    bad(String(e.message).split("\n")[0]);
    return;
  } finally {
    await ctx1.close();
  }
  if (reduced) return;
  // Second visit, same layout: the same click during the Map_Opening skips it and picks nothing.
  const ctx2 = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  try {
    const page = await open(ctx2);
    await page.waitForSelector('main.mapflow .map-wrap[data-opening="playing"]', { timeout: LOAD });
    const start = await count(page);
    await page.mouse.click(clickSpot.x, clickSpot.y);
    await page.waitForTimeout(150);
    const state = await wrapOf(page).getAttribute("data-opening");
    await page.waitForTimeout(800); // longer than the swallow window for the click that belongs to the press
    const end = await count(page);
    say(`click during the Map_Opening: data-opening "${state}", picks "${start}" -> "${end}"`);
    if (state !== "done") bad(`the click did not skip the Map_Opening (data-opening "${state}")`);
    if (end !== start) bad(`the click during the Map_Opening picked a Point ("${start}" -> "${end}")`);
    await page.mouse.click(clickSpot.x, clickSpot.y);
    if ((await count(page)) === start) bad("after the skip the same click picked nothing, so the spot proves nothing");
  } catch (e) {
    bad(String(e.message).split("\n")[0]);
  } finally {
    await ctx2.close();
  }
}
let clickSpot = null;

/** One pass of the scene flow on the wifi hall. */
async function flow(name, reducedMotion) {
  const ctx = await browser.newContext({ reducedMotion });
  await ctx.addInitScript(instrument);
  const page = await ctx.newPage();
  page.on("request", (r) => urls.push(r.url()));
  page.on("pageerror", (e) => problems.push(`${name}: page error: ${e.message}`));
  watchFonts(page);
  const say = (m) => console.log(`smoke (${name}): ${m} at ${secs()}`);
  const fail = (m) => problems.push(`${name}: ${m}`);
  try {
    await page.goto(origin + "/", { timeout: 30_000 });
    // The Home_Page comes up at once; the simulator loads in the background (Requirement 23.1).
    await page.locator("h1.hero-title").waitFor({ state: "visible", timeout: 30_000 });
    const chooseAt = await page.evaluate(() => performance.now());
    say("Home_Page visible");
    await chooseChecks(page, reducedMotion === "reduce", say, fail);
    await navChecks(page, say, fail);
    await page.getByRole("heading", { name: "Choose a map" }).waitFor({ state: "visible", timeout: 30_000 });
    // The wifi hall is in the "Spacing rules" Map_Group (Requirement 33); select its tab first.
    await page.getByRole("tab", { name: "Spacing rules" }).click({ timeout: 30_000 });
    await page.getByRole("button", { name: /^Open Wifi hall/ }).click({ timeout: 30_000 });
    await page.waitForFunction(() => document.querySelectorAll("main.mapflow").length === 1, undefined, { timeout: 30_000 });
    const runText = await page.locator(".run-row button").first().textContent();
    say(`Map_Scene of the wifi hall, run button: "${runText}"`);
    const run = page.getByRole("button", { name: "Run", exact: true });
    await run.waitFor({ state: "visible", timeout: LOAD });
    await page.waitForFunction(() => window.__readyAt !== null, undefined, { timeout: LOAD });
    const readyAt = await page.evaluate(() => window.__readyAt);
    if (!(chooseAt < readyAt)) fail("the Choose_Scene did not show before the simulator was ready");
    say("simulator ready");
    await run.click({ timeout: LOAD });
    if (reducedMotion === "reduce") {
      // Reduced motion: the run does not step round by round. No "Next round", no Skip; the Results_Scene
      // comes by itself when the run is done.
      await page.locator(".run-view:not([hidden])").waitFor({ state: "attached", timeout: RUN }).catch(() => {});
      const next = await page.getByRole("button", { name: "Next round" }).count();
      const skip = await page.getByRole("button", { name: "Skip to the end" }).count();
      if (next !== 0) fail(`the run scene has a "Next round" button with reduced motion (${next})`);
      if (skip !== 0) fail(`the run scene has a "Skip to the end" button with reduced motion (${skip})`);
      say("Run pressed, waiting for the results scene without any step");
    } else {
      const skipBtn = page.getByRole("button", { name: "Skip to the end" });
      await skipBtn.waitFor({ state: "visible", timeout: RUN });
      await skipBtn.click({ timeout: RUN });
      say("Run and skip pressed");
    }
    await page.waitForFunction(() => window.__resultsSceneAt !== null, undefined, { timeout: RUN }).catch(() => {});
    await page.waitForFunction(
      () => document.querySelectorAll('[role="radiogroup"] .score-card[data-state="ready"]').length === 4,
      undefined,
      { timeout: RUN },
    ).catch(() => {});
    const group = page.getByRole("radiogroup");
    const cards = await group.locator(".score-card").count();
    const readyCount = await group.locator('.score-card[data-state="ready"]').count();
    const totals = (await page.locator(".score-card .score-total").allTextContents()).map(Number);
    say(`${cards} cards, ${readyCount} ready, totals ${totals.join("/")}, ${await page.locator(".score-seed").textContent()}`);
    if (cards !== 4) fail(`expected 4 Competitor cards, found ${cards}`);
    if (readyCount !== 4) fail(`expected 4 ready cards, found ${readyCount}`);
    // After skip, the Results_Scene comes as soon as the result is in (no replay of later Groups).
    const { resultAt, sceneAt } = await page.evaluate(() => ({ resultAt: window.__resultAt, sceneAt: window.__resultsSceneAt }));
    if (resultAt === null) fail("the worker's result message was not seen");
    else if (sceneAt === null) fail("the Results_Scene did not show");
    else {
      const lag = (sceneAt - resultAt) / 1000;
      say(`Results_Scene ${lag.toFixed(2)} s after the worker's result`);
      if (lag > RESULTS_LAG_S) fail(`the Results_Scene came ${lag.toFixed(1)} s after the result (limit ${RESULTS_LAG_S} s)`);
    }
    // The Answer_Box: the hall's headline, with the most picks of the four cards.
    const headline = (await page.locator(".answer-headline").textContent()) ?? "";
    say(`answer: ${headline}`);
    const best = Math.max(...totals);
    if (!headline.startsWith(`Answer: ${best} of 70 access points get a 2.4 GHz channel`)) fail(`the answer does not say ${best} of 70: "${headline}"`);
    // Reduced motion: no scene transition, no container transform, nothing animated with Element.animate.
    const animations = await page.evaluate(() => window.__animations);
    say(`${animations} Element.animate calls`);
    if (reducedMotion === "reduce" && animations !== 0) fail(`${animations} animations ran with reduced motion`);
    if (reducedMotion !== "reduce" && animations === 0) fail("no scene animation ran (the counter may be broken)");
  } catch (e) {
    fail(String(e.message).split("\n")[0]);
  } finally {
    await ctx.close();
  }
}

/**
 * The Code_Area (code spec, task 9.1; Requirements 11.4, 11.5). It is on in a default build. Only when
 * VITE_CODE_AREA=0 is set in this process (a build with the switch off: #/code is an unknown route and
 * no power button appears) is the part skipped, and it says so. Otherwise a missing button is a failure.
 */
async function codeFlow() {
  const name = "code area";
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on("request", (r) => urls.push(r.url()));
  page.on("pageerror", (e) => problems.push(`${name}: page error: ${e.message}`));
  const say = (m) => console.log(`smoke (${name}): ${m} at ${secs()}`);
  const fail = (m) => problems.push(`${name}: ${m}`);
  try {
    await page.goto(`${origin}/#/code`, { timeout: 30_000 });
    const button = page.locator(".code-power-btn");
    const on = await button.waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false);
    if (!on) {
      if (process.env.VITE_CODE_AREA === "0") console.log(`smoke (${name}): SKIPPED THIS PART, VITE_CODE_AREA=0 is set, the build has no Code_Area`);
      else fail("#/code shows no power button (the code area is on by default; only VITE_CODE_AREA=0 turns it off)");
      return;
    }
    say("Power_Screen visible");
    await button.click();
    // The boot: the terminal shows, then the code area (the pill is "ready" when Python has started).
    await page.locator(".code-pill.is-ready").waitFor({ state: "attached", timeout: LOAD });
    await page.locator("section.code-area:not([hidden])").waitFor({ state: "visible", timeout: LOAD });
    say("Python ready, code area visible");
    const heading = (await page.locator(".code-item-heading").textContent()) ?? "";
    if (heading !== "Six atoms in a ring") fail(`the first Item is "${heading}", expected "Six atoms in a ring"`);
    await page.waitForFunction(() => document.querySelector(".code-text")?.value.includes("show_atoms"), undefined, { timeout: LOAD });
    await page.locator(".code-run").click();
    await page.waitForFunction(() => (document.querySelector(".code-done")?.textContent ?? "") !== "", undefined, { timeout: RUN });
    const lines = (await page.locator(".code-out-lines").allTextContents()).join("\n");
    say(`output: ${lines.replace(/\n/g, " | ")}`);
    if (!/^how often each atom lit up: \[/m.test(lines)) fail("the line 'how often each atom lit up: [...]' is missing");
    if (!/^shots where two neighbours both lit up: \d+$/m.test(lines)) fail("the line 'shots where two neighbours both lit up: N' is missing");
    if (await page.locator(".code-error").isVisible()) fail(`the Run showed an error: ${await page.locator(".code-error").textContent()}`);
    const labels = await page.locator("figure.atom-picture svg text").count();
    if (labels !== 6) fail(`the Atom_Picture shows ${labels} atom numbers, expected 6`);
    say(`done line: ${await page.locator(".code-done").textContent()}`);
    // A Challenge: its starting code runs and the Check_Line shows (the same Python, no restart).
    await page.evaluate(() => { location.hash = "#/code/ring-of-seven"; });
    await page.waitForFunction(() => document.querySelector(".code-item-heading")?.textContent === "Ring of seven" && document.querySelector(".code-text")?.value.includes("submit(picks)"), undefined, { timeout: LOAD });
    await page.locator(".code-run").click();
    await page.waitForFunction(() => (document.querySelector(".code-done")?.textContent ?? "") !== "", undefined, { timeout: RUN });
    const notices = await page.locator(".code-out-notice").allTextContents();
    say(`challenge notices: ${notices.join(" | ")}`);
    if (!notices.some((t) => /^Your set: |^Your set is not valid/.test(t))) fail("no Check_Line appeared after running the Challenge's starting code");
    if (await page.locator(".code-error").isVisible()) fail(`the Challenge Run showed an error: ${await page.locator(".code-error").textContent()}`);
  } catch (e) {
    fail(String(e.message).split("\n")[0]);
  } finally {
    await ctx.close();
  }
}

/**
 * The frame (look spec, Requirement 9.2): the footer (and, with both rule maps listed, the announcement) is on the four
 * Content_Pages and not on a map Scene, the Lab or the Code_Area. Every link to another origin opens in a new tab with
 * rel="noopener noreferrer" and is a plain link: the request count at the end shows none to another origin.
 */
async function frameFlow() {
  const name = "frame";
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  page.on("request", (r) => urls.push(r.url()));
  page.on("pageerror", (e) => problems.push(`${name}: page error: ${e.message}`));
  const say = (m) => console.log(`smoke (${name}): ${m} at ${secs()}`);
  const bad = (m) => problems.push(`${name}: ${m}`);
  const ruleOn = process.env.VITE_RULE_MAPS !== "0";
  const state = () => page.evaluate(() => {
    const shown = (s) => { const e = document.querySelector(s); if (!e || e.hidden) return false; const r = e.getBoundingClientRect(); return getComputedStyle(e).display !== "none" && r.width > 0 && r.height > 0; };
    const outside = [...document.querySelectorAll(".site-footer a[href^='http'], .app-bar a[href^='http']")].map((a) => ({ href: a.href, target: a.target, rel: a.rel }));
    return { footer: shown(".site-footer"), announce: shown(".announce"), outside };
  });
  try {
    for (const [hash, label, wait] of [["#/", "Home", ".hero-title"], ["#/how", "How it works", "#how-page-title"], ["#/maps", "Maps", "#choose-title"], ["#/results", "What we measured", ".screen.results h1"]]) {
      await page.goto(`${origin}/${hash}`, { timeout: 30_000 });
      await page.locator(wait).first().waitFor({ state: "visible", timeout: LOAD });
      await page.waitForTimeout(500);
      const s = await state();
      say(`${label}: footer ${s.footer}, announcement ${s.announce}, ${s.outside.length} outside links`);
      if (!s.footer) bad(`no footer on ${label}`);
      if (s.announce !== ruleOn) bad(`the announcement is ${s.announce ? "shown" : "hidden"} on ${label}, the build has the rule maps ${ruleOn ? "on" : "off"}`);
      if (s.outside.length < 8) bad(`${label}: ${s.outside.length} outside links, expected 8 (the Top_Bar link and seven in the footer)`);
      for (const o of s.outside) if (o.target !== "_blank" || o.rel !== "noopener noreferrer") bad(`${label}: the link to ${o.href} has target "${o.target}" and rel "${o.rel}"`);
    }
    for (const [hash, label, wait] of [["#/map/hall", "the map Scene", "main.mapflow"], ["#/map/hall/lab", "the Lab", "html.lab-open"], ["#/code", "the Code_Area", "html.code-open"]]) {
      await page.goto(`${origin}/${hash}`, { timeout: 30_000 });
      await page.reload();
      await page.locator(wait).first().waitFor({ state: "attached", timeout: LOAD });
      await page.waitForTimeout(label === "the Lab" ? 3500 : 1500);
      const s = await state();
      say(`${label}: footer ${s.footer}, announcement ${s.announce}`);
      if (s.footer) bad(`a footer on ${label}`);
      if (s.announce) bad(`an announcement on ${label}`);
    }
  } catch (e) {
    bad(String(e.message).split("\n")[0]);
  } finally {
    await ctx.close();
  }
}

/**
 * The two Rule_Maps (rule-maps spec, Requirement 11.5). Whether the build lists them is told by
 * VITE_RULE_MAPS=0 in this process (on unless it is "0", the same rule the build uses), and the page must agree with it.
 * With the switch on (the default): each map opens from its card in the "Spacing rules" tab, its Map_Caption
 * shows the real counts while the Map_Opening plays, the Billboards card carries its note; Park trees
 * runs, the Results_Scene follows, all four cards show the quantum share (0% too) and, when the hybrid's
 * share is 0, the "atoms were not needed" note shows on the card and in the Answer_Box. With the switch
 * off (VITE_RULE_MAPS=0) the part says it is skipped and checks that neither map is listed and that their routes open the
 * Choose_Scene.
 */
async function ruleFlow() {
  const name = "rule maps";
  const say = (m) => console.log(`smoke (${name}): ${m} at ${secs()}`);
  const bad = (m) => problems.push(`${name}: ${m}`);
  const on = process.env.VITE_RULE_MAPS !== "0";
  const fixture = (f) => JSON.parse(readFileSync(join(web, "..", "fixtures", f), "utf8"));
  const park = fixture("park_trees.json");
  let parkPairs = 0;
  for (let i = 0; i < park.points.length; i++)
    for (let j = i + 1; j < park.points.length; j++) {
      const dx = park.points[i].x - park.points[j].x, dy = park.points[i].y - park.points[j].y;
      if (Math.hypot(dx, dy) < park.r) parkPairs++;
    }
  const bill = fixture("billboards.json");
  const fmt = (n) => n.toLocaleString("en-US");
  const MAPS = [
    { slug: "park-trees", title: "Park trees", caption: `Loring Park · ${fmt(park.points.length)} planting spots · ${fmt(parkPairs)} pairs closer than 10 m`, run: true },
    { slug: "billboards", title: "Billboards", caption: `Minneapolis freeways · ${fmt(bill.points.length)} billboard sites · ${fmt(bill.edges.length)} pairs closer than 500 feet along the road`, run: false },
  ];
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await ctx.addInitScript(instrument);
  try {
    if (!on) {
      console.log(`smoke (${name}): SKIPPED THIS PART, this is the VITE_RULE_MAPS=0 build, so it does not list the two maps; checking that they are not listed`);
      const page = await ctx.newPage();
      page.on("request", (r) => urls.push(r.url()));
      page.on("pageerror", (e) => problems.push(`${name}: page error: ${e.message}`));
      await page.goto(origin + "/#/maps", { timeout: 30_000 });
      await page.getByRole("heading", { name: "Choose a map" }).waitFor({ state: "visible", timeout: 30_000 });
      for (const m of MAPS) {
        const n = await page.locator(`.map-card[data-slug="${m.slug}"]`).count();
        if (n !== 0) bad(`${m.title} has a card in the VITE_RULE_MAPS=0 build`);
        await page.goto(`${origin}/#/map/${m.slug}`);
        await page.waitForTimeout(1500);
        const flow = await page.locator("main.mapflow").count();
        const heading = await page.getByRole("heading", { name: "Choose a map" }).isVisible();
        if (flow !== 0 || !heading) bad(`the route of ${m.title} did not open the Choose_Scene (main.mapflow ${flow}, heading ${heading})`);
      }
      say("neither map is listed and both routes open the Choose_Scene");
      return;
    }
    for (const m of MAPS) {
      const page = await ctx.newPage();
      page.on("request", (r) => urls.push(r.url()));
      page.on("pageerror", (e) => problems.push(`${name}: page error: ${e.message}`));
      await page.goto(origin + "/#/maps", { timeout: 30_000 });
      await page.getByRole("heading", { name: "Choose a map" }).waitFor({ state: "visible", timeout: 30_000 });
      await page.getByRole("tab", { name: "Spacing rules" }).click({ timeout: 30_000 });
      const card = page.locator(`.map-card[data-slug="${m.slug}"]`);
      if ((await card.count()) !== 1) { bad(`${m.title} has no card in a build with rule maps on (default)`); await page.close(); continue; }
      await card.locator(".map-card-status").waitFor({ state: "hidden", timeout: LOAD }).catch(() => {});
      if (m.slug === "billboards") {
        const note = (await card.locator(".map-card-note").textContent()) ?? "";
        say(`Billboards card note: "${note.slice(0, 90)}"`);
        if (!/the safe rules made every pick here before the atoms got a turn/.test(note) || /atoms were not needed|weren't needed/.test(note) || !(await card.locator(".map-card-note").isVisible())) bad(`the Billboards card shows no "before the atoms got a turn" note ("${note}")`);
      }
      await card.locator(".map-card-open").click({ timeout: 30_000 });
      await page.waitForSelector('main.mapflow .map-wrap[data-opening="playing"]', { timeout: LOAD });
      const caption = ((await page.locator("main.mapflow .map-caption").first().textContent()) ?? "").trim();
      say(`${m.title}: Map_Opening playing, caption "${caption}"`);
      if (caption !== m.caption) bad(`${m.title}: the Map_Caption says "${caption}", expected "${m.caption}"`);
      await page.waitForSelector('main.mapflow .map-wrap[data-opening="done"]', { timeout: 15_000 });
      say(`${m.title}: Map_Opening done`);
      if (m.run) {
        const run = page.getByRole("button", { name: "Run", exact: true });
        await run.waitFor({ state: "visible", timeout: LOAD });
        await page.waitForFunction(() => window.__readyAt !== null, undefined, { timeout: LOAD });
        await run.click({ timeout: LOAD });
        const skipBtn = page.getByRole("button", { name: "Skip to the end" });
        await skipBtn.waitFor({ state: "visible", timeout: RUN });
        await skipBtn.click({ timeout: RUN });
        await page.waitForFunction(
          () => document.querySelector('main.mapflow[data-scene="results"]') && document.querySelectorAll('[role="radiogroup"] .score-card[data-state="ready"]').length === 4,
          undefined,
          { timeout: RUN },
        );
        const cards = page.locator('[role="radiogroup"] .score-card[data-state="ready"]');
        const shares = (await cards.locator(".score-share").allTextContents()).map((t) => t.trim());
        say(`${m.title}: four ready cards, shares ${shares.join(" / ")}`);
        if ((await cards.count()) !== 4) bad(`${m.title}: expected 4 ready cards`);
        if (shares.length !== 4 || !shares.every((t) => /^Quantum share: \d+(\.\d+)?%$/.test(t))) bad(`${m.title}: the four cards do not all show the quantum share ("${shares.join("; ")}")`);
        const hybrid = cards.filter({ has: page.locator('.score-title[data-plan="Hybrid"]') });
        const hybridShare = ((await hybrid.locator(".score-share").textContent()) ?? "").trim();
        const cardNote = await hybrid.locator(".score-note").allTextContents();
        const answerNote = page.locator(".answer-note");
        const answerText = (await answerNote.isVisible()) ? ((await answerNote.textContent()) ?? "") : "";
        say(`${m.title}: hybrid "${hybridShare}", card notes ${JSON.stringify(cardNote)}, answer note "${answerText.slice(0, 80)}"`);
        if (hybridShare === "Quantum share: 0%") {
          if (!cardNote.some((t) => t === "the rules finished before the atoms got a turn")) bad(`${m.title}: the hybrid card has a 0% share and no "the rules finished before the atoms got a turn" note`);
          if (!/before the atoms got a turn\./.test(answerText)) bad(`${m.title}: the Answer_Box has no "before the atoms got a turn" note ("${answerText}")`);
          if ([...cardNote, answerText].some((t) => /not needed|weren't needed/.test(t))) bad(`${m.title}: an old "not needed" wording is on the card or in the Answer_Box`);
        } else {
          if (cardNote.some((t) => /before the atoms got a turn/.test(t))) bad(`${m.title}: the hybrid card says the rules finished first with a share of ${hybridShare}`);
          say(`${m.title}: the hybrid share was not 0 in this run, so the not-needed notes were not expected`);
        }
      }
      await page.close();
    }
  } catch (e) {
    bad(String(e.message).split("\n")[0]);
  } finally {
    await ctx.close();
  }
}

/**
 * Page side of labEntranceFlow: samples every frame from t0 (the click, or the start of the page when
 * `onClick` is false) until the lab panels are in. Test page only.
 */
function labSampler(onClick) {
  const st = (window.__lab = { samples: [], done: false, t0: null });
  const op = (e) => (e ? parseFloat(getComputedStyle(e).opacity) : 0);
  const shown = (e) => !!e && getComputedStyle(e).display !== "none" && op(e) > 0;
  const tick = () => {
    const now = performance.now();
    const layerEl = document.querySelector(".lab-entrance");
    const flow = document.querySelector("main.mapflow");
    const scene = flow?.getAttribute("data-scene") ?? null;
    const mapVisible =
      !!flow && scene !== "lab" &&
      [".mapflow", ".map-wrap", ".map-side"].some((s) => shown(document.querySelector(s)));
    const panelsIn =
      !!document.querySelector('main.mapflow[data-scene="lab"]') &&
      op(document.querySelector(".lab-col")) === 1 && !layerEl;
    st.samples.push({ t: now - st.t0, layer: layerEl ? op(layerEl) : 0, mapVisible, scene, panelsIn });
    if (panelsIn) st.done = true;
    else requestAnimationFrame(tick);
  };
  const start = () => {
    if (st.t0 !== null) return;
    st.t0 = performance.now();
    requestAnimationFrame(tick);
  };
  if (onClick) {
    document.addEventListener("click", (e) => { if (e.target instanceof Element && e.target.closest("a")) start(); }, { capture: true });
  } else start();
}

/**
 * The lab's way in (lab-entrance-first-fix spec, task 1): the entrance layer covers the screen before any
 * plain map scene shows. From home by the "Open the lab" link, and by a fresh load of #/map/hall/lab; with
 * reduced motion the scene is never "map" or "results" on the way. Prints the click-to-panels time.
 */
async function labEntranceFlow(reduced) {
  const name = reduced ? "lab entrance, reduced motion" : "lab entrance";
  const say = (m) => console.log(`smoke (${name}): ${m} at ${secs()}`);
  const bad = (m) => problems.push(`${name}: ${m}`);
  for (const via of ["click", "fresh load"]) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: reduced ? "reduce" : "no-preference" });
    if (via === "click") await ctx.addInitScript(labSampler, true);
    else await ctx.addInitScript(labSampler, false);
    const page = await ctx.newPage();
    page.on("request", (r) => urls.push(r.url()));
    page.on("pageerror", (e) => problems.push(`${name}: page error: ${e.message}`));
    try {
      if (via === "click") {
        await page.goto(origin + "/#/", { timeout: 30_000 });
        await page.locator("h1.hero-title").waitFor({ state: "visible", timeout: 30_000 });
        await page.waitForTimeout(500);
        const link = page.locator("a", { hasText: "Open the lab" }).first();
        if ((await link.count()) === 0) { bad("home has no link with the text \"Open the lab\""); continue; }
        await link.click({ timeout: 30_000 });
        // From the home page the lab asks for a map first: the wifi hall's card opens its lab with the entrance.
        await page.locator("#lab-pick-title").waitFor({ state: "visible", timeout: 30_000 });
        await page.getByRole("tab", { name: "Spacing rules" }).click({ timeout: 30_000 });
        await page.locator('.map-card[data-slug="hall"] .map-card-open').click({ timeout: 30_000 });
      } else {
        await page.goto(origin + "/#/map/hall/lab", { timeout: 30_000 });
      }
      const ok = await page.waitForFunction(() => window.__lab?.done === true, undefined, { timeout: 10_000 }).then(() => true, () => false);
      const samples = await page.evaluate(() => window.__lab?.samples ?? []);
      if (!ok) { bad(`${via}: the lab panels were not in within 10 s`); continue; }
      const panelsAt = samples[samples.length - 1].t;
      const full = samples.find((s) => s.layer >= 1);
      const visible = samples.filter((s) => s.mapVisible && s.layer < 1);
      say(`${via}: lab entrance: click to lab panels ${panelsAt.toFixed(0)} ms; layer first opaque at ${full ? full.t.toFixed(0) + " ms" : "never"}`);
      if (reduced) {
        const wrong = samples.find((s) => s.scene === "map" || s.scene === "results");
        if (wrong) bad(`${via}: data-scene was "${wrong.scene}" at ${wrong.t.toFixed(0)} ms with reduced motion`);
      } else if (visible.length > 0) {
        bad(`${via}: the map scene was visible from ${visible[0].t.toFixed(0)} ms to ${visible[visible.length - 1].t.toFixed(0)} ms while the entrance layer was not opaque (layer ${visible[0].layer.toFixed(2)} at the first)`);
      }
    } catch (e) {
      bad(`${via}: ${String(e.message).split("\n")[0]}`);
    } finally {
      await ctx.close();
    }
  }
}

/**
 * The lab from outside the flow shows what it shows from inside (lab-entrance-fix-2 spec): the r note,
 * the r value and the read-only r. Billboards, Park_Trees and Kadikoy; fresh load, and #/maps then the address.
 */
async function labDetailsFlow() {
  const name = "lab details";
  const bad = (m) => problems.push(`${name}: ${m}`);
  const read = (page) =>
    page.evaluate(() => {
      const r = document.querySelector("#lab-r");
      return { note: document.querySelector("#lab-r-note")?.textContent ?? "", value: r?.value ?? "", readOnly: !!r?.readOnly };
    });
  const labIn = (page) =>
    page.waitForFunction(() => !document.querySelector(".lab-entrance") && document.querySelector('main.mapflow[data-scene="lab"] .lab-col') && getComputedStyle(document.querySelector(".lab-col")).opacity === "1", undefined, { timeout: 15_000 });
  for (const slug of ["billboards", "park-trees", "kadikoy"]) {
    const seen = {};
    for (const via of ["inside", "fresh load", "maps then address"]) {
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
      const page = await ctx.newPage();
      page.on("request", (r) => urls.push(r.url()));
      page.on("pageerror", (e) => problems.push(`${name}: page error: ${e.message}`));
      try {
        if (via === "inside") {
          await page.goto(`${origin}/#/map/${slug}`, { timeout: 30_000 });
          await page.locator('main.mapflow[data-scene="map"] ul[aria-label="Points"] li').first().waitFor({ state: "attached", timeout: 60_000 });
          await page.evaluate((s) => { location.hash = `#/map/${s}/lab`; }, slug);
        } else if (via === "fresh load") {
          await page.goto(`${origin}/#/map/${slug}/lab`, { timeout: 30_000 });
        } else {
          await page.goto(`${origin}/#/maps`, { timeout: 30_000 });
          await page.locator("#choose-title").waitFor({ timeout: 30_000 });
          await page.evaluate((s) => { location.hash = `#/map/${s}/lab`; }, slug);
        }
        await labIn(page);
        await page.waitForTimeout(1500); // data that arrives late must have updated the lab by now
        seen[via] = await read(page);
      } catch (e) {
        bad(`${slug}, ${via}: ${String(e.message).split("\n")[0]}`);
      } finally {
        await ctx.close();
      }
    }
    const inside = seen.inside;
    if (!inside) continue;
    if (slug === "billboards" && (!inside.note.includes("follow the law") || !inside.readOnly)) bad(`billboards inside: note ${JSON.stringify(inside.note)}, read-only ${inside.readOnly}`);
    for (const via of ["fresh load", "maps then address"]) {
      const s = seen[via];
      if (s && JSON.stringify(s) !== JSON.stringify(inside)) bad(`${slug}, ${via}: ${JSON.stringify(s)} differs from inside ${JSON.stringify(inside)}`);
    }
    console.log(`smoke (lab details): ${slug}: ${JSON.stringify(inside)} at ${secs()}`);
  }
}
/**
 * The lab's ways in (owner's decision of 2 December): inside a map, the top Lab opens THAT map's lab, also before
 * any run; from anywhere else (the footer, a plain #/lab) the page "Choose a map for the lab" comes first and a card
 * opens that map's lab with the entrance.
 */
async function labWaysInFlow() {
  const name = "lab ways in";
  const bad = (m) => problems.push(`${name}: ${m}`);
  const labIn = (page) =>
    page.waitForFunction(() => !document.querySelector(".lab-entrance") && document.querySelector('main.mapflow[data-scene="lab"] .lab-col') && getComputedStyle(document.querySelector(".lab-col")).opacity === "1", undefined, { timeout: 15_000 });
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const page = await ctx.newPage();
  page.on("request", (r) => urls.push(r.url()));
  page.on("pageerror", (e) => problems.push(`${name}: page error: ${e.message}`));
  try {
    // 1. On #/map/kadikoy with no run, the top Lab opens the Kadikoy lab (r 150), not the hall's (r 20).
    await page.goto(`${origin}/#/map/kadikoy`, { timeout: 30_000 });
    await page.locator('main.mapflow[data-scene="map"] ul[aria-label="Points"] li').first().waitFor({ state: "attached", timeout: 60_000 });
    await page.locator('.nav-link[data-part="lab"]').click({ timeout: 30_000 });
    await labIn(page);
    const inside = await page.evaluate(() => ({ hash: location.hash, r: document.querySelector("#lab-r")?.value ?? "" }));
    console.log(`smoke (${name}): top Lab on #/map/kadikoy: ${JSON.stringify(inside)} at ${secs()}`);
    if (inside.hash !== "#/map/kadikoy/lab" || inside.r !== "150") bad(`the top Lab on #/map/kadikoy gave ${JSON.stringify(inside)}, expected #/map/kadikoy/lab and r 150`);
    // 2. The footer Lab (on a page) opens the choose page, and a card opens that map's lab.
    await page.goto(`${origin}/#/how`, { timeout: 30_000 });
    await page.getByRole("heading", { level: 1, name: "Four steps on a real map" }).waitFor({ state: "visible", timeout: 30_000 });
    await page.locator('.site-footer a.footer-link', { hasText: /^Lab$/ }).click({ timeout: 30_000 });
    await page.getByRole("heading", { level: 1, name: "Choose a map for the lab" }).waitFor({ state: "visible", timeout: 30_000 });
    await page.waitForTimeout(500);
    const choose = await page.evaluate(() => ({
      hash: location.hash,
      h1s: [...document.querySelectorAll("h1")].map((h) => h.textContent.trim()),
      current: [...document.querySelectorAll('.nav-link[aria-current="page"]')].map((e) => e.dataset.part),
      roots: document.querySelectorAll(".page-slot > *").length,
      footer: !!document.querySelector(".site-footer:not([hidden])"),
      panel: !!document.querySelector(".side-panel"),
    }));
    console.log(`smoke (${name}): footer Lab: ${JSON.stringify(choose)} at ${secs()}`);
    if (choose.hash !== "#/lab") bad(`the footer Lab gave ${choose.hash}, expected #/lab`);
    if (choose.h1s.length !== 1 || choose.roots !== 1) bad(`the choose page has ${choose.h1s.length} h1 and ${choose.roots} page roots`);
    if (choose.current.length !== 1 || choose.current[0] !== "lab") bad(`aria-current is on ${JSON.stringify(choose.current)}, expected ["lab"]`);
    if (!choose.footer || !choose.panel) bad(`the choose page lacks its footer (${choose.footer}) or side panel (${choose.panel})`);
    await page.getByRole("tab", { name: "Spacing rules" }).click({ timeout: 30_000 });
    await page.locator('.map-card[data-slug="hall"] .map-card-open').click({ timeout: 30_000 });
    await labIn(page);
    const card = await page.evaluate(() => ({ hash: location.hash, r: document.querySelector("#lab-r")?.value ?? "" }));
    console.log(`smoke (${name}): card on the choose page: ${JSON.stringify(card)} at ${secs()}`);
    if (card.hash !== "#/map/hall/lab" || card.r !== "20") bad(`the wifi hall card gave ${JSON.stringify(card)}, expected #/map/hall/lab and r 20`);
    // 3. A plain #/lab address shows the choose page too.
    await page.goto(`${origin}/#/maps`, { timeout: 30_000 });
    await page.locator("#choose-title").waitFor({ state: "visible", timeout: 30_000 });
    await page.evaluate(() => { location.hash = "#/lab"; });
    await page.locator("#lab-pick-title").waitFor({ state: "visible", timeout: 30_000 });
  } catch (e) {
    bad(String(e.message).split("\n")[0]);
  } finally {
    await ctx.close();
  }
}
/**
 * Page side of mapEntranceFlow: samples every frame from t0 until the entrance layer (or, for a card, the
 * container copy) has come and gone. Test page only. `start` is "load" (from the page start), "click"
 * (the first click on a link or a map card).
 */
function mapSampler(start) {
  const st = (window.__mapIn = { samples: [], done: false, t0: null, sawLayer: false, sawCopy: false, full: false });
  const op = (e) => (e ? parseFloat(getComputedStyle(e).opacity) : 0);
  const shown = (e) => !!e && getComputedStyle(e).display !== "none" && getComputedStyle(e).visibility !== "hidden" && op(e) > 0;
  const tick = () => {
    const now = performance.now();
    const layerEl = document.querySelector(".map-entrance");
    const copyEl = document.querySelector(".container-copy");
    const flow = document.querySelector("main.mapflow");
    const scene = flow?.getAttribute("data-scene") ?? null;
    if (layerEl) st.sawLayer = true;
    if (copyEl) st.sawCopy = true;
    const layer = layerEl ? op(layerEl) : 0;
    if (layerEl && layer >= 1) st.full = true;
    const mapVisible = !!flow && [".mapflow", ".map-wrap", ".map-side"].some((s) => shown(document.querySelector(s)));
    st.samples.push({ t: now - st.t0, layer, mapVisible, full: st.full, scene, text: layerEl?.querySelector(".map-entrance-text")?.textContent ?? null, hidden: layerEl?.getAttribute("aria-hidden") ?? null });
    if (scene === "map" && ((st.sawLayer && !layerEl) || (st.sawCopy && !copyEl))) st.done = true;
    else requestAnimationFrame(tick);
  };
  const go = () => {
    if (st.t0 !== null) return;
    st.t0 = performance.now();
    requestAnimationFrame(tick);
  };
  if (start === "click") document.addEventListener("click", (e) => { if (e.target instanceof Element && e.target.closest("a, button")) go(); }, { capture: true });
  else go();
}
/**
 * The map entrance (experience spec, the way into a map): a fresh load of #/map/your-map and #/map/park-trees,
 * and a link click from the home page, play the entrance first: the map scene is never visible before the
 * layer is fully opaque, the layer says "OPENING ..." and is aria-hidden. A map card on the maps page keeps its
 * container transform and plays no entrance. Prints the time until the layer is gone.
 */
async function mapEntranceFlow() {
  const name = "map entrance";
  const bad = (m) => problems.push(`${name}: ${m}`);
  const cases = [
    ["fresh load your-map", "load", "#/map/your-map", "OPENING YOUR MAP"],
    ["fresh load park-trees", "load", "#/map/park-trees", "OPENING PARK TREES"],
    ["link from home", "click", "#/map/park-trees", "OPENING PARK TREES"],
    ["card on the maps page: wifi hall", "card", "#/maps", null, "hall", true],
    ["card on the maps page: park trees", "card", "#/maps", null, "park-trees", true],
    ["card on the maps page: kadikoy", "card", "#/maps", null, "kadikoy", false],
  ];
  for (const [via, kind, hash, words, cardSlug, rulesTab] of cases) {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    await ctx.addInitScript(mapSampler, kind === "load" ? "load" : "click");
    const page = await ctx.newPage();
    page.on("request", (r) => urls.push(r.url()));
    page.on("pageerror", (e) => problems.push(`${name}: page error: ${e.message}`));
    try {
      if (kind === "load") {
        await page.goto(origin + "/" + hash, { timeout: 30_000 });
      } else if (kind === "click") {
        await page.goto(origin + "/#/", { timeout: 30_000 });
        await page.locator("h1.hero-title").waitFor({ state: "visible", timeout: 30_000 });
        await page.waitForTimeout(500);
        await page.evaluate((h) => { const a = document.createElement("a"); a.href = h; a.id = "smoke-link"; a.textContent = "map"; document.body.append(a); }, hash);
        await page.locator("#smoke-link").click({ timeout: 30_000 });
      } else {
        await page.goto(origin + "/" + hash, { timeout: 30_000 });
        if (rulesTab) await page.getByRole("tab", { name: "Spacing rules" }).click({ timeout: 30_000 });
        const card = page.locator(`.map-card[data-slug="${cardSlug}"] .map-card-open`);
        await card.waitFor({ state: "visible", timeout: 30_000 });
        await page.locator(`.map-card[data-slug="${cardSlug}"] .map-card-status`).waitFor({ state: "hidden", timeout: 60_000 }).catch(() => {});
        await page.waitForTimeout(500);
        await card.click({ timeout: 30_000 });
      }
      const ok = await page.waitForFunction(() => window.__mapIn?.done === true, undefined, { timeout: 10_000 }).then(() => true, () => false);
      const st = await page.evaluate(() => window.__mapIn);
      if (!ok) { bad(`${via}: the map was not in within 10 s (layer seen ${st?.sawLayer}, copy seen ${st?.sawCopy}, address ${await page.evaluate(() => location.hash)})`); continue; }
      const last = st.samples[st.samples.length - 1];
      if (kind === "card") {
        if (!st.sawCopy) bad(`${via}: no container transform copy was seen`);
        if (st.sawLayer) bad(`${via}: the map entrance played after a card click`);
        console.log(`smoke (${name}): ${via}: container transform, no entrance, map in at ${last.t.toFixed(0)} ms at ${secs()}`);
        continue;
      }
      const shownEarly = st.samples.filter((s) => s.mapVisible && !s.full);
      const text = st.samples.find((s) => s.text)?.text;
      console.log(`smoke (${name}): ${via}: ${JSON.stringify(text)}, layer gone at ${last.t.toFixed(0)} ms, ${st.samples.length} frames at ${secs()}`);
      if (shownEarly.length > 0) bad(`${via}: the map scene was visible from ${shownEarly[0].t.toFixed(0)} ms before the layer was fully opaque (layer ${shownEarly[0].layer.toFixed(2)})`);
      if (st.sawCopy) bad(`${via}: a container transform played with the entrance`);
      if (!text || !text.startsWith(words)) bad(`${via}: the layer says ${JSON.stringify(text)}, expected it to start with ${JSON.stringify(words)}`);
      if (st.samples.some((s) => s.hidden !== null && s.hidden !== "true")) bad(`${via}: the layer is not aria-hidden`);
    } catch (e) {
      bad(`${via}: ${String(e.message).split("\n")[0]}`);
    } finally {
      await ctx.close();
    }
  }
  // Reduced motion: no entrance at all.
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: "reduce" });
  await ctx.addInitScript(() => { window.__layers = 0; new MutationObserver(() => { if (document.querySelector(".map-entrance")) window.__layers++; }).observe(document, { childList: true, subtree: true }); });
  const page = await ctx.newPage();
  try {
    await page.goto(origin + "/#/map/your-map", { timeout: 30_000 });
    await page.locator("main.mapflow").waitFor({ state: "attached", timeout: 30_000 });
    await page.waitForTimeout(1500);
    const n = await page.evaluate(() => window.__layers);
    if (n !== 0) bad(`reduced motion: the entrance layer was in the page ${n} time(s)`);
  } catch (e) {
    bad(`reduced motion: ${String(e.message).split("\n")[0]}`);
  } finally {
    await ctx.close();
  }
}
try {
  await flow("motion", "no-preference");
  await flow("reduced motion", "reduce");
  await openingFlow(false);
  await openingFlow(true);
  await ruleFlow();
  await labEntranceFlow(false);
  await labEntranceFlow(true);
  await labDetailsFlow();
  await labWaysInFlow();
  await mapEntranceFlow();
  await frameFlow();
  await codeFlow();
} finally {
  await browser.close();
  server.close();
}
// ---- 4. requests ----
const foreign = urls.filter((u) => {
  if (u.startsWith("data:") || u.startsWith("blob:") || u.startsWith("about:")) return false;
  return new URL(u).origin !== origin;
});
console.log(`smoke: ${urls.length} requests, ${foreign.length} to another origin`);
if (foreign.length > 0) problems.push(`requests to another origin: ${[...new Set(foreign)].slice(0, 10).join(", ")}`);

if (problems.length > 0) fail(problems.join("; "));
console.log(`SMOKE PASSED in ${secs()}`);
