import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ENDING_TIMES, FINALE_HOST_IDS, FINALE_TEXT } from '../src/config/cityFinale';
import { endingHudPose } from '../src/quest/finale/endingPose';
import { FinalePlaques } from '../src/quest/finale/FinalePlaques';
import { FinaleSession } from '../src/quest/finale/finaleSession';
import type { BadgeSpot, HostPortraits } from '../src/quest/finale/hostPortraits';

// The thank-you badge wears the painted hosts once their picture is there, and its own drawn faces until then.

let answer: (sheet: HostPortraits) => void = () => undefined;
let refuse: (why: Error) => void = () => undefined;
const load = vi.fn(() => new Promise<HostPortraits>((yes, no) => ((answer = yes), (refuse = no))));
vi.mock('../src/quest/finale/hostPortraits', () => ({ loadHostPortraits: () => load() }));
// The flight itself is not needed here: its kit never arrives.
vi.mock('../src/quest/finale/rideKit', () => ({
  GRAND_RIDE: 'grand',
  acquireRideKit: () => new Promise(() => undefined),
  releaseRideKit: () => undefined,
  loadCrystalFaces: () => Promise.resolve(null),
  loadArrival: () => Promise.resolve(null),
}));

/** A canvas that counts what is drawn. */
const drawn = { arcs: 0, wipes: 0 };
const g = new Proxy({} as Record<string, unknown>, {
  get: (kept, name: string) =>
    name in kept
      ? kept[name]
      : name === 'measureText'
        ? (t: string) => ({ width: t.length * 11 })
        : () => {
            if (name === 'arc') drawn.arcs++;
            if (name === 'clearRect') drawn.wipes++;
            return { addColorStop: () => undefined };
          },
  set: (kept, name: string, v) => ((kept[name] = v), true),
});
vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => g }) });

interface Asked extends BadgeSpot {
  host: string;
  person: number;
}
const sheet = (known = true) => {
  const asked: Asked[] = [];
  const portraits: HostPortraits = { draw: (_, host, person, spot) => (asked.push({ host, person, ...spot }), known), dispose: vi.fn() };
  return { asked, portraits };
};
let now = 0;
const badge = (city: string) => new FinalePlaques(FINALE_HOST_IDS.indexOf(city as (typeof FINALE_HOST_IDS)[number]), ['pristine', 'clean', 'clean', 'clean', 'clean'], 1, () => (now += 1000));
const thanks = (FINALE_TEXT.bubble[0] + FINALE_TEXT.bubble[1]) / 2;
const fly = (plaques: FinalePlaques, t = thanks) => plaques.updateCityHud(t, false, 'ride', true, 0);

beforeEach(() => {
  drawn.arcs = drawn.wipes = 0;
  load.mockClear();
});

describe('the painted hosts on the thank-you badge', () => {
  it('stand where the drawn faces stood, both hosts of New Orleans too, waving outward', () => {
    const plaques = badge('new_orleans');
    const { asked, portraits } = sheet();
    plaques.setPortraits(portraits);
    fly(plaques);
    // The one behind first. Each waves on their own side.
    expect(asked.map((a) => [a.host, a.person, a.toward])).toEqual([['new_orleans', 1, -1], ['new_orleans', 0, 1]]);
    expect(asked[0].size).toBeLessThan(asked[1].size);
    expect(Math.sign(asked[0].wave)).toBe(-Math.sign(asked[1].wave));
    const painted = drawn.arcs;
    const plain = badge('new_orleans');
    drawn.arcs = 0;
    fly(plain);
    expect(drawn.arcs - painted).toBeGreaterThanOrEqual(2 * 6); // window, clip, head, hair, two eyes ...
  });

  it('come onto a badge that is already up, and onto the Grand Ending\'s credits', () => {
    const plaques = badge('tokyo');
    fly(plaques);
    fly(plaques);
    expect(drawn.wipes).toBe(1); // nothing changed, nothing painted
    const { asked, portraits } = sheet();
    plaques.setPortraits(portraits);
    fly(plaques);
    expect(asked.map((a) => a.host)).toEqual(['tokyo']);
    asked.length = 0;
    for (let i = 0; i < 5; i++) {
      const e = ENDING_TIMES.creditsStart + (i + 0.5) * ENDING_TIMES.creditSeconds;
      plaques.updateEndingHud(e, false, 'ride', true, 0, endingHudPose(e, false, true));
    }
    expect([...new Set(asked.map((a) => a.host))]).toEqual([...FINALE_HOST_IDS]);
  });

  it('leave the drawn face to a host they do not have, and go with the badge', () => {
    const plaques = badge('accra');
    const { asked, portraits } = sheet(false);
    plaques.setPortraits(portraits);
    fly(plaques);
    expect(asked).toHaveLength(1);
    expect(drawn.arcs).toBeGreaterThan(6);
    plaques.dispose();
    expect(portraits.dispose).toHaveBeenCalledTimes(1);
  });
});

describe('fetching them', () => {
  const session = () => {
    const gameplayScene = new THREE.Scene();
    return new FinaleSession({
      renderer: { capabilities: { getMaxAnisotropy: () => 1 }, xr: { isPresenting: false } },
      gameplayScene,
      rig: new THREE.Group(),
      room: new THREE.Group(),
      cabFrame: new THREE.Group(),
      comfortOverlay: new THREE.Object3D(),
      overlayCard: { hide: () => undefined },
      place: { holder: null, giveBack: () => undefined },
      soundEngine: { setFinaleDucked: () => undefined, hasFinaleTrack: () => false, getDebugInfo: () => ({ bundledTracks: 0 }) },
      isReducedMotion: () => false,
      isPassthrough: () => false,
      onExitSanctuary: () => undefined,
    } as never);
  };
  const report = (won: boolean) => ({ mode: 'ARCADE', worldId: 'world_1', won }) as never;
  const finishes = ['polished', 'empty', 'empty', 'empty', 'empty'] as never;
  const plaquesOf = (s: FinaleSession) => (s as unknown as { plaques: FinalePlaques }).plaques;
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it('happens with the flight, which does not wait; a run without an ending has no hosts to fetch', async () => {
    const s = session();
    s.begin({ report: report(true), finishes, forceKind: 'city' });
    const taken = vi.spyOn(plaquesOf(s), 'setPortraits');
    const { portraits } = sheet();
    answer(portraits);
    await settle();
    expect(taken).toHaveBeenCalledWith(portraits);
    s.exit();
    expect(portraits.dispose).toHaveBeenCalledTimes(1);
    load.mockClear();
    const lost = session();
    lost.begin({ report: report(false), finishes });
    expect(load).not.toHaveBeenCalled();
    lost.exit();
  });

  it('puts away a picture that comes after the ending was left, and goes on without one that never comes', async () => {
    const s = session();
    s.begin({ report: report(true), finishes, forceKind: 'city' });
    s.exit();
    const { portraits } = sheet();
    answer(portraits);
    await settle();
    expect(portraits.dispose).toHaveBeenCalledTimes(1);

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const other = session();
    other.begin({ report: report(true), finishes, forceKind: 'city' });
    refuse(new Error('404'));
    await settle();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
    fly(plaquesOf(other));
    expect(drawn.arcs).toBeGreaterThan(6);
    other.exit();
  });
});
