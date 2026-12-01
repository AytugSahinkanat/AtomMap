// The How_Page and the Maps_Page (pages spec task 2.3), in real headless Chromium like
// map-tabs.dom.test.ts. If Chromium cannot start, the tests are skipped with a message.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer | null = null;
let browser: Browser | null = null;
let page: Page | null = null;
let startError = "";

const HARNESS = `
import '/src/style.css';
import { createChooseScene } from '/src/scenes/choose.ts';
import { createHowPage } from '/src/scenes/how-page.ts';
import { createPageHost } from '/src/scenes/page-host.ts';
import { createMeasuredPage } from '/src/screens/results.ts';
window.__h = { createChooseScene, createHowPage, createPageHost, createMeasuredPage };
window.__ready = true;
`;

beforeAll(async () => {
  try {
    server = await createServer({ logLevel: "silent", server: { port: 5294, strictPort: false, hmr: false } });
    await server.listen();
    const base = server.resolvedUrls?.local[0];
    if (!base) throw new Error("no dev server url");
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    await page.route(`${base}harness.html`, (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><html><head><meta name='viewport' content='width=device-width'></head><body></body></html>" }));
    await page.goto(`${base}harness.html`);
    await page.addScriptTag({ type: "module", content: HARNESS });
    await page.waitForFunction("window.__ready === true", undefined, { timeout: 30000 });
  } catch (e) {
    startError = String(e);
    page = null;
  }
}, 90000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

type Ctx = { skip: (note?: string) => never };
function need(ctx: Ctx): Page {
  if (page === null) ctx.skip(`browser not available: ${startError}`);
  return page!;
}

describe("How_Page (real Chromium)", () => {
  it("has one h1, the eyebrow and the four tabs, and reports the selected step", async (ctx) => {
    const p = need(ctx);
    const r = await p.evaluate(() => {
      localStorage.clear();
      document.body.replaceChildren();
      const pg = (window as any).__h.createHowPage();
      document.body.append(pg.el);
      const seen: string[] = [];
      pg.onActive((id: string) => seen.push(id));
      (document.getElementById("how-tab-3") as HTMLElement).click();
      pg.goTo({ kind: "tab", id: "2", label: "02" });
      return {
        h1s: [...pg.el.querySelectorAll("h1")].map((h: Element) => h.textContent),
        h1Tab: pg.h1().tabIndex,
        eyebrow: pg.el.querySelector(".how-eyebrow")?.textContent,
        tabs: pg.el.querySelectorAll('[role="tab"]').length,
        hiddenH2: pg.el.querySelectorAll("h2").length,
        seen,
        selected: document.getElementById("how-tab-2")?.getAttribute("aria-selected"),
        focused: document.activeElement?.id,
        sections: pg.sections().map((s: { id: string }) => s.id),
      };
    });
    expect(r.h1s).toEqual(["Four steps on a real map"]);
    expect(r.h1Tab).toBe(-1);
    expect(r.eyebrow).toBe("HOW IT WORKS");
    expect(r.tabs).toBe(4);
    expect(r.hiddenH2).toBe(0);
    expect(r.seen).toEqual(["3", "2"]);
    expect(r.selected).toBe("true");
    expect(r.focused).toBe("how-tab-2");
    expect(r.sections).toEqual(["1", "2", "3", "4"]);
  });
});

describe("Maps_Page (real Chromium)", () => {
  it("has one h1 and no hero, Path_Strip or How_It_Works, and reports the selected group", async (ctx) => {
    const p = need(ctx);
    const r = await p.evaluate(() => {
      localStorage.clear();
      document.body.replaceChildren();
      const pg = (window as any).__h.createChooseScene({ onOpen() {} });
      document.body.append(pg.el);
      const seen: string[] = [];
      pg.onActive((id: string) => seen.push(id));
      const sections = pg.sections();
      pg.goTo(sections[sections.length - 1]);
      return {
        h1s: [...pg.el.querySelectorAll("h1")].map((h: Element) => h.textContent),
        eyebrow: pg.el.querySelector(".choose-eyebrow")?.textContent,
        extras: pg.el.querySelectorAll(".hero, .path-strip, .how").length,
        seen,
        last: sections[sections.length - 1].id,
        focused: document.activeElement?.id,
        cards: pg.el.querySelectorAll(".map-card").length,
      };
    });
    expect(r.h1s).toEqual(["Choose a map"]);
    expect(r.eyebrow).toBe("MAPS");
    expect(r.extras).toBe(0);
    expect(r.seen).toEqual([r.last]);
    expect(r.focused).toBe(`maps-tab-${r.last}`);
    expect(r.cards).toBeGreaterThan(0);
  });
});

describe("Page_Host (real Chromium)", () => {
  it("keeps one page in the slot, focuses its h1, calls show and hide, and clears", async (ctx) => {
    const p = need(ctx);
    const r = await p.evaluate(async () => {
      localStorage.clear();
      document.body.replaceChildren();
      const h = (window as any).__h;
      const log: string[] = [];
      const fake = (id: string, title: string) => {
        const el = document.createElement("main");
        const h1 = document.createElement("h1");
        h1.textContent = title;
        el.append(h1);
        return { id, el, h1: () => h1, sections: () => [], onSections() {}, onActive() {}, goTo() {}, show: () => log.push(id + ":show"), hide: () => log.push(id + ":hide"), enterParts: () => [] };
      };
      const said: string[] = [];
      const host = h.createPageHost({
        stage: { announce: (t: string) => said.push(t) },
        pages: { home: fake("home", "A"), how: fake("how", "B"), maps: fake("maps", "C"), measured: fake("measured", "D") },
        announce: { home: "Home", how: "How", maps: "Maps", measured: "Measured" },
      });
      document.body.append(host.el);
      host.showNow("home");
      const first = document.activeElement?.textContent;
      host.showNow("how");
      const second = document.activeElement?.textContent;
      host.showNow("maps", false);
      const slotKids = host.el.querySelector(".page-slot").children.length;
      const cur = host.current();
      host.clear();
      return { log, said, first, second, slotKids, cur, after: host.current(), empty: host.el.querySelector(".page-slot").children.length, restoration: history.scrollRestoration };
    });
    expect(r.log).toEqual(["home:show", "home:hide", "how:show", "how:hide", "maps:show", "maps:hide"]);
    expect(r.said).toEqual(["Home", "How"]);
    expect([r.first, r.second]).toEqual(["A", "B"]);
    expect(r.slotKids).toBe(1);
    expect(r.cur).toBe("maps");
    expect(r.after).toBeNull();
    expect(r.empty).toBe(0);
    expect(r.restoration).toBe("manual");
  });

  it("the Measured_Page is one main with one h1, no sections until loaded, then the section ids", async (ctx) => {
    const p = need(ctx);
    const r = await p.evaluate(async () => {
      const page = (window as any).__h.createMeasuredPage(async () => ({ ok: false, reason: "no file" }));
      document.body.replaceChildren(page.el);
      const before = { h1s: page.el.querySelectorAll("h1").length, sections: page.sections().length, loading: !!page.el.querySelector(".results-loading") };
      await page.ready;
      return { before, h1s: page.el.querySelectorAll("h1").length, mains: page.el.querySelectorAll("main").length, error: !!page.el.querySelector(".results-error"), sections: page.sections().length, tab: page.h1().tabIndex };
    });
    expect(r.before).toEqual({ h1s: 1, sections: 0, loading: true });
    expect(r.h1s).toBe(1);
    expect(r.mains).toBe(0);
    expect(r.error).toBe(true);
    expect(r.sections).toBe(0);
    expect(r.tab).toBe(-1);
  });
});