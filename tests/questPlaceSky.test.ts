// The sky round Home and the opening: fetched ahead, there in the first frame, and let go again.
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type PlaceSkyModule = typeof import('../src/quest/places/placeSky');
type Face = { url: string; close: ReturnType<typeof vi.fn> };

let asked: string[] = [];
let faces: Face[] = [];
let places: PlaceSkyModule;

beforeEach(async () => {
  asked = [];
  faces = [];
  const gradient = { addColorStop: () => undefined };
  const ctx = new Proxy({}, { get: (_t, name) => (String(name).startsWith('create') ? () => gradient : () => undefined), set: () => true });
  vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => ctx }) });
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    return { ok: true, arrayBuffer: async () => Object.assign(new ArrayBuffer(4), { url }) };
  });
  vi.stubGlobal('Blob', class { readonly url: string; constructor(parts: Array<{ url: string }>) { this.url = parts[0].url; } });
  vi.stubGlobal('createImageBitmap', async (blob: { url: string }) => {
    const face = { url: blob.url, width: 1024, height: 1024, close: vi.fn() };
    faces.push(face);
    return face;
  });
  // The decoder is chosen, and the one kept sky made, when the module loads.
  vi.resetModules();
  places = await import('../src/quest/places/placeSky');
});
afterEach(() => vi.unstubAllGlobals());

/** How much of the painted sky the dome in this group shows. */
const shows = (group: THREE.Group): number => {
  const dome = group.children.find((c) => c.name === 'quest-cab-sky-dome') as unknown as { material: THREE.ShaderMaterial };
  return dome.material.uniforms.uSkyMix.value as number;
};

describe('a place\'s painted sky', () => {
  it('is whole in the first frame when it was fetched ahead, and is not asked for twice', async () => {
    const done = places.readyPlaceSky('prologue');
    expect(places.placeSkySettled()).toBe(false);
    expect(places.placeSkyPicture()).toBeNull();
    await done;
    expect(places.placeSkySettled()).toBe(true);
    expect(places.placeSkyPicture()).toHaveProperty('isCubeTexture', true);
    expect(asked).toHaveLength(6);
    const sky = places.createPlaceSky('prologue');
    expect(shows(sky.group)).toBe(1);
    expect(asked).toHaveLength(6);
    expect(asked.every((u) => u.includes('/prologue/'))).toBe(true);
  });

  it('comes up softly when it was not', async () => {
    const sky = places.createPlaceSky('home');
    expect(shows(sky.group)).toBe(0);
    await places.readyPlaceSky('home');
    sky.update(1, false);
    expect(shows(sky.group)).toBe(0);
    sky.update(1.6, false);
    expect(shows(sky.group)).toBeGreaterThan(0.3);
    expect(shows(sky.group)).toBeLessThan(0.7);
    sky.update(3, false);
    expect(shows(sky.group)).toBe(1);
  });

  it('is let go again when the card that leads there closes', async () => {
    await places.readyPlaceSky('home');
    const freed = vi.fn();
    places.placeSkyPicture()!.addEventListener('dispose', freed);
    places.releasePlaceSky();
    expect(freed).toHaveBeenCalledTimes(1);
    expect(faces.every((f) => f.close.mock.calls.length === 1)).toBe(true);
    expect(places.placeSkyPicture()).toBeNull();
    expect(places.placeSkySettled()).toBe(true);
  });

  it.each(['home', 'prologue'] as const)('has no drawn moon over the painted %s', (place) => {
    const sky = places.createPlaceSky(place);
    const art = sky.group.children.find((c) => c.name === 'quest-cab-sky-art') as unknown as { material: THREE.ShaderMaterial };
    expect(art.material.uniforms.uMoonShows.value).toBe(0);
  });

  it('hangs stardust near the player in the opening alone, clear of the star and behind the card', () => {
    // What the prewarm draws is what is on the GPU before anyone looks.
    const warmed = places.placeSkyStandIns().map((o) => (o as THREE.Points).geometry);
    const starsOf = (place: 'home' | 'prologue'): THREE.Vector3[] => {
      const { geometry } = places.createPlaceSky(place).group.children.find((c) => c.name === 'quest-cab-sky-stars') as THREE.Points;
      expect(warmed).toContain(geometry);
      const p = geometry.getAttribute('position');
      return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i));
    };
    const { STARDUST } = places;
    const opening = starsOf('prologue');
    const dust = opening.filter((v) => v.length() < 30);
    expect(dust).toHaveLength(STARDUST.count);
    const star = new THREE.Vector3(0, 0.5736, -0.8192);
    for (const v of dust) {
      // The story card is 0.72 m away; the farthest corner of it 0.85.
      expect(v.length()).toBeGreaterThanOrEqual(STARDUST.nearM - 1e-4);
      expect(v.length()).toBeLessThanOrEqual(STARDUST.farM + 1e-4);
      // The star's disc is 5.4 degrees in radius; a mote drifts 7 cm each way along each axis at most.
      const drift = Math.asin((0.07 * Math.sqrt(3)) / v.length());
      expect(THREE.MathUtils.radToDeg(v.angleTo(star) - drift)).toBeGreaterThan(5.4);
    }
    // Most of it is where the player looks, and it is spread over all distances.
    expect(dust.filter((v) => v.z < 0).length).toBeGreaterThan(dust.length * 0.6);
    expect(dust.filter((v) => v.length() < 3).length).toBeGreaterThan(dust.length * 0.25);
    expect(dust.filter((v) => v.length() > 5).length).toBeGreaterThan(dust.length * 0.15);
    const home = starsOf('home');
    expect(home.every((v) => Math.abs(v.length() - 38) < 0.01)).toBe(true);
    // Pulled along its own line of sight, so the picture is the same from the middle of the room.
    home.forEach((v, i) => expect(v.angleTo(opening[i])).toBeLessThan(1e-3));
  });
});
