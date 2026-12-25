// The saliva springs in the cab: small enamel fountains in place of the flat rings. Each is a still basin shaped
// like a worn crown, and water that wells up in its middle and turns slowly; a used spring's water sinks, lies
// flat and goes dark until the spring is ready again.
// Both draw with the entity models' one program (germLook.ts). If a file does not load, the rings stay.

import * as THREE from 'three';
import basinUrl from '../assets/vr/vr_spring.mlp?url';
import colourUrl from '../assets/vr/vr_spring.webp?url';
import normalUrl from '../assets/vr/vr_spring_normal.webp?url';
import waterUrl from '../assets/vr/vr_spring_water.mlp?url';
import { groundUnder, sampleTerrainHeight } from '../../engine/physics/CollisionSystem';
import { pickSpringTint } from '../../engine/render/landmarkContrast';
import type { WorldCartridge } from '../../engine/types';
import { CAB_NEAR_FADE_M } from './closeUp';
import { fetchImage, fetchMlp, loadVrEntityModels, makeEntityMaterial, makeInst, NEAR_SINK, nearLeft, nearWidth, type EntityModelFrame, type VrEntityAssetPair } from './germLook';

export const SPRING_CAP = 8;
/** The basin's outer radius and the rim's height over its own middle, as modelled (world units). */
export const SPRING_RADIUS = 0.98;
export const SPRING_RIM = 0.35;
/** The water's slow turn, radians a second. */
export const SPRING_TURN_SPEED = 0.4;
/** The full basin's water level, how far a used spring's drops, and how long a spring recharges (WorldSession's own time). */
export const SPRING_LEVEL = 0.255;
export const SPRING_SINK = 0.13;
export const SPRING_RECHARGE_SEC = 3;
/** On a slope the basin stands up until at most this much of its uphill side is in the ground. */
const UPHILL_SUNK = 0.12;
/** The colour a used spring's water is multiplied by. */
const USED_WATER = new THREE.Color(0x8a93a3);

export interface VrSpringSet {
  readonly basin: VrEntityAssetPair;
  readonly water: VrEntityAssetPair;
}

let loading: Promise<VrSpringSet | null> | null = null;
let loaded: VrSpringSet | null = null;
let settled = false;

/** Whether the entity models and the springs have finished loading (or fell back). */
export function vrSpringSettled(): boolean {
  return settled;
}

/** The loaded springs, or null before the load or without them. */
export function vrSpringNow(): VrSpringSet | null {
  return loaded;
}

/** Loads the entity models, then the springs; never rejects. The pictures join the entity models' list for the upload. */
export function loadVrSpring(maxAnisotropy = 1): Promise<VrSpringSet | null> {
  loading ??= (async () => {
    try {
      if (await loadVrEntityModels(maxAnisotropy)) {
        const [basin, water, color, normal] = await Promise.all([
          fetchMlp(basinUrl),
          fetchMlp(waterUrl),
          fetchImage(colourUrl, true, maxAnisotropy),
          fetchImage(normalUrl, false, maxAnisotropy),
        ]);
        loaded = { basin: { mesh: basin, color, normal }, water: { mesh: water, color, normal } };
      }
    } catch (err) {
      console.warn('the spring models did not load; the rings stay', err);
    } finally {
      settled = true;
    }
    return loaded;
  })();
  return loading;
}

/** Where the basin's middle stands: level, up from the ground on a slope so its uphill rim stays clear. */
export function springBaseY(cartridge: WorldCartridge, x: number, z: number): number {
  return Math.max(sampleTerrainHeight(cartridge, x, z), groundUnder(cartridge, x, z, SPRING_RADIUS) - UPHILL_SUNK);
}

/** How full a spring is, 0..1: it drains in a third of a second and fills again in the last half second. */
export function springFill(cooldownLeft: number, reducedMotion: boolean): number {
  if (cooldownLeft <= 0) return 1;
  if (reducedMotion) return 0;
  const drained = THREE.MathUtils.smoothstep(SPRING_RECHARGE_SEC - cooldownLeft, 0, 0.35);
  const back = 1 - THREE.MathUtils.smoothstep(cooldownLeft, 0, 0.5);
  return Math.max(1 - drained, back);
}

/** One city's springs: two instanced meshes on the entity models' program. */
export class QuestSprings {
  readonly group = new THREE.Group();
  readonly basin: THREE.InstancedMesh;
  readonly water: THREE.InstancedMesh;
  /** Test only: hides both, as hiding the ring batch does. */
  hidden = false;

  private readonly baseY: number[];
  private readonly turn = new Float32Array(SPRING_CAP);
  private readonly ready = new THREE.Color(0xffffff);
  private readonly matrix = new THREE.Matrix4();
  private readonly scale = new THREE.Vector3(1, 1, 1);
  private readonly color = new THREE.Color();
  private active = false;

  constructor(
    set: VrSpringSet,
    private readonly cartridge: WorldCartridge,
    sunHex: number,
  ) {
    this.group.name = 'quest-springs';
    this.group.visible = false;
    const springs = cartridge.salivaSprings.slice(0, SPRING_CAP);
    this.baseY = springs.map((s) => springBaseY(cartridge, s.x, s.z));
    this.ready.lerp(new THREE.Color(pickSpringTint(cartridge.palette)), 0.2);
    // Half the city's own sun: all of it turns ivory to caramel under Toronto's orange light.
    const sun = { value: new THREE.Color(sunHex).lerp(new THREE.Color(0xffffff), 0.5) };
    const rim = { value: 0.5 };
    const make = (name: string, pair: VrEntityAssetPair, rimScale: number): THREE.InstancedMesh => {
      const { mesh, extra } = makeInst(name, pair, SPRING_CAP, makeEntityMaterial(pair, sun, rim));
      for (let i = 0; i < SPRING_CAP; i++) extra.setXYZW(i, 0, 0, rimScale, 0);
      this.group.add(mesh);
      return mesh;
    };
    this.basin = make('quest-spring-basin', set.basin, 0.35);
    this.water = make('quest-spring-water', set.water, 0.7);
  }

  get isActive(): boolean {
    return this.active;
  }

  /** After the entity batch's own update: its ring count says which springs are shown (none in the report). */
  update(f: EntityModelFrame): void {
    const ring = (f.entities as unknown as { springInst: THREE.InstancedMesh }).springInst;
    if (f.inCab !== this.active) {
      this.active = f.inCab;
      ring.visible = !f.inCab;
    }
    this.group.visible = f.inCab && !this.hidden;
    if (!f.inCab) return;
    const count = Math.min(ring.count, this.baseY.length);
    for (let i = 0; i < count; i++) {
      const s = this.cartridge.salivaSprings[i];
      // Driven over, a fountain ducks into the street like everything else there, and never reaches into the cab.
      const away = Math.hypot(s.x - f.eye.x, s.z - f.eye.z);
      const left = nearLeft(away * f.metresPerUnit, CAB_NEAR_FADE_M.hidden, CAB_NEAR_FADE_M.full + SPRING_RADIUS * f.metresPerUnit);
      const wide = nearWidth(left);
      const y = this.baseY[i] - (1 - left) * NEAR_SINK;
      this.basin.setMatrixAt(i, this.matrix.makeRotationY(i * 0.9).scale(this.scale.set(wide, left, wide)).setPosition(s.x, y, s.z));
      const fill = springFill(f.session.springCooldowns[i] ?? 0, f.reducedMotion);
      if (!f.reducedMotion) this.turn[i] = (this.turn[i] + f.dt * SPRING_TURN_SPEED * fill) % (Math.PI * 2);
      // The water welling up in the middle breathes a little, and lies flat in a used spring.
      const well = Math.max(0.04, fill * (f.reducedMotion ? 1 : 1 + 0.07 * Math.sin(f.nowSec * 1.7 + i)));
      this.matrix
        .makeRotationY(this.turn[i] + i * 2.1)
        .scale(this.scale.set(wide, well * left, wide))
        .setPosition(s.x, y + (SPRING_LEVEL - SPRING_SINK * (1 - fill)) * left, s.z);
      this.water.setMatrixAt(i, this.matrix);
      this.water.setColorAt(i, this.color.copy(USED_WATER).lerp(this.ready, fill));
    }
    this.basin.count = count;
    this.water.count = count;
    if (count === 0) return;
    this.basin.instanceMatrix.needsUpdate = true;
    this.water.instanceMatrix.needsUpdate = true;
    if (this.water.instanceColor) this.water.instanceColor.needsUpdate = true;
  }

  /** Frees both meshes and shows the batch's ring again. */
  dispose(entities: object): void {
    (entities as { springInst: THREE.InstancedMesh }).springInst.visible = true;
    this.group.removeFromParent();
    for (const mesh of [this.basin, this.water]) {
      mesh.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}
