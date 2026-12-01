// The Side_Panel and the On_This_Page (pages spec, Requirements 10 to 12; design "Side panel and
// On_This_Page (DOM)" and "Active section rule"). The aside lists the site's pages with the current one
// marked and, under it, the Page_Sections. The `details` holds the same sections for narrow screens and is
// put under the Page_Heading. Anchor sections follow the scroll (IntersectionObserver, then a recompute from
// the real positions); tab sections follow the selected tab of the page. A section link keeps the address.

import { CODE_AREA } from "../settings";
import { browserHome, loadHome, type HomeStore } from "../home/store";
import type { ContentPage } from "./content-page";
import type { PagePanel } from "./page-host";
import { ON_THIS_PAGE, PAGES, PANEL_NAV_LABEL, pageList, pickActiveSection, type Section } from "./page-model";
import type { PageId } from "./router";
import { prefersReducedMotion } from "./transitions";

/** How long a clicked section stays active before the scroll decides again (Requirement 12.4). */
export const PIN_MS = 600;
/** The line of the Active_Section rule, as a share of the viewport height. */
export const ACTIVE_LINE = 0.3;

export interface SidePanelDeps {
  isListed: (slug: string) => boolean;
  codeArea?: boolean;
  home?: () => Pick<HomeStore, "lastMap">;
}

export interface SidePanel extends PagePanel {
  /** The `details` for narrow screens of the page now shown, or null. */
  details(): HTMLDetailsElement | null;
  /** The id of the Active_Section now, or null. */
  active(): string | null;
}

function hrefOf(id: PageId): string {
  return PAGES.find((p) => p.id === id)!.href;
}

export function createSidePanel(deps: SidePanelDeps): SidePanel {
  const codeArea = deps.codeArea ?? CODE_AREA;
  const home = deps.home ?? ((): Pick<HomeStore, "lastMap"> => loadHome(browserHome()));

  const el = document.createElement("aside");
  el.className = "side-panel surface";
  const nav = document.createElement("nav");
  nav.setAttribute("aria-label", PANEL_NAV_LABEL);
  const marker = document.createElement("span");
  marker.className = "page-marker";
  marker.setAttribute("aria-hidden", "true");
  let pagesUl = document.createElement("ul");
  nav.append(marker, pagesUl);
  el.append(nav);

  let current: { id: PageId; page: ContentPage } | null = null;
  let sections: Section[] = [];
  let activeId: string | null = null;
  let detailsEl: HTMLDetailsElement | null = null;
  const hooked = new WeakSet<ContentPage>();

  // --- the Active_Section ---------------------------------------------------------------------------
  let pinnedId: string | null = null;
  let pinnedUntil = 0;
  let pinTimer = 0;
  let stopWatch: () => void = () => {};

  function paintActive(): void {
    for (const a of document.querySelectorAll<HTMLElement>(".side-panel [data-section], .on-this-page [data-section]")) {
      if (a.dataset.section === activeId) a.setAttribute("aria-current", "location");
      else a.removeAttribute("aria-current");
    }
  }
  function setActive(id: string | null): void {
    if (id === activeId) return;
    activeId = id;
    paintActive();
  }

  function selectedTabSection(page: ContentPage, list: readonly Section[]): string | null {
    const sel = page.el.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    if (!sel) return list.length > 0 ? list[0].id : null;
    const hit = list.find((s) => sel.id.endsWith(`-tab-${s.id}`));
    return hit ? hit.id : list.length > 0 ? list[0].id : null;
  }

  function startWatch(page: ContentPage, list: readonly Section[]): void {
    stopWatch();
    const els = list.map((s) => (s.kind === "anchor" ? document.getElementById(s.target) : null));
    if (els.some((e) => e === null) || list.length === 0) {
      setActive(list.length > 0 ? list[0].id : null);
      return;
    }
    const sentinel = document.createElement("div");
    sentinel.className = "page-end";
    sentinel.setAttribute("aria-hidden", "true");
    page.el.append(sentinel);

    const recompute = (): void => {
      if (performance.now() < pinnedUntil && pinnedId !== null) return;
      const tops = list.map((s, i) => ({ id: s.id, top: els[i]!.getBoundingClientRect().top }));
      const scrollable = document.documentElement.scrollHeight > window.innerHeight + 1;
      const atBottom = scrollable && sentinel.getBoundingClientRect().top <= window.innerHeight + 0.5;
      setActive(pickActiveSection(tops, ACTIVE_LINE * window.innerHeight, atBottom));
    };
    const observers: IntersectionObserver[] = [];
    if (typeof IntersectionObserver !== "undefined") {
      const band = new IntersectionObserver(recompute, { rootMargin: "-30% 0px -69% 0px", threshold: [0, 1] });
      for (const e of els) band.observe(e!);
      const end = new IntersectionObserver(recompute);
      end.observe(sentinel);
      observers.push(band, end);
    }
    window.addEventListener("resize", recompute);
    recompute();
    if (typeof IntersectionObserver === "undefined") setActive(list[0].id);
    stopWatch = () => {
      for (const o of observers) o.disconnect();
      window.removeEventListener("resize", recompute);
      clearTimeout(pinTimer);
      sentinel.remove();
      stopWatch = () => {};
    };
    // Called after a pin ends, so the scroll position decides again.
    pinRecompute = recompute;
  }
  let pinRecompute: () => void = () => {};

  // --- clicks ---------------------------------------------------------------------------------------
  function choose(s: Section): void {
    const page = current?.page;
    if (!page) return;
    if (s.kind === "tab") {
      page.goTo(s);
    } else {
      const target = document.getElementById(s.target);
      const heading = target?.querySelector<HTMLElement>("h2") ?? target;
      if (heading) {
        heading.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
        if (!heading.hasAttribute("tabindex")) heading.tabIndex = -1;
        heading.focus({ preventScroll: true });
      }
      pinnedId = s.id;
      pinnedUntil = performance.now() + PIN_MS;
      clearTimeout(pinTimer);
      pinTimer = window.setTimeout(() => {
        pinnedId = null;
        pinRecompute();
      }, PIN_MS + 20);
    }
    setActive(s.id);
    if (detailsEl) detailsEl.open = false;
  }

  function sectionList(id: PageId, list: readonly Section[], cls: string): HTMLUListElement {
    const ul = document.createElement("ul");
    ul.className = cls;
    for (const s of list) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = hrefOf(id);
      a.textContent = s.label;
      a.dataset.section = s.id;
      if (s.id === activeId) a.setAttribute("aria-current", "location");
      a.addEventListener("click", (e) => {
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        choose(s);
      });
      li.append(a);
      ul.append(li);
    }
    return ul;
  }

  // --- building -------------------------------------------------------------------------------------
  let placed = false;
  function placeMarker(): void {
    const a = pagesUl.querySelector<HTMLElement>('a[aria-current="page"]');
    if (!a) {
      marker.style.opacity = "0";
      return;
    }
    marker.style.opacity = "1";
    if (!placed) marker.style.transition = "none";
    marker.style.height = `${a.offsetHeight}px`;
    marker.style.transform = `translateY(${a.offsetTop}px)`;
    if (!placed) {
      void marker.offsetWidth;
      marker.style.transition = "";
      placed = a.offsetHeight > 0;
    }
  }

  function rebuild(): void {
    if (!current) return;
    const { id, page } = current;
    sections = page.sections();
    const anchor = sections.length > 0 && sections[0].kind === "anchor";
    activeId = anchor ? activeId && sections.some((s) => s.id === activeId) ? activeId : null : selectedTabSection(page, sections);

    const ul = document.createElement("ul");
    ul.className = "panel-pages";
    for (const link of pageList(id, home(), deps.isListed, codeArea)) {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = link.href;
      a.textContent = link.label;
      if (link.current) a.setAttribute("aria-current", "page");
      li.append(a);
      if (link.current && sections.length > 0) {
        const sub = document.createElement("p");
        sub.className = "panel-sub";
        sub.textContent = ON_THIS_PAGE;
        const group = document.createElement("div");
        group.setAttribute("role", "group");
        group.setAttribute("aria-label", ON_THIS_PAGE);
        group.append(sub, sectionList(id, sections, "panel-sections"));
        li.append(group);
      }
      ul.append(li);
    }
    pagesUl.replaceWith(ul);
    pagesUl = ul;

    detailsEl?.remove();
    detailsEl = null;
    const h1 = page.h1();
    if (sections.length > 0 && h1) {
      const d = document.createElement("details");
      d.className = "on-this-page surface";
      const sum = document.createElement("summary");
      sum.textContent = ON_THIS_PAGE;
      const n = document.createElement("nav");
      n.setAttribute("aria-label", ON_THIS_PAGE);
      n.append(sectionList(id, sections, "panel-sections"));
      d.append(sum, n);
      h1.after(d);
      detailsEl = d;
    }

    if (anchor) startWatch(page, sections);
    else stopWatch();
    paintActive();
    placeMarker();
  }

  window.addEventListener("resize", placeMarker);
  void document.fonts?.ready.then(placeMarker);

  return {
    el,
    details: () => detailsEl,
    active: () => activeId,
    setPage(id, page) {
      stopWatch();
      pinnedId = null;
      pinnedUntil = 0;
      current = { id, page };
      if (!hooked.has(page)) {
        hooked.add(page);
        page.onActive((sid) => {
          if (current?.page === page) setActive(sid);
        });
        page.onSections(() => {
          if (current?.page === page) rebuild();
        });
      }
      rebuild();
    },
    clear() {
      stopWatch();
      current = null;
      detailsEl?.remove();
      detailsEl = null;
    },
  };
}
