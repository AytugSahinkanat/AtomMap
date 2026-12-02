// The one list of links to another origin (look spec, Requirement 5.6). The Top_Bar and the footer
// read it; nothing else in the app links away, and a test checks that every `https:` link in the DOM
// is in this list. They are plain links: the page makes no request to these hosts.
import { CITATION } from "../scoreboard-model";

export const REPO = "https://github.com/AytugSahinkanat/AtomMap";
/** Outside links open in a new tab and never hand the opener over. */
export const OUTSIDE_REL = "noopener noreferrer";

export type OutsideId = "source" | "readme" | "engine" | "method" | "kiro" | "built-with-kiro" | "license";
export interface OutsideLink {
  id: OutsideId;
  label: string;
  href: string;
}

/** The DOI of the citation the Measured_Page prints ("... doi:10.1103/nh3b-1wv5"). Null when the constant has none. */
export function paperDoi(citation: string = CITATION): string | null {
  const m = /doi:(\S+)/.exec(citation);
  return m ? m[1].replace(/[.,;]+$/, "") : null;
}
/** The paper link of the method label. The citation must have a DOI: there is no other address to fall back to, so a citation without one throws (a test fails if the real one has none). */
export function paperHref(citation: string = CITATION): string {
  const doi = paperDoi(citation);
  if (doi === null) throw new Error("the citation has no doi, so the paper has no link");
  return `https://doi.org/${doi}`;
}

export const OUTSIDE_LINKS: readonly OutsideLink[] = [
  { id: "source", label: "Source code ↗", href: REPO },
  { id: "readme", label: "Read the README ↗", href: `${REPO}#readme` },
  { id: "engine", label: "Use the engine with your own data ↗", href: `${REPO}#use-the-engine-with-your-own-data` },
  { id: "method", label: "The method: qReduMIS, Schuetz et al. (Phys. Rev. Research, 2026) ↗", href: paperHref() },
  { id: "kiro", label: "Specs, steering and hooks ↗", href: `${REPO}/tree/main/.kiro` },
  { id: "built-with-kiro", label: "Built with Kiro ↗", href: `${REPO}#built-with-kiro` },
  { id: "license", label: "MIT License ↗", href: `${REPO}/blob/main/LICENSE` },
];
/** The short label of the Top_Bar's link to the same repository. */
export const TOP_SOURCE_LABEL = "Source ↗";

export function outsideLink(id: OutsideId): OutsideLink {
  const l = OUTSIDE_LINKS.find((x) => x.id === id);
  if (!l) throw new Error(`no outside link ${id}`);
  return l;
}

/** The year of the copyright line. A test compares it with the LICENSE file. */
export const COPYRIGHT_YEAR = 2026;

/** An anchor that goes to another origin: new tab, no opener. */
export function outsideAnchor(link: OutsideLink, label: string = link.label): HTMLAnchorElement {
  const a = document.createElement("a");
  a.href = link.href;
  a.target = "_blank";
  a.rel = OUTSIDE_REL;
  a.textContent = label;
  return a;
}
