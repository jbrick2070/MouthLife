// The Quest stage presenter (docs/quest-plan.md §3.3): the part of SceneManager's per-frame glue that
// draws a city in play. A copy, not an extraction, so the web edition is untouched; if the web route
// wins at Q5, a reviewed shared extraction replaces it. Copied from src/engine/render/SceneManager.ts
// at the Q1 base (4f22df5):
// - mount: mountCartridgeMesh, lines 531-563: grid sync, bindGridBuffer, the stage group, the skyline
//   with its NO_SUN_SHADOW flag, added inside the stage group; the foam trail reset (551-552);
// - entities (Q2): the constructor's lines 394-397 (one EntityBatchRenderer for the presenter's life,
//   its groups in the scene, no sun shadow from the effects) and renderFrame's 865-877 and 892
//   (entity update, contact shadows, arcade group shown while a city is mounted);
// - update: renderFrame's ARCADE / PULP_RESCUE branch, lines 752-807: skyline update, companion
//   override off, grid upload, Disclose and rinse waves from the session, the foam trail ahead of a
//   scrubbing HYDRA-1, empty ripples and splats, frame uniforms, district seals; and the rinse wash
//   (line 896, off: it is the Brush-Along's);
// - seals: syncDistrictSeals, lines 915-928;
// - lighting: applySunUniforms (1027-1038: the dive look on, with a stand-in shadow texture and
//   shadows off) and updateOralLighting (1040-1060): HYDRA-1's headlamp from the probe (Q2), with the
//   view's own depth cue (tableLook.ts at the table, cockpitLook.ts in the cab), on the enamel and
//   every gingiva material;
// - bursts: src/main.ts's particle bursts on the sim's events (bursts.ts names the lines).
// Deliberately omitted: the `--oral-sky` CSS colour on the canvas (the Quest draws its own sky);
// prewarmShaders (stage/prewarm.ts compiles the scene after each mount instead, without
// the glow and shadow passes); GlowPass, SunShadowPass, the camera rig and its juice (never applied to
// a head), the quality governor (the medium tier is fixed) and the companion arch.

import * as THREE from 'three';
import { EventBus } from '../../engine/EventBus';
import { CitySkylineBackdrop } from '../../engine/render/CitySkylineBackdrop';
import { buildCartridgeStageGroup } from '../../engine/render/CartridgeMeshBuilder';
import { NO_SUN_SHADOW } from '../../engine/render/SunShadowPass';
import { EnamelBiophysicsMaterial } from '../../engine/render/EnamelBiophysicsMaterial';
import { EntityBatchRenderer } from '../../engine/render/EntityBatchRenderer';
import { DISCLOSE_DURATION_SEC, DISCLOSE_WAVE_RADIUS, PROBE_MOVE_SPEED, RINSE_WAVE_DURATION_SEC } from '../../config/gameConfig';
import { WorldSession } from '../../engine/sim/WorldSession';
import type { MouthLifeSaveV2, WorldCartridge } from '../../engine/types';
import type { Box3Like, Vec3 } from '../rig';
import { playableBounds, sampleTerrainHeight } from '../../engine/physics/CollisionSystem';
import { FOAM_CLUMP, foamClumpBurst, MOMENT_DURATION_SEC, moundPopBurst, surgeSpray, wireBursts, zoneSealDialBoost, type MomentLookState } from './bursts';
import type { SharedRideKit } from '../finale/rideKit';
import { buildCabCity, type CabCity } from './cabCity';
import { CAB_SKYLINE_PLACE, CabSkyline } from './cabSkyline';
import { buildHorizonHaze, type HorizonHaze } from './horizonHaze';
import { CITY_SKY_LIGHT, skyTimeFor } from './skyLook';
import { QuestEntityModels, type EntityModelFrame, type VrEntityModelSet } from './germLook';
import { QuestSprings, vrSpringNow } from './springLook';
import { buildSkyGlow, type SkyGlow } from './skyGlow';
import { beaconAnchors, BEAMS, buildSearchlights, type BeaconAnchor, type Searchlights } from './skyLife';
import { CabCloseUp, type CloseUpFrame } from './closeUp';
import { BrushPose, drawnStreet, handOnStreet, type BrushDrive, type Ground } from './brushPose';
import { PlaqueMounds, type MoundFrame, type MoundGrid } from './mounds';
import { cockpitDepthCue } from './cockpitLook';
import { openGumRidges } from './gumRidge';
import { applyGumPatch, setGumMuseum, setGumScale, type GumUniforms } from './gumShader';
import { buildMuseumArchStageGroup, supportsMuseumArch } from './museumArch';
import { applyStreetPatch, QUEST_SEAL_GOLD, setStreetGive, setStreetLamp, setStreetMuseumArch, setStreetScale, type StreetUniforms } from './streetShader';
import type { StageLook } from '../stageLook';
import { depthCueFor, headlampFor, TABLE_DETAIL } from './tableLook';
import { CELL_SIZE } from '../../config/gameConfig';
import { matcapPixels, matcapTexture, paintTint } from '../cockpit/cabMaterials';
import { buildMouthArch, buildWallTeeth, mouthKitNow, type MouthArch, type MouthKit } from './mouthModels';
import { canDecodePropPictures, propAssetsNow, type PropAssetName, type PropAssets } from './propAssets';
import { groundFromGrid, placeProps, type CityProps, type PropGround } from './propPlacement';
import { GLINT_COLORS, propMatcapTexture, StreetProps, type PropFrame } from './streetProps';
import { AmbientMotes, type MoteFrame } from './ambientMotes';
import { CAB_SPARK } from './sparkShapes';
import { SURGE_WAVE, SurgeWave, type SurgeWaveFrame } from './surgeWave';
import { TUNING } from '../tuning';

export interface MountedCity {
  readonly cartridge: WorldCartridge;
  /** This run's own event bus: a fresh one per mount, so nothing hears an old city's events. */
  readonly bus: EventBus;
  readonly session: WorldSession;
  readonly mode: 'ARCADE' | 'PULP_RESCUE';
  /** True when mounted with the sculpted anatomical Museum Arch builder (world_1 prototype). */
  readonly museumMode: boolean;
  readonly enamel: EnamelBiophysicsMaterial;
  /** The stage group (board, gum, and the skyline inside it): always at identity. */
  readonly group: THREE.Group;
  readonly skyline: CitySkylineBackdrop;
  /** The cab's solid skyline (cabSkyline.ts), drawn with the backdrop's own materials; empty without art. */
  readonly cabSkyline: CabSkyline;
  /** G2.2: the haze at the cab skyline's feet (horizonHaze.ts); shown in the cab only. */
  haze: HorizonHaze;
  /** G2 fix: the district skies as light added to the cab's dome (skyGlow.ts), in place of the cab skyline's opaque skies; cab only. */
  skyGlow: SkyGlow;
  /**
   * G2.3: the skyline's beacons (skyLife.ts; cartridge units, on its tallest roofs or at fixed anchors
   * without a drawing; drawn in the cab's halo batch) and its two searchlight beams (one mesh); cab only.
   */
  beacons: readonly BeaconAnchor[];
  searchlights: Searchlights;
  /** G1: real 3D buildings on the street (null for museum, test city, or failed kit load). */
  cabCity: CabCity | null;
  /** G1: true once loading/fallback for the 3D street city has settled for this mount. */
  cabCitySettled: boolean;
  /** Enamel and every gingiva material: the ones that read the oral lighting uniforms. */
  readonly materials: readonly THREE.ShaderMaterial[];
  /** The street detail patch's own uniforms on the enamel (streetShader.ts). */
  readonly street: StreetUniforms;
  /** The gum walls patch's own uniforms on the gum bed's gingiva (gumShader.ts). */
  readonly gum: GumUniforms;
  /** The board's drawn box (crowns, ridges, gum skirt / lower jaw & plinth), cartridge units. */
  readonly boardBox: Box3Like;
  /** Full stage bounds (equals boardBox in Classic; includes 86°-opened upper jaw in Museum). */
  readonly stageBox: Box3Like;
  /** The skyline's drawn box, or null for a city with no drawing (lower-teeth top in Museum). */
  readonly skylineBox: Box3Like | null;
  /** G3.2: the ground at the city's start (terrain and starting plaque), which the props are placed on. */
  readonly startGround: PropGround;
  /** The street as it is drawn, which the cab's brush stands on (brushPose.ts). */
  readonly drawnGround: Ground;
  /** The contact walls between crowns, drawn in the enamel (null with none, or in Museum Arch). */
  ridges: THREE.Mesh | null;
  /** The 3D teeth and gums, once their file has loaded. */
  mouth: { arch: MouthArch; walls: THREE.BufferGeometry | null } | null;
  /** G4: Meshy 3D germs, sugar, and colonies sharing one WebGL program. */
  entityModels: QuestEntityModels | null;
  /** The saliva springs as fountains (springLook.ts); null keeps the batch's rings. */
  springs: QuestSprings | null;
  /**
   * G3.2: the street props (streetProps.ts), cab only; null until the prop files are decoded (the first
   * city can mount before they are: QuestStage.attachProps() adds them to it then).
   */
  props: StreetProps | null;
  dispose(): void;
}

export interface StageFrame {
  nowSec: number;
  frameDt: number;
  /** The eye in cartridge units (the camera's world position). */
  eye: Vec3;
  /** Where the head looks (cartridge axes). */
  look?: Vec3;
  /** Metres per cartridge unit for the view (the table's RigFit.metresPerUnit, or the cab's). */
  metresPerUnit: number;
  /** The view being drawn: the cab uses cockpitLook's depth cue, the table tableLook's. */
  view?: 'cab' | 'table';
  reducedMotion: boolean;
  /** HYDRA-1 is scrubbing this frame (a live run, scrub held): foam and the fast bristles. */
  scrubbing?: boolean;
  /** G4.2: smoothed scrub-bite envelope [0..1] from newly cleaned plaque cells. */
  bite?: number;
  /** The cab's shader detail (the Quest setting, 0-2); the table always draws at TABLE_DETAIL. */
  cabDetail?: number;
  /** G3.1: the cab's seat (cartridge units) and heading (sim convention), which the light pool follows. */
  seat?: { x: number; z: number; heading: number };
  /** Active Floss Zip crossing gate mouth to mark with a tall teal beacon in CabCloseUp's existing column mesh. */
  gateBeacon?: { readonly x: number; readonly z: number } | null;
}

/** What a frame did that the caller may want to know (the test hooks log it). */
export interface StageFrameResult {
  /** Mounds that popped this frame (their cells scrubbed clean while shown), cartridge units. */
  moundPops: { cell: number; x: number; z: number }[];
  /** G3.2: crumbs that popped this frame (their cells scrubbed clean while shown). */
  crumbPops: { id: string; cell: number; x: number; y: number; z: number }[];
}

interface FoamSample {
  x: number;
  z: number;
  t: number;
  s: number;
}

const plainBox = (b: THREE.Box3): Box3Like => ({
  min: { x: b.min.x, y: b.min.y, z: b.min.z },
  max: { x: b.max.x, y: b.max.y, z: b.max.z },
});

/** How strongly the street glows under fresh foam in the cab (1 is the flat game's). */
const CAB_FOAM_GLOW = 0.35;
/** Drops thrown off the Surge wave's lip in a second, over the second it stands high. */
const SURGE_SPRAY_PER_SEC = 140;

/** Shared empty lists (a frame with nothing to hand on allocates nothing). */
const NO_POPS: { cell: number; x: number; z: number }[] = [];
const NO_CRUMB_POPS: StageFrameResult['crumbPops'] = [];
const NO_RIPPLES: ReadonlyArray<{ x: number; y: number; z: number; t: number }> = [];
const NO_SPLATS: ReadonlyArray<{ x: number; y: number; z: number; amount: number }> = [];

/** The play mode a cartridge loads in (Pulp Rescue has its own). */
export function modeFor(cartridge: WorldCartridge): 'ARCADE' | 'PULP_RESCUE' {
  return cartridge.id === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE';
}

/**
 * F6: Returns a VR copy of `cartridge` with VR Pulp Rescue countdown (`TUNING.rescueDurationSec`)
 * and scaled par time (`parTimeSec * TUNING.vrParTimeScale`), leaving the shared cartridge in
 * `src/worlds/` untouched. Copies by property descriptors (never spread) so lazy/throwing getters
 * such as `hostId` in tests are preserved without being evaluated early.
 */
export function vrCartridge(cartridge: WorldCartridge): WorldCartridge {
  const copy = Object.defineProperties({}, Object.getOwnPropertyDescriptors(cartridge)) as WorldCartridge;
  const parDesc = Object.getOwnPropertyDescriptor(cartridge, 'parTimeSec');
  if (parDesc && 'value' in parDesc && typeof parDesc.value === 'number') {
    Object.defineProperty(copy, 'parTimeSec', {
      value: Math.round(parDesc.value * TUNING.vrParTimeScale.value * 100) / 100,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  Object.defineProperty(copy, 'rescueDurationSec', {
    value: TUNING.rescueDurationSec.value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
  return copy;
}

export class QuestStage {
  /** Parent of the mounted city; never moved, so the city's world matrix is identity. */
  readonly root = new THREE.Group();
  /**
   * HYDRA-1, the entities and the effects, for the presenter's whole life (one batch across city
   * changes, as SceneManager keeps one): add `entities.arcadeEntitiesGroup` and
   * `entities.sharedFxGroup` to the scene at identity.
   */
  readonly entities = new EntityBatchRenderer();
  /** The cab's low plaque mounds (one instanced draw, in the entities group; hidden at the table). */
  readonly mounds = new PlaqueMounds();
  /** The entity close-up pass for the cab (closeUp.ts): patched before anything is compiled. */
  readonly closeUp: CabCloseUp;
  /** The cab's brush this frame (brushPose.ts): bristles, head, boom and sweep all go by this one pose. */
  readonly brush = new BrushPose();
  private readonly brushDrive: BrushDrive = { x: 0, y: 0, z: 0, facing: 0, heading: 0, ahead: 0, side: 0, scrubbing: false, nowSec: 0, reducedMotion: false };
  private brushPosed = false;
  /** G3.3: the cab's ambient motes and fresh-clean bubbles (one draw; hidden at the table and under Reduce Motion). */
  readonly motes = new AmbientMotes();
  /** The Surge in the cab: a wave that rolls away from it (one draw while it lives; surgeWave.ts). */
  readonly surgeWave = new SurgeWave();
  private readonly surgeFrame: SurgeWaveFrame = { remaining: 0, reach: 0, x: 0, z: 0, metresPerUnit: 1, frameDt: 0, reducedMotion: false };
  private readonly moteFrame: MoteFrame = { nowSec: 0, eye: { x: 0, y: 0, z: 0 }, groundY: 0, metresPerUnit: 1, cab: false, reducedMotion: false };
  private mounted: MountedCity | null = null;
  /** Reused every frame (update() allocates nothing per frame): its result and the frames it hands on. */
  private readonly frameResult: StageFrameResult = { moundPops: [], crumbPops: [] };
  private readonly ground = (x: number, z: number): number => (this.mounted ? sampleTerrainHeight(this.mounted.cartridge, x, z) : 0);
  private readonly entityFrame: Parameters<EntityBatchRenderer['update']>[0] = { dt: 0, nowSec: 0, mode: 'ARCADE', session: null as unknown as WorldSession, scrubbingActive: false, companionSmoothness: 0, reducedMotion: false, companionVisible: false };
  private readonly enamelFrame: Parameters<EnamelBiophysicsMaterial['updateFrameUniforms']>[0] = { nowSec: 0, discloseOriginX: 0, discloseOriginZ: 0, discloseRadius: 0, discloseStrength: 0, rinseOriginX: 0, rinseOriginZ: 0, rinseRadius: 0, rinseStrength: 0, bufferedRinse: false };
  private readonly closeUpFrame: CloseUpFrame = { cab: false, metresPerUnit: 1, eye: { x: 0, y: 0, z: 0 }, session: null as unknown as WorldSession, cartridge: null as unknown as WorldCartridge, terrainY: this.ground, nowSec: 0, reducedMotion: false };
  private readonly moundFrame: MoundFrame = { grid: null as unknown as MoundGrid, eye: { x: 0, z: 0 }, metresPerUnit: 1, terrainY: this.ground, inCab: false };
  private readonly sealStartSec: number[] = [];
  private readonly sealAges: number[] = [-1, -1, -1, -1];
  private readonly sealRawAges: number[] = [-1, -1, -1, -1];
  private readonly boostedDialColors: THREE.Color[] = [];
  private readonly momentScratch: MomentLookState = { active: false, progress01: 0, intensity: 0, sweep01: 0, calm: false };
  private districtBounds: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];
  private readonly fallbackSeat = { x: 0, z: 0, heading: 0 };
  private readonly cueScratch = { start: 0, density: 0 };
  private readonly lampScratch: [number, number, number, number] = [0, 0, 0, 1];
  private foam: FoamSample[] = [];
  private foamCursor = 0;
  private foamEmitTimer = 0;
  /** The cab's clumps of foam: until the next, how many so far, and how fast HYDRA-1 pushes them. */
  private clumpTimer = 0;
  private clumps = 0;
  private readonly push = { x: 0, z: 0, vx: 0, vz: 0 };
  /** Water due off the Surge wave's lip (a part of a drop is kept for the next frame). */
  private sprayDue = 0;
  /** Seconds left of the Surge as it is drawn, and whether the run was still on in the last frame. */
  private rinseLeft = 0;
  private wasRunning = false;
  /** The enamel's street detail in the cab (a test toggle turns it off to compare pictures). */
  streetDetail = true;
  /** The gum walls patch in the cab (a test toggle turns it off to compare pictures). */
  gumDetail = true;
  /** Default stage look applied by mount() when no explicit look argument is passed. */
  stageLook: StageLook = 'classic';
  /** Reused set of cells popped as crumbs this frame so overlapping mound+crumb cells emit one payoff. */
  private readonly poppedCrumbCells = new Set<number>();
  /** The view drawn now: the cab (true) or the table. */
  private cabView = false;
  private lastSeatHeading = 0;
  private cullingOn = false;
  private readonly eyeVecScratch = new THREE.Vector3();
  private readonly cabCityReleases = new WeakMap<MountedCity, () => void>();
  /** The view's metres per unit as last drawn (the props' near fade reads it). */
  private lastMetresPerUnit = 1;
  private readonly propFrame: PropFrame = { nowSec: 0, eye: { x: 0, y: 0, z: 0 }, reducedMotion: false, grid: null as unknown as PropFrame['grid'], sealStartSec: [], metresPerUnit: 1 };
  private readonly entityModelFrame: {
    session: EntityModelFrame['session'];
    eye: { x: number; z: number };
    metresPerUnit: number;
    nowSec: number;
    dt: number;
    inCab: boolean;
    reducedMotion: boolean;
    terrainY: EntityModelFrame['terrainY'];
    entities: EntityModelFrame['entities'];
  } = {
    session: null as unknown as EntityModelFrame['session'],
    eye: { x: 0, z: 0 },
    metresPerUnit: 1,
    nowSec: 0,
    dt: 0,
    inCab: false,
    reducedMotion: false,
    terrainY: () => 0,
    entities: null as unknown as EntityModelFrame['entities'],
  };
  /**
   * A 1x1 depth texture standing in for the sun's shadow map, which Q1 does not draw. The shaders
   * skip the lookup while uSunShadow.x is 0, but WebGL still requires a depth texture with
   * comparison on the shadow sampler; three.js's own fallback is never uploaded, so it binds a plain
   * texture and every draw fails ("Mismatch between texture format and sampler type").
   */
  private readonly noShadow = (() => {
    const t = new THREE.DepthTexture(1, 1);
    t.compareFunction = THREE.LessEqualCompare;
    t.needsUpdate = true;
    return t;
  })();

  constructor() {
    this.root.name = 'quest-stage';
    const { arcadeEntitiesGroup, sharedFxGroup } = this.entities;
    arcadeEntitiesGroup.name = 'quest-entities';
    sharedFxGroup.name = 'quest-effects';
    // Drifting motes and sparks are light, not solid things: they cast no shadow.
    sharedFxGroup.userData[NO_SUN_SHADOW] = true;
    arcadeEntitiesGroup.visible = false;
    arcadeEntitiesGroup.add(this.mounds.mesh);
    // Never culled under the scaled rig (see build()): three.js's XR frustum mixes units.
    for (const g of [arcadeEntitiesGroup, sharedFxGroup]) {
      g.traverse((o) => {
        o.frustumCulled = false;
      });
    }
    // The mounds keep their own bounds true every frame they change (mounds.ts), so they may be culled.
    this.mounds.mesh.frustumCulled = true;
    this.closeUp = new CabCloseUp(this.entities);
    arcadeEntitiesGroup.add(...this.closeUp.meshes);
    arcadeEntitiesGroup.add(this.motes.points);
    arcadeEntitiesGroup.add(this.surgeWave.mesh);
  }

  get city(): MountedCity | null {
    return this.mounted;
  }

  /**
   * HYDRA-1's outside hull and its glass dome, which the cab replaces from the seat (docs/quest-cockpit.md
   * §1). The bristles and their sweep arc stay. EntityBatchRenderer keeps them in a private group: the
   * hull is the mesh whose geometry carries `aProbePart`, the dome the one built on a SphereGeometry
   * (tests/questStage.test.ts checks that both are found).
   */
  probeShell(): { hull: THREE.Mesh | null; dome: THREE.Mesh | null } {
    const group = (this.entities as unknown as { probeGroup?: THREE.Group }).probeGroup;
    let hull: THREE.Mesh | null = null;
    let dome: THREE.Mesh | null = null;
    for (const o of group?.children ?? []) {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || (mesh as unknown as THREE.InstancedMesh).isInstancedMesh) continue;
      if (mesh.geometry.getAttribute('aProbePart')) hull = mesh;
      else if (mesh.geometry.type === 'SphereGeometry') dome = mesh;
    }
    return { hull, dome };
  }

  /**
   * The view: in the cab the outside hull and dome are not drawn, the close-up looks and the solid
   * skyline are, and the city's static meshes are frustum-culled (`culling`, on by default there); at
   * the table none of that, and nothing is culled (see build()).
   */
  setCabView(cab: boolean, culling = cab): void {
    const { hull, dome } = this.probeShell();
    if (hull) hull.visible = !cab;
    if (dome) dome.visible = !cab;
    this.closeUp.setCab(cab);
    this.cabView = cab;
    const city = this.mounted;
    if (city) {
      const showCity = !city.museumMode;
      // The cab's solid skyline in place of the flat backdrop (whose update still drives the lights).
      city.skyline.group.visible = showCity && !cab;
      city.cabSkyline.group.visible = showCity && cab;
      city.haze.mesh.visible = showCity && cab && city.haze.strips.length > 0;
      city.skyGlow.mesh.visible = showCity && cab && city.skyGlow.mesh.geometry.hasAttribute('position');
      city.searchlights.mesh.visible = showCity && cab;
      city.props?.setCab(showCity && cab, this.lastMetresPerUnit);
      // At the table the near side of the arch would stand in front of the street.
      if (city.mouth) city.mouth.arch.mesh.visible = cab;
    }
    this.setCulling(cab && culling);
  }

  /** Whether the city's static meshes are frustum-culled now. */
  get culling(): boolean {
    return this.cullingOn;
  }

  /**
   * Frustum culling for the city's static meshes (board, gum, both skylines). In the cab the rig's scale
   * is one, so three.js's XR culling frustum is right and the street behind the head is skipped. The
   * entity batches stay unculled: their instances move every frame and their bounds are not refreshed
   * (EntityBatchRenderer.makeInst); the mounds, colony rings and dome shells keep their own bounds and
   * are culled in both views (hidden at the table anyway).
   */
  setCulling(on: boolean): void {
    this.cullingOn = on;
    this.mounted?.mouth?.arch.setCulling(on);
    this.mounted?.cabCity?.setCulling(on);
    this.mounted?.group.traverse((o) => {
      if (o === this.mounted?.cabCity?.mesh) return;
      o.frustumCulled = on;
    });
  }

  /**
   * Loads a cartridge at its starting state and shows it. The new city is built in full first; only
   * then is the last one disposed and replaced. If building throws, whatever was built is disposed,
   * the last city stays mounted and the error is passed on.
   */
  mount(
    cartridge: WorldCartridge,
    save: MouthLifeSaveV2,
    look: StageLook = this.stageLook,
    adjust?: (c: WorldCartridge) => WorldCartridge,
    noSupplyBeacons = false,
  ): MountedCity {
    const baseVr = vrCartridge(cartridge);
    const vr = adjust ? adjust(baseVr) : baseVr;
    const mountSave = noSupplyBeacons ? { ...save, pendingSupplyBeacons: 0 } : save;
    const owned: Array<{ dispose(): void }> = [];
    let city: MountedCity;
    try {
      city = this.build(vr, mountSave, owned, look);
    } catch (err) {
      for (const o of owned.reverse()) o.dispose();
      throw err;
    }
    this.unmount();
    this.root.add(city.group);
    this.root.updateMatrixWorld(true);
    this.sealStartSec.length = 0;
    this.districtBounds = vr.districts.map((d) => d.bounds);
    city.enamel.setRipples(NO_RIPPLES);
    city.enamel.setSplats(NO_SPLATS);
    city.enamel.setRinseWash(0, 0);
    this.motes.resetBubbles();
    this.foam = [];
    this.foamCursor = 0;
    this.mounted = city;
    this.closeUp.mount(vr, city.enamel.material.uniforms, city.session, this.ground, this.lastMetresPerUnit);
    // What lies or lands on the street goes by the street as it is drawn (its grooves, the gum's folds).
    this.closeUp.sparks.mount(city.drawnGround);
    this.surgeWave.mount(this.ground, playableBounds(vr));
    this.rinseLeft = 0;
    this.wasRunning = false;
    // The mounds shade with this enamel's own palette, light, depth cue and dye (and forget the last city's).
    this.mounds.mount(city.enamel.material.uniforms);
    this.entities.arcadeEntitiesGroup.visible = true;
    // A city whose landmark has a picture to decode gets its props once it is decoded (the prewarm waits
    // for it), so the landmark never draws unpainted first. Museum Arch hides all city street props.
    const assets = propAssetsNow();
    if (!city.museumMode && assets && !this.landmarkPicture(assets)) this.attachProps(assets);
    const kit = mouthKitNow();
    if (kit) this.attachMouth(kit);
    this.setCabView(this.cabView, this.cullingOn || !this.cabView);
    return city;
  }

  /**
   * How fast HYDRA-1 goes over the street, units a second. The game moves it in steps of its own, so one frame may
   * hold no step and the next one two: evened out over a few frames. A jump (a new city, a zip's end) is no speed.
   */
  private stepPush(at: { readonly x: number; readonly z: number }, dt: number): void {
    const p = this.push;
    const dx = at.x - p.x;
    const dz = at.z - p.z;
    p.x = at.x;
    p.z = at.z;
    if (dt <= 0) return;
    if (Math.hypot(dx, dz) > PROBE_MOVE_SPEED * 0.1) {
      p.vx = p.vz = 0;
      return;
    }
    const k = 1 - Math.exp(-dt / 0.08);
    p.vx += (dx / dt - p.vx) * k;
    p.vz += (dz / dt - p.vz) * k;
    const over = Math.hypot(p.vx, p.vz) / PROBE_MOVE_SPEED;
    if (over > 1) {
      p.vx /= over;
      p.vz /= over;
    }
  }

  /** The mounted city's prop placement (placed once per mounted city: the same city always gets the same props). */
  private placedFor: { city: MountedCity; placed: CityProps } | null = null;
  private placedProps(): CityProps | null {
    const city = this.mounted;
    if (!city) return null;
    if (this.placedFor?.city !== city) this.placedFor = { city, placed: placeProps(city.cartridge, city.startGround, city.skylineBox !== null) };
    return this.placedFor.placed;
  }

  /**
   * The mounted city's landmark whose picture should be decoded before its props are built (null with no
   * props yet to build, no landmark, no picture bytes, or no decoder on this platform).
   */
  landmarkPicture(assets: PropAssets): PropAssetName | null {
    if (!canDecodePropPictures || !this.mounted || this.mounted.museumMode || this.mounted.props) return null;
    const asset = this.placedProps()?.landmark?.asset;
    return asset && assets[asset].picture ? asset : null;
  }

  /**
   * G3.2: builds the mounted city's street props from the decoded prop files, if it has none yet (a city
   * mounted before they were decoded gets them now; a later city builds them in mount()). Placed on the
   * city's starting ground, so the same city always gets the same props. Returns them (or null with no city).
   */
  attachProps(assets: PropAssets, picture: ImageBitmap | null = null): StreetProps | null {
    const city = this.mounted;
    if (!city || city.museumMode || city.props) {
      picture?.close();
      return city?.props ?? null;
    }
    const placed = this.placedProps()!;
    const props = new StreetProps(
      city.cartridge,
      assets,
      placed,
      {
        matcap: propMatcapTexture(() => matcapPixels('gloss'), matcapTexture),
        depthCue: city.enamel.material.uniforms.uDepthCue as THREE.IUniform<THREE.Vector2>,
        tint: paintTint(city.cartridge.palette.skyHorizonHex),
      },
      picture,
    );
    city.group.add(props.group);
    // Culled like the rest of the city in the cab (every prop mesh keeps its bounds true).
    props.group.traverse((o) => {
      o.frustumCulled = this.cullingOn;
    });
    city.props = props;
    props.setCab(this.cabView, this.lastMetresPerUnit);
    return props;
  }

  /** G4: attaches the Meshy 3D germ/sugar/colony models onto the mounted city (one shared program). */
  attachEntityModels(set: VrEntityModelSet): QuestEntityModels | null {
    const city = this.mounted;
    if (!city || city.entityModels) return city?.entityModels ?? null;
    const sunHex = skyTimeFor(city.cartridge.hostId)?.sunHex ?? 0xfff1d6;
    const sugarHex = (city.cartridge.palette as { sucroseHex?: number }).sucroseHex ?? 0xd8b4fe;
    const em = new QuestEntityModels(set, sunHex, sugarHex);
    this.entities.arcadeEntitiesGroup.add(em.group);
    city.entityModels = em;
    const spring = vrSpringNow();
    if (spring) {
      city.springs = new QuestSprings(spring, city.cartridge, sunHex, city.drawnGround);
      this.entities.arcadeEntitiesGroup.add(city.springs.group);
    }
    return em;
  }

  /** G4: triggers the 0.9 s helper wake stretch and bubble ring on `site:restored`. */
  onSiteRestored(siteIdx: number, x: number, z: number, nowSec: number, reducedMotion: boolean): void {
    const city = this.mounted;
    if (!city?.entityModels) return;
    city.entityModels.onSiteRestored(siteIdx, x, this.ground(x, z), z, nowSec, this.entities, reducedMotion);
  }

  /**
   * The mounted city's 3D teeth and gums: the arch round the board, and real crowns in place of the drawn
   * contact blocks. Once per city; Museum Arch has its own teeth.
   */
  attachMouth(kit: MouthKit): void {
    const city = this.mounted;
    if (!city || city.museumMode || city.mouth) return;
    const arch = buildMouthArch(city.cartridge, kit);
    arch.mesh.userData[NO_SUN_SHADOW] = true;
    const walls = buildWallTeeth(city.cartridge, kit);
    // The drawn blocks keep their geometry (the board disposes it); only what is shown changes.
    if (walls && city.ridges) city.ridges.geometry = walls;
    city.group.add(arch.mesh);
    city.mouth = { arch, walls };
    this.setCabView(this.cabView, this.cullingOn || !this.cabView);
  }

  /**
   * G1: attaches the real 3D street buildings from a shared `SharedRideKit`, detaches the drawn
   * skyline blocks so their shader is not compiled alongside `quest-cab-city`, and rebuilds the
   * foot haze, roof beacons, sky glow, and searchlights behind the new buildings.
   */
  attachCity(kit: SharedRideKit, release: () => void): CabCity | null {
    const city = this.mounted;
    if (!city || city.museumMode || city.cabCity) {
      release();
      return city?.cabCity ?? null;
    }
    let cabCity: CabCity;
    try {
      cabCity = buildCabCity(city.cartridge, kit, city.cabSkyline);
    } catch (err) {
      release();
      city.cabCitySettled = true;
      throw err;
    }

    let newGlow: SkyGlow | null = null;
    let newHaze: HorizonHaze | null = null;
    let newBeams: Searchlights | null = null;
    let newBeacons: readonly BeaconAnchor[];
    try {
      const beamShift = Math.min(0, cabCity.rearZ - TUNING.cityBeamsBehindM.value - Math.max(BEAMS[0].z, BEAMS[1].z));
      const glowShift = Math.min(0, cabCity.rearZ - TUNING.citySkyGlowBehindM.value - CAB_SKYLINE_PLACE.skyZ);

      newGlow = buildSkyGlow(city.cabSkyline, glowShift);
      newGlow.mesh.userData[NO_SUN_SHADOW] = true;
      newGlow.mesh.frustumCulled = false;

      newHaze = buildHorizonHaze(cabCity, city.cartridge.palette.skyHorizonHex, skyTimeFor(city.cartridge.hostId), CITY_SKY_LIGHT[city.cartridge.hostId]);
      newHaze.mesh.userData[NO_SUN_SHADOW] = true;
      newHaze.mesh.renderOrder = -0.5;
      newHaze.mesh.frustumCulled = false;

      newBeacons = beaconAnchors(cabCity, city.cartridge);

      newBeams = buildSearchlights(city.cartridge.worldWidth, beamShift);
      newBeams.mesh.userData[NO_SUN_SHADOW] = true;
      newBeams.mesh.frustumCulled = false;
    } catch (err) {
      newGlow?.dispose();
      newHaze?.dispose();
      newBeams?.dispose();
      city.cabSkyline.setDrawn(true);
      city.cabCity = null;
      cabCity.dispose();
      release();
      city.cabCitySettled = true;
      throw err;
    }

    const oldGlow = city.skyGlow;
    const oldHaze = city.haze;
    const oldBeams = city.searchlights;

    city.cabCity = cabCity;
    city.cabCitySettled = true;
    this.cabCityReleases.set(city, release);
    cabCity.mesh.userData[NO_SUN_SHADOW] = true;
    cabCity.mesh.frustumCulled = false;
    city.cabSkyline.setDrawn(false);
    city.cabSkyline.group.add(cabCity.mesh);

    city.group.add(newGlow.mesh);
    city.skyGlow = newGlow;
    oldGlow.dispose();

    city.group.add(newHaze.mesh);
    city.haze = newHaze;
    oldHaze.dispose();

    city.beacons = newBeacons;

    city.group.add(newBeams.mesh);
    city.searchlights = newBeams;
    oldBeams.dispose();

    this.setCabView(this.cabView, this.cullingOn || !this.cabView);
    return cabCity;
  }

  /** Builds a city without showing it; everything disposable is pushed to `owned` as it is made. */
  private build(
    cartridge: WorldCartridge,
    save: MouthLifeSaveV2,
    owned: Array<{ dispose(): void }>,
    look: StageLook,
  ): MountedCity {
    const bus = new EventBus();
    const mode = modeFor(cartridge);
    const museumMode = look === 'museum' && supportsMuseumArch(cartridge.id);
    const session = new WorldSession(bus);
    // The player's own save: equipped upgrades, Overdrive runs and supply beacons count, as on the web.
    session.loadCartridge(cartridge, save, mode);
    owned.push({ dispose: () => session.setRunning(false) });

    const enamel = new EnamelBiophysicsMaterial();
    owned.push(enamel);
    session.grid.syncRgbaBuffer(session.chemistry, cartridge.bChannelMode);
    enamel.bindGridBuffer(
      session.grid.rgbaBuffer,
      session.grid.gridW,
      session.grid.gridH,
      cartridge.worldWidth,
      cartridge.worldDepth,
      cartridge.palette,
      cartridge.bChannelMode,
    );
    enamel.setCompanionOverride({ active: false });
    enamel.setHighlightedTooth(null);
    // The cab's street detail, patched into this enamel's own shader source before its first compile.
    const street = applyStreetPatch(enamel.material);
    street.uQuestSkyTop.value.setHex(cartridge.palette.skyTopHex);
    street.uQuestSkyLow.value.setHex(cartridge.palette.skyHorizonHex);
    setStreetMuseumArch(enamel.material, street, museumMode, playableBounds(cartridge));

    let stage: { group: THREE.Group; dispose: () => void; gingivaMaterials: THREE.ShaderMaterial[] };
    let boardBox: Box3Like;
    let stageBox: Box3Like;
    let panelBox: Box3Like | null = null;
    if (museumMode) {
      const museumStage = buildMuseumArchStageGroup(cartridge, enamel.material);
      stage = museumStage;
      boardBox = plainBox(museumStage.boardBox);
      stageBox = plainBox(museumStage.stageBox);
      panelBox = plainBox(museumStage.panelBox);
    } else {
      stage = buildCartridgeStageGroup(cartridge, enamel.material);
      const gumBed = stage.group.children.find((o) => (o as THREE.Mesh).material === stage.gingivaMaterials[0]) as THREE.Mesh;
      openGumRidges(gumBed.geometry, cartridge, (x, z) => sampleTerrainHeight(cartridge, x, z));
      boardBox = plainBox(new THREE.Box3().setFromObject(stage.group));
      stageBox = boardBox;
    }
    owned.push(stage);
    // The contact walls: the board's second enamel mesh (CartridgeMeshBuilder), absent with no walls.
    const ridges = museumMode ? null : ((stage.group.children.filter((o) => (o as THREE.Mesh).material === enamel.material)[1] as THREE.Mesh | undefined) ?? null);
    stage.group.name = `quest-city-${cartridge.id}`;
    const skyline = new CitySkylineBackdrop(cartridge);
    owned.push(skyline);
    // As SceneManager: the skyline is a far-off painted backdrop and must not cast sun shadows (none
    // are drawn yet; this keeps the flag right for when they are).
    skyline.group.userData[NO_SUN_SHADOW] = true;
    const skyBox = new THREE.Box3().setFromObject(skyline.group);
    if (museumMode) skyline.group.visible = false;
    stage.group.add(skyline.group);
    const cabSkyline = new CabSkyline(cartridge, skyline);
    owned.push(cabSkyline);
    cabSkyline.group.userData[NO_SUN_SHADOW] = true;
    cabSkyline.group.visible = false;
    stage.group.add(cabSkyline.group);
    // Beside the skyline's group, not in it: the skyline's own checks see the blocks alone.
    const skyGlow = buildSkyGlow(cabSkyline);
    owned.push(skyGlow);
    skyGlow.mesh.userData[NO_SUN_SHADOW] = true;
    if (museumMode) skyGlow.mesh.visible = false;
    stage.group.add(skyGlow.mesh);
    const haze = buildHorizonHaze(cabSkyline, cartridge.palette.skyHorizonHex, skyTimeFor(cartridge.hostId), CITY_SKY_LIGHT[cartridge.hostId]);
    owned.push(haze);
    haze.mesh.userData[NO_SUN_SHADOW] = true;
    // The far haze before the beams and the cab's halos (all blended, none writing depth).
    haze.mesh.renderOrder = -0.5;
    if (museumMode) haze.mesh.visible = false;
    stage.group.add(haze.mesh);
    const beacons = museumMode ? [] : beaconAnchors(cabSkyline, cartridge);
    const searchlights = buildSearchlights(cartridge.worldWidth);
    owned.push(searchlights);
    searchlights.mesh.userData[NO_SUN_SHADOW] = true;
    if (museumMode) searchlights.mesh.visible = false;
    stage.group.add(searchlights.mesh);
    // three.js builds an XR frame's culling frustum from both eyes' positions in world units but
    // their near planes in metres, which goes wrong under the rig's 30-60x scale and culls the whole
    // board. The city is a handful of draws that are always in view, so it is never culled.
    stage.group.traverse((o) => {
      o.frustumCulled = false;
    });

    // The cab's gum walls (G2.4), patched into the gum bed's own gingiva shader before its first compile.
    // The board has exactly one gingiva material (CartridgeMeshBuilder); a second would draw unpatched
    // far gum the smoke's gum mask could miss, so building stops instead.
    if (stage.gingivaMaterials.length !== 1) throw new Error(`QuestStage: the gum walls patch expects one gingiva material, the board has ${stage.gingivaMaterials.length}`);
    const gumMaterial = stage.gingivaMaterials[0];
    const gum = applyGumPatch(gumMaterial);
    setGumMuseum(gumMaterial, museumMode);

    const materials = [enamel.material, ...stage.gingivaMaterials];
    for (const m of materials) {
      // The dive look: the far-side key light and fill, and film-style tone, without its shadow map.
      m.uniforms.uDiveLook.value = 1;
      m.uniforms.uSunShadowMap.value = this.noShadow;
      (m.uniforms.uSunShadow.value as THREE.Vector4).set(0, 0, 0, 0);
      m.uniforms.uDetail.value = TABLE_DETAIL;
    }

    const startGround = groundFromGrid((x, z) => sampleTerrainHeight(cartridge, x, z), session.grid, CELL_SIZE);
    const drawnGround = drawnStreet(stage.group) ?? ((x: number, z: number) => sampleTerrainHeight(cartridge, x, z));
    const root = this.root;
    const unwire = wireBursts(bus, this.entities, session, {
      inCab: () => this.cabView,
      heading: () => this.lastSeatHeading,
      surgeWave: () => this.surgeWave.ready,
      germBody: (pos) => this.mounted?.entityModels?.popGerm(pos.x, pos.z) ?? false,
    });
    owned.push({ dispose: unwire });
    // In the cab the Surge is the wave (surgeWave.ts), poured at the heading of that moment. Without its
    // picture, and at the table, the enamel draws its own Surge: in the cab two side pools that stay on the
    // road even as the pilot turns or steers, at the table one from the original centre.
    const rinseCab = enamel.material.uniforms.uRinseCab.value as THREE.Vector3;
    const releaseRinse = bus.on('rinse:surged', () => {
      rinseCab.set(0, 0, 0);
      this.surgeWave.stop();
      if (!this.cabView) return;
      if (this.surgeWave.ready) this.surgeWave.pour(this.lastSeatHeading);
      else rinseCab.set(Math.cos(this.lastSeatHeading), Math.sin(this.lastSeatHeading), this.lastMetresPerUnit);
    });
    owned.push({ dispose: releaseRinse });
    const city: MountedCity = {
      cartridge,
      bus,
      session,
      mode,
      museumMode,
      enamel,
      group: stage.group,
      skyline,
      cabSkyline,
      skyGlow,
      haze,
      beacons,
      searchlights,
      materials,
      street,
      gum,
      boardBox,
      stageBox,
      skylineBox: museumMode ? panelBox : skyBox.isEmpty() ? null : plainBox(skyBox),
      startGround,
      drawnGround,
      props: null,
      ridges,
      mouth: null,
      entityModels: null,
      springs: null,
      cabCity: null,
      cabCitySettled: museumMode,
      dispose: () => {
        if (city.entityModels) {
          city.entityModels.dispose();
          city.entityModels = null;
          const fx = this.entities as unknown as { mutansInst: THREE.InstancedMesh; mutansAuraInst: THREE.InstancedMesh; sucroseInst: THREE.InstancedMesh; siteInst: THREE.InstancedMesh };
          fx.mutansInst.visible = true;
          fx.mutansAuraInst.visible = true;
          fx.sucroseInst.visible = true;
          fx.siteInst.visible = true;
        }
        city.springs?.dispose(this.entities);
        city.springs = null;
        city.mouth?.arch.dispose();
        city.mouth?.walls?.dispose();
        city.mouth = null;
        city.props?.dispose();
        city.props = null;
        city.cabCity?.dispose();
        city.cabCity = null;
        const rel = this.cabCityReleases.get(city);
        if (rel) {
          this.cabCityReleases.delete(city);
          rel();
        }
        unwire();
        session.setRunning(false);
        bus.clearAll();
        root.remove(stage.group);
        city.skyGlow.dispose();
        city.haze.dispose();
        city.searchlights.dispose();
        cabSkyline.dispose();
        skyline.dispose();
        stage.dispose();
        enamel.dispose();
      },
    };
    return city;
  }

  unmount(): void {
    this.mounted?.dispose();
    this.mounted = null;
    this.placedFor = null;
    this.entities.arcadeEntitiesGroup.visible = false;
    // The reused frame objects drop the old city's session, cartridge and grid, so they can be freed.
    this.entityFrame.session = null as unknown as WorldSession;
    this.closeUpFrame.session = null as unknown as WorldSession;
    this.closeUpFrame.cartridge = null as unknown as WorldCartridge;
    this.moundFrame.grid = null as unknown as MoundGrid;
    this.propFrame.grid = null as unknown as MoundGrid;
    this.entityModelFrame.session = null as unknown as WorldSession;
  }

  /**
   * Disposes the mounted city and everything the presenter owns: the stand-in shadow texture and the
   * entity batch (whose own dispose() releases its private resources, so the shared geometries and
   * materials are released here too).
   */
  dispose(): void {
    this.unmount();
    this.noShadow.dispose();
    this.closeUp.dispose();
    this.motes.dispose();
    this.surgeWave.dispose();
    // The mounds' geometry, material and instance buffers (it leaves the entities group as it goes).
    this.mounds.dispose();
    this.entities.dispose();
    const seen = new Set<{ dispose(): void }>();
    for (const g of [this.entities.arcadeEntitiesGroup, this.entities.sharedFxGroup]) {
      g.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) seen.add(mesh.geometry);
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const m of mats) seen.add(m);
        if ((o as THREE.InstancedMesh).isInstancedMesh) seen.add(o as THREE.InstancedMesh);
      });
      g.removeFromParent();
    }
    for (const r of seen) r.dispose();
  }

  /**
   * Stands the cab's brush on the street for the frame about to be drawn. main.ts asks as it seats the cab, so
   * the head and the boom take the very pose update() gives the bristles. `sway` is the brushing hand's move
   * (cab frame, metres). It eases by the picture's own clock, so a held picture has it in place at once.
   * Null without a city.
   */
  poseBrush(heading: number, sway: Readonly<Vec3> | null, metresPerUnit: number, reducedMotion: boolean, nowSec: number): BrushPose | null {
    const city = this.mounted;
    if (!city) return null;
    const s = city.session;
    const d = this.brushDrive;
    d.x = s.probePos.x;
    d.y = s.probeY;
    d.z = s.probePos.z;
    d.facing = s.probeFacingRad;
    d.heading = heading;
    handOnStreet(sway, metresPerUnit, d);
    // As the last frame had it: the press eases over 70 ms, so one frame later is not seen.
    d.scrubbing = this.entityFrame.scrubbingActive;
    const dt = Math.min(0.1, nowSec - d.nowSec);
    d.nowSec = nowSec;
    d.reducedMotion = reducedMotion;
    this.brushPosed = true;
    return this.brush.step(d, city.drawnGround, dt);
  }

  /**
   * Per-frame glue: grid upload, waves, foam, frame uniforms, seals, skyline, entities, lighting. Call
   * between the session's beginRenderInterpolation and endRenderInterpolation, so HYDRA-1, its lamp
   * and its foam are drawn where it is between the last two steps.
   */
  update(frame: StageFrame): StageFrameResult {
    const result = this.frameResult;
    result.moundPops = NO_POPS;
    result.crumbPops = NO_CRUMB_POPS;
    const city = this.mounted;
    if (!city) return result;
    const { session, enamel, cartridge } = city;
    const { nowSec, frameDt } = frame;
    if (!city.museumMode) {
      city.skyline.update(frameDt, nowSec, session, frame.reducedMotion);
      city.cabSkyline.update(nowSec, frame.reducedMotion);
      // The glow and the haze after the skyline's dials have moved this frame (the haze laid out for this eye).
      if (this.cabView) city.skyGlow.update();
      if (this.cabView) city.haze.update(frame.eye);
      if (this.cabView) city.searchlights.update(nowSec, frame.reducedMotion);
      if (this.cabView && city.cabCity) city.cabCity.update(this.eyeVecScratch.set(frame.eye.x, frame.eye.y, frame.eye.z), nowSec, frame.reducedMotion);
    }
    if (session.grid.syncRgbaBuffer(session.chemistry, cartridge.bChannelMode)) enamel.markTextureNeedsUpdate();

    // SceneManager.renderFrame 765-783: the waves' progress and strength from the session.
    const discProg = session.discloseActiveRemaining > 0 ? 1 - session.discloseActiveRemaining / DISCLOSE_DURATION_SEC : 0;
    // G5: Dye Scan tint fades smoothly out over time instead of snapping off.
    const discStrength =
      session.discloseActiveRemaining > 0
        ? Math.min(1, session.discloseActiveRemaining * 1.4) * (1 - discProg * 0.55)
        : 0;
    // The game's clock stops for good the moment the run is won: a Surge still rolling then runs out on the
    // picture's own clock (else it would stand still, or never show, until the ending).
    const running = session.isRunning();
    this.rinseLeft = running || this.wasRunning ? Math.max(0, session.rinseWaveRemaining) : Math.max(0, this.rinseLeft - frameDt);
    this.wasRunning = running;
    const rinseStrength = this.rinseLeft;
    const rinseProg = rinseStrength > 0 ? 1 - rinseStrength / RINSE_WAVE_DURATION_SEC : 0;

    // 785-797: a bubbling foam trail just ahead of the sonic head while scrubbing.
    const scrubbing = frame.scrubbing === true;
    this.foamEmitTimer -= frameDt;
    if (scrubbing && this.foamEmitTimer <= 0) {
      this.foamEmitTimer = 0.09;
      const f = this.foam[this.foamCursor] ?? (this.foam[this.foamCursor] = { x: 0, z: 0, t: 0, s: 0 });
      f.x = session.probePos.x + Math.cos(session.probeFacingRad) * 0.9;
      f.z = session.probePos.z + Math.sin(session.probeFacingRad) * 0.9;
      f.t = nowSec;
      // In the cab the foam is really there (the clumps below), so its painted glow only wets the street.
      f.s = frame.view === 'cab' ? CAB_FOAM_GLOW : 1;
      this.foamCursor = (this.foamCursor + 1) % 12;
    }
    this.clumpTimer -= frameDt;
    this.stepPush(session.probePos, frameDt);
    if (scrubbing && frame.view === 'cab' && this.clumpTimer <= 0 && frameDt > 0) {
      this.clumpTimer = FOAM_CLUMP.everySec;
      foamClumpBurst(this.entities, session.probePos, session.probeFacingRad, this.push.vx, this.push.vz, this.clumps++);
    }
    enamel.setFoamSamples(this.foam);
    const ef = this.enamelFrame;
    ef.nowSec = nowSec;
    ef.discloseOriginX = session.discloseOrigin.x;
    ef.discloseOriginZ = session.discloseOrigin.z;
    ef.discloseRadius = discProg * DISCLOSE_WAVE_RADIUS;
    ef.discloseStrength = discStrength;
    // In the cab the wave takes the place of the enamel's own Surge.
    if (frame.view !== 'cab') this.surgeWave.stop();
    const wave = this.surgeWave.active;
    ef.rinseOriginX = session.rinseWaveOrigin.x;
    ef.rinseOriginZ = session.rinseWaveOrigin.z;
    // Under Reduce Motion the painted ring that stands in for a wave without its picture holds where the still wave
    // would stand, and only its strength (the seconds left) fades.
    const stillRing = frame.reducedMotion && frame.view === 'cab' && !wave;
    ef.rinseRadius = stillRing ? SURGE_WAVE.still.radius / frame.metresPerUnit : rinseProg * session.rinseWaveRadius;
    ef.rinseStrength = wave ? 0 : rinseStrength;
    ef.bufferedRinse = session.hasBicarbRinseUpgrade;
    enamel.updateFrameUniforms(ef);
    if (wave) {
      const sf = this.surgeFrame;
      sf.remaining = rinseStrength;
      sf.reach = session.rinseWaveRadius;
      sf.x = session.probePos.x;
      sf.z = session.probePos.z;
      sf.metresPerUnit = frame.metresPerUnit;
      sf.frameDt = frameDt;
      sf.reducedMotion = frame.reducedMotion;
      this.surgeWave.update(sf);
      if (!frame.reducedMotion) {
        // Only as the wave rolls: none pours out of one that waits in a pause.
        this.sprayDue += this.surgeWave.rolledSec * SURGE_SPRAY_PER_SEC;
        surgeSpray(this.entities, this.surgeWave, Math.floor(this.sprayDue), session.rinseWaveRadius / RINSE_WAVE_DURATION_SEC);
        this.sprayDue %= 1;
      }
    }
    city.street.uQuestSurge.value.set(session.probePos.x, session.probePos.z, this.surgeWave.radius / frame.metresPerUnit, this.surgeWave.wet);
    this.syncDistrictSeals(nowSec, frame.reducedMotion);

    // 865-877: HYDRA-1 and the entities, and their soft contact shadows on the enamel.
    // Under Reduce Motion, stop travel immediately on any already-live burst particles (e.g. a real seal burst
    // emitted just before Reduce Motion was enabled) so nothing keeps flying after the toggle.
    if (frame.reducedMotion) {
      const slots = (this.entities as unknown as { particles: { active: boolean; ambient: boolean; still: boolean; vx: number; vy: number; vz: number }[] }).particles;
      for (let i = 0; i < slots.length; i++) {
        const p = slots[i];
        if (p.active && !p.ambient && !p.still) {
          p.vx = 0;
          p.vy = 0;
          p.vz = 0;
          p.still = true;
        }
      }
    }
    const xf = this.entityFrame;
    xf.dt = frameDt;
    xf.nowSec = nowSec;
    xf.mode = city.mode;
    xf.session = session;
    xf.scrubbingActive = scrubbing;
    xf.reducedMotion = frame.reducedMotion;
    city.entityModels?.pops.step(frameDt, frame.reducedMotion, this.entities, this.ground);
    this.entities.update(xf);
    const ground = this.ground;
    if (city.entityModels) {
      const em = this.entityModelFrame;
      em.session = session;
      em.eye.x = frame.eye.x;
      em.eye.z = frame.eye.z;
      em.metresPerUnit = frame.metresPerUnit;
      em.nowSec = nowSec;
      em.dt = frameDt;
      em.inCab = frame.view === 'cab';
      em.reducedMotion = frame.reducedMotion;
      em.terrainY = ground;
      em.entities = this.entities;
      city.entityModels.update(em);
      city.springs?.update(em);
    }
    // The cab's close-up looks, over the batch's own update (rings, domes, the near fade's scale).
    const cf = this.closeUpFrame;
    cf.cab = frame.view === 'cab';
    cf.metresPerUnit = frame.metresPerUnit;
    cf.eye = frame.eye;
    cf.session = session;
    cf.cartridge = cartridge;
    cf.nowSec = nowSec;
    cf.reducedMotion = frame.reducedMotion;
    cf.scrubbing = scrubbing;
    cf.bite = frame.bite ?? 0;
    cf.gateBeacon = frame.gateBeacon ?? null;
    if (cf.cab && !this.brushPosed) this.poseBrush(frame.seat?.heading ?? session.probeFacingRad, null, frame.metresPerUnit, frame.reducedMotion, nowSec);
    this.brushPosed = false;
    cf.brush = cf.cab ? this.brush : null;
    cf.street = city.drawnGround;
    this.closeUp.update(cf);
    const shadows = this.closeUp.contactShadows(this.entities.contactShadows, this.entities.contactShadowCount);
    enamel.setContactShadows(shadows.list, shadows.count);
    this.closeUp.fadeContactShadows(enamel.material.uniforms.uContactShadows.value as THREE.Vector4[]);

    // G3.2: the street props; a crumb scrubbed clean pops like a mound, with sugar-gold glints.
    const cab = frame.view === 'cab';
    // The table keeps its look: medium detail and no street patch (its near distance is metres, and
    // the giant's eye is a metre away, so it would be skipped anyway; the switch makes it certain).
    const detail = cab ? (frame.cabDetail ?? TABLE_DETAIL) : TABLE_DETAIL;
    city.street.uQuestStreet.value = cab && this.streetDetail ? 1 : 0;
    setStreetScale(city.street, frame.metresPerUnit);
    setStreetGive(city.street, frame.bite ?? 0, frame.reducedMotion);
    if (frame.seat) {
      this.lastSeatHeading = frame.seat.heading;
      setStreetLamp(city.street, frame.seat);
    } else {
      this.fallbackSeat.x = frame.eye.x;
      this.fallbackSeat.z = frame.eye.z;
      this.fallbackSeat.heading = session.probeFacingRad;
      setStreetLamp(city.street, this.fallbackSeat);
    }
    // Update motes BEFORE crumbs/mounds pop so `motes.points.visible` is ready for the first bubblesAt() of a cab frame.
    const mo = this.moteFrame;
    mo.nowSec = nowSec;
    mo.eye = frame.eye;
    mo.groundY = ground(frame.eye.x, frame.eye.z);
    mo.metresPerUnit = frame.metresPerUnit;
    mo.cab = cab;
    mo.reducedMotion = frame.reducedMotion;
    this.motes.update(mo, city.street.uQuestLamp.value);

    // Run crumbs before emitting mound payoffs so any cell that holds both a mound and a crumb emits
    // exactly one burst, one glint group and one bubble group (preserving the sugar-gold crumb payoff).
    this.lastMetresPerUnit = frame.metresPerUnit;
    result.crumbPops = NO_CRUMB_POPS;
    this.poppedCrumbCells.clear();
    if (city.props) {
      city.props.setCab(cab, frame.metresPerUnit);
      if (this.surgeWave.leavesStars()) this.surgeWave.standStars(city.props, session.probePos, this.lastSeatHeading, frame.eye.y, nowSec, frame.metresPerUnit);
      const pf = this.propFrame;
      pf.nowSec = nowSec;
      pf.eye = frame.eye;
      pf.reducedMotion = frame.reducedMotion;
      pf.grid = session.grid;
      pf.sealStartSec = this.sealStartSec;
      pf.metresPerUnit = frame.metresPerUnit;
      result.crumbPops = city.props.update(pf);
      for (const p of result.crumbPops) {
        this.poppedCrumbCells.add(p.cell);
        moundPopBurst(this.entities, p.x, p.y, p.z, GLINT_COLORS.crumb, CAB_SPARK.sugar);
        city.props.glintsAt(p.id, p.x, p.y, p.z, GLINT_COLORS.crumb, nowSec);
        this.motes.bubblesAt(p.x, p.y, p.z, nowSec, frame.metresPerUnit);
      }
    }
    // The cab's plaque mounds near the eye; one shown mound scrubbed clean pops once, at its cell.
    const mf = this.moundFrame;
    mf.grid = session.grid;
    mf.eye = frame.eye;
    mf.look = frame.look;
    mf.metresPerUnit = frame.metresPerUnit;
    mf.terrainY = city.drawnGround;
    mf.inCab = cab;
    mf.bite = frame.bite ?? 0;
    mf.seat = frame.seat ?? this.fallbackSeat;
    result.moundPops = this.mounds.update(mf);
    for (const p of result.moundPops) {
      if (this.poppedCrumbCells.has(p.cell)) continue;
      moundPopBurst(this.entities, p.x, ground(p.x, p.z), p.z, cartridge.palette.matureBiofilmHex);
      // G3.4: mint-white glints on the popped cell (static under Reduce Motion), and G3.3's fresh-clean bubbles.
      city.props?.glintsAt(`mound-${p.cell}`, p.x, ground(p.x, p.z), p.z, GLINT_COLORS.mound, nowSec);
      this.motes.bubblesAt(p.x, ground(p.x, p.z), p.z, nowSec, frame.metresPerUnit);
    }
    // The gum walls share the cab switch: the table always takes the shared shader's own path.
    city.gum.uQuestGum.value = cab && this.gumDetail ? 1 : 0;
    setGumScale(city.gum, frame.metresPerUnit);
    city.mouth?.arch.setScale(frame.metresPerUnit);
    if (cab) city.mouth?.arch.update(frame.eye, nowSec);
    let cue: { start: number; density: number };
    if (city.museumMode) {
      if (cab) {
        this.cueScratch.start = 40 / frame.metresPerUnit;
        this.cueScratch.density = frame.metresPerUnit / 260;
        cue = this.cueScratch;
      } else {
        cue = depthCueFor(frame.eye, city.stageBox, frame.metresPerUnit, this.cueScratch);
      }
    } else if (cab) {
      cue = cockpitDepthCue(frame.metresPerUnit, this.cueScratch, city.cartridge.hostId);
    } else {
      cue = depthCueFor(frame.eye, city.boardBox, frame.metresPerUnit, this.cueScratch);
    }
    const lamp = headlampFor(session.probePos, session.probeY, session.probeFacingRad, this.lampScratch);
    const motionTime = frame.reducedMotion ? 0 : nowSec;
    for (let i = 0; i < city.materials.length; i++) {
      const u = city.materials[i].uniforms;
      u.uMotionTime.value = motionTime;
      u.uDetail.value = detail;
      (u.uDepthCue.value as THREE.Vector2).set(cue.start, cue.density);
      (u.uHeadlamp.value as THREE.Vector4).set(lamp[0], lamp[1], lamp[2], lamp[3]);
    }
    return result;
  }

  /** The on-surface seal sweep and the steady gold edge afterwards (SceneManager.syncDistrictSeals). */
  private syncDistrictSeals(nowSec: number, reducedMotion: boolean): void {
    const city = this.mounted;
    if (!city) return;
    const districts = city.cartridge.districts;
    const ages = this.sealAges;
    const rawAges = this.sealRawAges;
    for (let i = 0; i < 4; i++) {
      if (districts[i] && city.session.sealedDistricts[i]) {
        if (this.sealStartSec[i] === undefined) this.sealStartSec[i] = nowSec;
        const rawAge = Math.max(0, nowSec - this.sealStartSec[i]);
        rawAges[i] = rawAge;
        // Under Reduce Motion the wave is over from the start: the crowns are gold at once, and only fade.
        ages[i] = reducedMotion ? Math.max(QUEST_SEAL_GOLD.whole, rawAge) : rawAge;
      } else {
        delete this.sealStartSec[i];
        rawAges[i] = -1;
        ages[i] = -1;
      }
    }
    city.enamel.setDistrictSeals(this.districtBounds, ages);
    // G5: Zone sealed — run light block-by-block left-to-right across G1's buildings over 2.0 s via uDial.
    // cabCity.dials aliases skyline.lights colors (updated every frame by skyline.update) and unused slots alias dark;
    // only multiply lit entries while look.active is true, and never overwrite inactive slots.
    if (city.cabCity && !reducedMotion) {
      const dials = city.cabCity.dials;
      const steps = 4;
      const seen = this.boostedDialColors;
      seen.length = 0;
      for (let i = 0; i < 4; i++) {
        const rawAge = rawAges[i];
        if (rawAge < 0 || rawAge >= MOMENT_DURATION_SEC.zoneSeal) continue;
        for (let st = 0; st < steps; st++) {
          const d = dials[i * steps + st];
          if (!d || d.r + d.g + d.b <= 0 || seen.includes(d)) continue;
          seen.push(d);
          const boost = zoneSealDialBoost(rawAge, st, steps, false, this.momentScratch);
          if (boost !== 1) d.multiplyScalar(boost);
        }
      }
    }
  }
}
