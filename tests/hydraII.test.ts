import { describe, expect, it } from 'vitest';
import { type BufferGeometry, type Mesh, type MeshBasicMaterial, PerspectiveCamera, type RingGeometry } from 'three';
import { findNearestZipMouth, zipHeading } from '../src/engine/physics/CollisionSystem';
import { fovDeg, stageCamera, zipLandingOpacity } from '../src/engine/render/brushCamera';
import { uiTranslator } from '../src/i18n/uiTranslator';
import { computeObjectiveBreadcrumb, reefArmorLabel, vaultGoal } from '../src/ui/hudHelpers';
import { TelemetryHudOverlay } from '../src/ui/TelemetryHudOverlay';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave, createDefaultWorldRecord } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { BONUS_WORLD_IDS, getCartridgeById } from '../src/worlds/worldRegistry';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { hydraIIMesh, hydraInlays } from '../src/engine/render/models/hydraII';

const idle = { moveX: 0, moveZ: 0, scrubHeld: false, aimWorldPos: null,
  fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false };

function cross(s: WorldSession, gap = 0, reverse = false) {
  const { endpointA: a, endpointB: b } = s.cartridge.interdentalAlleys[gap];
  const [from, to] = reverse ? [b, a] : [a, b];
  const k = 0.8 / Math.hypot(from.x - to.x, from.z - to.z);
  s.probePos = { x: from.x + (from.x - to.x) * k, z: from.z + (from.z - to.z) * k };
  s.step(1 / 60, { ...idle, fireFlossRequested: true, aimWorldPos: to });
  expect(s.probeZip).toBeTruthy();
}

describe('HYDRA-II', () => {
  it('keeps the reef armor total after the timed brush expires', () => {
    const session = new WorldSession(new EventBus());
    const reef = getCartridgeById('world_6');
    session.loadCartridge(reef, createDefaultSave(), 'ARCADE');
    const badge = () => reefArmorLabel(session.grid.getFluorapatiteRatio(), session.getFluorapatiteInfusionSec());
    expect(badge()).toBe('Fluoride armor 0%');
    session.probePos = { ...reef.salivaSprings[0] };
    session.step(1 / 60, idle);
    const percent = Math.round(session.grid.getFluorapatiteRatio() * 100);
    expect(percent).toBeGreaterThan(0);
    expect(badge()).toBe(`Armor ${percent}% • Brush 9s`);
    session.probePos = { ...reef.probeSpawn };
    for (let i = 0; i < 9 * 60 - 1; i++) session.step(1 / 60, idle);
    expect(badge()).toBe(`Armor ${percent}% • Brush 1s`);
    session.step(1 / 60, idle);
    expect(badge()).toBe(`Fluoride armor ${percent}%`);
  });

  it('points through each gap and reverses on arrival, independent of the ship’s heading', () => {
    for (const id of BONUS_WORLD_IDS) {
      const cart = getCartridgeById(id);
      for (const { endpointA: a, endpointB: b } of cart.interdentalAlleys) {
        for (const [from, to] of [[a, b], [b, a]]) {
          const hint = findNearestZipMouth(from, cart.interdentalAlleys, cart.wallBoxes)!;
          expect(hint.inZipRange && hint.blockedToWalking).toBe(true);
          expect(hint.exit).toEqual(to);
          const angle = zipHeading(hint);
          const length = Math.hypot(to.x - from.x, to.z - from.z);
          expect(Math.cos(angle)).toBeCloseTo((to.x - from.x) / length);
          expect(Math.sin(angle)).toBeCloseTo((to.z - from.z) / length);
        }
      }
    }
  });

  it('keeps the flat zip marker pointing through the lock and hides it during the crossing', () => {
    const batch = new EntityBatchRenderer('packed');
    batch.useAppStageLook(true);
    const { zipReticle } = batch as unknown as { zipReticle: Mesh<BufferGeometry, MeshBasicMaterial> };
    const session = new WorldSession(new EventBus());
    const update = () => batch.update({ dt: 1 / 60, nowSec: 1, mode: 'ARCADE', session,
      scrubbingActive: false, companionSmoothness: 0, reducedMotion: false, companionVisible: false });
    for (const id of BONUS_WORLD_IDS) {
      const city = getCartridgeById(id);
      for (const reverse of [false, true]) {
        session.loadCartridge(city, createDefaultSave(), 'ARCADE');
        const { endpointA: a, endpointB: b } = city.interdentalAlleys[0];
        const [entry, exit] = reverse ? [b, a] : [a, b];
        session.probePos = { ...entry };
        update();
        expect([zipReticle.visible, batch.hasZipLanding]).toEqual([true, true]);
        expect(zipReticle.material.opacity).toBe(1);
        expect(zipReticle.rotation.y).toBeCloseTo(-zipHeading({ entry, exit }));
        cross(session, 0, reverse);
        update();
        expect([zipReticle.visible, batch.hasZipLanding]).toEqual([false, false]);
      }
    }
    batch.dispose();
  });

  it('keeps every foil inside the height and turning radius used by the camera', () => {
    const wing = hydraIIMesh(false);
    const points = wing.geometry.getAttribute('position');
    let radius = 0, height = 0;
    for (let i = 0; i < points.count; i++) {
      radius = Math.max(radius, Math.hypot(points.getX(i), points.getZ(i)));
      height = Math.max(height, points.getY(i));
    }
    expect(radius).toBeLessThanOrEqual(1.73);
    expect(height).toBeLessThanOrEqual(0.62);
    wing.geometry.dispose();
    wing.material.dispose();
  });

  it('keeps fallback hover out of the sweep camera even during a scrub', () => {
    const batch = new EntityBatchRenderer();
    batch.useAppStageLook(true);
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_6'), createDefaultSave(), 'ARCADE');
    const heights = [0, 0.2, 0.7].map(nowSec => {
      batch.update({ dt: 1 / 60, nowSec, mode: 'ARCADE', session, scrubbingActive: true,
        companionSmoothness: 0, reducedMotion: false, companionVisible: false });
      expect(batch.sweepHullHeight).toBeCloseTo(session.probeY + 0.52);
      expect(batch.foilHoverAllowance).toBe(0.3);
      return batch.hullHeight;
    });
    expect(new Set(heights).size).toBe(3);
    batch.dispose();
  });

  it('holds the wings level through flat locks and keeps the dive in Quest and east-west gaps', () => {
    const session = new WorldSession(new EventBus());
    for (const flat of [false, true]) {
      const batch = new EntityBatchRenderer();
      if (flat) batch.useAppStageLook(true);
      const { probeGroup } = batch as unknown as { probeGroup: Mesh };
      for (const id of BONUS_WORLD_IDS) {
        const city = getCartridgeById(id);
        city.interdentalAlleys.forEach(({ endpointA, endpointB }, index) => {
          session.loadCartridge(city, createDefaultSave(), 'ARCADE');
          cross(session, index);
          batch.update({ dt: 1 / 60, nowSec: 1, mode: 'ARCADE', session, scrubbingActive: false,
            companionSmoothness: 0, reducedMotion: true, companionVisible: false });
          const lock = flat && endpointA.x === endpointB.x;
          expect([probeGroup.rotation.x, probeGroup.rotation.z, probeGroup.scale.x])
            .toEqual(lock ? [0, 0, 1] : [0.25, -0.18, 1.25]);
          // Keep flight time and world position intact. Only a flat side zip
          // needs lift over the intervening lip while the hull is banked.
          const start = batch.hullHeight;
          const zip = session.probeZip!;
          for (const t of [0.5, 1]) {
            zip.elapsed = zip.duration * t;
            batch.update({ dt: 0, nowSec: 1, mode: 'ARCADE', session, scrubbingActive: false,
              companionSmoothness: 0, reducedMotion: true, companionVisible: false });
            expect(batch.hullHeight - start).toBeCloseTo(flat && !lock && t === 0.5 ? 0.5 : 0);
          }
        });
      }
      batch.dispose();
    }
  });

  function zipHud(session: WorldSession) {
    const attrs = new Map<string, string>();
    const classes = new Set<string>();
    const prompt = {
      ariaHidden: 'true',
      innerHTML: '',
      style: { setProperty: attrs.set.bind(attrs), removeProperty: attrs.delete.bind(attrs) },
      setAttribute: attrs.set.bind(attrs), removeAttribute: attrs.delete.bind(attrs),
      classList: {
        toggle(key: string, enabled: boolean) { if (enabled) classes.add(key); else classes.delete(key); },
        remove(key: string) { classes.delete(key); },
      },
    };
    const hud = Object.create(TelemetryHudOverlay.prototype);
    Object.assign(hud, {
      session, input: {}, paused: false, zipPromptEl: prompt, zipScreenBox: { active: false }, isTouchUi: () => true,
      frameBounds: { w: 390, h: 844, hudBottom: 80, deckTop: 750 },
      labelSize: () => ({ w: 140, h: 40 }),
      sceneMgr: { worldToScreen: () => ({ x: 260, y: 305, visible: true }) },
    });
    return { hud, attrs, classes, prompt };
  }

  it('shows the live binding on a short desktop and keeps the touch prompt on a phone', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_7'), createDefaultSave());
    const { hud, prompt } = zipHud(session);
    hud.mode = 'ARCADE';
    hud.legend = hud.legendNow();
    delete hud.isTouchUi;
    hud.isCompactScreen = () => true;
    hud.input = { isCoarsePointer: () => false, hasSeenTouch: () => false };
    Object.assign(hud.frameBounds, { w: 844, h: 390, deckTop: 310 });
    cross(session);
    for (let i = 0; i < 24; i++) session.step(1 / 60, idle);
    hud.tickZipPrompt();
    expect(prompt.innerHTML).toContain('to Zip!');
    expect(prompt.innerHTML).not.toContain('Tap to Zip!');
    hud.input.isCoarsePointer = () => true;
    hud.tickZipPrompt();
    expect(prompt.innerHTML).toContain('Tap to Zip!');
  });

  it('offers a return Zip on the first step that can accept the tap', () => {
    for (const id of ['world_1', ...BONUS_WORLD_IDS]) {
      const session = new WorldSession(new EventBus());
      session.loadCartridge(getCartridgeById(id), createDefaultSave());
      const { hud, classes, prompt } = zipHud(session);
      hud.mode = 'ARCADE';
      hud.legend = hud.legendNow();
      const highlights = new Map<string, boolean>();
      for (const key of ['flossRingEl', 'flossDeskBtnEl']) {
        hud[key] = { classList: { toggle(name: string, on: boolean) {
          if (name === 'zip-ready') highlights.set(key, on);
        } } };
      }
      const { endpointA } = session.cartridge.interdentalAlleys[0];
      cross(session);
      hud.tickZipPrompt();
      expect(hud.zipScreenBox.active).toBe(false);
      for (let i = 0; session.probeZip && i < 30; i++) session.step(1 / 60, idle);
      expect(session.probeZip).toBeNull();
      for (let step = 1; step <= 6; step++) {
        hud.tickZipPrompt();
        const ready = step === 6;
        expect(hud.zipScreenBox.active).toBe(ready);
        expect(classes.has('ready')).toBe(ready);
        expect(prompt.style).toMatchObject({ pointerEvents: ready ? 'auto' : 'none' });
        expect(prompt.ariaHidden).toBe(String(!ready));
        expect([...highlights.values()]).toEqual([ready, ready]);
        if (session.hydraII) expect(hud.zipDestination).toEqual(endpointA);
        session.step(1 / 60, { ...idle, fireFlossRequested: true, aimWorldPos: endpointA });
        expect(Boolean(session.probeZip)).toBe(ready);
      }
    }
  });

  it('places the reef zip above the ship or toward the landing on a short phone', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_6'), createDefaultSave());
    const { hud } = zipHud(session);
    hud.legend = hud.legendNow();
    const { endpointA: a, endpointB: b } = session.cartridge.interdentalAlleys[0];
    for (const [entry, exit] of [[a, b], [b, a]]) {
      session.probePos = { ...entry };
      hud.frameBounds = { w: 390, h: 844, hudBottom: 81, deckTop: 750 };
      hud.tickZipPrompt();
      expect(hud.zipScreenBox.cy + hud.zipScreenBox.halfH).toBeLessThan(200);
      hud.frameBounds = { w: 844, h: 390, hudBottom: 81, deckTop: 296 };
      hud.tickZipPrompt();
      expect((hud.zipScreenBox.cx - 260) * Math.sign(exit.x - entry.x)).toBeGreaterThan(24);
      hud.frameBounds = { w: 568, h: 320, hudBottom: 81, deckTop: 226 };
      hud.tickZipPrompt();
      const { cx, halfW } = hud.zipScreenBox;
      expect((cx - 260) * Math.sign(exit.x - entry.x)).toBeGreaterThan(halfW);
      expect(Math.min(cx, 568 - cx)).toBeGreaterThan(halfW);
    }
  });

  it('keeps the return tap but retires Closer to Zip while leaving either Reef bank', () => {
    for (const reverse of [false, true]) {
      const session = new WorldSession(new EventBus());
      session.loadCartridge(getCartridgeById('world_6'), createDefaultSave());
      const { hud, prompt, classes } = zipHud(session);
      hud.mode = 'ARCADE';
      hud.legend = hud.legendNow();
      const { endpointA, endpointB } = session.cartridge.interdentalAlleys[2];
      const exit = reverse ? endpointA : endpointB;
      const dx = reverse ? -1 : 1;
      const move = (distance: number) => {
        session.probePos = { x: exit.x + dx * distance, z: exit.z };
        hud.tickZipPrompt();
      };
      move(2);
      expect(hud.zipScreenBox.active).toBe(true); // first approach
      cross(session, 2, reverse);
      hud.tickZipPrompt();
      expect(prompt.style).toMatchObject({ visibility: 'hidden', pointerEvents: 'none' });
      for (let i = 0; session.probeZip && i < 30; i++) session.step(1 / 60, idle);
      expect(session.probeZip).toBeNull();
      for (let i = 0; i < 5; i++) session.step(1 / 60, idle);
      move(1.6);
      expect(classes.has('zip-crossed')).toBe(true);
      expect(prompt.ariaHidden).toBe('false');
      expect(prompt.style).toMatchObject({ visibility: '', pointerEvents: 'auto' });
      move(1.7);
      move(2.2);
      move(2.2); // a stationary frame must not bring back the hint
      expect(hud.zipScreenBox.active).toBe(false);
      expect(prompt.ariaHidden).toBe('true');
      expect(prompt.style).toMatchObject({ visibility: 'hidden', pointerEvents: 'none' });
      move(2.1);
      expect(hud.zipScreenBox.active).toBe(true);
      expect(prompt.style).toMatchObject({ visibility: '', pointerEvents: 'none' });
      move(1.5);
      expect(prompt.ariaHidden).toBe('false');
      expect(classes.has('ready')).toBe(true);
    }
  });

  it('allows fresh approaches after leaving the Reef mouth, changing gaps or pausing', () => {
    for (const reset of ['distance', 'other', 'pause']) {
      const session = new WorldSession(new EventBus());
      session.loadCartridge(getCartridgeById('world_6'), createDefaultSave());
      const { hud } = zipHud(session);
      hud.mode = 'ARCADE';
      hud.legend = hud.legendNow();
      cross(session, 2);
      hud.tickZipPrompt();
      for (let i = 0; session.probeZip && i < 30; i++) session.step(1 / 60, idle);
      expect(session.probeZip).toBeNull();
      session.probePos = { x: 46.5, z: 22 };
      hud.tickZipPrompt();
      expect(hud.zipScreenBox.active).toBe(false);
      if (reset === 'pause') hud.paused = true;
      else session.probePos = { x: reset === 'other' ? 46.5 : 51.86, z: reset === 'other' ? 10 : 22 };
      hud.tickZipPrompt();
      expect(hud.zipScreenBox.active).toBe(reset === 'other');
      hud.paused = false;
      session.probePos = { x: 46.6, z: 22 };
      hud.tickZipPrompt();
      expect(hud.zipScreenBox.active).toBe(true);
    }
  });

  it('shows one current Reef multiplier beside its zip gain and clear of the centre', () => {
    const bus = new EventBus(), session = new WorldSession(bus);
    session.loadCartridge(getCartridgeById('world_6'), createDefaultSave());
    const { hud } = zipHud(session);
    const labels = Array.from({ length: 3 }, () => ({
      active: false, el: { style: { transform: '' }, textContent: '' },
    }));
    Object.assign(hud, {
      bus, mode: 'ARCADE', disposers: { add() {} }, coachSaw() {}, showToast() {},
      callouts: labels, frameOccupiedBoxes: [], isCompactScreen: () => true,
      frameBounds: { w: 844, h: 390, stripLeft: 8, stripRight: 468, hudBottom: 81, deckTop: 296 },
      sceneMgr: { isReducedMotion: () => true, worldToScreen: () => ({ x: 422, y: 190, visible: true }) },
    });
    hud.bindBusEvents();
    hud.spawnCallout('1.25x Synergy!', session.probePos, 'gold', 1.3, 2.4, 'combo');
    cross(session, 2);
    hud.spawnCallout('1.50x Synergy!', session.probePos, 'gold', 1.3, 2.4, 'combo');
    hud.tickCallouts(1 / 60);
    const active = labels.filter(c => c.active);
    expect(active).toHaveLength(2);
    expect(active.some(c => c.el.textContent.includes('1.50'))).toBe(true);
    expect(active.some(c => c.el.textContent.includes('Surge'))).toBe(true);
    for (const label of active) {
      const x = parseFloat(label.el.style.transform.split('(')[1]);
      expect(Math.abs(x - 422)).toBeGreaterThan(250);
    }
  });

  it('keeps the first Baltimore Zip prompt off both wings and on screen', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_7'), createDefaultSave());
    const { hud } = zipHud(session);
    hud.legend = hud.legendNow();
    session.probePos = { x: 9, z: 8.94 };
    // Measured entry projections at 2×, with a longer translated label.
    hud.frameBounds = { w: 844, h: 390, hudBottom: 81, deckTop: 296 };
    hud.sceneMgr.worldToScreen = () => ({ x: 433, y: 213, visible: true });
    hud.tickZipPrompt();
    expect(hud.zipScreenBox.active).toBe(true);
    expect(hud.zipScreenBox.cx + hud.zipScreenBox.halfW).toBeLessThan(321);
    hud.mode = 'ARCADE';
    hud.frameBounds.sideInset = 47;
    hud.labelSize = () => ({ w: 218, h: 40 });
    hud.sceneMgr.worldToScreen = () => ({ x: 385, y: 180, visible: true });
    hud.tickZipPrompt();
    expect(hud.zipScreenBox.cx - hud.zipScreenBox.halfW).toBeGreaterThanOrEqual(47);
    expect(hud.zipScreenBox.cx + hud.zipScreenBox.halfW).toBeLessThan(330);
    hud.frameBounds = { w: 568, h: 320, hudBottom: 81, deckTop: 226 };
    hud.sceneMgr.worldToScreen = () => ({ x: 317, y: 168, visible: true });
    hud.labelSize = () => ({ w: 214, h: 40 });
    hud.tickZipPrompt();
    expect(hud.zipScreenBox.cx - hud.zipScreenBox.halfW).toBeGreaterThanOrEqual(8);
    hud.frameBounds = { w: 390, h: 844, hudBottom: 127, deckTop: 750 };
    hud.sceneMgr.worldToScreen = () => ({ x: 138, y: 357, visible: true });
    hud.tickZipPrompt();
    expect(hud.zipScreenBox.cy + hud.zipScreenBox.halfH).toBeLessThan(344);
    expect(hud.zipScreenBox.cy - hud.zipScreenBox.halfH).toBeGreaterThan(127);
  });

  it('keeps the return button above the Baltimore landing ring on a portrait phone', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_7'), createDefaultSave());
    const { hud } = zipHud(session);
    hud.legend = hud.legendNow();
    const { endpointA: a, endpointB: b } = session.cartridge.interdentalAlleys[0];
    session.probePos = { ...b };
    // The entry projects below the top of the far rim at both zooms.
    hud.sceneMgr.worldToScreen = (x: number, _y: number, z: number) =>
      ({ x: 195 + (x - a.x) * 42, y: z === a.z ? 343 : 352, visible: true });
    hud.tickZipPrompt();
    expect(hud.zipScreenBox.active).toBe(true);
    expect(hud.zipScreenBox.cy + hud.zipScreenBox.halfH).toBeLessThan(343 - 23);
    expect(hud.zipScreenBox.cy - hud.zipScreenBox.halfH).toBeGreaterThan(80);
  });

  it('translates the complete touch prompt, turns on the return and clears the direction on pause', async () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    const { hud, attrs, classes, prompt } = zipHud(session);
    await uiTranslator.setLanguage('es');
    try {
      hud.legend = hud.legendNow();
      session.probePos = { x: 37, z: 13.25 };
      hud.tickZipPrompt();
      expect(prompt.innerHTML).toContain('¡Toca para lanzar!');
      expect(attrs.get('aria-description')).toBe(uiTranslator.t('Move down'));
      expect(parseFloat(attrs.get('--zip-turn')!)).toBeCloseTo(3 * Math.PI / 4);
      session.probePos = { x: 38, z: 17.8 };
      hud.tickZipPrompt();
      expect(attrs.get('aria-description')).toBe(uiTranslator.t('Move up'));
      expect(parseFloat(attrs.get('--zip-turn')!)).toBeCloseTo(-Math.PI / 4);
      expect(prompt.ariaHidden).toBe('false');
      expect(classes.has('zip-crossed')).toBe(false);
      // Leave and return facing the same way between HUD ticks.
      const gap = session.cartridge.interdentalAlleys.findIndex(g => g.endpointA.z !== g.endpointB.z);
      cross(session, gap);
      for (let i = 0; i < 60; i++) session.step(1 / 60, idle);
      session.probePos = { x: 38, z: 17.8 };
      hud.tickZipPrompt();
      expect(classes.has('zip-crossed')).toBe(true);
      expect(attrs.get('aria-description')).toBe(uiTranslator.t('Move up') + ' • Ya lo cruzaste');
      hud.paused = true;
      hud.tickZipPrompt();
      expect(attrs.has('--zip-turn')).toBe(false);
      expect(attrs.has('aria-description')).toBe(false);
      expect(classes.has('zip-crossed')).toBe(false);
      expect(prompt.ariaHidden).toBe('true');
    } finally {
      await uiTranslator.setLanguage('en');
    }
  });

  it('tracks every gap in both directions even at full charge, then forgets it on a new dive', () => {
    for (const id of BONUS_WORLD_IDS) {
      const bus = new EventBus();
      const s = new WorldSession(bus);
      const counts: number[] = [];
      bus.on('floss:sliced', ({ newGapCount }) => { if (newGapCount !== undefined) counts.push(newGapCount); });
      const cart = getCartridgeById(id);
      s.loadCartridge(cart, createDefaultSave());
      cart.interdentalAlleys.forEach(({ id }, index) => {
        expect(s.hasCrossedGap(id)).toBe(false);
        for (const reverse of [true, false]) {
          s.surgeMeter = 100;
          cross(s, index, reverse);
          expect(s.hydraCharge).toBe(0);
          expect(s.hasCrossedGap(id)).toBe(true);
          expect(counts).toEqual(Array.from({ length: index + 1 }, (_, i) => i + 1));
          for (let i = 0; i < 60; i++) s.step(1 / 60, idle);
        }
      });
      s.loadCartridge(cart, createDefaultSave());
      expect(cart.interdentalAlleys.some(g => s.hasCrossedGap(g.id))).toBe(false);
      s.loadCartridge(getCartridgeById('world_1'), createDefaultSave());
      cross(s);
      expect(s.hasCrossedGap(s.cartridge.interdentalAlleys[0].id)).toBe(false);
      expect(counts).toHaveLength(cart.interdentalAlleys.length);
    }
  });

  it('names only the targets Floss hit and leaves the scoring count alone', () => {
    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(getCartridgeById('world_6'), createDefaultSave());
    const hud = Object.create(TelemetryHudOverlay.prototype);
    const toasts: string[] = [], callouts: string[] = [], scores: number[] = [];
    Object.assign(hud, {
      bus, session, disposers: { add() {} }, coachSaw() {}, mutansPopCalloutCooldown: 0,
      zipScreenBox: { active: false },
      showToast: (text: string) => toasts.push(text), spawnCallout: (text: string) => callouts.push(text),
    });
    hud.bindBusEvents();
    bus.on('floss:sliced', e => scores.push(e.targetsHit));
    const cast = () => {
      toasts.length = callouts.length = 0;
      session.step(1 / 60, { ...idle, fireFlossRequested: true, aimWorldPos: { x: 32, z: 19.5 } });
      for (let i = 0; i < 20; i++) session.step(1 / 60, idle);
    };
    const bridge = () => ({ id: 'test', a: { x: 31, z: 21 }, b: { x: 33, z: 21 }, intact: true });
    const crystal = session.sucroseCrystals[1];
    cast();
    expect(crystal.intact).toBe(false);
    expect(toasts).toEqual(['Crystal Shattered!']);
    expect(callouts).toEqual(['+' + Math.round(session.surgeMeter) + ' Surge']);
    session.mutans.push({ id: 99, pos: { x: 32, z: 21 }, vel: { x: 1, z: 0 }, hopPhase: 0,
      hp: 2, stunRemaining: 1, acidDropCooldown: 4, parentSucroseId: crystal.id });
    cast();
    expect(callouts).toEqual(['🦠 Cavity germ popped!']);
    expect(toasts).toHaveLength(0);
    cast();
    expect(callouts).toEqual(['No hit, aim at gem or alley']);
    session.bridges.push(bridge());
    cast();
    expect(toasts).toEqual(['🧵 Floss cut 1 plaque bridge!']);
    expect(callouts[0]).toMatch(/^Severed ×1/);
    session.bridges = [bridge()];
    crystal.intact = true;
    crystal.hp = 4;
    session.surgeMeter = 100;
    cast();
    expect(toasts).toEqual(['🧵 Floss cut 1 plaque bridge!']);
    expect(callouts).toEqual(['Crystal Shattered!', 'Severed ×1']);
    expect(scores).toEqual([1, 0, 0, 1, 2]);
    callouts.length = 0;
    bus.emit('sucrose:shattered', { crystalId: crystal.id, via: 'brush', pos: crystal.pos });
    expect(callouts).toEqual(['Crystal Shattered!']);
    callouts.length = toasts.length = 0;
    const slice = { from: session.probePos, to: crystal.pos, targetsHit: 1, bridgesCut: 0, surgeDelta: 0 };
    bus.emit('floss:sliced', { ...slice, zipped: true, newGapCount: 1, epsCellsCracked: 2 });
    expect(toasts).toEqual(['Gaps explored • 1/4']);
    expect(callouts).toEqual(['Crystal Shattered!', '💥 Dome cracked!']);
    callouts.length = toasts.length = 0;
    bus.emit('floss:sliced', { ...slice, zipped: false, epsCellsCracked: 0 });
    expect(toasts).toEqual(['Crystal Shattered!']);
    expect(callouts).toHaveLength(0);
  });

  it('keeps one instruction from the first Vault cut through deflection, clearance and restoration', () => {
    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    const hud = Object.create(TelemetryHudOverlay.prototype);
    const toasts: string[] = [], labels: string[] = [];
    Object.assign(hud, {
      bus, session, mode: 'ARCADE', disposers: { add() {} }, coachSaw() {}, epsCalloutCooldown: 0,
      seenHints: new Set(['first_colony']), toastTimerSec: 0, zipScreenBox: { active: false },
      isCompactScreen: () => false, isTouchUi: () => false,
      toastEl: {
        style: {}, classList: { remove() {}, toggle() {}, contains: () => false },
        ownerDocument: { createElement: () => ({ setAttribute() {} }), createTextNode: (textContent: string) => ({ textContent }) },
        replaceChildren: (...nodes: { textContent: string }[]) => toasts.push(nodes.map(n => n.textContent).join('')),
      },
      spawnCallout: (text: string) => labels.push(text),
    });
    hud.bindBusEvents();
    const goal = (keys = false) => computeObjectiveBreadcrumb({
      mode: 'ARCADE', sealed: session.sealedDistricts, districtClean: [0, 0, 0],
      worldCleanRatio: session.grid.getWorldCleanRatio(), sitesLeftOpen: session.sites.filter(s => !s.restored).length,
      domesRemaining: session.grid.getEpsArmorRemainingRatio() > 0, surgeReady: session.surgeMeter >= 100,
      vaultGoal: vaultGoal(session),
    }, keys ? { floss: 'L', surge: 'P' } : false);
    expect(goal()).toContain('Crack the dome');
    for (let i = 0; i < 3; i++) {
      session.step(1 / 60, { ...idle, fireFlossRequested: true });
      for (let n = 0; n < 37; n++) session.step(1 / 60, idle);
      expect(goal()).toBe('Move closer to the dome');
    }
    expect(toasts).toEqual(Array(3).fill('💥 Dome hit!'));
    for (let i = 0; i < 32; i++) session.step(1 / 60, { ...idle, scrubHeld: true, moveZ: -1 });
    expect(toasts[3]).toBe('🛡️ Brush blocked!');
    expect(labels.join(' ')).not.toMatch(/scrub|dome|blocked/i);
    expect(goal()).toBe('Floss around the edges!');
    expect(goal(true)).toBe('Floss [L] around the edges!');
    // The northbound brush went beyond the near rim. A third follow-up
    // misses the sliver behind it. Clearing it must retire the hint.
    const cast = () => {
      session.step(1 / 60, { ...idle, fireFlossRequested: true });
      for (let n = 0; n < 37; n++) session.step(1 / 60, idle);
    };
    cast();
    cast();
    cast();
    expect(toasts.at(-1)).toBe('Turn toward the rim!');
    expect(labels.join(' ')).not.toContain('alley');
    session.surgeMeter = 100;
    expect(goal(true)).toContain('Surge [P]');
    session.step(1 / 60, { ...idle, fireRinseRequested: true });
    expect(session.grid.getEpsArmorRemainingRatio()).toBeGreaterThan(0);
    expect(goal()).toBe('Scrub the glowing ring!');
    expect(toasts.at(-1)).toBe('💥 Dome hit!');
    expect(toasts.join(' ')).not.toContain('scrub clean');
    session.sites[0].restored = true;
    expect(goal()).toContain('Restore 9 colonies');
    session.probePos = { x: 28, z: 10 };
    expect(goal()).toContain('Crack the dome');
    hud.epsCalloutCooldown = 0;
    const restored = { pos: session.sites[0].pos, siteId: session.sites[0].id, districtIdx: 0 };
    bus.emit('site:restored', { ...restored, surgeDelta: 0 });
    expect(toasts.at(-1)).toBe('Colony Restored!');
    bus.emit('site:restored', { ...restored, surgeDelta: 20.8 });
    bus.emit('eps:deflected', { pos: session.probePos, warnings: 1 });
    bus.emit('eps:cracked', { pos: session.probePos, via: 'floss', cellsCracked: 3 });
    expect(toasts.at(-1)).toBe('Colony Restored! +21 Surge');
    expect(hud.epsCalloutCooldown).toBe(0);
  });

  it('checks each Vault rim independently and never treats a partial Surge as a full clear', () => {
    const session = new WorldSession(new EventBus());
    const vault = getCartridgeById('world_8');
    for (const { cx, cz } of vault.epsDomes!) {
      session.loadCartridge(vault, createDefaultSave());
      session.probePos = { x: cx, z: cz };
      expect(vaultGoal(session)).toBeUndefined();
      session.grid.applyFlossSegment(cx, cz, cx, cz, 0.16);
      expect(vaultGoal(session)).toBe('edges');
      session.surgeMeter = 100;
      session.step(1 / 60, { ...idle, fireRinseRequested: true });
      expect(vaultGoal(session)).toBe('ring');
    }
    session.loadCartridge(vault, createDefaultSave());
    session.probePos = { x: 10, z: 12 };
    session.surgeMeter = 100;
    session.step(1 / 60, { ...idle, fireRinseRequested: true });
    expect(vaultGoal(session)).toBeUndefined();
    session.probePos.z = 20;
    expect(vaultGoal(session)).toBe('edges');
    session.loadCartridge(getCartridgeById('world_5'), createDefaultSave());
    session.probePos = { x: 15.5, z: 16 };
    session.grid.applyFlossSegment(15.5, 16, 15.5, 16, 0.16);
    expect(vaultGoal(session)).toBeUndefined();
  });

  it('shows the latest Vault multiplier on narrow screens without replacing the zip reward', () => {
    for (const width of [464, 480, 499, 500]) {
      const session = new WorldSession(new EventBus());
      session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
      const { hud } = zipHud(session);
      const labels = Array.from({ length: 3 }, () => ({ active: false, el: { className: '', textContent: '' } }));
      Object.assign(hud, {
        mode: 'ARCADE', isCompactScreen: () => true, callouts: labels,
        frameBounds: { w: width, h: 320 },
      });
      hud.spawnCallout('2.25x Synergy!', session.probePos, 'gold', 1.3, 2.4, 'combo');
      hud.spawnCallout('Zipped! +34 Surge', session.probePos, 'cyan', 1.35, 1.6, 'east');
      hud.spawnCallout('2.50x Synergy!', session.probePos, 'gold', 1.3, 2.4, 'combo');
      const active = labels.filter(c => c.active);
      const combos = active.filter(c => c.el.className.includes('combo-feedback'));
      expect(combos).toHaveLength(width < 500 ? 1 : 2);
      expect(combos.at(-1)?.el.textContent).toContain('2.50');
      expect(active.some(c => c.el.textContent.includes('34'))).toBe(true);
    }
  });

  it('ends a fading gain only when the Vault return button displaces it on a narrow phone', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    session.probePos = { x: 43, z: 22 };
    const { hud } = zipHud(session);
    const style = { transform: '', opacity: '' };
    const label = { active: false, el: { style }, pilotRight: false };
    Object.assign(hud, {
      mode: 'ARCADE', isCompactScreen: () => true, callouts: [label],
      frameBounds: { w: 480, h: 320, stripLeft: 24, stripRight: 304, stripBottom: 90,
        hudBottom: 90, cornerBottom: 40, deckTop: 226, sideInset: 24 },
      frameOccupiedBoxes: [], labelSize: () => ({ w: 70, h: 73 }),
      sceneMgr: { isReducedMotion: () => false, worldToScreen: () => ({ x: 240, y: 140, visible: true }) },
    });
    hud.spawnCallout('Slime Boing!', session.probePos, 'gold', 1, 1.7, 'pilot');
    label.pilotRight = true;
    hud.tickCallouts(0.12);
    expect(style.transform).toContain('scale(1.000)');
    hud.tickCallouts(0.72);
    expect(label.active).toBe(true);
    expect(Number(style.opacity)).toBeGreaterThan(0);
    hud.frameOccupiedBoxes.push({ cx: 384, cy: 137, halfW: 72, halfH: 40 });
    hud.tickCallouts(1 / 60);
    expect(label.active).toBe(false);
    expect(style.opacity).toBe('0');
  });

  it('keeps both directions of the last Vault zip clear of the banking wing on a small phone', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    const { hud } = zipHud(session);
    hud.legend = hud.legendNow();
    hud.frameBounds = { w: 640, h: 360, hudBottom: 90, deckTop: 266, sideInset: 16 };
    hud.sceneMgr.worldToScreen = () => ({ x: 320, y: 157, visible: true });
    hud.labelSize = () => ({ w: 176, h: 41 });
    // At 2× the wing reaches 72 px beyond the projected mouth during the return.
    const { endpointA: a, endpointB: b } = session.cartridge.interdentalAlleys[2];
    for (const [entry, exit] of [[a, b], [b, a]]) {
      session.probePos = { ...entry };
      hud.tickZipPrompt();
      const { active, cx, cy, halfW, halfH } = hud.zipScreenBox;
      expect(active).toBe(true);
      expect((cx - 320) * Math.sign(exit.x - entry.x) - halfW).toBeGreaterThan(72);
      expect(Math.min(cx, 640 - cx) - halfW).toBeGreaterThanOrEqual(16);
      expect(cy - halfH).toBeGreaterThan(90);
      expect(cy + halfH).toBeLessThan(266);
    }
  });

  it('leaves the drop open between the Prism Vault return button and the Surge reward', () => {
    const bus = new EventBus(), session = new WorldSession(bus);
    session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    const { hud } = zipHud(session);
    const style = { transform: '' };
    Object.assign(hud, {
      bus, mode: 'ARCADE', disposers: { add() {} }, coachSaw() {}, isCompactScreen: () => true, showToast() {},
      frameOccupiedBoxes: [], frameBounds: { w: 844, h: 390, hudBottom: 81, deckTop: 296 },
      callouts: [{ active: false, el: { style } }],
      sceneMgr: { isReducedMotion: () => true, worldToScreen: () => ({ x: 422, y: 224, visible: true }) },
    });
    hud.legend = hud.legendNow();
    hud.bindBusEvents();
    session.probePos = { ...session.cartridge.interdentalAlleys[1].endpointA };
    hud.tickZipPrompt();
    expect(hud.zipScreenBox.cx + hud.zipScreenBox.halfW).toBeLessThan(320);
    cross(session, 1);
    hud.tickCallouts(1 / 60);
    expect(Number(style.transform.split('(')[1].split('px')[0]) - 70).toBeGreaterThan(550);
    hud.frameBounds = { w: 390, h: 844, hudBottom: 110, deckTop: 750 };
    hud.sceneMgr.worldToScreen = () => ({ x: 195, y: 450, visible: true });
    hud.tickCallouts(1 / 60);
    expect(Number(style.transform.split(', ')[1].split('px')[0])).toBeLessThan(300);
    // At full size the reward grows another 8% during its entrance.
    hud.frameBounds = { w: 500, h: 360, hudBottom: 90, deckTop: 266, sideInset: 24 };
    hud.labelSize = () => ({ w: 95, h: 57 });
    hud.sceneMgr.worldToScreen = () => ({ x: 250, y: 175, visible: true });
    hud.tickCallouts(1 / 60);
    const cx = parseFloat(style.transform.split('(')[1]);
    expect(cx).toBeGreaterThan(370);
    expect(cx + 95 * 0.54).toBeLessThanOrEqual(500 - 24);
  });

  it('keeps just the latest gain beside the exposed Star Dock gem, without swallowing other events', () => {
    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    const hud = Object.create(TelemetryHudOverlay.prototype);
    const callouts = Array.from({ length: 4 }, () => ({ active: false, el: { textContent: '' } }));
    Object.assign(hud, {
      bus, session, callouts, mode: 'ARCADE', disposers: { add() {} }, coachSaw() {},
      isTouchUi: () => false, isCompactScreen: () => false, showToast() {},
    });
    hud.bindBusEvents();
    const cut = (surgeDelta: number) => bus.emit('floss:sliced', {
      from: session.probePos, to: session.sites[0].pos, targetsHit: 0, zipped: false, surgeDelta, epsCellsCracked: 20,
    });
    const shown = () => callouts.filter(c => c.active).map(c => c.el.textContent);
    cut(22);
    cut(5);
    cut(4);
    expect(shown()).toEqual(['+4 Surge']);
    bus.emit('sucrose:shattered', { crystalId: 'test', via: 'brush', pos: session.sucroseCrystals[0].pos });
    expect(shown()).toHaveLength(2);
    session.probePos = { x: 28, z: 13 };
    cut(8);
    cut(3);
    expect(shown()).toHaveLength(4);
  });

  it('leaves the gem visible when the combo rises during the approach on a sideways phone', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    session.probePos = { x: 10, z: 22.3 };
    const hud = Object.create(TelemetryHudOverlay.prototype);
    const style = { transform: '' };
    Object.assign(hud, {
      session, mode: 'ARCADE', frameBounds: { w: 844, h: 390, hudBottom: 81, deckTop: 296 },
      frameOccupiedBoxes: [], labelSize: () => ({ w: 112, h: 20 }),
      callouts: [{ el: { style }, wx: 10, wy: 4, wz: 22.3, age: 0, life: 1.3, active: true }],
      sceneMgr: {
        isReducedMotion: () => true,
        worldToScreen: (x: number, _y: number, z: number) =>
          ({ x: 422 + (x - 10) * 50, y: z === 22.3 ? 130 : 120 + (z - 20) * 40, visible: true }),
      },
    });
    const leftEdge = () => {
      hud.tickCallouts(1 / 60);
      return Number(style.transform.split('(')[1].split('px')[0]) - 56;
    };
    expect(leftEdge()).toBeGreaterThan(455);
    session.probePos.z = 18;
    expect(leftEdge()).toBe(366);
  });

  it('stacks pilot feedback above the stick without moving feedback in the earlier cities', () => {
    for (const id of ['world_1', 'world_6', 'world_7', 'world_8']) {
      const bus = new EventBus(), session = new WorldSession(bus);
      session.loadCartridge(getCartridgeById(id), createDefaultSave());
      const hud = Object.create(TelemetryHudOverlay.prototype);
      const styles = [{ transform: '' }, { transform: '' }];
      Object.assign(hud, {
        session, bus, mode: 'ARCADE', disposers: { add() {} }, mutansCalloutCooldown: 0,
        isTouchUi: () => true, isCompactScreen: () => true,
        frameBounds: { w: 844, h: 390, stripLeft: 47, hudBottom: 81, deckTop: 296 },
        frameOccupiedBoxes: [], labelSize: () => ({ w: 112, h: 20 }),
        callouts: styles.map(style => ({ el: { style }, active: false })),
        sceneMgr: { isReducedMotion: () => true, worldToScreen: () => ({ x: 422, y: 190, visible: true }) },
      });
      session.probePos = { x: 22, z: 10 };
      hud.bindBusEvents();
      hud.spawnCallout('1.50x Synergy!', session.probePos, 'gold', 1.3, 2.4, 'pilot');
      bus.emit('mutans:bumped', { pos: session.probePos });
      hud.tickCallouts(1 / 60);
      const [[x, y], [x2, y2]] = styles.map(style => style.transform.split('(')[1].split(',').map(parseFloat));
      if (id === 'world_1' || id === 'world_6') {
        expect([x, y, x2]).toEqual([422, 190, 422]);
      } else {
        expect(x - 56).toBeGreaterThanOrEqual(47);
        expect(x + 56).toBeLessThan(180);
        expect(x2).toBe(x);
        expect(y).toBeLessThan(296);
        expect(y2).toBeLessThan(y - 20);
      }
    }
  });

  it('moves a combo across when a return button and its landing fill the left column', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    const { hud, prompt } = zipHud(session);
    const style = { transform: '' };
    const { endpointA, endpointB } = session.cartridge.interdentalAlleys[2];
    session.probePos = { ...endpointB };
    hud.legend = hud.legendNow();
    Object.assign(hud, {
      mode: 'ARCADE', frameBounds: { w: 568, h: 320, stripLeft: 8, hudBottom: 81, deckTop: 226 },
      labelSize: (el: unknown) => el === prompt ? { w: 140, h: 40 } : { w: 110, h: 20 },
      callouts: [{ el: { style }, wx: endpointB.x, wy: 2, wz: endpointB.z, age: 0, life: 1.3, active: true, placement: 'pilot' }],
      sceneMgr: { isReducedMotion: () => true, worldToScreen: (x: number) =>
        ({ x: 95 + (x - endpointA.x) * 58, y: x === endpointB.x ? 124 : 177, visible: true }) },
    });
    hud.tickZipPrompt();
    expect(hud.zipDestination).toEqual(endpointA);
    hud.frameOccupiedBoxes = [hud.zipScreenBox];
    hud.tickCallouts(1 / 60);
    const x = Number(style.transform.split('(')[1].split('px')[0]);
    expect(x - 55).toBeGreaterThan(420);
    expect(x + 55).toBeLessThan(568);
    session.probePos = { x: 54, z: 22 };
    hud.tickZipPrompt();
    expect(hud.zipDestination).toBeNull();
    expect(hud.zipScreenBox.active).toBe(false);
    expect(hud.zipPromptEl.style.visibility).toBe('hidden');
    session.probePos = { ...endpointB };
    hud.tickZipPrompt();
    expect(hud.zipPromptEl.style.visibility).toBe('');
  });

  it('puts both rewards beside the vault drop and below the return button on short phones', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    session.probePos = { x: 38, z: 17.8 };
    const hud = Object.create(TelemetryHudOverlay.prototype);
    const prompt = { active: true, cx: 119, cy: 134, halfW: 66, halfH: 20 };
    const styles = [{ transform: '' }, { transform: '' }];
    Object.assign(hud, {
      session, mode: 'ARCADE', frameBounds: { w: 568, h: 320, hudBottom: 107, deckTop: 226 },
      zipScreenBox: prompt, frameOccupiedBoxes: [prompt], labelSize: () => ({ w: 110, h: 20 }),
      callouts: styles.map(style => ({ el: { style }, wx: 38, wy: 2, wz: 15, age: 0, life: 1.3, active: true })),
      sceneMgr: { isReducedMotion: () => true, worldToScreen: () => ({ x: 284, y: 110, visible: true }) },
    });
    hud.tickCallouts(1 / 60);
    let bottom = prompt.cy + prompt.halfH;
    for (const style of styles) {
      const [x, y] = style.transform.split('(')[1].split(',').map(parseFloat);
      expect(x + 55).toBeLessThan(200);
      expect(y - 20).toBeGreaterThan(bottom);
      expect(y).toBeLessThan(226);
      bottom = y;
    }
  });

  it('keeps tablet rewards on the side opposite the room that earned them, even after a turn', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    const { hud } = zipHud(session);
    const labels = Array.from({ length: 5 }, (_, i) => ({
      el: { style: { transform: '' } }, active: true, age: 0, life: 1.3,
      wx: 47, wy: 2, wz: 22, placement: i ? 'pilot' : 'east', pilotRight: true,
    }));
    Object.assign(hud, {
      mode: 'ARCADE', stripMargin: 36, callouts: labels,
      frameBounds: { w: 768, h: 1024, stripLeft: 12, hudBottom: 176, deckTop: 875 },
      frameOccupiedBoxes: [], labelSize: () => ({ w: 146, h: 49 }),
      sceneMgr: { isReducedMotion: () => true, worldToScreen: () => ({ x: 540, y: 440, visible: true }) },
    });
    const positions = () => {
      hud.tickCallouts(1 / 60);
      return labels.map(c => c.el.style.transform.split('(')[1].split(',').map(parseFloat).slice(0, 2));
    };
    session.probePos = { x: 47, z: 22 };
    const lowerRoom = positions();
    expect(lowerRoom.some(([x]) => x < 200)).toBe(true);
    for (const [i, [x, y]] of lowerRoom.entries()) {
      expect(y - 49).toBeGreaterThan(176);
      expect(y).toBeLessThan(410);
      for (const [a, b] of lowerRoom.slice(0, i)) {
        expect(Math.abs(x - a) > 146 || Math.abs(y - b) > 49).toBe(true);
      }
    }
    session.probePos = { x: 38, z: 13 };
    expect(positions()).toEqual(lowerRoom);
    // The first crossing leaves the upper corner for the return button.
    labels[0].wz = 10;
    expect(positions()[0][1]).toBeGreaterThan(800);
    // Standard text has no advice margin and keeps the normal corner.
    hud.stripMargin = 0;
    expect(positions()[0][1]).toBeLessThan(250);
  });

  it('shares the portrait stack with long return rewards without losing either combo', () => {
    for (const [city, placement] of [['world_7', 'lock'], ['world_8', 'east'], ['world_8', 'west']]) {
      const session = new WorldSession(new EventBus());
      session.loadCartridge(getCartridgeById(city), createDefaultSave());
      const { hud } = zipHud(session);
      const labels = Array.from({ length: 3 }, () => ({ active: false, el: { style: { transform: '', opacity: '' } } }));
      session.probePos = { x: 21, z: 10 };
      Object.assign(hud, {
        mode: 'ARCADE', isCompactScreen: () => true, callouts: labels,
        frameBounds: { w: 320, h: 568, stripLeft: 8, hudBottom: 130, deckTop: 474 },
        frameOccupiedBoxes: [{ cx: 192, cy: 158, halfW: 119, halfH: 20 }],
        labelSize: (el: unknown) => ({ w: el === labels[0].el ? 182 : 134, h: 26 }),
        sceneMgr: { isReducedMotion: () => false, worldToScreen: () => ({ x: 160, y: 205, visible: true }) },
      });
      hud.spawnCallout('Zipped! +34 Surge', session.probePos, 'cyan', 1.35, 1.6, placement);
      for (const text of ['1.25x Synergy!', '1.50x Synergy!']) {
        hud.spawnCallout(text, session.probePos, 'gold', 1.3, 2.4, 'pilot');
      }
      hud.tickCallouts(0.12);
      const [reward, first, second] = labels.map(({ el }) => {
        expect(el.style.opacity).toBe('1');
        const [x, y] = el.style.transform.split('(')[1].split(',').map(parseFloat);
        expect(y).toBeGreaterThan(370);
        expect(y).toBeLessThan(474);
        return { x, y };
      });
      expect(placement === 'east' ? reward.x : 320 - reward.x).toBeGreaterThan(160);
      expect(first.y).toBeLessThan(reward.y - 26);
      expect(second.y).toBeLessThan(first.y - 26);
    }
  });

  it('fits a wrapped Vault reward below the gap count beside the top strip', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    const { hud } = zipHud(session);
    const style = { transform: '' };
    Object.assign(hud, {
      mode: 'ARCADE', isCompactScreen: () => true, callouts: [{ el: { style }, active: false }],
      frameBounds: { w: 568, h: 320, stripRight: 298, hudBottom: 90, cornerBottom: 31, deckTop: 226 },
      frameOccupiedBoxes: [], labelSize: () => ({ w: 125, h: 42 }),
      sceneMgr: { isReducedMotion: () => true, worldToScreen: () => ({ x: 320, y: 182, visible: true }) },
    });
    hud.spawnCallout('Zipped! +34 Surge', session.probePos, 'cyan', 1.35, 1.6, 'east');
    hud.tickCallouts(1 / 60);
    const [x, y] = style.transform.split('(')[1].split(',').map(parseFloat);
    expect(x - 63).toBeGreaterThan(298);
    expect(y - 42).toBeGreaterThan(31);
    expect(y).toBeLessThan(90);
  });

  it('keeps a third translated combo off the ship when both sides of the gate are full', () => {
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    const { hud } = zipHud(session);
    const el = { className: '', style: { transform: '' } };
    Object.assign(hud, {
      mode: 'ARCADE', isCompactScreen: () => true, callouts: [{ el, active: false }],
      frameBounds: { w: 568, h: 320, stripLeft: 8, stripRight: 298, stripBottom: 90, hudBottom: 90, cornerBottom: 31, deckTop: 226 },
      frameOccupiedBoxes: [
        { cx: 100, cy: 160, halfW: 90, halfH: 55 },
        { cx: 490, cy: 128, halfW: 62, halfH: 90 },
      ],
      labelSize: () => ({ w: 85, h: 42 }),
      sceneMgr: { isReducedMotion: () => true, worldToScreen: () => ({ x: 284, y: 150, visible: true }) },
    });
    hud.spawnCallout('3.00x Synergy!', session.probePos, 'gold', 1.3, 2.4, 'combo');
    hud.tickCallouts(1 / 60);
    const [x, y] = el.style.transform.split('(')[1].split(',').map(parseFloat);
    expect(el.className).toContain('combo-feedback');
    expect(x - 43).toBeGreaterThan(298);
    expect(x + 43).toBeLessThan(428);
    expect(y - 42).toBeGreaterThan(31);
    expect(y).toBeLessThan(90);
  });

  it('moves a vault zip reward to the landing side even before the ship crosses the gap', () => {
    const bus = new EventBus();
    const session = new WorldSession(bus);
    const hud = Object.create(TelemetryHudOverlay.prototype);
    const style = { transform: '' };
    const label = { el: { style }, active: false };
    Object.assign(hud, {
      bus, session, mode: 'ARCADE', disposers: { add() {} }, coachSaw() {}, showToast() {},
      frameBounds: { w: 844, h: 390, hudBottom: 107, deckTop: 296 },
      frameOccupiedBoxes: [], labelSize: () => ({ w: 120, h: 20 }), callouts: [label],
      isTouchUi: () => true, isCompactScreen: () => true,
      sceneMgr: { isReducedMotion: () => true, worldToScreen: () => ({ x: 422, y: 200, visible: true }) },
    });
    hud.bindBusEvents();
    for (const index of [0, 2]) {
      session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
      const { endpointA, endpointB } = session.cartridge.interdentalAlleys[index];
      for (const [from, to] of [[endpointA, endpointB], [endpointB, endpointA]]) {
        session.probePos = from;
        session.probeZip = { from, to, elapsed: 0, duration: 0.22 };
        bus.emit('floss:sliced', { from, to, targetsHit: 0, zipped: true, surgeDelta: 5, epsCellsCracked: 0 });
        hud.tickCallouts(1 / 60);
        const [x, y] = style.transform.split('(')[1].split(',').map(parseFloat);
        expect(to.x > from.x ? x : 844 - x).toBeGreaterThan(690);
        expect(y).toBeLessThan(140);
      }
    }
  });

  it('separates exploration, dome hits and actual Surge gains on return trips', () => {
    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(getCartridgeById('world_8'), createDefaultSave());
    const hud = Object.create(TelemetryHudOverlay.prototype);
    const toasts: string[] = [], callouts: string[] = [];
    Object.assign(hud, {
      bus, session, disposers: { add() {} }, coachSaw() {},
      showToast: (text: string) => toasts.push(text), spawnCallout: (text: string) => callouts.push(text),
    });
    hud.bindBusEvents();
    const zip = (surgeDelta: number, newGapCount?: number, epsCellsCracked = 0) =>
      bus.emit('floss:sliced', { from: session.probePos, to: session.probePos, targetsHit: 0, zipped: true,
        surgeDelta, newGapCount, epsCellsCracked });
    session.surgeMeter = 30.36;
    zip(30.36, 1);
    expect(toasts.pop()).toBe('Gaps explored • 1/3');
    expect(callouts.pop()).toBe('Zipped! +30 Surge');
    zip(0);
    expect(toasts.pop()).toBe('🧵 Floss Zip between the teeth!');
    expect(callouts).toHaveLength(0);
    zip(0.12);
    expect(callouts).toHaveLength(0);
    zip(3.24);
    expect(callouts.pop()).toBe('Zipped! +3 Surge');
    session.surgeMeter = 100;
    zip(0, 2);
    expect(toasts.pop()).toBe('Gaps explored • 2/3');
    expect(callouts.pop()).toBe('Zipped! Surge Full');
    zip(0, 3, 1);
    expect(toasts.pop()).toBe('All gaps explored!');
    expect(callouts.pop()).toBe('💥 Dome hit!');
  });

  it('fits the Reef landing rim above the deck without moving the exit or changing other cities', () => {
    const session = new WorldSession(new EventBus());
    const batch = new EntityBatchRenderer();
    const { zipLanding: ring } = batch as unknown as { zipLanding: Mesh<RingGeometry, MeshBasicMaterial> };
    const view = { left: 0, top: 0, width: 960, height: 540 };
    const aspect = view.width / view.height;
    const camera = new PerspectiveCamera(fovDeg(aspect), aspect, 0.1, 100);
    const update = () => batch.update({ dt: 1 / 60, nowSec: 1, mode: 'ARCADE', session,
      scrubbingActive: false, companionSmoothness: 0, reducedMotion: true, companionVisible: false });
    function approach(id: string, x: number) {
      session.loadCartridge(getCartridgeById(id), createDefaultSave());
      session.probePos = { x, z: 22 };
      update();
      expect(batch.hasZipLanding).toBe(true);
      const pose = stageCamera(x, 22, false, 64, 32, 2, session.cartridge.hostId, aspect, view.height);
      camera.position.set(pose.pos.x, pose.pos.y, pose.pos.z);
      camera.lookAt(pose.look.x, pose.look.y, pose.look.z);
      camera.updateMatrixWorld();
    }
    const bottom = () => {
      const rim = ring.position.clone();
      rim.z += ring.geometry.parameters.outerRadius * ring.scale.z;
      return (1 - rim.project(camera).y) * view.height / 2;
    };
    for (const x of [39.7, 24.3]) {
      approach('world_6', x);
      const exit = ring.position.clone(), deck = bottom();
      batch.fitZipLanding(camera, view, deck);
      expect(batch.hasZipLanding).toBe(true);
      expect(ring.material.opacity).toBeGreaterThan(0.25);
      expect(ring.position.equals(exit)).toBe(true);
      expect(ring.scale.x).toBeGreaterThanOrEqual(0.7);
      expect(ring.scale.x).toBe(ring.scale.z);
      expect(bottom()).toBeLessThan(deck - 4);
      batch.fitZipLanding(camera, view, deck + 40);
      expect(ring.scale.x).toBe(1);
      batch.fitZipLanding(camera, view, deck);
      update();
      expect(ring.scale.x).toBe(1);
      batch.fitZipLanding(camera, view, deck - 70);
      expect(batch.hasZipLanding).toBe(false);
    }
    approach('world_8', 43.2);
    expect(ring.scale.x).toBe(1);
    batch.fitZipLanding(camera, view, bottom());
    expect(batch.hasZipLanding).toBe(false);
    batch.dispose();
  });

  it('keeps the first Baltimore landing and clears the controls at both vault zooms', () => {
    const session = new WorldSession(new EventBus());
    const batch = new EntityBatchRenderer();
    function ring(id: string, x: number, z: number, zoom: number, top = 0, sideways = false) {
      const width = sideways ? 844 : 390, height = sideways ? 390 : 844;
      const aspect = width / height;
      const camera = new PerspectiveCamera(fovDeg(aspect), aspect, 0.1, 100);
      session.loadCartridge(getCartridgeById(id), createDefaultSave());
      session.probePos = { x, z };
      batch.update({ dt: 1 / 60, nowSec: 1, mode: 'ARCADE', session, scrubbingActive: false,
        companionSmoothness: 0, reducedMotion: true, companionVisible: false });
      const pose = stageCamera(x, z, !sideways, 64, 32, zoom, session.cartridge.hostId, aspect, height);
      camera.position.set(pose.pos.x, pose.pos.y, pose.pos.z);
      camera.lookAt(pose.look.x, pose.look.y, pose.look.z);
      expect(batch.hasZipLanding).toBe(true);
      batch.fitZipLanding(camera, { top, left: 0, width, height }, height - 94);
      return batch.hasZipLanding;
    }
    for (const zoom of [1, 2]) {
      // The wider opening now fits even with an 80px top inset. Still hide
      // the landing when its low rim would run under the controls.
      expect(ring('world_7', 9, 8.94, zoom)).toBe(true);
      expect(ring('world_7', 9, 8.94, zoom, 80)).toBe(true);
      expect(ring('world_7', 9, 8.94, zoom, 240)).toBe(false);
      // Both banks of the drop now fit. Keep the fade for a covered deck.
      for (const [x, z] of [[17.2, 10], [37, 13.25], [38, 19.4], [43.2, 22]]) {
        expect(ring('world_8', x, z, zoom)).toBe(true);
        expect(ring('world_8', x, z, zoom, 0, true)).toBe(true);
      }
      expect(ring('world_8', 37, 13.25, zoom, 240)).toBe(false);
      // Southbound landings are below the controls on a short landscape phone.
      expect(ring('world_7', 9, 8.94, zoom, 0, true)).toBe(false);
      expect(ring('world_7', 10, 15, zoom, 0, true)).toBe(true);
    }
    expect(zipLandingOpacity(738, 750)).toBe(0.5);
    expect(zipLandingOpacity(746, 750)).toBe(0);
    batch.dispose();
  });

  for (const id of BONUS_WORLD_IDS) {
    it(id + ' pays once per crossing, resets between dives, and never banks overflow', () => {
      const s = new WorldSession(new EventBus());
      const restart = () => s.loadCartridge(getCartridgeById(id), createDefaultSave());
      const wait = () => { for (let i = 0; i < 120; i++) s.step(1 / 60, idle); };
      restart();
      expect(s.hydraII).toBe(true);
      cross(s);
      expect(s.hydraCharge).toBe(6);
      wait();
      s.surgeMeter = 0;
      cross(s, 0, true);
      expect(s.hydraCharge).toBe(0);
      wait();
      s.surgeMeter = 0;
      cross(s, 1);
      expect(s.hydraCharge).toBe(6);
      restart();
      expect(s.hydraCharge).toBe(0);
      s.surgeMeter = 99;
      cross(s);
      expect(s.surgeMeter).toBe(100);
      expect(s.hydraCharge).toBeLessThanOrEqual(1);
      wait();
      s.surgeMeter = 0;
      cross(s);
      expect(s.hydraCharge).toBe(0);
      restart();
      cross(s, 0, true);
      expect(s.hydraCharge).toBe(6);
      s.loadCartridge(getCartridgeById('world_1'), createDefaultSave());
      cross(s);
      expect(s.hydraII).toBe(false);
      expect(s.hydraCharge).toBe(0);
    });
  }
  it('puts each discovery on its own part of the ship, even with missing or out-of-order clears', () => {
    const plain = hydraIIMesh(false);
    const base = plain.geometry.getAttribute('position');
    const paint = plain.geometry.getAttribute('color').array;
    expect(hydraInlays({ world_6: createDefaultWorldRecord(true) })).toEqual(hydraInlays());
    for (let mask = 0; mask < 8; mask++) {
      const worlds = Object.fromEntries(BONUS_WORLD_IDS
        .filter((_, i) => mask & (1 << i))
        .map(id => [id, { ...createDefaultWorldRecord(true), completed: true }]));
      const mesh = hydraIIMesh(false, hydraInlays(worlds));
      const pos = mesh.geometry.getAttribute('position');
      const colors = mesh.geometry.getAttribute('color');
      expect(pos.count / 3).toBeLessThan(1600);
      expect(pos.count).toBe(colors.count);
      expect(pos.array.every(Number.isFinite) && colors.array.every(Number.isFinite)).toBe(true);
      expect(pos.array.subarray(0, base.array.length)).toEqual(base.array);
      // All idle headings must fit the 1.80-unit clearance at Baltimore's two ends.
      let reach = 0;
      for (let i = 0; i < pos.count; i++) reach = Math.max(reach, Math.hypot(pos.getX(i), pos.getZ(i)));
      expect(reach).toBeLessThan(1.79);
      const repainted = new Set<number>();
      for (let i = 0; i < base.count; i++) {
        const j = 3 * i;
        if (colors.array[j] !== paint[j] || colors.array[j+1] !== paint[j+1] || colors.array[j+2] !== paint[j+2]) {
          repainted.add(Math.sign(base.getZ(i)));
        }
      }
      expect(repainted.has(-1)).toBe(!!(mask & 1));
      expect(repainted.has(1)).toBe(!!(mask & 4));
      expect(pos.count > base.count).toBe(!!(mask & 2));
      for (let i = base.count; i < pos.count; i++) {
        // The trim surrounds the glass and stays inside the wings.
        expect(Math.abs(pos.getZ(i))).toBeLessThan(0.5);
        expect(Math.hypot(pos.getX(i) - 0.24, pos.getZ(i))).toBeGreaterThan(0.22);
      }
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    plain.geometry.dispose();
    plain.material.dispose();
  });

  it('refreshes a first win and replay in place, and drops earned colors on reset', () => {
    const batch = new EntityBatchRenderer();
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_6'), createDefaultSave());
    batch.update({ dt: 1 / 60, nowSec: 1, mode: 'ARCADE', session, scrubbingActive: false,
      companionSmoothness: 0, reducedMotion: true, companionVisible: false });
    const rig = batch as unknown as { foils: ReturnType<typeof hydraIIMesh>; jetWash: ReturnType<typeof hydraIIMesh> };
    const { foils, jetWash } = rig;
    const old = foils.geometry;
    let freed = 0;
    old.addEventListener('dispose', () => freed++);
    const earned = hydraInlays({ world_6: { ...createDefaultWorldRecord(true), completed: true } });
    batch.setHydraInlays(earned);
    const fresh = foils.geometry;
    expect(freed).toBe(1);
    expect(fresh.getAttribute('color').array).not.toEqual(old.getAttribute('color').array);
    batch.setHydraInlays({ ...earned });
    expect(foils.geometry).toBe(fresh);
    fresh.addEventListener('dispose', () => freed++);
    batch.setHydraInlays(hydraInlays());
    expect(foils.geometry.getAttribute('color').array).toEqual(old.getAttribute('color').array);
    expect(freed).toBe(2);
    expect(rig.foils).toBe(foils);
    expect(rig.jetWash).toBe(jetWash);
    expect(jetWash.visible).toBe(false);
    batch.dispose();
  });

  it('releases both foils and the wake on the return to Toronto, then equips a fresh kit', () => {
    const session = new WorldSession(new EventBus());
    const batch = new EntityBatchRenderer();
    const visit = (id: string) => {
      session.loadCartridge(getCartridgeById(id), createDefaultSave());
      batch.update({ dt: 1 / 60, nowSec: 1, mode: 'ARCADE', session, scrubbingActive: false,
        companionSmoothness: 0, reducedMotion: false, companionVisible: false });
    };
    const rig = batch as unknown as { foils?: ReturnType<typeof hydraIIMesh>; jetWash?: ReturnType<typeof hydraIIMesh> };
    visit('world_6');
    const first = rig.foils!;
    const jets = rig.jetWash!;
    let freed = 0;
    for (const mesh of [first, jets]) {
      mesh.geometry.addEventListener('dispose', () => freed++);
      mesh.material.addEventListener('dispose', () => freed++);
    }
    visit('world_8');
    expect(rig.foils).toBe(first);
    expect(freed).toBe(0);
    visit('world_1');
    expect(freed).toBe(4);
    expect(first.parent).toBeNull();
    expect(jets.parent).toBeNull();
    visit('world_7');
    expect(rig.foils).not.toBe(first);
    expect(rig.foils?.visible).toBe(true);
    batch.dispose();
  });

  it('keeps the mirrored hull and wake finite and bounded on the phone', () => {
    for (const wash of [true, false]) {
      const mesh = hydraIIMesh(wash);
      const pos = mesh.geometry.getAttribute('position');
      expect(pos.count).toBeGreaterThan(0);
      expect(pos.count / 3).toBeLessThan(1600);
      expect(pos.count).toBe(mesh.geometry.getAttribute('color').count);
      for (const v of Object.values(mesh.geometry.attributes)) expect(v.array.every(Number.isFinite)).toBe(true);
      mesh.geometry.computeBoundingBox();
      const box = mesh.geometry.boundingBox!;
      expect(box.max.z).toBeCloseTo(-box.min.z);
      expect(box.max.z).toBeLessThan(1.45);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  });
});
