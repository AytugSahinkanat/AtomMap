// The Editor's colours in real headless Chromium (code spec, task 10; Requirements 4.5 to 4.7): the mirror's text is
// the textarea's value after setValue and after typing, the band still marks the right lines, the textarea's text is
// transparent with a visible caret, and under forced colours the textarea shows its own text. If Chromium cannot
// start, the tests are skipped with a message.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer | null = null;
let browser: Browser | null = null;
let base = "";
let startError = "";
const HARNESS = `
import '/src/style.css';
import { createEditor } from '/src/code/editor.ts';
let changes = 0;
const e = createEditor({ onRun() {}, onChange() { changes++; } });
const box = document.createElement('div');
box.style.cssText = 'width:640px;height:300px;display:flex';
box.append(e.el);
document.body.replaceChildren(box);
window.__e = e;
window.__changes = () => changes;
window.__ready = true;
`;
const CODE = '# a ring\nn = 6\n\nfor i in range(n):\n    show_atoms(Register(), "x # y", 0.25e-6)\n';

beforeAll(async () => {
  try {
    server = await createServer({ logLevel: "silent", server: { port: 5294, strictPort: false, hmr: false } });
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
async function open(forced: boolean = false): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser!.newContext();
  const page = await ctx.newPage();
  if (forced) await page.emulateMedia({ forcedColors: "active" });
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
/** The mirror's lines (an empty line holds one space so it keeps its height) and the textarea's value. */
async function texts(page: Page): Promise<{ mirror: string[]; value: string }> {
  return page.evaluate(() => ({
    mirror: [...document.querySelectorAll(".code-mirror > div > div")].map((d) => d.textContent ?? ""),
    value: (document.querySelector(".code-text") as HTMLTextAreaElement).value,
  }));
}
const asMirror = (value: string): string[] => value.split("\n").map((l) => (l === "" ? " " : l));

describe("the mirror has the textarea's text", () => {
  it("after setValue", async (c) => {
    need(c);
    const { ctx, page } = await open();
    try {
      await page.evaluate((code) => (window as any).__e.setValue(code), CODE);
      const t = await texts(page);
      expect(t.value).toBe(CODE);
      expect(t.mirror).toEqual(asMirror(CODE));
      // the colours are in it: a keyword, a call, a class, a string, a number, a comment, an operator
      const kinds = await page.evaluate(() => [...new Set([...document.querySelectorAll(".code-mirror .tok")].map((s) => s.className.replace("tok tok-", "")))].sort());
      expect(kinds).toEqual(["call", "class", "comment", "keyword", "number", "operator", "string"]);
    } finally {
      await ctx.close();
    }
  });
  it("after typing, a new line, a Tab and a deletion", async (c) => {
    need(c);
    const { ctx, page } = await open();
    try {
      await page.evaluate(() => (window as any).__e.setValue("x = 1"));
      await page.click(".code-text");
      await page.keyboard.press("Control+End");
      await page.keyboard.type('\nif y:\n');
      await page.keyboard.press("Tab");
      await page.keyboard.type('s = "a # b" # c');
      let t = await texts(page);
      expect(t.value).toBe('x = 1\nif y:\n    s = "a # b" # c');
      expect(t.mirror).toEqual(asMirror(t.value));
      await page.keyboard.press("Backspace");
      await page.keyboard.press("Backspace");
      await page.keyboard.press("Shift+Tab");
      t = await texts(page);
      expect(t.mirror).toEqual(asMirror(t.value));
      expect(t.value.split("\n")[2].startsWith("    ")).toBe(false);
      expect(await page.evaluate(() => (window as any).__changes())).toBeGreaterThan(5);
    } finally {
      await ctx.close();
    }
  });
});

describe("the band and the look", () => {
  it("the band still marks the right lines, in the mirror and in the number column", async (c) => {
    need(c);
    const { ctx, page } = await open();
    try {
      await page.evaluate((code) => {
        const e = (window as any).__e;
        e.setValue(code);
        e.setHighlight([2, 5]);
      }, CODE);
      const hl = await page.evaluate(() => ({
        mirror: [...document.querySelectorAll(".code-mirror > div > div")].map((d, i) => (d.classList.contains("is-hl") ? i + 1 : 0)).filter(Boolean),
        gutter: [...document.querySelectorAll(".code-gutter > div > div")].map((d, i) => (d.classList.contains("is-hl") ? i + 1 : 0)).filter(Boolean),
        band: getComputedStyle(document.querySelectorAll(".code-mirror > div > div")[1]).backgroundColor,
      }));
      expect(hl.mirror).toEqual([2, 5]);
      expect(hl.gutter).toEqual([2, 5]);
      expect(hl.band).toBe("rgba(127, 119, 221, 0.14)");
      // it stays under the colours: the spans have no background of their own
      const spanBg = await page.evaluate(() => [...document.querySelectorAll(".code-mirror .tok")].map((s) => getComputedStyle(s).backgroundColor));
      expect(new Set(spanBg)).toEqual(new Set(["rgba(0, 0, 0, 0)"]));
      // and the highlight follows an edit
      await page.evaluate(() => (window as any).__e.setValue("a\nb\nc\nd\ne\nf"));
      expect(await page.locator(".code-mirror .is-hl").count()).toBe(2);
    } finally {
      await ctx.close();
    }
  });
  it("the colours are the tokens; the textarea text is transparent, the caret is not, the text is selectable", async (c) => {
    need(c);
    const { ctx, page } = await open();
    try {
      await page.evaluate((code) => (window as any).__e.setValue(code), CODE);
      const s = await page.evaluate(() => {
        const col = (sel: string) => getComputedStyle(document.querySelector(sel)!).color;
        const ta = getComputedStyle(document.querySelector(".code-text")!);
        const mirror = document.querySelector(".code-mirror")!;
        const kw = document.querySelector(".tok-keyword")!;
        return {
          keyword: col(".tok-keyword"), string: col(".tok-string"), number: col(".tok-number"), comment: col(".tok-comment"),
          call: col(".tok-call"), klass: col(".tok-class"), operator: col(".tok-operator"), plain: getComputedStyle(mirror).color,
          weight: getComputedStyle(kw).fontWeight, italic: getComputedStyle(document.querySelector(".tok-comment")!).fontStyle,
          ta: ta.color, caret: ta.caretColor,
          font: [ta.fontFamily, ta.fontSize, ta.lineHeight, ta.paddingLeft, ta.paddingTop, ta.tabSize], mfont: [getComputedStyle(mirror).fontFamily, getComputedStyle(mirror).fontSize, getComputedStyle(mirror).lineHeight, getComputedStyle(mirror).paddingLeft, getComputedStyle(mirror).paddingTop, getComputedStyle(mirror).tabSize],
        };
      });
      expect(s.keyword).toBe("rgb(155, 140, 255)");
      expect(s.string).toBe("rgb(82, 224, 180)");
      expect(s.number).toBe("rgb(255, 184, 107)");
      expect(s.comment).toBe("rgb(143, 140, 184)");
      expect(s.call).toBe("rgb(124, 199, 255)");
      expect(s.klass).toBe("rgb(243, 217, 138)");
      expect(s.operator).toBe("rgb(201, 198, 232)");
      expect(s.plain).toBe("rgb(241, 239, 251)");
      expect(s.weight).toBe("500");
      expect(s.italic).toBe("italic");
      expect(s.ta).toBe("rgba(0, 0, 0, 0)");
      expect(s.caret).toBe("rgb(241, 239, 251)");
      expect(s.mfont).toEqual(s.font);
      // the one real control: selecting and reading it are unchanged
      await page.click(".code-text");
      await page.keyboard.press("Control+A");
      expect(await page.evaluate(() => { const t = document.querySelector(".code-text") as HTMLTextAreaElement; return t.value.slice(t.selectionStart, t.selectionEnd); })).toBe(CODE);
      expect(await page.evaluate(() => [document.querySelector(".code-text")!.getAttribute("aria-label"), document.querySelector(".code-mirror")!.getAttribute("aria-hidden")])).toEqual(["Your code", "true"]);
    } finally {
      await ctx.close();
    }
  });
  it("scroll: the mirror follows the textarea", async (c) => {
    need(c);
    const { ctx, page } = await open();
    try {
      const long = Array.from({ length: 80 }, (_, i) => `x${i} = ${i}  # ${"w".repeat(120)}`).join("\n");
      await page.evaluate((code) => (window as any).__e.setValue(code), long);
      await page.evaluate(() => { const t = document.querySelector(".code-text") as HTMLTextAreaElement; t.scrollTop = 200; t.scrollLeft = 60; t.dispatchEvent(new Event("scroll")); });
      expect(await page.evaluate(() => (document.querySelector(".code-mirror > div") as HTMLElement).style.transform)).toBe("translate(-60px, -200px)");
    } finally {
      await ctx.close();
    }
  });
  it("forced colours: no colouring layer, the textarea text is the system colour and not transparent", async (c) => {
    need(c);
    const { ctx, page } = await open(true);
    try {
      await page.evaluate((code) => (window as any).__e.setValue(code), CODE);
      expect(await page.evaluate(() => matchMedia("(forced-colors: active)").matches)).toBe(true);
      const f = await page.evaluate(() => {
        const ta = getComputedStyle(document.querySelector(".code-text")!);
        const probe = document.createElement("span");
        probe.style.color = "CanvasText";
        document.body.append(probe);
        const canvasText = getComputedStyle(probe).color;
        probe.remove();
        return { ta: ta.color, caret: ta.caretColor, canvasText, mirror: getComputedStyle(document.querySelector(".code-mirror")!).display };
      });
      expect(f.ta).toBe(f.canvasText);
      expect(f.ta).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
      expect(f.caret).toBe(f.canvasText);
      expect(f.mirror).toBe("none");
    } finally {
      await ctx.close();
    }
  });
});
