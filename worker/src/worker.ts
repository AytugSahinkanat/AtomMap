// AtomMap worker loader (task 1.4).
//
// Classic worker (uses importScripts for pyodide.js). It only loads things and
// passes messages. It has no MIS logic. All logic lives in the Python package.
// The boot (Pyodide, engine files, wheels, stubs) is in boot.ts, shared with the
// Code_Worker (code spec, Task 1.1); this file adds the warm-up and the runs.
//
// Load order (stage names are what the UI sees): pyodide, engine, packages, boot
// (boot.ts), then warmup: a tiny simulation with the real Braket simulator 90..100 %.
// Then "ready". On any failure: "error" and stop.

/* eslint-disable @typescript-eslint/no-explicit-any */

const T0 = performance.now();
importScripts(new URL("boot.js", self.location.href).href);
function fail(err: unknown): void {
  const e = err as any;
  const payload: ErrorPayload = {
    type: typeof e?.type === "string" ? e.type : (e?.name ?? "Error"),
    message: String(e?.message ?? e),
    stage: currentStage,
  };
  if (e?.dependency) payload.dependency = String(e.dependency);
  console.error(`[atommap-worker][${currentStage}] FAILED`, payload, e?.stack ?? "");
  post({ type: "error", payload });
}


// --- stage: warmup --------------------------------------------------------

function warmup(py: PyodideApi): void {
  progress("warmup", 90, "import braket and run a 2-atom simulation");
  const t = performance.now();
  const shots = py.runPython(`
from atommap.simulator import BraketSimulator
len(BraketSimulator().run_tile([(0.0, 0.0), (6.0, 0.0)], 1))
`);
  progress("warmup", 100, `${shots} shots in ${Math.round(performance.now() - t)} ms`);
}

// --- main -----------------------------------------------------------------

async function main(): Promise<void> {
  log("start", `lean=${LEAN} root=${ROOT}`);
  const py = await loadRuntime();
  pyRef = py;
  await installEngineFiles(py);
  await bootPackages(py);
  warmup(py);
  const elapsedMs = Math.round(performance.now() - T0);
  log("ready", `${elapsedMs} ms`);
  ready = true;
  post({ type: "ready", payload: { elapsedMs, lean: LEAN } });
}

// --- run (task 10.3) --------------------------------------------------------
// The worker only passes messages. The request goes to atommap.api.run as one
// JSON string; engine run events go back as "progress" messages unchanged.

let pyRef: PyodideApi | null = null;
let ready = false;
let running = false;

// Tiny Python glue: events become JSON text so the worker needs no PyProxy handling.
const RUN_GLUE = `
import json
import atommap_run_host as rh
from atommap.api import run as _run

_run(
    _atommap_request,
    lambda ev: rh.emit(json.dumps(ev)),
    None,
    lambda ev: rh.done(json.dumps(ev)),
)
`;

function runLog(text: string): void {
  console.log(`[atommap-worker][run] ${text}`);
}

function postError(type: string, message: string): void {
  post({ type: "error", payload: { type, message } });
}

async function handleStart(request: unknown): Promise<void> {
  if (!ready || !pyRef) return postError("NotReady", "engine is still loading");
  if (running) return postError("Busy", "a run is already in progress");
  running = true;
  const t = performance.now();
  try {
    const py = pyRef;
    py.registerJsModule("atommap_run_host", {
      emit: (eventJson: string) => post({ type: "progress", payload: JSON.parse(eventJson) }),
      // One message per finished Competitor, passed on unchanged.
      done: (eventJson: string) => {
        const ev = JSON.parse(eventJson);
        post({ type: "competitor_done", payload: { competitor: ev.competitor, result: ev.result } });
      },
    });
    py.globals.set("_atommap_request", JSON.stringify(request));
    const text: string = await py.runPythonAsync(RUN_GLUE);
    let out: any;
    try {
      out = JSON.parse(text);
    } catch (e) {
      return postError("BadEngineOutput", `engine output is not JSON (${e})`);
    }
    runLog(`finished ok=${out?.ok} in ${Math.round(performance.now() - t)} ms`);
    if (out?.ok === true) post({ type: "result", payload: out.result });
    else if (out?.ok === false) post({ type: "error", payload: out.error });
    else postError("BadEngineOutput", "engine output has no boolean ok");
  } catch (e) {
    console.error("[atommap-worker][run] FAILED", e);
    postError("PythonError", String((e as any)?.message ?? e));
  } finally {
    running = false;
  }
}

self.onmessage = (ev: MessageEvent) => {
  const msg = ev.data as ToWorkerMessage;
  if (msg && msg.type === "start") {
    runLog("start received");
    void handleStart(msg.payload);
  } else {
    console.warn("[atommap-worker] unknown message ignored:", ev.data);
  }
};

main().catch(fail);
