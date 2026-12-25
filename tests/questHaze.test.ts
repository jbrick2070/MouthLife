import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { skylinePropAnchors } from '../src/config/citySkylineGeometry';
import { CitySkylineBackdrop } from '../src/engine/render/CitySkylineBackdrop';
import { CAB_SKYLINE_PLACE, CabSkyline } from '../src/quest/stage/cabSkyline';
import { buildHorizonHaze, footColumns, HAZE, HAZE_FADE_FROM, HAZE_MAX_COLUMN_DEG, HAZE_ROW_DIAL, hazeStrips, type HazeStrip } from '../src/quest/stage/horizonHaze';
import { skyMirrorUniforms } from '../src/quest/stage/paintedSky';
import { CITY_SKY_LIGHT, horizonGlow, skyTimeFor } from '../src/quest/stage/skyLook';
import { FUTURE_CITY } from '../src/quest/testCity';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest graphics sprint G2.2: the horizon haze (src/quest/stage/horizonHaze.ts). Its one strip stands just
// in front of the blocks' real front faces, covers their feet, and is sized in degrees from the eye, so no
// column of the view crosses more than HAZE_MAX_COLUMN_DEG of haze even at the seats closest to the
// skyline. (The G2 fix took the district skies' edge strips out: the skies are now additive light,
// skyGlow.ts, tested in questSkyGlow.test.ts, and have no edge to soften.)

const TORONTO = PLAYABLE_CARTRIDGES.world_1;
const sky = new CabSkyline(TORONTO, new CitySkylineBackdrop(TORONTO));
const src = { footFaces: sky.footFaces, baseY: CAB_SKYLINE_PLACE.baseY };

/** The seats closest to Toronto's skyline the smoke measures (eye, cartridge units). */
const CLOSE_EYES = [
  { x: 31.97, y: 1.25, z: 5.5 },
  { x: 48.97, y: 3.18, z: 8.75 },
];
const START_EYE = { x: 7.47, y: 1.94, z: 16 };

const elevation = (eye: { x: number; y: number; z: number }, x: number, y: number, z: number) => (Math.atan2(y - eye.y, Math.hypot(x - eye.x, z - eye.z)) * 180) / Math.PI;

/** Every vertex of these meshes in world space. */
function* vertices(meshes: readonly THREE.Mesh[]): Generator<THREE.Vector3> {
  const v = new THREE.Vector3();
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    const pos = m.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) yield v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
  }
}

/** The haze one column (at x) crosses, degrees: the union of the elevation spans of every strip spanning x. */
function columnSpan(strips: HazeStrip[], eye: { x: number; y: number; z: number }, x: number): number {
  const spans: Array<[number, number]> = [];
  for (const s of strips) {
    const cols = s.columns;
    if (x < cols[0].x || x > cols[cols.length - 1].x) continue;
    const i = Math.max(1, cols.findIndex((c) => c.x >= x));
    const [a, b] = [cols[i - 1], cols[i]];
    const t = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
    const at = (r: number) => elevation(eye, x, a.y[r] + (b.y[r] - a.y[r]) * t, a.z + (b.z - a.z) * t);
    spans.push([at(0), at(2)]);
  }
  spans.sort((p, q) => p[0] - q[0]);
  let sum = 0;
  let end = -Infinity;
  for (const [lo, hi] of spans) {
    if (hi <= end) continue;
    sum += hi - Math.max(lo, end);
    end = hi;
  }
  return sum;
}

describe('horizon haze: where it stands', () => {
  it('takes each standing block’s real front face at its feet, not its row’s back plane', () => {
    expect(sky.footFaces.length).toBeGreaterThan(5);
    const anchors = skylinePropAnchors(TORONTO.worldWidth, TORONTO.worldDepth);
    const isProp = (v: THREE.Vector3) => anchors.some((a) => Math.abs(v.z - a.z) <= CAB_SKYLINE_PLACE.propDepth && Math.abs(v.x - a.x) <= 4);
    const feet: THREE.Vector3[] = [];
    for (const v of vertices(sky.blocks.map((b) => b.mesh))) if (!isProp(v) && v.y <= CAB_SKYLINE_PLACE.baseY + 0.3 + 1e-4) feet.push(v.clone());
    for (const f of sky.footFaces) {
      // A block's front stands at least its least depth in front of its row's back plane.
      const back = f.z > CAB_SKYLINE_PLACE.frontRowZ ? CAB_SKYLINE_PLACE.frontRowZ : CAB_SKYLINE_PLACE.backRowZ;
      expect(f.z - back, JSON.stringify(f)).toBeGreaterThanOrEqual(CAB_SKYLINE_PLACE.minDepth - 1e-6);
      expect(f.x1).toBeGreaterThan(f.x0);
      // And a foot vertex of the drawn blocks is at that depth, inside its x range.
      expect(feet.some((v) => Math.abs(v.z - f.z) < 1e-4 && v.x >= f.x0 - 1e-4 && v.x <= f.x1 + 1e-4), JSON.stringify(f)).toBe(true);
    }
    expect(Math.max(...sky.footFaces.map((f) => f.z))).toBeGreaterThan(CAB_SKYLINE_PLACE.frontRowZ + CAB_SKYLINE_PLACE.minDepth);
  });

  it('follows the faces: before the frontmost face at every x (never behind a block it should soften), slanting back on the deeper side of a step', () => {
    const cols = footColumns(sky.footFaces);
    const covers = (f: { x0: number; x1: number }, x: number) => f.x0 - 1e-6 <= x && f.x1 + 1e-6 >= x;
    const frontAt = (x: number) => Math.max(...sky.footFaces.filter((f) => covers(f, x)).map((f) => f.z));
    const zAt = (x: number) => {
      const i = Math.max(1, cols.findIndex((c) => c.x >= x));
      const t = (x - cols[i - 1].x) / (cols[i].x - cols[i - 1].x || 1);
      return cols[i - 1].z + (cols[i].z - cols[i - 1].z) * t;
    };
    for (let i = 1; i < cols.length; i++) expect(cols[i].x).toBeGreaterThan(cols[i - 1].x);
    for (let i = 1; i < cols.length; i++) expect(cols[i].x - cols[i - 1].x).toBeLessThanOrEqual(HAZE.columnStep + 1e-9);
    let checked = 0;
    for (const f of sky.footFaces) {
      for (let x = f.x0; x <= f.x1; x += 0.05) {
        expect(zAt(x), `x ${x.toFixed(2)}`).toBeGreaterThanOrEqual(f.z + HAZE.lift - 1e-6);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(500);
    // Each column stands just before a face that is the frontmost somewhere within the slant of it, or,
    // in a gap between faces, before the nearer of the faces either side of the gap.
    for (const c of cols) {
      const near = [c.x - HAZE.slant - 1e-6, c.x, c.x + HAZE.slant + 1e-6].map((x) => (sky.footFaces.some((f) => covers(f, x)) ? frontAt(x) : -Infinity));
      const left = Math.max(...sky.footFaces.filter((f) => f.x1 <= c.x + 1e-6).map((f) => f.x1));
      const right = Math.min(...sky.footFaces.filter((f) => f.x0 >= c.x - 1e-6).map((f) => f.x0));
      if (Number.isFinite(left) && Number.isFinite(right)) near.push(Math.max(frontAt(left), frontAt(right)));
      expect(near.some((z) => Math.abs(z + HAZE.lift - c.z) < 1e-9), JSON.stringify(c)).toBe(true);
    }
  });

  it('lays one foot band at the feet, on the foot columns', () => {
    const strips = hazeStrips(src, START_EYE);
    expect(strips.map((x) => x.kind)).toEqual(['foot']);
    const foot = strips[0];
    expect(foot.columns.map(({ x, z }) => ({ x, z }))).toEqual(footColumns(sky.footFaces));
    for (const c of foot.columns) {
      // Opaque from under the feet to just over them.
      expect(c.y[0]).toBeLessThan(CAB_SKYLINE_PLACE.baseY);
      expect(c.y[1]).toBeGreaterThan(CAB_SKYLINE_PLACE.baseY);
      expect(c.y[2]).toBeGreaterThan(c.y[1]);
    }
  });
});

describe('horizon haze: sized in degrees from the eye', () => {

  it('keeps the haze any column crosses within HAZE_MAX_COLUMN_DEG (at most 6) at the closest seats', () => {
    expect(HAZE_MAX_COLUMN_DEG).toBeLessThanOrEqual(6);
    for (const eye of [...CLOSE_EYES, START_EYE]) {
      const strips = hazeStrips(src, eye);
      const x0 = strips[0].columns[0].x;
      const x1 = strips[0].columns[strips[0].columns.length - 1].x;
      let worst = 0;
      for (let x = x0; x <= x1; x += 0.25) worst = Math.max(worst, columnSpan(strips, eye, x));
      // Between two columns the strip's heights are straight lines, so its angle there can differ a little from the columns' own.
      expect(worst, JSON.stringify(eye)).toBeLessThanOrEqual(Math.min(6, HAZE_MAX_COLUMN_DEG + 0.15));
      expect(worst).toBeGreaterThan(HAZE_MAX_COLUMN_DEG - 0.05);
    }
  });

  it('holds each row at its angle from the eye at every column: opaque from −0.25° to +1.65° around the feet, fading out to −2.45° and +3.25°', () => {
    for (const eye of CLOSE_EYES) {
      for (const s of hazeStrips(src, eye)) {
        for (const c of s.columns) {
          const el = (y: number) => elevation(eye, c.x, y, c.z);
          const feet = el(CAB_SKYLINE_PLACE.baseY);
          expect(feet - el(c.y[0])).toBeCloseTo(HAZE.footBelow + HAZE.footFade, 3);
          expect(el(c.y[1]) - feet).toBeCloseTo(HAZE.footHold, 3);
          expect(el(c.y[2]) - el(c.y[1])).toBeCloseTo(HAZE.footAbove, 3);
        }
      }
    }
  });

  it('gives a city whose drawing has no district skies its foot band too', () => {
    const c = PLAYABLE_CARTRIDGES.world_5;
    const own = new CabSkyline(c, new CitySkylineBackdrop(c));
    expect(own.lights.filter((l) => l.step === -1 && l.group === -1)).toHaveLength(0);
    expect(own.footFaces.length).toBeGreaterThan(0);
    const strips = hazeStrips({ footFaces: own.footFaces, baseY: CAB_SKYLINE_PLACE.baseY }, START_EYE);
    expect(strips.map((x) => x.kind)).toEqual(['foot']);
  });

  it('is empty for a city with no drawing', () => {
    const none = new CabSkyline(FUTURE_CITY, new CitySkylineBackdrop(FUTURE_CITY));
    expect(none.footFaces).toHaveLength(0);
    const haze = buildHorizonHaze(none, FUTURE_CITY.palette.skyHorizonHex);
    expect(haze.strips).toHaveLength(0);
    haze.update(START_EYE);
    expect(haze.strips).toHaveLength(0);
    expect(haze.mesh.geometry.getIndex()).toBeNull();
    haze.dispose();
  });
});

describe('horizon haze: the mesh', () => {
  it('fades its rows as laid out, faces the seat, and moves with the eye', () => {
    const haze = buildHorizonHaze(sky, TORONTO.palette.skyHorizonHex);
    expect(haze.mesh.visible).toBe(false);
    expect(haze.mesh.material.name).toBe('quest-horizon-haze');
    expect(haze.mesh.material.transparent).toBe(true);
    expect(haze.mesh.material.depthWrite).toBe(false);
    expect(haze.mesh.material.side).toBe(THREE.FrontSide);
    haze.update(CLOSE_EYES[0]);
    const g = haze.mesh.geometry;
    const pos = g.getAttribute('position');
    const dial = g.getAttribute('aDial');
    expect(g.getAttribute('aKind')).toBeUndefined();
    // Rows of three per column.
    let v = 0;
    for (const s of haze.strips) {
      for (const c of s.columns) {
        for (let r = 0; r < 3; r++) {
          expect(dial.getX(v + r)).toBeCloseTo(HAZE_ROW_DIAL[s.kind][r], 6);
          expect(pos.getY(v + r)).toBeCloseTo(c.y[r], 4);
        }
        v += 3;
      }
    }
    expect(v).toBe(pos.count);
    expect(Object.keys(HAZE_ROW_DIAL)).toEqual(['foot']);
    // Every triangle faces +z (the seat's side), so FrontSide draws it from the board.
    const index = g.getIndex()!;
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(pos, index.getX(i));
      b.fromBufferAttribute(pos, index.getX(i + 1));
      c.fromBufferAttribute(pos, index.getX(i + 2));
      expect(b.clone().sub(a).cross(c.clone().sub(a)).z, `triangle ${i / 3}`).toBeGreaterThan(0);
    }
    const before = pos.getY(0);
    haze.update(CLOSE_EYES[1]);
    expect(pos.getY(0)).not.toBeCloseTo(before, 3);
    haze.dispose();
  });

  it('ends in no line at either edge, and is opaque at the feet', () => {
    const haze = buildHorizonHaze(sky, TORONTO.palette.skyHorizonHex);
    haze.update(START_EYE);
    const shader = haze.mesh.material.fragmentShader;
    const [, a, b, from, to] = shader.match(/smoothstep\(([\d.]+), ([\d.]+), vDial\) \* \(1\.0 - smoothstep\(([\d.]+), ([\d.]+), vDial\)\)/)!.map(Number);
    const { smoothstep } = THREE.MathUtils;
    const alpha = (dial: number) => smoothstep(dial, a, b) * (1 - smoothstep(dial, from, to));
    const [bottom, line, top] = HAZE_ROW_DIAL.foot;
    expect([alpha(bottom), alpha(line), alpha(top)]).toEqual([0, 1, 0]);
    expect(from).toBeCloseTo(HAZE_FADE_FROM, 3);
    for (const c of haze.strips[0].columns) {
      const at = (y: number) => alpha(line + ((c.y[1] - y) / (c.y[1] - c.y[0])) * (bottom - line));
      expect(at(CAB_SKYLINE_PLACE.baseY)).toBe(1);
      // A tenth of a degree (two or three of the headset's pixels) never turns the band by a tenth.
      const step = ((c.y[1] - c.y[0]) * 0.1) / (HAZE.footFade + HAZE.footBelow + HAZE.footHold);
      for (let y = c.y[0]; y < c.y[1]; y += step) expect(Math.abs(at(y + step) - at(y))).toBeLessThan(0.1);
    }
    haze.dispose();
  });

  it('lays its strips out in place each frame: the same strip, column and height objects, the heights a fresh layout gives', () => {
    const haze = buildHorizonHaze(sky, TORONTO.palette.skyHorizonHex);
    const strips = haze.strips;
    const columns = strips.map((st) => st.columns);
    const cols = strips.flatMap((st) => st.columns);
    const ys = cols.map((c) => c.y);
    const pos = haze.mesh.geometry.getAttribute('position');
    for (const eye of [START_EYE, ...CLOSE_EYES]) {
      haze.update(eye);
      // The allocating form (a new layout every frame, as hazeStrips gives) fails each of these.
      expect(haze.strips).toBe(strips);
      strips.forEach((st, i) => expect(st.columns).toBe(columns[i]));
      haze.strips.flatMap((st) => st.columns).forEach((c, i) => {
        expect(c).toBe(cols[i]);
        expect(c.y).toBe(ys[i]);
      });
      const fresh = hazeStrips(src, eye).flatMap((st) => st.columns);
      expect(fresh).toHaveLength(cols.length);
      fresh.forEach((c, i) => {
        for (let r = 0; r < 3; r++) {
          expect(cols[i].y[r]).toBeCloseTo(c.y[r], 9);
          expect(pos.getY(i * 3 + r)).toBeCloseTo(c.y[r], 4);
        }
      });
    }
    haze.dispose();
  });

  it('glows in the city’s horizon colour, with no district uniforms left, and matches sky time of day (G3)', () => {
    const haze = buildHorizonHaze(sky, TORONTO.palette.skyHorizonHex);
    const u = haze.mesh.material.uniforms;
    expect((u.uGlow.value as THREE.Color).getHex()).toBe(new THREE.Color(horizonGlow(TORONTO.palette.skyHorizonHex)).getHex());
    expect(Object.keys(u)).toEqual(['uGlow', 'uPainted', 'uQuestMirrorOn']);
    // A city with no painted sky keeps its own glow whatever another city's sky is doing.
    expect((u.uPainted.value as THREE.Color).getHex()).toBe((u.uGlow.value as THREE.Color).getHex());
    haze.dispose();

    const t = skyTimeFor(TORONTO.hostId);
    const timed = buildHorizonHaze(sky, TORONTO.palette.skyHorizonHex, t);
    expect((timed.mesh.material.uniforms.uGlow.value as THREE.Color).getHex()).toBe(
      new THREE.Color(horizonGlow(TORONTO.palette.skyHorizonHex, t)).getHex(),
    );
    timed.dispose();
  });

  it('takes the painted sky’s own horizon as that sky comes up', () => {
    const light = CITY_SKY_LIGHT[TORONTO.hostId];
    const haze = buildHorizonHaze(sky, TORONTO.palette.skyHorizonHex, skyTimeFor(TORONTO.hostId), light);
    const u = haze.mesh.material.uniforms;
    expect((u.uPainted.value as THREE.Color).getHex()).toBe(light.horizon);
    expect((u.uGlow.value as THREE.Color).getHex()).not.toBe(light.horizon);
    // The very dial the sky fades in on, so the two can never part.
    expect(u.uQuestMirrorOn).toBe(skyMirrorUniforms.uQuestMirrorOn);
    haze.dispose();
  });

  it('disposes its geometry and material and leaves its parent', () => {
    const haze = buildHorizonHaze(sky, TORONTO.palette.skyHorizonHex);
    const parent = new THREE.Group();
    parent.add(haze.mesh);
    const gone: string[] = [];
    haze.mesh.geometry.addEventListener('dispose', () => gone.push('geometry'));
    haze.mesh.material.addEventListener('dispose', () => gone.push('material'));
    haze.dispose();
    expect(gone.sort()).toEqual(['geometry', 'material']);
    expect(parent.children).toHaveLength(0);
  });
});
