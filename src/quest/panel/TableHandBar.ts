// H2 (§16.5): Two reachable WorldPanel-style buttons ("Pause" and "Back to cab") shown at the table
// view ONLY when bare hands are in use, so hands-only players always have Pause and a way back to the cab.
// Reuses MeshBasicMaterial + CanvasTexture (0 new shader programs).

import * as THREE from 'three';
import { vrT, vrTextKey } from '../i18n/vrText';
import { PANEL_FONT, roundRect } from './WorldPanel';

export type TableHandButtonId = 'pause' | 'cab' | 'floss' | 'rinse' | 'dye';

const BAR_W_M = 0.44;
const BAR_H_M = 0.176;
const BAR_PX_W = 640;
const BAR_PX_H = 256;
const ROW1_BG_H = 128;
const BTN_PAD = 18;
const BTN_GAP = 16;
const BTN_W = (BAR_PX_W - BTN_PAD * 2 - BTN_GAP) / 2;
const BTN_H = ROW1_BG_H - BTN_PAD * 2;
const TOOL_ROW_Y = ROW1_BG_H + 10;
const TOOL_BTN_H = BAR_PX_H - TOOL_ROW_Y - BTN_PAD;
const TOOL_BTN_W = (BAR_PX_W - BTN_PAD * 2 - BTN_GAP * 2) / 3;

interface BarButtonLayout {
  readonly id: TableHandButtonId;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly label: string;
  readonly accent: string;
}

const ROW1_VR: readonly BarButtonLayout[] = [
  { id: 'pause', x: BTN_PAD, y: BTN_PAD, w: BTN_W, h: BTN_H, label: 'Pause', accent: '#facc15' },
  { id: 'cab', x: BTN_PAD + BTN_W + BTN_GAP, y: BTN_PAD, w: BTN_W, h: BTN_H, label: 'Back to cab', accent: '#38bdf8' },
];

const ROW1_AR: readonly BarButtonLayout[] = [
  { id: 'pause', x: (BAR_PX_W - BTN_W) * 0.5, y: BTN_PAD, w: BTN_W, h: BTN_H, label: 'Pause', accent: '#facc15' },
];

const ROW2_TOOLS: readonly BarButtonLayout[] = [
  { id: 'floss', x: BTN_PAD, y: TOOL_ROW_Y, w: TOOL_BTN_W, h: TOOL_BTN_H, label: 'Floss', accent: '#38bdf8' },
  { id: 'rinse', x: BTN_PAD + TOOL_BTN_W + BTN_GAP, y: TOOL_ROW_Y, w: TOOL_BTN_W, h: TOOL_BTN_H, label: 'Rinse', accent: '#facc15' },
  { id: 'dye', x: BTN_PAD + (TOOL_BTN_W + BTN_GAP) * 2, y: TOOL_ROW_Y, w: TOOL_BTN_W, h: TOOL_BTN_H, label: 'Dye', accent: '#e879f9' },
];

const VR_TOOLS_LAYOUT: readonly BarButtonLayout[] = [...ROW1_VR, ...ROW2_TOOLS];
const AR_TOOLS_LAYOUT: readonly BarButtonLayout[] = [...ROW1_AR, ...ROW2_TOOLS];

export class TableHandBar {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private readonly invMat = new THREE.Matrix4();
  private readonly tmpOrigin = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpTip = new THREE.Vector3();
  private readonly tmpCentre = new THREE.Vector3();
  private passthrough = false;
  private showTools = false;
  private surgeReady = false;
  private lastPassthrough = false;
  private lastShowTools = false;
  private lastSurgeReady = false;
  private lastTextKey = '';
  private lastHovered: TableHandButtonId | null | undefined = undefined;
  private hovered: TableHandButtonId | null = null;

  constructor(anisotropy = 4) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = BAR_PX_W;
    this.canvas.height = BAR_PX_H;
    this.ctx = this.canvas.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.generateMipmaps = true;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.anisotropy = Math.min(4, Math.max(1, anisotropy));

    const mat = new THREE.MeshBasicMaterial({
      map: this.tex,
      transparent: true,
      toneMapped: false,
      fog: false,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(BAR_W_M, BAR_H_M), mat);
    this.mesh.name = 'quest-table-hand-bar';
    this.mesh.renderOrder = 950;
    this.mesh.visible = false;
    this.paint(null);
  }

  get canvasTexture(): THREE.CanvasTexture {
    return this.tex;
  }

  /** Places the bar comfortably in front of the viewer at table reach distance. */
  place(viewer: { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number }, distM: number): void {
    const fx = -Math.sin(viewer.yaw);
    const fz = -Math.cos(viewer.yaw);
    this.mesh.position.set(viewer.x + fx * distM, viewer.y - 0.19, viewer.z + fz * distM);
    this.mesh.rotation.set(-0.22, viewer.yaw, 0, 'YXZ');
  }

  private layoutButtons(): readonly BarButtonLayout[] {
    if (this.showTools) return this.passthrough ? AR_TOOLS_LAYOUT : VR_TOOLS_LAYOUT;
    return this.passthrough ? ROW1_AR : ROW1_VR;
  }

  setPassthrough(on: boolean): void {
    const next = Boolean(on);
    if (next === this.passthrough) return;
    this.passthrough = next;
    if (next && this.hovered === 'cab') this.hovered = null;
    this.lastTextKey = '';
  }

  setShowTools(on: boolean): void {
    const next = Boolean(on);
    if (next === this.showTools) return;
    this.showTools = next;
    if (!next && (this.hovered === 'floss' || this.hovered === 'rinse' || this.hovered === 'dye')) {
      this.hovered = null;
    }
    this.lastTextKey = '';
  }

  markSurgeReady(ready: boolean): void {
    const next = Boolean(ready);
    if (next === this.surgeReady) return;
    this.surgeReady = next;
    this.lastTextKey = '';
  }

  setVisible(on: boolean): void {
    this.mesh.visible = on;
    if (!on) this.hovered = null;
  }

  paint(hovered: TableHandButtonId | null): void {
    const layout = this.layoutButtons();
    const safeHovered =
      (hovered === 'cab' && this.passthrough) ||
      (!this.showTools && (hovered === 'floss' || hovered === 'rinse' || hovered === 'dye'))
        ? null
        : hovered;
    const tk = vrTextKey();
    if (
      tk === this.lastTextKey &&
      safeHovered === this.lastHovered &&
      this.passthrough === this.lastPassthrough &&
      this.showTools === this.lastShowTools &&
      this.surgeReady === this.lastSurgeReady
    ) {
      return;
    }
    this.lastTextKey = tk;
    this.lastHovered = safeHovered;
    this.lastPassthrough = this.passthrough;
    this.lastShowTools = this.showTools;
    this.lastSurgeReady = this.surgeReady;
    this.hovered = safeHovered;
    const g = this.ctx;
    g.clearRect(0, 0, BAR_PX_W, BAR_PX_H);

    const bgH = this.showTools ? BAR_PX_H - 8 : ROW1_BG_H;
    roundRect(g, 4, 4, BAR_PX_W - 8, bgH, 24);
    g.fillStyle = 'rgba(7, 17, 34, 0.9)';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(94, 234, 212, 0.55)';
    g.stroke();

    for (let i = 0; i < layout.length; i++) {
      const b = layout[i];
      const hot = safeHovered === b.id;
      const rinseReady = b.id === 'rinse' && this.surgeReady;
      const rinseMuted = b.id === 'rinse' && !this.surgeReady;
      roundRect(g, b.x, b.y, b.w, b.h, 18);
      g.fillStyle = hot
        ? 'rgba(14, 116, 144, 0.92)'
        : rinseReady
          ? 'rgba(133, 77, 14, 0.92)'
          : 'rgba(15, 32, 58, 0.94)';
      g.fill();
      g.lineWidth = hot || rinseReady ? 4 : 2;
      g.strokeStyle = hot || rinseReady ? b.accent : 'rgba(148, 163, 184, 0.55)';
      g.stroke();
      g.font = `800 32px ${PANEL_FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = rinseMuted ? '#94a3b8' : '#f8fafc';
      g.fillText(vrT(b.label), b.x + b.w * 0.5, b.y + b.h * 0.5, b.w - 24);
    }
    this.tex.needsUpdate = true;
  }

  /** World-space ray hit test (zero allocations). */
  hitTestRay(
    ray: { readonly origin: { readonly x: number; readonly y: number; readonly z: number }; readonly direction: { readonly x: number; readonly y: number; readonly z: number } } | null,
  ): TableHandButtonId | null {
    if (!ray || !this.mesh.visible) return null;
    this.mesh.updateMatrixWorld(true);
    this.invMat.copy(this.mesh.matrixWorld).invert();
    this.tmpOrigin.set(ray.origin.x, ray.origin.y, ray.origin.z).applyMatrix4(this.invMat);
    this.tmpDir.set(ray.direction.x, ray.direction.y, ray.direction.z);
    if (this.tmpDir.length() < 1e-6) return null;
    this.tmpDir.transformDirection(this.invMat);
    if (Math.abs(this.tmpDir.z) < 1e-6) return null;
    const t = -this.tmpOrigin.z / this.tmpDir.z;
    if (t < 0) return null;
    return this.buttonAtLocal(this.tmpOrigin.x + this.tmpDir.x * t, this.tmpOrigin.y + this.tmpDir.y * t);
  }

  /** Direct fingertip proximity poke test (zero allocations). */
  hitTestTip(tip: { readonly x: number; readonly y: number; readonly z: number } | null): TableHandButtonId | null {
    if (!tip || !this.mesh.visible) return null;
    this.mesh.updateMatrixWorld(true);
    this.invMat.copy(this.mesh.matrixWorld).invert();
    this.tmpTip.set(tip.x, tip.y, tip.z).applyMatrix4(this.invMat);
    if (Math.abs(this.tmpTip.z) > 0.045) return null;
    return this.buttonAtLocal(this.tmpTip.x, this.tmpTip.y);
  }

  private buttonAtLocal(lx: number, ly: number): TableHandButtonId | null {
    const cx = (lx / BAR_W_M + 0.5) * BAR_PX_W;
    const cy = (0.5 - ly / BAR_H_M) * BAR_PX_H;
    const layout = this.layoutButtons();
    for (let i = 0; i < layout.length; i++) {
      const b = layout[i];
      if (cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h) return b.id;
    }
    return null;
  }

  /** World-space centre of one button (for tests / handsRound). */
  buttonWorldCentre(id: TableHandButtonId): { x: number; y: number; z: number } | null {
    if (!this.mesh.visible) return null;
    const layout = this.layoutButtons();
    let found: BarButtonLayout | null = null;
    for (let i = 0; i < layout.length; i++) {
      if (layout[i].id === id) {
        found = layout[i];
        break;
      }
    }
    if (!found) return null;
    this.mesh.updateMatrixWorld(true);
    const bx = found.x + found.w * 0.5;
    const by = found.y + found.h * 0.5;
    const lx = (bx / BAR_PX_W - 0.5) * BAR_W_M;
    const ly = (0.5 - by / BAR_PX_H) * BAR_H_M;
    this.tmpCentre.set(lx, ly, 0).applyMatrix4(this.mesh.matrixWorld);
    return { x: this.tmpCentre.x, y: this.tmpCentre.y, z: this.tmpCentre.z };
  }

  get currentHover(): TableHandButtonId | null {
    return this.hovered;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.tex.dispose();
  }
}
