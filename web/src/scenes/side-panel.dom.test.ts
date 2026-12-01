// The Side_Panel and the On_This_Page (pages spec task 3.3), in real headless Chromium like
// pages.dom.test.ts: the real IntersectionObserver is driven by real scrolling. If Chromium cannot
// start, the tests are skipped with a message.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer | null = null;
let browser: Browser | null = null;
let page: Page | null = null;
let startError = "";

const HARNESS = `
import '/src/style.css';
import { createSidePanel } from '/src/scenes/side-panel.ts';
import { createPageHost } from '/src/scenes/page-host.ts';
import { createHowPage } from '/src/scenes/how-page.ts';
window.__h = { createSidePanel, createPageHost, createHowPage };
window.__ready = true;
`;

beforeAll(async () => {
  try {
    server = await createServer({ logLevel: "silent", server: { port: 5296, strictPort: false, hmr: false } });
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

/** A fake anchor page: three tall sections with h2 headings, like the Measured_Page. */
const FAKE = `
window.__fake = () => {
  const el = document.createElement('main');
  const h1 = document.createElement('h1'); h1.tabIndex = -1; h1.textContent = 'What we measured';
  el.append(h1);
  for (const [id, label] of [['measured-summary', 'Summary'], ['measured-protocol', 'Protocol'], ['measured-first', 'First 30 runs']]) {
    const s = document.createElement('section'); s.id = id; s.style.height = '1000px';
    const h = document.createElement('h2'); h.tabIndex = -1; h.textContent = label; s.append(h); el.append(s);
  }
  return {
    id: 'measured', el, h1: () => h1,
    sections: () => [
      { kind: 'anchor', id: 'measured-summary', label: 'Summary', target: 'measured-summary' },
      { kind: 'anchor', id: 'measured-protocol', label: 'Protocol', target: 'measured-protocol' },
      { kind: 'anchor', id: 'measured-first', label: 'First 30 runs', target: 'measured-first' },
    ],
    onSections() {}, onActive() {}, goTo() {}, show() {}, hide() {}, enterParts: () => [],
  };
};
`;

const wait = (p: Page, ms: number) => p.waitForTimeout(ms);

describe("Side_Panel and On_This_Page (real Chromium)", () => {
  it("shows only the sections (no page list), 210 px wide, and the details after the h1", async (ctx) => {
    const p = need(ctx);
    await p.evaluate(FAKE);
    const r = await p.evaluate(() => {
      localStorage.clear();
      location.hash = "#/results";
      document.body.replaceChildren();
      const h = (window as any).__h;
      const pg = (window as any).__fake();
      const panel = h.createSidePanel({ isListed: () => true, codeArea: true });
      const host = h.createPageHost({
        stage: { announce() {} },
        pages: { home: pg, how: pg, maps: pg, measured: pg },
        announce: { home: "", how: "", maps: "", measured: "" },
        panel,
      });
      document.body.append(host.el);
      host.showNow("measured");
      const aside = host.el.querySelector("aside.side-panel") as HTMLElement;
      const pageLinks = [...aside.querySelectorAll("ul.panel-pages a, a[aria-current=page]")].map((a) => [a.textContent, a.getAttribute("aria-current")]);
      const hiddenWithoutSections = (() => { const empty = { ...pg, sections: () => [] }; panel.setPage("home", empty); const hid = aside.hidden; panel.setPage("measured", pg); return hid; })();
      const sectionLinks = [...aside.querySelectorAll("ul.panel-sections a")].map((a) => [a.textContent, (a as HTMLAnchorElement).getAttribute("href")]);
      const d = pg.el.querySelector("details.on-this-page") as HTMLDetailsElement;
      return {
        navName: aside.querySelector("nav")!.getAttribute("aria-label"),
        pageLinks,
        hiddenWithoutSections,
        panelShown: !aside.hidden,
        sectionLinks,
        sub: aside.querySelector(".panel-sub")?.textContent,
        detailsAfterH1: pg.el.querySelector("h1")!.nextElementSibling === d,
        detailsOpen: d.open,
        detailsSummary: d.querySelector("summary")!.textContent,
        detailsNav: d.querySelector("nav")!.getAttribute("aria-label"),
        detailsLinks: d.querySelectorAll("a").length,
        asideDisplay: getComputedStyle(aside).display,
        detailsDisplay: getComputedStyle(d).display,
        width: aside.getBoundingClientRect().width,
      };
    });
    expect(r.navName).toBe("On this page");
    // The page list left the panel (look spec, Requirement 7): the Top_Bar has it.
    expect(r.pageLinks).toEqual([]);
    expect(r.hiddenWithoutSections).toBe(true);
    expect(r.panelShown).toBe(true);
    expect(r.sectionLinks).toEqual([["Summary", "#/results"], ["Protocol", "#/results"], ["First 30 runs", "#/results"]]);
    expect(r.sub).toBe("On this page");
    expect(r.detailsAfterH1).toBe(true);
    expect(r.detailsOpen).toBe(false);
    expect(r.detailsSummary).toBe("On this page");
    expect(r.detailsNav).toBe("On this page");
    expect(r.detailsLinks).toBe(3);
    expect(r.asideDisplay).toBe("block");
    expect(r.detailsDisplay).toBe("none");
    expect(r.width).toBe(210);
  });

  it("follows the scroll with the real observer, and a click scrolls, focuses and keeps the address", async (ctx) => {
    const p = need(ctx);
    const activeId = () => p.evaluate(() => document.querySelector('.side-panel [aria-current="location"]')?.getAttribute("data-section") ?? null);
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await wait(p, 150);
    expect(await activeId()).toBe("measured-summary");
    await p.evaluate(() => window.scrollTo({ top: 1500, behavior: "instant" }));
    await wait(p, 200);
    expect(await activeId()).toBe("measured-protocol");
    await p.evaluate(() => window.scrollTo({ top: 99999, behavior: "instant" }));
    await wait(p, 200);
    expect(await activeId()).toBe("measured-first");
    await p.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await wait(p, 200);
    expect(await activeId()).toBe("measured-summary");

    const hashBefore = await p.evaluate(() => location.hash);
    await p.evaluate(() => {
      const d = document.querySelector("details.on-this-page") as HTMLDetailsElement;
      d.open = true;
      (d.querySelector('a[data-section="measured-protocol"]') as HTMLElement).click();
    });
    const after = await p.evaluate(() => ({
      hash: location.hash,
      focused: document.activeElement?.textContent,
      open: (document.querySelector("details.on-this-page") as HTMLDetailsElement).open,
      active: document.querySelector('.side-panel [aria-current="location"]')?.getAttribute("data-section"),
    }));
    expect(after.hash).toBe(hashBefore);
    expect(after.focused).toBe("Protocol");
    expect(after.open).toBe(false);
    expect(after.active).toBe("measured-protocol");
    await wait(p, 1200);
    expect(await activeId()).not.toBeNull();
  });

  it("tab sections follow the selected step and a click selects the step and focuses its tab", async (ctx) => {
    const p = need(ctx);
    const r = await p.evaluate(() => {
      document.body.replaceChildren();
      window.scrollTo({ top: 0, behavior: "instant" });
      const h = (window as any).__h;
      const how = h.createHowPage();
      const panel = h.createSidePanel({ isListed: () => true, codeArea: true });
      const host = h.createPageHost({
        stage: { announce() {} },
        pages: { home: how, how, maps: how, measured: how },
        announce: { home: "", how: "", maps: "", measured: "" },
        panel,
      });
      document.body.append(host.el);
      host.showNow("how");
      const cur = () => document.querySelector('.side-panel [aria-current="location"]')?.textContent;
      const first = cur();
      (document.getElementById("how-tab-3") as HTMLElement).click();
      const afterTab = cur();
      (document.querySelector('.side-panel a[data-section="2"]') as HTMLElement).click();
      return {
        first,
        afterTab,
        afterLink: cur(),
        hash: location.hash,
        focused: document.activeElement?.id,
        count: document.querySelectorAll(".side-panel ul.panel-sections a").length,
      };
    });
    expect(r.first).toContain("Read the map");
    expect(r.afterTab).toMatch(/^03/);
    expect(r.afterLink).toMatch(/^02/);
    expect(r.focused).toBe("how-tab-2");
    expect(r.count).toBe(4);
  });
});
