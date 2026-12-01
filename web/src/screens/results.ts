// Results_Page: renders a validated ResultsFile (ui spec, Requirement 13).
// renderResultsPage is pure. showResults holds the loading and error flow.
// All dynamic text is set with textContent. No sorting, totals or ranking.

import { ruleListed } from '../scenes/maps';
import {
  listedAddedBlocks,
  loadResults,
  validateResults,
  type AddedBlock,
  type ResultsFile,
  type RunRecord,
  type ValidateResult,
} from '../data/results';
import type { ContentPage } from '../scenes/content-page';
import { sectionsFor } from '../scenes/page-model';
import { summaryLines } from '../data/measured-summary';
import { CARD_LABELS, CARD_ORDER, CITATION, IDEAL_SIMULATION_NOTE, formatPercent, type EngineName } from '../scoreboard-model';

export const EXAMPLE_NOTICE = 'This is example data, not a measurement.';
export const RESULT_LABEL = 'simulation';
export const BACK_LABEL = 'Back to the maps';

/** Section ids of the Measured_Page; the Side_Panel links to them (pages spec, design "Measured_Page structure"). */
export const MEASURED_SUMMARY_ID = 'measured-summary';
export const MEASURED_PROTOCOL_ID = 'measured-protocol';
export const MEASURED_FIRST_ID = 'measured-first';
export const measuredAddedId = (blockId: string): string => `measured-added-${blockId}`;

export const SUMMARY_HEADING = 'Summary';
export const SUMMARY_INTRO = 'Counted from the tables below. All results are simulation.';
export const SUMMARY_WHY: readonly string[] = [
  'The atoms get work to do on dense, tangled maps like the wifi hall, and even there they make only a minority of the picks.',
  'On chains and sparse maps, the safe rules often make every pick first, and the atoms never get a turn.',
  'This page is about where atoms fit, not about a score.',
];
export const COLUMN_RULES_ALONE = 'Rules finished alone';
export const CAPTION_NOTE = 'The column "Rules finished alone" is called "atoms not needed" in the protocol text.';
export const FIRST_RUNS_HEADING = (n: number): string => `First ${n} runs`;
export const ADDED_HEADING = 'Runs added later';
/** Experience spec, Requirement 13.7: the measured protocol does not cover the US maps or Today's map. */
export const PROTOCOL_SCOPE = 'The measured protocol covers the wifi hall, the sparse wifi hall and Kadıköy only.';
export const REPRODUCIBILITY_NOTE =
  "These numbers come from the browser build. The same seed gives the same row in this app. A desktop Python run of the same 30 requests matched in 17 of 30 runs; in the others the hybrid's numbers differed slightly, because of floating point details in the simulation and the atom layout. Annealing and coin flip matched in all 30.";

/** Link back to the map flow, shown in every Results_Page state. */
function backLink(): HTMLAnchorElement {
  const a = el('a', BACK_LABEL, 'back-link');
  a.href = '#/maps';
  return a;
}

/** "17.5%", "0%". The file stores quantum_share as a percent. One decimal at most. */
export function formatShare(percent: number): string {
  const p = Math.round(percent * 10) / 10;
  return (Number.isInteger(p) ? String(p) : p.toFixed(1)) + '%';
}

/** Plan name as on the cards when `s` is an engine name, else null. */
function planName(s: string): string | null {
  return Object.prototype.hasOwnProperty.call(CARD_LABELS, s) ? CARD_LABELS[s as EngineName] : null;
}

/** A settings key as plain words: "tile_size" becomes "tile size". Engine names show as card names. */
export function formatSettingKey(k: string): string {
  return planName(k) ?? k.replace(/_/g, ' ').toLowerCase();
}

/** A settings value as plain text: "1 to 10", "a, b, c", "key: value". No JSON. */
export function formatSetting(v: unknown, key?: string): string {
  if (typeof v === 'string') return planName(v) ?? v.replace(/_/g, ' ');
  if (typeof v === 'number' && key !== undefined && /share$/i.test(key) && v >= 0 && v <= 1) {
    return formatPercent(v);
  }
  if (Array.isArray(v)) {
    const consecutive =
      v.length >= 3 &&
      v.every((x, i) => Number.isInteger(x) && (i === 0 || x === (v[i - 1] as number) + 1));
    if (consecutive) return `${v[0]} to ${v[v.length - 1]}`;
    return v.map((x) => formatSetting(x)).join(', ');
  }
  if (v !== null && typeof v === 'object') {
    return Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => `${planName(k) ?? k.replace(/_/g, ' ')}: ${formatSetting(x, k)}`)
      .join(', ');
  }
  return String(v);
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  className?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text !== undefined) e.textContent = text;
  if (className) e.className = className;
  return e;
}

function cell(text: string, className?: string): HTMLTableCellElement {
  return el('td', text, className);
}

/** One row for any status: ok, failed and bad rows all come through here. */
export function renderRunRow(run: RunRecord): HTMLTableRowElement {
  const tr = el('tr', undefined, 'results-row');
  tr.dataset.status = run.status;
  tr.append(cell(String(run.seed), 'num'), cell(run.map));
  for (const name of CARD_ORDER) tr.append(cell(String(run.picks[name]), 'num'));
  for (const name of CARD_ORDER) tr.append(cell(formatShare(run.quantum_share[name]), 'num'));
  tr.append(
    cell(run.atoms_not_needed ? 'yes' : 'no'),
    cell(String(run.splits), 'num'),
    cell(String(run.skipped_tiles), 'num'),
    cell(run.reason ? `${run.status}: ${run.reason}` : run.status),
    cell(RESULT_LABEL),
  );
  return tr;
}

function headers(): string[] {
  return [
    'Seed',
    'Map',
    ...CARD_ORDER.map((n) => `Points picked, ${CARD_LABELS[n]}`),
    ...CARD_ORDER.map((n) => `Quantum share, ${CARD_LABELS[n]}`),
    COLUMN_RULES_ALONE,
    'Splits',
    'Skipped tiles',
    'Status',
    'Label',
  ];
}

/** Error state (Req. 13.14): the reason in plain words, no table. */
export function renderResultsError(reason: string): HTMLElement {
  const root = el('main', undefined, 'screen results');
  root.append(el('h1', 'What we measured'), backLink());
  const msg = el('p', `We could not show the results. ${reason}`, 'results-error');
  msg.setAttribute('role', 'alert');
  root.append(msg);
  return root;
}

function renderResultsLoading(): HTMLElement {
  const root = el('main', undefined, 'screen results');
  root.append(el('h1', 'What we measured'), backLink());
  const p = el('p', 'Loading results…', 'muted results-loading');
  p.setAttribute('role', 'status');
  root.append(p);
  return root;
}

/**
 * Mounts the loading state, then the table or the error state.
 * loadResults validates the file, and the result is validated again
 * here so a failure of either step shows a reason and no table.
 */
export async function showResults(
  container: HTMLElement,
  load: () => Promise<ValidateResult> = loadResults,
): Promise<void> {
  container.replaceChildren(renderResultsLoading());
  let outcome: ValidateResult;
  try {
    const loaded = await load();
    outcome = loaded.ok ? validateResults(loaded.value) : loaded;
  } catch {
    outcome = { ok: false, reason: 'The results file could not be loaded.' };
  }
  container.replaceChildren(
    outcome.ok ? renderResultsPage(outcome.value) : renderResultsError(outcome.reason),
  );
}

/** "How these runs were made": date, commit, Chromium, Pyodide. null when the file has none of them. */
export function renderHowMade(file: Pick<ResultsFile, 'date' | 'commit' | 'chromium' | 'pyodide'>): HTMLElement | null {
  const items: [string, string | undefined][] = [
    ['Date (UTC)', file.date],
    ['App commit', file.commit],
    ['Chromium', file.chromium],
    ['Pyodide', file.pyodide],
  ];
  const present = items.filter((i): i is [string, string] => i[1] !== undefined);
  if (present.length === 0) return null;
  const section = el('section', undefined, 'results-how');
  section.append(el('h3', 'How these runs were made'));
  const ul = el('ul', undefined, 'results-how-list');
  for (const [k, v] of present) ul.append(el('li', `${k}: ${v}`));
  section.append(ul);
  return section;
}

/** The scrolling table of runs, one row per run in file order. */
function renderRunsTable(runs: readonly RunRecord[]): HTMLElement {
  const wrap = el('div', undefined, 'results-scroll');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', 'Results table, scrolls sideways');

  const table = el('table', undefined, 'results-table');
  table.append(
    el(
      'caption',
      `One row per run, in file order. Quantum share is the percent of picks that came from the atoms. ${CAPTION_NOTE}`,
    ),
  );
  const thead = el('thead');
  const hr = el('tr');
  for (const h of headers()) {
    const th = el('th', h);
    th.scope = 'col';
    hr.append(th);
  }
  thead.append(hr);
  const tbody = el('tbody');
  for (const run of runs) tbody.append(renderRunRow(run));
  table.append(thead, tbody);
  wrap.append(table);
  return wrap;
}

/** A closed `details` that holds the table of one block: "Show the 30 runs". */
function renderRunsDetails(runs: readonly RunRecord[], summary: string): HTMLElement {
  const d = el('details', undefined, 'results-details');
  d.append(el('summary', summary), renderRunsTable(runs));
  return d;
}

/** One block of runs added after the first protocol: its own protocol, date, commit, Chromium and table. */
export function renderAddedBlock(block: AddedBlock): HTMLElement {
  const section = el('section', undefined, 'results-added');
  section.id = measuredAddedId(block.id);
  section.dataset.added = block.id;
  section.append(el('h2', ADDED_HEADING), el('p', block.protocol.text));
  const how = renderHowMade(block);
  if (how) section.append(how);
  section.append(renderRunsDetails(block.runs, `Show the ${block.runs.length} added runs`));
  return section;
}

/** The Summary: counted lines, three sentences on where atoms fit, the citation (Requirement 3). */
export function renderSummary(file: ResultsFile, listed: (map: string) => boolean): HTMLElement {
  const section = el('section', undefined, 'results-summary');
  section.id = MEASURED_SUMMARY_ID;
  section.append(el('h2', SUMMARY_HEADING), el('p', SUMMARY_INTRO));
  const ul = el('ul', undefined, 'summary-lines');
  for (const line of summaryLines(file, listed)) {
    const li = el('li', line.text);
    li.dataset.map = line.map;
    ul.append(li);
  }
  section.append(ul);
  for (const s of SUMMARY_WHY) section.append(el('p', s, 'summary-why'));
  section.append(el('p', `Method: qReduMIS, ${CITATION}. This is our own implementation.`, 'muted summary-cite'));
  return section;
}

/** A Rule_Map's runs show only while that map is listed (RULE_MAPS on and its check passing). */
const ruleRunListed = (map: string): boolean => (map === 'park_trees' || map === 'billboards') && ruleListed(map);

export function renderResultsPage(file: ResultsFile, listed: (map: string) => boolean = ruleRunListed): HTMLElement {
  const root = el('main', undefined, 'screen results');
  root.append(el('h1', 'What we measured'), backLink());

  if (file.example) {
    const notice = el('p', EXAMPLE_NOTICE, 'results-notice');
    notice.setAttribute('role', 'note');
    root.append(notice);
  }

  root.append(renderSummary(file, listed));

  const protocol = el('section', undefined, 'results-protocol');
  protocol.id = MEASURED_PROTOCOL_ID;
  protocol.append(el('h2', 'Protocol'), el('p', file.protocol.text), el('p', PROTOCOL_SCOPE, 'results-scope'));
  const dl = el('dl', undefined, 'results-settings');
  for (const [k, v] of Object.entries(file.protocol.settings)) {
    dl.append(el('dt', formatSettingKey(k)), el('dd', formatSetting(v, k)));
  }
  protocol.append(dl);
  const how = renderHowMade(file);
  if (how) protocol.append(how);
  root.append(protocol);

  const first = el('section', undefined, 'results-first');
  first.id = MEASURED_FIRST_ID;
  first.append(
    el('h2', FIRST_RUNS_HEADING(file.runs.length)),
    renderRunsDetails(file.runs, `Show the ${file.runs.length} runs`),
  );
  root.append(first);

  // The runs added later (the Rule_Maps) show per map, only for a listed map (rule-maps spec, 9.2 and 10.3).
  for (const block of listedAddedBlocks(file.added, listed)) root.append(renderAddedBlock(block));

  root.append(el('p', REPRODUCIBILITY_NOTE, 'results-repro'));
  root.append(el('p', IDEAL_SIMULATION_NOTE, 'results-ideal'));
  root.append(el('p', CITATION, 'muted results-cite'));
  return root;
}

/**
 * The Measured_Page as a Content_Page (pages spec task 2.4): one `main` made once and kept in the Page_Host's
 * slot. It shows the loading state, then the page or the error. `sections()` is empty until the file is shown.
 * It does not start the Worker.
 */
export function createMeasuredPage(
  load: () => Promise<ValidateResult> = loadResults,
  listed: (map: string) => boolean = ruleRunListed,
): ContentPage {
  const root = el('main', undefined, 'screen results');
  let file: ResultsFile | null = null;
  const sectionCbs: (() => void)[] = [];
  const heading = (): HTMLElement | null => root.querySelector<HTMLElement>('h1');
  const fill = (m: HTMLElement): void => {
    root.replaceChildren(...Array.from(m.childNodes));
    const h = heading();
    if (h) h.tabIndex = -1;
    for (const id of [MEASURED_SUMMARY_ID, MEASURED_PROTOCOL_ID, MEASURED_FIRST_ID]) {
      const s = root.querySelector<HTMLElement>('#' + id + ' > h2');
      if (s) s.tabIndex = -1;
    }
    for (const s of root.querySelectorAll<HTMLElement>('.results-added > h2')) s.tabIndex = -1;
  };
  fill(renderResultsLoading());
  const ready = (async (): Promise<void> => {
    let outcome: ValidateResult;
    try {
      const loaded = await load();
      outcome = loaded.ok ? validateResults(loaded.value) : loaded;
    } catch {
      outcome = { ok: false, reason: 'The results file could not be loaded.' };
    }
    const active = document.activeElement;
    const focusWasHere = !active || active === document.body || root.contains(active);
    if (outcome.ok) {
      file = outcome.value;
      fill(renderResultsPage(file, listed));
    } else {
      fill(renderResultsError(outcome.reason));
    }
    if (focusWasHere && root.isConnected) heading()?.focus({ preventScroll: true });
    for (const cb of sectionCbs) cb();
  })();
  return {
    id: 'measured',
    el: root,
    h1: heading,
    sections: () =>
      sectionsFor('measured', {
        shownGroups: [],
        steps: [],
        measured: file
          ? { firstRuns: file.runs.length, addedBlockIds: listedAddedBlocks(file.added, listed).map((b) => b.id) }
          : null,
      }),
    onSections: (cb) => void sectionCbs.push(cb),
    onActive: () => {},
    goTo: () => {},
    show() {},
    hide() {},
    ready,
    enterParts: () => Array.from(root.children).filter((c): c is HTMLElement => c instanceof HTMLElement),
  };
}
