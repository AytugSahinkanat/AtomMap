// Boot and routing (experience spec, Requirements 1, 4 and 23).
//
// The Choose_Scene shows at once and the simulator loads in the background: the cards need
// only the map files, not the worker. The run button waits for the worker (state.ready).
// `#/results` (What we measured) keeps working without the worker and never starts it.

import "./style.css";
import { buffer, createClient, doneCompetitors, type WorkerClient } from "./client";
import { applyLoadProgress, onFinished, state, update } from "./state";
import { plainError } from "./screens/loading";
import { createMapScreen, type FlowScene, type MapScreen } from "./screens/map";
import { createMeasuredPage } from "./screens/results";
import { createChooseScene, LAB_VARIANT } from "./scenes/choose";
import { createHomePage } from "./scenes/home-page";
import { createHowPage } from "./scenes/how-page";
import type { ContentPage } from "./scenes/content-page";
import { isListed, mapEntry } from "./scenes/maps";
import { formatRoute, isMapSlug, resolveRoute, type MapSlug, type PageId, type Route } from "./scenes/router";
import { clearSwitcherChoice, takeOpenSource } from "./scenes/map-switcher";
import { createStage } from "./scenes/stage";
import { createPageHost } from "./scenes/page-host";
import { PAGES } from "./scenes/page-model";
import { createSidePanel } from "./scenes/side-panel";
import { playEnter, prefersReducedMotion } from "./scenes/transitions";
import { playEntrance } from "./lab/entrance";
import { playMapEntrance } from "./scenes/map-entrance";
import { mapWayIn, playsMapEntrance, type MapWayInDeps } from "./scenes/map-way-in";
import { labWayIn, type LabWayInDeps } from "./lab/lab-way-in";
import { createCodeArea, type CodeArea } from "./code/code-area";
import { browserHome, loadHome, recordExperiment, recordRun, saveHome } from "./home/store";

const root = document.getElementById("app") ?? document.body;
const stage = createStage();

// ---- the worker: started the first time the app (not the results page) is shown ----
let client: WorkerClient | null = null;
let flow: MapScreen | null = null;

function startWorker(): void {
  if (client) return;
  client = createClient({
    onLoadProgress: (p) => applyLoadProgress(p),
    onRunEvent: () => flow?.run.wake(),
    onCompetitorDone: (name) => flow?.competitorDone(name),
    onResult: (result) => flow?.run.result(result),
    onReady: () => update({ ready: true, loadPercent: 100, loadError: null }),
    onError: (e) => {
      // Before the simulator is ready, an error is a loading error: shown next to the run button.
      if (!state.ready) {
        update({ loadError: plainError(e) });
        return;
      }
      // A run error goes to the Run_Scene (or the lab), with its back button.
      if (flow?.scene === "run" || flow?.scene === "lab") flow.run.error(e);
    },
  });
}

/**
 * The code area runs its own Python (code spec, Requirement 2.3): two Pyodides never run at once,
 * so entering it terminates the map Worker. The map scenes start it again (startWorker in route).
 */
function stopWorker(): void {
  if (!client) return;
  client.terminate();
  client = null;
  buffer.length = 0;
  for (const k of Object.keys(doneCompetitors)) delete doneCompetitors[k];
  update({ ready: false, loadPercent: 0, loadStage: null, loadError: null });
}
/**
 * The back button during a run (Requirement 1.5): the worker cannot stop a run halfway, so it is
 * replaced. The old one is terminated at once, a new one loads (the run button shows its percent
 * again), and nothing of the stopped run reaches the page.
 */
function restartWorker(): void {
  if (!client) return;
  client.terminate();
  client = null;
  buffer.length = 0;
  for (const k of Object.keys(doneCompetitors)) delete doneCompetitors[k];
  update({ ready: false, loadPercent: 0, loadStage: null, loadError: null });
  startWorker();
}

// ---- the scenes ----
type Top = "none" | "page" | "flow" | "code";
let top: Top = "none";
/** True while the router itself changes the flow, so the flow's own scene hooks stay quiet. */
let routing = false;
/** The code area, made the first time #/code is opened. */
let code: CodeArea | null = null;
/** The scene element on screen now (it fades out on a scene change). */
function topEls(): HTMLElement[] {
  if (top === "page") return [host.el];
  if (top === "flow" && flow) return [flow.el];
  if (top === "code" && code) return [code.el];
  return [];
}
/** Leave the code area: its Python is terminated (Requirement 2.3). */
function leaveCode(): void {
  if (top !== "code" || !code) return;
  code.leave();
  document.documentElement.classList.remove("code-open");
}
/** A card was just clicked: its preview grows into the map box. */
let fromCard: { slug: MapSlug; canvas: HTMLCanvasElement; rect: DOMRect } | null = null;

const choose = createChooseScene({
  onOpen: (slug, canvas) => {
    if (stage.locked) return;
    fromCard = { slug, canvas, rect: canvas.getBoundingClientRect() };
    location.hash = formatRoute({ scene: "map", map: slug });
  },
});

// The four Content_Pages are made once and kept; the Page_Host mounts one at a time in the Stage.
const pages: Record<PageId, ContentPage> = {
  home: createHomePage(),
  how: createHowPage(),
  maps: choose,
  // The page "Choose a map for the lab": a card opens that map's lab with the lab entrance.
  labpick: createChooseScene(
    {
      onOpen: (slug) => {
        if (stage.locked) return;
        location.hash = formatRoute({ scene: "lab", map: slug });
      },
    },
    LAB_VARIANT,
  ),
  measured: createMeasuredPage(),
};
const host = createPageHost({
  stage,
  pages,
  panel: createSidePanel({ isListed: (s) => isMapSlug(s) && isListed(s) }),
  announce: Object.fromEntries(PAGES.map((p) => [p.id, p.announce])) as Record<PageId, string>,
});

function titleOf(slug: MapSlug): string {
  return mapEntry(slug)?.title ?? "the map";
}

const ANNOUNCE: Record<FlowScene, string> = { map: "Read the map", run: "Run", results: "Results", lab: "The lab" };

function ensureFlow(): MapScreen {
  if (flow) return flow;
  let prepared: ReturnType<typeof stage.prepare> | null = null;
  let entering: HTMLElement[] = [];
  const f = createMapScreen({
    locked: () => stage.locked,
    start: (payload) => client?.start(payload),
    // Only a run still in the worker needs a new worker; a finished one is just left.
    cancel: () => {
      if (client?.busy) restartWorker();
    },
    onFinished: (result) => {
      onFinished(result);
      saveHome(browserHome(), recordRun(loadHome(browserHome()), f.slug));
    },
    onExperiment: (id) => saveHome(browserHome(), recordExperiment(loadHome(browserHome()), id)),
    openLab: () => {
      if (stage.locked || f.scene !== "results") return;
      labPushed = true;
      location.hash = formatRoute({ scene: "lab", map: f.slug });
    },
    leaveLab: () => leaveLabRoute(),
    sceneWillChange: (from, to) => {
      if (routing) return;
      const before = f.parts(from);
      const after = f.parts(to);
      prepared = stage.prepare(before.filter((p) => !after.includes(p)));
      entering = after.filter((p) => !before.includes(p));
    },
    sceneDidChange: (to) => {
      if (routing) return;
      // The address follows the scene: a run is a new entry (back stops it), results replace it.
      const want = formatRoute({ scene: to, map: f.slug });
      if (to === "run") {
        if (location.hash !== want) location.hash = want;
      } else if (location.hash !== want) {
        replaceHash(want);
      }
      stage.setStep(to === "lab" ? null : to);
      const finish = prepared;
      prepared = null;
      void finish?.(entering, f.heading(), `${ANNOUNCE[to]}: ${titleOf(f.slug)}`);
    },
  });
  flow = f;
  return f;
}

/**
 * The lab (experience spec, Requirement 15): the entrance plays over the scene on screen, the flow
 * switches to the lab underneath once the screen is the lab colour, and the panels come in.
 * Reduced motion: the lab appears at once.
 */
let labPushed = false;
/** What the entrance does under the cover when the lab is reached from outside the flow. Built once. */
const labDeps: LabWayInDeps = {
  leaveCode: () => leaveCode(),
  selectMap: (slug) => {
    routing = true;
    ensureFlow().select(slug);
    routing = false;
  },
  clearHost: () => host.clear(),
  mount: () => stage.slot.replaceChildren(ensureFlow().el),
  setTop: (t) => {
    top = t;
  },
  setChrome: (on) => stage.setChrome(on),
  takeOpenSource: (slug, card) => takeOpenSource(slug, card),
  enterLab: () => {
    routing = true;
    ensureFlow().enterLab();
    routing = false;
  },
  setStep: (step) => stage.setStep(step),
};
function openLab(f: MapScreen, outside?: MapSlug): Promise<void> {
  if (outside) fromCard = null;
  return stage.hold(async () => {
    await playEntrance(
      outside
        ? labWayIn(labDeps, outside)
        : () => {
            routing = true;
            f.enterLab();
            routing = false;
            stage.setStep(null);
          },
    );
    stage.focusAndAnnounce(f.heading(), `The lab: ${titleOf(f.slug)}`);
    if (!prefersReducedMotion()) await playEnter(f.parts("lab"));
  }, 2800);
}
/** Leave the lab: its panels fade out and the Results_Scene (or the Map_Scene) comes back in. */
async function closeLab(f: MapScreen, to?: "map"): Promise<void> {
  const prepared = stage.prepare(f.parts("lab"));
  routing = true;
  const went = f.exitLab(to);
  routing = false;
  replaceRoute({ scene: went, map: f.slug });
  stage.setStep(went);
  const enter = went === "results" ? f.parts("results") : [f.mapBox, ...f.parts("map")];
  await prepared(enter, went === "results" ? f.openLabButton : f.heading(), `${ANNOUNCE[went]}: ${titleOf(f.slug)}`);
}
function leaveLabRoute(): void {
  if (stage.locked || flow?.scene !== "lab") return;
  if (labPushed) {
    // The lab was opened with the button: back is the way out, so the history stays as it was.
    labPushed = false;
    history.back();
    return;
  }
  replaceRoute({ scene: "results", map: flow.slug });
  void route();
}

/** The address the router has handled last (an address change to it again is no news). */let lastHash: string | null = null;

function replaceHash(hash: string): void {
  history.replaceState(null, "", hash);
  lastHash = location.hash;
}

function replaceRoute(r: Route): void {
  replaceHash(formatRoute(r));
}

function mountApp(): void {
  if (stage.el.parentElement !== root) root.replaceChildren(stage.el);
}

const ANNOUNCE_PAGE: Record<PageId, string> = Object.fromEntries(PAGES.map((p) => [p.id, p.announce])) as Record<PageId, string>;

/** From a Scene (or the code area) to a Content_Page: the scene transition, the host mounts the page. */
function showPage(id: PageId): Promise<void> {
  const f = flow;
  return stage.swap({
    exit: topEls(),
    apply: () => {
      leaveCode();
      if (f && f.scene === "run") {
        routing = true;
        f.stopRun();
        routing = false;
      }
      if (f && f.scene === "lab") {
        routing = true;
        f.exitLab("map");
        routing = false;
      }
      document.documentElement.classList.remove("lab-open");
      document.documentElement.classList.add("ground");
      stage.slot.replaceChildren(host.el);
      top = "page";
      stage.setStep(null);
      stage.setChrome(true);
      host.showNow(id, false);
    },
    enter: () => pages[id].enterParts(),
    heading: () => pages[id].h1() ?? pages[id].el,
    announce: ANNOUNCE_PAGE[id],
  });
}

/** What the map entrance does under the cover (see map-way-in.ts). */
function mapDeps(f: MapScreen): MapWayInDeps {
  return {
    leaveCode: () => leaveCode(),
    selectMap: (slug) => {
      routing = true;
      f.select(slug);
      routing = false;
    },
    clearHost: () => host.clear(),
    mount: () => stage.slot.replaceChildren(f.el),
    setTop: (t) => {
      top = t;
    },
    setStep: (s) => stage.setStep(s),
    setChrome: (on) => stage.setChrome(on),
    toTop: () => window.scrollTo({ top: 0, left: 0, behavior: "instant" }),
    relayout: () => f.relayout(),
  };
}
async function openMap(slug: MapSlug): Promise<void> {  const f = ensureFlow();
  const card = fromCard && fromCard.slug === slug && top === "page" && host.current() === "maps" ? fromCard : null;
  fromCard = null;
  // Where the map was opened from: a card, the Map_Switcher or an address. The Map_Opening plays
  // after the transition, only for a card or the switcher (Requirement 35.4).
  const source = takeOpenSource(slug, card !== null);
  // From outside the flow with no card under the click, the map entrance plays first and the map scene is
  // put in place under its cover. A card keeps its Container_Transform; inside the flow nothing plays.
  if (playsMapEntrance({ top, card: card !== null, lab: false, reducedMotion: prefersReducedMotion() })) {
    await stage.hold(async () => {
      await playMapEntrance(titleOf(slug), mapWayIn(mapDeps(f), slug));
      stage.focusAndAnnounce(f.heading(), `${ANNOUNCE.map}: ${titleOf(slug)}`);
      await playEnter([f.mapBox, ...f.parts("map")]);
    }, 2800);
    f.playOpening(slug, source);
    return;
  }
  await stage.swap({
    exit: topEls(),
    apply: () => {
      leaveCode();
      routing = true;
      f.select(slug);
      routing = false;
      host.clear();
      stage.slot.replaceChildren(f.el);
      top = "flow";
      stage.setStep("map");
      stage.setChrome(false);
      window.scrollTo({ top: 0, left: 0, behavior: "instant" }); // a new scene starts at the top
    },
    afterApply: () => f.relayout(),
    // With the container transform the map box grows from the card; otherwise it comes in too.
    enter: () => (card ? f.parts("map") : [f.mapBox, ...f.parts("map")]),
    heading: () => f.heading(),
    announce: `${ANNOUNCE.map}: ${titleOf(slug)}`,
    container: card ? { from: card.canvas, rect: card.rect, to: () => f.mapBox } : undefined,
  });
  f.playOpening(slug, source);
}

async function route(): Promise<void> {
  if (stage.locked) {
    // Applied when the transition ends: only the latest address counts.
    stage.whenUnlocked(() => void route());
    return;
  }
  const hash = location.hash;
  lastHash = hash;
  const resolved = resolveRoute(hash, isListed);
  const r = resolved.route;
  // A Map_Switcher choice that did not lead to a map (the address went elsewhere) is dropped.
  if (r.scene === "home" || r.scene === "how" || r.scene === "choose" || r.scene === "labpick" || r.scene === "measured" || r.scene === "code") clearSwitcherChoice();
  // Page_Ground (Requirement 27): only the Choose_Scene and the Results_Page have it.
  if (r.scene !== "home" && r.scene !== "how" && r.scene !== "choose" && r.scene !== "labpick" && r.scene !== "measured") document.documentElement.classList.remove("ground");
  if (r.scene === "code") {
    await showCode(r.item);
    return;
  }
  // Python of the code area goes off before the map Worker starts: never two at once.
  leaveCode();
  // The Worker starts in the background for every page but the Measured_Page, which never needs it.
  if (r.scene !== "measured") {
    startWorker();
    ensureFlow();
  }
  mountApp();
  if (r.scene === "home" || r.scene === "how" || r.scene === "choose" || r.scene === "labpick" || r.scene === "measured") {
    if (resolved.canonical !== null) replaceHash(resolved.canonical);
    const id: PageId = r.scene === "choose" ? "maps" : r.scene;
    if (top === "page") {
      // Content to content: the Page_Transition (also for back and forward). The latest request wins.
      host.request(id);
    } else {
      await showPage(id);
    }
    return;
  }
  const f = ensureFlow();
  if (top !== "flow" || f.slug !== r.map) {
    // The lab's own address opens the lab with the entrance first (Requirement 15.1): the map is
    // chosen under the cover, so the plain map scene is never shown.
    if (r.scene === "lab") {
      labPushed = false;
      await openLab(f, r.map);
      return;
    }
    await openMap(r.map);
    // A run or results address without a run of this visit shows the Map_Scene (Requirement 1.4).
    if (r.scene !== "map") replaceRoute({ scene: "map", map: r.map });
    return;
  }
  if (r.scene === "lab") {
    if (f.scene === "results" || f.scene === "map") await openLab(f);
    else if (f.scene === "run") replaceRoute({ scene: "run", map: r.map });
    return;
  }
  if (f.scene === "lab") {
    // Back, "Leave the lab", Escape or a typed address: the lab closes first.
    labPushed = false;
    await closeLab(f, r.scene === "map" ? "map" : undefined);
    return;
  }
  if (r.scene === "map") {
    if (f.scene === "run") f.stopRun(); // the back button during a run (Requirement 1.5)
    else if (f.scene === "results") f.showMap();
    return;
  }
  if (r.scene !== f.scene) replaceRoute({ scene: f.scene, map: r.map });
}

/** The code area (code spec): the map Worker stops, the Power_Screen comes first. */
async function showCode(itemId: string | null): Promise<void> {
  const f = flow;
  if (f?.scene === "run") {
    routing = true;
    f.stopRun();
    routing = false;
  }
  if (f?.scene === "lab") {
    routing = true;
    f.exitLab("map");
    routing = false;
    labPushed = false;
  }
  stopWorker();
  document.documentElement.classList.remove("lab-open");
  mountApp();
  const area = (code ??= createCodeArea());
  const item = area.open(itemId);
  // An unknown id opens #/code and replaces the address (Requirement 1.1).
  if (itemId !== null && itemId !== item.id) replaceRoute({ scene: "code", item: null });
  if (top === "code") return;
  await stage.swap({
    exit: topEls(),
    apply: () => {
      host.clear();
      stage.slot.replaceChildren(area.el);
      top = "code";
      stage.setStep(null);
      stage.setChrome(false);
      document.documentElement.classList.add("code-open");
    },
    enter: () => [area.el],
    heading: () => area.heading(),
    announce: "Code area",
  });
}
function onAddress(): void {
  if (location.hash === lastHash) return;
  void route();
}
window.addEventListener("hashchange", onAddress);
window.addEventListener("popstate", onAddress);
void route();
