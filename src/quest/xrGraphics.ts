// The Quest's graphics settings (docs/quest-cockpit.md §7, fill rate): fixed foveation, the XR
// framebuffer's scale and the cab's shader detail. They sit with the cab's comfort options in main.ts;
// there is no menu yet (a test hook and the keyboard preview set them).
//
// WebXR fixes the framebuffer when the session's layer is made, and three.js makes that layer inside
// WebXRManager.setSession, so the scale must be set before it (a change applies from the next session).
// Foveation is stored by three.js and applied to the new layer there too; where the layer supports it,
// setting it again during a session changes it live. The cab's shader detail is a uniform, read every
// frame; the table always draws at TABLE_DETAIL.

/** The framebuffer scales offered: full, and a little under for fill rate. */
export const FRAMEBUFFER_SCALES = [1, 0.9] as const;
export type FramebufferScale = (typeof FRAMEBUFFER_SCALES)[number];

export interface QuestGraphics {
  /** Fixed foveation, 0 (none) to 1 (high); 1 is the Quest default for this app. */
  foveation: number;
  /** The XR framebuffer's scale against the headset's recommended size. */
  framebufferScale: FramebufferScale;
  /** The cab's shader detail, 0-2 (`uDetail`). */
  detail: 0 | 1 | 2;
}

export const DEFAULT_GRAPHICS: Readonly<QuestGraphics> = { foveation: 1, framebufferScale: 1, detail: 1 };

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
export function nextFramebufferScale(s: FramebufferScale): FramebufferScale {
  const i = FRAMEBUFFER_SCALES.indexOf(s);
  return FRAMEBUFFER_SCALES[(i + 1) % FRAMEBUFFER_SCALES.length];
}

/** The next shader detail, 0 → 1 → 2 → 0. */
export function nextDetail(d: QuestGraphics['detail']): QuestGraphics['detail'] {
  return ((d + 1) % 3) as QuestGraphics['detail'];
}
