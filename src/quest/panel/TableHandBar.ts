// H2 (§16.5): Two reachable WorldPanel-style buttons ("Pause" and "Back to cab") shown at the table
// view ONLY when bare hands are in use, so hands-only players always have Pause and a way back to the cab.
// Reuses MeshBasicMaterial + CanvasTexture (0 new shader programs).

import * as THREE from 'three';
import { vrT, vrTextKey } from '../i18n/vrText';
import { PANEL_FONT, roundRect } from './WorldPanel';

export type TableHandButtonId = 'pause' | 'cab';

const BAR_W_M = 0.42;
const BAR_H_M = 0.1;
const BAR_PX_W = 640;
const BAR_PX_H = 152;
const BTN_PAD = 18;
const BTN_GAP = 16;
const BTN_W = (BAR_PX_W - BTN_PAD * 2 - BTN_GAP) / 2;
const BTN_H = BAR_PX_H - BTN_PAD * 2;

export class TableHandBar {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private readonly invMat = new THREE.Matrix4();
  private readonly tmpOrigin = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpTip = new THREE.Vector3();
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

  setVisible(on: boolean): void {
    this.mesh.visible = on;
    if (!on) this.hovered = null;
  }

  paint(hovered: TableHandButtonId | null): void {
    const tk = vrTextKey();
    if (tk === this.lastTextKey && hovered === this.lastHovered) return;
    this.lastTextKey = tk;
    this.lastHovered = hovered;
    this.hovered = hovered;
    const g = this.ctx;
    g.clearRect(0, 0, BAR_PX_W, BAR_PX_H);

    roundRect(g, 4, 4, BAR_PX_W - 8, BAR_PX_H - 8, 24);
    g.fillStyle = 'rgba(7, 17, 34, 0.9)';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(94, 234, 212, 0.55)';
    g.stroke();

    const buttons: ReadonlyArray<{ id: TableHandButtonId; x: number; label: string; accent: string }> = [
      { id: 'pause', x: BTN_PAD, label: vrT('Pause'), accent: '#facc15' },
      { id: 'cab', x: BTN_PAD + BTN_W + BTN_GAP, label: vrT('Back to cab'), accent: '#38bdf8' },
    ];
    for (const b of buttons) {
      const hot = hovered === b.id;
      roundRect(g, b.x, BTN_PAD, BTN_W, BTN_H, 18);
      g.fillStyle = hot ? 'rgba(14, 116, 144, 0.92)' : 'rgba(15, 32, 58, 0.94)';
      g.fill();
      g.lineWidth = hot ? 4 : 2;
      g.strokeStyle = hot ? b.accent : 'rgba(148, 163, 184, 0.55)';
      g.stroke();
      g.font = `800 32px ${PANEL_FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#f8fafc';
      g.fillText(b.label, b.x + BTN_W * 0.5, BTN_PAD + BTN_H * 0.5, BTN_W - 24);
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
    if (cy < 0 || cy > BAR_PX_H || cx < 0 || cx > BAR_PX_W) return null;
    if (cx < BTN_PAD + BTN_W + BTN_GAP * 0.5) return 'pause';
    return 'cab';
  }

  /** World-space centre of one button (for tests / handsRound). */
  buttonWorldCentre(id: TableHandButtonId): { x: number; y: number; z: number } | null {
    if (!this.mesh.visible) return null;
    this.mesh.updateMatrixWorld(true);
    const bx = id === 'pause' ? BTN_PAD + BTN_W * 0.5 : BTN_PAD + BTN_W + BTN_GAP + BTN_W * 0.5;
    const lx = (bx / BAR_PX_W - 0.5) * BAR_W_M;
    const v = new THREE.Vector3(lx, 0, 0).applyMatrix4(this.mesh.matrixWorld);
    return { x: v.x, y: v.y, z: v.z };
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
