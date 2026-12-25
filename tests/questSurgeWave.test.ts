import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RINSE_WAVE_DURATION_SEC, SURGE_MAX } from '../src/config/gameConfig';
import { playableBounds, sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { CAB_METRES_PER_UNIT } from '../src/quest/rig';
import { QuestStage, type StageFrame } from '../src/quest/stage/QuestStage';
import { QUEST_SEAL_GOLD } from '../src/quest/stage/streetShader';
import { WHITE_MAP } from '../src/quest/stage/streetProps';
import { SURGE_WAVE, SURGE_WAVE_TRIANGLES, surgeCrestHeight, surgeOpacity, surgeStrip } from '../src/quest/stage/surgeWave';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// The Surge in the cab is a wave that rolls away from it (src/quest/stage/surgeWave.ts).

const MPU = CAB_METRES_PER_UNIT;
const DT = 1 / 72;
const cartridge = PLAYABLE_CARTRIDGES.world_1;
const picture = { width: 1024, height: 512, close: () => undefined } as unknown as ImageBitmap;
const loadPicture = () => surgeStrip.load(async () => new ArrayBuffer(4), async () => picture);

const POUR = { moveX: 0, moveZ: 0, scrubHeld: false, fireFlossRequested: false, fireRinseRequested: true, fireDiscloseRequested: false, aimWorldPos: null };
const IDLE = { ...POUR, fireRinseRequested: false };

/** A mounted city in the cab with a Surge just poured, and one drawn frame at a time after it. */
function poured(view: 'cab' | 'table' = 'cab', reducedMotion = false) {
  const stage = new QuestStage();
  const city = stage.mount(cartridge, createDefaultSave());
  const { session } = city;
  const frame: StageFrame = {
    nowSec: 1,
    frameDt: DT,
    view,
    metresPerUnit: view === 'cab' ? MPU : 0.02,
    reducedMotion,
    seat: { ...session.probePos, heading: 0.4 },
    eye: { ...session.probePos, y: session.probeY + 1.6 },
  };
  stage.setCabView(view === 'cab');
  session.setRunning(true);
  stage.update(frame);
  session.surgeMeter = SURGE_MAX;
  session.step(DT, POUR);
  let t = DT;
  const draw = () => {
    frame.nowSec += DT;
    stage.update(frame);
  };
  draw();
  return {
    stage,
    city,
    session,
    frame,
    draw,
    mesh: stage.surgeWave.mesh,
    /** One drawn frame later; false once `sec` seconds have passed since the pour. */
    next(sec: number): boolean {
      session.step(DT, IDLE);
      t += DT;
      draw();
      return t < sec;
    },
  };
}

/** Every drawn vertex: how far from the cab's middle and how high over the ground under it, in metres. */
function water(mesh: THREE.Mesh, at: { x: number; z: number }): { off: number; up: number; x: number; z: number }[] {
  const p = mesh.geometry.getAttribute('position');
  return Array.from({ length: p.count }, (_v, i) => {
    const x = p.getX(i);
    const z = p.getZ(i);
    return { x, z, off: Math.hypot(x - at.x, z - at.z) * MPU, up: (p.getY(i) - sampleTerrainHeight(cartridge, x, z)) * MPU };
  });
}

describe('the Surge wave in the cab', () => {
  afterEach(() => surgeStrip.resetForTest());

  it('grows from nothing at 1.4 m, is at most 0.75 m high and has sunk when it ends', () => {
    expect(SURGE_WAVE.height).toBeLessThanOrEqual(0.75);
    expect(surgeCrestHeight(1.2, 0.1)).toBe(0);
    expect(surgeCrestHeight(2.3, 0.3)).toBeCloseTo(0.75);
    for (let life = 0.72; life < 1.3; life += 0.05) expect(surgeCrestHeight(7, life + 0.05)).toBeLessThanOrEqual(surgeCrestHeight(7, life));
    expect(surgeCrestHeight(7, 1.3)).toBe(0);
    expect(surgeOpacity(0.5, false)).toBeGreaterThan(0.9);
    expect(surgeOpacity(1 + SURGE_WAVE.tail, false)).toBe(0);
  });

  it('rolls away from the cab in step with the game’s wave, over the ground, and never comes near the seat', async () => {
    await loadPicture();
    const s = poured();
    const crest: number[] = [];
    let drawn = 0;
    let highest = 0;
    while (s.next(1.6)) {
      // The enamel's own Surge (pools, pale wash) stays off the whole time.
      expect(s.city.enamel.material.uniforms.uRinseStrength.value).toBe(0);
      if (!s.mesh.visible) continue;
      drawn++;
      const all = water(s.mesh, s.session.probePos);
      expect(Math.min(...all.map((v) => v.off))).toBeGreaterThan(1.2);
      highest = Math.max(highest, ...all.map((v) => v.up));
      const life = 1 - s.session.rinseWaveRemaining / RINSE_WAVE_DURATION_SEC;
      if (life < 0.9) {
        crest.push(s.stage.surgeWave.radius);
        expect(Math.abs(s.stage.surgeWave.radius - life * s.session.rinseWaveRadius * MPU)).toBeLessThan(0.13);
      }
      const b = playableBounds(cartridge);
      for (const v of all) expect(v.x > b.minX - 1e-3 && v.x < b.maxX + 1e-3 && v.z > b.minZ - 1e-3 && v.z < b.maxZ + 1e-3).toBe(true);
    }
    expect(drawn).toBeGreaterThan(50);
    // The crest, and the foam standing on it.
    expect(highest).toBeGreaterThan(0.7);
    expect(highest).toBeLessThan(0.75 + 0.25);
    for (let i = 1; i < crest.length; i++) expect(crest[i]).toBeGreaterThan(crest[i - 1]);
    expect(s.mesh.visible).toBe(false);
    expect(s.stage.surgeWave.active).toBe(false);
    expect(s.city.street.uQuestSurge.value.w).toBe(0);
    s.stage.dispose();
  });

  it('keeps its distance from a cab at top speed', async () => {
    await loadPicture();
    const s = poured();
    let drawn = 0;
    while (s.next(1.5)) {
      s.session.probePos.x = Math.min(playableBounds(cartridge).maxX - 1, s.session.probePos.x + (9.2 / MPU) * DT);
      s.draw();
      if (!s.mesh.visible) continue;
      drawn++;
      expect(Math.min(...water(s.mesh, s.session.probePos).map((v) => v.off))).toBeGreaterThan(1.2);
    }
    expect(drawn).toBeGreaterThan(50);
    s.stage.dispose();
  });

  it('under Reduce Motion is a low ring that stands still and only fades', async () => {
    await loadPicture();
    const s = poured('cab', true);
    const shown: number[] = [];
    let first: number[] | null = null;
    while (s.next(1.6)) {
      if (!s.mesh.visible) continue;
      shown.push(s.mesh.material[0].opacity);
      const now = Array.from(s.mesh.geometry.getAttribute('position').array);
      first ??= now;
      expect(now).toEqual(first);
      expect(s.stage.surgeWave.radius).toBe(SURGE_WAVE.still.radius);
    }
    expect(shown.length).toBeGreaterThan(50);
    expect(Math.max(...shown)).toBeGreaterThan(0.6);
    expect(shown[0]).toBeLessThan(0.2);
    expect(shown[shown.length - 1]).toBeLessThan(0.2);
    expect(Math.max(...water(s.mesh, s.session.probePos).map((v) => v.up))).toBeLessThan(0.6);
    s.stage.dispose();
  });

  it('has a solid middle, drawn before the street and by the same program; its lacy edges and a fading wave are mixed in', async () => {
    await loadPicture();
    const s = poured();
    const [body, lace] = s.mesh.material;
    const { groups } = s.mesh.geometry;
    const index = s.mesh.geometry.getIndex()!;
    // The body is drawn first and hides what lies behind it; the lace is mixed over it and hides nothing behind its holes.
    const [solidPart, lacePart] = groups;
    expect(groups.map((g) => g.materialIndex)).toEqual([0, 1]);
    expect(lacePart.start).toBe(0);
    expect(solidPart.start).toBe(lacePart.count);
    expect(solidPart.start + solidPart.count).toBe(index.count);
    // The picture is lace below 31 % of the way up the back and in the lip above the crest (rows 0 to 8, 73 points each).
    const rows = (g: { start: number; count: number }) => new Set(Array.from({ length: g.count }, (_v, k) => Math.floor(index.getX(g.start + k) / 73)));
    expect([...rows(solidPart)].sort()).toEqual([2, 3, 4, 5, 6, 7]);
    expect([...rows(lacePart)].sort()).toEqual([0, 1, 2, 7, 8]);
    let solid = 0;
    let mixed = 0;
    while (s.next(1.6)) {
      if (!s.mesh.visible) continue;
      expect(lace.transparent).toBe(true);
      expect(lace.opacity).toBe(body.opacity);
      expect(lace.depthTest && !lace.depthWrite).toBe(true);
      if (body.opacity === 1) solid++;
      else mixed++;
      expect(body.transparent).toBe(body.opacity < 1);
      // Three gives a solid thing with NormalBlending a program of its own.
      expect(body.blending).toBe(body.opacity < 1 ? THREE.NormalBlending : THREE.NoBlending);
      expect(s.mesh.renderOrder).toBeLessThan(0);
      expect(body.depthWrite && body.depthTest).toBe(true);
    }
    expect(solid).toBeGreaterThan(40);
    expect(mixed).toBeGreaterThan(5);
    s.stage.dispose();
  });

  it('waits while the game is held, and ends with the run', async () => {
    await loadPicture();
    const s = poured();
    while (s.next(0.4));
    const at = s.stage.surgeWave.radius;
    for (let i = 0; i < 60; i++) s.draw();
    // At most one simulation step of the game's own wave.
    expect(s.stage.surgeWave.radius - at).toBeLessThan((s.session.rinseWaveRadius * MPU) / 30);
    expect(s.mesh.visible).toBe(true);
    s.stage.mount(PLAYABLE_CARTRIDGES.world_3, createDefaultSave());
    expect(s.mesh.visible).toBe(false);
    s.stage.dispose();
  });

  it('rolls on to its end when the run is won, by that very Surge or in the middle of it, and no painted ring comes back', async () => {
    await loadPicture();
    for (const wonAt of [0, 0.4]) {
      const s = poured();
      if (wonAt) while (s.next(wonAt));
      // Won: from here on the session's clock stands still.
      (s.session as unknown as { completed: boolean }).completed = true;
      const left = s.session.rinseWaveRemaining;
      let shown = 0;
      let last = s.stage.surgeWave.radius;
      for (let i = 0; i < 72 * 2.6; i++) {
        s.next(9);
        expect(s.city.enamel.material.uniforms.uRinseStrength.value).toBe(0);
        if (!s.stage.surgeWave.active) continue;
        expect(s.stage.surgeWave.radius).toBeGreaterThan(last);
        last = s.stage.surgeWave.radius;
        if (s.mesh.visible) shown++;
      }
      expect(s.session.rinseWaveRemaining).toBe(left);
      expect(shown).toBeGreaterThan(wonAt ? 40 : 60);
      expect(s.stage.surgeWave.active).toBe(false);
      s.stage.dispose();
    }
    // The table's own Surge runs out too.
    const table = poured('table');
    (table.session as unknown as { completed: boolean }).completed = true;
    for (let i = 0; i < 80; i++) table.next(9);
    expect(table.city.enamel.material.uniforms.uRinseStrength.value).toBe(0);
    table.stage.dispose();
  });

  it('under Reduce Motion the painted ring standing in for it holds one radius and only fades, in play and after the winning Surge', () => {
    for (const won of [false, true]) {
      const s = poured('cab', true);
      expect(s.stage.surgeWave.active).toBe(false);
      (s.session as unknown as { completed: boolean }).completed = won;
      const u = s.city.enamel.material.uniforms;
      const radius: number[] = [];
      const strength: number[] = [];
      while (s.next(1)) {
        radius.push(u.uRinseRadius.value);
        strength.push(u.uRinseStrength.value);
      }
      expect(new Set(radius)).toEqual(new Set([SURGE_WAVE.still.radius / MPU]));
      strength.slice(1).forEach((v, i) => expect(v).toBeLessThan(strength[i]));
      s.stage.dispose();
    }
    // With motion it travels, as before.
    const s = poured();
    const before = s.city.enamel.material.uniforms.uRinseRadius.value;
    while (s.next(0.5));
    expect(s.city.enamel.material.uniforms.uRinseRadius.value).toBeGreaterThan(before);
    s.stage.dispose();
  });

  it('throws its drops only while it rolls: none pours out of a wave that waits in a pause', async () => {
    await loadPicture();
    const s = poured();
    const { particles } = s.stage.entities as unknown as { particles: { active: boolean; ambient: boolean; age: number }[] };
    const thrown = () => particles.filter((p) => p.active && !p.ambient).length;
    while (s.next(0.5));
    expect(thrown()).toBeGreaterThan(20);
    // Held for a second and a half: what flew lands and goes, and nothing new comes.
    for (let i = 0; i < 108; i++) s.draw();
    expect(s.mesh.visible).toBe(true);
    expect(thrown()).toBe(0);
    while (s.next(0.65));
    expect(thrown()).toBeGreaterThan(5);
    s.stage.dispose();
  });

  it('keeps every bit of foam in its own direction while the ring grows, so nothing slides past the pilot', async () => {
    await loadPicture();
    const s = poured();
    while (s.next(0.25));
    const uv = s.mesh.geometry.getAttribute('uv');
    const across = () => Array.from({ length: 73 }, (_column, i) => uv.getX(5 * 73 + i));
    const first = across();
    const small = s.stage.surgeWave.radius;
    for (let sec = 0.35; sec < 1; sec += 0.1) {
      while (s.next(sec));
      expect(s.mesh.visible).toBe(true);
      expect(across()).toEqual(first);
    }
    expect(s.stage.surgeWave.radius).toBeGreaterThan(small * 3);
    // The picture shows two or three times over the 100 degrees ahead of the pilot.
    const repeats = Math.abs(first[72] - first[0]) * (100 / (((2 * 2.95) / Math.PI) * 180));
    expect(repeats).toBeGreaterThan(1.8);
    expect(repeats).toBeLessThan(3);
    s.stage.dispose();
  });

  it('a zone sealed under Reduce Motion is past its wave at once, then ages as any other, so its crowns turn gold and fade', () => {
    const s = poured('cab', true);
    const age = () => (s.city.enamel.material.uniforms.uSealAge.value as number[])[0];
    expect(age()).toBe(-1);
    s.session.sealedDistricts[0] = true;
    const seen: number[] = [];
    for (let i = 0; i < 72 * 5; i++) {
      s.draw();
      seen.push(age());
    }
    expect(seen[0]).toBe(QUEST_SEAL_GOLD.whole);
    expect(seen[72 * 2]).toBe(QUEST_SEAL_GOLD.whole);
    expect(seen[72 * 3]).toBeCloseTo(3, 1);
    expect(seen[seen.length - 1]).toBeGreaterThan(QUEST_SEAL_GOLD.gone);
    s.stage.dispose();
  });

  it('leaves its stars once for every wave', async () => {
    await loadPicture();
    const s = poured();
    let left = 0;
    while (s.next(1.6)) if (s.stage.surgeWave.leavesStars()) {
      left++;
      expect(s.stage.surgeWave.radius).toBeGreaterThanOrEqual(SURGE_WAVE.starsFrom);
    }
    expect(left).toBe(1);
    // Both sides of the road, wherever the cab stands: past the goal card's edge (18.4 degrees), at most 15
    // degrees below the eye unless the ground itself is lower, never in it.
    const stood: { x: number; y: number; z: number; radius: number }[] = [];
    const starAt = (_owner: string, x: number, y: number, z: number, radius: number) => void stood.push({ x, y, z, radius });
    for (const seat of [{ x: 20, z: 16 }, { x: 34, z: 12 }, { x: 45, z: 18 }]) {
      stood.length = 0;
      const eyeY = sampleTerrainHeight(cartridge, seat.x, seat.z) + 1.25 / MPU;
      s.stage.surgeWave.standStars({ starAt }, seat, 0, eyeY, 0, MPU);
      expect(stood).toHaveLength(SURGE_WAVE.stars.length * 2);
      for (const star of stood) {
        const off = Math.hypot(star.x - seat.x, star.z - seat.z);
        const side = Math.abs(Math.atan2(star.z - seat.z, star.x - seat.x)) * (180 / Math.PI);
        expect(side).toBeGreaterThan(18.4);
        expect(side).toBeLessThan(35);
        const over = star.y - sampleTerrainHeight(cartridge, star.x, star.z);
        expect(over * MPU).toBeGreaterThan(star.radius * MPU);
        expect(over * MPU).toBeLessThan(1.2);
        if (over * MPU < 0.9) expect(Math.atan2(eyeY - star.y, off) * (180 / Math.PI)).toBeLessThanOrEqual(15);
      }
      expect(stood.filter((v) => v.z > seat.z)).toHaveLength(SURGE_WAVE.stars.length);
    }
    s.stage.dispose();
  });

  it('leaves the table its own Surge, and stands aside for it when its picture never came', async () => {
    const without = poured();
    expect(without.stage.surgeWave.active).toBe(false);
    expect(without.city.enamel.material.uniforms.uRinseStrength.value).toBeGreaterThan(0.9);
    expect(without.city.enamel.material.uniforms.uRinseCab.value.z).toBe(MPU);
    without.stage.dispose();
    await loadPicture();
    const table = poured('table');
    expect(table.stage.surgeWave.active).toBe(false);
    expect(table.city.enamel.material.uniforms.uRinseStrength.value).toBeGreaterThan(0.9);
    expect(table.city.enamel.material.uniforms.uRinseCab.value.toArray()).toEqual([0, 0, 0]);
    table.stage.dispose();
    // Leaving the cab in the middle of a wave hands the rest of it to the table.
    const s = poured();
    while (s.next(0.3));
    expect(s.mesh.visible).toBe(true);
    s.stage.setCabView(false);
    s.frame.view = 'table';
    s.next(0.3);
    expect(s.mesh.visible).toBe(false);
    expect(s.city.enamel.material.uniforms.uRinseStrength.value).toBeGreaterThan(0.5);
    s.stage.dispose();
  });

  it('draws with the see-through glove’s program, about a thousand triangles, and rewrites its buffers in place', async () => {
    await loadPicture();
    const s = poured();
    const paint = new CabPaint();
    const glove = paint.material('satin', 0xa5f3fc, { vertexColors: true, map: WHITE_MAP, relief: false });
    glove.transparent = true;
    for (const m of s.mesh.material) {
      expect(m.customProgramCacheKey()).toBe(glove.customProgramCacheKey());
      for (const k of ['type', 'transparent', 'blending', 'side', 'alphaTest', 'alphaHash', 'alphaToCoverage', 'vertexColors', 'flatShading', 'fog', 'toneMapped', 'dithering', 'premultipliedAlpha', 'wireframe', 'forceSinglePass'] as const) {
        expect((m as unknown as Record<string, unknown>)[k], k).toEqual((glove as unknown as Record<string, unknown>)[k]);
      }
      for (const k of ['map', 'matcap', 'alphaMap', 'bumpMap', 'normalMap', 'displacementMap'] as const) expect(m[k] !== null, k).toBe(glove[k] !== null);
    }
    // A fourth colour component would be another program (vertex alpha).
    expect(s.mesh.geometry.getAttribute('color').itemSize).toBe(3);
    expect(s.mesh.geometry.getIndex()!.count / 3).toBe(SURGE_WAVE_TRIANGLES);
    expect(SURGE_WAVE_TRIANGLES).toBeLessThanOrEqual(1200);
    const arrays = ['position', 'normal', 'uv', 'color'].map((k) => s.mesh.geometry.getAttribute(k).array);
    while (s.next(0.5));
    expect(['position', 'normal', 'uv', 'color'].map((k) => s.mesh.geometry.getAttribute(k).array)).toEqual(arrays);
    ['position', 'normal', 'uv', 'color'].forEach((k, i) => expect(s.mesh.geometry.getAttribute(k).array).toBe(arrays[i]));
    // The pilot sees its back: every face near the crest looks at the seat, and up.
    const n = s.mesh.geometry.getAttribute('normal');
    const p = s.mesh.geometry.getAttribute('position');
    const mid = 5 * 73 + 36;
    const inward = { x: s.session.probePos.x - p.getX(mid), z: s.session.probePos.z - p.getZ(mid) };
    expect(n.getX(mid) * inward.x + n.getZ(mid) * inward.z).toBeGreaterThan(0);
    expect(n.getY(mid)).toBeGreaterThan(0);
    paint.dispose();
    s.stage.dispose();
  });

  it('loads its picture once, as colour that repeats round the ring, and reports a failure', async () => {
    let asked = 0;
    const fetcher = async () => {
      asked++;
      return new ArrayBuffer(4);
    };
    expect(surgeStrip.loaded).toBeNull();
    await Promise.all([surgeStrip.load(fetcher, async () => picture), surgeStrip.load(fetcher, async () => picture)]);
    expect(asked).toBe(1);
    const t = surgeStrip.loaded!;
    expect([t.image, t.colorSpace, t.wrapS, t.wrapT, t.flipY]).toEqual([picture, THREE.SRGBColorSpace, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping, false]);
    surgeStrip.resetForTest();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await surgeStrip.load(() => Promise.reject(new Error('offline')), async () => picture);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(surgeStrip.loaded).toBeNull();
    warn.mockRestore();
  });

  it('asks again for a picture that failed, never for one that is on its way or there', async () => {
    let asked = 0;
    let answer = (): void => undefined;
    const fetcher = async () => {
      asked++;
      if (asked === 1) throw new Error('offline');
      await new Promise<void>((r) => (answer = r));
      return new ArrayBuffer(4);
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await surgeStrip.load(fetcher, async () => picture);
    await surgeStrip.load(fetcher, async () => picture);
    expect(asked).toBe(1);
    surgeStrip.retry();
    const again = surgeStrip.load(fetcher, async () => picture);
    surgeStrip.retry();
    expect(surgeStrip.load(fetcher, async () => picture)).toBe(again);
    answer();
    await again;
    surgeStrip.retry();
    await surgeStrip.load(fetcher, async () => picture);
    expect([asked, surgeStrip.loaded !== null]).toEqual([2, true]);
    warn.mockRestore();
  });
});
