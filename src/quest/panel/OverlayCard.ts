// Single reusable interactive 3D canvas card host for Quest VR overlay cards
// (3-view Victory Score Card + More list, Settings, and All-Cities selector).
// Hidden during normal play (0 extra draw calls); prewarmed once on mount so zero shader compiles
// happen mid-play. Card layouts live in `panel/cards/*` built on `panel/uiKit.ts`.

import * as THREE from 'three';
import type { AimRay } from '../cockpit/reticle';
import type { TextSizePref } from '../comfortPrefs';
import { vrTextKey } from '../i18n/vrText';
import { DEFAULT_CONTROL_NAMES, type ControlNames } from '../input/controlLabels';
import type { ReachPref } from '../comfortPrefs';
import { reachDistanceM } from '../places/homeLayout';
import { TUNING } from '../tuning';
import { drawCitiesCard } from './cards/citiesCard';
import { drawPauseCard, type PauseButtonSpec } from './cards/pauseCard';
import { drawSettingsCard } from './cards/settingsCard';
import { drawVictoryCard, victoryViewModelKey } from './cards/victoryCard';
import { placeFacingEye } from './DashPanel';
import { roundRect, UI_CARD, type UiRect } from './uiKit';
import type {
  CityPickerItem,
  SettingsRowSpec,
  SettingsTabId,
  VictoryViewId,
  VictoryViewModel,
} from './victoryModel';
import { panelYawToward, turnPanel, type PanelPlacement } from './WorldPanel';

export const OVERLAY_CARD = {
  width: 1.24,
  height: 0.88,
  px: UI_CARD.px,
  py: UI_CARD.py,
  cabDistance: 1.56,
  /** Reachable distance when hands are in use (< 0.70 m); single source of truth in `TUNING.cardReachM` (D3). */
  reachDistance: TUNING.cardReachM.default,
  cabBelowDeg: 5,
  sanctuaryDistance: 1.88,
} as const;

export type CardRect = UiRect;

export interface OverlayHit {
  u: number;
  v: number;
  buttonIndex: number;
}

/** Holds cab card reach distance briefly across hand-tracking flicker before pulling back. */
export function stepCabCardReach(
  currentReach: boolean,
  handsActive: boolean,
  dt: number,
  leaveTimer: { sec: number },
): boolean {
  if (handsActive) {
    leaveTimer.sec = 0;
    return true;
  }
  if (!currentReach) {
    leaveTimer.sec = 0;
    return false;
  }
  const safeDt = dt > 0 && Number.isFinite(dt) ? dt : 0;
  leaveTimer.sec += safeDt;
  if (leaveTimer.sec >= TUNING.cardReachLeaveSec.value) {
    leaveTimer.sec = 0;
    return false;
  }
  return true;
}

export interface ShowVictoryCardOptions {
  readonly view?: VictoryViewId;
  readonly moreOpen?: boolean;
  readonly litStars?: number;
  readonly textSize?: TextSizePref;
  readonly highContrast?: boolean;
  readonly controlNames?: ControlNames;
}

export interface ShowPauseCardOptions {
  readonly cityId: string;
  readonly cityTitle: string;
  readonly buttons: readonly PauseButtonSpec[];
  readonly confirmRestart: boolean;
  readonly selectedIndex: number;
  readonly pointer: { u: number; v: number } | null;
  readonly textSize?: TextSizePref;
  readonly highContrast?: boolean;
  readonly controlNames?: ControlNames;
}

const TEST_HOOKS = import.meta.env.DEV || import.meta.env.VITE_TEST_BUILD === '1';
let overlayTimerLine: string | null = null;

/** Sets the optional one-line frame-timer summary at the foot of the score card (`TEST_HOOKS` + `?timer=1` only). */
export function setOverlayTimerLine(line: string | null): void {
  if (TEST_HOOKS) {
    overlayTimerLine = line;
  }
}

const CARD_ORDER = 920;
const CARD_OVER_FADES_ORDER = 1010;
const REDRAW_MIN_INTERVAL_MS = 50;
const POINTER_QUAD_M = 0.036;

function buildPointerTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 64, 64);
  g.beginPath();
  g.arc(32, 32, 26, 0, Math.PI * 2);
  g.fillStyle = 'rgba(94, 234, 212, 0.35)';
  g.fill();
  g.beginPath();
  g.arc(32, 32, 13, 0, Math.PI * 2);
  g.fillStyle = '#5eead4';
  g.fill();
  g.lineWidth = 3.5;
  g.strokeStyle = '#ffffff';
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export class OverlayCard {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly pointerMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private readonly pointerTex: THREE.CanvasTexture;
  private readonly nowMs: () => number;
  private drawnKey = '';
  private drawnStateKey = '';
  private lastDrawMs = -Infinity;
  private hitRects: CardRect[] = [];
  private turning = false;
  private snapYaw = true;

  private readonly invMatrix = new THREE.Matrix4();
  private readonly localOrigin = new THREE.Vector3();
  private readonly localDir = new THREE.Vector3();
  private readonly localTarget = new THREE.Vector3();
  private readonly scaleScratch = new THREE.Vector3();
  private readonly hitScratch: OverlayHit = { u: 0, v: 0, buttonIndex: -1 };
  private cabReachMode = false;

  constructor(anisotropy = 8, nowMs: () => number = () => performance.now()) {
    this.nowMs = nowMs;
    const clampedAniso = Math.min(8, Math.max(1, anisotropy));
    this.canvas = document.createElement('canvas');
    this.canvas.width = OVERLAY_CARD.px;
    this.canvas.height = OVERLAY_CARD.py;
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
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(OVERLAY_CARD.width, OVERLAY_CARD.height), material);
    this.mesh.name = 'quest-overlay-card';
    this.mesh.renderOrder = CARD_ORDER;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;

    this.pointerTex = buildPointerTexture(clampedAniso);
    const pointerMat = new THREE.MeshBasicMaterial({
      map: this.pointerTex,
      transparent: true,
      toneMapped: false,
      fog: false,
      depthTest: false,
      depthWrite: false,
    });
    this.pointerMesh = new THREE.Mesh(new THREE.PlaneGeometry(POINTER_QUAD_M, POINTER_QUAD_M), pointerMat);
    this.pointerMesh.name = 'quest-overlay-pointer';
    this.pointerMesh.renderOrder = CARD_ORDER + 1;
    this.pointerMesh.frustumCulled = false;
    this.pointerMesh.visible = false;
    this.mesh.add(this.pointerMesh);
  }

  get canvasTexture(): THREE.CanvasTexture {
    return this.texture;
  }

  /** Exposes currently drawn hit boxes (for non-overlap & size checks). */
  get currentHitRects(): readonly CardRect[] {
    return this.hitRects;
  }

  private setCardRenderOrder(order: number): void {
    this.mesh.renderOrder = order;
    this.pointerMesh.renderOrder = order + 1;
  }

  private updatePointerQuad(pointer: { u: number; v: number } | null): void {
    this.pointerMesh.renderOrder = this.mesh.renderOrder + 1;
    if (!pointer) {
      this.pointerMesh.visible = false;
      return;
    }
    const u = Math.max(0, Math.min(1, pointer.u));
    const v = Math.max(0, Math.min(1, pointer.v));
    this.pointerMesh.position.set((u - 0.5) * OVERLAY_CARD.width, (0.5 - v) * OVERLAY_CARD.height, 0.001);
    this.pointerMesh.visible = true;
  }

  private shouldRedraw(stateKey: string, fullKey: string): boolean {
    if (fullKey === this.drawnKey) return false;
    const now = this.nowMs();
    const stateChanged = stateKey !== this.drawnStateKey;
    if (!stateChanged && now - this.lastDrawMs < REDRAW_MIN_INTERVAL_MS) {
      return false;
    }
    this.drawnStateKey = stateKey;
    this.drawnKey = fullKey;
    this.lastDrawMs = now;
    return true;
  }

  attachToCab(cabFrame: THREE.Object3D, reachMode = false, reachPref: ReachPref = 'normal'): void {
    if (this.mesh.parent !== cabFrame) cabFrame.add(this.mesh);
    this.setCardRenderOrder(CARD_OVER_FADES_ORDER);
    this.cabReachMode = reachMode;
    const baseDist = reachMode ? TUNING.cardReachM.value : OVERLAY_CARD.cabDistance;
    const dist = reachDistanceM(reachPref, baseDist);
    const scale = 0.84 * (dist / OVERLAY_CARD.cabDistance);
    placeFacingEye(this.mesh, dist, 0, OVERLAY_CARD.cabBelowDeg);
    this.mesh.scale.setScalar(scale);
    this.snapYaw = true;
  }

  /** H2: attaches an overlay card in front of the player inside Home's anchor group. */
  attachToHome(parent: THREE.Object3D, distM: number): void {
    if (this.mesh.parent !== parent) parent.add(this.mesh);
    this.setCardRenderOrder(CARD_OVER_FADES_ORDER);
    this.mesh.position.set(0, 0.02, -distM);
    this.mesh.rotation.set(0, 0, 0);
    this.mesh.scale.setScalar(0.84 * (distM / OVERLAY_CARD.cabDistance));
    this.snapYaw = true;
  }

  /** Whether the cab card is currently placed at fingertip reach distance (`cardReachM`). */
  get isCabReachMode(): boolean {
    return this.cabReachMode;
  }

  attachToRoom(room: THREE.Object3D, placement: PanelPlacement): void {
    if (this.mesh.parent !== room) room.add(this.mesh);
    this.setCardRenderOrder(CARD_ORDER);
    this.mesh.position.set(placement.x, placement.y + 0.18, placement.z + 0.08);
    this.mesh.rotation.set(0, 0, 0);
    this.mesh.scale.setScalar(0.76);
    this.snapYaw = true;
  }

  attachToSanctuary(
    parent: THREE.Object3D,
    anchorX: number,
    anchorY: number,
    anchorZ: number,
    yawRad: number,
    rightOffsetM = 0.22,
  ): void {
    this.setCardRenderOrder(CARD_ORDER);
    if (this.mesh.parent !== parent) parent.add(this.mesh);
    const fx = -Math.sin(yawRad);
    const fz = -Math.cos(yawRad);
    const rx = Math.cos(yawRad);
    const rz = -Math.sin(yawRad);
    const d = OVERLAY_CARD.sanctuaryDistance;
    this.mesh.position.set(anchorX + fx * d + rx * rightOffsetM, anchorY + 0.02, anchorZ + fz * d + rz * rightOffsetM);
    this.mesh.rotation.set(0, yawRad, 0);
    this.mesh.scale.setScalar(1);
    this.snapYaw = true;
  }

  faceToward(headInRoom: { x: number; z: number }, dt: number): void {
    const target = panelYawToward(this.mesh.position.x, this.mesh.position.z, headInRoom.x, headInRoom.z);
    if (this.snapYaw) {
      this.snapYaw = false;
      this.turning = false;
      this.mesh.rotation.set(0, target, 0);
      return;
    }
    const next = turnPanel(this.mesh.rotation.y, target, this.turning, dt);
    this.turning = next.turning;
    this.mesh.rotation.set(0, next.yaw, 0);
  }

  hide(): void {
    this.pointerMesh.visible = false;
    if (!this.mesh.visible && this.hitRects.length === 0) return;
    this.mesh.visible = false;
    this.hitRects = [];
    this.drawnKey = '';
    this.drawnStateKey = '';
    this.lastDrawMs = -Infinity;
  }

  prewarmPaint(): void {
    if (this.drawnKey) return;
    this.drawnKey = 'prewarm';
    this.drawnStateKey = 'prewarm';
    const g = this.g;
    g.clearRect(0, 0, OVERLAY_CARD.px, OVERLAY_CARD.py);
    roundRect(g, 10, 10, OVERLAY_CARD.px - 20, OVERLAY_CARD.py - 20, 44);
    g.fillStyle = 'rgba(7, 18, 34, 0.94)';
    g.fill();
    this.texture.needsUpdate = true;
  }

  /**
   * Hit-tests an unscaled card-local (x, y) point (within `[-width/2..width/2, -height/2..height/2]`)
   * against the active hit rects (D3). Returns a reused scratch hit object or null when outside.
   */
  hitTestLocal(localX: number, localY: number): OverlayHit | null {
    if (!this.mesh.visible) return null;
    const hw = OVERLAY_CARD.width * 0.5;
    const hh = OVERLAY_CARD.height * 0.5;
    if (localX < -hw || localX > hw || localY < -hh || localY > hh) return null;
    const u = (localX + hw) / OVERLAY_CARD.width;
    const v = 1 - (localY + hh) / OVERLAY_CARD.height;
    const px = u * OVERLAY_CARD.px;
    const py = v * OVERLAY_CARD.py;
    let buttonIndex = -1;
    for (let i = 0; i < this.hitRects.length; i++) {
      const r = this.hitRects[i];
      if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
        buttonIndex = i;
        break;
      }
    }
    this.hitScratch.u = u;
    this.hitScratch.v = v;
    this.hitScratch.buttonIndex = buttonIndex;
    return this.hitScratch;
  }

  /**
   * Projects a world-space tip point into card-local coordinates:
   * - `outLocalXY` receives unscaled card coordinates for `hitTestLocal(x, y)`.
   * - `outMetricTip` receives coordinates in real headset metres (+z in front of card face) for `pokeStep`.
   * Returns the metric half-size `{ halfW, halfH }` of the card in `outHalfSize`, or false if hidden.
   */
  worldTipToPokeSpace(
    worldTip: { readonly x: number; readonly y: number; readonly z: number },
    metresPerWorldUnit: number,
    outLocalXY: { x: number; y: number },
    outMetricTip: { x: number; y: number; z: number },
    outHalfSize: { halfW: number; halfH: number },
  ): boolean {
    if (!this.mesh.visible) return false;
    this.mesh.updateWorldMatrix(true, false);
    this.invMatrix.copy(this.mesh.matrixWorld).invert();
    this.localOrigin.set(worldTip.x, worldTip.y, worldTip.z).applyMatrix4(this.invMatrix);
    this.mesh.getWorldScale(this.scaleScratch);
    const localToMetres = this.scaleScratch.x * metresPerWorldUnit;
    outLocalXY.x = this.localOrigin.x;
    outLocalXY.y = this.localOrigin.y;
    outMetricTip.x = this.localOrigin.x * localToMetres;
    outMetricTip.y = this.localOrigin.y * localToMetres;
    outMetricTip.z = this.localOrigin.z * localToMetres;
    outHalfSize.halfW = OVERLAY_CARD.width * 0.5 * localToMetres;
    outHalfSize.halfH = OVERLAY_CARD.height * 0.5 * localToMetres;
    return true;
  }

  /** Builds a world-space aim ray perpendicular to the card face passing through `(localX, localY)`. */
  writeNormalRayAt(localX: number, localY: number, outRay: AimRay): void {
    this.mesh.updateWorldMatrix(true, false);
    this.localOrigin.set(localX, localY, 0.2).applyMatrix4(this.mesh.matrixWorld);
    this.localTarget.set(localX, localY, 0).applyMatrix4(this.mesh.matrixWorld);
    this.localDir.subVectors(this.localTarget, this.localOrigin).normalize();
    outRay.origin.x = this.localOrigin.x;
    outRay.origin.y = this.localOrigin.y;
    outRay.origin.z = this.localOrigin.z;
    outRay.direction.x = this.localDir.x;
    outRay.direction.y = this.localDir.y;
    outRay.direction.z = this.localDir.z;
  }

  hitTest(ray: AimRay | null): OverlayHit | null {
    if (!ray || !this.mesh.visible) return null;
    this.mesh.updateWorldMatrix(true, false);
    this.invMatrix.copy(this.mesh.matrixWorld).invert();
    this.localOrigin.set(ray.origin.x, ray.origin.y, ray.origin.z).applyMatrix4(this.invMatrix);
    this.localTarget
      .set(ray.origin.x + ray.direction.x, ray.origin.y + ray.direction.y, ray.origin.z + ray.direction.z)
      .applyMatrix4(this.invMatrix);
    this.localDir.subVectors(this.localTarget, this.localOrigin);
    if (this.localDir.lengthSq() < 1e-12) return null;
    this.localDir.normalize();
    if (Math.abs(this.localDir.z) < 1e-6) return null;
    const t = -this.localOrigin.z / this.localDir.z;
    if (t <= 0 || t > 10) return null;
    const hx = this.localOrigin.x + this.localDir.x * t;
    const hy = this.localOrigin.y + this.localDir.y * t;
    return this.hitTestLocal(hx, hy);
  }

  showVictory(
    vm: VictoryViewModel,
    armProgress: number,
    selectedIndex: number,
    pointer: { u: number; v: number } | null,
    reveal01 = 1,
    hasTrophyBeside = false,
    opts?: ShowVictoryCardOptions,
  ): void {
    this.mesh.visible = true;
    this.updatePointerQuad(pointer);
    const clampedArm = Math.max(0, Math.min(1, armProgress));
    const clampedRev = Math.max(0, Math.min(1, reveal01));
    const armed = clampedArm >= 1 - 1e-4 ? 1 : 0;
    const view = opts?.view ?? 'result';
    const moreOpen = opts?.moreOpen ?? false;
    const litStars = opts?.litStars ?? vm.starCount;
    const textSize = opts?.textSize ?? 1;
    const highContrast = opts?.highContrast ?? false;
    const controlNames = opts?.controlNames ?? DEFAULT_CONTROL_NAMES;
    const normalizedVm: VictoryViewModel = vm.moreButtons ? vm : { ...vm, moreButtons: [] };

    const stateKey = `${vrTextKey()}:${controlNames.key}:V:${victoryViewModelKey(normalizedVm)}:${litStars}:${view}:${moreOpen ? 1 : 0}:${textSize}:${highContrast ? 1 : 0}:${armed}:${selectedIndex}:${hasTrophyBeside ? 1 : 0}`;
    let fullKey = `${stateKey}:${Math.round(clampedArm * 1000)}:${Math.round(clampedRev * 1000)}`;
    let timerLine: string | null = null;
    if (TEST_HOOKS) {
      if (overlayTimerLine) {
        timerLine = overlayTimerLine;
        fullKey += `:TL=${overlayTimerLine}`;
      }
    }
    if (!this.shouldRedraw(stateKey, fullKey)) return;
    this.hitRects = drawVictoryCard(this.g, {
      vm: normalizedVm,
      view,
      moreOpen,
      armProgress: clampedArm,
      selectedIndex,
      reveal01: clampedRev,
      litStars,
      hasTrophyBeside,
      textSize,
      highContrast,
      timerLine,
      controlNames,
    });
    this.texture.needsUpdate = true;
  }

  showPause(opts: ShowPauseCardOptions): void {
    this.mesh.visible = true;
    this.updatePointerQuad(opts.pointer);
    const textSize = opts.textSize ?? 1;
    const highContrast = opts.highContrast ?? false;
    const controlNames = opts.controlNames ?? DEFAULT_CONTROL_NAMES;
    const btnsKey = opts.buttons.map((b) => `${b.id}:${b.label}:${b.variant ?? ''}`).join('|');
    const stateKey = `${vrTextKey()}:${controlNames.key}:P:${opts.cityId}:${opts.cityTitle}:${opts.confirmRestart ? 1 : 0}:${textSize}:${highContrast ? 1 : 0}:${btnsKey}:${opts.selectedIndex}`;
    if (!this.shouldRedraw(stateKey, stateKey)) return;
    this.hitRects = drawPauseCard(this.g, {
      cityId: opts.cityId,
      cityTitle: opts.cityTitle,
      buttons: opts.buttons,
      confirmRestart: opts.confirmRestart,
      selectedIndex: opts.selectedIndex,
      textSize,
      highContrast,
      controlNames,
    });
    this.texture.needsUpdate = true;
  }

  showSettings(
    rows: readonly SettingsRowSpec[],
    selectedIndex: number,
    pointer: { u: number; v: number } | null,
    textSize: TextSizePref = 1,
    highContrast = false,
    tab: SettingsTabId = 'play',
    controlNames: ControlNames = DEFAULT_CONTROL_NAMES,
  ): void {
    this.mesh.visible = true;
    this.updatePointerQuad(pointer);
    const stateKey = `${vrTextKey()}:${controlNames.key}:S:${tab}:${textSize}:${highContrast ? 1 : 0}:${rows.map((r) => `${r.id}=${r.label}:${r.value}:${r.primary ? 1 : 0}`).join('|')}:${selectedIndex}`;
    if (!this.shouldRedraw(stateKey, stateKey)) return;
    this.hitRects = drawSettingsCard(this.g, {
      tab,
      rows,
      selectedIndex,
      textSize,
      highContrast,
      controlNames,
    });
    this.texture.needsUpdate = true;
  }

  showCities(
    items: readonly CityPickerItem[],
    sparkleSummary: string,
    selectedIndex: number,
    pointer: { u: number; v: number } | null,
    textSize: TextSizePref = 1,
    highContrast = false,
    controlNames: ControlNames = DEFAULT_CONTROL_NAMES,
  ): void {
    this.mesh.visible = true;
    this.updatePointerQuad(pointer);
    const stateKey = `${vrTextKey()}:${controlNames.key}:C:${textSize}:${highContrast ? 1 : 0}:${items.map((c) => `${c.id}:${c.statusText}:${c.isCurrent ? 1 : 0}`).join('|')}:${sparkleSummary}:${selectedIndex}`;
    if (!this.shouldRedraw(stateKey, stateKey)) return;
    this.hitRects = drawCitiesCard(this.g, {
      items,
      sparkleSummary,
      selectedIndex,
      textSize,
      highContrast,
      controlNames,
    });
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.pointerMesh.removeFromParent();
    this.pointerMesh.geometry.dispose();
    this.pointerMesh.material.dispose();
    this.pointerTex.dispose();
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
