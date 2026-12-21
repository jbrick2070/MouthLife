// Cockpit caption strip above the dash (Sprint C6):
// - Displays meaningful sound cues (gum sore, acid rising, germ close with left/right direction,
//   zone sealed, Surge ready, helper awake) one line at a time, on by default.
// - Each shown line stays for at least 2 s; highest priority shows first; lower pending cues wait
//   and drop after 3 s; the same line never repeats within 6 s; pausing or detaching silences at once.
// - Shares DashPanel's MeshBasicMaterial shader program (0 new programs, at most 2 stereo draw calls).

import * as THREE from 'three';
import type { TextSizePref } from '../comfortPrefs';
import { vrT, vrTextKey } from '../i18n/vrText';
import { TUNING } from '../tuning';
import { placeFacingEye } from './DashPanel';
import { PANEL } from './WorldPanel';
import {
  canvasTextMeasure,
  drawFittedText,
  fitText,
  getUiPalette,
  roundRect,
  type UiRect,
} from './uiKit';

export type CaptionKind =
  | 'zoneSealed'
  | 'helperAwake'
  | 'surgeReady'
  | 'acidRising'
  | 'gumSore'
  | 'germClose';

/** Highest importance first: gum sore > acid rising > germ close > zone sealed > Surge ready > helper awake. */
export const CAPTION_PRIORITY: Readonly<Record<CaptionKind, number>> = {
  gumSore: 6,
  acidRising: 5,
  germClose: 4,
  zoneSealed: 3,
  surgeReady: 2,
  helperAwake: 1,
};

export const CAPTION_TIMING = {
  minShowSec: 2.0,
  waitExpireSec: 3.0,
  repeatCooldownSec: 6.0,
  sameFrameSec: 0.015,
  germPanThreshold: 0.35,
} as const;

/** Strip physical & canvas dimensions (2048 px/m matching DASH, never under 46 px font). */
export const CAPTION_STRIP = {
  width: 0.5,
  height: 0.0625,
  px: 1024,
  py: 128,
  distance: 0.75,
  minFontPx: 46,
} as const;

const CAPTION_TEXT_RECT: UiRect = {
  x: 34,
  y: 8,
  w: CAPTION_STRIP.px - 68,
  h: CAPTION_STRIP.py - 16,
};

/** Maps a sound cue (and optional stereo pan, -1 left to +1 right) to its English caption key. */
export function captionLine(kind: CaptionKind, pan?: number): string {
  switch (kind) {
    case 'gumSore':
      return 'Gum sore';
    case 'acidRising':
      return 'Acid rising';
    case 'germClose':
      if (pan !== undefined && Number.isFinite(pan)) {
        if (pan < -CAPTION_TIMING.germPanThreshold) return 'Germ close (left)';
        if (pan > CAPTION_TIMING.germPanThreshold) return 'Germ close (right)';
      }
      return 'Germ close';
    case 'zoneSealed':
      return 'Zone sealed';
    case 'surgeReady':
      return 'Surge ready';
    case 'helperAwake':
      return 'Helper awake';
  }
}

interface ActiveCaption {
  readonly line: string;
  readonly kind: CaptionKind;
  readonly priority: number;
  readonly shownAt: number;
}

interface PendingCaption {
  readonly line: string;
  readonly kind: CaptionKind;
  readonly priority: number;
  raisedAt: number;
}

/**
 * Pure priority, timing, and repeat-suppression queue for cockpit captions.
 * Holds one active line for at least 2 s, promotes highest-priority queued cues first, drops
 * pending cues older than 3 s, and suppresses repeats of the same line within 6 s.
 */
export class CaptionQueue {
  private active: ActiveCaption | null = null;
  private readonly pending: PendingCaption[] = [];
  private readonly cooldownByLine = new Map<string, number>();

  /** Raises a sound cue at `nowSec` (monotonic seconds). */
  raise(kind: CaptionKind, pan: number | undefined, nowSec: number): void {
    this.advance(nowSec);
    const line = captionLine(kind, pan);
    const priority = CAPTION_PRIORITY[kind];

    if (this.active && this.active.line === line) return;
    const prevShown = this.cooldownByLine.get(line);
    if (prevShown !== undefined && nowSec - prevShown < CAPTION_TIMING.repeatCooldownSec - 1e-9) {
      return;
    }

    if (!this.active) {
      this.activate(line, kind, priority, nowSec);
      return;
    }

    // Same-frame tie-break: if multiple cues fire within one frame window (~15 ms), higher priority takes
    // the slot immediately and the lower one waits in the queue. Once a line has been visible longer, it
    // holds for its full minShowSec so captions never flash faster than 2 s.
    if (nowSec <= this.active.shownAt + CAPTION_TIMING.sameFrameSec && priority > this.active.priority) {
      const displaced = this.active;
      this.cooldownByLine.delete(displaced.line);
      this.enqueue(displaced.line, displaced.kind, displaced.priority, displaced.shownAt);
      this.activate(line, kind, priority, nowSec);
      return;
    }

    this.enqueue(line, kind, priority, nowSec);
  }

  /** Returns the English caption line currently visible at `nowSec`, or `null` when quiet. */
  current(nowSec: number): string | null {
    this.advance(nowSec);
    return this.active ? this.active.line : null;
  }

  /** Silences the strip at once (called on pause, detach, or captions turned off). */
  clear(): void {
    this.active = null;
    this.pending.length = 0;
    this.cooldownByLine.clear();
  }

  private activate(line: string, kind: CaptionKind, priority: number, nowSec: number): void {
    this.active = { line, kind, priority, shownAt: nowSec };
    this.cooldownByLine.set(line, nowSec);
  }

  private enqueue(line: string, kind: CaptionKind, priority: number, raisedAt: number): void {
    for (let i = 0; i < this.pending.length; i++) {
      if (this.pending[i].line === line) {
        this.pending[i].raisedAt = raisedAt;
        return;
      }
    }
    this.pending.push({ line, kind, priority, raisedAt });
  }

  private advance(nowSec: number): void {
    // Drop expired pending cues (> 3 s old).
    for (let i = this.pending.length - 1; i >= 0; i--) {
      if (nowSec - this.pending[i].raisedAt > CAPTION_TIMING.waitExpireSec + 1e-9) {
        this.pending.splice(i, 1);
      }
    }

    if (this.active && nowSec - this.active.shownAt >= CAPTION_TIMING.minShowSec - 1e-9) {
      const expireAt = this.active.shownAt + CAPTION_TIMING.minShowSec;
      this.active = null;
      this.promoteNext(nowSec, expireAt);
    }
  }

  private promoteNext(nowSec: number, slotStartSec: number): void {
    // Drop any pending cue already expired by the time the slot opened or in repeat cooldown.
    let bestIdx = -1;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      if (nowSec - p.raisedAt > CAPTION_TIMING.waitExpireSec + 1e-9) {
        this.pending.splice(i, 1);
        continue;
      }
      const prev = this.cooldownByLine.get(p.line);
      if (prev !== undefined && nowSec - prev < CAPTION_TIMING.repeatCooldownSec - 1e-9) {
        this.pending.splice(i, 1);
        continue;
      }
      if (
        bestIdx === -1 ||
        p.priority > this.pending[bestIdx].priority ||
        (p.priority === this.pending[bestIdx].priority && p.raisedAt < this.pending[bestIdx].raisedAt)
      ) {
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      const next = this.pending.splice(bestIdx, 1)[0];
      // Anchor shownAt to `nowSec` so the newly promoted line always remains visible for at least 2 full seconds.
      void slotStartSec;
      this.activate(next.line, next.kind, next.priority, nowSec);
    }
  }
}

/**
 * 3D canvas caption strip mounted to `cabFrame` above `DashPanel`.
 * Uses DashPanel's exact canvas texture & MeshBasicMaterial settings (0 new shader programs).
 */
export class CaptionStrip {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private prewarmed = false;
  private drawnTextKey = '';
  private drawnLine = '';
  private drawnTextSize: TextSizePref = 1;
  private drawnHighContrast = false;
  private drawnBasePx = 0;
  private placedBelowDeg = -1;
  private placement: 'cab' | 'table' = 'cab';
  lastFontPx = 0;

  constructor(anisotropy = 8) {
    const clampedAniso = Math.min(8, Math.max(1, anisotropy));
    this.canvas = document.createElement('canvas');
    this.canvas.width = CAPTION_STRIP.px;
    this.canvas.height = CAPTION_STRIP.py;
    this.g = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.anisotropy = clampedAniso;

    const material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      toneMapped: false,
      fog: false,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(CAPTION_STRIP.width, CAPTION_STRIP.height),
      material,
    );
    this.mesh.name = 'quest-caption-strip';
    this.mesh.renderOrder = 901;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.syncPlacement();
  }

  /** Canvas textures for `startPrewarm` upload. */
  get canvasTextures(): THREE.CanvasTexture[] {
    return [this.texture];
  }

  /** Places the strip above the dash using `TUNING.captionBelowDeg` (cab view only). */
  syncPlacement(): void {
    if (this.placement !== 'cab') return;
    const deg = TUNING.captionBelowDeg.value;
    if (deg === this.placedBelowDeg) return;
    this.placedBelowDeg = deg;
    placeFacingEye(this.mesh, CAPTION_STRIP.distance, 0, deg);
  }

  /** Sprint 06: Mounts the single caption strip above the cab dash. */
  attachToCab(parent: THREE.Object3D): void {
    if (this.mesh.parent !== parent) parent.add(this.mesh);
    this.placement = 'cab';
    this.mesh.scale.setScalar(1);
    this.placedBelowDeg = -1;
    this.syncPlacement();
  }

  /** Sprint 06: Mounts the single caption strip cleanly below the table WorldPanel mesh. */
  attachToTable(parent: THREE.Object3D, tableScale = 1): void {
    const safeScale = Number.isFinite(tableScale) && tableScale > 0 ? tableScale : 1;
    if (this.mesh.parent !== parent) parent.add(this.mesh);
    this.placement = 'table';
    this.mesh.scale.setScalar(safeScale);
    this.mesh.position.set(0, -(PANEL.height * 0.5 + 0.012 + CAPTION_STRIP.height * safeScale * 0.5), 0.002);
    this.mesh.rotation.set(0, 0, 0);
  }

  /** Paints an initial empty dark-glass frame before prewarm so GPU upload completes once at mount. */
  prewarmPaint(): void {
    if (this.prewarmed || this.drawnLine) return;
    this.prewarmed = true;
    this.g.clearRect(0, 0, CAPTION_STRIP.px, CAPTION_STRIP.py);
    this.texture.needsUpdate = true;
  }

  /** Shows a translated caption line, or hides the strip when `line` is `null`. */
  show(line: string | null, textSize: TextSizePref = 1, highContrast = false): void {
    if (!line) {
      this.mesh.visible = false;
      return;
    }
    this.syncPlacement();
    this.mesh.visible = true;
    const basePx = Math.max(CAPTION_STRIP.minFontPx, Math.round(TUNING.captionTextPx.value));
    const textKey = vrTextKey();
    if (
      textKey === this.drawnTextKey &&
      line === this.drawnLine &&
      textSize === this.drawnTextSize &&
      highContrast === this.drawnHighContrast &&
      basePx === this.drawnBasePx
    ) {
      return;
    }
    this.drawnTextKey = textKey;
    this.drawnLine = line;
    this.drawnTextSize = textSize;
    this.drawnHighContrast = highContrast;
    this.drawnBasePx = basePx;
    this.paint(line, basePx, textSize, highContrast);
    this.texture.needsUpdate = true;
  }

  /** Forces redraw on the next `show()` (called after a language change). */
  invalidate(): void {
    this.drawnTextKey = '';
    this.drawnLine = '';
  }

  private paint(line: string, basePx: number, textSize: TextSizePref, highContrast: boolean): void {
    const g = this.g;
    const w = CAPTION_STRIP.px;
    const h = CAPTION_STRIP.py;
    g.clearRect(0, 0, w, h);

    const palette = getUiPalette('#67e8f9', '#5eead4', highContrast);
    roundRect(g, 8, 6, w - 16, h - 12, 30);
    g.fillStyle = highContrast ? 'rgba(2, 8, 18, 0.98)' : 'rgba(6, 17, 34, 0.90)';
    g.fill();
    g.lineWidth = highContrast ? 4 : 3;
    g.strokeStyle = highContrast ? '#ffffff' : palette.accentFg;
    g.stroke();

    const translated = vrT(line);
    const fit = fitText(
      translated,
      CAPTION_TEXT_RECT,
      {
        sizePx: basePx,
        floorPx: CAPTION_STRIP.minFontPx,
        textSize,
        weight: 700,
      },
      canvasTextMeasure(g),
    );
    this.lastFontPx = Math.max(CAPTION_STRIP.minFontPx, fit.fontPx);
    const drawFit = fit.fontPx >= CAPTION_STRIP.minFontPx ? fit : { ...fit, fontPx: CAPTION_STRIP.minFontPx };
    drawFittedText(g, drawFit, CAPTION_TEXT_RECT, {
      align: 'center',
      vAlign: 'middle',
      color: palette.titleFg,
    });
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
