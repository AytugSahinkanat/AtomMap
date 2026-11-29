// Records the How_File web/public/how-it-works.json (experience spec, task 20.2, Requirement 32).
//
//   npm run record-how-it-works                 build dist, run Kadıköy (walking) seed 1, write the file
//   npm run record-how-it-works -- --no-build   reuse an existing dist/
//   npm run record-how-it-works -- --dry-run    run, compare, print the file, write NOTHING
//
// One measured run, fixed in advance: Kadıköy, walking distance, Run_Number (seed) 1, Measured_Defaults
// (the request has no settings), all four plans in one request, progress events on. The request is
// built by the app's own buildRequest, in the built site, in Chromium, like record-results.mjs.
//
// The file holds: the FIRST `simulate` event of the Hybrid with the `frequencies` event that follows
// it (the group's ids and the frequency of each id), and each plan's picked ids (read from its rounds
// as "Show them on the map" reads them), its total and its quantum share.
//
// The file is written ONLY when the four totals and shares equal the Kadıköy seed-1 row of
// web/public/results.json. Otherwise nothing is written and the exit code is 1. This script NEVER
// writes results.json.

import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { COMPETITORS, assembleRecord, commitLabel, percentOne, settingsProblem } from "./record-lib.mjs";

const web = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repo = resolve(web, "..");
const dist = join(web, "dist");
const resultsFile = join(web, "public", "results.json");
const outFile = join(web, "public", "how-it-works.json");
const DRY = process.argv.includes("--dry-run");
const MAP_NAME = "Kadıköy, Istanbul";
const SEED = 1;
const LOAD_LIMIT_MS = 5 * 60 * 1000;
const RUN_LIMIT_MS = 10 * 60 * 1000;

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

/** JSON with sorted keys at every level (arrays keep their order), two spaces, final newline. */
function sortedJson(value) {
  const sort = (v) => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])]));
    return v;
  };
  return JSON.stringify(sort(value), null, 2) + "\n";
}

// ---- 1. the results.json row, read first: a missing row stops here ----
let row;
try {
  const committed = JSON.parse(readFileSync(resultsFile, "utf8"));
  row = committed.runs.find((r) => r.map === MAP_NAME && r.seed === SEED);
  if (!row) throw new Error(`it has no row for ${MAP_NAME}, seed ${SEED}`);
} catch (e) {
  await stop(`Cannot read the ${MAP_NAME} seed ${SEED} row of web/public/results.json (${e.message}). Nothing was run.`);
}
console.log(`results.json row: picks ${COMPETITORS.map((n) => row.picks[n]).join(", ")}; share ${COMPETITORS.map((n) => row.quantum_share[n]).join(", ")}`);

// ---- 2. commit (before the build) ----
let commit;
try {
  commit = commitLabel(git(["rev-parse", "HEAD"]), git(["status", "--porcelain"]));
} catch (e) {
  await stop(`Cannot read the git commit: ${e.message}`);
}
console.log(`app commit: ${commit}`);

// ---- 3. build ----
if (!process.argv.includes("--no-build")) {
  console.log("building dist (node scripts/build-site.mjs)");
  const r = spawnSync(process.execPath, [join(web, "scripts", "build-site.mjs")], { cwd: web, stdio: "inherit" });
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

// ---- 4. the app's own buildRequest ----
tmp = mkdtempSync(join(tmpdir(), "atommap-how-"));
let buildRequest;
try {
  const { build } = await import("vite");
  mkdirSync(join(tmp, "entry"));
  const entry = join(tmp, "entry", "entry.ts");
  writeFileSync(entry, `export { buildRequest } from ${JSON.stringify(join(web, "src", "screens", "map-request.ts").replaceAll("\\", "/"))};\n`);
  await build({
    root: web,
    configFile: false,
    logLevel: "warn",
    build: {
      outDir: join(tmp, "out"),
      emptyOutDir: true,
      minify: false,
      lib: { entry, formats: ["es"], fileName: () => "map-request.mjs" },
    },
  });
  ({ buildRequest } = await import(pathToFileURL(join(tmp, "out", "map-request.mjs")).href));
} catch (e) {
  await stop(`Cannot bundle web/src/screens/map-request.ts (${e.message}). Nothing was written.`);
}

// ---- 5. the request, from the committed fixture ----
const fixtureFile = join(repo, "fixtures", "place_kadikoy.json");
if (!existsSync(fixtureFile)) await stop("fixtures/place_kadikoy.json is missing. Nothing was written.");
const kadikoy = JSON.parse(readFileSync(fixtureFile, "utf8"));
const request = buildRequest({ mode: "place", points: kadikoy.points, walkingEdges: kadikoy.walking_edges, walking: true, r: kadikoy.r }, SEED);
const lab = settingsProblem(request);
if (lab) await stop(`The request: ${lab}. Nothing was written.`);
if (!Array.isArray(request.graph.edges)) await stop("The request has no edge list. Nothing was written.");

// ---- 6. Chromium ----
try {
  const { chromium } = await import("playwright");
  browser = await chromium.launch();
} catch (e) {
  await stop(`Chromium cannot start (${String(e.message).split("\n")[0]}). Try: npx playwright install chromium`);
}
const chromiumVersion = browser.version();
console.log(`Chromium ${chromiumVersion}`);

// ---- 7. static server: dist plus the harness page (not written into dist) ----
const TYPES = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml",
  ".whl": "application/octet-stream", ".zip": "application/zip", ".map": "application/json",
};
// The harness creates the worker, sends the request and returns the answer. It keeps only the
// Hybrid's `simulate` and `frequencies` progress events (the file needs the first group only).
const HARNESS = `<!doctype html><meta charset="utf-8"><title>harness</title><script>
let worker = null, pending = null;
const events = [];
function settle(v) { const p = pending; pending = null; if (p) p(v); }
window.__startWorker = () => new Promise((resolve, reject) => {
  worker = new Worker(new URL("worker.js", location.href).href);
  worker.onmessage = (ev) => {
    const m = ev.data;
    if (m.type === "ready") resolve(true);
    else if (m.type === "progress") {
      const p = m.payload;
      if (p && p.type === "run" && p.competitor === "Hybrid" && (p.kind === "simulate" || p.kind === "frequencies")) events.push(p);
    }
    else if (m.type === "competitor_done") { /* not needed */ }
    else if (m.type === "result") settle({ result: m.payload });
    else if (m.type === "error") { if (pending) settle({ error: m.payload }); else reject(new Error(m.payload.message)); }
  };
  worker.onerror = (ev) => { const e = new Error(ev.message || "the worker failed"); if (pending) settle({ error: e.message }); else reject(e); };
});
window.__run = (payload) => new Promise((resolve) => {
  events.length = 0;
  pending = (v) => {
    if (v.result) {
      const keep = {};
      for (const [k, c] of Object.entries(v.result.competitors ?? {})) keep[k] = c && c.error !== undefined ? { error: c.error } : { rounds: c.rounds, stats: c.stats };
      resolve({ result: { competitors: keep }, events: events.slice() });
    } else resolve(v);
  };
  worker.postMessage({ type: "start", payload });
});
</script>`;

server = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? "/").split("?")[0]);
  if (path === "/__harness.html") {
    res.writeHead(200, { "content-type": "text/html" }).end(HARNESS);
    return;
  }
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

const page = await browser.newPage();
page.setDefaultTimeout(0);
await page.goto(`${origin}/__harness.html`);

function withLimit(promise, ms, what) {
  let timer;
  const limit = new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(what)), ms); });
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}
try {
  console.log("starting the worker (Pyodide and the wheels load first)");
  await withLimit(page.evaluate(() => window.__startWorker()), LOAD_LIMIT_MS, "the worker did not become ready in 5 minutes");
} catch (e) {
  await stop(`The worker did not start: ${e.message}. Nothing was written.`);
}

// ---- 8. the run ----
console.log(`running ${MAP_NAME}, walking, seed ${SEED}`);
let outcome;
try {
  outcome = await withLimit(page.evaluate((p) => window.__run(p), request), RUN_LIMIT_MS, "the run took longer than 10 minutes");
} catch (e) {
  await stop(`The run failed: ${String(e.message).split("\n")[0]}. Nothing was written.`);
}
if (outcome.error !== undefined) await stop(`The run failed: ${JSON.stringify(outcome.error)}. Nothing was written.`);

const { record, checks } = assembleRecord({ map: MAP_NAME, seed: SEED, request, outcome });
for (const c of checks.filter((x) => !x.ok)) console.log(`  FAIL ${c.competitor}: ${c.check} - ${c.detail}`);
if (record.status !== "ok") await stop(`The run is ${record.status}${record.reason ? ` (${record.reason})` : ""}. Nothing was written.`);

// ---- 9. totals and shares against the results.json row ----
const diffs = [];
for (const n of COMPETITORS) {
  if (record.picks[n] !== row.picks[n]) diffs.push(`${n}: total ${row.picks[n]} in results.json, ${record.picks[n]} in this run`);
  if (record.quantum_share[n] !== row.quantum_share[n]) diffs.push(`${n}: share ${row.quantum_share[n]}% in results.json, ${record.quantum_share[n]}% in this run`);
}
if (diffs.length > 0) {
  await stop(
    `The run does NOT equal the ${MAP_NAME} seed ${SEED} row of web/public/results.json. Nothing was written.\n` +
      diffs.map((d) => `  ${d}`).join("\n") +
      "\nSomething that changes map results has moved. The owner must hear about it.",
  );
}

// ---- 10. the plans' picks and the first Hybrid group ----
const comps = outcome.result.competitors;
const plans = {};
for (const n of COMPETITORS) {
  const picks = comps[n].rounds.flatMap((r) => (Array.isArray(r.picks) ? r.picks.map(String) : []));
  if (picks.length !== comps[n].stats.total_picks) await stop(`${n} has ${picks.length} picked ids but total_picks ${comps[n].stats.total_picks}. Nothing was written.`);
  plans[n] = { total: comps[n].stats.total_picks, share: percentOne(comps[n].stats.quantum_share), picks };
}

const events = outcome.events;
const iSim = events.findIndex((e) => e.kind === "simulate");
if (iSim === -1) await stop("The Hybrid sent no simulate event. Nothing was written.");
const sim = events[iSim];
const freqEv = events.slice(iSim + 1).find((e) => e.kind === "frequencies");
if (!freqEv) await stop("No frequencies event follows the first simulate event of the Hybrid. Nothing was written.");
if (freqEv.round !== sim.round || freqEv.step !== sim.step) {
  await stop(`The frequencies event (round ${freqEv.round}, step ${freqEv.step}) is not the first group's (round ${sim.round}, step ${sim.step}). Nothing was written.`);
}
const ids = (freqEv.tile ?? sim.tile ?? []).map(String);
const freq = {};
for (const id of ids) {
  const f = freqEv.frequencies?.[id];
  if (typeof f !== "number" || !Number.isFinite(f)) await stop(`The frequencies event has no number for "${id}". Nothing was written.`);
  freq[id] = f;
}
if (ids.length === 0) await stop("The first Hybrid group is empty. Nothing was written.");

const file = {
  v: 1,
  made: { date: new Date().toISOString().slice(0, 10), commit, chromium: chromiumVersion, pyodide },
  map: "kadikoy",
  mode: "walking",
  run_number: SEED,
  settings: "measured defaults",
  group: { competitor: "Hybrid", round: sim.round, step: sim.step, ids, freq },
  plans,
};
const text = sortedJson(file);
console.log(`group: round ${sim.round}, step ${sim.step}, ${ids.length} points`);
console.log(`plans: ${COMPETITORS.map((n) => `${n} ${plans[n].total} (${plans[n].share}%)`).join(", ")}`);
console.log(`file size: ${Buffer.byteLength(text)} bytes`);

// ---- 11. write once, atomically ----
if (DRY) {
  await cleanup();
  console.log("\nDRY RUN: nothing was written.");
  process.exit(0);
}
const tmpOut = `${outFile}.tmp`;
try {
  writeFileSync(tmpOut, text);
  renameSync(tmpOut, outFile);
} catch (e) {
  rmSync(tmpOut, { force: true });
  await stop(`Could not write how-it-works.json (${e.message}).`);
}
await cleanup();
console.log(`\nThe run equals the results.json row. Wrote ${outFile}.`);
