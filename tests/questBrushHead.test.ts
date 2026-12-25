import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BRUSH_COLLAR } from '../src/quest/cockpit/brushHead';
import { CabShell } from '../src/quest/cockpit/CabShell';
import { MATCAP_PX, matcapPixels } from '../src/quest/cockpit/cabMaterials';
import { buildMeshyBoomGeometry, type VrCabModelSet } from '../src/quest/cockpit/vrCabModels';
import { decodeProp, type PropMesh } from '../src/quest/stage/propAssets';

// Graphics night, lane B1: the head of HYDRA-1's toothbrush (src/quest/cockpit/brushHead.ts). Its model file,
// how it stands on the bristles and how the boom's neck meets it, and its own light, which may not burn out.

function model(name: string): PropMesh {
  const raw = readFileSync(resolve(__dirname, `../src/quest/assets/vr/${name}.mlp`));
  return decodeProp(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, name);
}

function modelSet(texture: THREE.Texture | null = null): VrCabModelSet {
  const boom = model('vr_cab_boom');
  return {
    glove: boom,
    stick: boom,
    lever: boom,
    boom,
    gloveTexture: null,
    stickTexture: null,
    leverTexture: null,
    boomTexture: texture,
    brushHead: model('vr_cab_brush_head'),
    brushHeadTexture: texture,
  };
}

/** A brush's turn as the pose gives it: x ahead (at `yaw`), tipped by `pitch` and `roll`. */
const turned = (yaw: number, pitch = 0, roll = 0): THREE.Quaternion => new THREE.Quaternion().setFromEuler(new THREE.Euler(roll, -yaw, pitch, 'YZX'));

const boxOf = (mesh: THREE.Mesh): THREE.Box3 => new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as THREE.BufferAttribute);

describe('the brush head’s model', () => {
  it('is a chunky head of about 3,000 triangles: 0.62 m wide, at most 0.12 m thick, its underside at the bristles’ roots', () => {
    const shell = new CabShell();
    shell.attachBoomModel(modelSet());
    const g = shell.head.geometry;
    const triangles = g.getIndex()!.count / 3;
    expect(triangles).toBeGreaterThan(2000);
    expect(triangles).toBeLessThanOrEqual(3200);
    // The head itself: what lies ahead of the shoulders that lead to the collar.
    const p = g.getAttribute('position');
    const pad = new THREE.Box3();
    const at = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) if (at.fromBufferAttribute(p, i).z < 0.1) pad.expandByPoint(at);
    expect(pad.max.x - pad.min.x).toBeCloseTo(0.62, 1);
    expect(pad.max.y - pad.min.y).toBeLessThanOrEqual(0.125);
    expect(Math.abs(pad.min.y)).toBeLessThan(0.02);
    expect(pad.min.z).toBeCloseTo(-0.18, 1);
    // It is the same on both sides, and its collar reaches back to the neck.
    expect(pad.max.x + pad.min.x).toBeCloseTo(0, 2);
    expect(boxOf(shell.head).max.z).toBeGreaterThan(BRUSH_COLLAR.z);
    shell.dispose();
  });

  it('has a stand-in of the same size when its file does not load, and the boom keeps its own end then', () => {
    const shell = new CabShell();
    const size = boxOf(shell.head).getSize(new THREE.Vector3());
    expect(size.x).toBeCloseTo(0.62, 2);
    expect(size.z).toBeCloseTo(0.36, 2);
    expect(size.y).toBeLessThanOrEqual(0.12);
    const plain = shell.head.geometry;
    shell.attachBoomModel({ ...modelSet(), brushHead: null, brushHeadTexture: null });
    expect(shell.head.geometry).toBe(plain);
    const boom = buildMeshyBoomGeometry(model('vr_cab_boom'));
    expect(shell.boom.geometry.getIndex()!.count).toBe(boom.getIndex()!.count);
    shell.dispose();
  });
});

describe('the head on the bristles, the neck in its collar', () => {
  it('has the boom end inside the stand-in too, however the brush turns, until the modelled head is on', () => {
    const shell = new CabShell();
    const end = () => {
      shell.group.updateMatrixWorld(true);
      return shell.boom.localToWorld(new THREE.Vector3(0, 0.5, 0));
    };
    /** Every way out of the head meets its skin once. */
    const inside = (at: THREE.Vector3): boolean => {
      const skin = new THREE.Mesh(shell.head.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      skin.matrixWorld.copy(shell.head.matrixWorld);
      return [[1, 0.1, 0.2], [-1, 0.2, 0.1], [0.1, 1, 0.2], [0.2, -1, 0.1], [0.1, 0.2, 1], [0.2, 0.1, -1]].every((d) => {
        const hits = new THREE.Raycaster(at, new THREE.Vector3(...d).normalize()).intersectObject(skin);
        return new Set(hits.map((h) => h.distance.toFixed(5))).size === 1;
      });
    };
    const place = () => {
      for (const [yaw, pitch, roll] of [[-0.6, 0, 0], [0, 0.35, 0], [0.35, -0.35, 0.28]]) {
        shell.setBrush(new THREE.Vector3(0.1, -0.95, -1.1), turned(-Math.PI / 2 + yaw, pitch, roll));
        expect(inside(end()), `turned ${yaw}`).toBe(true);
      }
    };
    place();
    // The boom's model came, the head's did not.
    shell.attachBoomModel({ ...modelSet(), brushHead: null, brushHeadTexture: null });
    place();
    shell.dispose();
  });

  it('stands on the bristles’ roots, looks the way the brush looks, and the boom’s end is in its collar however the brush turns', () => {
    const shell = new CabShell();
    shell.attachBoomModel(modelSet());
    // The cab somewhere on the board, turned, and not at a scale of one.
    const cab = new THREE.Group();
    cab.position.set(18, 1.9, 7);
    cab.rotation.y = 0.8;
    cab.scale.setScalar(1.25);
    cab.add(shell.group);
    cab.updateMatrixWorld(true);
    const heading = Math.PI / 2 + 0.8; // where the cab looks (0 is along +x), as the sim counts it
    let checked = 0;
    for (const off of [-0.6, 0, 0.35]) {
      for (const [pitch, roll] of [[0, 0], [0.35, 0], [-0.35, 0.28], [0.2, -0.28]]) {
        const turn = turned(-heading + off, pitch, roll);
        const root = cab.localToWorld(new THREE.Vector3(0.1, -0.95, -1.1));
        shell.setBrush(root, turn);
        shell.group.updateMatrixWorld(true);
        const middle = new THREE.Vector3().setFromMatrixPosition(shell.head.matrixWorld);
        expect(middle.distanceTo(root)).toBeLessThan(1e-5);
        // −z is ahead in the head's own frame, +x is ahead in the pose's.
        const ahead = new THREE.Vector3(0, 0, -1).transformDirection(shell.head.matrixWorld);
        expect(ahead.dot(new THREE.Vector3(1, 0, 0).applyQuaternion(turn))).toBeCloseTo(1, 5);
        const up = new THREE.Vector3(0, 1, 0).transformDirection(shell.head.matrixWorld);
        expect(up.dot(new THREE.Vector3(0, 1, 0).applyQuaternion(turn))).toBeCloseTo(1, 5);
        const collar = shell.head.localToWorld(BRUSH_COLLAR.clone());
        const end = shell.boom.localToWorld(new THREE.Vector3(0, 0.5, 0));
        expect(end.distanceTo(collar)).toBeLessThan(1e-4);
        checked++;
      }
    }
    expect(checked).toBe(12);
    shell.dispose();
  });

  it('has a round neck in place of the boom model’s own thin end, filling the collar’s mouth', () => {
    const shell = new CabShell();
    shell.attachBoomModel(modelSet());
    /** How wide and how thick the boom is between two places along it (−0.5 at the dash, 0.5 at the head). */
    const girth = (g: THREE.BufferGeometry, from: number, to: number): [number, number] => {
      const p = g.getAttribute('position');
      const box = new THREE.Box2();
      for (const i of new Set(g.getIndex()!.array)) if (p.getY(i) >= from && p.getY(i) <= to) box.expandByPoint(new THREE.Vector2(p.getX(i), p.getZ(i)));
      return [box.max.x - box.min.x, box.max.y - box.min.y];
    };
    const bare = girth(buildMeshyBoomGeometry(model('vr_cab_boom')), 0.12, 0.2);
    expect(Math.min(...bare)).toBeLessThan(0.03); // a wire: lost beside a head 0.62 m wide
    for (const [from, to] of [[0.12, 0.2], [0.28, 0.42], [0.48, 0.52]]) {
      const [wide, thick] = girth(shell.boom.geometry, from, to);
      expect(thick / wide).toBeCloseTo(1, 1);
      expect(wide).toBeGreaterThan(0.052);
      expect(wide).toBeLessThan(0.11);
    }
    // One geometry still, with colours: the boom stays one draw in its own paint.
    expect(shell.boom.geometry.groups.length).toBe(0);
    expect(shell.boom.geometry.getAttribute('color').count).toBe(shell.boom.geometry.getAttribute('position').count);
    shell.dispose();
  });

  it('is placed with no new vectors, frame after frame', () => {
    const shell = new CabShell();
    const root = new THREE.Vector3(0, -0.9, -1.4);
    const turn = turned(0.4, 0.1);
    const clones = [vi.spyOn(THREE.Vector3.prototype, 'clone'), vi.spyOn(THREE.Matrix4.prototype, 'clone'), vi.spyOn(THREE.Quaternion.prototype, 'clone')];
    try {
      for (let i = 0; i < 5; i++) shell.setBrush(root, turn);
      for (const c of clones) expect(c).not.toHaveBeenCalled();
    } finally {
      for (const c of clones) c.mockRestore();
    }
    expect(root.toArray()).toEqual([0, -0.9, -1.4]);
    shell.dispose();
  });
});

describe('the head’s paint', () => {
  it('is the boom’s own variant of the cab paint (no program of its own), and its picture is warmed up with the boom’s', () => {
    const shell = new CabShell();
    const picture = new THREE.Texture();
    shell.attachBoomModel(modelSet(picture));
    const head = shell.head.material as THREE.MeshMatcapMaterial;
    const boom = shell.boom.material as THREE.MeshMatcapMaterial;
    expect(shell.paint.owns(head)).toBe(true);
    // All that chooses a matcap material's program here: its type, its maps, vertex colours and the paint's own key.
    const program = (m: THREE.MeshMatcapMaterial) => [m.type, m.customProgramCacheKey(), m.vertexColors, m.map !== null, m.matcap !== null, m.transparent, m.fog, m.flatShading, m.side, m.toneMapped];
    expect(program(head)).toEqual(program(boom));
    expect(shell.boomTextures).toEqual([picture, picture]);
    shell.dispose();
  });

  it('never burns out: over every tilt and turn of the brush its broad pearl back stays under near-white', () => {
    // A matcap's colour for a flat back, as three.js reads it: by the angle between the surface and the line of sight.
    const pearl = new THREE.Color(0xeef2f6);
    const z = new THREE.Vector3();
    const x = new THREE.Vector3();
    const y = new THREE.Vector3();
    const linear = (v: number) => new THREE.Color().setRGB(v, v, v, THREE.SRGBColorSpace).r;
    const luma = (px: Uint8Array, up: THREE.Vector3, eyeTo: THREE.Vector3): number => {
      z.copy(eyeTo).negate().normalize();
      x.set(z.z, 0, -z.x).normalize();
      y.crossVectors(z, x);
      const at = (n: number) => Math.max(0, Math.min(MATCAP_PX - 1, Math.floor((n * 0.495 + 0.5) * MATCAP_PX)));
      const k = (at(y.dot(up)) * MATCAP_PX + at(x.dot(up))) * 4;
      const lit = (c: number, own: number) => Math.min(1, linear(px[k + c] / 255) * own + px[k + 3] / 255);
      const out = new THREE.Color().setRGB(lit(0, pearl.r), lit(1, pearl.g), lit(2, pearl.b));
      const s = out.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
      return 255 * (0.2126 * s.r + 0.7152 * s.g + 0.0722 * s.b);
    };
    const most = (px: Uint8Array): number => {
      let top = 0;
      const up = new THREE.Vector3();
      const to = new THREE.Vector3();
      for (let yaw = -1.6; yaw <= 1.6; yaw += 0.1) {
        for (let pitch = -0.35; pitch <= 0.351; pitch += 0.05) {
          for (let roll = -0.28; roll <= 0.281; roll += 0.07) {
            up.set(0, 1, 0).applyQuaternion(turned(yaw - Math.PI / 2, pitch, roll));
            for (const [reach, down] of [[1, -1.2], [1.4, -0.95], [1.7, -0.6]]) {
              to.set(Math.sin(yaw) * reach, down, -Math.cos(yaw) * reach);
              top = Math.max(top, luma(px, up, to));
            }
          }
        }
      }
      return top;
    };
    const shell = new CabShell();
    shell.attachBoomModel(modelSet());
    const own = ((shell.head.material as THREE.MeshMatcapMaterial).matcap as THREE.DataTexture).image;
    expect(own.width).toBe(MATCAP_PX);
    expect(most(own.data as Uint8Array)).toBeLessThan(235);
    expect(most(own.data as Uint8Array)).toBeGreaterThan(190); // still a white brush
    expect(most(matcapPixels('gloss'))).toBeGreaterThan(245); // the paint it has instead of
    shell.dispose();
  });

  it('that comes after the boom is already on goes on it, once, and the bare boom is let go', () => {
    const late = new CabShell();
    late.attachBoomModel({ ...modelSet(), brushHead: null, brushHeadTexture: null });
    const bare = late.boom.geometry;
    let gone = 0;
    bare.addEventListener('dispose', () => gone++);
    const models = modelSet();
    late.attachBoomModel(models);
    late.attachBoomModel(models);
    const whole = new CabShell();
    whole.attachBoomModel(modelSet());
    expect(gone).toBe(1);
    expect(late.boom.geometry.getIndex()!.count).toBe(whole.boom.geometry.getIndex()!.count);
    expect(late.head.geometry.getAttribute('position').count).toBe(whole.head.geometry.getAttribute('position').count);
    expect(late.boomTextures.length).toBe(whole.boomTextures.length);
    late.dispose();
    whole.dispose();
  });

  it('is let go once with the shell, like the rest of the paint', () => {
    const shell = new CabShell();
    const plain = shell.head.geometry;
    let plainGone = 0;
    plain.addEventListener('dispose', () => plainGone++);
    shell.attachBoomModel(modelSet());
    expect(plainGone).toBe(1);
    const gone = new Map<string, number>();
    const watch = (name: string, r: THREE.EventDispatcher<{ dispose: object }>) => r.addEventListener('dispose', () => gone.set(name, (gone.get(name) ?? 0) + 1));
    watch('light', (shell.head.material as THREE.MeshMatcapMaterial).matcap!);
    watch('paint', shell.head.material as THREE.Material);
    watch('shape', shell.head.geometry);
    watch('boom', shell.boom.geometry);
    shell.dispose();
    expect(Object.fromEntries(gone)).toEqual({ light: 1, paint: 1, shape: 1, boom: 1 });
  });
});

describe('loading the cab models', () => {
  const VR = join(__dirname, '../src/quest/assets/vr');
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  /** The loader with every file there at once but the ones named `late`, which wait for `answer`, and `down`, which fail. */
  async function rig(late: string, down: string[] = []) {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const closed: string[] = [];
    const asked: string[] = [];
    let answer = (): void => undefined;
    const held = new Promise<void>((r) => (answer = r));
    vi.stubGlobal('fetch', async (url: string) => {
      const name = url.split('/').pop()!.split('?')[0];
      asked.push(name);
      if (down.includes(name)) return { ok: false };
      if (late && name.startsWith(late)) await held;
      return { ok: true, blob: async () => ({ name }), arrayBuffer: async () => new Uint8Array(readFileSync(join(VR, name))).buffer };
    });
    vi.stubGlobal('createImageBitmap', async (b: { name: string }) => ({ close: () => closed.push(b.name) }));
    vi.resetModules();
    const cab = await import('../src/quest/cockpit/vrCabModels');
    return { cab, closed, asked, answer: () => answer() };
  }

  it('a brush head that is late costs only itself, and is there for the next city', async () => {
    const { cab, closed, asked, answer } = await rig('vr_cab_brush_head');
    const got = cab.loadVrCabModels();
    await vi.advanceTimersByTimeAsync(5100);
    const set = await got;
    expect(set?.glove).toBeTruthy();
    expect(set?.boom).toBeTruthy();
    expect(set?.gloveTexture).toBeTruthy();
    expect(set?.brushHead).toBeNull();
    expect(cab.vrCabModelsSettled()).toBe(true);
    cab.retryVrCabModels();
    expect(cab.vrCabModelsSettled()).toBe(true);
    expect(asked.length).toBe(10);
    answer();
    await vi.advanceTimersByTimeAsync(10);
    expect(closed).toEqual([]);
    const next = cab.vrCabModelsNow()!;
    expect(next.brushHead).toBeTruthy();
    expect(next.brushHeadTexture).toBeTruthy();
    expect(next.glove).toBe(set!.glove);
    expect(cab.vrCabModelsNow()).toBe(next);
  });

  it('a late glove leaves the built-in cab after five seconds, and the models are there for the next city', async () => {
    const { cab, closed, answer } = await rig('vr_cab_glove.mlp');
    const got = cab.loadVrCabModels();
    await vi.advanceTimersByTimeAsync(4900);
    expect(cab.vrCabModelsSettled()).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(await got).toBeNull();
    answer();
    await vi.advanceTimersByTimeAsync(10);
    expect(closed).toEqual([]);
    const set = cab.vrCabModelsNow()!;
    expect([set.glove, set.stick, set.lever, set.boom, set.brushHead].every(Boolean)).toBe(true);
  });

  it('asks again only for what failed: the lever with its controls, the boom and the brush head each by itself', async () => {
    const down = ['vr_cab_lever.mlp', 'vr_cab_boom.mlp', 'vr_cab_brush_head.mlp'];
    const { cab, closed, asked } = await rig('', down);
    expect(await cab.loadVrCabModels()).toBeNull();
    expect(closed.sort()).toEqual(['boom', 'brush_head', 'glove', 'lever', 'stick'].map((n) => `vr_cab_${n}.webp`));
    asked.length = 0;
    down.splice(0, 2);
    cab.retryVrCabModels();
    expect(cab.vrCabModelsSettled()).toBe(false);
    const set = await cab.loadVrCabModels();
    expect([set?.glove, set?.stick, set?.lever, set?.boom].every(Boolean)).toBe(true);
    expect(set?.brushHead).toBeNull();
    expect(asked.length).toBe(10);
    asked.length = 0;
    down.length = 0;
    cab.retryVrCabModels();
    expect((await cab.loadVrCabModels())?.brushHead).toBeTruthy();
    expect(asked.sort()).toEqual(['vr_cab_brush_head.mlp', 'vr_cab_brush_head.webp']);
  });
});
