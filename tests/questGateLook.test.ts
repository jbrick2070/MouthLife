import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CELL_SIZE } from '../src/config/gameConfig';
import { EventBus } from '../src/engine/EventBus';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import type { WorldCartridge } from '../src/engine/types';
import { decodeProp, PROP_ASSET_NAMES, type PropAssetName, type PropAssets } from '../src/quest/stage/propAssets';
import { FOOTPRINT, GATE_STAR, groundFromGrid, placeProps, type CityProps } from '../src/quest/stage/propPlacement';
import { modeFor } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

const fileOf = (name: PropAssetName) => readFileSync(join(__dirname, '../src/quest/assets/props', `${name}.mlp`));
const ASSETS = Object.fromEntries(PROP_ASSET_NAMES.map((n) => [n, decodeProp(fileOf(n), n)])) as unknown as PropAssets;
const GATE = ASSETS.district_gate;
const shared = () => ({ matcap: new THREE.Texture(), depthCue: { value: new THREE.Vector2(25, 0.03) }, tint: new THREE.Color(1, 1, 1) });

/** A city with its props where they stand at the start of play. */
function placedIn(city: WorldCartridge): CityProps {
  const save = createDefaultSave(1_700_000_000_000);
  const session = new WorldSession(new EventBus());
  session.loadCartridge(city, save, modeFor(city));
  session.grid.syncRgbaBuffer(session.chemistry, city.bChannelMode);
  session.setRunning(false);
  return placeProps(city, groundFromGrid((x, z) => sampleTerrainHeight(city, x, z), session.grid, CELL_SIZE), true);
}

describe('the district gate', () => {
  it('only its ribbon takes the city teal: everything masked hangs in the opening, and the arch above it does not', () => {
    let arch = 0;
    for (let i = 0; i < GATE.vertexCount; i++) {
      const [x, y, z] = [0, 1, 2].map((k) => GATE.positions[i * 3 + k]);
      if (GATE.mask![i] > 0) {
        expect(Math.abs(x)).toBeLessThan(0.95);
        expect(y).toBeLessThan(2.6);
        expect(Math.abs(z)).toBeLessThan(0.35);
      } else if (y > 1.95) arch++;
    }
    expect(arch).toBeGreaterThan(400);
  });

  it('its star has a free place in the middle of its ring, in front and behind', () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(GATE.positions, 3));
    g.setIndex(new THREE.BufferAttribute(GATE.indices, 1));
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
    const first = (x: number, y: number, from: number) => new THREE.Raycaster(new THREE.Vector3(x, y, from), new THREE.Vector3(0, 0, -Math.sign(from))).intersectObject(mesh)[0].point.z;
    let ring = 0;
    for (let a = 0.13; a < 2 * Math.PI; a += 0.3) {
      for (const r of [0.02, 0.12, GATE_STAR.radius]) {
        const [x, y] = [GATE_STAR.x + r * Math.cos(a), GATE_STAR.y + r * Math.sin(a)];
        // Just behind the star, so it neither sinks into the disc nor hangs in the air.
        expect(first(x, y, 3)).toBeLessThanOrEqual(GATE_STAR.z);
        expect(first(x, y, 3)).toBeGreaterThan(GATE_STAR.z - 0.03);
        expect(first(x, y, -3)).toBeGreaterThanOrEqual(GATE_STAR.rearZ);
        expect(first(x, y, -3)).toBeLessThan(GATE_STAR.rearZ + 0.03);
      }
      // The ring round it stands higher than the disc.
      if (first(GATE_STAR.x + 0.45 * Math.cos(a), GATE_STAR.y + 0.45 * Math.sin(a), 3) > GATE_STAR.z + 0.03) ring++;
    }
    expect(ring).toBe(21);
  });

  it('its two halves meet exactly: nothing ends a hair beside the middle', () => {
    let onIt = 0;
    for (let i = 0; i < GATE.vertexCount; i++) {
      const x = Math.abs(GATE.positions[i * 3]);
      // The file keeps places to 0.06 mm.
      if (x < 0.0001) onIt++;
      else expect(x).toBeGreaterThan(0.01);
    }
    expect(onIt).toBeGreaterThan(20);
  });

  it('looks outwards on every side, stands symmetrically and stays within the triangles Tokyo has for it', () => {
    expect(GATE.indexCount / 3).toBeLessThanOrEqual(3500);
    expect(GATE.min[0]).toBeCloseTo(-GATE.max[0], 2);
    const p = (i: number) => new THREE.Vector3().fromArray(GATE.positions, i * 3);
    let front = 0;
    for (let t = 0; t < GATE.indexCount; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => p(GATE.indices[t + k]));
      const n = b.clone().sub(a).cross(c.clone().sub(a));
      if (n.length() < 1e-7) continue;
      n.normalize();
      const mid = a.clone().add(b).add(c).divideScalar(3);
      const drawn = new THREE.Vector3().fromArray(GATE.normals, GATE.indices[t] * 3);
      expect(n.dot(drawn)).toBeGreaterThan(-0.2);
      // The arch's painted faces, front and back; the pillars' sides.
      if (mid.y > 2.1 && mid.y < 2.7 && Math.abs(mid.x) > 1.05 && Math.abs(mid.x) < 1.45 && Math.abs(n.z) > 0.8) {
        expect(Math.sign(n.z)).toBe(Math.sign(mid.z));
        front++;
      }
      if (mid.y > 0.6 && mid.y < 1.5) expect(n.x * (mid.x - Math.sign(mid.x) * FOOTPRINT.gatePillarX) + n.z * mid.z).toBeGreaterThan(0);
    }
    expect(front).toBeGreaterThan(8);
  });
});

describe('the gate’s picture', () => {
  // Each test starts with the module as at launch: the picture is decoded once in an app's life.
  let look: typeof import('../src/quest/stage/gateLook');
  let street: typeof import('../src/quest/stage/streetProps');
  beforeEach(async () => {
    vi.resetModules();
    look = await import('../src/quest/stage/gateLook');
    street = await import('../src/quest/stage/streetProps');
  });
  const city = PLAYABLE_CARTRIDGES.world_1;

  it('is decoded once, reaches props that are already standing, and stays open when their city goes', async () => {
    const props = new street.StreetProps(city, ASSETS, placedIn(city), shared());
    const close = vi.fn();
    const image = { width: 4, height: 4, close } as unknown as ImageBitmap;
    const decode = vi.fn(() => Promise.resolve(image));
    await Promise.all([look.loadGatePicture(ASSETS, 4, decode), look.loadGatePicture(ASSETS, 4, decode)]);
    expect(decode).toHaveBeenCalledTimes(1);
    expect(decode).toHaveBeenCalledWith(GATE, 'district_gate');
    const map = props.material.uniforms.uGate.value as THREE.Texture;
    expect(map.image).toBe(image);
    expect([map.flipY, map.colorSpace, map.anisotropy, map.generateMipmaps]).toEqual([false, THREE.SRGBColorSpace, 4, true]);
    props.dispose();
    expect(close).not.toHaveBeenCalled();
    const next = new street.StreetProps(PLAYABLE_CARTRIDGES.world_2, ASSETS, placedIn(PLAYABLE_CARTRIDGES.world_2), shared());
    expect(next.material.uniforms.uGate.value).toBe(map);
    next.dispose();
  });

  it('whose file failed is asked for again at a fresh warm-up, and kept once it is there', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const image = { width: 4, height: 4, close: vi.fn() } as unknown as ImageBitmap;
    const gate: typeof GATE = { ...GATE, picture: null };
    const assets = { ...ASSETS, district_gate: gate };
    let down = true;
    const fetcher = vi.fn(async () => {
      if (down) throw new Error('offline');
      return new ArrayBuffer(4);
    });
    const decode = vi.fn((mesh: typeof GATE) => Promise.resolve(mesh.picture ? image : null));
    await look.loadGatePicture(assets, 4, decode);
    expect(fetcher).not.toHaveBeenCalled();
    await look.retryGatePicture(assets, 4, decode, fetcher);
    down = false;
    await Promise.all([look.retryGatePicture(assets, 4, decode, fetcher), look.retryGatePicture(assets, 4, decode, fetcher)]);
    await look.retryGatePicture(assets, 4, decode, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(look.GATE_MAP.value.image).toBe(image);
  });

  it('that fails leaves the gates plain ivory, not white', async () => {
    await look.loadGatePicture(ASSETS, 4, () => Promise.resolve(null));
    const image = look.GATE_MAP.value.image as { data: Uint8Array; width: number };
    expect(image.width).toBe(1);
    expect(Math.max(...image.data.slice(0, 3))).toBeLessThan(200);
  });

  it('is told from the landmark’s by u: a gate’s starts at 2, a landmark’s ends at 1, a plain shape’s is below 0', () => {
    const props = new street.StreetProps(city, ASSETS, placedIn(city), shared());
    const uv = props.batch!.geometry.getAttribute('aUv');
    const index = props.fullIndex!;
    const seen = new Set<string>();
    for (const o of props.objects) {
      seen.add(o.kind);
      let [low, high] = [Infinity, -Infinity];
      for (let i = o.start; i < o.start + o.count; i++) {
        low = Math.min(low, uv.getX(index[i]));
        high = Math.max(high, uv.getX(index[i]));
      }
      const [from, to] = o.kind === 'gate' ? [look.GATE_U, look.GATE_U + 1] : o.kind === 'landmark' ? [0, 1] : [-1, -1];
      expect(low, o.id).toBeGreaterThanOrEqual(from);
      expect(high, o.id).toBeLessThanOrEqual(to);
    }
    expect([...seen]).toEqual(expect.arrayContaining(['gate', 'lamp', 'landmark']));
    // The shader's own line between the two pictures lies between them.
    const line = Number(/step\(([\d.]+), vUv\.x\)/.exec(props.material.fragmentShader.slice(props.material.fragmentShader.indexOf('float gate')))![1]);
    expect(line).toBeGreaterThan(1);
    expect(line).toBeLessThan(look.GATE_U);
    props.dispose();
  });
});
