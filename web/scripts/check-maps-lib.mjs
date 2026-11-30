// Pure helpers of check-maps.mjs for `--only` (rule-maps spec, task 4.1, Requirements 10.1 and 9.1).
// No I/O here, so the tests can run them.

/** The check entries `--only` can make. Names are the keys of `maps` in map-checks.json. */
export const ONLY_NAMES = ["park_trees", "billboards"];

/**
 * The names after `--only` (or `--only=`), in the order given, each once. Null when `--only` is absent.
 * Throws an Error with a plain message for a missing, empty or unknown name.
 */
export function parseOnly(argv) {
  let value;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--only") {
      value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) value = "";
    } else if (a.startsWith("--only=")) value = a.slice("--only=".length);
  }
  if (value === undefined) return null;
  const allowed = ONLY_NAMES.join(", ");
  const names = value.split(",").map((s) => s.trim()).filter((s) => s !== "");
  if (names.length === 0) throw new Error(`--only needs a comma list of check names. Allowed names: ${allowed}.`);
  const unknown = names.filter((n) => !ONLY_NAMES.includes(n));
  if (unknown.length > 0) throw new Error(`Unknown name for --only: ${unknown.join(", ")}. Allowed names: ${allowed}.`);
  return [...new Set(names)];
}

/** The serialisation check-maps.mjs has always used, with the line ending of the file it replaces. */
function serialise(value, eol) {
  return (JSON.stringify(value, null, 2) + "\n").replaceAll("\n", eol);
}
const piece = (v) => JSON.stringify(v, null, 2);

/**
 * The text of map-checks.json with only the named `maps` entries replaced or added.
 * Throws (so the caller writes nothing) when
 *   - the existing text is not exactly what the script's serialisation gives for its own content
 *     (writing would change bytes outside the entries), or
 *   - after the merge, any other top-level key or any other `maps` entry serialises differently.
 * The line ending of the existing text (LF or CRLF, as the checkout made it) is kept.
 */
export function mergeChecks(existingText, entries) {
  const eol = existingText.includes("\r\n") ? "\r\n" : "\n";
  let before;
  try {
    before = JSON.parse(existingText);
  } catch (e) {
    throw new Error(`map-checks.json is not valid JSON (${e.message}). Nothing was written.`);
  }
  if (serialise(before, eol) !== existingText) {
    throw new Error("map-checks.json is not in the script's own format, so writing it would change bytes outside the new entries. Nothing was written.");
  }
  if (typeof before.maps !== "object" || before.maps === null) throw new Error("map-checks.json has no `maps` object. Nothing was written.");
  const names = Object.keys(entries);
  const text = serialise({ ...before, maps: { ...before.maps, ...entries } }, eol);
  const after = JSON.parse(text);
  for (const key of Object.keys(before)) {
    if (key === "maps") continue;
    if (piece(before[key]) !== piece(after[key])) throw new Error(`The merge would change "${key}". Nothing was written.`);
  }
  if (Object.keys(after).length !== Object.keys(before).length) throw new Error("The merge would add a top-level key. Nothing was written.");
  for (const key of Object.keys(before.maps)) {
    if (names.includes(key)) continue;
    if (piece(before.maps[key]) !== piece(after.maps[key])) throw new Error(`The merge would change the entry "${key}". Nothing was written.`);
  }
  for (const key of Object.keys(after.maps)) {
    if (!names.includes(key) && !(key in before.maps)) throw new Error(`The merge would add the entry "${key}". Nothing was written.`);
  }
  return text;
}
