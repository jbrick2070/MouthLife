import * as THREE from 'three';
import { bonusCityIndex } from '../../../config/hostsAndHistory';
import { cityArtForHost } from '../../../config/citySkylines';
import {
  SKYLINE_LIGHT_STEPS,
  skylineDistrictIndex,
  skylineMotionState,
  skylineStepLevel,
  type CityArt,
  type SkylineMotion,
  type SkylinePiece,
} from '../../../config/citySkylineGeometry';
import type { QualityTier, WorldCartridge } from '../../types';
import { CitySkylineBackdrop, leavingPaint, type Leaving, type SkylineProgressSource } from '../CitySkylineBackdrop';
import { limitStageDraw } from '../stageDrawRange';
import { holdCityKit, loadCityKit, type CityKit } from './cityKits';
import { createStageCityMaterial } from './cityLook';
import {
  isPieceInside,
  isPieceReplaced,
  modelWorldPosition,
  skylineModelPlan,
  stageGroundingDrop,
  type SkylineModelPlan,
} from './citySkylineModels';
import { afterNextFrame, runInSteps } from './inSteps';
import { inTime } from './modelFetch';
import { mergeModelsSteps, modelTransform, type ModelInstance } from './modelPlacing';
import { loadStreetProps, streetPropsSteps, type StreetPropFiles, type StreetProps } from './streetProps';
import { loadFinaleEarth } from './finaleDriftArt';
import { StageEarth } from './stageEarth';
import { BACKDROP_ORDER, FADES_IN, STRIP_HAZE, DRAWN_UNDER_SKY, loadStageSky, LOWERED_UNDER_SKY, StageSky } from './stageSky';
import { graphicsWatch, warmObject } from './warm';

/**
 * A stage's city in the flat game: the drawing at once, and on the medium and ultra tiers the 3D models and
 * street props in its place as soon as they are ready. Everything is fetched, read, built and sent to the GPU
 * behind the running game, then the change happens between two frames, with the lights as they were. If a file
 * fails, the drawing stays. A painted sky or Earth picture that comes too late for that is readied behind the
 * game in its turn and fades in over the drawing. Twin: `CitySkylineBuilder.swift` in the app.
 */

/** A model that moves with one of the drawing's motions, about its own foot. */
interface ModelMover {
  readonly node: THREE.Group;
  readonly restX: number;
  readonly motion: SkylineMotion;
}

/**
 * The rest of the city: a second, farther row made of the city's own buildings, softened by the evening haze, where the
 * drawing had bare blue slabs. Light copies (`full` where a light one is dented), one draw. The savannah and the
 * station keep their open horizon.
 */
export const DISTANT_ROW: Readonly<Record<string, readonly (string | { full: string })[]>> = {
  toronto: ['glass_tower', 'brick_tower', 'bank_tower', 'glass_tower'],
  new_orleans: ['no_oak', 'no_oak', { full: 'no_shotgun' }, 'no_oak', 'no_oak'],
  tokyo: ['tk_neon_a', 'tk_neon_b', 'ch_deco', 'tk_neon_b'],
};
const DISTANT = { fromX: -8, toX: 72, step: 2.7, z: -3.1, foot: -2.1, size: 3.9, spread: 1.3, haze: 0.5 } as const;

/** The station's square stars (the drawing's smallest rectangles) and the tooth drawn among them in lines. */
function isDrawnStar(piece: SkylinePiece): boolean {
  const xs = piece.tris.filter((_v, i) => i % 2 === 0);
  const ys = piece.tris.filter((_v, i) => i % 2 === 1);
  const small = Math.max(...xs) - Math.min(...xs) <= 0.15 && Math.max(...ys) - Math.min(...ys) <= 0.15;
  return (small && piece.color === 0xf8fafc) || piece.color === 0x93c5fd;
}

/** Whether a drawn piece makes way on the stage: for a model, or, as a bare slab, for the distant row. */
export function makesWayOnStage(piece: SkylinePiece, plan: SkylineModelPlan): boolean {
  if (isPieceReplaced(piece, plan)) return true;
  if (!DISTANT_ROW[plan.kit] || piece.topColor !== null || piece.group > 0) return false;
  return plan.finaleLeftOutBoxes?.some((box) => isPieceInside(piece, box)) ?? false;
}

/** Whether a drawn piece goes once the painted sky stands: a drawn sun, moon or water, or the station's ribbons and stars. */
export function makesWayForSky(piece: SkylinePiece, plan: SkylineModelPlan, hostId: string): boolean {
  if (piece.group === 0 && DRAWN_UNDER_SKY[hostId]?.some((box) => isPieceInside(piece, box))) return true;
  if (!plan.finaleEarthBox) return false;
  return (piece.group > 0 && (plan.finaleLeftOutGroups?.includes(piece.group) ?? false)) || isDrawnStar(piece);
}

/** How far a drawn piece comes down to the painted water, in drawing units. */
export function loweredUnderSky(piece: SkylinePiece, hostId: string): number {
  const low = LOWERED_UNDER_SKY[hostId];
  return low && isPieceInside(piece, low.box) ? low.by : 0;
}

/** Whether a drawn piece goes once the real Earth stands: the flat one under Station Aurora. */
export function makesWayForEarth(piece: SkylinePiece, plan: SkylineModelPlan): boolean {
  return piece.group === 0 && !!plan.finaleEarthBox && !isDrawnStar(piece) && isPieceInside(piece, plan.finaleEarthBox);
}

function distantInstances(kit: CityKit, plan: SkylineModelPlan): ModelInstance[] {
  const names = DISTANT_ROW[plan.kit];
  if (!names) return [];
  const out: ModelInstance[] = [];
  for (let i = 0, x: number = DISTANT.fromX; x <= DISTANT.toX; i++, x += DISTANT.step) {
    const name = names[i % names.length];
    const full = typeof name !== 'string';
    const model = kit.models.get(full ? name.full : name);
    if (!model) continue;
    const mesh = full ? model.near : model.far;
    // the same city every time: sizes and turns from the place in the row
    const a = (i * 0.618034) % 1;
    const b = (i * 0.754878) % 1;
    const size = DISTANT.size + (a - 0.4) * DISTANT.spread;
    const y = DISTANT.foot - stageGroundingDrop(mesh.min[1], size);
    out.push({ mesh, transform: modelTransform({ x: x + (b - 0.5) * 0.9, y, z: DISTANT.z - b * 0.5, size, turnDeg: (a - 0.5) * 50 }) });
  }
  return out;
}

// Each merged block follows the kit's index order. Moving boats have their own nodes.
function limitStandingModels(buildings: THREE.Mesh, instances: readonly ModelInstance[]): void {
  if (instances.length < 2) return;
  limitStageDraw(buildings, instances.map(({ mesh, transform }) => ({
    bounds: new THREE.Box3(new THREE.Vector3(...mesh.min), new THREE.Vector3(...mesh.max)).applyMatrix4(transform),
    count: mesh.indices.length,
  })));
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
  let completed = false;
  try {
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
    const trim = bonusCityIndex(cartridge.id) >= 0;
    for (let district = 0; district < standing.length; district++) {
      const geometry = yield* mergeModelsSteps(standing[district]);
      if (!geometry) continue;
      out.disposables.push(geometry);
      const buildings = new THREE.Mesh(geometry, lookOf(district));
      if (trim) limitStandingModels(buildings, standing[district]);
      out.group.add(buildings);
    }
    const distant = distantInstances(kit, plan);
    const far = yield* mergeModelsSteps(distant);
    if (far) {
      const middle = windowSteps[Math.floor(windowSteps.length / 2)];
      const look = createStageCityMaterial(kit.picture, middle, { colour: STRIP_HAZE[cartridge.hostId] ?? cartridge.palette.skyHorizonHex, share: DISTANT.haze });
      out.disposables.push(far, look);
      const row = new THREE.Mesh(far, look);
      if (trim) limitStandingModels(row, distant);
      row.name = 'DistantRow';
      out.group.add(row);
    }
    completed = true;
    return out;
  } finally {
    if (!completed) out.dispose();
  }
}

/** How long a sky or Earth that came late takes to fade in. */
export const LATE_FADE_SEC = 1;

/** One of those on its way in, and the drawn pieces it is rising over. */
interface Fade {
  readonly part: StageSky | StageEarth;
  readonly leaving: Leaving;
  /** 0 to 1. */
  at: number;
}

/** What the stage's city needs from outside; the tests give their own. */
export interface CityStageHands {
  loadKit(city: string): Promise<CityKit | null>;
  loadProps(hostId: string, landmarks: boolean, wanted: () => boolean): Promise<StreetPropFiles | null>;
  /** The painted evening behind the city. Without it the drawn sky stays. */
  loadSky?(hostId: string, compact?: boolean): Promise<THREE.Texture | null>;
  /** The Earth under Station Aurora. The picture stays the ending's to let go. */
  loadEarth?(): Promise<THREE.Texture | null>;
  /** Sends an object's pictures, shaders and shapes to the GPU, so its first frame costs no more than the next. */
  ready(object: THREE.Object3D, wanted: () => boolean): Promise<void>;
  nextFrame(): Promise<void>;
  /** From now on, says whether the graphics have been lost, even if they are back. */
  lossWatch?(): () => boolean;
}

/** The real ones, for a running renderer. */
export function cityStageHands(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): CityStageHands {
  return {
    loadKit: loadCityKit,
    loadProps: loadStreetProps,
    loadSky: loadStageSky,
    loadEarth: loadFinaleEarth,
    nextFrame: afterNextFrame,
    lossWatch: () => graphicsWatch(renderer),
    async ready(object, wanted) {
      const runs = await warmObject(renderer, scene, camera, object, wanted);
      if (!wanted()) return;
      if (!runs) throw new Error('a shader cannot run here');
      await drawOnceOffScreen(renderer, camera, object, wanted);
    },
  };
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
  try {
    for (const mesh of meshes) {
      await afterNextFrame();
      if (!wanted()) break;
      const before = renderer.getRenderTarget();
      const wasCulled = mesh.frustumCulled;
      mesh.frustumCulled = false;
      try {
        renderer.setRenderTarget(dot);
        renderer.render(mesh, camera);
      } finally {
        renderer.setRenderTarget(before);
        mesh.frustumCulled = wasCulled;
      }
    }
  } finally {
    dot.dispose();
  }
}

/** Where the drawn Earth is painted while the real one rises over it: on the painted sky, which would else hide it. */
const UNDER_THE_EARTH = (BACKDROP_ORDER.sky + BACKDROP_ORDER.earth) / 2;

/** Has a paint's shaders compiled before its first use, on a triangle that is never drawn. */
async function readyPaint(hands: CityStageHands, paint: THREE.Material, wanted: () => boolean): Promise<void> {
  const geometry = new THREE.BufferGeometry();
  for (const name of ['position', 'color']) geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(9), 3));
  try {
    await hands.ready(new THREE.Mesh(geometry, paint), wanted);
  } finally {
    geometry.dispose();
  }
}

/** Outside `make`, whose own functions would keep the whole stage for as long as a request they wait on. */
const nothing = (): null => null;

/**
 * The pictures of one building of the city that came after its wait. They are kept until it is known what stands,
 * then handed on as they come. A request may hang for good and is shared by every visit: once `close`d, nothing
 * that waits on it holds on to the stage. A sky's picture nobody wants is freed; the Earth's stays the ending's.
 */
class LatePictures {
  private readonly came: Array<['sky' | 'earth', THREE.Texture]> = [];
  private put: ((kind: 'sky' | 'earth', picture: THREE.Texture) => void) | null = null;
  private closed = false;
  readonly sky = (picture: THREE.Texture): void => this.take('sky', picture);
  /** Journey sky only. A failed fetch can be retried when the quality changes. */
  readonly journey = (picture: THREE.Texture | null): void => {
    if (picture) this.sky(picture);
    else this.close();
  };
  get pending(): boolean { return !this.closed; }
  readonly earth = (picture: THREE.Texture): void => this.take('earth', picture);

  open(put: (kind: 'sky' | 'earth', picture: THREE.Texture) => void): void {
    if (this.closed) return;
    this.put = put;
    for (const [kind, picture] of this.came.splice(0)) put(kind, picture);
  }

  close(): void {
    this.closed = true;
    this.put = null;
    for (const [kind, picture] of this.came.splice(0)) this.take(kind, picture);
  }

  private take(kind: 'sky' | 'earth', picture: THREE.Texture): void {
    if (this.put) this.put(kind, picture);
    else if (!this.closed) this.came.push([kind, picture]);
    else if (kind === 'sky') picture.dispose();
  }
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
  private sky: StageSky | null = null;
  private earth: StageEarth | null = null;
  private letKitGo: (() => void) | null = null;
  /** Goes up whenever the models being made are no longer wanted, so a late one is never mounted. */
  private attempt = 0;
  private making = false;
  private late: LatePictures | null = null;
  // A journey's sky belongs to the stage, even on a device that never loads the city models.
  private journeySky: LatePictures | null = null;
  private tier: QualityTier;
  private readonly fades: Fade[] = [];

  /** `hands` is null where no 3D can be drawn: the drawing is all there is. */
  constructor(
    private readonly cartridge: WorldCartridge,
    tier: QualityTier,
    private readonly hands: CityStageHands | null
  ) {
    this.group.name = 'CityStage';
    this.tier = tier;
    const plan = (this.plan = skylineModelPlan(cartridge.hostId));
    this.art = cityArtForHost(cartridge.hostId);
    this.drawing = new CitySkylineBackdrop(
      cartridge,
      plan
        ? {
            replaces: (piece) => makesWayOnStage(piece, plan),
            underSky: (piece) => makesWayForSky(piece, plan, cartridge.hostId),
            lowered: (piece) => loweredUnderSky(piece, cartridge.hostId),
            underEarth: (piece) => makesWayForEarth(piece, plan),
            shift: plan.backdropShift,
          }
        : null
    );
    this.group.add(this.drawing.group);
    this.windowSteps = cartridge.districts.map(() => {
      const levels = new THREE.Vector4();
      for (let step = 0; step < SKYLINE_LIGHT_STEPS; step++) levels.setComponent(step, skylineStepLevel(0, false, step));
      return levels;
    });
    this.setTier(tier);
  }

  /** Whether 3D models, props or the painted sky stand in place of some of the drawing. */
  get standing(): boolean {
    return this.models !== null || this.props !== null || this.sky !== null;
  }

  /**
   * The quality in force, now and whenever it changes. The low tier keeps drawn buildings. A stage that opens on
   * it gets the models when the quality rises. Once they stand they stay until the stage ends, whatever the
   * quality does: a city that changes shape in the middle of play would look like a fault. Medium also gets the
   * full copies (about 60,000 triangles for a whole city): every player starts on medium, and a phone shows the
   * buildings large enough for the light ones' dents to be seen. Only the top tier gets the street landmarks.
   */
  setTier(tier: QualityTier): void {
    this.tier = tier;
    const { hands, plan, art } = this;
    if (!hands || !art || !plan) return;
    // Fix the resolution at first request so a governor change never swaps a good
    // texture or starts another decode. A later tier can retry an offline start.
    if (!this.sky && !this.journeySky?.pending && hands.loadSky && bonusCityIndex(this.cartridge.id) >= 0) {
      const inbox = (this.journeySky = new LatePictures());
      const lost = hands.lossWatch?.();
      const wanted = () => this.journeySky === inbox && !lost?.();
      inbox.open((kind, picture) => {
        void this.comeLate(hands, plan, kind, picture, wanted).finally(() => inbox.close());
      });
      // A stalled request retains only the inbox after dispose() has closed it.
      void hands.loadSky(this.cartridge.hostId, tier === 'low').catch(nothing).then(inbox.journey);
    }
    // The sky alone does not count: a city whose models failed asks for them again.
    if (this.models || this.props) return;
    if (tier === 'low') {
      this.attempt++;
      this.making = false;
    } else if (!this.making) {
      void this.make(hands, plan, art, tier === 'ultra');
    }
  }

  private async make(hands: CityStageHands, plan: SkylineModelPlan, art: CityArt, landmarks: boolean): Promise<void> {
    const mine = ++this.attempt;
    const wanted = (): boolean => mine === this.attempt;
    this.making = true;
    let letKitGo: (() => void) | null = null;
    let models: StageCityModels | null = null;
    let props: StreetProps | null = null;
    let sky: StageSky | null = null;
    let painted: THREE.Texture | null = null;
    let earth: StageEarth | null = null;
    // Pictures that miss the wait below arrive here, whenever that is.
    this.late?.close();
    const late = (this.late = new LatePictures());
    const lost = hands.lossWatch?.();
    // Once the city is up the low tier no longer ends the attempt, but it still turns a late picture away.
    const stillWanted = (): boolean => wanted() && this.tier !== 'low' && !lost?.();
    try {
      // Asked for with the rest, but the city does not wait long for them.
      const skyComing = this.sky || this.journeySky ? null : hands.loadSky?.(this.cartridge.hostId).catch(nothing);
      const earthComing = plan.finaleEarthBox ? hands.loadEarth?.().catch(nothing) : null;
      const [held, files] = await Promise.all([
        // held from the moment it is there, so nobody else can let its picture go in between
        hands.loadKit(plan.kit).then((kit) => kit && { kit, letGo: holdCityKit(kit) }, () => null),
        hands.loadProps(this.cartridge.hostId, landmarks, wanted).catch(() => null),
      ]);
      letKitGo = held && held.letGo;
      const [picture, ground] = await Promise.all([inTime(skyComing, late.sky), inTime(earthComing, late.earth)]);
      painted = picture;
      if (files) {
        try {
          props = await runInSteps(streetPropsSteps(this.cartridge, files), wanted, hands.nextFrame);
        } catch (err) {
          files.landmark?.picture.dispose();
          throw err;
        }
        if (!props) files.landmark?.picture.dispose();
      }
      if (!wanted()) return;
      if (held) {
        const job = stageCityModelsSteps(this.cartridge, plan, art, held.kit, true, this.windowSteps);
        models = await runInSteps(job, wanted, hands.nextFrame);
      }
      if (painted) {
        sky = new StageSky(this.cartridge, plan.backdropShift, painted);
        painted = null;
      }
      // only where the flat one has made way, which it does with the models
      if (ground && models) earth = new StageEarth(this.cartridge, ground);
      const made = new THREE.Group();
      if (models) made.add(models.group);
      if (props) made.add(props.group);
      if (sky) made.add(sky.mesh);
      if (earth) made.add(earth.group);
      if (wanted() && made.children.length > 0) await hands.ready(made, wanted);
      if (!wanted() || made.children.length === 0) return;

      // Between two frames: the drawing makes room and the models stand, under the same lights.
      this.endFades(); // what is still rising goes all the way before the drawing moves
      this.group.add(...made.children);
      this.sky ??= sky;
      this.drawing.makeRoom(models !== null, props !== null, this.sky !== null, earth !== null);
      this.models = models;
      this.props = props;
      this.earth = earth;
      this.letKitGo = letKitGo;
      models = null;
      props = null;
      sky = null;
      earth = null;
      letKitGo = null;
    } catch (error) {
      console.warn(`models: ${this.cartridge.hostId} could not be built; the drawing is used`, error);
    } finally {
      models?.dispose();
      props?.dispose();
      sky?.dispose();
      painted?.dispose();
      earth?.dispose();
      letKitGo?.();
      if (wanted()) this.making = false;
      // Only now, so that it is known whether the models stand.
      late.open((kind, picture) => void this.comeLate(hands, plan, kind, picture, stillWanted));
    }
  }

  /**
   * A sky or Earth picture that came after the city went up without it: readied behind the game like the rest,
   * then faded in over the drawn pieces it replaces. The Earth only where the models stand. A sky's picture is
   * freed if it is not put up; the Earth's stays the ending's.
   */
  private async comeLate(
    hands: CityStageHands,
    plan: SkylineModelPlan,
    kind: 'sky' | 'earth',
    picture: THREE.Texture,
    wanted: () => boolean
  ): Promise<void> {
    const fits = (): boolean => wanted() && (kind === 'sky' ? !this.sky : !!this.models && !this.earth);
    if (!fits()) {
      if (kind === 'sky') picture.dispose();
      return;
    }
    let part: StageSky | StageEarth | null = null;
    // The drawn Earth reaches farther than the real one, so its copy fades as that rises. That paint is readied too.
    let paint = kind === 'earth' ? leavingPaint(FADES_IN) : undefined;
    try {
      part = kind === 'sky' ? new StageSky(this.cartridge, plan.backdropShift, picture, true) : new StageEarth(this.cartridge, picture, true);
      const object = part instanceof StageSky ? part.mesh : part.group;
      await hands.ready(object, wanted);
      if (paint) await readyPaint(hands, paint, wanted);
      if (!fits()) return;
      // Between two frames: it stands unseen, and a copy of the drawn pieces holds their place while it rises.
      const leaving = this.drawing.leaving(kind === 'sky', kind === 'earth', paint && UNDER_THE_EARTH, paint);
      paint = undefined;
      if (part instanceof StageSky) this.sky = part;
      else this.earth = part;
      this.group.add(object);
      this.drawing.makeRoom(false, false, this.sky !== null, this.earth !== null);
      this.fades.push({ part, leaving, at: 0 });
      part = null;
    } catch (error) {
      console.warn(`models: ${this.cartridge.hostId}'s late ${kind} could not be put up; the drawing is used`, error);
    } finally {
      part?.dispose();
      paint?.dispose();
    }
  }

  private endFades(): void {
    for (const { part, leaving } of this.fades) {
      part.fade(1);
      leaving.dispose();
    }
    this.fades.length = 0;
  }

  private stepFades(frameDt: number, progress: SkylineProgressSource, reducedMotion: boolean): void {
    for (let i = this.fades.length - 1; i >= 0; i--) {
      const fade = this.fades[i];
      // It comes in as lit as the cleaning has it by now, not easing up from the untouched level.
      if (fade.at === 0) fade.part.update(1e3, progress);
      // A frame held up (a tab coming back) does not jump the fade to its end.
      fade.at = reducedMotion ? 1 : Math.min(1, fade.at + Math.min(frameDt, 0.1) / LATE_FADE_SEC);
      const share = fade.at * fade.at * (3 - 2 * fade.at);
      fade.part.fade(share);
      fade.leaving.fade(1 - share);
      if (fade.at < 1) continue;
      fade.leaving.dispose();
      this.fades.splice(i, 1);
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
    if (this.fades.length > 0) this.stepFades(frameDt, progress, reducedMotion);
    this.sky?.update(frameDt, progress);
    this.earth?.update(frameDt, progress);
  }

  dispose(): void {
    this.attempt++;
    this.making = false;
    this.late?.close();
    this.late = null;
    this.journeySky?.close();
    this.journeySky = null;
    this.endFades();
    this.drawing.dispose();
    this.models?.dispose();
    this.props?.dispose();
    this.sky?.dispose();
    this.earth?.dispose();
    this.letKitGo?.();
    this.models = null;
    this.props = null;
    this.sky = null;
    this.earth = null;
    this.letKitGo = null;
    this.group.clear();
  }
}
