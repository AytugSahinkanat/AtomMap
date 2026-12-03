// The Maps_Page, the Choose_Scene of the older specs (experience spec, Requirement 2; pages spec,
// Requirement 7): the eyebrow, the title, the question every map asks, and one
// card per map with a live preview, a one-line description and its chips. A click on the card
// (outside its chips) opens the map. Text is set with textContent only.

import { YOUR_R_MAX, YOUR_R_MIN } from "../settings";
import { parseR } from "../your-map/editor";
import { drawPreview } from "./card-preview";
import { cardCountLabel } from "./card-count";
import { getChips, MAPS, MapGateError, mapTags, measuredMaps, onChips, setChips, type ChipState, type MapEntry } from "./maps";
import { browserHome, loadHome, saveHome, type HomeTab } from "../home/store";
import { loadResults } from "../data/results";
import { effectiveTab, GROUPS, scrollLeftFor, shownGroups, tabKeyTarget } from "./map-tabs";
import { prefersReducedMotion } from "./transitions";
import type { MapSlug, PageId } from "./router";
import { readToday } from "../daily/today";
import type { ContentPage } from "./content-page";
import { sectionsFor, type Section } from "./page-model";

/** Space kept under the points of a preview for the count label, in px. */
export const PREVIEW_RESERVE_PX = 34;
/** Space kept beside the selected tab inside the pill, in px. */
const TAB_MARGIN = 6;

export const CHOOSE_TITLE = "Choose a map";
export const CHOOSE_QUESTION =
  "Every map asks the same question: how many points can you pick, when no two that are too close may both be picked?";

/** The words and ids of one use of the page: the Maps_Page, or the page "Choose a map for the lab". */
export interface ChooseVariant {
  id: PageId;
  /** Start of the tab and panel ids, and of the heading id. */
  prefix: string;
  headingId: string;
  title: string;
  eyebrow: string;
  question: string;
  /** The accessible name of a card's open button (before the count). */
  openLabel(name: string): string;
}
export const MAPS_VARIANT: ChooseVariant = {
  id: "maps",
  prefix: "maps",
  headingId: "choose-title",
  title: CHOOSE_TITLE,
  eyebrow: "MAPS",
  question: CHOOSE_QUESTION,
  openLabel: (name) => `Open ${name}`,
};
export const LAB_CHOICE_TITLE = "Choose a map for the lab";
export const LAB_VARIANT: ChooseVariant = {
  id: "labpick",
  prefix: "lab-pick",
  headingId: "lab-pick-title",
  title: LAB_CHOICE_TITLE,
  eyebrow: "LAB",
  question: "The lab works on one map at a time. Choose the map whose lab you want to open.",
  openLabel: (name) => `Open the lab of ${name}`,
};
export interface ChooseDeps {
  /** The visitor opened a map. `preview` is the card's preview canvas, for the container transform. */
  onOpen(slug: MapSlug, preview: HTMLCanvasElement): void;
}

export interface ChooseScene extends ContentPage {
  heading: HTMLElement;
  /** Redraw every card (its data may have changed, for example Your map's points). */
  refresh(): void;
}

interface Card {
  entry: MapEntry;
  el: HTMLElement;
  open: HTMLButtonElement;
  desc: HTMLElement;
  canvas: HTMLCanvasElement;
  /** The small label on the preview's lower left: "323 cafés · 2,096 pairs". */
  label: HTMLElement;
  status: HTMLElement;
  /** The note line (Local_Progress on Today's map), hidden when empty. */
  note: HTMLElement;
  tags: HTMLElement;
  setChipValue(s: ChipState): void;
  token: number;
}

function radioChip(
  legend: string,
  name: string,
  options: { value: string; label: string }[],
  initial: string,
  onChange: (v: string) => void,
): { el: HTMLFieldSetElement; set(v: string): void } {
  const fs = document.createElement("fieldset");
  fs.className = "chip-group";
  const lg = document.createElement("legend");
  lg.textContent = legend;
  fs.append(lg);
  const inputs: HTMLInputElement[] = [];
  for (const o of options) {
    const label = document.createElement("label");
    label.className = "chip";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = name;
    input.value = o.value;
    input.checked = o.value === initial;
    input.addEventListener("change", () => input.checked && onChange(o.value));
    const text = document.createElement("span");
    text.textContent = o.label;
    label.append(input, text);
    inputs.push(input);
    fs.append(label);
  }
  return { el: fs, set: (v) => inputs.forEach((i) => (i.checked = i.value === v)) };
}

export function createChooseScene(deps: ChooseDeps, variant: ChooseVariant = MAPS_VARIANT): ChooseScene {
  const el = document.createElement("main");
  el.className = "scene scene-maps choose";
  el.setAttribute("aria-labelledby", variant.headingId);
  const heading = document.createElement("h1");
  heading.id = variant.headingId;
  heading.tabIndex = -1;
  heading.textContent = variant.title;
  const question = document.createElement("p");
  question.className = "choose-question";
  question.textContent = variant.question;
  const eyebrow = document.createElement("p");
  eyebrow.className = "eyebrow choose-eyebrow";
  eyebrow.textContent = variant.eyebrow;
  const tablist = document.createElement("div");
  tablist.className = "map-tabs glass";
  tablist.setAttribute("role", "tablist");
  tablist.setAttribute("aria-label", "Kinds of maps");
  const shown = shownGroups(MAPS);
  const panels = new Map<HomeTab, HTMLElement>();
  const tabs = new Map<HomeTab, HTMLButtonElement>();
  for (const g of GROUPS.filter((x) => shown.includes(x.id))) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.id = `${variant.prefix}-tab-${g.id}`;
    tab.className = "map-tab";
    tab.setAttribute("role", "tab");
    tab.setAttribute("aria-controls", `${variant.prefix}-panel-${g.id}`);
    tab.textContent = g.label;
    const panel = document.createElement("div");
    panel.id = `${variant.prefix}-panel-${g.id}`;
    panel.className = "map-cards";
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", tab.id);
    tabs.set(g.id, tab);
    panels.set(g.id, panel);
    tablist.append(tab);
  }
  const grids = [...panels.values()];
  const maps = document.createElement("section");
  maps.id = variant.prefix;
  maps.className = "choose-maps ground-line";
  maps.append(eyebrow, heading, question, tablist, ...grids);
  el.append(maps);

  // MEASURED comes from the map names of results.json, read once. Without the file there is no tag.
  // Declared before the cards: buildCard draws the tags at once.
  let measured: ReadonlySet<string> = new Set();
  let resultsRead = false;
  const cards: Card[] = MAPS.map((entry) => buildCard(entry));
  for (const c of cards) panels.get(c.entry.group)?.append(c.el);

  // The selected Map_Group is kept in the Home_Store; a stored tab that is not shown falls back to the first.
  let selected = effectiveTab(loadHome(browserHome()).tab, shown);
  // Scroll the selected tab fully into the pill. Only the pill moves, never the page.
  function revealTab(smooth: boolean): void {
    const tab = selected === null ? undefined : tabs.get(selected);
    if (!tab || !tablist.isConnected || tablist.clientWidth === 0) return;
    const pill = tablist.getBoundingClientRect();
    const r = tab.getBoundingClientRect();
    const tabLeft = r.left - pill.left + tablist.scrollLeft;
    const to = scrollLeftFor(tablist.clientWidth, tablist.scrollLeft, tabLeft, r.width, TAB_MARGIN);
    if (Math.abs(to - tablist.scrollLeft) < 0.5) return;
    const calm = smooth && !prefersReducedMotion();
    if (typeof tablist.scrollTo === "function") tablist.scrollTo({ left: to, behavior: calm ? "smooth" : "auto" });
    else tablist.scrollLeft = to;
  }
  const activeCbs: ((id: string) => void)[] = [];
  function select(id: HomeTab, focus: boolean, save: boolean, smooth = true): void {
    selected = id;
    for (const [k, tab] of tabs) {
      const on = k === id;
      tab.setAttribute("aria-selected", String(on));
      tab.tabIndex = on ? 0 : -1;
      panels.get(k)!.hidden = !on;
    }
    if (focus) tabs.get(id)?.focus({ preventScroll: true });
    revealTab(smooth);
    if (save) saveHome(browserHome(), { ...loadHome(browserHome()), tab: id });
    for (const c of cards) if (c.entry.group === id) void draw(c);
    for (const cb of activeCbs) cb(id);
  }
  const order = [...tabs.keys()];
  for (const [id, tab] of tabs) {
    tab.addEventListener("click", () => select(id, false, true));
    tab.addEventListener("keydown", (e) => {
      const to = tabKeyTarget(e.key, order.indexOf(id), order.length);
      if (to === null) return;
      e.preventDefault();
      select(order[to], true, true);
    });
  }
  if (selected !== null) select(selected, false, false, false);

  function renderTags(): void {
    for (const c of cards) c.tags.replaceChildren(...tagItems(c.entry));
  }
  function tagItems(entry: MapEntry): HTMLElement[] {
    return mapTags(entry, measured).map((t) => {
      const li = document.createElement("li");
      li.className = `map-tag map-tag-${t.kind}`;
      li.textContent = t.text;
      return li;
    });
  }
  async function readMeasured(): Promise<void> {
    if (resultsRead) return;
    resultsRead = true;
    try {
      const r = await loadResults();
      if (r.ok) measured = measuredMaps(r.value);
    } catch {
      // No file: no MEASURED tag.
    }
    renderTags();
  }

  function buildCard(entry: MapEntry): Card {
    const art = document.createElement("article");
    art.className = "map-card surface";
    art.dataset.slug = entry.slug;
    const title = document.createElement("h2");
    title.className = "map-card-title";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "map-card-open";
    open.textContent = entry.name;
    open.setAttribute("aria-label", variant.openLabel(entry.name));
    title.append(open);
    const desc = document.createElement("p");
    desc.className = "map-card-desc";
    const box = document.createElement("div");
    box.className = "map-card-preview plate";
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    const status = document.createElement("span");
    status.className = "map-card-status";
    status.textContent = "Loading the map…";
    const label = document.createElement("span");
    label.className = "glass map-card-count-label";
    label.hidden = true;
    box.append(canvas, status, label);
    const chipBox = document.createElement("div");
    chipBox.className = "map-card-chips";
    const s0 = getChips(entry.slug);
    let setChipValue: (s: ChipState) => void = () => {};
    if (entry.chip === "walls") {
      const g = radioChip("Walls", `chip-${entry.slug}-walls`, [
        { value: "off", label: "Walls off" },
        { value: "on", label: "Walls on" },
      ], s0.walls ? "on" : "off", (v) => setChips(entry.slug, { walls: v === "on" }));
      chipBox.append(g.el);
      setChipValue = (s) => g.set(s.walls ? "on" : "off");
    } else if (entry.chip === "distance") {
      const g = radioChip("Distance", `chip-${entry.slug}-distance`, [
        { value: "walking", label: "Walking" },
        { value: "straight", label: "Straight line" },
      ], s0.walking ? "walking" : "straight", (v) => setChips(entry.slug, { walking: v === "walking" }));
      chipBox.append(g.el);
      setChipValue = (s) => g.set(s.walking ? "walking" : "straight");
    } else if (entry.chip === "r") {
      const label = document.createElement("label");
      label.className = "chip chip-number";
      const text = document.createElement("span");
      text.textContent = "r (metres)";
      const input = document.createElement("input");
      input.type = "number";
      input.min = String(YOUR_R_MIN);
      input.max = String(YOUR_R_MAX);
      input.step = "any";
      input.inputMode = "decimal";
      input.value = String(s0.r);
      const msg = document.createElement("span");
      msg.className = "chip-message";
      msg.setAttribute("role", "status");
      input.addEventListener("input", () => {
        const r = parseR(input.value);
        msg.textContent = r.ok ? "" : r.error;
        if (r.ok) setChips(entry.slug, { r: r.value });
      });
      label.append(text, input);
      chipBox.append(label, msg);
      setChipValue = (s) => {
        if (document.activeElement !== input) input.value = String(s.r);
      };
    }
    const note = document.createElement("p");
    note.className = "map-card-note muted";
    note.hidden = true;
    const tags = document.createElement("ul");
    tags.className = "map-tags";
    tags.setAttribute("aria-label", "Tags");
    // The preview on top, then the title with its tag, the description, the chips, the note and the credit (look spec, 6.1).
    const head = document.createElement("div");
    head.className = "map-card-head";
    head.append(title, tags);
    art.append(box, head, desc, chipBox, note);
    if (entry.credit) {
      const credit = document.createElement("p");
      credit.className = "map-card-credit";
      credit.textContent = entry.credit;
      art.append(credit);
    }
    const card: Card = { entry, el: art, open, desc, canvas, label, status, note, tags, setChipValue, token: 0 };
    tags.replaceChildren(...tagItems(entry));
    open.addEventListener("click", () => {
      if (!open.disabled) deps.onOpen(entry.slug, canvas);
    });
    // The whole card opens the map, except its chips (they are their own controls).
    art.addEventListener("click", (e) => {
      const t = e.target as Element;
      if (t.closest(".map-card-chips") || t.closest(".map-card-open")) return;
      open.click();
    });
    return card;
  }

  async function draw(card: Card): Promise<void> {
    const token = ++card.token;
    const s = getChips(card.entry.slug);
    card.setChipValue(s);
    const line = card.entry.note?.() ?? null;
    card.note.textContent = line ?? "";
    card.note.hidden = line === null;
    try {
      const data = await card.entry.load(s);
      if (token !== card.token) return;
      card.desc.textContent = data.description;
      // A short count under the description, only for a map that has one (Park_Trees: "241 spots").
      if (data.countLabel !== undefined) {
        let count = card.el.querySelector<HTMLElement>(".map-card-count");
        if (count === null) {
          count = document.createElement("p");
          count.className = "map-card-count muted";
          card.desc.after(count);
        }
        count.textContent = data.countLabel;
      }
      card.open.setAttribute("aria-label", `${variant.openLabel(card.entry.name)}, ${data.count} points`);
      card.open.disabled = false;
      card.status.hidden = true;
      card.label.textContent = cardCountLabel(card.entry.slug, data.points.length, data.edges.length);
      card.label.hidden = false;
      // Room under the points for the label, so it covers none of them.
      drawPreview(card.canvas, data, window.devicePixelRatio || 1, PREVIEW_RESERVE_PX);
    } catch (e) {
      if (token !== card.token) return;
      // A US map whose Map_Check is for another version of its data is not offered (Requirement 13.5).
      if (e instanceof MapGateError) {
        card.el.hidden = true;
        card.open.disabled = true;
        return;
      }
      // The map cannot be opened without its data. The other cards are not touched.
      card.status.hidden = false;
      card.label.hidden = true;
      card.status.textContent = `This map could not be loaded. ${e instanceof Error ? e.message : String(e)}`;
      card.open.disabled = true;
    }
  }

  onChips((slug) => {
    const c = cards.find((k) => k.entry.slug === slug);
    if (c) void draw(c);
  });
  // The previews take their size from the layout, so draw again when the cards change size.
  const ro = new ResizeObserver(() => {
    if (el.isConnected) for (const c of cards) void draw(c);
  });
  for (const g of grids) ro.observe(g);
  // The pill's own width changes with the window: keep the selected tab whole inside it.
  const pillRo = new ResizeObserver(() => revealTab(false));
  pillRo.observe(tablist);
  // A tab changes width when the web font arrives, which moves the tabs after it.
  for (const t of tabs.values()) pillRo.observe(t);
  void document.fonts?.ready.then(() => revealTab(false));

  function refresh(): void {
    void readMeasured();
    revealTab(false); // the page is attached now, so the layout is known
    readToday(); // "today" is read once each time the Maps_Page opens
    for (const c of cards) if (selected === null || c.entry.group === selected) void draw(c);
  }

  return {
    id: variant.id,
    el,
    heading,
    h1: () => heading,
    sections: () => sectionsFor(variant.id, { shownGroups: shown, steps: [], measured: null }),
    onSections: () => {},
    onActive: (cb) => void activeCbs.push(cb),
    goTo(s: Section) {
      const id = s.id as HomeTab;
      if (!tabs.has(id)) return;
      select(id, false, true);
      tablist.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
      tabs.get(id)?.focus({ preventScroll: true });
    },
    show: refresh,
    hide() {},
    enterParts: () => [eyebrow, heading, question, tablist, ...cards.map((c) => c.el)],
    refresh,
  };
}
