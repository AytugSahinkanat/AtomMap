// The footer of the four Content_Pages (look spec, Requirement 5). The columns are a pure model
// (tested natively); the DOM is built with textContent only. Explore comes from `navItems`, so it can
// not drift from the Nav. Outside links come from the one list in links.ts.
import { browserHome, loadHome, type HomeStore } from "../home/store";
import { CODE_AREA } from "../settings";
import { CHOOSE_QUESTION } from "./choose";
import { COPYRIGHT_YEAR, OUTSIDE_LINKS, outsideAnchor, outsideLink, type OutsideId } from "./links";
import { brandMark, navItems, WORDMARK } from "./top-bar";
import { isMapSlug } from "./router";

export interface FooterLink {
  label: string;
  href: string;
  /** True for a link to another origin (new tab). */
  outside: boolean;
  /** The id in links.ts for an outside link. */
  outsideId?: OutsideId;
}
export interface FooterColumn {
  title: string;
  links: FooterLink[];
}

export const FOOTER_BRAND_TEXT = `${CHOOSE_QUESTION} Simulated atoms help with the hard part.`;
export const FOOTER_NOTE = "A simulation, no quantum hardware. Everything runs on your device and nothing is sent anywhere.";
export const FOOTER_CREDIT = `Map data © OpenStreetMap contributors (ODbL) · © ${COPYRIGHT_YEAR} · MIT License`;

function out(id: OutsideId): FooterLink {
  const l = outsideLink(id);
  return { label: l.label, href: l.href, outside: true, outsideId: id };
}

/** The three link columns, in order. Explore follows the Nav (Code only while the build has the code area on). */
export function footerColumns(
  home: Pick<HomeStore, "lastMap">,
  isListed: (slug: string) => boolean,
  codeArea: boolean,
): FooterColumn[] {
  return [
    {
      title: "Explore",
      links: navItems(home, isListed, codeArea).map((n) => ({ label: n.label, href: n.href, outside: false })),
    },
    {
      title: "Learn",
      links: [out("readme"), out("engine"), out("method")],
    },
    {
      title: "Project",
      links: [out("source"), out("kiro"), out("built-with-kiro"), out("license")],
    },
  ];
}

export interface FooterOptions {
  isListed: (slug: string) => boolean;
  codeArea?: boolean;
}
export interface Footer {
  el: HTMLElement;
  /** Read the Home_Store again (the Lab link follows the last map). */
  refresh(): void;
  /** Show or hide the footer (shown on a Content_Page only). */
  setShown(on: boolean): void;
}

export function createFooter(opts: FooterOptions): Footer {
  const codeArea = opts.codeArea ?? CODE_AREA;
  const el = document.createElement("footer");
  el.className = "site-footer";
  el.hidden = true;
  const inner = document.createElement("div");
  inner.className = "footer-in";

  const brand = document.createElement("div");
  brand.className = "footer-brand";
  const logo = document.createElement("a");
  logo.className = "app-brand footer-logo";
  logo.href = "#/";
  const word = document.createElement("span");
  word.className = "app-wordmark";
  word.textContent = WORDMARK;
  logo.append(brandMark(), word);
  const about = document.createElement("p");
  about.className = "footer-about";
  about.textContent = FOOTER_BRAND_TEXT;
  brand.append(logo, about);

  const cols = document.createElement("div");
  cols.className = "footer-cols";
  inner.append(brand, cols);

  const bottom = document.createElement("div");
  bottom.className = "footer-bottom";
  const note = document.createElement("p");
  note.className = "footer-note";
  note.textContent = FOOTER_NOTE;
  const credit = document.createElement("p");
  credit.className = "footer-credit";
  credit.textContent = FOOTER_CREDIT;
  bottom.append(note, credit);
  el.append(inner, bottom);

  function refresh(): void {
    const home = loadHome(browserHome());
    cols.replaceChildren(
      ...footerColumns(home, (s) => isMapSlug(s) && opts.isListed(s), codeArea).map((c) => {
        const nav = document.createElement("nav");
        nav.className = "footer-col";
        nav.setAttribute("aria-label", c.title);
        const title = document.createElement("p");
        title.className = "footer-title";
        title.textContent = c.title;
        const ul = document.createElement("ul");
        for (const l of c.links) {
          const li = document.createElement("li");
          let a: HTMLAnchorElement;
          if (l.outside && l.outsideId) {
            a = outsideAnchor(outsideLink(l.outsideId));
          } else {
            a = document.createElement("a");
            a.href = l.href;
            a.textContent = l.label;
          }
          a.className = "footer-link";
          li.append(a);
          ul.append(li);
        }
        nav.append(title, ul);
        return nav;
      }),
    );
  }
  refresh();
  return {
    el,
    refresh,
    setShown(on) {
      el.hidden = !on;
      if (on) refresh();
    },
  };
}

/** Every outside link the footer can show, for tests. */
export const FOOTER_OUTSIDE_IDS: readonly OutsideId[] = OUTSIDE_LINKS.map((l) => l.id);
