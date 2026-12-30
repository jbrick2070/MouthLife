/**
 * The city finale and the grand finale in 3D (web). Everything it shows comes from the shared,
 * tested timeline (config/cityFinale.ts) and its 3D layout (config/finale3d.ts); this file only
 * turns those numbers into a Three.js scene. The native twin is CityFinaleScene.swift.
 *
 * The look: a glowing cut-paper diorama at night. The skyline drawing becomes a relief, each
 * piece cut out and set a little in front of the one behind, bent round the viewer and reflected
 * in dark water; a sky dome with a slow aurora; in front, a stage where the coin, the Starlight Sparkle
 * and the mountain stand as real solid shapes. Lights, sparks and signs glow.
 */
import * as THREE from 'three';
import { shaderLog, skipShaderLogs } from './shaderLogs';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CAMPAIGN_PIECES,
  FINALE_HOST_IDS,
  ENDING_BURSTS,
  ENDING_BURST_SCALE,
  ENDING_TIMES,
  FINALE_TIMES,
  MOLAR_FINISH_ENAMEL,
  MOLAR_FINISH_GLOW,
  PRIZE_LOOK,
  PRIZE_MOLAR,
  PIECE_RADIUS,
  STARDUST,
  SUMMIT_MOTES,
  SUMMIT_STARS,
  stardustJoin,
  stardustMotes,
  stardustPuff,
  stardustRibbon,
  stardustScatter,
  summitMote,
  summitStarTwinkle,
  type StardustKind,
  endingCredit,
  endingEmblemOrbit,
  endingFace,
  endingMolarPlace,
  endingPiece,
  finaleBalloons,
  finaleBeads,
  finaleClimbStatus,
  finaleEmblemRocket,
  finaleMeteors,
  finaleMolar,
  finaleMountain,
  finaleNod,
  finalePassTime,
  finalePiece,
  finaleProbe,
  finaleRocket,
  finaleSlotShine,
  smooth01,
  type MolarFinish,
} from '../../config/cityFinale';
import {
  CUSP_BUBBLE,
  EMBLEM_WORLD,
  RELIEF_DEPTH,
  STAGE,
  WORMHOLE,
  cuspBubbleLocal,
  wormholeTeeth,
  wormholeToothMesh,
  wormholeWindow,
  burstSparks3D,
  burstWorld,
  endingCamera3D,
  finaleCamera3D,
  prizeMolarMesh,
  ledge3D,
  molarCuspTop,
  molarOutlineRadius,
  mountainFront,
  mountainColumns,
  molarRootMesh,
  MOUNTAIN_3D,
  skylineAngle,
  skylineWorld,
  stageWorld,
  type CameraShot,
  type EmblemInstance,
  type MeshData,
  type Vec3,
} from '../../config/finale3d';
import {
  FRAMING,
  heroBurstX,
  boundaryEdges,
  cityAurora,
  cityFraming,
  COIN_BOOST,
  emblemOutline,
  finaleLens,
  hasAurora,
  isShapedBurst,
  ledgeBoost,
  shapedBurst,
  SIGN_BOOST,
  signEmblem,
  heroShot,
  heroSky,
  heroSkyAt,
  heroSkyX,
  rocketTo,
  CREDITS_UPRIGHT,
  endingFraming,
  tallness,
  type FinaleLens,
  type FramingAdjust,
  type ShapedBurstState,
} from '../../config/finaleFraming';
import { TOUR, tourHandOver, tourShare, tourShip, tourShot, tourSky, type TourShot } from '../../config/finaleTour';
import {
  skylineMotionPivot,
  skylineMotionState,
  skylinePieceSpanY,
  type CityArt,
  type CityFinalePlan,
  type SkylinePiece,
} from '../../config/citySkylineGeometry';
import { SKYLINE_HOST_IDS } from '../../config/citySkylines';
import { showInstances, uploadPrefix } from './instanceUploads';
import { GlowPass } from './GlowPass';
import { finaleRangeCorners } from './models/finaleRange';
import { finaleBalloonGeometry } from './models/finaleBalloon';
import { FinaleCityModels, drawnBesideModels, drawnRoadside, finaleModelSource, type FinaleModelSource } from './models/finaleCityModels';
import { FINALE_ROADSIDE_SCALE, finaleRoadsideSpots, isPieceInside, type FinaleSun } from './models/citySkylineModels';
import { FinaleDrift } from './models/finaleDrift';
import { driftSheetNow, finaleEarthNow, loadCreditsCity, skyStripNow } from './models/finaleDriftArt';
import { FINALE_SKIES, FINALE_SKY_TOP } from './models/finaleSkyStrip';
import type { CityKit } from './models/cityKits';
import { hydraIIMesh, type HydraInlays } from './models/hydraII';
import { finaleShip, type FinaleShip } from './models/finaleShip';
import { keepInPicture } from './models/shipInPicture';
import { SIGN_BADGE, signBadge } from './models/signBadge';
import { signLines, solidSign } from './models/solidSigns';
import { CLIMB_PATH, climbStretch } from './models/finaleClimbPath';
import { FREE_LIGHT_FROM, isFreeLight } from './models/freeLights';
import { requestPrograms, warmForFinale } from './models/finaleWarm';
import { QUALITY_TIER_SPECS } from '../../config/gameConfig';
import type { QualityTier } from '../types';
import { FinaleStardustGpu, probeStardustGpu, type StardustTouch } from './FinaleStardustGpu';
import {
  STARDUST_TOUCH_WINDOW,
  stardustMolarPose,
  stardustTouchRay,
  stardustTouchVelocity,
  type StardustCamera,
  type StardustPose,
  type StardustSegment,
  type StardustTier,
} from '../../config/stardustSim';
import { buildHydraHullGeometry, buildSonicRingGeometry } from './EntityBatchRenderer';

export interface FinaleCity3D {
  hostId?: string;
  art: CityArt;
  plan: CityFinalePlan;
}

/** How the show is drawn: the game's quality tier (default Ultra), and whether the ending plays. */
export interface FinaleLookOptions {
  campaign?: readonly MolarFinish[];
  inlays?: HydraInlays;
  /** Read once, when a bonus flight starts. No request or mid-flight replacement. */
  compactHull?: () => import('./models/spriteModels').ShipModel | null;
  quality?: QualityTier;
  withEnding?: boolean;
}

/** The GPU stardust a show asks for: its tier (null: the closed-form swarm) and the parts it plays. */
export interface FinaleStardustOptions {
  tier: StardustTier | null;
  parts: readonly StardustSegment[];
}

/** Which stardust a show is drawing, for the test diary. */
export interface FinaleStardustStatus {
  backend: 'gpu' | 'closed-form';
  tier: StardustTier | null;
  motes: number;
  reason: string;
}

const T = FINALE_TIMES;
const E = ENDING_TIMES;
/** How solid the faint coin on a ledge still to earn is (0.24 in the Apple app, where the same number reads clearer). */
const LEDGE_GHOST = 0.38;
/** How much longer a firework spark's tail is drawn than the way it flew in its last moment. */
const SPARK_TAIL = 1.9;
/** The climbed ledges' colour, as a share (linear light) of PRIZE_LOOK.ledge. */
const LEDGE_TONE = 0.55;

function hexColor(hex: number): THREE.Color {
  return new THREE.Color().setHex(hex);
}

// ---------------------------------------------------------------------------------- the relief city

/** The `aKind` of a light that hangs free of any building (1 is a window, 0 a solid piece). */
const FREE_KIND = 1.25;

const RELIEF_VERT = /* glsl */ `
  attribute vec3 color;
  attribute float aKind;
  attribute float aCx;
  attribute float aShade;
  attribute float aAlpha;
  uniform float uT;
  uniform float uRm;
  uniform float uNeon;
  uniform float uOverride;
  uniform float uGlow;
  uniform float uMirror;
  uniform float uRiseEnd;
  uniform float uWaveEnd;
  uniform float uBlazeEnd;
  uniform float uShowEnd;
  uniform vec4 uHaze;
  uniform vec4 uBurstA;
  uniform vec4 uBurstB;
  varying vec3 vColor;
  varying float vAlpha;
  varying vec3 vWorldPos;
  varying float vIsLight;
  varying float vOff;
  float sm(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
  void main() {
    bool isLight = aKind > 0.5 && aKind < 1.5;
    float night = aKind < 0.5 ? 0.34 : (isLight ? 0.06 : 0.12);
    float ramp = (aKind < 0.5 ? 0.7 : (isLight ? 0.18 : 1.2)) * (uRm > 0.5 ? 3.0 : 1.0);
    float pass = uRm > 0.5 ? uRiseEnd + 1.0 : uRiseEnd + (clamp(aCx, -3.0, 67.0) + 3.0) / 70.0 * (uWaveEnd - uRiseEnd);
    float age = uT - pass;
    float level = age <= 0.0 ? night : night + (1.0 - night) * sm(age / ramp);
    float flash = (isLight && age > 0.0 && uRm < 0.5) ? 0.75 * exp(-age / 0.16) : 0.0;
    float showT = uT - uBlazeEnd;
    if (uNeon > 0.5 && isLight && uRm < 0.5 && showT >= 0.0 && uT < uShowEnd) level *= 0.84 + 0.16 * cos(12.566370614 * showT);
    float stageFocus = uOverride >= 0.0 ? 0.0 : sm((uT - 14.0) / 1.4);
    level *= 1.0 - 0.35 * sm((uT - 14.0) / 1.0);
    if (uOverride >= 0.0) { level = uOverride; flash = 0.0; }
    if (isLight) level *= uGlow;
    // a light that hangs free (aKind 1.25: freeLights.ts) is not there until it is on
    vOff = isLight && aKind > 1.1 && level < ${FREE_LIGHT_FROM.toFixed(2)} ? 1.0 : 0.0;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    // Gentle living-water wave undulation on the reflection, anchored seamlessly at y = 0
    if (uMirror > 0.5 && wp.y < 0.0 && uRm < 0.5) {
      float wd = -wp.y;
      wp.x += (sin(wd * 2.6 - uT * 1.8 + wp.x * 0.22) * 0.11 + sin(wd * 5.2 + uT * 1.3 - wp.x * 0.35) * 0.045) * smoothstep(0.0, 1.5, wd);
    }
    // The drawing's levels were made for screen colours; in linear light their squares match.
    // Lit windows run a little past 1, so the bloom makes them glow.
    float lin = level * level;
    vec3 lit = color * lin * aShade * aShade * (isLight ? 1.3 : 1.0);
    if (!isLight) lit = min(lit, vec3(1.0));
    // Soft coloured wash from bursting firework shells onto nearby buildings and their reflection
    float hCatch = 0.45 + 0.55 * clamp(abs(wp.y) / 5.5, 0.0, 1.0);
    float dA = (aCx - uBurstA.w) / 15.0;
    float dB = (aCx - uBurstB.w) / 15.0;
    vec3 burstWash = uBurstA.rgb * exp(-dA * dA) + uBurstB.rgb * exp(-dB * dB);
    float catchAmt = isLight ? 0.14 : (0.44 * hCatch * (0.65 + 0.35 * aShade));
    lit += burstWash * catchAmt * (0.35 + 0.65 * color);
    // Atmospheric twilight haze on the far skyline so the stage reads crisply in front
    float camDist = length(cameraPosition - wp.xyz);
    float distHaze = smoothstep(34.0, 96.0, camDist) * 0.24;
    float lowMist = 1.0 - clamp(abs(wp.y) / 7.0, 0.0, 1.0);
    float hazeAmt = clamp((distHaze + stageFocus * (0.34 + 0.14 * lowMist)) * uHaze.w, 0.0, 0.58);
    if (isLight) hazeAmt *= 0.62;
    float hazeLit = uOverride >= 0.0 ? uOverride * uOverride : (0.25 + 0.75 * smoothstep(2.5, 7.5, uT));
    vec3 colOut = lit + (vec3(1.0) - min(lit, vec3(1.0))) * flash;
    vColor = mix(colOut, uHaze.rgb * hazeLit, hazeAmt);
    vAlpha = aAlpha;
    vWorldPos = wp.xyz;
    vIsLight = isLight ? 1.0 : 0.0;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const RELIEF_FRAG = /* glsl */ `
  uniform float uMirror;
  uniform float uT;
  uniform float uRm;
  varying vec3 vColor;
  varying float vAlpha;
  varying vec3 vWorldPos;
  varying float vIsLight;
  varying float vOff;
  void main() {
    if (vOff > 0.5) discard;
    float a = vAlpha;
    vec3 col = vColor;
    if (uMirror > 0.5) {
      if (vWorldPos.y > 0.0) discard;
      float depth = -vWorldPos.y;
      float rt = uRm > 0.5 ? 0.0 : uT;
      float w1 = sin(depth * 8.5 + vWorldPos.x * 0.45 - rt * 2.1);
      float w2 = sin(depth * 14.5 - vWorldPos.x * 0.78 + rt * 1.55);
      float wave = 0.55 * w1 + 0.45 * w2;
      float ripple = 0.72 + 0.28 * wave;
      float fade = 1.0 - smoothstep(0.0, 6.2, depth);
      float crest = smoothstep(0.54, 0.96, wave) * fade;
      col = col * ripple + col * crest * (vIsLight > 0.5 ? 0.85 : 0.35);
      a *= 0.42 * fade * (0.82 + 0.18 * wave);
    }
    if (a < 0.003) discard;
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

interface ReliefBucket {
  indices: number[];
  pos: number[];
  col: number[];
  kind: number[];
  cx: number[];
  shade: number[];
  alpha: number[];
}

function emptyBucket(): ReliefBucket {
  return { indices: [], pos: [], col: [], kind: [], cx: [], shade: [], alpha: [] };
}

function bucketGeometry(b: ReliefBucket): THREE.BufferGeometry | null {
  if (b.pos.length === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.setIndex(b.indices);
  g.setAttribute('aKind', new THREE.Float32BufferAttribute(b.kind, 1));
  g.setAttribute('aCx', new THREE.Float32BufferAttribute(b.cx, 1));
  g.setAttribute('aShade', new THREE.Float32BufferAttribute(b.shade, 1));
  g.setAttribute('aAlpha', new THREE.Float32BufferAttribute(b.alpha, 1));
  return g;
}

/** Index one cutout at a time. Even coincident pieces can have different lighting or motion. */
function addCutout(
  b: ReliefBucket,
  tris: readonly number[],
  depth: number,
  put: (x: number, y: number, back: number, shade: number) => void,
  edges = boundaryEdges(tris),
): void {
  // Most pieces are four-corner windows. Compare their drawing coordinates exactly, before projection.
  const corners: number[] = [];
  const corner = (x: number, y: number, wall: boolean): number => {
    for (let i = 0; i < corners.length; i += 3) {
      if (corners[i] === x && corners[i + 1] === y) return corners[i + 2];
    }
    const index = b.kind.length;
    corners.push(x, y, index);
    put(x, y, 0, wall ? 0.55 : 1);
    if (wall) put(x, y, depth, 0.4);
    return index;
  };
  for (let i = 0; i < tris.length; i += 2) b.indices.push(corner(tris[i], tris[i + 1], false));

  // The sides have darker front edges. Store the front and back as a pair for both adjoining walls.
  corners.length = 0;
  for (const [x1, y1, x2, y2] of edges) {
    const a = corner(x1, y1, true);
    const c = corner(x2, y2, true);
    b.indices.push(a, c, c + 1, a, c + 1, a + 1);
  }
}

/** Work out the silhouette and lighting once for all the copies along this waterfront. */
function roadsideDrawing(prop: readonly SkylinePiece[]) {
  return prop.map((piece) => ({
    tris: piece.tris,
    order: piece.order,
    color: hexColor(piece.color),
    kind: piece.light ? (isFreeLight(piece, prop) ? FREE_KIND : 1) : 0,
    edges: boundaryEdges(piece.tris),
  }));
}

class CityRelief {
  readonly group = new THREE.Group();
  readonly uniforms: Record<string, THREE.IUniform>;
  private readonly materials: THREE.ShaderMaterial[] = [];
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly tmpQ = new THREE.Quaternion();
  private readonly movers: {
    motion: CityArt['motions'][number];
    nodes: THREE.Object3D[];
    rest: THREE.Vector3;
    normal: THREE.Vector3;
    tangent: THREE.Vector3;
    glow: THREE.IUniform;
    cx: number;
  }[] = [];
  /** The city's 3D models, in place of the drawn pieces they stand for (models/finaleCityModels.ts). */
  readonly models: FinaleCityModels | null = null;
  /** The sun behind this city with its models: painted in the sky (SEA_GLSL), so no solid one is built. */
  readonly sun: FinaleSun | null;

  constructor(art: CityArt, plan: CityFinalePlan, stand: FinaleModelSource | null = null) {
    this.sun = stand?.plan.finaleSun ?? null;
    const stops = skyStops(art);
    const midHorizon = hexColor(stops.colors[2][0]);
    const inSpace = plan.show === 'meteors';
    const hazeCol = new THREE.Color(0x0b1636);
    if (!inSpace) {
      hazeCol.r += midHorizon.r * 0.045;
      hazeCol.g += midHorizon.g * 0.045;
      hazeCol.b += midHorizon.b * 0.045;
    }
    this.uniforms = {
      uT: { value: 0 },
      uRm: { value: 0 },
      uNeon: { value: plan.show === 'neon' ? 1 : 0 },
      uOverride: { value: -1 },
      uRiseEnd: { value: T.riseEnd },
      uWaveEnd: { value: T.waveEnd },
      uBlazeEnd: { value: T.blazeEnd },
      uShowEnd: { value: T.showEnd },
      uHaze: { value: new THREE.Vector4(hazeCol.r, hazeCol.g, hazeCol.b, inSpace ? 0.3 : 1.0) },
      uBurstA: { value: new THREE.Vector4(0, 0, 0, 0) },
      uBurstB: { value: new THREE.Vector4(0, 0, 0, 0) },
    };
    const still = { solid: emptyBucket() };
    const moving = art.motions.map(() => emptyBucket());
    const restOf = art.motions.map((motion, i) => {
      const members = art.skyline.filter((p) => p.group === i + 1);
      const pivot = skylineMotionPivot(motion);
      const mx = pivot ? pivot.x : members.reduce((s, p) => s + p.cx, 0) / Math.max(1, members.length);
      const my = pivot ? pivot.y : 0;
      const order = members[0]?.order ?? 0;
      return { x: mx, y: my, order, world: new THREE.Vector3(...skylineWorld(mx, my, order)) };
    });

    // Group consecutive pieces of one drawing line, so a window grid lights as one.
    let run: SkylinePiece[] = [];
    const flush = (): void => {
      if (run.length === 0) return;
      let lo = Infinity;
      let hi = -Infinity;
      for (const p of run) for (let i = 0; i < p.tris.length; i += 2) {
        lo = Math.min(lo, p.tris[i]);
        hi = Math.max(hi, p.tris[i]);
      }
      const cx = (lo + hi) / 2;
      const first = run[0];
      // The drawing's sky panels become the dome's colours (see skyStops), so no flat panel
      // edges show in 3D.
      if (first.light && first.topColor !== null) {
        run = [];
        return;
      }
      const kind = first.light ? 1 : 0;
      const target = first.group > 0 ? moving[first.group - 1] : still.solid;
      const origin = first.group > 0 ? restOf[first.group - 1].world : null;
      for (const piece of run) this.addPiece(target, piece, kind && isFreeLight(piece, art.skyline) ? FREE_KIND : kind, cx, origin);
      run = [];
    };
    if (stand?.plan.finaleRange) this.addRange(still.solid);
    const sun = this.sun;
    for (const piece of stand ? drawnBesideModels(art.skyline, stand.plan, !!stand.earth) : art.skyline) {
      if (sun && piece.group === 0 && isPieceInside(piece, sun.box)) continue;
      if (run.length && (piece.order !== run[0].order || piece.group !== run[0].group)) flush();
      run.push(piece);
    }
    flush();
    // the near layer: the city's roadside prop along the waterfront, in two staggered rows, the
    // middle left open for the stage
    const prop = roadsideDrawing(stand ? drawnRoadside(art.prop, stand.plan) : art.prop);
    for (const { x, row } of finaleRoadsideSpots()) this.addProp(still.solid, prop, x, row);

    const make = (transparent: boolean, mirror: boolean, glow: THREE.IUniform): THREE.ShaderMaterial => {
      const m = new THREE.ShaderMaterial({
        vertexShader: RELIEF_VERT,
        fragmentShader: RELIEF_FRAG,
        uniforms: { ...this.uniforms, uGlow: glow, uMirror: { value: mirror ? 1 : 0 } },
        transparent: transparent || mirror,
        depthWrite: !(transparent || mirror),
        side: THREE.DoubleSide,
      });
      this.materials.push(m);
      return m;
    };
    const one = { value: 1 };
    const addMesh = (geo: THREE.BufferGeometry | null, parent: THREE.Object3D, transparent: boolean, glow: THREE.IUniform, order: number): THREE.Mesh[] => {
      if (!geo) return [];
      this.geometries.push(geo);
      const front = new THREE.Mesh(geo, make(transparent, false, glow));
      front.renderOrder = order;
      front.frustumCulled = false;
      parent.add(front);
      return [front];
    };
    const mirrorRoot = new THREE.Group();
    mirrorRoot.scale.set(1, -1, 1);
    // Station Aurora is in orbit: nothing to reflect it
    mirrorRoot.visible = plan.show !== 'meteors';
    this.group.add(mirrorRoot);
    const solidGeo = bucketGeometry(still.solid);
    addMesh(solidGeo, this.group, false, one, 2);
    if (solidGeo) {
      const m = new THREE.Mesh(solidGeo, make(false, true, one));
      m.renderOrder = 0;
      m.frustumCulled = false;
      mirrorRoot.add(m);
    }
    art.motions.forEach((motion, i) => {
      const geo = bucketGeometry(moving[i]);
      if (!geo) return;
      const glow = { value: 1 };
      const node = new THREE.Group();
      const mirrorNode = new THREE.Group();
      this.group.add(node);
      mirrorRoot.add(mirrorNode);
      addMesh(geo, node, false, glow, 3);
      const mm = new THREE.Mesh(geo, make(false, true, glow));
      mm.frustumCulled = false;
      mirrorNode.add(mm);
      const rest = restOf[i];
      const a = skylineAngle(rest.x);
      this.movers.push({
        motion,
        nodes: [node, mirrorNode],
        rest: rest.world,
        normal: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)),
        tangent: new THREE.Vector3(Math.cos(a), 0, -Math.sin(a)),
        glow,
        cx: rest.x,
      });
    });
    if (stand) {
      this.models = new FinaleCityModels(stand, art, this.uniforms);
      this.group.add(this.models.root);
      mirrorRoot.add(this.models.water);
      this.group.add(this.models.tour);
      mirrorRoot.add(this.models.tourWater);
      this.movers.push(...this.models.movers);
    }
  }

  private addPiece(b: ReliefBucket, piece: SkylinePiece, kind: number, cx: number, origin: THREE.Vector3 | null): void {
    const foot = hexColor(piece.color);
    const top = piece.topColor !== null ? hexColor(piece.topColor) : null;
    const span = skylinePieceSpanY(piece);
    const blackTop = piece.topColor === 0x000000;
    const put = (x: number, y: number, back: number, shade: number): void => {
      const p = skylineWorld(x, y, piece.order, back);
      b.pos.push(p[0] - (origin?.x ?? 0), p[1] - (origin?.y ?? 0), p[2] - (origin?.z ?? 0));
      let c = foot;
      let alpha = 1;
      if (top) {
        const f = (y - span.minY) / Math.max(1e-6, span.maxY - span.minY);
        c = foot.clone().lerp(top, f);
        if (blackTop) alpha = 1 - f;
      }
      b.col.push(c.r, c.g, c.b);
      b.kind.push(kind);
      b.cx.push(cx);
      b.shade.push(shade);
      b.alpha.push(alpha);
    };
    // Windows and light stripes are thin. Buildings get the full cut-paper depth.
    addCutout(b, piece.tris, piece.light ? 0.02 : RELIEF_DEPTH, put);
  }

  private addRange(b: ReliefBucket): void {
    for (const { x, y, back, color, shade, light } of finaleRangeCorners()) {
      const c = hexColor(color);
      // The mountain range already supplies individual triangle corners.
      b.indices.push(b.kind.length);
      b.pos.push(...skylineWorld(x, y, 0, back));
      b.col.push(c.r, c.g, c.b);
      b.kind.push(light ? 1 : 0);
      b.cx.push(x);
      b.shade.push(shade);
      b.alpha.push(1);
    }
  }

  /** One roadside prop, standing at panorama x `x`, `row` units in front of the skyline. */
  private addProp(b: ReliefBucket, prop: ReturnType<typeof roadsideDrawing>, x: number, row: number): void {
    const base = skylineWorld(x, 0, 0);
    const a = skylineAngle(x);
    const nx = Math.sin(a);
    const nz = Math.cos(a);
    const tx = Math.cos(a);
    const tz = -Math.sin(a);
    const scale = FINALE_ROADSIDE_SCALE;
    for (const { tris, order, color, kind, edges } of prop) {
      const put = (px: number, py: number, back: number, shade: number): void => {
        const d = row + order * 0.01 - back;
        b.pos.push(base[0] + tx * px * scale + nx * d, py * scale, base[2] + tz * px * scale + nz * d);
        b.col.push(color.r, color.g, color.b);
        b.kind.push(kind);
        b.cx.push(x);
        b.shade.push(shade);
        b.alpha.push(1);
      };
      addCutout(b, tris, 0.12, put, edges);
    }
  }

  /** `override` >= 0 lights the whole city at that level (the credits); `motionAll` runs every motion. */
  update(t: number, reducedMotion: boolean, override: number, motionAll: number | null, burstA?: THREE.Vector4, burstB?: THREE.Vector4): void {
    this.uniforms.uT.value = t;
    this.uniforms.uRm.value = reducedMotion ? 1 : 0;
    this.uniforms.uOverride.value = override;
    const ua = this.uniforms.uBurstA.value as THREE.Vector4;
    const ub = this.uniforms.uBurstB.value as THREE.Vector4;
    if (burstA) ua.copy(burstA);
    else ua.set(0, 0, 0, 0);
    if (burstB) ub.copy(burstB);
    else ub.set(0, 0, 0, 0);
    this.models?.update(t, reducedMotion);
    const q = this.tmpQ;
    for (const m of this.movers) {
      let time: number | null = null;
      if (!reducedMotion) {
        if (motionAll !== null) time = motionAll;
        else {
          const pass = finalePassTime(m.cx, false);
          time = t > pass ? t - pass : null;
        }
      }
      const state = skylineMotionState(m.motion, time);
      m.glow.value = state.glow;
      q.setFromAxisAngle(m.normal, state.angleRad);
      const [node, mirror] = m.nodes;
      node.position.copy(m.rest).addScaledVector(m.tangent, state.dx);
      node.quaternion.copy(q);
      mirror.position.copy(node.position);
      mirror.quaternion.copy(q);
    }
  }

  dispose(): void {
    this.models?.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
  }
}

// ---------------------------------------------------------------------------------- the sky

/**
 * The evening sea under the finale's sky, and the sun that stands on its horizon. The sea mirrors the sky's own
 * colour blend (deeper water looks higher into the sky), dimmer the steeper the view. The Apple app uses the same
 * numbers.
 */
const SEA_GLSL = /* glsl */ `
  // the sky's colour at height h of the dome, lit at 'level'
  vec3 skyAt(float h, float level, vec3 c0, vec3 c1, vec3 c2, vec3 c3) {
    vec3 glowSky = c0;
    glowSky = mix(glowSky, c1, sm((h - uSkyH.x) / max(1e-4, uSkyH.y - uSkyH.x)));
    glowSky = mix(glowSky, c2, sm((h - uSkyH.y) / max(1e-4, uSkyH.z - uSkyH.y)));
    glowSky = mix(glowSky, c3, sm((h - uSkyH.z) / max(1e-4, uSkyH.w - uSkyH.z)));
    vec3 night = vec3(0.01, 0.022, 0.07);
    vec3 space = vec3(0.003, 0.006, 0.022);
    vec3 col = mix(glowSky * level, night, sm((h - uSkyH.w) / 0.14));
    return mix(col, space, sm((h - 0.3) / 0.45));
  }
  vec3 seaUnder(float depth, float swell, float level, vec3 c0, vec3 c1, vec3 c2, vec3 c3) {
    float ripple = (swell - 0.5) * 0.02;
    float share = 0.06 + 0.24 * (0.05 + 0.95 * pow(clamp(1.0 - depth, 0.0, 1.0), 4.0));
    return vec3(0.003, 0.012, 0.034) + skyAt(depth * 1.15 + 0.012 + ripple, level, c0, c1, c2, c3) * share;
  }
  // the sun: a soft disc with its middle on the horizon and a small halo. uSun: azimuth, radius, whether there is one.
  vec3 sunOnSky(vec3 col, float az, float up, float level) {
    if (uSun.z < 0.5) return col;
    float r = length(vec2(az - uSun.x, up)) / uSun.y;
    // pale gold in the middle to orange at the rim (the drawn sun's colours, in linear light)
    vec3 disc = mix(vec3(0.82, 0.62, 0.3), vec3(0.8, 0.4, 0.08), sm(r / 0.8));
    disc = mix(disc, vec3(0.75, 0.19, 0.04), sm((r - 0.7) / 0.3));
    col += vec3(1.0, 0.36, 0.08) * 0.14 * exp(-max(0.0, r - 1.0) * 3.6) * level;
    return mix(col, disc * (0.15 + 0.85 * level), (1.0 - smoothstep(0.94, 1.04, r)) * sm(level * 6.0));
  }
  // and the broken path of light under it, spreading toward the viewer
  vec3 sunPath(float az, float depth, float swell, float sparkle, float level) {
    if (uSun.z < 0.5) return vec3(0.0);
    float across = (az - uSun.x + (swell - 0.5) * 0.02) / (uSun.y * (0.75 + depth * 2.2));
    float broken = smoothstep(0.42, 0.86, swell * 0.55 + sparkle * 0.6);
    return vec3(1.0, 0.45, 0.1) * exp(-across * across) * exp(-depth * 6.0) * (0.12 + 0.75 * broken) * level;
  }
`;

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// The city's own sky as one seamless dome: the drawing's sky panels sampled at five points across
// the panorama and blended (no panel edges), lit by the same wave of light as the city, with a
// field of stars and an aurora on top (fractal noise, fbm, bent by more noise).
const SKY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uAurora;
  uniform vec3 uSkyC0[5];
  uniform vec3 uSkyC1[5];
  uniform vec3 uSkyC2[5];
  uniform vec3 uSkyC3[5];
  uniform vec4 uSkyH;
  uniform float uSpace;
  uniform float uT;
  uniform float uRm;
  uniform float uOverride;
  uniform float uRiseEnd;
  uniform float uWaveEnd;
  uniform vec3 uAuroraA;
  uniform vec3 uAuroraB;
  uniform vec4 uSun;
  uniform sampler2D uStrip;
  uniform vec4 uStripFx;
  varying vec3 vDir;
  float sm(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
  // whole numbers in, rounded: a compiler may fold a neighbour cell's "+ 1.0" into the product, and the last
  // bit of that decides the hash, which cut the aurora's curtains along a straight line
  float hash(vec3 p) { p = fract(floor(p + 0.5) * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash(vec3(i, 1.0)); float b = hash(vec3(i + vec2(1.0, 0.0), 1.0));
    float c = hash(vec3(i + vec2(0.0, 1.0), 1.0)); float d = hash(vec3(i + vec2(1.0, 1.0), 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float fbm(vec2 p) { float s = 0.0; float a = 0.5; for (int i = 0; i < 3; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
  ${SEA_GLSL}
  // what of the strip is its open sky, how much of the rest is added, and how much the gradient steps back for it
  const vec3 STRIP_FLOOR = vec3(0.07, 0.05, 0.16);
  const float STRIP_LIGHT = 0.14;
  const float STRIP_SHADE = 0.22;
  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, -0.2, 1.0);
    // which part of the panorama this direction is over (drawing units, 0..64)
    float xd = 32.0 + atan(d.x, -d.z) * 74.0;
    // behind the viewer (the opening flight looks all round) the two ends of the panorama meet half way
    float behind = abs(atan(d.x, -d.z));
    xd = mix(xd, 32.0, sm((behind - 1.2) / 1.6));
    float f = clamp(xd / 16.0, 0.0, 3.999);
    float w = sm(fract(f));
    vec3 c0 = uSkyC0[0];
    vec3 c1 = uSkyC1[0];
    vec3 c2 = uSkyC2[0];
    vec3 c3 = uSkyC3[0];
    for (int k = 0; k < 4; k++) {
      if (f >= float(k)) {
        c0 = mix(uSkyC0[k], uSkyC0[k + 1], w);
        c1 = mix(uSkyC1[k], uSkyC1[k + 1], w);
        c2 = mix(uSkyC2[k], uSkyC2[k + 1], w);
        c3 = mix(uSkyC3[k], uSkyC3[k + 1], w);
      }
    }
    // the wave of light reaches this part of the sky as it does the city below
    float pass = uRm > 0.5 ? uRiseEnd + 1.0 : uRiseEnd + (clamp(xd, -3.0, 67.0) + 3.0) / 70.0 * (uWaveEnd - uRiseEnd);
    float age = uT - pass;
    float level = age <= 0.0 ? 0.16 : 0.16 + 0.84 * sm(age / (uRm > 0.5 ? 3.6 : 1.2));
    level *= 1.0 - 0.3 * sm(uT - 14.0);
    if (uOverride >= 0.0) level = uOverride;
    level *= level;
    vec3 space = vec3(0.003, 0.006, 0.022);
    vec3 col = skyAt(h, level, c0, c1, c2, c3);
    float az = atan(d.x, -d.z);
    // the city's painted clouds, as light on the evening sky (their open sky adds nothing): mirrored round the circle, their horizon on this one, gone into night above.
    // uStripFx: from, width, repeats (0: none). Under the horizon the same picture, blurred, is in the water.
    float painted = 0.0;
    vec3 strip = vec3(0.0);
    if (uStripFx.z > 0.5) {
      float tri = abs(fract(az * uStripFx.z / 12.566370614) * 2.0 - 1.0);
      float up = abs(d.y);
      strip = texture2D(uStrip, vec2(uStripFx.x + uStripFx.y * tri, 0.745 * (1.0 - min(up / ${FINALE_SKY_TOP.toFixed(2)}, 1.0))), d.y < 0.0 ? 3.0 : 0.0).rgb;
      strip = max(strip - STRIP_FLOOR, 0.0) * STRIP_LIGHT * level;
      painted = 1.0 - smoothstep(${(FINALE_SKY_TOP * 0.45).toFixed(3)}, ${FINALE_SKY_TOP.toFixed(2)}, up);
    }
    if (uSpace > 0.5) {
      // in orbit there is no horizon: the glow fades away downwards instead of ending on a line
      col = mix(space, col, sm((d.y + 0.03) / 0.16));
    } else if (d.y >= 0.0) {
      col = sunOnSky(col * (1.0 - STRIP_SHADE * painted) + strip * painted * smoothstep(0.0, 0.09, d.y), az, d.y, level);
    } else {
      float depth = -d.y;
      float wt = uRm > 0.5 ? 0.0 : uTime;
      // Perspective-foreshortened ripples: fine near the horizon, wider swells below
      float wz = 1.0 / (depth + 0.04);
      float midBand = exp(-depth * 4.2);
      float swell = 0.5 + 0.5 * sin(wz * 1.15 - wt * 1.2 + sin(az * 6.0 + wt * 0.35) * 1.4);
      // fine glints, not broad patches: broad ones read as mud
      float sparkle = noise(vec2(az * 110.0 + sin(wz * 0.45 + wt * 0.4) * 0.8, wz * 1.6 - wt * 0.75));
      float glints = smoothstep(0.8, 0.97, sparkle) * (0.4 + 0.6 * swell);
      vec3 auroraRefl = mix(uAuroraA, uAuroraB, 0.45) * uAurora * 0.16 * midBand * (0.55 + 0.45 * swell);
      col = seaUnder(depth, swell, level, c0, c1, c2, c3)
        + c0 * level * 0.08 * midBand * glints
        + sunPath(az, depth, swell, sparkle, level)
        + auroraRefl;
      col += strip * painted * 0.4 * exp(-depth * 9.0);
    }
    // stars: soft round points at a jittered spot in each cell, warm or cool
    vec3 g = d * 260.0;
    vec3 cell = floor(g);
    vec3 off = fract(g) - 0.5 - (vec3(hash(cell + 7.0), hash(cell + 13.0), hash(cell + 21.0)) - 0.5) * 0.6;
    float star = step(0.9965, hash(cell)) * (1.0 - smoothstep(0.04, 0.3, length(off))) * (uSpace > 0.5 ? 1.0 : smoothstep(0.02, 0.2, h));
    float tw = 0.6 + 0.4 * sin(uTime * 2.0 + hash(cell + 3.0) * 40.0);
    vec3 tint = mix(vec3(1.0, 0.86, 0.7), vec3(0.75, 0.85, 1.0), hash(cell + 5.0));
    col += tint * star * tw * 1.3;
    // aurora curtains
    // aurora: thin folded ribbons with fine vertical rays, high over the city
    if (uAurora > 0.001 && d.y > 0.12 && d.y < 0.65) {
      float warp = fbm(vec2(az * 3.0 + uTime * 0.04, d.y * 2.0));
      float fold = abs(sin(az * 6.0 + warp * 5.0 + uTime * 0.15));
      float ribbon = pow(1.0 - fold, 5.0);
      float rays = 0.55 + 0.45 * noise(vec2(az * 140.0, uTime * 0.6));
      float base = 0.28 + 0.06 * sin(az * 3.0 + warp * 2.0);
      float band = smoothstep(base - 0.04, base + 0.02, d.y) * (1.0 - smoothstep(base + 0.04, base + 0.26, d.y));
      vec3 ac = mix(uAuroraA, uAuroraB, smoothstep(base, base + 0.22, d.y));
      // folded away before the line behind the viewer where its two ends meet
      col += ac * ribbon * rays * band * uAurora * 0.55 * (1.0 - smoothstep(2.4, 3.0, abs(az)));
    }
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** The drawing's sky, sampled at five points across the panorama: [foot colour, top colour]. */
/** The night sky colour a drawing's black sky top fades into. */
const NIGHT_HEX = 0x0b1640;

/**
 * The drawing's sky, sampled at five points across the panorama: each sample's stacked strips, low
 * to high, as four colours (the horizon glow, two bands, the top), and where the bands start as
 * directions on the dome (shared by all samples).
 */
export function skyStops(art: CityArt | null): { colors: [number, number, number, number][]; heights: [number, number, number, number] } {
  const colors: [number, number, number, number][] = [];
  let heights: [number, number, number, number] = [0, 0.03, 0.07, 0.13];
  let found = false;
  for (const x of [0, 16, 32, 48, 64]) {
    const strips: { p: SkylinePiece; lo: number; hi: number }[] = [];
    for (const p of art?.skyline ?? []) {
      if (!p.light || p.topColor === null) continue;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < p.tris.length; i += 2) {
        lo = Math.min(lo, p.tris[i]);
        hi = Math.max(hi, p.tris[i]);
      }
      if (x < lo - 0.5 || x > hi + 0.5) continue;
      const span = skylinePieceSpanY(p);
      strips.push({ p, lo: span.minY, hi: span.maxY });
    }
    strips.sort((a, b) => a.lo - b.lo);
    if (strips.length === 0) {
      colors.push([0x1e293b, 0x172554, 0x0f172a, NIGHT_HEX]);
      continue;
    }
    const top = (c: number | null): number => (c === null || c === 0x000000 ? NIGHT_HEX : c);
    const s0 = strips[0].p;
    const s1 = strips[1]?.p ?? null;
    const s2 = strips[2]?.p ?? null;
    const last = strips[strips.length - 1];
    colors.push([s0.color, s1 ? s1.color : top(s0.topColor), s2 ? s2.color : s1 ? top(s1.topColor) : top(s0.topColor), top(last.p.topColor)]);
    if (!found && strips.length >= 3) {
      // drawing units up the skyline, as directions seen from the dome's centre (about 55 away)
      heights = [strips[0].lo / 55, strips[1].lo / 55, strips[2].lo / 55, last.hi / 55];
      found = true;
    }
  }
  return { colors, heights };
}

// ---------------------------------------------------------------------------------- glowing points

const POINTS_VERT = /* glsl */ `
  attribute vec3 color;
  attribute float aAlpha;
  attribute float aSize;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    // a touch more colour than the drawing's pale pinks and golds, so sparks read as coloured
    vColor = max(mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.35), 0.0);
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = max(1.0, aSize * uScale / max(0.5, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const POINTS_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float r = length(c) * 2.0;
    if (r > 1.0) discard;
    float core = 1.0 - smoothstep(0.0, 1.0, r);
    gl_FragColor = vec4(vColor * (0.35 * core + 0.9 * (1.0 - smoothstep(0.0, 0.35, r))) * vAlpha, 1.0);
    #include <colorspace_fragment>
  }
`;

class GlowPoints {
  readonly points: THREE.Points;
  private readonly geo = new THREE.BufferGeometry();
  private readonly pos: Float32Array;
  private readonly col: Float32Array;
  private readonly alpha: Float32Array;
  private readonly size: Float32Array;
  private count = 0;
  readonly material: THREE.ShaderMaterial;

  constructor(private readonly max: number) {
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.alpha = new Float32Array(max);
    this.size = new Float32Array(max);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      vertexShader: POINTS_VERT,
      fragmentShader: POINTS_FRAG,
      uniforms: { uScale: { value: 400 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  begin(): void {
    this.count = 0;
  }

  add(x: number, y: number, z: number, c: THREE.Color, alpha: number, size: number): void {
    if (this.count >= this.max || alpha <= 0.004) return;
    const i = this.count++;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.col[i * 3] = c.r;
    this.col[i * 3 + 1] = c.g;
    this.col[i * 3 + 2] = c.b;
    this.alpha[i] = alpha;
    this.size[i] = size;
  }

  end(): void {
    this.geo.setDrawRange(0, this.count);
    for (const name of ['position', 'color', 'aAlpha', 'aSize']) {
      const attr = this.geo.getAttribute(name) as THREE.BufferAttribute;
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, Math.max(1, this.count) * attr.itemSize);
      attr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.geo.dispose();
    this.material.dispose();
  }
}

// ---------------------------------------------------------------------------------- glowing streaks (fireworks, rockets, stardust)

const STREAK_VERT = /* glsl */ `
  attribute vec3 aTail;
  attribute vec3 color;
  attribute vec2 aCorner;
  attribute vec2 aStyle;
  uniform vec2 uViewport;
  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vUv;
  void main() {
    vec4 clipH = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vec4 clipT = projectionMatrix * modelViewMatrix * vec4(aTail, 1.0);
    if (clipH.w <= 0.05 || clipT.w <= 0.05) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      vColor = vec3(0.0);
      vAlpha = 0.0;
      vUv = aCorner;
      return;
    }
    vec2 ndcH = clipH.xy / clipH.w;
    vec2 ndcT = clipT.xy / clipT.w;
    vec2 aspect = vec2(uViewport.x / max(1.0, uViewport.y), 1.0);
    vec2 dir = (ndcH - ndcT) * aspect;
    float len = length(dir);
    vec2 fwd = len > 0.0005 ? dir / len : vec2(1.0, 0.0);
    vec2 side = vec2(-fwd.y, fwd.x);
    vec4 clip = mix(clipT, clipH, aCorner.x);
    float ndcHalf = max(aStyle.y * projectionMatrix[1][1] / max(0.2, clip.w), 2.4 / max(1.0, uViewport.y));
    float capExt = (aCorner.x * 2.0 - 1.0) * ndcHalf;
    float widthScale = mix(0.42, 1.0, aCorner.x);
    vec2 offset = (fwd * capExt + side * aCorner.y * ndcHalf * widthScale) / aspect;
    gl_Position = vec4(clip.xy + offset * clip.w, clip.z, clip.w);
    vColor = max(mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.9), 0.0);
    vAlpha = aStyle.x;
    vUv = aCorner;
  }
`;

const STREAK_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying vec2 vUv;
  void main() {
    // a thin spark that swells toward its head inside a soft glow of its own colour
    float across = abs(vUv.y);
    float taper = mix(0.12, 1.0, vUv.x * vUv.x);
    float core = 1.0 - smoothstep(0.0, 0.42 * taper, across);
    float glow = (1.0 - smoothstep(0.0, 1.0, across)) * (1.0 - across) * taper;
    float tailFade = smoothstep(0.0, 0.7, vUv.x);
    float headCap = 1.0 - smoothstep(0.82, 1.0, vUv.x);
    float body = (glow * 0.6 + core * 0.9) * tailFade * headCap;
    float headDist = length(vec2((vUv.x - 0.86) * 8.0, vUv.y * 2.2));
    float tip = 1.0 - smoothstep(0.0, 1.0, headDist);
    vec3 col = vColor * (body + tip * 0.6) + mix(vColor, vec3(1.0, 0.95, 0.85), 0.3) * tip * 0.2;
    float energy = (body + tip) * vAlpha;
    if (energy < 0.004) discard;
    gl_FragColor = vec4(col * vAlpha, 1.0);
    #include <colorspace_fragment>
  }
`;

class GlowStreaks {
  readonly mesh: THREE.Mesh;
  private readonly geo = new THREE.BufferGeometry();
  private readonly head: Float32Array;
  private readonly tail: Float32Array;
  private readonly col: Float32Array;
  private readonly style: Float32Array;
  private count = 0;
  private prevCount = 0;
  readonly material: THREE.ShaderMaterial;

  constructor(private readonly max: number) {
    this.head = new Float32Array(max * 12);
    this.tail = new Float32Array(max * 12);
    this.col = new Float32Array(max * 12);
    this.style = new Float32Array(max * 8);
    const corner = new Float32Array(max * 8);
    const indices = new Uint16Array(max * 6);
    for (let i = 0; i < max; i++) {
      corner.set([0, -1, 0, 1, 1, -1, 1, 1], i * 8);
      const v = i * 4;
      indices.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], i * 6);
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.head, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aTail', new THREE.BufferAttribute(this.tail, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
    this.geo.setAttribute('aStyle', new THREE.BufferAttribute(this.style, 2).setUsage(THREE.DynamicDrawUsage));
    this.geo.setIndex(new THREE.BufferAttribute(indices, 1));
    this.material = new THREE.ShaderMaterial({
      vertexShader: STREAK_VERT,
      fragmentShader: STREAK_FRAG,
      uniforms: { uViewport: { value: new THREE.Vector2(1280, 720) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
  }

  begin(): void {
    this.count = 0;
  }

  add(x: number, y: number, z: number, px: number, py: number, pz: number, c: THREE.Color, alpha: number, halfWidth: number): void {
    if (this.count >= this.max || alpha <= 0.004) return;
    const i = this.count++;
    const p = i * 12;
    const s = i * 8;
    for (let k = 0; k < 4; k++) {
      const o = p + k * 3;
      this.head[o] = x;
      this.head[o + 1] = y;
      this.head[o + 2] = z;
      this.tail[o] = px;
      this.tail[o + 1] = py;
      this.tail[o + 2] = pz;
      this.col[o] = c.r;
      this.col[o + 1] = c.g;
      this.col[o + 2] = c.b;
      const so = s + k * 2;
      this.style[so] = alpha;
      this.style[so + 1] = halfWidth;
    }
  }

  end(): void {
    this.geo.setDrawRange(0, this.count * 6);
    if (this.count > 0 || this.prevCount > 0) {
      for (const name of ['position', 'aTail', 'color', 'aStyle']) {
        const attr = this.geo.getAttribute(name) as THREE.BufferAttribute;
        attr.clearUpdateRanges();
        attr.addUpdateRange(0, Math.max(1, this.count * 4) * attr.itemSize);
        attr.needsUpdate = true;
      }
    }
    this.prevCount = this.count;
  }

  dispose(): void {
    this.geo.dispose();
    this.material.dispose();
  }
}

// ---------------------------------------------------------------------------------- city signs & crystal path shaders

/** A city's sign (the large one of its show, and the ending's circling ones): its own colours, bright enough to bloom, and a cool glint. */
const ORBIT_VERT = /* glsl */ `
  attribute vec3 color;
  varying vec3 vColor;
  varying vec3 vNormalView;
  varying vec2 vFace;
  void main() {
    vColor = color;
    vNormalView = normalMatrix * normal;
    vFace = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ORBIT_FRAG = /* glsl */ `
  uniform float uGlint;
  uniform float uOpacity;
  uniform float uSolid;
  varying vec3 vColor;
  varying vec3 vNormalView;
  varying vec2 vFace;
  void main() {
    vec3 col = vColor * 1.42 + vec3(0.86, 0.94, 1.0) * uGlint * 1.35;
    // the large sign (signBadge.ts): a domed face under a light from up and left, one soft highlight, never white
    if (uSolid > 0.5) {
      // toward the viewer whichever way a drawing's triangles were wound
      vec3 n = normalize(vNormalView);
      if (n.z < 0.0) n = -n;
      n = normalize(n + vec3(vFace * 0.45, 0.0));
      vec3 key = normalize(vec3(-0.45, 0.6, 0.65));
      float wrap = max(0.0, (dot(n, key) + 0.5) / 1.5);
      float shine = pow(max(0.0, dot(n, normalize(key + vec3(0.0, 0.0, 1.0)))), 24.0);
      col = vColor * (0.22 + 1.15 * wrap * wrap) + vec3(1.0, 0.9, 0.75) * shine * 0.3 + vec3(0.86, 0.94, 1.0) * uGlint * 0.45;
      col = min(col, vec3(0.82));
    }
    gl_FragColor = vec4(col, uOpacity);
    #include <colorspace_fragment>
  }
`;

const PATH_VERT = /* glsl */ `
  varying float vU;
  varying float vRim;
  void main() {
    // along the tube, from the lower ledge to the upper
    vU = uv.x;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 vn = normalize(normalMatrix * normal);
    vRim = clamp(abs(dot(vn, normalize(-mv.xyz))), 0.0, 1.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const PATH_FRAG = /* glsl */ `
  uniform vec4 uPathFx;
  varying float vU;
  varying float vRim;
  void main() {
    float fill = uPathFx.x;
    float shimmer = uPathFx.y;
    float headGlow = uPathFx.z;
    float alpha = uPathFx.w;
    float lit = fill <= 0.001 ? 0.0 : (fill >= 0.999 ? 1.0 : 1.0 - smoothstep(fill - 0.08, fill + 0.02, vU));
    vec3 glass = vec3(0.75, 0.91, 1.0);
    // earned: #A7D8EC, brighter where it faces you; its crest #F3FAFF
    vec3 link = vec3(0.655, 0.847, 0.925) * (0.55 + 0.4 * vRim);
    float d = (vU - shimmer) * 6.5;
    float crest = exp(-d * d) * headGlow * (lit > 0.02 || abs(vU - fill) < 0.18 ? 1.0 : 0.0);
    vec3 col = mix(glass, link, lit) + vec3(0.953, 0.98, 1.0) * crest * 0.9;
    float a = mix(0.30, 1.0, clamp(lit + crest * 0.85, 0.0, 1.0)) * alpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------------------------- the fractal backdrop

// A Mandelbulb (power 8) in pale starlight blues and whites (#526C91 → #B5D8E8 → #F2FAFF, rays
// #DCEFFF), marched against the sky behind the finished molar: the grand finale's surprise. Distance estimate: 0.5 * log(r) * r / dr. Six iterations, 72 steps.
const BULB_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const BULB_FRAG = /* glsl */ `
  uniform vec3 uCamPos;
  uniform mat3 uCamRot;
  uniform float uTanHalf;
  uniform float uAspect;
  uniform vec3 uCenter;
  uniform float uRadius;
  uniform float uTime;
  uniform float uAlpha;
  uniform float uPower;
  varying vec2 vUv;
  mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
  mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
  float de(vec3 p, out float trap) {
    vec3 z = p; float dr = 1.0; float r = 0.0; trap = 10.0;
    for (int i = 0; i < 6; i++) {
      r = length(z);
      if (r > 2.0) break;
      float th = acos(clamp(z.y / max(r, 1e-6), -1.0, 1.0)) * uPower;
      float ph = atan(z.z, z.x) * uPower;
      float rp = pow(r, uPower - 1.0);
      dr = rp * uPower * dr + 1.0;
      float zr = rp * r;
      z = zr * vec3(sin(th) * cos(ph), cos(th), sin(th) * sin(ph)) + p;
      trap = min(trap, dot(z, z));
    }
    return 0.5 * log(max(r, 1e-6)) * r / dr;
  }
  void main() {
    if (uAlpha < 0.003) discard;
    vec2 ndc = vUv * 2.0 - 1.0;
    vec3 rd = normalize(uCamRot * vec3(ndc.x * uTanHalf * uAspect, ndc.y * uTanHalf, -1.0));
    vec3 ro = uCamPos - uCenter;
    // Tangent-plane coordinates round the fractal sun, for soft light rays behind the tooth
    vec3 toCenter = -ro;
    float centerDist = length(toCenter);
    vec3 centerDir = toCenter / max(centerDist, 0.001);
    float fwdDot = dot(rd, centerDir);
    if (fwdDot <= 0.05) discard;
    vec3 rayRight = normalize(cross(centerDir, vec3(0.0, 1.0, 0.0)));
    vec3 rayUp = cross(rayRight, centerDir);
    vec3 onPlane = rd / fwdDot - centerDir;
    float rx = dot(onPlane, rayRight) * centerDist / max(uRadius, 0.001);
    float ry = dot(onPlane, rayUp) * centerDist / max(uRadius, 0.001);
    float rad = length(vec2(rx, ry));
    if (rad > 2.35) discard;
    float ang = atan(ry, rx);
    // Slow colour breathing across slate blue, pale ice and starlight white
    float breath = 0.5 + 0.5 * sin(uTime * 0.65);
    float breath2 = 0.5 + 0.5 * cos(uTime * 0.42 + 1.1);
    float raysA = pow(max(0.0, 0.5 + 0.5 * sin(ang * 10.0 + uTime * 0.22)), 3.0);
    float raysB = pow(max(0.0, 0.5 + 0.5 * sin(ang * 16.0 - uTime * 0.14 + 1.3)), 4.0);
    float raysC = 0.5 + 0.5 * sin(ang * 6.0 + uTime * 0.09);
    float beams = (0.55 * raysA + 0.45 * raysB) * (0.65 + 0.35 * raysC);
    float rayReach = smoothstep(0.32, 0.85, rad) * (1.0 - smoothstep(0.95, 2.25, rad));
    float halo = exp(-rad * rad * 1.55) * (1.0 - smoothstep(1.5, 2.25, rad));
    vec3 rayTint = mix(vec3(0.863, 0.937, 1.0), vec3(0.949, 0.98, 1.0), breath);
    vec3 rayCol = rayTint * (halo * 0.30 + beams * rayReach * 0.52);
    float rayAlpha = clamp(halo * 0.34 + beams * rayReach * 0.42, 0.0, 0.75);
    // Bounding sphere for the Mandelbulb (rays outside skip raymarching entirely)
    float b = dot(ro, rd);
    float c = dot(ro, ro) - uRadius * uRadius;
    float disc = b * b - c;
    vec3 col = vec3(0.0);
    float a = 0.0;
    bool hit = false;
    if (disc >= 0.0) {
      float tNear = max(0.0, -b - sqrt(disc));
      float tFar = -b + sqrt(disc);
      mat3 spin = rotY(uTime * 0.35) * rotX(0.4 + sin(uTime * 0.2) * 0.2);
      float t = tNear;
      float trap = 0.0;
      float steps = 0.0;
      for (int i = 0; i < 72; i++) {
        vec3 p = spin * ((ro + rd * t) / uRadius * 1.2);
        float d = de(p, trap) * uRadius / 1.2;
        if (d < 0.002 * t) { hit = true; break; }
        t += d * 0.9;
        steps += 1.0;
        if (t > tFar) break;
      }
      float glow = steps / 72.0;
      if (hit) {
        // lit: a surface normal from the distance estimate, a key light, a rim, and the
        // marching steps as ambient occlusion (deep folds take more steps)
        vec3 p = spin * ((ro + rd * t) / uRadius * 1.2);
        float e = 0.0012 * t / uRadius;
        float tr;
        vec3 n = normalize(vec3(
          de(p + vec3(e, 0.0, 0.0), tr) - de(p - vec3(e, 0.0, 0.0), tr),
          de(p + vec3(0.0, e, 0.0), tr) - de(p - vec3(0.0, e, 0.0), tr),
          de(p + vec3(0.0, 0.0, e), tr) - de(p - vec3(0.0, 0.0, e), tr)));
        vec3 v = -normalize(spin * rd);
        vec3 l = normalize(spin * vec3(0.45, 0.8, 0.4));
        float diff = max(dot(n, l), 0.0);
        float rim = pow(max(1.0 - max(dot(n, v), 0.0), 0.0), 3.0);
        float spec = pow(max(dot(reflect(-l, n), v), 0.0), 24.0);
        float ao = 1.0 - glow;
        vec3 deepTone = mix(vec3(0.322, 0.424, 0.569), vec3(0.37, 0.47, 0.62), breath);
        vec3 midTone = vec3(0.71, 0.847, 0.91);
        vec3 brightTone = vec3(0.949, 0.98, 1.0);
        float k = clamp(trap * 0.6, 0.0, 1.0);
        vec3 base = k < 0.5 ? mix(deepTone, midTone, k * 2.0) : mix(midTone, brightTone, k * 2.0 - 1.0);
        vec3 rimTint = mix(vec3(0.863, 0.937, 1.0), vec3(1.0, 1.0, 1.0), breath2 * 0.24);
        vec3 innerLight = vec3(0.71, 0.847, 0.91) * glow * (0.12 + 0.14 * breath);
        col = base * (0.32 + 0.68 * diff) * (0.45 + 0.55 * ao) + rimTint * (0.34 * rim + 0.48 * spec) + innerLight;
        a = 1.0;
      } else {
        vec3 coronaTint = mix(vec3(0.71, 0.847, 0.91), vec3(0.863, 0.937, 1.0), breath);
        col = coronaTint * glow * glow * 0.48;
        a = glow;
      }
    }
    // premultiplied, over the starry sky of the opening: mostly solid where it hits (the night still
    // shows through a little), a soft breathing corona and sunbeams around it
    vec3 outRgb = hit ? col * 0.8 : (col * a + rayCol);
    float outA = hit ? 0.8 : clamp(a + rayAlpha * 0.35, 0.0, 1.0);
    gl_FragColor = vec4(outRgb * uAlpha, outA * uAlpha);
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------------------------- the stage

/** Each city's colour down the wormhole that leads to it (and starlight for the way to the Starlight Sparkle). */
const WORMHOLE_TINTS = [0xf87171, 0xc084fc, 0xf472b6, 0xfbbf24, 0x67e8f9] as const;
const WORMHOLE_TINT_ENDING = PRIZE_LOOK.starlight;

/**
 * The stardust swarm on the GPU: each mote's fixed parameters (STARDUST, stardustMote) sit in buffer
 * attributes built once; the vertex shader swims it (the same maths as stardustOffset and
 * stardustTwinkle), so a frame only sets its time, spread and opacity. Axis 1 is a cusp's school
 * (orbit on the chewing surface, bobbing out of it: x, z, y), axis 0 the tooth's upright swarm.
 */
const SWARM_VERT = /* glsl */ `
  attribute vec3 color;
  attribute vec4 aOrbit;
  attribute vec4 aPhase;
  attribute vec3 aShape;
  uniform float uTime;
  uniform float uSpread;
  uniform float uOpacity;
  uniform float uAxis;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float t = uTime;
    float phi = aPhase.x + aOrbit.y * t + ${STARDUST.surge.toFixed(4)} * sin(${STARDUST.surgeRate.toFixed(4)} * t + aPhase.y);
    vec3 p = vec3(aOrbit.x * cos(phi), aOrbit.z * sin(aOrbit.w * t + aPhase.z), aOrbit.x * sin(phi));
    float cx = cos(aShape.x);
    float sx = sin(aShape.x);
    p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
    float cy = cos(aShape.y);
    float sy = sin(aShape.y);
    p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy) * uSpread;
    vec3 local = uAxis > 0.5 ? vec3(p.x, p.z, p.y) : p;
    vec4 mv = modelViewMatrix * vec4(local, 1.0);
    float s = sin(${STARDUST.twinkleRate.toFixed(4)} * t + aPhase.w);
    vAlpha = uOpacity * (0.55 + 0.45 * s * s);
    vColor = color;
    float objScale = length(modelMatrix[0].xyz);
    gl_PointSize = max(1.0, aShape.z * ${(2 * STARDUST.moteSize).toFixed(4)} * objScale * uScale / max(0.3, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const SWARM_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0 || vAlpha < 0.004) discard;
    float glow = 1.0 - smoothstep(0.0, 1.0, r);
    float core = 1.0 - smoothstep(0.0, 0.3, r);
    gl_FragColor = vec4(vColor * (0.45 * glow * glow + 0.9 * core) * vAlpha, 1.0);
    #include <colorspace_fragment>
  }
`;

class StardustSwarm {
  readonly points: THREE.Points;
  private readonly uniforms: { uTime: { value: number }; uSpread: { value: number }; uOpacity: { value: number } };

  constructor(
    private readonly kind: StardustKind,
    axis: 0 | 1,
    scale: { value: number },
    track: (d: { dispose(): void }) => void
  ) {
    const n = kind.count;
    const orbit = new Float32Array(n * 4);
    const phase = new Float32Array(n * 4);
    const shape = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    stardustMotes(kind).forEach((m, k) => {
      orbit.set([m.r, m.w, m.bob, m.f], k * 4);
      phase.set([m.p1, m.p2, m.p3, m.p4], k * 4);
      shape.set([m.tiltX, m.tiltY, m.size], k * 3);
      c.setHex(STARDUST.colors[m.tint]);
      col.set([c.r, c.g, c.b], k * 3);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aOrbit', new THREE.BufferAttribute(orbit, 4));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 4));
    geo.setAttribute('aShape', new THREE.BufferAttribute(shape, 3));
    this.uniforms = { uTime: { value: 0 }, uSpread: { value: 1 }, uOpacity: { value: 0 } };
    const mat = new THREE.ShaderMaterial({
      vertexShader: SWARM_VERT,
      fragmentShader: SWARM_FRAG,
      uniforms: { ...this.uniforms, uAxis: { value: axis }, uScale: scale },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    track(geo);
    track(mat);
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 9;
    this.points.visible = false;
  }

  /** One frame: where the swim is (time), how far out it is (spread) and how bright (0 hides it). */
  set(time: number, spread: number, opacity: number): void {
    const a = opacity * this.kind.alpha;
    this.points.visible = a > 0.004;
    this.uniforms.uTime.value = time;
    this.uniforms.uSpread.value = spread;
    this.uniforms.uOpacity.value = a;
  }
}

/** A finish's school round its piece: Pristine a full one, Polished a few faint motes, Clean none. */
function schoolKind(finish: MolarFinish | undefined): StardustKind | null {
  return finish === 'pristine' ? STARDUST.pristine : finish === 'polished' ? STARDUST.polished : null;
}

function meshGeometry(m: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.positions, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(m.normals, 3));
  g.setIndex(m.indices);
  return g;
}

/**
 * A city's sign as a thin solid with its own colours, round 0,0, about one unit each way. Its sides
 * are a darker shade of each colour, or `wallColor` (a sign stamped into a piece: the groove).
 */
function emblemGeometry(emblem: readonly SkylinePiece[], depth: number, wallColor?: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const wall = wallColor === undefined ? null : hexColor(wallColor);
  emblem.forEach((piece, k) => {
    const c = hexColor(piece.color);
    const z = depth / 2 + k * 0.004;
    const t = piece.tris;
    for (let i = 0; i + 5 < t.length; i += 6) {
      for (const v of [0, 1, 2]) {
        pos.push(t[i + v * 2], t[i + v * 2 + 1], z);
        col.push(c.r, c.g, c.b);
        nor.push(0, 0, 1);
      }
    }
    for (const [x1, y1, x2, y2] of boundaryEdges(t)) {
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const nx = (y2 - y1) / len;
      const ny = -(x2 - x1) / len;
      for (const [x, y, zz] of [
        [x1, y1, z],
        [x2, y2, z],
        [x2, y2, -depth / 2],
        [x1, y1, z],
        [x2, y2, -depth / 2],
        [x1, y1, -depth / 2],
      ]) {
        pos.push(x, y, zz);
        if (wall) col.push(wall.r, wall.g, wall.b);
        else col.push(c.r * 0.6, c.g * 0.6, c.b * 0.6);
        nor.push(nx, ny, 0);
      }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** A finish as enamel (never metal): MOLAR_FINISH_ENAMEL, with an empty slot shown as Clean. */
function enamelMaterial(finish: MolarFinish, env: THREE.Texture | null, transparent = false): THREE.MeshPhysicalMaterial {
  const e = MOLAR_FINISH_ENAMEL[finish === 'empty' ? 'clean' : finish];
  return new THREE.MeshPhysicalMaterial({
    color: e.base,
    roughness: e.roughness,
    metalness: 0,
    clearcoat: e.clearcoat,
    clearcoatRoughness: e.clearcoatRoughness,
    emissiveIntensity: 0,
    envMap: env,
    envMapIntensity: 0.3,
    transparent,
  });
}

/**
 * A piece: a short enamel disc in its finish with the city's sign stamped on both faces (standing
 * just proud of the enamel, its sides the groove colour).
 */
function buildCoin(emblem: THREE.BufferGeometry, finish: MolarFinish, env: THREE.Texture | null, track: (d: { dispose(): void }) => void): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.CylinderGeometry(1, 1, 0.16, 48);
  body.rotateX(Math.PI / 2);
  const mat = enamelMaterial(finish, env);
  track(body);
  track(mat);
  g.add(new THREE.Mesh(body, mat));
  const reliefMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.5, envMap: env, emissive: 0x111111, side: THREE.DoubleSide });
  track(reliefMat);
  const front = new THREE.Mesh(emblem, reliefMat);
  front.scale.setScalar(0.62);
  front.position.z = 0.07;
  const back = new THREE.Mesh(emblem, reliefMat);
  back.scale.setScalar(0.62);
  back.position.z = -0.07;
  back.rotation.y = Math.PI;
  g.add(front, back);
  return g;
}

/** How bright the ship's soft glow is. */
const PROBE_GLOW = 0.45;

export class FinaleStage3D {
  private readonly climb: ReturnType<typeof finaleClimbStatus>;
  private renderer: THREE.WebGLRenderer | null = null;

  /** Set when a shader fails on its first draw (three reports it then, not on compile). */
  private shaderFailed = false;

  /**
   * Whether the 3D show can be drawn. The caller checks it every frame and switches to the 2D
   * show at the same moment if it turns false: a shader can fail on any first draw, including a
   * credit city built late in the ending.
   */
  get ok(): boolean {
    return this.renderer !== null && !this.shaderFailed && !this.contextLost;
  }

  /** The WebGL context was lost: the caller drops to the flat show (and may try 3D again next show). */
  private contextLost = false;
  private readonly onContextLost = (): void => {
    this.contextLost = true;
  };

  /**
   * The GPU stardust (FinaleStardustGpu), one simulation per part of the show, made and warmed up
   * here; empty when the device cannot run it, and given up for the rest of the show when the kill
   * switch latches. While it runs, the closed-form swarms stay hidden.
   */
  /** A plain list (not a Map), so a frame walks it without making an iterator. */
  private readonly gpuParts: FinaleStardustGpu[] = [];
  private gpuOn = false;
  private gpuLatched = false;
  private gpuVisible = false;
  private gpuTier: StardustTier | null = null;
  private gpuReason = '';
  /** Set while the stardust's shaders compile, so a failure there keeps the closed form, not the flat show. */
  private stardustCompiling = false;
  private stardustShaderFailed = false;
  /** The finger, handed in by the overlay: where it is on the canvas (CSS px), down or not, a tap waiting. */
  private touchDown = false;
  private touchX = 0;
  private touchY = 0;
  private tapPending = false;
  private touchFirst = true;
  private touchLastT = 0;
  private readonly touchRec: StardustTouch = new Float64Array([0, 0, 0, 0, 0, 0, 1, -100, 0, 0, 0, 0]);
  private readonly touchVel = [0, 0, 0];
  private readonly touchHit = [0, 0, 0];
  private readonly touchLastHit = [0, 0, 0];
  private readonly rayOut = new Float64Array(10);
  private readonly stardustPose: StardustPose = { position: [0, 0, 0], scale: 1, pitch: 0, yaw: 0 };
  private readonly stardustCam: StardustCamera = { pos: [0, 0, 0], right: [1, 0, 0], up: [0, 1, 0], forward: [0, 0, -1], tanHalf: 0.4, width: 1, height: 1 };
  private readonly poseMatrix = new THREE.Matrix4();
  private readonly poseEuler = new THREE.Euler();
  private readonly poseQuat = new THREE.Quaternion();
  private readonly posePos = new THREE.Vector3();
  private readonly poseScale = new THREE.Vector3();
  private lastW = 1;
  private lastH = 1;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 900);
  private probeGlow: THREE.SpriteMaterial | null = null;
  private readonly shipAt = new THREE.Vector3();
  private readonly shipTurn = new THREE.Quaternion();
  private readonly shipUp = new THREE.Vector3(0, 1, 0);
  private readonly tourNow: TourShot = { pos: [0, 0, 0], target: [0, 0, 0], roll: 0, fov: 0 };
  private readonly glow = new GlowPass();
  private env: THREE.Texture | null = null;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private readonly disposables: { dispose(): void }[] = [];
  private readonly track = (d: { dispose(): void }): void => {
    this.disposables.push(d);
  };

  private readonly skyUniforms = {
    uSun: { value: new THREE.Vector4() },
    uStrip: { value: null as THREE.Texture | null },
    uStripFx: { value: new THREE.Vector4() },
    uTime: { value: 0 },
    uAurora: { value: 0 },
    uSkyC0: { value: Array.from({ length: 5 }, () => new THREE.Color(0x1e293b)) },
    uSkyC1: { value: Array.from({ length: 5 }, () => new THREE.Color(0x172554)) },
    uSkyC2: { value: Array.from({ length: 5 }, () => new THREE.Color(0x0f172a)) },
    uSkyC3: { value: Array.from({ length: 5 }, () => new THREE.Color(0x0b1640)) },
    uSkyH: { value: new THREE.Vector4(0, 0.03, 0.07, 0.13) },
    uSpace: { value: 0 },
    uT: { value: 0 },
    uRm: { value: 0 },
    uOverride: { value: -1 },
    uRiseEnd: { value: T.riseEnd },
    uWaveEnd: { value: T.waveEnd },
    uAuroraA: { value: new THREE.Color(0x2dd4bf) },
    uAuroraB: { value: new THREE.Color(0xa78bfa) },
  };
  private skyFor = -2;
  /** Whether the credits city on screen had its painted evening as it appeared. */
  private creditPainted = false;
  private sunNow: FinaleSun | null = null;
  private readonly reliefs = new Map<number, CityRelief>();
  /** This city with its 3D models, for its own show; `reliefs` are the drawings, which the ending's credits show. */
  private standing: CityRelief | null = null;
  private readonly sparks = new GlowPoints(4000);
  private readonly streaks = new GlowStreaks(4500);
  private readonly water: THREE.Mesh;
  private readonly beads: THREE.InstancedMesh | null = null;
  private readonly balloons: THREE.Mesh[] = [];
  private readonly meteorLines: THREE.LineSegments | null = null;
  private readonly meteorPos = new Float32Array(12 * 6);
  /** Bonus shows share a camera slot with a campaign crew, while keeping their own art. */
  private readonly signIndex: number;
  private readonly emblemGeos = new Map<number, THREE.BufferGeometry>();
  /** The same signs with groove-coloured sides, as stamped on the pieces. */
  private readonly coinEmblemGeos = new Map<number, THREE.BufferGeometry>();
  /** This city's sign at the emblem burst: its emblem alone, large, with a soft light behind it. */
  private readonly sign: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly signGlow: THREE.Sprite;
  /** The sign's outline as points, and its main colour, for the shells that bloom into it. */
  private readonly outline: Float32Array;
  private readonly emblemColor = new THREE.Color();
  private readonly sparkWhite = new THREE.Color(1, 0.97, 0.9);
  private readonly orbitEmblems: THREE.Mesh[] = [];
  private readonly probe = new THREE.Group();
  private readonly coinRoot = new THREE.Group();
  private coinFor = -1;
  private readonly flyingRoot = new THREE.Group();
  private readonly flyingCoins: (THREE.Group | null)[] = [];
  /** 0: the molar shows its chewing surface; 1: it stands up to face you (the ending's face). */
  private faceTilt = 0;
  private readonly molar = new THREE.Group();
  private readonly molarFx = { value: new THREE.Vector4(0, -3, 0, 0) };
  /** The wormhole to the next city: its rings of Clean teeth with Polished accents. */
  private readonly wormholePorcelain: THREE.InstancedMesh;
  private readonly wormholeAccent: THREE.InstancedMesh;
  private disposed = false;
  private readonly canvasEl: HTMLCanvasElement;
  /** The molar's body: Clean enamel, or Pristine once every piece is Pristine and it has snapped. */
  private readonly molarBodyClean: THREE.MeshPhysicalMaterial;
  private readonly molarBodyPristine: THREE.MeshPhysicalMaterial;
  private readonly molarBody: THREE.Mesh;
  private readonly socketMat: THREE.MeshPhysicalMaterial;
  private readonly bezelMat: THREE.MeshStandardMaterial;
  private readonly cuspCoins: (THREE.Group | null)[] = [];
  private readonly mountain = new THREE.Group();
  private readonly mountainFx = { value: new THREE.Vector4(0, 0, 0, 0) };
  private readonly probeLocal = { value: new THREE.Vector4(0, 0, 0, 0) };
  private readonly mountainMat: THREE.MeshStandardMaterial;
  private readonly ledgeMeshes: THREE.Mesh[] = [];
  private readonly ledgeCoins: (THREE.Group | null)[] = [];
  /** A faint coin on each ledge still to earn, so the climb shows at a glance which cities are done. */
  private readonly ledgeGhosts: (THREE.Group | null)[] = [];
  private ghostAlpha = 1;
  private readonly pathMaterials: THREE.ShaderMaterial[] = [];
  private readonly ledgeLit: THREE.MeshStandardMaterial;
  private readonly ledgeDim: THREE.MeshStandardMaterial;
  private readonly bulb: THREE.Mesh;
  private readonly bulbMat: THREE.ShaderMaterial;
  private readonly glowSprite: THREE.Texture;
  private readonly coinGlow: THREE.Sprite;
  private readonly summitGlow: THREE.Sprite;
  /**
   * The stardust, made once: a school round each Pristine or Polished cusp (under the molar, so they
   * move and fade with it), one round the prize the probe holds up, and the finished tooth's big
   * swarm (upright, following the molar). Each frame only sets their time, spread and opacity.
   */
  private readonly cuspSchools: (StardustSwarm | null)[] = [];
  private readonly prizeSchool: StardustSwarm | null;
  private readonly toothSwarm: StardustSwarm | null;
  /** When each cusp's piece seats in the city's show and in the ending (null: already there). */
  private readonly citySeats: (number | null)[] = [];
  private readonly endingSeats: number[] = [];
  private readonly puffNow = { spread: 1, alpha: 1 };
  private readonly joinNow = { cusps: 1, tooth: 0, spread: 1 };
  private readonly moteNow = { x: 0, y: 0, alpha: 0, size: 0 };
  private readonly ribbonAt = [0, 0, 0];
  private readonly rays: THREE.Mesh;
  private readonly burstA = new THREE.Vector4();
  private readonly burstB = new THREE.Vector4();
  private readonly framingNow: FramingAdjust = { zoom: 1, lift: 0 };
  private readonly lensNow: FinaleLens = { pos: [0, 0, 0], target: [0, 0, 0], fov: 46 };
  private readonly summitBurst: Vec3 = [0, 0, 0];
  private readonly signNow: EmblemInstance = { x: 0, y: 0, z: 0, roll: 0, yaw: 0, scale: 0, alpha: 0, level: 0, glint: 0 };
  private readonly shapeNow: ShapedBurstState = { fade: 0, fly: 0, lag: 0, droop: 0, core: 0 };
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpE = new THREE.Euler();
  private readonly tmpS = new THREE.Vector3();
  private readonly tmpP = new THREE.Vector3();
  private readonly colA = new THREE.Color();
  private readonly colB = new THREE.Color();
  private readonly mixed = new THREE.Color();
  private readonly tmpV2 = new THREE.Vector2();

  private readonly quality: QualityTier;
  /** The city's own things falling through its ending, and the mist at the mountain's foot (not on low). */
  private drift: FinaleDrift | null = null;
  /** The models this ending stands, settled as it starts; null draws the drawing for the whole show. */
  private modelSource: FinaleModelSource | null = null;
  private ship: FinaleShip | null = null;
  /** The grand ending's credits: the city whose files are being read, those files, and the city that stands. */
  private creditsWanted = -1;
  private creditsKit: { index: number; kit: CityKit } | null = null;
  private creditsCity: { index: number; relief: CityRelief } | null = null;
  /** Set while the models' and the drift's shaders are tried, so a failure there keeps the drawing, not the flat show. */
  private modelsWarming = false;
  private modelsFailed = false;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly cities: (FinaleCity3D | null)[],
    private readonly worldIndex: number,
    private readonly finishes: readonly MolarFinish[],
    private reducedMotion: boolean,
    stardust: FinaleStardustOptions = { tier: null, parts: [] },
    look: FinaleLookOptions = {}
  ) {
    this.climb = finaleClimbStatus(look.campaign ?? finishes);
    const sign = SKYLINE_HOST_IDS.indexOf(cities[worldIndex]?.hostId ?? '');
    this.signIndex = sign < 0 ? worldIndex : sign;
    this.quality = look.quality ?? 'ultra';
    try {
      // the game's quality tier: no multisampling on Low (agy review OPT-08)
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.quality !== 'low', alpha: false, powerPreference: 'high-performance' });
    } catch {
      this.renderer = null;
    }
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    this.canvasEl = canvas;
    // Everything below is built even without WebGL, so the fields are always set; `ok` says
    // whether the show can be drawn this way.
    const r = this.renderer;
    if (r) {
      skipShaderLogs(r);
      r.debug.onShaderError = (gl, program, vertexShader, fragmentShader) => {
        if (this.stardustCompiling) {
          // the GPU stardust's own shaders: keep the closed-form swarm, not the flat show
          console.warn('[finale] GPU stardust shader failed, keeping the closed-form swarm', gl.getProgramInfoLog(program), shaderLog(gl, vertexShader), shaderLog(gl, fragmentShader));
          this.stardustShaderFailed = true;
          return;
        }
        if (this.modelsWarming) {
          console.warn('[finale] a model shader failed, keeping the drawing', gl.getProgramInfoLog(program), shaderLog(gl, vertexShader), shaderLog(gl, fragmentShader));
          this.modelsFailed = true;
          return;
        }
        console.error('[finale] shader failed, drawing the 2D show', gl.getProgramInfoLog(program));
        this.shaderFailed = true;
      };
      r.setClearColor(0x01030c, 1);
      r.outputColorSpace = THREE.SRGBColorSpace;
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = 1.05;
      const pmrem = new THREE.PMREMGenerator(r);
      const room = new RoomEnvironment();
      this.envTarget = pmrem.fromScene(room, 0.04);
      this.env = this.envTarget.texture;
      room.dispose();
      pmrem.dispose();
    }
    // As GlowPass.strengthFor: none on the low level, where the second draw of the show costs too much.
    this.glow.strength = this.quality === 'low' ? 0 : 0.7;

    // far: the sky dome
    const skyGeo = new THREE.SphereGeometry(400, 48, 24);
    const skyMat = new THREE.ShaderMaterial({ vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: this.skyUniforms, side: THREE.BackSide, depthWrite: false });
    this.track(skyGeo);
    this.track(skyMat);
    const sky = new THREE.Mesh(skyGeo, skyMat);
    // centred where the camera mostly is, so a direction on the dome lines up with the city below
    sky.position.set(0, 0, 60);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    this.scene.add(sky);

    // the dark water the city stands in, with its rippled reflection and horizon shimmer showing through
    const waterGeo = new THREE.CircleGeometry(420, 96);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.5, depthWrite: false });
    this.track(waterGeo);
    this.track(waterMat);
    this.water = new THREE.Mesh(waterGeo, waterMat);
    this.water.position.set(0, -0.02, -20);
    this.water.renderOrder = 1;
    this.scene.add(this.water);

    // lights for the solid things on the stage
    this.scene.add(new THREE.AmbientLight(0x8090b0, 0.5));
    const key = new THREE.DirectionalLight(0xfff2d6, 2.2);
    key.position.set(-8, 20, 30);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x67e8f9, 1.1);
    rim.position.set(14, 6, -10);
    this.scene.add(rim);

    this.scene.add(this.sparks.points);
    this.scene.add(this.streaks.mesh);

    // Credits visit all five shows. A single victory only needs its own props and shaders.
    // Prepare them even under Reduce Motion in case the player switches it off mid-show.
    const show = cities[worldIndex]?.plan.show;
    if (look.withEnding || show === 'beads') {
      const beadGeo = new THREE.SphereGeometry(0.2, 10, 8);
      const beadMat = new THREE.MeshStandardMaterial({ metalness: 0.4, roughness: 0.3, envMap: this.env });
      this.track(beadGeo);
      this.track(beadMat);
      this.beads = new THREE.InstancedMesh(beadGeo, beadMat, 60);
      this.beads.count = 0;
      this.beads.frustumCulled = false;
      this.scene.add(this.beads);
    }
    if (look.withEnding || show === 'balloons') {
      const cloth = new THREE.MeshStandardMaterial({ roughness: 0.6, vertexColors: true, side: THREE.DoubleSide });
      // lit a little from inside, by its burner
      cloth.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor * 0.35;');
      };
      this.track(cloth);
      // late in their flight all of them are up
      for (const { color, color2 } of finaleBalloons(60)) {
        const geometry = finaleBalloonGeometry(color, color2);
        this.track(geometry);
        const g = new THREE.Mesh(geometry, cloth);
        g.visible = false;
        this.balloons.push(g);
        this.scene.add(g);
      }
    }
    if (look.withEnding || show === 'meteors') {
      const meteorGeo = new THREE.BufferGeometry();
      meteorGeo.setAttribute('position', new THREE.BufferAttribute(this.meteorPos, 3).setUsage(THREE.DynamicDrawUsage));
      const meteorCol = new Float32Array(12 * 6);
      for (let i = 0; i < 12; i++) meteorCol.set([1, 1, 1, 0, 0, 0], i * 6);
      meteorGeo.setAttribute('color', new THREE.BufferAttribute(meteorCol, 3));
      const meteorMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      this.track(meteorGeo);
      this.track(meteorMat);
      this.meteorLines = new THREE.LineSegments(meteorGeo, meteorMat);
      this.meteorLines.frustumCulled = false;
      this.scene.add(this.meteorLines);
      this.meteorLines.visible = false;
    }

    // a soft round glow, for sprites
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = glowCanvas.height = 64;
    const gc = glowCanvas.getContext('2d');
    if (gc) {
      const grad = gc.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.35, 'rgba(255,255,255,0.35)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      gc.fillStyle = grad;
      gc.fillRect(0, 0, 64, 64);
    }
    this.glowSprite = new THREE.CanvasTexture(glowCanvas);
    this.track(this.glowSprite);
    const sprite = (color: number): THREE.Sprite => {
      const m = new THREE.SpriteMaterial({ map: this.glowSprite, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      this.track(m);
      const s = new THREE.Sprite(m);
      s.renderOrder = 9;
      return s;
    };

    // the probe: the game's own HYDRA-1 craft (nose toward +x), its two sonic rings turning
    const hullGeo = buildHydraHullGeometry();
    const hullMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.3, envMap: this.env, envMapIntensity: 1.2 });
    const ringAGeo = buildSonicRingGeometry(0.27, 12, 0x22d3ee, 0x67e8f9);
    const ringBGeo = buildSonicRingGeometry(0.16, 8, 0x0ea5e9, 0xa5f3fc);
    const ringMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const coreGeo = new THREE.IcosahedronGeometry(0.11, 1);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x5eead4, toneMapped: false });
    const domeGeo = new THREE.SphereGeometry(0.36, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    domeGeo.scale(1.25, 0.9, 0.92);
    const domeMat = new THREE.MeshPhysicalMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.35, roughness: 0.05, clearcoat: 1, envMap: this.env, depthWrite: false });
    for (const d of [hullGeo, hullMat, ringAGeo, ringBGeo, ringMat, coreGeo, coreMat, domeGeo, domeMat]) this.track(d);
    const craft = new THREE.Group();
    craft.name = 'craft';
    craft.add(new THREE.Mesh(hullGeo, hullMat));
    for (const [geo, name] of [
      [ringAGeo, 'ringA'],
      [ringBGeo, 'ringB'],
    ] as const) {
      const ring = new THREE.Mesh(geo, ringMat);
      ring.name = name;
      ring.position.set(-0.78, 0.02, 0);
      craft.add(ring);
    }
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.set(0.24, 0.3, 0);
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.set(0.24, 0.2, 0);
    const thruster = sprite(0x5eead4);
    thruster.position.set(-0.95, 0.02, 0);
    thruster.scale.setScalar(1.6);
    craft.add(core, dome, thruster);
    // its 3D model instead, when the stage has it in memory
    this.ship = this.renderer ? finaleShip(this.quality, undefined, look.compactHull) : null;
    this.showShip(craft);
    if (this.signIndex >= FINALE_HOST_IDS.length) {
      const wings = hydraIIMesh(false, look.inlays);
      wings.visible = true;
      wings.renderOrder = 10;
      this.track(wings.material);
      this.track(wings.geometry);
      craft.add(wings);
    }
    const probeGlow = sprite(0x5eead4);
    probeGlow.scale.setScalar(3.4);
    (probeGlow.material as THREE.SpriteMaterial).opacity = PROBE_GLOW;
    this.probeGlow = probeGlow.material as THREE.SpriteMaterial;
    this.probe.add(craft, probeGlow);
    this.probe.visible = false;
    this.scene.add(this.probe);

    // the piece's glow (in its finish's light colour) and the turning rays behind it while the
    // probe holds it up
    this.coinGlow = sprite(MOLAR_FINISH_GLOW.clean.color);
    this.coinGlow.visible = false;
    this.scene.add(this.coinGlow);
    // the stardust (see StardustSwarm): the held prize's school, the cusps' (with the molar below)
    // and the finished tooth's swarm, all built now
    const pointScale = this.sparks.material.uniforms.uScale as { value: number };
    const prizeKind = schoolKind(finishes[worldIndex]);
    this.prizeSchool = prizeKind ? new StardustSwarm(prizeKind, 1, pointScale, this.track) : null;
    if (this.prizeSchool) this.scene.add(this.prizeSchool.points);
    const complete = finishes.length === CAMPAIGN_PIECES && finishes.every((f) => f !== 'empty');
    const allPristine = complete && finishes.every((f) => f === 'pristine');
    this.toothSwarm = complete ? new StardustSwarm(allPristine ? STARDUST.tooth : STARDUST.toothMixed, 0, pointScale, this.track) : null;
    if (this.toothSwarm) this.scene.add(this.toothSwarm.points);
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      this.citySeats.push(i === worldIndex ? FINALE_TIMES.slot : null);
      this.endingSeats.push(ENDING_TIMES.firstPiece + i * ENDING_TIMES.pieceGap + ENDING_TIMES.pieceFlight);
    }
    this.scene.add(this.coinRoot);
    this.scene.add(this.flyingRoot);
    // rays that fade out along their length
    const rayGeo = new THREE.BufferGeometry();
    const rayPos: number[] = [];
    const rayCol: number[] = [];
    for (let k = 0; k < 12; k++) {
      const a = (Math.PI * 2 * k) / 12;
      const w = 0.07;
      rayPos.push(0, 0, 0, Math.cos(a - w), Math.sin(a - w), 0, Math.cos(a + w), Math.sin(a + w), 0);
      rayCol.push(1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 0);
    }
    rayGeo.setAttribute('position', new THREE.Float32BufferAttribute(rayPos, 3));
    rayGeo.setAttribute('color', new THREE.Float32BufferAttribute(rayCol, 4));
    const rayMat = new THREE.MeshBasicMaterial({ color: PRIZE_LOOK.rays, vertexColors: true, transparent: true, opacity: PRIZE_LOOK.raysPeak, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.track(rayGeo);
    this.track(rayMat);
    this.rays = new THREE.Mesh(rayGeo, rayMat);
    this.rays.visible = false;
    this.rays.renderOrder = 8;
    this.scene.add(this.rays);

    // the Starlight Sparkle: an enamel crown on two roots, a socket in each cusp for its piece
    const molarGeo = meshGeometry(prizeMolarMesh());
    const rootGeos = [meshGeometry(molarRootMesh(-1)), meshGeometry(molarRootMesh(1))];
    this.track(molarGeo);
    for (const g of rootGeos) this.track(g);
    // Clean enamel while it assembles (and for a tooth of mixed pieces): a little warmth on its
    // shaded side, a cool pulse as a piece clicks in, and the light sweeping across it on snap.
    this.molarBodyClean = enamelMaterial('clean', this.env, true);
    this.molarBodyClean.customProgramCacheKey = () => 'molar-clean-v1';
    this.molarBodyClean.onBeforeCompile = (shader) => {
      shader.uniforms.uMolarFx = this.molarFx;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMolarLocal;\nvarying vec3 vMolarWorld;\nvarying vec3 vMolarNormal;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvMolarLocal = position;\nvMolarWorld = (modelMatrix * vec4(position, 1.0)).xyz;\nvMolarNormal = normalize(mat3(modelMatrix) * normal);'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uMolarFx;\nvarying vec3 vMolarLocal;\nvarying vec3 vMolarWorld;\nvarying vec3 vMolarNormal;')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            vec3 wn = normalize(vMolarNormal);
            vec3 V = normalize(cameraPosition - vMolarWorld);
            vec3 keyDir = normalize(vec3(-8.0, 20.0, 30.0));
            float NdotV = clamp(dot(wn, V), 0.0, 1.0);
            float rim = pow(max(0.0, 1.0 - NdotV), 2.2);
            float shaded = pow(clamp(1.0 - max(dot(wn, keyDir), 0.0), 0.0, 1.0), 1.6);
            // a little warmth on the shaded side, kept low so the enamel keeps its shading
            vec3 glow = vec3(0.30, 0.20, 0.12) * shaded * 0.06;
            // a cool pulse (#DCEFFF) as a piece clicks in
            glow += vec3(0.716, 0.863, 1.0) * uMolarFx.x * (0.04 + 0.12 * rim);
            // the snap's light sweeping across (#F3FAFF, at most 0.12)
            float sweepCoord = vMolarLocal.x * 0.78 + vMolarLocal.y * 0.52 + vMolarLocal.z * 0.25;
            float sd = sweepCoord - uMolarFx.y;
            glow += vec3(0.896, 0.955, 1.0) * exp(-sd * sd * 14.0) * uMolarFx.z * 0.12;
            totalEmissiveRadiance += glow;
          }`
        );
    };
    // Pristine enamel after an all-Pristine snap: a faint cool edge light (#DCEFFF x 0.06) and the
    // same sweep (#F3FAFF x 0.12).
    this.molarBodyPristine = enamelMaterial('pristine', this.env, true);
    this.molarBodyPristine.customProgramCacheKey = () => 'molar-pristine-v1';
    this.molarBodyPristine.onBeforeCompile = (shader) => {
      shader.uniforms.uMolarFx = this.molarFx;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMolarLocal;\nvarying vec3 vMolarWorld;\nvarying vec3 vMolarNormal;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvMolarLocal = position;\nvMolarWorld = (modelMatrix * vec4(position, 1.0)).xyz;\nvMolarNormal = normalize(mat3(modelMatrix) * normal);'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uMolarFx;\nvarying vec3 vMolarLocal;\nvarying vec3 vMolarWorld;\nvarying vec3 vMolarNormal;')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            vec3 wn = normalize(vMolarNormal);
            vec3 V = normalize(cameraPosition - vMolarWorld);
            float NdotV = clamp(dot(wn, V), 0.0, 1.0);
            float rim = pow(max(0.0, 1.0 - NdotV), 2.6);
            float sweepCoord = vMolarLocal.x * 0.78 + vMolarLocal.y * 0.52 + vMolarLocal.z * 0.25;
            float sd = sweepCoord - uMolarFx.y;
            vec3 sweep = vec3(0.896, 0.955, 1.0) * exp(-sd * sd * 24.0) * uMolarFx.z * 0.12;
            vec3 edge = vec3(0.716, 0.863, 1.0) * rim * 0.06;
            totalEmissiveRadiance += sweep + edge;
          }`
        );
    };
    this.track(this.molarBodyClean);
    this.track(this.molarBodyPristine);
    this.molarBody = new THREE.Mesh(molarGeo, this.molarBodyClean);
    this.molar.add(this.molarBody);
    for (const g of rootGeos) {
      const root = new THREE.Mesh(g, this.molarBodyClean);
      root.name = 'root';
      this.molar.add(root);
    }
    // each socket: a dark recess with a matte lip
    const socketGeo = new THREE.CylinderGeometry(1, 1, 0.12, 40);
    socketGeo.rotateX(Math.PI / 2);
    const bezelGeo = new THREE.TorusGeometry(1, 0.09, 10, 48);
    this.socketMat = new THREE.MeshPhysicalMaterial({ color: PRIZE_LOOK.recess, roughness: 0.18, clearcoat: 1, envMap: this.env, transparent: true });
    this.bezelMat = new THREE.MeshStandardMaterial({ color: PRIZE_LOOK.crownEdge, metalness: 0, roughness: 0.7, envMap: this.env, envMapIntensity: 0.5, transparent: true });
    for (const d of [socketGeo, bezelGeo, this.socketMat, this.bezelMat]) this.track(d);
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      const top = molarCuspTop(i);
      const r = PRIZE_MOLAR.cuspRadius * 0.98;
      const socket = new THREE.Mesh(socketGeo, this.socketMat);
      socket.position.set(top[0], top[1], top[2] - 0.02);
      socket.scale.setScalar(r);
      const bezel = new THREE.Mesh(bezelGeo, this.bezelMat);
      bezel.position.set(top[0], top[1], top[2] + 0.012);
      bezel.scale.setScalar(r * 1.04);
      this.molar.add(socket, bezel);
      // a Pristine or Polished piece's school swims just above it
      const kind = schoolKind(finishes[i]);
      const school = kind ? new StardustSwarm(kind, 1, pointScale, this.track) : null;
      if (school) {
        school.points.position.set(top[0], top[1], top[2] + STARDUST.cuspLift);
        this.molar.add(school.points);
      }
      this.cuspSchools.push(school);
      this.cuspCoins.push(null);
    }
    this.molar.visible = false;
    this.scene.add(this.molar);

    // the GPU stardust, made and warmed up now, before the show: all of its parts or none
    if (r && stardust.tier && stardust.parts.length) {
      const probe = probeStardustGpu(r);
      if (probe.type === null) this.gpuReason = probe.reason;
      else {
        for (const part of stardust.parts) {
          this.stardustCompiling = true;
          try {
            const gpu = new FinaleStardustGpu(r, part, worldIndex, finishes, reducedMotion, stardust.tier, probe.type, pointScale, this.camera, this.signIndex);
            if (gpu.ok && !this.stardustShaderFailed) this.gpuParts.push(gpu);
            else {
              gpu.dispose();
              this.gpuReason = 'warm-up failed';
            }
          } catch (err) {
            this.gpuReason = `failed (${String(err).slice(0, 60)})`;
          } finally {
            this.stardustCompiling = false;
          }
        }
        if (this.gpuParts.length !== stardust.parts.length) {
          for (const g of this.gpuParts) g.dispose();
          this.gpuParts.length = 0;
        } else {
          for (const g of this.gpuParts) this.scene.add(g.points);
          this.gpuTier = stardust.tier;
          this.gpuReason = probe.reason;
        }
      }
    } else if (!stardust.tier) {
      this.gpuReason = 'tier: closed form';
    }

    // the wormhole to the next city: rings of little Clean teeth, every third one Polished, crowns
    // pointing in (finale3d.ts places every tooth; the window at the far end is drawn by the 2D layer).
    // A faint light of their own keeps them readable in the dark tunnel.
    const toothGeo = meshGeometry(wormholeToothMesh());
    const toothPorcelain = enamelMaterial('clean', this.env);
    toothPorcelain.emissive.setHex(0xffffff);
    toothPorcelain.emissiveIntensity = 0.16;
    const toothAccent = enamelMaterial('polished', this.env);
    toothAccent.emissive.setHex(0xffffff);
    toothAccent.emissiveIntensity = 0.16;
    for (const d of [toothGeo, toothPorcelain, toothAccent]) this.track(d);
    // the mouth, the tunnel's rings and the ring round the window
    const maxTeeth = WORMHOLE.teeth * (WORMHOLE.rings + 2);
    this.wormholePorcelain = new THREE.InstancedMesh(toothGeo, toothPorcelain, maxTeeth);
    this.wormholeAccent = new THREE.InstancedMesh(toothGeo, toothAccent, maxTeeth);
    for (const m of [this.wormholePorcelain, this.wormholeAccent]) {
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(m);
    }
    // the porcelain teeth take on the next city's colour toward the far end of the tunnel
    this.wormholePorcelain.setColorAt(0, new THREE.Color(1, 1, 1));
    this.wormholePorcelain.instanceColor?.setUsage(THREE.DynamicDrawUsage);

    // each city's sign as it is stamped into its piece (the ledges' faint coins below need them now)
    cities.forEach((city, i) => {
      if (!city) return;
      const stamped = emblemGeometry(solidSign(i === worldIndex ? this.signIndex : i, city.art.emblem), 0.14, PRIZE_LOOK.groove);
      this.track(stamped);
      this.coinEmblemGeos.set(i, stamped);
    });

    // the mountain: a spire of hexagonal crystal columns, deep teal below and pale ice-blue at the peak
    const columns = mountainColumns();
    const prism = new THREE.CylinderGeometry(1, 1, 1, 6, 1);
    const pn = prism.getAttribute('normal');
    const shade = new Float32Array(pn.count * 3);
    for (let i = 0; i < pn.count; i++) {
      const ny = pn.getY(i);
      shade.fill(ny > 0.9 ? 1 : ny < -0.9 ? 0.3 : 0.6, i * 3, i * 3 + 3);
    }
    prism.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    // the room's reflections kept low: higher, the glow pass burned the pale summit out to a white patch
    this.mountainMat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.32, metalness: 0.1, envMap: this.env, envMapIntensity: 0.45, transparent: true });
    this.mountainMat.customProgramCacheKey = () => 'mountain-crystal-v1';
    this.mountainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uMountainFx = this.mountainFx;
      shader.uniforms.uProbeLocal = this.probeLocal;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMountLocal;\nvarying vec3 vMountWorld;\nvarying vec3 vMountNormal;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec4 mLocal = instanceMatrix * vec4(position, 1.0);
            vMountLocal = mLocal.xyz;
            vMountWorld = (modelMatrix * mLocal).xyz;
          #else
            vMountLocal = position;
            vMountWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          #endif
          vMountNormal = normalize(mat3(modelMatrix) * normal);`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uMountainFx;\nuniform vec4 uProbeLocal;\nvarying vec3 vMountLocal;\nvarying vec3 vMountWorld;\nvarying vec3 vMountNormal;')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            vec3 lp = vMountLocal;
            vec3 wn = normalize(vMountNormal);
            vec3 V = normalize(cameraPosition - vMountWorld);
            float hFrac = clamp((lp.y + 1.1) / 1.6, 0.0, 1.0);
            float NdotV = clamp(abs(dot(wn, V)), 0.0, 1.0);
            float fresnel = pow(max(0.0, 1.0 - NdotV), 2.2);
            float topFace = smoothstep(0.65, 0.95, wn.y);
            float breathe = uMountainFx.y > 0.5 ? 0.5 : 0.5 + 0.5 * sin(uMountainFx.x * 1.6 - lp.y * 5.0 + lp.x * 2.5);
            vec3 deepGlow = vec3(0.05, 0.36, 0.52);
            vec3 midGlow = vec3(0.14, 0.62, 0.72);
            vec3 topGlow = vec3(0.725, 0.855, 0.918);
            vec3 cCol = hFrac < 0.55
              ? mix(deepGlow, midGlow, hFrac / 0.55)
              : mix(midGlow, topGlow, smoothstep(0.55, 0.95, hFrac));
            vec3 inner = cCol * (0.11 + 0.28 * fresnel + 0.09 * breathe) * (1.0 - 0.35 * topFace);
            inner += cCol * topFace * (0.07 + 0.14 * hFrac);
            vec3 dp = lp - vec3(0.0, 0.5, 0.0);
            float peakGlow = exp(-dot(dp, dp) * 3.8);
            inner += vec3(0.863, 0.937, 1.0) * peakGlow * (0.24 + 0.45 * uMountainFx.z);
            vec3 pp = lp - uProbeLocal.xyz;
            float probeCatch = exp(-dot(pp, pp) * 14.0) * uProbeLocal.w;
            inner += vec3(0.25, 0.92, 0.82) * probeCatch * 0.42;
            totalEmissiveRadiance += inner;
          }`
        );
    };
    this.track(prism);
    this.track(this.mountainMat);
    const spire = new THREE.InstancedMesh(prism, this.mountainMat, columns.length);
    // Let the crew take the last city's colour up the mountain. Only the bonus climbs change.
    const shades: Record<string, number[]> = {
      geyser_reef: [0x062d58, 0x13b09d, 0xdefff1],
      prism_vault: [0x281644, 0x9552db, 0xffddfb],
      lantern_canals: [0x360f46, 0xe26638, 0xffefba],
    };
    const ramp = shades[cities[worldIndex]?.hostId ?? ''] ?? [0x1e1b4b, 0x0e7490, PRIZE_LOOK.summitCrystal];
    const [deep, sea, ivory] = ramp.map((hex) => new THREE.Color(hex));
    const bottom = MOUNTAIN_3D.footY - 0.3;
    columns.forEach((c, i) => {
      const height = c.top - bottom;
      this.tmpP.set(c.x, bottom + height / 2, c.z);
      this.tmpS.set(c.radius, height, c.radius);
      this.tmpQ.identity();
      this.tmpM.compose(this.tmpP, this.tmpQ, this.tmpS);
      spire.setMatrixAt(i, this.tmpM);
      const f = c.height;
      const col = f < 0.55 ? deep.clone().lerp(sea, f / 0.55) : sea.clone().lerp(ivory, smooth01((f - 0.55) / 0.35));
      // a few crystals catch the light
      if (((i * 2654435761) >>> 0) % 17 === 0) col.multiplyScalar(1.7);
      spire.setColorAt(i, col);
    });
    spire.instanceMatrix.needsUpdate = true;
    if (spire.instanceColor) spire.instanceColor.needsUpdate = true;
    this.mountain.add(spire);
    // climbed: pale enamel with a faint cool light of its own
    this.ledgeLit = new THREE.MeshStandardMaterial({ color: PRIZE_LOOK.ledge, emissive: PRIZE_LOOK.ledgeGlow, emissiveIntensity: 0.1, metalness: 0, roughness: 0.5, envMap: this.env, envMapIntensity: 0.3 });
    // under a full key light the pale enamel burnt to plain white
    this.ledgeLit.color.multiplyScalar(LEDGE_TONE);
    // not yet climbed: faint glass, so the way up shows without looking like pipes
    this.ledgeDim = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.2, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false });
    this.track(this.ledgeLit);
    this.track(this.ledgeDim);
    const ledgeGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.05, 6);
    this.track(ledgeGeo);
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      const l = ledge3D(i);
      const m = new THREE.Mesh(ledgeGeo, this.ledgeDim);
      m.position.set(l[0], l[1] - 0.085, l[2]);
      this.ledgeMeshes.push(m);
      this.mountain.add(m);
      this.ledgeCoins.push(null);
      // built now, not mid-show; only where another city is still to clean
      const ghost = i !== worldIndex && (finishes[i] ?? 'empty') === 'empty' ? this.coinGroup(i, 'clean') : null;
      if (ghost) {
        setOpacity(ghost, LEDGE_GHOST);
        const p = ledge3D(i);
        ghost.position.set(p[0] + (p[0] < 0 ? -0.17 : 0.17), p[1] + 0.02, p[2] + 0.02);
        this.mountain.add(ghost);
      }
      this.ledgeGhosts.push(ghost);
    }
    const stops = [ledge3D(-1), ...Array.from({ length: CAMPAIGN_PIECES }, (_, i) => ledge3D(i)), ledge3D(CAMPAIGN_PIECES)];
    for (let k = 0; k + 1 < stops.length; k++) {
      const points = climbStretch(stops[k], stops[k + 1], columns).map((p) => new THREE.Vector3(...p));
      const pathGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), CLIMB_PATH.steps, CLIMB_PATH.radius, 6);
      this.track(pathGeo);
      const pm = new THREE.ShaderMaterial({
        vertexShader: PATH_VERT,
        fragmentShader: PATH_FRAG,
        uniforms: { uPathFx: { value: new THREE.Vector4(0, 0, 0, 1) } },
        transparent: true,
        depthWrite: false,
      });
      this.track(pm);
      this.pathMaterials.push(pm);
      const m = new THREE.Mesh(pathGeo, pm);
      m.renderOrder = 6;
      this.mountain.add(m);
    }
    this.summitGlow = sprite(PRIZE_LOOK.starlight);
    this.summitGlow.visible = false;
    this.scene.add(this.summitGlow);
    this.mountain.visible = false;
    this.scene.add(this.mountain);

    // the fractal behind the finished molar (grand finale)
    const bulbGeo = new THREE.PlaneGeometry(2, 2);
    this.bulbMat = new THREE.ShaderMaterial({
      vertexShader: BULB_VERT,
      fragmentShader: BULB_FRAG,
      uniforms: {
        uCamPos: { value: new THREE.Vector3() },
        uCamRot: { value: new THREE.Matrix3() },
        uTanHalf: { value: 0.4 },
        uAspect: { value: 1.6 },
        uCenter: { value: new THREE.Vector3() },
        uRadius: { value: 4 },
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uPower: { value: 8 },
      },
      // In the opaque pass straight after the sky (renderOrder), added onto it: everything
      // solid draws over it afterwards.
      transparent: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      depthWrite: false,
      depthTest: false,
    });
    this.track(bulbGeo);
    this.track(this.bulbMat);
    this.bulb = new THREE.Mesh(bulbGeo, this.bulbMat);
    this.bulb.frustumCulled = false;
    this.bulb.renderOrder = -5;
    this.bulb.visible = false;
    this.scene.add(this.bulb);

    // the ending's circling signs keep their own colours, with a cool glint (#DCEFFF) of the ending's own
    const orbitMat = new THREE.ShaderMaterial({
      vertexShader: ORBIT_VERT,
      fragmentShader: ORBIT_FRAG,
      // a still glint, set once (the circling signs only show in the ending's last scene)
      uniforms: { uGlint: { value: 0.2 }, uOpacity: { value: 1 }, uSolid: { value: 0 } },
      side: THREE.DoubleSide,
    });
    this.track(orbitMat);
    cities.forEach((city, i) => {
      if (!city) return;
      const geo = emblemGeometry(solidSign(i === worldIndex ? this.signIndex : i, city.art.emblem), 0.14);
      this.track(geo);
      this.emblemGeos.set(i, geo);
      const orbit = new THREE.Mesh(geo, orbitMat);
      orbit.visible = false;
      this.orbitEmblems.push(orbit);
      this.scene.add(orbit);
    });
    // this city's own large sign (under Reduce Motion it fades by opacity), the light behind it in its
    // colour, and its outline for the shells that bloom into it
    const emblem = solidSign(this.signIndex, cities[worldIndex]?.art.emblem ?? []);
    const signColor = cities[worldIndex]?.art.emblem[0]?.color ?? PRIZE_LOOK.starlight;
    this.outline = emblemOutline(emblem);
    this.emblemColor.setHex(signColor);
    const signMat = new THREE.ShaderMaterial({
      vertexShader: ORBIT_VERT,
      fragmentShader: ORBIT_FRAG,
      uniforms: { uGlint: { value: 0 }, uOpacity: { value: 1 }, uSolid: { value: this.quality === 'low' ? 0 : 1 } },
      side: THREE.DoubleSide,
    });
    this.track(signMat);
    let badge = this.emblemGeos.get(worldIndex);
    if (badge && this.quality !== 'low') {
      badge = signBadge(emblemGeometry(emblem, SIGN_BADGE.depth, SIGN_BADGE.side), emblem, signLines(this.signIndex));
      this.track(badge);
    }
    this.sign = new THREE.Mesh(badge, signMat);
    this.sign.visible = false;
    this.sign.renderOrder = 7;
    this.signGlow = sprite(signColor);
    this.signGlow.visible = false;
    this.signGlow.renderOrder = 6;
    this.scene.add(this.sign, this.signGlow);

    // Compile the shaders now, not on the first frame of the show. Every relief the show needs is
    // built now too (the ending shows all five), and the materials swapped in later are compiled
    // on a hidden stand-in, so nothing is built or compiled mid-show (agy review BUG-19).
    if (this.renderer) {
      const cityShow = this.quality !== 'low' && stardust.parts.includes('city');
      if (cityShow) {
        this.modelSource = finaleModelSource(worldIndex, this.quality, undefined, finaleEarthNow, false, cities[worldIndex]?.hostId);
      }
      if (cityShow && this.signIndex === worldIndex) {
        this.drift = new FinaleDrift({
          tier: this.quality,
          inSpace: cities[worldIndex]?.plan.show === 'meteors',
          sheet: driftSheetNow(worldIndex),
          nextSheet: driftSheetNow(this.climb.next),
        });
        this.scene.add(this.drift.root);
      }
      this.standModels();
      if (this.signIndex === worldIndex) this.uploadSky(worldIndex);
      if (look.withEnding) for (let i = 0; i < this.cities.length; i++) this.relief(i);
      else if (!this.standing) this.relief(worldIndex);
      // The stand-ins use the molar's and the ledges' own shapes: three.js picks a shader variant
      // partly from the geometry, so a plain quad could warm a different program than the one the
      // show later needs (Codex and Antigravity, 29 November). They are never drawn.
      const standIns = new THREE.Group();
      if (look.withEnding && finishes.every((f) => f === 'pristine')) standIns.add(new THREE.Mesh(molarGeo, this.molarBodyPristine));
      standIns.add(new THREE.Mesh(ledgeGeo, this.ledgeLit));
      // the pieces are built when they first show: one in each finish the show has
      for (const finish of new Set<MolarFinish>(['clean', ...finishes])) {
        if (finish !== 'empty') standIns.add(this.coinGroup(worldIndex, finish));
      }
      this.scene.add(standIns);
      const fading = new Set<THREE.Material>([this.mountainMat, this.sign.material]);
      for (const group of [this.molar, standIns]) {
        group.traverse((o) => {
          const { material } = o as THREE.Mesh;
          if (material instanceof THREE.Material && material !== this.ledgeLit) fading.add(material);
        });
      }
      // the built-up ship is only drawn when its model is missing, so its shaders are left out of the batch
      const craft = this.ship?.root.parent;
      const spare = craft ? craft.children.filter((part) => part !== this.ship?.root && !part.visible) : [];
      for (const part of spare) part.removeFromParent();
      try {
        requestPrograms(this.renderer, this.scene, this.camera, fading);
      } catch {
        // drawing will compile them instead
      }
      for (const part of spare) craft?.add(part);
      this.scene.remove(standIns);
      this.warmModels(this.renderer);
    }
  }

  /** The probe is its 3D model, or else the built-up ship. */
  private showShip(craft: THREE.Object3D): void {
    for (const part of craft.children) part.visible = !this.ship;
    if (this.ship) craft.add(this.ship.root);
  }

  /** The models, the ship and the drift drawn once, unseen, so nothing of theirs is first sent or compiled in mid show. */
  private warmModels(r: THREE.WebGLRenderer): void {
    const relief = this.standing;
    const parts = [relief?.models?.root, relief?.models?.water, relief?.models?.tour, relief?.models?.tourWater, this.drift?.root, this.ship?.root].filter((o) => !!o);
    if (!parts.length) return;
    this.modelsWarming = true;
    if (relief) relief.group.visible = true;
    this.probe.visible = true;
    warmForFinale(r, this.scene, this.camera, parts);
    if (relief) relief.group.visible = false;
    this.probe.visible = false;
    this.modelsWarming = false;
    if (!this.modelsFailed) return;
    const craft = this.ship?.root.parent;
    this.ship?.root.removeFromParent();
    this.ship?.dispose();
    this.ship = null;
    if (craft) this.showShip(craft);
    this.modelSource = null;
    if (this.drift) this.scene.remove(this.drift.root);
    this.drift?.dispose();
    this.drift = null;
    if (relief) this.scene.remove(relief.group);
    relief?.dispose();
    this.standing = null;
    this.relief(this.worldIndex);
  }

  /** This city's relief with its models in place of the drawn buildings, if they are to stand. */
  private standModels(): void {
    const city = this.cities[this.worldIndex];
    if (!city || !this.modelSource) return;
    this.standing = new CityRelief(city.art, city.plan, this.modelSource);
    this.standing.group.visible = false;
    this.scene.add(this.standing.group);
  }

  /**
   * The credits' cities with their 3D models, one at a time: the next city's files are read while the last one is
   * shown, and it is built where the screen is dark between two cities (for the first, after the tooth has come
   * together), so no hitch shows. A city whose files are late keeps its drawing.
   */
  private prepareCredits(t: number, credit: { index: number; alpha: number }): void {
    if (this.quality === 'low' || this.modelsFailed || !this.renderer || t >= E.finaleStart) return;
    const dark = credit.index < 0 ? t > E.snap + 1.5 : credit.alpha < 0.02;
    const kit = this.creditsKit;
    if (dark && kit && this.creditsCity?.index !== kit.index && (kit.index === credit.index || kit.index === credit.index + 1)) {
      this.creditsKit = null;
      this.standCredits(kit.index, kit.kit);
    }
    const standing = this.creditsCity?.index ?? -1;
    const next = credit.index < 0 ? 0 : credit.index + (standing === credit.index || credit.alpha >= 0.02 ? 1 : 0);
    if (next <= this.creditsWanted || next >= CAMPAIGN_PIECES) return;
    this.creditsWanted = next;
    this.creditsKit = null; // reading the next city lets go of one that never stood
    void loadCreditsCity(next).then((loaded) => {
      if (loaded && !this.disposed && this.creditsWanted === next) this.creditsKit = { index: next, kit: loaded };
    });
  }

  private standCredits(index: number, kit: CityKit): void {
    const city = this.cities[index];
    const source = finaleModelSource(index, this.quality, () => kit, finaleEarthNow, true);
    if (!city || !source || !this.renderer) return;
    if (this.creditsCity) {
      this.scene.remove(this.creditsCity.relief.group);
      this.creditsCity.relief.dispose();
      this.creditsCity = null;
    }
    let relief: CityRelief | null = null;
    try {
      relief = new CityRelief(city.art, city.plan, source);
      this.scene.add(relief.group);
      this.modelsWarming = true;
      const parts = [relief.models?.root, relief.models?.water].filter((o) => !!o);
      warmForFinale(this.renderer, this.scene, this.camera, parts);
      if (this.modelsFailed) throw new Error('a shader cannot run here');
      relief.group.visible = false;
      this.creditsCity = { index, relief };
      this.uploadSky(index);
    } catch (error) {
      console.warn('[finale] a credits city could not be built, keeping the drawing', error);
      this.modelsFailed = true;
      if (relief) this.scene.remove(relief.group);
      relief?.dispose();
    } finally {
      this.modelsWarming = false;
    }
  }

  /** The painted evening goes to the graphics card now, not in the middle of a flight. */
  private uploadSky(index: number): void {
    const strip = this.quality !== 'low' ? skyStripNow(index) : null;
    if (strip) this.renderer?.initTexture(strip);
  }

  private relief(i: number): CityRelief | null {
    const city = this.cities[i];
    if (!city) return null;
    let r = this.reliefs.get(i);
    if (!r) {
      r = new CityRelief(city.art, city.plan);
      r.group.visible = false;
      this.reliefs.set(i, r);
      this.scene.add(r.group);
    }
    return r;
  }

  /** Shows city `index` alone (-1: none): as a drawing, or with `standing` this city with its models if they stand. */
  private showOnly(index: number, standing = false): CityRelief | null {
    const credits = this.creditsCity;
    const shown = standing && this.standing ? this.standing : credits && credits.index === index ? credits.relief : index >= 0 ? this.relief(index) : null;
    if (credits) credits.relief.group.visible = credits.relief === shown;
    for (const r of this.reliefs.values()) r.group.visible = r === shown;
    this.sunNow = shown?.sun ?? null;
    if (this.standing) this.standing.group.visible = this.standing === shown;
    return shown;
  }

  /**
   * The one lens of everything on screen: the 3D scene and its sparks, and (read back from the camera) the
   * window onto the next city and where a finger lands. `framing`: a city's tighter framing (finaleFraming.ts).
   */
  private setCamera(shot: CameraShot, w: number, h: number, framing: Readonly<FramingAdjust> = FRAMING.none): void {
    const lens = finaleLens(shot, w, h, framing, this.lensNow);
    this.camera.fov = lens.fov;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.position.set(lens.pos[0], lens.pos[1], lens.pos[2]);
    this.camera.lookAt(lens.target[0], lens.target[1], lens.target[2]);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  /** A credits city keeps the sky it appears under: a painted evening that comes later would pop in mid-flight. */
  private setCreditSky(index: number, alpha: number, t: number): void {
    if (this.skyFor !== index) this.creditPainted = skyStripNow(index) !== null;
    this.setSky(index, alpha * 0.6, t, alpha, this.creditPainted);
  }

  /** The sky over city `index` (-1: plain night), lit as at show time `t` or at `override`; `painted`: with its strip. */
  private setSky(index: number, aurora: number, t: number, override: number, painted = true): void {
    const u = this.skyUniforms;
    u.uTime.value = this.reducedMotion ? 4 : t;
    u.uAurora.value = aurora;
    u.uT.value = t;
    u.uRm.value = this.reducedMotion ? 1 : 0;
    u.uOverride.value = override;
    // its azimuth as the panorama is laid on the dome; a little wider than drawn, so it reads against the glow
    const sun = index >= 0 ? this.sunNow : null;
    if (sun) u.uSun.value.set((sun.x - 32) / 74, (sun.radius / 74) * 1.4, 1, 0);
    else u.uSun.value.z = 0;
    const ownSky = index !== this.worldIndex || index === this.signIndex;
    const strip = painted && ownSky && index >= 0 && this.quality !== 'low' ? skyStripNow(index) : null;
    const lay = FINALE_SKIES[FINALE_HOST_IDS[index] ?? ''];
    u.uStrip.value = strip;
    if (strip && lay) u.uStripFx.value.set(lay.from, lay.wide, lay.repeats, 0);
    else u.uStripFx.value.z = 0;
    if (this.skyFor === index) return;
    this.skyFor = index;
    const city = index >= 0 ? this.cities[index] : null;
    const stops = skyStops(city?.art ?? null);
    stops.colors.forEach(([a, b, c, d], k) => {
      u.uSkyC0.value[k].setHex(a);
      u.uSkyC1.value[k].setHex(b);
      u.uSkyC2.value[k].setHex(c);
      u.uSkyC3.value[k].setHex(d);
    });
    u.uSkyH.value.set(...stops.heights);
    // Station Aurora is in orbit: no water, stars all round
    const inSpace = city?.plan.show === 'meteors';
    u.uSpace.value = inSpace ? 1 : 0;
    this.water.visible = !inSpace;
    // a real aurora's green low down, the city's own colour at the top of the curtains
    const bursts = city?.plan.bursts ?? [];
    u.uAuroraB.value.setHex(bursts[0]?.color ?? 0xa78bfa);
  }

  private coinGroup(index: number, finish: MolarFinish): THREE.Group {
    const geo = this.coinEmblemGeos.get(index);
    return buildCoin(geo ?? new THREE.BufferGeometry(), finish, this.env, this.track);
  }

  /** Whether shell `b` of the hero shot's sky blooms into the city's emblem. */
  private isShaped(b: number): boolean {
    return isShapedBurst(b) && this.outline.length > 0;
  }

  /** Finds up to two strongest active firework burst flashes to wash over the city skyline. */
  private computeBurstFlash(plan: CityFinalePlan, showT: number, dim: number, hero: number | null = null): void {
    this.burstA.set(0, 0, 0, 0);
    this.burstB.set(0, 0, 0, 0);
    if (this.reducedMotion || showT < 0 || dim <= 0.004) return;
    const delay = plan.show === 'meteors' ? 0 : 0.9;
    let bestA = 0;
    let bestB = 0;
    for (let b = 0; b < plan.bursts.length; b++) {
      const burst = plan.bursts[b];
      const age = showT - burst.t - delay;
      if (age < 0 || age > 0.72) continue;
      const str = smooth01(age / 0.04) * Math.exp(-age / 0.24) * 0.55 * dim;
      if (str <= bestB) continue;
      this.colA.setHex(burst.color);
      // the light falls under the shell where drawShow draws it
      const shaped = hero !== null && this.isShaped(b);
      const emblemTime = shaped && this.signIndex >= FINALE_HOST_IDS.length ? T.blazeEnd + showT : undefined;
      const x = hero === null ? burst.x : heroSkyX(heroBurstX(burst.x, shaped), T.blazeEnd + burst.t + delay, hero, false, emblemTime);
      if (str > bestA) {
        bestB = bestA;
        this.burstB.copy(this.burstA);
        bestA = str;
        this.burstA.set(this.colA.r * str, this.colA.g * str, this.colA.b * str, x);
      } else {
        bestB = str;
        this.burstB.set(this.colA.r * str, this.colA.g * str, this.colA.b * str, x);
      }
    }
  }

  /** No beads, balloons or shooting stars on screen (before a city's show, or under another city's credit). */
  private clearShowProps(): void {
    if (this.beads) this.beads.count = 0;
    for (const b of this.balloons) b.visible = false;
    if (this.meteorLines) this.meteorLines.visible = false;
  }

  /**
   * Draws the city's show and celebration streaks/sparks (city space). With `hero` (how tall the screen is, 0..1:
   * see tallness) they are in the hero shot's sky, large, and every third shell blooms into the city's emblem. The
   * ending's credits have the shared show instead (null).
   */
  private drawShow(city: FinaleCity3D, showT: number, dim: number, hero: number | null = null): void {
    const plan = city.plan;
    this.clearShowProps();
    if (showT < 0) return;
    const delay = plan.show === 'meteors' ? 0 : 0.9;
    const scale = hero === null ? 1 : heroSky('burst', hero);
    const thick = hero === null ? 1 : heroSky('spark', hero);
    const shapeScale = hero === null ? 1 : scale * heroSky('shape', hero);
    plan.bursts.forEach((burst, b) => {
      const shaped = hero !== null && this.isShaped(b);
      const shared = burstWorld(burst, b);
      // a shaped shell climbs and blooms nearer the middle, so the whole shape stays on screen
      const from = heroBurstX(burst.x, shaped);
      const emblemTime = shaped && this.signIndex >= FINALE_HOST_IDS.length ? T.blazeEnd + showT : undefined;
      const center = hero === null ? shared : heroSkyAt(from, burst.y, T.blazeEnd + burst.t + delay, hero, this.reducedMotion, emblemTime);
      const age = showT - burst.t - delay;
      if (this.reducedMotion) {
        if (shaped) {
          // the shape fades in fully formed and out again
          this.drawShapedBurst(center, 2.1 * shapeScale, age, this.colB.setHex(burst.color2), 0.15 * thick, dim);
          return;
        }
        const still = age / 1.6;
        if (still >= 0 && still < 1) this.sparks.add(center[0], center[1], center[2], this.colA.setHex(burst.color), 0.7 * dim * Math.sin(Math.PI * still), 2.6 * scale);
        return;
      }
      const rocket = finaleRocket(burst, showT, plan.show);
      if (rocket) {
        const x = center[0];
        const y = rocketTo(rocket.y, 0, shared[1], center[1]);
        const tail = rocketTo(Math.max(0, rocket.y - 1.35), 0, shared[1], center[1]);
        this.colA.setHex(0xfef3c7);
        this.streaks.add(x, y, center[2], x, tail, center[2], this.colA, 0.95 * dim, 0.16 * thick);
        this.sparks.add(x, y, center[2], this.colA, 0.9 * dim, 0.75 * thick);
      }
      this.colA.setHex(burst.color);
      this.colB.setHex(burst.color2);
      if (shaped) {
        this.drawShapedBurst(center, 2.1 * shapeScale, age, this.colB, 0.15 * thick, dim);
        return;
      }
      // Soft brief core bloom right as the shell opens
      if (age >= 0 && age < 0.28) {
        const coreAlpha = 0.52 * dim * smooth01(age / 0.025) * Math.exp(-age / 0.08);
        const coreSize = 2.4 * scale * (0.45 + 1.3 * smooth01(age / 0.12));
        this.mixed.copy(this.colA).lerp(this.colB, 0.35);
        this.sparks.add(center[0], center[1], center[2], this.mixed, coreAlpha, coreSize);
      }
      for (const s of burstSparks3D(burst, b, showT, plan.show, center, scale)) {
        this.mixed.copy(this.colA).lerp(this.colB, s.mix);
        // drawn with a longer tail than it flew in one step, so it reads as a spark and not as a dash
        const px = s.x + (s.px - s.x) * SPARK_TAIL;
        const py = s.y + (s.py - s.y) * SPARK_TAIL;
        const pz = s.z + (s.pz - s.z) * SPARK_TAIL;
        this.streaks.add(s.x, s.y, s.z, px, py, pz, this.mixed, s.alpha * dim, (s.gen === 0 ? 0.24 : 0.16) * thick);
      }
    });
    if (this.reducedMotion) return;
    // Credits can switch between all three kinds of props, including on a backwards seek.
    if (plan.show === 'beads' && this.beads) {
      const batch = this.beads;
      const beads = finaleBeads(showT);
      beads.forEach((bead, i) => {
        const p = skylineWorld(bead.x, bead.y, 0);
        this.tmpM.makeTranslation(p[0], p[1], p[2] + 3 + (i % 5) * 0.6);
        batch.setMatrixAt(i, this.tmpM);
        batch.setColorAt(i, this.colA.setHex(bead.color));
      });
      showInstances(batch, beads.length);
    } else if (plan.show === 'balloons') {
      finaleBalloons(showT).forEach((b, i) => {
        const g = this.balloons[i];
        const p = skylineWorld(b.x, b.y, 0);
        g.visible = true;
        g.position.set(p[0], p[1], p[2] + 4 + i * 0.7);
        g.rotation.y = 0.25 * showT + i;
      });
    } else if (plan.show === 'meteors' && this.meteorLines) {
      const meteors = finaleMeteors(showT);
      if (!meteors.length) return;
      const at = T.blazeEnd + showT;
      meteors.forEach((m, i) => {
        const a = hero === null ? skylineWorld(m.x, m.y, 0) : heroSkyAt(m.x, m.y, at, hero, false);
        const b = hero === null ? skylineWorld(m.tailX, m.tailY, 0) : heroSkyAt(m.tailX, m.tailY, at, hero, false);
        const j = i * 6;
        this.meteorPos[j] = a[0];
        this.meteorPos[j + 1] = a[1];
        this.meteorPos[j + 2] = a[2] - 4;
        this.meteorPos[j + 3] = b[0];
        this.meteorPos[j + 4] = b[1];
        this.meteorPos[j + 5] = b[2] - 4;
        // The hero shot also lays a streak of light over the hairline.
        if (hero !== null) this.streaks.add(a[0], a[1], a[2] - 4, b[0], b[1], b[2] - 4, this.sparkWhite, m.alpha, 0.2 * thick);
      });
      const geometry = this.meteorLines.geometry;
      geometry.setDrawRange(0, meteors.length * 2);
      uploadPrefix(geometry.getAttribute('position') as THREE.BufferAttribute, meteors.length * 2);
      this.meteorLines.visible = true;
    }
  }

  /**
   * A shell that blooms into the city's emblem: its sparks fly out to points along the emblem's outline,
   * hold the shape, twinkle and droop, then fade. Under Reduce Motion the shape fades in fully formed and
   * out again. `size`: a spark's width (world units).
   */
  private drawShapedBurst(center: Readonly<Vec3>, radius: number, age: number, accent: THREE.Color, size: number, dim: number): void {
    const still = this.reducedMotion;
    const s = this.shapeNow;
    if (!shapedBurst(age, still, s)) return;
    const cx = center[0];
    const cy = center[1];
    const z = center[2];
    if (s.core > 0) {
      this.mixed.copy(this.emblemColor).lerp(accent, 0.4);
      this.sparks.add(cx, cy, z, this.mixed, s.core * dim, radius * 1.8);
    }
    for (let i = 0; i * 2 < this.outline.length; i++) {
      const ox = this.outline[i * 2] * radius;
      const oy = this.outline[i * 2 + 1] * radius;
      const x = cx + ox * s.fly;
      const y = cy + oy * s.fly - s.droop;
      const alpha = s.fade * dim * (still ? 1 : 0.72 + 0.28 * Math.sin(age * 12 + i * 2.4));
      const color = i % 4 === 0 ? accent : this.emblemColor;
      if (s.fly - s.lag > 0.01) this.streaks.add(x, y, z, cx + ox * s.lag, cy + oy * s.lag - s.droop * 0.8, z, color, alpha, size);
      // a soft light with a bright heart
      this.sparks.add(x, y, z, color, alpha, size * 5);
      this.sparks.add(x, y, z, this.sparkWhite, alpha * 0.65, size * 2);
    }
  }

  /** The city's sign at the emblem burst, with a soft light behind it. */
  private placeSign(t: number): void {
    const e = signEmblem(t, this.reducedMotion, SIGN_BOOST, this.signNow);
    if (!e) return;
    this.sign.visible = true;
    this.sign.position.set(e.x, e.y, e.z);
    this.sign.rotation.set(0, e.yaw, 0);
    this.sign.scale.setScalar(Math.max(1e-3, e.scale));
    const mat = this.sign.material;
    mat.uniforms.uGlint.value = e.glint;
    mat.uniforms.uOpacity.value = e.alpha;
    mat.transparent = e.alpha < 0.999;
    this.signGlow.visible = true;
    this.signGlow.position.set(e.x, e.y, e.z - 0.5);
    // wider and stronger than the Apple app's 2.6 and 0.5: this light fades out sooner from its middle
    this.signGlow.scale.setScalar(e.scale * 3.6);
    this.signGlow.material.opacity = e.alpha * 0.8;
  }

  /** The ship leads the opening flight, ahead of the camera, and then flies on to its place over the skyline. */
  private leadWithShip(t: number): void {
    const plan = this.modelSource?.tour;
    const k = plan ? tourShare(t, this.reducedMotion) : 0;
    if (!plan || k <= 0) return;
    if (this.reducedMotion) {
      // still pictures, of the landmarks alone
      this.probe.visible = false;
      return;
    }
    const { pos, heading } = tourShip(plan, t);
    const craft = this.probe.getObjectByName('craft');
    // its nose is along +x
    this.shipAt.set(...pos);
    keepInPicture(this.shipAt, this.camera, t);
    this.shipTurn.setFromAxisAngle(this.shipUp, ((heading - 90) * Math.PI) / 180);
    const j = this.probe.visible ? k : 1;
    this.probe.position.lerp(this.shipAt, j);
    this.probe.scale.setScalar(this.probe.scale.x + (TOUR.ship.scale - this.probe.scale.x) * j);
    craft?.quaternion.slerp(this.shipTurn, j);
    // this close its glow is only a hint
    if (this.probeGlow) this.probeGlow.opacity = PROBE_GLOW * (1 - 0.8 * j);
    this.probe.visible = true;
  }

  private placeProbe(t: number, mountainDy: number): void {
    const p = finaleProbe(t, this.reducedMotion, this.worldIndex, this.climb.left === 0);
    if (p.space === 'hidden' || p.alpha <= 0.01) {
      this.probe.visible = false;
      return;
    }
    this.probe.visible = true;
    if (this.probeGlow) this.probeGlow.opacity = PROBE_GLOW;
    const where = (q: { space: string; x: number; y: number }, at: number): Vec3 => {
      if (q.space === 'city') {
        const w = skylineWorld(q.x, q.y, 0);
        return [w[0], w[1], w[2] + 3.5];
      }
      const depth = at >= T.molarEnd ? mountainFront(q.x, q.y - mountainDy) * STAGE.unit + 0.45 : 0.6;
      return stageWorld(q.x, q.y, depth);
    };
    const now = where(p, t);
    this.probe.position.set(...now);
    this.probe.scale.setScalar(p.space === 'city' ? 1.5 : 0.62);
    // Face the way it is flying: nose along +x going right, -x going left, toward the viewer
    // while it hovers; lean into the turn a little.
    const atTop = this.climb.left === 0;
    // (the mean of the last moments: turned by each one alone it snapped round where it stops and starts)
    let s = 0;
    const count = 7;
    for (let k = 0; k < count && !this.reducedMotion; k++) {
      const at = t - k * 0.06;
      const here = finaleProbe(at, false, this.worldIndex, atTop);
      const before = finaleProbe(at - 0.15, false, this.worldIndex, atTop);
      if (here.space !== p.space || before.space !== p.space) continue;
      const went = where(here, at)[0] - where(before, at - 0.15)[0];
      s += Math.max(-1, Math.min(1, went / (p.space === 'city' ? 1.6 : 0.5))) / count;
    }
    const craft = this.probe.getObjectByName('craft');
    if (craft) {
      // a nod hello at the wormhole's ring of teeth (its tiny double in the next city nods back)
      const nod = finaleNod(t, T.hello, this.reducedMotion);
      craft.rotation.set(0, -Math.PI / 2 + (Math.PI / 2) * s, -0.25 * Math.abs(s) + (this.reducedMotion ? 0 : 0.05 * Math.sin(t * 3.1)) - 0.55 * nod);
      craft.position.y = this.reducedMotion ? 0 : 0.06 * Math.sin(t * 2.3);
    }
    const spin = this.reducedMotion ? 0 : t * 7;
    const ringA = this.probe.getObjectByName('ringA');
    const ringB = this.probe.getObjectByName('ringB');
    if (ringA) ringA.rotation.x = spin;
    if (ringB) ringB.rotation.x = -spin * 1.35;
  }

  /**
   * The molar and its seated pieces with their schools of stardust. `pristine`: the snapped tooth of
   * all-Pristine pieces (Pristine enamel). `seats[i]`: when cusp i's piece seats (its school puffs
   * out then), null if it was already there; `schools` dims every school (as they join the tooth's
   * swarm); `scatter` spreads them after a tap.
   */
  private placeMolar(
    cx: number,
    cy: number,
    scale: number,
    alpha: number,
    t: number,
    placed: (i: number) => MolarFinish,
    shineIndex: number,
    shine: number,
    pristine: boolean,
    turn: boolean,
    seats: readonly (number | null)[],
    schools: number,
    scatter: number
  ): void {
    if (alpha <= 0.01) for (const school of this.cuspSchools) school?.set(0, 1, 0);
    this.molar.visible = alpha > 0.01;
    if (!this.molar.visible) return;
    this.molar.position.set(...stageWorld(cx, cy, 0.3));
    this.molar.scale.setScalar(scale * STAGE.unit);
    // Three-quarter view: the cusps (and their pieces) toward you, the roots below. For the
    // ending's face it stands up straighter, its smooth side to the front.
    const yaw = turn && !this.reducedMotion ? Math.sin(t * 0.6) * 0.38 : 0;
    this.molar.rotation.set(-1.08 - 0.25 * this.faceTilt, yaw * (1 - this.faceTilt), 0);
    const body = pristine ? this.molarBodyPristine : this.molarBodyClean;
    this.molarBody.material = body;
    for (const child of this.molar.children) if (child.name === 'root') (child as THREE.Mesh).material = body;
    for (const m of [this.molarBodyClean, this.molarBodyPristine, this.socketMat, this.bezelMat]) {
      m.opacity = alpha;
      m.transparent = alpha < 0.999;
    }
    const swim = this.reducedMotion ? STARDUST.stillTime : t;
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      const finish = placed(i);
      let coin = this.cuspCoins[i];
      const school = this.cuspSchools[i];
      if (school) {
        const seat = seats[i];
        const puff = seat === null ? null : stardustPuff(t - seat, this.reducedMotion, this.puffNow);
        school.set(swim, (puff ? puff.spread : 1) * scatter, finish === 'empty' || this.gpuOn ? 0 : (puff ? puff.alpha : 1) * alpha * schools);
      }
      if (finish === 'empty') {
        if (coin) coin.visible = false;
        continue;
      }
      if (!coin || coin.userData.finish !== finish) {
        if (coin) this.molar.remove(coin);
        coin = this.coinGroup(i, finish);
        coin.userData.finish = finish;
        this.cuspCoins[i] = coin;
        this.molar.add(coin);
      }
      coin.visible = true;
      const top = molarCuspTop(i);
      coin.position.set(top[0], top[1], top[2] + 0.03);
      const s = PRIZE_MOLAR.cuspRadius * 0.88 * (i === shineIndex ? 1 + 0.25 * shine : 1);
      coin.scale.setScalar(s);
      // the pieces fade with the tooth they sit in (as SceneKit's node opacity does natively), so a
      // Reduce Motion cross-fade never leaves them hanging in the air
      setOpacity(coin, alpha);
    }
  }

  private placeMountain(t: number): number {
    const m = finaleMountain(t, this.reducedMotion);
    this.mountain.visible = m.alpha > 0.01;
    if (!this.mountain.visible) {
      this.summitGlow.visible = false;
      return m.dy;
    }
    this.mountain.position.set(...stageWorld(0, m.dy, 0));
    this.mountain.scale.setScalar(STAGE.unit);
    this.mountainMat.opacity = m.alpha;
    this.mountainMat.transparent = m.alpha < 0.999;
    const atTop = this.climb.left === 0;
    const summitBlaze = atTop && t >= T.summitHop ? Math.min(1, 0.55 + Math.exp(-(t - T.summitHop) / 0.55)) : 0;
    this.mountainFx.value.set(t, this.reducedMotion ? 1 : 0, summitBlaze, 0);
    const probeNow = finaleProbe(t, this.reducedMotion, this.worldIndex, atTop);
    if (probeNow.space === 'stage' && probeNow.alpha > 0.01 && t >= T.molarEnd) {
      const py = probeNow.y - m.dy;
      this.probeLocal.value.set(probeNow.x, py, mountainFront(probeNow.x, py) + 0.08, probeNow.alpha);
    } else {
      this.probeLocal.value.set(0, 0, 0, 0);
    }
    const earned = (i: number): boolean =>
      i === this.worldIndex ? t >= T.climbHop : (this.finishes[i] ?? 'empty') !== 'empty';
    // on a tall screen the ledges and their coins read larger (the climb is framed tighter there too)
    const boost = ledgeBoost(this.camera.aspect);
    const ghostFade = this.ghostAlpha !== m.alpha;
    this.ghostAlpha = m.alpha;
    this.ledgeMeshes.forEach((l, i) => {
      l.material = earned(i) ? this.ledgeLit : this.ledgeDim;
      l.scale.set(boost, 1, boost);
      const ghost = this.ledgeGhosts[i];
      if (ghost) {
        ghost.scale.setScalar(0.072 * boost);
        if (ghostFade) setOpacity(ghost, LEDGE_GHOST * m.alpha);
      }
      const show = earned(i);
      let coin = this.ledgeCoins[i];
      if (show && !coin) {
        coin = this.coinGroup(i, this.finishes[i] === 'empty' ? 'clean' : this.finishes[i]);
        this.ledgeCoins[i] = coin;
        this.mountain.add(coin);
      }
      if (coin) {
        coin.visible = show;
        const p = ledge3D(i);
        const side = p[0] < 0 ? -1 : 1;
        const pop = i === this.worldIndex && !this.reducedMotion ? Math.min(1, Math.max(0, (t - T.climbHop) / 0.35)) : 1;
        coin.position.set(p[0] + side * 0.17, p[1] + 0.02, p[2] + 0.02);
        coin.scale.setScalar(0.072 * (0.4 + 0.6 * pop) * boost);
        coin.rotation.y = this.reducedMotion ? 0 : t * 0.8 + i;
      }
    });
    const hopStart = T.climbHop - 0.8;
    const summitStart = T.summitHop - 0.8;
    this.pathMaterials.forEach((pm, k) => {
      let fill = 0;
      let shimmer = 0;
      let headGlow = 0;
      const phase = ((t * 0.65 - k * 0.22) % 1 + 1) % 1;
      if (k < CAMPAIGN_PIECES) {
        if (k === this.worldIndex) {
          if (t >= T.climbHop) {
            fill = 1;
            shimmer = phase;
            headGlow = this.reducedMotion ? 0 : 0.35 + 0.65 * Math.exp(-(t - T.climbHop) / 0.5);
          } else if (t >= hopStart && !this.reducedMotion) {
            const s = smooth01((t - hopStart) / 0.8);
            fill = s;
            shimmer = s;
            headGlow = 1;
          }
        } else if (earned(k)) {
          fill = 1;
          shimmer = phase;
          headGlow = this.reducedMotion ? 0 : 0.35;
        }
      } else if (atTop) {
        if (t >= T.summitHop) {
          fill = 1;
          shimmer = ((t * 0.75 - k * 0.22) % 1 + 1) % 1;
          headGlow = this.reducedMotion ? 0 : 0.45 + 0.75 * Math.exp(-(t - T.summitHop) / 0.6);
        } else if (t >= summitStart && !this.reducedMotion) {
          const s = smooth01((t - summitStart) / 0.8);
          fill = s;
          shimmer = s;
          headGlow = 1;
        }
      }
      (pm.uniforms.uPathFx.value as THREE.Vector4).set(fill, shimmer, headGlow, m.alpha);
    });
    // Brief cool sparkle ring on the ledge when the probe touches down
    if (!this.reducedMotion) {
      const addTouchdown = (at: number, ledgeIdx: number): void => {
        const age = t - at;
        if (age < 0 || age > 0.5) return;
        const l = ledge3D(ledgeIdx);
        const w0 = stageWorld(l[0], l[1] + m.dy, l[2] * STAGE.unit);
        const r = 0.25 + 1.3 * smooth01(age / 0.45);
        const fade = (1 - age / 0.5) * m.alpha;
        this.colA.setHex(PRIZE_LOOK.starlight);
        for (let j = 0; j < 10; j++) {
          const a = (Math.PI * 2 * j) / 10 + age * 1.4;
          this.sparks.add(w0[0] + Math.cos(a) * r, w0[1] + Math.sin(a) * r * 0.45 + age * 0.6, w0[2] + 0.15, this.colA, fade * 0.85, 0.22);
        }
      };
      addTouchdown(T.climbHop, this.worldIndex);
      if (atTop) addTouchdown(T.summitHop, CAMPAIGN_PIECES);
    }
    // the climb ends at the stars: a few twinkling round the summit, just behind the peak (still
    // under Reduce Motion; the native layer draws the same through its lens)
    for (let k = 0; k < SUMMIT_STARS.length; k++) {
      const star = SUMMIT_STARS[k];
      const w0 = stageWorld(star.x, star.y + m.dy, 0);
      this.colA.setHex(k % 2 === 0 ? PRIZE_LOOK.starlight : 0xffffff);
      this.sparks.add(w0[0], w0[1], w0[2] - 0.6, this.colA, m.alpha * summitStarTwinkle(k, t, this.reducedMotion) * 0.9, 0.32 * star.size);
    }
    // and specks of stardust drift down from the stars beside the tooth (held still under Reduce Motion)
    for (let j = 0; j < SUMMIT_MOTES; j++) {
      const mote = summitMote(j, t, this.reducedMotion, this.moteNow);
      const w0 = stageWorld(mote.x, mote.y + m.dy, 0);
      this.colA.setHex(j % 2 === 0 ? PRIZE_LOOK.starlight : 0xffffff);
      this.sparks.add(w0[0], w0[1], w0[2] - 0.6, this.colA, m.alpha * mote.alpha, 0.2 * mote.size);
    }
    const top = stageWorld(0, 0.66 + m.dy, 0);
    this.summitGlow.visible = true;
    this.summitGlow.position.set(top[0], top[1], top[2] - 0.5);
    const blaze = atTop && t >= T.summitHop ? 1.6 : 0.8 + (this.reducedMotion ? 0 : 0.15 * Math.sin(t * 3));
    this.summitGlow.scale.setScalar(5 * blaze);
    (this.summitGlow.material as THREE.SpriteMaterial).opacity = m.alpha * 0.7;
    return m.dy;
  }

  private resize(w: number, h: number): void {
    const r = this.renderer;
    if (!r) return;
    // the game's own rule for the tier (SceneManager), not 2x on every device: a Low phone drew
    // about 4.9 times the pixels it draws in the game
    const spec = QUALITY_TIER_SPECS[this.quality];
    const dpr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, spec.maxDpr) * spec.renderScale);
    const size = r.getSize(this.tmpV2);
    if (size.x !== w || size.y !== h || r.getPixelRatio() !== dpr) {
      r.setPixelRatio(dpr);
      r.setSize(w, h, false);
    }
  }

  private draw(): void {
    const r = this.renderer;
    if (!r) return;
    // point sizes are given in world units: this turns them into pixels at a distance of 1, for the
    // smaller glow buffer first, then for the screen
    const buffer = r.getDrawingBufferSize(this.tmpV2);
    const perUnit = buffer.y / (2 * Math.tan(((this.camera.fov * Math.PI) / 180) / 2));
    const scale = this.sparks.material.uniforms.uScale;
    const glowBuf = GlowPass.bufferSize(buffer.x, buffer.y);
    const viewport = this.streaks.material.uniforms.uViewport.value as THREE.Vector2;
    scale.value = (perUnit * glowBuf.h) / Math.max(1, buffer.y);
    viewport.set(glowBuf.w, glowBuf.h);
    this.glow.prepare(r, this.scene, this.camera);
    scale.value = perUnit;
    viewport.set(buffer.x, buffer.y);
    r.setRenderTarget(null);
    r.render(this.scene, this.camera);
    this.glow.composite(r);
  }

  private hideStage(): void {
    this.molar.visible = false;
    this.mountain.visible = false;
    this.summitGlow.visible = false;
    this.coinRoot.visible = false;
    this.flyingRoot.visible = false;
    this.coinGlow.visible = false;
    this.prizeSchool?.set(0, 1, 0);
    this.toothSwarm?.set(0, 1, 0);
    this.rays.visible = false;
    this.probe.visible = false;
    this.bulb.visible = false;
    for (const o of this.orbitEmblems) o.visible = false;
    this.sign.visible = false;
    this.signGlow.visible = false;
    this.wormholePorcelain.count = 0;
    this.wormholeAccent.count = 0;
    if (this.drift) this.drift.root.visible = false;
  }

  /** The wormhole's teeth, each crown turned toward the tunnel's middle. */
  private placeWormhole(t: number): void {
    // hideStage already reset both counts. The portal only opens in the final seconds.
    if (t < T.portalOpen) return;
    const teeth = wormholeTeeth(t, this.reducedMotion);
    const next = this.climb.next;
    const tint = this.colB.setHex(WORMHOLE_TINTS[next] ?? WORMHOLE_TINT_ENDING);
    const m = this.tmpM;
    const col = this.mixed;
    let porcelain = 0;
    let accent = 0;
    for (const w of teeth) {
      const s = w.scale;
      if (s <= 1e-4) continue;
      const x = w.tangent;
      const z = w.inward;
      // y = z x x keeps the frame right-handed (crown along z, roots spreading along x)
      const y: Vec3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      m.set(x[0] * s, y[0] * s, z[0] * s, w.pos[0], x[1] * s, y[1] * s, z[1] * s, w.pos[1], x[2] * s, y[2] * s, z[2] * s, w.pos[2], 0, 0, 0, 1);
      if (w.accent) {
        this.wormholeAccent.setMatrixAt(accent++, m);
      } else {
        this.wormholePorcelain.setMatrixAt(porcelain, m);
        col.setRGB(1, 1, 1).lerp(tint, 0.6 * w.depth);
        this.wormholePorcelain.setColorAt(porcelain, col);
        porcelain++;
      }
    }
    showInstances(this.wormholePorcelain, porcelain);
    showInstances(this.wormholeAccent, accent);
  }

  /**
   * Where the window onto the next city is on screen (CSS pixels): its middle and radius. Once the
   * camera reaches it, it covers the whole screen.
   */
  wormholeWindowOnScreen(t: number, w: number, h: number): { x: number; y: number; r: number; alpha: number; fill: number } | null {
    const win = wormholeWindow(t, this.reducedMotion);
    if (!win) return null;
    const cover = Math.hypot(w, h);
    const c = new THREE.Vector3(...win.center);
    const view = c.clone().applyMatrix4(this.camera.matrixWorldInverse);
    if (-view.z < 0.08) return { x: w / 2, y: h / 2, r: cover, alpha: win.alpha, fill: win.fill };
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const p = c.clone().project(this.camera);
    const e = c.clone().addScaledVector(right, win.radius).project(this.camera);
    const x = (p.x * 0.5 + 0.5) * w;
    const y = (-p.y * 0.5 + 0.5) * h;
    const r = Math.hypot((e.x * 0.5 + 0.5) * w - x, (-e.y * 0.5 + 0.5) * h - y);
    return { x, y, r: Math.min(r, cover * 4), alpha: win.alpha, fill: win.fill };
  }

  /** How long before the show's clock its opening flight starts (0: there is none). */
  get tourLead(): number {
    return this.modelSource?.tour ? -this.modelSource.tour.start : 0;
  }

  /** The opening flight's camera in place of the hero shot's, and handing over to it (finaleTour.ts). */
  private flyTour(t: number, aspect: number): void {
    const plan = this.modelSource?.tour;
    const k = plan ? tourShare(t, this.reducedMotion) : 0;
    if (!plan || k <= 0) return;
    const shot = tourHandOver(tourShot(plan, t, aspect, this.reducedMotion, this.tourNow), this.lensNow, k);
    const cam = this.camera;
    cam.position.set(...shot.pos);
    cam.fov = shot.fov;
    cam.lookAt(...shot.target);
    cam.rotateZ((shot.roll * Math.PI) / 180);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  /** One frame of a city's finale, `t` seconds in (below 0: its opening flight). */
  renderCity(t: number, w: number, h: number): void {
    if (!this.renderer) return;
    this.resize(w, h);
    const city = this.cities[this.worldIndex];
    const relief = this.showOnly(this.worldIndex, true);
    if (!city || !relief) return;
    this.hideStage();
    this.gpuOn = this.gpuPart('city') !== null && !this.gpuLatched;
    this.faceTilt = 0;
    const aspect = w / Math.max(1, h);
    this.setCamera(heroShot(finaleCamera3D(t, this.reducedMotion), t, aspect, this.reducedMotion), w, h, cityFraming(t, aspect, this.reducedMotion, this.framingNow));
    this.flyTour(t, aspect);
    const dim = 1 - 0.35 * smooth01((t - 14.0) / 1.0);
    this.computeBurstFlash(city.plan, t - T.blazeEnd, dim, tallness(aspect));
    relief.update(t, this.reducedMotion, -1, null, this.burstA, this.burstB);
    // over Toronto and Orbit Aurora only: over the other cities' sunsets it was faint blobs
    const tour = this.modelSource?.tour;
    const aurora = cityAurora(this.worldIndex, t, this.reducedMotion);
    // and over them from the start of the opening flight
    const early = tour && hasAurora(this.worldIndex) ? (this.reducedMotion ? 0.6 : 1) * (1 - smooth01((t - T.waveEnd) / 1.2)) : 0;
    this.setSky(this.worldIndex, Math.max(aurora, early), t, tour ? tourSky(tour, t) : -1);

    // the show
    this.sparks.begin();
    this.streaks.begin();
    this.drawShow(city, t - T.blazeEnd, dim, tallness(aspect));

    // the emblem: its rocket, then the city's sign
    const rocket = finaleEmblemRocket(t);
    if (rocket && !this.reducedMotion) {
      const p = stageWorld(rocket.x, rocket.y, 0);
      const y = lerpN(p[1] - 6, EMBLEM_WORLD.center[1], (t - T.showEnd) / (T.emblemBurst - T.showEnd));
      this.colA.setHex(0xfef3c7);
      this.streaks.add(0, y, EMBLEM_WORLD.center[2], 0, y - 1.6, EMBLEM_WORLD.center[2], this.colA, 1, 0.2);
      this.sparks.add(0, y, EMBLEM_WORLD.center[2], this.colA, 0.95, 1.0);
    }
    this.placeSign(t);

    // the piece
    const finish = this.finishes[this.worldIndex] ?? 'clean';
    const piece = finalePiece(t, this.worldIndex, this.reducedMotion);
    if (piece.visible) {
      if (this.coinFor !== this.worldIndex) {
        this.coinRoot.clear();
        this.coinRoot.add(this.coinGroup(this.worldIndex, finish));
        this.coinFor = this.worldIndex;
      }
      this.coinRoot.visible = true;
      const p = stageWorld(piece.x, piece.y, 0.8);
      const boost = COIN_BOOST;
      this.coinRoot.position.set(...p);
      this.coinRoot.scale.setScalar(PIECE_RADIUS * piece.scale * STAGE.unit * boost);
      setOpacity(this.coinRoot, piece.alpha);
      // fading in (Reduce Motion), it is drawn after the sign's light and the water: before them, it cut
      // its own round hole in them while still too faint to see
      this.coinRoot.children[0].renderOrder = t < T.meet ? 1 : 0;
      this.coinRoot.rotation.set(0, piece.spin, 0);
      const glow = MOLAR_FINISH_GLOW[finish];
      this.coinGlow.visible = true;
      this.coinGlow.position.set(p[0], p[1], p[2] - 0.3);
      this.coinGlow.scale.setScalar(PIECE_RADIUS * STAGE.unit * 5 * piece.glow * (1 + (boost - 1) * 0.4));
      (this.coinGlow.material as THREE.SpriteMaterial).color.setHex(glow.color);
      (this.coinGlow.material as THREE.SpriteMaterial).opacity = piece.alpha * glow.peak;
      if (this.prizeSchool) {
        // its school puffs out as the probe takes it, and swims round it in the piece's own units
        const puff = stardustPuff(t - T.meet, this.reducedMotion, this.puffNow);
        const pts = this.prizeSchool.points;
        pts.position.set(p[0], p[1], p[2]);
        pts.scale.setScalar((PIECE_RADIUS * piece.scale * STAGE.unit * boost) / (PRIZE_MOLAR.cuspRadius * 0.88));
        this.prizeSchool.set(this.reducedMotion ? STARDUST.stillTime : t, puff.spread, this.gpuOn ? 0 : puff.alpha * piece.alpha);
      }
      if (t >= T.meet && t < T.prizeEnd && !this.reducedMotion) {
        this.rays.visible = true;
        this.rays.position.set(p[0], p[1], p[2] - 0.5);
        this.rays.scale.setScalar(PIECE_RADIUS * STAGE.unit * 3.4 * boost);
        this.rays.rotation.z = t * 0.6;
      }
    }

    // the molar, then the mountain with the molar on its summit
    const dy = this.placeMountain(t);
    // where there is no aurora, the city's shape goes off once, high behind the summit, as the probe lands
    // (not under Reduce Motion: its still climb shot has no sky over the summit to hold it)
    if (!hasAurora(this.worldIndex) && !this.reducedMotion && this.mountain.visible) {
      const l = ledge3D(CAMPAIGN_PIECES);
      const top = stageWorld(l[0], l[1] + dy, l[2] * STAGE.unit);
      this.summitBurst[0] = top[0];
      this.summitBurst[1] = top[1] + 4.2;
      this.summitBurst[2] = top[2] - 6;
      this.drawShapedBurst(this.summitBurst, 1.9, t - T.climbHop, this.sparkWhite, 0.11, this.mountainMat.opacity);
    }
    const molar = finaleMolar(t, this.reducedMotion);
    const slotShine = finaleSlotShine(t);
    this.molarFx.value.set(slotShine, -3, 0, 0);
    this.placeMolar(
      molar.x,
      molar.y,
      PRIZE_MOLAR.scale * molar.scale,
      molar.alpha,
      t,
      (i) => (i === this.worldIndex ? (t >= T.slot ? finish : 'empty') : this.finishes[i] ?? 'empty'),
      this.worldIndex,
      slotShine,
      false,
      t < T.molarEnd,
      // this city's school puffs out as its piece clicks in; the others are already there
      this.citySeats,
      1,
      1
    );
    this.placeProbe(t, dy);
    this.leadWithShip(t);
    this.placeWormhole(t);
    relief.models?.placeFoot(t, w / Math.max(1, h), this.reducedMotion);
    this.drift?.update(t, this.reducedMotion, this.camera.position);
    // the probe's trail
    if (this.probe.visible && !this.reducedMotion && !(tour && tourShare(t, false) > 0)) {
      for (let k = 1; k <= 7; k++) {
        const past = finaleProbe(t - k * 0.04, false, this.worldIndex, this.climb.left === 0);
        if (past.space === 'hidden') continue;
        let w: Vec3;
        if (past.space === 'city') {
          const s = skylineWorld(past.x, past.y, 0);
          w = [s[0], s[1], s[2] + 3.5];
        } else {
          w = stageWorld(past.x, past.y, t >= T.molarEnd ? mountainFront(past.x, past.y - dy) * STAGE.unit + 0.45 : 0.6);
        }
        this.sparks.add(w[0], w[1], w[2], this.colA.setHex(0x5eead4), 0.6 * (1 - k / 8), past.space === 'city' ? 0.8 : 0.22);
      }
    }
    this.updateStardust('city', t, w, h);
    this.sparks.end();
    this.streaks.end();
    this.draw();
  }

  /**
   * One frame of the grand finale, `t` seconds in. `allGold`: gold in every city, so every piece is
   * Pristine. `scatterAge`: seconds since a tap on the finished tooth scattered its swarm (Infinity
   * if none).
   */
  renderEnding(t: number, w: number, h: number, allGold: boolean, scatterAge = Infinity): void {
    if (!this.renderer) return;
    this.resize(w, h);
    this.hideStage();
    this.gpuOn = this.gpuPart('ending') !== null && !this.gpuLatched;
    const credit = endingCredit(t);
    this.prepareCredits(t, credit);
    this.setCamera(endingCamera3D(t, this.reducedMotion), w, h, endingFraming(t, w / Math.max(1, h)));
    this.sparks.begin();
    this.streaks.begin();
    if (credit.index >= 0) {
      const relief = this.showOnly(credit.index);
      const city = this.cities[credit.index];
      const within = t - E.creditsStart - credit.index * E.creditSeconds;
      if (city) this.computeBurstFlash(city.plan, within - 0.6, credit.alpha);
      else {
        this.burstA.set(0, 0, 0, 0);
        this.burstB.set(0, 0, 0, 0);
      }
      relief?.update(T.end, this.reducedMotion, credit.alpha, this.reducedMotion ? null : t, this.burstA, this.burstB);
      this.setCreditSky(credit.index, credit.alpha, t);
      if (city) this.drawShow(city, within - 0.6, credit.alpha);
    } else {
      this.showOnly(-1);
      this.setSky(-1, t >= E.finaleStart ? 1 : 0.35, t, 1);
      this.clearShowProps();
    }

    // the molar, its pieces flying in, then a light sweep across it on snap (all Pristine: it turns
    // Pristine white)
    const place = endingMolarPlace(t, this.reducedMotion);
    const snapped = t >= E.snap;
    const isPristine = snapped && allGold;
    let sweepPos = -3;
    let sweepStr = 0;
    if (snapped) {
      const snapAge = t - E.snap;
      if (this.reducedMotion) {
        sweepPos = 0;
        sweepStr = Math.exp(-snapAge / 0.85) * (isPristine ? 0.5 : 0.35);
      } else if (snapAge < 1.35) {
        const s = snapAge / 1.35;
        sweepPos = lerpN(-1.7, 1.8, smooth01(s));
        sweepStr = Math.sin(s * Math.PI) * (isPristine ? 1.0 : 0.65);
      } else if (isPristine && t >= E.face && t - E.face < 1.2) {
        const s = (t - E.face) / 1.2;
        sweepPos = lerpN(-1.5, 1.6, smooth01(s));
        sweepStr = Math.sin(s * Math.PI) * 0.55;
      }
    }
    this.molarFx.value.set(isPristine ? (t >= E.finaleStart ? 1 : 0.45) : 0, sweepPos, sweepStr, 0);
    // With every piece Pristine the molar stands up to face you before its face appears, so the face
    // sits on its smooth side rather than between the cusps.
    // every finished game gets the happy face, so the tooth turns a little toward the player for all
    this.faceTilt = smooth01((t - (E.face - 1.4)) / 1.2);
    // the stardust: each school puffs out as its piece clicks in; once the tooth snaps together
    // they join into one swarm round the whole tooth, which a tap scatters for a moment
    const join = stardustJoin(t, this.reducedMotion, this.joinNow);
    const scatter = stardustScatter(scatterAge, this.reducedMotion);
    this.placeMolar(
      place.x,
      place.y,
      place.scale,
      place.alpha,
      t,
      (i) => (endingPiece(i, t, this.reducedMotion).arrived ? this.finishes[i] ?? 'clean' : 'empty'),
      -1,
      0,
      isPristine,
      true,
      this.endingSeats,
      this.toothSwarm ? join.cusps : 1,
      scatter
    );
    if (credit.index >= 0 && this.molar.visible) {
      // During the credits the camera is out over each city; the molar rides along at the top of
      // the view where the 2D show keeps it: its stage spot mapped onto a plane 14 units ahead.
      const depth = 14;
      const half = Math.tan((this.camera.fov * Math.PI) / 360) * depth;
      const k = (Math.min(w, h) / Math.max(1, h)) * half;
      // a little higher than its stage spot, so its roots clear the credit's words below it
      // (on an upright screen higher still and larger: the picture above it was empty)
      const tall = tallness(w / Math.max(1, h));
      this.tmpP.set(place.x * k, (place.y + 0.25 * place.scale / 0.34 + CREDITS_UPRIGHT.molarUp * tall) * k, -depth);
      this.camera.localToWorld(this.tmpP);
      this.molar.position.copy(this.tmpP);
      this.molar.scale.setScalar(place.scale * k * (1 + CREDITS_UPRIGHT.molarGrow * tall));
    }
    // the pieces in flight
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      const p = endingPiece(i, t, this.reducedMotion);
      let coin = this.flyingCoins[i];
      if (p.arrived || p.alpha <= 0) {
        if (coin) coin.visible = false;
        continue;
      }
      if (!coin) {
        coin = this.coinGroup(i, this.finishes[i] === 'empty' ? 'clean' : this.finishes[i] ?? 'clean');
        this.flyingCoins[i] = coin;
        this.flyingRoot.add(coin);
      }
      coin.visible = true;
      // Over the last part of the flight the coin eases into its socket's own place, turn and size
      // on the tilted 3D molar, so it is already exactly there when it clicks in.
      const flight = Math.max(0, Math.min(1, (t - (E.firstPiece + i * E.pieceGap)) / E.pieceFlight));
      const k = this.reducedMotion ? 1 : smooth01((flight - 0.55) / 0.45);
      const top = molarCuspTop(i);
      this.molar.updateMatrixWorld(true);
      this.tmpP.set(top[0], top[1], top[2] + 0.03);
      this.molar.localToWorld(this.tmpP);
      this.molar.getWorldQuaternion(this.tmpQ);
      const socketScale = PRIZE_MOLAR.cuspRadius * 0.88 * this.molar.scale.x;
      const fly = stageWorld(p.x, p.y, 1);
      coin.position.set(fly[0], fly[1], fly[2]).lerp(this.tmpP, k);
      coin.quaternion.setFromEuler(this.tmpE.set(0, p.spin, 0)).slerp(this.tmpQ, k);
      coin.scale.setScalar(lerpN(PRIZE_MOLAR.cuspRadius * place.scale * p.scale * STAGE.unit, socketScale, k));
      setOpacity(coin, p.alpha);
    }
    this.flyingRoot.visible = true;
    // the finished tooth's swarm: upright round the crown's middle, following the molar
    if (this.toothSwarm && this.molar.visible) {
      const pts = this.toothSwarm.points;
      this.molar.updateMatrixWorld(true);
      this.tmpP.set(PRIZE_MOLAR.bodyCenter.x, PRIZE_MOLAR.bodyCenter.y, -0.3);
      this.molar.localToWorld(this.tmpP);
      pts.position.copy(this.tmpP);
      const s = this.molar.scale.x;
      pts.scale.setScalar(s);
      this.toothSwarm.set(this.reducedMotion ? STARDUST.stillTime : t, join.spread * scatter, this.gpuOn ? 0 : join.tooth * place.alpha);
      // every few seconds a ribbon of motes spirals up toward the stars and fades back into space
      if (join.tooth > 0.01) {
        const out = this.ribbonAt;
        this.colA.setHex(PRIZE_LOOK.starlight);
        this.colB.setHex(0xffffff);
        for (let j = 0; j < STARDUST.ribbon.count; j++) {
          const a = stardustRibbon(j, t, this.reducedMotion, out);
          if (a <= 0.004) continue;
          this.sparks.add(this.tmpP.x + out[0] * s, this.tmpP.y + out[1] * s, this.tmpP.z + out[2] * s, j % 2 === 0 ? this.colA : this.colB, a * join.tooth * place.alpha, 2 * STARDUST.moteSize * s * 1.1);
        }
      }
    }

    // the last scene: the fractal, the signs circling, fireworks
    if (t >= E.finaleStart) {
      const local = t - E.finaleStart;
      const grow = this.reducedMotion ? smooth01(local / 1.0) : smooth01(local / 1.6);
      const fade = 1 - smooth01((t - (E.end - 0.8)) / 0.8);
      this.bulb.visible = true;
      const u = this.bulbMat.uniforms;
      u.uCamPos.value.copy(this.camera.position);
      u.uCamRot.value.setFromMatrix4(this.camera.matrixWorld);
      u.uTanHalf.value = Math.tan(((this.camera.fov * Math.PI) / 180) / 2);
      u.uAspect.value = this.camera.aspect;
      // a fractal sun of starlight rising behind the molar
      const c = stageWorld(place.x, place.y + 0.15, -10);
      u.uCenter.value.set(c[0], c[1], c[2]);
      u.uRadius.value = this.reducedMotion ? 5.2 : 5.2 * (0.2 + 0.8 * grow);
      u.uTime.value = this.reducedMotion ? 0 : local;
      u.uAlpha.value = grow * fade;
      u.uPower.value = this.reducedMotion ? 8 : 6 + 2 * smooth01(local / 3);
      for (let i = 0; i < CAMPAIGN_PIECES; i++) {
        const o = endingEmblemOrbit(i, t, this.reducedMotion);
        const m = this.orbitEmblems[i];
        if (!m) continue;
        m.visible = o.alpha > 0.01;
        m.position.set(...stageWorld(o.x, o.y, 1.2));
        m.scale.setScalar(0.11 * STAGE.unit * o.alpha);
        m.rotation.y = this.reducedMotion ? 0 : local * 1.2 + i;
      }
      if (!this.reducedMotion) {
        ENDING_BURSTS.forEach((burst, b) => {
          const center = stageWorld(burst.x, burst.y, -2 + (b % 3));
          this.colA.setHex(burst.color);
          this.colB.setHex(burst.color2);
          const age = local - burst.t - 0.9;
          if (age >= 0 && age < 0.25) {
            const coreAlpha = 0.45 * smooth01(age / 0.025) * Math.exp(-age / 0.08);
            this.mixed.copy(this.colA).lerp(this.colB, 0.35);
            this.sparks.add(center[0], center[1], center[2], this.mixed, coreAlpha, 0.95 * (0.5 + smooth01(age / 0.12)));
          }
          for (const s of burstSparks3D(burst, b, local, 'fireworks', center, ENDING_BURST_SCALE * STAGE.unit * 0.5)) {
            this.mixed.copy(this.colA).lerp(this.colB, s.mix);
            this.streaks.add(s.x, s.y, s.z, s.px, s.py, s.pz, this.mixed, s.alpha, s.gen === 0 ? 0.09 : 0.065);
          }
        });
      }
      if (allGold && !this.reducedMotion && endingFace(t, allGold).alpha > 0) {
        // starlight rain over everything as delicate shimmering streaks, a few of them starlight blue
        this.colA.setHex(PRIZE_LOOK.rain);
        this.colB.setHex(PRIZE_LOOK.starlight);
        for (let k = 0; k < 120; k++) {
          const a = t - E.face - 0.03 * k;
          if (a < 0) continue;
          const fall = (a * (0.9 + 0.7 * ((k * 37) % 11) / 11)) % 5;
          const x = (((k * 53) % 97) / 97 - 0.5) * 30;
          const y = 22 - fall * 4.4;
          const z = (((k * 29) % 41) / 41) * 12;
          this.streaks.add(x, y, z, x, y + 0.65, z, k % 6 === 0 ? this.colB : this.colA, 0.8, 0.06);
        }
      }
    }
    this.updateStardust('ending', t, w, h);
    this.sparks.end();
    this.streaks.end();
    this.draw();
  }

  // ---------------------------------------------------------------------------------- the GPU stardust

  /**
   * The GPU stardust's frame: the molar's pose (its own transform while it shows, else where the
   * shared timeline puts it), the finger as a ray in the molar's units, then the part's steps.
   */
  /** This part of the show's GPU stardust, or null. */
  private gpuPart(segment: StardustSegment): FinaleStardustGpu | null {
    for (let i = 0; i < this.gpuParts.length; i++) if (this.gpuParts[i].segment === segment) return this.gpuParts[i];
    return null;
  }

  private updateStardust(segment: StardustSegment, t: number, w: number, h: number): void {
    for (let i = 0; i < this.gpuParts.length; i++) {
      const g = this.gpuParts[i];
      if (g.segment !== segment || this.gpuLatched) g.hide();
    }
    this.gpuVisible = false;
    const gpu = this.gpuLatched ? null : this.gpuPart(segment);
    if (!gpu) return;
    this.lastW = w;
    this.lastH = h;
    const pose = this.stardustPose;
    if (this.molar.visible) {
      // its own place, turn and size (during the ending's credits it rides with the camera)
      pose.position[0] = this.molar.position.x;
      pose.position[1] = this.molar.position.y;
      pose.position[2] = this.molar.position.z;
      pose.scale = this.molar.scale.x;
      pose.pitch = this.molar.rotation.x;
      pose.yaw = this.molar.rotation.y;
    } else {
      stardustMolarPose(segment, t, this.reducedMotion, pose);
    }
    this.posePos.set(pose.position[0], pose.position[1], pose.position[2]);
    this.poseQuat.setFromEuler(this.poseEuler.set(pose.pitch, pose.yaw, 0));
    this.poseScale.setScalar(pose.scale);
    this.poseMatrix.compose(this.posePos, this.poseQuat, this.poseScale);
    const touch = this.updateTouch(segment, t);
    gpu.frame(t, this.poseMatrix, touch);
    this.gpuVisible = gpu.points.visible;
  }

  /** The camera as the shared touch rule wants it (after setCamera). */
  private fillStardustCamera(w: number, h: number): StardustCamera {
    const cam = this.stardustCam;
    this.camera.updateMatrixWorld();
    const e = this.camera.matrixWorld.elements;
    cam.pos[0] = this.camera.position.x;
    cam.pos[1] = this.camera.position.y;
    cam.pos[2] = this.camera.position.z;
    cam.right[0] = e[0];
    cam.right[1] = e[1];
    cam.right[2] = e[2];
    cam.up[0] = e[4];
    cam.up[1] = e[5];
    cam.up[2] = e[6];
    cam.forward[0] = -e[8];
    cam.forward[1] = -e[9];
    cam.forward[2] = -e[10];
    cam.tanHalf = Math.tan(((this.camera.fov * Math.PI) / 180) / 2);
    cam.width = w;
    cam.height = h;
    return cam;
  }

  private updateTouch(segment: StardustSegment, t: number): StardustTouch | null {
    const rec = this.touchRec;
    const inWindow = segment === 'ending' && t >= STARDUST_TOUCH_WINDOW.from && t < STARDUST_TOUCH_WINDOW.to && !this.reducedMotion;
    if (!inWindow) {
      rec[3] = 0;
      this.touchFirst = true;
      this.tapPending = false;
      return rec[7] > t - 1 ? rec : null;
    }
    if (this.touchDown) {
      stardustTouchRay(this.touchX, this.touchY, this.fillStardustCamera(this.lastW, this.lastH), this.stardustPose, this.rayOut);
      for (let i = 0; i < 3; i++) {
        rec[i] = this.rayOut[i];
        rec[4 + i] = this.rayOut[3 + i];
        this.touchHit[i] = this.rayOut[6 + i];
      }
      stardustTouchVelocity(this.touchVel, this.touchLastHit, this.touchHit, t - this.touchLastT, this.touchFirst, this.touchVel);
      for (let i = 0; i < 3; i++) {
        rec[8 + i] = this.touchVel[i];
        this.touchLastHit[i] = this.touchHit[i];
      }
      rec[3] = 1;
      this.touchFirst = false;
      this.touchLastT = t;
    } else {
      rec[3] = 0;
      this.touchFirst = true;
    }
    if (this.tapPending) {
      rec[7] = t;
      this.tapPending = false;
    }
    return rec;
  }

  /**
   * A finger goes down at (x, y) on the canvas (CSS px): true if it landed on the tooth's stardust
   * while it can be touched (the caller then keeps the pointer), which also taps (a burst).
   */
  stardustTouchStart(x: number, y: number, endingT: number): boolean {
    if (!this.gpuOn || this.gpuLatched || this.reducedMotion || !this.gpuPart('ending')) return false;
    if (endingT < STARDUST_TOUCH_WINDOW.from || endingT >= STARDUST_TOUCH_WINDOW.to) return false;
    stardustTouchRay(x, y, this.fillStardustCamera(this.lastW, this.lastH), this.stardustPose, this.rayOut);
    if (this.rayOut[9] < 0.5) return false;
    // the ray where it landed, now: a tap that lifts before the next frame still bursts here
    for (let i = 0; i < 3; i++) {
      this.touchRec[i] = this.rayOut[i];
      this.touchRec[4 + i] = this.rayOut[3 + i];
    }
    this.touchDown = true;
    this.touchX = x;
    this.touchY = y;
    this.tapPending = true;
    this.touchFirst = true;
    return true;
  }

  stardustTouchMove(x: number, y: number): void {
    this.touchX = x;
    this.touchY = y;
  }

  /** The finger lifted, was cancelled, or the page lost focus: nothing stays held. */
  stardustTouchEnd(): void {
    this.touchDown = false;
    this.touchFirst = true;
    this.touchRec[3] = 0;
  }

  /** Whether the GPU stardust was drawn this frame (the kill switch only counts those frames). */
  get stardustOnScreen(): boolean {
    return this.gpuVisible;
  }

  /** The kill switch latched: the closed-form swarm for the rest of this show. */
  latchStardust(): void {
    this.gpuLatched = true;
    this.stardustTouchEnd();
    for (const g of this.gpuParts) g.hide();
  }

  stardustStatus(): FinaleStardustStatus {
    const running = this.gpuParts.length > 0 && !this.gpuLatched;
    let motes = 0;
    for (const g of this.gpuParts) motes = Math.max(motes, g.count);
    return { backend: running ? 'gpu' : 'closed-form', tier: running ? this.gpuTier : null, motes: running ? motes : 0, reason: this.gpuLatched ? 'latched' : this.gpuReason };
  }

  /** The GPU stardust's own update on the last frame (ms), for the test diary. */
  stardustWorkMs(): number {
    let ms = 0;
    for (let i = 0; i < this.gpuParts.length; i++) ms = Math.max(ms, this.gpuParts[i].lastWorkMs);
    return ms;
  }

  /**
   * Where the ending's face goes on screen (CSS pixels): the middle of the molar's front wall once it
   * has stood up, and how many pixels one molar unit spans there.
   */
  /** Where each city's bubble over the molar's pieces is on screen (CSS pixels), with its radius. */
  cuspBubblesOnScreen(w: number, h: number): { index: number; x: number; y: number; r: number }[] {
    if (!this.molar.visible) return [];
    this.molar.updateMatrixWorld(true);
    const out: { index: number; x: number; y: number; r: number }[] = [];
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const radiusLocal = PRIZE_MOLAR.cuspRadius * CUSP_BUBBLE.radius;
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      const c = this.molar.localToWorld(new THREE.Vector3(...cuspBubbleLocal(i)));
      // a bubble is round from every side: its screen radius is its world radius at that distance
      const worldRadius = radiusLocal * this.molar.scale.x;
      const p = c.clone().project(this.camera);
      if (p.z > 1) continue;
      const e = c.clone().addScaledVector(right, worldRadius).project(this.camera);
      const x = (p.x * 0.5 + 0.5) * w;
      const y = (-p.y * 0.5 + 0.5) * h;
      out.push({ index: i, x, y, r: Math.hypot((e.x * 0.5 + 0.5) * w - x, (-e.y * 0.5 + 0.5) * h - y) });
    }
    return out;
  }

  molarFaceOnScreen(w: number, h: number): { x: number; y: number; u: number } | null {
    if (!this.molar.visible) return null;
    this.molar.updateMatrixWorld(true);
    const o = PRIZE_MOLAR.bodyCenter;
    const front = molarOutlineRadius(-Math.PI / 2) * 1.05;
    const local = new THREE.Vector3(o.x, o.y - front, -0.16);
    const c = this.molar.localToWorld(local.clone()).project(this.camera);
    const side = this.molar.localToWorld(local.clone().add(new THREE.Vector3(1, 0, 0))).project(this.camera);
    if (c.z > 1) return null;
    const x = (c.x * 0.5 + 0.5) * w;
    const y = (-c.y * 0.5 + 0.5) * h;
    const sx = (side.x * 0.5 + 0.5) * w;
    const sy = (-side.y * 0.5 + 0.5) * h;
    return { x, y, u: Math.hypot(sx - x, sy - y) };
  }

  /** Follows a Reduce Motion change mid-show: every frame reads it, so the next one fades instead. */
  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    for (const g of this.gpuParts) g.setReducedMotion(reduced);
    if (reduced) this.stardustTouchEnd();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.canvasEl?.removeEventListener('webglcontextlost', this.onContextLost);
    if (this.gpuParts) {
      for (const g of this.gpuParts) g.dispose();
      this.gpuParts.length = 0;
    }
    for (const r of this.reliefs.values()) r.dispose();
    this.standing?.dispose();
    this.creditsCity?.relief.dispose();
    this.drift?.dispose();
    this.ship?.dispose();
    for (const d of this.disposables) d.dispose();
    this.sparks.dispose();
    this.streaks.dispose();
    this.glow.dispose();
    this.beads?.dispose();
    this.mountain.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    // the wormhole's two rings of teeth hang straight off the scene, not under the mountain
    this.wormholePorcelain.dispose();
    this.wormholeAccent.dispose();
    this.envTarget?.dispose();
    this.env?.dispose();
    // give the WebGL context back now, not whenever the garbage collector runs: two live contexts
    // can push the game's own canvas out on a phone
    this.renderer?.forceContextLoss();
    this.renderer?.dispose();
    this.renderer = null;
  }
}

/** Fades every material in a group (the coins), going into the transparent pass only while fading. */
function setOpacity(group: THREE.Object3D, alpha: number): void {
  group.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      m.opacity = alpha;
      m.transparent = alpha < 0.999;
    }
  });
}

function lerpN(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}
