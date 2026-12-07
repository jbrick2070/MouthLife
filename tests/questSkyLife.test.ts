import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cityArtForHost } from '../src/config/citySkylines';
import { CitySkylineBackdrop } from '../src/engine/render/CitySkylineBackdrop';
import { BEACON_SLOTS, CabLamps, HALO_TAIL, LAMP_ORDER, type BeaconHalo } from '../src/quest/cockpit/cabLamps';
import { CAB_SKYLINE_PLACE, CabSkyline, tallestRoofs, type SkylineRoof } from '../src/quest/stage/cabSkyline';
import { BARE_ANCHORS, BEACON, BEAMS, beaconAnchors, beaconStrength, beamAxis, beamTilt, buildSearchlights } from '../src/quest/stage/skyLife';
import { FUTURE_CITY } from '../src/quest/testCity';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest graphics sprint G2.3: skyline life (src/quest/stage/skyLife.ts). Beacons on the tallest roofs
// (Toronto's tower first, on its authored side), blinking, steady under Reduce Motion, drawn in the cab's
// halo batch and kept on their roofs whatever the cab's frame; two searchlight beams behind the blocks,
// in front of the skies, thin from anywhere on the board, still under Reduce Motion. Fixed anchors for
// a city with no drawing.

const TORONTO = PLAYABLE_CARTRIDGES.world_1;
const torontoSky = new CabSkyline(TORONTO, new CitySkylineBackdrop(TORONTO));
const ART_CITIES = Object.values(PLAYABLE_CARTRIDGES).filter((c) => cityArtForHost(c.hostId));

/** Every vertex of these meshes in world space. */
function* vertices(meshes: readonly THREE.Mesh[]): Generator<THREE.Vector3> {
  const v = new THREE.Vector3();
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    const pos = m.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) yield v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
  }
}

describe('beacons: on the tallest roofs', () => {
  it('picks the tallest of each district, tallest first, ties in drawing order', () => {
    const roofs: SkylineRoof[] = [
      { x: 0, y: 5, z: -3, district: 0, order: 1 },
      { x: 1, y: 9, z: -3, district: 0, order: 2 },
      { x: 2, y: 7, z: -3, district: 0, order: 3 },
      { x: 3, y: 7, z: -3, district: 1, order: 4 },
      { x: 4, y: 7, z: -3, district: 1, order: 0 },
      { x: 5, y: 2, z: -3, district: 2, order: 5 },
    ];
    expect(tallestRoofs(roofs, 2).map((r) => r.x)).toEqual([1, 4, 2, 3, 5]);
    expect(tallestRoofs(roofs, 1).map((r) => r.x)).toEqual([1, 4, 5]);
    expect(tallestRoofs([], 2)).toEqual([]);
  });

  it('puts Toronto’s first beacon on its tower: the highest block point, north of the board, a little west of the middle', () => {
    let top = new THREE.Vector3(0, -Infinity, 0);
    for (const v of vertices(torontoSky.blocks.map((b) => b.mesh))) if (v.y > top.y) top = v.clone();
    const [first] = tallestRoofs(torontoSky.roofs, BEACON.perDistrict);
    expect(first.y).toBeCloseTo(top.y, 4);
    expect(Math.abs(first.x - top.x)).toBeLessThan(0.5);
    expect(first.z).toBeLessThan(0);
    // Its authored side: west of the board's middle (the drawing is only scaled about it), within 20° of north.
    const eye = { x: TORONTO.worldWidth / 2, z: TORONTO.worldDepth / 2 };
    const bearing = (Math.atan2(first.x - eye.x, eye.z - first.z) * 180) / Math.PI;
    expect(bearing).toBeLessThan(0);
    expect(bearing).toBeGreaterThan(-20);
    const anchors = beaconAnchors(torontoSky, TORONTO);
    expect(anchors[0].centre).toEqual({ x: first.x, y: first.y + BEACON.radius * BEACON.lift, z: first.z });
  });

  for (const c of ART_CITIES) {
    it(`${c.id}: each beacon stands just over a real roof, at most ${BEACON.perDistrict} a district, ${BEACON.max} in all`, () => {
      const sky = new CabSkyline(c, new CitySkylineBackdrop(c));
      const anchors = beaconAnchors(sky, c);
      expect(anchors.length).toBeGreaterThan(0);
      expect(anchors.length).toBeLessThanOrEqual(Math.min(BEACON.max, BEACON_SLOTS));
      const roofs = tallestRoofs(sky.roofs, BEACON.perDistrict);
      const perDistrict = new Map<number, number>();
      for (const r of roofs.slice(0, anchors.length)) perDistrict.set(r.district, (perDistrict.get(r.district) ?? 0) + 1);
      for (const n of perDistrict.values()) expect(n).toBeLessThanOrEqual(BEACON.perDistrict);
      // The roof under each: a block vertex at its height, and the block's depth spans it.
      const tops: THREE.Vector3[] = [];
      for (const v of vertices(sky.blocks.map((b) => b.mesh))) tops.push(v.clone());
      for (const a of anchors) {
        const roofY = a.centre.y - BEACON.radius * BEACON.lift;
        expect(tops.some((v) => Math.abs(v.y - roofY) < 1e-4), JSON.stringify(a)).toBe(true);
        expect(a.centre.z).toBeLessThan(0);
      }
      // Out of step: no two share a phase.
      expect(new Set(anchors.map((a) => a.phase.toFixed(6))).size).toBe(anchors.length);
    });
  }

  it('gives a city with no drawing fixed anchors low on the far horizon, the same every time', () => {
    const bare = new CabSkyline(FUTURE_CITY, new CitySkylineBackdrop(FUTURE_CITY));
    expect(bare.roofs).toHaveLength(0);
    const a = beaconAnchors(bare, FUTURE_CITY);
    expect(a.map((b) => b.centre)).toEqual(BARE_ANCHORS.map((p) => ({ x: p.xShare * FUTURE_CITY.worldWidth, y: p.y, z: p.z })));
    expect(beaconAnchors(bare, FUTURE_CITY)).toEqual(a);
  });
});

describe('beacons: the blink', () => {
  it('blinks between low and high, high at its phase and low half a period later; steady under Reduce Motion', () => {
    for (const phase of [0, 0.37, 0.74]) {
      const on = -phase * BEACON.period + 10 * BEACON.period;
      expect(beaconStrength(phase, on, false)).toBeCloseTo(BEACON.high, 9);
      expect(beaconStrength(phase, on + BEACON.period / 2, false)).toBeCloseTo(BEACON.low, 9);
      for (let t = 0; t < 10; t += 0.13) {
        const s = beaconStrength(phase, t, false);
        expect(s).toBeGreaterThanOrEqual(BEACON.low - 1e-9);
        expect(s).toBeLessThanOrEqual(BEACON.high + 1e-9);
        expect(beaconStrength(phase, t, true)).toBe(BEACON.steady);
      }
    }
    expect(BEACON.high - BEACON.low).toBeGreaterThan(0.8);
  });
});

describe('beacons: in the cab’s halo batch', () => {
  const beacon = (x: number, y: number, z: number, r: number, s: number): BeaconHalo => ({ centre: new THREE.Vector3(x, y, z), radius: r, color: new THREE.Color(BEACON.color).multiplyScalar(s) });

  it('adds the beacon slots after the six lamps, with their own falloff', () => {
    const lamps = new CabLamps();
    expect(lamps.halos.count).toBe(LAMP_ORDER.length + BEACON_SLOTS);
    const tail = lamps.halos.geometry.getAttribute('aTail') as THREE.InstancedBufferAttribute;
    expect(tail.count).toBe(LAMP_ORDER.length + BEACON_SLOTS);
    for (let k = 0; k < BEACON_SLOTS; k++) expect(tail.getX(LAMP_ORDER.length + k)).toBeCloseTo(HALO_TAIL.beacon, 6);
    lamps.dispose();
  });

  /** The beacons as the halo batch draws them: each lit slot's middle and radius brought into the world, and its strength. */
  const drawnBeacons = (lamps: CabLamps) => {
    lamps.group.updateWorldMatrix(true, false);
    const scale = lamps.group.matrixWorld.getMaxScaleOnAxis();
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const out: { centre: THREE.Vector3; radius: number; strength: number }[] = [];
    for (let k = 0; k < BEACON_SLOTS; k++) {
      lamps.halos.getMatrixAt(LAMP_ORDER.length + k, m);
      const radius = new THREE.Vector3().setFromMatrixScale(m).x;
      if (radius === 0) continue;
      lamps.halos.getColorAt(LAMP_ORDER.length + k, c);
      out.push({ centre: new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(lamps.group.matrixWorld), radius: radius * scale, strength: Math.max(c.r, c.g, c.b) });
    }
    return out;
  };

  it('keeps each beacon at its world place in whatever frame the cab is, capped in angle from the eye, the spare slots dark', () => {
    const lamps = new CabLamps();
    const rig = new THREE.Group();
    rig.position.set(12, 0.4, 20);
    rig.rotation.y = 0.7;
    rig.scale.setScalar(0.04);
    rig.add(lamps.group);
    rig.updateMatrixWorld(true);
    const eye = new THREE.Vector3(12, 1.6, 20);
    const list = [beacon(20, 18, -3, 0.3, 1), beacon(40, 10, -6, 0.3, 0.5), beacon(8, 4, -2, 50, 0.2)];
    lamps.setBeacons(list, 2, eye, BEACON.maxDeg);
    lamps.update(0, true);
    const st = drawnBeacons(lamps);
    expect(st).toHaveLength(2);
    for (const [k, b] of st.entries()) {
      expect(b.centre.distanceTo(list[k].centre)).toBeLessThan(1e-4);
      expect(b.radius).toBeCloseTo(0.3, 4);
      expect(b.strength).toBeCloseTo([1, 0.5][k], 6);
    }
    // The third is left out; then given, its huge radius is held to the cap.
    lamps.setBeacons(list, 3, eye, BEACON.maxDeg);
    lamps.update(0, true);
    const big = drawnBeacons(lamps)[2];
    const across = 2 * THREE.MathUtils.radToDeg(Math.atan(big.radius / big.centre.distanceTo(eye)));
    expect(across).toBeCloseTo(BEACON.maxDeg, 4);
    expect(BEACON.maxDeg).toBeLessThanOrEqual(4);
    // The cab moves: the beacons stay where they are in the world.
    rig.position.set(30, 0.4, 8);
    rig.rotation.y = -1.2;
    rig.updateMatrixWorld(true);
    lamps.setBeacons(list, 3, eye.set(30, 1.6, 8), BEACON.maxDeg);
    lamps.update(0, true);
    for (const [k, b] of drawnBeacons(lamps).entries()) expect(b.centre.distanceTo(list[k].centre)).toBeLessThan(1e-4);
    // Spare slots draw nothing.
    const m = new THREE.Matrix4();
    const s = new THREE.Vector3();
    for (let k = 3; k < BEACON_SLOTS; k++) {
      lamps.halos.getMatrixAt(LAMP_ORDER.length + k, m);
      expect(s.setFromMatrixScale(m).x).toBe(0);
    }
    lamps.dispose();
  });
});

describe('searchlights', () => {
  const W = TORONTO.worldWidth;
  const times = Array.from({ length: 60 }, (_v, i) => i * 1.7);

  it('stand behind every block and in front of the district skies, rising past the skyline, at every moment', () => {
    for (const spec of BEAMS) {
      for (const t of times) {
        const { foot, tip } = beamAxis(spec, W, t, false);
        expect(foot.z).toBeLessThan(CAB_SKYLINE_PLACE.backRowZ);
        expect(tip.z).toBeLessThan(foot.z);
        expect(tip.z).toBeGreaterThan(CAB_SKYLINE_PLACE.skyZ + 1);
        expect(tip.y).toBeGreaterThan(25);
        expect(foot.y).toBe(CAB_SKYLINE_PLACE.baseY);
      }
    }
  });

  it('are under 2° wide at the tip from anywhere on the board', () => {
    let worst = 0;
    for (const spec of BEAMS) {
      for (const t of times) {
        const { tip } = beamAxis(spec, W, t, false);
        for (let x = 0; x <= W; x += 4) {
          for (let z = 0; z <= TORONTO.worldDepth; z += 4) {
            const d = Math.hypot(tip.x - x, tip.y - 1, tip.z - z);
            worst = Math.max(worst, 2 * THREE.MathUtils.radToDeg(Math.atan(spec.width / 2 / d)));
          }
        }
      }
    }
    expect(worst).toBeLessThan(2);
  });

  it('sweep with motion and stand still at their resting tilt under Reduce Motion', () => {
    for (const spec of BEAMS) {
      const still = beamAxis(spec, W, 0, true);
      for (const t of times) expect(beamAxis(spec, W, t, true)).toEqual(still);
      expect(beamTilt(spec, 37, true)).toBe(beamTilt(spec, 0, true));
      const tilts = times.map((t) => beamTilt(spec, t, false));
      expect(Math.max(...tilts) - Math.min(...tilts)).toBeGreaterThan(spec.swing);
    }
    // The two rest apart (one leans each way).
    expect(Math.sign(beamTilt(BEAMS[0], 0, true))).not.toBe(Math.sign(beamTilt(BEAMS[1], 0, true)));
  });

  it('are one additive mesh, one pass, both sides, no depth write, hidden until the cab shows it; laid out as given', () => {
    const lights = buildSearchlights(W);
    const m = lights.mesh.material;
    expect(lights.mesh.visible).toBe(false);
    expect(m.name).toBe('quest-searchlights');
    expect(m.blending).toBe(THREE.AdditiveBlending);
    expect(m.depthWrite).toBe(false);
    expect(m.depthTest).toBe(true);
    expect(m.side).toBe(THREE.DoubleSide);
    expect(m.forceSinglePass).toBe(true);
    const pos = lights.mesh.geometry.getAttribute('position');
    expect(pos.count).toBe(6);
    lights.update(12, false);
    BEAMS.forEach((spec, b) => {
      const { foot, tip } = beamAxis(spec, W, 12, false);
      expect([pos.getX(b * 3), pos.getY(b * 3), pos.getZ(b * 3)]).toEqual([foot.x, foot.y, foot.z].map(Math.fround));
      expect([pos.getX(b * 3 + 1), pos.getY(b * 3 + 1), pos.getZ(b * 3 + 1)]).toEqual([tip.x, tip.y, tip.z].map(Math.fround));
    });
    const parent = new THREE.Group();
    parent.add(lights.mesh);
    lights.dispose();
    expect(parent.children).toHaveLength(0);
  });
});
