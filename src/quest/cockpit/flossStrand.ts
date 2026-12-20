// F3: Glowing floss strand stretched between the player's hands on `cabFrame` during a pull-the-floss
// gesture, snapping cleanly into two recoiling halves when fired.
// Budget: at most 2 draw calls and 32 triangles (cap <= 2 calls, <= 1,000 tris), reusing CabShell's
// unlit transparent MeshBasicMaterial signature (0 new WebGL shader programs, 0 per-frame allocations).

import * as THREE from 'three';
import type { Vec3 } from '../rig';

const SNAP_DURATION_SEC = 0.18;
const BASE_COLOR = 0x5eead4;
const TAUT_COLOR = 0xe0fffb;
const STRAND_RADIUS_M = 0.0045;
const STRAND_RADIAL_SEGMENTS = 8;

export class FlossStrand {
  readonly group = new THREE.Group();
  private readonly halfA: THREE.Mesh;
  private readonly halfB: THREE.Mesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly baseCol = new THREE.Color(BASE_COLOR);
  private readonly tautCol = new THREE.Color(TAUT_COLOR);
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly ptA = new THREE.Vector3();
  private readonly ptB = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly endA = new THREE.Vector3();
  private readonly endB = new THREE.Vector3();
  private snapping = false;
  private snapElapsed = 0;

  constructor() {
    this.group.name = 'cab-floss-strand';
    // Open-ended cylinder (16 triangles per mesh; 32 triangles max when snapped into two halves).
    this.geometry = new THREE.CylinderGeometry(STRAND_RADIUS_M, STRAND_RADIUS_M, 1, STRAND_RADIAL_SEGMENTS, 1, true);
    // Exact same material flags as CabShell.reticle's teal material so WebGL reuses its prewarmed program.
    this.material = new THREE.MeshBasicMaterial({
      color: BASE_COLOR,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      toneMapped: false,
    });
    this.halfA = new THREE.Mesh(this.geometry, this.material);
    this.halfA.name = 'cab-floss-strand-a';
    this.halfB = new THREE.Mesh(this.geometry, this.material);
    this.halfB.name = 'cab-floss-strand-b';
    for (const m of [this.halfA, this.halfB]) {
      m.renderOrder = 955;
      m.frustumCulled = false;
      m.visible = false;
      this.group.add(m);
    }
    this.group.visible = false;
  }

  get isVisible(): boolean {
    return this.group.visible;
  }

  get isSnapping(): boolean {
    return this.snapping;
  }

  /** Stretches the glowing strand between cab-frame points `a` and `b` (metres); `stretch` in [0, 1]. */
  show(a: Readonly<Vec3>, b: Readonly<Vec3>, stretch: number): void {
    this.snapping = false;
    this.snapElapsed = 0;
    this.ptA.set(a.x, a.y, a.z);
    this.ptB.set(b.x, b.y, b.z);
    const s = Math.max(0, Math.min(1, stretch));
    this.material.color.copy(this.baseCol).lerp(this.tautCol, s);
    this.material.opacity = 0.65 + 0.3 * s;
    const widthScale = 1.15 - 0.45 * s;
    this.placeSegment(this.halfA, this.ptA, this.ptB, widthScale);
    this.halfA.visible = true;
    this.halfB.visible = false;
    this.group.visible = true;
  }

  /** Triggers the brief snap recoil when a floss pull fires. */
  snap(): void {
    if (!this.group.visible) return;
    this.snapping = true;
    this.snapElapsed = 0;
    this.material.color.copy(this.tautCol);
    this.material.opacity = 0.95;
    this.halfA.visible = true;
    this.halfB.visible = true;
  }

  /** Advances the snap recoil fade (call each frame; zero allocations). */
  update(dt: number, reducedMotion = false): void {
    if (!this.snapping) return;
    const step = dt > 0 && Number.isFinite(dt) ? dt : 0;
    this.snapElapsed += step;
    const t = Math.min(1, this.snapElapsed / SNAP_DURATION_SEC);
    if (t >= 1) {
      this.hide();
      return;
    }
    this.material.opacity = 0.95 * (1 - t);
    if (reducedMotion) {
      this.placeSegment(this.halfA, this.ptA, this.ptB, 0.85);
      this.halfB.visible = false;
      return;
    }
    // Split at midpoint and recoil both halves back toward the hands.
    this.mid.copy(this.ptA).add(this.ptB).multiplyScalar(0.5);
    const recoil = 1 - (1 - t) * (1 - t);
    this.endA.copy(this.mid).lerp(this.ptA, recoil);
    this.endB.copy(this.mid).lerp(this.ptB, recoil);
    const thickness = 1.25 * (1 - 0.5 * t);
    this.placeSegment(this.halfA, this.ptA, this.endA, thickness);
    this.placeSegment(this.halfB, this.ptB, this.endB, thickness);
    this.halfA.visible = true;
    this.halfB.visible = true;
  }

  hide(): void {
    this.snapping = false;
    this.snapElapsed = 0;
    this.halfA.visible = false;
    this.halfB.visible = false;
    this.group.visible = false;
    this.ptA.setScalar(0);
    this.ptB.setScalar(0);
    this.mid.setScalar(0);
    this.dir.setScalar(0);
    this.endA.setScalar(0);
    this.endB.setScalar(0);
    this.clearHalf(this.halfA);
    this.clearHalf(this.halfB);
  }

  private clearHalf(m: THREE.Mesh): void {
    m.position.setScalar(0);
    m.quaternion.identity();
    m.scale.setScalar(1);
    m.matrix.identity();
    m.matrixWorld.identity();
    m.modelViewMatrix.identity();
  }

  dispose(): void {
    this.hide();
    this.group.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }

  private placeSegment(mesh: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3, widthScale: number): void {
    this.dir.copy(to).sub(from);
    const len = this.dir.length();
    if (len < 1e-4) {
      mesh.scale.set(widthScale, 1e-4, widthScale);
      mesh.position.copy(from);
      return;
    }
    mesh.position.copy(from).addScaledVector(this.dir, 0.5);
    this.dir.multiplyScalar(1 / len);
    mesh.quaternion.setFromUnitVectors(this.up, this.dir);
    mesh.scale.set(widthScale, len, widthScale);
  }
}
