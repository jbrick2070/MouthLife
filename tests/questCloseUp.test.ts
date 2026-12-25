import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { EntityBatchRenderer } from '../src/engine/render/EntityBatchRenderer';
import {
  CAB_NEAR_FADE_M,
  CabCloseUp,
  type CloseUpFrame,
  COLONY_RING_DIAMETER_M,
  colonyRingPose,
  domeShellFade,
  DOME_FADE_M,
  NEAR_FADE_BASIC,
  NEAR_FADE_CLEAR,
  NEAR_FADE_CLEAR_PATCH,
  NEAR_FADE_LIT,
  NEAR_FADE_PATCH,
  NEAR_FADE_WHOLE,
  NEAR_FADE_WHOLE_PATCH,
  NEAR_FADE_WHOLE_VERT_PATCH,
  nearFade,
} from '../src/quest/stage/closeUp';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { biofilmStrandGeometry, STRAND } from '../src/quest/stage/biofilmStrand';
import { occurrences } from '../src/quest/stage/streetShader';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q3b: the entity close-up pass (src/quest/stage/closeUp.ts). The near-fade maths, the
// patches reaching the batches' own materials, the cab looks swapping in and the table's exact
// geometry and materials coming back, and the colony rings and dome shells.

type Internals = Record<string, THREE.InstancedMesh>;

describe('near fade maths', () => {
  it('hides everything within the cab radius and draws everything past the fade', () => {
    expect(nearFade(0)).toBe(0);
    expect(nearFade(0.5)).toBe(0); // a germ half a metre from the seat
    expect(nearFade(CAB_NEAR_FADE_M.hidden)).toBe(0);
    expect(nearFade((CAB_NEAR_FADE_M.hidden + CAB_NEAR_FADE_M.full) / 2)).toBeCloseTo(0.5);
    expect(nearFade(CAB_NEAR_FADE_M.full)).toBe(1);
    expect(nearFade(5)).toBe(1); // normal range: whole
    // The cab's shell reaches about 0.9 m from the eye; the fade has fully hidden a fragment before that.
    expect(CAB_NEAR_FADE_M.hidden).toBeGreaterThan(0.9);
  });

  it('fades a dome shell out before the eye reaches its rim, and draws it whole from a distance', () => {
    const r = 3;
    expect(domeShellFade(r + DOME_FADE_M.full + 1, r)).toBe(1);
    expect(domeShellFade(r + DOME_FADE_M.full, r)).toBe(1);
    expect(domeShellFade(r + DOME_FADE_M.hidden, r)).toBe(0);
    expect(domeShellFade(r, r)).toBe(0);
    expect(domeShellFade(0, r)).toBe(0); // inside the footprint
    const mid = domeShellFade(r + (DOME_FADE_M.full + DOME_FADE_M.hidden) / 2, r);
    expect(mid).toBeGreaterThan(0.3);
    expect(mid).toBeLessThan(0.7);
    // The eye (1 m up) meets a shell of this height inside the rim, well after the fade has ended.
    expect(DOME_FADE_M.hidden).toBeGreaterThan(0);
  });
});

describe('the close-up pass on an entity batch', () => {
  it('patches each faded batch material once, at its anchor, behind a switch that is off at the table', () => {
    const fx = new EntityBatchRenderer();
    const before = new Map<string, string>();
    for (const k of NEAR_FADE_LIT) {
      const m = (fx as unknown as Internals)[k].material as THREE.ShaderMaterial;
      expect(occurrences(m.fragmentShader, NEAR_FADE_PATCH[0].anchor), k).toBe(1);
      before.set(k, m.fragmentShader);
    }
    const beforeVert = new Map<string, string>();
    for (const k of NEAR_FADE_LIT) beforeVert.set(k, ((fx as unknown as Internals)[k].material as THREE.ShaderMaterial).vertexShader);
    const pass = new CabCloseUp(fx);
    for (const k of NEAR_FADE_LIT) {
      const m = (fx as unknown as Internals)[k].material as THREE.ShaderMaterial;
      if (NEAR_FADE_WHOLE.includes(k)) {
        // The germ's body fades whole, by its instance's centre, which its vertex shader passes on.
        expect(occurrences(m.fragmentShader, 'questNearFade(vQuestCentre) <= questDither()'), k).toBe(1);
        expect(m.fragmentShader.replace(NEAR_FADE_WHOLE_PATCH[0].before, '').replace(NEAR_FADE_WHOLE_PATCH[0].after, ''), k).toBe(before.get(k));
        expect(occurrences(beforeVert.get(k)!, NEAR_FADE_WHOLE_VERT_PATCH[0].anchor), k).toBe(1);
        expect(m.vertexShader.replace(NEAR_FADE_WHOLE_VERT_PATCH[0].before, '').replace(NEAR_FADE_WHOLE_VERT_PATCH[0].after, ''), k).toBe(beforeVert.get(k));
      } else if (NEAR_FADE_CLEAR.includes(k)) {
        // See-through already, so it thins out: no pixel of it is dropped.
        expect(m.transparent, k).toBe(true);
        expect(occurrences(m.fragmentShader, 'gl_FragColor.a *= questNearFade(vWorldPos)'), k).toBe(1);
        expect(m.fragmentShader, k).not.toContain('discard');
        expect(m.fragmentShader.replace(NEAR_FADE_CLEAR_PATCH[0].before, '').replace(NEAR_FADE_CLEAR_PATCH[1].after, ''), k).toBe(before.get(k));
        expect(m.vertexShader, k).toBe(beforeVert.get(k));
      } else {
        expect(occurrences(m.fragmentShader, 'questNearFade(vWorldPos) <= questDither()'), k).toBe(1);
        expect(m.fragmentShader.replace(NEAR_FADE_PATCH[0].before, '').replace(NEAR_FADE_PATCH[0].after, ''), k).toBe(before.get(k));
        expect(m.vertexShader, k).toBe(beforeVert.get(k));
      }
      expect(m.uniforms.uQuestNear).toBe(pass.near);
    }
    expect(NEAR_FADE_WHOLE).toContain('mutansInst');
    for (const k of NEAR_FADE_BASIC) {
      const m = (fx as unknown as Internals)[k].material as THREE.Material;
      expect(m.customProgramCacheKey(), k).toMatch(/^quest-near-fade-/);
      // A germ's glow and the ground shadows fade whole, by their instance's centre; an acid pool per fragment.
      const shader = { uniforms: {}, vertexShader: 'void main() {\n#include <project_vertex>\n}', fragmentShader: 'void main() {\n#include <opaque_fragment>\n}' };
      m.onBeforeCompile(shader as never, null as never);
      const whole = k !== 'acidPoolInst';
      expect(shader.vertexShader, k).toContain(whole ? 'vec4 questWp = vec4(vec3(0.0), 1.0);' : 'vec4 questWp = vec4(transformed, 1.0);');
      expect(m.customProgramCacheKey(), k).toContain(whole ? '-whole' : '-fragment');
    }
    expect(pass.near.value.x).toBe(0);
    pass.setCab(true);
    expect(pass.near.value.x).toBe(1);
    pass.setCab(false);
    expect(pass.near.value.x).toBe(0);
  });

  it('swaps in the cab sparks and tufts, and puts back the batch’s very own geometry and material at the table', () => {
    const fx = new EntityBatchRenderer();
    const i = fx as unknown as Internals;
    const table = { pg: i.particleInst.geometry, pm: i.particleInst.material, tg: i.bristleTuftInst.geometry, bg: i.bridgeInst.geometry };
    const pass = new CabCloseUp(fx);
    pass.setCab(true);
    expect(i.bridgeInst.geometry).not.toBe(table.bg);
    expect(i.particleInst.geometry).not.toBe(table.pg);
    expect(i.particleInst.material).not.toBe(table.pm);
    expect(i.bristleTuftInst.geometry).not.toBe(table.tg);
    // The cab's tuft is a whole bundle and still taller for its width than the flat game's one peg (its
    // seven bristles are measured one by one in questBristles.test.ts).
    const box = (g: THREE.BufferGeometry) => (g.computeBoundingBox(), g.boundingBox!);
    const aspect = (g: THREE.BufferGeometry) => {
      const b = box(g);
      return (b.max.y - b.min.y) / (b.max.x - b.min.x);
    };
    expect(aspect(i.bristleTuftInst.geometry)).toBeGreaterThan(aspect(table.tg) * 1.1);
    pass.setCab(false);
    expect(i.particleInst.geometry).toBe(table.pg);
    expect(i.particleInst.material).toBe(table.pm);
    expect(i.bristleTuftInst.geometry).toBe(table.tg);
    expect(i.bridgeInst.geometry).toBe(table.bg);
  });

  it('going to the table moves the sparks still alive past its slots into free ones, and ends only those with no room', () => {
    const fx = new EntityBatchRenderer();
    const pool = fx as unknown as { particles: { active: boolean; x: number }[]; activeParticleCap: number };
    const pass = new CabCloseUp(fx);
    const cap = pool.activeParticleCap;
    pass.setCab(true);
    expect(pool.particles.length).toBeGreaterThan(cap);
    // A seal's burst: ten slots below the table's are free, fifteen live sparks lie past them.
    pool.particles.forEach((p, i) => Object.assign(p, { active: (i >= 10 && i < cap) || (i >= cap && i < cap + 15), x: i }));
    pass.setCab(false);
    const live = pool.particles.filter((p) => p.active);
    expect(live).toHaveLength(cap);
    expect(pool.particles.slice(cap).some((p) => p.active)).toBe(false);
    expect(pool.particles.slice(0, 10).map((p) => p.x)).toEqual(Array.from({ length: 10 }, (_v, i) => cap + i));
    expect(pool.particles.slice(10, cap).every((p, i) => p.x === 10 + i)).toBe(true);
  });

  it('a biofilm bridge in the cab is a sagging strand from tooth to tooth, thick where it clings and thin between', () => {
    const fx = new EntityBatchRenderer();
    const cord = (fx as unknown as Internals).bridgeInst.geometry;
    const g = biofilmStrandGeometry();
    cord.computeBoundingBox();
    g.computeBoundingBox();
    // The batch stretches either to the bridge's length: the strand reaches a little past both ends, into the teeth.
    const past = [cord.boundingBox!.min.x - g.boundingBox!.min.x, g.boundingBox!.max.x - cord.boundingBox!.max.x];
    for (const v of past) {
      expect(v).toBeGreaterThan(0.05);
      expect(v).toBeLessThan(0.15);
    }
    // It hangs 0.35 over the street: even at its largest throb it never reaches the ground.
    expect(g.boundingBox!.min.y * 1.15).toBeGreaterThan(-0.3);
    const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
    // The strand's own points (the finer thread beside it comes after them), by how far along they are.
    const strand = Array.from({ length: (STRAND.rings + 1) * STRAND.sides }, (_, k) => k);
    const from = (a: number, b: number) => strand.filter((k) => Math.abs(p.getX(k)) >= a && Math.abs(p.getX(k)) < b);
    const [middle, clings] = [from(0, 0.08), from(0.55, STRAND.half + 0.001)];
    for (const ks of [middle, clings]) expect(ks.length).toBeGreaterThanOrEqual(STRAND.sides);
    const tall = (ks: number[]) => Math.max(...ks.map((k) => p.getY(k))) - Math.min(...ks.map((k) => p.getY(k)));
    expect(tall(clings)).toBeGreaterThan(tall(middle) * 1.5);
    // It is closed all round, ends too, so where a gap is wider still no cut end shows: every edge has a face on both sides.
    const spot = (k: number) => [p.getX(k), p.getY(k), p.getZ(k)].map((v) => v.toFixed(4)).join();
    const edges = new Set<string>();
    const strandFaces = STRAND.rings * STRAND.sides * 2 + STRAND.sides * 2;
    for (let i = 0; i < strandFaces * 3; i++) edges.add(`${spot(g.index!.getX(i))} ${spot(g.index!.getX(i - (i % 3) + ((i + 1) % 3)))}`);
    for (const e of edges) expect(edges.has(e.split(' ').reverse().join(' '))).toBe(true);
    // It hangs: its middle lies wholly under the line between its two ends' middles.
    expect(Math.max(...middle.map((k) => p.getY(k)))).toBeLessThan(-0.08);
    for (let k = 0; k < n.count; k++) expect(Math.hypot(n.getX(k), n.getY(k), n.getZ(k))).toBeCloseTo(1, 4);
    // Every face looks out of its strand.
    const at = (k: number) => new THREE.Vector3().fromBufferAttribute(p, k);
    for (let i = 0; i < g.index!.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => g.index!.getX(i + k));
      const face = at(b).sub(at(a)).cross(at(c).sub(at(a)));
      expect(face.dot(new THREE.Vector3().fromBufferAttribute(n, a))).toBeGreaterThan(0);
    }
    expect(g.index!.count / 3).toBeLessThanOrEqual(260);
    g.dispose();
  });

  it('leaves HYDRA-1’s own contact shadow off the enamel in the cab only', () => {
    const pass = new CabCloseUp(new EntityBatchRenderer());
    const spots = [new THREE.Vector3(1, 1, 1), new THREE.Vector3(2, 2, 2), new THREE.Vector3(3, 3, 3)];
    expect(pass.contactShadows(spots, 3)).toEqual({ list: spots, count: 3 });
    pass.setCab(true);
    const cab = pass.contactShadows(spots, 3);
    expect(cab.count).toBe(2);
    expect(cab.list[0]).toBe(spots[1]);
    // Frame to frame the same result and list objects are handed back (no new array per frame).
    const again = pass.contactShadows(spots, 3);
    expect(again).toBe(cab);
    expect(again.list).toBe(cab.list);
    expect(again.list.slice(0, again.count)).toEqual([spots[1], spots[2]]);
  });

  it('fades a creature’s ground shadow with it as it nears the eye, in the cab only', () => {
    const pass = new CabCloseUp(new EntityBatchRenderer());
    // Spots as the enamel holds them: (x, z, radius, strength), radius 0 unused.
    const spots = () => [
      new THREE.Vector4(0.5, 0, 0.3, 0.4), // 0.5 m from the eye: gone
      new THREE.Vector4(0, 1.4, 0.3, 0.4), // between hidden and full: part faded
      new THREE.Vector4(5, 0, 0.3, 0.4), // 5 m off: whole
      new THREE.Vector4(0, 0, 0, 0), // unused
    ];
    const table = spots();
    pass.fadeContactShadows(table);
    expect(table.map((s) => s.w)).toEqual([0.4, 0.4, 0.4, 0]);
    const frame: CloseUpFrame = {
      cab: true,
      eye: { x: 0, y: 1, z: 0 },
      metresPerUnit: 1,
      reducedMotion: false,
      nowSec: 0,
      cartridge: PLAYABLE_CARTRIDGES.world_1,
      session: { sites: [] } as unknown as CloseUpFrame['session'],
      terrainY: () => 0,
    };
    pass.update(frame);
    const cab = spots();
    pass.fadeContactShadows(cab);
    expect(cab[0].w).toBe(0);
    expect(cab[1].w).toBeCloseTo(0.4 * nearFade(1.4), 6);
    expect(cab[1].w).toBeGreaterThan(0);
    expect(cab[1].w).toBeLessThan(0.4);
    expect(cab[2].w).toBe(0.4);
    expect(cab[3].w).toBe(0);
  });
});

describe('colony rings and dome shells in a mounted city', () => {
  it('rings each colony still to restore, two metres across, only in the cab', () => {
    const stage = new QuestStage();
    const city = stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    const frame = { nowSec: 0, frameDt: 0, eye: { x: 30, y: 1, z: 20 }, metresPerUnit: 1, reducedMotion: false };
    stage.update({ ...frame, view: 'table' });
    expect(stage.closeUp.rings.visible).toBe(false);
    stage.setCabView(true);
    stage.update({ ...frame, view: 'cab' });
    const open = city.session.sites.filter((s) => !s.restored);
    expect(open.length).toBeGreaterThan(0);
    expect(stage.closeUp.rings.count).toBe(Math.min(16, open.length));
    for (const r of stage.closeUp.drawnState.rings) expect(r.radius * 2).toBeCloseTo(COLONY_RING_DIAMETER_M);
    expect(stage.closeUp.rings.visible).toBe(true);
    // At another scale the ring is still two metres across.
    stage.update({ ...frame, view: 'cab', metresPerUnit: 0.8 });
    for (const r of stage.closeUp.drawnState.rings) expect(r.radius * 2 * 0.8).toBeCloseTo(COLONY_RING_DIAMETER_M);
    stage.setCabView(false);
    stage.update({ ...frame, view: 'table' });
    expect(stage.closeUp.rings.visible).toBe(false);
    stage.dispose();
  });

  it('lays each ring on the ground’s slope, lifted clear where the ground curves under it, so none of its band sinks in', () => {
    const r = COLONY_RING_DIAMETER_M / 2;
    const flat = colonyRingPose(() => 0.5, 3, 4, r);
    expect(flat.y).toBe(0.5);
    expect(flat.normal).toEqual({ x: -0, y: 1, z: -0 });
    // A plane: tilted to it exactly, no lift.
    const plane = (x: number, z: number) => 0.2 * x - 0.1 * z;
    const p = colonyRingPose(plane, 3, 4, r);
    expect(p.y).toBeCloseTo(plane(3, 4), 9);
    expect(p.normal.x / p.normal.y).toBeCloseTo(-0.2, 9);
    expect(p.normal.z / p.normal.y).toBeCloseTo(0.1, 9);
    // A city's own ground at each colony: every point of the band is on or above it.
    const stage = new QuestStage();
    for (const cart of [PLAYABLE_CARTRIDGES.world_1, PLAYABLE_CARTRIDGES.world_5]) {
      const city = stage.mount(cart, createDefaultSave());
      const terrainY = (x: number, z: number) => sampleTerrainHeight(cart, x, z);
      for (const site of city.session.sites) {
        const pose = colonyRingPose(terrainY, site.pos.x, site.pos.z, r);
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(pose.normal.x, pose.normal.y, pose.normal.z));
        for (const k of [0.8, 0.9, 1]) {
          for (let i = 0; i < 24; i++) {
            const a = (i * Math.PI) / 12;
            const v = new THREE.Vector3(Math.cos(a) * r * k, 0, Math.sin(a) * r * k).applyQuaternion(q);
            const w = { x: site.pos.x + v.x, y: pose.y + v.y, z: site.pos.z + v.z };
            expect(w.y).toBeGreaterThanOrEqual(terrainY(w.x, w.z) - 0.02);
          }
        }
      }
    }
    stage.dispose();
  });

  it('stands a shell over each of Aurora’s domes that reads the enamel’s own grid, fading as the eye comes up to it', () => {
    const stage = new QuestStage();
    const aurora = Object.values(PLAYABLE_CARTRIDGES).find((c) => (c.epsDomes?.length ?? 0) > 0)!;
    expect(aurora).toBeTruthy();
    const city = stage.mount(aurora, createDefaultSave());
    const domes = stage.closeUp.domes;
    const mat = domes.material as THREE.ShaderMaterial;
    expect(mat.uniforms.uSurfaceTex).toBe(city.enamel.material.uniforms.uSurfaceTex);
    expect(mat.uniforms.uWorldSize).toBe(city.enamel.material.uniforms.uWorldSize);
    stage.setCabView(true);
    const d = aurora.epsDomes![0];
    const at = (x: number, z: number) => stage.update({ nowSec: 0, frameDt: 0, eye: { x, y: 1, z }, metresPerUnit: 1, view: 'cab', reducedMotion: false });
    at(d.cx, d.cz + d.radius + 6);
    expect(domes.count).toBe(aurora.epsDomes!.length);
    expect(stage.closeUp.drawnState.domeFades[0]).toBe(1);
    expect(domes.visible).toBe(true);
    // The shell stands over the dome, as wide as its footprint.
    const m = new THREE.Matrix4();
    domes.getMatrixAt(0, m);
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    m.decompose(p, new THREE.Quaternion(), s);
    expect(p.x).toBeCloseTo(d.cx);
    expect(p.z).toBeCloseTo(d.cz);
    expect(s.x).toBeCloseTo(d.radius);
    // Standing still, the fades are not sent again (E4); walking in sends them.
    const fades = domes.geometry.getAttribute('aFade') as THREE.InstancedBufferAttribute;
    const sent = fades.version;
    at(d.cx, d.cz + d.radius + 6);
    expect(fades.version).toBe(sent);
    at(d.cx, d.cz);
    expect(fades.version).toBeGreaterThan(sent);
    expect(stage.closeUp.drawnState.domeFades[0]).toBe(0);
    expect(domes.boundingSphere).toBeTruthy();
    stage.dispose();
  });
});
