// The Page_Transition in the Page_Host (pages spec task 4.2), in real headless Chromium like
// side-panel.dom.test.ts, with small fake pages. If Chromium cannot start, the tests are skipped.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer | null = null;
let browser: Browser | null = null;
let page: Page | null = null;
let startError = "";

const HARNESS = `
import '/src/style.css';
import { createPageHost } from '/src/scenes/page-host.ts';
window.__h = { createPageHost };
window.__ready = true;
`;

beforeAll(async () => {
  try {
    server = await createServer({ logLevel: "silent", server: { port: 5297, strictPort: false, hmr: false } });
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

/** Four fake pages, a host, and a log of every Element.animate call. */
const SETUP = `
window.__setup = () => {
  document.body.replaceChildren();
  window.__calls = [];
  if (!window.__realAnimate) window.__realAnimate = Element.prototype.animate;
  Element.prototype.animate = function (kf, opts) { window.__calls.push(opts.duration); return window.__realAnimate.call(this, kf, opts); };
  const mk = (id) => {
    const el = document.createElement('main'); el.id = 'page-' + id;
    const h1 = document.createElement('h1'); h1.tabIndex = -1; h1.textContent = id; el.append(h1);
    return { id, el, h1: () => h1, sections: () => [], onSections() {}, onActive() {}, goTo() {}, show() {}, hide() {}, enterParts: () => [] };
  };
  const pages = { home: mk('home'), how: mk('how'), maps: mk('maps'), measured: mk('measured') };
  const host = window.__h.createPageHost({
    stage: { announce() {} }, pages,
    announce: { home: 'Home', how: 'How', maps: 'Maps', measured: 'Measured' },
  });
  document.body.append(host.el);
  host.showNow('home');
  window.__host = host;
  return true;
};
window.__state = () => ({
  roots: document.querySelectorAll('.page-slot > *').length,
  shown: window.__host.current(),
  focus: document.activeElement && document.activeElement.tagName + ':' + document.activeElement.textContent,
  inert: [...document.querySelectorAll('.page-slot > *')].some((e) => e.inert),
  calls: window.__calls.slice(),
});
`;
const sleep = (p: Page, ms: number) => p.waitForTimeout(ms);

describe("Page_Transition in the Page_Host (real Chromium)", () => {
  it("plays a 100 ms leave then a 180 ms enter, ending on the new page with its h1 focused", async (ctx) => {
    const p = need(ctx);
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await p.evaluate(SETUP);
    await p.evaluate("window.__setup()");
    await p.evaluate("window.__host.request('how')");
    const mid = await p.evaluate("window.__state()") as { roots: number; shown: string; inert: boolean };
    expect(mid.roots).toBe(1);
    expect(mid.shown).toBe("home");
    expect(mid.inert).toBe(true);
    await sleep(p, 500);
    const end = await p.evaluate("window.__state()") as { roots: number; shown: string; focus: string; inert: boolean; calls: number[] };
    expect(end).toMatchObject({ roots: 1, shown: "how", focus: "H1:how", inert: false });
    expect(end.calls).toEqual([100, 180]);
  });

  it("a fast second request ends on the last page, one page at a time, focus in its h1", async (ctx) => {
    const p = need(ctx);
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await p.evaluate("window.__setup()");
    const roots = await p.evaluate(async () => {
      const w = window as any;
      const seen: number[] = [];
      const watch = setInterval(() => seen.push(document.querySelectorAll(".page-slot > *").length), 5);
      w.__host.request("how");
      await new Promise((r) => setTimeout(r, 40));
      w.__host.request("maps");
      await new Promise((r) => setTimeout(r, 600));
      clearInterval(watch);
      return seen;
    });
    expect(Math.max(...(roots as number[]))).toBe(1);
    const end = await p.evaluate("window.__state()") as { roots: number; shown: string; focus: string; inert: boolean };
    expect(end).toMatchObject({ roots: 1, shown: "maps", focus: "H1:maps", inert: false });
  });

  it("a request back to the page being left cancels the leave", async (ctx) => {
    const p = need(ctx);
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await p.evaluate("window.__setup()");
    await p.evaluate("window.__host.request('how')");
    await sleep(p, 30);
    await p.evaluate("window.__host.request('home')");
    await sleep(p, 400);
    const end = await p.evaluate("window.__state()") as { shown: string; inert: boolean };
    expect(end).toMatchObject({ shown: "home", inert: false });
    const op = await p.evaluate("getComputedStyle(document.querySelector('#page-home')).opacity");
    expect(op).toBe("1");
  });

  it("with reduced motion no animate call is made and the page changes at once", async (ctx) => {
    const p = need(ctx);
    await p.emulateMedia({ reducedMotion: "reduce" });
    await p.evaluate("window.__setup()");
    await p.evaluate("window.__host.request('how')");
    const end = await p.evaluate("window.__state()") as { shown: string; focus: string; calls: number[] };
    expect(end.shown).toBe("how");
    expect(end.focus).toBe("H1:how");
    expect(end.calls).toEqual([]);
    await p.emulateMedia({ reducedMotion: "no-preference" });
  });
});
