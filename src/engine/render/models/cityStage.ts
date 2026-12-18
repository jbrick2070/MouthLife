import * as THREE from 'three';
import { cityArtForHost } from '../../../config/citySkylines';
import {
  SKYLINE_LIGHT_STEPS,
  skylineDistrictIndex,
  skylineMotionState,
  skylineStepLevel,
  type CityArt,
  type SkylineMotion,
} from '../../../config/citySkylineGeometry';
import type { QualityTier, WorldCartridge } from '../../types';
import { CitySkylineBackdrop, type SkylineProgressSource } from '../CitySkylineBackdrop';
import { holdCityKit, loadCityKit, type CityKit } from './cityKits';
import { createStageCityMaterial } from './cityLook';
import {
  isPieceReplaced,
  modelWorldPosition,
  skylineModelPlan,
  stageGroundingDrop,
  type SkylineModelPlan,
} from './citySkylineModels';
import { afterNextFrame, runInSteps } from './inSteps';
import { mergeModelsSteps, modelTransform, type ModelInstance } from './modelPlacing';
import { loadStreetProps, streetPropsSteps, type StreetPropFiles, type StreetProps } from './streetProps';
import { warmObject } from './warm';

/**
 * A stage's city in the flat game: the drawing at once, and on the medium and ultra tiers the 3D models and
 * street props in its place as soon as they are ready. Everything is fetched, read, built and sent to the GPU
 * behind the running game, then the change happens between two frames, with the lights as they were. If a file
 * fails, the drawing stays. Twin: `CitySkylineBuilder.swift` in the app.
 */

/** A model that moves with one of the drawing's motions, about its own foot. */
interface ModelMover {
  readonly node: THREE.Group;
  readonly restX: number;
  readonly motion: SkylineMotion;
}

const TOWARD_CAMERA = new THREE.Vector3(0, 0, 1);

/** A city's models on a stage: one mesh for each district, and one for each model that moves. */
export class StageCityModels {
  readonly group = new THREE.Group();
  readonly movers: ModelMover[] = [];
  readonly disposables: Array<{ dispose(): void }> = [];

  constructor() {
    this.group.name = 'CityModels';
  }

  update(nowSec: number, reducedMotion: boolean): void {
    for (const m of this.movers) {
      const state = skylineMotionState(m.motion, reducedMotion ? null : nowSec);
      m.node.position.x = m.restX + state.dx;
      m.node.quaternion.setFromAxisAngle(TOWARD_CAMERA, state.angleRad);
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.group.clear();
  }
}

/**
 * Stands a city's models, as a job that can be spread over frames. `full` takes the full copies, else the
 * light ones. `windowSteps` holds each district's four light levels and is read as it is each frame.
 */
export function* stageCityModelsSteps(
  cartridge: WorldCartridge,
  plan: SkylineModelPlan,
  art: CityArt,
  kit: CityKit,
  full: boolean,
  windowSteps: readonly THREE.Vector4[]
): Generator<void, StageCityModels> {
  const out = new StageCityModels();
  const looks = new Map<number, THREE.ShaderMaterial>();
  const lookOf = (district: number): THREE.ShaderMaterial => {
    let look = looks.get(district);
    if (!look) {
      look = createStageCityMaterial(kit.picture, windowSteps[district]);
      looks.set(district, look);
      out.disposables.push(look);
    }
    return look;
  };
  const standing: ModelInstance[][] = cartridge.districts.map(() => []);
  for (const p of plan.placements) {
    const model = kit.models.get(p.model);
    if (!model) continue;
    const usesFull = full || !!p.fullCopyOnly;
    const mesh = usesFull ? model.near : model.far;
    const [x, foot, z] = modelWorldPosition(p, cartridge.worldWidth);
    // a light copy that stops short of its foot (a bridge's piers) is lowered to touch it
    const y = usesFull ? foot : foot - stageGroundingDrop(mesh.min[1], p.size);
    const turnDeg = p.turnDeg ?? 0;
    const district = skylineDistrictIndex(cartridge.districts, x);
    const motion = p.group ? art.motions[p.group - 1] : undefined;
    if (!motion) {
      standing[district].push({ mesh, transform: modelTransform({ x, y, z, size: p.size, turnDeg, leanDeg: plan.leanDeg }) });
      continue;
    }
    // A model that moves keeps its own node, built round its foot so it slides or rocks there.
    const atFoot = modelTransform({ x: 0, y: 0, z: 0, size: p.size, turnDeg, leanDeg: plan.leanDeg });
    const geometry = yield* mergeModelsSteps([{ mesh, transform: atFoot }]);
    if (!geometry) continue;
    out.disposables.push(geometry);
    const node = new THREE.Group();
    node.position.set(x, y, z);
    node.add(new THREE.Mesh(geometry, lookOf(district)));
    out.group.add(node);
    out.movers.push({ node, restX: x, motion });
  }
  for (let district = 0; district < standing.length; district++) {
    const geometry = yield* mergeModelsSteps(standing[district]);
    if (!geometry) continue;
    out.disposables.push(geometry);
    out.group.add(new THREE.Mesh(geometry, lookOf(district)));
  }
  return out;
}

/** What the stage's city needs from outside; the tests give their own. */
export interface CityStageHands {
  loadKit(city: string): Promise<CityKit | null>;
  loadProps(hostId: string, landmarks: boolean, wanted: () => boolean): Promise<StreetPropFiles | null>;
  /** Sends an object's pictures, shaders and shapes to the GPU, so its first frame costs no more than the next. */
  ready(object: THREE.Object3D, wanted: () => boolean): Promise<void>;
  nextFrame(): Promise<void>;
}

/** The real ones, for a running renderer. */
export function cityStageHands(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): CityStageHands {
  return {
    loadKit: loadCityKit,
    loadProps: loadStreetProps,
    nextFrame: afterNextFrame,
    async ready(object, wanted) {
      for (const picture of picturesOf(object)) {
        await afterNextFrame();
        if (!wanted()) return;
        renderer.initTexture(picture);
      }
      if (!(await warmObject(renderer, scene, camera, object))) throw new Error('a shader cannot run here');
      await drawOnceOffScreen(renderer, camera, object, wanted);
    },
  };
}

function picturesOf(object: THREE.Object3D): Set<THREE.Texture> {
  const pictures = new Set<THREE.Texture>();
  object.traverse((node) => {
    const uniforms = ((node as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms;
    for (const u of Object.values(uniforms ?? {})) if (u.value instanceof THREE.Texture) pictures.add(u.value);
  });
  return pictures;
}

/** Draws each mesh into a single dot, one mesh a frame: its shape reaches the GPU before it is needed. */
async function drawOnceOffScreen(
  renderer: THREE.WebGLRenderer,
  camera: THREE.Camera,
  object: THREE.Object3D,
  wanted: () => boolean
): Promise<void> {
  const meshes: THREE.Mesh[] = [];
  object.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) meshes.push(node as THREE.Mesh);
  });
  const dot = new THREE.WebGLRenderTarget(1, 1);
  for (const mesh of meshes) {
    await afterNextFrame();
    if (!wanted()) break;
    const before = renderer.getRenderTarget();
    mesh.frustumCulled = false;
    renderer.setRenderTarget(dot);
    renderer.render(mesh, camera);
    renderer.setRenderTarget(before);
    mesh.frustumCulled = true;
  }
  dot.dispose();
}

export class CityStageSkyline {
  readonly group = new THREE.Group();
  readonly drawing: CitySkylineBackdrop;
  /** Each district's four window light levels, easing toward what the cleaning says. */
  private readonly windowSteps: THREE.Vector4[];
  private readonly plan: SkylineModelPlan | null;
  private readonly art: CityArt | null;
  private models: StageCityModels | null = null;
  private props: StreetProps | null = null;
  private letKitGo: (() => void) | null = null;
  /** Goes up whenever the models being made are no longer wanted, so a late one is never mounted. */
  private attempt = 0;
  private making = false;

  /** `hands` is null where no 3D can be drawn: the drawing is all there is. */
  constructor(
    private readonly cartridge: WorldCartridge,
    tier: QualityTier,
    private readonly hands: CityStageHands | null
  ) {
    this.group.name = 'CityStage';
    const plan = (this.plan = skylineModelPlan(cartridge.hostId));
    this.art = cityArtForHost(cartridge.hostId);
    this.drawing = new CitySkylineBackdrop(
      cartridge,
      plan ? { replaces: (piece) => isPieceReplaced(piece, plan), shift: plan.backdropShift } : null
    );
    this.group.add(this.drawing.group);
    this.windowSteps = cartridge.districts.map(() => {
      const levels = new THREE.Vector4();
      for (let step = 0; step < SKYLINE_LIGHT_STEPS; step++) levels.setComponent(step, skylineStepLevel(0, false, step));
      return levels;
    });
    this.setTier(tier);
  }

  /** Whether 3D models or props stand in place of some of the drawing. */
  get standing(): boolean {
    return this.models !== null || this.props !== null;
  }

  /**
   * The quality in force, now and whenever it changes. The low tier keeps the drawing. A stage that opens on
   * it gets the models when the quality rises. Once they stand they stay until the stage ends, whatever the
   * quality does: a city that changes shape in the middle of play would look like a fault. Medium also gets the
   * full copies (about 60,000 triangles for a whole city): every player starts on medium, and a phone shows the
   * buildings large enough for the light ones' dents to be seen. Only the top tier gets the street landmarks.
   */
  setTier(tier: QualityTier): void {
    if (!this.hands || !this.art || !this.plan || this.standing) return;
    if (tier === 'low') {
      this.attempt++;
      this.making = false;
    } else if (!this.making) {
      void this.make(this.hands, this.plan, this.art, tier === 'ultra');
    }
  }

  private async make(hands: CityStageHands, plan: SkylineModelPlan, art: CityArt, landmarks: boolean): Promise<void> {
    const mine = ++this.attempt;
    const wanted = (): boolean => mine === this.attempt;
    this.making = true;
    let letKitGo: (() => void) | null = null;
    let models: StageCityModels | null = null;
    let props: StreetProps | null = null;
    try {
      const [held, files] = await Promise.all([
        // held from the moment it is there, so nobody else can let its picture go in between
        hands.loadKit(plan.kit).then((kit) => kit && { kit, letGo: holdCityKit(kit) }, () => null),
        hands.loadProps(this.cartridge.hostId, landmarks, wanted).catch(() => null),
      ]);
      letKitGo = held && held.letGo;
      if (files) {
        props = await runInSteps(streetPropsSteps(this.cartridge, files), wanted, hands.nextFrame);
        if (!props) files.landmark?.picture.dispose();
      }
      if (!wanted()) return;
      if (held) {
        const job = stageCityModelsSteps(this.cartridge, plan, art, held.kit, true, this.windowSteps);
        models = await runInSteps(job, wanted, hands.nextFrame);
      }
      const made = new THREE.Group();
      if (models) made.add(models.group);
      if (props) made.add(props.group);
      if (wanted() && made.children.length > 0) await hands.ready(made, wanted);
      if (!wanted() || made.children.length === 0) return;

      // Between two frames: the drawing makes room and the models stand, under the same lights.
      this.group.add(...made.children);
      this.drawing.makeRoom(models !== null, props !== null);
      this.models = models;
      this.props = props;
      this.letKitGo = letKitGo;
      models = null;
      props = null;
      letKitGo = null;
    } catch (error) {
      console.warn(`models: ${this.cartridge.hostId} could not be built; the drawing is used`, error);
    } finally {
      models?.dispose();
      props?.dispose();
      letKitGo?.();
      if (wanted()) this.making = false;
    }
  }

  update(frameDt: number, nowSec: number, progress: SkylineProgressSource, reducedMotion: boolean): void {
    this.drawing.update(frameDt, nowSec, progress, reducedMotion);
    // Eased from the first frame, models or not, so they come in as lit as the drawing is.
    const snap = 1 - Math.exp(-frameDt * 7);
    for (let district = 0; district < this.windowSteps.length; district++) {
      const ratio = progress.grid.getDistrictCleanRatio(district);
      const sealed = progress.sealedDistricts[district] === true;
      const levels = this.windowSteps[district];
      for (let step = 0; step < SKYLINE_LIGHT_STEPS; step++) {
        const now = levels.getComponent(step);
        levels.setComponent(step, now + (skylineStepLevel(ratio, sealed, step) - now) * snap);
      }
    }
    this.models?.update(nowSec, reducedMotion);
    this.props?.update(this.windowSteps);
  }

  dispose(): void {
    this.attempt++;
    this.making = false;
    this.drawing.dispose();
    this.models?.dispose();
    this.props?.dispose();
    this.letKitGo?.();
    this.models = null;
    this.props = null;
    this.letKitGo = null;
    this.group.clear();
  }
}
