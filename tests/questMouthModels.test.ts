import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildAlleyWalls } from '../src/engine/physics/CollisionSystem';
import { decodeRideKit } from '../src/quest/finale/rideKit';
import { archPieces, boardRect, buildMouthArch, buildWallTeeth, checkMouthKit, toothAt, wallTeeth } from '../src/quest/stage/mouthModels';
import { QUEST_CROWN_FLAG } from '../src/quest/stage/streetShader';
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
    for (let i = 0; i < colour.count; i += 37) expect(colour.getY(i)).toBe(QUEST_CROWN_FLAG);
    // One eye's share of the cab's triangle budget.
    expect(g.getIndex()!.count / 3).toBeLessThan(16_000);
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
});
