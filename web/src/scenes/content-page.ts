// What the Page_Host needs from a Content_Page (pages spec, design "Page components"). Types only.

import type { Section } from "./page-model";
import type { PageId } from "./router";

export interface ContentPage {
  id: PageId;
  /** The page's root, mounted in the page slot. */
  el: HTMLElement;
  /** The one Page_Heading, focusable (tabindex -1). */
  h1(): HTMLElement | null;
  /** The Page_Sections now. */
  sections(): Section[];
  /** The sections changed (the Measured_Page after its data loads). */
  onSections(cb: () => void): void;
  /** Tab sections: the selection changed. */
  onActive(cb: (id: string) => void): void;
  /** Tab sections: select, scroll to the tab bar, focus the tab. */
  goTo(s: Section): void;
  /** After mounting: refresh data and resume what paused in `hide()`. */
  show(): void;
  /** Before removal: pause what runs (the hero replay). */
  hide(): void;
  /** The Measured_Page: its data has loaded. */
  ready?: Promise<void>;
  /** Parts that come in when a Scene change brings the page. */
  enterParts(): HTMLElement[];
}
