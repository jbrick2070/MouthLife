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
import { fetchImage, fetchMlp, listEntityTextures, loadVrEntityModels, makeEntityMaterial, makeInst, NEAR_SINK, nearLeft, nearWidth, vrEntityModelsNow, type EntityModelFrame, type VrEntityAssetPair } from './germLook';
import { KeptLoad } from './inTime';
import { contactShadowMaterial, SHADOW } from './streetProps';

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
/** The foot goes this much further down than it was modelled: the cracks of the drawn street lie lower than the game's ground. */
const FOOT_DEEPER = 0.3;
/** The soft shade round a fountain's foot (0.72 units wide), without which it seems to hang over a slope: radius, how dark. */
const FOOT_SHADE: readonly (readonly [number, number])[] = [[0.6, 1], [1, 0.72], [1.4, 0.3], [1.8, 0]];
const FOOT_SHADE_SIDES = 20;
/** The colour a used spring's water is multiplied by. */
const USED_WATER = new THREE.Color(0x8a93a3);

export interface VrSpringSet {
  readonly basin: VrEntityAssetPair;
  readonly water: VrEntityAssetPair;
}

/** The springs' four small files come after the germ models, so this limit is short: the warm-up waits for it (ms). */
const LOAD_TIMEOUT_MS = 3000;
const springs = new KeptLoad<VrSpringSet>('[quest] the spring models are late; the rings stay for now');

/** Whether the entity models and the springs have finished loading (or fell back). */
export function vrSpringSettled(): boolean {
  return springs.settled;
}

/** The loaded springs, or null before the load or without them. */
export function vrSpringNow(): VrSpringSet | null {
  return springs.value;
}

/** All four files or none: a picture that came without the rest is let go, and is in no list for the upload. */
async function askSprings(maxAnisotropy: number): Promise<VrSpringSet | null> {
  if (!vrEntityModelsNow()) return null;
  const jobs = [
    fetchMlp(basinUrl),
    fetchMlp(waterUrl),
    fetchImage(colourUrl, true, maxAnisotropy, false),
    fetchImage(normalUrl, false, maxAnisotropy, false),
  ] as const;
  // Every request has ended before the springs can be asked for again.
  await Promise.allSettled(jobs);
  try {
    const [basin, water, color, normal] = await Promise.all(jobs);
    listEntityTextures(color, normal);
    return { basin: { mesh: basin, color, normal }, water: { mesh: water, color, normal } };
  } catch (err) {
    for (const job of [jobs[2], jobs[3]]) void job.then((t) => t?.dispose(), () => undefined);
    console.warn('the spring models did not load; the rings stay', err);
    return null;
  }
}

/**
 * Loads the entity models, then the springs; never rejects. The pictures join the entity models' list for the upload.
 * Springs that come too late are not freed: the next city has them.
 */
export function loadVrSpring(maxAnisotropy = 1): Promise<VrSpringSet | null> {
  return springs
    .load(() => askSprings(maxAnisotropy), LOAD_TIMEOUT_MS, () => loadVrEntityModels(maxAnisotropy))
    .then(() => springs.value);
}

/** For a fresh warm-up: asks again for springs that failed to load. */
export function retryVrSpring(maxAnisotropy = 1): void {
  if (springs.retry()) void loadVrSpring(maxAnisotropy);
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

/** The shade round every fountain's foot as one mesh, lying on the street as it is drawn. */
function footShade(springs: readonly { readonly x: number; readonly z: number }[], street: (x: number, z: number) => number): THREE.BufferGeometry {
  const at: number[] = [];
  const shade: number[] = [];
  const index: number[] = [];
  for (const { x, z } of springs) {
    const first = shade.length;
    for (const [r, dark] of FOOT_SHADE) {
      for (let k = 0; k < FOOT_SHADE_SIDES; k++) {
        const a = (k / FOOT_SHADE_SIDES) * Math.PI * 2;
        const px = x + Math.cos(a) * r;
        const pz = z + Math.sin(a) * r;
        at.push(px, street(px, pz) + SHADOW.lift, pz);
        shade.push(dark);
      }
    }
    for (let ring = 0; ring < FOOT_SHADE.length - 1; ring++) {
      for (let k = 0; k < FOOT_SHADE_SIDES; k++) {
        const a = first + ring * FOOT_SHADE_SIDES + k;
        const b = first + ring * FOOT_SHADE_SIDES + ((k + 1) % FOOT_SHADE_SIDES);
        index.push(a, b, b + FOOT_SHADE_SIDES, a, b + FOOT_SHADE_SIDES, a + FOOT_SHADE_SIDES);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('aShade', new THREE.Float32BufferAttribute(shade, 1));
  g.setIndex(index);
  return g;
}

/** One city's springs: two instanced meshes on the entity models' program, and the shade round their feet. */
export class QuestSprings {
  readonly group = new THREE.Group();
  readonly basin: THREE.InstancedMesh;
  readonly water: THREE.InstancedMesh;
  readonly shade: THREE.InstancedMesh;
  /** Test only: hides both, as hiding the ring batch does. */
  hidden = false;

  private readonly baseY: number[];
  /** How much of each fountain's shade is drawn now, 0..1. */
  private readonly shaded: number[];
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
    street: (x: number, z: number) => number = (x, z) => sampleTerrainHeight(cartridge, x, z),
  ) {
    this.group.name = 'quest-springs';
    this.group.visible = false;
    const springs = cartridge.salivaSprings.slice(0, SPRING_CAP);
    this.baseY = springs.map((s) => springBaseY(cartridge, s.x, s.z));
    this.shaded = springs.map(() => 1);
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
    const at = this.basin.geometry.getAttribute('position');
    for (let i = 0; i < at.count; i++) if (at.getY(i) < -0.5) at.setY(i, at.getY(i) - FOOT_DEEPER);
    this.water = make('quest-spring-water', set.water, 0.7);
    this.shade = new THREE.InstancedMesh(footShade(springs, street), contactShadowMaterial(), 1);
    this.shade.name = 'quest-spring-shade';
    this.shade.setMatrixAt(0, this.matrix.identity());
    this.shade.frustumCulled = false;
    // After the opaque street, before the halos, as the props' own shadows.
    this.shade.renderOrder = -0.2;
    this.group.add(this.shade);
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
      this.setShade(i, left);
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
    this.shade.visible = count > 0;
    if (count === 0) return;
    this.basin.instanceMatrix.needsUpdate = true;
    this.water.instanceMatrix.needsUpdate = true;
    if (this.water.instanceColor) this.water.instanceColor.needsUpdate = true;
  }

  /** A fountain's shade fades as the fountain ducks away. */
  private setShade(i: number, left: number): void {
    if (this.shaded[i] === left) return;
    this.shaded[i] = left;
    const shade = this.shade.geometry.getAttribute('aShade') as THREE.BufferAttribute;
    const first = i * FOOT_SHADE.length * FOOT_SHADE_SIDES;
    for (let ring = 0; ring < FOOT_SHADE.length; ring++) {
      for (let k = 0; k < FOOT_SHADE_SIDES; k++) shade.setX(first + ring * FOOT_SHADE_SIDES + k, FOOT_SHADE[ring][1] * left);
    }
    shade.needsUpdate = true;
  }

  /** Frees both meshes and shows the batch's ring again. */
  dispose(entities: object): void {
    (entities as { springInst: THREE.InstancedMesh }).springInst.visible = true;
    this.group.removeFromParent();
    for (const mesh of [this.basin, this.water, this.shade]) {
      mesh.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}
