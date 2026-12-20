// Five arrangements, one per local calendar day. This is a visual flourish only.
export function dailyRinsePoints(day: Date): number {
  const serial = Math.floor(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86400000);
  return [6, 8, 5, 10, 7][((serial % 5) + 5) % 5];
}

/** One direction for the level indicator and the water, with the water following a little behind. */
export function autoRinseSlosh(pacerSec: number): number {
  return Math.sin(pacerSec * 3.2) * 0.68;
}
