// The round deck under Home, what stands on it, and the lit lamp.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { buildHomeDeckGeometry, DECK, DECK_BELOW_HEAD_M, deckMatcapPixels, deckParts, HOME_FURNITURE, lampMatcapPixels } from '../src/quest/places/homeDeck';
import { disposeHomePropTextures, HomeWorld } from '../src/quest/places/HomeWorld';
import type { HomeStepContext } from '../src/quest/places/homeInput';
import { PlaceSession } from '../src/quest/places/PlaceSession';

const noop = () => undefined;
const up = (g: THREE.BufferGeometry, i: number) => g.getAttribute('normal').getY(i);

describe('the deck itself', () => {
  it('is a closed floor of plates round an open window, all of it facing up, on a small budget', () => {
    const { plates, rims, light, stand } = deckParts();
    const p = plates.getAttribute('position');
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    let area = 0;
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1).sub(a);
      c.fromBufferAttribute(p, i + 2).sub(a);
      const n = b.cross(c);
      // Seen from above, and its light agrees with the side it shows.
      expect(n.y).toBeGreaterThan(0);
      expect(up(plates, i)).toBeGreaterThan(0.6);
      area += n.y / 2;
    }
    // Every bit of the ring between the window's frame and the lip, once (the circles are drawn with 96 corners).
    const ring = Math.PI * (DECK.outerR ** 2 - DECK.innerR ** 2);
    expect(area / ring).toBeGreaterThan(0.995);
    expect(area / ring).toBeLessThan(1.001);
    for (const g of [plates, rims, light]) {
      const at = g.getAttribute('position');
      for (let i = 0; i < at.count; i++) {
        const r = Math.hypot(at.getX(i), at.getZ(i) - DECK.centreZ);
        expect(r).toBeGreaterThan(DECK.windowR - 1e-6);
        expect(r).toBeLessThan(DECK.lipR + 0.002);
      }
    }
    const whole = buildHomeDeckGeometry();
    expect(whole.getAttribute('position').count / 3).toBeLessThan(4500);
    for (const g of [plates, rims, light, stand, whole]) g.dispose();
  });

  it('is polished without a grey veil, and the lamp glows warm all over', () => {
    const deck = deckMatcapPixels(64);
    const lamp = lampMatcapPixels(64);
    for (let j = 32; j < 58; j++) {
      // Straight below to the far edge: the floor's normal in the middle of the view.
      expect(deck[(j * 64 + 32) * 4 + 3]).toBeLessThan(8);
      expect(deck[(j * 64 + 32) * 4 + 1]).toBeGreaterThan(220);
    }
    for (let i = 0; i < lamp.length; i += 4) {
      const [r, g, b, shine] = [lamp[i], lamp[i + 1], lamp[i + 2], lamp[i + 3]];
      expect(r > g && g > b).toBe(true);
      expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeGreaterThan(130);
      expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeLessThan(235);
      expect(shine).toBe(0);
    }
  });
});

describe('Home on its deck', () => {
  beforeEach(() => {
    disposeHomePropTextures();
    vi.spyOn(console, 'warn').mockImplementation(noop);
    const gradient = () => ({ addColorStop: noop });
    const ctx = new Proxy({ measureText: (s: string) => ({ width: s.length * 14 }), createRadialGradient: gradient, createLinearGradient: gradient } as Record<string, unknown>, { get: (t, k: string) => t[k] ?? noop, set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 512, height: 256, getContext: () => ctx }) });
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 720 });
    vi.stubGlobal('createImageBitmap', async () => ({ width: 4, height: 4, close: noop }));
    vi.stubGlobal('fetch', async (url: string) => {
      const file = readFileSync(resolve(url.replace(/^\//, '')));
      return { ok: true, status: 200, blob: async () => ({}), arrayBuffer: async () => file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) };
    });
  });
  afterEach(() => {
    disposeHomePropTextures();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Lets a deck that can come arrive too. */
  const settled = () => new Promise((r) => setTimeout(r, 0));

  async function openHome() {
    const paint = new CabPaint();
    const home = new HomeWorld({
      place: new PlaceSession({ gameplayScene: new THREE.Scene(), rig: new THREE.Group(), room: new THREE.Group(), cabFrame: new THREE.Group(), comfortOverlay: new THREE.Mesh(), xrCamera: new THREE.PerspectiveCamera() }),
      paint,
      getSave: () => ({ worlds: { world_1: { completed: true, bestGrade: 'S', bestScore: 1000 } } }) as never,
      getFinishes: () => ['pristine', 'empty', 'empty', 'empty', 'empty'],
      getReach: () => 'normal', isReducedMotion: () => false, isPassthrough: () => false,
      onTravel: noop, onOpenSettings: noop, onOpenResults: noop, onContinue: noop, pulseUiTap: noop,
    });
    const step = (y: number) => home.step({ dt: 1 / 72, presenting: true, viewer: { x: 0, y, z: 0, yaw: 0 }, rays: [], actionRay: null, selectPressed: false, confirmPressed: false, stickX: 0, handTips: [] } as unknown as HomeStepContext);
    expect(home.begin({ hasUnfinishedRun: false })).toBe(true);
    await vi.waitFor(() => expect(home.hasRoomProps).toBe(true));
    await settled();
    const find = (name: string) => {
      const o = home.activeScene!.getObjectByName(name);
      if (!o) throw new Error(`no ${name}`);
      return o;
    };
    const box = (name: string) => new THREE.Box3().setFromObject(find(name), true);
    return { home, paint, step, find, box };
  }

  it('sends the balloon past once Home has been open a while, and frees it on leaving', async () => {
    const { home, step, find } = await openHome();
    const balloon = find('quest-home-balloon') as THREE.Mesh;
    let freed = 0;
    expect(home.balloonState.out).toBe(false);
    for (let i = 0; i < 72 * 8; i++) step(1.5);
    expect(home.balloonState.out).toBe(true);
    expect(home.balloonState.distM).toBeGreaterThan(6);
    balloon.geometry.addEventListener('dispose', () => freed++);
    home.exit();
    expect([freed, balloon.parent, home.balloonState.out]).toEqual([1, null, false]);
  });

  it('keeps its furniture when only the deck\'s picture does not load, and has the deck the next time', async () => {
    const answered = globalThis.fetch;
    let deck: 'fails' | 'hangs' | 'loads' = 'fails';
    vi.stubGlobal('fetch', (url: string) =>
      !url.includes('vr_home_deck') || deck === 'loads' ? answered(url) : deck === 'hangs' ? new Promise(() => undefined) : Promise.resolve({ ok: false, status: 404 }),
    );
    for (deck of ['fails', 'hangs'] as const) {
      disposeHomePropTextures();
      const { home, paint, find } = await openHome();
      for (const name of Object.keys(HOME_FURNITURE)) expect(find(`quest-home-prop-${name}`), `the deck ${deck}`).toBeTruthy();
      expect(home.activeScene!.getObjectByName('quest-home-deck')).toBeUndefined();
      home.exit();
      paint.dispose();
    }
    disposeHomePropTextures();
    deck = 'fails';
    const first = await openHome();
    first.home.exit();
    first.paint.dispose();
    deck = 'loads';
    const { home, paint, find } = await openHome();
    await vi.waitFor(() => expect(find('quest-home-deck')).toBeTruthy());
    home.exit();
    paint.dispose();
  });

  it('stands everything on it: nothing hovers, and the trophies stand in the shelf\'s dishes', async () => {
    const { home, paint, step, box, find } = await openHome();
    step(1.6);
    home.recenter({ x: 0, y: 1.6, z: 0, yaw: 0 });
    // The real floor of someone standing.
    const floor = 0;
    for (const name of ['vr_home_bench', 'vr_home_lamp', 'vr_home_plant']) {
      expect(Math.abs(box(`quest-home-prop-${name}`).min.y - floor), name).toBeLessThan(0.01);
      // Inside the lip, and clear of the window underfoot.
      const mesh = find(`quest-home-prop-${name}`) as THREE.Mesh;
      const v = new THREE.Vector3();
      const reach = Array.from({ length: mesh.geometry.getAttribute('position').count }, (_, i) => {
        v.fromBufferAttribute(mesh.geometry.getAttribute('position'), i).applyMatrix4(mesh.matrixWorld);
        return Math.hypot(v.x, v.z - DECK.centreZ);
      });
      expect(Math.max(...reach), name).toBeLessThan(DECK.lipR);
      expect(Math.min(...reach), name).toBeGreaterThan(DECK.frameR);
    }
    // The ball sits on the lamp's foot, and the posts reach into the shelf.
    expect(box('quest-home-lamp-ball').min.y - box('quest-home-prop-vr_home_lamp').max.y).toBeLessThan(0.02);
    const shelf = box('quest-home-prop-vr_trophy_shelf');
    const stand = deckParts().stand;
    stand.computeBoundingBox();
    expect(stand.boundingBox!.max.y + floor).toBeGreaterThan(shelf.min.y + 0.1);
    expect(stand.boundingBox!.max.y + floor).toBeLessThan(shelf.max.y - 0.02);
    expect(Math.abs(stand.boundingBox!.min.y)).toBeLessThan(0.001);
    const stars = box('quest-home-shelf');
    expect(stars.min.y).toBeGreaterThan(shelf.max.y - 0.04);
    expect(stars.min.y).toBeLessThan(shelf.max.y + 0.005);
    expect(stars.min.x).toBeGreaterThan(shelf.min.x);
    expect(stars.max.x).toBeLessThan(shelf.max.x);
    // The globe used to hide the shelf: from the start it stands well to the right of it, facing the player.
    const at = find('quest-home-prop-vr_trophy_shelf').getWorldPosition(new THREE.Vector3());
    const bearing = (Math.atan2(at.x, -at.z) * 180) / Math.PI;
    expect(bearing).toBeGreaterThan(55);
    expect(bearing).toBeLessThan(90);
    const front = new THREE.Vector3(0, 0, 1).applyQuaternion(find('quest-home-prop-vr_trophy_shelf').getWorldQuaternion(new THREE.Quaternion()));
    expect(front.dot(new THREE.Vector3(-at.x, 0, -at.z).normalize())).toBeGreaterThan(0.99);
    stand.dispose();
    home.exit();
    paint.dispose();
  });

  it('lies on the real floor for a standing head, and stays clear of the cards for a seated one', async () => {
    const { home, paint, step, box } = await openHome();
    step(1.6);
    for (const [head, floor] of [[1.1, 1.1 - DECK_BELOW_HEAD_M.min], [1.5, 0], [1.75, 0], [2.1, 2.1 - DECK_BELOW_HEAD_M.max]]) {
      home.recenter({ x: 0.3, y: head, z: -0.2, yaw: 0.7 });
      expect(box('quest-home-prop-vr_home_bench').min.y, `head at ${head}`).toBeCloseTo(floor, 3);
      expect(box('quest-home-prop-vr_home_bench').max.y).toBeLessThan(box('quest-home-info-card').min.y);
    }
    home.exit();
    paint.dispose();
  });

  it('draws with the furniture\'s and the card\'s own programs, and frees what it made but not the kept picture', async () => {
    const { home, paint, find } = await openHome();
    const flags = (name: string) => {
      const m = (find(name) as THREE.Mesh).material as THREE.MeshMatcapMaterial;
      return [m.type, m.map !== null, m.vertexColors, m.transparent, m.fog, m.toneMapped, m.side, m.blending, m.customProgramCacheKey()];
    };
    for (const name of ['quest-home-deck', 'quest-home-lamp-ball']) expect(flags(name), name).toEqual(flags('quest-home-prop-vr_home_bench'));
    const card = (find('quest-home-info-card') as THREE.Mesh).material as THREE.MeshBasicMaterial;
    const glow = (find('quest-home-deck-lights') as THREE.Mesh).material as THREE.MeshBasicMaterial;
    expect([glow.type, glow.map !== null, glow.transparent, glow.fog, glow.toneMapped, glow.vertexColors, glow.side]).toEqual([card.type, true, card.transparent, card.fog, card.toneMapped, card.vertexColors, card.side]);

    const names = ['quest-home-deck', 'quest-home-lamp-ball', 'quest-home-deck-lights'];
    let freed = 0;
    let kept = 0;
    for (const name of names) {
      const mesh = find(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>;
      mesh.geometry.addEventListener('dispose', () => freed++);
      mesh.material.addEventListener('dispose', () => freed++);
      if (mesh.material.matcap) mesh.material.matcap.addEventListener('dispose', () => freed++);
      else mesh.material.map!.addEventListener('dispose', () => freed++);
    }
    (find('quest-home-deck') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>).material.map!.addEventListener('dispose', () => kept++);
    home.exit();
    expect([freed, kept]).toEqual([9, 0]);
    paint.dispose();
  });

  it('keeps every thing named in HOME_FURNITURE on the picture it was baked into', () => {
    // The baked shadows lie where these stood: move one, run scripts/quest/bakeHomeDeck.mjs, then change this.
    expect(Object.entries(HOME_FURNITURE).map(([name, f]) => `${name} ${f.pos.join(' ')} x${f.scale} ${f.yaw}`)).toEqual([
      'vr_home_bench 0 0 -0.94 x1.27 0',
      'vr_home_lamp -1.1 0 -1.08 x0.72 0.35',
      'vr_home_plant 1.08 0 -1.12 x0.68 -0.45',
      'vr_trophy_shelf 1.2 0.7 -0.32 x0.9 -1.31',
    ]);
  });
});
