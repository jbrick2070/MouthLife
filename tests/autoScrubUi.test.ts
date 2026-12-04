import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { CompanionHubOverlay } from '../src/ui/CompanionHubOverlay';
import { autoScrubPillHtml, autoScrubToggleLabel, AUTO_SCRUB_ROW_LABEL } from '../src/ui/controlsUi';
import { TelemetryHudOverlay } from '../src/ui/TelemetryHudOverlay';
import { getCartridgeById } from '../src/worlds/worldRegistry';

// Slice 1.3 on the web: the Settings row "Scrub automatically while moving" (an ON/OFF toggle
// button in Accessibility & Comfort, on every platform) and the HUD pill "Auto-scrub on" shown
// while it is on. There is no page in the test environment: the Home sheet's HTML builder is
// called as it is, and the HUD is mounted on a stand-in page that only keeps what it writes.

const ROOT = join(__dirname, '..');
const T0 = 1_700_000_000_000;

afterEach(() => vi.unstubAllGlobals());

function memorySave(): SaveSystem {
  const data = new Map<string, string>();
  const saveSys = new SaveSystem(new EventBus(), { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
  saveSys.load(T0);
  return saveSys;
}

function settingsSheetHtml(on: boolean): string {
  const actions = { isMuted: () => false, isScrubWhileMoving: () => on, onToggleScrubWhileMoving: () => undefined };
  const hub = new CompanionHubOverlay(
    new EventBus(),
    memorySave(),
    actions as unknown as ConstructorParameters<typeof CompanionHubOverlay>[2]
  ) as unknown as { activeModal: string; buildModalHtml(): string };
  hub.activeModal = 'profile';
  return hub.buildModalHtml();
}

interface StandIn {
  innerHTML: string;
  textContent: string;
  querySelector(selector: string): StandIn | null;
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
    remove: nothing,
    focus: nothing,
    blur: nothing,
    getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }),
    querySelectorAll: () => [],
    querySelector: () => null,
  };
}

/** The HUD's top bar as mounted for a city stage, with the setting on or off. */
function hudTopBar(on: boolean): string {
  const created: StandIn[] = [];
  const nothing = (): void => undefined;
  vi.stubGlobal('document', {
    createElement: () => {
      const el = standIn();
      created.push(el);
      return el;
    },
    addEventListener: nothing,
    removeEventListener: nothing,
    visibilityState: 'visible',
    activeElement: null,
    documentElement: { lang: '', classList: { contains: () => false } },
  });
  vi.stubGlobal('window', { addEventListener: nothing, removeEventListener: nothing, innerWidth: 1280, innerHeight: 800, matchMedia: () => ({ matches: false }) });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: nothing });
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('cancelAnimationFrame', nothing);
  const bus = new EventBus();
  const saveSys = memorySave();
  const session = new WorldSession(bus);
  session.loadCartridge(getCartridgeById('world_1'), saveSys.getSave(), 'ARCADE');
  const input = {
    isCoarsePointer: () => false,
    hasSeenTouch: () => false,
    isPointerSteerEnabled: () => false,
    isScrubWhileMoving: () => on,
    setVirtualMove: nothing,
    setVirtualScrubHeld: nothing,
    setVirtualStick: nothing,
  };
  const scene = { isReducedMotion: () => false, getActiveQualityTier: () => 'medium' };
  type HudParts = ConstructorParameters<typeof TelemetryHudOverlay>;
  const hud = new TelemetryHudOverlay('ARCADE', bus, session, input as unknown as HudParts[3], scene as unknown as HudParts[4], saveSys, nothing);
  hud.mount(standIn() as unknown as HTMLElement);
  const html = created[0].innerHTML;
  hud.dispose();
  return html;
}

describe('Settings row: Scrub automatically while moving', () => {
  it('uses the exact words of the design', () => {
    expect(AUTO_SCRUB_ROW_LABEL).toBe('Scrub automatically while moving');
    expect(autoScrubToggleLabel(true)).toBe('✓ Scrub automatically: ON');
    expect(autoScrubToggleLabel(false)).toBe('Scrub automatically: OFF');
  });

  it('shows in Accessibility & Comfort with an ON/OFF toggle button that says its state', () => {
    const off = settingsSheetHtml(false);
    const comfort = off.slice(off.indexOf('Accessibility & Comfort'), off.indexOf('>Brushing<'));
    expect(comfort).toContain('Scrub automatically while moving');
    expect(comfort).toMatch(/id="btn-toggle-auto-scrub"[^>]*aria-pressed="false"/);
    expect(comfort).toContain('Scrub automatically: OFF');
    const on = settingsSheetHtml(true);
    expect(on).toMatch(/id="btn-toggle-auto-scrub"[^>]*aria-pressed="true"/);
    expect(on).toContain('✓ Scrub automatically: ON');
  });

  it('is wired to the setting (by reading the source: the page is not drawn here)', () => {
    const hub = readFileSync(join(ROOT, 'src/ui/CompanionHubOverlay.ts'), 'utf8');
    expect(hub).toMatch(/querySelector\('#btn-toggle-auto-scrub'\)\?\.addEventListener\('click'/);
    expect(hub).toContain('this.actions.onToggleScrubWhileMoving?.()');
    const main = readFileSync(join(ROOT, 'src/main.ts'), 'utf8');
    expect(main).toContain('isScrubWhileMoving: () => input.isScrubWhileMoving()');
    expect(main).toContain('onToggleScrubWhileMoving: () => input.setScrubWhileMoving(!input.isScrubWhileMoving())');
  });
});

describe('HUD pill: Auto-scrub on', () => {
  it('reads "Auto-scrub on" and is hidden while the setting is off', () => {
    expect(autoScrubPillHtml(true)).toContain('>Auto-scrub on<');
    expect(autoScrubPillHtml(true)).not.toMatch(/\shidden/);
    expect(autoScrubPillHtml(false)).toMatch(/\shidden/);
  });

  it('sits beside the goal line in the stage HUD, shown only while auto-scrub is on', () => {
    const on = hudTopBar(true);
    const off = hudTopBar(false);
    for (const html of [on, off]) {
      expect(html).toContain('id="hud-auto-scrub-pill"');
      expect(html.indexOf('id="hud-auto-scrub-pill"')).toBeGreaterThan(html.indexOf('id="hud-objective"'));
    }
    expect(on).toContain(autoScrubPillHtml(true));
    expect(off).toContain(autoScrubPillHtml(false));
  });
});
