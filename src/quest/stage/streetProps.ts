// G3.2-G3.4: the street props a city shows in the cab (placed by propPlacement.ts, shaped by
// propShapes.ts). Hidden at the table. Their draws, per eye:
//
// - the static batch: every kerb lamp body, district gate, pylon and the grounded landmark merged into
//   one geometry under the shared prop matcap, each object's district tint and foot darkening baked into
//   its vertex colours. A textured landmark (one whose file has UVs) also samples its picture, the batch's
//   one map (uMap: the city's landmark picture, or one white texel; untextured shapes carry aUv u < 0 and
//   skip it), so the batch stays one draw. Each placed object keeps its stable id, district, transform and index span; the
//   batch draws one active index range, so a test hook can leave exactly one object out (omit()) and the
//   triangles counted are the ones submitted;
// - the bulbs: one InstancedMesh (one per lamp, on the lamp's own transform), dim slate until the
//   lamp's district is sealed, then warm golden cream, lamp by lamp along the kerb (all at once under
//   Reduce Motion). Lit bulbs also get small halos in the cab's halo batch (cabLamps.ts, no new draw);
// - the crumbs: one InstancedMesh per shape (sugar cubes, wrapped sweets), the nearest CRUMB_CAP each
//   within CRUMB_RADIUS_M on still-dirty ground; a shown crumb whose cell is scrubbed clean pops (a burst
//   through bursts.ts and sugar-gold glints), as mounds do. Leaving the range, the cap or the city is not a pop;
// - the contact shadows: one InstancedMesh of soft cool-slate ovals under lamps, gate pillars, crumbs and
//   the grounded landmark (depth-tested, writing no depth, pulled forward by polygon offset);
// - the stars: one InstancedMesh shared by the gate keystone stars (a front and a rear star on each
//   earned gate), the glints (camera-facing, short-lived: mound pops, crumb pops, the seal's run along
//   the district's lamps) and the no-art ring's gold finial. Each instance has an owner id and a
//   billboard flag;
// - Aurora's hovering satellite: its own draw (it bobs; still under Reduce Motion).

import * as THREE from 'three';
import { CELL_SIZE, CLEAN_THRESHOLD } from '../../config/gameConfig';
import { sampleTerrainHeight } from '../../engine/physics/CollisionSystem';
import type { WorldCartridge } from '../../engine/types';
import { GATE_MAP, GATE_U, plainMap, propMap } from './gateLook';
import type { PropAssets } from './propAssets';
import { GATE_STAR, type CityProps, type PlacedProp } from './propPlacement';
import { pylonGeometry, shadowDiscGeometry, shapeFor, starPropGeometry } from './propShapes';
import { CAB_NEAR_FADE_M } from './closeUp';

/** Static kit props (lamps and gates) submitted within this distance of the eye (metres, with 1 m exit hysteresis). */
export const PROP_KIT_RANGE_M = 24;
const PROP_KIT_EXIT_M = 25;

/** Crumbs drawn per shape, nearest first, and how far out (metres). */
export const CRUMB_CAP = 24;
export const CRUMB_RADIUS_M = 18;
/** A crumb shows once its cell is this dirty, and stays (hysteresis) until the cell is clean. */
export const CRUMB_SHOW_DENSITY = 0.4;

/** Bulb colours (sRGB hex): unlit dim slate blue, lit warm golden cream. */
export const BULB_COLORS = { unlit: 0x8a9aa0, lit: 0xffe89e } as const;
/** A sealed district's lamps light one after another along the kerb, this far apart (seconds). */
export const SEAL_LAMP_STEP_SEC = 0.15;
/** Glint colours (sRGB hex): mint for mound pops, sugar gold for crumb pops, fluoride gold for the seal. */
export const GLINT_COLORS = { mound: 0x8ff0dc, crumb: 0xffe588, seal: 0xfacc15 } as const;
/** A glint's life (seconds), its outer radius (metres), how high it floats over the ground (metres) and how far round a pop's middle the others stand (metres, clear of the middle one's tips). */
export const GLINT = { lifeSec: 0.5, grow: 0.08, radius: 0.2, liftMin: 0.15, liftMax: 0.45, perPop: 4, spread: 0.7 } as const;
/** The glint pool (and the stars' instance cap: the static ones come first). */
export const GLINT_POOL = 48;
export const STAR_CAP = 64;
/** The gate's keystone star colour (sRGB hex) and the pylon finial's. */
export const GATE_STAR_COLOR = 0xfacc15;
export const FINIAL = { color: 0xfacc15, radius: 0.45, lift: 0.6 } as const;
/** The banner's district tint (the zone bar's teal, sRGB hex), and how much of it the white cloth takes. */
export const BANNER_TINT = { color: 0x2dd4bf, mix: 0.82 } as const;
/** The props' slight city tint (the cab paint's own hue of the city's horizon). */
export const PROP_TINT_MIX = 0.08;
/** The landmark picture's anisotropic filtering (the renderer clamps it to what the GPU has). */
export const PROP_MAP_ANISOTROPY = 4;
/** Contact shadows: colour (sRGB hex), darkness at the centre, and size against the footprint. */
export const SHADOW = { color: 0x1c2733, strength: 0.42, lift: 0.015 } as const;
/** Aurora's satellite bob: amplitude (metres) and period (seconds). */
export const HOVER_BOB = { amp: 0.18, periodSec: 6 } as const;

const PROP_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute vec2 aUv;
  varying vec3 vColor;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vViewPos;
  varying vec3 vNormalV;
  void main() {
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = m * instanceMatrix;
    #endif
    vec4 wp = m * vec4(position, 1.0);
    vec4 vp = viewMatrix * wp;
    vNormalV = normalize(mat3(viewMatrix) * mat3(m) * normal);
    vColor = aColor;
    vUv = aUv;
    #ifdef USE_INSTANCING_COLOR
      vColor = instanceColor;
    #endif
    vWorld = wp.xyz;
    vViewPos = vp.xyz;
    gl_Position = projectionMatrix * vp;
  }
`;

// The cab paint's matcap look (cabMaterials.ts: sRGB light in rgb, a linear highlight in alpha), the
// city's slight tint, the cab's depth cue (the enamel's own uDepthCue object, same fog colour as
// OralLighting's attenuateOralLight) and the street entities' near-fade dither. A textured shape's
// colour is its picture (linear: the map is sRGB) times its vertex colour (white with the foot darkening);
// the picture is sampled on every fragment and kept or not by aUv's sign, so its mip level never comes
// from a branch; a gate's u starts at 2 (gateLook.ts) and picks the gates' own picture the same way. Lit bulbs
// (PROP_GLOW) glow in their instance colour instead.
const PROP_FRAG = /* glsl */ `
  uniform sampler2D uMatcap;
  uniform sampler2D uMap;
  uniform sampler2D uGate;
  uniform vec3 uTint;
  uniform float uTintMix;
  uniform vec2 uDepthCue;
  uniform vec4 uQuestNear;
  varying vec3 vColor;
  varying vec2 vUv;
  varying vec3 vWorld;
  varying vec3 vViewPos;
  varying vec3 vNormalV;
  float questDither() {
    return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  }
  void main() {
    if (uQuestNear.x > 0.5) {
      float d = distance(cameraPosition.xz, vWorld.xz) * uQuestNear.y;
      float f = clamp((d - uQuestNear.z) / (uQuestNear.w - uQuestNear.z), 0.0, 1.0);
      if (f < 1.0 && f <= questDither()) discard;
    }
    vec3 n = normalize(vNormalV);
    if (!gl_FrontFacing) n = -n;
    vec3 viewDir = normalize(-vViewPos);
    vec3 x = normalize(vec3(viewDir.z, 0.0, -viewDir.x));
    vec3 y = cross(viewDir, x);
    vec2 uv = vec2(dot(x, n), dot(y, n)) * 0.495 + 0.5;
    vec4 mc = texture2D(uMatcap, uv);
    #ifdef PROP_GLOW
      vec3 c = vColor * (0.82 + 0.18 * max(dot(n, viewDir), 0.0)) + vColor * mc.a * 0.35;
      // A bulb not yet lit is frosted glass in the street's own light (its colour's red tells the two apart).
      if (vColor.r < 0.6) c = vColor * mc.rgb + vec3(mc.a) * 0.35;
    #else
      float gate = step(1.5, vUv.x);
      vec3 picture = mix(texture2D(uMap, max(vUv, vec2(0.0))).rgb, texture2D(uGate, vec2(vUv.x - 2.0 * gate, vUv.y)).rgb, gate);
      vec3 base = vColor * mix(vec3(1.0), picture, step(0.0, vUv.x));
      vec3 c = base * mix(vec3(1.0), uTint, uTintMix) * mc.rgb + vec3(mc.a) * 0.35;
    #endif
    float beyond = max(0.0, distance(cameraPosition, vWorld) - uDepthCue.x);
    c = mix(vec3(0.045, 0.095, 0.145), c, exp2(-beyond * uDepthCue.y));
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;

const SHADOW_VERT = /* glsl */ `
  attribute float aShade;
  varying float vShade;
  void main() {
    vShade = aShade;
    gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
const SHADOW_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uStrength;
  varying float vShade;
  void main() {
    float a = uStrength * vShade * vShade * (3.0 - 2.0 * vShade);
    gl_FragColor = vec4(uColor, a);
    #include <colorspace_fragment>
  }
`;

/** What the street things' contact shadows are drawn with: an instanced mesh whose points carry `aShade`, 1 (dark) to 0. */
export function contactShadowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'quest-prop-shadow',
    uniforms: { uColor: { value: new THREE.Color(SHADOW.color) }, uStrength: { value: SHADOW.strength } },
    vertexShader: SHADOW_VERT,
    fragmentShader: SHADOW_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    side: THREE.DoubleSide,
  });
}

// The shared star: per instance aStar = (billboard 0/1, birth time, life: 0 for ever). A billboard turns
// to face the eye (its outline is never seen edge-on); under normal motion a glint grows in over GLINT.grow s
// and fades/shrinks out by the end of its life; under Reduce Motion (uStill > 0.5) a live glint holds still.
const STAR_VERT = /* glsl */ `
  attribute vec3 aStar;
  uniform float uTime;
  uniform float uGrow;
  uniform float uStill;
  varying vec3 vNormalV;
  varying vec3 vWorld;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = instanceColor;
    mat4 m = modelMatrix * instanceMatrix;
    float k = 1.0;
    float a = 1.0;
    if (aStar.z > 0.0) {
      float age = uTime - aStar.y;
      if (uStill > 0.5) {
        k = age >= 0.0 && age < aStar.z ? 1.0 : 0.0;
        a = k;
      } else {
        float enter = smoothstep(0.0, uGrow, age);
        k = enter * (1.0 - smoothstep(aStar.z * 0.55, aStar.z, age));
        a = enter * (1.0 - smoothstep(aStar.z * 0.45, aStar.z, age));
      }
    }
    vAlpha = a;
    vec4 wp;
    if (aStar.x > 0.5) {
      vec3 centre = (m * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      // A glint beside the brush is as near as a hand: there it is drawn no wider than about 6 degrees.
      float s = length(m[0].xyz);
      if (aStar.z > 0.0) s = min(s, 0.055 * distance(cameraPosition, centre));
      s *= k;
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      vec3 back = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
      wp = vec4(centre + (right * position.x + up * position.y + back * position.z) * s, 1.0);
      vNormalV = normal;
    } else {
      wp = m * vec4(position * k, 1.0);
      vNormalV = normalize(mat3(viewMatrix) * mat3(m) * normal);
    }
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const STAR_FRAG = /* glsl */ `
  uniform vec2 uDepthCue;
  varying vec3 vNormalV;
  varying vec3 vWorld;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    if (vAlpha <= 0.001) discard;
    vec3 n = normalize(vNormalV);
    float face = abs(n.z);
    // Lit from above and a little from the left: its facets are what makes it a star and not a paper cut-out.
    vec3 c = vColor * (0.62 + 0.3 * face + 0.34 * dot(n.xy, vec2(-0.45, 0.89)));
    float beyond = max(0.0, distance(cameraPosition, vWorld) - uDepthCue.x);
    c = mix(vec3(0.045, 0.095, 0.145), c, exp2(-beyond * uDepthCue.y));
    gl_FragColor = vec4(c, vAlpha);
    #include <colorspace_fragment>
  }
`;

/** The shared star's look: for the street's own stars, and for those that fly to the dash (sealFlight.ts). */
export function propStarMaterial(depthCue: THREE.IUniform<THREE.Vector2>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'quest-prop-star',
    uniforms: { uTime: { value: 0 }, uGrow: { value: GLINT.grow }, uStill: { value: 0 }, uDepthCue: depthCue },
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    transparent: true,
    depthTest: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** One placed object in the static batch. */
export interface BatchObject {
  id: string;
  kind: PlacedProp['kind'];
  district: number;
  x: number;
  z: number;
  inRange: boolean;
  /** Its span in the full index array. */
  start: number;
  count: number;
  matrix: THREE.Matrix4;
}

/** A live star: its owner (a gate, a lamp, a popped cell or the finial), whether it faces the eye, when it was born and how long it lives (0: for ever). */
export interface LiveStar {
  owner: string;
  group: 'gate' | 'glint' | 'finial';
  billboard: boolean;
  birthSec: number;
  lifeSec: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  color: number;
  /** True for travelling seal glints along kerb lamps (purged immediately when Reduce Motion is enabled). */
  seal?: boolean;
  /** Batch object index for gate stars (hidden whenever their parent gate is outside PROP_KIT_RANGE_M). */
  batchIndex?: number;
  /** A gate star's full transform (billboards use only the centre and radius). */
  matrix?: THREE.Matrix4;
}

export interface PropFrame {
  nowSec: number;
  eye: { x: number; y: number; z: number };
  reducedMotion: boolean;
  /** The plaque grid now. */
  grid: { gridW: number; gridH: number; density: ArrayLike<number>; rgbaBuffer: ArrayLike<number> };
  /** Each district's seal start (render clock, seconds), or undefined while unsealed. */
  sealStartSec: readonly (number | undefined)[];
  metresPerUnit: number;
}

export interface CrumbPop {
  id: string;
  cell: number;
  x: number;
  y: number;
  z: number;
}

let sharedMatcap: THREE.DataTexture | null = null;
/** The prop matcap, made once for the page (the cab paint's gloss look). */
export function propMatcapTexture(pixels: () => Uint8Array, make: (p: Uint8Array) => THREE.DataTexture): THREE.DataTexture {
  if (!sharedMatcap) sharedMatcap = make(pixels());
  return sharedMatcap;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpE = new THREE.Euler(0, 0, 0, 'YXZ');
const tmpV = new THREE.Vector3();

/**
 * The batch's map when the city's landmark has no picture: one white texel (shared, never disposed;
 * every prewarm uploads it, so it is resident from the first city whether or not that city uses it).
 */
export const WHITE_MAP = plainMap('quest-prop-map-white', 255, 255, 255);

const tmpN = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpC = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const ZERO_MAT = new THREE.Matrix4().makeScale(0, 0, 0);

/** A placed prop's transform: foot at (x, y + hover, z), yaw about +y, then pitch about its x, scale. */
export function propMatrix(p: PlacedProp, out = new THREE.Matrix4()): THREE.Matrix4 {
  tmpE.set(p.pitch, p.yaw, 0, 'YXZ');
  tmpQ.setFromEuler(tmpE);
  return out.compose(tmpV.set(p.x, p.y + (p.hoverY ?? 0), p.z), tmpQ, tmpS.set(p.scale, p.scale, p.scale));
}

/** A crumb's transform: tilted to the ground's normal, turned by its yaw about that normal. */
export function crumbMatrix(p: PlacedProp, out = new THREE.Matrix4()): THREE.Matrix4 {
  tmpQ.setFromUnitVectors(UP, tmpN.set(p.normal.x, p.normal.y, p.normal.z));
  tmpQ2.setFromAxisAngle(UP, p.yaw);
  return out.compose(tmpV.set(p.x, p.y - 0.01, p.z), tmpQ.multiply(tmpQ2), tmpS.set(p.scale, p.scale, p.scale));
}

export class StreetProps {
  readonly group = new THREE.Group();
  readonly placed: CityProps;
  readonly batch: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null;
  readonly fullIndex: Uint16Array | Uint32Array | null;
  readonly objects: BatchObject[] = [];
  readonly hover: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null;
  readonly bulbs: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly crumbMeshes: { crumbCubes: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>; crumbSweet: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial> };
  readonly shadows: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly stars: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly material: THREE.ShaderMaterial;
  readonly glowMaterial: THREE.ShaderMaterial;
  /** The city's landmark picture (the batch's uMap), or null (one white texel instead). */
  readonly map: THREE.Texture | null;
  /** The decoded image behind `map` (closed with the props; a lost context re-uploads from it meanwhile). */
  private readonly picture: ImageBitmap | null;
  readonly starMaterial: THREE.ShaderMaterial;
  readonly shadowMaterial: THREE.ShaderMaterial;
  /** The live stars, in draw order (static ones first). */
  readonly live: LiveStar[] = [];
  /** Each lamp's order along its district's kerb run (0 first), for the seal's lamp-by-lamp lighting. */
  readonly lampOrder: number[];
  /** The bulbs lit now (lamp index), and each lamp's bulb centre (world). */
  readonly lit: boolean[];
  readonly bulbCentres: THREE.Vector3[];
  private readonly lampMatrices: THREE.Matrix4[];
  private readonly lampBatchIndex: number[];
  private readonly gateBatchIndex: number[];
  private readonly staticShadowMatrices: THREE.Matrix4[];
  private readonly staticShadowObjIndex: number[];
  private readonly crumbMatrices: THREE.Matrix4[];
  private readonly crumbShadowMatrices: THREE.Matrix4[];
  /** Crumbs shown now (placed index), and the pops the last update() returned. */
  shownCrumbs = new Set<number>();
  private spareCrumbs = new Set<number>();
  private readonly pops: CrumbPop[] = [];
  private readonly shadowSlots: number;
  private readonly staticShadowCount: number;
  /** Seal glints still to fire: lamp index and when. */
  private pending: Array<{ lamp: number; atSec: number }> = [];
  private sealSeen: (number | undefined)[] = [];
  private starsDirty = true;
  private hoverBase = 0;
  private readonly litIdx: number[] = [];
  private readonly crumbPickPool: Array<{ i: number; d2: number }> = [];
  private rangeInitialized = false;

  constructor(
    readonly cartridge: WorldCartridge,
    assets: PropAssets,
    placed: CityProps,
    shared: { matcap: THREE.Texture; depthCue: THREE.IUniform<THREE.Vector2>; tint: THREE.Color },
    /** The landmark's decoded picture (these props own it and close it on dispose), or null. */
    picture: ImageBitmap | null = null,
  ) {
    this.placed = placed;
    this.group.name = 'quest-street-props';
    const near = { value: new THREE.Vector4(0, 1, CAB_NEAR_FADE_M.hidden, CAB_NEAR_FADE_M.full) };
    const lmAsset = placed.landmark?.asset;
    this.picture = lmAsset ? picture : null;
    if (!this.picture) picture?.close();
    this.map = lmAsset && this.picture ? propMap(this.picture, lmAsset, PROP_MAP_ANISOTROPY) : null;
    const map = { value: this.map ?? WHITE_MAP };
    const uniforms = () => ({
      uMap: map,
      uGate: GATE_MAP,
      uMatcap: { value: shared.matcap },
      uTint: { value: shared.tint.clone() },
      uTintMix: { value: PROP_TINT_MIX },
      uDepthCue: shared.depthCue,
      uQuestNear: near,
    });
    this.material = new THREE.ShaderMaterial({ name: 'quest-prop', uniforms: uniforms(), vertexShader: PROP_VERT, fragmentShader: PROP_FRAG, side: THREE.DoubleSide });
    this.glowMaterial = new THREE.ShaderMaterial({ name: 'quest-prop-glow', uniforms: uniforms(), vertexShader: PROP_VERT, fragmentShader: PROP_FRAG, defines: { PROP_GLOW: '' } });

    // ---- The static batch (all shapes built through shapeFor / pylonGeometry) ----
    const parts: Array<{ geo: THREE.BufferGeometry; matrix: THREE.Matrix4; p: PlacedProp }> = [];
    const lampGeo = shapeFor('lamp', assets, placed.lamps[0]?.scale ?? 1);
    this.lampBatchIndex = [];
    for (const p of placed.lamps) {
      this.lampBatchIndex.push(parts.length);
      parts.push({ geo: lampGeo, matrix: propMatrix(p), p });
    }
    const gateGeo = placed.gates.length ? this.gateGeometry(assets) : null;
    this.gateBatchIndex = [];
    for (const p of placed.gates) {
      this.gateBatchIndex.push(parts.length);
      parts.push({ geo: gateGeo!, matrix: propMatrix(p), p });
    }
    const pylonGeos = placed.pylons.map((p) => pylonGeometry(p.height ?? 6, p.gold === true));
    placed.pylons.forEach((p, i) => parts.push({ geo: pylonGeos[i], matrix: propMatrix(p), p }));
    const lm = placed.landmark;
    const lmGeo = lm ? shapeFor(lm.asset!, assets, lm.scale) : null;
    let lmBatchIndex = -1;
    if (lm && lmGeo && !(lm.hoverY! > 0)) {
      lmBatchIndex = parts.length;
      parts.push({ geo: lmGeo, matrix: propMatrix(lm), p: lm });
    }
    if (parts.length > 0) {
      const merged = this.merge(parts);
      this.fullIndex = (merged.getIndex()!.array as Uint16Array | Uint32Array).slice();
      this.batch = new THREE.Mesh(merged, this.material);
      this.batch.name = 'quest-prop-batch';
      this.group.add(this.batch);
    } else {
      this.fullIndex = null;
      this.batch = null;
    }
    lampGeo.dispose();
    gateGeo?.dispose();
    for (const g of pylonGeos) g.dispose();

    // ---- Aurora's hovering landmark ----
    if (lm && lmGeo && lm.hoverY! > 0) {
      this.hover = new THREE.Mesh(lmGeo, this.material);
      this.hover.name = 'quest-prop-hover';
      propMatrix(lm, this.hover.matrix);
      this.hover.matrix.decompose(this.hover.position, this.hover.quaternion, this.hover.scale);
      this.hoverBase = this.hover.position.y;
      this.group.add(this.hover);
    } else {
      this.hover = null;
      lmGeo?.dispose();
    }

    // ---- The bulbs ----
    const nLamps = placed.lamps.length;
    this.bulbs = new THREE.InstancedMesh(shapeFor('bulb', assets), this.glowMaterial, Math.max(1, nLamps));
    this.bulbs.name = 'quest-prop-bulbs';
    this.bulbs.count = nLamps;
    this.bulbs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bulbs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, nLamps) * 3), 3);
    this.bulbs.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.lit = placed.lamps.map(() => false);
    this.lampMatrices = [];
    this.bulbCentres = placed.lamps.map((p, i) => {
      const m = propMatrix(p);
      this.lampMatrices.push(m);
      this.bulbs.setMatrixAt(i, m);
      this.bulbs.setColorAt(i, tmpC.setHex(BULB_COLORS.unlit));
      return new THREE.Vector3(0, (assets.kerb_lamp_bulb.min[1] + assets.kerb_lamp_bulb.max[1]) / 2, 0).applyMatrix4(m);
    });
    this.bulbs.visible = nLamps > 0;
    if (nLamps > 0) this.bulbs.computeBoundingSphere();
    this.group.add(this.bulbs);
    // Lamp order within each district: their placement order (along each kerb line in turn).
    const seen: number[] = [];
    this.lampOrder = placed.lamps.map((p) => {
      seen[p.district] = (seen[p.district] ?? -1) + 1;
      return seen[p.district];
    });

    // ---- The crumbs (static transforms cached once at mount: zero per-frame allocations) ----
    const crumb = (kind: 'crumbCubes' | 'crumbSweet') => {
      const mesh = new THREE.InstancedMesh(shapeFor(kind, assets, 2.35), this.material, CRUMB_CAP);
      mesh.name = `quest-prop-${kind}`;
      mesh.count = 0;
      mesh.visible = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
      return mesh;
    };
    this.crumbMeshes = { crumbCubes: crumb('crumbCubes'), crumbSweet: crumb('crumbSweet') };
    this.crumbMatrices = placed.crumbs.map((c) => crumbMatrix(c));
    this.crumbShadowMatrices = placed.crumbs.map((c) => {
      const s = 0.24 * c.scale;
      tmpQ.setFromUnitVectors(UP, tmpN.set(c.normal.x, c.normal.y, c.normal.z));
      return new THREE.Matrix4().compose(tmpV.set(c.x, c.y + SHADOW.lift, c.z), tmpQ, tmpS.set(s, 1, s));
    });

    // ---- The contact shadows: static ones first, then a slot per drawn crumb ----
    this.shadowMaterial = contactShadowMaterial();
    const statics: THREE.Matrix4[] = [];
    const staticOwners: number[] = [];
    const disc = (x: number, z: number, rx: number, rz: number, yaw: number) => {
      const y = this.terrainY(x, z) + SHADOW.lift;
      return new THREE.Matrix4().compose(tmpV.set(x, y, z), tmpQ.setFromAxisAngle(UP, yaw), tmpS.set(rx, 1, rz));
    };
    placed.lamps.forEach((p, i) => {
      statics.push(disc(p.x, p.z, 0.42 * p.scale, 0.42 * p.scale, 0));
      staticOwners.push(this.lampBatchIndex[i]);
    });
    placed.gates.forEach((p, i) => {
      const across = { x: Math.cos(p.yaw), z: -Math.sin(p.yaw) };
      for (const s of [1, -1]) {
        statics.push(disc(p.x + across.x * 1.31 * p.scale * s, p.z + across.z * 1.31 * p.scale * s, 0.75 * p.scale, 0.75 * p.scale, p.yaw));
        staticOwners.push(this.gateBatchIndex[i]);
      }
    });
    if (lm && !(lm.hoverY! > 0)) {
      const b = assets[lm.asset!];
      statics.push(disc(lm.x, lm.z, ((b.max[0] - b.min[0]) / 2) * lm.scale * 1.12, ((b.max[2] - b.min[2]) / 2) * lm.scale * 1.12, lm.yaw));
      staticOwners.push(lmBatchIndex);
    }
    this.staticShadowMatrices = statics;
    this.staticShadowObjIndex = staticOwners;
    this.staticShadowCount = statics.length;
    this.shadowSlots = statics.length + CRUMB_CAP * 2;
    this.shadows = new THREE.InstancedMesh(shadowDiscGeometry(), this.shadowMaterial, this.shadowSlots);
    this.shadows.name = 'quest-prop-shadows';
    this.shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    statics.forEach((m, i) => this.shadows.setMatrixAt(i, m));
    this.shadows.count = statics.length;
    this.shadows.visible = statics.length > 0;
    if (statics.length) this.shadows.computeBoundingSphere();
    // Drawn after the opaque street (blended), before the halos.
    this.shadows.renderOrder = -0.2;
    this.group.add(this.shadows);

    // ---- The stars ----
    this.starMaterial = propStarMaterial(shared.depthCue);
    const starGeo = starPropGeometry();
    starGeo.setAttribute('aStar', new THREE.InstancedBufferAttribute(new Float32Array(STAR_CAP * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.stars = new THREE.InstancedMesh(starGeo, this.starMaterial, STAR_CAP);
    this.stars.name = 'quest-prop-stars';
    this.stars.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(STAR_CAP * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.stars.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stars.count = 0;
    this.stars.visible = false;
    this.group.add(this.stars);
    // The finial stands for ever.
    for (const p of placed.pylons) {
      if (!p.gold) continue;
      this.live.push({ owner: p.id, group: 'finial', billboard: true, birthSec: 0, lifeSec: 0, x: p.x, y: p.y + (p.height ?? 9) + FINIAL.lift, z: p.z, radius: FINIAL.radius, color: FINIAL.color });
    }
    this.group.visible = false;
  }

  private terrainY(x: number, z: number): number {
    return sampleTerrainHeight(this.cartridge, x, z);
  }

  /** The gate's geometry with its banner tinted the district colour (the mask) and its u moved to its own picture, at the gate's scale. */
  private gateGeometry(assets: PropAssets): THREE.BufferGeometry {
    const g = shapeFor('gate', assets, this.placed.gates[0].scale);
    const col = g.getAttribute('aColor') as THREE.BufferAttribute;
    const mask = g.getAttribute('aMask') as THREE.BufferAttribute | undefined;
    const tint = new THREE.Color(BANNER_TINT.color);
    const uv = g.getAttribute('aUv') as THREE.BufferAttribute;
    if (assets.district_gate.uvs) for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) + GATE_U);
    if (mask) {
      for (let i = 0; i < col.count; i++) {
        const m = mask.getX(i) * BANNER_TINT.mix;
        if (m <= 0) continue;
        // The cloth keeps its own shading (its brightness) under the tint.
        const lum = Math.max(col.getX(i), col.getY(i), col.getZ(i));
        col.setXYZ(i, col.getX(i) * (1 - m) + tint.r * lum * m, col.getY(i) * (1 - m) + tint.g * lum * m, col.getZ(i) * (1 - m) + tint.b * lum * m);
      }
    }
    return g;
  }

  /** Merges the static parts into one world-space geometry, recording each object's index span. */
  private merge(parts: Array<{ geo: THREE.BufferGeometry; matrix: THREE.Matrix4; p: PlacedProp }>): THREE.BufferGeometry {
    let nv = 0;
    let ni = 0;
    for (const { geo } of parts) {
      nv += geo.getAttribute('position').count;
      ni += geo.getIndex()!.count;
    }
    const pos = new Float32Array(nv * 3);
    const nor = new Float32Array(nv * 3);
    const col = new Float32Array(nv * 3);
    const uv = new Float32Array(nv * 2);
    const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    const nm = new THREE.Matrix3();
    let v0 = 0;
    let i0 = 0;
    for (const { geo, matrix, p } of parts) {
      const P = geo.getAttribute('position') as THREE.BufferAttribute;
      const N = geo.getAttribute('normal') as THREE.BufferAttribute;
      const C = geo.getAttribute('aColor') as THREE.BufferAttribute;
      const U = geo.getAttribute('aUv') as THREE.BufferAttribute;
      const I = geo.getIndex()!;
      nm.getNormalMatrix(matrix);
      for (let i = 0; i < P.count; i++) {
        tmpV.fromBufferAttribute(P, i).applyMatrix4(matrix);
        pos.set([tmpV.x, tmpV.y, tmpV.z], (v0 + i) * 3);
        tmpV.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        nor.set([tmpV.x, tmpV.y, tmpV.z], (v0 + i) * 3);
        col.set([C.getX(i), C.getY(i), C.getZ(i)], (v0 + i) * 3);
        uv.set([U.getX(i), U.getY(i)], (v0 + i) * 2);
      }
      for (let k = 0; k < I.count; k++) index[i0 + k] = I.getX(k) + v0;
      this.objects.push({ id: p.id, kind: p.kind, district: p.district, x: p.x, z: p.z, inRange: true, start: i0, count: I.count, matrix: matrix.clone() });
      v0 += P.count;
      i0 += I.count;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aUv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.computeBoundingSphere();
    return g;
  }

  /** In the cab or not (hidden at the table). */
  setCab(cab: boolean, metresPerUnit: number): void {
    this.group.visible = cab;
    (this.material.uniforms.uQuestNear.value as THREE.Vector4).set(cab ? 1 : 0, metresPerUnit, CAB_NEAR_FADE_M.hidden, CAB_NEAR_FADE_M.full);
  }

  /** Glints at a point: `count` billboard stars round it, lifted GLINT.liftMin-liftMax, for GLINT.lifeSec. */
  glintsAt(owner: string, x: number, groundY: number, z: number, color: number, nowSec: number, count: number = GLINT.perPop, spread: number = GLINT.spread): void {
    // Cab only: at the table nothing would draw them or let them expire.
    if (!this.group.visible) return;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + 0.6;
      const r = k === 0 ? 0 : spread;
      // The middle hero star floats highest so it reads clearly over the popped cell; the outer ring varies below it.
      const lift = k === 0 ? GLINT.liftMax : GLINT.liftMin + ((GLINT.liftMax - 0.07 - GLINT.liftMin) * ((k * 7) % Math.max(1, count - 1))) / Math.max(1, count - 2);
      this.addGlint({ owner, group: 'glint', billboard: true, birthSec: nowSec, lifeSec: GLINT.lifeSec, x: x + Math.cos(a) * r, y: groundY + lift, z: z + Math.sin(a) * r, radius: GLINT.radius * (k === 0 ? 1.15 : 0.85), color });
    }
  }

  /** One gold star standing at a point from `birthSec` on for `lifeSec`; `radius` in units, as its place. */
  starAt(owner: string, x: number, y: number, z: number, radius: number, birthSec: number, lifeSec: number): void {
    if (!this.group.visible) return;
    this.addGlint({ owner, group: 'glint', billboard: true, birthSec, lifeSec, x, y, z, radius, color: GLINT_COLORS.seal });
  }

  private addGlint(s: LiveStar): void {
    let glintCount = 0;
    let oldestIdx = -1;
    let oldestBirth = Infinity;
    for (let i = 0; i < this.live.length; i++) {
      const l = this.live[i];
      if (l.group === 'glint') {
        glintCount++;
        if (l.birthSec < oldestBirth) {
          oldestBirth = l.birthSec;
          oldestIdx = i;
        }
      }
    }
    if (glintCount >= GLINT_POOL && oldestIdx >= 0) this.live.splice(oldestIdx, 1);
    this.live.push(s);
    this.starsDirty = true;
  }

  /** Compacts the active index spans of all in-range batch objects (minus optional `omitId`) into the batch index buffer. */
  compactBatch(omitId: string | null = null): void {
    if (!this.batch || !this.fullIndex) return;
    const index = this.batch.geometry.getIndex()!;
    const out = index.array as Uint16Array | Uint32Array;
    let n = 0;
    for (let i = 0; i < this.objects.length; i++) {
      const o = this.objects[i];
      if (!o.inRange || o.id === omitId) continue;
      out.set(this.fullIndex.subarray(o.start, o.start + o.count), n);
      n += o.count;
    }
    this.batch.geometry.setDrawRange(0, n);
    index.needsUpdate = true;
  }

  /** Static kit props (lamps and gates) stay submitted within PROP_KIT_RANGE_M (with 1 m exit hysteresis); landmarks and pylons always draw. */
  private updateKitRange(f: PropFrame): void {
    const enter2 = (PROP_KIT_RANGE_M / f.metresPerUnit) ** 2;
    const exit2 = (PROP_KIT_EXIT_M / f.metresPerUnit) ** 2;
    let changed = !this.rangeInitialized;
    for (let i = 0; i < this.objects.length; i++) {
      const o = this.objects[i];
      if (o.kind !== 'lamp' && o.kind !== 'gate') continue;
      const d2 = (o.x - f.eye.x) ** 2 + (o.z - f.eye.z) ** 2;
      const want = !this.rangeInitialized ? d2 <= enter2 : o.inRange ? d2 <= exit2 : d2 <= enter2;
      if (want !== o.inRange) {
        o.inRange = want;
        changed = true;
      }
    }
    if (!changed) return;
    this.rangeInitialized = true;
    this.compactBatch(null);
    this.starsDirty = true;
    for (let i = 0; i < this.lampBatchIndex.length; i++) {
      const on = this.objects[this.lampBatchIndex[i]].inRange;
      this.bulbs.setMatrixAt(i, on ? this.lampMatrices[i] : ZERO_MAT);
    }
    if (this.lampBatchIndex.length > 0) this.bulbs.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.staticShadowCount; i++) {
      const oi = this.staticShadowObjIndex[i];
      const on = oi < 0 || this.objects[oi].inRange;
      this.shadows.setMatrixAt(i, on ? this.staticShadowMatrices[i] : ZERO_MAT);
    }
    if (this.staticShadowCount > 0) this.shadows.instanceMatrix.needsUpdate = true;
  }

  /**
   * One frame: seals (bulbs and gate stars, the glints' run), crumbs (shown, popped), stars and the
   * hovering landmark. Returns the crumbs popped this frame (the caller bursts them).
   */
  update(f: PropFrame): CrumbPop[] {
    this.pops.length = 0;
    if (!this.group.visible) {
      if (this.shownCrumbs.size > 0) this.resetCrumbs();
      return this.pops;
    }
    this.updateKitRange(f);
    this.updateSeals(f);
    this.updateCrumbs(f);
    // Expired glints go.
    for (let i = this.live.length - 1; i >= 0; i--) {
      const s = this.live[i];
      if (s.lifeSec > 0 && f.nowSec - s.birthSec >= s.lifeSec) {
        this.live.splice(i, 1);
        this.starsDirty = true;
      }
    }
    this.starMaterial.uniforms.uTime.value = f.nowSec;
    this.starMaterial.uniforms.uStill.value = f.reducedMotion ? 1 : 0;
    if (this.starsDirty) this.writeStars();
    // Every frame, not only when the stars change: a layer hidden and shown again (the test hook) comes back as it should be.
    this.stars.visible = this.stars.count > 0;
    if (this.hover) {
      const bob = f.reducedMotion ? 0 : HOVER_BOB.amp * Math.sin((f.nowSec / HOVER_BOB.periodSec) * Math.PI * 2);
      this.hover.position.y = this.hoverBase + bob;
      this.hover.updateMatrix();
    }
    return this.pops;
  }

  private updateSeals(f: PropFrame): void {
    const lamps = this.placed.lamps;
    let bulbsDirty = false;
    for (let d = 0; d < Math.max(f.sealStartSec.length, this.sealSeen.length); d++) {
      const start = f.sealStartSec[d];
      if (start !== this.sealSeen[d]) {
        this.sealSeen[d] = start;
        // Gate stars: on with the seal, off if it is ever lifted.
        for (let i = this.live.length - 1; i >= 0; i--) if (this.live[i].group === 'gate' && this.live[i].owner.endsWith(`@${d}`)) this.live.splice(i, 1);
        let w = 0;
        for (let i = 0; i < this.pending.length; i++) {
          if (lamps[this.pending[i].lamp].district !== d) this.pending[w++] = this.pending[i];
        }
        this.pending.length = w;
        if (start !== undefined) {
          this.placed.gates.forEach((g, gi) => {
            if (g.district === d) this.addGateStars(g, this.gateBatchIndex[gi]);
          });
          if (!f.reducedMotion) {
            lamps.forEach((l, i) => {
              if (l.district === d) this.pending.push({ lamp: i, atSec: start + this.lampOrder[i] * SEAL_LAMP_STEP_SEC });
            });
          }
        }
        this.starsDirty = true;
      }
    }
    for (let i = 0; i < lamps.length; i++) {
      const start = f.sealStartSec[lamps[i].district];
      const on = start !== undefined && (f.reducedMotion || f.nowSec >= start + this.lampOrder[i] * SEAL_LAMP_STEP_SEC);
      if (on !== this.lit[i]) {
        this.lit[i] = on;
        this.bulbs.setColorAt(i, tmpC.setHex(on ? BULB_COLORS.lit : BULB_COLORS.unlit));
        bulbsDirty = true;
      }
    }
    if (bulbsDirty && this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true;
    if (f.reducedMotion) {
      this.pending.length = 0;
      for (let i = this.live.length - 1; i >= 0; i--) {
        if (this.live[i].seal) {
          this.live.splice(i, 1);
          this.starsDirty = true;
        }
      }
    }
    // The seal's glints run from lamp to lamp (compact pending in place: zero per-frame allocations).
    if (this.pending.length) {
      let w = 0;
      for (let i = 0; i < this.pending.length; i++) {
        const p = this.pending[i];
        if (f.nowSec >= p.atSec) {
          if (this.objects[this.lampBatchIndex[p.lamp]].inRange) {
            const c = this.bulbCentres[p.lamp];
            this.addGlint({ owner: lamps[p.lamp].id, group: 'glint', seal: true, billboard: true, birthSec: p.atSec, lifeSec: GLINT.lifeSec, x: c.x, y: c.y + 0.35, z: c.z, radius: GLINT.radius * 1.2, color: GLINT_COLORS.seal });
          }
        } else {
          this.pending[w++] = p;
        }
      }
      this.pending.length = w;
    }
  }

  private addGateStars(g: PlacedProp, batchIndex: number): void {
    const gm = propMatrix(g);
    // Front star on the keystone's front face (+z, 1 cm out), rear star on its back face (turned to -z).
    for (const [z, turn, tag] of [
      [GATE_STAR.z + 0.01, 0, 'front'],
      [GATE_STAR.rearZ - 0.01, Math.PI, 'rear'],
    ] as const) {
      const local = new THREE.Matrix4().compose(tmpV.set(GATE_STAR.x, GATE_STAR.y, z), tmpQ.setFromAxisAngle(UP, turn), tmpS.setScalar(GATE_STAR.radius));
      const m = new THREE.Matrix4().multiplyMatrices(gm, local);
      const c = new THREE.Vector3().setFromMatrixPosition(m);
      this.live.unshift({ owner: `${g.id}:${tag}@${g.district}`, group: 'gate', billboard: false, birthSec: 0, lifeSec: 0, x: c.x, y: c.y, z: c.z, radius: GATE_STAR.radius * g.scale, color: GATE_STAR_COLOR, batchIndex, matrix: m });
    }
  }

  private writeStars(): void {
    this.starsDirty = false;
    const aStar = this.stars.geometry.getAttribute('aStar') as THREE.InstancedBufferAttribute;
    let n = 0;
    for (let i = 0; i < this.live.length && n < STAR_CAP; i++) {
      const s = this.live[i];
      if (s.batchIndex !== undefined && !this.objects[s.batchIndex].inRange) continue;
      if (s.matrix) this.stars.setMatrixAt(n, s.matrix);
      else this.stars.setMatrixAt(n, tmpM.compose(tmpV.set(s.x, s.y, s.z), tmpQ.identity(), tmpS.setScalar(s.radius)));
      this.stars.setColorAt(n, tmpC.setHex(s.color));
      aStar.setXYZ(n, s.billboard ? 1 : 0, s.birthSec, s.lifeSec);
      n++;
    }
    this.stars.count = n;
    this.stars.visible = n > 0;
    this.stars.instanceMatrix.needsUpdate = true;
    if (this.stars.instanceColor) this.stars.instanceColor.needsUpdate = true;
    aStar.needsUpdate = true;
    if (n > 0) {
      this.stars.computeBoundingSphere();
      // Billboards turn about their centres: room for their radius whichever way they face.
      if (this.stars.boundingSphere) this.stars.boundingSphere.radius += 1;
    }
  }

  private resetCrumbs(): void {
    this.shownCrumbs.clear();
    this.crumbsUploaded = false;
    this.crumbMeshes.crumbCubes.count = 0;
    this.crumbMeshes.crumbCubes.visible = false;
    this.crumbMeshes.crumbSweet.count = 0;
    this.crumbMeshes.crumbSweet.visible = false;
    this.shadows.count = this.staticShadowCount;
  }

  private cellOf(f: PropFrame, x: number, z: number): number {
    const gx = Math.floor(x / CELL_SIZE);
    const gz = Math.floor(z / CELL_SIZE);
    return gx < 0 || gz < 0 || gx >= f.grid.gridW || gz >= f.grid.gridH ? -1 : gz * f.grid.gridW + gx;
  }

  private readonly crumbPickCubes: Array<{ i: number; d2: number }> = [];
  private readonly crumbPickSweet: Array<{ i: number; d2: number }> = [];
  private crumbsUploaded = false;

  private updateCrumbs(f: PropFrame): void {
    const crumbs = this.placed.crumbs;
    const r = CRUMB_RADIUS_M / f.metresPerUnit;
    const r2 = r * r;
    // Pops: shown last frame, still in range, now clean.
    for (const i of this.shownCrumbs) {
      const c = crumbs[i];
      const d2 = (c.x - f.eye.x) ** 2 + (c.z - f.eye.z) ** 2;
      const cell = this.cellOf(f, c.x, c.z);
      if (d2 <= r2 && cell >= 0 && f.grid.density[cell] < CLEAN_THRESHOLD) this.pops.push({ id: c.id, cell, x: c.x, y: c.y, z: c.z });
    }
    // Shown now: in range, dirty enough (hysteresis), nearest CRUMB_CAP per shape.
    const pickCubes = this.crumbPickCubes;
    const pickSweet = this.crumbPickSweet;
    pickCubes.length = 0;
    pickSweet.length = 0;
    let poolN = 0;
    for (let i = 0; i < crumbs.length; i++) {
      const c = crumbs[i];
      const d2 = (c.x - f.eye.x) ** 2 + (c.z - f.eye.z) ** 2;
      if (d2 > r2) continue;
      const cell = this.cellOf(f, c.x, c.z);
      if (cell < 0) continue;
      const d = f.grid.density[cell];
      if (d < (this.shownCrumbs.has(i) ? CLEAN_THRESHOLD : CRUMB_SHOW_DENSITY)) continue;
      const entry = this.crumbPickPool[poolN] ?? (this.crumbPickPool[poolN] = { i: 0, d2: 0 });
      entry.i = i;
      entry.d2 = d2;
      if (c.kind === 'crumbCubes') pickCubes.push(entry);
      else pickSweet.push(entry);
      poolN++;
    }
    if (pickCubes.length > CRUMB_CAP) {
      pickCubes.sort(compareCrumbPick);
      pickCubes.length = CRUMB_CAP;
    }
    if (pickSweet.length > CRUMB_CAP) {
      pickSweet.sort(compareCrumbPick);
      pickSweet.length = CRUMB_CAP;
    }
    const totalPicked = pickCubes.length + pickSweet.length;
    let sameSet = this.crumbsUploaded && totalPicked === this.shownCrumbs.size;
    if (sameSet) {
      for (let k = 0; k < pickCubes.length; k++) {
        if (!this.shownCrumbs.has(pickCubes[k].i)) {
          sameSet = false;
          break;
        }
      }
    }
    if (sameSet) {
      for (let k = 0; k < pickSweet.length; k++) {
        if (!this.shownCrumbs.has(pickSweet[k].i)) {
          sameSet = false;
          break;
        }
      }
    }
    if (sameSet) return;

    const next = this.spareCrumbs;
    next.clear();
    let shadowN = this.staticShadowCount;
    const cubesMesh = this.crumbMeshes.crumbCubes;
    for (let k = 0; k < pickCubes.length; k++) {
      const idx = pickCubes[k].i;
      cubesMesh.setMatrixAt(k, this.crumbMatrices[idx]);
      next.add(idx);
      this.shadows.setMatrixAt(shadowN++, this.crumbShadowMatrices[idx]);
    }
    cubesMesh.count = pickCubes.length;
    cubesMesh.visible = pickCubes.length > 0;
    if (pickCubes.length > 0) {
      cubesMesh.instanceMatrix.needsUpdate = true;
      cubesMesh.computeBoundingSphere();
    }
    const sweetMesh = this.crumbMeshes.crumbSweet;
    for (let k = 0; k < pickSweet.length; k++) {
      const idx = pickSweet[k].i;
      sweetMesh.setMatrixAt(k, this.crumbMatrices[idx]);
      next.add(idx);
      this.shadows.setMatrixAt(shadowN++, this.crumbShadowMatrices[idx]);
    }
    sweetMesh.count = pickSweet.length;
    sweetMesh.visible = pickSweet.length > 0;
    if (pickSweet.length > 0) {
      sweetMesh.instanceMatrix.needsUpdate = true;
      sweetMesh.computeBoundingSphere();
    }
    this.shadows.count = shadowN;
    this.shadows.visible = shadowN > 0;
    this.shadows.instanceMatrix.needsUpdate = true;
    if (shadowN > 0) this.shadows.computeBoundingSphere();
    this.spareCrumbs = this.shownCrumbs;
    this.shownCrumbs = next;
    this.crumbsUploaded = true;
  }

  /** Lit bulbs as halos for the cab's halo batch (world centres), nearest first, at most `max`. */
  private litSortEye: THREE.Vector3 | null = null;
  private readonly compareLitHalo = (a: number, b: number): number =>
    this.bulbCentres[a].distanceToSquared(this.litSortEye!) - this.bulbCentres[b].distanceToSquared(this.litSortEye!);

  litHalos(eye: THREE.Vector3, max: number, out: Array<{ centre: THREE.Vector3; radius: number; color: THREE.Color }>): number {
    if (!this.group.visible) return 0;
    const idx = this.litIdx;
    idx.length = 0;
    for (let i = 0; i < this.lit.length; i++) if (this.lit[i] && this.objects[this.lampBatchIndex[i]].inRange) idx.push(i);
    if (idx.length > 1) {
      this.litSortEye = eye;
      idx.sort(this.compareLitHalo);
    }
    const n = Math.min(max, idx.length, out.length);
    for (let k = 0; k < n; k++) {
      out[k].centre.copy(this.bulbCentres[idx[k]]);
      out[k].radius = 0.42 * this.placed.lamps[idx[k]].scale;
      out[k].color.setHex(BULB_COLORS.lit).multiplyScalar(0.55);
    }
    return n;
  }

  /** The materials this city's props draw with (for the prewarm). */
  get materials(): THREE.Material[] {
    return [this.material, this.glowMaterial, this.starMaterial, this.shadowMaterial];
  }

  dispose(): void {
    this.group.removeFromParent();
    this.batch?.geometry.dispose();
    this.hover?.geometry.dispose();
    this.bulbs.geometry.dispose();
    this.bulbs.dispose();
    for (const m of Object.values(this.crumbMeshes)) {
      m.geometry.dispose();
      m.dispose();
    }
    this.shadows.geometry.dispose();
    this.shadows.dispose();
    this.stars.geometry.dispose();
    this.stars.dispose();
    for (const m of this.materials) m.dispose();
    // The picture goes with the city: its GPU copy and its decoded image (the prop assets keep only the WebP bytes).
    this.map?.dispose();
    this.picture?.close();
  }
}

/**
 * Test-only helpers (standalone so Vite tree-shakes them out of the shipping Quest build when called
 * only inside `if (TEST_HOOKS)`). Each batch's original index array is snapshotted lazily on first omit.
 */
const omitState = new WeakMap<StreetProps, string | null>();
const compareCrumbPick = (a: { i: number; d2: number }, b: { i: number; d2: number }): number => a.d2 - b.d2;

/** Draws every in-range placed object of `props.batch` except `id` (null: all in-range), compacting the active index range. */
export function omitBatchObject(props: StreetProps, id: string | null): boolean {
  if (!props.batch) return id === null;
  if (id !== null && !props.objects.some((o) => o.id === id)) return false;
  omitState.set(props, id);
  props.compactBatch(id);
  return true;
}

/** The placed object currently omitted from `props.batch`, or null. */
export function omittedBatchId(props: StreetProps): string | null {
  return omitState.get(props) ?? null;
}

/** The triangles `props.batch` submits now (per eye). */
export function batchTriangles(props: StreetProps): number {
  if (!props.batch) return 0;
  const r = props.batch.geometry.drawRange;
  const n = props.batch.geometry.getIndex()!.count;
  return Math.min(n, r.count === Infinity ? n : r.count) / 3;
}

/** The crumbs `props` is drawing now (id, kind and world position). */
export function drawnCrumbs(props: StreetProps): Array<{ id: string; kind: string; x: number; y: number; z: number }> {
  return [...props.shownCrumbs].map((i) => {
    const c = props.placed.crumbs[i];
    return { id: c.id, kind: c.kind, x: c.x, y: c.y, z: c.z };
  });
}

