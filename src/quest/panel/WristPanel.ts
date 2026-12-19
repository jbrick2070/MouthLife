// D5: Steering-hand Wrist Panel (docs/vr-sprint-plan.md D5).
// - Shown on the steering hand when the inside of the wrist faces the eyes within `palmToHeadDeg`
//   (45 deg) for `wristShowSec` (0.3 s); hides only once rotated past `wristOffDeg` (60 deg) so it
//   cannot flicker. Hidden whenever a card is open, away, in flights, or gripping the virtual stick.
// - Shows the Surge meter, zone progress segments, and 4 touch buttons (Dye, Surge, Map, Pause)
//   pressed by the other hand's fingertip through D3's `pokeStep`.
// - One small mipmapped CanvasTexture redrawn ONLY when its state key (including `vrTextKey()`)
//   changes; shares DashPanel/CaptionStrip's `MeshBasicMaterial` program (0 extra shader programs).

import * as THREE from 'three';
import { vrT, vrTextKey } from '../i18n/vrText';
import type { PokeBounds } from '../input/poke';
import type { Vec3 } from '../rig';
import { TUNING } from '../tuning';
import {
  canvasTextMeasure,
  drawFittedText,
  fitText,
  getUiPalette,
  roundRect,
  type UiRect,
} from './uiKit';

export type WristButtonId = 'dye' | 'surge' | 'map' | 'pause';

export const WRIST_BUTTON_ORDER: readonly WristButtonId[] = ['dye', 'surge', 'map', 'pause'] as const;

/** Wrist panel physical & canvas dimensions (metres in cabFrame, ~3280 px/m for crisp close-up reading). */
export const WRIST_PANEL = {
  width: 0.156,
  height: 0.104,
  px: 512,
  py: 340,
  pressDepthM: 0.008,
} as const;

export interface WristButtonSpec {
  readonly id: WristButtonId;
  readonly label: string;
  readonly rect: UiRect;
  /** Button centre in panel-local metres (origin at panel centre, +x right, +y up). */
  readonly cx: number;
  readonly cy: number;
  readonly bounds: PokeBounds;
}

function makeButtonSpec(id: WristButtonId, label: string, rect: UiRect): WristButtonSpec {
  const uCenter = (rect.x + rect.w * 0.5) / WRIST_PANEL.px;
  const vCenterFromTop = (rect.y + rect.h * 0.5) / WRIST_PANEL.py;
  const cx = (uCenter - 0.5) * WRIST_PANEL.width;
  const cy = (0.5 - vCenterFromTop) * WRIST_PANEL.height;
  const halfW = (rect.w / WRIST_PANEL.px) * WRIST_PANEL.width * 0.5;
  const halfH = (rect.h / WRIST_PANEL.py) * WRIST_PANEL.height * 0.5;
  return {
    id,
    label,
    rect,
    cx,
    cy,
    bounds: { halfW, halfH, maxDepthM: WRIST_PANEL.pressDepthM },
  };
}

/** 2x2 tactile button grid in the lower 56% of the wrist display (generous gutters for fingertip pokes). */
export const WRIST_BUTTON_SPECS: readonly WristButtonSpec[] = [
  makeButtonSpec('dye', 'Dye', { x: 20, y: 146, w: 226, h: 78 }),
  makeButtonSpec('surge', 'Surge', { x: 266, y: 146, w: 226, h: 78 }),
  makeButtonSpec('map', 'Map', { x: 20, y: 240, w: 226, h: 78 }),
  makeButtonSpec('pause', 'Pause', { x: 266, y: 240, w: 226, h: 78 }),
] as const;

export interface WristFacingState {
  shown: boolean;
  holdSec: number;
}

export function createWristFacingState(): WristFacingState {
  return { shown: false, holdSec: 0 };
}

export function resetWristFacingState(state: WristFacingState): void {
  state.shown = false;
  state.holdSec = 0;
}

/**
 * Angle in degrees between the steering hand's inner-wrist/palm normal (`-palmUp`) and the vector
 * from the palm to the player's eyes (in XR reference metres). Returns `null` if degenerate.
 */
export function innerWristAngleDeg(
  palmPos: Readonly<Vec3> | null,
  palmUp: Readonly<Vec3> | null,
  headRef: Readonly<Vec3> | null,
): number | null {
  if (!palmPos || !palmUp || !headRef) return null;
  const tx = headRef.x - palmPos.x;
  const ty = headRef.y - palmPos.y;
  const tz = headRef.z - palmPos.z;
  const tLen = Math.hypot(tx, ty, tz);
  const uLen = Math.hypot(palmUp.x, palmUp.y, palmUp.z);
  if (!(tLen > 1e-5) || !(uLen > 1e-5)) return null;
  // Inner wrist / palm faces along -palmUp (matches hands.ts palmYield convention).
  const dot = (-palmUp.x * tx - palmUp.y * ty - palmUp.z * tz) / (uLen * tLen);
  const clamped = Math.max(-1, Math.min(1, dot));
  return Math.acos(clamped) * (180 / Math.PI);
}

/**
 * Pure hysteresis state machine for showing/hiding the wrist panel (D5):
 * - Turns ON once `angleDeg <= palmToHeadDeg` (45 deg) continuously for `wristShowSec` (0.3 s).
 * - Stays ON across the hysteresis band `(palmToHeadDeg .. wristOffDeg]` (45..60 deg) so it cannot flicker.
 * - Turns OFF when `angleDeg > wristOffDeg` (60 deg) or `angleDeg === null`.
 */
export function wristFacing(state: WristFacingState, angleDeg: number | null, dt: number): boolean {
  if (angleDeg === null || !Number.isFinite(angleDeg)) {
    state.shown = false;
    state.holdSec = 0;
    return false;
  }
  const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const onDeg = TUNING.palmToHeadDeg.value;
  const offDeg = Math.max(onDeg + 5, TUNING.wristOffDeg.value);

  if (!state.shown) {
    if (angleDeg <= onDeg) {
      state.holdSec += safeDt;
      if (state.holdSec >= TUNING.wristShowSec.value - 1e-9) {
        state.shown = true;
      }
    } else {
      state.holdSec = 0;
    }
    return state.shown;
  }

  if (angleDeg > offDeg) {
    state.shown = false;
    state.holdSec = 0;
  }
  return state.shown;
}

export interface WristZoneSegment {
  readonly clean: number;
  readonly sealed: boolean;
  readonly active: boolean;
}

export interface WristButtonVisual {
  readonly near: boolean;
  readonly pressed: boolean;
}

export interface WristPanelModel {
  readonly surgeRatio: number;
  readonly surgeReady: boolean;
  readonly zones: readonly WristZoneSegment[];
  readonly buttons: readonly WristButtonVisual[];
  readonly paused: boolean;
  readonly highContrast: boolean;
}

/** Compact key determining when the wrist canvas must redraw (always includes `vrTextKey()`). */
export function wristPanelKey(m: WristPanelModel): string {
  const surgePct = Math.max(0, Math.min(100, Math.round(m.surgeRatio * 100)));
  let zones = '';
  for (let i = 0; i < m.zones.length; i++) {
    const z = m.zones[i];
    const pct = Math.max(0, Math.min(20, Math.round(z.clean * 20)));
    zones += `${z.sealed ? 'S' : pct}${z.active ? '*' : ''},`;
  }
  let btns = '';
  for (let i = 0; i < WRIST_BUTTON_SPECS.length; i++) {
    const b = m.buttons[i];
    btns += b?.pressed ? '2' : b?.near ? '1' : '0';
  }
  return `${vrTextKey()}|${surgePct}|${m.surgeReady ? 1 : 0}|${zones}|${btns}|${m.paused ? 1 : 0}|${m.highContrast ? 1 : 0}`;
}

const PREWARM_MODEL: WristPanelModel = {
  surgeRatio: 0,
  surgeReady: false,
  zones: [
    { clean: 0, sealed: false, active: true },
    { clean: 0, sealed: false, active: false },
    { clean: 0, sealed: false, active: false },
  ],
  buttons: [
    { near: false, pressed: false },
    { near: false, pressed: false },
    { near: false, pressed: false },
    { near: false, pressed: false },
  ],
  paused: false,
  highContrast: false,
};

function wristButtonLabel(id: WristButtonId): string {
  switch (id) {
    case 'dye':
      return vrT('Dye');
    case 'surge':
      return vrT('Surge');
    case 'map':
      return vrT('Map');
    case 'pause':
      return vrT('Pause');
  }
}

/**
 * 3D steering-wrist gauntlet HUD mounted inside `cabFrame`.
 * Uses `CaptionStrip` / `DashPanel`'s exact `MeshBasicMaterial` flags so it adds 0 shader programs.
 */
export class WristPanel {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private lastKey = '';
  private lastTextKey = '';
  private lastSurgePct = -1;
  private lastSurgeReady = false;
  private lastPaused = false;
  private lastHighContrast = false;
  private lastBtnMask = -1;
  private lastZoneCount = -1;
  private readonly lastZoneClean = new Int8Array(8);
  private lastZoneSealedMask = -1;
  private lastZoneActiveIdx = -2;
  private drawCount = 0;
  private disposed = false;

  // Scratch vectors & matrix for zero-alloc placement and poke coordinate conversion.
  private readonly toEye = new THREE.Vector3();
  private readonly panelRight = new THREE.Vector3();
  private readonly panelUp = new THREE.Vector3();
  private readonly panelMat = new THREE.Matrix4();
  private readonly worldScratch = new THREE.Vector3();
  private readonly invMatrix = new THREE.Matrix4();

  constructor(anisotropy = 8) {
    const clampedAniso = Math.min(8, Math.max(1, anisotropy));
    this.canvas = document.createElement('canvas');
    this.canvas.width = WRIST_PANEL.px;
    this.canvas.height = WRIST_PANEL.py;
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
      depthTest: true,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(WRIST_PANEL.width, WRIST_PANEL.height),
      material,
    );
    this.mesh.name = 'quest-wrist-panel';
    this.mesh.renderOrder = 910;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  get canvasTexture(): THREE.CanvasTexture {
    return this.texture;
  }

  get redrawCount(): number {
    return this.drawCount;
  }

  get renderedKey(): string {
    return this.lastKey;
  }

  /** Paints once during `startPrewarm()` so the texture uploads before frame 1. */
  prewarmPaint(): void {
    if (this.drawCount === 0) this.paint(PREWARM_MODEL);
  }

  /**
   * Positions the wrist panel in `cabFrame` metres just off the steering hand's inner wrist, facing
   * the player's eyes cleanly and keeping text level with cab `+Y`.
   */
  placeOnWrist(
    wristPosCab: Readonly<Vec3>,
    palmUpCab: Readonly<Vec3>,
    headCab: Readonly<Vec3>,
  ): void {
    const uLen = Math.hypot(palmUpCab.x, palmUpCab.y, palmUpCab.z) || 1;
    const lift = TUNING.wristPanelLiftM.value;
    // Lift along inner wrist normal (-palmUpCab) so the panel clears the pilot glove cleanly.
    const px = wristPosCab.x - (palmUpCab.x / uLen) * lift;
    const py = wristPosCab.y - (palmUpCab.y / uLen) * lift;
    const pz = wristPosCab.z - (palmUpCab.z / uLen) * lift;
    this.mesh.position.set(px, py, pz);

    // Orient +Z face toward the eyes, keeping horizontal axis level against cab +Y.
    this.toEye.set(headCab.x - px, headCab.y - py, headCab.z - pz);
    if (this.toEye.lengthSq() < 1e-6) this.toEye.set(0, 0, 1);
    else this.toEye.normalize();

    this.panelUp.set(0, 1, 0);
    this.panelRight.crossVectors(this.panelUp, this.toEye);
    if (this.panelRight.lengthSq() < 1e-5) {
      this.panelRight.set(1, 0, 0);
    } else {
      this.panelRight.normalize();
    }
    this.panelUp.crossVectors(this.toEye, this.panelRight).normalize();
    this.panelMat.makeBasis(this.panelRight, this.panelUp, this.toEye);
    this.mesh.quaternion.setFromRotationMatrix(this.panelMat);
    this.mesh.updateMatrixWorld(true);
  }

  /**
   * Transforms a world-space fingertip into button `buttonIndex`'s local metre coordinates
   * (`(0, 0)` at button centre, `+z` out of the panel face toward the player), zero allocations.
   */
  worldTipToButtonLocal(worldTip: Readonly<THREE.Vector3>, buttonIndex: number, out: Vec3): Vec3 {
    const spec = WRIST_BUTTON_SPECS[buttonIndex];
    this.invMatrix.copy(this.mesh.matrixWorld).invert();
    this.worldScratch.copy(worldTip).applyMatrix4(this.invMatrix);
    out.x = this.worldScratch.x - spec.cx;
    out.y = this.worldScratch.y - spec.cy;
    out.z = this.worldScratch.z;
    return out;
  }

  /** Writes button `id`'s centre in world coordinates into `out` (used by `wristState` test hook). */
  getButtonWorldCentre(id: WristButtonId, out: Vec3): Vec3 {
    const idx = WRIST_BUTTON_ORDER.indexOf(id);
    const spec = WRIST_BUTTON_SPECS[idx >= 0 ? idx : 0];
    this.mesh.updateMatrixWorld(true);
    this.worldScratch.set(spec.cx, spec.cy, 0).applyMatrix4(this.mesh.matrixWorld);
    out.x = this.worldScratch.x;
    out.y = this.worldScratch.y;
    out.z = this.worldScratch.z;
    return out;
  }

  /** Writes the panel's front-face unit normal (+Z) in world coordinates into `out`. */
  getWorldNormal(out: Vec3): Vec3 {
    this.mesh.updateMatrixWorld(true);
    const e = this.mesh.matrixWorld.elements;
    const nx = e[8];
    const ny = e[9];
    const nz = e[10];
    const len = Math.hypot(nx, ny, nz) || 1;
    out.x = nx / len;
    out.y = ny / len;
    out.z = nz / len;
    return out;
  }

  /** Zero-allocation primitive dirty check against the last rendered state. */
  private isDirty(model: WristPanelModel): boolean {
    const tk = vrTextKey();
    if (tk !== this.lastTextKey) return true;
    const surgePct = Math.max(0, Math.min(100, Math.round(model.surgeRatio * 100)));
    if (surgePct !== this.lastSurgePct) return true;
    if (model.surgeReady !== this.lastSurgeReady) return true;
    if (model.paused !== this.lastPaused) return true;
    if (model.highContrast !== this.lastHighContrast) return true;

    let btnMask = 0;
    for (let i = 0; i < WRIST_BUTTON_SPECS.length; i++) {
      const b = model.buttons[i];
      const code = b?.pressed ? 2 : b?.near ? 1 : 0;
      btnMask |= code << (i * 2);
    }
    if (btnMask !== this.lastBtnMask) return true;

    const zCount = Math.min(this.lastZoneClean.length, model.zones.length);
    if (zCount !== this.lastZoneCount) return true;
    let sealedMask = 0;
    let activeIdx = -1;
    for (let i = 0; i < zCount; i++) {
      const z = model.zones[i];
      const pct = Math.max(0, Math.min(20, Math.round(z.clean * 20)));
      if (pct !== this.lastZoneClean[i]) return true;
      if (z.sealed) sealedMask |= 1 << i;
      if (z.active) activeIdx = i;
    }
    if (sealedMask !== this.lastZoneSealedMask || activeIdx !== this.lastZoneActiveIdx) return true;
    return false;
  }

  /** Redraws the wrist canvas ONLY when its state has changed (zero allocations when unchanged). */
  paint(model: WristPanelModel): boolean {
    if (!this.isDirty(model)) return false;

    this.lastTextKey = vrTextKey();
    this.lastSurgePct = Math.max(0, Math.min(100, Math.round(model.surgeRatio * 100)));
    this.lastSurgeReady = model.surgeReady;
    this.lastPaused = model.paused;
    this.lastHighContrast = model.highContrast;
    let btnMask = 0;
    for (let i = 0; i < WRIST_BUTTON_SPECS.length; i++) {
      const b = model.buttons[i];
      btnMask |= (b?.pressed ? 2 : b?.near ? 1 : 0) << (i * 2);
    }
    this.lastBtnMask = btnMask;
    const zCount = Math.min(this.lastZoneClean.length, model.zones.length);
    this.lastZoneCount = zCount;
    let sealedMask = 0;
    let activeIdx = -1;
    for (let i = 0; i < zCount; i++) {
      const z = model.zones[i];
      this.lastZoneClean[i] = Math.max(0, Math.min(20, Math.round(z.clean * 20)));
      if (z.sealed) sealedMask |= 1 << i;
      if (z.active) activeIdx = i;
    }
    this.lastZoneSealedMask = sealedMask;
    this.lastZoneActiveIdx = activeIdx;
    this.lastKey = wristPanelKey(model);
    this.drawCount++;

    const g = this.g;
    const W = WRIST_PANEL.px;
    const H = WRIST_PANEL.py;
    const pal = getUiPalette('#5eead4', '#67e8f9', model.highContrast);
    const measure = canvasTextMeasure(g);

    g.clearRect(0, 0, W, H);

    // Outer rounded gauntlet frame.
    g.fillStyle = model.highContrast ? '#040a14' : 'rgba(8, 22, 42, 0.94)';
    roundRect(g, 4, 4, W - 8, H - 8, 28);
    g.fill();
    g.lineWidth = model.highContrast ? 5 : 4;
    g.strokeStyle = model.surgeReady ? '#38bdf8' : pal.panelBorder;
    g.stroke();

    // ---- Top row: Zone progress (left) & Surge meter (right) ----
    const zonesLabel = vrT('Zones');
    const surgeLabel = vrT('Surge');
    const labelY = 14;

    // Zone progress bar (x: 22..246)
    const zRect: UiRect = { x: 22, y: labelY, w: 224, h: 36 };
    const zFit = fitText(zonesLabel, zRect, { sizePx: 32, floorPx: 32, weight: 700 }, measure);
    drawFittedText(g, zFit, zRect, { color: pal.mutedFg, align: 'left', vAlign: 'middle' });

    const barY = 58;
    const barH = 38;
    const segCount = Math.max(1, model.zones.length);
    const segGap = 6;
    const segW = (224 - segGap * (segCount - 1)) / segCount;
    for (let i = 0; i < segCount; i++) {
      const z = model.zones[i] ?? { clean: 0, sealed: false, active: false };
      const sx = 22 + i * (segW + segGap);
      g.fillStyle = model.highContrast ? '#111827' : 'rgba(15, 34, 58, 0.95)';
      roundRect(g, sx, barY, segW, barH, 10);
      g.fill();

      const fillRatio = z.sealed ? 1 : Math.max(0, Math.min(1, z.clean));
      if (fillRatio > 0.01) {
        g.fillStyle = z.sealed ? '#facc15' : '#2dd4bf';
        const fw = Math.max(8, segW * fillRatio);
        roundRect(g, sx, barY, fw, barH, 10);
        g.fill();
      }
      g.lineWidth = z.active ? 3.5 : 1.5;
      g.strokeStyle = z.active ? '#ffffff' : z.sealed ? '#fde047' : 'rgba(148, 163, 184, 0.45)';
      roundRect(g, sx, barY, segW, barH, 10);
      g.stroke();
    }

    // Surge meter (x: 266..490)
    const surgePct = Math.max(0, Math.min(100, Math.round(model.surgeRatio * 100)));
    const sLabelRect: UiRect = { x: 266, y: labelY, w: 144, h: 36 };
    const sFit = fitText(surgeLabel, sLabelRect, { sizePx: 32, floorPx: 32, weight: 700 }, measure);
    drawFittedText(g, sFit, sLabelRect, { color: model.surgeReady ? '#7dd3fc' : pal.mutedFg, align: 'left', vAlign: 'middle' });

    const pctRect: UiRect = { x: 412, y: labelY, w: 78, h: 36 };
    const pctFit = fitText(`${surgePct}%`, pctRect, { sizePx: 32, floorPx: 32, weight: 800 }, measure);
    drawFittedText(g, pctFit, pctRect, { color: model.surgeReady ? '#e0f2fe' : pal.bodyFg, align: 'right', vAlign: 'middle' });

    g.fillStyle = model.highContrast ? '#111827' : 'rgba(15, 34, 58, 0.95)';
    roundRect(g, 266, barY, 224, barH, 10);
    g.fill();
    if (surgePct > 0) {
      g.fillStyle = model.surgeReady ? '#38bdf8' : '#0284c7';
      roundRect(g, 266, barY, Math.max(10, 224 * (surgePct / 100)), barH, 10);
      g.fill();
    }
    g.lineWidth = model.surgeReady ? 3 : 1.5;
    g.strokeStyle = model.surgeReady ? '#bae6fd' : 'rgba(148, 163, 184, 0.45)';
    roundRect(g, 266, barY, 224, barH, 10);
    g.stroke();

    // Subtle divider between status gauges and touch buttons.
    g.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(22, 118);
    g.lineTo(W - 22, 118);
    g.stroke();

    // ---- Bottom 2x2 buttons: Dye, Surge, Map, Pause ----
    for (let i = 0; i < WRIST_BUTTON_SPECS.length; i++) {
      const spec = WRIST_BUTTON_SPECS[i];
      const vis = model.buttons[i] ?? { near: false, pressed: false };
      const r = spec.rect;
      const isSurge = spec.id === 'surge';
      const isPause = spec.id === 'pause';
      const disabledSurge = isSurge && !model.surgeReady;

      let fill: string;
      let stroke: string;
      let textColor: string;
      if (vis.pressed) {
        fill = '#38bdf8';
        stroke = '#ffffff';
        textColor = '#041224';
      } else if (isSurge && model.surgeReady) {
        fill = vis.near ? '#0ea5e9' : '#0369a1';
        stroke = '#bae6fd';
        textColor = '#ffffff';
      } else if (isPause && model.paused) {
        fill = '#f59e0b';
        stroke = '#fef08a';
        textColor = '#0b1220';
      } else if (disabledSurge) {
        fill = model.highContrast ? '#0f172a' : 'rgba(18, 32, 52, 0.72)';
        stroke = 'rgba(148, 163, 184, 0.35)';
        textColor = 'rgba(203, 213, 225, 0.55)';
      } else {
        fill = vis.near
          ? model.highContrast ? '#1e3a5f' : 'rgba(24, 64, 102, 0.96)'
          : model.highContrast ? '#0f2238' : 'rgba(16, 42, 72, 0.94)';
        stroke = vis.near ? '#7dd3fc' : pal.panelBorder;
        textColor = pal.bodyFg;
      }

      g.fillStyle = fill;
      roundRect(g, r.x, r.y, r.w, r.h, 18);
      g.fill();
      g.lineWidth = vis.pressed || vis.near ? 4 : 2.5;
      g.strokeStyle = stroke;
      g.stroke();

      const labelRect: UiRect = { x: r.x + 12, y: r.y + 8, w: r.w - 24, h: r.h - 16 };
      const labelText = wristButtonLabel(spec.id);
      const fitted = fitText(
        labelText,
        labelRect,
        {
          sizePx: 36,
          floorPx: 32,
          weight: 800,
        },
        measure,
      );
      drawFittedText(g, fitted, labelRect, {
        color: textColor,
        align: 'center',
        vAlign: 'middle',
      });
    }

    this.texture.needsUpdate = true;
    return true;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
