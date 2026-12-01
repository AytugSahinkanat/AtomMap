// The Power_Screen and the Boot_Terminal (code spec, Requirement 10; steering design "Code area").
//
// The Power_Screen is a real <button> "Start Python"; the Code_Worker starts only when it is
// pressed (the code area does that, here only the picture). The Boot_Terminal shows one line per
// real Boot_Stage message, built by bootLines(): a line types in while its stage already runs, with
// a spinner and the real elapsed time, then "ok" and the time the worker measured. Text by
// textContent only. Part 2 adds the monitor line and the TV-off squeeze.
import { bootLines, BOOT_ORDER, seconds, SPINNER, type BootLine, type BootStage, type StageMessage } from "./boot-lines";
import type { CodeLimits } from "./client";
import { limitsLine, POWER, SKIP_HINT, startingText, TERMINAL_AMBER, TERMINAL_HEADER } from "./messages";

const SVG = "http://www.w3.org/2000/svg";
/** The press: the ring fills in this long (steering: about 0.55 s). */
export const PRESS_MS = 550;
/** Typing speed of a stage name. */
export const TYPE_MS_PER_CHAR = 25;

function powerIcon(size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.classList.add("code-power-icon");
  const arc = document.createElementNS(SVG, "path");
  arc.setAttribute("d", "M7.05 6.5a7.5 7.5 0 1 0 9.9 0");
  const bar = document.createElementNS(SVG, "path");
  bar.setAttribute("d", "M12 3v8.5");
  for (const p of [arc, bar]) {
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", "1.8");
    p.setAttribute("stroke-linecap", "round");
    svg.append(p);
  }
  return svg;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

// ---- the Power_Screen ----

export interface PowerScreen {
  el: HTMLElement;
  heading: HTMLElement;
  button: HTMLButtonElement;
  /** Back to the unpressed screen; `offAgain` adds "Python is off. ..." (the pill). */
  reset(offAgain: boolean): void;
  /** The press animation; at once with reduced motion. */
  press(reduced: boolean): Promise<void>;
  /** The screen fades back in after the TV-off; nothing with reduced motion. */
  fadeIn(reduced: boolean): void;
}

export function createPowerScreen(onPress: () => void): PowerScreen {
  const el = document.createElement("section");
  el.className = "code-power";
  const back = document.createElement("a");
  back.className = "code-back";
  back.href = "#/maps";
  back.textContent = "Back to the maps";
  const heading = document.createElement("h1");
  heading.className = "visually-hidden";
  heading.textContent = "Code area";
  heading.tabIndex = -1;

  const button = document.createElement("button");
  button.type = "button";
  button.className = "code-power-btn";
  const ring = document.createElementNS(SVG, "svg");
  ring.setAttribute("viewBox", "0 0 100 100");
  ring.setAttribute("aria-hidden", "true");
  ring.classList.add("code-power-ring");
  const track = document.createElementNS(SVG, "circle");
  const fill = document.createElementNS(SVG, "circle");
  for (const c of [track, fill]) {
    c.setAttribute("cx", "50");
    c.setAttribute("cy", "50");
    c.setAttribute("r", "47");
    c.setAttribute("fill", "none");
  }
  track.classList.add("track");
  fill.classList.add("fill");
  fill.setAttribute("pathLength", "100");
  ring.append(track, fill);
  const name = document.createElement("span");
  name.className = "visually-hidden";
  name.textContent = POWER.button;
  button.append(ring, powerIcon(34), name);

  const state = document.createElement("p");
  state.className = "code-power-state";
  const light = document.createElement("span");
  light.className = "code-light";
  light.setAttribute("aria-hidden", "true");
  const stateText = document.createElement("span");
  stateText.textContent = POWER.off;
  state.append(light, stateText);
  const offAgain = document.createElement("p");
  offAgain.className = "code-power-again";
  offAgain.textContent = POWER.offAgain;
  offAgain.hidden = true;
  const press = document.createElement("p");
  press.className = "code-power-press";
  press.textContent = POWER.press;
  const small = document.createElement("p");
  small.className = "code-power-small";
  small.textContent = POWER.small;
  const middle = document.createElement("div");
  middle.className = "code-power-middle";
  middle.append(button, state, offAgain, press, small);
  el.append(back, heading, middle);

  let busy = false;
  button.addEventListener("click", () => {
    if (busy) return;
    busy = true;
    onPress();
  });

  return {
    el,
    heading,
    button,
    reset(again) {
      busy = false;
      el.classList.remove("is-pressing", "is-on", "is-back");
      offAgain.hidden = !again;
    },
    fadeIn(reduced) {
      if (reduced) return;
      el.classList.remove("is-back");
      void el.offsetWidth;
      el.classList.add("is-back");
    },
    async press(reduced) {
      el.classList.add("is-on");
      if (reduced) return;
      el.classList.add("is-pressing");
      await sleep(PRESS_MS);
    },
  };
}

// ---- the Boot_Terminal ----

export interface BootTerminal {
  el: HTMLElement;
  /** Clear it and start showing lines; `typing` false: lines only when their stage finished. */
  start(typing: boolean, startedAt: number): void;
  message(m: StageMessage): void;
  ready(limits: CodeLimits): void;
  /** Stop the timers (the terminal is not on screen any more). */
  stop(): void;
}

export function createBootTerminal(): BootTerminal {
  const el = document.createElement("section");
  el.className = "code-term";
  el.setAttribute("aria-label", "Python is starting");
  el.tabIndex = -1;
  const header = document.createElement("p");
  header.className = "code-term-head";
  header.textContent = TERMINAL_HEADER;
  const list = document.createElement("ol");
  list.className = "code-term-lines";
  const status = document.createElement("p");
  status.className = "code-term-status";
  const skip = document.createElement("p");
  skip.className = "code-term-skip";
  skip.textContent = SKIP_HINT;
  const scan = document.createElement("div");
  scan.className = "code-scan";
  scan.setAttribute("aria-hidden", "true");
  // Each finished line is added here once, so it is read once (not every typed character).
  const live = document.createElement("div");
  live.className = "visually-hidden";
  live.setAttribute("role", "log");
  live.setAttribute("aria-live", "polite");
  const monitorLine = document.createElement("div");
  monitorLine.className = "code-monitor-line";
  monitorLine.setAttribute("aria-hidden", "true");
  el.append(header, list, status, skip, scan, live, monitorLine);

  let messages: StageMessage[] = [];
  let typing = true;
  let t0 = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let isReady = false;
  const rows = new Map<BootStage, { li: HTMLElement; name: HTMLElement; status: HTMLElement; ok: boolean }>();
  const cursor = document.createElement("span");
  cursor.className = "code-cursor";
  cursor.setAttribute("aria-hidden", "true");

  function say(text: string): void {
    const p = document.createElement("p");
    p.textContent = text;
    live.append(p);
  }

  function row(line: BootLine) {
    let r = rows.get(line.stage);
    if (r) return r;
    const li = document.createElement("li");
    const prompt = document.createElement("span");
    prompt.className = "prompt";
    prompt.textContent = ">";
    const name = document.createElement("span");
    name.className = "name";
    const leader = document.createElement("span");
    leader.className = "leader";
    leader.setAttribute("aria-hidden", "true");
    const st = document.createElement("span");
    st.className = "state";
    li.append(prompt, name, leader, st);
    // Keep the stage order even if a message arrives late.
    const after = BOOT_ORDER.slice(BOOT_ORDER.indexOf(line.stage) + 1).map((s) => rows.get(s)?.li).find(Boolean);
    list.insertBefore(li, after ?? null);
    r = { li, name, status: st, ok: false };
    rows.set(line.stage, r);
    return r;
  }

  function paint(): void {
    const now = performance.now();
    for (const line of bootLines(messages, now)) {
      if (line.state === "running" && !typing) continue;
      const r = row(line);
      if (line.state === "ok") {
        if (r.ok) continue;
        r.ok = true;
        r.li.classList.add("is-ok");
        r.name.textContent = line.done ?? line.name;
        r.status.textContent = `ok ${seconds(line.ms)}`;
        say(`${line.done ?? line.name}: ok, ${seconds(line.ms)}`);
        continue;
      }
      const chars = Math.floor(line.ms / TYPE_MS_PER_CHAR);
      r.name.textContent = line.name.slice(0, chars);
      r.status.textContent = `${SPINNER[Math.floor(now / 80) % SPINNER.length]} ${seconds(line.ms)}`;
    }
    const last = list.lastElementChild;
    if (last && !isReady) last.querySelector(".name")?.after(cursor);
    status.textContent = isReady ? "" : startingText(Math.floor((now - t0) / 1000));
  }

  function plainLine(text: string, cls: string): void {
    const li = document.createElement("li");
    li.className = cls;
    const prompt = document.createElement("span");
    prompt.className = "prompt";
    prompt.textContent = ">";
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = text;
    li.append(prompt, name);
    list.append(li);
    say(text);
  }

  function stop(): void {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }

  return {
    el,
    start(withTyping, startedAt) {
      stop();
      messages = [];
      rows.clear();
      list.replaceChildren();
      live.replaceChildren();
      cursor.remove();
      typing = withTyping;
      isReady = false;
      t0 = startedAt;
      el.classList.toggle("is-typing", withTyping);
      el.classList.remove("is-ready", "is-fading");
      paint();
      timer = setInterval(paint, 50);
    },
    message(m) {
      messages.push(m);
      paint();
    },
    ready(limits) {
      paint();
      isReady = true;
      stop();
      cursor.remove();
      el.classList.add("is-ready");
      el.classList.remove("is-typing");
      plainLine(limitsLine(limits), "is-limits");
      plainLine(TERMINAL_AMBER, "is-amber");
      status.textContent = "";
    },
    stop,
  };
}
