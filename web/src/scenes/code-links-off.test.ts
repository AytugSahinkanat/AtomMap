// The code links with CODE_AREA off (experience spec, task 28.1; Requirements 28, 29.3, 31, 38.1):
// every place that can link to #/code, with the switch off and on. The Nav, the hero buttons and
// the Path_Strip also have their own tests; this one adds the route and puts them side by side.
import { describe, expect, it } from "vitest";
import { heroButtons } from "./hero";
import { navItems } from "./top-bar";
import { stripCards } from "./path-strip";
import { formatRoute, parseRoute } from "./router";
import { emptyHome, pathCounts } from "../home/store";
import { EXPERIMENTS } from "../lab/experiments";

const LISTED = ["hall", "kadikoy"];
const isListed = (s: string) => LISTED.includes(s);
const hrefs = (xs: readonly { href: string | null }[]) => xs.map((x) => x.href ?? "");
const finishedMaps = { ...emptyHome(), ran: [...LISTED], experiments: EXPERIMENTS.map((x) => x.id) };

describe("with CODE_AREA off no link goes to #/code", () => {
  it("the Nav, the hero buttons and the Path_Strip, for an empty and a nearly finished visitor", () => {
    for (const home of [emptyHome(), finishedMaps]) {
      const strip = stripCards(pathCounts(home, LISTED, [], false), "#/map/hall/lab");
      const all = [
        ...hrefs(navItems(home, isListed, false)),
        ...hrefs(heroButtons("hall", false)),
        ...strip.flatMap((c) => (c.link ? [c.link.href ?? ""] : [])),
      ];
      expect(all.filter((h) => h.startsWith("#/code"))).toEqual([]);
      expect(strip).toHaveLength(2);
    }
  });
  it("#/code and #/code/<id> are unknown routes, so they show the Choose_Scene", () => {
    expect(parseRoute("#/code", false)).toEqual({ scene: "choose" });
    expect(parseRoute("#/code/ring", false)).toEqual({ scene: "choose" });
  });
});

describe("with CODE_AREA on the links are there", () => {
  it("one in the Nav, one in the hero, and the Path_Strip sends step 3 to the code area", () => {
    expect(hrefs(navItems(emptyHome(), isListed, true))).toContain("#/code");
    expect(hrefs(heroButtons("hall", true))).toContain("#/code");
    const strip = stripCards(pathCounts(finishedMaps, LISTED, [], true), "#/map/hall/lab");
    expect(strip[2].link?.href).toBe("#/code");
    expect(parseRoute("#/code/ring", true)).toEqual({ scene: "code", item: "ring" });
    expect(formatRoute({ scene: "code", item: null })).toBe("#/code");
  });
});
