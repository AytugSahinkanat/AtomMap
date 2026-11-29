// Map_Switcher focus (experience spec, Requirement 34.2) in real headless Chromium, like the Lab view
// tests: a Vite dev server serves the real modules to a blank page. If Chromium cannot start, the
// tests are skipped with a message.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer | null = null;
let browser: Browser | null = null;
let page: Page | null = null;
let startError = "";

const HARNESS = `
import { createMapSwitcher } from '/src/scenes/map-switcher.ts';
import { MAPS } from '/src/scenes/maps.ts';
window.__h = { createMapSwitcher, MAPS };
window.__ready = true;
`;

beforeAll(async () => {
  try {
    server = await createServer({ logLevel: "silent", server: { port: 5292, strictPort: false, hmr: false } });
    await server.listen();
    const base = server.resolvedUrls?.local[0];
    if (!base) throw new Error("no dev server url");
    browser = await chromium.launch();
    page = await browser.newPage();
    await page.route(`${base}harness.html`, (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><html><body></body></html>" }));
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

/** A heading with the switcher, plus a plain spot and a button outside it. Returns nothing; the page holds it. */
async function mount(p: Page): Promise<void> {
  await p.evaluate(() => {
    const W = window as any;
    document.body.replaceChildren();
    const h1 = document.createElement("h1");
    document.body.append(h1);
    const spot = document.createElement("div");
    spot.id = "spot";
    spot.style.cssText = "position:fixed;left:300px;top:300px;width:200px;height:100px";
    const other = document.createElement("button");
    other.id = "other";
    other.textContent = "Other";
    other.style.cssText = "position:fixed;left:300px;top:450px;width:120px;height:40px";
    document.body.append(spot, other);
    const sw = W.__h.createMapSwitcher({ heading: h1, entries: () => W.__h.MAPS });
    sw.setEnabled(true);
    sw.setMap(W.__h.MAPS[0].slug, "Map");
  });
}

const state = (p: Page) =>
  p.evaluate(() => ({
    expanded: document.querySelector(".map-switcher-btn")?.getAttribute("aria-expanded"),
    active: (document.activeElement as HTMLElement | null)?.id || document.activeElement?.className || document.activeElement?.tagName,
  }));

describe("Map_Switcher focus on close (real Chromium)", () => {
  it("Escape closes and returns the focus to the button", async (ctx) => {
    const p = need(ctx);
    await mount(p);
    await p.locator(".map-switcher-btn").click();
    expect((await state(p)).expanded).toBe("true");
    await p.keyboard.press("Tab"); // into the popup
    await p.keyboard.press("Escape");
    expect(await state(p)).toEqual({ expanded: "false", active: "map-switcher-btn" });
  });

  it("a press on a spot that cannot take focus closes and returns the focus to the button", async (ctx) => {
    const p = need(ctx);
    await mount(p);
    await p.locator(".map-switcher-btn").click();
    await p.keyboard.press("Tab"); // the focus is on a link in the popup
    await p.mouse.click(400, 350);
    await p.evaluate(() => new Promise((r) => setTimeout(r, 30))); // the button takes the focus back right after the press
    expect(await state(p)).toEqual({ expanded: "false", active: "map-switcher-btn" });
  });

  it("a press on another button closes and leaves that button its focus", async (ctx) => {
    const p = need(ctx);
    await mount(p);
    await p.locator(".map-switcher-btn").click();
    await p.locator("#other").click();
    expect(await state(p)).toEqual({ expanded: "false", active: "other" });
  });
});
