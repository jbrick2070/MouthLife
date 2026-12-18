import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FinalePlaques } from '../src/quest/finale/FinalePlaques';
import { OVERLAY_CARD, OverlayCard } from '../src/quest/panel/OverlayCard';
import type { SettingsRowSpec, VictoryViewModel } from '../src/quest/panel/victoryModel';

function makeMockCanvasEnv() {
  const noopCtx = {
    clearRect() {},
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    arcTo() {},
    strokeRect() {},
    measureText: (s: string) => ({ width: s.length * 10 }),
    ellipse() {},
    closePath() {},
    fill() {},
    stroke() {},
    clip() {},
    save() {},
    restore() {},
    fillText() {},
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  };
  return {
    createElement: (tag: string) => (tag === 'canvas' ? { width: 0, height: 0, getContext: () => noopCtx } : {}),
  };
}

const SAMPLE_ROWS: SettingsRowSpec[] = [
  { id: 'resume', label: 'Resume Run', value: '', primary: true },
  { id: 'speed', label: 'Drive Speed', value: 'Cruise' },
  { id: 'look', label: 'Cockpit Glass', value: 'Open Canopy' },
];

const SAMPLE_VICTORY: VictoryViewModel = {
  won: true,
  heroBadge: 'CITY RESTORED',
  hostCityLabel: 'Toronto',
  themeTagline: 'Harbour Aurora',
  themeAccent: '#38bdf8',
  themeSecondary: '#5eead4',
  title: 'Harbour Crown',
  subtitle: 'All colonies shining!',
  gradeLabel: 'GRADE S',
  starCount: 5,
  totalScore: 12450,
  scoreText: '12,450',
  ionsText: '+40 F⁻',
  cleanText: '99%',
  timeText: '2:15',
  newBest: true,
  upgradesText: '',
  campaignMastered: false,
  sparkleSummary: '1/5 Cusps',
  pillars: [
    { id: 'restoration', label: 'Plaque Cleared', value: 6000, accent: '#38bdf8' },
    { id: 'ecology', label: 'Colonies', value: 3000, accent: '#5eead4' },
    { id: 'technique', label: 'Gentle Care', value: 2000, accent: '#facc15' },
    { id: 'partime', label: 'Pace Bonus', value: 1450, accent: '#a78bfa' },
  ],
  lesson: {
    kind: 'note',
    badge: 'FIELD NOTE',
    title: 'Gumline Care',
    meta: 'Toronto Dental Note',
    body: 'Soft bristles sweep plaque gently from the gumline.',
  },
  buttons: [
    { id: 'primary', label: 'Next City', hint: 'A', action: { kind: 'city', cityId: 'world_2' }, primary: true },
    { id: 'secondary', label: 'Replay', hint: 'B', action: { kind: 'replay' }, primary: false },
  ],
};

describe('A6: Sharp, steady text on OverlayCard and FinalePlaques', () => {
  const savedDoc = globalThis.document;

  beforeEach(() => {
    (globalThis as unknown as { document: unknown }).document = makeMockCanvasEnv();
  });

  afterEach(() => {
    (globalThis as unknown as { document: unknown }).document = savedDoc;
  });

  it('enables mipmaps, LinearMipmapLinearFilter, and min(8, max) anisotropy on OverlayCard and FinalePlaques', () => {
    const card16 = new OverlayCard(16);
    expect(card16.canvasTexture.generateMipmaps).toBe(true);
    expect(card16.canvasTexture.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(card16.canvasTexture.magFilter).toBe(THREE.LinearFilter);
    expect(card16.canvasTexture.anisotropy).toBe(8);

    const ptrTex16 = card16.pointerMesh.material.map as THREE.CanvasTexture;
    expect(ptrTex16.generateMipmaps).toBe(true);
    expect(ptrTex16.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(ptrTex16.anisotropy).toBe(8);

    const card4 = new OverlayCard(4);
    expect(card4.canvasTexture.anisotropy).toBe(4);

    const plaques16 = new FinalePlaques(0, ['pristine', 'clean', 'empty', 'empty', 'empty'], 16);
    const hudTex = plaques16.hudMesh.material.map as THREE.CanvasTexture;
    const faceTex = plaques16.faceMesh.material.map as THREE.CanvasTexture;
    for (const tex of [hudTex, faceTex]) {
      expect(tex.generateMipmaps).toBe(true);
      expect(tex.minFilter).toBe(THREE.LinearMipmapLinearFilter);
      expect(tex.magFilter).toBe(THREE.LinearFilter);
      expect(tex.anisotropy).toBe(8);
    }

    const plaques2 = new FinalePlaques(0, ['clean', 'empty', 'empty', 'empty', 'empty'], 2);
    expect((plaques2.hudMesh.material.map as THREE.CanvasTexture).anisotropy).toBe(2);
    expect((plaques2.faceMesh.material.map as THREE.CanvasTexture).anisotropy).toBe(2);

    card16.dispose();
    card4.dispose();
    plaques16.dispose();
    plaques2.dispose();
  });

  it('moves the pointer dot onto its own quad at renderOrder + 1 (921 / 1011) with zero canvas uploads as the ray moves', () => {
    let clockMs = 1000;
    const card = new OverlayCard(8, () => clockMs);
    const room = new THREE.Group();
    const cab = new THREE.Group();
    const sanctuary = new THREE.Group();

    // Room: 920 -> pointer 921
    card.attachToRoom(room, { x: 0, y: 1, z: -1 });
    expect(card.mesh.renderOrder).toBe(920);
    expect(card.pointerMesh.renderOrder).toBe(921);

    // Cab: 1010 -> pointer 1011
    card.attachToCab(cab);
    expect(card.mesh.renderOrder).toBe(1010);
    expect(card.pointerMesh.renderOrder).toBe(1011);

    // Sanctuary: 920 -> pointer 921
    card.attachToSanctuary(sanctuary, 0, 1.2, 0, 0);
    expect(card.mesh.renderOrder).toBe(920);
    expect(card.pointerMesh.renderOrder).toBe(921);

    // Initial settings draw uploads canvas once.
    const vBeforeFirst = card.canvasTexture.version;
    card.showSettings(SAMPLE_ROWS, 0, { u: 0.2, v: 0.3 });
    const vAfterFirst = card.canvasTexture.version;
    expect(vAfterFirst).toBe(vBeforeFirst + 1);
    expect(card.pointerMesh.visible).toBe(true);

    // Sweeping the pointer across 60 positions causes ZERO canvas uploads while moving pointerMesh smoothly.
    for (let i = 1; i <= 60; i++) {
      clockMs += 16;
      const u = (i % 10) / 10;
      const v = ((i * 3) % 10) / 10;
      card.showSettings(SAMPLE_ROWS, 0, { u, v });
      expect(card.pointerMesh.visible).toBe(true);
      expect(card.pointerMesh.position.x).toBeCloseTo((u - 0.5) * OVERLAY_CARD.width, 5);
      expect(card.pointerMesh.position.y).toBeCloseTo((0.5 - v) * OVERLAY_CARD.height, 5);
    }
    expect(card.canvasTexture.version).toBe(vAfterFirst);

    // Null pointer hides the pointer quad without redrawing the canvas.
    clockMs += 16;
    card.showSettings(SAMPLE_ROWS, 0, null);
    expect(card.pointerMesh.visible).toBe(false);
    expect(card.canvasTexture.version).toBe(vAfterFirst);

    card.dispose();
  });

  it('throttles continuous card & plaque animations to <= 20 Hz while redrawing at once on button state changes', () => {
    let clockMs = 0;
    const card = new OverlayCard(8, () => clockMs);

    // 1. Step Victory reveal/arm animation at 120 Hz for 0.95 s (before armed flips at 1.0): <= 20 redraws/s.
    for (let step = 0; step < 114; step++) {
      clockMs = step * (1000 / 120);
      const frac = clockMs / 1000;
      card.showVictory(SAMPLE_VICTORY, frac, 0, { u: 0.4, v: 0.5 }, frac * 0.6, true);
    }
    const uploadsBeforeArm = card.canvasTexture.version;
    expect(uploadsBeforeArm).toBeLessThanOrEqual(20);
    expect(uploadsBeforeArm).toBeGreaterThanOrEqual(18);

    // 2. Just 4 ms later (< 50 ms throttle!), changing selectedIndex (button highlight) redraws AT ONCE.
    clockMs += 4;
    const beforeSelect = card.canvasTexture.version;
    card.showVictory(SAMPLE_VICTORY, 0.96, 1, { u: 0.7, v: 0.8 }, 0.6, true);
    expect(card.canvasTexture.version).toBe(beforeSelect + 1);

    // 3. Just 4 ms after that, armProgress reaching 1.0 (buttons become armed!) also redraws AT ONCE.
    clockMs += 4;
    const beforeArmed = card.canvasTexture.version;
    card.showVictory(SAMPLE_VICTORY, 1.0, 1, { u: 0.7, v: 0.8 }, 0.62, true);
    expect(card.canvasTexture.version).toBe(beforeArmed + 1);

    // 4. Toggling a Settings row value 3 ms after opening Settings redraws AT ONCE.
    clockMs += 3;
    card.showSettings(SAMPLE_ROWS, 1, null);
    const vSettings1 = card.canvasTexture.version;
    clockMs += 3;
    const updatedRows: SettingsRowSpec[] = [
      SAMPLE_ROWS[0],
      { id: 'speed', label: 'Drive Speed', value: 'Full' },
      SAMPLE_ROWS[2],
    ];
    card.showSettings(updatedRows, 1, null);
    expect(card.canvasTexture.version).toBe(vSettings1 + 1);

    // 5. FinalePlaques: 120 Hz skipProgress sweep over 0.5 s stays <= 12 uploads, while toggling viewMode redraws at once.
    clockMs = 0;
    const plaques = new FinalePlaques(0, ['pristine', 'empty', 'empty', 'empty', 'empty'], 8, () => clockMs);
    const hudTex = plaques.hudMesh.material.map as THREE.CanvasTexture;
    for (let step = 0; step <= 60; step++) {
      clockMs = step * (1000 / 120);
      plaques.updateCityHud(4.0 + clockMs / 1000, false, 'ride', true, Math.max(0.02, step / 60), false);
    }
    expect(hudTex.version).toBeLessThanOrEqual(12);
    const beforeToggle = hudTex.version;
    clockMs += 4;
    plaques.updateCityHud(4.51, false, 'lookouts', true, 1, false);
    expect(hudTex.version).toBe(beforeToggle + 1);

    card.dispose();
    plaques.dispose();
  });
});
