// The plain texts of the code area (code spec, Requirements 2.8, 3.4, 3.6, 9 and 10). Pure: the
// numbers come from the Code_Worker's messages (the Limits, the Run_Counts, the measured times).
import type { CodeLimits, RunCountsMsg } from "./client";

export const POWER = {
  button: "Start Python",
  off: "PYTHON · OFF",
  on: "PYTHON · ON",
  pillName: "Turn Python off",
  press: "Press to start Python in this browser.",
  small: "Nothing runs until you press it. This is a simulation.",
  offAgain: "Python is off. Press the button to start it again.",
} as const;

export const TERMINAL_HEADER = "ATOMMAP · CODE AREA · STARTING PYTHON";
export const TERMINAL_AMBER = "runs on this device only. this is a simulation.";
export const SKIP_HINT = "Click or press a key to skip.";

/** Whole numbers with a comma for thousands ("1,000"). */
export function int(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/** "4 µs" (no float noise from 4e-6 * 1e6). */
export function micro(us: number): string {
  return `${Number(us.toFixed(2))} µs`;
}

/** The terminal's limits line, from the worker's `ready` message. */
export function limitsLine(l: CodeLimits): string {
  return `limits: ${int(l.atoms)} atoms, ${int(l.shots)} shots, ${int(l.steps)} steps, ${micro(l.pulse_us)} per simulation`;
}

/**
 * The Limits in plain words, with the time measured on our test laptop (design "Limits": a
 * 10-atom simulation took 4.8 to 32.4 s in the browser, depending on where the atoms are: a ring of 10
 * 4.8 to 13.6 s, the Challenge "No safe first pick" 25.8 to 32.4 s).
 */
export function limitsNote(l: CodeLimits): string {
  return (
    `Each simulation can have up to ${int(l.atoms)} atoms, ${int(l.shots)} shots, ${int(l.steps)} steps and a ${micro(l.pulse_us)} pulse. ` +
    `On our test laptop a ${int(l.atoms)}-atom simulation took 5 to 33 s in the browser, depending on where the atoms are. A run prints up to ${int(l.lines)} lines.`
  );
}

/** While Python starts: the real elapsed time, no progress bar (Requirement 2.8). */
export function startingText(elapsedS: number, fresh = false): string {
  const head = fresh ? "Python is starting fresh" : "Python is starting";
  return `${head}, ${elapsedS} s (about 10 to 20 s on our test laptop).`;
}

export function runningText(elapsedS: number): string {
  return `Running, ${elapsedS} s.`;
}

export const WAITING = "Python is still starting. Your run starts by itself when it is ready.";
export const READY = "Python is ready. Press Run.";
export const STOPPED = "Stopped. Python starts fresh, so names and changed modules from earlier runs are gone.";
export const EMPTY_RUN = "Your code ran but printed nothing. Add print(...) to see values.";
export const RESET_CONFIRM = "Put back the starting code of this example? This removes your changes to it.";
export const EDITOR_HELP = "Python code. Tab adds 4 spaces. Press Escape, then Tab, to leave the editor. Ctrl+Enter runs the code.";
export const BOOT_FAILED = "Python could not start in this browser.";
export const TRY_AGAIN = "Try again";

export function cutText(lines: number): string {
  return `Output cut after ${int(lines)} lines.`;
}

export function lineCutText(chars: number): string {
  return `Line cut after ${int(chars)} characters.`;
}
function plural(n: number, one: string, many: string): string {
  return `${int(n)} ${n === 1 ? one : many}`;
}

/** "Atoms used: 1 simulation, 100 shots." from the Run_Counts. */
export function countsText(c: RunCountsMsg): string {
  if (c.simulations === 0) return "Atoms used: no simulation in this run.";
  return `Atoms used: ${plural(c.simulations, "simulation", "simulations")}, ${plural(c.shots, "shot", "shots")}.`;
}

/** The end of a Run: its real time and the Run_Counts. */
export function doneText(ms: number, ok: boolean, c: RunCountsMsg): string {
  const head = ok ? `Ran for ${(ms / 1000).toFixed(1)} s.` : `Stopped with an error after ${(ms / 1000).toFixed(1)} s.`;
  return `${head} ${countsText(c)}`;
}

/** The one-line summary of a show_atoms call (the picture itself comes in part 2). */
export function atomsText(positions: readonly unknown[], freq: readonly number[] | null, blockadeUm: number | null): string {
  const parts = [`show_atoms: ${plural(positions.length, "atom", "atoms")}`];
  if (freq) parts.push(`how often each lit up: ${freq.map((f) => f.toFixed(2)).join(", ")}`);
  if (blockadeUm !== null) parts.push(`lines: closer than ${blockadeUm.toFixed(1)} µm`);
  return `${parts.join("; ")}.`;
}

export function errorLineText(line: number | null): string {
  return line === null ? "" : `Line ${line}`;
}
