// Pure parts of the results recorder (ui spec, task 16.2). No browser, no file or
// network access here, so vitest can test them. The node script record-results.mjs
// only wires these to Playwright.
//
// Honesty: every run goes in the file. A run is "ok", "bad" (a check failed) or
// "failed" (error or the 10 minute limit). Nothing is retried, removed or replaced.
// No durations are recorded anywhere.

export const COMPETITORS = ["Atoms_Alone", "Hybrid", "Annealing_Rules", "Coin_Flip_Rules"];

/** Map names exactly as the Results_Page and the example file use them. */
export const MAPS = ["Wifi hall", "Wifi hall, sparse control", "Kadıköy, Istanbul"];

/** Seeds 1 to 10, fixed in advance. */
export const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** The run order, which is also the file order: maps in order, seeds 1 to 10 for each. */
export function planRuns() {
  const out = [];
  for (const map of MAPS) for (const seed of SEEDS) out.push({ map, seed });
  return out;
}

/** Same rounding as formatPercent in scoreboard-model.ts: a percent with one decimal. */
export function percentOne(fraction) {
  return Math.round(fraction * 1000) / 10;
}

/** App commit text: the hash, plus " dirty" when `git status --porcelain` printed anything. */
export function commitLabel(hash, porcelain) {
  const h = String(hash).trim();
  return String(porcelain).trim() === "" ? h : `${h} dirty`;
}

/** Reads `NAME = number` from a Python source text. Throws if it is not there. */
export function readPyNumber(source, name) {
  const m = new RegExp(`^${name}\\s*=\\s*([0-9][0-9._e+-]*)\\s*(?:#.*)?$`, "m").exec(source);
  if (!m) throw new Error(`constant ${name} not found in the engine source`);
  const n = Number(m[1]);
  if (!Number.isFinite(n)) throw new Error(`constant ${name} is not a number in the engine source`);
  return n;
}

/**
 * The checks of one Competitor result against the request that produced it:
 *  - known ids: every id in every Round is a point of the request
 *  - shared edge: no two picked points of one Round share an edge of the request
 *  - double pick: no point is picked twice, in one Round or in two Rounds
 * Returns [{ competitor, check, ok, detail }] for the three checks.
 */
export function checkCompetitor(name, entry, request) {
  const known = new Set(request.points.map((p) => p.id));
  const edges = request.graph.edges ?? [];
  const rounds = Array.isArray(entry?.rounds) ? entry.rounds : null;
  const results = [];
  const add = (check, detail) => results.push({ competitor: name, check, ok: detail === null, detail: detail ?? "" });

  if (rounds === null) {
    for (const check of ["known ids", "shared edge", "double pick"]) add(check, "the result has no rounds list");
    return results;
  }

  let unknown = null;
  rounds.forEach((r, i) => {
    for (const id of r?.picks ?? []) {
      if (unknown === null && !known.has(id)) unknown = `round ${i + 1} has the id "${id}", which is not a point of the map`;
    }
  });
  add("known ids", unknown);

  let shared = null;
  rounds.forEach((r, i) => {
    const set = new Set(r?.picks ?? []);
    for (const [a, b] of edges) {
      if (shared === null && set.has(a) && set.has(b)) shared = `round ${i + 1} picked "${a}" and "${b}", which share an edge`;
    }
  });
  add("shared edge", shared);

  let double = null;
  const seen = new Map();
  rounds.forEach((r, i) => {
    for (const id of r?.picks ?? []) {
      if (double === null && seen.has(id)) {
        double = seen.get(id) === i
          ? `"${id}" is picked twice in round ${i + 1}`
          : `"${id}" is picked in round ${seen.get(id) + 1} and in round ${i + 1}`;
      }
      if (!seen.has(id)) seen.set(id, i);
    }
  });
  add("double pick", double);

  return results;
}

/** Plain one-line reason from an engine error value. */
export function plainReason(raw) {
  let text = "";
  if (typeof raw === "string") text = raw;
  else if (raw && typeof raw === "object" && typeof raw.message === "string") text = raw.message;
  text = text.split("\n")[0].replace(/^[A-Za-z_]+:\s*/, "").replace(/\s+/g, " ").trim();
  if (text.length > 200) text = text.slice(0, 200) + "...";
  return text || "no reason was given";
}

function zeroMap() {
  return Object.fromEntries(COMPETITORS.map((n) => [n, 0]));
}

/** A failed run: no numbers, a reason. Used for errors, crashes and the time limit. */
export function failedRecord(map, seed, reason) {
  return {
    seed,
    map,
    picks: zeroMap(),
    quantum_share: zeroMap(),
    atoms_not_needed: false,
    splits: 0,
    skipped_tiles: 0,
    status: "failed",
    reason,
  };
}

/**
 * Builds the Run_Record of one run and the list of checks that were run.
 * `outcome` is { error: text } when the worker failed, else { result } with
 * result.competitors (the engine's result object, or at least rounds and stats).
 * Returns { record, checks }.
 */
export function assembleRecord({ map, seed, request, outcome }) {
  if (outcome.error !== undefined) {
    return { record: failedRecord(map, seed, plainReason(outcome.error)), checks: [] };
  }
  const competitors = outcome.result?.competitors ?? {};

  for (const name of COMPETITORS) {
    const entry = competitors[name];
    if (entry === undefined || entry === null) {
      return { record: failedRecord(map, seed, `${name} returned no result`), checks: [] };
    }
    if (typeof entry === "object" && "error" in entry) {
      return { record: failedRecord(map, seed, `${name} could not finish: ${plainReason(entry.error)}`), checks: [] };
    }
    const total = entry.stats?.total_picks;
    const share = entry.stats?.quantum_share;
    if (!Number.isInteger(total) || total < 0 || typeof share !== "number" || !Number.isFinite(share)) {
      return { record: failedRecord(map, seed, `${name} returned stats without total_picks or quantum_share`), checks: [] };
    }
  }

  const picks = {};
  const quantum_share = {};
  for (const name of COMPETITORS) {
    picks[name] = competitors[name].stats.total_picks;
    quantum_share[name] = percentOne(competitors[name].stats.quantum_share);
  }
  const hybrid = competitors.Hybrid.stats;
  const record = {
    seed,
    map,
    picks,
    quantum_share,
    // The Hybrid's own numbers (see the protocol text).
    atoms_not_needed: hybrid.atoms_not_needed === true,
    splits: Number.isInteger(hybrid.splits) ? hybrid.splits : 0,
    skipped_tiles: Number.isInteger(hybrid.skipped_tiles) ? hybrid.skipped_tiles : 0,
    status: "ok",
  };

  const checks = COMPETITORS.flatMap((name) => checkCompetitor(name, competitors[name], request));
  const bad = checks.find((c) => !c.ok);
  if (bad) {
    record.status = "bad";
    record.reason = `${bad.competitor} failed the check "${bad.check}": ${bad.detail}`;
  }
  return { record, checks };
}

export const PROTOCOL_TEXT =
  "Fixed before any run. " +
  "Where: the built site, in Chromium driven by Playwright, with the same worker.js and Pyodide a visitor gets. One worker, runs one after the other. " +
  "Maps, in this order: Wifi hall (walls off), Wifi hall, sparse control (walls off), and Kadıköy, Istanbul (walking distance). " +
  "Seeds 1 to 10 for each map, 30 runs in total, in that order. The order of the runs in this file is the order they were made. " +
  "Settings: the app defaults and all four competitors in one request. Shots, steps, tile size and top group share are read from the engine source. " +
  "Each request is built by the app's own request builder, so it is what the page sends. The sparse hall is not in the page, so its request is built the same way from its fixture file. " +
  "Every run is in this file. A run that errors, or runs longer than 10 minutes, is marked failed with the reason. A competitor that returns an error also makes the run failed. " +
  "Nothing is retried, removed or replaced. If a run goes over 10 minutes the worker is stopped and a new one is started for the next run. " +
  "Each result is checked before it is written: every round has only known point ids, no two picked points of a round share an edge of the request, and no point is picked in two rounds. A run that fails a check is marked bad, with the competitor and the check named. " +
  "Picks are the total picks over all rounds. Quantum share is the percent of picks that came from the atoms, with one decimal. " +
  "The columns atoms not needed, splits and skipped tiles are the hybrid's. " +
  "No durations are recorded. All results are simulation.";

/** Plain protocol settings object from the engine constants. */
export function buildSettings(engine) {
  return {
    shots: engine.shots,
    steps: engine.steps,
    tile_size: engine.tile_size,
    top_group_share: engine.top_group_share,
    seeds: [...SEEDS],
    maps: {
      [MAPS[0]]: "walls off",
      [MAPS[1]]: "walls off",
      [MAPS[2]]: "walking distance",
    },
    competitors: [...COMPETITORS],
    app_settings: "defaults",
  };
}

/** The whole results file. Same shape as ResultsFile in web/src/data/results.ts. */
export function assembleFile({ settings, runs, date, commit, chromium, pyodide }) {
  return {
    example: false,
    protocol: { text: PROTOCOL_TEXT, settings },
    date,
    commit,
    chromium,
    pyodide,
    runs,
  };
}

/**
 * `--check` (experience spec, Requirement 17): compare new records with the committed ones,
 * in order. Returns one plain line per difference; an empty list means every run reproduced.
 * Compared: seed, map, picks, quantum share, atoms not needed, splits, skipped tiles, status and
 * reason. Nothing is rounded beyond what the record already holds.
 */
export function compareRecords(committed, fresh) {
  const out = [];
  if (committed.length !== fresh.length) {
    out.push(`the file has ${committed.length} runs, the check made ${fresh.length}`);
  }
  const n = Math.min(committed.length, fresh.length);
  const fields = ["seed", "map", "atoms_not_needed", "splits", "skipped_tiles", "status", "reason"];
  for (let i = 0; i < n; i++) {
    const a = committed[i];
    const b = fresh[i];
    const where = `run ${i + 1} (${a.map}, seed ${a.seed})`;
    for (const f of fields) {
      if (JSON.stringify(a[f]) !== JSON.stringify(b[f])) {
        out.push(`${where}: ${f} was ${JSON.stringify(a[f])}, now ${JSON.stringify(b[f])}`);
      }
    }
    for (const group of ["picks", "quantum_share"]) {
      for (const name of COMPETITORS) {
        const x = a[group]?.[name];
        const y = b[group]?.[name];
        if (x !== y) out.push(`${where}: ${group} of ${name} was ${x}, now ${y}`);
      }
    }
  }
  return out;
}

/** The measured runs never carry lab settings. Returns a plain reason, or null when the request is fine. */
export function settingsProblem(request) {
  if (request && Object.prototype.hasOwnProperty.call(request, "settings")) {
    return "the request has lab settings; measured runs must use the defaults (no settings)";
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// `--add rule-maps` (rule-maps spec, task 4.2, Requirements 10.2, 10.3 and 9.4). Pure parts.
// The 30 runs above are never re-made by --add. It makes 20 more and adds one `added` block.
// ---------------------------------------------------------------------------------------------

export const ADDED_ID = "rule-maps";

/** Run `map` names of the added block: the fixture names. Park trees first, then Billboards. */
export const RULE_MAP_NAMES = ["park_trees", "billboards"];

/** The fixture file and the kind validateRuleMap wants, per map name. */
export const RULE_MAP_FILES = {
  park_trees: { file: "park_trees.json", kind: "park" },
  billboards: { file: "billboards.json", kind: "billboards" },
};

/**
 * The protocol text of the added block, fixed in the rule-maps design ("Measured runs")
 * before any run. Word for word; a test compares it with design.md.
 */
export const ADDED_PROTOCOL_TEXT =
  "Fixed before any run. " +
  "Where: the built site, in Chromium driven by Playwright, with the same worker.js and Pyodide a visitor gets. One worker, runs one after the other. " +
  "Maps, in this order: Park trees (straight line, r 10 m) and Billboards (the fixture's edges, Minnesota Statutes 173.16, subd. 4(b)(1)). " +
  "Seeds 1 to 10 for each map, 20 runs in total, in that order. " +
  "Each request is built by the app's own request builder with no settings (the measured defaults) and all four plans. " +
  "Every run is written, none is repeated. " +
  "These runs come after the first 30 and do not change them.";

/** The 20 runs of the added block, in order: Park trees seeds 1 to 10, then Billboards seeds 1 to 10. */
export function planAddedRuns() {
  const out = [];
  for (const map of RULE_MAP_NAMES) for (const seed of SEEDS) out.push({ map, seed });
  return out;
}

/** The value after `--add` (or `--add=`). Null when absent. Throws a plain message for anything but "rule-maps". */
export function parseAdd(argv) {
  let value;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--add") {
      value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) value = "";
    } else if (a.startsWith("--add=")) value = a.slice("--add=".length);
  }
  if (value === undefined) return null;
  if (value !== ADDED_ID) throw new Error(`--add needs a block name. Allowed: ${ADDED_ID}.`);
  return value;
}

/**
 * The `added` block. `runs` must be exactly the 20 planned runs in the planned order
 * (a run that never produced a result is a "failed" record, so every run has a place).
 */
export function buildAddedBlock({ runs, date, commit, chromium, pyodide }) {
  const plan = planAddedRuns();
  if (!Array.isArray(runs) || runs.length !== plan.length) {
    throw new Error(`the added block needs exactly ${plan.length} runs, got ${Array.isArray(runs) ? runs.length : "none"}`);
  }
  runs.forEach((r, i) => {
    if (r.map !== plan[i].map || r.seed !== plan[i].seed) {
      throw new Error(`run ${i + 1} is ${r.map}, seed ${r.seed}; the plan says ${plan[i].map}, seed ${plan[i].seed}`);
    }
  });
  return { id: ADDED_ID, protocol: { text: ADDED_PROTOCOL_TEXT }, date, commit, chromium, pyodide, runs };
}

/** The runs that did not produce a result (status "failed"). */
export function failedRuns(runs) {
  return runs.filter((r) => r.status === "failed");
}

const eolOf = (text) => (text.includes("\r\n") ? "\r\n" : "\n");
/** The serialisation the recorder has always used, with the file's own line ending. */
function serialiseFile(value, eol) {
  return (JSON.stringify(value, null, 2) + "\n").replaceAll("\n", eol);
}

/** The block with this id in a parsed results file, or undefined. */
export function findAddedBlock(file, id = ADDED_ID) {
  return Array.isArray(file?.added) ? file.added.find((b) => b && b.id === id) : undefined;
}

/**
 * The text of results.json with `block` added to `added`. Throws (so the caller writes nothing) when
 *  - a block with the same id exists (use --check),
 *  - the existing text is not exactly what the script's serialisation gives for its own content, or
 *  - everything except `added` would serialise differently after the change.
 * With no `added` yet, the new text must also start with the old text up to its last "}" (a byte guard).
 * The line ending of the existing text is kept.
 */
export function mergeAdded(existingText, block) {
  const eol = eolOf(existingText);
  let before;
  try {
    before = JSON.parse(existingText);
  } catch (e) {
    throw new Error(`results.json is not valid JSON (${e.message}). Nothing was written.`);
  }
  if (typeof before !== "object" || before === null || Array.isArray(before)) {
    throw new Error("results.json is not an object. Nothing was written.");
  }
  if (findAddedBlock(before, block.id)) {
    throw new Error(`results.json already has an added block "${block.id}". Use --check to compare it. Nothing was written.`);
  }
  if (before.added !== undefined && !Array.isArray(before.added)) {
    throw new Error("results.json has an `added` that is not a list. Nothing was written.");
  }
  if (serialiseFile(before, eol) !== existingText) {
    throw new Error("results.json is not in the script's own format, so writing it would change bytes outside `added`. Nothing was written.");
  }
  const text = serialiseFile({ ...before, added: [...(before.added ?? []), block] }, eol);
  const { added: _a, ...restBefore } = before;
  const { added: _b, ...restAfter } = JSON.parse(text);
  if (serialiseFile(restBefore, eol) !== serialiseFile(restAfter, eol)) {
    throw new Error("The change would alter the header or the first runs. Nothing was written.");
  }
  if (before.added === undefined) {
    const cut = existingText.lastIndexOf("}");
    const head = existingText.slice(0, cut).replace(/\s+$/, "");
    if (!text.startsWith(head + ",")) throw new Error("The change would alter bytes before `added`. Nothing was written.");
  }
  return text;
}

/** One entry per run: { index, label, diffs }, `diffs` empty when the run reproduced. */
export function perRunDiffs(committed, fresh) {
  const out = [];
  const n = Math.max(committed.length, fresh.length);
  for (let i = 0; i < n; i++) {
    const a = committed[i];
    const b = fresh[i];
    if (!a || !b) {
      out.push({ index: i + 1, label: `run ${i + 1}`, diffs: [`run ${i + 1}: ${a ? "the check did not make it" : "the file does not have it"}`] });
      continue;
    }
    out.push({ index: i + 1, label: `${a.map}, seed ${a.seed}`, diffs: compareRecords([a], [b]).map((d) => d.replace(/^run 1 /, `run ${i + 1} `)) });
  }
  return out;
}
