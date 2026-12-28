import * as THREE from 'three';
import { FINALE_HOST_IDS } from '../../../config/cityFinale';
import type { CityArt, SkylineMotion, SkylinePiece } from '../../../config/citySkylineGeometry';
import { tallness } from '../../../config/finaleFraming';
import { FINALE_TOURS, TOUR, tourPlan, tourStopTurn, type TourPlan } from '../../../config/finaleTour';
import { MOUNTAIN_3D, skylineAngle, skylineWorld, stageWorld } from '../../../config/finale3d';
import type { QualityTier } from '../../types';
import { cityKitNow, holdCityKit, type CityKit } from './cityKits';
import { CITY_LOOK_SAMPLE, CITY_LOOK_SHINE, cityLookGloss } from './cityLook';
import {
  finaleGoneTime,
  finaleReflectionGoneTime,
  finaleStand,
  FINALE_ROADSIDE_SCALE,
  FINALE_STAND,
  finaleRoadsideSpots,
  isPieceInside,
  isPieceReplacedInFinale,
  skylineModelPlan,
  type FinaleStand,
  type SkylineModelPlacement,
  type SkylineModelPlan,
} from './citySkylineModels';
import { finaleBaseAlpha } from './finaleDrift';
import { EARTH_AIR_FRAG, EARTH_FRAG, EARTH_VERT, FINALE_EARTH, finaleEarthGeometry } from './finaleEarth';
import type { ModelMesh } from './modelFile';
import { mergeModels, modelTransform, type ModelInstance } from './modelPlacing';

/**
 * A city's ending with its 3D models standing along the relief's curve in place of the pushed-out drawing's
 * buildings. Twin of the app's `FinaleCityModels.swift` (docs/apple-models-plan.md, sprint S4): the stage's
 * own files and look, with the walls and windows following the show's light: the wave that passes along the
 * city, the flash as it passes, the firework wash, the dimming from 14 s and the haze that lets the stage in
 * front read crisply. Everything is built before the show clock starts; a frame only switches nodes.
 */

/** What an ending needs to stand its models; null and it draws the drawing for the whole show. */
export interface FinaleModelSource {
  readonly plan: SkylineModelPlan;
  readonly kit: CityKit;
  /** The Earth's picture, for the city that has the Earth under it (finaleEarth.ts). */
  readonly earth?: THREE.Texture | null;
  /** The waterfront's trees in full: the top tier only, as in the Apple app (15 of them, 27,000 triangles in Toronto). */
  readonly fullTrees?: boolean;
  /** The flight round the landmarks that opens the ending (finaleTour.ts). */
  readonly tour?: TourPlan | null;
  /** The grand ending's credits: the city stands, reflection and all, for as long as it is on screen. */
  readonly credits?: boolean;
  /** A bonus victory borrows the camera slot only. Keep the mountain clear. */
  readonly bonus?: boolean;
}

/**
 * The models for a city's ending, decided once as it starts. Null on the low tier, and when the kit is not in
 * memory yet: the ending never waits and never swaps in mid show. (The grand ending's credits load theirs as they go: FinaleStage3D.prepareCredits.)
 */
export function finaleModelSource(
  worldIndex: number,
  tier: QualityTier,
  kitNow: (city: string) => CityKit | null = cityKitNow,
  earthNow: () => THREE.Texture | null = () => null,
  /** In the grand ending's credits: the city alone, without the flight round it. */
  credits = false,
  hostId: string = FINALE_HOST_IDS[worldIndex]
): FinaleModelSource | null {
  if (tier === 'low') return null;
  // Bonus hosts share a campaign slot for choreography. Resolve their own art independently.
  const bonus = hostId !== FINALE_HOST_IDS[worldIndex];
  if (bonus && (credits || FINALE_HOST_IDS.some((host) => host === hostId))) return null;
  const plan = skylineModelPlan(hostId);
  const kit = plan ? kitNow(plan.kit) : null;
  if (!plan || !kit || plan.placements.some((p) => !kit.models.has(p.model))) return null;
  return {
    plan, kit, bonus, credits, earth: plan.finaleEarthBox ? earthNow() : null,
    fullTrees: tier === 'ultra', tour: credits || bonus ? null : finaleTourPlan(worldIndex, kit),
  };
}

/** A city's opening flight; none when the kit lacks one of its landmarks. */
export function finaleTourPlan(worldIndex: number, kit: CityKit): TourPlan | null {
  const city = FINALE_TOURS[worldIndex];
  return city?.stops.every((stop) => kit.models.has(stop.model)) ? tourPlan(city) : null;
}

/** The drawing without the pieces a model stands in for. */
export function drawnBesideModels(skyline: readonly SkylinePiece[], plan: SkylineModelPlan, earth = false): SkylinePiece[] {
  return skyline.filter((piece) => !isPieceReplacedInFinale(piece, plan, earth));
}

/** The drawn roadside prop without the pieces a model stands in for. */
export function drawnRoadside(prop: readonly SkylinePiece[], plan: SkylineModelPlan): readonly SkylinePiece[] {
  const road = plan.finaleRoadside;
  return road ? prop.filter((piece) => !isPieceInside(piece, road.box)) : prop;
}

/** Which of the models show at a moment of the ending. */
export interface FinaleModelsShown {
  still: boolean;
  movers: boolean;
  reflection: boolean;
}

export function finaleModelsShown(
  t: number,
  reducedMotion: boolean,
  plan: { finaleReflectionEndsAtBurst?: boolean },
  out: FinaleModelsShown = { still: false, movers: false, reflection: false }
): FinaleModelsShown {
  const here = t < finaleGoneTime(reducedMotion);
  out.still = here;
  out.movers = here;
  out.reflection = here && t < finaleReflectionGoneTime(reducedMotion, !!plan.finaleReflectionEndsAtBurst);
  return out;
}

/** Round trees: their light copies look the same. */
const LIGHT_TREES: ReadonlySet<string> = new Set(['no_oak', 'tk_cherry']);

/**
 * The copies one placement uses: on the land, and in the rippling water. The app hands over to the light
 * copies at the burst; here the full ones stay, on both tiers: the show comes close to the buildings after
 * that (the sign, the prize, the climb), and on an upright phone the light ones look dented.
 */
export function finaleCopies(
  p: SkylineModelPlacement,
  model: { near: ModelMesh; far: ModelMesh }
): { land: ModelMesh; water: ModelMesh } {
  return {
    land: p.fullCopyOnly || !LIGHT_TREES.has(p.model) ? model.near : model.far,
    water: p.fullCopyOnly ? model.near : model.far,
  };
}

const sideOf = (m: ModelMesh, axis: 0 | 1 | 2): number => m.max[axis] - m.min[axis];
const trianglesOf = (m: ModelMesh): number => m.indices.length / 3;

/** How many landmarks stand at the mountain's foot, and how tall (world units). */
export const FINALE_FOOT = { count: 2, height: 3.2 } as const;
const MOUNTAIN_FOOT = stageWorld(0, MOUNTAIN_3D.footY, 0);

/** The city's tallest different models that stand still: a tower reads at a small size, a stadium does not. */
export function finaleFootPicks(source: FinaleModelSource): { placement: SkylineModelPlacement; mesh: ModelMesh }[] {
  if (source.plan.floats) return [];
  const seen = new Set<string>();
  const picks: { placement: SkylineModelPlacement; mesh: ModelMesh; height: number }[] = [];
  for (const placement of source.plan.placements) {
    const model = source.kit.models.get(placement.model);
    if (placement.group || seen.has(placement.model) || !model) continue;
    seen.add(placement.model);
    const { land: mesh, water: light } = finaleCopies(placement, model);
    // ranked by the light copies, as in the app: the full bridge has long piers and would win over the riverboat
    const side = Math.max(sideOf(light, 0), sideOf(light, 1), sideOf(light, 2));
    if (side <= 0 || sideOf(light, 1) <= 0) continue;
    picks.push({ placement, mesh, height: (placement.size * sideOf(light, 1)) / side });
  }
  return picks.sort((a, b) => b.height - a.height).slice(0, FINALE_FOOT.count);
}

/**
 * Where landmark `i` stands, on the water either side of the mountain's foot: on a phone held upright in front
 * of it and in towards the middle, on a less tall screen further out and back.
 */
export function finaleFootSpot(i: number, tall: number, out: THREE.Vector3): THREE.Vector3 {
  const side = i % 2 === 0 ? -1 : 1;
  return out.set(MOUNTAIN_FOOT[0] + side * (6.4 + (3.4 - 6.4) * tall), 0, MOUNTAIN_FOOT[2] + 2.5 + (7.5 - 2.5) * tall);
}

/** How much of the landmarks shows: with the mist, and only where the screen is tall enough to have room. */
export function finaleFootAlpha(t: number, aspect: number, reducedMotion: boolean): number {
  const room = Math.min(1, tallness(aspect) / 0.35);
  return finaleBaseAlpha(t, reducedMotion) * room * room * (3 - 2 * room);
}

// ---------------------------------------------------------------------------------- the look

const VERT = /* glsl */ `
  uniform float uT;
  uniform float uRm;
  uniform float uOverride;
  uniform float uRiseEnd;
  uniform float uWaveEnd;
  uniform vec4 uHaze;
  uniform vec4 uBurstA;
  uniform vec4 uBurstB;
  #ifdef CITY_TOUR
    uniform vec3 uTour;
  #endif
  varying vec3 vLocal;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  varying vec4 vWave;
  varying vec4 vHazeMix;
  varying vec3 vWash;
  #ifdef CITY_WATER
    invariant gl_Position;
  #endif
  float sm(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
  void main() {
    vLocal = position;
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNormal = mat3(modelMatrix) * normal;
    #ifdef CITY_WATER
      // the drawn relief's living-water wave, still at the waterline
      if (wp.y < 0.0 && uRm < 0.5) {
        float wd = -wp.y;
        wp.x += (sin(wd * 2.6 - uT * 1.8 + wp.x * 0.22) * 0.11 + sin(wd * 5.2 + uT * 1.3 - wp.x * 0.35) * 0.045) * smoothstep(0.0, 1.5, wd);
      }
      // what the water shows is the city itself, so it is lit as the city is
      vNormal.y = -vNormal.y;
      vWorld = vec3(wp.x, -wp.y, wp.z);
    #else
      vWorld = wp.xyz;
    #endif
    // the drawing's x of this spot: the inverse of skylineWorld's curve
    float cx = 32.0 + atan(wp.x, wp.z + 70.0) * 70.0;
    float pass = uRm > 0.5 ? uRiseEnd + 1.0 : uRiseEnd + (clamp(cx, -3.0, 67.0) + 3.0) / 70.0 * (uWaveEnd - uRiseEnd);
    #ifdef CITY_TOUR
      // the flight's own city: lit just before the camera comes to it
      pass = uRm > 0.5 ? -1000.0 : uTour.x * wp.x + uTour.y * wp.z + uTour.z;
    #endif
    float age = uT - pass;
    float level = age <= 0.0 ? 0.34 : 0.34 + 0.66 * sm(age / (uRm > 0.5 ? 2.1 : 0.7));
    float dim = 1.0 - 0.35 * sm(uT - 14.0);
    level = uOverride >= 0.0 ? uOverride : level * dim;
    vWave = vec4(age, dim, level, uRm);
    // soft coloured wash from bursting firework shells
    float hCatch = 0.45 + 0.55 * clamp(abs(wp.y) / 5.5, 0.0, 1.0);
    float dA = (cx - uBurstA.w) / 15.0;
    float dB = (cx - uBurstB.w) / 15.0;
    vWash = (uBurstA.rgb * exp(-dA * dA) + uBurstB.rgb * exp(-dB * dB)) * hCatch;
    // twilight haze, and the stage in front taking the focus from 14 s
    float distHaze = smoothstep(34.0, 96.0, length(cameraPosition - wp.xyz)) * 0.24;
    float stageFocus = uOverride >= 0.0 ? 0.0 : sm((uT - 14.0) / 1.4);
    float lowMist = 1.0 - clamp(abs(wp.y) / 7.0, 0.0, 1.0);
    float hazeLit = uOverride >= 0.0 ? uOverride * uOverride : (0.25 + 0.75 * smoothstep(2.5, 7.5, uT));
    vHazeMix = vec4(uHaze.rgb * hazeLit, clamp((distHaze + stageFocus * (0.34 + 0.14 * lowMist)) * uHaze.w, 0.0, 0.58));
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uPicture;
  uniform float uT;
  uniform float uOverride;
  uniform float uGlow;
  uniform float uAlpha;
  varying vec3 vLocal;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  varying vec4 vWave;
  varying vec4 vHazeMix;
  varying vec3 vWash;
  void main() {
    #ifdef CITY_WATER
      if (vWorld.y < 0.0) discard;
    #endif
    ${CITY_LOOK_SAMPLE}
    // each window comes on up to half a second after the wave passes it
    float cityWindowAge = vWave.x - cityOwn * 0.5;
    float cityWs = smoothstep(0.0, vWave.w > 0.5 ? 0.54 : 0.18, cityWindowAge);
    float cityWindowLevel = uOverride >= 0.0 ? uOverride : (0.06 + 0.94 * cityWs) * vWave.y;
    float cityOn = clamp((cityWindowLevel - 0.14) / 0.68, 0.0, 1.12) * uGlow;
    ${CITY_LOOK_SHINE}
    // the walls, at the level the wave has brought them to (the drawing's levels were made for screen
    // colours; in linear light their squares match)
    float cityWall = vWave.z * vWave.z;
    cityCol *= cityWall * 0.75;
    // an unlit window is dark glass, not a painted square
    cityCol = mix(cityCol, cityCol * 0.55, cityGlow * (1.0 - min(1.0, cityOn)));
    cityCol = mix(cityCol, cityShine, cityGlow * min(1.0, cityOn));
    cityCol += cityShine * cityGlow * max(0.0, cityOn - 1.0);
    // a flash as the wave passes a window
    float cityFlash = (cityWindowAge > 0.0 && vWave.w < 0.5) ? 0.75 * exp(-cityWindowAge / 0.16) : 0.0;
    cityCol += (vec3(1.0) - min(cityCol, vec3(1.0))) * cityFlash * cityGlow;
    ${cityLookGloss('cityWall')}
    // firework wash, then the far haze
    cityCol += vWash * mix(0.44, 0.14, cityGlow) * (0.35 + 0.65 * cityTex.rgb);
    cityCol = mix(cityCol, vHazeMix.rgb, vHazeMix.a * mix(1.0, 0.62, cityGlow));
    // Lit glass keeps its colour: past this the tone curve and the glow would wash it white.
    cityCol /= max(1.0, max(cityCol.r, max(cityCol.g, cityCol.b)) / 0.8);
    float alpha = uAlpha;
    #ifdef CITY_WATER
      // the drawn relief's ripples, so both kinds of building lie in the same water
      float depth = vWorld.y;
      float rt = vWave.w > 0.5 ? 0.0 : uT;
      float wave = 0.55 * sin(depth * 8.5 + vWorld.x * 0.45 - rt * 2.1) + 0.45 * sin(depth * 14.5 - vWorld.x * 0.78 + rt * 1.55);
      float fade = 1.0 - smoothstep(0.0, 6.2, depth);
      cityCol *= 0.72 + 0.28 * wave + smoothstep(0.54, 0.96, wave) * fade * mix(0.35, 0.85, cityGlow);
      // The dark water drawn over it takes 0.55 of this. The app mixes in linear light, where a reflection
      // carries further; this matches its pictures.
      alpha = 0.95 * pow(fade, 0.6) * (0.82 + 0.18 * wave);
      if (alpha < 0.003) discard;
    #endif
    gl_FragColor = vec4(cityCol, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const WATER_DEPTH_FRAG = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    if (vWorld.y < 0.0) discard;
    gl_FragColor = vec4(1.0);
  }
`;

// ---------------------------------------------------------------------------------- the models

/** Anything the relief moves on one of the drawing's motions (the streetcar, a palm, the astronaut). */
export interface FinaleMover {
  readonly motion: SkylineMotion;
  readonly nodes: [THREE.Object3D, THREE.Object3D];
  readonly rest: THREE.Vector3;
  readonly normal: THREE.Vector3;
  readonly tangent: THREE.Vector3;
  readonly glow: THREE.IUniform<number>;
  readonly cx: number;
}

export interface FinaleModelTriangles {
  /** On screen at once as the show opens, in the water, and after the handover. */
  land: number;
  reflection: number;
  foot: number;
  tour: number;
}

export class FinaleCityModels {
  /** The models; joins the relief's group. */
  readonly root = new THREE.Group();
  /** The same in the water; joins the relief's mirrored group. */
  readonly water = new THREE.Group();
  /** The city the opening flight goes round, and the same in the water; they join the scene and a mirrored group. */
  readonly tour = new THREE.Group();
  readonly tourWater = new THREE.Group();
  readonly movers: FinaleMover[] = [];
  readonly triangles: FinaleModelTriangles = { land: 0, reflection: 0, foot: 0, tour: 0 };

  private readonly plan: SkylineModelPlan;
  private credits = false;
  private readonly picture: THREE.Texture;
  private still: THREE.Object3D | null = null;
  private readonly foot: THREE.Mesh[] = [];
  private readonly footAlpha: THREE.IUniform<number> = { value: 0 };
  private readonly disposables: { dispose(): void }[] = [];
  private readonly shown: FinaleModelsShown = { still: false, movers: false, reflection: false };

  /** `uniforms`: the drawn relief's own (show time, haze, bursts), shared, so both follow the same light. */
  constructor(source: FinaleModelSource, art: CityArt, private readonly uniforms: Record<string, THREE.IUniform>) {
    const { plan, kit } = source;
    this.plan = plan;
    // The finale draws with its own renderer. A copy of the texture shares the decoded picture and nothing
    // else, so disposing of it leaves the stage's alone.
    this.picture = kit.picture.clone();
    this.disposables.push(this.picture, { dispose: holdCityKit(kit) });

    const land: ModelInstance[] = [];
    const water: ModelInstance[] = [];
    const still = { value: 1 };
    for (const p of plan.placements) {
      const model = kit.models.get(p.model);
      if (!model) continue;
      const copies = finaleCopies(p, model);
      const standOf = (mesh: ModelMesh): FinaleStand =>
        // every copy stands where the shown copy's footprint puts it, lowered by its own lowest point to
        // touch the water (a light copy of a bridge stops its piers short of its foot)
        finaleStand(
          p,
          { width: sideOf(copies.land, 0), height: sideOf(copies.land, 1), depth: sideOf(copies.land, 2), lowestShare: mesh.min[1] },
          plan
        );
      const place = (mesh: ModelMesh, atOrigin = false): ModelInstance => {
        const s = standOf(mesh);
        const [x, y, z] = atOrigin ? [0, 0, 0] : s.position;
        return {
          mesh,
          transform: modelTransform({ x, y, z, size: s.size, turnDeg: p.turnDeg ?? 0, leanDeg: plan.leanDeg + s.leanDeg, outerTurnDeg: s.facingDeg }),
        };
      };
      this.triangles.land += trianglesOf(copies.land);
      if (!plan.floats) this.triangles.reflection += trianglesOf(copies.water);
      const motion = p.group ? art.motions[p.group - 1] : undefined;
      if (motion) {
        this.addMover(p, motion, standOf(copies.land), place(copies.land, true), plan.floats ? null : place(copies.water, true));
        continue;
      }
      land.push(place(copies.land));
      if (!plan.floats) water.push(place(copies.water));
    }

    this.addRoadside(source, land, water);

    const same = (a: ModelInstance[], b: ModelInstance[]): boolean => a.length === b.length && a.every((m, i) => m.mesh === b[i].mesh);
    const merge = (list: ModelInstance[]): THREE.BufferGeometry | null => this.keep(mergeModels(list));
    const landGeo = merge(land);
    const waterGeo = same(water, land) ? landGeo : merge(water);
    const main = this.material(still);
    this.still = this.mesh(landGeo, main, this.root, 2);
    if (water.length) this.addWater(waterGeo, still, this.water);
    if (!source.credits && !source.bonus) this.addFoot(source);
    if (source.earth) this.addEarth(source.earth);
    if (source.tour) this.addTour(source, source.tour);
    this.credits = !!source.credits;
    this.update(0, false);
  }

  /** The landmarks of the opening flight in full, and the rest of their city round about. */
  private addTour({ kit, plan }: FinaleModelSource, tour: TourPlan): void {
    const land: ModelInstance[] = [];
    const water: ModelInstance[] = [];
    const fullOnly = new Set(plan.placements.filter((p) => p.fullCopyOnly).map((p) => p.model));
    const stand = (name: string, x: number, z: number, size: number, turnDeg: number, full: boolean, foot: number): void => {
      const model = kit.models.get(name);
      if (!model) return;
      const place = (mesh: ModelMesh): ModelInstance => ({
        mesh,
        transform: modelTransform({
          x,
          y: foot - FINALE_STAND.footSink - Math.max(0, mesh.min[1]) * size,
          z,
          size,
          turnDeg,
        }),
      });
      land.push(place(full ? model.near : model.far));
      // a model whose light copy is broken keeps its full one in the water too
      if (!plan.floats) water.push(place(fullOnly.has(name) ? model.near : model.far));
      this.triangles.tour += trianglesOf(full ? model.near : model.far);
    };
    tour.circles.forEach((circle, i) => {
      const stop = tour.city.stops[i];
      stand(stop.model, circle.x, circle.z, stop.size, tourStopTurn(tour, i), true, stop.y ?? 0);
    });
    for (const [name, x, z, size, turn, full, foot] of tour.city.scenery) stand(name, x, z, size, turn, full === 1, foot);
    const light = new THREE.Vector3(...tour.light);
    const glow = { value: 1 };
    this.mesh(this.keep(mergeModels(land)), this.material(glow, 'standing', light), this.tour, 2);
    if (water.length) {
      const geometry = this.keep(mergeModels(water));
      this.mesh(geometry, this.material(glow, 'waterDepth', light), this.tourWater, -1);
      this.mesh(geometry, this.material(glow, 'water', light), this.tourWater, 0);
    }
  }

  /** The trees along the waterfront, each turned its own way. */
  private addRoadside({ plan, kit, fullTrees }: FinaleModelSource, land: ModelInstance[], water: ModelInstance[]): void {
    const road = plan.finaleRoadside;
    const model = road?.model ? kit.models.get(road.model) : undefined;
    if (!road || !model) return;
    const size = road.size ?? 1;
    finaleRoadsideSpots().forEach(({ x, row }, i) => {
      const place = (mesh: ModelMesh): ModelInstance => {
        const at = skylineWorld(x + (road.x ?? 0) * FINALE_ROADSIDE_SCALE, -FINALE_STAND.footSink - Math.max(0, mesh.min[1]) * size, 0, -row);
        return { mesh, transform: modelTransform({ x: at[0], y: at[1], z: at[2], size, turnDeg: (i * 73) % 360 }) };
      };
      const tree = fullTrees ? model.near : model.far;
      land.push(place(tree));
      water.push(place(model.far));
      this.triangles.land += trianglesOf(tree);
      this.triangles.reflection += trianglesOf(model.far);
    });
  }

  /** The Earth below the station, and the air along its edge. */
  private addEarth(earth: THREE.Texture): void {
    const picture = this.keep(earth.clone());
    picture.wrapS = picture.wrapT = THREE.MirroredRepeatWrapping;
    picture.needsUpdate = true;
    const make = (fragmentShader: string, air: boolean): THREE.ShaderMaterial =>
      this.keep(
        new THREE.ShaderMaterial({
          uniforms: { ...this.uniforms, uPicture: { value: picture } },
          vertexShader: EARTH_VERT,
          fragmentShader,
          side: air ? THREE.BackSide : THREE.FrontSide,
          transparent: air,
          depthWrite: !air,
          blending: air ? THREE.AdditiveBlending : THREE.NormalBlending,
        })
      );
    this.mesh(this.keep(finaleEarthGeometry()), make(EARTH_FRAG, false), this.root, 1);
    this.mesh(this.keep(finaleEarthGeometry(FINALE_EARTH.air)), make(EARTH_AIR_FRAG, true), this.root, 1);
  }

  private keep<G extends { dispose(): void } | null>(d: G): G {
    if (d) this.disposables.push(d);
    return d;
  }

  /** `tour`: the opening flight's lights (TourPlan.light). */
  private material(glow: THREE.IUniform<number>, kind: 'standing' | 'water' | 'waterDepth' | 'foot' = 'standing', tour?: THREE.Vector3): THREE.ShaderMaterial {
    const inWater = kind === 'water' || kind === 'waterDepth';
    const m = new THREE.ShaderMaterial({
      uniforms: {
        ...this.uniforms,
        uPicture: { value: this.picture },
        uGlow: glow,
        uAlpha: kind === 'foot' ? this.footAlpha : { value: 1 },
        ...(tour ? { uTour: { value: tour } } : {}),
      },
      defines: { ...(inWater ? { CITY_WATER: 1 } : {}), ...(tour ? { CITY_TOUR: 1 } : {}) },
      vertexShader: VERT,
      fragmentShader: kind === 'waterDepth' ? WATER_DEPTH_FRAG : FRAG,
      transparent: kind !== 'standing',
      depthWrite: kind !== 'water',
      colorWrite: kind !== 'waterDepth',
    });
    return this.keep(m);
  }

  private mesh(geometry: THREE.BufferGeometry | null, material: THREE.Material, parent: THREE.Object3D, order: number): THREE.Mesh | null {
    if (!geometry) return null;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    parent.add(mesh);
    return mesh;
  }

  /**
   * A model in the water is see-through, so its depth goes first: without it the far walls would shine
   * through the near ones. Both come before the dark water that lies over them (render order 1).
   */
  private addWater(geometry: THREE.BufferGeometry | null, glow: THREE.IUniform<number>, parent: THREE.Object3D): void {
    this.mesh(geometry, this.material(glow, 'waterDepth'), parent, -1);
    this.mesh(geometry, this.material(glow, 'water'), parent, 0);
  }

  private addMover(p: SkylineModelPlacement, motion: SkylineMotion, stand: FinaleStand, shown: ModelInstance, reflected: ModelInstance | null): void {
    const glow = { value: 1 };
    const node = new THREE.Group();
    const mirror = new THREE.Group();
    const shownGeo = this.keep(mergeModels([shown]));
    this.mesh(shownGeo, this.material(glow), node, 3);
    if (reflected) this.addWater(reflected.mesh === shown.mesh ? shownGeo : this.keep(mergeModels([reflected])), glow, mirror);
    this.root.add(node);
    this.water.add(mirror);
    const a = skylineAngle(p.x);
    this.movers.push({
      motion,
      nodes: [node, mirror],
      rest: new THREE.Vector3(...stand.position),
      normal: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)),
      tangent: new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)),
      glow,
      cx: p.x,
    });
  }

  private addFoot(source: FinaleModelSource): void {
    const picks = finaleFootPicks(source);
    if (!picks.length) return;
    const material = this.material({ value: 1 }, 'foot');
    for (const { placement, mesh } of picks) {
      const size = FINALE_FOOT.height / sideOf(mesh, 1);
      const transform = modelTransform({ x: 0, y: -mesh.min[1] * size, z: 0, size, turnDeg: placement.turnDeg ?? 0 });
      // before the mist (it lies over them), after the mountain
      const node = this.mesh(this.keep(mergeModels([{ mesh, transform }])), material, this.root, 4);
      if (!node) continue;
      node.visible = false;
      this.foot.push(node);
      this.triangles.foot += trianglesOf(mesh);
    }
  }

  /** Switches the models at show time `t` (their light follows the relief's own uniforms). */
  update(t: number, reducedMotion: boolean): void {
    const s = finaleModelsShown(this.credits ? 0 : t, reducedMotion, this.plan, this.shown);
    if (this.still) this.still.visible = s.still;
    for (const m of this.movers) m.nodes[0].visible = s.movers;
    this.water.visible = s.reflection;
    // behind the camera once it has handed over to the show
    this.tour.visible = this.tourWater.visible = t < TOUR.handOver[1];
  }

  /** The small landmarks at the mountain's foot, on a screen `aspect` (width / height) wide. */
  placeFoot(t: number, aspect: number, reducedMotion: boolean): void {
    const alpha = finaleFootAlpha(t, aspect, reducedMotion);
    this.footAlpha.value = alpha;
    const tall = tallness(aspect);
    for (let i = 0; i < this.foot.length; i++) {
      this.foot[i].visible = alpha > 0.01;
      if (alpha > 0.01) finaleFootSpot(i, tall, this.foot[i].position);
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables.length = 0;
  }
}
