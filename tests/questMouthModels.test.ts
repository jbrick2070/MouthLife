import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildAlleyWalls } from '../src/engine/physics/CollisionSystem';
import { decodeRideKit } from '../src/quest/finale/rideKit';
import { ARCH_CONTACT, archPieces, boardRect, buildMouthArch, buildWallTeeth, checkMouthKit, plainGeometry, toothAt, wallTeeth } from '../src/quest/stage/mouthModels';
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

  it('G3: bakes arch contact darkening in color attribute and multiplies it after vTint.g > 0.5', () => {
    const m = kit.get('tooth_molar')!.far;
    const g = plainGeometry(m);
    const col = g.getAttribute('color');
    expect(col).toBeDefined();
    expect(col.count).toBe(m.vertexCount);
    let minAo = Infinity;
    let maxAo = -Infinity;
    for (let i = 0; i < col.count; i++) {
      const v = col.getX(i);
      minAo = Math.min(minAo, v);
      maxAo = Math.max(maxAo, v);
      expect(v).toBeCloseTo(col.getY(i), 6);
      expect(v).toBeCloseTo(col.getZ(i), 6);
    }
    expect(minAo).toBeGreaterThanOrEqual(ARCH_CONTACT.contactFloor * ARCH_CONTACT.betweenTeethFloor - 0.01);
    expect(minAo).toBeLessThan(0.8);
    expect(maxAo).toBeGreaterThan(0.95);
    g.dispose();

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
});
