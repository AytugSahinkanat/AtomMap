// The pill and the monitor animations in real headless Chromium (code spec 10.3, 10.8). The Code_Worker
// is not built under the dev server, so Python fails to start; the screens do not depend on it.
// If Chromium cannot start, the tests are skipped with a message.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer | null = null;
let browser: Browser | null = null;
let base = "";
let startError = "";
const HARNESS = `
import { createCodeArea } from '/src/code/code-area.ts';
const a = createCodeArea();
document.body.replaceChildren(a.el);
window.__a = a;
window.__ready = true;
`;

beforeAll(async () => {
  try {
    server = await createServer({ logLevel: "silent", server: { port: 5292, strictPort: false, hmr: false } });
    await server.listen();
    base = server.resolvedUrls?.local[0] ?? "";
    if (!base) throw new Error("no dev server url");
    browser = await chromium.launch();
  } catch (e) {
    startError = String(e);
    browser = null;
  }
}, 90000);
afterAll(async () => {
  await browser?.close();
  await server?.close();
});

async function open(reducedMotion: "reduce" | "no-preference"): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser!.newContext({ reducedMotion });
  const page = await ctx.newPage();
  await page.route(`${base}harness.html`, (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><html><body></body></html>" }));
  await page.goto(`${base}harness.html`);
  await page.addScriptTag({ type: "module", content: HARNESS });
  await page.waitForFunction("window.__ready === true", undefined, { timeout: 30000 });
  return { ctx, page };
}

type Ctx = { skip: (note?: string) => never };
function need(c: Ctx): void {
  if (browser === null) c.skip(`browser not available: ${startError}`);
}

async function toArea(page: Page): Promise<void> {
  await page.click(".code-power-btn");
  // The terminal may come and go; a click on it skips, and the area shows either way.
  await page.waitForFunction("!document.querySelector('.code-area').hidden || !document.querySelector('.code-term').hidden", undefined, { timeout: 5000 });
  await page.evaluate("document.querySelector('.code-term').click()");
  await page.waitForFunction("!document.querySelector('.code-area').hidden", undefined, { timeout: 5000 });
}

describe("the pill turns Python off", () => {
  it("reduced motion: the power screen is back at once, no animation class", async (c) => {
    need(c);
    const { ctx, page } = await open("reduce");
    try {
      await toArea(page);
      await page.click(".code-pill");
      expect(await page.locator(".code-power").isVisible()).toBe(true);
      expect(await page.locator(".code-area").isVisible()).toBe(false);
      expect(await page.evaluate("document.querySelector('.code-area').className")).not.toMatch(/is-tv/);
      expect(await page.evaluate("document.querySelector('.code-power').className")).not.toMatch(/is-back/);
      expect(await page.locator(".code-power-again").isVisible()).toBe(true);
    } finally {
      await ctx.close();
    }
  }, 30000);

  it("with motion: squeezes, then ends on the power screen, and a second press does nothing", async (c) => {
    need(c);
    const { ctx, page } = await open("no-preference");
    try {
      await toArea(page);
      await page.click(".code-pill");
      await page.evaluate("document.querySelector('.code-pill').click()");
      expect(await page.evaluate("document.querySelector('.code-area').className")).toMatch(/is-tv-squeeze/);
      await page.waitForFunction("document.querySelector('.code-power') && !document.querySelector('.code-power').hidden", undefined, { timeout: 3000 });
      expect(await page.locator(".code-area").isVisible()).toBe(false);
      expect(await page.evaluate("document.querySelector('.code-area').className")).not.toMatch(/is-tv/);
      expect(await page.locator(".code-power-again").isVisible()).toBe(true);
    } finally {
      await ctx.close();
    }
  }, 30000);

  it("leaving during the squeeze never leaves the screen stuck", async (c) => {
    need(c);
    const { ctx, page } = await open("no-preference");
    try {
      await toArea(page);
      await page.click(".code-pill");
      await page.evaluate("window.__a.leave()");
      await page.waitForTimeout(600);
      expect(await page.locator(".code-power").isVisible()).toBe(true);
      expect(await page.evaluate("document.querySelector('.code-area').className")).not.toMatch(/is-tv/);
      expect(await page.evaluate("document.querySelector('.code-power').className")).not.toMatch(/is-back/);
    } finally {
      await ctx.close();
    }
  }, 30000);
});
