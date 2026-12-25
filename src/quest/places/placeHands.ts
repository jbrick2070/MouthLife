// HYDRA-1's gloves in the places outside the cab (the opening and Home): the cab's own model, picture and
// pose, on the player's hands or controllers. Their materials belong to the place, so leaving it frees them;
// they carry the cab glove's flags, so its shader program draws them.

import * as THREE from 'three';
import { buildMeshyGloveGeometry, poseGlove, standaloneGloveGeometry } from '../cockpit/cabControls';
import { patchMatcap, type CabPaint } from '../cockpit/cabMaterials';
import { seatOnController } from '../cockpit/gloveFingers';
import { vrCabModelsNow, vrCabModelsSettled, type VrCabModelSet } from '../cockpit/vrCabModels';
import { WHITE_MAP } from '../stage/streetProps';
import type { PrologueHandPose } from './PrologueWorld';

/** How long a glove takes to come up when its hand appears, and to go when it is lost. */
export const GLOVE_FADE_SEC = 0.2;

export interface PlaceHands {
  /** Add it to the place's scene itself: a hand's pose is in the world's metres there. */
  readonly group: THREE.Group;
  /**
   * Once a frame. A null hand fades out where it was last seen. `hidden`: passthrough, where the player sees their
   * own. `light`: how much of the place's light falls on them (0 to 1). With Reduce Motion the fingers are in place
   * at once.
   */
  step(dt: number, left: PrologueHandPose | null, right: PrologueHandPose | null, hidden: boolean, light?: number, reducedMotion?: boolean): void;
  dispose(): void;
}

interface Glove {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>;
  seen: boolean;
}

export function createPlaceHands(paint: CabPaint, models: () => VrCabModelSet | null = vrCabModelsNow, settled: () => boolean = vrCabModelsSettled): PlaceHands {
  const group = new THREE.Group();
  group.name = 'quest-place-hands';
  let gloves: readonly [Glove, Glove] | null = null;

  const make = (name: string, set: VrCabModelSet | null, inner: 1 | -1): Glove => {
    const material = new THREE.MeshMatcapMaterial({ matcap: paint.matcaps.satin, color: 0xffffff, vertexColors: true, map: set?.gloveTexture ?? WHITE_MAP });
    material.name = 'place-paint-glove';
    material.transparent = true;
    material.opacity = 0;
    patchMatcap(material, paint.tint, paint.tintMix);
    const mesh = new THREE.Mesh(set ? buildMeshyGloveGeometry(set, inner) : standaloneGloveGeometry(inner), material);
    mesh.name = name;
    mesh.visible = false;
    mesh.frustumCulled = false;
    group.add(mesh);
    return { mesh, seen: false };
  };

  const stepOne = (g: Glove, hand: PrologueHandPose | null, dt: number, light: number, bendDt: number): void => {
    const axes = hand?.axes ?? null;
    if (hand && axes) {
      // Closing the hand here takes the crystal or a pin: the fingertips come together, ready to hold it.
      poseGlove(g.mesh, hand.pos, axes.forward, axes.up, hand.held ? 'hold' : 'open', bendDt);
      if (hand.tracked === false) seatOnController(g.mesh);
      g.seen = true;
    }
    const m = g.mesh.material;
    m.color.setScalar(0.15 + 0.85 * light);
    const way = (Math.max(0, dt) / GLOVE_FADE_SEC) * (hand && axes ? 1 : -1);
    m.opacity = Math.max(0, Math.min(1, m.opacity + way));
    g.mesh.visible = g.seen && m.opacity > 0.01;
  };

  return {
    group,
    step(dt, left, right, hidden, light = 1, reducedMotion = false) {
      if (!gloves) {
        // The model comes with the cab's: until it is there (or has failed), there is no glove to show.
        const set = models();
        if (!set && !settled()) return;
        gloves = [make('quest-place-glove-left', set, 1), make('quest-place-glove-right', set, -1)];
      }
      group.visible = !hidden;
      const bendDt = reducedMotion ? 1 : dt;
      stepOne(gloves[0], left, dt, light, bendDt);
      stepOne(gloves[1], right, dt, light, bendDt);
    },
    dispose() {
      group.removeFromParent();
      group.clear();
      for (const g of gloves ?? []) {
        g.mesh.geometry.dispose();
        g.mesh.material.dispose();
      }
      gloves = null;
    },
  };
}
