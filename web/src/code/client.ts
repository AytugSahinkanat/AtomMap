// The Code_Worker client (code spec, Requirement 2; design "Code_Worker messages").
//
// It only starts the worker, passes messages and terminates it. The worker starts when this
// client is made, which the code area does only when the power button is pressed. There is at
// most one Code_Worker: the code area terminates the old one before it makes a new one.
import type { BootStage } from "./boot-lines";

export interface CodeLimits {
  atoms: number;
  shots: number;
  steps: number;
  pulse_us: number;
  lines: number;
  /** One printed line is cut after this many characters. */
  line_chars: number;
}

export interface RunCountsMsg {
  simulations: number;
  shots: number;
}

export interface CheckResultMsg {
  valid: boolean;
  problem: string | null;
  size: number;
  exactMax: number;
  sets: number;
  counts: RunCountsMsg;
  solved: boolean;
  line: string;
  note: string;
}

export interface CodeError {
  sentence: string;
  line: number | null;
  original: string;
}

export type FromCodeWorker =
  | { type: "stage_start"; stage: BootStage }
  | { type: "stage_done"; stage: BootStage; ms: number; detail: string }
  | { type: "ready"; limits: CodeLimits; loadMs: number }
  | { type: "boot_error"; message: string }
  | { type: "out"; lines: string[] }
  | { type: "cut"; lines: number }
  | { type: "line_cut"; chars: number }
  | { type: "atoms"; positions_um: [number, number][]; freq: number[] | null; blockade_um: number | null }
  | { type: "notice"; text: string }
  | { type: "check"; id: string; result: CheckResultMsg }
  | { type: "done"; ok: boolean; counts: RunCountsMsg; error: CodeError | null; lines: number; cut: boolean; ms: number };

export interface CodeClient {
  /** Send a Run. The code is the Editor's text only (Requirement 2.6). */
  run(code: string, item: string | null): void;
  /** Stop the worker at once. Its callbacks are never called again. */
  terminate(): void;
}

// Built site: code-worker.js sits next to index.html (like worker.js). Vite dev server: the
// repository layout, like the map Worker.
export const DEFAULT_CODE_WORKER_URL: string = import.meta.env.DEV
  ? "../worker/dist/code-worker.js"
  : new URL("code-worker.js", document.baseURI).href;

export function createCodeClient(
  onMessage: (msg: FromCodeWorker) => void,
  url: string = DEFAULT_CODE_WORKER_URL,
): CodeClient {
  const worker = new Worker(url); // classic worker (importScripts)
  let stopped = false;
  worker.onmessage = (ev: MessageEvent<FromCodeWorker>) => {
    if (stopped || !ev.data || typeof ev.data !== "object") return;
    onMessage(ev.data);
  };
  worker.onerror = (ev: ErrorEvent) => {
    if (stopped) return;
    ev.preventDefault();
    onMessage({ type: "boot_error", message: ev.message || "The worker failed to load." });
  };
  return {
    run(code, item) {
      if (!stopped) worker.postMessage({ type: "run", code, item });
    },
    terminate() {
      stopped = true;
      worker.terminate();
    },
  };
}
