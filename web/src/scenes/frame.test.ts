// The frame of the Content_Pages (look spec, task 9): the links of the Top_Bar and the footer, the README
// anchors, the copyright year, the announcement rule, the count labels of all 8 cards and the chrome per Scene.
// Native tests (no browser); the DOM parts are in frame.dom.test.ts.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import licenseText from "../../../LICENSE?raw";
import readmeText from "../../../README.md?raw";
import mainText from "../main.ts?raw";
import { CITATION } from "../scoreboard-model";
import { emptyHome } from "../home/store";
import { clearFixtureCaches } from "../data/fixtures";
import { buildStraightEdges } from "../edges/straight";
import { MAPS, setYourPointsSource, getChips, setChips } from "./maps";
import { COPYRIGHT_YEAR, OUTSIDE_LINKS, OUTSIDE_REL, REPO, paperDoi, paperHref, type OutsideLink } from "./links";
import { FOOTER_CREDIT, FOOTER_NOTE, footerColumns } from "./footer";
import { RULE_SLUGS, announcementShort, announcementShown, announcementText, joinNames, numberWord, ruleMapNames } from "./announcement";
import { mapDisplayName } from "../data/measured-summary";
import { RULE_PLACES } from "../settings";
import { cardCountLabel, nounOf } from "./card-count";
import { formatRoute, parseRoute, MAP_SLUGS, type MapSlug } from "./router";
import { navItems } from "./top-bar";

const HOME = { ...emptyHome(), lastMap: null };
const all = () => true;

describe("outside links: one list", () => {
  it("every entry is https, unique, on the repository or the DOI resolver", () => {
    const hrefs = OUTSIDE_LINKS.map((l) => l.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
    for (const l of OUTSIDE_LINKS) {
      const u = new URL(l.href);
      expect(u.protocol).toBe("https:");
      expect(["github.com", "doi.org"]).toContain(u.host);
      if (u.host === "github.com") expect(l.href.startsWith(REPO)).toBe(true);
    }
    expect(new Set(OUTSIDE_LINKS.map((l) => l.id)).size).toBe(OUTSIDE_LINKS.length);
    expect(OUTSIDE_REL).toBe("noopener noreferrer");
  });
  it("the method link is built from the citation the Measured_Page prints", () => {
    expect(CITATION).toContain("doi:10.1103/nh3b-1wv5");
    expect(paperDoi()).toBe("10.1103/nh3b-1wv5");
    expect(paperHref()).toBe("https://doi.org/10.1103/nh3b-1wv5");
    expect(OUTSIDE_LINKS.find((l) => l.id === "method")!.href).toBe(paperHref());
    expect(paperDoi("no doi here")).toBeNull();
  });
  it("the repository paths are the ones the owner named", () => {
    const by = (id: string) => OUTSIDE_LINKS.find((l) => l.id === id)!.href;
    expect(REPO).toBe("https://github.com/AytugSahinkanat/AtomMap");
    expect(by("source")).toBe(REPO);
    expect(by("readme")).toBe(`${REPO}#readme`);
    expect(by("engine")).toBe(`${REPO}#use-the-engine-with-your-own-data`);
    expect(by("kiro")).toBe(`${REPO}/tree/main/.kiro`);
    expect(by("built-with-kiro")).toBe(`${REPO}#built-with-kiro`);
    expect(by("license")).toBe(`${REPO}/blob/main/LICENSE`);
  });
  it("README.md has the headings the two README anchors point to", () => {
    const slug = (h: string) => h.trim().toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").replace(/\s/g, "-");
    const slugs = new Set([...readmeText.matchAll(/^#{1,6}\s+(.+)$/gm)].map((m) => slug(m[1])));
    const anchors = OUTSIDE_LINKS.filter((l) => l.href.includes("#") && !l.href.endsWith("#readme")).map((l) => l.href.split("#")[1]);
    expect(anchors).toEqual(["use-the-engine-with-your-own-data", "built-with-kiro"]);
    for (const a of anchors) expect(slugs.has(a), `README has no heading for #${a}`).toBe(true);
  });
  it("the copyright year is the year of the LICENSE file", () => {
    expect(licenseText).toMatch(new RegExp(`Copyright \\(c\\) ${COPYRIGHT_YEAR}\\b`));
    expect(FOOTER_CREDIT).toBe(`Map data © OpenStreetMap contributors (ODbL) · © ${COPYRIGHT_YEAR} · MIT License`);
  });
});

describe("footer columns", () => {
  const cols = footerColumns(true);
  it("has Explore, Learn and Project with the texts of the design", () => {
    expect(cols.map((c) => c.title)).toEqual(["Explore", "Learn", "Project"]);
    expect(cols[0].links.map((l) => l.label)).toEqual(["Maps", "How it works", "Lab", "Code", "What we measured"]);
    expect(cols[1].links.map((l) => l.label)).toEqual([
      "Read the README ↗",
      "Use the engine with your own data ↗",
      "The method: qReduMIS, Schuetz et al. (Phys. Rev. Research, 2026) ↗",
    ]);
    expect(cols[2].links.map((l) => l.label)).toEqual(["Source code ↗", "Specs, steering and hooks ↗", "Built with Kiro ↗", "MIT License ↗"]);
    expect(FOOTER_NOTE).toBe("A simulation, no quantum hardware. Everything runs on your device and nothing is sent anywhere.");
  });
  it("Explore has the hrefs and the on/off rules of the Nav", () => {
    for (const codeArea of [true, false]) {
      const nav = navItems(null, codeArea).map((n) => [n.label, n.href]);
      const explore = footerColumns(codeArea)[0].links.map((l) => [l.label, l.href]);
      expect(explore).toEqual(nav);
    }
    expect(footerColumns(false)[0].links.map((l) => l.label)).not.toContain("Code");
    // The footer is on the pages only, so its Lab link goes to the page "Choose a map for the lab".
    expect(footerColumns(true)[0].links[2].href).toBe("#/lab");
  });
  it("every outside href is in the one list and every inside href is a route the router knows", () => {
    const listed = new Set(OUTSIDE_LINKS.map((l) => l.href));
    for (const c of cols) {
      for (const l of c.links) {
        if (l.outside) {
          expect(listed.has(l.href), l.href).toBe(true);
        } else {
          const r = parseRoute(l.href, true);
          expect(formatRoute(r), l.href).toBe(l.href);
          expect(l.href.startsWith("#/")).toBe(true);
        }
      }
    }
    const nav = navItems(null, true);
    for (const n of nav) expect(formatRoute(parseRoute(n.href, true))).toBe(n.href);
  });
});

describe("the announcement", () => {
  it("shows only when both rule maps are listed", () => {
    expect(announcementShown(all)).toBe(true);
    expect(announcementShown((s) => s !== "park-trees")).toBe(false);
    expect(announcementShown((s) => s !== "billboards")).toBe(false);
    expect(announcementShown(() => false)).toBe(false);
    expect([...RULE_SLUGS]).toEqual(["park-trees", "billboards"]);
  });
  it("has the texts of the design, with the count word computed", () => {
    expect(numberWord(RULE_SLUGS.length)).toBe("Two");
    expect(announcementText()).toBe("Two maps whose spacing follows a law or published guidelines: park trees and billboards");
    expect(announcementShort()).toBe("Two new rule maps");
  });
});

describe("the announcement names its maps from the rule maps", () => {
  it("the names come from RULE_SLUGS through the maps' own names, in lower case", () => {
    expect(ruleMapNames()).toEqual(RULE_SLUGS.map((s) => mapDisplayName(RULE_PLACES.find((p) => p.slug === s)!.name).toLowerCase()));
    expect(ruleMapNames()).toEqual(["park trees", "billboards"]);
  });
  it("the sentence names every rule map, and the text on screen is as before", () => {
    const text = announcementText();
    for (const n of ruleMapNames()) expect(text, n).toContain(n);
    expect(text.endsWith(`: ${joinNames(ruleMapNames())}`)).toBe(true);
    expect(text).toBe("Two maps whose spacing follows a law or published guidelines: park trees and billboards");
  });
  it("joins one, two and three names the plain way", () => {
    expect(joinNames(["a"])).toBe("a");
    expect(joinNames(["a", "b"])).toBe("a and b");
    expect(joinNames(["a", "b", "c"])).toBe("a, b and c");
  });
  it("every rule slug is a rule map of the settings", () => {
    for (const s of RULE_SLUGS) expect(RULE_PLACES.some((p) => p.slug === s), s).toBe(true);
  });
});
describe("the paper link and its label", () => {
  const LABEL = OUTSIDE_LINKS.find((l) => l.id === "method")!.label;
  it("the citation has a doi (the paper label must never open the repository)", () => {
    expect(paperDoi(CITATION)).not.toBeNull();
    expect(paperHref(CITATION)).toBe(`https://doi.org/${paperDoi(CITATION)}`);
  });
  it("a citation without a doi has no link: no fallback to the repository", () => {
    expect(() => paperHref("Schuetz et al., no doi")).toThrow();
  });
  it("the words of the footer label are in the citation", () => {
    for (const part of ["Schuetz et al.", "Phys. Rev. Research", "2026"]) {
      expect(LABEL, part).toContain(part);
      expect(CITATION, part).toContain(part);
    }
  });
});
describe("no footer and no announcement outside the Content_Pages", () => {
  it("main.ts turns the chrome on in showPage only, and off in openMap and showCode", () => {
    const body = (name: string): string => {
      const i = mainText.indexOf(`function ${name}(`);
      expect(i, name).toBeGreaterThan(-1);
      const next = mainText.slice(i + 10).search(/\n(?:async )?function /);
      return mainText.slice(i, next < 0 ? undefined : i + 10 + next);
    };
    expect(body("showPage")).toContain("stage.setChrome(true)");
    expect(body("openMap")).toContain("stage.setChrome(false)");
    expect(body("showCode")).toContain("stage.setChrome(false)");
    expect(mainText.match(/setChrome\(true\)/g)).toHaveLength(1);
    // The Lab opens over the map Scene (openLab), which never turns the chrome on.
    expect(body("openLab")).not.toContain("setChrome");
  });
});

describe("the count labels of the cards (all 8)", () => {
  const FILES = import.meta.glob("../../../fixtures/*.json", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
  beforeAll(() => {
    vi.stubGlobal("fetch", async (url: string) => {
      const file = String(url).split("/").pop() ?? "";
      const key = Object.keys(FILES).find((k) => k.endsWith(`/${file}`));
      if (!key) return { ok: false, status: 404, json: async () => ({}) };
      const data = JSON.parse(FILES[key]);
      return { ok: true, status: 200, json: async () => data };
    });
    clearFixtureCaches();
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    clearFixtureCaches();
  });
  const parse = (s: string) => {
    const m = /^([\d,]+) (.+) · ([\d,]+) pairs?$/.exec(s);
    expect(m, s).not.toBeNull();
    return { points: Number(m![1].replace(/,/g, "")), noun: m![2], pairs: Number(m![3].replace(/,/g, "")) };
  };
  const labelOf = async (slug: MapSlug, patch = {}) => {
    const entry = MAPS.find((m) => m.slug === slug)!;
    const before = getChips(slug);
    const state = { ...before, ...patch };
    const d = await entry.load(state);
    return { label: cardCountLabel(slug, d.points.length, d.edges.length), d };
  };

  it("there are 8 cards and each label equals the loaded map's points and pairs", async () => {
    setYourPointsSource(() => [
      { id: "a", x: 10, y: 10 },
      { id: "b", x: 20, y: 10 },
      { id: "c", x: 60, y: 40 },
    ]);
    expect(MAPS.map((m) => m.slug).sort()).toEqual([...MAP_SLUGS].sort());
    for (const m of MAPS) {
      const { label, d } = await labelOf(m.slug);
      const p = parse(label);
      expect(p.points, m.slug).toBe(d.points.length);
      expect(p.pairs, m.slug).toBe(d.edges.length);
      expect(p.noun, m.slug).toBe(nounOf(m.slug));
    }
  });
  it("has a thousands separator", async () => {
    const { label, d } = await labelOf("kadikoy");
    if (d.edges.length >= 1000) expect(label).toContain(d.edges.length.toLocaleString("en-US"));
    expect(cardCountLabel("kadikoy", 323, 2096)).toBe("323 cafés · 2,096 pairs");
    expect(cardCountLabel("hall", 70, 1)).toBe("70 access points · 1 pair");
    expect(cardCountLabel("your-map", 1, 0)).toBe("1 point · 0 pairs");
  });
  it("follows walking and straight line, walls on and off, and r on Your map", async () => {
    const walking = await labelOf("kadikoy", { walking: true });
    const straight = await labelOf("kadikoy", { walking: false });
    expect(parse(walking.label).pairs).toBe(walking.d.edges.length);
    expect(parse(straight.label).pairs).toBe(straight.d.edges.length);
    expect(walking.label).not.toBe(straight.label);
    for (const slug of ["sf-bus", "nyc-bike"] as const) {
      const a = await labelOf(slug, { walking: true });
      const b = await labelOf(slug, { walking: false });
      expect(parse(a.label).pairs).toBe(a.d.edges.length);
      expect(parse(b.label).pairs).toBe(b.d.edges.length);
    }
    const walls = await labelOf("hall", { walls: true });
    const open = await labelOf("hall", { walls: false });
    expect(parse(walls.label).pairs).toBe(walls.d.edges.length);
    expect(parse(open.label).pairs).toBe(open.d.edges.length);
    expect(walls.label).not.toBe(open.label);
    const pts = [
      { id: "a", x: 10, y: 10 },
      { id: "b", x: 20, y: 10 },
      { id: "c", x: 60, y: 40 },
    ];
    setYourPointsSource(() => pts);
    const near = await labelOf("your-map", { r: 5 });
    const far = await labelOf("your-map", { r: 15 });
    expect(parse(near.label).pairs).toBe(buildStraightEdges(pts, 5).length);
    expect(parse(far.label).pairs).toBe(buildStraightEdges(pts, 15).length);
    expect(near.label).not.toBe(far.label);
  });
  it("the settings of a card are the card's own (setChips changes what it loads)", async () => {
    const slug: MapSlug = "kadikoy";
    const keep = getChips(slug);
    setChips(slug, { walking: false });
    const a = await labelOf(slug, getChips(slug));
    setChips(slug, { walking: true });
    const b = await labelOf(slug, getChips(slug));
    setChips(slug, keep);
    expect(a.label).not.toBe(b.label);
  });
});
