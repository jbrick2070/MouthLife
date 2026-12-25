import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { buildCompanionArchGroup, type CompanionToothFrame } from '../src/engine/render/CartridgeMeshBuilder';
import { EnamelBiophysicsMaterial } from '../src/engine/render/EnamelBiophysicsMaterial';
import { evaluateBrushPhase } from '../src/config/brushCoach';
import { GlowPass } from '../src/engine/render/GlowPass';
import { PacerPropRig, flossContactTeeth, quadrantToothRange, sweep01 } from '../src/engine/render/PacerPropRig';

describe('Brush-Along 3D props follow the mirror convention', () => {
  it('sends the brush to the screen-right teeth for the patient-right quadrants', () => {
    // Tooth 0 is on screen-left, tooth 13 on screen-right; quadrants 0 and 3 are the patient's right.
    expect(quadrantToothRange(0)).toEqual({ from: 7, to: 13 });
    expect(quadrantToothRange(3)).toEqual({ from: 7, to: 13 });
    expect(quadrantToothRange(1)).toEqual({ from: 0, to: 6 });
    expect(quadrantToothRange(2)).toEqual({ from: 0, to: 6 });
  });

  it('walks floss contacts from the patient right to the left, one gap at a time', () => {
    expect(flossContactTeeth(0)).toEqual({ a: 12, b: 13 });
    expect(flossContactTeeth(6)).toEqual({ a: 6, b: 7 }); // the gap between the two front teeth
    expect(flossContactTeeth(12)).toEqual({ a: 0, b: 1 });
    expect(flossContactTeeth(99)).toEqual({ a: 0, b: 1 });
    expect(flossContactTeeth(-3)).toEqual({ a: 12, b: 13 });
  });

  it('sweeps smoothly there and back without jumping', () => {
    expect(sweep01(0, 8)).toBe(0);
    expect(sweep01(4, 8)).toBeCloseTo(1, 6);
    expect(sweep01(8, 8)).toBeCloseTo(0, 6);
    let prev = sweep01(0, 8);
    for (let t = 0.05; t <= 16; t += 0.05) {
      const v = sweep01(t, 8);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
      expect(Math.abs(v - prev)).toBeLessThan(0.03);
      prev = v;
    }
  });
});

describe('glow buffer stays small', () => {
  it('uses a quarter of the screen each way, and never more than 480 px wide', () => {
    expect(GlowPass.bufferSize(1280, 800)).toEqual({ w: 320, h: 200 });
    const big = GlowPass.bufferSize(3840, 2160);
    expect(big.w).toBe(480);
    expect(big.h).toBe(270);
    expect(GlowPass.bufferSize(40, 40)).toEqual({ w: 32, h: 32 });
  });
});

describe('the brush rig holds the camera still while paused or on a Start card', () => {
  const state = (paused: boolean) =>
    ({
      stage: 'brushing',
      quadrant: 0,
      surface: 0,
      flossIsUpper: true,
      flossContactIndex: 0,
      flossStepIndex: 0,
      mouthwashProgress01: 0,
      paused,
      phaseElapsedSec: 5,
      phaseDurationSec: 10,
    }) as const;

  it('its camera clock runs, stops while paused, and goes on from where it stopped', () => {
    const rig = new PacerPropRig();
    for (let i = 0; i < 30; i++) rig.update(1 / 60, state(false), []);
    const before = rig.cameraClockSec;
    expect(before).toBeCloseTo(0.5, 9);
    for (let i = 0; i < 90; i++) rig.update(1 / 60, state(true), []);
    expect(rig.cameraClockSec).toBe(before);
    rig.update(0.05, state(false), []);
    expect(rig.cameraClockSec).toBeCloseTo(before + 0.05, 9);
    rig.dispose();
  });

  it('keeps the close-up lighting on both jaws through the wait card, then clears it on Home and Dive', () => {
    const enamel = new EnamelBiophysicsMaterial();
    const lower = enamel.material.uniforms;
    const upper = enamel.createUpperJawMaterial().uniforms;
    expect(upper.uBrushAlong).toBe(lower.uBrushAlong);
    expect(lower.uBrushAlong.value).toBe(false);
    enamel.setCompanionOverride({ active: true, brushAlong: true, activeQuadrant: 2 });
    expect(upper.uBrushAlong.value).toBe(true);
    enamel.setCompanionOverride({ active: true, brushAlong: true, activeQuadrant: -1 });
    expect(upper.uBrushAlong.value).toBe(true);
    enamel.setCompanionOverride({ active: true });
    expect(upper.uBrushAlong.value).toBe(false);
    enamel.setCompanionOverride({ active: true, brushAlong: true });
    enamel.setCompanionOverride({ active: false });
    expect(upper.uBrushAlong.value).toBe(false);
  });

  it('limits the Home pearl shading to the resting companion, even on a shared upper jaw', () => {
    const enamel = new EnamelBiophysicsMaterial();
    const u = enamel.material.uniforms;
    const top = enamel.createUpperJawMaterial().uniforms;
    expect(u.uHomeEnamel?.value).toBe(false);
    expect(top.uHomeEnamel).toBe(u.uHomeEnamel);
    enamel.setCompanionOverride({ active: true, home: true, smoothness01: .48, acidStress01: .29 });
    expect(top.uHomeEnamel.value).toBe(true);
    expect(u.uGlobalSmoothnessOverride.value).toBe(.48);
    expect(u.uAcidStress.value).toBe(.29);
    expect(u.uBrushAlong.value).toBe(false);
    enamel.setCompanionOverride({ active: true, home: true, brushAlong: true });
    expect(top.uHomeEnamel.value).toBe(false);
    expect(u.uBrushAlong.value).toBe(true);
    enamel.setCompanionOverride({ active: false, home: true });
    expect(u.uHomeEnamel.value).toBe(false);
    expect(u.uBrushAlong.value).toBe(false);
    expect(u.uGlobalSmoothnessOverride.value).toBe(-1);
  });

  it("keeps Home's clean teeth ivory: neither grey nor washed out", () => {
    const shader = new EnamelBiophysicsMaterial().material.fragmentShader;
    const line = /if \(uHomeEnamel\) \{\s*cleanEnamel = mix\(cleanEnamel, vec3\(pearl\), ([\d.]+)\) \* \(([\d.]+) \+ ([\d.]+) \* face\)/.exec(shader);
    expect(line).not.toBeNull();
    const [pearl, side, facing] = line!.slice(1).map(Number);
    // Pictures of 2026-12-25: 0.64 pearl at 0.76 face-on read as grey; no Home shading at all had
    // half of the front teeth near white.
    expect(pearl).toBeLessThan(0.3);
    expect(side).toBeLessThan(0.65);
    expect(side + facing).toBeGreaterThan(0.95);
    expect(side + facing).toBeLessThan(1.1);
  });

  it("takes no seal or acid from the last city's grid, which the mouth stands over", () => {
    const shader = new EnamelBiophysicsMaterial().material.fragmentShader;
    const mouth = shader.indexOf('if (uGlobalSmoothnessOverride >= 0.0) {');
    const block = shader.slice(mouth, shader.indexOf('float organicPatch', mouth));
    expect(shader.indexOf('float bVal = surf.b;')).toBeLessThan(mouth);
    expect(block).toMatch(/fluorideSeal = uGlobalFluorideGlow;\s+bVal = 0\.0;/);
    // Nothing else of the grid is read for the mouth: the plaque is replaced, and the slope's reads are the stage's.
    const after = shader.slice(mouth).replace(/\/\/.*$/gm, '');
    expect(after).not.toMatch(/\bsurf\b/);
    expect(after).toMatch(/if \(uGlobalSmoothnessOverride < 0\.0 && uDetail > 0\) \{\s+vec2 tap/);
  });

  it('tracks the brushing crown and the coached wall on each side of every floss gap', () => {
    const rig = new PacerPropRig();
    rig.setHighDetail(false);
    const teeth: CompanionToothFrame[] = Array.from({ length: 14 }, (_, index) => ({
      index, kind: 'molar', center: new THREE.Vector3(index, 1.5, 0),
      halfW: 0.5, halfD: 0.5, halfH: 0.6, yaw: 0,
    }));
    for (const quadrant of [0, 1, 2, 3]) {
      const right = quadrant === 0 || quadrant === 3;
      for (const surface of [0, 1, 2] as const) {
        rig.update(1 / 60, { ...state(false), quadrant, surface, phaseElapsedSec: 0 }, teeth);
        expect(rig.activeCrownIndex).toBe(surface === 1 ? (right ? 7 : 6) : (right ? 13 : 0));
      }
    }
    for (const flossIsUpper of [true, false]) {
      for (let gap = 0; gap < 13; gap++) {
        const start = flossIsUpper ? 120 : 142.5;
        for (const frac of [0.5, 0.78]) {
          const phase = evaluateBrushPhase(start + (gap + frac) * 22.5 / 13, 'flossBonus');
          rig.update(1 / 60, { ...phase, paused: false, reducedMotion: true }, teeth);
          const right = frac < 0.65;
          expect(rig.activeCrownIndex).toBe((right ? 13 : 12) - gap);
          expect(Math.sign(rig.contactWorldPos.x - (12.5 - gap))).toBe(right ? 1 : -1);
          const pick = rig.group.children.find(child => child.visible)!;
          const handle = new THREE.Vector3(0, 1, 0).applyQuaternion(pick.quaternion);
          expect(Math.sign(handle.x)).toBe(right ? 1 : -1);
          expect(Math.sign(handle.y)).toBe(flossIsUpper ? -1 : 1);
        }
      }
    }
    rig.update(1 / 60, { ...state(false), stage: 'mouthwashBonus' }, teeth);
    expect(rig.activeCrownIndex).toBeNull();
    rig.update(1 / 60, state(false), teeth);
    rig.update(1 / 60, null, teeth);
    expect(rig.activeCrownIndex).toBeNull();
    rig.dispose();
  });

  it('uses one continuous strand for String, sharing the pick’s contact and bending toward each coached wall', () => {
    const enamel = new THREE.ShaderMaterial();
    const arch = buildCompanionArchGroup(enamel);
    const rig = new PacerPropRig();
    rig.setHighDetail(false);
    const visibleMeshes = () => {
      const meshes: THREE.Mesh[] = [];
      rig.group.traverseVisible(o => { if (o instanceof THREE.Mesh) meshes.push(o); });
      return meshes;
    };
    try {
      for (const start of [120, 142.5]) {
        for (let gap = 0; gap < 13; gap++) {
          for (const frac of [.15, .5, .78]) {
            const phase = evaluateBrushPhase(start + (gap + frac) * 22.5 / 13, 'flossBonus');
            const pose = { ...phase, paused: true, reducedMotion: true };
            rig.update(0, pose, arch.teeth);
            const pick = visibleMeshes();
            const contact = rig.contactWorldPos.clone();
            const camera = rig.cameraContactLocal;
            const crown = rig.activeCrownIndex;
            rig.update(1, { ...pose, flossToolStyle: 'stringFloss' }, arch.teeth);
            const visible = visibleMeshes();
            expect(visible).toHaveLength(1);
            const silk = visible[0] as THREE.Mesh<THREE.TubeGeometry, THREE.ShaderMaterial>;
            expect(pick).not.toContain(silk);
            expect(silk.position).toEqual(contact);
            expect(rig.cameraContactLocal).toEqual(camera);
            expect(rig.activeCrownIndex).toBe(crown);
            expect(rig.cameraClockSec).toBe(0);

            // The middle ring stays in the gap. Both ends pull toward the
            // selected tooth, lifting out of the gum on the correct jaw.
            const curve = silk.geometry.parameters.path;
            expect(curve.getPointAt(.5).length()).toBeLessThan(.001);
            const bend = silk.material.uniforms.uSilkBend.value;
            expect(bend).toBeCloseTo(frac < .3 ? 0 : 1);
            const { a, b } = flossContactTeeth(gap);
            const along = arch.teeth[b].center.clone().sub(arch.teeth[a].center).setY(0).normalize();
            for (const end of [0, 1]) {
              const tail = curve.getPointAt(end);
              tail.x *= bend;
              tail.multiply(silk.scale).applyQuaternion(silk.quaternion);
              expect(Math.sign(tail.y)).toBe(phase.flossIsUpper ? -1 : 1);
              if (bend > 0) expect(Math.sign(tail.dot(along))).toBe(crown === b ? 1 : -1);
            }
            rig.update(1, { ...pose, flossToolStyle: 'flossPick' }, arch.teeth);
            expect(visibleMeshes()).toEqual(pick);
          }
        }
      }
    } finally {
      rig.dispose();
      arch.dispose();
      enamel.dispose();
    }
  });

  it('#18: never fetches models on low quality and disposes cleanly when a fetch fails', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const origBmp = (globalThis as { createImageBitmap?: unknown }).createImageBitmap;
    (globalThis as { createImageBitmap?: unknown }).createImageBitmap = async () => ({ width: 1, height: 1, close: vi.fn() });
    try {
      const teeth: CompanionToothFrame[] = Array.from({ length: 14 }, (_, i) => ({
        index: i,
        kind: i >= 4 && i <= 9 ? 'centralIncisor' : 'molar',
        center: new THREE.Vector3(i * 1.2 - 7.8, 1.5, 0),
        halfW: 0.5,
        halfD: 0.5,
        halfH: 0.6,
        yaw: 0,
      }));
      const lowRig = new PacerPropRig();
      lowRig.setHighDetail(false);
      lowRig.update(1 / 60, state(false), teeth);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(Number.isFinite(lowRig.group.position.x)).toBe(true);
      expect(Number.isFinite(lowRig.cameraContactLocal?.y ?? NaN)).toBe(true);
      lowRig.dispose();

      const hiRig = new PacerPropRig();
      hiRig.update(1 / 60, state(false), teeth);
      await new Promise((r) => setTimeout(r, 20));
      expect(fetchSpy).toHaveBeenCalled();
      // Flossing on both arches keeps transforms finite.
      hiRig.update(1 / 60, { ...state(false), stage: 'flossBonus', flossIsUpper: true, flossStepIndex: 1 }, teeth);
      expect(Number.isFinite(hiRig.cameraContactLocal?.z ?? NaN)).toBe(true);
      hiRig.update(1 / 60, { ...state(false), stage: 'flossBonus', flossIsUpper: false, flossStepIndex: 1 }, teeth);
      expect(Number.isFinite(hiRig.cameraContactLocal?.z ?? NaN)).toBe(true);
      hiRig.dispose();
    } finally {
      fetchSpy.mockRestore();
      if (origBmp === undefined) delete (globalThis as { createImageBitmap?: unknown }).createImageBitmap;
      else (globalThis as { createImageBitmap?: unknown }).createImageBitmap = origBmp;
    }
  });
});

describe('The brush and the pick are fetched before a brush starts', () => {
  it('asks for them once at Home, and not at all on the low quality', () => {
    const asked = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', asked);
    vi.stubGlobal('createImageBitmap', () => new Promise(() => {}));
    try {
      const low = new PacerPropRig();
      low.setHighDetail(false);
      low.preload();
      expect(asked).not.toHaveBeenCalled();
      const high = new PacerPropRig();
      high.setHighDetail(true);
      high.preload();
      const first = asked.mock.calls.length;
      expect(first).toBeGreaterThan(0);
      high.preload();
      expect(asked.mock.calls.length).toBe(first);
      low.dispose();
      high.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('asks again as a brush starts for the one whose files failed at Home, once, and never for one that cannot run', async () => {
    const asked: string[] = [];
    let online = false;
    // Offline, the brush's files fail; the pick's come through.
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      if (!online && url.includes('toothbrush')) throw new Error('offline');
      const file = readFileSync(url.replace(/^.*?\/?src\//, 'src/').replace(/\?.*$/, ''));
      return new Response(new Uint8Array(file));
    });
    vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close: () => {} }));
    const warmed: string[] = [];
    // The pick's shader cannot run here.
    const rig = new PacerPropRig(async (object) => (warmed.push(object.name), !object.name.includes('floss')));
    const brush = { stage: 'brushing', quadrant: 0, surface: 0, flossIsUpper: true, flossContactIndex: 0, flossStepIndex: 0, mouthwashProgress01: 0, paused: false, phaseElapsedSec: 5, phaseDurationSec: 10 } as const;
    const teeth: CompanionToothFrame[] = Array.from({ length: 14 }, (_, index) => ({
      index, kind: 'molar', center: new THREE.Vector3(index, 1.5, 0), halfW: 0.5, halfD: 0.5, halfH: 0.6, yaw: 0,
    }));
    const settle = async (until: () => boolean) => {
      for (let i = 0; i < 500 && !until(); i++) await new Promise((r) => setTimeout(r, 2));
    };
    try {
      rig.preload();
      await settle(() => warmed.length > 0);
      expect(warmed).toEqual(['pacer-model-floss_pick']);
      const atHome = asked.length;

      // Still offline: one more try for this brush, not one a frame.
      rig.update(1 / 60, brush, teeth);
      await new Promise((r) => setTimeout(r, 20));
      expect(asked.slice(atHome).map((u) => u.includes('toothbrush'))).toEqual([true, true, true]);
      for (let i = 0; i < 5; i++) rig.update(1 / 60, brush, teeth);
      expect(asked).toHaveLength(atHome + 3);

      online = true;
      rig.update(1 / 60, null, teeth);
      rig.update(1 / 60, brush, teeth);
      await settle(() => warmed.length > 1);
      await new Promise((r) => setTimeout(r, 5));
      expect(warmed).toEqual(['pacer-model-floss_pick', 'pacer-model-toothbrush']);
      const shown: string[] = [];
      rig.group.traverseVisible((o) => shown.push(o.name));
      expect(shown).toContain('pacer-model-toothbrush');

      // Both are settled: no more questions.
      const all = asked.length;
      rig.update(1 / 60, null, teeth);
      rig.update(1 / 60, brush, teeth);
      expect(asked).toHaveLength(all);
    } finally {
      rig.dispose();
      vi.unstubAllGlobals();
    }
  });
});
