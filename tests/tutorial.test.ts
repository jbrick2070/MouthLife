import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  TUTORIAL_COPY,
  TUTORIAL_EDITION,
  TUTORIAL_MAX_OFFERS,
  TUTORIAL_PAGES,
  TUTORIAL_STORAGE_KEY,
  TutorialGate,
  loadTutorialProgress,
  pickTutorialInputScheme,
  recordTutorialOffered,
  recordTutorialOpened,
  shouldOfferTutorial,
  tutorialButtonCaps,
  tutorialControlsFor,
  tutorialImageNames,
  tutorialPageIndex,
  type TutorialInputScheme,
  type TutorialPageId,
} from '../src/config/tutorial';
import { legendContext, tutorialKeycaps, webControlTable } from '../src/ui/controlLabels';
import {
  buildTutorialRowsHtml,
  buildTutorialStageHtml,
  isTutorialListPage,
  tutorialImageUrl,
} from '../src/ui/TutorialOverlay';

const ROOT = join(__dirname, '..');
const GUIDE_DIR = join(ROOT, 'src/assets/guide');
const page = (id: TutorialPageId) => TUTORIAL_PAGES[tutorialPageIndex(id)];

/** A tiny stand-in for localStorage. */
function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe('How to Play guide: the cards', () => {
  it('covers home, both games, the ship, the controls, every tool, the field guides, the cities and a close', () => {
    expect(TUTORIAL_PAGES.map((p) => p.id)).toEqual([
      'home',
      'brush',
      'dive',
      'cleaner',
      'buttons',
      'floss',
      'surge',
      'scan',
      'enemies',
      'helpers',
      'cities',
      'ready',
    ]);
    expect(tutorialPageIndex('surge')).toBe(6);
  });

  it('keeps every card short enough to read at a glance', () => {
    for (const p of TUTORIAL_PAGES) {
      expect(p.title.length, p.id).toBeLessThanOrEqual(18);
      expect(p.body.length, p.id).toBeLessThanOrEqual(125);
      for (const row of [...(p.rows ?? []), ...(p.buttonRows ?? [])]) {
        expect(row.name.length, row.name).toBeLessThanOrEqual(24);
        expect(row.tip.length, row.name).toBeLessThanOrEqual(50);
      }
    }
  });

  it('gives every picture card a hint for every kind of player', () => {
    const schemes: TutorialInputScheme[] = ['touch', 'mouse', 'keys', 'pad'];
    for (const p of TUTORIAL_PAGES) {
      if (isTutorialListPage(p)) continue;
      for (const scheme of schemes) {
        const hints = tutorialControlsFor(p, scheme, 'hold');
        expect(hints.length, `${p.id}/${scheme}`).toBeGreaterThan(0);
        for (const h of hints) expect(h.label.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('names the real keys and buttons the game listens for', () => {
    // 2.3c: the guide names actions and draws their keys and buttons from the live table, the layout
    // and the controller's family (§2.9 item 8). DESIGN-212 F4: the live table is v2 since 2.12, so with
    // US labels and an Xbox pad the keycaps are the §4 keys (L ; ' and P, the legend rule's right-hand
    // slots) and buttons (RT scrubs, A Flosses, X Scans); Start reads Menu (K10).
    const legend = legendContext({ table: webControlTable(null), scheme: 'wasd', family: 'xbox' });
    const keysOn = (id: TutorialPageId, scheme: 'keys' | 'pad') =>
      tutorialControlsFor(page(id), scheme, 'hold').flatMap((h) => tutorialKeycaps(h.caps ?? [], scheme, legend, false));
    expect(keysOn('dive', 'keys')).toEqual(['W', 'A', 'S', 'D', 'Space']);
    expect(keysOn('floss', 'keys')).toEqual(['L']);
    expect(keysOn('surge', 'keys')).toEqual([';']);
    expect(keysOn('scan', 'keys')).toEqual(["'"]);
    // Controller layout from src/engine/GamepadInput.ts. DESIGN-212 G1: the v2 table binds Auto-scrub on/off
    // to RB, so the pad Dive card also draws its optional hint.
    expect(keysOn('dive', 'pad')).toEqual(['L-Stick', 'RT', 'RB']);
    expect(keysOn('floss', 'pad')).toEqual(['A']);
    expect(keysOn('surge', 'pad')).toEqual(['Y']);
    expect(keysOn('scan', 'pad')).toEqual(['X']);
    // The controls card agrees with the tool cards.
    const card = (scheme: 'keys' | 'pad') =>
      Object.fromEntries((['move', 'floss', 'surge', 'scan', 'pause'] as const).map((action) => [action, tutorialKeycaps(tutorialButtonCaps(action, 'hold'), scheme, legend, false)]));
    expect(card('keys')).toEqual({
      move: ['W', 'A', 'S', 'D', 'Space'],
      floss: ['L'],
      surge: [';'],
      scan: ["'"],
      pause: ['P'],
    });
    expect(card('pad')).toEqual({
      move: ['L-Stick', 'RT'],
      floss: ['A'],
      surge: ['Y'],
      scan: ['X'],
      pause: ['Menu'],
    });
  });

  it('explains that new cities unlock by winning dives or earning Stamps', () => {
    const cities = page('cities');
    expect(cities.body).toMatch(/Win a dive/);
    expect(cities.body).toMatch(/Stamps/);
    expect(cities.body).toMatch(/unlock/);
  });

  it('ends by saying the brushing timer is worth using on its own, and where the guide lives', () => {
    const ready = page('ready');
    expect(ready.body).toMatch(/Not into the games\?/);
    expect(ready.body).toMatch(/brush, floss and rinse timer is fun on its own/);
    expect(tutorialControlsFor(ready, 'touch', 'hold')[0].label).toBe('Tap ? on Home to see this again');
  });

  it('shows controller buttons when a controller is in use, otherwise touch or keys', () => {
    expect(pickTutorialInputScheme({ coarsePointer: true, gamepadConnected: false })).toBe('touch');
    expect(pickTutorialInputScheme({ coarsePointer: false, gamepadConnected: false })).toBe('keys');
    expect(pickTutorialInputScheme({ coarsePointer: true, gamepadConnected: true })).toBe('pad');
  });
});

describe('How to Play guide: real pictures of the game', () => {
  it('has every picture the cards ask for, and nothing left over', () => {
    const wanted = tutorialImageNames().sort();
    expect(wanted.length).toBeGreaterThan(20);
    for (const name of wanted) {
      expect(existsSync(join(GUIDE_DIR, `${name}.jpg`)), name).toBe(true);
      expect(tutorialImageUrl(name), name).toBeTruthy();
    }
    const onDisk = readdirSync(GUIDE_DIR)
      .filter((f) => f.endsWith('.jpg'))
      .map((f) => f.replace(/\.jpg$/, ''))
      .sort();
    expect(onDisk).toEqual(wanted);
  });

  it('keeps the pictures small enough for phones and the offline cache', () => {
    let total = 0;
    for (const name of tutorialImageNames()) {
      const size = statSync(join(GUIDE_DIR, `${name}.jpg`)).size;
      expect(size, name).toBeLessThan(90_000);
      total += size;
    }
    expect(total).toBeLessThan(1_000_000);
  });

  it('shows the dive, each tool and the brushing timer as real game frames', () => {
    expect(page('home').frames).toEqual(['home']);
    expect(page('brush').frames).toEqual(['brush-1', 'brush-2']);
    expect(page('dive').frames).toEqual(['dive-1', 'dive-2', 'dive-3']);
    expect(page('cleaner').frames).toEqual(['cleaner']);
    expect(page('floss').frames).toEqual(['floss-1', 'floss-2', 'floss-3']);
    expect(page('surge').frames).toEqual(['surge-1', 'surge-2', 'surge-3']);
    expect(page('scan').frames).toEqual(['scan-1', 'scan-2']);
    expect(page('cities').frames).toEqual(['cities']);
    for (const id of ['dive', 'floss', 'surge', 'scan', 'brush'] as const) {
      const html = buildTutorialStageHtml(page(id));
      expect(html).toContain(`tut-flip-${page(id).frames.length}`);
      expect((html.match(/<img /g) ?? []).length).toBe(page(id).frames.length);
      // Exactly one frame is marked as the still picture for Reduced Motion.
      expect((html.match(/tut-still/g) ?? []).length).toBe(1);
    }
    expect(buildTutorialStageHtml(page('ready'))).toContain('<svg');
  });

  it('has a field guide to the troublemakers and one to the helpers', () => {
    expect(page('enemies').rows?.map((r) => r.name)).toEqual([
      'Plaque',
      'Sugar crystal',
      'Slime',
      'Acid puddle',
      'Slime dome',
    ]);
    expect(page('helpers').rows?.map((r) => r.name)).toEqual([
      'Sleeping helper germs',
      'Awake helper germs',
      'Gold seal',
      'Saliva spring',
      'Supply beacon',
    ]);
    const html = buildTutorialRowsHtml(page('enemies'), 'touch', 'hold', false);
    expect((html.match(/<li /g) ?? []).length).toBe(5);
    expect((html.match(/<img /g) ?? []).length).toBe(5);
  });

  it('shows the controls as on-screen buttons for touch, and as keys for keyboard and controller', () => {
    const controls = page('buttons');
    expect(controls.buttonRows?.map((r) => r.action)).toEqual(['move', 'floss', 'surge', 'scan', 'pause']);
    const touch = buildTutorialRowsHtml(controls, 'touch', 'hold', false);
    expect(touch).toContain('tut-btn-pad');
    expect(touch).not.toContain('<kbd');
    // 2.3c: the keys come from the live table (legacy here, US labels, an Xbox pad): Pause shows the
    // legend rule's P, and the controller's Start reads Menu (K10).
    const legend = legendContext({ table: webControlTable(null), scheme: 'wasd', family: 'xbox' });
    const keys = buildTutorialRowsHtml(controls, 'keys', 'hold', false, legend);
    expect(keys).toContain('>Space</kbd>');
    expect(keys).toContain('>P</kbd>');
    expect(keys).not.toContain('tut-btn-pad');
    const pad = buildTutorialRowsHtml(controls, 'pad', 'hold', false, legend);
    expect(pad).toContain('>L-Stick</kbd>');
    expect(pad).toContain('>Menu</kbd>');
  });
});

describe('How to Play guide: when the Home screen offers it', () => {
  it('offers on the first three launches, then stops', () => {
    const storage = memoryStorage();
    const seen: boolean[] = [];
    for (let launch = 0; launch < 5; launch++) {
      const gate = new TutorialGate(storage);
      gate.enterHome();
      seen.push(gate.isOfferVisible());
    }
    expect(seen).toEqual([true, true, true, false, false]);
    expect(loadTutorialProgress(storage)).toEqual({ offers: TUTORIAL_MAX_OFFERS, opened: false });
  });

  it('offers the guide again to players who saw or opened an earlier edition', () => {
    for (const old of ['{"offers":3,"opened":false}', '{"offers":1,"opened":true}', '{"offers":3,"opened":true,"edition":1}', '{"offers":3,"opened":true,"edition":2}']) {
      const storage = memoryStorage({ [TUTORIAL_STORAGE_KEY]: old });
      const gate = new TutorialGate(storage);
      gate.enterHome();
      expect(gate.isOfferVisible()).toBe(true);
      // and then counts as usual: opened once, never offered again
      gate.markOpened();
      const next = new TutorialGate(storage);
      next.enterHome();
      expect(next.isOfferVisible()).toBe(false);
    }
  });

  it('counts one offer per launch, however often the Home screen comes back', () => {
    const storage = memoryStorage();
    const gate = new TutorialGate(storage);
    gate.enterHome();
    gate.enterHome();
    gate.enterHome();
    expect(gate.getProgress().offers).toBe(1);
  });

  it('puts the offer away for the launch once it is declined or a game starts', () => {
    const gate = new TutorialGate(memoryStorage());
    gate.enterHome();
    expect(gate.isOfferVisible()).toBe(true);
    gate.dismissOffer();
    gate.enterHome(); // back from a game
    expect(gate.isOfferVisible()).toBe(false);
  });

  it('never offers again once the guide has been opened, even from the ? button', () => {
    const storage = memoryStorage();
    const first = new TutorialGate(storage);
    first.enterHome();
    first.markOpened();
    expect(first.isOfferVisible()).toBe(false);

    const second = new TutorialGate(storage);
    second.enterHome();
    expect(second.isOfferVisible()).toBe(false);
    expect(second.getProgress()).toEqual({ offers: 1, opened: true });
  });

  it('keeps the rules as plain functions', () => {
    expect(shouldOfferTutorial({ offers: 0, opened: false })).toBe(true);
    expect(shouldOfferTutorial({ offers: 2, opened: false })).toBe(true);
    expect(shouldOfferTutorial({ offers: 3, opened: false })).toBe(false);
    expect(shouldOfferTutorial({ offers: 0, opened: true })).toBe(false);
    expect(recordTutorialOffered({ offers: 3, opened: false }).offers).toBe(3);
    expect(recordTutorialOpened({ offers: 1, opened: false })).toEqual({ offers: 1, opened: true });
  });

  it('starts fresh when the saved note is missing or damaged, and works with no storage at all', () => {
    expect(loadTutorialProgress(memoryStorage())).toEqual({ offers: 0, opened: false });
    expect(loadTutorialProgress(memoryStorage({ [TUTORIAL_STORAGE_KEY]: 'not json' }))).toEqual({ offers: 0, opened: false });
    expect(
      loadTutorialProgress(memoryStorage({ [TUTORIAL_STORAGE_KEY]: `{"offers":99,"opened":"yes","edition":${TUTORIAL_EDITION}}` }))
    ).toEqual({
      offers: TUTORIAL_MAX_OFFERS,
      opened: false,
    });
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    const gate = new TutorialGate(broken);
    gate.enterHome();
    expect(gate.isOfferVisible()).toBe(true);
  });

  it('Erase Save puts the guide back to a first launch, in memory and in storage, with no reload', () => {
    const storage = memoryStorage();
    const gate = new TutorialGate(storage);
    gate.enterHome(); // counted for this launch
    gate.markOpened(); // the first Dive opened it
    expect(gate.getProgress()).toEqual({ offers: 1, opened: true });

    gate.reset();

    // nothing is offered until Home appears again, and nothing of the old progress is stored
    expect(gate.isOfferVisible()).toBe(false);
    expect(gate.getProgress()).toEqual({ offers: 0, opened: false });
    expect(loadTutorialProgress(storage)).toEqual({ offers: 0, opened: false });
    // Home appears: the offer shows again in this same launch, and counts as the first one
    gate.enterHome();
    expect(gate.isOfferVisible()).toBe(true);
    expect(gate.getProgress()).toEqual({ offers: 1, opened: false });
    // the next real launch offers it too
    const next = new TutorialGate(storage);
    next.enterHome();
    expect(next.isOfferVisible()).toBe(true);
    expect(next.getProgress().offers).toBe(2);
  });

  it('Erase Save also starts the three offers over for a player who had used them up', () => {
    const storage = memoryStorage({ [TUTORIAL_STORAGE_KEY]: `{"offers":3,"opened":false,"edition":${TUTORIAL_EDITION}}` });
    const gate = new TutorialGate(storage);
    gate.enterHome();
    expect(gate.isOfferVisible()).toBe(false);

    gate.reset();
    gate.enterHome();

    expect(gate.isOfferVisible()).toBe(true);
  });

  it('resets what it holds in memory even where storage is refused', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    const gate = new TutorialGate(broken);
    gate.enterHome();
    gate.markOpened();
    expect(() => gate.reset()).not.toThrow();
    expect(gate.getProgress()).toEqual({ offers: 0, opened: false });
    gate.enterHome();
    expect(gate.isOfferVisible()).toBe(true);
  });
});

describe('How to Play guide: same words and pictures in the native app', () => {
  const swift = readFileSync(
    join(ROOT, 'native-apple/Sources/MouthLifeCore/Config/TutorialGuide.swift'),
    'utf8'
  );
  const quoted = (s: string) => `"${s}"`;

  it('has the same cards in the same order', () => {
    const cases = Array.from(swift.matchAll(/^\s{4}case (\w+)$/gm)).map((m) => m[1]);
    expect(cases.slice(0, TUTORIAL_PAGES.length)).toEqual(TUTORIAL_PAGES.map((p) => p.id));
    const order = Array.from(swift.matchAll(/^\s{12}id: \.(\w+),$/gm)).map((m) => m[1]);
    expect(order).toEqual(TUTORIAL_PAGES.map((p) => p.id));
  });

  it('uses every title, sentence, hint, row and button label word for word', () => {
    const missing: string[] = [];
    const need = (text: string) => {
      if (!swift.includes(quoted(text))) missing.push(text);
    };
    for (const p of TUTORIAL_PAGES) {
      need(p.title);
      need(p.body);
      for (const hints of Object.values(p.controls)) {
        for (const h of hints ?? []) {
          need(h.label);
          // 2.3c: keycaps are actions read from the live table, not words (the native guide follows in 2.5).
        }
      }
      for (const row of [...(p.rows ?? []), ...(p.buttonRows ?? [])]) {
        need(row.name);
        need(row.tip);
      }
      for (const f of p.frames) need(f);
      for (const row of p.rows ?? []) need(row.image);
    }
    for (const text of Object.values(TUTORIAL_COPY)) need(text);
    expect(missing).toEqual([]);
  });

  it('offers the guide on the same number of launches', () => {
    expect(swift).toContain(`static let maxOffers = ${TUTORIAL_MAX_OFFERS}`);
  });

  it('keeps How to Play in the Home menu for a second look, in both editions', () => {
    const hub = readFileSync(join(ROOT, 'src/ui/CompanionHubOverlay.ts'), 'utf8');
    expect(hub).toContain('id="btn-open-tutorial-menu"');
    expect(hub).toContain('#btn-open-tutorial-menu');
    const nativeHub = readFileSync(join(ROOT, 'native-apple/MouthLifeApp/UI/CompanionHubView.swift'), 'utf8');
    // 2.2g-d: Controls sits beside How to Play
    expect(nativeHub).toMatch(/case atlas, upgrades, almanac, sync, intro, howToPlay, controls, charity, settings/);
    expect(nativeHub).toContain('if shortcut == .howToPlay');
  });

  it('opens the guide by itself at the first Dive from Home, in both editions', () => {
    const hub = readFileSync(join(ROOT, 'src/ui/CompanionHubOverlay.ts'), 'utf8');
    // both Dive buttons (the deck and the globe) go through the first-Dive check
    expect(hub.match(/this\.launchDive\(/g)?.length).toBe(2);
    expect(hub).toContain("this.openTutorial('dive', () => this.actions.onLaunchArcadeWorld(worldId))");
    const root = readFileSync(join(ROOT, 'native-apple/MouthLifeApp/UI/RootContentView.swift'), 'utf8');
    expect(root).toContain('onLaunchWorld: { wid in coordinator.diveFromHome(wid) }');
    const coordinator = readFileSync(join(ROOT, 'native-apple/MouthLifeApp/AppCoordinator.swift'), 'utf8');
    expect(coordinator).toContain('openTutorial(startingAt: .dive)');
  });

  it('brings the guide back for everyone at the same edition', () => {
    expect(swift).toContain(`static let edition = ${TUTORIAL_EDITION}`);
  });

  it('bundles the same picture folder into the app', () => {
    const project = readFileSync(join(ROOT, 'native-apple/MouthLife.xcodeproj/project.pbxproj'), 'utf8');
    expect(project).toContain('path = ../src/assets/guide;');
    expect(project).toContain('/* guide in Resources */');
  });
});

describe('No contact details in the game', () => {
  // The owner chose to ship without an email address or mail link, for the best store rating.
  const files = [
    'src/config/tutorial.ts',
    'src/ui/TutorialOverlay.ts',
    'native-apple/Sources/MouthLifeCore/Config/TutorialGuide.swift',
    'native-apple/MouthLifeApp/UI/TutorialView.swift',
  ];

  it('keeps the guide free of email addresses and links', () => {
    for (const rel of files) {
      const code = readFileSync(join(ROOT, rel), 'utf8');
      expect(code, rel).not.toMatch(/[\w.+-]+@[\w-]+\.[a-z]{2,}/i);
      expect(code, rel).not.toMatch(/mailto:|https?:|href=|openURL|Link\(/);
    }
  });

  it('has no Feedback page in either edition', () => {
    const hub = readFileSync(join(ROOT, 'src/ui/CompanionHubOverlay.ts'), 'utf8');
    expect(hub).not.toMatch(/btn-open-feedback|feedback-address/);
    const nativeHub = readFileSync(join(ROOT, 'native-apple/MouthLifeApp/UI/CompanionHubView.swift'), 'utf8');
    expect(nativeHub).not.toMatch(/case feedback|FeedbackSheet|FeedbackInfo/);
  });
});
