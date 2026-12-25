import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CabShell, DASH_SHELF } from '../src/quest/cockpit/CabShell';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { LIVERY_PX, LIVERY_UV, liveryPixels } from '../src/quest/cockpit/cabLivery';
import { GAUGES } from '../src/quest/panel/DashPanel';
import { BRUSH_BASE_ARC_RAD, BRUSH_BASS_ARC_RAD } from '../src/config/gameConfig';
import { bezelRims, BINNACLE, binnacleStruts, buildBinnacle, buildCabBody, buildFrame, buildShelf, buildTub, frameLinks, GAUGE_CARD, GOAL_CARD, joinPieces, onCard, partAt, pillarAt, partTriangles, SHELF_ROUND, shelfTopAt, SWEEP_FAN_REACH, type PiecesByKind } from '../src/quest/cockpit/cabParts';

// Graphics sprint G1.3: the cab's static shell merged into one mesh per paint, still naming each part
// by triangle; the dash binnacle round the cards, kept out of the bristles' sight line; the livery atlas.

const D = DASH_SHELF;
const allPieces = (): PiecesByKind => joinPieces(buildShelf(D), buildTub(), buildFrame(D), buildBinnacle(D));
const deg = THREE.MathUtils.radToDeg;

describe('the merged shell (G1.3)', () => {
  it('is one mesh per paint, drawn first and never culled, with vertex colours and the livery, so all three share a shader', () => {
    const paint = new CabPaint();
    const body = buildCabBody(allPieces(), paint, -10);
    expect(body.group.children.length).toBe(3);
    for (const kind of ['gloss', 'satin', 'rubber'] as const) {
      const mesh = body.meshes[kind];
      const m = mesh.material as THREE.MeshMatcapMaterial;
      expect(mesh.renderOrder).toBe(-10);
      expect(mesh.frustumCulled).toBe(false);
      expect(paint.owns(m)).toBe(true);
      expect(m.vertexColors).toBe(true);
      expect(m.transparent).toBe(false);
      // Compared as a yes or no: on a failure vitest would print both pictures.
      expect(m.map === body.livery).toBe(true);
      for (const a of ['position', 'normal', 'uv', 'color']) expect(mesh.geometry.getAttribute(a)).toBeTruthy();
      expect(mesh.geometry.groups.length).toBe(0);
    }
    body.dispose();
    paint.dispose();
  });

  it('names every triangle of the merged geometry after the part it came from', () => {
    const pieces = allPieces();
    const expected: Record<string, string[]> = {};
    for (const kind of ['gloss', 'satin', 'rubber'] as const) {
      expected[kind] = [];
      for (const p of pieces[kind]) {
        const tris = (p.geometry.index ? p.geometry.index.count : p.geometry.getAttribute('position').count) / 3;
        for (let t = 0; t < tris; t++) expected[kind].push(p.name);
      }
    }
    const paint = new CabPaint();
    const body = buildCabBody(pieces, paint, -10);
    for (const kind of ['gloss', 'satin', 'rubber'] as const) {
      const r = body.ranges[kind];
      expect(r.triangles).toBe(body.meshes[kind].geometry.index!.count / 3);
      expect(r.triangles).toBe(expected[kind].length);
      for (let t = 0; t < r.triangles; t++) expect(partAt(r, t)).toBe(expected[kind][t]);
      expect(partAt(r, -1)).toBeNull();
      expect(partAt(r, r.triangles)).toBeNull();
      expect(body.partOf(body.meshes[kind], 0)).toBe(expected[kind][0]);
    }
    expect(body.partOf(new THREE.Mesh(), 0)).toBeNull();
    const bezel = partTriangles(body.ranges.satin, ['cab-bezel']);
    expect(bezel.length).toBe(2);
    for (const [a, b] of bezel) for (let t = a; t < b; t++) expect(partAt(body.ranges.satin, t)).toBe('cab-bezel');
    body.dispose();
    paint.dispose();
  });

  it('a ray from the seat that meets the merged shell names the part', () => {
    const shell = new CabShell();
    shell.group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    const name = (to: THREE.Vector3) => {
      ray.set(new THREE.Vector3(), to.clone().normalize());
      const hit = ray.intersectObject(shell.body.group, true)[0];
      return hit ? shell.body.partOf(hit.object, hit.faceIndex!) : null;
    };
    // The bezel's bottom bar under the goal card, the shelf's top behind its front edge, a sill's top.
    const { inner, outer } = bezelRims(GOAL_CARD);
    expect(name(inner[0].clone().add(outer[0]).multiplyScalar(0.5).add(inner[1].clone().add(outer[1]).multiplyScalar(0.5)).multiplyScalar(0.5))).toBe('cab-bezel');
    expect(name(new THREE.Vector3(0.3, D.topY, D.frontZ + 0.12))).toBe('cab-dash');
    expect(name(new THREE.Vector3(-0.62, -0.5, 0.2))).toBe('cab-sill-trim');
    shell.dispose();
  });

  it('keeps the binnacle out of the bristles\' sight line: in the brush\'s column, nothing below the goal card\'s bottom', () => {
    // The far row of bristle tips is about 27.7° below the eye, within about 14° each side; the goal
    // card faces the eye, its bottom edge about 24.6° down. Every point of the binnacle's surface (sampled
    // across each triangle) within 16° each side stays above 26.5°.
    const b = buildBinnacle(D);
    let worst = 0;
    let checked = 0;
    const a = new THREE.Vector3();
    const bb = new THREE.Vector3();
    const c = new THREE.Vector3();
    const p = new THREE.Vector3();
    const N = 12;
    for (const kind of ['gloss', 'satin', 'rubber'] as const) {
      for (const piece of b[kind]) {
        const g = piece.geometry;
        const pos = g.getAttribute('position');
        const idx = g.index;
        const tris = (idx ? idx.count : pos.count) / 3;
        for (let t = 0; t < tris; t++) {
          const vi = (k: number) => (idx ? idx.getX(t * 3 + k) : t * 3 + k);
          a.fromBufferAttribute(pos, vi(0));
          bb.fromBufferAttribute(pos, vi(1));
          c.fromBufferAttribute(pos, vi(2));
          for (let i = 0; i <= N; i++) {
            for (let j = 0; j <= N - i; j++) {
              p.copy(a).multiplyScalar(1 - (i + j) / N).addScaledVector(bb, i / N).addScaledVector(c, j / N);
              const az = deg(Math.atan2(p.x, -p.z));
              if (Math.abs(az) >= 16) continue;
              checked++;
              worst = Math.max(worst, deg(Math.atan2(-p.y, Math.hypot(p.x, p.z))));
            }
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(500);
    expect(worst).toBeGreaterThan(24.7);
    expect(worst).toBeLessThan(26.5);
  });

  it('holds both cards with nothing across the view: the arm keeps to the right of the brush\'s column and under the horizon', () => {
    // The two rods from the pillars used to cross the city in every forward view (graphics pass 2). The
    // city stands on the horizon; its street starts about 9° below it. Whatever holds the cards stays
    // under 15° down, and out beyond the gauges' centre (31.5° to the right), ending on the right pillar.
    const built = buildBinnacle(D);
    const arm = [...built.rubber, ...built.satin].filter((p) => p.name === 'cab-binnacle-strut');
    expect(arm.length).toBeGreaterThanOrEqual(3);
    let points = 0;
    for (const piece of arm) {
      const pos = piece.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, i);
        expect(deg(Math.atan2(v.x, -v.z))).toBeGreaterThan(GAUGES.azimuthDeg);
        expect(deg(Math.atan2(-v.y, Math.hypot(v.x, v.z)))).toBeGreaterThan(15);
        points++;
      }
    }
    expect(points).toBeGreaterThan(50);
    const struts = binnacleStruts(D);
    expect(struts.length).toBe(1);
    const onPillar = struts[0].to;
    expect(onPillar.distanceTo(pillarAt(D, 1, onPillar.y))).toBeLessThan(1e-6);
  });

  it('disposes its geometry, the livery and the source pieces exactly once', () => {
    const pieces = allPieces();
    const counts = new Map<object, number>();
    const watch = (r: THREE.EventDispatcher<{ dispose: object }>) => {
      if (counts.has(r)) return;
      counts.set(r, 0);
      r.addEventListener('dispose', () => counts.set(r, counts.get(r)! + 1));
    };
    for (const k of ['gloss', 'satin', 'rubber'] as const) for (const p of pieces[k]) watch(p.geometry);
    const paint = new CabPaint();
    const body = buildCabBody(pieces, paint, -10);
    const sources = counts.size;
    for (const n of counts.values()) expect(n).toBe(1);
    for (const m of Object.values(body.meshes)) watch(m.geometry);
    watch(body.livery);
    body.dispose();
    body.dispose();
    expect(counts.size).toBe(sources + 4);
    for (const n of counts.values()) expect(n).toBe(1);
    paint.dispose();
  });

  it('the shell owns its body: the CabShell disposes the merged geometry and livery once', () => {
    const shell = new CabShell();
    const counts = new Map<object, number>();
    for (const r of [...Object.values(shell.body.meshes).map((m) => m.geometry), shell.body.livery] as THREE.EventDispatcher<{ dispose: object }>[]) {
      counts.set(r, 0);
      r.addEventListener('dispose', () => counts.set(r, counts.get(r)! + 1));
    }
    shell.dispose();
    for (const n of counts.values()) expect(n).toBe(1);
  });
});

describe('the shelf\'s rounded front edge (G1 fix)', () => {
  const shelf = buildShelf(D);
  const R = SHELF_ROUND;
  const boxOf = (g: THREE.BufferGeometry) => {
    g.computeBoundingBox();
    return g.boundingBox!;
  };
  // The slab is the box with the livery; the round is the other gloss piece.
  const slab = shelf.gloss.find((p) => p.livery === 'shelf')!;
  const round = shelf.gloss.find((p) => p.name === 'cab-dash' && p !== slab)!;
  const trim = shelf.satin.find((p) => p.name === 'cab-dash-trim')!;
  const grip = shelf.rubber.find((p) => p.name === 'cab-grip')!;

  it('is the front half of the cylinder: its top is the shelf top and its front is the shelf front', () => {
    const b = boxOf(round.geometry);
    expect(Math.abs(b.max.y - D.topY)).toBeLessThan(0.001);
    expect(Math.abs(b.min.z - D.frontZ)).toBeLessThan(0.001);
    // It spans the slab's height and reaches back exactly to the slab's front face.
    const s = boxOf(slab.geometry);
    expect(Math.abs(b.min.y - s.min.y)).toBeLessThan(0.001);
    expect(Math.abs(b.max.z - s.min.z)).toBeLessThan(0.001);
    expect(Math.abs(s.max.y - D.topY)).toBeLessThan(0.001);
    // Its middle height is at the shelf front, and its points at the shelf top are at the slab's front face.
    const pos = round.geometry.getAttribute('position');
    const v = new THREE.Vector3();
    let midFront = Infinity;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (Math.abs(v.y - (D.topY - R)) < 1e-6) midFront = Math.min(midFront, v.z);
      if (Math.abs(v.y - D.topY) < 1e-6) expect(Math.abs(v.z - (D.frontZ + R))).toBeLessThan(0.001);
    }
    expect(Math.abs(midFront - D.frontZ)).toBeLessThan(0.001);
  });

  it('carries the trim on its crest and the grip tape on the slab, nothing in front of the shelf', () => {
    const t = boxOf(trim.geometry);
    const surfaceY = (z: number) => D.topY - R + Math.sqrt(Math.max(0, R * R - (z - (D.frontZ + R)) ** 2));
    // The trim's underside is at or below the round's surface across its depth: it rests on the edge.
    for (const z of [t.min.z, (t.min.z + t.max.z) / 2, Math.min(t.max.z, D.frontZ + R)]) expect(t.min.y).toBeLessThanOrEqual(surfaceY(z) + 1e-6);
    expect(t.min.z).toBeGreaterThanOrEqual(D.frontZ - 1e-6);
    // The tape lies on the slab's top, which falls a little toward the seat (SHELF_FALL): each point of
    // its underside is on that slope.
    const g = boxOf(grip.geometry);
    const tape = grip.geometry.getAttribute('position');
    let under = 0;
    for (let i = 0; i < tape.count; i++) {
      const lift = tape.getY(i) - shelfTopAt(D, tape.getZ(i));
      expect(lift).toBeGreaterThan(-0.0002);
      expect(lift).toBeLessThan(0.0035);
      if (lift < 0.0002) under++;
    }
    expect(under).toBeGreaterThanOrEqual(4);
    expect(g.min.z).toBeGreaterThanOrEqual(D.frontZ + R - 1e-6);
    expect(g.min.z).toBeGreaterThanOrEqual(t.max.z - 1e-6);
  });
});

describe('the livery atlas (G1.3)', () => {
  const px = liveryPixels();
  const at = (u: number, v: number) => px[(Math.floor(v * LIVERY_PX) * LIVERY_PX + Math.floor(u * LIVERY_PX)) * 4];

  it('leaves every face but the shelf and sill tops as they were (a white corner)', () => {
    expect(at(LIVERY_UV.neutral.u, LIVERY_UV.neutral.v)).toBe(255);
    for (let k = 3; k < px.length; k += 4) expect(px[k]).toBe(255);
  });

  it('darkens the shelf top with seams and speckle, and keeps the warning band and the worn paint at full strength', () => {
    const s = LIVERY_UV.shelf;
    const counts = { seam: 0, mark: 0, ground: 0 };
    for (let y = Math.round(s.v0 * LIVERY_PX); y < Math.round(s.v1 * LIVERY_PX); y++) {
      for (let x = 0; x < LIVERY_PX; x++) {
        const l = px[(y * LIVERY_PX + x) * 4];
        if (l === 255) counts.mark++;
        else if (l < 140) counts.seam++;
        else counts.ground++;
      }
    }
    expect(counts.seam).toBeGreaterThan(500);
    expect(counts.mark).toBeGreaterThan(5000);
    expect(counts.ground).toBeGreaterThan(counts.mark);
  });

  it('maps the shelf box\'s top face into the shelf region and every other vertex to the white corner', () => {
    const paint = new CabPaint();
    const body = buildCabBody(allPieces(), paint, -10);
    const uv = body.meshes.gloss.geometry.getAttribute('uv');
    const within = (u: number, v: number, r: { u0: number; v0: number; u1: number; v1: number }) => u >= r.u0 - 1e-6 && u <= r.u1 + 1e-6 && v >= r.v0 - 1e-6 && v <= r.v1 + 1e-6;
    let shelf = 0;
    let sill = 0;
    let neutral = 0;
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      if (u === LIVERY_UV.neutral.u && v === LIVERY_UV.neutral.v) neutral++;
      else if (v > LIVERY_UV.shelf.v0 + 1e-6 || u > LIVERY_UV.sill.u1 + 1e-6) shelf++;
      else if (within(u, v, LIVERY_UV.sill) || within(u, v, LIVERY_UV.shelf)) sill++;
    }
    // One shelf top and two sill tops, four vertices each; nothing else reads the atlas.
    expect(neutral).toBe(uv.count - 12);
    expect(shelf + sill).toBe(12);
    expect(shelf).toBeGreaterThanOrEqual(2);
    body.dispose();
    paint.dispose();
  });
});

// G1 fix 2: the arm against the bristles' sweep fan, in three frames recorded the way the smoke's strut round
// does (Quest 3 eyes, 960 x 600 px each), once more for the cards that face the eye: the seat, a lean right (the
// eye in which the arm comes nearest to the fan) and a lean left. The brush stands on the street, so the fan is
// the same at every moment of HYDRA-1's bob. `clip` takes a cab-frame point to that eye's clip space
// (column-major); `fan` is the outline of the fan's points that eye sees (base brush at the scrub's peak), and
// `cards` the two dash cards' outlines, which draw over everything.
type Px = readonly [number, number];
const STRUT_FRAMES: { pose: string; phase: string; eye: string; clip: number[]; fan: Px[]; cards: Px[][] }[] = [
  { pose: 'the seat', phase: 'at rest', eye: 'R', clip: [0.625, 0, 0, 0, 0, 0.968912, -0.247481, -0.247404, 0, -0.247404, -0.969215, -0.968912, -0.0196875, 0, -0.100016, 0], fan: [[243, 425], [269, 413], [292, 403], [314, 395], [335, 388], [354, 382], [373, 377], [391, 373], [409, 369], [426, 367], [443, 365], [459, 364], [476, 364], [492, 364], [509, 365], [526, 367], [543, 369], [560, 373], [578, 377], [597, 382], [616, 388], [637, 395], [658, 403], [681, 413], [706, 425], [686, 464], [262, 464]], cards: [[[369, 302], [568, 302], [570, 354], [367, 354]], [[589, 326], [699, 344], [694, 384], [584, 359]]] },
  { pose: 'a lean right', phase: 'at rest', eye: 'R', clip: [0.625, 0, 0, 0, 0, 0.939373, -0.343005, -0.342898, 0, -0.342898, -0.939666, -0.939373, -0.0946875, -0.102869, -0.381916, -0.281812], fan: [[187, 428], [218, 413], [246, 401], [543, 401], [696, 466], [691, 478], [199, 478], [197, 472], [196, 466], [188, 432]], cards: [[[245, 314], [549, 314], [548, 392], [246, 392]], [[578, 356], [763, 405], [748, 471], [568, 407]]] },
  { pose: 'a lean left', phase: 'at rest', eye: 'L', clip: [0.625, 0, 0, 0, 0, 0.939373, -0.343005, -0.342898, 0, -0.342898, -0.939666, -0.939373, 0.0946875, -0.102869, -0.381916, -0.281812], fan: [[245, 428], [274, 413], [299, 401], [324, 390], [346, 381], [368, 374], [388, 368], [714, 401], [743, 413], [774, 428], [772, 432], [771, 436], [770, 441], [768, 451], [764, 466], [763, 472], [761, 478], [269, 478]], cards: [[[411, 314], [715, 314], [714, 392], [412, 392]], [[761, 356], [1001, 405], [984, 471], [750, 407]]] },
];

/** Whether q lies inside the convex polygon (either winding). */
function insidePoly(poly: readonly Px[], q: Px): boolean {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[(i + 1) % poly.length];
    const c = (bx - ax) * (q[1] - ay) - (by - ay) * (q[0] - ax);
    if (c === 0) continue;
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) return false;
  }
  return true;
}

/** The least gap (px) from any seen strut sample to the fan's outline in a frame (0: over the fan), and the samples seen per strut. */
function strutGap(struts: { from: THREE.Vector3; to: THREE.Vector3 }[], f: (typeof STRUT_FRAMES)[number]): { gap: number; seen: number[] } {
  const m = new THREE.Matrix4().fromArray(f.clip);
  let gap = Infinity;
  const seen = struts.map(() => 0);
  struts.forEach((s, i) => {
    for (let k = 0; k <= 40; k++) {
      const n = s.from.clone().lerp(s.to, k / 40).applyMatrix4(m);
      if (Math.abs(n.x) > 1 || Math.abs(n.y) > 1 || Math.abs(n.z) >= 1) continue;
      const q: Px = [((n.x + 1) / 2) * 960, ((1 - n.y) / 2) * 600];
      if (f.cards.some((c) => insidePoly(c, q))) continue;
      seen[i]++;
      if (insidePoly(f.fan, q)) gap = 0;
      for (let j = 0; j < f.fan.length; j++) {
        const [ax, ay] = f.fan[j];
        const [bx, by] = f.fan[(j + 1) % f.fan.length];
        const dx = bx - ax;
        const dy = by - ay;
        const t = Math.max(0, Math.min(1, ((q[0] - ax) * dx + (q[1] - ay) * dy) / (dx * dx + dy * dy)));
        gap = Math.min(gap, Math.hypot(q[0] - ax - t * dx, q[1] - ay - t * dy));
      }
    }
  });
  return { gap, seen };
}

describe('the binnacle struts against the sweep fan (G1 fix 2)', () => {
  it('keeps at least 40 px from the fan in every recorded frame, the arm seen at the seat and leaning to it', () => {
    const struts = binnacleStruts(D);
    for (const f of STRUT_FRAMES) {
      const { gap, seen } = strutGap(struts, f);
      expect(gap, `${f.pose}, ${f.phase}, ${f.eye}`).toBeGreaterThanOrEqual(40);
      // No vacuous pass: the one arm (on the right) shows at least 8 samples unless the head leans away from it.
      if (f.pose !== 'a lean left') expect(seen[0]).toBeGreaterThanOrEqual(8);
    }
  });

  it('keeps the links between the frames off the fan in every recorded frame', () => {
    for (const f of STRUT_FRAMES) {
      const { gap, seen } = strutGap(frameLinks(), f);
      expect(gap, `${f.pose}, ${f.eye}`).toBeGreaterThanOrEqual(15);
      expect(Math.min(...seen), `${f.pose}, ${f.eye}`).toBeGreaterThan(0);
    }
  });

  it('fails a post up from the dash, to the gauges or to the goal card\'s left corner, and a strut laid across the fan', () => {
    // These read as over the fan (0 px), so an arm that stood there would be seen.
    const back = -BINNACLE.back - BINNACLE.plate / 2;
    const edge = (c: typeof GOAL_CARD, x: number) => onCard(c, x, -c.height / 2 - 0.006, back);
    const wrong = {
      'under the gauges': { from: edge(GAUGE_CARD, 0), to: new THREE.Vector3(0.3, D.topY, D.frontZ + SHELF_ROUND) },
      'under the goal card\'s left corner': { from: edge(GOAL_CARD, -GOAL_CARD.width / 2), to: new THREE.Vector3(-0.26, D.topY, D.frontZ + SHELF_ROUND) },
      'across the fan': { from: new THREE.Vector3(-0.2, -0.75, -1.2), to: new THREE.Vector3(0.2, -0.75, -1.2) },
    };
    for (const [name, strut] of Object.entries(wrong)) expect(Math.min(...STRUT_FRAMES.map((f) => strutGap([strut], f).gap)), name).toBe(0);
  });

  it('measures against the widest fan the renderer can draw (SWEEP_FAN_REACH matches EntityBatchRenderer)', () => {
    const src = readFileSync(new URL('../src/engine/render/EntityBatchRenderer.ts', import.meta.url), 'utf8');
    expect(src).toContain(`session.overdriveActive ? ${SWEEP_FAN_REACH.overdrive} : 1.0`);
    expect(src).toContain('session.hasBassUpgrade ? BRUSH_BASS_ARC_RAD / BRUSH_BASE_ARC_RAD : 1.0');
    expect(SWEEP_FAN_REACH.bassArc).toBe(BRUSH_BASS_ARC_RAD / BRUSH_BASE_ARC_RAD);
    const wobble = src.match(/scrubbingActive \? ([\d.]+) \+ Math\.sin\(motionTime \* 36\) \* ([\d.]+) : ([\d.]+)/);
    expect(wobble).not.toBeNull();
    const [base, amp, idle] = wobble!.slice(1).map(Number);
    expect(SWEEP_FAN_REACH.scrubPeak).toBeCloseTo(base + amp, 10);
    expect(SWEEP_FAN_REACH.scrubPeak).toBeGreaterThan(idle);
    // The fan's length is overdrive over zipStretch, its width overdrive × arc × wobble.
    expect(src).toMatch(/bristleArcMesh\.scale\.set\(\s*overdriveScale \/ zipStretch,\s*1,\s*overdriveScale \* arcScale \* \(scrubbingActive/);
  });
});
