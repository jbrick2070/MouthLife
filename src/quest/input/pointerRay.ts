// Visible fading pointing rays for interactive VR surfaces (cards, Home) — Sprint B3 [H].
// Draws a thin fading beam from each pointing hand (leading hand brighter), shortened to the exact
// landing dot when hitting a surface, hidden during play, flights, away/system menus, and look-and-pinch,
// and emits one light haptic tick whenever a pointing hand changes its hovered target.

import * as THREE from 'three';
import type { HapticPadLike } from '../haptics';
import { TUNING } from '../tuning';
import { MAX_UI_RAYS, type InputModality, type UiRay } from './router';

export const LEAD_RAY_COLOR = 0xccfbf1;
export const SECONDARY_RAY_COLOR = 0x5eead4;

const PLUS_Z = new THREE.Vector3(0, 0, 1);

export interface PointerRayTargetHit {
  /** World-space distance from `ray.origin` to the hit surface, or null when missing all surfaces. */
  distanceWorld: number | null;
  /** Non-zero target scope (e.g. 1=victory, 2=settings, 3=cities, 4=home) when over an interactive target. */
  targetScope: number;
  /** Interactive target index >= 0 under this ray, or -1 when over blank surface / nothing. */
  targetIndex: number;
}

export interface PointerRayStepInput {
  rays: readonly UiRay[];
  modality: InputModality;
  leadingHand: 'left' | 'right';
  /** True only while something can be pointed at (an open card, Home). */
  canPoint: boolean;
  /** True while a city flight or its curtain is playing. */
  inFlight: boolean;
  /** True while an active XR session is blurred/hidden behind a system menu (A4). */
  away: boolean;
  /** World units per headset metre (`rig.scale.x`). */
  worldUnitsPerMetre: number;
  /** Render order above the active card. */
  renderOrder: number;
  /** Active scene being rendered this frame (`finaleSession.activeScene` in Sanctuary, gameplay `scene` otherwise). */
  hostScene: THREE.Object3D;
  /** Fills `out` in-place with surface hit distance and hovered interactive target for `ray`. */
  inspectRay(ray: UiRay, out: PointerRayTargetHit): void;
  /** Fires a light haptic tick on `hand` when its hovered interactive target changes. */
  onHoverTick(hand: 'left' | 'right'): void;
}

/** Fires a light haptic hover tick on a gamepad's actuator using TUNING start values (safe no-op if unsupported). */
export function pulseHoverPad(
  pad: HapticPadLike | null,
  strength = TUNING.hoverTickStrength.value,
  durationMs = TUNING.hoverTickDurationMs.value,
): boolean {
  if (!pad) return false;
  const s = Math.max(0, Math.min(1, strength));
  const d = Math.max(1, durationMs);
  try {
    const act = pad.hapticActuators?.[0];
    if (act && typeof act.pulse === 'function') {
      const res = act.pulse(s, d);
      if (res && typeof (res as Promise<unknown>).catch === 'function') {
        (res as Promise<unknown>).catch(() => undefined);
      }
      return true;
    }
    const vib = pad.vibrationActuator;
    if (vib && typeof vib.playEffect === 'function') {
      const res = vib.playEffect('dual-rumble', {
        duration: d,
        weakMagnitude: s,
        strongMagnitude: s * 0.7,
      });
      if (res && typeof (res as Promise<unknown>).catch === 'function') {
        (res as Promise<unknown>).catch(() => undefined);
      }
      return true;
    }
  } catch {
    /* haptics unsupported or session ending */
  }
  return false;
}

/**
 * Builds a 64x16 sRGB RGBA DataTexture that softly fades in near the controller origin (u = 0..0.08),
 * holds a crisp anti-aliased core, and fades smoothly to 0 alpha at the tip (u = 1).
 * Uses DataTexture so it runs in Node/vitest without DOM canvas and pre-uploads during prewarm().
 */
export function buildRayFadeTexture(): THREE.DataTexture {
  const W = 64;
  const H = 16;
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const vNorm = (y + 0.5) / H;
    const across = Math.pow(Math.sin(Math.PI * vNorm), 1.4);
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const fadeIn = u < 0.08 ? u / 0.08 : 1;
      const fadeOut = u <= 0.35 ? 1 : Math.pow(Math.max(0, 1 - (u - 0.35) / 0.65), 1.65);
      const alpha = Math.round(255 * Math.max(0, Math.min(1, fadeIn * fadeOut * across)));
      const idx = (y * W + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = alpha;
    }
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Unit crossed-ribbon beam geometry extending along +Z from z = 0 to z = 1, cross-section [-0.5..0.5]
 * in X and Y. Includes explicit front and back faces (8 triangles total) so materials keep default
 * FrontSide and share OverlayCard's compiled MeshBasicMaterial WebGLProgram (0 extra shader programs).
 */
export function buildRayBeamGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
  ) => {
    const base = positions.length / 3;
    positions.push(
      ax, ay, az,
      bx, by, bz,
      cx, cy, cz,
      dx, dy, dz,
    );
    uvs.push(
      0, 0,
      1, 0,
      1, 1,
      0, 1,
    );
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
  };

  pushQuad(-0.5, 0, 0, -0.5, 0, 1, 0.5, 0, 1, 0.5, 0, 0);
  pushQuad(0, -0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0, 0.5, 0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

interface HoverMemory {
  active: boolean;
  id: number;
  primed: boolean;
  scope: number;
  index: number;
  seen: boolean;
}

export class PointerRayController {
  readonly group = new THREE.Group();
  readonly fadeTexture: THREE.DataTexture;
  readonly beamGeometry: THREE.BufferGeometry;
  readonly meshes: readonly THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[];

  private readonly defaultScene: THREE.Object3D;
  private readonly dirScratch = new THREE.Vector3();
  private readonly hitScratch: PointerRayTargetHit = {
    distanceWorld: null,
    targetScope: 0,
    targetIndex: -1,
  };
  private readonly hoverSlots: readonly HoverMemory[] = Array.from({ length: MAX_UI_RAYS }, () => ({
    active: false,
    id: -1,
    primed: false,
    scope: 0,
    index: -1,
    seen: false,
  }));
  private activeRayCount = 0;

  constructor(defaultScene: THREE.Object3D) {
    this.defaultScene = defaultScene;
    this.group.name = 'quest-pointer-rays';
    this.group.visible = false;
    this.fadeTexture = buildRayFadeTexture();
    this.beamGeometry = buildRayBeamGeometry();

    const meshes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
    for (let i = 0; i < MAX_UI_RAYS; i++) {
      // Exact same MeshBasicMaterial flags as OverlayCard so WebGLPrograms shares the cached shader (0 extra programs).
      const mat = new THREE.MeshBasicMaterial({
        map: this.fadeTexture,
        color: SECONDARY_RAY_COLOR,
        opacity: TUNING.secondaryRayOpacity.value,
        transparent: true,
        toneMapped: false,
        fog: false,
        depthTest: false,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.beamGeometry, mat);
      mesh.name = `quest-pointer-ray-${i}`;
      mesh.frustumCulled = false;
      mesh.visible = false;
      this.group.add(mesh);
      meshes.push(mesh);
    }
    this.meshes = meshes;
    this.defaultScene.add(this.group);
  }

  /** Number of visible pointing rays drawn on the most recent frame. */
  get visibleCount(): number {
    return this.activeRayCount;
  }

  private clearHoverMemory(): void {
    for (let i = 0; i < this.hoverSlots.length; i++) {
      const slot = this.hoverSlots[i];
      slot.active = false;
      slot.id = -1;
      slot.primed = false;
      slot.scope = 0;
      slot.index = -1;
      slot.seen = false;
    }
  }

  private getHoverSlot(id: number): HoverMemory {
    let free: HoverMemory | null = null;
    for (let i = 0; i < this.hoverSlots.length; i++) {
      const slot = this.hoverSlots[i];
      if (slot.active && slot.id === id) return slot;
      if (!slot.active && !free) free = slot;
    }
    const target = free ?? this.hoverSlots[0];
    target.active = true;
    target.id = id;
    target.primed = false;
    target.scope = 0;
    target.index = -1;
    target.seen = false;
    return target;
  }

  /** Hides all rays immediately, clears hover state, and returns the group to the default scene. */
  hide(): void {
    this.activeRayCount = 0;
    this.group.visible = false;
    for (let i = 0; i < this.meshes.length; i++) {
      const m = this.meshes[i];
      m.visible = false;
      m.position.set(0, 0, 0);
      m.quaternion.identity();
      m.scale.set(0, 0, 0);
      m.updateMatrix();
      m.updateMatrixWorld(true);
    }
    this.clearHoverMemory();
    if (this.group.parent !== this.defaultScene) {
      this.defaultScene.add(this.group);
    }
  }

  /** Updates ray meshes and hover haptic ticks for one frame with zero heap allocations. */
  step(input: PointerRayStepInput): void {
    if (!input.canPoint || input.inFlight || input.away || input.modality === 'gaze') {
      this.hide();
      return;
    }

    for (let i = 0; i < this.hoverSlots.length; i++) {
      this.hoverSlots[i].seen = false;
    }
    let drawn = 0;
    const scale = input.worldUnitsPerMetre > 1e-4 ? input.worldUnitsPerMetre : 1;
    const leadOpacity = TUNING.leadRayOpacity.value;
    const secOpacity = Math.min(leadOpacity - 0.01, TUNING.secondaryRayOpacity.value);
    const leadWidthM = TUNING.leadRayWidthM.value;
    const secWidthM = TUNING.secondaryRayWidthM.value;
    const defaultLengthM = TUNING.defaultRayLengthM.value;

    for (let i = 0; i < input.rays.length && drawn < this.meshes.length; i++) {
      const ray = input.rays[i];
      // Never draw rays for look-and-pinch / handless transient pointers.
      if (ray.hand !== 'left' && ray.hand !== 'right') continue;

      this.dirScratch.set(ray.direction.x, ray.direction.y, ray.direction.z);
      if (this.dirScratch.lengthSq() < 1e-12) continue;
      this.dirScratch.normalize();

      this.hitScratch.distanceWorld = null;
      this.hitScratch.targetScope = 0;
      this.hitScratch.targetIndex = -1;
      input.inspectRay(ray, this.hitScratch);

      const isLeading = ray.hand === input.leadingHand;
      const mesh = this.meshes[drawn++];
      const mat = mesh.material;
      mat.color.setHex(isLeading ? LEAD_RAY_COLOR : SECONDARY_RAY_COLOR);
      mat.opacity = isLeading ? leadOpacity : secOpacity;

      const widthWorld = (isLeading ? leadWidthM : secWidthM) * scale;
      const hitDist = this.hitScratch.distanceWorld;
      const lengthWorld =
        hitDist !== null && Number.isFinite(hitDist) && hitDist > 0
          ? hitDist
          : defaultLengthM * scale;

      mesh.position.set(ray.origin.x, ray.origin.y, ray.origin.z);
      mesh.quaternion.setFromUnitVectors(PLUS_Z, this.dirScratch);
      mesh.scale.set(widthWorld, widthWorld, Math.max(1e-4, lengthWorld));
      mesh.renderOrder = input.renderOrder;
      mesh.visible = true;

      const mem = this.getHoverSlot(ray.id);
      mem.seen = true;
      const hasTarget = this.hitScratch.targetIndex >= 0 && this.hitScratch.targetScope > 0;
      const nextScope = hasTarget ? this.hitScratch.targetScope : 0;
      const nextIndex = hasTarget ? this.hitScratch.targetIndex : -1;
      if (!mem.primed) {
        // First visible frame after opening/unhiding: adopt initial hovered target without double-buzzing open tap.
        mem.primed = true;
      } else if (hasTarget && (nextScope !== mem.scope || nextIndex !== mem.index)) {
        input.onHoverTick(ray.hand);
      }
      mem.scope = nextScope;
      mem.index = nextIndex;
    }

    for (let i = 0; i < this.hoverSlots.length; i++) {
      const slot = this.hoverSlots[i];
      if (slot.active && !slot.seen) {
        slot.active = false;
        slot.id = -1;
        slot.primed = false;
        slot.scope = 0;
        slot.index = -1;
      }
    }

    for (let i = drawn; i < this.meshes.length; i++) {
      const m = this.meshes[i];
      m.visible = false;
      m.position.set(0, 0, 0);
      m.quaternion.identity();
      m.scale.set(0, 0, 0);
      m.updateMatrix();
      m.updateMatrixWorld(true);
    }

    this.activeRayCount = drawn;
    if (drawn === 0) {
      this.group.visible = false;
      if (this.group.parent !== this.defaultScene) {
        this.defaultScene.add(this.group);
      }
      return;
    }

    if (this.group.parent !== input.hostScene) {
      input.hostScene.add(this.group);
    }
    this.group.visible = true;
  }

  dispose(): void {
    this.hide();
    this.group.removeFromParent();
    for (let i = 0; i < this.meshes.length; i++) {
      this.meshes[i].material.dispose();
    }
    this.beamGeometry.dispose();
    this.fadeTexture.dispose();
  }
}
