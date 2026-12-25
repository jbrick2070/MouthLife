import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CELL_SIZE } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { CellFlag } from '../src/engine/types';
import { bristleBundle, BRISTLE_LOOK_PATCH, CAB_TUFT_Y, paintTufts, tuftColor } from '../src/quest/stage/cabBristles';
import { CabCloseUp, readTuftPoseWorld } from '../src/quest/stage/closeUp';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Graphics night, lane B2: the bristles seen from the cab (src/quest/stage/cabBristles.ts): bundles of thin
// bristles, white and teal, that take the plaque's colour at their tips only.

const TUFTS = 21;
/** The tufts of the row nearest the pilot (EntityBatchRenderer counts three to a row, from the near one out). */
const NEAR_ROW = [0, 3, 6, 9, 12, 15, 18];

/** A geometry's separate pieces, as lists of vertices (vertices at the same place count as one). */
function pieces(g: THREE.BufferGeometry): number[][] {
  const p = g.getAttribute('position');
  const index = g.getIndex()!;
  const root = Array.from({ length: p.count }, (_v, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
  for (let i = 0; i < index.count; i += 3) {
    root[find(index.getX(i))] = find(index.getX(i + 1));
    root[find(index.getX(i + 1))] = find(index.getX(i + 2));
  }
  const out = new Map<number, number[]>();
  for (let i = 0; i < p.count; i++) out.set(find(i), [...(out.get(find(i)) ?? []), i]);
  return [...out.values()];
}

describe('a tuft of the cab’s brush', () => {
  it('is a bundle of seven tapered bristles, each many times as tall as it is wide, apart at the tips', () => {
    const g = bristleBundle();
    const p = g.getAttribute('position');
    const strands = pieces(g);
    expect(strands.length).toBe(7);
    const at = new THREE.Vector3();
    const middles: THREE.Vector3[] = [];
    for (const s of strands) {
      const box = new THREE.Box3();
      const ends = { root: new THREE.Box3(), tip: new THREE.Box3() };
      for (const i of s) {
        at.fromBufferAttribute(p, i);
        box.expandByPoint(at);
        if (at.y > -0.01) ends.root.expandByPoint(at);
        if (at.y < CAB_TUFT_Y.tip * 0.9) ends.tip.expandByPoint(at);
      }
      const size = box.getSize(new THREE.Vector3());
      expect(size.y / Math.max(size.x, size.z)).toBeGreaterThan(6);
      const wide = (b: THREE.Box3): number => b.getSize(new THREE.Vector3()).setY(0).length();
      expect(wide(ends.tip)).toBeLessThan(wide(ends.root) * 0.65);
      middles.push(ends.tip.getCenter(new THREE.Vector3()));
    }
    for (let i = 0; i < middles.length; i++) for (let j = 0; j < i; j++) expect(middles[i].distanceTo(middles[j])).toBeGreaterThan(0.025);
    // Few triangles each: the street has few to spare, and 21 of these are drawn for each eye.
    expect(g.getIndex()!.count / 3).toBeLessThanOrEqual(84);
    g.dispose();
  });

  it('hangs from its root, which never bends, to its tip, which bends most', () => {
    const g = bristleBundle();
    const p = g.getAttribute('position');
    const w = g.getAttribute('aTipWeight');
    let roots = 0;
    let tips = 0;
    for (let i = 0; i < p.count; i++) {
      expect(p.getY(i)).toBeLessThanOrEqual(0);
      expect(p.getY(i)).toBeGreaterThanOrEqual(CAB_TUFT_Y.tip - 1e-6);
      if (Math.abs(p.getY(i)) < 1e-6) {
        expect(w.getX(i)).toBe(0);
        roots++;
      }
      if (p.getY(i) < CAB_TUFT_Y.tip * 0.96) {
        expect(w.getX(i)).toBe(1);
        tips++;
      }
    }
    expect(roots).toBe(28);
    expect(tips).toBe(28);
    g.dispose();
  });
});

describe('the bristles’ colours', () => {
  it('are white and teal by turns, side by side and in the row nearest the pilot, where one of the two stands out on every ground', () => {
    const white = NEAR_ROW.filter((i) => tuftColor(i, true) === tuftColor(0, true));
    const teal = NEAR_ROW.filter((i) => tuftColor(i, true) !== tuftColor(0, true));
    expect(white.length).toBeGreaterThanOrEqual(3);
    expect(teal.length).toBeGreaterThanOrEqual(3);
    for (let i = 3; i < TUFTS; i++) expect(tuftColor(i, true)).not.toBe(tuftColor(i - 3, true));
    const rgb = (hex: number) => [hex >> 16, (hex >> 8) & 255, hex & 255];
    const apart = (a: number, b: number) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
    const grounds = Object.values(PLAYABLE_CARTRIDGES).flatMap((c) => [c.palette.matureBiofilmHex, 0xf4f1e8]);
    for (const ground of grounds) {
      const best = Math.max(apart(tuftColor(white[0], true), ground), apart(tuftColor(teal[0], true), ground));
      expect(best, ground.toString(16)).toBeGreaterThan(110);
    }
  });

  it('take up the plaque at the tips: the roots stay clean, and the tips come clean again after it', () => {
    const cartridge = PLAYABLE_CARTRIDGES.world_1;
    const session = new WorldSession(new EventBus());
    session.loadCartridge(cartridge, createDefaultSave(), 'ARCADE');
    session.setRunning(true);
    session.probePos.x = 20;
    session.probePos.z = 16;
    session.probeFacingRad = 0;
    // Plaque to the left of the brush only.
    const g = session.grid;
    for (let gz = 0; gz < g.gridH; gz++) {
      for (let gx = 0; gx < g.gridW; gx++) {
        const i = gz * g.gridW + gx;
        g.flags[i] = CellFlag.PAINTABLE;
        g.density[i] = (gz + 0.5) * CELL_SIZE < 16 ? 0.9 : 0;
      }
    }
    const fx = new EntityBatchRenderer();
    const pass = new CabCloseUp(fx);
    const tufts = pass.tuftInternals.inst;
    const colours = () => Array.from(tufts.instanceColor!.array);
    const frame = (scrubbing: boolean) => {
      pass.update({ cab: true, metresPerUnit: 1, eye: { x: 20, y: 1.6, z: 16 }, session, cartridge, terrainY: () => 0, nowSec: 1, reducedMotion: false, scrubbing, bite: 0.5 });
      return readTuftPoseWorld(pass).map((t) => new THREE.Color(t.colorHex));
    };
    const clean = frame(false);
    const bristles = colours();
    const dirty = frame(true);
    const plaque = new THREE.Color(cartridge.palette.matureBiofilmHex);
    const far = (a: THREE.Color, b: THREE.Color) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
    for (const i of [0, 3]) expect(far(dirty[i], plaque)).toBeLessThan(far(clean[i], plaque) * 0.5);
    for (const i of [15, 18]) expect(far(dirty[i], clean[i])).toBeLessThan(0.01);
    // The bristles' own colour, which the roots show, is not touched.
    expect(colours()).toEqual(bristles);
    const after = frame(false);
    for (let i = 0; i < TUFTS; i++) expect(far(after[i], clean[i])).toBeLessThan(1e-3);
    pass.dispose();
    fx.dispose();
  });

  it('are drawn with the plaque on the tips alone: a loaded bristle is as clean at its root as an unloaded one', () => {
    // The vertex shader's own lines for the shade, run here for one colour channel (1 is white, the plaque is dark).
    const lines = BRISTLE_LOOK_PATCH.flatMap((p) => ('after' in p ? [...p.after.matchAll(/vInstColor \*?= [^;]+;/g)] : [])).map((m) => m[0]);
    expect(lines.length).toBeGreaterThanOrEqual(3);
    const run = new Function('vInstColor', 'aTipWeight', 'aTuftLoad', 'aStrand', 'uBristleLook', 'mix', 'smoothstep', 'clamp', `${lines.join('\n')}\nreturn vInstColor;`);
    const shade = (weight: number, load: number): number =>
      run(1, weight, load, { x: 1 }, { rgb: 0.1 }, THREE.MathUtils.lerp, (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b), (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)));
    for (const w of [0, 0.15, 0.3]) expect(shade(w, 1)).toBeCloseTo(shade(w, 0), 6);
    expect(shade(0.6, 1) / shade(0.6, 0)).toBeLessThan(0.95);
    expect(shade(0.95, 1) / shade(0.95, 0)).toBeLessThan(0.5);
  });

  it('leave the table’s bristles exactly as the flat game made them', () => {
    const fx = new EntityBatchRenderer();
    const pass = new CabCloseUp(fx);
    const tufts = pass.tuftInternals.inst;
    const look = () => {
      const u = (tufts.material as THREE.ShaderMaterial).uniforms;
      return { geometry: tufts.geometry.uuid, colours: Array.from(tufts.instanceColor!.array), written: u.uAsWritten.value, glow: u.uEmissive.value, cab: u.uBristleLook.value.w };
    };
    const table = look();
    expect(table.cab).toBe(0);
    pass.setCab(true);
    const cab = look();
    expect(cab.geometry).not.toBe(table.geometry);
    expect(cab.colours).not.toEqual(table.colours);
    expect(cab.cab).toBe(1);
    pass.setCab(false);
    expect(look()).toEqual(table);
    paintTufts(tufts, false, new THREE.Color());
    expect(look()).toEqual(table);
    pass.dispose();
    fx.dispose();
  });
});
