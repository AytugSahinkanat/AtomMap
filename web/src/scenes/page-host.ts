// The Page_Host (pages spec, design "The Page_Host and its layout"): one `.page-layout` in the Stage that
// holds the Content_Pages, one at a time, in `.page-slot`. Pages are made once and kept; leaving a page
// calls its `hide()`, showing it calls `show()`. `showNow` mounts without animation; `request` plays the
// Page_Transition (Requirement 13) driven by the pure machine of page-transition.ts. The Side_Panel plugs in
// through `panel`.

import type { ContentPage } from "./content-page";
import type { PageId } from "./router";
import type { Stage } from "./stage";
import { PAGE_ENTER_MS, PAGE_LEAVE_MS, PAGE_RISE_PX, PT_START, step, type Effect, type Ev, type PT } from "./page-transition";
import { EASE_IN, EASE_OUT, prefersReducedMotion } from "./transitions";

/** If an animation never reports its end, the machine is told after this long (design, Error handling). */
export const GUARD_MS = 500;

/** What the Side_Panel gives the host (task 3.3). */
export interface PagePanel {
  el: HTMLElement;
  setPage(id: PageId, page: ContentPage): void;
  /** The page left the screen (a map Scene or the code area comes instead). */
  clear?(): void;
}

export interface PageHostDeps {
  stage: Pick<Stage, "announce">;
  pages: Record<PageId, ContentPage>;
  /** The announcement for a page, by id. */
  announce: Record<PageId, string>;
  panel?: PagePanel;
}

export interface PageHost {
  /** The `.page-layout` element: the one element a Scene change exits and enters. */
  el: HTMLElement;
  /** The page on screen, or null. */
  current(): PageId | null;
  /** The page object on screen, or null. */
  currentPage(): ContentPage | null;
  /**
   * Mount a page now. `announce` false when a `stage.swap` focuses and announces itself.
   * Content to content changes use the default.
   */
  showNow(id: PageId, announce?: boolean): void;
  /** Move to a Content_Page with the Page_Transition; the latest request wins. */
  request(id: PageId): void;
  /** Take the page off the screen (a map Scene or the code area comes instead). */
  clear(): void;
}

export function createPageHost(deps: PageHostDeps): PageHost {
  // Back and forward always open a page at its top (Requirement 8.2).
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";

  const el = document.createElement("div");
  el.className = "page-layout ground-col";
  const slot = document.createElement("div");
  slot.className = "page-slot";
  if (deps.panel) el.append(deps.panel.el);
  el.append(slot);

  let shown: PageId | null = null;
  let pt: PT = PT_START;
  let seq = 0; // numbers the running animation: events of a cancelled one are ignored
  let leaveAnim: Animation | null = null;
  let enterAnim: Animation | null = null;
  let guard = 0;

  function mount(id: PageId): ContentPage {
    const old = shown === null ? null : deps.pages[shown];
    old?.hide();
    const page = deps.pages[id];
    slot.replaceChildren(page.el);
    shown = id;
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    page.show();
    deps.panel?.setPage(id, page);
    return page;
  }

  function dispatch(ev: Ev): void {
    const r = step(pt, ev);
    pt = r.state;
    for (const e of r.effects) run(e);
  }

  function watch(anim: Animation, ev: Ev, ms: number): void {
    const mine = ++seq;
    const send = (): void => {
      if (mine !== seq) return;
      clearTimeout(guard);
      dispatch(ev);
    };
    anim.finished.then(send, () => {});
    clearTimeout(guard);
    guard = window.setTimeout(send, ms + GUARD_MS);
  }

  function dropLeave(): void {
    leaveAnim?.cancel();
    leaveAnim = null;
    if (shown !== null) deps.pages[shown].el.inert = false;
  }

  function run(e: Effect): void {
    switch (e.e) {
      case "startLeave": {
        const pe = deps.pages[shown!].el;
        pe.inert = true;
        leaveAnim = pe.animate([{ opacity: 1 }, { opacity: 0 }], { duration: PAGE_LEAVE_MS, easing: EASE_IN, fill: "forwards" });
        watch(leaveAnim, { t: "leaveDone" }, PAGE_LEAVE_MS);
        break;
      }
      case "cancelLeave":
        seq++;
        clearTimeout(guard);
        dropLeave();
        break;
      case "cancelEnter":
        seq++;
        clearTimeout(guard);
        enterAnim?.cancel();
        enterAnim = null;
        break;
      case "swap":
        seq++;
        clearTimeout(guard);
        dropLeave();
        focusAndAnnounce(mount(e.page), e.page);
        break;
      case "startEnter": {
        const pe = deps.pages[shown!].el;
        enterAnim = pe.animate(
          [
            { opacity: 0, transform: `translateY(${PAGE_RISE_PX}px)` },
            { opacity: 1, transform: "translateY(0)" },
          ],
          { duration: PAGE_ENTER_MS, easing: EASE_OUT, fill: "backwards" },
        );
        watch(enterAnim, { t: "enterDone" }, PAGE_ENTER_MS);
        break;
      }
    }
  }

  function focusAndAnnounce(page: ContentPage, id: PageId): void {
    const h = page.h1();
    if (h) {
      if (!h.hasAttribute("tabindex")) h.tabIndex = -1;
      h.focus({ preventScroll: true });
    }
    deps.stage.announce(deps.announce[id]);
  }

  /** Stop any Page_Transition at once (a Scene change or a plain mount takes over). */
  function abort(): void {
    seq++;
    clearTimeout(guard);
    dropLeave();
    enterAnim?.cancel();
    enterAnim = null;
  }

  return {
    el,
    request(id) {
      dispatch({ t: "request", page: id, reduced: prefersReducedMotion() });
    },
    current: () => shown,
    currentPage: () => (shown === null ? null : deps.pages[shown]),
    showNow(id, announce = true) {
      abort();
      const page = mount(id);
      pt = { phase: "idle", shown: id, target: id };
      if (announce) focusAndAnnounce(page, id);
    },
    clear() {
      abort();
      pt = PT_START;
      if (shown === null) return;
      deps.pages[shown].hide();
      slot.replaceChildren();
      shown = null;
      deps.panel?.clear?.();
    },
  };
}
