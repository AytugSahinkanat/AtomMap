// The Home_Page (pages spec task 2.2; Requirements 5.1 to 5.5, 8.1, 14.4, 14.5), in real headless
// Chromium like map-tabs.dom.test.ts (the project has no jsdom). Skipped with a message if Chromium cannot start.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer | null = null;
let browser: Browser | null = null;
let page: Page | null = null;
let startError = "";

const HARNESS = `
import '/src/style.css';
import { createHomePage } from '/src/scenes/home-page.ts';
window.__h = { createHomePage };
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

async function mount(p: Page): Promise<void> {
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.evaluate(() => {
    localStorage.clear();
    document.body.replaceChildren();
    const home = (window as any).__h.createHomePage({ codeArea: false });
    (window as any).__home = home;
    document.body.append(home.el);
    home.show();
  });
}

const caption = (p: Page) => p.evaluate(() => document.querySelector(".ring-caption")?.textContent ?? "");
const button = (p: Page) => p.evaluate(() => document.querySelector(".hero-pause")?.textContent ?? "");

describe("Home_Page (real Chromium)", () => {
  it("holds the hero and the Path_Strip, one h1, and links to #/maps and #/how", async (ctx) => {
    const p = need(ctx);
    await mount(p);
    const r = await p.evaluate(() => {
      const el = (window as any).__home.el as HTMLElement;
      const hrefs = (text: string) => [...el.querySelectorAll("a")].filter((a) => a.textContent === text).map((a) => a.getAttribute("href"));
      return {
        children: [...el.children].map((c) => c.className.split(" ")[0]),
        h1s: el.querySelectorAll("h1").length,
        h1: (window as any).__home.h1().textContent,
        start: hrefs("Start with a map"),
        how: hrefs("How it works"),
        cont: hrefs("continue"),
        buttonLinks: el.querySelectorAll("button.path-link").length,
      };
    });
    expect(r.children).toEqual(["hero", "path-strip"]);
    expect(r.h1s).toBe(1);
    expect(r.h1).toBe("Pick as many points as you can on a real map.");
    expect(r.start).toEqual(["#/maps"]);
    expect(r.how).toEqual(["#/how"]);
    expect(r.cont).toEqual(["#/maps"]);
    expect(r.buttonLinks).toBe(0);
  });

  it("hide() stops the replay and show() continues it", async (ctx) => {
    const p = need(ctx);
    await mount(p);
    await p.waitForFunction(() => /Shot [1-9]/.test(document.querySelector(".ring-caption")?.textContent ?? ""), undefined, { timeout: 8000 });
    await p.evaluate(() => (window as any).__home.hide());
    const frozen = await caption(p);
    await p.waitForTimeout(1200);
    expect(await caption(p)).toBe(frozen);
    await p.evaluate(() => (window as any).__home.show());
    await p.waitForFunction((was) => document.querySelector(".ring-caption")?.textContent !== was, frozen, { timeout: 5000 });
  });

  it("a pause made by the visitor survives hide() and show()", async (ctx) => {
    const p = need(ctx);
    await mount(p);
    await p.waitForFunction(() => /Shot [1-9]/.test(document.querySelector(".ring-caption")?.textContent ?? ""), undefined, { timeout: 8000 });
    await p.click(".hero-pause");
    expect(await button(p)).toBe("Play the replay");
    await p.evaluate(() => {
      (window as any).__home.hide();
      (window as any).__home.show();
    });
    const held = await caption(p);
    await p.waitForTimeout(1200);
    expect(await caption(p)).toBe(held);
    expect(await button(p)).toBe("Play the replay");
  });
});
