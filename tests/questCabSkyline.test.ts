import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { skylinePropAnchors } from '../src/config/citySkylineGeometry';
import { cityArtForHost } from '../src/config/citySkylines';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { CitySkylineBackdrop } from '../src/engine/render/CitySkylineBackdrop';
import type { WorldCartridge } from '../src/engine/types';
import { CAB_SKYLINE_DEPTH, CAB_SKYLINE_PLACE, CAB_SKYLINE_SCALE, CabSkyline, skylineTone } from '../src/quest/stage/cabSkyline';
import { FUTURE_CITY } from '../src/quest/testCity';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q3b: the cab's solid skyline (src/quest/stage/cabSkyline.ts). Two depth rows, standing
// 25-40 degrees high from the board's middle, landmarks on their authored side, and window lights
// that follow the backdrop's own district dials (the same materials).

const CITIES = Object.values(PLAYABLE_CARTRIDGES).filter((c) => cityArtForHost(c.hostId));

/** Every vertex of these meshes in world space. */
function* vertices(meshes: readonly THREE.Mesh[]): Generator<THREE.Vector3> {
  const v = new THREE.Vector3();
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    const pos = m.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) yield v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
  }
}

/**
 * The skyline's height seen from an eye: the top of the blocks in 2-degree bins over the 80 degrees
 * facing north, at its 80th percentile (degrees above level).
 */
function skylineHeightDeg(sky: CabSkyline, eye: THREE.Vector3, isProp: (v: THREE.Vector3) => boolean): number {
  const bins = new Map<number, number>();
  for (const v of vertices(sky.blocks.map((b) => b.mesh))) {
    if (isProp(v)) continue; // roadside props on the board
    const dz = eye.z - v.z;
    const dx = v.x - eye.x;
    const az = (Math.atan2(dx, dz) * 180) / Math.PI;
    if (Math.abs(az) > 40) continue;
    const el = (Math.atan2(v.y - eye.y, Math.hypot(dx, dz)) * 180) / Math.PI;
    const bin = Math.round(az / 2);
    bins.set(bin, Math.max(bins.get(bin) ?? -90, el));
  }
  const tops = [...bins.values()].sort((a, b) => a - b);
  return tops[Math.floor(tops.length * 0.8)];
}

/**
 * A roadside prop's vertex: props share the blocks' plain mesh but stand on the board at their anchors
 * (src/config/citySkylineGeometry.ts), a prop's depth deep and a few units wide. Everything else in the
 * block meshes is skyline and must stand north of the board's edge (z <= 0), so a block that crosses
 * the edge is caught, not skipped.
 */
function propVertexTest(c: WorldCartridge): (v: THREE.Vector3) => boolean {
  const anchors = skylinePropAnchors(c.worldWidth, c.worldDepth);
  return (v) => anchors.some((a) => Math.abs(v.z - a.z) <= CAB_SKYLINE_PLACE.propDepth && Math.abs(v.x - a.x) <= 4);
}

const middleEye = (c: WorldCartridge) => new THREE.Vector3(c.worldWidth / 2, sampleTerrainHeight(c, c.worldWidth / 2, c.worldDepth / 2) + 1, c.worldDepth / 2);

describe('cab skyline', () => {
  for (const c of CITIES) {
    describe(c.id, () => {
      const backdrop = new CitySkylineBackdrop(c);
      const sky = new CabSkyline(c, backdrop);

      const isProp = propVertexTest(c);

      it('stands its blocks in two depth rows north of the board', () => {
        const P = CAB_SKYLINE_PLACE;
        let front = 0;
        let back = 0;
        let props = 0;
        for (const v of vertices(sky.blocks.map((b) => b.mesh))) {
          if (isProp(v)) {
            props++;
            continue;
          }
          // Not a prop: north of the board's edge, every vertex of it.
          expect(v.z, `a skyline block vertex at x ${v.x.toFixed(2)} crosses the board's north edge`).toBeLessThanOrEqual(0);
          const inBack = v.z >= P.backRowZ - 1e-6 && v.z < P.frontRowZ;
          const inFront = v.z >= P.frontRowZ - 1e-6 && v.z < 0;
          expect(inBack || inFront, `z ${v.z}`).toBe(true);
          if (inBack) back++;
          else front++;
        }
        expect(back).toBeGreaterThan(50);
        expect(front).toBeGreaterThan(50);
        // The props were found (every city with a drawing has them), so the test above is not vacuous.
        if (cityArtForHost(c.hostId)!.prop.some((p) => !p.light)) expect(props).toBeGreaterThan(0);
      });

      it('stands 25-40 degrees high from the middle of the board', () => {
        const deg = skylineHeightDeg(sky, middleEye(c), isProp);
        expect(deg).toBeGreaterThanOrEqual(25);
        expect(deg).toBeLessThanOrEqual(40);
      });

      it('keeps its landmark (the tallest block) on its authored side, three times as far out', () => {
        let flatTop = new THREE.Vector3(0, -Infinity, 0);
        backdrop.group.updateMatrixWorld(true);
        const flatMeshes: THREE.Mesh[] = [];
        backdrop.group.traverse((o) => {
          if ((o as THREE.Mesh).isMesh) flatMeshes.push(o as THREE.Mesh);
        });
        // The flat backdrop's buildings mesh is its first child; its highest point is the landmark's top.
        for (const v of vertices([flatMeshes[0]])) if (v.y > flatTop.y && v.z < 3) flatTop = v.clone();
        let cabTop = new THREE.Vector3(0, -Infinity, 0);
        for (const v of vertices(sky.blocks.filter((b) => b.district === -1).map((b) => b.mesh))) if (v.y > cabTop.y && v.z < 0) cabTop = v.clone();
        const mid = c.worldWidth / 2;
        expect(Math.sign(cabTop.x - mid)).toBe(Math.sign(flatTop.x - mid));
        expect(cabTop.x - mid).toBeCloseTo((flatTop.x - mid) * CAB_SKYLINE_SCALE, 3);
        // North of the board: straight ahead of a cab facing −z.
        expect(cabTop.z).toBeLessThan(0);
      });

      it('draws its lights with the backdrop’s own district materials, so they follow its dials', () => {
        const flatMaterials = new Set<THREE.Material>();
        backdrop.group.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) flatMaterials.add(m.material as THREE.Material);
        });
        expect(sky.lights.length).toBeGreaterThan(0);
        for (const l of sky.lights) expect(flatMaterials.has(l.mesh.material as THREE.Material)).toBe(true);
        for (const b of sky.blocks) expect(flatMaterials.has(b.mesh.material as THREE.Material)).toBe(true);
        // Zone 1 cleaned and sealed, the rest still dirty: zone 1's lights come up, the others stay low.
        const progress = { sealedDistricts: [true, false, false, false], grid: { getDistrictCleanRatio: (d: number) => (d === 0 ? 1 : 0) } };
        for (let i = 0; i < 120; i++) backdrop.update(1 / 30, i / 30, progress, true);
        const level = (d: number) => {
          const ls = sky.lights.filter((l) => l.district === d && l.step >= 0);
          return ls.length ? Math.min(...ls.map((l) => (l.mesh.material as THREE.MeshBasicMaterial).color.r)) : null;
        };
        const z1 = level(0);
        expect(z1).not.toBeNull();
        expect(z1!).toBeGreaterThan(0.8);
        // Every other zone with stepped lights stays low (Pulp Rescue has one zone only).
        const others = c.districts.map((_d, i) => i).filter((i) => i > 0 && level(i) !== null);
        for (const d of others) expect(level(d)!).toBeLessThan(0.3);
        if (c.districts.length > 1) expect(others.length).toBeGreaterThan(0);
      });
    });
  }

  it('lets Toronto’s tower find north: its top is north of the board, a little west of the middle', () => {
    const c = PLAYABLE_CARTRIDGES.world_1;
    const sky = new CabSkyline(c, new CitySkylineBackdrop(c));
    let top = new THREE.Vector3(0, -Infinity, 0);
    for (const v of vertices(sky.blocks.map((b) => b.mesh))) if (v.y > top.y) top = v.clone();
    const eye = middleEye(c);
    const bearing = (Math.atan2(top.x - eye.x, eye.z - top.z) * 180) / Math.PI;
    expect(Math.abs(bearing)).toBeLessThan(20);
    expect(top.z).toBeLessThan(0);
  });

  it('is empty for a city with no drawing, and a backdrop that does not match is refused', () => {
    expect(new CabSkyline(FUTURE_CITY, new CitySkylineBackdrop(FUTURE_CITY)).group.children).toHaveLength(0);
    const c = PLAYABLE_CARTRIDGES.world_1;
    const backdrop = new CitySkylineBackdrop(c);
    (backdrop.group.children[0] as THREE.Mesh).geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    expect(() => new CabSkyline(c, backdrop)).toThrow(/Cab skyline/);
  });
});

// Two painted surfaces at (almost) one depth flicker through each other as the head moves, and differently
// in each eye. The skyline is many flat layers of paint, so every pair that covers the same spot must stand
// apart: far enough for a 24-bit depth buffer with a 5 cm near plane, out to the skyline's far ends.
describe('cab skyline layers never share a depth', () => {
  interface Face {
    corners: [number, number][];
    z: number;
    mesh: string;
    color: [number, number, number];
  }
  const area = (p: [number, number][]) => p.reduce((sum, a, i) => sum + (a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1]) / 2, 0);
  /** The covered area two triangles share (the first cut by each side of the second). */
  const shared = (a: Face, b: Face): number => {
    let poly = a.corners;
    for (let k = 0; k < 3 && poly.length > 2; k++) {
      const [ax, ay] = b.corners[k];
      const [bx, by] = b.corners[(k + 1) % 3];
      const side = (p: [number, number]) => (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax);
      poly = poly.flatMap((p, i) => {
        const q = poly[(i + 1) % poly.length];
        const [sp, sq] = [side(p), side(q)];
        const kept: [number, number][] = sp >= 0 ? [p] : [];
        if (sp >= 0 !== sq >= 0) kept.push([p[0] + ((q[0] - p[0]) * sp) / (sp - sq), p[1] + ((q[1] - p[1]) * sp) / (sp - sq)]);
        return kept;
      });
    }
    return poly.length > 2 ? area(poly) : 0;
  };
  /** Every triangle facing the board, with its depth and colour. */
  const facesOf = (sky: CabSkyline): Face[] => {
    const faces: Face[] = [];
    for (const { mesh } of [...sky.blocks, ...sky.lights.filter((l) => l.step >= 0 || l.group >= 0)]) {
      mesh.updateWorldMatrix(true, false);
      const pos = mesh.geometry.getAttribute('position');
      const col = mesh.geometry.getAttribute('color');
      for (let i = 0; i < pos.count; i += 3) {
        const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, i + k).applyMatrix4(mesh.matrixWorld));
        if (Math.max(...v.map((p) => p.z)) - Math.min(...v.map((p) => p.z)) > 1e-5) continue;
        const corners = v.map((p): [number, number] => [p.x, p.y]);
        if (area(corners) < 0) corners.reverse();
        if (area(corners) > 1e-4) faces.push({ corners, z: v[0].z, mesh: mesh.name, color: [col.getX(i), col.getY(i), col.getZ(i)] });
      }
    }
    return faces;
  };
  for (const c of CITIES) {
    it(c.id, () => {
      const faces = facesOf(new CabSkyline(c, new CitySkylineBackdrop(c)));
      expect(faces.length).toBeGreaterThan(100);
      const tooClose: string[] = [];
      for (let i = 0; i < faces.length; i++) {
        for (let j = i + 1; j < faces.length; j++) {
          const [a, b] = [faces[i], faces[j]];
          // The skyline stands 10 to 150 units off; the street's props are within the board.
          const need = a.z > 0 ? 0.0049 : 0.0149;
          if (Math.abs(a.z - b.z) >= need) continue;
          if (a.mesh === b.mesh && a.color.every((v, k) => Math.abs(v - b.color[k]) < 0.004)) continue;
          if (shared(a, b) > 1e-3) tooClose.push(`${a.mesh} at ${a.z.toFixed(4)} and ${b.mesh} at ${b.z.toFixed(4)}`);
        }
      }
      expect(tooClose).toEqual([]);
    });
  }
});

describe('G3 cab skyline depth', () => {
  it('shades each block from its foot to its top, and lerps the back row toward the horizon', () => {
    const horizon = new THREE.Color(0.2, 0.4, 0.9);
    const c = () => new THREE.Color(0.5, 0.5, 0.5);
    expect(skylineTone(c(), 0, false, horizon).r).toBeCloseTo(0.5 * CAB_SKYLINE_DEPTH.foot, 6);
    expect(skylineTone(c(), 1, false, horizon).r).toBeCloseTo(0.5 * CAB_SKYLINE_DEPTH.top, 6);
    expect(skylineTone(c(), 2, false, horizon).r).toBeCloseTo(0.5 * CAB_SKYLINE_DEPTH.top, 6);
    const back = skylineTone(c(), 1, true, horizon);
    const front = skylineTone(c(), 1, false, horizon);
    expect(back.b - front.b).toBeCloseTo((horizon.b - front.b) * CAB_SKYLINE_DEPTH.backMix, 6);
    expect(CAB_SKYLINE_DEPTH.backMix).toBeCloseTo(0.22, 6);
  });

  it('bakes the gradient into the blocks: in Toronto, each block mesh is darker at its feet than at its tops', () => {
    const c = PLAYABLE_CARTRIDGES.world_1;
    const sky = new CabSkyline(c, new CitySkylineBackdrop(c));
    let checked = 0;
    for (const { mesh } of sky.blocks) {
      const col = mesh.geometry.getAttribute('color');
      const pos = mesh.geometry.getAttribute('position');
      if (!col || pos.count < 8) continue;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        lo = Math.min(lo, pos.getY(i));
        hi = Math.max(hi, pos.getY(i));
      }
      const band = (from: number, to: number) => {
        let t = 0;
        let n = 0;
        for (let i = 0; i < pos.count; i++) {
          const f = (pos.getY(i) - lo) / Math.max(1e-6, hi - lo);
          if (f < from || f > to) continue;
          t += col.getX(i) + col.getY(i) + col.getZ(i);
          n++;
        }
        return n ? t / n : NaN;
      };
      const foot = band(0, 0.1);
      const top = band(0.9, 1);
      if (Number.isNaN(foot) || Number.isNaN(top)) continue;
      expect(top).toBeGreaterThan(foot);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });
});
