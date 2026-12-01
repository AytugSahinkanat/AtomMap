// The Nav marks the current page and scrolls it into the pill at 375 px, in real headless Chromium
// like map-tabs.dom.test.ts. If Chromium cannot start, the tests are skipped with a message.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer | null = null;
let browser: Browser | null = null;
let page: Page | null = null;
let startError = "";

const HARNESS = `
import '/src/style.css';
import { createTopBar } from '/src/scenes/top-bar.ts';
window.__h = { createTopBar };
window.__ready = true;
`;

beforeAll(async () => {
  try {
    server = await createServer({ logLevel: "silent", server: { port: 5294, strictPort: false, hmr: false } });
    await server.listen();
    const base = server.resolvedUrls?.local[0];
    if (!base) throw new Error("no dev server url");
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 375, height: 667 } });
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

/** Builds a Top_Bar at the given hash (code area on, so the pill overflows at 375 px). */
async function mount(p: Page, hash: string) {
  return p.evaluate((h) => {
    localStorage.clear();
    location.hash = h;
    document.body.replaceChildren();
    const bar = (window as any).__h.createTopBar({ steps: null, isListed: () => true, codeArea: true });
    document.body.append(bar.el);
    const nav = document.querySelector(".main-nav") as HTMLElement;
    const brand = document.querySelector(".app-brand") as HTMLElement;
    return {
      current: [...nav.querySelectorAll('[aria-current="page"]')].map((a) => a.textContent),
      brand: brand.getAttribute("aria-current"),
      overflow: nav.scrollWidth - nav.clientWidth,
    };
  }, hash);
}

const pillState = (p: Page) =>
  p.evaluate(() => {
    const nav = document.querySelector(".main-nav") as HTMLElement;
    const a = nav.getBoundingClientRect();
    const b = (nav.querySelector('[aria-current="page"]') as HTMLElement).getBoundingClientRect();
    return { scrollLeft: nav.scrollLeft, inside: b.left >= a.left - 0.5 && b.right <= a.right + 0.5, pageX: window.scrollX };
  });

describe("Nav in the Top_Bar (real Chromium)", () => {
  it("marks the Wordmark and no Nav item on the Home_Page", async (ctx) => {
    const m = await mount(need(ctx), "#/");
    expect(m.brand).toBe("page");
    expect(m.current).toEqual([]);
  });

  it("marks one item: How it works, and Maps for a map Scene", async (ctx) => {
    const p = need(ctx);
    expect(await mount(p, "#/how")).toMatchObject({ current: ["How it works"], brand: null });
    expect(await mount(p, "#/map/hall/run")).toMatchObject({ current: ["Maps"], brand: null });
  });

  it("scrolls the last item whole into the pill at 375 px and the page stays", async (ctx) => {
    const p = need(ctx);
    await p.emulateMedia({ reducedMotion: "reduce" });
    const m = await mount(p, "#/results");
    expect(m.overflow).toBeGreaterThan(0);
    const s = await pillState(p);
    expect(s.inside).toBe(true);
    expect(s.scrollLeft).toBeGreaterThan(0);
    expect(s.pageX).toBe(0);
    await p.emulateMedia({ reducedMotion: "no-preference" });
  });
});
