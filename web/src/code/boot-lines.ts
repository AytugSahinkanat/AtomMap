// The Boot_Terminal's lines (code spec, Requirement 10.4, 10.5; Property 6). Pure: built only from
// the Code_Worker's real stage messages. A line exists only after its stage started; it is "ok"
// only after its stage_done arrived, with the time measured in the worker.

export type BootStage = "python" | "braket" | "ahs" | "warmup";

export interface StageMessage {
  type: "stage_start" | "stage_done";
  stage: BootStage;
  /** stage_done: the time the stage took, measured in the worker (ms). */
  ms?: number;
  /** stage_done: what the stage read at runtime (versions, the warm-up). */
  detail?: string;
  /** The page time the message arrived (ms). */
  at: number;
}

export interface BootLine {
  stage: BootStage;
  /** The stage's name, typed while it runs. */
  name: string;
  /** "running" while the stage runs, "ok" when it finished. */
  state: "running" | "ok";
  /** The full text once it finished (the name with what was read at runtime). */
  done: string | null;
  /** The time shown: running, the time since the stage started; ok, the worker's measured time. */
  ms: number;
}

export const BOOT_ORDER: readonly BootStage[] = ["python", "braket", "ahs", "warmup"];

const NAMES: Record<BootStage, string> = {
  python: "python",
  braket: "amazon braket sdk",
  ahs: "local ahs simulator",
  warmup: "warm-up",
};

function doneText(stage: BootStage, detail: string): string {
  if (stage === "python") return detail ? `python ${detail}` : "python";
  if (stage === "braket") return detail ? `amazon braket sdk ${detail}` : "amazon braket sdk";
  if (stage === "warmup") return detail ? `warm-up: ${detail}` : "warm-up";
  return NAMES[stage];
}

/** The lines at page time `now`, from the messages that arrived so far. */
export function bootLines(messages: readonly StageMessage[], now: number): BootLine[] {
  const lines: BootLine[] = [];
  for (const stage of BOOT_ORDER) {
    const start = messages.find((m) => m.type === "stage_start" && m.stage === stage);
    if (!start) continue;
    const done = messages.find((m) => m.type === "stage_done" && m.stage === stage);
    if (done && typeof done.ms === "number") {
      lines.push({ stage, name: NAMES[stage], state: "ok", done: doneText(stage, done.detail ?? ""), ms: done.ms });
    } else {
      lines.push({ stage, name: NAMES[stage], state: "running", done: null, ms: Math.max(0, now - start.at) });
    }
  }
  return lines;
}

/** "5.2 s" (one decimal). */
export function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

export const SPINNER = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
