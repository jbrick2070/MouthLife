export interface CanvasViewport {
  left: number;
  top: number;
  width: number;
  height: number;
}

const SCRATCH_VIEWPORT: CanvasViewport = { left: 0, top: 0, width: 1, height: 1 };

/**
 * Returns the canvas's live CSS layout rectangle (or the window's inner size in headless tests where
 * `getBoundingClientRect()` is `0x0`). Mutates and returns a shared scratch object for zero per-frame
 * heap allocations; copy fields if keeping across calls.
 */
export function readCanvasViewport(
  canvas: { getBoundingClientRect?: () => { left: number; top: number; width: number; height: number } } | null | undefined,
  win: { innerWidth?: number; innerHeight?: number } = typeof window !== 'undefined' ? window : {}
): CanvasViewport {
  const r = canvas?.getBoundingClientRect?.();
  if (r && r.width >= 1 && r.height >= 1) {
    SCRATCH_VIEWPORT.left = r.left;
    SCRATCH_VIEWPORT.top = r.top;
    SCRATCH_VIEWPORT.width = r.width;
    SCRATCH_VIEWPORT.height = r.height;
    return SCRATCH_VIEWPORT;
  }
  SCRATCH_VIEWPORT.left = 0;
  SCRATCH_VIEWPORT.top = 0;
  SCRATCH_VIEWPORT.width = Math.max(1, win.innerWidth || 1);
  SCRATCH_VIEWPORT.height = Math.max(1, win.innerHeight || 1);
  return SCRATCH_VIEWPORT;
}

/** Normalized device coordinates `[-1, 1]` inside `vp` for a pointer at `(clientX, clientY)`. */
export function clientToCanvasNdc(
  clientX: number,
  clientY: number,
  vp: Readonly<CanvasViewport>
): { x: number; y: number } {
  const w = Math.max(1, vp.width);
  const h = Math.max(1, vp.height);
  return {
    x: ((clientX - vp.left) / w) * 2 - 1,
    y: -((clientY - vp.top) / h) * 2 + 1,
  };
}

/** True when an overlay DOM rect horizontally and vertically overlaps the 3D canvas viewport. */
export function rectOverlapsCanvas(
  rect: { left: number; top: number; right: number; bottom: number; width: number; height: number },
  vp: Readonly<CanvasViewport>
): boolean {
  if (rect.width <= 0 || rect.height <= 0) return false;
  const overlapW = Math.min(rect.right, vp.left + vp.width) - Math.max(rect.left, vp.left);
  const overlapH = Math.min(rect.bottom, vp.top + vp.height) - Math.max(rect.top, vp.top);
  return overlapW > 4 && overlapH > 4;
}
