import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { validateResults } from '../src/data/results';
// @ts-expect-error plain JS module without types
import * as lib from './record-lib.mjs';

const {
  ADDED_PROTOCOL_TEXT,
  ADDED_ID,
  buildAddedBlock,
  failedRuns,
  mergeAdded,
  parseAdd,
  perRunDiffs,
  planAddedRuns,
  assembleFile,
  buildSettings,
  PROTOCOL_TEXT,
} = lib;

const COMP = ['Atoms_Alone', 'Hybrid', 'Annealing_Rules', 'Coin_Flip_Rules'];
const four = (n: number) => Object.fromEntries(COMP.map((c) => [c, n]));
const run = (map: string, seed: number, status = 'ok') => ({
  seed,
  map,
  picks: four(5),
  quantum_share: four(12.5),
  atoms_not_needed: false,
  splits: 0,
  skipped_tiles: 0,
  status,
  ...(status === 'ok' ? {} : { reason: 'x' }),
});
const addedRuns = () => planAddedRuns().map((p: { map: string; seed: number }) => run(p.map, p.seed));
const block = () => buildAddedBlock({ runs: addedRuns(), date: '2026-06-01', commit: 'abc123', chromium: '130.0', pyodide: '0.27.7' });
const base = () =>
  assembleFile({
    settings: buildSettings({ shots: 100, steps: 10, tile_size: 9, top_group_share: 0.2 }),
    runs: [run('Wifi hall', 1), run('Wifi hall', 2)],
    date: '2026-05-01',
    commit: 'def456',
    chromium: '129.0',
    pyodide: '0.27.7',
  });
const text = (o: unknown, eol = '\n') => (JSON.stringify(o, null, 2) + '\n').replaceAll('\n', eol);

describe('the added block', () => {
  it('has the fixed id, protocol and 20 runs in order: Park trees 1 to 10, then Billboards 1 to 10', () => {
    const b = block();
    expect(b.id).toBe('rule-maps');
    expect(b.protocol).toEqual({ text: ADDED_PROTOCOL_TEXT });
    expect(b.runs).toHaveLength(20);
    expect(b.runs.map((r: { map: string; seed: number }) => `${r.map}:${r.seed}`)).toEqual([
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((s) => `park_trees:${s}`),
      ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((s) => `billboards:${s}`),
    ]);
    expect(Object.keys(b)).toEqual(['id', 'protocol', 'date', 'commit', 'chromium', 'pyodide', 'runs']);
  });

  it('refuses runs that are not the 20 planned ones, in order', () => {
    const r = addedRuns();
    const args = { date: 'd', commit: 'c', chromium: 'x', pyodide: 'p' };
    expect(() => buildAddedBlock({ ...args, runs: r.slice(1) })).toThrow(/exactly 20/);
    const swapped = [...r];
    [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
    expect(() => buildAddedBlock({ ...args, runs: swapped })).toThrow(/plan says/);
  });

  it('the protocol text equals the design text word for word', () => {
    const design = readFileSync(fileURLToPath(new URL('../../.kiro/specs/rule-maps/design.md', import.meta.url)), 'utf8');
    const lines = design.split(/\r?\n/);
    const i = lines.findIndex((l) => l.startsWith('> Fixed before any run.'));
    expect(i).toBeGreaterThan(-1);
    expect(ADDED_PROTOCOL_TEXT).toBe(lines[i].slice(2));
  });

  it('is accepted by the results.ts parser, together with the first part of the file', () => {
    const file = JSON.parse(mergeAdded(text(base()), block()));
    const v = validateResults(file);
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.value.added).toHaveLength(1);
      expect(v.value.added?.[0].runs).toHaveLength(20);
      expect(v.value.runs).toHaveLength(2);
    }
  });

  it('reports the runs that did not produce a result', () => {
    const r = addedRuns();
    r[3] = run('park_trees', 4, 'failed');
    r[4] = run('park_trees', 5, 'bad');
    expect(failedRuns(r).map((x: { seed: number }) => x.seed)).toEqual([4]);
  });
});

describe('mergeAdded', () => {
  it('keeps every byte before `added` and adds the block last', () => {
    const old = text(base());
    const merged = mergeAdded(old, block());
    const head = old.slice(0, old.lastIndexOf('}')).trimEnd();
    expect(merged.startsWith(head + ',\n  "added": [')).toBe(true);
    expect(merged.endsWith('\n')).toBe(true);
    const { added, ...rest } = JSON.parse(merged);
    expect(added).toHaveLength(1);
    expect(text(rest)).toBe(old);
  });

  it('keeps CRLF line endings', () => {
    const old = text(base(), '\r\n');
    const merged = mergeAdded(old, block());
    expect(merged.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
    expect(merged.startsWith(old.slice(0, old.lastIndexOf('}')).trimEnd())).toBe(true);
  });

  it('refuses when a block rule-maps exists, and says to use --check', () => {
    const withBlock = text({ ...base(), added: [block()] });
    expect(() => mergeAdded(withBlock, block())).toThrow(/already has an added block "rule-maps".*--check/);
  });

  it('refuses when the file is not in the script format (one byte would change)', () => {
    const o = text(base());
    expect(() => mergeAdded(o.replace('  "example"', '   "example"'), block())).toThrow(/own format/);
    expect(() => mergeAdded(o.trimEnd(), block())).toThrow(/own format/);
    expect(() => mergeAdded(JSON.stringify(base()), block())).toThrow(/own format/);
  });

  it('refuses text that is not JSON', () => {
    expect(() => mergeAdded('{', block())).toThrow(/not valid JSON/);
  });

  it('adds a second block next to a different one without touching it', () => {
    const other = { ...block(), id: 'other' };
    const old = text({ ...base(), added: [other] });
    const merged = JSON.parse(mergeAdded(old, block()));
    expect(merged.added.map((b: { id: string }) => b.id)).toEqual(['other', ADDED_ID]);
    expect(merged.added[0]).toEqual(other);
  });

  it('does not change the first protocol text (a guard against a mixed-up constant)', () => {
    expect(ADDED_PROTOCOL_TEXT).not.toBe(PROTOCOL_TEXT);
  });
});

describe('parseAdd and perRunDiffs', () => {
  it('reads --add rule-maps and refuses other values', () => {
    expect(parseAdd(['--dry-run'])).toBeNull();
    expect(parseAdd(['--add', 'rule-maps', '--dry-run'])).toBe('rule-maps');
    expect(parseAdd(['--add=rule-maps'])).toBe('rule-maps');
    expect(() => parseAdd(['--add'])).toThrow(/rule-maps/);
    expect(() => parseAdd(['--add', 'x'])).toThrow(/rule-maps/);
  });

  it('reports equal and different per run', () => {
    const a = addedRuns();
    const b = addedRuns();
    b[2] = { ...b[2], picks: { ...b[2].picks, Hybrid: 6 } };
    const out = perRunDiffs(a, b);
    expect(out).toHaveLength(20);
    expect(out.filter((x: { diffs: string[] }) => x.diffs.length > 0).map((x: { index: number }) => x.index)).toEqual([3]);
    expect(out[2].diffs[0]).toMatch(/^run 3 .*picks of Hybrid was 5, now 6/);
  });
});
