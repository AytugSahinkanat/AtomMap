// Map_Check and Daily_Check (experience spec, Requirements 11.9, 13.4 to 13.6; design "US_Maps and
// Map_Checks"). Run by hand:
//
//   npm run check-maps                  build dist, make every run, write web/src/data/map-checks.json
//   npm run check-maps -- --no-build    reuse an existing dist/
//   npm run check-maps -- --dry-run     ONE US run and ONE daily run, printed, NOTHING written (a test of the script)
//
// The runs, fixed here before measuring:
//   - the two US maps, walking distance, seeds 1, 2 and 3 each (6 runs);
//   - Today's map on the ten Daily_Check dates 2026-12-01 to 2026-12-10, each with its Daily_Seed (10 runs).
// Every run asks for all four plans in one request, with the app defaults (no lab settings), and is
// timed in the built site: from the start message to the worker's result, one worker, one run after
// the other. Every run is written and printed, also a failed or slow one. No run is repeated.
// A run over 60 s is written with "over_limit": true. Nothing is changed because of it: a US map
// stays unlisted until its three runs are ok and within 60 s, and the Daily_Map is not changed
// automatically (the owner and the developer look at the numbers first).
//
// The file is written once, at the end, atomically. If the script stops half way, it writes nothing.
//
// --only <names> (rule-maps spec, task 4.1): the Rule_Map_Checks.
//
//   npm.cmd run check-maps -- --only park_trees,billboards
//   npm.cmd run check-maps -- --only park_trees --dry-run     ONE run (seed 1 of the first name), nothing written
//   npm.cmd run check-maps -- --only billboards --no-build    reuse a dist/ that was built with VITE_RULE_MAPS=1
//
// Allowed names: park_trees, billboards. It makes only those entries: seeds 1, 2 and 3 each, in the built
// site, the same way as the US runs (the app's own buildRequest, the defaults, all four plans). Every run is
// written, none repeated. A run over 60 s is written with "over_limit": true and the map stays unlisted.
// It replaces or adds ONLY those entries of map-checks.json; the US entries, the Daily_Check and the header
// stay byte for byte (the script re-reads its own output and writes nothing if any other byte would change).
// The rule-map fixtures are copied into dist/ unless the build has VITE_RULE_MAPS=0. So with --only the
// script builds dist/ itself with that variable set (one command, no way to forget it). With --no-build it
// uses the existing dist/ and refuses when dist/fixtures lacks a named map's file. After a real --only run
// dist/ is a rule-maps build: rebuild the default one (npm.cmd run build) if you need it.
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { COMPETITORS, commitLabel } from "./record-lib.mjs";
import { ONLY_NAMES, mergeChecks, parseOnly } from "./check-maps-lib.mjs";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(web, "..");
const dist = join(web, "dist");
const outFile = join(web, "src", "data", "map-checks.json");
const DRY = process.argv.includes("--dry-run");

// ---- the fixed plan (decided before measuring) ----
const LIMIT_SECONDS = 60;
const US_MAPS = [
  { name: "sf_bus_stops", file: "place_sf_bus_stops.json" },
  { name: "nyc_bike_share", file: "place_nyc_bike_share.json" },
];
const US_SEEDS = [1, 2, 3];
// The Rule_Maps (--only): the check name, the fixture file and the kind validateRuleMap wants.
const RULE_FILES = {
  park_trees: { file: "park_trees.json", kind: "park" },
  billboards: { file: "billboards.json", kind: "billboards" },
};
const DAILY_DATES = Array.from({ length: 10 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
const RUN_LIMIT_MS = 10 * 60 * 1000; // a run that never ends is written as failed after 10 minutes
const LOAD_LIMIT_MS = 5 * 60 * 1000;

let browser = null;
let server = null;
let tmp = null;
async function cleanup() {
  try { await browser?.close(); } catch { /* already closed */ }
  try { server?.close(); } catch { /* already closed */ }
  if (tmp) rmSync(tmp, { recursive: true, force: true });
}
async function stop(message, code = 1) {
  console.error(message);
  await cleanup();
  process.exit(code);
}
process.on("SIGINT", () => stop("\nStopped (Ctrl+C). Nothing was written.", 130));

function git(args) {
  const r = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
  if (r.error || r.status !== 0) throw new Error(`git ${args.join(" ")} failed`);
  return r.stdout;
}

// ---- 0. --only: the names, and a fail-fast test that the merge into the file would be clean ----
let ONLY = null;
try {
  ONLY = parseOnly(process.argv.slice(2));
  if (ONLY) mergeChecks(readFileSync(outFile, "utf8"), {});
} catch (e) {
  await stop(e.message);
}
const NO_BUILD = process.argv.includes("--no-build");
if (ONLY) {
  console.log(`--only ${ONLY.join(",")}: Rule_Map_Checks${DRY ? " (dry run: one run, nothing written)" : ""}`);
  if (NO_BUILD) {
    const missing = ONLY.filter((n) => !existsSync(join(dist, "fixtures", RULE_FILES[n].file)));
    if (missing.length > 0) {
      await stop(
        `web/dist/fixtures has no ${missing.map((n) => RULE_FILES[n].file).join(", ")}. The existing dist/ is not a rule-maps build ` +
          `(those fixtures are left out when VITE_RULE_MAPS=0). Run without --no-build: the script then builds it itself. Nothing was written.`,
      );
    }
  }
}

// ---- 1. commit, build ----
let commit;
try {
  commit = commitLabel(git(["rev-parse", "HEAD"]), git(["status", "--porcelain"]));
} catch (e) {
  await stop(`Cannot read the git commit: ${e.message}`);
}
console.log(`app commit: ${commit}`);
if (!NO_BUILD) {
  console.log(`building dist (node scripts/build-site.mjs${ONLY ? ", with VITE_RULE_MAPS=1" : ""})`);
  const env = ONLY ? { ...process.env, VITE_RULE_MAPS: "1" } : process.env;
  const r = spawnSync(process.execPath, [join(web, "scripts", "build-site.mjs")], { cwd: web, stdio: "inherit", env });
  if (r.error || r.status !== 0) await stop("The build did not finish. See the output above. Nothing was written.");
}
if (!existsSync(join(dist, "index.html"))) await stop("web/dist/index.html is missing. Run without --no-build.");
let pyodide;
try {
  pyodide = JSON.parse(readFileSync(join(dist, "pyodide", "pyodide-lock.json"), "utf8")).info.version;
} catch (e) {
  await stop(`Cannot read the Pyodide version from dist/pyodide/pyodide-lock.json (${e.message}).`);
}
if (pyodide !== "0.27.7") await stop(`The build has Pyodide ${pyodide}, but it must be 0.27.7. Nothing was written.`);

// ---- 2. the app's own buildRequest, buildDailyMap and dailySeed, bundled outside src and dist ----
tmp = mkdtempSync(join(tmpdir(), "atommap-check-"));
let app;
try {
  const { build } = await import("vite");
  mkdirSync(join(tmp, "entry"));
  const entry = join(tmp, "entry", "entry.ts");
  const src = (f) => JSON.stringify(join(web, "src", f).replaceAll("\\", "/"));
  writeFileSync(
    entry,
    `export { buildRequest } from ${src("screens/map-request.ts")};\n` +
      `export { buildDailyMap } from ${src("daily/daily-map.ts")};\n` +
      `export { dailySeed } from ${src("run-number.ts")};\n` +
      `export { validateRuleMap } from ${src("data/fixtures.ts")};\n` +
      `export { runsProblem, fixtureMatches } from ${src("data/map-checks.ts")};\n`,
  );
  await build({
    root: web,
    configFile: false,
    logLevel: "warn",
    build: { outDir: join(tmp, "out"), emptyOutDir: true, minify: false, lib: { entry, formats: ["es"], fileName: () => "app.mjs" } },
  });
  app = await import(pathToFileURL(join(tmp, "out", "app.mjs")).href);
} catch (e) {
  await stop(`Cannot bundle the app's request code (${e.message}). Nothing was written.`);
}

// ---- 3. the requests ----
const plan = [];
const ruleFixtures = {}; // --only: name -> the fixture as the app loads it (validateRuleMap)
for (const name of ONLY ?? []) {
  const { file, kind } = RULE_FILES[name];
  const path = join(repo, "fixtures", file);
  if (!existsSync(path)) await stop(`fixtures/${file} is missing. Nothing was written.`);
  const bytes = readFileSync(path);
  if (!bytes.equals(readFileSync(join(dist, "fixtures", file)))) {
    await stop(`web/dist/fixtures/${file} differs from fixtures/${file}. Rebuild (run without --no-build). Nothing was written.`);
  }
  let f;
  try {
    f = app.validateRuleMap(JSON.parse(bytes.toString("utf8")), file, kind);
  } catch (e) {
    await stop(`fixtures/${file} is not a valid map file (${e.message}). Nothing was written.`);
  }
  ruleFixtures[name] = f;
  for (const seed of US_SEEDS) {
    // The map as shown: the park's straight edges under r (made by the app), Billboards' own edges.
    plan.push({
      kind: "rule",
      map: name,
      fixture: f,
      seed,
      request: app.buildRequest({ mode: "rule_map", points: f.points, edges: f.edges, r: f.r }, seed),
    });
  }
}
for (const m of ONLY ? [] : US_MAPS) {
  const path = join(repo, "fixtures", m.file);
  if (!existsSync(path)) await stop(`fixtures/${m.file} is missing. Nothing was written.`);
  const f = JSON.parse(readFileSync(path, "utf8"));
  for (const seed of US_SEEDS) {
    plan.push({
      kind: "us",
      map: m.name,
      fixture: f,
      seed,
      request: app.buildRequest({ mode: "place", points: f.points, walkingEdges: f.walking_edges, walking: true, r: f.r }, seed),
    });
  }
}
for (const date of ONLY ? [] : DAILY_DATES) {
  const seed = app.dailySeed(new Date(`${date}T00:00:00Z`));
  const m = app.buildDailyMap(seed);
  plan.push({ kind: "daily", date, seed, map: m, request: app.buildRequest({ mode: "your_map", points: m.points, r: m.r }, seed) });
}
for (const p of plan) {
  if (p.request.settings !== undefined) await stop("A request carries lab settings. Measured runs use the defaults. Nothing was written.");
}

// ---- 4. Chromium, the built site and a harness page (not written into dist) ----
let chromium;
try {
  ({ chromium } = await import("playwright"));
  browser = await chromium.launch();
} catch (e) {
  await stop(`Chromium cannot start (${String(e.message).split("\n")[0]}). Try: npx playwright install chromium`);
}
const chromiumVersion = browser.version();
console.log(`Chromium ${chromiumVersion}, Pyodide ${pyodide}`);

const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml",
  ".whl": "application/octet-stream", ".zip": "application/zip", ".map": "application/json",
};
// The harness creates the worker of the built site, sends one request and times it to the result.
const HARNESS = `<!doctype html><meta charset="utf-8"><title>harness</title><script>
let worker = null, pending = null;
function settle(v) { const p = pending; pending = null; if (p) p(v); }
window.__startWorker = () => new Promise((resolve, reject) => {
  worker = new Worker(new URL("worker.js", location.href).href);
  worker.onmessage = (ev) => {
    const m = ev.data;
    if (m.type === "ready") resolve(true);
    else if (m.type === "result") settle({ result: m.payload });
    else if (m.type === "error") { if (pending) settle({ error: m.payload && m.payload.message ? m.payload.message : String(m.payload) }); else reject(new Error(m.payload.message)); }
  };
  worker.onerror = (ev) => { const e = new Error(ev.message || "the worker failed"); if (pending) settle({ error: e.message }); else reject(e); };
});
window.__run = (payload) => new Promise((resolve) => {
  const t0 = performance.now();
  pending = (v) => {
    const ms = performance.now() - t0;
    if (v.result) {
      const keep = {};
      for (const [k, c] of Object.entries(v.result.competitors ?? {})) keep[k] = c && c.error !== undefined ? { error: String(c.error.message ?? c.error) } : { stats: c.stats };
      resolve({ ms, competitors: keep });
    } else resolve({ ms, error: v.error });
  };
  worker.postMessage({ type: "start", payload });
});
window.__stopWorker = () => { settle({ error: "the worker was stopped" }); if (worker) worker.terminate(); worker = null; };
</script>`;
server = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (path === "/__harness.html") return void res.writeHead(200, { "content-type": "text/html" }).end(HARNESS);
  const file = normalize(join(dist, path === "/" ? "index.html" : path));
  if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) return void res.writeHead(404).end("not found");
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const origin = `http://127.0.0.1:${server.address().port}`;
const page = await browser.newPage();
page.setDefaultTimeout(0);
await page.goto(`${origin}/__harness.html`);

function withLimit(promise, ms, what) {
  let timer;
  const limit = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(what)), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}
async function startWorker() {
  await withLimit(page.evaluate(() => window.__startWorker()), LOAD_LIMIT_MS, "the worker did not become ready in 5 minutes");
}
try {
  console.log("starting the worker (Pyodide and the wheels load first; not part of any run's time)");
  await startWorker();
} catch (e) {
  await stop(`The worker did not start: ${e.message}. Nothing was written.`);
}

// ---- 5. the runs: every one is kept, none is repeated ----
const round1 = (x) => Math.round(x * 10) / 10;
/** The run's outcome as a record: ok only when all four plans returned stats. */
function summarise(outcome) {
  const seconds = round1(outcome.ms / 1000);
  const base = { seconds, over_limit: seconds > LIMIT_SECONDS };
  if (outcome.error) return { ...base, ok: false, error: outcome.error };
  const totals = {};
  const quantum_share = {};
  const problems = [];
  for (const name of COMPETITORS) {
    const c = outcome.competitors?.[name];
    const total = c?.stats?.total_picks;
    const share = c?.stats?.quantum_share;
    if (!c || c.error !== undefined) problems.push(`${name}: ${c ? c.error : "missing"}`);
    else if (!Number.isInteger(total) || typeof share !== "number") problems.push(`${name}: no total_picks or quantum_share`);
    else {
      totals[name] = total;
      quantum_share[name] = share;
    }
  }
  return problems.length
    ? { ...base, ok: false, error: problems.join("; "), totals, quantum_share }
    : { ...base, ok: true, totals, quantum_share };
}

const maps = {};
const daily = [];
const ruleEntries = {};
const toRun = ONLY
  ? DRY ? [plan[0]] : plan
  : DRY ? [plan.find((p) => p.kind === "us"), plan.find((p) => p.kind === "daily")] : plan;
for (const [i, p] of toRun.entries()) {
  let outcome;
  let restart = false;
  try {
    outcome = await withLimit(page.evaluate((req) => window.__run(req), p.request), RUN_LIMIT_MS, "the run took longer than 10 minutes");
  } catch (e) {
    outcome = { ms: RUN_LIMIT_MS, error: String(e.message).split("\n")[0] };
    restart = true;
  }
  const s = summarise(outcome);
  const label = p.kind === "daily" ? `daily ${p.date} (seed ${p.seed})` : `${p.map}, seed ${p.seed}`;
  if (p.kind === "rule") {
    // One line per run: map, seed, seconds, status, the four totals and the four quantum shares (simulation).
    const names = COMPETITORS.join("/");
    const tot = s.totals ? COMPETITORS.map((n) => s.totals[n] ?? "-").join("/") : "-";
    const sh = s.quantum_share ? COMPETITORS.map((n) => (s.quantum_share[n] === undefined ? "-" : `${(s.quantum_share[n] * 100).toFixed(1)}%`)).join("/") : "-";
    console.log(
      `[${i + 1}/${toRun.length}] map ${p.map}, seed ${p.seed}, ${s.seconds} s, ${s.ok ? "ok" : "FAILED"}${s.over_limit ? ` (OVER THE ${LIMIT_SECONDS} s LIMIT)` : ""}` +
        `, totals ${names} = ${tot}, quantum share ${names} = ${sh} (simulation)${s.error ? ` (${s.error})` : ""}`,
    );
  } else {
    const totals = s.totals ? COMPETITORS.map((n) => s.totals[n] ?? "-").join("/") : "-";
    const share = s.quantum_share?.Hybrid !== undefined ? ` hybrid quantum share ${(s.quantum_share.Hybrid * 100).toFixed(1)}%` : "";
    console.log(
      `[${i + 1}/${toRun.length}] ${label}: ${s.ok ? "ok" : "FAILED"}, ${s.seconds} s, totals ${totals}${share}` +
        `${s.over_limit ? `  OVER THE ${LIMIT_SECONDS} s LIMIT` : ""}${s.error ? ` (${s.error})` : ""}`,
    );
  }
  if (p.kind === "rule") {
    // What the gate's fixtureMatches reads: the data timestamp, the point count, `edges` (the edges of the
    // map as shown) and r. `made_with` says when, with what, the runs were made (the header of the file is not touched).
    ruleEntries[p.map] ??= {
      fixture: {
        osm_data_timestamp: p.fixture.source.osm_data_timestamp,
        points: p.fixture.points.length,
        edges: p.fixture.edges.length,
        r: p.fixture.r,
      },
      made_with: { date: new Date().toISOString().slice(0, 10), commit, chromium: chromiumVersion, pyodide },
      runs: [],
    };
    ruleEntries[p.map].runs.push({ seed: p.seed, ...s });
  } else if (p.kind === "us") {
    maps[p.map] ??= {
      fixture: {
        osm_data_timestamp: p.fixture.source.osm_data_timestamp,
        points: p.fixture.points.length,
        walking_edges: p.fixture.walking_edges.length,
        r: p.fixture.r,
      },
      runs: [],
    };
    maps[p.map].runs.push({ seed: p.seed, ...s });
  } else {
    daily.push({ date: p.date, seed: p.seed, points: p.map.points.length, edges: p.map.edges.length, ...s });
  }
  if (restart) {
    try {
      await page.evaluate(() => window.__stopWorker());
      await startWorker();
    } catch (e) {
      await stop(`The worker could not be restarted after run ${i + 1}: ${e.message}. Nothing was written.`);
    }
  }
}

if (DRY) {
  await cleanup();
  console.log(`\nDRY RUN: ${toRun.length} run${toRun.length === 1 ? "" : "s"}, nothing was written (${outFile} is untouched).`);
  if (ONLY && !NO_BUILD) console.log("web/dist is now a build made with VITE_RULE_MAPS=1 (the same as the default build). Rebuild it if you need it: npm.cmd run build");
  process.exit(0);
}

// ---- 6a. --only: merge only the named entries, byte for byte elsewhere ----
if (ONLY) {
  let text;
  try {
    text = mergeChecks(readFileSync(outFile, "utf8"), ruleEntries);
  } catch (e) {
    await stop(e.message, 1);
  }
  const tmpOnly = `${outFile}.tmp`;
  try {
    writeFileSync(tmpOnly, text);
    renameSync(tmpOnly, outFile);
  } catch (e) {
    rmSync(tmpOnly, { force: true });
    await stop(`Could not write ${outFile} (${e.message}).`);
  }
  await cleanup();
  console.log(`\nWrote only ${ONLY.join(", ")} in ${outFile}. Every other entry is unchanged.`);
  // The gate's own logic (runsProblem, then fixtureMatches), on what was just written.
  for (const name of ONLY) {
    const entry = ruleEntries[name];
    const reason = app.runsProblem(entry) ?? (app.fixtureMatches(entry, ruleFixtures[name]) ? null : "the check does not match the fixture");
    console.log(`${name}: ${reason === null ? "listed" : `not listed: ${reason}`} (listing also needs a build without VITE_RULE_MAPS=0)`);
  }
  const runs = Object.values(ruleEntries).flatMap((m) => m.runs);
  console.log(`${runs.length} runs, ${runs.filter((r) => !r.ok).length} failed, ${runs.filter((r) => r.over_limit).length} over the ${LIMIT_SECONDS} s limit.`);
  console.log("web/dist is now a build made with VITE_RULE_MAPS=1 (the same as the default build). Rebuild it if you need it: npm.cmd run build");
  process.exit(0);
}

// ---- 6. write once, atomically ----
const file = {
  date: new Date().toISOString().slice(0, 10),
  commit,
  chromium: chromiumVersion,
  pyodide,
  limit_seconds: LIMIT_SECONDS,
  protocol:
    "Built site, Chromium through Playwright, one worker, the runs one after the other in this order. " +
    "US maps: walking distance, seeds 1, 2 and 3. Daily_Check: Today's map of 2026-12-01 to 2026-12-10, each with its Daily_Seed. " +
    "Each run asks for all four plans with the app defaults. Seconds: from the start message to the result, worker loading not included. " +
    "Every run is written, none is repeated. Quantum share is the fraction of picks from the atoms (0 to 1).",
  maps,
  daily,
};
const tmpOut = `${outFile}.tmp`;
try {
  writeFileSync(tmpOut, JSON.stringify(file, null, 2) + "\n");
  renameSync(tmpOut, outFile);
} catch (e) {
  rmSync(tmpOut, { force: true });
  await stop(`Could not write ${outFile} (${e.message}).`);
}
await cleanup();
const all = [...Object.values(maps).flatMap((m) => m.runs), ...daily];
const over = all.filter((r) => r.over_limit).length;
const failed = all.filter((r) => !r.ok).length;
console.log(`\nWrote ${outFile}: ${all.length} runs, ${failed} failed, ${over} over the ${LIMIT_SECONDS} s limit.`);
if (over > 0) console.log(`Runs over ${LIMIT_SECONDS} s are written with "over_limit": true. Nothing else was changed.`);
