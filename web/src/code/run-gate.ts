// A Run pressed while Python is still starting (code spec 2.9). Pure state, no DOM and no worker:
// the code area asks it what to do. The waiting Run keeps the code of the moment of the press.

export interface WaitingRun {
  code: string;
  item: string | null;
}

export interface RunGate {
  /** A press of Run. "start" when Python is ready (nothing is kept), else the Run is kept: "waiting". */
  press(ready: boolean, run: WaitingRun): "start" | "waiting";
  /** Python is ready: the waiting Run, once, or null. */
  takeOnReady(): WaitingRun | null;
  /** Stop, leaving the route or Python off: forget the waiting Run. True when there was one. */
  cancel(): boolean;
  isWaiting(): boolean;
}

export function createRunGate(): RunGate {
  let waiting: WaitingRun | null = null;
  return {
    press(ready, run) {
      if (ready) return "start";
      if (waiting === null) waiting = { ...run }; // a second press does not replace it
      return "waiting";
    },
    takeOnReady() {
      const w = waiting;
      waiting = null;
      return w;
    },
    cancel() {
      const had = waiting !== null;
      waiting = null;
      return had;
    },
    isWaiting: () => waiting !== null,
  };
}
