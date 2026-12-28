/**
 * Text glued together from parts ("Par" + " " + "1:23/3:00", a year and a place joined by a dot)
 * matches nothing in the language files, so it used to stay English in the other seven languages. These tests ask the real
 * screens for what they build, pass it through the real page matcher with the real German and
 * Japanese files, and look for English left over.
 *
 * There is no page in the test environment. The Home screen's HTML builders are plain string
 * functions and are called as they are; the mission report and the stage HUD are mounted on a
 * small stand-in page that only keeps the HTML they write.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getWorldDentalLesson } from '../src/config/dentalChart';
import { getHistoryNoteById, getHostCityById, HISTORICAL_FIELD_NOTES } from '../src/config/hostsAndHistory';
import { UPGRADE_CATALOG } from '../src/config/upgrades';
import { controlDefaults } from '../src/engine/controls/controlBindings';
import { EventBus } from '../src/engine/EventBus';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import type { MouthLifeSaveV2 } from '../src/engine/types';
import { CatalogMatcher, uiTranslator } from '../src/i18n/uiTranslator';
import { CompanionHubOverlay, importRefusedText } from '../src/ui/CompanionHubOverlay';
import { MissionReportOverlay, type MissionReportData } from '../src/ui/MissionReportOverlay';
import { TelemetryHudOverlay } from '../src/ui/TelemetryHudOverlay';
import { getCartridgeById } from '../src/worlds/worldRegistry';

const ROOT = join(__dirname, '..');
const T0 = 1_700_000_000_000;

/** True when an English word or phrase is still there as a word of its own ("Par", not "Palmer"). */
function hasWord(text: string, english: string): boolean {
  const escaped = english.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^A-Za-z])${escaped}([^A-Za-z]|$)`).test(text);
}

const decode = (s: string): string =>
  s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');

const tidy = (s: string): string => s.replace(/\s+/g, ' ').trim();

/**
 * The words on screen for a piece of HTML after the page translator has been over it. Like the
 * translator, it takes the text between tags one run at a time: a run it knows is swapped, a run
 * it does not know stays as written.
 */
function shownText(html: string, matcher: CatalogMatcher): string {
  let out = '';
  let last = 0;
  for (const tag of html.matchAll(/<[^>]*>/g)) {
    const run = decode(html.slice(last, tag.index));
    out += /[A-Za-z]/.test(run) ? matcher.translate(run) : run;
    last = (tag.index ?? 0) + tag[0].length;
  }
  const tail = decode(html.slice(last));
  return tidy(out + (/[A-Za-z]/.test(tail) ? matcher.translate(tail) : tail));
}

// ---------------------------------------------------------------- the screens, without a page

/** The parts of the Home screen these tests call. They only build HTML. */
interface HubInside {
  activeModal: string;
  buildModalHtml(): string;
  buildGlobeCampaignDeckHtml(cityId: string): string;
}

function memorySave(prepare?: (save: MouthLifeSaveV2) => void): SaveSystem {
  const data = new Map<string, string>();
  const saveSys = new SaveSystem(new EventBus(), {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  });
  const save = saveSys.load(T0);
  prepare?.(save);
  return saveSys;
}

function hubOffPage(prepare?: (save: MouthLifeSaveV2) => void): HubInside {
  const actions = { isMuted: () => false };
  return new CompanionHubOverlay(
    new EventBus(),
    memorySave(prepare),
    actions as unknown as ConstructorParameters<typeof CompanionHubOverlay>[2]
  ) as unknown as HubInside;
}

/** A page element that does nothing but keep what a screen writes into it. */
interface StandInElement {
  innerHTML: string;
  textContent: string;
  querySelector(selector: string): StandInElement | null;
  [other: string]: unknown;
}

function standInElement(): StandInElement {
  const kept = new Map<string, StandInElement>();
  const nothing = (): void => undefined;
  return {
    innerHTML: '',
    textContent: '',
    className: '',
    id: '',
    style: { setProperty: nothing, removeProperty: nothing },
    classList: { add: nothing, remove: nothing, toggle: nothing, contains: () => false },
    dataset: {},
    firstChild: null,
    firstElementChild: null,
    isConnected: true,
    offsetWidth: 0,
    offsetHeight: 0,
    setAttribute: nothing,
    removeAttribute: nothing,
    getAttribute: () => null,
    addEventListener: nothing,
    removeEventListener: nothing,
    appendChild: (child: unknown) => child,
    // Read the arrival's short and full layouts separately, and ordinary toasts as a single line.
    replaceChildren(this: StandInElement, ...nodes: StandInElement[]) {
      if (nodes.some((n) => n.className === 'arrival-hint')) {
        this.arrival = nodes.map((n) => n.innerHTML || n.textContent);
      }
      this.textContent = nodes.map((n) => n.textContent).join('');
    },
    remove: nothing,
    focus: nothing,
    blur: nothing,
    getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }),
    querySelectorAll: () => [],
    // Only the toast is handed out (to read its words back); every other part is "not on the page".
    querySelector(selector: string) {
      if (selector !== '#hud-toast') return null;
      if (!kept.has(selector)) {
        const toast = standInElement();
        const classes = new Set<string>();
        toast.classList = {
          add: (key: string) => classes.add(key),
          contains: (key: string) => classes.has(key),
          remove: (...keys: string[]) => keys.forEach((key) => classes.delete(key)),
          toggle: nothing,
        };
        toast.appendChild = (line: StandInElement) => {
          toast.lastChild = line;
          toast.firstChild = {
            remove() {
              toast.firstChild = line;
              toast.textContent = line.textContent;
            },
          };
          toast.textContent += line.textContent;
          return line;
        };
        kept.set(selector, toast);
      }
      return kept.get(selector) ?? null;
    },
  };
}

/** Puts a stand-in page in place and returns the elements screens create on it, in order. */
function standInPage(): StandInElement[] {
  const created: StandInElement[] = [];
  const nothing = (): void => undefined;
  const store = new Map<string, string>();
  vi.stubGlobal('document', {
    createElement: () => {
      const el = standInElement();
      created.push(el);
      return el;
    },
    createTextNode: (text: string) => ({ textContent: text }),
    addEventListener: nothing,
    removeEventListener: nothing,
    visibilityState: 'visible',
    activeElement: null,
    documentElement: { lang: '', classList: { contains: () => false } },
  });
  vi.stubGlobal('window', {
    addEventListener: nothing,
    removeEventListener: nothing,
    innerWidth: 1280,
    innerHeight: 800,
    matchMedia: () => ({ matches: false }),
  });
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', nothing);
  return created;
}

function reportHtml(over: Partial<MissionReportData>): string {
  const created = standInPage();
  const report: MissionReportData = {
    mode: 'ARCADE',
    worldId: 'world_1',
    won: true,
    breakdown: {
      restorationPts: 4000,
      techniquePts: 2000,
      ecologyPts: 1500,
      parTimePts: 1000,
      totalScore: 8500,
      grade: 'A',
      cleanlinessPct: 95,
      sitesRestored: 10,
      sitesTotal: 10,
      elapsedSec: 83,
      ionsEarned: 60,
    },
    unlockedHistoryNoteId: null,
    bonusRescueIons: 0,
    worldTitle: 'Plaque City',
    ...over,
  };
  const overlay = new MissionReportOverlay(report, {
    onReturnToHub: () => undefined,
    onReplay: () => undefined,
    onNextDive: () => undefined,
    isReducedMotion: () => true,
  });
  overlay.mount(standInElement() as unknown as HTMLElement);
  const html = created[0].innerHTML;
  overlay.dispose();
  return html;
}

function hudOffPage(
  worldId: string, mode: 'ARCADE' | 'PULP_RESCUE', clears: string[] = [],
  play?: (bus: EventBus, hud: TelemetryHudOverlay, toast: StandInElement) => void,
) {
  const created = standInPage();
  const bus = new EventBus();
  const saveSys = memorySave();
  const save = saveSys.getSave();
  for (const id of clears) save.worlds[id] = { ...save.worlds.world_1, unlocked: true, completed: true };
  if (clears.length) saveSys.save(save);
  const session = new WorldSession(bus);
  session.loadCartridge(getCartridgeById(worldId), saveSys.getSave(), mode);
  const nothing = (): void => undefined;
  const input = {
    getControlTable: () => controlDefaults('legacy', 'web'),
    isGamepadConnected: () => false, hasSeenKeyboard: () => false, getSteerTarget: () => null,
    isCoarsePointer: () => false, hasSeenTouch: () => false, isPointerSteerEnabled: () => false,
    isScrubWhileMoving: () => false, isScrubWithLeftShift: () => false,
    setVirtualMove: nothing, setVirtualScrubHeld: nothing, setVirtualStick: nothing,
  };
  const scene = { isReducedMotion: () => false, getActiveQualityTier: () => 'medium' };
  const audio = {
    isMuted: () => false,
    toggleMute: nothing,
    getMusicVolume: () => 0.7,
    setMusicVolume: nothing,
    getSfxVolume: () => 0.64,
    setSfxVolume: nothing,
    setPaused: nothing,
    isReducedMotion: () => false,
    toggleReducedMotion: nothing,
    restartDive: nothing,
  };
  type HudParts = ConstructorParameters<typeof TelemetryHudOverlay>;
  const hud = new TelemetryHudOverlay(mode, bus, session, input as unknown as HudParts[3], scene as unknown as HudParts[4], saveSys, nothing, audio);
  hud.mount(standInElement() as unknown as HTMLElement);
  const top = created[0];
  play?.(bus, hud, top.querySelector('#hud-toast')!);
  const pause = created.find((el) => el.innerHTML.includes('pause-sheet-title'));
  const result = {
    topBar: top.innerHTML,
    arrival: top.querySelector('#hud-toast')?.arrival as string[] | undefined,
    pauseTip: /id="pause-tip"[^>]*>(.*?)<\/div>/.exec(pause?.innerHTML ?? '')?.[1],
    pauseHeading: /id="pause-dental-lesson"[^>]*>\s*<summary>([\s\S]*?)<\/summary>/.exec(pause?.innerHTML ?? '')?.[1] ?? '',
    toast: top.querySelector('#hud-toast')?.textContent ?? '',
  };
  hud.dispose();
  return result;
}

// ---------------------------------------------------------------- the tests

describe.each(['de', 'ja'] as const)('text joined from parts is shown in the player’s language (%s)', (lang) => {
  const matcher = new CatalogMatcher(JSON.parse(readFileSync(join(ROOT, `src/i18n/locales/${lang}.json`), 'utf8')));

  /** The language file's words for one English part. It has to have some, and not the English. */
  const tr = (english: string): string => {
    const out = matcher.translate(english);
    expect(out, `${lang}.json translates "${english}"`).not.toBe(english);
    return out;
  };
  const shown = (html: string): string => shownText(html, matcher);

  beforeAll(async () => {
    await uiTranslator.setLanguage(lang);
  });
  afterAll(async () => {
    await uiTranslator.setLanguage('en');
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('lights HYDRA-II from saved stops and celebrates the whole route, even after sync or replay', () => {
    const reef = { worldId: 'world_6', journeyClears: ['world_6'], nextWorldId: 'world_8', nextWorldTitle: 'Prism Vault' };
    const one = reportHtml(reef);
    expect(one).toContain('journey-ship');
    expect(one).toContain('#39edcc');
    expect(one).not.toContain('#cb9cff');
    expect(shown(one)).toContain(tr('Explore the Dental Universe.'));
    const two = reportHtml({ ...reef, worldId: 'world_8', journeyClears: ['world_8', 'world_6'] });
    expect(two).toContain('#cb9cff');
    expect(two).not.toContain('#ffb437');
    expect(two).not.toContain('journey-complete');
    const full = { worldId: 'world_7', journeyClears: ['world_7', 'world_6', 'world_8'] };
    const last = reportHtml({ ...full, unlockedHistoryNoteId: '1840_baltimore_college' });
    expect(last).toContain('journey-complete');
    expect(last).toContain('#ffb437');
    expect(last).not.toContain('1840 Baltimore');
    expect(shown(last)).toContain(tr('You found all three stories!'));
    expect(shown(reportHtml(full))).toContain(tr('You found all three stories!'));
    const replay = reportHtml({ ...reef, ...full, worldId: 'world_5', campaignMastered: true });
    expect(replay).toContain('<span>Replay</span>');
    expect(replay).not.toContain('Zip through a new gap');
    expect(reportHtml({ ...full, journeyClears: ['world_7', 'world_7', 'world_8'] })).not.toContain('journey-complete');
    expect(reportHtml({ ...full, won: false })).not.toContain('journey-route');
    expect(reportHtml({ ...full, mode: 'PULP_RESCUE' })).not.toContain('journey-route');
    expect(reportHtml({ worldId: 'world_1' })).not.toContain('journey-route');
  });

  it('the Lab names each slot, the Swap button and the city to clear', () => {
    const hub = hubOffPage((save) => {
      // both brush upgrades owned, one in use: the other one offers "Swap"
      save.unlockedUpgrades = ['angled_bass_array', 'hydro_sonic_pulse'];
      save.equippedUpgrades.brush = 'angled_bass_array';
    });
    hub.activeModal = 'lab';
    const lab = shown(hub.buildModalHtml());

    expect(lab).toContain(`${tr('BRUSH')}${tr(' • 1 ACTIVE')}`);
    expect(lab).toContain(tr('FLOSS'));
    expect(lab).toContain(tr('RINSE'));
    expect(tr('⇄ Swap BRUSH')).toContain(tr('BRUSH'));
    expect(lab).toContain(tr('⇄ Swap BRUSH'));
    for (const upgrade of UPGRADE_CATALOG) {
      const city = getCartridgeById(upgrade.worldClearUnlockId ?? '').title;
      const line = tr(`Free Auto-Unlock: ${upgrade.stampUnlockThreshold} Habit Stamps or Clear ${city}`);
      expect(line).toContain(tr(city));
      expect(lab).toContain(line);
    }
    for (const english of ['BRUSH', 'FLOSS', 'RINSE', 'ACTIVE', 'Swap', 'Brush', 'WORLD', 'Clear']) {
      expect(hasWord(lab, english), english).toBe(false);
    }
  });

  it('the history book shows when and where', () => {
    const hub = hubOffPage();
    hub.activeModal = 'history';
    const book = shown(hub.buildModalHtml());
    let translated = 0;
    for (const note of HISTORICAL_FIELD_NOTES) {
      for (const part of [note.yearLabel, note.locationLabel]) {
        const want = matcher.translate(part);
        expect(book).toContain(want);
        if (want === part) continue; // a name that reads the same in this language ("1940 Chicago")
        translated += 1;
        expect(book).not.toContain(part);
      }
    }
    expect(translated).toBeGreaterThanOrEqual(8);
  });

  it('the globe’s city card shows the date of its history note', () => {
    const note = getHistoryNoteById(getHostCityById('toronto').historyNoteId);
    const card = shown(hubOffPage().buildGlobeCampaignDeckHtml('toronto'));
    expect(note).toBeDefined();
    expect(card).toContain(`📜 ${tr(note?.yearLabel ?? '')}: ${tr(note?.title ?? '')}`);
    expect(card).not.toContain(note?.yearLabel);
  });

  it('a refused Sync Code is explained, both sentences', () => {
    const unchanged = tr('Your current progress was not changed.');
    const saveSys = memorySave();
    const refusals: string[] = [];
    for (const bad of ['hello', 'ML2:!!!', '{"schemaVersion":3}', '{"schemaVersion":2,"totalBrush', '[1,2,3]']) {
      try {
        saveSys.importSyncCode(bad, T0);
      } catch (err) {
        refusals.push((err as Error).message);
        const line = importRefusedText(err);
        expect(line).toBe(`${tr((err as Error).message)} ${unchanged}`);
        // the page translator, meeting the finished line, leaves it as it is
        expect(matcher.translate(line)).toBe(line);
      }
    }
    expect(refusals).toHaveLength(5);
    expect(new Set(refusals).size).toBeGreaterThanOrEqual(3);
    expect(importRefusedText('no reason given')).toBe(`${tr('That Sync Code could not be read.')} ${unchanged}`);
  });

  it('the mission report shows the time, how clean, and the field note line', () => {
    const lesson = getWorldDentalLesson('world_1', 'ARCADE');
    const note = getHistoryNoteById('1498_beijing_1683_delft');
    const city = shown(reportHtml({ unlockedHistoryNoteId: '1498_beijing_1683_delft' }));
    const rescue = shown(reportHtml({ mode: 'PULP_RESCUE', worldId: 'pulp_rescue', bonusRescueIons: 30 }));

    const time = tr('Par Time ({0})').replace('{0}', '1:23');
    expect(city).toContain(time);
    expect(rescue).toContain(time);
    expect(city).toContain(`${tr('Total Score:')} 8500 (${tr('95% Clean')})`);
    expect(city).toContain(`${tr(note?.yearLabel ?? '')} • ${tr(lesson.focusTeethBadge)}`);
    for (const english of ['Par Time (1:23)', '95% Clean', note?.yearLabel ?? '?', lesson.focusTeethBadge]) {
      expect(`${city} ${rescue}`).not.toContain(english);
    }
  });

  it('lands with the translated short clue and keeps the complete challenge on desktop and Pause', () => {
    const stops = [
      ['world_6', 'Geyser Reef', 'Zip to either reef. Find a spring.'],
      ['world_8', 'Prism Vault', 'Look behind you after the drop!'],
      ['world_7', 'Baltimore', 'Zip down through the first lock.'],
    ];
    for (const [id, name, clue] of stops) {
      const city = hudOffPage(id, 'ARCADE');
      const full = getCartridgeById(id).challengeBlurb ?? '';
      expect(city.topBar).toMatch(/class="hud-top [^"]*hydra-ii"/);
      const title = lang === 'de' && name === 'Baltimore' ? name : tr(name);
      expect(city.arrival).toEqual([expect.stringContaining('journey-ship'), title, tr(clue), tr(full)]);
      expect(city.arrival?.[2]).not.toBe(clue);
      expect(shown(city.pauseTip ?? '')).toBe(`🎯 ${tr(full)}`);
    }
    for (const stage of [hudOffPage('world_1', 'ARCADE'), hudOffPage('pulp_rescue', 'PULP_RESCUE')]) {
      expect(stage.topBar).not.toContain('hydra-ii');
      expect(stage.arrival).toBeUndefined();
    }
  });

  it('shares one translated reef warning with the move result and clears it at the spring', () => {
    hudOffPage('world_6', 'ARCADE', [], (bus, hud, toast) => {
      const scrub = () => bus.emit('actuator:scrub', { cleanRatio: 0, newlyCleaned: 0, surgeDelta: 0, acidWarn: true });
      const wash = () => bus.emit('erosion:wash', { washIndex: 1, targetPh: 4.5 });
      const hint = tr('Acid! Touch a spring or use Surge [{0}].').replace('{0}', 'Q');
      const action = tr('Touch a spring or use Surge [{0}].').replace('{0}', 'Q');
      const burst = tr('Geyser burst! Acid in the pools.');
      const floating = vi.spyOn(hud, 'spawnCallout');
      scrub();
      expect(toast.textContent).toBe(hint);
      wash();
      for (let i = 0; i < 120; i++) scrub();
      expect(toast.textContent).toBe(burst + ' ' + action);
      expect(floating).not.toHaveBeenCalled();
      hud.showToast('All gaps explored!', 0.05);
      const reward = toast.textContent;
      scrub();
      wash();
      hud.tickHud(0.04);
      expect(toast.textContent).toBe(reward + ' ' + hint);
      const line = toast.lastChild;
      scrub();
      hud.tickHud(0.02);
      expect(toast.textContent.trim()).toBe(hint);
      expect(toast.firstChild).toBe(line);
      wash();
      scrub();
      expect(toast.textContent).toBe(burst + ' ' + action);
      bus.emit('fluorapatite:infused', { pos: { x: 7, z: 16 }, cellsConverted: 3, durationSec: 9 });
      expect(toast.textContent).toBe(tr('Fluoride brush for 9s. Sweep the pools!'));
    });
  });

  it('lights the arrival inlays from saved discoveries, including a replay out of order', () => {
    const first = hudOffPage('world_6', 'ARCADE').arrival?.[0];
    expect(first).not.toMatch(/#39edcc|#cb9cff|#ffb437/);
    const vault = hudOffPage('world_8', 'ARCADE', ['world_6']).arrival?.[0];
    expect(vault).toContain('#39edcc');
    expect(vault).not.toMatch(/#cb9cff|#ffb437/);
    const replay = hudOffPage('world_6', 'ARCADE', ['world_8', 'world_6', 'world_7']).arrival?.[0];
    for (const colour of ['#39edcc', '#cb9cff', '#ffb437']) expect(replay).toContain(colour);
  });

  it('a stage shows its name, its opening tip and its lesson heading', () => {
    const lesson = getWorldDentalLesson('world_2', 'ARCADE');
    const city = hudOffPage('world_2', 'ARCADE');
    const cityName = tr(getCartridgeById('world_2').title).toUpperCase();
    expect(city.topBar).toContain(`<strong class="hud-world-title">🦷 ${cityName}</strong>`);
    expect(decode(city.pauseHeading)).toBe(`🦷 ${tr(lesson.headline)} • ${tr(lesson.focusTeethBadge)}`);
    expect(city.toast).toBe(`🎯 ${tr(getCartridgeById('world_2').challengeBlurb ?? '')}`);

    // the rescue stage's tip starts with a number, which the page cannot match behind an icon
    const rescue = hudOffPage('pulp_rescue', 'PULP_RESCUE');
    const rescueTip = getCartridgeById('pulp_rescue').challengeBlurb ?? '';
    expect(rescueTip).toMatch(/^\d/);
    expect(rescue.toast).toBe(`🎯 ${tr(rescueTip)}`);

    // the page translator, meeting these finished lines, leaves them as they are
    for (const line of [`🦷 ${cityName}`, decode(city.pauseHeading), city.toast, rescue.toast]) {
      expect(matcher.translate(line)).toBe(line);
    }
  });
});

describe('text joined from parts still reads the same in English', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const asWritten = new CatalogMatcher({});

  it('keeps every line as it was, but for two Lab lines that now use words the language files hold', () => {
    const hub = hubOffPage((save) => {
      save.unlockedUpgrades = ['angled_bass_array', 'hydro_sonic_pulse'];
      save.equippedUpgrades.brush = 'angled_bass_array';
    });
    hub.activeModal = 'lab';
    const lab = shownText(hub.buildModalHtml(), asWritten);
    expect(lab).toContain('BRUSH • 1 ACTIVE');
    // was "⇄ Swap Brush": the slot's word is now the one on the pill above it
    expect(lab).toContain('⇄ Swap BRUSH');
    // was "... or Clear WORLD 1": the city now goes by its name
    expect(lab).toContain('Free Auto-Unlock: 3 Habit Stamps or Clear Plaque City');

    hub.activeModal = 'history';
    expect(shownText(hub.buildModalHtml(), asWritten)).toContain('1498 Beijing & 1683 Delft • Ming Dynasty China & Delft, Netherlands');
    expect(shownText(hub.buildGlobeCampaignDeckHtml('toronto'), asWritten)).toContain('📜 1498 Beijing & 1683 Delft: The First Bristle Brush');


    expect(importRefusedText(new Error('This code is damaged and can’t be read.'))).toBe(
      'This code is damaged and can’t be read. Your current progress was not changed.'
    );

    const report = shownText(reportHtml({ unlockedHistoryNoteId: '1498_beijing_1683_delft' }), asWritten);
    expect(report).toContain('Par Time (1:23)');
    expect(report).toContain('Total Score: 8500 (95% Clean)');
    expect(report).toContain('1498 Beijing & 1683 Delft • Teeth #8–#9, #4–#5 & #3 (FDI 11–21, 15–14 & 16)');

    const stage = hudOffPage('world_2', 'ARCADE');
    expect(stage.topBar).toContain('<strong class="hud-world-title">🦷 GUMLINE CRESCENT</strong>');
    expect(decode(stage.pauseHeading)).toBe('🦷 Healthy Gums & the 45° Brush Tilt • Gumline • Teeth #21–#28 (FDI 34–44)');
    expect(stage.toast).toMatch(/^🎯 Sweep gently along the pink gumline\./);
  });
});
