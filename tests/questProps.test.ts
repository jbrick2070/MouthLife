import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CELL_SIZE, FLOSS_ZIP_ENTRY_DIST, PROBE_RADIUS } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { buildAlleyWalls, buildGumWalls, circleIntersectsAABB, sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import type { WorldCartridge } from '../src/engine/types';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { FUTURE_CITY, FUTURE_CITY_ROUTE } from '../src/quest/testCity';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { modeFor, QuestStage } from '../src/quest/stage/QuestStage';
import { PROP_ROUTES, registerTestRoute, routeDistance, routeFor } from '../src/quest/stage/propRoutes';
import { decodeProp, decodePropPicture, LANDMARK_MAX_TRIANGLES, loadPropAssets, PROP_ASSET_NAMES, PROP_MAX_MATERIALS, PROP_MAX_TRIANGLES, PROP_TEXTURE_URLS, propMaxTriangles, type PropAssetName, type PropAssets } from '../src/quest/stage/propAssets';
import { FOOTPRINT, GATE_STAR, groundFromGrid, KIT_CLEARANCE_M, LANDMARK_BOUNDS, LANDMARKS, landmarkProblems, placeProps, PYLON_COUNT, type CityProps, type LandmarkAsset, type PropGround } from '../src/quest/stage/propPlacement';
import { shapeFor, starPropGeometry, STAR_INNER } from '../src/quest/stage/propShapes';
import { COLONY_RING_DIAMETER_M } from '../src/quest/stage/closeUp';
import { batchTriangles, BULB_COLORS, CRUMB_CAP, CRUMB_SHOW_DENSITY, drawnCrumbs, GLINT_COLORS, omitBatchObject, PROP_KIT_RANGE_M, StreetProps } from '../src/quest/stage/streetProps';
import { drawnMotes } from '../src/quest/stage/ambientMotes';
import { convert, CONVERTER_VERSION, decodeMlp, LANDMARK_MAX_TRIANGLES as CONVERTER_LANDMARK_MAX, MAX_TRIANGLES, PROPS } from '../scripts/quest/convertProps.mjs';

registerTestRoute(FUTURE_CITY.id, FUTURE_CITY_ROUTE);
const SHIPPED_CITIES: WorldCartridge[] = Object.values(PLAYABLE_CARTRIDGES);
const CITIES: WorldCartridge[] = [...SHIPPED_CITIES, FUTURE_CITY];

/** The walls HYDRA-1 meets in a session (WorldSession: the cartridge's, the alley walls and the gum walls). */
const sessionWalls = (c: WorldCartridge) => [...c.wallBoxes, ...buildAlleyWalls(c), ...buildGumWalls(c)];

describe('G3.2 routes', () => {
  it('every shipped cartridge has an authored route in PROP_ROUTES, and the synthetic route stays out of PROP_ROUTES', () => {
    expect(PROP_ROUTES[FUTURE_CITY.id]).toBeUndefined();
    for (const c of SHIPPED_CITIES) expect(PROP_ROUTES[c.id], c.id).toBeDefined();
    for (const c of CITIES) {
      const r = routeFor(c);
      expect(r.points[0], c.id).toEqual(c.probeSpawn);
      expect(r.points.length, c.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('every driven segment is clear for HYDRA-1, and every zip runs along one of the city’s alleys', () => {
    for (const c of CITIES) {
      const walls = sessionWalls(c);
      const r = routeFor(c);
      for (let i = 0; i + 1 < r.points.length; i++) {
        const a = r.points[i];
        const b = r.points[i + 1];
        if (r.zips.includes(i)) {
          const alley = c.interdentalAlleys.find((al) => {
            const ends = [
              [al.endpointA, al.endpointB],
              [al.endpointB, al.endpointA],
            ];
            return ends.some(([e0, e1]) => {
              const ax = e1.x - e0.x;
              const az = e1.z - e0.z;
              const len = Math.hypot(ax, az);
              const off = (q: { x: number; z: number }) => Math.abs(((q.x - e0.x) * az - (q.z - e0.z) * ax) / len);
              return Math.hypot(a.x - e0.x, a.z - e0.z) <= FLOSS_ZIP_ENTRY_DIST && Math.hypot(b.x - e1.x, b.z - e1.z) <= FLOSS_ZIP_ENTRY_DIST && off(a) < 0.05 && off(b) < 0.05;
            });
          });
          expect(alley, `${c.id} zip ${i}`).toBeDefined();
          continue;
        }
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const steps = Math.max(1, Math.ceil(len / 0.05));
        const hits: string[] = [];
        for (let s = 0; s <= steps; s++) {
          const x = a.x + ((b.x - a.x) * s) / steps;
          const z = a.z + ((b.z - a.z) * s) / steps;
          const w = walls.find((box) => circleIntersectsAABB(x, z, PROBE_RADIUS, box));
          if (w) hits.push(`(${x.toFixed(2)}, ${z.toFixed(2)}) in ${JSON.stringify(w)}`);
        }
        expect(hits.slice(0, 3), `${c.id} segment ${i}`).toEqual([]);
      }
    }
  });
});

const PROP_DIR = join(__dirname, '../src/quest/assets/props');
const fileOf = (name: PropAssetName) => readFileSync(join(PROP_DIR, `${name}.mlp`));
const ASSETS: PropAssets = Object.fromEntries(PROP_ASSET_NAMES.map((n) => [n, decodeProp(fileOf(n), n)])) as unknown as PropAssets;

/** A city's starting ground, from a fresh session as the Quest stage loads it. */
function startGround(c: WorldCartridge): PropGround {
  const data = new Map<string, string>();
  const saves = new SaveSystem(new EventBus(), { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
  saves.load(1_700_000_000_000);
  const session = new WorldSession(new EventBus());
  session.loadCartridge(c, saves.getSave(), modeFor(c));
  session.grid.syncRgbaBuffer(session.chemistry, c.bChannelMode);
  session.setRunning(false);
  return groundFromGrid((x, z) => sampleTerrainHeight(c, x, z), session.grid, CELL_SIZE);
}
const GROUNDS = new Map(CITIES.map((c) => [c.id, startGround(c)]));
const hasArt = (c: WorldCartridge) => c.id !== FUTURE_CITY.id;
const placed = new Map<string, CityProps>(CITIES.map((c) => [c.id, placeProps(c, GROUNDS.get(c.id)!, hasArt(c))]));

describe('G3.2 the compact prop files', () => {
  it('every shipped shape decodes within its cap (5,000 triangles for kit shapes, 20,000 for a landmark) and one material', () => {
    for (const name of PROP_ASSET_NAMES) {
      const m = ASSETS[name];
      expect(m.indexCount % 3, name).toBe(0);
      expect(m.indexCount / 3, name).toBeLessThanOrEqual(propMaxTriangles(name));
      expect(m.materialCount, name).toBe(PROP_MAX_MATERIALS);
      // Metres, foot at y = 0 (the bulb shares the lamp's origin, on its top), colours linear 0..1, normals unit.
      if (name !== 'kerb_lamp_bulb') expect(m.min[1], name).toBeCloseTo(0, 3);
      for (let i = 0; i < m.vertexCount; i++) {
        expect(Math.abs(Math.hypot(m.normals[i * 3], m.normals[i * 3 + 1], m.normals[i * 3 + 2]) - 1), name).toBeLessThan(0.02);
      }
      expect(Math.min(...m.colors), name).toBeGreaterThanOrEqual(0);
      expect(Math.max(...m.colors), name).toBeLessThanOrEqual(1);
    }
    for (const name of ['kerb_lamp', 'kerb_lamp_bulb', 'district_gate', 'sugar_cubes', 'wrapped_sweet'] as const) expect(propMaxTriangles(name), name).toBe(PROP_MAX_TRIANGLES);
    for (const name of ['toronto_watertower', 'tokyo_vending', 'neworleans_riverboat', 'accra_canoe', 'aurora_satellite'] as const) expect(propMaxTriangles(name), name).toBe(LANDMARK_MAX_TRIANGLES);
  });

  it('a textured shape has UVs inside 0..1, white colours and its picture beside it; every other shape has neither', () => {
    for (const name of PROP_ASSET_NAMES) {
      const m = ASSETS[name];
      const url = PROP_TEXTURE_URLS[name];
      expect(m.uvs !== null, name).toBe(url !== undefined);
      expect(PROPS[name].texture === true, name).toBe(url !== undefined);
      if (!m.uvs) continue;
      expect(m.uvs.length, name).toBe(m.vertexCount * 2);
      expect(Math.min(...m.uvs), name).toBeGreaterThanOrEqual(0);
      expect(Math.max(...m.uvs), name).toBeLessThanOrEqual(1);
      expect(Math.min(...m.colors), name).toBeCloseTo(1, 6);
      // The picture: a WebP (RIFF....WEBP), small enough to ship.
      const webp = readFileSync(join(PROP_DIR, `${name}.webp`));
      expect(webp.toString('ascii', 0, 4), name).toBe('RIFF');
      expect(webp.toString('ascii', 8, 12), name).toBe('WEBP');
      expect(webp.length, name).toBeLessThan(400_000);
    }
    expect(Object.keys(PROP_TEXTURE_URLS).length).toBeGreaterThan(0);
  });

  it('the loader rejects a shape over 5,000 triangles or with more than one material, and a bad index', async () => {
    const good = fileOf('kerb_lamp');
    const withMaterials = (n: number) => {
      const b = Buffer.from(good);
      b.writeUInt32LE(n, 16);
      return b;
    };
    // A file whose header and body claim 5,001 triangles (the indices all 0).
    const big = (() => {
      const n = 3;
      const ni = 5001 * 3;
      const head = Buffer.alloc(48);
      head.write('MLP1', 0, 'ascii');
      head.writeUInt32LE(1, 4);
      head.writeUInt32LE(n, 8);
      head.writeUInt32LE(ni, 12);
      head.writeUInt32LE(1, 16);
      head.writeFloatLE(1, 36);
      head.writeFloatLE(1, 40);
      head.writeFloatLE(1, 44);
      const body = Buffer.alloc(n * 12);
      return Buffer.concat([head, body, Buffer.alloc(ni * 2)]);
    })();
    const fetchWith = (swap: Partial<Record<PropAssetName, Buffer>>) => (url: string) => {
      const name = PROP_ASSET_NAMES.find((n) => url.includes(n) && !(n === 'kerb_lamp' && url.includes('kerb_lamp_bulb')))!;
      const b = swap[name] ?? fileOf(name);
      return Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    };
    await expect(loadPropAssets(fetchWith({ sugar_cubes: big }))).rejects.toThrow(/5001 triangles/);
    await expect(loadPropAssets(fetchWith({ wrapped_sweet: withMaterials(2) }))).rejects.toThrow(/2 materials/);
    const badIndex = Buffer.from(good);
    badIndex.writeUInt16LE(65535, badIndex.length - 2);
    expect(() => decodeProp(badIndex, 'bad')).toThrow(/past its/);
    expect(() => decodeProp(good.subarray(0, good.length - 2), 'short')).toThrow(/bytes/);
    // After failures it loads cleanly again, and a picture that fails to load leaves only that landmark
    // unpainted: every prop still loads, the other pictures with it.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const ok = await loadPropAssets((url) => (url.includes('accra_canoe') && url.includes('.webp') ? Promise.reject(new Error('offline')) : fetchWith({})(url)));
    expect(Object.keys(ok).sort()).toEqual([...PROP_ASSET_NAMES].sort());
    expect(ok.accra_canoe.picture).toBeNull();
    expect(ok.tokyo_vending.picture?.byteLength).toBeGreaterThan(0);
    expect(ok.kerb_lamp.picture).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('a landmark picture is decoded only on demand; one that fails is reported and drawn unpainted; the city closes the one it owns', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const mesh = { ...ASSETS.tokyo_vending, picture: new ArrayBuffer(8) };
    expect(await decodePropPicture(mesh, 'tokyo_vending', () => Promise.reject(new Error('bad webp')))).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
    expect(await decodePropPicture({ ...mesh, picture: null }, 'tokyo_vending', () => Promise.reject(new Error('never called')))).toBeNull();
    expect(await decodePropPicture(mesh, 'tokyo_vending', null)).toBeNull();
    const close = vi.fn();
    const fake = { width: 4, height: 4, close } as unknown as ImageBitmap;
    expect(await decodePropPicture(mesh, 'tokyo_vending', () => Promise.resolve(fake))).toBe(fake);
    // The props take the picture as their map, and close it with themselves.
    const shared = () => ({ matcap: new THREE.Texture(), depthCue: { value: new THREE.Vector2(25, 0.03) }, tint: new THREE.Color(1, 1, 1) });
    const c = CITIES.find((x) => x.id === 'world_3')!;
    const props = new StreetProps(c, ASSETS, placed.get(c.id)!, shared(), fake);
    expect(props.map?.image).toBe(fake);
    props.dispose();
    expect(close).toHaveBeenCalledTimes(1);
    // A city with no landmark closes a picture it is handed at once and draws with the white texel.
    const close2 = vi.fn();
    const none = new StreetProps(FUTURE_CITY, ASSETS, placed.get(FUTURE_CITY.id)!, shared(), { width: 4, height: 4, close: close2 } as unknown as ImageBitmap);
    expect(none.map).toBeNull();
    expect(close2).toHaveBeenCalledTimes(1);
    none.dispose();
  });

  it('the sugar cubes are sugar: a warm white with grains lighter and darker, and dark only at the foot', () => {
    const g = shapeFor('crumbCubes', ASSETS, 2.35);
    const [p, c] = [g.getAttribute('position'), g.getAttribute('aColor')];
    const top: number[] = [];
    for (let i = 0; i < c.count; i++) {
      const [r, gr, b] = [c.getX(i), c.getY(i), c.getZ(i)];
      expect(r).toBeGreaterThan(gr);
      expect(gr).toBeGreaterThan(b);
      // Never whiter than its own warm white: no cube may clip.
      expect(Math.max(r, gr, b)).toBeLessThan(0.93);
      if (p.getY(i) > ASSETS.sugar_cubes.max[1] * 0.6) top.push(gr);
    }
    expect(Math.min(...top)).toBeGreaterThan(0.6);
    expect(Math.max(...top) - Math.min(...top)).toBeGreaterThan(0.08);
    g.dispose();
  });

  it('a lamp not yet lit is pale frosted glass, and lighting it is still a plain change', () => {
    const [off, on] = [new THREE.Color(BULB_COLORS.unlit), new THREE.Color(BULB_COLORS.lit)];
    const bright = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    expect(bright(off)).toBeGreaterThan(0.25);
    expect(bright(on)).toBeGreaterThan(bright(off) * 2);
    // Glass, not blue paint: its channels lie close together.
    expect(Math.max(off.r, off.g, off.b) / Math.min(off.r, off.g, off.b)).toBeLessThan(1.5);
  });

  it('the footprints, landmark bounds and gate star anchor the placement uses match the decoded shapes', () => {
    const lamp = ASSETS.kerb_lamp;
    const bulb = ASSETS.kerb_lamp_bulb;
    // The lamp's footprint covers its widest part, the bulb.
    const half = (m: typeof lamp) => Math.max(-m.min[0], m.max[0], -m.min[2], m.max[2]);
    expect(FOOTPRINT.lampRadius).toBeGreaterThanOrEqual(Math.max(half(lamp), half(bulb)) - 0.01);
    // Lamp and bulb share one transform: the bulb sits on the lamp's top.
    expect(Math.abs(bulb.min[1] - lamp.max[1])).toBeLessThan(0.01);
    for (const [asset, b] of Object.entries(LANDMARK_BOUNDS) as Array<[LandmarkAsset, (typeof LANDMARK_BOUNDS)[LandmarkAsset]]>) {
      const m = ASSETS[asset];
      expect(b.minX, asset).toBeLessThanOrEqual(m.min[0] + 0.005);
      expect(b.maxX, asset).toBeGreaterThanOrEqual(m.max[0] - 0.005);
      expect(b.minZ, asset).toBeLessThanOrEqual(m.min[2] + 0.005);
      expect(b.maxZ, asset).toBeGreaterThanOrEqual(m.max[2] - 0.005);
    }
    // The gate: its pillars' bases inside FOOTPRINT, its banner masked, the star's disc in front of the keystone.
    const g = ASSETS.district_gate;
    expect(g.mask).not.toBeNull();
    let masked = 0;
    let lowest = Infinity;
    for (let i = 0; i < g.vertexCount; i++) {
      const y = g.positions[i * 3 + 1];
      if (g.mask![i] > 0) {
        masked++;
        lowest = Math.min(lowest, y);
      }
      if (y < 0.3) expect(Math.abs(Math.abs(g.positions[i * 3]) - FOOTPRINT.gatePillarX)).toBeLessThanOrEqual(FOOTPRINT.gatePillarRadius + 0.01);
    }
    expect(masked).toBeGreaterThan(100);
    expect(lowest).toBeGreaterThan(1.9);
    expect(GATE_STAR.z).toBeLessThanOrEqual(g.max[2]);
    expect(GATE_STAR.y + GATE_STAR.radius).toBeLessThan(g.max[1]);
  });

  it('the converter round-trips its own output and refuses a GLB that breaks the contract', () => {
    expect(CONVERTER_VERSION).toBe(2);
    expect(MAX_TRIANGLES).toBe(PROP_MAX_TRIANGLES);
    expect(CONVERTER_LANDMARK_MAX).toBe(LANDMARK_MAX_TRIANGLES);
    for (const name of PROP_ASSET_NAMES) expect(PROPS[name].cap, name).toBe(propMaxTriangles(name));
    for (const name of PROP_ASSET_NAMES) {
      const a = decodeMlp(fileOf(name), name);
      const b = ASSETS[name];
      expect(a.vertexCount, name).toBe(b.vertexCount);
      expect(a.indexCount, name).toBe(b.indexCount);
    }
    // A minimal GLB: one triangle, two primitives (refused), then one with a node transform (refused).
    const glb = (gltf: object, bin: Buffer) => {
      const json = Buffer.from(JSON.stringify(gltf));
      const jpad = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
      const bpad = Buffer.concat([bin, Buffer.alloc((4 - (bin.length % 4)) % 4)]);
      const head = Buffer.alloc(12);
      head.writeUInt32LE(0x46546c67, 0);
      head.writeUInt32LE(2, 4);
      head.writeUInt32LE(12 + 8 + jpad.length + 8 + bpad.length, 8);
      const chunk = (b: Buffer, type: number) => {
        const h = Buffer.alloc(8);
        h.writeUInt32LE(b.length, 0);
        h.writeUInt32LE(type, 4);
        return Buffer.concat([h, b]);
      };
      return Buffer.concat([head, chunk(jpad, 0x4e4f534a), chunk(bpad, 0x004e4942)]);
    };
    const pos = Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer);
    const nor = Buffer.from(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]).buffer);
    const col = Buffer.from(new Uint16Array([65535, 0, 0, 65535, 0, 65535, 0, 65535, 0, 0, 65535, 65535]).buffer);
    const idx = Buffer.from(new Uint16Array([0, 1, 2, 0]).buffer);
    const bin = Buffer.concat([pos, nor, col, idx]);
    const base = {
      asset: { version: '2.0' },
      buffers: [{ byteLength: bin.length }],
      bufferViews: [
        { buffer: 0, byteOffset: 0, byteLength: 36 },
        { buffer: 0, byteOffset: 36, byteLength: 36 },
        { buffer: 0, byteOffset: 72, byteLength: 24 },
        { buffer: 0, byteOffset: 96, byteLength: 6 },
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] },
        { bufferView: 1, componentType: 5126, count: 3, type: 'VEC3' },
        { bufferView: 2, componentType: 5123, normalized: true, count: 3, type: 'VEC4' },
        { bufferView: 3, componentType: 5123, count: 3, type: 'SCALAR' },
      ],
      materials: [{}],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 }, indices: 3, material: 0, mode: 4 }] }],
      nodes: [{ mesh: 0 }],
      scenes: [{ nodes: [0] }],
    };
    const ok = convert(glb(base, bin), 'ok');
    expect(decodeMlp(ok.buf, 'ok').indexCount).toBe(3);
    const twoPrims = { ...base, meshes: [{ primitives: [base.meshes[0].primitives[0], base.meshes[0].primitives[0]] }] };
    expect(() => convert(glb(twoPrims, bin), 'two')).toThrow();
    const moved = { ...base, nodes: [{ mesh: 0, translation: [1, 0, 0] }] };
    expect(() => convert(glb(moved, bin), 'moved')).toThrow();
    const twoMaterials = { ...base, materials: [{}, {}] };
    expect(() => convert(glb(twoMaterials, bin), 'materials')).toThrow();
    const badBounds = { ...base, accessors: [{ ...base.accessors[0], max: [2, 1, 0] }, ...base.accessors.slice(1)] };
    expect(() => convert(glb(badBounds, bin), 'bounds')).toThrow();
    // Textured: TEXCOORD_0 in place of COLOR_0 and a base colour texture; the UVs round-trip, colours come out white.
    const uvBin = Buffer.concat([pos, nor, Buffer.from(new Float32Array([0, 0, 1, 0, 0.25, 1]).buffer), idx]);
    const textured = {
      ...base,
      buffers: [{ byteLength: uvBin.length }],
      bufferViews: [base.bufferViews[0], base.bufferViews[1], { buffer: 0, byteOffset: 72, byteLength: 24 }, base.bufferViews[3]],
      accessors: [base.accessors[0], base.accessors[1], { bufferView: 2, componentType: 5126, count: 3, type: 'VEC2' }, base.accessors[3]],
      materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0, mode: 4 }] }],
    };
    const t = decodeMlp(convert(glb(textured, uvBin), 'tex', { texture: true }).buf, 'tex');
    expect(Array.from(t.uvs!).map((v) => Math.round(v * 1e4) / 1e4)).toEqual([0, 0, 1, 0, 0.25, 1]);
    expect(Array.from(t.colors)).toEqual(Array(9).fill(1));
    expect(decodeProp(convert(glb(textured, uvBin), 'tex', { texture: true }).buf, 'tex').uvs).not.toBeNull();
    // A textured prop without its texture, or with a UV past 1, or a vertex-colour GLB passed as textured, is refused.
    expect(() => convert(glb({ ...textured, materials: [{}] }, uvBin), 'tex', { texture: true })).toThrow(/no base colour texture/);
    const farUv = Buffer.concat([pos, nor, Buffer.from(new Float32Array([0, 0, 1.5, 0, 0.25, 1]).buffer), idx]);
    expect(() => convert(glb(textured, farUv), 'tex', { texture: true })).toThrow(/out of 0\.\.1/);
    expect(() => convert(glb(base, bin), 'tex', { texture: true })).toThrow(/attributes/);
    // The gate's kind: textured, with COLOR_0 whose red marks the cloth. The colours still come out white, so only the mark can tell.
    const marks = Buffer.from(new Uint16Array([65535, 0, 0, 65535, 0, 0, 0, 65535, 65535, 0, 0, 65535]).buffer);
    const clothBin = Buffer.concat([uvBin.subarray(0, 96), marks, idx]);
    const cloth = {
      ...textured,
      buffers: [{ byteLength: clothBin.length }],
      bufferViews: [...textured.bufferViews.slice(0, 3), { buffer: 0, byteOffset: 96, byteLength: 24 }, { buffer: 0, byteOffset: 120, byteLength: 6 }],
      accessors: [...textured.accessors.slice(0, 3), base.accessors[2], { ...base.accessors[3], bufferView: 4 }].map((a, i) => (i === 3 ? { ...a, bufferView: 3 } : a)),
      meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2, COLOR_0: 3 }, indices: 4, material: 0, mode: 4 }] }],
    };
    const c = decodeMlp(convert(glb(cloth, clothBin), 'cloth', { texture: true, mask: 'banner' }).buf, 'cloth');
    expect(Array.from(c.mask!)).toEqual([255, 0, 255]);
    expect(Array.from(c.colors)).toEqual(Array(9).fill(1));
    expect(() => convert(glb(textured, uvBin), 'cloth', { texture: true, mask: 'banner' })).toThrow(/attributes/);
    // A landmark's cap is 20,000; a kit shape's 5,000 (the converter's per-prop cap).
    expect(() => convert(glb(base, bin), 'ok', { cap: 0 })).toThrow(/over the 0 cap/);
  });
});

describe('G3.2 placement', () => {
  it('is deterministic, and every city gets at least 12 props', () => {
    for (const c of CITIES) {
      const again = placeProps(c, GROUNDS.get(c.id)!, hasArt(c));
      expect(JSON.stringify(again), c.id).toBe(JSON.stringify(placed.get(c.id)));
      const p = placed.get(c.id)!;
      const n = p.lamps.length + p.gates.length + p.crumbs.length + p.pylons.length + (p.landmark ? 1 : 0);
      expect(n, c.id).toBeGreaterThanOrEqual(12);
    }
  });

  it('the synthetic no-art city has exactly 16 pylons with one gold north marker, and no landmark', () => {
    const p = placed.get(FUTURE_CITY.id)!;
    expect(p.landmark).toBeNull();
    expect(p.pylons).toHaveLength(PYLON_COUNT);
    const gold = p.pylons.filter((y) => y.gold);
    expect(gold).toHaveLength(1);
    // North is -z: the gold one is the farthest north, straight north of the ring's middle.
    const cx = p.pylons.reduce((a, y) => a + y.x, 0) / p.pylons.length;
    expect(gold[0].z).toBe(Math.min(...p.pylons.map((y) => y.z)));
    expect(Math.abs(gold[0].x - cx)).toBeLessThan(1e-6);
    for (const y of p.pylons) {
      expect(y.height!).toBeGreaterThanOrEqual(4);
      expect(y.height!).toBeLessThanOrEqual(9);
    }
    // Cities with art have no pylons.
    for (const c of CITIES) if (hasArt(c)) expect(placed.get(c.id)!.pylons, c.id).toHaveLength(0);
  });

  it('every city with art has its landmark placed by the rules', () => {
    for (const c of CITIES) {
      if (!hasArt(c)) continue;
      const spot = LANDMARKS[c.id];
      expect(spot, c.id).toBeDefined();
      expect(landmarkProblems(c, GROUNDS.get(c.id)!, spot), c.id).toEqual([]);
      const lm = placed.get(c.id)!.landmark;
      expect(lm?.asset, c.id).toBe(spot.asset);
      expect(ASSETS[spot.asset].indexCount / 3, c.id).toBeLessThanOrEqual(propMaxTriangles(spot.asset));
      if (c.id === 'world_4') {
        // G3 brief: Accra's canoe sits 25-35° to the route segment alongside it.
        const r = routeFor(c);
        let bestSeg = 0;
        let bestD = Infinity;
        for (let i = 0; i + 1 < r.points.length; i++) {
          const a = r.points[i];
          const b = r.points[i + 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const len2 = dx * dx + dz * dz || 1;
          const t = Math.max(0, Math.min(1, ((spot.x - a.x) * dx + (spot.z - a.z) * dz) / len2));
          const d = Math.hypot(spot.x - (a.x + dx * t), spot.z - (a.z + dz * t));
          if (d < bestD) {
            bestD = d;
            bestSeg = i;
          }
        }
        const a = r.points[bestSeg];
        const b = r.points[bestSeg + 1];
        const segLen = Math.hypot(b.x - a.x, b.z - a.z) || 1;
        const rdx = (b.x - a.x) / segLen;
        const rdz = (b.z - a.z) / segLen;
        // Canoe local +x axis in world space: (cos(yaw), -sin(yaw)).
        const cdx = Math.cos(spot.yaw);
        const cdz = -Math.sin(spot.yaw);
        const deg = (Math.acos(Math.min(1, Math.abs(rdx * cdx + rdz * cdz))) * 180) / Math.PI;
        expect(deg, 'world_4 canoe route angle (deg)').toBeGreaterThanOrEqual(25);
        expect(deg, 'world_4 canoe route angle (deg)').toBeLessThanOrEqual(35);
      }
    }
  }, 120000);

  it('kit props keep 1.2 m from the route, spawns, colony rings and domes, clear alley mouths and walls, and stand where they should', () => {
    const colRingR = COLONY_RING_DIAMETER_M / 2;
    for (const c of CITIES) {
      const p = placed.get(c.id)!;
      const ground = GROUNDS.get(c.id)!;
      const spawns = [c.probeSpawn, ...c.sucroseSpawns.map((s) => s.pos), ...c.salivaSprings, ...c.beaconDropSlots];
      const alleys = c.interdentalAlleys.flatMap((a) => [a.endpointA, a.endpointB]);
      const walls = [...c.wallBoxes, ...buildAlleyWalls(c)];
      const checkCircle = (tag: string, x: number, z: number, r: number) => {
        expect(routeDistance(p.route, x, z) - r, `${tag} route`).toBeGreaterThanOrEqual(KIT_CLEARANCE_M - 1e-6);
        for (const s of spawns) expect(Math.hypot(x - s.x, z - s.z) - r, `${tag} spawn`).toBeGreaterThanOrEqual(KIT_CLEARANCE_M - 1e-6);
        for (const s of c.commensalSiteSpawns) expect(Math.hypot(x - s.pos.x, z - s.pos.z) - r - colRingR, `${tag} colony`).toBeGreaterThanOrEqual(KIT_CLEARANCE_M - 1e-6);
        for (const d of c.epsDomes ?? []) expect(Math.hypot(x - d.cx, z - d.cz) - r - d.radius, `${tag} dome`).toBeGreaterThanOrEqual(KIT_CLEARANCE_M - 1e-6);
        for (const e of alleys) expect(Math.hypot(x - e.x, z - e.z) - r, `${tag} alley`).toBeGreaterThanOrEqual(FLOSS_ZIP_ENTRY_DIST - 1e-6);
        for (const w of walls) expect(circleIntersectsAABB(x, z, r, w), `${tag} wall`).toBe(false);
      };
      for (const l of p.lamps) {
        checkCircle(`${c.id} ${l.id}`, l.x, l.z, FOOTPRINT.lampRadius * l.scale);
        expect(l.district, `${c.id} ${l.id}`).toBeGreaterThanOrEqual(0);
      }
      for (const g of p.gates) {
        const across = { x: Math.cos(g.yaw), z: -Math.sin(g.yaw) };
        for (const s of [1, -1]) {
          const px = g.x + across.x * FOOTPRINT.gatePillarX * g.scale * s;
          const pz = g.z + across.z * FOOTPRINT.gatePillarX * g.scale * s;
          checkCircle(`${c.id} ${g.id}`, px, pz, FOOTPRINT.gatePillarRadius * g.scale);
        }
        // The route passes through its opening.
        expect(routeDistance(p.route, g.x, g.z), `${c.id} ${g.id}`).toBeLessThan(1e-6);
      }
      for (const k of p.crumbs) {
        checkCircle(`${c.id} ${k.id}`, k.x, k.z, FOOTPRINT.crumbRadius * k.scale);
        expect(ground.density(k.x, k.z), `${c.id} ${k.id}`).toBeGreaterThanOrEqual(0.7);
        expect(k.scale).toBeGreaterThanOrEqual(2.2);
        expect(k.scale).toBeLessThanOrEqual(2.5);
      }
    }
  });

  it('every campaign city places gates on its district crossings with distinct entered districts and legal border positions', () => {
    const expected: Record<string, number[]> = {
      world_1: [1, 2],
      world_2: [0, 1],
      world_3: [0, 2],
      world_4: [1, 2],
      world_5: [0, 1],
      world_6: [0, 2],
      world_7: [1, 2],
      // The upper Prism chamber has a spring and a dome at the entry. No legal pillars
      // fit between those and the wall. Leave the mouth open and mark the lower exit.
      world_8: [2],
      pulp_rescue: [],
      future_city: [1],
    };
    // Cities whose route drives across every district border place every gate right on the border (0.00 m);
    // Walled borders crossed by Floss alleys need room for the zip. Their gates stand inside the entered
    // district right past the alley exit (<= 5.0 m from the border).
    const walledZipCities = new Set(['world_2', 'world_6', 'world_8']);
    for (const c of CITIES) {
      const gates = placed.get(c.id)!.gates;
      const districts = gates.map((g) => g.district).sort((a, b) => a - b);
      expect(districts, c.id).toEqual(expected[c.id]);
      // Map each entered district to its OWN actual border crossing along the authored route.
      const route = routeFor(c);
      const crossingByDistrict = new Map<number, number>();
      for (let d = 0; d + 1 < c.districts.length; d++) {
        const border = c.districts[d].bounds.maxX;
        if (Math.abs(c.districts[d + 1].bounds.minX - border) > 1e-6) continue;
        for (let i = 0; i + 1 < route.points.length; i++) {
          const a = route.points[i];
          const b = route.points[i + 1];
          if ((a.x - border) * (b.x - border) >= 0) continue;
          const entered = b.x > a.x ? d + 1 : d;
          crossingByDistrict.set(entered, border);
          break;
        }
      }
      for (const g of gates) {
        const bounds = c.districts[g.district].bounds;
        const ownBorder = crossingByDistrict.get(g.district);
        expect(ownBorder, `${c.id} ${g.id} own border`).toBeDefined();
        if (walledZipCities.has(c.id)) {
          // Strict interior of the entered district, within 5.0 m of its OWN crossing border.
          expect(g.x, `${c.id} ${g.id} strictly inside d${g.district}`).toBeGreaterThan(bounds.minX + 1e-6);
          expect(g.x, `${c.id} ${g.id} strictly inside d${g.district}`).toBeLessThan(bounds.maxX - 1e-6);
          expect(Math.abs(g.x - ownBorder!), `${c.id} ${g.id} near own border ${ownBorder}`).toBeLessThanOrEqual(5.0);
        } else {
          expect(Math.abs(g.x - ownBorder!), `${c.id} ${g.id} exact own border ${ownBorder}`).toBeLessThan(0.01);
        }
      }
    }
  });
});

describe('G3.2 the drawn props', () => {
  const shared = () => ({ matcap: new THREE.Texture(), depthCue: { value: new THREE.Vector2(25, 0.03) }, tint: new THREE.Color(1, 1, 1) });

  it('the shared star is a five-point star with 10 outline points, readable from both faces, its arms folded so they catch the light', () => {
    const g = starPropGeometry();
    const pos = g.getAttribute('position');
    const nor = g.getAttribute('normal');
    const outline = { front: new Set<string>(), back: new Set<string>() };
    const facets: THREE.Vector3[] = [];
    const [a, b, c, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < pos.count; i += 3) {
      n.fromBufferAttribute(nor, i);
      a.fromBufferAttribute(pos, i);
      b.fromBufferAttribute(pos, i + 1);
      c.fromBufferAttribute(pos, i + 2);
      // Every triangle is lit as it lies: its stored normal is its own, and it faces outward.
      expect(b.clone().sub(a).cross(c.clone().sub(a)).normalize().dot(n)).toBeCloseTo(1, 5);
      if (Math.abs(n.z) < 1e-6) continue;
      const side = n.z > 0 ? outline.front : outline.back;
      for (const p of [a, b, c]) if (Math.hypot(p.x, p.y) > 1e-6) side.add(`${p.x.toFixed(4)},${p.y.toFixed(4)}`);
      if (n.z > 0) facets.push(n.clone());
    }
    for (const side of [outline.front, outline.back]) {
      expect(side.size).toBe(10);
      const radii = [...side].map((k) => Math.hypot(...(k.split(',').map(Number) as [number, number])));
      expect(radii.filter((r) => Math.abs(r - 1) < 1e-3)).toHaveLength(5);
      expect(radii.filter((r) => Math.abs(r - STAR_INNER) < 1e-3)).toHaveLength(5);
    }
    expect(facets).toHaveLength(10);
    facets.forEach((f, i) => expect(f.dot(facets[(i + 1) % 10])).toBeLessThan(0.95));
  });

  it('the static batch keeps every object’s span, and omit() leaves exactly one out of the submitted triangles', () => {
    const c = PLAYABLE_CARTRIDGES.world_1 ?? CITIES[0];
    const props = new StreetProps(c, ASSETS, placed.get(c.id)!, shared());
    const total = props.objects.reduce((a, o) => a + o.count, 0) / 3;
    expect(batchTriangles(props)).toBe(total);
    expect(props.objects.some((o) => o.kind === 'landmark')).toBe(true);
    const ids = new Set(props.objects.map((o) => o.id));
    expect(ids.size).toBe(props.objects.length);
    const lm = props.objects.find((o) => o.kind === 'landmark')!;
    expect(omitBatchObject(props, 'landmark')).toBe(true);
    expect(batchTriangles(props)).toBe(total - lm.count / 3);
    // The rest are drawn as they were: the active indices are the full spans of every other object, in order.
    const index = props.batch!.geometry.getIndex()!.array;
    let at = 0;
    const full = props.objects.flatMap((o) => (o.id === 'landmark' ? [] : [o]));
    for (const o of full) at += o.count;
    expect(props.batch!.geometry.drawRange.count).toBe(at);
    expect(index.length).toBeGreaterThanOrEqual(at);
    expect(omitBatchObject(props, 'nothing-here')).toBe(false);
    expect(omitBatchObject(props, null)).toBe(true);
    expect(batchTriangles(props)).toBe(total);
    props.dispose();
  });

  it('a seal lights only that district’s bulbs and stars only its gate; Reduce Motion lights them at once and stops an active seal immediately', () => {
    const c = PLAYABLE_CARTRIDGES.world_3 ?? CITIES[0];
    const p = placed.get(c.id)!;
    expect(p.gates.length).toBeGreaterThan(0);
    const props = new StreetProps(c, ASSETS, p, shared());
    props.setCab(true, 1);
    const grid = { gridW: 1, gridH: 1, density: [1], rgbaBuffer: [0, 0, 0, 255] };
    const d = p.gates[0].district;
    const eye = { x: p.gates[0].x, y: 1, z: p.gates[0].z };
    const frame = (t: number, rm: boolean) => ({ nowSec: t, eye, reducedMotion: rm, grid, sealStartSec: Object.assign([], { [d]: 10 }), metresPerUnit: 1 });
    props.update(frame(10, false));
    const inD = p.lamps.map((l, i) => [l, i] as const).filter(([l]) => l.district === d);
    const notD = p.lamps.map((l, i) => [l, i] as const).filter(([l]) => l.district !== d);
    expect(inD.length).toBeGreaterThan(1);
    expect(notD.length).toBeGreaterThan(0);
    // At the seal's start only the first lamp of the run is lit; the rest follow along the kerb.
    expect(inD.filter(([, i]) => props.lit[i]).length).toBe(1);
    props.update(frame(10 + 0.15 * inD.length + 0.01, false));
    expect(inD.every(([, i]) => props.lit[i])).toBe(true);
    expect(notD.some(([, i]) => props.lit[i])).toBe(false);
    const gateStars = props.live.filter((s) => s.group === 'gate');
    expect(gateStars.map((s) => s.owner).sort()).toEqual([`${p.gates[0].id}:front@${d}`, `${p.gates[0].id}:rear@${d}`].sort());
    expect(gateStars.every((s) => !s.billboard)).toBe(true);
    const glintOwners = new Set(props.live.filter((s) => s.group === 'glint').map((s) => s.owner));
    expect(glintOwners.size).toBeGreaterThan(1);
    for (const o of glintOwners) expect(inD.some(([l]) => l.id === o)).toBe(true);
    for (const s of props.live.filter((s) => s.group === 'glint')) expect(s.billboard).toBe(true);
    props.dispose();
    // Toggling Reduce Motion ON mid-seal immediately purges live travelling seal glints while keeping bulbs lit and gate star visible.
    const mid = new StreetProps(c, ASSETS, p, shared());
    mid.setCab(true, 1);
    mid.update(frame(10, false));
    expect(mid.live.filter((s) => s.group === 'glint').length).toBe(1);
    expect(mid.starMaterial.uniforms.uStill.value).toBe(0);
    mid.update(frame(10.1, true));
    expect(inD.every(([, i]) => mid.lit[i])).toBe(true);
    expect(mid.live.filter((s) => s.group === 'gate')).toHaveLength(2);
    expect(mid.live.filter((s) => s.group === 'glint')).toHaveLength(0);
    expect(mid.starMaterial.uniforms.uStill.value).toBe(1);
    // Cleaning glints while Reduce Motion is active are held still in the shader (uStill = 1).
    mid.glintsAt('mound-1', eye.x, 0, eye.z, GLINT_COLORS.mound, 10.1);
    mid.update(frame(10.2, true));
    expect(mid.live.filter((s) => s.group === 'glint')).toHaveLength(4);
    expect(mid.starMaterial.uniforms.uStill.value).toBe(1);
    mid.dispose();
    // Reduce Motion from the start: every bulb in the district at once, the gate's star, no glints.
    const still = new StreetProps(c, ASSETS, p, shared());
    still.setCab(true, 1);
    still.update(frame(10, true));
    expect(inD.every(([, i]) => still.lit[i])).toBe(true);
    expect(still.live.filter((s) => s.group === 'gate')).toHaveLength(2);
    still.update(frame(12, true));
    expect(still.live.filter((s) => s.group === 'glint')).toHaveLength(0);
    still.dispose();
  });

  it('submits static kit props (lamps and gates) within 24 m with 1 m exit hysteresis while keeping landmarks always submitted', () => {
    const c = PLAYABLE_CARTRIDGES.world_1 ?? CITIES[0];
    const p = placed.get(c.id)!;
    const props = new StreetProps(c, ASSETS, p, shared());
    props.setCab(true, 1);
    const grid = { gridW: 1, gridH: 1, density: [1], rgbaBuffer: [0, 0, 0, 255] };
    const fullTris = props.objects.reduce((a, o) => a + o.count, 0) / 3;
    props.update({ nowSec: 1, eye: { x: c.probeSpawn.x, y: 1, z: c.probeSpawn.z }, reducedMotion: false, grid, sealStartSec: [], metresPerUnit: 1 });
    const farLamps = props.objects.filter((o) => o.kind === 'lamp' && Math.hypot(o.x - c.probeSpawn.x, o.z - c.probeSpawn.z) > PROP_KIT_RANGE_M);
    expect(farLamps.length).toBeGreaterThan(0);
    expect(farLamps.every((o) => !o.inRange)).toBe(true);
    const lm = props.objects.find((o) => o.kind === 'landmark')!;
    expect(lm.inRange).toBe(true);
    const inRangeTris = props.objects.filter((o) => o.inRange).reduce((a, o) => a + o.count, 0) / 3;
    expect(batchTriangles(props)).toBe(inRangeTris);
    expect(batchTriangles(props)).toBeLessThan(fullTris);
    // Hysteresis: a lamp that enters within 24 m stays submitted at 24.5 m, and drops past 25 m.
    const probeLamp = props.objects.find((o) => o.kind === 'lamp')!;
    props.update({ nowSec: 2, eye: { x: probeLamp.x + 23.5, y: 1, z: probeLamp.z }, reducedMotion: false, grid, sealStartSec: [], metresPerUnit: 1 });
    expect(probeLamp.inRange).toBe(true);
    props.update({ nowSec: 3, eye: { x: probeLamp.x + 24.5, y: 1, z: probeLamp.z }, reducedMotion: false, grid, sealStartSec: [], metresPerUnit: 1 });
    expect(probeLamp.inRange).toBe(true);
    props.update({ nowSec: 4, eye: { x: probeLamp.x + 25.5, y: 1, z: probeLamp.z }, reducedMotion: false, grid, sealStartSec: [], metresPerUnit: 1 });
    expect(probeLamp.inRange).toBe(false);
    props.dispose();
  });

  it('a crumb pops only when its cell is scrubbed clean while shown; range, cap and city changes pop nothing', () => {
    const c = PLAYABLE_CARTRIDGES.world_1 ?? CITIES[0];
    const p = placed.get(c.id)!;
    const props = new StreetProps(c, ASSETS, p, shared());
    props.setCab(true, 1);
    const W = Math.ceil(c.worldWidth / CELL_SIZE);
    const H = Math.ceil(c.worldDepth / CELL_SIZE);
    const density = new Float32Array(W * H).fill(1);
    const grid = { gridW: W, gridH: H, density, rgbaBuffer: new Uint8Array(W * H * 4) };
    const k = p.crumbs[0];
    const eye = { x: k.x, y: 1, z: k.z + 2 };
    const frame = (e = eye) => ({ nowSec: 1, eye: e, reducedMotion: false, grid, sealStartSec: [], metresPerUnit: 1 });
    expect(props.update(frame())).toHaveLength(0);
    expect(drawnCrumbs(props).some((d) => d.id === k.id)).toBe(true);
    // Out of range: hidden, no pop.
    expect(props.update(frame({ x: k.x + 100, y: 1, z: k.z }))).toHaveLength(0);
    expect(drawnCrumbs(props).some((d) => d.id === k.id)).toBe(false);
    props.update(frame());
    // Scrubbed clean while shown: one pop at its cell, and it is gone.
    const cell = Math.floor(k.z / CELL_SIZE) * W + Math.floor(k.x / CELL_SIZE);
    density[cell] = 0.09;
    const pops = props.update(frame()).slice();
    expect(pops.map((q) => q.id)).toEqual([k.id]);
    expect(pops[0].cell).toBe(cell);
    expect(drawnCrumbs(props).some((d) => d.id === k.id)).toBe(false);
    expect(props.update(frame())).toHaveLength(0);
    // Leaving the cab (the city going) hides them all without a pop.
    density.fill(1);
    props.update(frame());
    props.setCab(false, 1);
    density.fill(0);
    expect(props.update(frame())).toHaveLength(0);
    props.dispose();
  });
});

describe('G3.2 crumb cap', () => {
  it('a crumb pushed out at the cap by nearer dirty ones goes quietly (no pop)', () => {
    const c = PLAYABLE_CARTRIDGES.world_1 ?? CITIES[0];
    const base = placed.get(c.id)!;
    const k0 = base.crumbs.find((k) => k.kind === 'crumbCubes')!;
    // More sugar cubes than the cap, in a row of distinct cells going away from the eye.
    const crumbs = Array.from({ length: CRUMB_CAP + 12 }, (_v, i) => ({ ...k0, id: `crumb-x${i}`, x: k0.x + 0.5 + i * 0.5 }));
    const props = new StreetProps(c, ASSETS, { ...base, crumbs }, { matcap: new THREE.Texture(), depthCue: { value: new THREE.Vector2(25, 0.03) }, tint: new THREE.Color(1, 1, 1) });
    props.setCab(true, 1);
    const W = Math.ceil(c.worldWidth / CELL_SIZE);
    const H = Math.ceil(c.worldDepth / CELL_SIZE);
    const density = new Float32Array(W * H).fill(1);
    const grid = { gridW: W, gridH: H, density, rgbaBuffer: new Uint8Array(W * H * 4) };
    const cellOf = (k: { x: number; z: number }) => Math.floor(k.z / CELL_SIZE) * W + Math.floor(k.x / CELL_SIZE);
    const eye = { x: k0.x, y: 1, z: k0.z };
    const frame = () => ({ nowSec: 1, eye, reducedMotion: false, grid, sealStartSec: [], metresPerUnit: 1 });
    // The nearest 12 not dirty enough to show (but not clean): the next CRUMB_CAP are shown.
    for (const k of crumbs.slice(0, 12)) density[cellOf(k)] = CRUMB_SHOW_DENSITY - 0.1;
    expect(props.update(frame())).toHaveLength(0);
    const first = new Set(drawnCrumbs(props).filter((d) => d.kind === 'crumbCubes').map((d) => d.id));
    expect(first.size).toBe(CRUMB_CAP);
    // The near ones turn dirty: they take the cap, the farthest shown are pushed out, their cells still dirty.
    for (const k of crumbs.slice(0, 12)) density[cellOf(k)] = 1;
    expect(props.update(frame())).toHaveLength(0);
    const now = new Set(drawnCrumbs(props).filter((d) => d.kind === 'crumbCubes').map((d) => d.id));
    expect(now.size).toBe(CRUMB_CAP);
    const evicted = [...first].filter((id) => !now.has(id));
    expect(evicted.length).toBe(12);
    expect(props.update(frame())).toHaveLength(0);
    props.dispose();
  });
});

describe('G3 QuestStage payoffs and city replacement', () => {
  it('deduplicates cleaning payoffs when a crumb and a mound share a cell, and clears bubbles on city replacement', async () => {
    const fetchLocal = (url: string) => {
      const name = PROP_ASSET_NAMES.find((n) => url.includes(n) && !(n === 'kerb_lamp' && url.includes('kerb_lamp_bulb')))!;
      const b = fileOf(name);
      return Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    };
    await loadPropAssets(fetchLocal);
    const stage = new QuestStage();
    const tokyo = PLAYABLE_CARTRIDGES.world_3;
    const city = stage.mount(tokyo, createDefaultSave());
    // Find a crumb in Tokyo that shares a cell with a mound site (cell 8658).
    const grid = city.session.grid;
    const crumb = city.props!.placed.crumbs.find((k) => {
      const cell = Math.floor(k.z / CELL_SIZE) * grid.gridW + Math.floor(k.x / CELL_SIZE);
      return cell === 8658;
    });
    expect(crumb).toBeDefined();
    const eye = { x: crumb!.x, y: 1.2, z: crumb!.z + 2 };
    const step = (nowSec: number) =>
      stage.update({ frameDt: 0.016, nowSec, view: 'cab', eye, seat: { x: eye.x, z: eye.z, heading: 0 }, metresPerUnit: 1, reducedMotion: false });
    step(10);
    // Confirm both the crumb and a mound are shown on cell 8658 before cleaning.
    expect(drawnCrumbs(city.props!).some((d) => d.id === crumb!.id)).toBe(true);
    expect(stage.mounds.drawn.some((m) => m.cell === 8658)).toBe(true);
    const bursts: Array<{ x: number; z: number; count: number; colorHex: number }> = [];
    const orig = stage.entities.spawnBurst.bind(stage.entities);
    stage.entities.spawnBurst = (params) => {
      bursts.push({ x: params.x, z: params.z, count: params.count, colorHex: params.colorHex });
      orig(params);
    };
    grid.density[8658] = 0.05;
    step(10.05);
    // Exactly one burst (sugar-gold crumb payoff), one glint group (4 glints), and one bubble group (4 bubbles).
    expect(bursts).toHaveLength(1);
    expect(bursts[0].colorHex).toBe(GLINT_COLORS.crumb);
    const glints = city.props!.live.filter((s) => s.group === 'glint');
    expect(glints).toHaveLength(4);
    expect(glints.every((g) => g.owner === crumb!.id && g.color === GLINT_COLORS.crumb)).toBe(true);
    expect(drawnMotes(stage.motes, eye, 10.35).filter((p) => p.kind === 'bubble')).toHaveLength(4);
    // Mounting a new city clears prior-city fresh-clean bubbles immediately.
    stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    expect(drawnMotes(stage.motes, eye, 10.35).filter((p) => p.kind === 'bubble')).toHaveLength(0);
    stage.dispose();
  });

  it('enabling Reduce Motion mid-seal immediately stops travel on already-live seal burst particles and purges seal glints', async () => {
    const fetchLocal = (url: string) => {
      const name = PROP_ASSET_NAMES.find((n) => url.includes(n) && !(n === 'kerb_lamp' && url.includes('kerb_lamp_bulb')))!;
      const b = fileOf(name);
      return Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
    };
    await loadPropAssets(fetchLocal);
    const stage = new QuestStage();
    const toronto = PLAYABLE_CARTRIDGES.world_1;
    const city = stage.mount(toronto, createDefaultSave());
    const gate = city.props!.placed.gates[0];
    const eye = { x: gate.x, y: 1.2, z: gate.z };
    const step = (nowSec: number, reducedMotion: boolean) =>
      stage.update({ frameDt: 0.016, nowSec, view: 'cab', eye, seat: { x: eye.x, z: eye.z, heading: 0 }, metresPerUnit: 1, reducedMotion });
    step(10, false);
    // Real district:sealed event under normal motion spawns 36 flying burst particles and starts seal glints.
    city.session.sealedDistricts[gate.district] = true;
    city.bus.emit('district:sealed', { districtIdx: gate.district, districtName: toronto.districts[gate.district].name, worldCleanRatio: 0.5 });
    const slots = (stage.entities as unknown as { particles: { active: boolean; ambient: boolean; still: boolean; x: number; y: number; z: number }[] }).particles;
    const snap = () => slots.map((p, i) => (p.active && !p.ambient ? { i, x: p.x, y: p.y, z: p.z, still: p.still } : null)).filter((x): x is { i: number; x: number; y: number; z: number; still: boolean } => x !== null);
    const beforeNormal = snap();
    expect(beforeNormal).toHaveLength(36);
    step(10.016, false);
    const afterNormal = snap();
    const normalTravel = Math.max(...afterNormal.map((p) => {
      const prev = beforeNormal.find((q) => q.i === p.i)!;
      return Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
    }));
    expect(normalTravel).toBeGreaterThan(0.05);
    expect(city.props!.live.filter((s) => s.group === 'glint').length).toBeGreaterThanOrEqual(1);
    // Flip Reduce Motion ON on the next frame: every live burst particle freezes BEFORE particle integration
    // (0 m travel on the VERY FIRST RM frame itself, and 0 m on subsequent RM frames) and glints purge.
    step(10.032, true);
    const atRm = snap();
    expect(atRm.length).toBe(36);
    expect(atRm.every((p) => p.still)).toBe(true);
    expect(city.props!.live.filter((s) => s.group === 'glint')).toHaveLength(0);
    const firstRmTravel = Math.max(...atRm.map((p) => {
      const prev = afterNormal.find((q) => q.i === p.i)!;
      return Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
    }));
    expect(firstRmTravel).toBe(0);
    step(10.048, true);
    step(10.064, true);
    const afterRm = snap();
    expect(afterRm.length).toBe(36);
    const rmTravel = Math.max(...afterRm.map((p) => {
      const prev = atRm.find((q) => q.i === p.i)!;
      return Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z);
    }));
    expect(rmTravel).toBe(0);
    stage.dispose();
  });
});
