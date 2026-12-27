import * as THREE from 'three';
import type { QualityTier } from '../../types';
import { COOL_RIM } from './spriteLook';
import { shipModelNow, type ShipModel } from './spriteModels';

/**
 * HYDRA-1's 3D model in the endings, in place of the ending's built-up ship: the model and its Surge Core, as the
 * app's `HydraModel.dress` leaves them (no turning rings, no thruster light of its own; the soft glow round the
 * ship and the trail are the ending's and stay). Always the cool edge light: a stage's choice never reaches here.
 *
 * Decided once as the show starts, and only when the stage already has the model in memory: the ending never
 * waits, and never swaps ships in mid show. On Low only the bonus flights offer a compact hull.
 */
export class FinaleShip {
  readonly root = new THREE.Group();
  readonly triangles: number;
  private readonly disposables: { dispose(): void }[] = [];

  constructor(model: ShipModel) {
    this.root.name = 'ship_model';
    // The ending has its own renderer: the same arrays and pictures under objects of its own, so letting them go
    // frees this renderer's copies and leaves the stage's alone.
    const hull = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(model.geometry.attributes)) hull.setAttribute(name, attribute);
    hull.setIndex(model.geometry.index);
    const paint = model.material.clone();
    (paint.uniforms.uRimTint.value as THREE.Vector3).copy(COOL_RIM);
    // solid, but drawn after the soft glows (9), as the app does, so the glow lies round the ship and not over it
    paint.transparent = true;
    const core = new THREE.OctahedronGeometry(0.14, 0);
    const light = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.98,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const ship = new THREE.Mesh(hull, paint);
    ship.renderOrder = 10;
    const coreMesh = new THREE.Mesh(core, light);
    coreMesh.position.set(0.24, 0.28, 0);
    coreMesh.renderOrder = 11;
    for (const mesh of [ship, coreMesh]) mesh.frustumCulled = false;
    this.root.add(ship, coreMesh);
    this.triangles = ((hull.index?.count ?? 0) + core.getAttribute('position').count) / 3;
    this.disposables.push(hull, paint, core, light, ...shipPictures(paint));
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}

/** The pictures a ship's paint uses. */
export function shipPictures(paint: THREE.ShaderMaterial): THREE.Texture[] {
  return Object.values(paint.uniforms)
    .map((u: THREE.IUniform) => u.value as unknown)
    .filter((v): v is THREE.Texture => v instanceof THREE.Texture);
}

/** The ship for an ending that starts now, or null for the built-up one. */
export function finaleShip(
  tier: QualityTier,
  modelNow: () => ShipModel | null = shipModelNow,
  compactNow?: () => ShipModel | null
): FinaleShip | null {
  const model = tier === 'low' ? compactNow?.() : modelNow();
  return model ? new FinaleShip(model) : null;
}
