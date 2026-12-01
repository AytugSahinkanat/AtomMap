// The Summary of the Measured_Page (pages spec, Requirement 3 and the design's "The Summary").
// Pure: every number is counted from the runs of the file, none is typed here.

import { listedAddedBlocks, type ResultsFile, type RunRecord } from './results';

export interface SummaryLine {
  /** The run's `map` value, as in the file. */
  map: string;
  /** The name shown in the line. */
  name: string;
  text: string;
}

/** "8.6 to 20.6%" or "3.8%". One decimal at most, no trailing ".0". */
export function formatRange(min: number, max: number): string {
  const a = Math.round(min * 10) / 10;
  const b = Math.round(max * 10) / 10;
  return a === b ? `${a}%` : `${a} to ${b}%`;
}

/** The file's own map names stay as they are; a fixture name ("park_trees") becomes its words with a capital first letter. */
export function mapDisplayName(map: string): string {
  const words = map.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * One line per map that has runs: the first runs, and the runs of added blocks only for listed maps.
 * Only runs with status "ok" are counted; the others are named at the end of the line.
 */
export function summaryLines(
  file: Pick<ResultsFile, 'runs' | 'added'>,
  listed: (map: string) => boolean,
  name: (map: string) => string = mapDisplayName,
): SummaryLine[] {
  const runs: RunRecord[] = [...file.runs];
  for (const b of listedAddedBlocks(file.added, listed)) runs.push(...b.runs);

  const order: string[] = [];
  const byMap = new Map<string, RunRecord[]>();
  for (const r of runs) {
    let list = byMap.get(r.map);
    if (!list) {
      list = [];
      byMap.set(r.map, list);
      order.push(r.map);
    }
    list.push(r);
  }

  return order.map((map) => {
    const all = byMap.get(map)!;
    const ok = all.filter((r) => r.status === 'ok');
    const bad = all.length - ok.length;
    const shares = ok.map((r) => r.quantum_share.Hybrid);
    const n = ok.length;
    const rest = shares.filter((s) => s !== 0);
    const z = n - rest.length;
    const nm = name(map);
    let text: string;
    if (n === 0) {
      text = `${nm}: no run finished`;
    } else {
      if (rest.length === 0) {
        text = `${nm}: the rules finished alone in all ${n} runs`;
      } else {
        const range = formatRange(Math.min(...rest), Math.max(...rest));
        text =
          z === 0
            ? `${nm}: the atoms made ${range} of the hybrid's picks (${n} runs)`
            : `${nm}: the rules finished alone in ${z} of ${n} runs; in the other ${rest.length} the atoms made ${range} of the hybrid's picks`;
      }
      if (bad > 0) text += `; ${bad} ${bad === 1 ? 'run' : 'runs'} did not finish and ${bad === 1 ? 'is' : 'are'} not counted`;
    }
    return { map, name: nm, text };
  });
}
