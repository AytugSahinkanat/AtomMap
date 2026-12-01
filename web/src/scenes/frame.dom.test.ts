// The frame in real headless Chromium (look spec, task 9): the chrome of the Stage, the links it renders, the
// count labels on the cards (all 8, and they follow the chips), the room under the points, the path bars and the
// gradient in the hero title. If Chromium cannot start, the tests are skipped with a message.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { chromium, type Browser, type Page } from "playwright";
import { createServer, type ViteDevServer } from "vite";

let server: ViteDevServer | null = null;
let browser: Browser | null = null;
let page: Page | null = null;
let startError = "";
const FIXTURES = new URL("../../../fixtures/", import.meta.url);

const HARNESS = `
import '/src/style.css';
import { createStage } from '/src/scenes/stage.ts';
import { createChooseScene } from '/src/scenes/choose.ts';
import { createHero } from '/src/scenes/hero.ts';
import { createPathStrip } from '/src/scenes/path-strip.ts';
import { MAPS, getChips, setYourPointsSource } from '/src/scenes/maps.ts';
import { cardCountLabel } from '/src/scenes/card-count.ts';
import { OUTSIDE_LINKS } from '/src/scenes/links.ts';
import { parseRoute, formatRoute } from '/src/scenes/router.ts';
import { browserHome, saveHome, emptyHome } from '/src/home/store.ts';
window.__h = { createStage, createChooseScene, createHero, createPathStrip, MAPS, getChips, setYourPointsSource, cardCountLabel, OUTSIDE_LINKS, parseRoute, formatRoute, browserHome, saveHome, emptyHome };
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
    await page.route("**/fixtures/*.json", async (route) => {
      const file = new URL(new URL(route.request().url()).pathname.split("/").pop() ?? "", FIXTURES);
      if (!existsSync(file)) return route.fulfill({ status: 404, body: "not found" });
      return route.fulfill({ contentType: "application/json", body: new TextDecoder().decode(readFileSync(file)) });
    });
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
  if (!page) ctx.skip(`Chromium or the dev server could not start: ${startError}`);
  return page!;
}

describe("the Stage's chrome (real Chromium)", () => {
  it("the footer and the announcement show on a Content_Page only; their links are real", async (ctx) => {
    const p = need(ctx);
    const r = await p.evaluate(() => {
      const h = (window as any).__h;
      document.body.replaceChildren();
      document.documentElement.classList.add("ground");
      const stage = h.createStage();
      document.body.append(stage.el);
      const shown = (sel: string) => {
        const e = stage.el.querySelector(sel) as HTMLElement;
        const r = e.getBoundingClientRect();
        return getComputedStyle(e).display !== "none" && r.width > 0 && r.height > 0;
      };
      const before = { footer: shown(".site-footer"), announce: shown(".announce") };
      stage.setChrome(true);
      const on = { footer: shown(".site-footer"), announce: shown(".announce") };
      const hrefs = [...stage.el.querySelectorAll("a[href]")].map((a: any) => ({ href: a.getAttribute("href"), target: a.target, rel: a.rel, text: a.textContent }));
      stage.setChrome(false);
      const off = { footer: shown(".site-footer"), announce: shown(".announce") };
      const lines = (stage.el.querySelector(".site-footer") as HTMLElement).textContent;
      stage.setChrome(true);
      const announceH = (stage.el.querySelector(".announce") as HTMLElement).getBoundingClientRect().height;
      const barH = (stage.el.querySelector(".app-bar") as HTMLElement).getBoundingClientRect().height;
      const source = stage.el.querySelector(".app-bar .app-source") as HTMLAnchorElement | null;
      return {
        before, on, off, hrefs, lines, announceH, barH,
        source: source ? { href: source.href, target: source.target, rel: source.rel, text: source.textContent } : null,
        listed: h.OUTSIDE_LINKS.map((l: any) => l.href),
        known: hrefs.filter((a: any) => !a.href.startsWith("https:")).map((a: any) => [a.href, h.formatRoute(h.parseRoute(a.href, true))]),
      };
    });
    expect(r.before).toEqual({ footer: false, announce: false });
    expect(r.on).toEqual({ footer: true, announce: true });
    expect(r.off).toEqual({ footer: false, announce: false });
    expect(r.announceH).toBe(36);
    expect(r.barH).toBeGreaterThanOrEqual(64);
    expect(r.source).toEqual({ href: "https://github.com/AytugSahinkanat/AtomMap", target: "_blank", rel: "noopener noreferrer", text: "Source ↗" });
    const outside = r.hrefs.filter((a) => a.href.startsWith("https:"));
    expect(outside.length).toBeGreaterThanOrEqual(8); // the Top_Bar link and the seven of the footer
    for (const a of outside) {
      expect(r.listed, a.href).toContain(a.href);
      expect(a.target).toBe("_blank");
      expect(a.rel).toBe("noopener noreferrer");
    }
    for (const [href, back] of r.known) expect(back, href).toBe(href);
    expect(r.lines).toContain("A simulation, no quantum hardware. Everything runs on your device and nothing is sent anywhere.");
    expect(r.lines).toContain("Map data © OpenStreetMap contributors (ODbL) · © 2026 · MIT License");
    // No name in the footer (the owner decided).
    expect(r.lines).not.toMatch(/Aytug|Sahinkanat/i);
  });
});

describe("the cards' count labels (real Chromium)", () => {
  it("each of the 8 cards shows its map's points and pairs, and leaves room under the points", async (ctx) => {
    const p = need(ctx);
    const out = await p.evaluate(async () => {
      const h = (window as any).__h;
      localStorage.clear();
      document.body.replaceChildren();
      document.documentElement.classList.add("ground");
      h.setYourPointsSource(() => [
        { id: "a", x: 10, y: 10 },
        { id: "b", x: 20, y: 10 },
        { id: "c", x: 60, y: 40 },
      ]);
      const scene = h.createChooseScene({ onOpen() {} });
      const wrap = document.createElement("div");
      wrap.style.cssText = "width:1280px";
      wrap.append(scene.el);
      document.body.append(wrap);
      scene.show();
      const res: any[] = [];
      const tabs = [...document.querySelectorAll('[role="tab"]')] as HTMLElement[];
      for (const tab of tabs) {
        tab.click();
        await new Promise((ok) => setTimeout(ok, 700));
        for (const card of document.querySelectorAll(".map-card:not([hidden])")) {
          const panel = card.closest('[role="tabpanel"]') as HTMLElement;
          if (panel.hidden) continue;
          const slug = (card as HTMLElement).dataset.slug!;
          const entry = h.MAPS.find((m: any) => m.slug === slug);
          const d = await entry.load(h.getChips(slug));
          const label = card.querySelector(".map-card-count-label") as HTMLElement;
          const canvas = card.querySelector("canvas") as HTMLCanvasElement;
          const ctx2 = canvas.getContext("2d")!;
          const img = ctx2.getImageData(0, 0, canvas.width, canvas.height);
          let lastRow = -1;
          for (let y = img.height - 1; y >= 0 && lastRow < 0; y--) for (let x = 0; x < img.width; x++) if (img.data[(y * img.width + x) * 4 + 3] > 0) { lastRow = y; break; }
          const box = canvas.getBoundingClientRect();
          const lr = label.getBoundingClientRect();
          const scale = canvas.height / box.height;
          res.push({
            slug,
            text: label.textContent,
            want: h.cardCountLabel(slug, d.points.length, d.edges.length),
            visible: !label.hidden && lr.width > 0,
            inside: lr.left >= box.left && lr.bottom <= box.bottom + 0.5,
            ratio: Math.round((box.width / box.height) * 100) / 100,
            lowestInk: lastRow / scale,
            labelTop: lr.top - box.top,
          });
        }
      }
      return res;
    });
    expect(out.map((o) => o.slug).sort()).toEqual(["billboards", "hall", "kadikoy", "nyc-bike", "park-trees", "sf-bus", "today", "your-map"]);
    for (const o of out) {
      expect(o.text, o.slug).toBe(o.want);
      expect(o.visible, o.slug).toBe(true);
      expect(o.inside, o.slug).toBe(true);
      expect(o.lowestInk, `${o.slug} drew nothing`).toBeGreaterThan(0);
      expect(o.ratio, o.slug).toBeCloseTo(1.6, 1); // 16:10
      // The label covers none of the points: the lowest drawn pixel is above the label's top edge.
      expect(o.lowestInk, `${o.slug} ink ${o.lowestInk} vs label ${o.labelTop}`).toBeLessThanOrEqual(o.labelTop + 0.5);
    }
  });

  it("follows walking and straight line on a card, and walls on and off", async (ctx) => {
    const p = need(ctx);
    const seen = await p.evaluate(async () => {
      const h = (window as any).__h;
      const label = (slug: string) => (document.querySelector(`.map-card[data-slug="${slug}"] .map-card-count-label`) as HTMLElement).textContent;
      const pick = async (slug: string, text: RegExp) => {
        const card = document.querySelector(`.map-card[data-slug="${slug}"]`)!;
        const input = [...card.querySelectorAll("label.chip")].find((l) => text.test(l.textContent ?? ""))!.querySelector("input") as HTMLInputElement;
        input.click();
        await new Promise((ok) => setTimeout(ok, 700));
      };
      const out: Record<string, string[]> = {};
      const tabs = [...document.querySelectorAll('[role="tab"]')] as HTMLElement[];
      const show = async (slug: string) => {
        for (const t of tabs) {
          t.click();
          await new Promise((ok) => setTimeout(ok, 150));
          const c = document.querySelector(`.map-card[data-slug="${slug}"]`)?.closest('[role="tabpanel"]') as HTMLElement | null;
          if (c && !c.hidden) return;
        }
      };
      await show("kadikoy");
      out.kadikoy = [label("kadikoy")!];
      await pick("kadikoy", /Straight/);
      out.kadikoy.push(label("kadikoy")!);
      await pick("kadikoy", /^Walking/);
      out.kadikoy.push(label("kadikoy")!);
      await show("hall");
      out.hall = [label("hall")!];
      await pick("hall", /Walls on/);
      out.hall.push(label("hall")!);
      await pick("hall", /Walls off/);
      out.hall.push(label("hall")!);
      void h;
      return out;
    });
    const [k0, k1, k2] = seen.kadikoy;
    expect(k0).not.toBe(k1);
    expect(k2).toBe(k0);
    const [h0, h1, h2] = seen.hall;
    expect(h0).not.toBe(h1);
    expect(h2).toBe(h0);
  });
});

describe("Home pieces (real Chromium)", () => {
  it("the hero title keeps its text and the gradient sits on 'real map.'", async (ctx) => {
    const p = need(ctx);
    const r = await p.evaluate(() => {
      const h = (window as any).__h;
      document.body.replaceChildren();
      const hero = h.createHero({ isListed: () => true, loadShots: async () => null });
      document.body.append(hero.el);
      const g = hero.title.querySelector(".hero-gradient") as HTMLElement;
      const cs = getComputedStyle(hero.title);
      return { text: hero.title.textContent, gradient: g?.textContent, clip: getComputedStyle(g).backgroundClip || (getComputedStyle(g) as any).webkitBackgroundClip, weight: cs.fontWeight, lh: cs.lineHeight, size: cs.fontSize, ls: cs.letterSpacing, wrap: (cs as any).textWrapStyle ?? cs.getPropertyValue("text-wrap") };
    });
    expect(r.text).toBe("Pick as many points as you can on a real map.");
    expect(r.gradient).toBe("real map.");
    expect(r.clip).toContain("text");
    expect(r.weight).toBe("500");
    // clamp(40px, 5vw, 96px) at 1366 wide is 68.3 px; line height .98
    expect(parseFloat(r.size)).toBeCloseTo(68.3, 0);
    expect(parseFloat(r.lh) / parseFloat(r.size)).toBeCloseTo(0.98, 2);
  });

  it("the path bars are as wide as the counts, 0 when nothing is done", async (ctx) => {
    const p = need(ctx);
    const r = await p.evaluate(() => {
      const h = (window as any).__h;
      localStorage.clear();
      document.body.replaceChildren();
      const widths = () => [...document.querySelectorAll(".path-bar-fill")].map((e) => (e as HTMLElement).style.width);
      const texts = () => [...document.querySelectorAll(".path-count")].map((e) => e.textContent);
      const strip = h.createPathStrip({ listed: () => ["hall", "kadikoy", "your-map", "today"], codeArea: true });
      document.body.append(strip.el);
      const empty = { widths: widths(), texts: texts(), eyebrow: document.querySelector(".path-eyebrow")?.textContent };
      h.saveHome(h.browserHome(), { ...h.emptyHome(), ran: ["hall", "today"] });
      strip.refresh();
      return { empty, half: { widths: widths(), texts: texts() } };
    });
    expect(r.empty.eyebrow).toBe("Your path");
    expect(r.empty.widths).toEqual(["0%", "0%", "0%"]);
    expect(r.empty.texts[0]).toBe("0 of 4 maps run");
    expect(r.half.texts[0]).toBe("2 of 4 maps run");
    expect(r.half.widths[0]).toBe("50%");
  });
});
