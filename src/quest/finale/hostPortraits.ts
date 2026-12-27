// The hosts of the five cities, painted, for an ending's thank-you badge: a portrait in the gold ring and an arm that
// waves from behind it. scripts/quest/packHosts.mjs makes the picture. The badge draws simple faces of its own until this
// has loaded, and keeps them if it cannot be.

import sheetUrl from '../assets/ride/host_portraits.webp?url';

/** Who is where in the picture, by host city. New Orleans has two hosts: Marcus in front, Celine behind. */
const PLACES: Readonly<Record<string, readonly number[]>> = {
  toronto: [0], new_orleans: [1, 2], tokyo: [3], accra: [4], orbit_aurora: [5],
  // The guest expeditions are led by the same field teams.
  geyser_reef: [4], lantern_canals: [1, 2], prism_vault: [5],
};

export interface BadgeSpot {
  /** The middle of the ring, and the size everything in the badge is measured by (the ring's radius is 0.3 of it). */
  readonly cx: number;
  readonly cy: number;
  readonly size: number;
  /** The side the arm waves on: 1 right, -1 left. */
  readonly toward: number;
  /** The swing of the wave, -0.5 to 0.5; 0 holds the hand still. */
  readonly wave: number;
}

export interface HostPortraits {
  /** Paints one host (0 is the one in front). False when there is no picture of them: the badge then draws its own face. */
  draw(g: CanvasRenderingContext2D, host: string, person: number, spot: BadgeSpot): boolean;
  dispose(): void;
}

export async function loadHostPortraits(): Promise<HostPortraits> {
  const r = await fetch(sheetUrl);
  if (!r.ok) throw new Error(`hosts: ${sheetUrl} answered ${r.status}`);
  let sheet: ImageBitmap | null = await createImageBitmap(await r.blob());
  return {
    draw(g, host, person, { cx, cy, size, toward, wave }) {
      const place = PLACES[host]?.[person];
      if (!sheet || place === undefined) return false;
      const ring = size * 0.3;
      // The arm first, so that its sleeve comes up from behind the ring. The picture has the thumb on the left, toward the
      // face; on the other side it is mirrored. The wrist is a little right of the picture's middle.
      const long = size * 0.5;
      g.save();
      g.translate(cx + toward * size * 0.14, cy - size * 0.02);
      g.scale(toward < 0 ? -1 : 1, 1);
      g.rotate(0.26 + 0.4 * (toward < 0 ? -wave : wave));
      // Read from inside the clear gap round each arm: any nearer to the portraits and their last row shows as a line.
      g.drawImage(sheet, place * 128 + 1, 516, 126, 252, -long * 0.277, -long, long * 0.5, long);
      g.restore();

      g.save();
      g.beginPath();
      g.arc(cx, cy, ring, 0, Math.PI * 2);
      g.clip();
      g.drawImage(sheet, (place % 3) * 256, Math.floor(place / 3) * 256, 256, 256, cx - ring, cy - ring, ring * 2, ring * 2);
      g.restore();
      g.strokeStyle = '#f2bf4f';
      g.lineWidth = size * 0.035;
      g.beginPath();
      g.arc(cx, cy, ring, 0, Math.PI * 2);
      g.stroke();
      return true;
    },
    dispose() {
      sheet?.close?.();
      sheet = null;
    },
  };
}
