import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FINALE_HOST_IDS } from '../src/config/cityFinale';
import { HOST_CITIES } from '../src/config/hostsAndHistory';
import { loadHostPortraits, type BadgeSpot } from '../src/quest/finale/hostPortraits';

const SHEET = 768;
const spot = (more: Partial<BadgeSpot> = {}): BadgeSpot => ({ cx: 165, cy: 490, size: 230, toward: 1, wave: 0, ...more });
/** How many people a city's host is: "Marcus & Celine Beaumont" are two (FinalePlaques.ts counts them the same way). */
const people = (id: string) => (HOST_CITIES.find((h) => h.id === id)!.hostName.includes('&') ? 2 : 1);

async function portraits() {
  const close = vi.fn();
  vi.stubGlobal('fetch', async () => new Response(new Uint8Array(4)));
  vi.stubGlobal('createImageBitmap', async () => ({ width: SHEET, height: SHEET, close }));
  return { hosts: await loadHostPortraits(), close };
}

/** A canvas that writes down what is drawn and in which order. */
function canvas() {
  const calls: { name: string; args: number[] }[] = [];
  const g = new Proxy({} as Record<string, unknown>, {
    get: (_, name: string) => (...args: unknown[]) => void calls.push({ name, args: args.filter((a) => typeof a === 'number') as number[] }),
    set: () => true,
  }) as unknown as CanvasRenderingContext2D;
  return { g, calls, pictures: () => calls.filter((c) => c.name === 'drawImage').map((c) => c.args) };
}

describe("an ending's thank-you badge: the painted hosts", () => {
  afterEach(() => vi.unstubAllGlobals());

  it('ships one sheet, 768 by 768, with see-through parts', () => {
    const b = readFileSync(fileURLToPath(new URL('../src/quest/assets/ride/host_portraits.webp', import.meta.url)));
    expect(b.toString('latin1', 8, 16)).toBe('WEBPVP8X');
    expect([1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3), (b[20] & 0x10) !== 0]).toEqual([SHEET, SHEET, true]);
  });

  it('has a picture of its own for every host in the game, and none for anybody else', async () => {
    const { hosts } = await portraits();
    const seen = new Set<string>();
    let count = 0;
    for (const id of FINALE_HOST_IDS) {
      for (let p = 0; p < people(id); p++) {
        const { g, pictures } = canvas();
        expect(hosts.draw(g, id, p, spot()), `${id} ${p}`).toBe(true);
        const [arm, face] = pictures();
        for (const [x, y, w, h] of [arm, face]) {
          expect([x >= 0, y >= 0, x + w <= SHEET, y + h <= SHEET], `${id} ${p} inside the sheet`).toEqual([true, true, true, true]);
          seen.add(`${x},${y}`);
        }
        count += 2;
      }
      const { g, calls } = canvas();
      expect(hosts.draw(g, id, people(id), spot()), `${id}: one person too many`).toBe(false);
      expect(calls).toEqual([]);
    }
    expect(seen.size).toBe(count);
    expect(hosts.draw(canvas().g, 'atlantis', 0, spot())).toBe(false);
  });

  it('fills the ring with the face, over the arm that comes up from behind it', async () => {
    const { hosts } = await portraits();
    const { g, calls, pictures } = canvas();
    hosts.draw(g, 'accra', 0, spot());
    expect(pictures()[1].slice(4)).toEqual([165 - 69, 490 - 69, 138, 138]);
    // Arm, then the round window, then the face in it, then the ring over both.
    expect(calls.map((c) => c.name).filter((n) => ['drawImage', 'clip', 'stroke'].includes(n))).toEqual(['drawImage', 'clip', 'drawImage', 'stroke']);
  });

  it('waves on the side it is told to, mirrored on the left, and holds still without a wave', async () => {
    const { hosts } = await portraits();
    const pose = (more: Partial<BadgeSpot>) => {
      const { g, calls } = canvas();
      hosts.draw(g, 'tokyo', 0, spot(more));
      const of = (name: string) => calls.find((c) => c.name === name)!.args;
      return { x: of('translate')[0], mirror: of('scale')[0], lean: of('rotate')[0] };
    };
    const [right, left] = [pose({}), pose({ toward: -1 })];
    expect(right.x).toBeGreaterThan(165);
    expect(left.x).toBeLessThan(165);
    expect([right.mirror, left.mirror]).toEqual([1, -1]);
    expect(left.lean).toBe(right.lean);
    expect(pose({ wave: 0.5 }).lean - pose({ wave: -0.5 }).lean).toBeGreaterThan(0.3);
  });

  it('draws nothing once it is put away, so the badge falls back to its own face', async () => {
    const { hosts, close } = await portraits();
    hosts.dispose();
    hosts.dispose();
    expect(close).toHaveBeenCalledTimes(1);
    expect(hosts.draw(canvas().g, 'toronto', 0, spot())).toBe(false);
  });

  it('says so when the sheet cannot be fetched', async () => {
    vi.stubGlobal('fetch', async () => new Response(null, { status: 404 }));
    await expect(loadHostPortraits()).rejects.toThrow('404');
  });
});
