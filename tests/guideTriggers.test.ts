import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  tutorialSchemeFor,
  TUTORIAL_EDITION,
  TUTORIAL_PAGES,
  TUTORIAL_STORAGE_KEY,
  tutorialButtonCaps,
  tutorialControlsFor,
  TutorialGate,
  loadTutorialProgress,
  tutorialPageIndex,
  type TutorialButtonAction,
  type TutorialInputScheme,
  type TutorialPageId,
} from '../src/config/tutorial';
import { EventBus } from '../src/engine/EventBus';
import {
  CONTROLS_STORAGE_KEY,
  controlDefaults,
  type ControlActionName,
  effectiveTable,
  parseControlModel,
  scrubModeInForce,
  type ScrubMode,
} from '../src/engine/controls/controlBindings';
import { type GuideEnv, guideOpensOn, type GuidePlatform } from '../src/engine/controls/controlsGuide';
import type { PadFamily } from '../src/engine/controls/padGlyphs';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { CompanionHubOverlay } from '../src/ui/CompanionHubOverlay';
import { legendContext, tutorialKeycaps, webScrubMode } from '../src/ui/controlLabels';
import { buildTutorialRowsHtml, tutorialHintsDrawn } from '../src/ui/TutorialOverlay';

// DESIGN-212 lane G: the How to Play guide triggers on every platform and input, and its cards show
// the 2.12 keys and the scrub mode in force for the input in use. The vectors are shared with the
// native app (tests/fixtures/tutorialGuide.json; GuideTriggersTests.swift).

const ROOT = join(__dirname, '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');

interface HintVector { caps: string[]; label: string; optional?: boolean }
interface KeycapCase {
  name: string;
  stored: string | null;
  scheme: 'keys' | 'pad';
  family: PadFamily;
  labels: Record<string, string>;
  clear?: Partial<Record<'kbm' | 'pad', ControlActionName[]>>;
  expect: { dive: { caps: string[]; label: string }[]; move: string[]; floss: string[]; surge: string[]; scan: string[]; pause: string[] };
}
interface GateStep { op: 'enterHome' | 'dismissOffer' | 'markOpened'; visible: boolean; offers: number; opened: boolean }
const fixture = JSON.parse(read('tests/fixtures/tutorialGuide.json')) as {
  hints: { page: TutorialPageId; scheme: TutorialInputScheme; scrubMode: ScrubMode; expect: HintVector[] }[];
  buttonCaps: { action: TutorialButtonAction; scrubMode: ScrubMode; expect: string[] }[];
  inUse: { name: string; env: Partial<GuideEnv> & { platform: GuidePlatform }; expect: TutorialInputScheme }[];
  gate: { name: string; start: { offers: number; opened: boolean }; launches: GateStep[][] }[];
  edition: number;
  keycaps: KeycapCase[];
};

const page = (id: TutorialPageId) => TUTORIAL_PAGES[tutorialPageIndex(id)];

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
}

describe('A52: the guide cards follow the scrub mode in force (fixture hints, buttonCaps)', () => {
  it.each(fixture.hints.map((c) => [`${c.page} ${c.scheme} ${c.scrubMode}`, c] as const))('%s', (_n, c) => {
    const got = tutorialControlsFor(page(c.page), c.scheme, c.scrubMode).map((h) => ({
      caps: [...(h.caps ?? [])],
      label: h.label,
      optional: h.optional === true,
    }));
    expect(got).toEqual(c.expect.map((h) => ({ caps: h.caps, label: h.label, optional: h.optional === true })));
  });

  it.each(fixture.buttonCaps.map((c) => [`${c.action} ${c.scrubMode}`, c] as const))('controls card %s', (_n, c) => {
    expect(tutorialButtonCaps(c.action, c.scrubMode)).toEqual(c.expect);
  });

  it('adds no new words: every label is already in the English catalog', () => {
    const english = new Set(JSON.parse(read('src/i18n/strings.en.json')) as string[]);
    const labels = new Set(fixture.hints.flatMap((c) => c.expect.map((h) => h.label)));
    for (const label of labels) expect(english.has(label), label).toBe(true);
    const pending = read('src/config/controlsCopyPending.ts');
    for (const label of ['Scrubs while you move', 'Tap on, tap off', 'Auto-scrub on/off']) expect(pending).not.toContain(`'${label}'`);
  });

  it('every scheme and mode leaves no picture card blank', () => {
    for (const p of TUTORIAL_PAGES) {
      if (p.rows || p.buttonRows) continue;
      for (const scheme of ['touch', 'mouse', 'keys', 'pad'] as const)
        for (const mode of ['hold', 'toggle', 'auto'] as const)
          expect(tutorialControlsFor(p, scheme, mode).filter((h) => !h.optional).length, `${p.id}/${scheme}/${mode}`).toBeGreaterThan(0);
    }
  });
});

describe('A53: the keycaps the guide draws from a v2 table (fixture keycaps)', () => {
  it('the drawn hints and the rows take Swap sticks from the caller, with no default (F5.4)', () => {
    expect(tutorialHintsDrawn.length).toBe(5);
    expect(tutorialKeycaps.length).toBe(4);
    // buildTutorialRowsHtml(page, scheme, scrubMode, swapSticks, legend = live): four before the default.
    expect(buildTutorialRowsHtml.length).toBe(4);
  });

  it.each(fixture.keycaps.map((c) => [c.name, c] as const))('%s', (_n, c) => {
    const model = parseControlModel(c.stored, 'v2');
    const table = effectiveTable(model, 'web', 'v2');
    for (const [cls, actions] of Object.entries(c.clear ?? {}) as ['kbm' | 'pad', ControlActionName[]][]) for (const a of actions) table[cls][a] = [];
    const legend = legendContext({
      table,
      scheme: 'wasd',
      family: c.family,
      labels: c.labels,
      defaults: controlDefaults('lsemi', 'web'),
    });
    const mode = webScrubMode(c.scheme, memoryStorage(c.stored === null ? {} : { [CONTROLS_STORAGE_KEY]: c.stored }), 'v2');
    expect(mode).toBe(c.scheme === 'pad' ? model.padScrubMode : model.scrubMode);
    expect(tutorialHintsDrawn(page('dive'), c.scheme, mode, model.swapSticks, legend)).toEqual(c.expect.dive.map((h) => ({ keys: h.caps, label: h.label })));
    expect(tutorialKeycaps(tutorialButtonCaps('move', mode), c.scheme, legend, model.swapSticks)).toEqual(c.expect.move);
    for (const tool of ['floss', 'surge', 'scan'] as const) {
      expect(tutorialHintsDrawn(page(tool), c.scheme, mode, model.swapSticks, legend).flatMap((h) => h.keys), tool).toEqual(c.expect[tool]);
    }
    expect(tutorialKeycaps(tutorialButtonCaps('pause', mode), c.scheme, legend, model.swapSticks)).toEqual(c.expect.pause);
    // The controls card's move row draws the same keycaps.
    const rows = buildTutorialRowsHtml(page('buttons'), c.scheme, mode, model.swapSticks, legend);
    const moveRow = rows.split('</li>')[0];
    expect((moveRow.match(/<kbd [^>]*>([^<]*)<\/kbd>/g) ?? []).map((k) => k.replace(/<[^>]+>/g, ''))).toEqual(
      c.expect.move.map((k) => k.replace(/&/g, '&amp;').replace(/'/g, '&#39;'))
    );
  });

  it('one stored value gives the keys card the keyboard mode and the pad card the controller mode', () => {
    const storage = memoryStorage({ [CONTROLS_STORAGE_KEY]: '{"v":1,"scrubMode":"toggle","padScrubMode":"auto"}' });
    expect(webScrubMode('keys', storage, 'v2')).toBe('toggle');
    expect(webScrubMode('pad', storage, 'v2')).toBe('auto');
    const none = memoryStorage();
    expect(webScrubMode('keys', none, 'v2')).toBe('auto');
    expect(webScrubMode('pad', none, 'v2')).toBe('hold');
    expect(webScrubMode('keys', none, 'legacy')).toBe('hold');
  });
});

describe('A54, F5.1: the guide opens on the Controls screen\'s input (fixture inUse)', () => {
  // Unset fields: a desktop web browser that has seen nothing; iPhone and iPad have both sections.
  const inUseEnv = (e: Partial<GuideEnv> & { platform: GuidePlatform }): GuideEnv => {
    const ios = e.platform === 'iphone' || e.platform === 'ipad';
    return {
      coarse: false, fine: true, maxTouchPoints: 0, keyboardSeen: false, padName: null, lastGameplayInput: null,
      iosKeyboard: ios, iosController: ios, padActive: false, touchSeen: false, ...e,
    };
  };
  it('has the phantom and the iPad-with-keyboard cases', () => {
    expect(fixture.inUse.length).toBeGreaterThanOrEqual(10);
    expect(fixture.inUse.some((c) => c.env.padName === 'Phantom' && c.expect === 'touch')).toBe(true);
    expect(fixture.inUse.some((c) => c.env.platform === 'ipad' && c.env.keyboardSeen && c.expect === 'keys')).toBe(true);
  });
  it.each(fixture.inUse.map((c) => [c.name, c] as const))('%s', (_n, c) => {
    expect(tutorialSchemeFor(guideOpensOn(inUseEnv(c.env)))).toBe(c.expect);
  });
});

describe('A55: the Home offer triggers on every platform and input (fixture gate)', () => {
  it.each(fixture.gate.map((c) => [c.name, c] as const))('%s', (_n, c) => {
    const storage = memoryStorage({
      [TUTORIAL_STORAGE_KEY]: JSON.stringify({ ...c.start, edition: TUTORIAL_EDITION }),
    });
    for (const launch of c.launches) {
      const gate = new TutorialGate(storage);
      for (const step of launch) {
        gate[step.op]();
        expect(gate.isOfferVisible(), step.op).toBe(step.visible);
        expect(gate.getProgress()).toEqual({ offers: step.offers, opened: step.opened });
      }
      const saved = storage.getItem(TUTORIAL_STORAGE_KEY);
      if (saved && JSON.parse(saved).offers > c.start.offers) expect(JSON.parse(saved).edition).toBe(TUTORIAL_EDITION);
    }
  });

  it('every Dive on the web goes through the first-Dive check, and Erase Save resets the gate', () => {
    const hub = read('src/ui/CompanionHubOverlay.ts');
    expect(hub.match(/this\.launchDive\(/g)?.length).toBe(2);
    expect(hub).toContain('this.actions.tutorialGate?.enterHome();');
    expect(hub).toMatch(/eraseBackToFirstLaunch[\s\S]*?tutorialGate\??\.reset\(\)/);
  });
});

describe('A57: the guide edition both editions use', () => {
  it('matches the fixture and the native constant', () => {
    expect(TUTORIAL_EDITION).toBe(fixture.edition);
    expect(read('native-apple/Sources/MouthLifeCore/Config/TutorialGuide.swift')).toContain(`static let edition = ${fixture.edition}`);
  });

  it('offers the guide again, once, to a player who opened an earlier edition', () => {
    for (let saved = 0; saved < fixture.edition; saved++) {
      const raw = saved === 0 ? '{"offers":3,"opened":true}' : JSON.stringify({ offers: 3, opened: true, edition: saved });
      const storage = memoryStorage({ [TUTORIAL_STORAGE_KEY]: raw });
      expect(loadTutorialProgress(storage), `edition ${saved}`).toEqual({ offers: 0, opened: false });
      const gate = new TutorialGate(storage);
      gate.enterHome();
      expect(gate.isOfferVisible(), `edition ${saved}`).toBe(true);
    }
  });
});

describe('the web guide reads the scrub mode, not a fixed table', () => {
  it('TutorialOverlay asks webScrubMode for its scheme and passes it to the cards', () => {
    const overlay = read('src/ui/TutorialOverlay.ts');
    expect(overlay).toContain('webScrubMode(this.opts.scheme)');
    expect(overlay).not.toContain('TUTORIAL_BUTTON_CAPS');
    expect(read('src/config/tutorial.ts')).not.toContain('TUTORIAL_BUTTON_CAPS');
  });
});

// ---------------------------------------------------------------- A58: the guide from Home, on a stand-in page

interface StandIn {
  innerHTML: string;
  [other: string]: unknown;
}

function standIn(): StandIn {
  const nothing = (): void => undefined;
  return {
    innerHTML: '',
    textContent: '',
    className: '',
    id: '',
    hidden: false,
    style: { setProperty: nothing, removeProperty: nothing },
    classList: { add: nothing, remove: nothing, toggle: nothing, contains: () => false },
    dataset: {},
    isConnected: true,
    setAttribute: nothing,
    removeAttribute: nothing,
    getAttribute: () => null,
    addEventListener: nothing,
    removeEventListener: nothing,
    appendChild: (child: unknown) => child,
    contains: () => false,
    remove: nothing,
    focus: nothing,
    getClientRects: () => [],
    getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }),
    querySelectorAll: () => [],
    querySelector: () => null,
  };
}

interface HubInside {
  root: unknown;
  tutorial: { go(delta: number): void } | null;
  launchDive(worldId: string): void;
}

/** The real Home screen object, never drawn; Dive is pressed on a first launch. */
function firstDive(stored: string | null, padActive: boolean) {
  const created: StandIn[] = [];
  const nothing = (): void => undefined;
  const controls = memoryStorage(stored === null ? {} : { [CONTROLS_STORAGE_KEY]: stored });
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0, getGamepads: () => [] });
  vi.stubGlobal('document', {
    createElement: () => {
      const el = standIn();
      created.push(el);
      return el;
    },
    addEventListener: nothing,
    removeEventListener: nothing,
    activeElement: null,
    documentElement: { lang: '', classList: { contains: () => false } },
  });
  vi.stubGlobal('window', {
    addEventListener: nothing,
    removeEventListener: nothing,
    innerWidth: 1280,
    innerHeight: 800,
    matchMedia: () => ({ matches: false }),
    localStorage: controls,
  });
  vi.stubGlobal('localStorage', controls);
  vi.stubGlobal('HTMLElement', class {});
  const bus = new EventBus();
  const data = new Map<string, string>();
  const saveSys = new SaveSystem(bus, { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
  saveSys.load(1_700_000_000_000);
  const gate = new TutorialGate(memoryStorage());
  gate.enterHome();
  const onLaunchArcadeWorld = vi.fn();
  // F5.1: the hub reads the shared guide env; a controller that has sent input picks the pad cards.
  const env: GuideEnv = {
    platform: 'web', coarse: false, fine: true, maxTouchPoints: 0, keyboardSeen: false,
    padName: padActive ? 'Xbox Wireless Controller' : null, lastGameplayInput: null, iosKeyboard: false, iosController: false,
    padActive, touchSeen: false,
  };
  const actions = { tutorialGate: gate, onPlayUiTap: nothing, onLaunchArcadeWorld, getGuideEnv: () => env };
  const hub = new CompanionHubOverlay(bus, saveSys, actions as unknown as ConstructorParameters<typeof CompanionHubOverlay>[2]) as unknown as HubInside;
  hub.root = standIn();
  hub.launchDive('world_1');
  const card = () => created.filter((el) => el.innerHTML.includes('tutorial-sheet')).at(-1)?.innerHTML ?? '';
  return { card, hub, onLaunchArcadeWorld };
}

const keycaps = (html: string) => (html.match(/<kbd [^>]*>([^<]*)<\/kbd>/g) ?? []).map((k) => k.replace(/<[^>]+>/g, ''));
const hintsOf = (html: string) => html.slice(html.indexOf('tutorial-hints'), html.indexOf('tutorial-dots'));

describe('A58: the first Dive from Home opens the guide with the live keys and scrub mode', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('keyboard, auto: W A S D and "Scrubs while you move", with no Space keycap', () => {
    const { card, onLaunchArcadeWorld } = firstDive('{"v":1,"scrubMode":"auto"}', false);
    const html = card();
    expect(html).toContain('id="tutorial-title" class="tutorial-title">Dive<');
    expect(keycaps(hintsOf(html))).toEqual(['W', 'A', 'S', 'D']);
    expect(html).toContain('Scrubs while you move');
    expect(html).not.toContain('>Space</kbd>');
    expect(html).not.toContain('Hold to scrub');
    expect(onLaunchArcadeWorld).not.toHaveBeenCalled();
  });

  it('keyboard, no stored value: the card shows the mode in force for this release', () => {
    const html = card0(null);
    const auto = scrubModeInForce(null) === 'auto';
    expect(html).toContain(auto ? 'Scrubs while you move' : 'Hold to scrub');
    expect(html.includes('>Space</kbd>')).toBe(!auto);
  });

  it('keyboard, a chosen Hold: Space and "Hold to scrub"', () => {
    const html = card0('{"v":1,"scrubMode":"hold","scrubModeChosen":true}');
    expect(keycaps(hintsOf(html))).toEqual(['W', 'A', 'S', 'D', 'Space']);
    expect(html).toContain('Hold to scrub');
  });

  // RT on Scrub and RB on Auto-scrub on/off, as the v2 pad table has them, so these cases read the
  // same before and after the 2.12 flip.
  const V2_PAD_SLOTS = '"padGlyphs":"xbox","pad":{"scrub":["p:7"],"toggleAutoScrub":["p:5"]}';

  it('controller, its default hold: L-Stick Move, RT "Hold to scrub", RB "Auto-scrub on/off"', () => {
    const { card } = firstDive(`{"v":1,${V2_PAD_SLOTS}}`, true);
    const html = card();
    expect(keycaps(hintsOf(html))).toEqual(['L-Stick', 'RT', 'RB']);
    expect(html).toContain('Hold to scrub');
    expect(html).toContain('Auto-scrub on/off');
  });

  it('controller, auto: L-Stick "Scrubs while you move" and RB', () => {
    const { card } = firstDive(`{"v":1,"padScrubMode":"auto",${V2_PAD_SLOTS}}`, true);
    const html = card();
    expect(keycaps(hintsOf(html))).toEqual(['L-Stick', 'RB']);
    expect(html).toContain('Scrubs while you move');
    expect(html).not.toContain('Hold to scrub');
  });

  it('the controls card\'s move row has no Space keycap under auto', () => {
    const { card, hub } = firstDive('{"v":1,"scrubMode":"auto"}', false);
    hub.tutorial?.go(2);
    const html = card();
    expect(html).toContain('id="tutorial-title" class="tutorial-title">Your controls<');
    const moveRow = html.slice(html.indexOf('<ul class="tutorial-rows">'), html.indexOf('</li>'));
    expect(keycaps(moveRow)).toEqual(['W', 'A', 'S', 'D']);
  });

  function card0(stored: string | null): string {
    return firstDive(stored, false).card();
  }
});
