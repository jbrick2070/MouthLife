import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CAB_BODY_PARTS, CAB_BODY_WHITE, cabBodyPieces, type CabBodyModel } from '../src/quest/cockpit/cabBodyModel';
import { DASH_BUTTON_ORDER, DASH_BUTTONS, dashButtonMatrix } from '../src/quest/cockpit/cabDashButtons';
import { MATCAP_PX, matcapPixels } from '../src/quest/cockpit/cabMaterials';
import { CARD_PARTS } from '../src/quest/cockpit/cabParts';
import { CabShell } from '../src/quest/cockpit/CabShell';
import { decodeProp } from '../src/quest/stage/propAssets';

// The moulded cockpit (graphics pass 2): one model in place of the code-built dash, sills and nose. It is
// made to the cab's own numbers, so a ray still names every part, the buttons are still whole from the
// seat, nothing new stands between the player and the city, and the flights still put the cards away.

const KINDS = ['gloss', 'satin', 'rubber'] as const;
const file = readFileSync(resolve(__dirname, '../src/quest/assets/vr/vr_cab_body.mlp'));
const mesh = decodeProp(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, 'vr_cab_body');
const model = (): CabBodyModel => ({ mesh, texture: new THREE.Texture() });
const deg = (rad: number) => (rad * 180) / Math.PI;

/** Every corner of every triangle of a part, by the names the merged shell gives them. */
function corners(shell: CabShell, name: string, attribute: 'position' | 'uv' = 'position'): THREE.Vector3[] {
  const out: THREE.Vector3[] = [];
  for (const k of KINDS) {
    const g = shell.body.meshes[k].geometry;
    const a = g.getAttribute(attribute);
    const index = g.getIndex()!;
    for (let t = 0; t < index.count / 3; t++) {
      if (shell.body.partOf(shell.body.meshes[k], t) !== name) continue;
      for (let c = 0; c < 3; c++) out.push(new THREE.Vector3(a.getX(index.getX(t * 3 + c)), a.getY(index.getX(t * 3 + c)), a.itemSize > 2 ? a.getZ(index.getX(t * 3 + c)) : 0));
    }
  }
  return out;
}

function names(shell: CabShell): Set<string> {
  const out = new Set<string>();
  for (const k of KINDS) {
    const count = shell.body.meshes[k].geometry.getIndex()!.count / 3;
    for (let t = 0; t < count; t++) out.add(shell.body.partOf(shell.body.meshes[k], t) ?? `an unnamed triangle of the ${k} mesh`);
  }
  return out;
}

const plain = new CabShell();
const moulded = new CabShell();
moulded.attachBodyModel(model());
moulded.group.updateMatrixWorld(true);

describe('the cockpit model in the shell', () => {
  it('fits its triangle budget and gives every triangle one named part', () => {
    // A whole city shares 400,000 for both eyes; the code-built body had 7,188 an eye.
    expect(KINDS.reduce((n, k) => n + moulded.body.meshes[k].geometry.getIndex()!.count / 3, 0)).toBeLessThanOrEqual(9_400);
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const id = mesh.mask![mesh.indices[i]];
      expect(CAB_BODY_PARTS[id]).toBeDefined();
      expect(mesh.mask![mesh.indices[i + 1]]).toBe(id);
      expect(mesh.mask![mesh.indices[i + 2]]).toBe(id);
    }
    const pieces = cabBodyPieces(mesh);
    const triangles = KINDS.flatMap((k) => pieces[k]).reduce((n, p) => n + p.geometry.getIndex()!.count / 3, 0);
    expect(triangles).toBe(mesh.indices.length / 3);
  });

  it('keeps every part name the built-in cab has, each in the same place', () => {
    // The dash's own screws are painted on the model.
    const before = [...names(plain)].filter((name) => name !== 'cab-screw');
    const after = names(moulded);
    expect(before.filter((n) => !after.has(n))).toEqual([]);
    for (const name of before) {
      // The dash's corner sweeps back to meet the sill.
      const most = name === 'cab-dash' ? 0.12 : 0.06;
      const a = new THREE.Box3().setFromPoints(corners(plain, name));
      const b = new THREE.Box3().setFromPoints(corners(moulded, name));
      for (const axis of ['x', 'y', 'z'] as const) {
        expect(Math.abs(a.min[axis] - b.min[axis]), `${name}: its low ${axis}`).toBeLessThan(most);
        expect(Math.abs(a.max[axis] - b.max[axis]), `${name}: its high ${axis}`).toBeLessThan(most);
      }
    }
  });

  it('leaves every other part exactly as it was, reading the white of the picture', () => {
    const kept = [...names(plain)].filter((name) => name !== 'cab-screw' && !CAB_BODY_PARTS.some((p) => p.name === name));
    expect(kept).toEqual(expect.arrayContaining(['cab-bezel', 'cab-rivet', 'cab-pillar', 'cab-roof-ring', 'cab-pod', 'cab-binnacle-strut', ...DASH_BUTTON_ORDER.map((id) => DASH_BUTTONS[id].partName)]));
    for (const name of kept) {
      const a = corners(plain, name);
      expect(a.length, name).toBeGreaterThan(0);
      expect(corners(moulded, name), name).toEqual(a);
      for (const uv of corners(moulded, name, 'uv')) {
        expect(uv.x).toBeCloseTo(CAB_BODY_WHITE.u, 5);
        expect(uv.y).toBeCloseTo(CAB_BODY_WHITE.v, 5);
      }
    }
  });

  it('puts the cards\' frames away for a flight, and nothing else', () => {
    const shell = new CabShell();
    shell.attachBodyModel(model());
    shell.setFlightView(true);
    let away = 0;
    for (const k of KINDS) {
      const g = shell.body.meshes[k].geometry;
      for (let t = 0; t < g.getIndex()!.count / 3; t++) {
        const hidden = t * 3 >= g.drawRange.count;
        expect(hidden).toBe(CARD_PARTS.includes(shell.body.partOf(shell.body.meshes[k], t)!));
        if (hidden) away++;
      }
    }
    expect(away).toBeGreaterThan(300);
    shell.setFlightView(false);
    for (const k of KINDS) expect(shell.body.meshes[k].geometry.drawRange.count).toBe(Infinity);
    shell.dispose();
  });

  it('is still three draws, all with the one picture', () => {
    expect(moulded.body.group.children.length).toBe(3);
    const maps = KINDS.map((k) => (moulded.body.meshes[k].material as THREE.MeshMatcapMaterial).map);
    expect(maps[0]).not.toBeNull();
    expect(new Set(maps).size).toBe(1);
    expect(moulded.bodyTextures).toEqual([maps[0]]);
    for (const k of KINDS) expect(moulded.paint.owns(moulded.body.meshes[k].material as THREE.Material)).toBe(true);
  });
});

describe('the moulded cockpit from the seat', () => {
  const ray = new THREE.Raycaster();
  const seen = (p: THREE.Vector3) => {
    ray.set(new THREE.Vector3(), p.clone().normalize());
    const hit = ray.intersectObject(moulded.body.group, true)[0];
    return hit ? moulded.body.partOf(hit.object, hit.faceIndex!) : null;
  };

  it('every dash button is a whole circle', () => {
    for (const id of DASH_BUTTON_ORDER) {
      const B = DASH_BUTTONS[id];
      const m = dashButtonMatrix(id);
      for (let k = 0; k < 32; k++) {
        const a = (k / 32) * Math.PI * 2;
        const at = (r: number, z: number) => new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z).applyMatrix4(m);
        expect(seen(at(B.radius * 0.93, B.capDepth / 2)), id).toBe(B.partName);
        expect(seen(at(B.rimOuterRadius * 0.97, 0.003)), id).toBe(B.rimName);
      }
    }
  });

  it('the ship\'s name stays dark on its plate: the paint lays next to no shine over the ink', () => {
    // A paint's white shine is added over whatever is printed on the part. The satin's is wide enough to
    // lie on the whole plate, and turned the navy letters mid grey.
    const plate = new THREE.Color(0xe8fbff);
    const p = new THREE.Vector3();
    const n = new THREE.Vector3();
    const head = new THREE.PerspectiveCamera();
    let corners = 0;
    for (const kind of KINDS) {
      const g = moulded.body.meshes[kind].geometry;
      const color = g.getAttribute('color');
      for (let i = 0; i < color.count; i++) {
        if (Math.hypot(color.getX(i) - plate.r, color.getY(i) - plate.g, color.getZ(i) - plate.b) > 0.01) continue;
        n.fromBufferAttribute(g.getAttribute('normal') as THREE.BufferAttribute, i);
        // The corners of the plate's flat face; the rest is its soft edge.
        if (Math.abs(n.x) > 0.005 || Math.abs(n.y - 0.99) > 0.005 || n.z < 0) continue;
        corners++;
        p.fromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute, i);
        head.lookAt(0, p.y, p.z);
        head.updateMatrixWorld(true);
        const pixels = matcapPixels(kind);
        for (let across = -0.065; across <= 0.065; across += 0.01) {
          // Where three's matcap shader reads its picture for this normal, seen from the seat.
          const toEye = p.setX(across).clone().applyMatrix4(head.matrixWorldInverse).negate().normalize();
          const normal = n.clone().transformDirection(head.matrixWorldInverse);
          const x = new THREE.Vector3(toEye.z, 0, -toEye.x).normalize();
          const y = toEye.clone().cross(x);
          const at = (d: number) => Math.floor((d * 0.495 + 0.5) * MATCAP_PX);
          const shine = pixels[(at(y.dot(normal)) * MATCAP_PX + at(x.dot(normal))) * 4 + 3] / 255;
          expect(shine, `${kind}, ${(across * 1000).toFixed(0)} mm from the middle`).toBeLessThan(0.05);
        }
      }
    }
    expect(corners).toBeGreaterThan(1);
  });

  it('has nothing between the pillars from 15° under the horizon up to the roof ring', () => {
    let nearest = Infinity;
    const pieces = cabBodyPieces(mesh);
    for (const piece of KINDS.flatMap((k) => pieces[k])) {
      const pos = piece.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, i);
        const up = deg(Math.atan2(v.y, Math.hypot(v.x, v.z)));
        if (v.z < 0 && up > -15 && up < 25) nearest = Math.min(nearest, Math.abs(deg(Math.atan2(v.x, -v.z))));
      }
    }
    expect(nearest).toBeGreaterThan(45);
  });

  it('leaves the room round the stick and the lever to the hands', () => {
    // The old boots ended at y -0.4796; the lowest a glove holds is about 5 cm higher.
    for (const name of new Set(CAB_BODY_PARTS.map((p) => p.name))) {
      for (const v of corners(moulded, name)) if (v.y < 0 && Math.hypot(Math.abs(v.x) - 0.4, v.z + 0.34) < 0.065) expect(v.y, name).toBeLessThan(-0.479);
    }
  });
});

describe('the cockpit model and what it owns', () => {
  it('lets go of the built-in shapes and the livery once, and never of the picture', () => {
    const shell = new CabShell();
    const counts = new Map<object, number>();
    const watch = (r: THREE.EventDispatcher<{ dispose: object }>) => {
      counts.set(r, 0);
      r.addEventListener('dispose', () => counts.set(r, counts.get(r)! + 1));
    };
    const old = [...KINDS.map((k) => shell.body.meshes[k].geometry), shell.body.livery];
    old.forEach(watch);
    const m = model();
    watch(m.texture);
    shell.attachBodyModel(m);
    for (const r of old) expect(counts.get(r)).toBe(1);
    const now = KINDS.map((k) => shell.body.meshes[k].geometry);
    now.forEach(watch);
    shell.attachBodyModel(m);
    expect(KINDS.map((k) => shell.body.meshes[k].geometry)).toEqual(now);
    shell.dispose();
    for (const r of [...old, ...now]) expect(counts.get(r)).toBe(1);
    expect(counts.get(m.texture)).toBe(0);
  });
});

describe('loading the cockpit model', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.resetModules();
    vi.restoreAllMocks();
  });

  it('gives up without the picture, and the built-in cab stays', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', async (url: string) => (url.includes('.mlp') ? new Response(new Uint8Array(file)) : new Response(null, { status: 404 })));
    vi.stubGlobal('createImageBitmap', async () => ({ close() {} }));
    const fresh = await import('../src/quest/cockpit/cabBodyModel');
    expect(fresh.cabBodyModelSettled()).toBe(false);
    expect(await fresh.loadCabBodyModel()).toBeNull();
    expect(fresh.cabBodyModelSettled()).toBe(true);
    expect(fresh.cabBodyModelNow()).toBeNull();
  });

  it('waits five seconds at most, and keeps a model that comes later for the next city', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const close = vi.fn();
    let answer = () => {};
    const slow = new Promise<void>((done) => (answer = done));
    let asked = 0;
    vi.stubGlobal('fetch', async (url: string) => {
      asked++;
      await slow;
      return url.includes('.mlp') ? new Response(new Uint8Array(file)) : new Response(new Uint8Array(4));
    });
    vi.stubGlobal('createImageBitmap', async () => ({ close }));
    const fresh = await import('../src/quest/cockpit/cabBodyModel');
    const got = fresh.loadCabBodyModel();
    await vi.advanceTimersByTimeAsync(4900);
    expect(fresh.cabBodyModelSettled()).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(await got).toBeNull();
    expect(fresh.cabBodyModelSettled()).toBe(true);
    // Still on its way: a fresh warm-up neither asks for it again nor waits for it again.
    fresh.retryCabBodyModel();
    expect(fresh.cabBodyModelSettled()).toBe(true);
    expect(asked).toBe(2);
    answer();
    vi.useRealTimers();
    await vi.waitFor(() => expect(fresh.cabBodyModelNow()).not.toBeNull());
    expect(close).not.toHaveBeenCalled();
  });

  it('asks again at a fresh warm-up for a file that failed, once, and not while it is asking', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let down = true;
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(url);
      if (url.includes('.webp')) return down ? new Response(null, { status: 503 }) : new Response(new Uint8Array(4));
      return new Response(new Uint8Array(file));
    });
    vi.stubGlobal('createImageBitmap', async () => ({ close() {} }));
    const fresh = await import('../src/quest/cockpit/cabBodyModel');
    // Nothing was asked for yet, so there is nothing to ask again.
    fresh.retryCabBodyModel();
    expect(asked.length).toBe(0);
    expect(await fresh.loadCabBodyModel()).toBeNull();
    expect(await fresh.loadCabBodyModel()).toBeNull();
    expect(asked.length).toBe(2);
    down = false;
    fresh.retryCabBodyModel();
    fresh.retryCabBodyModel();
    expect(fresh.cabBodyModelSettled()).toBe(false);
    expect(await fresh.loadCabBodyModel()).not.toBeNull();
    expect(asked.length).toBe(4);
    fresh.retryCabBodyModel();
    expect(asked.length).toBe(4);
  });
});
