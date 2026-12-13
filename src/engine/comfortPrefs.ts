/**
 * Two comfort settings kept on this device beside Less Camera Motion (accessibility pass,
 * December 2026): the size of the text on every screen, and whether the game vibrates.
 *
 * Both live in localStorage only, never in the save, so Sync Codes and the JSON backup are
 * unchanged, and Erase Save keeps them like the other comfort settings (tests/eraseSave.test.ts).
 */

// ---------------------------------------------------------------- text size

export const TEXT_SIZE_KEY = 'mouthlife.textSize';
export const TEXT_SIZES = ['standard', 'large', 'larger'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

/**
 * How much bigger each setting makes the text. Every font size in the stylesheets is in rem, so
 * the root's size scales all of them; a percentage keeps whatever the browser, the WebView or the
 * Windows app's zoom already does.
 */
export const TEXT_SIZE_SCALE: Readonly<Record<TextSize, number>> = { standard: 1, large: 1.25, larger: 1.5 };

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readTextSize(): TextSize {
  try {
    const saved = storage()?.getItem(TEXT_SIZE_KEY);
    return (TEXT_SIZES as readonly string[]).includes(saved ?? '') ? (saved as TextSize) : 'standard';
  } catch {
    return 'standard';
  }
}

/** Puts the setting on `<html>` (`data-text-size`, read by main.css); Standard removes it. */
export function applyTextSize(size: TextSize, root: HTMLElement | null = typeof document === 'undefined' ? null : document.documentElement): void {
  if (!root) return;
  if (size === 'standard') root.removeAttribute('data-text-size');
  else root.setAttribute('data-text-size', size);
}

export function writeTextSize(size: TextSize): void {
  try {
    if (size === 'standard') storage()?.removeItem(TEXT_SIZE_KEY);
    else storage()?.setItem(TEXT_SIZE_KEY, size);
  } catch {
    // storage full or blocked: the size still applies for this visit
  }
  applyTextSize(size);
}

// ---------------------------------------------------------------- vibration

export const VIBRATION_KEY = 'mouthlife.vibration';

/**
 * Phone haptics (the Android app) and controller rumble. On unless switched off; separate from
 * Less Camera Motion, which only calms what moves on the screen.
 */
export function readVibrationEnabled(): boolean {
  try {
    return storage()?.getItem(VIBRATION_KEY) !== '0';
  } catch {
    return true;
  }
}

export function writeVibrationEnabled(on: boolean): void {
  try {
    storage()?.setItem(VIBRATION_KEY, on ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

/**
 * The 2-Min Brush's haptic cues, so a brush can be followed without looking or hearing: a light
 * tap for a new quadrant (and floss's switch to the lower teeth), a firmer one when a stage starts
 * or its time is up, and the longest for the end. Same moments as the Apple Watch's haptics
 * (`WatchSession.haptic(for:)`: quadrant, stage start, done).
 */
export type BrushHapticCue = 'quadrant' | 'stage' | 'done';
export const BRUSH_HAPTICS: Readonly<Record<BrushHapticCue, { strength01: number; durationMs: number }>> = {
  quadrant: { strength01: 0.45, durationMs: 45 },
  stage: { strength01: 0.75, durationMs: 110 },
  done: { strength01: 0.9, durationMs: 160 },
};
