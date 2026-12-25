import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { plaqueCityCartridge } from '../src/worlds/plaqueCityCartridge';
import { CabAudioController, type CabSound } from '../src/quest/cabAudio';
import { vrTranslator } from '../src/quest/i18n/vrText';
import {
  CAPTION_PRIORITY,
  CAPTION_STRIP,
  CAPTION_TIMING,
  captionLine,
  CaptionQueue,
  CaptionStrip,
  type CaptionKind,
} from '../src/quest/panel/captions';
import { stubTextMeasure } from '../src/quest/panel/uiKit';
import { resetTuning, TUNING } from '../src/quest/tuning';

function makeRecorderSound(): CabSound {
  return {
    unlockOnGesture() {},
    setAppBackgrounded() {},
    setPaused() {},
    setAmbientMode() {},
    setWorldContext() {},
    setAcidTension() {},
    setUrgency() {},
    updateScrub() {},
    stopScrub() {},
    playSiteRestored() {},
    playDistrictSealed() {},
    playFlossSnap() {},
    playIonRinseWave() {},
    playSurgeReady() {},
    playDisclosePulse() {},
    playMutansBoing() {},
    playMutansPop() {},
    playGermApproach() {},
    playSalivaSpring() {},
    playCrystalShatter() {},
    playAcidSip() {},
    playAcidWarn() {},
    playGumTender() {},
    playEpsDeflect() {},
    playEpsCrack() {},
    playFluorapatiteInfuse() {},
    playErosionWash() {},
    playSynergyRankUp() {},
    playSmoothBaskSparkle() {},
    playMissionEnd() {},
    isMuted: () => false,
    setMuted() {},
    getMusicVolume: () => 0.35,
    setMusicVolume() {},
    getSfxVolume: () => 0.64,
    setSfxVolume() {},
    getPrefs: () => ({ muted: false, musicVolume: 0.35, sfxVolume: 0.64, defaultsVersion: 2 }),
    getDebugInfo: () => ({}),
  };
}

function stubDocumentCanvas() {
  const drawnTexts: string[] = [];
  const state = { font: '700 52px sans-serif' };
  const fakeCtx = {
    get font() {
      return state.font;
    },
    set font(v: string) {
      state.font = v;
    },
    fillStyle: '#fff',
    strokeStyle: '#fff',
    lineWidth: 1,
    textAlign: 'center',
    textBaseline: 'middle',
    clearRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    quadraticCurveTo() {},
    fill() {},
    stroke() {},
    measureText(str: string) {
      const m = /(\d+)\s+(\d+)px/.exec(state.font);
      const weight = m ? Number(m[1]) : 700;
      const px = m ? Number(m[2]) : 52;
      return { width: stubTextMeasure(str, px, weight) };
    },
    fillText(str: string) {
      drawnTexts.push(str);
    },
  } as unknown as CanvasRenderingContext2D;

  const fakeCanvas = {
    width: 0,
    height: 0,
    getContext: () => fakeCtx,
  };
  vi.stubGlobal('document', {
    createElement: (tag: string) => {
      if (tag === 'canvas') return fakeCanvas;
      return {};
    },
  });
  return { drawnTexts, fakeCanvas };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vrTranslator.installCatalog('en', null);
  resetTuning();
});

describe('C6: Cockpit Captions queue, priority, timing, repeats, language redraw, and audio wiring', () => {
  it('maps all six cue kinds and germ approach pan thresholds (-0.35 / +0.35)', () => {
    expect(captionLine('gumSore')).toBe('Gum sore');
    expect(captionLine('acidRising')).toBe('Acid rising');
    expect(captionLine('germClose', -0.5)).toBe('Germ close (left)');
    expect(captionLine('germClose', 0.5)).toBe('Germ close (right)');
    expect(captionLine('germClose', -0.35)).toBe('Germ close');
    expect(captionLine('germClose', 0.35)).toBe('Germ close');
    expect(captionLine('germClose', 0)).toBe('Germ close');
    expect(captionLine('zoneSealed')).toBe('Zone sealed');
    expect(captionLine('surgeReady')).toBe('Surge ready');
    expect(captionLine('helperAwake')).toBe('Helper awake');

    expect(CAPTION_PRIORITY.gumSore).toBeGreaterThan(CAPTION_PRIORITY.acidRising);
    expect(CAPTION_PRIORITY.acidRising).toBeGreaterThan(CAPTION_PRIORITY.germClose);
    expect(CAPTION_PRIORITY.germClose).toBeGreaterThan(CAPTION_PRIORITY.zoneSealed);
    expect(CAPTION_PRIORITY.zoneSealed).toBeGreaterThan(CAPTION_PRIORITY.surgeReady);
    expect(CAPTION_PRIORITY.surgeReady).toBeGreaterThan(CAPTION_PRIORITY.helperAwake);
  });

  it('shows most important cue first, holds each line at least 2 s, and drops queued lower cues after 3 s', () => {
    const q = new CaptionQueue();
    // Same-frame tie-break (even 50 us apart): helperAwake then gumSore -> gumSore wins immediately.
    q.raise('helperAwake', undefined, 0);
    q.raise('gumSore', undefined, 0.00005);
    expect(q.current(0.00005)).toBe('Gum sore');
    expect(q.current(1.99)).toBe('Gum sore');

    // At t=0.5 raise acidRising (prio 5) and surgeReady (prio 2); gumSore holds until t=2.00005.
    q.raise('surgeReady', undefined, 0.5);
    q.raise('acidRising', undefined, 0.5);
    expect(q.current(1.5)).toBe('Gum sore');

    // At t=2.01, acidRising beats surgeReady and helperAwake.
    expect(q.current(2.01)).toBe('Acid rising');
    expect(q.current(4.0)).toBe('Acid rising');

    // By t=4.02, both helperAwake (raised at 0, age 4.02 > 3) and surgeReady (raised at 0.5, age 3.52 > 3) expired!
    expect(q.current(4.02)).toBeNull();

    // A queued cue still within 3 s DOES promote when the active 2 s window ends.
    q.raise('zoneSealed', undefined, 10);
    q.raise('helperAwake', undefined, 11.2);
    expect(q.current(11.9)).toBe('Zone sealed');
    expect(q.current(12.0)).toBe('Helper awake');
    expect(q.current(13.99)).toBe('Helper awake');
    expect(q.current(14.0)).toBeNull();
  });

  it('suppresses repeats of the same line within 6 s, while allowing distinct lines and repeats after 6 s', () => {
    const q = new CaptionQueue();
    q.raise('germClose', -0.8, 0);
    expect(q.current(0)).toBe('Germ close (left)');
    expect(q.current(2.0)).toBeNull();

    // Same line at t=3.0 and t=5.9 -> suppressed (< 6 s).
    q.raise('germClose', -0.9, 3.0);
    expect(q.current(3.0)).toBeNull();
    q.raise('germClose', -0.9, 5.9);
    expect(q.current(5.9)).toBeNull();

    // Opposite direction is a distinct line -> allowed immediately!
    q.raise('germClose', 0.8, 3.0);
    expect(q.current(3.0)).toBe('Germ close (right)');
    expect(q.current(5.0)).toBeNull();

    // At t=6.0 (>= 6 s since t=0), Germ close (left) is allowed again.
    q.raise('germClose', -0.8, CAPTION_TIMING.repeatCooldownSec);
    expect(q.current(6.0)).toBe('Germ close (left)');
  });

  it('silences immediately while paused or detached via CabAudioController callbacks', () => {
    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(plaqueCityCartridge, createDefaultSave(), 'ARCADE');
    const audio = new CabAudioController(makeRecorderSound());
    const q = new CaptionQueue();
    let nowSec = 10;
    const seen: Array<{ kind: CaptionKind; pan?: number }> = [];
    let silences = 0;
    audio.onCue = (kind, pan) => {
      seen.push({ kind, pan });
      q.raise(kind, pan, nowSec);
    };
    audio.onSilence = () => {
      silences++;
      q.clear();
    };

    audio.attach(bus, session, 'ARCADE', 'world_1');
    // Not live yet -> cues do not fire.
    bus.emit('district:sealed', { districtIdx: 0, districtName: 'D1', worldCleanRatio: 0.35 });
    expect(seen).toEqual([]);
    expect(q.current(nowSec)).toBeNull();

    // Open live gate -> all bus-driven caption cues fire.
    audio.setLive(true);
    bus.emit('district:sealed', { districtIdx: 0, districtName: 'D1', worldCleanRatio: 0.35 });
    bus.emit('site:restored', { siteId: 'site_d0_0', pos: { x: 10, z: 10 }, districtIdx: 0, surgeDelta: 10 });
    bus.emit('surge:ready', {});
    bus.emit('actuator:scrub', { cleanRatio: 0.2, newlyCleaned: 0, surgeDelta: 0, acidWarn: true });
    bus.emit('gum:tender', { pos: { x: 10, z: 10 }, warnings: 1 });
    expect(seen.map((s) => s.kind)).toEqual([
      'zoneSealed',
      'helperAwake',
      'surgeReady',
      'acidRising',
      'gumSore',
    ]);
    // Highest priority (gumSore) won same-tick tie-break.
    expect(q.current(nowSec)).toBe('Gum sore');

    // Approaching germ fires onCue('germClose', pan) through afterStep when live.
    const probe = session.probePos;
    const germ = {
      id: 99,
      pos: { x: probe.x + 8, z: probe.z },
      vel: { x: -3, z: 0 },
      hopPhase: 0,
      hp: 2,
      stunRemaining: 0,
      acidDropCooldown: 5,
      parentSucroseId: 's',
    };
    session.mutans.push(germ);
    audio.afterStep({
      dt: 0.05,
      session,
      mode: 'ARCADE',
      brushEligible: false,
      listenerPos: { x: probe.x, z: probe.z },
      headRight: { x: 1, y: 0, z: 0 },
    });
    germ.pos.x = probe.x + 5.5;
    audio.afterStep({
      dt: 0.05,
      session,
      mode: 'ARCADE',
      brushEligible: false,
      listenerPos: { x: probe.x, z: probe.z },
      headRight: { x: 1, y: 0, z: 0 },
    });
    const germCue = seen.find((s) => s.kind === 'germClose');
    expect(germCue).toBeDefined();
    expect(germCue?.pan).toBeGreaterThan(0.35);

    // Pausing (`setLive(false)`) silences immediately and drops all queued cues.
    const silencesBeforePause = silences;
    audio.setLive(false);
    expect(silences).toBe(silencesBeforePause + 1);
    expect(q.current(nowSec)).toBeNull();
    nowSec += 2.5;
    expect(q.current(nowSec)).toBeNull();

    // Re-entering live and detaching also silences immediately.
    audio.setLive(true);
    bus.emit('surge:ready', {});
    expect(q.current(nowSec)).toBe('Surge ready');
    audio.detach();
    expect(q.current(nowSec)).toBeNull();
  });

  it('redraws CaptionStrip on language change, enforces >= 46 px floor, and uses DashPanel texture settings', () => {
    const { drawnTexts } = stubDocumentCanvas();
    const strip = new CaptionStrip(8);

    expect(strip.mesh.name).toBe('quest-caption-strip');
    expect(strip.mesh.visible).toBe(false);
    expect(strip.canvasTextures.length).toBe(1);
    expect(strip.canvasTextures[0].generateMipmaps).toBe(true);
    expect(strip.canvasTextures[0].anisotropy).toBe(8);
    // Right above the needle's dial on the goal card's frame (tests/questDashFrames.test.ts).
    expect(TUNING.captionBelowDeg.default).toBe(9.2);
    expect(TUNING.captionTextPx.default).toBe(52);

    strip.show('Zone sealed', 1, false);
    expect(strip.mesh.visible).toBe(true);
    expect(strip.lastFontPx).toBeGreaterThanOrEqual(CAPTION_STRIP.minFontPx);
    expect(drawnTexts).toContain('Zone sealed');

    // Re-showing identical state causes no redraw.
    const verBefore = strip.canvasTextures[0].version;
    drawnTexts.length = 0;
    strip.show('Zone sealed', 1, false);
    expect(strip.canvasTextures[0].version).toBe(verBefore);
    expect(drawnTexts).toEqual([]);

    // Language change redraws immediately with translated string.
    vrTranslator.installCatalog('de', { 'Zone sealed': 'Bereich versiegelt' });
    strip.invalidate();
    strip.show('Zone sealed', 1.4, true);
    expect(strip.canvasTextures[0].version).toBe(verBefore + 1);
    expect(strip.lastFontPx).toBeGreaterThanOrEqual(CAPTION_STRIP.minFontPx);
    expect(drawnTexts).toContain('Bereich versiegelt');

    // Null hides cleanly.
    strip.show(null);
    expect(strip.mesh.visible).toBe(false);
    strip.dispose();
  });

  it('Sprint 06: reparents CaptionStrip cleanly between cabFrame and table WorldPanel mesh', async () => {
    const THREE = await import('three');
    stubDocumentCanvas();
    const strip = new CaptionStrip(4);
    const cabFrame = new THREE.Group();
    const panelMesh = new THREE.Group();

    strip.attachToCab(cabFrame);
    expect(strip.mesh.parent).toBe(cabFrame);
    expect(strip.mesh.scale.x).toBe(1);

    strip.attachToTable(panelMesh, 0.9);
    expect(strip.mesh.parent).toBe(panelMesh);
    expect(strip.mesh.scale.x).toBeCloseTo(0.9, 6);
    expect(strip.mesh.position.y).toBeLessThan(-0.1);
    expect(strip.mesh.rotation.x).toBe(0);
    expect(strip.mesh.rotation.y).toBe(0);

    // Calling show() at the table keeps the strip attached below panelMesh (does not snap back to cab pose).
    const tableY = strip.mesh.position.y;
    strip.show('Pick up a controller to steer here', 1, false);
    expect(strip.mesh.parent).toBe(panelMesh);
    expect(strip.mesh.position.y).toBeCloseTo(tableY, 6);
    expect(strip.mesh.visible).toBe(true);

    strip.attachToCab(cabFrame);
    expect(strip.mesh.parent).toBe(cabFrame);
    expect(strip.mesh.scale.x).toBe(1);
    strip.dispose();
  });
});
