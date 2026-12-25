import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildAlleyWalls } from '../src/engine/physics/CollisionSystem';
import { decodeRideKit } from '../src/quest/finale/rideKit';
import { ARCH, ARCH_CLOSE, ARCH_SHADE_FLOOR, archPieces, boardRect, buildMouthArch, buildWallTeeth, checkMouthKit, enamelTint, plainGeometry, toothAt, TOOTH_MODELS, wallTeeth } from '../src/quest/stage/mouthModels';
import { skyMirrorUniforms } from '../src/quest/stage/paintedSky';
import { CITY_SKY_LIGHT } from '../src/quest/stage/skyLook';
import { OralSurfaceGrid } from '../src/engine/surface/OralSurfaceGrid';
import { QUEST_CROWN_BELOW, QUEST_CROWN_GREEN } from '../src/quest/stage/streetShader';
import { crescentSulcusCartridge } from '../src/worlds/crescentSulcusCartridge';
import { fluorapatiteCoastCartridge } from '../src/worlds/fluorapatiteCoastCartridge';
import { neonAcidClockCartridge } from '../src/worlds/neonAcidClockCartridge';
import { orbitalBiofilmDomeCartridge } from '../src/worlds/orbitalBiofilmDomeCartridge';
import { plaqueCityCartridge } from '../src/worlds/plaqueCityCartridge';
import { pulpRescueCartridge } from '../src/worlds/pulpRescueCartridge';

const CITIES = [plaqueCityCartridge, crescentSulcusCartridge, neonAcidClockCartridge, fluorapatiteCoastCartridge, orbitalBiofilmDomeCartridge, pulpRescueCartridge];
const bytes = readFileSync(resolve(__dirname, '../src/quest/assets/mouth/teeth.mlk'));
const kit = checkMouthKit(decodeRideKit(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer));

describe('the 3D teeth and gums', () => {
  it.each(CITIES.map((c) => [c.id, c] as const))('%s: every contact wall is filled exactly by its crowns, so what is seen is what stops the ship', (_id, c) => {
    for (const w of [...c.wallBoxes, ...buildAlleyWalls(c)]) {
      const teeth = wallTeeth(w);
      expect(Math.min(...teeth.map((t) => t.box.minX))).toBeCloseTo(w.minX, 6);
      expect(Math.max(...teeth.map((t) => t.box.maxX))).toBeCloseTo(w.maxX, 6);
      expect(Math.min(...teeth.map((t) => t.box.minZ))).toBeCloseTo(w.minZ, 6);
      expect(Math.max(...teeth.map((t) => t.box.maxZ))).toBeCloseTo(w.maxZ, 6);
      const area = teeth.reduce((n, t) => n + (t.box.maxX - t.box.minX) * (t.box.maxZ - t.box.minZ), 0);
      expect(area).toBeCloseTo((w.maxX - w.minX) * (w.maxZ - w.minZ), 5);
    }
    const g = buildWallTeeth(c, kit)!;
    g.computeBoundingBox();
    const walls = [...c.wallBoxes, ...buildAlleyWalls(c)];
    expect(g.boundingBox!.min.x).toBeCloseTo(Math.min(...walls.map((w) => w.minX)), 3);
    expect(g.boundingBox!.max.z).toBeCloseTo(Math.max(...walls.map((w) => w.maxZ)), 3);
    const colour = g.getAttribute('color');
    for (let i = 0; i < colour.count; i++) expect(colour.getY(i)).toBeLessThan(QUEST_CROWN_BELOW);
    // One eye's share of the cab's triangle budget.
    expect(g.getIndex()!.count / 3).toBeLessThan(16_000);
  });

  it.each(CITIES.map((c) => [c.id, c] as const))('%s: a crown is dark only where another one touches it, never on a side that stands free at an alley', (_id, c) => {
    const g = buildWallTeeth(c, kit)!;
    const at = g.getAttribute('position');
    const shade = g.getAttribute('color');
    const walls = [...c.wallBoxes, ...buildAlleyWalls(c)];
    const board = boardRect(c);
    let free = 0;
    let first = 0;
    for (const w of walls) {
      const row = wallTeeth(w);
      const mine = row.length * kit.get(row[0].model)!.near.vertexCount;
      const along = (i: number) => (row[0].alongX ? at.getX(i) : at.getZ(i));
      const [lo, hi] = row[0].alongX ? [w.minX, w.maxX] : [w.minZ, w.maxZ];
      const across = row[0].alongX ? (w.minZ + w.maxZ) / 2 : (w.minX + w.maxX) / 2;
      const half = (hi - lo) / row.length / 2;
      for (const [end, sign] of [[lo, -1], [hi, 1]] as const) {
        const [x, z] = row[0].alongX ? [end + sign * 0.13, across] : [across, end + sign * 0.13];
        // The board's own edge is the arch's: only the ends on the street count.
        if (x < board.minX || x > board.maxX || z < board.minZ || z > board.maxZ) continue;
        const touched = walls.some((o) => o !== w && x > o.minX - 0.13 && x < o.maxX + 0.13 && z > o.minZ - 0.13 && z < o.maxZ + 0.13);
        const side: number[] = [];
        let top = -Infinity;
        for (let i = first; i < first + mine; i++) top = Math.max(top, at.getY(i));
        for (let i = first; i < first + mine; i++) if (Math.abs(along(i) - end) < half * 0.12 && at.getY(i) > top - 1.9) side.push(shade.getX(i));
        expect(side.length).toBeGreaterThan(5);
        if (touched) expect(Math.min(...side), `${x},${z} touches another crown`).toBeLessThan(0.7);
        else {
          free++;
          expect(Math.min(...side), `${x},${z} stands free`).toBeGreaterThan(0.85);
        }
      }
      first += mine;
    }
    expect(first).toBe(at.count);
    expect(free).toBeGreaterThan(1);
  });

  it.each(CITIES.map((c) => [c.id, c] as const))('%s: a crown wears the plaque of the street beside it, and loses it when that street is clean', (_id, c) => {
    const g = buildWallTeeth(c, kit)!;
    const at = g.getAttribute('position');
    const reachX = g.getAttribute('aToothId');
    const reachZ = g.getAttribute('color');
    const grid = new OralSurfaceGrid(c.worldWidth, c.worldDepth);
    grid.bakeFromCartridge(c);
    const cellAt = (x: number, z: number) => Math.floor((z / c.worldDepth) * grid.gridH) * grid.gridW + Math.floor((x / c.worldWidth) * grid.gridW);
    const reads = () => Array.from({ length: at.count }, (_, i) => grid.density[cellAt(at.getX(i) + reachX.getX(i), at.getZ(i) + reachZ.getY(i) - QUEST_CROWN_GREEN)]);
    // Under its own foot a crown would read clean cells: no brush reaches them, so they never were dirty.
    const under = Array.from({ length: at.count }, (_, i) => grid.density[cellAt(at.getX(i), at.getZ(i))]);
    expect(under.filter((d) => d > 0.1).length / at.count).toBeLessThan(0.1);
    // Beside its wall it reads a dirty street (but for the few corners buried where two walls meet).
    expect(reads().filter((d) => d > 0.3).length / at.count).toBeGreaterThan(0.99);
    // Brush the metre beside the walls and every crown is clean.
    const walls = [...c.wallBoxes, ...buildAlleyWalls(c)];
    for (let i = 0; i < grid.cellCount; i++) {
      const x = (((i % grid.gridW) + 0.5) / grid.gridW) * c.worldWidth;
      const z = ((Math.floor(i / grid.gridW) + 0.5) / grid.gridH) * c.worldDepth;
      if (walls.some((w) => x > w.minX - 1 && x < w.maxX + 1 && z > w.minZ - 1 && z < w.maxZ + 1)) grid.density[i] = 0;
    }
    expect(Math.max(...reads())).toBe(0);
    g.dispose();
  });

  it.each(CITIES.map((c) => [c.id, c] as const))('%s: the arch stands wholly outside the board', (_id, c) => {
    const r = boardRect(c);
    const pieces = archPieces(c);
    expect(pieces.filter((p) => p.model !== 'gum_ridge').length).toBe(5 * pieces.filter((p) => p.model === 'gum_ridge').length);
    for (const p of pieces.filter((q) => q.model !== 'gum_ridge')) {
      const across = Math.abs(Math.sin(p.turn)) > 0.5;
      const [halfX, halfZ] = across ? [p.size[2] / 2, p.size[0] / 2] : [p.size[0] / 2, p.size[2] / 2];
      const outside = p.x + halfX < r.minX || p.x - halfX > r.maxX || p.z + halfZ < r.minZ || p.z - halfZ > r.maxZ;
      expect(outside, `${p.model} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(true);
    }
    const arch = buildMouthArch(c, kit);
    expect(arch.mesh.instanceCount).toBe(pieces.length);
    arch.dispose();
  });

  it('runs from incisors at the front to molars at the back', () => {
    expect([0, 0.4, 0.6, 1].map(toothAt)).toEqual(['tooth_incisor', 'tooth_canine', 'tooth_premolar', 'tooth_molar']);
  });

  it('G3: a tooth is darker at its neck and between teeth, and its shade is multiplied after vTint.g > 0.5', () => {
    for (const name of TOOTH_MODELS) {
      for (const m of [kit.get(name)!.near, kit.get(name)!.far]) {
        const g = plainGeometry(m);
        const col = g.getAttribute('color');
        expect(col.count).toBe(m.vertexCount);
        const face: number[] = [];
        const neck: number[] = [];
        for (let i = 0; i < col.count; i++) {
          const v = col.getX(i);
          expect(v).toBeGreaterThanOrEqual(ARCH_SHADE_FLOOR - 0.001);
          expect(v).toBeCloseTo(col.getY(i), 6);
          expect(v).toBeCloseTo(col.getZ(i), 6);
          const h = m.positions[i * 3 + 1] / m.max[1];
          // The face that looks at the street.
          if (m.normals[i * 3 + 2] > 0.7) (h < 0.3 ? neck : h > 0.5 ? face : []).push(v);
        }
        const mean = (a: number[]) => a.reduce((t, v) => t + v, 0) / a.length;
        expect(mean(face) - mean(neck), name).toBeGreaterThan(0.08);
        expect(Math.max(...face), name).toBeGreaterThan(0.95);
        g.dispose();
      }
    }
    const arch = buildMouthArch(plaqueCityCartridge, kit);
    const mat = arch.mesh.material as unknown as { fragmentShader: string; vertexShader: string };
    expect(mat.vertexShader).toContain('attribute vec3 color;');
    expect(mat.vertexShader).toContain('vContact = color.r;');
    const branchAt = mat.fragmentShader.indexOf('if (vTint.g > 0.5)');
    const mulAt = mat.fragmentShader.indexOf('col *= vContact;');
    expect(branchAt).toBeGreaterThan(0);
    expect(mulAt).toBeGreaterThan(branchAt);
    arch.dispose();
  });

  it('a close copy fills the far copy\'s box, so it can take its place without a jump', () => {
    for (const [name, m] of kit) for (let k = 0; k < 3; k++) {
      expect(m.near.min[k], name).toBeCloseTo(m.far.min[k], 3);
      expect(m.near.max[k], name).toBeCloseTo(m.far.max[k], 3);
      expect(m.near.indexCount, name).toBeGreaterThan(m.far.indexCount * 1.5);
    }
  });

  it('every tooth is rooted: the gum stands above the foot of its neck all round', () => {
    const p = archPieces(plaqueCityCartridge).filter((q) => q.model !== 'gum_ridge');
    const gum = kit.get('gum_ridge')!.near;
    for (const q of p) {
      const m = kit.get(q.model as 'tooth_molar')!.near;
      const shownFoot = q.y + (m.min[1] / m.max[1]) * q.size[1];
      const halfDeep = q.size[2] / 2;
      // The gum's surface where the middle tooth's front and back meet it.
      let line = -Infinity;
      for (let i = 0; i < gum.vertexCount; i++) {
        const x = gum.positions[i * 3];
        const z = (gum.positions[i * 3 + 2] / 0.39) * ARCH.gumDeep;
        if (Math.abs(x) < 0.05 && Math.abs(Math.abs(z) - halfDeep * 0.8) < 0.5) line = Math.max(line, ARCH.foot + (gum.positions[i * 3 + 1] / 0.256) * ARCH.gumTall);
      }
      expect(line - shownFoot, q.model).toBeGreaterThan(0.3);
    }
  });

  it.each(CITIES.map((c) => [c.id, c] as const))('%s: the gum closes all four corners of the arch', (_id, c) => {
    const r = boardRect(c);
    const gum = kit.get('gum_ridge')!.near;
    const reach = gum.max[0];
    const boxes = archPieces(c).filter((p) => p.model === 'gum_ridge').map((p) => {
      const along = p.size[0] * reach;
      const across = Math.abs(Math.sin(p.turn)) > 0.5;
      return { minX: p.x - (across ? 2 : along), maxX: p.x + (across ? 2 : along), minZ: p.z - (across ? along : 2), maxZ: p.z + (across ? along : 2) };
    });
    for (const x of [r.minX - ARCH.out - 1.5, r.maxX + ARCH.out + 1.5]) {
      for (const z of [r.minZ - ARCH.out, r.maxZ + ARCH.out]) {
        expect(boxes.some((b) => x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ), `${x}, ${z}`).toBe(true);
      }
    }
  });

  it('gives only the teeth nearest the eye their close shape, looks twice a second and gives it back', () => {
    const arch = buildMouthArch(neonAcidClockCartridge, kit);
    const pieces = archPieces(neonAcidClockCartridge);
    const shapeOf = () => pieces.map((_, i) => arch.mesh.getGeometryIdAt(i));
    const far = shapeOf();
    const closeOnes = () => shapeOf().map((id, i) => (id !== far[i] ? i : -1)).filter((i) => i >= 0);
    expect(closeOnes()).toEqual([]);
    const tooth = pieces.findIndex((p) => p.model !== 'gum_ridge');
    const eye = { x: pieces[tooth].x, z: pieces[tooth].z + 6 };
    arch.update(eye, 10);
    const teeth = closeOnes().filter((i) => pieces[i].model !== 'gum_ridge');
    const dist = (i: number) => Math.hypot(pieces[i].x - eye.x, pieces[i].z - eye.z);
    expect(teeth).toContain(tooth);
    expect(teeth.length).toBeLessThanOrEqual(ARCH_CLOSE.most);
    const rest = pieces.map((_, i) => i).filter((i) => pieces[i].model !== 'gum_ridge' && !teeth.includes(i));
    expect(Math.max(...teeth.map(dist))).toBeLessThanOrEqual(Math.min(...rest.map(dist)));
    // The ridge those teeth stand in is close too.
    expect(closeOnes().some((i) => pieces[i].model === 'gum_ridge')).toBe(true);
    // Not looked at again at once, then given back from far off.
    const away = { x: eye.x, z: eye.z + 400 };
    arch.update(away, 10.1);
    expect(closeOnes().length).toBeGreaterThan(0);
    arch.update(away, 11);
    expect(closeOnes()).toEqual([]);
    arch.dispose();
  });

  it.each(CITIES.map((c) => [c.id, c] as const))('%s: teeth and gums are lit by the city’s own painted sky, on the dial it comes up on', (_id, c) => {
    const arch = buildMouthArch(c, kit);
    const u = (arch.mesh.material as unknown as THREE.ShaderMaterial).uniforms;
    expect((u.uPaintedHorizon.value as THREE.Color).getHex()).toBe(CITY_SKY_LIGHT[c.hostId].horizon);
    expect((u.uPaintedSky.value as THREE.Color).getHex()).toBe(CITY_SKY_LIGHT[c.hostId].up);
    expect(u.uQuestMirrorOn).toBe(skyMirrorUniforms.uQuestMirrorOn);
    // Before that sky has loaded, the plain one's colours.
    expect((u.uHorizon.value as THREE.Color).getHex()).toBe(c.palette.skyHorizonHex);
    arch.dispose();
  });

  it('no two neighbours share a tint, and every tint still draws as enamel', () => {
    for (let i = 0; i < 60; i++) {
      const [a, b] = [enamelTint(i), enamelTint(i + 1)];
      expect(a.g).toBeGreaterThan(0.6);
      expect(Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b)).toBeGreaterThan(0.02);
      expect(a.r).toBeGreaterThan(a.b);
    }
  });
});
