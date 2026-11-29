// Glass and Grain on phones (experience spec, design "Glass and Grain on phones"; Requirement 26.8; task 27,
// reused by 28.2). Measures the frame times of the hero replay against the BUILT dist.
//
//   npm run build && node scripts/measure-glass.mjs [--out scripts/glass-measurements.json]
//
// Settings, fixed before the first run: Chromium (Playwright), 375 x 667, 4x CPU throttling
// (CDP Emulation.setCPUThrottlingRate), the hero Plate scrolled into view so the replay starts, then 10 s
// of requestAnimationFrame intervals from the first frame after the start. Three variants: "all on" (the
// css as built), "blur off" (backdrop-filter: none on everything), "grain off" (body::after not shown).
// Each variant runs 3 times, interleaved (on, blur off, grain off, on, ...), each in a fresh page. The rule
// uses the median of the three p95 values of a variant:
//   the blur fails if p95(all on) - p95(blur off) > 4 ms or p95(all on) > 33 ms;
//   the grain fails if p95(all on) - p95(grain off) > 4 ms or p95(all on) > 33 ms.
// Nothing is retried or dropped. Exit 0 with a "MEASURE GLASS SKIPPED" line if the build or Chromium is missing.
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(web, "dist");
const WIDTH = 375, HEIGHT = 667, THROTTLE = 4, SECONDS = 10, REPEATS = 3;
const LIMIT_RISE_MS = 4, LIMIT_P95_MS = 33;

function skip(why) {
  console.log(`MEASURE GLASS SKIPPED: ${why}`);
  process.exit(0);
}
if (!existsSync(join(dist, "index.html"))) skip("web/dist/index.html is missing, run the build first");
let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch (e) {
  skip(`the playwright package is not installed (${e.message})`);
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

const VARIANTS = {
  "all on": "",
  "blur off": "*, *::before, *::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }",
  "grain off": "body::after { display: none !important; }",
};

/** The 95th percentile (nearest rank) of a list of numbers. */
export function p95(xs) {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)];
}
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

let browser;
try {
  browser = await chromium.launch();
} catch (e) {
  skip(`Chromium cannot start (${String(e.message).split("\n")[0]})`);
}

async function once(css) {
  const ctx = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(origin + "/", { timeout: 60_000 });
  if (css) await page.addStyleTag({ content: css });
  await page.locator(".hero-plate").waitFor({ state: "attached", timeout: 60_000 });
  await page.evaluate(() => document.fonts?.ready);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: THROTTLE });
  // Start the frame recorder, then bring the Plate into view: the replay starts when it is half in view.
  await page.evaluate((ms) => {
    window.__frames = new Promise((done) => {
      const out = [];
      let last = 0, end = 0;
      const tick = (t) => {
        if (last !== 0) out.push(t - last);
        else end = t + ms;
        last = t;
        if (t < end || end === 0) requestAnimationFrame(tick);
        else done(out);
      };
      requestAnimationFrame(tick);
    });
    document.querySelector(".hero-plate").scrollIntoView({ block: "center", behavior: "instant" });
  }, SECONDS * 1000);
  const frames = await page.evaluate(() => window.__frames);
  const shown = await page.evaluate(() => document.querySelector(".ring-bars")?.textContent ?? "");
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  await ctx.close();
  return { frames: frames.length, p95: p95(frames), mean: frames.reduce((a, b) => a + b, 0) / frames.length, errors, caption: shown };
}

const runs = Object.fromEntries(Object.keys(VARIANTS).map((k) => [k, []]));
try {
  for (let r = 1; r <= REPEATS; r++) {
    for (const [name, css] of Object.entries(VARIANTS)) {
      const m = await once(css);
      runs[name].push(m);
      console.log(`run ${r}  ${name.padEnd(9)}  frames ${String(m.frames).padStart(4)}  p95 ${m.p95.toFixed(1).padStart(5)} ms  mean ${m.mean.toFixed(1).padStart(5)} ms  bars at the end: "${m.caption.replace(/\s+/g, " ").slice(0, 60)}"${m.errors.length ? `  page errors: ${m.errors.join("; ")}` : ""}`);
    }
  }
} finally {
  await browser.close();
  server.close();
}

const med = Object.fromEntries(Object.entries(runs).map(([k, v]) => [k, median(v.map((m) => m.p95))]));
const blurRise = med["all on"] - med["blur off"];
const grainRise = med["all on"] - med["grain off"];
const blurFails = blurRise > LIMIT_RISE_MS || med["all on"] > LIMIT_P95_MS;
const grainFails = grainRise > LIMIT_RISE_MS || med["all on"] > LIMIT_P95_MS;
console.log(`median p95: all on ${med["all on"].toFixed(1)} ms, blur off ${med["blur off"].toFixed(1)} ms, grain off ${med["grain off"].toFixed(1)} ms`);
console.log(`blur: +${blurRise.toFixed(1)} ms -> ${blurFails ? "FAILS the rule: no blur at 40 rem or narrower" : "passes: phones keep the blur"}`);
console.log(`grain: +${grainRise.toFixed(1)} ms -> ${grainFails ? "FAILS the rule: phones get the Grain only inside the Plates" : "passes: phones keep the fixed Grain"}`);

const outAt = process.argv.indexOf("--out");
if (outAt > 0 && process.argv[outAt + 1]) {
  const result = {
    v: 1,
    settings: { width: WIDTH, height: HEIGHT, cpu_throttling: THROTTLE, seconds: SECONDS, repeats: REPEATS, browser: "chromium (playwright)" },
    rule: { rise_ms: LIMIT_RISE_MS, p95_ms: LIMIT_P95_MS },
    runs: Object.fromEntries(Object.entries(runs).map(([k, v]) => [k, v.map((m) => ({ frames: m.frames, p95_ms: +m.p95.toFixed(2), mean_ms: +m.mean.toFixed(2) }))])),
    median_p95_ms: Object.fromEntries(Object.entries(med).map(([k, v]) => [k, +v.toFixed(2)])),
    blur_fails: blurFails,
    grain_fails: grainFails,
  };
  writeFileSync(resolve(web, process.argv[outAt + 1]), JSON.stringify(result, null, 2) + "\n");
  console.log(`wrote ${process.argv[outAt + 1]}`);
}
