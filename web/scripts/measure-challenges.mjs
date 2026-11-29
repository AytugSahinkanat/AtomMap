// Times the three Challenges of the Code_Area as written (code spec, design "Limits (measured)").
//
//   npm run build                                (once, first; the code area is on by default)
//   npm run measure-challenges                   reuse dist/, write scripts/code-challenge-times.json
//
// Settings, fixed before the first run (honesty rule 8): the built dist/ (a build with
// default build), Chromium through Playwright, one fresh browser context, Python switched on with the
// power button (the boot has its own warm-up simulation), then each Challenge's starting code, exactly
// as written, run 3 times in a row without a restart, in the order of the Item list. The time of a run
// is the one the page shows in its own "Ran for N s." line (the worker's measured time of the Run).
// Every run goes into the file. Nothing is retried, removed or replaced. These numbers say how long a
// visitor waits on this laptop. They are not a speed comparison.
import { createServer } from "node:http";
import { cpus, platform, release, totalmem } from "node:os";
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(web, "dist");
const outFile = join(web, "scripts", "code-challenge-times.json");
export const CHALLENGES = ["ring-of-seven", "tangled-eight", "no-safe-first-pick"];
export const RUNS_EACH = 3;
const LOAD = 5 * 60_000;
const RUN = 10 * 60_000;

if (!existsSync(join(dist, "index.html"))) throw new Error("web/dist/index.html is missing. Run npm run build first.");
const { chromium } = await import("playwright");
const browser = await chromium.launch();
const chromiumVersion = browser.version();
const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml",
  ".whl": "application/octet-stream", ".zip": "application/zip", ".map": "application/json",
};
const server = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
  const file = normalize(join(dist, path === "/" ? "index.html" : path));
  if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end("not found");
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const origin = `http://127.0.0.1:${server.address().port}`;

const runs = [];
let bootSeconds = null;
const t0 = Date.now();
try {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { throw new Error(`page error: ${e.message}`); });
  await page.goto(`${origin}/#/code`, { timeout: 30_000 });
  const button = page.locator(".code-power-btn");
  await button.waitFor({ state: "visible", timeout: 15_000 });
  const b0 = Date.now();
  await button.click();
  await page.locator(".code-pill.is-ready").waitFor({ state: "attached", timeout: LOAD });
  await page.locator("section.code-area:not([hidden])").waitFor({ state: "visible", timeout: LOAD });
  bootSeconds = Math.round(Date.now() - b0) / 1000;
  console.log(`Python ready after ${bootSeconds} s`);
  for (const id of CHALLENGES) {
    await page.evaluate((h) => { location.hash = h; }, `#/code/${id}`);
    await page.waitForFunction((h) => document.querySelector(".code-text")?.value.includes("submit(picks)") && location.hash === h, `#/code/${id}`, { timeout: LOAD });
    for (let i = 1; i <= RUNS_EACH; i++) {
      await page.locator(".code-run").click();
      await page.waitForFunction(() => (document.querySelector(".code-done")?.textContent ?? "") !== "", undefined, { timeout: RUN });
      const text = (await page.locator(".code-done").textContent()) ?? "";
      const error = await page.locator(".code-error").isVisible();
      const m = /Ran for ([\d.]+) s\./.exec(text);
      const rec = { challenge: id, run: i, seconds: m ? Number(m[1]) : null, ok: Boolean(m) && !error, done_line: text.trim() };
      runs.push(rec);
      console.log(`${id} run ${i}: ${rec.seconds} s${rec.ok ? "" : " FAILED: " + text}`);
    }
  }
  await ctx.close();
} finally {
  await browser.close();
  server.close();
}
const out = {
  note: "How long the three Challenges took as written, in the built Code_Area. Not a speed comparison. See .kiro/specs/code/design.md.",
  date: new Date().toISOString().slice(0, 10),
  chromium: chromiumVersion,
  machine: { cpu: cpus()[0]?.model?.trim() ?? "unknown", logical_cpus: cpus().length, memory_gb: Math.round(totalmem() / 2 ** 30), os: `${platform()} ${release()}` },
  settings: { challenges: CHALLENGES, runs_each: RUNS_EACH, order: "Item list order, runs in a row, no restart, no extra warm-up" },
  boot_seconds: bootSeconds,
  runs,
};
writeFileSync(`${outFile}.tmp`, JSON.stringify(out, null, 2) + "\n");
renameSync(`${outFile}.tmp`, outFile);
console.log(`Wrote ${outFile} (${runs.length} runs, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
