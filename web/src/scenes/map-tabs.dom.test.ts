// The Map_Group tabs scroll the selected tab into the pill at 320 px (at 375 px the shorter label "Spacing rules" fits without scrolling), in real headless Chromium like
// map-switcher.dom.test.ts. If Chromium cannot start, the tests are skipped with a message.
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
window.__h = { createChooseScene };
window.__ready = true;
`;

beforeAll(async () => {
  try {
    server = await createServer({ logLevel: "silent", server: { port: 5293, strictPort: false, hmr: false } });
    await server.listen();
    const base = server.resolvedUrls?.local[0];
    if (!base) throw new Error("no dev server url");
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 320, height: 667 } });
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

/** Mounts a Choose_Scene; `stored` is the Home_Store tab set before it is built. */
async function mount(p: Page, stored: string | null): Promise<void> {
  await p.evaluate((tab) => {
    localStorage.clear();
    if (tab) localStorage.setItem("atommap.home.v1", JSON.stringify({ v: 1, ran: [], experiments: [], lastMap: null, tab }));
    document.body.replaceChildren();
    const scene = (window as any).__h.createChooseScene({ onOpen() {} });
    document.body.append(scene.el);
  }, stored);
}

/** The pill and the "Your own" tab, measured from the page. */
const measure = (p: Page) =>
  p.evaluate(() => {
    const pill = document.querySelector(".map-tabs") as HTMLElement;
    const tab = document.getElementById("maps-tab-own") as HTMLElement;
    const a = pill.getBoundingClientRect();
    const b = tab.getBoundingClientRect();
    return {
      scrollLeft: pill.scrollLeft,
      overflow: pill.scrollWidth - pill.clientWidth,
      inside: b.left >= a.left - 0.5 && b.right <= a.right + 0.5,
      selected: tab.getAttribute("aria-selected"),
      pageX: window.scrollX,
      pageY: document.scrollingElement!.scrollTop,
    };
  });

describe("Map_Group tabs at 320 px (real Chromium)", () => {
  it("ArrowRight twice scrolls the pill so Your own is whole, and the page stays", async (ctx) => {
    const p = need(ctx);
    await p.emulateMedia({ reducedMotion: "no-preference" });
    await mount(p, null);
    // Focus without scrolling and keep the page at a fixed place, so a changed height cannot move it.
    await p.evaluate(() => {
      document.getElementById("maps-tab-places")!.focus({ preventScroll: true });
      window.scrollTo(0, 120);
    });
    const before = await measure(p);
    expect(before.overflow).toBeGreaterThan(0);
    await p.keyboard.press("ArrowRight");
    await p.keyboard.press("ArrowRight");
    await p.waitForFunction(() => {
      const pill = document.querySelector(".map-tabs") as HTMLElement;
      const r = (document.getElementById("maps-tab-own") as HTMLElement).getBoundingClientRect();
      return r.right <= pill.getBoundingClientRect().right + 0.5;
    }, undefined, { timeout: 5000 });
    const after = await measure(p);
    expect(after.selected).toBe("true");
    expect(after.inside).toBe(true);
    expect(after.scrollLeft).toBeGreaterThan(0);
    expect(after.pageX).toBe(before.pageX);
    expect(after.pageY).toBe(before.pageY);
  });

  it("opening with the stored tab own shows it whole inside the pill", async (ctx) => {
    const p = need(ctx);
    await mount(p, "own");
    await p.waitForFunction(() => {
      const pill = document.querySelector(".map-tabs") as HTMLElement;
      const r = (document.getElementById("maps-tab-own") as HTMLElement).getBoundingClientRect();
      return r.right <= pill.getBoundingClientRect().right + 0.5;
    }, undefined, { timeout: 5000 });
    const m = await measure(p);
    expect(m.selected).toBe("true");
    expect(m.inside).toBe(true);
    expect(m.scrollLeft).toBeGreaterThan(0);
  });

  it("with reduced motion the scroll is instant", async (ctx) => {
    const p = need(ctx);
    await p.emulateMedia({ reducedMotion: "reduce" });
    await mount(p, null);
    await p.locator("#maps-tab-places").focus({});
    const m = await p.evaluate(() => {
      const pill = document.querySelector(".map-tabs") as HTMLElement;
      const tab = (id: string) => document.getElementById(id) as HTMLElement;
      tab("maps-tab-places").dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }));
      // No wait: an instant scroll has already happened in the same task.
      const a = pill.getBoundingClientRect();
      const b = tab("maps-tab-own").getBoundingClientRect();
      return { scrollLeft: pill.scrollLeft, inside: b.left >= a.left - 0.5 && b.right <= a.right + 0.5 };
    });
    expect(m.scrollLeft).toBeGreaterThan(0);
    expect(m.inside).toBe(true);
    await p.emulateMedia({ reducedMotion: "no-preference" });
  });
});
