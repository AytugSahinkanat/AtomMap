// How_It_Works (experience spec, Requirement 32): four steps as real tabs on the left, a Plate on the
// right. This file is the tabs and the Plate shell with its Glass caption; the pictures (task 24.2)
// are drawn into `stage`. Text is set with textContent only. No auto-advance.

import { drawPicture } from "../howitworks/draw";
import { pictureInputs, toDrawable } from "../howitworks/pictures";
import { captionFor, loadHowData, noticeFor, RUN_LABEL, showsRunLabel, SIM_LABEL, STEPS, tabTarget, type HowData } from "../howitworks/data";

export interface HowItWorks {
  el: HTMLElement;
  /** The empty mount inside the Plate where the pictures of task 24.2 are drawn. */
  stage: HTMLElement;
  /** The selected step, 1 to 4. */
  step(): 1 | 2 | 3 | 4;
  select(step: 1 | 2 | 3 | 4, focus?: boolean): void;
  /** The checked data, or null while loading or when a check failed. */
  data(): HowData | null;
  /** Called after a step is selected or the data arrives. */
  onChange(cb: (step: 1 | 2 | 3 | 4, data: HowData | null) => void): void;
  /** Called each time a step is selected (a click, a key or `select`). */
  onActive(cb: (step: 1 | 2 | 3 | 4) => void): void;
  /** The four tab buttons, in order. */
  tabs(): HTMLButtonElement[];
  /** Load and check the files once. Safe to call again. */
  load(): Promise<void>;
}

export function createHowItWorks(opts: { loader?: typeof loadHowData } = {}): HowItWorks {
  const loader = opts.loader ?? loadHowData;
  const el = document.createElement("section");
  el.className = "how ground-line";

  const grid = document.createElement("div");
  grid.className = "how-grid";
  const list = document.createElement("div");
  list.className = "how-tabs";
  list.setAttribute("role", "tablist");
  list.setAttribute("aria-orientation", "vertical");
  list.setAttribute("aria-label", "How it works, four steps");

  const plate = document.createElement("div");
  plate.className = "plate how-plate";
  plate.id = "how-panel";
  plate.setAttribute("role", "tabpanel");
  const stage = document.createElement("div");
  stage.className = "how-stage";
  const runBox = document.createElement("p");
  runBox.className = "glass how-run";
  const runText = document.createElement("span");
  runText.className = "how-run-label";
  runText.textContent = RUN_LABEL;
  const simText = document.createElement("span");
  simText.className = "how-run-sim";
  simText.textContent = SIM_LABEL;
  runBox.append(runText, simText);
  const caption = document.createElement("p");
  caption.className = "glass how-caption";
  plate.append(stage, runBox, caption);

  const tabs = STEPS.map((s) => {
    const b = document.createElement("button");
    b.type = "button";
    b.id = `how-tab-${s.n}`;
    b.className = "how-tab";
    b.setAttribute("role", "tab");
    b.setAttribute("aria-controls", "how-panel");
    const num = document.createElement("span");
    num.className = "how-num";
    num.textContent = s.number;
    const title = document.createElement("span");
    title.className = "how-title";
    title.textContent = s.title;
    const desc = document.createElement("span");
    desc.className = "how-desc";
    desc.textContent = s.description;
    b.append(num, title, desc);
    list.append(b);
    return b;
  });

  grid.append(list, plate);
  el.append(grid);

  let current: 1 | 2 | 3 | 4 = 1;
  let data: HowData | null = null;
  let failure: string | null = null;
  let started: Promise<void> | null = null;
  const activeListeners: ((step: 1 | 2 | 3 | 4) => void)[] = [];
  const listeners: ((step: 1 | 2 | 3 | 4, d: HowData | null) => void)[] = [];

  function paint(): void {
    tabs.forEach((b, i) => {
      const on = i + 1 === current;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
      b.classList.toggle("is-selected", on);
    });
    plate.setAttribute("aria-labelledby", `how-tab-${current}`);
    plate.dataset.step = String(current);
    runBox.hidden = !showsRunLabel(current);
    if (data !== null) caption.textContent = captionFor(current, data);
    else if (failure !== null) caption.textContent = noticeFor(failure);
    else caption.textContent = "Loading\u2026";
  }

  function select(step: 1 | 2 | 3 | 4, focus = false): void {
    current = step;
    paint();
    if (focus) tabs[step - 1].focus();
    for (const cb of listeners) cb(current, data);
    for (const cb of activeListeners) cb(current);
  }

  tabs.forEach((b, i) => {
    b.addEventListener("click", () => select((i + 1) as 1 | 2 | 3 | 4));
    b.addEventListener("keydown", (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const t = tabTarget(e.key, i, tabs.length);
      if (t === null) return;
      e.preventDefault();
      select((t + 1) as 1 | 2 | 3 | 4, true); // automatic activation
    });
  });

  // The pictures (task 24.2): one canvas per step, drawn once and kept, redrawn only when the stage
  // changes size or the fonts arrive. Without checked data the stage stays empty.
  const board = document.createElement("ul");
  board.className = "glass how-board";
  board.setAttribute("aria-label", "Picks of the four plans");
  board.hidden = true;
  stage.append(board);
  const canvases = new Map<number, { canvas: HTMLCanvasElement; w: number; h: number; dpr: number }>();

  function renderPictures(force = false): void {
    for (const c of canvases.values()) c.canvas.hidden = true;
    board.hidden = true;
    if (data === null) return;
    const fx = toDrawable(data.fixture);
    if (fx === null) return;
    const w = Math.round(stage.clientWidth);
    const h = Math.round(stage.clientHeight);
    if (w < 2 || h < 2) return;
    const inp = pictureInputs(current, data.how, fx);
    const dpr = window.devicePixelRatio || 1;
    let slot = canvases.get(current);
    if (!slot) {
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      stage.insertBefore(canvas, board);
      slot = { canvas, w: 0, h: 0, dpr: 0 };
      canvases.set(current, slot);
    }
    if (force || slot.w !== w || slot.h !== h || slot.dpr !== dpr) {
      const ctx = slot.canvas.getContext("2d");
      if (ctx) {
        slot.canvas.width = Math.round(w * dpr);
        slot.canvas.height = Math.round(h * dpr);
        slot.canvas.style.width = `${w}px`;
        slot.canvas.style.height = `${h}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        drawPicture(ctx, inp, fx, w, h);
        slot.w = w;
        slot.h = h;
        slot.dpr = dpr;
      }
    }
    slot.canvas.hidden = false;
    if (current === 3) {
      board.replaceChildren(
        ...inp.rows.map((r) => {
          const li = document.createElement("li");
          const name = document.createElement("span");
          name.textContent = r.label;
          const total = document.createElement("span");
          total.className = "how-board-total";
          total.textContent = `${r.total} picks`;
          li.append(name, total);
          return li;
        }),
      );
      board.hidden = false;
    }
  }

  listeners.push(() => renderPictures());
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(() => renderPictures()).observe(stage);
  // Canvas text is JetBrains Mono: draw again once the fonts are there.
  if (typeof document.fonts !== "undefined" && document.fonts.ready) void document.fonts.ready.then(() => renderPictures(true));

  paint();

  return {
    el,
    stage,
    step: () => current,
    select,
    data: () => data,
    onChange: (cb) => void listeners.push(cb),
    onActive: (cb) => void activeListeners.push(cb),
    tabs: () => tabs,
    load() {
      if (started === null) {
        started = loader().then((r) => {
          if (r.ok) data = r.value;
          else failure = r.reason;
          paint();
          for (const cb of listeners) cb(current, data);
        });
      }
      return started;
    },
  };
}
