// The Code_Worker (code spec, Requirement 2; design "Code_Worker messages").
//
// A separate web worker from the map Worker: it runs the visitor's own Python. It loads the same
// self-hosted Pyodide and pinned wheels through boot.js (shared with worker.ts), and makes no
// request to another host. It only passes messages: the rules (the Limits, the helpers, the errors)
// are in the Python package atommap.code.
//
// Boot_Stages, each sent when it really starts and ends, with the time measured here:
//   python   Pyodide and Python
//   braket   the engine files, the pinned wheels (the Braket SDK), fake numba, the stubs
//   ahs      the local AHS simulator module
//   warmup   a real 2-atom simulation with LocalSimulator("braket_ahs")
// Then "ready" with the Limits. A Run: {type: "run", code, item}; printed lines come back batched,
// capped at the line Limit; one very long line is cut at the character Limit. Stop is the page terminating this worker.

/* eslint-disable @typescript-eslint/no-explicit-any */

importScripts(new URL("boot.js", self.location.href).href);

type CodeStage = "python" | "braket" | "ahs" | "warmup";

function send(msg: Record<string, unknown>): void {
  (self as any).postMessage(msg);
}

let codePy: PyodideApi | null = null;
let codeReady = false;
let codeRunning = false;
let maxLines = 2000;
let maxLineChars = 20000;

// ---- printed lines: batched, capped, flushed from inside the print callback ----
// While the visitor's Python runs, this worker's timers cannot fire, so the batch is sent from the
// callback itself when it is 50 ms old or 100 lines long, and once more when the Run ends.
let outBuffer: string[] = [];
let outCount = 0;
let outCut = false;
let outLineCut = false;
let outLast = 0;

function flushOut(): void {
  if (outBuffer.length > 0) send({ type: "out", lines: outBuffer });
  outBuffer = [];
  outLast = performance.now();
}

function printed(line: string): void {
  if (!codeRunning) {
    console.log("[python]", line);
    return;
  }
  if (outCount >= maxLines) {
    if (!outCut) {
      outCut = true;
      flushOut();
      send({ type: "cut", lines: maxLines });
    }
    return;
  }
  outCount++;
  // One very long line is cut like the lines are: the rest is dropped and the page says so once.
  const tooLong = line.length > maxLineChars;
  outBuffer.push(tooLong ? line.slice(0, maxLineChars) : line);
  if (tooLong && !outLineCut) {
    outLineCut = true;
    flushOut();
    send({ type: "line_cut", chars: maxLineChars });
    return;
  }
  if (outBuffer.length >= 100 || performance.now() - outLast > 50) flushOut();
}

// ---- boot ----

async function stage<T>(name: CodeStage, work: () => Promise<T> | T, detail: (value: T) => string): Promise<T> {
  send({ type: "stage_start", stage: name });
  const t = performance.now();
  const value = await work();
  send({ type: "stage_done", stage: name, ms: Math.round(performance.now() - t), detail: detail(value) });
  return value;
}

async function boot(): Promise<void> {
  const t0 = performance.now();
  const py = await stage(
    "python",
    () => loadRuntime({ stdout: printed, stderr: printed }),
    (p) => String(p.runPython("import sys, pyodide\nf'{sys.version.split()[0]} (pyodide {pyodide.__version__})'")),
  );
  await stage(
    "braket",
    async () => {
      await installEngineFiles(py);
      await bootPackages(py);
      return String(py.runPython("import braket._sdk\nbraket._sdk.__version__"));
    },
    (v) => v,
  );
  await stage(
    "ahs",
    () => py.runPython("import braket.analog_hamiltonian_simulator.rydberg.rydberg_simulator\nfrom braket.devices import LocalSimulator\n''"),
    () => "",
  );
  await stage(
    "warmup",
    () =>
      py.runPython(`
from braket.ahs.atom_arrangement import AtomArrangement
from braket.ahs.driving_field import DrivingField
from braket.ahs.analog_hamiltonian_simulation import AnalogHamiltonianSimulation
from braket.timings.time_series import TimeSeries
from braket.devices import LocalSimulator
def _s(points):
    s = TimeSeries()
    for t, v in points:
        s.put(t, v)
    return s
_atoms = AtomArrangement()
_atoms.add((0, 0))
_atoms.add((6e-6, 0))
_drive = DrivingField(
    amplitude=_s([(0, 0), (0.25e-6, 15.8e6), (0.75e-6, 15.8e6), (1e-6, 0)]),
    detuning=_s([(0, -79e6), (1e-6, 79e6)]),
    phase=_s([(0, 0), (1e-6, 0)]),
)
_n = len(LocalSimulator("braket_ahs").run(AnalogHamiltonianSimulation(register=_atoms, hamiltonian=_drive), shots=10, steps=100).result().measurements)
del _s, _atoms, _drive
_n
`),
    (n) => `2 atoms, ${n} shots`,
  );
  const limits = JSON.parse(String(py.runPython("import json\nfrom atommap.code import LIMITS\njson.dumps(LIMITS)")));
  maxLines = Number(limits.lines) || maxLines;
  maxLineChars = Number(limits.line_chars) || maxLineChars;
  py.registerJsModule("atommap_code_host", {
    // Printed lines first, so the page shows them in the order the code made them.
    emit: (json: string) => {
      flushOut();
      send(JSON.parse(json));
    },
  });
  codePy = py;
  codeReady = true;
  send({ type: "ready", limits, loadMs: Math.round(performance.now() - t0) });
}

// ---- a Run ----

const CODE_RUN_GLUE = `
import json
import atommap_code_host as _host
from atommap.code import run_user_code as _run_user_code
json.dumps(_run_user_code(_atommap_code, _atommap_item, lambda m: _host.emit(json.dumps(m))))
`;

async function handleRun(code: string, item: string | null): Promise<void> {
  if (!codeReady || !codePy) return send({ type: "done", ok: false, error: { sentence: "Python is still starting.", line: null, original: "" }, counts: { simulations: 0, shots: 0 }, ms: 0 });
  if (codeRunning) return;
  codeRunning = true;
  outBuffer = [];
  outCount = 0;
  outCut = false;
  outLineCut = false;
  outLast = performance.now();
  const t = performance.now();
  let out: any;
  try {
    codePy.globals.set("_atommap_code", code);
    codePy.globals.set("_atommap_item", item);
    out = JSON.parse(String(await codePy.runPythonAsync(CODE_RUN_GLUE)));
  } catch (e) {
    out = { ok: false, counts: { simulations: 0, shots: 0 }, error: { sentence: "The code area could not run this code.", line: null, original: String((e as any)?.message ?? e).split("\n").filter(Boolean).pop() ?? "" } };
  } finally {
    flushOut();
    codeRunning = false;
  }
  send({ type: "done", ok: out.ok === true, counts: out.counts, error: out.error ?? null, lines: outCount, cut: outCut, ms: Math.round(performance.now() - t) });
}

self.onmessage = (ev: MessageEvent) => {
  const msg = ev.data;
  if (msg && msg.type === "run" && typeof msg.code === "string") void handleRun(msg.code, typeof msg.item === "string" ? msg.item : null);
};

boot().catch((e) => {
  const err = e as any;
  console.error("[atommap-code-worker] FAILED", err);
  send({ type: "boot_error", message: String(err?.message ?? err), dependency: err?.dependency ?? null });
});
