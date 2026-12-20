// The Quest's graphics settings (docs/quest-cockpit.md §7, fill rate): fixed foveation, the XR
// framebuffer's scale and the cab's shader detail. They sit with the cab's comfort options in main.ts;
// there is no menu yet (a test hook and the keyboard preview set them).
//
// WebXR fixes the framebuffer when the session's layer is made, and three.js makes that layer inside
// WebXRManager.setSession, so the scale must be set before it (a change applies from the next session).
// Foveation is stored by three.js and applied to the new layer there too; where the layer supports it,
// setting it again during a session changes it live. The cab's shader detail is a uniform, read every
// frame; the table always draws at TABLE_DETAIL.

import { TUNING } from './tuning';

/** The framebuffer scales offered: full, and a little under for fill rate (High uses TUNING.highScale). */
export const FRAMEBUFFER_SCALES = [1, 0.9] as const;
export type FramebufferScale = (typeof FRAMEBUFFER_SCALES)[number] | number;

/**
 * G7: Picks the starting Quality tier when nothing is stored yet.
 * Returns `'high'` ONLY for a non-touch Windows or Linux desktop browser with none of
 * Android, Oculus, Quest, or Pico in its UA; macOS, empty, unknown, or touch returns `'standard'`.
 */
export function autoQuality(env: {
  readonly userAgent?: string;
  readonly platform?: string;
  readonly maxTouchPoints?: number;
}): 'standard' | 'high' {
  const ua = env.userAgent ?? '';
  const platform = env.platform ?? '';
  const touch = env.maxTouchPoints ?? 0;
  if (!ua || touch > 0) return 'standard';
  if (/android|oculus|quest|pico|mac os|macintosh|darwin|iphone|ipad/i.test(ua)) return 'standard';
  if (/mac|win32/i.test(platform) && /mac/i.test(platform)) return 'standard';
  const desktopWin = /\bWindows\b/i.test(ua);
  const desktopLinux = /\bLinux\b/i.test(ua);
  return desktopWin || desktopLinux ? 'high' : 'standard';
}

export interface QuestGraphics {
  /** Fixed foveation, 0 (none) to 1 (high); 1 is the Quest default for this app. */
  foveation: number;
  /** The XR framebuffer's scale against the headset's recommended size. */
  framebufferScale: number;
  /** The cab's shader detail, 0-2 (`uDetail`). */
  detail: 0 | 1 | 2;
}

export const DEFAULT_GRAPHICS: Readonly<QuestGraphics> = { foveation: 1, framebufferScale: 1, detail: 1 };

/**
 * Resolves `QuestGraphics` for a C4 Quality tier (`standard` = `TUNING.standardScale` + detail 1;
 * `high` = `TUNING.highScale` + detail 2) while leaving `DEFAULT_GRAPHICS` unchanged.
 */
export function graphicsForQuality(
  quality: 'standard' | 'high',
  foveation = DEFAULT_GRAPHICS.foveation,
): QuestGraphics {
  if (quality === 'high') {
    return {
      foveation,
      framebufferScale: TUNING.highScale.value,
      detail: 2,
    };
  }
  return {
    foveation,
    framebufferScale: TUNING.standardScale.value,
    detail: 1,
  };
}

/** The part of three.js's WebXRManager a session start uses. */
export interface XrSessionStarter {
  setFramebufferScaleFactor(value: number): void;
  setFoveation(value: number): void;
  setSession(session: XRSession): Promise<void>;
}

/**
 * Starts drawing into an XR session with these settings: the framebuffer scale and the foveation are
 * given to three.js first, then the session, whose layer three.js builds with them.
 */
export async function beginXrSession(xr: XrSessionStarter, session: XRSession, g: Readonly<QuestGraphics>): Promise<void> {
  xr.setFramebufferScaleFactor(g.framebufferScale);
  xr.setFoveation(g.foveation);
  await xr.setSession(session);
}

/** The next framebuffer scale in the list (the keyboard preview cycles them). */
export function nextFramebufferScale(s: number): FramebufferScale {
  const i = (FRAMEBUFFER_SCALES as readonly number[]).indexOf(s);
  return FRAMEBUFFER_SCALES[(i + 1) % FRAMEBUFFER_SCALES.length];
}

/** The next shader detail, 0 → 1 → 2 → 0. */
export function nextDetail(d: QuestGraphics['detail']): QuestGraphics['detail'] {
  return ((d + 1) % 3) as QuestGraphics['detail'];
}

/**
 * Picks the best refresh rate from `supported` for `wanted` Hz:
 * exact match first, else the lowest rate above `wanted`, else the highest available, else null.
 */
export function pickFrameRate(supported: ArrayLike<number> | null | undefined, wanted: number): number | null {
  if (!supported || supported.length === 0 || !Number.isFinite(wanted)) return null;
  let lowestAbove: number | null = null;
  let highest: number | null = null;
  for (let i = 0; i < supported.length; i++) {
    const r = supported[i];
    if (!Number.isFinite(r) || r <= 0) continue;
    if (r === wanted) return r;
    if (r > wanted && (lowestAbove === null || r < lowestAbove)) lowestAbove = r;
    if (highest === null || r > highest) highest = r;
  }
  return lowestAbove ?? highest;
}

/** The slice of `XRSession` needed to ask for a target refresh rate. */
export interface FrameRateSessionLike {
  readonly supportedFrameRates?: ArrayLike<number> | null;
  updateTargetFrameRate?(rate: number): Promise<void>;
}

/**
 * After `beginXrSession`, requests `wanted` Hz (default `TUNING.targetFrameRateHz.value`) when
 * `supportedFrameRates` and `updateTargetFrameRate` both exist. Logs a refusal with `console.warn`
 * and never throws so session startup never calls `report(err)`.
 */
export async function requestTargetFrameRate(
  session: FrameRateSessionLike,
  wanted = TUNING.targetFrameRateHz.value,
): Promise<number | null> {
  if (typeof session.updateTargetFrameRate !== 'function' || !session.supportedFrameRates) return null;
  const picked = pickFrameRate(session.supportedFrameRates, wanted);
  if (picked === null) return null;
  try {
    await session.updateTargetFrameRate(picked);
    return picked;
  } catch (err) {
    console.warn('[MouthLife Quest] updateTargetFrameRate refused:', err);
    return null;
  }
}
