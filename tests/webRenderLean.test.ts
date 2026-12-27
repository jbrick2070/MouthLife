import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { EntityBatchRenderer, MAX_CONTACT_SHADOWS } from '../src/engine/render/EntityBatchRenderer';
import { FinaleStage3D, type FinaleCity3D } from '../src/engine/render/FinaleStage3D';
import { cityArtForHost, SKYLINE_HOST_IDS } from '../src/config/citySkylines';
import { RELIEF_DEPTH, skylineWorld } from '../src/config/finale3d';
import { FINALE_TIMES, finaleBeads, finaleMeteors } from '../src/config/cityFinale';
import { GlowPass } from '../src/engine/render/GlowPass';
import { RinseBackdrop } from '../src/engine/render/RinseBackdrop';
import { SceneManager } from '../src/engine/render/SceneManager';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Less drawing for the same picture: the scene is submitted once where the glow is off, a resize to the
// same size leaves the canvas alone, and empty or capped batches cost nothing.

const plaqueCity = Object.values(PLAYABLE_CARTRIDGES)[0];

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A 2D canvas that takes every call and draws nothing: enough for the finale's painted textures. */
function blankDocument() {
  const paint: object = new Proxy(function () {}, {
    get: (_t, key) => (key === Symbol.toPrimitive ? () => 0 : key === 'data' ? new Uint8ClampedArray(4) : paint),
    set: () => true,
    apply: () => paint,
  });
  return { createElement: () => ({ width: 0, height: 0, getContext: () => paint }) };
}

/** A renderer that only counts how often a given scene is drawn. */
function counting(scene: () => THREE.Scene) {
  const count = { scene: 0 };
  const renderer = {
    autoClear: true,
    setRenderTarget: () => undefined,
    clear: () => undefined,
    getDrawingBufferSize: (v: THREE.Vector2) => v.set(800, 600),
    render: (s: THREE.Scene) => {
      if (s === scene()) count.scene++;
    },
  };
  return { count, renderer: renderer as unknown as THREE.WebGLRenderer };
}

describe('victory prop uploads', () => {
  function city(hostId: string): FinaleCity3D {
    const art = cityArtForHost(hostId)!;
    return { hostId, art, plan: art.finale! };
  }

  function stage(hostId: string, withEnding = false) {
    vi.stubGlobal('window', { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) });
    vi.stubGlobal('document', blankDocument());
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const canvas = { addEventListener() {}, removeEventListener() {}, getContext: () => null };
    const show = new FinaleStage3D(canvas as unknown as HTMLCanvasElement, [city(hostId)], 0, [], false, undefined, { withEnding });
    return show as unknown as {
      cities: FinaleCity3D[];
      relief(i: number): { geometries: THREE.BufferGeometry[] };
      beads: THREE.InstancedMesh | null;
      balloons: THREE.Mesh[];
      meteorLines: THREE.LineSegments | null;
      wormholePorcelain: THREE.InstancedMesh;
      wormholeAccent: THREE.InstancedMesh;
      hideStage(): void;
      placeWormhole(t: number): void;
      drawShow(city: FinaleCity3D, time: number, dim: number, hero: number | null): void;
      setReducedMotion(reduced: boolean): void;
      dispose(): void;
    };
  }

  it('shares corners within a cutout but keeps face, sides and coincident lights distinct', () => {
    const fx = stage('geyser_reef');
    const tris = [30, 0, 32, 0, 32, 2, 30, 0, 32, 2, 30, 2];
    const card = { tris, order: 1, cx: 31, group: 0, light: false, color: 0xff0000, topColor: 0 };
    fx.cities[0].art = {
      ...fx.cities[0].art, prop: [], motions: [],
      skyline: [card, { ...card, light: true, color: 0x00ff00, topColor: null }],
    };
    const [geo] = fx.relief(0).geometries;
    // Two rectangles, each with 4 face corners and 4 pairs of side corners.
    expect(geo.getAttribute('position').count).toBe(24);
    expect(geo.index?.count).toBe(60);
    const flat = geo.toNonIndexed();
    const read = (name: string, i: number) => new THREE.Vector3().fromBufferAttribute(flat.getAttribute(name), i).toArray();
    for (let i = 0; i < tris.length; i += 2) {
      expect(read('position', i / 2)).toEqual(skylineWorld(tris[i], tris[i + 1], 1).map(Math.fround));
    }
    expect(read('position', 6)).toEqual(read('position', 0));
    expect(read('position', 8)).toEqual(skylineWorld(32, 0, 1, RELIEF_DEPTH).map(Math.fround));
    expect(read('position', 38)).toEqual(skylineWorld(32, 0, 1, 0.02).map(Math.fround));
    expect(Array.from(flat.getAttribute('aShade').array.slice(6, 12))).toEqual([0.55, 0.55, 0.4, 0.55, 0.4, 0.4].map(Math.fround));
    expect(flat.getAttribute('aAlpha').getX(2)).toBe(0);
    expect(flat.getAttribute('aAlpha').getX(32)).toBe(1);
    expect(read('color', 0)).toEqual([1, 0, 0]);
    expect(read('color', 30)).toEqual([0, 1, 0]);
    flat.dispose();
    fx.dispose();
  });

  it('keeps all eight waterfronts and moving groups indexed and in bounds', () => {
    for (const host of SKYLINE_HOST_IDS) {
      const fx = stage(host);
      const { geometries } = fx.relief(0);
      expect(geometries.length).toBeGreaterThan(0);
      let bytes = 0, expanded = 0;
      for (const g of geometries) {
        const indices = g.getIndex()!;
        expect(indices, host).not.toBeNull();
        const count = g.getAttribute('position').count;
        expect(indices.count % 3).toBe(0);
        expect(indices.array.every((i) => i < count)).toBe(true);
        bytes += indices.array.byteLength;
        for (const a of Object.values(g.attributes)) {
          expect(a.count).toBe(count);
          bytes += a.array.byteLength;
          expanded += indices.count * a.itemSize * a.array.BYTES_PER_ELEMENT;
        }
      }
      expect(bytes, host).toBeLessThan(expanded * 0.6);
      fx.dispose();
    }
  });

  it('keeps the tunnel buffers idle until the portal opens and on seeking back out', () => {
    const fx = stage('geyser_reef');
    expect(fx.balloons).toHaveLength(0);
    expect(fx.beads).toBeNull();
    expect(fx.meteorLines).toBeNull();
    const { wormholePorcelain: white, wormholeAccent: accent } = fx;
    const attributes = [white.instanceMatrix, white.instanceColor!, accent.instanceMatrix];
    const versions = () => attributes.map(a => a.version);
    const frame = (t: number) => { fx.hideStage(); fx.placeWormhole(t); };
    const idle = versions();
    frame(11);
    frame(FINALE_TIMES.portalOpen);
    expect(versions()).toEqual(idle);
    frame(FINALE_TIMES.dive + 0.8);
    expect(white.count).toBeGreaterThan(0);
    expect(accent.count).toBeGreaterThan(0);
    for (const attr of attributes) {
      const count = attr === accent.instanceMatrix ? accent.count : white.count;
      expect(attr.updateRanges).toEqual([{ start: 0, count: attr.itemSize * count }]);
    }
    const active = versions();
    frame(4);
    expect(versions()).toEqual(active);
    expect(white.count + accent.count).toBe(0);
    fx.dispose();
  });

  it('uploads only the live meteor endpoints and hides them on a seek or Reduce Motion', () => {
    const fx = stage('prism_vault');
    const lines = fx.meteorLines!;
    const position = lines.geometry.getAttribute('position') as THREE.BufferAttribute;
    const plan = city('prism_vault');
    const draw = (t: number) => fx.drawShow(plan, t, 1, 1);
    for (const t of [1.3, 3, 0.8]) {
      draw(t);
      const count = 2 * finaleMeteors(t).length;
      expect(lines.visible).toBe(true);
      expect(lines.geometry.drawRange.count).toBe(count);
      expect(position.updateRanges).toEqual([{ start: 0, count: count * 3 }]);
    }
    const version = position.version;
    for (const t of [-1, 12]) {
      draw(t);
      expect(lines.visible).toBe(false);
    }
    fx.setReducedMotion(true);
    draw(3);
    expect(lines.visible).toBe(false);
    expect(position.version).toBe(version);
    fx.setReducedMotion(false);
    draw(3);
    expect(lines.visible).toBe(true);
    expect(position.version).toBe(version + 1);
    fx.dispose();
  });

  it('resets props between credit flyovers and does not stream empty bead buffers', () => {
    const fx = stage('lantern_canals', true);
    const beads = fx.beads!;
    const draw = (id: string, t = 3) => fx.drawShow(city(id), t, 1, null);
    draw('lantern_canals');
    expect(beads.count).toBe(finaleBeads(3).length);
    for (const attr of [beads.instanceMatrix, beads.instanceColor!]) {
      expect(attr.updateRanges).toEqual([{ start: 0, count: attr.itemSize * beads.count }]);
    }
    const version = beads.instanceMatrix.version;
    draw('lantern_canals', 12);
    expect(beads.count).toBe(0);
    expect(beads.instanceMatrix.version).toBe(version);
    draw('orbit_aurora');
    expect(fx.meteorLines!.visible).toBe(true);
    draw('accra');
    expect(fx.meteorLines!.visible).toBe(false);
    expect(fx.balloons.some(b => b.visible)).toBe(true);
    draw('new_orleans');
    expect(fx.balloons.some(b => b.visible)).toBe(false);
    expect(beads.count).toBe(finaleBeads(3).length);
    fx.dispose();
  });
});

describe('scene draws per frame', () => {
  const finaleDraws = (quality: 'low' | 'medium' | 'ultra') => {
    vi.stubGlobal('window', { devicePixelRatio: 1, matchMedia: () => ({ matches: false }) });
    // No WebGL here: the stage is built, and the fake renderer below draws it.
    vi.stubGlobal('document', blankDocument());
    const canvas = { addEventListener: () => undefined, getContext: () => null };
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const stage = new FinaleStage3D(canvas as unknown as HTMLCanvasElement, [], 0, [], false, undefined, { quality });
    const inner = stage as unknown as { scene: THREE.Scene; renderer: THREE.WebGLRenderer; draw(): void };
    const { count, renderer } = counting(() => inner.scene);
    inner.renderer = renderer;
    inner.draw();
    return count.scene;
  };

  it('draws the finale once on the low level and twice (glow) above it', () => {
    expect(finaleDraws('low')).toBe(1);
    expect(finaleDraws('medium')).toBe(2);
    expect(finaleDraws('ultra')).toBe(2);
  });

  const flatDraws = (focus: 'companion' | 'globe', touch: boolean, mode: 'HUB' | 'ARCADE' = 'HUB') => {
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera();
    const { count, renderer } = counting(() => scene);
    const glow = new GlowPass();
    glow.strength = SceneManager.glowFor(mode, focus, 'ultra', mode === 'ARCADE', touch);
    glow.prepare(renderer, scene, camera);
    renderer.render(scene, camera);
    glow.composite(renderer);
    return { draws: count.scene, strength: glow.strength };
  };

  it('draws Home’s teeth once on a touch screen, and leaves every other screen as it was', () => {
    expect(flatDraws('companion', true).draws).toBe(1);
    expect(flatDraws('companion', false)).toEqual({ draws: 2, strength: 0.55 * 0.18 });
    expect(flatDraws('globe', true)).toEqual({ draws: 2, strength: 0.55 });
    expect(flatDraws('globe', false)).toEqual({ draws: 2, strength: 0.55 });
    expect(flatDraws('companion', false, 'ARCADE')).toEqual({ draws: 2, strength: 0.55 });
    expect(flatDraws('companion', true, 'ARCADE').draws).toBe(1);
    expect(SceneManager.glowFor('BRUSH_ALONG', 'companion', 'ultra', false, false)).toBe(0);
  });
});

describe('a resize to the size already written', () => {
  it('writes nothing, and a real one draws the next rinse frame', () => {
    const win = { devicePixelRatio: 2, innerWidth: 400, innerHeight: 800 };
    vi.stubGlobal('window', win);
    const written: string[] = [];
    const rinse = new RinseBackdrop();
    rinse.mesh.visible = true;
    const scene = Object.assign(Object.create(SceneManager.prototype), {
      webglAvailable: true, activeTier: 'ultra', canvas: {}, camera: new THREE.PerspectiveCamera(),
      fovPunch: 0, sizeWritten: '', rinseBackdrop: rinse,
      renderer: {
        setPixelRatio: (r: number) => written.push(`dpr ${r}`),
        setSize: (w: number, h: number) => written.push(`size ${w}x${h}`),
      },
    }) as { handleResize(): void; activeTier: string };
    scene.handleResize();
    expect(written).toHaveLength(2);
    scene.handleResize();
    scene.handleResize();
    expect(written).toHaveLength(2);

    // A 120 Hz screen in the rinse: the callback after a draw is skipped, unless the canvas was just cleared.
    rinse.shouldDraw(1 / 120, true);
    while (!rinse.shouldDraw(1 / 120, true));
    win.innerHeight = 700;
    scene.handleResize();
    expect(rinse.shouldDraw(1 / 120, true)).toBe(true);
    rinse.shouldDraw(1 / 120, true);
    // The same CSS size at another pixel ratio (a quality change) is written too.
    scene.activeTier = 'low';
    scene.handleResize();
    expect(written).toHaveLength(6);
    expect(rinse.shouldDraw(1 / 120, true)).toBe(true);
  });
});

type Batches = {
  particles: { active: boolean }[];
  particleInst: THREE.InstancedMesh;
  shardInst: THREE.InstancedMesh;
  activeParticleCap: number;
  particleCursor: number;
  stepParticles(dt: number, showMotes: boolean): void;
  shadowInst: THREE.InstancedMesh;
  beaconInst: THREE.InstancedMesh;
};

describe('entity batches', () => {
  it('ends the particles past a lowered cap, so they do not come back frozen', () => {
    const fx = new EntityBatchRenderer();
    const inner = fx as unknown as Batches;
    fx.setQualityTier('ultra');
    const cap = inner.particleInst.count;
    inner.particleCursor = cap - 4;
    fx.spawnBurst({ x: 1, y: 1, z: 1, count: 4, speed: 1, colorHex: 0xffffff, life: 30 });
    expect(inner.particles.filter((p) => p.active)).toHaveLength(4);
    fx.setQualityTier('low');
    fx.setQualityTier('ultra');
    expect(inner.particles.filter((p) => p.active)).toHaveLength(0);
    const at = new THREE.Matrix4();
    inner.particleInst.getMatrixAt(cap - 1, at);
    expect(at.elements[13]).toBe(-999);
  });

  function expectPacked(batch: THREE.InstancedMesh, count: number) {
    expect(batch.count).toBe(count);
    for (const buffer of [batch.instanceMatrix, batch.instanceColor]) {
      if (buffer) expect(buffer.updateRanges).toEqual([{ start: 0, count: count * buffer.itemSize }]);
    }
  }

  it('keeps the original transparent sort depth when prewarming the flat spark shader', () => {
    const centre = (fx: EntityBatchRenderer) => {
      fx.useSoftSparks();
      fx.setQualityTier('medium');
      const batch = (fx as unknown as Batches).particleInst;
      batch.computeBoundingSphere();
      return batch.boundingSphere!.center;
    };
    expect(centre(new EntityBatchRenderer('packed'))).toEqual(centre(new EntityBatchRenderer()));
  });

  it('packs only live sparks in blend order, even after wrapping and before a pending upload', () => {
    const fx = new EntityBatchRenderer('packed');
    fx.useSoftSparks();
    fx.setQualityTier('low');
    const pool = fx as unknown as Batches;
    const sparks = pool.particleInst;
    pool.particleCursor = pool.activeParticleCap - 2;
    const burst = { y: 2, z: 3, count: 2, speed: 0, upward: 0 };
    fx.spawnBurst({ ...burst, x: 8, colorHex: 0xff0000, life: 0.3 });
    fx.spawnBurst({ ...burst, x: 6, colorHex: 0x00ff00, life: 0.1 });
    pool.stepParticles(0.01, false);
    expectPacked(sparks, 4);
    const at = (i: number) => {
      const m = new THREE.Matrix4(), c = new THREE.Color();
      sparks.getMatrixAt(i, m);
      sparks.getColorAt(i, c);
      return [m.elements[12], c.getHex()];
    };
    expect([0, 1, 2, 3].map(at)).toEqual([[6, 0x00ff00], [6, 0x00ff00], [8, 0xff0000], [8, 0xff0000]]);
    pool.stepParticles(0.1, false);
    expectPacked(sparks, 2);
    expect(at(0)).toEqual([8, 0xff0000]);
    const version = sparks.instanceMatrix.version;
    pool.stepParticles(0.3, false);
    expect(sparks.visible).toBe(false);
    expect(sparks.count).toBe(0);
    expect(sparks.instanceMatrix.version).toBe(version);
    fx.spawnBurst({ ...burst, x: 4, colorHex: 0xffffff, count: 1 });
    pool.stepParticles(0.01, false);
    expect(sparks.visible).toBe(true);
    expectPacked(sparks, 1);
    expect(at(0)).toEqual([4, 0xffffff]);
  });

  it('drops clipped slots without parking over a packed survivor or reviving stale sparks', () => {
    const fx = new EntityBatchRenderer('packed');
    fx.setQualityTier('ultra');
    const pool = fx as unknown as Batches;
    pool.particleCursor = pool.activeParticleCap - 1;
    fx.spawnBurst({ x: 3, y: 1, z: 2, count: 2, speed: 1, colorHex: 0xffffff });
    pool.stepParticles(0.01, false);
    expectPacked(pool.particleInst, 2);
    fx.setQualityTier('low');
    fx.setQualityTier('ultra');
    pool.stepParticles(0.01, false);
    expectPacked(pool.particleInst, 1);
    expect(pool.particles[0].active).toBe(true);
    expect(pool.particles.filter(p => p.active)).toHaveLength(1);
  });

  const playing = (beacons: number, fx = new EntityBatchRenderer()) => {
    const bus = new EventBus();
    const session = new WorldSession(bus);
    session.loadCartridge(plaqueCity, createDefaultSave(), 'ARCADE');
    session.setRunning(true);
    session.mutans = [];
    session.sucroseCrystals = [];
    session.sites = [];
    session.beacons = Array.from({ length: beacons }, (_, i) => ({ index: i, pos: { x: 10 + i, z: 10 }, collected: false })) as unknown as WorldSession['beacons'];
    const frame = () => fx.update({ dt: 1 / 60, nowSec: 0, mode: 'ARCADE', session, scrubbingActive: false, companionSmoothness: 0, reducedMotion: false, companionVisible: false });
    return { fx, session, frame, inner: fx as unknown as Batches };
  };

  it('limits flat landmark and crystal fragment updates to the visible instances', () => {
    const { fx, session, frame, inner } = playing(2, new EntityBatchRenderer('packed'));
    fx.spawnShatter(1, 2, 3, 5);
    frame();
    expectPacked(inner.shardInst, 5);
    expectPacked(inner.beaconInst, 2);
    const beacons = session.beacons;
    session.beacons = [];
    const version = inner.beaconInst.instanceMatrix.version;
    frame();
    expect(inner.beaconInst.count).toBe(0);
    expect(inner.beaconInst.instanceMatrix.version).toBe(version);
    session.beacons = beacons.slice(0, 1);
    frame();
    expectPacked(inner.beaconInst, 1);
  });

  it('uploads an empty batch once when it empties, then not at all', () => {
    const { session, frame, inner } = playing(2);
    frame();
    const version = () => inner.beaconInst.instanceMatrix.version;
    const full = version();
    frame();
    expect(version()).toBe(full + 1);
    session.beacons = [];
    frame();
    expect(inner.beaconInst.count).toBe(0);
    const emptied = version();
    expect(emptied).toBe(full + 2);
    frame();
    frame();
    expect(version()).toBe(emptied);
  });

  it('draws a flat shadow card only for what the enamel shader has no room for', () => {
    const { fx, session, frame, inner } = playing(8);
    frame();
    const others = fx.contactShadowCount; // the ship, crystals, beacons...
    expect(others).toBeLessThan(MAX_CONTACT_SHADOWS);
    expect(inner.shadowInst.count).toBe(0);
    session.mutans = Array.from({ length: 16 }, (_, i) => ({ id: i, pos: { x: 12 + i, z: 14 }, vel: { x: 0, z: 0 }, stunRemaining: 0 })) as unknown as WorldSession['mutans'];
    frame();
    expect(fx.contactShadowCount).toBe(MAX_CONTACT_SHADOWS);
    expect(inner.shadowInst.count).toBe(others + 16 - MAX_CONTACT_SHADOWS);
  });
});
