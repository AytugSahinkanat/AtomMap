// Lab ways in (the owner's decision of 2 December): inside a map the Lab is that map's lab; from anywhere
// else it is the page "Choose a map for the lab" (#/lab), and a card there opens that map's lab.
import { describe, expect, it } from "vitest";
import { LAB_VARIANT, MAPS_VARIANT } from "./choose";
import { footerColumns } from "./footer";
import { heroButtons } from "./hero";
import { pageList, PAGES, sectionsFor } from "./page-model";
import { stripCards } from "./path-strip";
import { formatRoute, LAB_PICK_HASH, parseRoute, resolveRoute } from "./router";
import { labMapOf, navItems } from "./top-bar";
import { pathCounts } from "../home/store";
import { emptyHome } from "../home/store";
import { GROUPS } from "./map-tabs";

const listed = () => true;
const labHref = (hash: string): string => navItems(labMapOf(parseRoute(hash, true), listed), true).find((i) => i.part === "lab")!.href;

describe("the Lab from inside a map", () => {
  it("opens that map's lab from the map, the run, the results and the lab, also before any run", () => {
    for (const slug of ["hall", "kadikoy", "your-map", "today"]) {
      for (const scene of ["", "/run", "/results", "/lab"]) expect(labHref(`#/map/${slug}${scene}`), `${slug}${scene}`).toBe(`#/map/${slug}/lab`);
    }
  });
});

describe("the Lab from anywhere else", () => {
  it("top nav on a page that is not a map goes to #/lab", () => {
    for (const hash of ["#/", "#/maps", "#/how", "#/results", "#/code", "#/lab"]) expect(labHref(hash), hash).toBe("#/lab");
  });
  it("the footer Lab goes to #/lab", () => {
    expect(footerColumns(true)[0].links.find((l) => l.label === "Lab")!.href).toBe("#/lab");
  });
  it("the home page's lab button goes to #/lab", () => {
    expect(heroButtons(true).find((b) => b.id === "lab")!.href).toBe("#/lab");
  });
  it("the path strip's lab card goes to #/lab", () => {
    const cards = stripCards(pathCounts({ ...emptyHome(), ran: ["hall"] }, ["hall"], [], false), LAB_PICK_HASH);
    expect(cards.find((c) => c.link?.href === LAB_PICK_HASH)).toBeDefined();
    expect(LAB_PICK_HASH).toBe("#/lab");
  });
  it("a plain #/lab address is the choose page and is kept as it is", () => {
    expect(parseRoute("#/lab")).toEqual({ scene: "labpick" });
    expect(formatRoute({ scene: "labpick" })).toBe("#/lab");
    expect(resolveRoute("#/lab", listed)).toEqual({ route: { scene: "labpick" }, canonical: null });
  });
});

describe("the page Choose a map for the lab", () => {
  it("has its own heading and ids, and the same tabs as the maps page", () => {
    expect(LAB_VARIANT.title).toBe("Choose a map for the lab");
    expect(PAGES.find((p) => p.id === "labpick")).toMatchObject({ label: "Lab", href: "#/lab", h1: LAB_VARIANT.title });
    expect(LAB_VARIANT.prefix).not.toBe(MAPS_VARIANT.prefix);
    expect(LAB_VARIANT.headingId).not.toBe(MAPS_VARIANT.headingId);
    const ctx = { shownGroups: GROUPS.map((g) => g.id), steps: [], measured: null };
    expect(sectionsFor("labpick", ctx)).toEqual(sectionsFor("maps", ctx));
  });
  it("marks Lab as the current part of the Nav list", () => {
    expect(pageList("labpick", true).filter((l) => l.current).map((l) => l.part)).toEqual(["lab"]);
  });
  it("names the lab in the card's accessible name", () => {
    expect(LAB_VARIANT.openLabel("Kadıköy")).toBe("Open the lab of Kadıköy");
    expect(MAPS_VARIANT.openLabel("Kadıköy")).toBe("Open Kadıköy");
  });
});