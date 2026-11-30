import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
// @ts-expect-error plain JS module without types
import * as lib from './check-maps-lib.mjs';

const { ONLY_NAMES, mergeChecks, parseOnly } = lib;

describe('parseOnly', () => {
  it('is null without --only', () => {
    expect(parseOnly(['--dry-run', '--no-build'])).toBeNull();
  });
  it('reads a comma list, in order, each name once', () => {
    expect(parseOnly(['--only', 'park_trees,billboards'])).toEqual(['park_trees', 'billboards']);
    expect(parseOnly(['--only=billboards, park_trees,billboards'])).toEqual(['billboards', 'park_trees']);
    expect(parseOnly(['--dry-run', '--only', 'park_trees'])).toEqual(['park_trees']);
  });
  it('refuses an unknown name and lists the allowed ones', () => {
    expect(() => parseOnly(['--only', 'park_trees,sf_bus_stops'])).toThrow(/sf_bus_stops.*park_trees, billboards/);
  });
  it('refuses a missing or empty list', () => {
    expect(() => parseOnly(['--only'])).toThrow(/comma list/);
    expect(() => parseOnly(['--only', '--dry-run'])).toThrow(/comma list/);
    expect(() => parseOnly(['--only', ' , '])).toThrow(/comma list/);
  });
});

const run = (seed: number) => ({ seed, seconds: 1.5, over_limit: false, ok: true, totals: { Hybrid: 3 }, quantum_share: { Hybrid: 0 } });
const entry = (r: number) => ({ fixture: { osm_data_timestamp: 't', points: 5, edges: 4, r }, runs: [run(1), run(2), run(3)] });
const existing = {
  date: '2026-05-01',
  commit: 'abc',
  limit_seconds: 60,
  protocol: 'x',
  maps: { sf_bus_stops: { fixture: { points: 1 }, runs: [run(1)] }, nyc_bike_share: { fixture: { points: 2 }, runs: [] } },
  daily: [{ date: '2026-12-01', seed: 7, ...run(1) }],
};
const text = (o: unknown, eol = '\n') => (JSON.stringify(o, null, 2) + '\n').replaceAll('\n', eol);

describe('mergeChecks', () => {
  it('adds the named entries and keeps every other byte', () => {
    const out = mergeChecks(text(existing), { park_trees: entry(10) });
    const got = JSON.parse(out);
    expect(Object.keys(got.maps)).toEqual(['sf_bus_stops', 'nyc_bike_share', 'park_trees']);
    expect(got.maps.park_trees).toEqual(entry(10));
    // Dropping the new entry gives back the old file exactly.
    delete got.maps.park_trees;
    expect(text(got)).toBe(text(existing));
  });
  it('replaces an entry in place and keeps the rest', () => {
    const base = text({ ...existing, maps: { ...existing.maps, billboards: entry(1), park_trees: entry(2) } });
    const out = mergeChecks(base, { billboards: entry(152.4) });
    expect(Object.keys(JSON.parse(out).maps)).toEqual(['sf_bus_stops', 'nyc_bike_share', 'billboards', 'park_trees']);
    expect(JSON.parse(out).maps.billboards.fixture.r).toBe(152.4);
    expect(JSON.parse(out).maps.park_trees).toEqual(entry(2));
  });
  it('keeps CRLF line endings', () => {
    const out = mergeChecks(text(existing, '\r\n'), { park_trees: entry(10) });
    expect(out.replaceAll('\r\n', '')).not.toContain('\n');
    expect(out.endsWith('\r\n')).toBe(true);
  });
  it('refuses, writing nothing, when the file is not in the script format', () => {
    const odd = JSON.stringify(existing); // one line: re-serialising would change bytes
    expect(() => mergeChecks(odd, { park_trees: entry(10) })).toThrow(/Nothing was written/);
    expect(() => mergeChecks('{ not json', {})).toThrow(/Nothing was written/);
    expect(() => mergeChecks(text({ date: 'x' }), {})).toThrow(/no `maps`/);
  });
  it('leaves the US entries and the Daily_Check as they are', () => {
    const out = mergeChecks(text(existing), { billboards: entry(1) });
    expect(JSON.parse(out).maps.sf_bus_stops).toEqual(existing.maps.sf_bus_stops);
    expect(JSON.parse(out).daily).toEqual(existing.daily);
  });
  it('property: for any new entries the other keys stay byte equal', () => {
    fc.assert(
      fc.property(fc.subarray([...ONLY_NAMES], { minLength: 1 }), fc.double({ min: 1, max: 400, noNaN: true }), (names: string[], r: number) => {
        const entries = Object.fromEntries(names.map((n) => [n, entry(r)]));
        const out = JSON.parse(mergeChecks(text(existing), entries));
        expect(JSON.stringify(out.maps.sf_bus_stops)).toBe(JSON.stringify(existing.maps.sf_bus_stops));
        expect(JSON.stringify(out.daily)).toBe(JSON.stringify(existing.daily));
        expect(out.date).toBe(existing.date);
      }),
      { numRuns: 30 },
    );
  });
});
