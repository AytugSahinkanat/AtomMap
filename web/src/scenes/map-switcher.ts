// The Map_Switcher (experience spec, Requirement 34): the map's name in the heading of the Map_Scene
// and the Results_Scene is a button that opens a Glass popup with the Released_Maps in their three
// Map_Groups. A disclosure (aria-expanded, aria-controls), not an ARIA menu. The pure parts come
// first (what the popup lists, which scenes have it, what closes it, where a map was opened from);
// the DOM part is at the end. On the Run_Scene and in the Lab the name is plain text.

import { GROUPS } from "./map-tabs";
import type { MapEntry } from "./maps";
import type { MapScene, MapSlug } from "./router";
import { formatRoute } from "./router";

/** The hidden label of the button (Requirement 34.4). */
export const SWITCHER_LABEL = "Change the map";

export interface SwitcherLink {
  slug: MapSlug;
  label: string;
  href: string;
  current: boolean;
}

export interface SwitcherGroup {
  id: string;
  label: string;
  links: SwitcherLink[];
}

/**
 * The popup's groups: the Released_Maps (the `entries` are the maps with a card, so a US map
 * with no passing Map_Check is not in them), in the fixed group order, a group with none left out.
 */
export function switcherGroups(
  entries: readonly Pick<MapEntry, "slug" | "group" | "shortName">[],
  current: MapSlug,
): SwitcherGroup[] {
  return GROUPS.map((g) => ({
    id: g.id,
    label: g.label,
    links: entries
      .filter((e) => e.group === g.id)
      .map((e) => ({ slug: e.slug, label: e.shortName, href: formatRoute({ scene: "map", map: e.slug }), current: e.slug === current })),
  })).filter((g) => g.links.length > 0);
}

/** Only the Map_Scene and the Results_Scene have the menu. */
export function switcherScenes(scene: MapScene): boolean {
  return scene === "map" || scene === "results";
}

/** Escape closes the popup. */
export function closesOnKey(key: string): boolean {
  return key === "Escape" || key === "Esc";
}

/** A press outside the switcher closes it. `root` holds the button and the popup. */
export function isOutside(target: unknown, root: { contains(n: never): boolean }): boolean {
  return !root.contains(target as never);
}

/** What can take focus itself. A press on one of these leaves it the focus. */
export const FOCUSABLE_SELECTOR = 'button, a[href], input, select, textarea, summary, [contenteditable]:not([contenteditable="false"]), [tabindex]:not([tabindex^="-"])';

/** True when the pressed target is, or is inside, something that can take focus itself. */
export function takesFocusItself(target: unknown): boolean {
  const el = target as { closest?: (s: string) => unknown } | null;
  return typeof el?.closest === "function" && el.closest(FOCUSABLE_SELECTOR) !== null;
}

/** Where a map was opened from. The Map_Opening (task 26) plays after a card or the switcher, never from an address. */
export type OpenSource = "card" | "switcher" | "address";

let pendingChoice: MapSlug | null = null;
let lastSource: OpenSource = "address";

/** A link of the popup was chosen (not the current map). The router reads it when the address changes. */
export function noteSwitcherChoice(slug: MapSlug): void {
  pendingChoice = slug;
}

/** Drop a choice that did not lead to a map (the address went somewhere else). */
export function clearSwitcherChoice(): void {
  pendingChoice = null;
}

/** Decide where the map `slug` is opened from, remember it, and clear the choice. A card wins; no note means an address. */
export function takeOpenSource(slug: MapSlug, fromCard: boolean): OpenSource {
  const s: OpenSource = fromCard ? "card" : pendingChoice === slug ? "switcher" : "address";
  pendingChoice = null;
  lastSource = s;
  return s;
}

/** The source of the map opened last (for the Map_Opening). */
export function lastOpenSource(): OpenSource {
  return lastSource;
}

// ---- DOM ----

export interface MapSwitcherDeps {
  /** The heading that holds the map's name. It stays the Scene heading the stage focuses. */
  heading: HTMLElement;
  /** The Released_Maps now (the maps with a card). */
  entries(): readonly Pick<MapEntry, "slug" | "group" | "shortName">[];
  /** True while a transition runs: a link is then ignored. */
  locked?(): boolean;
}

export interface MapSwitcher {
  /** Set the map's name and mark the current map. */
  setMap(slug: MapSlug, title: string): void;
  /** True: the name is the button. False: plain text, no menu. */
  setEnabled(on: boolean, plainText?: string): void;
  close(): void;
}

let counter = 0;

export function createMapSwitcher(deps: MapSwitcherDeps): MapSwitcher {
  const { heading } = deps;
  const id = `map-switcher-${++counter}`;
  let slug: MapSlug | null = null;
  let title = "";
  let enabled = false;
  let plain: string | undefined;

  const button = document.createElement("button");
  button.type = "button";
  button.className = "map-switcher-btn";
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", id);
  const name = document.createElement("span");
  name.className = "map-switcher-name";
  const hidden = document.createElement("span");
  hidden.className = "visually-hidden";
  hidden.textContent = ` ${SWITCHER_LABEL}`;
  const caret = document.createElement("span");
  caret.className = "map-switcher-caret";
  caret.setAttribute("aria-hidden", "true");
  button.append(name, hidden, caret);

  const popup = document.createElement("div");
  popup.id = id;
  popup.className = "map-switcher-popup glass";
  popup.hidden = true;
  /** The popup sits right after the heading (a heading holds only text and the button). It follows the heading when that moves. */
  function dock(): void {
    if (heading.parentNode !== null && heading.nextSibling !== popup) heading.after(popup);
  }

  const root = { contains: (n: never) => button.contains(n) || popup.contains(n) };
  let open = false;

  function place(): void {
    const r = button.getBoundingClientRect();
    const w = Math.min(popup.offsetWidth || 260, window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    popup.style.left = `${left}px`;
    popup.style.top = `${r.bottom + 4}px`;
    popup.style.maxHeight = `${Math.max(120, window.innerHeight - r.bottom - 12)}px`;
  }

  function close(refocus = false): void {
    if (!open) return;
    open = false;
    popup.hidden = true;
    button.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", onPointer, true);
    document.removeEventListener("keydown", onKey, true);
    popup.removeEventListener("focusout", onFocusOut);
    window.removeEventListener("resize", onResize);
    if (refocus) button.focus({ preventScroll: true });
  }
  function onPointer(e: Event): void {
    if (!isOutside(e.target, root)) return;
    if (takesFocusItself(e.target)) {
      close(false);
      return;
    }
    // The press lands on something that cannot take focus. The browser then clears the focus in
    // the mousedown that follows this event, so the button takes it back after that.
    close(true);
    setTimeout(() => {
      const a = document.activeElement;
      if (a === null || a === document.body || a === document.documentElement) button.focus({ preventScroll: true });
    }, 0);
  }
  function onKey(e: KeyboardEvent): void {
    if (!closesOnKey(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    close(true);
  }
  function onFocusOut(e: FocusEvent): void {
    // Tab out of the popup: it closes and the focus goes where Tab sent it.
    const to = e.relatedTarget;
    if (to !== null && isOutside(to, root)) close(false);
  }
  function onResize(): void {
    place();
  }
  function show(): void {
    if (open || !enabled) return;
    open = true;
    dock();
    popup.hidden = false;
    button.setAttribute("aria-expanded", "true");
    place();
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey, true);
    popup.addEventListener("focusout", onFocusOut);
    window.addEventListener("resize", onResize);
    // Focus stays on the button; Tab moves into the links.
  }

  button.addEventListener("click", () => (open ? close(true) : show()));

  function fill(): void {
    popup.replaceChildren();
    if (slug === null) return;
    for (const g of switcherGroups(deps.entries(), slug)) {
      const sec = document.createElement("section");
      sec.className = "map-switcher-group";
      const h = document.createElement("h2");
      h.className = "map-switcher-head";
      h.id = `${id}-${g.id}`;
      h.textContent = g.label;
      const ul = document.createElement("ul");
      ul.setAttribute("aria-labelledby", h.id);
      for (const l of g.links) {
        const li = document.createElement("li");
        const a = document.createElement("a");
        a.href = l.href;
        a.textContent = l.label;
        if (l.current) a.setAttribute("aria-current", "page");
        a.addEventListener("click", (e) => {
          if (deps.locked?.()) {
            e.preventDefault();
            return;
          }
          if (l.current) {
            // The same map. On its Map_Scene nothing changes; on the Results_Scene the address
            // changes and the flow goes back to the Map_Scene (no new opening, so no note).
            if (location.hash === l.href) {
              e.preventDefault();
              close(true);
            } else close(false);
            return;
          }
          noteSwitcherChoice(l.slug);
          close(false);
        });
        li.append(a);
        ul.append(li);
      }
      sec.append(h, ul);
      popup.append(sec);
    }
  }

  function render(): void {
    close(false);
    dock();
    if (enabled) {
      name.textContent = title;
      heading.replaceChildren(button);
    } else {
      heading.replaceChildren(document.createTextNode(plain ?? title));
    }
  }

  return {
    setMap(s, t) {
      slug = s;
      title = t;
      fill();
      render();
    },
    setEnabled(on, plainText) {
      if (on === enabled && plain === plainText) return;
      enabled = on;
      plain = plainText;
      render();
    },
    close: () => close(false),
  };
}
