// The Code_Area scene (code spec, Requirements 1 to 10; design "Code area"). DOM only: the rules
// (the Limits, the helpers, the errors) are in the Python package atommap.code, the worker passes
// messages, and this file shows them with textContent.
//
// Views: the Power_Screen (Python off), the Boot_Terminal (Python starting after the press), and
// the code area itself (the Item list, the Editor with the Guide, the Output_Panel).
// There is at most one Code_Worker. It starts only on the power button, Stop replaces it, and the
// pill or leaving #/code terminates it.
import { prefersReducedMotion } from "../scenes/transitions";
import { seconds, type StageMessage } from "./boot-lines";
import { createCodeClient, type CodeClient, type CodeLimits, type FromCodeWorker } from "./client";
import { createAtomPicture } from "./atom-picture";
import { createChallengeCard } from "./challenge-card";
import { createEditor } from "./editor";
import { errorView } from "./error-view";
import { createRunGate } from "./run-gate";
import { createGuide } from "./guide";
import { resolveAnchors } from "./guides";
import { FIRST_ITEM, ITEMS, itemById, loadItemCode, type Item } from "./items";
import {
  atomsText,
  BOOT_FAILED,
  cutText,
  lineCutText,
  doneText,
  EMPTY_RUN,
  errorLineText,
  limitsLine,
  limitsNote,
  POWER,
  READY,
  RESET_CONFIRM,
  runningText,
  startingText,
  STOPPED,
  TERMINAL_AMBER,
  TRY_AGAIN,
  WAITING,
} from "./messages";
import { clearMonitor, clearTv, monitorOn, tvOff } from "./monitor";
import { createBootTerminal, createPowerScreen, sleep } from "./power";
import { browserStore, loadStore, markSolved, saveStore, type CodeStore } from "./store";
import { WORDS } from "./words";

/** After ready, the terminal stays this long, then fades (Requirement 10.6). */
export const READY_PAUSE_MS = 800;
export const FADE_MS = 400;
/** The code is saved this long after the last key (Requirement 4.4). */
export const SAVE_DELAY_MS = 500;

export interface CodeArea {
  el: HTMLElement;
  /** The heading to focus after a scene change. */
  heading(): HTMLElement;
  /** Show the Code_Area with this Item (Python stays as it is). Returns the Item shown. */
  open(itemId: string | null): Item;
  /** Leave #/code: Python off, back to the Power_Screen, no animation (Requirement 10.8). */
  leave(): void;
}

type View = "power" | "terminal" | "area";
type Py = "off" | "starting" | "ready" | "failed";

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** The Item a `#/code` address opens: its own id, else the last one opened here, else the first. */
export function itemToOpen(id: string | null, store: CodeStore): Item {
  return itemById(id) ?? itemById(store.last) ?? itemById(FIRST_ITEM)!;
}

export function createCodeArea(): CodeArea {
  const storage = browserStore();
  const store: CodeStore = loadStore(storage);

  const el = make("div", "code-scene");
  // ---- the Power_Screen and the Boot_Terminal ----
  const power = createPowerScreen(() => void pressPower());
  const term = createBootTerminal();

  // ---- the code area ----
  const area = make("section", "code-area");
  const bar = make("div", "code-bar");
  const title = make("h1", "code-title", "Code area");
  title.tabIndex = -1;
  const barNote = make("p", "code-bar-note", "Your own Python, with a simulation of the atoms that runs in this browser.");
  const pill = make("button", "code-pill");
  pill.type = "button";
  pill.setAttribute("aria-label", POWER.pillName);
  const pillLight = make("span", "code-light");
  pillLight.setAttribute("aria-hidden", "true");
  pill.append(pillLight, make("span", undefined, POWER.on));
  const leaveLink = make("a", "code-back", "Back to the maps");
  leaveLink.href = "#/maps";
  bar.append(title, barNote, pill, leaveLink);

  // left: the Items, the words, the limits
  const left = make("div", "code-col code-left");
  const itemsPanel = make("nav", "code-panel code-items");
  itemsPanel.setAttribute("aria-label", "Examples and challenges");
  const itemLinks = new Map<string, HTMLAnchorElement>();
  for (const [kind, heading] of [["example", "Examples"], ["challenge", "Challenges"]] as const) {
    itemsPanel.append(make("h2", "code-panel-title", heading));
    const itemList = make("ul", "code-item-list");
    for (const it of ITEMS.filter((i) => i.kind === kind)) {
      const li = make("li");
      const a = make("a", "code-item");
      a.href = `#/code/${it.id}`;
      a.append(make("span", "code-item-title", it.title), make("span", "code-item-blurb", it.blurb));
      itemLinks.set(it.id, a);
      li.append(a);
      itemList.append(li);
    }
    itemsPanel.append(itemList);
  }
  const words = make("details", "code-panel code-words");
  const wordsSummary = make("summary", undefined, "Words");
  const wordsList = make("dl");
  for (const w of WORDS) wordsList.append(make("dt", undefined, w.term), make("dd", undefined, w.text));
  words.append(wordsSummary, wordsList);
  const limitsPanel = make("div", "code-panel code-limits");
  limitsPanel.append(make("h2", "code-panel-title", "Limits"));
  const limitsText = make("p", "code-note", "The limits are read from Python when it has started.");
  limitsPanel.append(limitsText);
  left.append(itemsPanel, words, limitsPanel);

  // middle: the Guide, the Editor, Run
  const mid = make("div", "code-col code-mid");
  const editorHead = make("div", "code-editor-head");
  const itemTitle = make("h2", "code-item-heading");
  const resetBtn = make("button", "code-btn quiet", "Reset to the example");
  resetBtn.type = "button";
  editorHead.append(itemTitle, resetBtn);
  const guide = createGuide({
    onStep: (itemId, step, s) => {
      if (itemId !== current.id) return;
      store.step[itemId] = step;
      save();
      guideAnchors = s.lines;
      editor.setHighlight(resolveAnchors(editor.value, guideAnchors));
    },
  });
  const card = createChallengeCard();
  const editor = createEditor({ onRun: () => runOrStop(), onChange: () => edited() });
  const tools = make("div", "code-tools");
  const runBtn = make("button", "code-btn code-run", "Run");
  runBtn.type = "button";
  const status = make("p", "code-status");
  tools.append(runBtn, status);
  mid.append(editorHead, card.el, guide.el, editor.el, tools);

  // right: the Output_Panel
  const right = make("div", "code-col code-right");
  const outPanel = make("section", "code-panel code-output");
  outPanel.setAttribute("aria-label", "Output");
  outPanel.append(make("h2", "code-panel-title", "Output"));
  const bootLog = make("ol", "code-bootlog");
  bootLog.setAttribute("aria-label", "Python start log");
  const out = make("div", "code-out");
  const errBox = make("div", "code-error");
  errBox.hidden = true;
  const errSentence = make("p", "code-error-sentence");
  const errWhere = make("p", "code-error-where");
  const errOriginal = make("pre", "code-error-original");
  const retryBtn = make("button", "code-btn", TRY_AGAIN);
  retryBtn.type = "button";
  retryBtn.hidden = true;
  errBox.append(errSentence, errWhere, errOriginal, retryBtn);
  const doneLine = make("p", "code-done");
  outPanel.append(bootLog, out, errBox, doneLine);
  right.append(outPanel);
  // Short news for screen readers: a Run started, ended, failed. Not the ticking time.
  const live = make("p", "visually-hidden");
  live.setAttribute("aria-live", "polite");

  const cols = make("div", "code-cols");
  cols.append(left, mid, right);
  area.append(bar, cols, live);
  el.append(power.el, term.el, area);

  // ---- state ----
  let view: View = "power";
  let py: Py = "off";
  let client: CodeClient | null = null;
  let bootMsgs: StageMessage[] = [];
  let bootT0 = 0;
  let fresh = false;
  let limits: CodeLimits | null = null;
  let running: { t0: number } | null = null;
  const gate = createRunGate();
  let statusNote = "";
  let ticker: ReturnType<typeof setInterval> | null = null;
  let current: Item = itemToOpen(null, store);
  let guideAnchors: readonly string[] = [];
  let loadToken = 0;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let session = 0; // bumps on every Python off, so late timers of an old start do nothing
  /** The line-on animation of the current start (resolved at once with reduced motion). */
  let opening: Promise<boolean> = Promise.resolve(true);
  /** The TV-off squeeze is running; a second press of the pill does nothing. */
  let closing = false;
  /** What the current Run showed: nothing at all gets the empty-run message. */
  let shownSomething = false;
  /** The "checks that a simulation ran" sentence shows with the first Check_Line of the visit. */
  let checkNoteShown = false;
  let lastChunk: HTMLPreElement | null = null;
  let atomBox: HTMLElement | null = null;

  function setView(v: View): void {
    view = v;
    power.el.hidden = v !== "power";
    term.el.hidden = v !== "terminal";
    area.hidden = v !== "area";
    document.documentElement.classList.toggle("code-booting", v === "terminal");
  }
  setView("power");

  function say(text: string): void {
    live.textContent = "";
    requestAnimationFrame(() => (live.textContent = text));
  }

  function save(): void {
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = null;
    saveStore(storage, store);
  }
  function saveSoon(): void {
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = setTimeout(save, SAVE_DELAY_MS);
  }

  // ---- the status line: the real elapsed time, once a second ----
  function paintStatus(): void {
    const now = performance.now();
    let text: string;
    if (running) text = runningText(Math.floor((now - running.t0) / 1000));
    else if (py === "starting") text = (gate.isWaiting() ? `${WAITING} ` : "") + startingText(Math.floor((now - bootT0) / 1000), fresh);
    else if (py === "failed") text = BOOT_FAILED;
    else text = statusNote;
    status.textContent = text;
    const stoppable = running !== null || gate.isWaiting();
    runBtn.textContent = stoppable ? "Stop" : "Run";
    runBtn.classList.toggle("is-stop", stoppable);
    pill.classList.toggle("is-ready", py === "ready");
  }
  function tick(on: boolean): void {
    if (on && ticker === null) ticker = setInterval(paintStatus, 1000);
    if (!on && ticker !== null) {
      clearInterval(ticker);
      ticker = null;
    }
    paintStatus();
  }

  // ---- the boot log in the Output_Panel ----
  function paintBootLog(): void {
    const rows: string[] = [];
    for (const m of bootMsgs) {
      if (m.type !== "stage_done") continue;
      const name = { python: "python", braket: "amazon braket sdk", ahs: "local ahs simulator", warmup: "warm-up:" }[m.stage];
      rows.push(`${name}${m.detail ? ` ${m.detail}` : ""} · ok ${seconds(m.ms ?? 0)}`);
    }
    if (limits) rows.push(limitsLine(limits), TERMINAL_AMBER);
    bootLog.replaceChildren(...rows.map((r) => make("li", undefined, r)));
  }

  // ---- Python on and off ----
  function startPython(isFresh: boolean): void {
    client?.terminate();
    bootMsgs = [];
    limits = null;
    fresh = isFresh;
    py = "starting";
    bootT0 = performance.now();
    paintBootLog();
    client = createCodeClient(onMessage);
    tick(true);
  }

  function pythonOff(): void {
    session++;
    client?.terminate();
    client = null;
    py = "off";
    running = null;
    gate.cancel();
    term.stop();
    clearMonitor(term.el);
    tick(false);
    document.removeEventListener("keydown", skipKey, true);
  }

  async function pressPower(): Promise<void> {
    if (client) return;
    const mine = ++session;
    startPython(false);
    await power.press(prefersReducedMotion());
    if (mine !== session) return;
    const typing = !store.visited && !prefersReducedMotion();
    term.start(typing, bootT0);
    for (const m of bootMsgs) term.message(m);
    if (py === "ready" && limits) term.ready(limits);
    if (py === "failed") return showArea(true);
    setView("terminal");
    term.el.focus({ preventScroll: true });
    document.addEventListener("keydown", skipKey, true);
    // The line on: the skip (click or key) works from the first moment, and the guard stops a late
    // timer from touching a screen that has moved on.
    opening = monitorOn(term.el, prefersReducedMotion(), () => mine === session && view === "terminal");
    if (py === "ready") void finishBoot(mine);
  }

  /** A click or a key on the Boot_Terminal skips to the code area; Python keeps loading. */
  function skipKey(ev: KeyboardEvent): void {
    if (view !== "terminal") return;
    if (ev.key === "Tab" || ev.key === "Shift") return;
    ev.preventDefault();
    showArea(true);
  }
  term.el.addEventListener("click", () => {
    if (view === "terminal") showArea(true);
  });

  async function finishBoot(mine: number): Promise<void> {
    await opening;
    if (mine !== session || view !== "terminal") return;
    await sleep(READY_PAUSE_MS);
    if (mine !== session || view !== "terminal") return;
    const reduced = prefersReducedMotion();
    if (!reduced) {
      term.el.classList.add("is-fading");
      await sleep(FADE_MS);
      if (mine !== session || view !== "terminal") return;
    }
    showArea(true);
  }

  function showArea(focus: boolean): void {
    document.removeEventListener("keydown", skipKey, true);
    term.stop();
    clearMonitor(term.el);
    setView("area");
    if (!prefersReducedMotion()) {
      area.classList.remove("is-in");
      void area.offsetWidth;
      area.classList.add("is-in");
    }
    paintStatus();
    if (focus) title.focus({ preventScroll: true });
  }

  // ---- worker messages ----
  function onMessage(m: FromCodeWorker): void {
    switch (m.type) {
      case "stage_start":
      case "stage_done": {
        const sm: StageMessage = { ...m, at: performance.now() };
        bootMsgs.push(sm);
        if (view === "terminal") term.message(sm);
        if (m.type === "stage_done") paintBootLog();
        return;
      }
      case "ready":
        py = "ready";
        limits = m.limits;
        limitsText.textContent = limitsNote(m.limits);
        paintBootLog();
        store.visited = true;
        save();
        statusNote = fresh ? `${STOPPED} ${READY}` : READY;
        tick(false);
        if (view === "terminal") {
          term.ready(m.limits);
          void finishBoot(session);
        }
        {
          const waiting = gate.takeOnReady(); // the Run kept during the start: once
          if (waiting && client) {
            startRun(waiting.code, waiting.item);
            return;
          }
        }
        say(READY);
        return;
      case "boot_error":
        client?.terminate();
        client = null;
        py = "failed";
        running = null;
        gate.cancel();
        tick(false);
        showError(BOOT_FAILED, null, m.message, true);
        if (view === "terminal") showArea(true);
        say(BOOT_FAILED);
        return;
      case "out":
        printLines(m.lines);
        return;
      case "cut":
        note(cutText(m.lines), "code-out-note");
        return;
      case "line_cut":
        note(lineCutText(m.chars), "code-out-note");
        return;
      case "atoms":
        drawAtoms(m.positions_um, m.freq, m.blockade_um);
        return;
      case "notice":
        note(m.text, "code-out-notice");
        return;
      case "check":
        note(m.result.line, "code-out-notice");
        if (!checkNoteShown) {
          checkNoteShown = true;
          note(m.result.note, "code-out-note");
        }
        if (m.result.solved && markSolved(store, m.id)) saveSoon();
        if (m.result.solved && m.id === current.id) card.show(current.id, true);
        say(m.result.line);
        return;
      case "done": {
        running = null;
        const text = doneText(m.ms, m.ok, m.counts);
        doneLine.textContent = text;
        if (m.error) showError(m.error.sentence, m.error.line, m.error.original, false);
        else if (!shownSomething) note(EMPTY_RUN, "code-out-notice");
        statusNote = text;
        tick(false);
        say(m.error ? `${m.error.sentence} ${errorLineText(m.error.line)}` : text);
        return;
      }
    }
  }

  function printLines(lines: readonly string[]): void {
    if (lines.length === 0) return;
    shownSomething = true;
    if (!lastChunk) {
      lastChunk = make("pre", "code-out-lines");
      out.append(lastChunk);
    }
    lastChunk.append(document.createTextNode(lines.join("\n") + "\n"));
  }

  function note(text: string, cls: string): void {
    shownSomething = true;
    lastChunk = null;
    out.append(make("p", cls, text));
  }

  /** The last show_atoms call is the picture; earlier ones are replaced. The text summary stays for screen readers. */
  function drawAtoms(positions: [number, number][], freq: number[] | null, blockadeUm: number | null): void {
    shownSomething = true;
    lastChunk = null;
    atomBox?.remove();
    atomBox = make("div", "code-out-atoms");
    atomBox.append(createAtomPicture(positions, freq, blockadeUm), make("p", "visually-hidden", atomsText(positions, freq, blockadeUm)));
    out.append(atomBox);
  }

  function showError(sentence: string, line: number | null, original: string, retry: boolean): void {
    const v = errorView(sentence, line, original, retry);
    errBox.hidden = false;
    errSentence.textContent = v.sentence;
    errWhere.textContent = v.where;
    errWhere.hidden = v.whereHidden;
    errOriginal.textContent = v.original;
    errOriginal.hidden = v.originalHidden;
    retryBtn.hidden = v.retryHidden;
  }

  function clearOutput(): void {
    out.replaceChildren();
    lastChunk = null;
    atomBox = null;
    shownSomething = false;
    errBox.hidden = true;
    doneLine.textContent = "";
  }

  retryBtn.addEventListener("click", () => {
    clearOutput();
    startPython(false);
  });

  // ---- Run and Stop ----
  function runOrStop(): void {
    if (view !== "area") return;
    if (running || gate.isWaiting()) {
      // Stop: the worker cannot stop halfway, so it is replaced (Requirement 2.5). A Run that was
      // waiting for Python is dropped too (Requirement 2.9).
      running = null;
      gate.cancel();
      note(STOPPED, "code-out-notice");
      startPython(true);
      say(STOPPED);
      return;
    }
    if (py === "starting") {
      gate.press(false, { code: editor.value, item: current.id });
      tick(true);
      say(WAITING);
      return;
    }
    if (py !== "ready" || !client) return;
    startRun(editor.value, current.id);
  }

  function startRun(code: string, item: string | null): void {
    if (!client) return;
    clearOutput();
    running = { t0: performance.now() };
    client.run(code, item);
    tick(true);
    say("Running.");
  }
  runBtn.addEventListener("click", () => runOrStop());

  /** The power screen is back (after the TV-off, or at once). */
  function showPower(animated: boolean): void {
    closing = false;
    clearTv(area);
    power.reset(true);
    setView("power");
    if (animated) power.fadeIn(false);
    power.button.focus({ preventScroll: true });
  }

  pill.addEventListener("click", () => {
    if (closing) return;
    pythonOff(); // Python is off at once; the squeeze is only the picture
    if (prefersReducedMotion()) return showPower(false);
    closing = true;
    const mine = session;
    void tvOff(area, false, () => mine === session).then((done) => {
      if (done) showPower(true);
    });
  });

  // ---- the Item and its code ----
  function edited(): void {
    store.code[current.id] = editor.value;
    saveSoon();
    editor.setHighlight(resolveAnchors(editor.value, guideAnchors));
  }

  resetBtn.addEventListener("click", async () => {
    if (!window.confirm(RESET_CONFIRM)) return;
    const it = current;
    const code = await loadItemCode(it).catch(() => null);
    if (code === null || it !== current) return;
    delete store.code[it.id];
    save();
    editor.setValue(code);
    editor.setHighlight(resolveAnchors(code, guideAnchors));
  });

  async function showItem(it: Item): Promise<void> {
    const token = ++loadToken;
    current = it;
    store.last = it.id;
    save();
    for (const [id, a] of itemLinks) {
      if (id === it.id) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
    itemTitle.textContent = it.title;
    if (it.kind === "challenge") card.show(it.id, store.solved.includes(it.id));
    else card.hide();
    guideAnchors = [];
    const saved = store.code[it.id];
    let code = saved;
    if (code === undefined) {
      editor.setValue("");
      try {
        code = await loadItemCode(it);
      } catch (e) {
        if (token !== loadToken) return;
        showError(e instanceof Error ? e.message : String(e), null, "", false);
        return;
      }
    }
    if (token !== loadToken) return;
    editor.setValue(code);
    guide.show(it.id, store.step[it.id] ?? 0);
  }

  return {
    el,
    heading: () => (view === "power" ? power.heading : view === "terminal" ? term.el : title),
    open(itemId) {
      const it = itemToOpen(itemId, store);
      if (it !== current || editor.value === "") void showItem(it);
      return it;
    },
    leave() {
      pythonOff();
      closing = false;
      clearTv(area);
      if (saveTimer !== null) save();
      power.reset(false);
      setView("power");
      clearOutput();
      statusNote = "";
      document.documentElement.classList.remove("code-booting");
    },
  };
}
