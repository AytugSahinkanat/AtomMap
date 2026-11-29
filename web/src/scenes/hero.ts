// The hero of the Choose_Scene (experience spec, Requirement 29.1 to 29.4 and 29.11; design "The
// hero" and "\"Start with a map\" on a phone"). This is the DOM part: the texts, the buttons and the
// Plate and, in `mountHeroRing`, the Hero_Ring replay (Requirements 29.5 to 29.9, 36.6). Following an
// atom (Requirement 30) is wired here, with its state in `hero/follow.ts`. Text is set with textContent only.

import { CODE_AREA } from "../settings";
import { browserHome, loadHome } from "../home/store";
import type { MapSlug } from "./router";
import { labTarget } from "./top-bar";
import { createGlowSprites, glowLevel } from "../render/sprites";
import { layoutAtoms } from "../code/atom-picture";
import { frame, heroCaption, lines, loadHeroShots, type HeroShots } from "../hero/replay";
import { applyKey, createFollowState, nearestAtom, playsOnSelect, tapTarget, TAP_SLOP_PX } from "../hero/follow";

export const HERO_EYEBROW = "AMAZON BRAKET LOCAL SIMULATOR · IN YOUR BROWSER";
export const HERO_TITLE = "Pick as many points as you can on a real map.";
export const HERO_TEAL = "Watch simulated atoms help with the hard part.";
export const HERO_NOTE = "A simulation, no quantum hardware. Everything runs on your device and nothing is sent anywhere.";
export const HERO_PLATE_LABEL = "SIMULATION";

/** The muted line. The park trees variant is only for a build where park trees is a Released_Map. */
export function heroMuted(parkTreesReleased: boolean): string {
  const places = parkTreesReleased
    ? "Wi-Fi halls, cafés, bus stops, park trees and your own maps"
    : "Wi-Fi halls, cafés, bus stops and your own maps";
  return `Two close atoms can't both light up. Two close places can't both be picked. AtomMap uses the first rule to help with the second, on ${places}.`;
}

export interface HeroButton {
  id: "start" | "lab" | "code";
  label: string;
  kind: "primary" | "secondary";
  /** A link target, or null for the button that scrolls. */
  href: string | null;
}

/** The buttons, in order. "Write your own code" is only there while CODE_AREA is on. */
export function heroButtons(labMap: MapSlug, codeArea: boolean): HeroButton[] {
  const list: HeroButton[] = [
    { id: "start", label: "Start with a map", kind: "primary", href: null },
    { id: "lab", label: "Open the lab", kind: "secondary", href: `#/map/${labMap}/lab` },
  ];
  if (codeArea) list.push({ id: "code", label: "Write your own code", kind: "secondary", href: "#/code" });
  return list;
}

/** What the scroll helper needs: kept small so it can be tested without a page. */
export interface FocusLike {
  focus(options?: FocusOptions): void;
}
export interface MapsSectionLike {
  scrollIntoView(options?: ScrollIntoViewOptions): void;
  querySelector(selector: string): FocusLike | null;
}

/** The selected Map_Group tab, or (until the tabs exist) the first Map_Card button that can be used. */
export function mapsFocusTarget(section: Pick<MapsSectionLike, "querySelector">): FocusLike | null {
  return (
    section.querySelector('[role="tab"][aria-selected="true"]') ??
    section.querySelector(".map-card-open:not(:disabled)") ??
    section.querySelector(".map-card-open")
  );
}

/** "Start with a map": scroll the maps section to the top (instant with reduced motion), then focus without scrolling. */
export function startWithMap(section: MapsSectionLike | null, reducedMotion: boolean): void {
  if (!section) return;
  section.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
  mapsFocusTarget(section)?.focus({ preventScroll: true });
}

export const RING_CANVAS_LABEL = "Six simulated atoms. Use the arrow keys to follow one atom, Escape to stop.";
export const BARS_TITLE = "how often each atom lit up";
export const SHOTS_ERROR = "The recorded shots could not be loaded, so there is nothing to replay.";
export const STEP_MS = 400;
export const FLASH_MS = 250;

/** The pause button's text: before the start and while paused "Play the replay", at the end "Replay". */
export function pauseLabel(started: boolean, playing: boolean, ended: boolean): string {
  if (ended) return "Replay";
  return started && playing ? "Pause the replay" : "Play the replay";
}

/** 1 right after a lit shot, falling to 0 after FLASH_MS. */
export function flashLevel(sinceMs: number): number {
  if (!(sinceMs >= 0) || sinceMs >= FLASH_MS) return 0;
  return 1 - sinceMs / FLASH_MS;
}

const MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const TEAL = "#5dcaa5";
const MUTED = "#8f8cb8";
const TEXT = "#e8e6f5";
const ACCENT = "#7f77dd";
const GLOW_R = 30;

export interface RingOptions {
  load?: () => Promise<HeroShots | null>;
}

/** Fill the mount with the Hero_Ring: canvas, bars and caption. The pause button goes on the plate. */
export function mountHeroRing(mount: HTMLElement, plate: HTMLElement, opts: RingOptions = {}): void {
  const load = opts.load ?? (() => loadHeroShots());
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const touch = typeof matchMedia === "function" && matchMedia("(hover: none)").matches;

  const area = document.createElement("div");
  area.className = "ring-area";
  const canvas = document.createElement("canvas");
  canvas.className = "ring-canvas";
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", RING_CANVAS_LABEL);
  canvas.setAttribute("role", "img");
  area.append(canvas);

  const barsTitle = document.createElement("p");
  barsTitle.className = "ring-bars-title";
  barsTitle.textContent = BARS_TITLE;
  const bars = document.createElement("ol");
  bars.className = "ring-bars";
  const caption = document.createElement("p");
  caption.className = "glass ring-caption";
  // Said once per selection, never per shot (Requirement 30.6).
  const live = document.createElement("p");
  live.className = "visually-hidden";
  live.setAttribute("aria-live", "polite");
  live.setAttribute("aria-atomic", "true");
  mount.append(area, barsTitle, bars, caption, live);

  void load().then((file) => {
    if (!file) {
      caption.textContent = SHOTS_ERROR;
      return;
    }
    run(file);
  });

  function run(file: HeroShots): void {
    const n = file.positions_um.length;
    const total = file.shots.length;
    const ringLines = lines(file);
    const seq = file.order;
    const ctx = canvas.getContext("2d");

    const barText: HTMLElement[] = [];
    const barFill: HTMLElement[] = [];
    for (let k = 0; k < n; k++) {
      const li = document.createElement("li");
      const text = document.createElement("span");
      const track = document.createElement("span");
      track.className = "ring-bar-track";
      const fill = document.createElement("span");
      fill.className = "ring-bar-fill";
      track.append(fill);
      li.append(text, track);
      bars.append(li);
      barText.push(text);
      barFill.push(fill);
    }

    const follow = createFollowState(file, reduced);
    let stashedAcc = 0;
    let atomPoints: { x: number; y: number }[] = [];
    let shown = 0;
    let started = false;
    let playing = false;
    let ended = false;
    /** True only when the visitor pressed the button to pause; reaching the end does not set it. */
    let pausedByVisitor = false;
    let acc = 0;
    let lastTs = 0;
    let raf = 0;
    const flashAt: number[] = new Array(n).fill(-Infinity);
    let sprites: HTMLCanvasElement[] = [];
    let cssW = 0;
    let cssH = 0;
    let dpr = 1;

    const button = document.createElement("button");
    button.type = "button";
    button.className = "glass hero-pause";
    plate.append(button);
    if (reduced) button.hidden = true;

    function followFinished(): boolean {
      const v = follow.view();
      return v !== null && v.count > 0 && v.shown >= v.count;
    }

    function updateButton(): void {
      button.textContent = pauseLabel(started, playing, follow.atom !== null ? followFinished() : ended);
    }

    function updateText(): void {
      const fv = follow.view();
      if (fv) {
        barsTitle.textContent = fv.title;
        for (let k = 0; k < n; k++) {
          barText[k].textContent = `Atom ${k + 1}: ${fv.shares[k].toFixed(2)}`;
          barFill[k].style.width = `${(fv.shares[k] * 100).toFixed(1)}%`;
        }
        caption.textContent = fv.caption;
        return;
      }
      barsTitle.textContent = BARS_TITLE;
      const f = frame(file, seq, shown);
      for (let k = 0; k < n; k++) {
        const v = shown === 0 ? 0 : f.counts[k] / shown;
        barText[k].textContent = `Atom ${k + 1}: ${v.toFixed(2)}`;
        barFill[k].style.width = `${(v * 100).toFixed(1)}%`;
      }
      caption.textContent = heroCaption({ shown, total, both: f.neighboursBoth, touch, reduced });
    }

    function draw(now: number): boolean {
      if (!ctx || cssW === 0) return false;
      const f = frame(file, seq, shown);
      const fv = follow.view();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);
      const layout = layoutAtoms(file.positions_um, null, null, cssW, cssH, 44);
      atomPoints = layout.atoms.map((a) => ({ x: a.x, y: a.y }));
      for (const [i, j] of ringLines) {
        const mine = fv !== null && ((i === fv.atom && fv.neighbours.includes(j)) || (j === fv.atom && fv.neighbours.includes(i)));
        ctx.strokeStyle = mine ? ACCENT : MUTED;
        ctx.globalAlpha = mine ? 1 : 0.7;
        ctx.lineWidth = mine ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(layout.atoms[i].x, layout.atoms[i].y);
        ctx.lineTo(layout.atoms[j].x, layout.atoms[j].y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      const cx = layout.atoms.reduce((s, a) => s + a.x, 0) / n;
      const cy = layout.atoms.reduce((s, a) => s + a.y, 0) / n;
      let flashing = false;
      ctx.font = `500 12px ${MONO}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let k = 0; k < n; k++) {
        const a = layout.atoms[k];
        const base = fv ? fv.shares[k] : shown === 0 ? 0 : f.counts[k] / shown;
        const fl = reduced ? 0 : flashLevel(now - flashAt[k]);
        if (fl > 0) flashing = true;
        const level = Math.min(1, base + (1 - base) * fl);
        const gl = glowLevel(level);
        if (gl >= 0 && sprites[gl]) ctx.drawImage(sprites[gl], a.x - GLOW_R, a.y - GLOW_R, 2 * GLOW_R, 2 * GLOW_R);
        ctx.globalAlpha = 0.5 + 0.5 * level;
        ctx.fillStyle = TEAL;
        ctx.beginPath();
        ctx.arc(a.x, a.y, 5 + 2 * fl, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        if (fv) {
          if (k === fv.atom) {
            ctx.setLineDash([]);
            ctx.strokeStyle = "#ffffff";
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(a.x, a.y, 11, 0, Math.PI * 2);
            ctx.stroke();
          } else if (fv.neighbours.includes(k)) {
            ctx.setLineDash([3, 3]);
            ctx.strokeStyle = TEAL;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(a.x, a.y, 11, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
        const dx = a.x - cx;
        const dy = a.y - cy;
        const len = Math.hypot(dx, dy) || 1;
        ctx.fillStyle = TEXT;
        ctx.fillText(String(k + 1), a.x + (dx / len) * 20, a.y + (dy / len) * 20);
      }
      return flashing;
    }

    function frameLoop(ts: number): void {
      raf = 0;
      const dt = lastTs === 0 ? 0 : Math.min(100, ts - lastTs);
      lastTs = ts;
      if (playing && !document.hidden && follow.atom !== null) {
        // Only the recorded shots in which the followed atom lit up (Requirement 30.2).
        acc += dt;
        while (acc >= STEP_MS && follow.step()) {
          acc -= STEP_MS;
          const lit = follow.view()?.lit ?? [];
          for (let k = 0; k < n; k++) if (lit[k]) flashAt[k] = ts;
          updateText();
        }
        if (follow.done()) acc = 0;
        updateButton();
      } else if (playing && !document.hidden) {
        acc += dt;
        while (acc >= STEP_MS && shown < total) {
          acc -= STEP_MS;
          shown++;
          const lit = frame(file, seq, shown).lit;
          for (let k = 0; k < n; k++) if (lit[k]) flashAt[k] = ts;
          updateText();
        }
        if (shown >= total) {
          playing = false;
          ended = true;
          updateButton();
        }
      }
      const flashing = draw(ts);
      schedule(flashing);
    }

    function schedule(flashing = false): void {
      if (raf !== 0) return;
      const idle = follow.atom !== null && follow.done();
      if ((playing && !document.hidden && !idle) || flashing) raf = requestAnimationFrame(frameLoop);
      else lastTs = 0;
    }

    function redraw(): void {
      draw(performance.now());
    }

    function start(): void {
      started = true;
      playing = true;
      pausedByVisitor = false;
      updateButton();
      schedule();
    }

    button.addEventListener("click", () => {
      if (follow.atom !== null) {
        if (followFinished()) {
          follow.restart();
          acc = 0;
          flashAt.fill(-Infinity);
          updateText();
          started = true;
          playing = true;
          pausedByVisitor = false;
          updateButton();
          schedule();
        } else if (!started) {
          start();
        } else {
          playing = !playing;
          pausedByVisitor = !playing;
          updateButton();
          if (playing) schedule();
        }
      } else if (ended) {
        shown = 0;
        acc = 0;
        ended = false;
        flashAt.fill(-Infinity);
        updateText();
        start();
      } else if (!started) {
        start();
      } else {
        playing = !playing;
        pausedByVisitor = !playing;
        updateButton();
        if (playing) schedule();
      }
    });

    function selectAtom(k: number): void {
      const was = follow.atom;
      const said = follow.select(k);
      if (said === null) return;
      if (was === null) stashedAcc = acc;
      if (playsOnSelect({ started, ended, pausedByVisitor, reduced })) playing = true;
      acc = 0;
      flashAt.fill(-Infinity);
      live.textContent = said;
      updateText();
      updateButton();
      redraw();
      schedule();
    }

    function stopFollow(): boolean {
      if (follow.atom === null) return false;
      follow.stop();
      acc = stashedAcc;
      lastTs = 0;
      flashAt.fill(-Infinity);
      live.textContent = "";
      updateText();
      updateButton();
      redraw();
      schedule();
      return true;
    }

    function localPoint(e: PointerEvent): { x: number; y: number } {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    let touchStart: { id: number; x: number; y: number; moved: number } | null = null;
    canvas.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") {
        if (touchStart && touchStart.id === e.pointerId) touchStart.moved = Math.max(touchStart.moved, Math.hypot(e.clientX - touchStart.x, e.clientY - touchStart.y));
        return;
      }
      const p = localPoint(e);
      const hit = nearestAtom(atomPoints, p.x, p.y);
      if (hit !== null) selectAtom(hit);
    });
    canvas.addEventListener("pointerleave", (e) => {
      if (e.pointerType !== "touch") stopFollow();
    });
    canvas.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") touchStart = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 };
    });
    canvas.addEventListener("pointerup", (e) => {
      if (e.pointerType !== "touch" || !touchStart || touchStart.id !== e.pointerId) return;
      const tap = touchStart.moved < TAP_SLOP_PX;
      touchStart = null;
      if (!tap) return;
      const p = localPoint(e);
      const next = tapTarget(follow.atom, nearestAtom(atomPoints, p.x, p.y));
      if (next === null) stopFollow();
      else selectAtom(next);
    });
    canvas.addEventListener("pointercancel", () => {
      touchStart = null;
    });
    canvas.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (stopFollow()) e.preventDefault();
        return;
      }
      const before = follow.atom;
      const r = applyKey(follow, e.key, n);
      if (!r.handled) return;
      e.preventDefault();
      if (r.announcement === null) return;
      // applyKey already moved the state; redo what selectAtom does around it.
      if (before === null) stashedAcc = acc;
      if (playsOnSelect({ started, ended, pausedByVisitor, reduced })) playing = true;
      acc = 0;
      flashAt.fill(-Infinity);
      live.textContent = r.announcement;
      updateText();
      updateButton();
      redraw();
      schedule();
    });
    canvas.addEventListener("blur", () => void stopFollow());

    document.addEventListener("visibilitychange", () => {
      lastTs = 0;
      if (!document.hidden) schedule();
    });

    function resize(): void {
      const r = area.getBoundingClientRect();
      cssW = Math.max(0, Math.floor(r.width));
      cssH = Math.max(0, Math.floor(r.height));
      dpr = typeof devicePixelRatio === "number" && devicePixelRatio > 0 ? devicePixelRatio : 1;
      canvas.width = Math.max(1, Math.floor(cssW * dpr));
      canvas.height = Math.max(1, Math.floor(cssH * dpr));
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      sprites = createGlowSprites(GLOW_R, dpr);
      redraw();
    }
    if (typeof ResizeObserver === "function") new ResizeObserver(resize).observe(area);
    else resize();

    // Real numbers only: the frame before the first shot is empty, and reduced motion shows the last one.
    if (reduced) {
      shown = total;
      ended = true;
    }
    updateText();
    updateButton();
    redraw();
    // Atom numbers are canvas text: draw again once the fonts are there (Requirement 36.6).
    if (typeof document.fonts !== "undefined" && document.fonts.ready) void document.fonts.ready.then(redraw);

    // The first time the Plate is half in view, play once.
    if (!reduced) {
      if (typeof IntersectionObserver === "function") {
        const io = new IntersectionObserver(
          (entries) => {
            if (entries.some((e) => e.isIntersecting) && !started) {
              io.disconnect();
              start();
            }
          },
          { threshold: 0.5 },
        );
        io.observe(plate);
      } else {
        start();
      }
    }
  }
}

export interface HeroOptions {
  /** True only once park trees is a Released_Map (false today). */
  parkTreesReleased?: boolean;
  /** Test hook: where the Hero_Shots come from. */
  loadShots?: () => Promise<HeroShots | null>;
  isListed: (slug: string) => boolean;
  codeArea?: boolean;
  /** The maps section to scroll to. */
  mapsSection: () => HTMLElement | null;
}

export interface Hero {
  el: HTMLElement;
  /** The Plate. `mount` holds the Hero_Ring. */
  plate: HTMLElement;
  mount: HTMLElement;
  /** Read the Home_Store again (the Lab link follows the last map). */
  refresh(): void;
}

export function createHero(opts: HeroOptions): Hero {
  const codeArea = opts.codeArea ?? CODE_AREA;
  const el = document.createElement("section");
  el.className = "hero ground-line";
  el.setAttribute("aria-label", "AtomMap");

  const left = document.createElement("div");
  left.className = "hero-left";
  const eyebrow = document.createElement("p");
  eyebrow.className = "eyebrow hero-eyebrow";
  eyebrow.textContent = HERO_EYEBROW;
  const title = document.createElement("p");
  title.className = "hero-title";
  title.textContent = HERO_TITLE;
  const teal = document.createElement("p");
  teal.className = "hero-teal";
  teal.textContent = HERO_TEAL;
  const muted = document.createElement("p");
  muted.className = "hero-muted";
  muted.textContent = heroMuted(opts.parkTreesReleased === true);

  const buttons = document.createElement("div");
  buttons.className = "hero-buttons";
  let labLink: HTMLAnchorElement | null = null;
  for (const b of heroButtons("hall", codeArea)) {
    const cls = b.kind === "primary" ? "btn-primary" : "btn-secondary";
    if (b.href === null) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `${cls} hero-btn`;
      btn.textContent = b.label;
      btn.addEventListener("click", () => {
        const calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
        startWithMap(opts.mapsSection(), calm);
      });
      buttons.append(btn);
    } else {
      const a = document.createElement("a");
      a.className = `${cls} hero-btn`;
      a.href = b.href;
      a.textContent = b.label;
      if (b.id === "lab") labLink = a;
      buttons.append(a);
    }
  }
  const note = document.createElement("p");
  note.className = "hero-note";
  note.textContent = HERO_NOTE;
  left.append(eyebrow, title, teal, muted, buttons, note);

  const right = document.createElement("div");
  right.className = "hero-right";
  const plate = document.createElement("div");
  plate.className = "plate hero-plate";
  const label = document.createElement("span");
  label.className = "glass hero-plate-label";
  label.textContent = HERO_PLATE_LABEL;
  // Mount point for the Hero_Ring (`mountHeroRing`).
  const mount = document.createElement("div");
  mount.className = "hero-mount";
  mount.dataset.heroMount = "";
  plate.append(mount, label);
  right.append(plate);
  mountHeroRing(mount, plate, { load: opts.loadShots });

  el.append(left, right);

  function refresh(): void {
    const target = labTarget(loadHome(browserHome()), opts.isListed);
    if (labLink) labLink.href = `#/map/${target}/lab`;
  }
  refresh();
  return { el, plate, mount, refresh };
}
