// G1.4: lights HYDRA-1 owns. Two headlamp pods on short arms off the nose's front, a short antenna on
// the roof ring's front with a five-point-star lamp on top, and three jewel lamps on the gauge hood that
// mirror the gauges (Surge, floss ready, the city's meter) for the corner of the eye. Each lens, the
// star and the jewels carry a soft round halo.
//
// The housings, arms and antenna mast are raw parts (by paint) that join the merged shell. The lamps
// themselves are one emissive mesh (lenses, star and jewels merged; each lamp's colour in its own
// vertex range, rewritten when it changes), and the halos one instanced draw of eye-facing quads with a
// round falloff: additive, depth-tested, never writing depth, each at most 4° across from the seat. No
// bloom pass.
//
// G2.3: the halo batch also carries the skyline's beacons (BEACON_SLOTS spare instances after the six
// lamps): the stage gives their world places each frame (setBeacons), brought into the cab's frame here,
// so they cost no draw of their own and stay on their roofs however the cab moves.
//
// G3.2: after the beacons, KERB_HALO_SLOTS more for the lit kerb lamps' bulbs nearest the seat (small,
// warm, at most HALO_KERB_MAX_DEG across), given the same way (setKerbHalos): no draw of their own either.
//
// The star pulses slowly (0.85 + 0.15 sin(1.6 t)), held at 1 under Reduce Motion; it turns gold for a
// second when a district seals and when Surge fills (a colour change, so Reduce Motion keeps it). The
// jewels read the same GaugeModel the dash draws: no new read of the sim.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HYDRA_COLORS } from '../../engine/render/EntityBatchRenderer';
import type { GaugeModel } from '../panel/panelModel';
import { wrapAngle } from '../rig';
import { SYNERGY_LIGHT_COUNT, synergyLitCount } from '../scrubFeel';
import type { PiecesByKind } from './cabParts';
import { BINNACLE, type CardSpec, GAUGE_CARD, GOAL_CARD, cardMatrix, hoodFace, NEEDLE_DIAL, onCard } from './cabParts';
import {
  DASH_BUTTON_ORDER,
  DASH_BUTTONS,
  dashButtonHex,
  dashButtonPictogramGeometry,
  type DashButtonId,
} from './cabDashButtons';
import { PAUSE_BUTTON } from './cabPauseButton';
import { ease } from './comfort';
import { fivePointStar, fivePointStarShape } from './fivePointStar';

/** Where the lamps sit (cab frame, metres) and how big they are. */
export const LAMPS = {
  /** The headlamp pods: centres (±x), their housings' radius and length, and the lens dome's radius. */
  pod: { x: 0.3, y: -0.78, z: -0.7, radius: 0.03, length: 0.06, lens: 0.026 },
  /** Where each pod's arm leaves the nose. */
  arm: { x: 0.2, y: -0.85, z: -0.555, radius: 0.008 },
  /**
   * The antenna: its foot on the roof ring's front, its height, and the star on top (radii, depth). The
   * mast lifts the star clear of the ring into the sky; the star is about 5.5° across from the seat, its
   * arms broad (inner radius near half the outer) so it reads as a star at a glance, and its 3.9° halo
   * (smaller than the star) shows as a glow in the notches between its arms, not as a ring round it.
   * G1 fix 2: outer 0.034 -> 0.037 (+8.8%), inner kept at 0.47 of it, so that glancing up it projects
   * 28 px across against the smoke's 24 px gate on a 960 px wide eye (26 px before, an 8% margin).
   */
  antenna: { y: 0.4, z: -0.58, height: 0.09, radius: 0.0045, outer: 0.037, inner: 0.0174, depth: 0.01 },
  /** The jewels on the gauge hood: their radius and spacing. */
  jewel: { radius: 0.0083, spacing: 0.061 },
  /** Q3c.3: small amber tight-space cap pip beside the three jewels on the gauge hood's left end. */
  cap: { radius: 0.0069, offset: -1.72 },
  /** G4.2: five synergy lights along the right half of the goal card's hood (zero extra draws). */
  synergy: { radius: 0.0072, startX: 0.105, spacing: 0.035 },
  /** G4.3: the goal needle on its dial at the top centre of the goal card's frame (NEEDLE_DIAL), standing a little before it (embedded in emissive mesh: 0 draws). */
  needle: { proud: 0.002, tipLen: 0.0195, tailLen: 0.0125, wingX: 0.0142, notchY: -0.0045, timeConstantSec: 0.06 },
} as const;

/** The halos' diameters from the calibrated eye, degrees (the guard is 4°; syn stays tight so 12 halos stay < 1% at closest lean). */
export const HALO_DEG = { lens: 3.8, star: 3.9, jewel: 2.4, cap: 1.2, syn: 0.3 } as const;
/**
 * Each halo's falloff: its strength at a distance d (0 at the middle, 1 at the rim) is f^tail, f a smooth
 * step from 1 to 0. The star's is 0.5 (a long tail, so the glow still shows in the notches between its
 * arms, the star itself being larger than its halo); the rest keep the tighter 2.
 */
export const HALO_TAIL: Record<'lens' | 'star' | 'jewel' | 'beacon' | 'kerb', number> = { lens: 2, star: 0.5, jewel: 2, beacon: 1.2, kerb: 2 };
/**
 * G2 fix (Neon item 5): the beacons' hot core (the lamps have none, by a per-instance aCore of 0): its colour
 * (linear, times the halo's brightest channel) and the halo's falloff (1 at the middle, 0 at the rim) over
 * which it blends in from the red.
 */
export const HALO_CORE = { color: [1.0, 0.92, 0.85], from: 0.7, to: 0.95 } as const;
/** G2.3: the halo batch's instances after the lamps, for the skyline's beacons. */
export const BEACON_SLOTS = 8;
/** G3.2: the halo batch's instances after the beacons, for the lit kerb lamps nearest the seat, and their largest size across. */
export const KERB_HALO_SLOTS = 8;
export const HALO_KERB_MAX_DEG = 4;
/** A beacon as the stage gives it: its middle and radius (world), its colour (linear) times its strength. */
export interface BeaconHalo {
  centre: THREE.Vector3;
  radius: number;
  color: THREE.Color;
}
/** The star's slow pulse, how long a surge flash lasts, and how long a zone-seal celebration lights the hood. */
export const STAR_PULSE = { base: 0.85, swing: 0.15, speed: 1.6 } as const;
export const FLASH_SEC = 1.5;
export const SEAL_FLASH_SEC = 2.25;

export const LAMP_COLORS = {
  lens: 0xfff4d6,
  star: 0x5eead4,
  gold: 0xfacc15,
  surge: 0x2dd4bf,
  floss: 0xfbbf24,
  acid: 0xf59e0b,
  rescue: 0xfb7185,
  cap: 0xf59e0b,
  synLow: 0x2dd4bf,
  synMid: 0x5eead4,
  synMax: 0xfacc15,
  needle: 0xa7f3d0,
  gate: 0x38bdf8,
  socket: 0x1e3a5c,
} as const;

/** G4.2: the five synergy hood lamp names in order. */
export const SYNERGY_LAMP_NAMES = ['jewel-syn-0', 'jewel-syn-1', 'jewel-syn-2', 'jewel-syn-3', 'jewel-syn-4'] as const;

/** The lamps' order in the emissive mesh and in the halo batch. */
export const LAMP_ORDER = [
  'lens-left',
  'lens-right',
  'star',
  'jewel-surge',
  'jewel-floss',
  'jewel-city',
  'jewel-cap',
  ...SYNERGY_LAMP_NAMES,
] as const;
export type LampName = (typeof LAMP_ORDER)[number];

const kinds = (): PiecesByKind => ({ gloss: [], satin: [], rubber: [] });

function rod(a: THREE.Vector3, b: THREE.Vector3, radius: number, segments: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(radius, radius, a.distanceTo(b), segments);
  const o = new THREE.Object3D();
  o.position.copy(a).add(b).multiplyScalar(0.5);
  o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  o.updateMatrix();
  return g.applyMatrix4(o.matrix);
}

/** The pods' housings (satin), their arms and the antenna mast (rubber): raw parts for the merged shell. */
export function lampPieces(): PiecesByKind {
  const out = kinds();
  const P = LAMPS.pod;
  const A = LAMPS.arm;
  for (const side of [-1, 1]) {
    // A short tube along z, a little wider at the back.
    const housing = new THREE.CylinderGeometry(P.radius, P.radius * 1.12, P.length, 14).rotateX(-Math.PI / 2).translate(side * P.x, P.y, P.z);
    out.satin.push({ name: 'cab-headlamp', color: HYDRA_COLORS.trim, geometry: housing });
    out.rubber.push({ name: 'cab-headlamp-arm', color: HYDRA_COLORS.strut, geometry: rod(new THREE.Vector3(side * A.x, A.y, A.z), new THREE.Vector3(side * P.x, P.y, P.z + P.length / 2), A.radius, 8) });
  }
  const N = LAMPS.antenna;
  out.rubber.push({ name: 'cab-antenna', color: HYDRA_COLORS.strut, geometry: rod(new THREE.Vector3(0, N.y, N.z), new THREE.Vector3(0, N.y + N.height, N.z), N.radius, 6) });
  return out;
}

/** Where each lamp's light comes from (cab frame): the lens fronts, the star's centre, the jewels. */
export function lampCentres(): Record<LampName, THREE.Vector3> {
  const P = LAMPS.pod;
  const N = LAMPS.antenna;
  // Each lamp sits in the middle of its hood's face, a third of it sunk in.
  const onHood = (card: CardSpec, x: number, r: number) => new THREE.Vector3(x, r * 0.35, 0).applyMatrix4(hoodFace(card));
  const jewel = (k: number, r: number = LAMPS.jewel.radius) => onHood(GAUGE_CARD, k * LAMPS.jewel.spacing, r);
  const S = LAMPS.synergy;
  const syn = (k: number) => onHood(GOAL_CARD, S.startX + k * S.spacing, S.radius);
  return {
    'lens-left': new THREE.Vector3(-P.x, P.y, P.z - P.length / 2),
    'lens-right': new THREE.Vector3(P.x, P.y, P.z - P.length / 2),
    star: new THREE.Vector3(0, N.y + N.height + N.outer * 0.9, N.z),
    'jewel-surge': jewel(-1),
    'jewel-floss': jewel(0),
    'jewel-city': jewel(1),
    'jewel-cap': jewel(LAMPS.cap.offset, LAMPS.cap.radius),
    'jewel-syn-0': syn(0),
    'jewel-syn-1': syn(1),
    'jewel-syn-2': syn(2),
    'jewel-syn-3': syn(3),
    'jewel-syn-4': syn(4),
  };
}

/** Where the antenna star stands (cab frame): at its centre, its face turned to the seat. */
function starMatrix(): THREE.Matrix4 {
  const o = new THREE.Object3D();
  o.position.copy(lampCentres().star);
  o.lookAt(0, 0, 0);
  o.updateMatrix();
  return o.matrix;
}

/** The antenna star's geometry (cab frame): the shared five-point outline, extruded, facing the seat. */
export function starGeometry(): THREE.BufferGeometry {
  const N = LAMPS.antenna;
  const g = new THREE.ExtrudeGeometry(fivePointStarShape(N.outer, N.inner), { depth: N.depth, bevelEnabled: false }).translate(0, 0, -N.depth / 2);
  return g.applyMatrix4(starMatrix());
}

/** The star's front outline (cab frame): its ten points, the face toward the seat. */
export function starOutline(): THREE.Vector3[] {
  const N = LAMPS.antenna;
  const m = starMatrix();
  return fivePointStar(N.outer, N.inner).map((p) => new THREE.Vector3(p.x, p.y, N.depth / 2).applyMatrix4(m));
}

/** Each lamp's raw geometry (cab frame). */
function lampGeometries(): Record<LampName, THREE.BufferGeometry> {
  const c = lampCentres();
  const lens = (p: THREE.Vector3) => new THREE.SphereGeometry(LAMPS.pod.lens, 14, 6, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(-Math.PI / 2).translate(p.x, p.y, p.z);
  const jewel = (p: THREE.Vector3, r: number = LAMPS.jewel.radius, ws = 10, hs = 6) => new THREE.SphereGeometry(r, ws, hs).translate(p.x, p.y, p.z);
  return {
    'lens-left': lens(c['lens-left']),
    'lens-right': lens(c['lens-right']),
    star: starGeometry(),
    'jewel-surge': jewel(c['jewel-surge']),
    'jewel-floss': jewel(c['jewel-floss']),
    'jewel-city': jewel(c['jewel-city']),
    'jewel-cap': jewel(c['jewel-cap'], LAMPS.cap.radius),
    'jewel-syn-0': jewel(c['jewel-syn-0'], LAMPS.synergy.radius, 8, 5),
    'jewel-syn-1': jewel(c['jewel-syn-1'], LAMPS.synergy.radius, 8, 5),
    'jewel-syn-2': jewel(c['jewel-syn-2'], LAMPS.synergy.radius, 8, 5),
    'jewel-syn-3': jewel(c['jewel-syn-3'], LAMPS.synergy.radius, 8, 5),
    'jewel-syn-4': jewel(c['jewel-syn-4'], LAMPS.synergy.radius, 8, 5),
  };
}

/** What each lamp shows: its colour (linear) and its halo's strength (0 none). */
export interface LampLook {
  color: THREE.Color;
  halo: number;
}

/** The star's light at a moment: the pulse (held at 1 under Reduce Motion), gold while a flash lasts. */
export function starLook(nowSec: number, reducedMotion: boolean, flashAtSec: number, out: LampLook): LampLook {
  const flashing = nowSec >= flashAtSec && nowSec - flashAtSec < FLASH_SEC - 1e-9;
  const pulse = reducedMotion ? 1 : STAR_PULSE.base + STAR_PULSE.swing * Math.sin(nowSec * STAR_PULSE.speed);
  out.color.setHex(flashing ? LAMP_COLORS.gold : LAMP_COLORS.star).multiplyScalar(flashing ? 1 : pulse);
  out.halo = flashing ? 1 : 0.7 * pulse;
  return out;
}

/** The three jewels from the gauges: Surge (teal filling, gold when full), floss (lit when ready), the city's meter. */
export function jewelLooks(g: GaugeModel | null, out: [LampLook, LampLook, LampLook]): [LampLook, LampLook, LampLook] {
  const [surge, floss, city] = out;
  const s = g?.surge ?? 0;
  if (s >= 1) {
    surge.color.setHex(LAMP_COLORS.gold);
    surge.halo = 1;
  } else {
    surge.color.setHex(LAMP_COLORS.surge).multiplyScalar(0.25 + 0.6 * s);
    surge.halo = 0.25 * s;
  }
  floss.color.setHex(LAMP_COLORS.floss).multiplyScalar(g?.flossReady ? 1 : 0.22);
  floss.halo = g?.flossReady ? 0.6 : 0;
  if (g?.city) {
    const left = Math.max(0, Math.min(1, g.city.left));
    city.color.setHex(g.city.kind === 'acid' ? LAMP_COLORS.acid : LAMP_COLORS.rescue).multiplyScalar(0.3 + 0.7 * left);
    city.halo = 0.5 * left;
  } else {
    city.color.setHex(LAMP_COLORS.socket);
    city.halo = 0;
  }
  return out;
}

/** Q3c.3: small amber pip beside the three jewels, lit while Full is capped down to Cruise in a tight space. */
export function capLook(capped: boolean, out: LampLook): LampLook {
  if (capped) {
    out.color.setHex(LAMP_COLORS.cap);
    out.halo = 0.65;
  } else {
    out.color.setHex(LAMP_COLORS.socket);
    out.halo = 0;
  }
  return out;
}

/**
 * G4.2: five synergy lights driven from the sim's synergy multiplier (`synergyLitCount`).
 * Static colour and halo under Reduce Motion (count still updates identically).
 */
export function synergyLooks(
  multiplier: number,
  nowSec: number,
  reducedMotion: boolean,
  out: readonly LampLook[],
): number {
  const lit = synergyLitCount(multiplier);
  const pulse = reducedMotion ? 1 : 0.92 + 0.08 * Math.sin(nowSec * 3.2);
  for (let i = 0; i < SYNERGY_LIGHT_COUNT; i++) {
    const o = out[i];
    if (i < lit) {
      const hex = lit >= SYNERGY_LIGHT_COUNT || i === SYNERGY_LIGHT_COUNT - 1 ? LAMP_COLORS.synMax : i >= 3 ? LAMP_COLORS.synMid : LAMP_COLORS.synLow;
      o.color.setHex(hex).multiplyScalar(pulse);
      o.halo = (lit >= SYNERGY_LIGHT_COUNT ? 0.72 : 0.56) * pulse;
    } else {
      o.color.setHex(LAMP_COLORS.socket);
      o.halo = 0;
    }
  }
  return lit;
}

const HALO_VERT = /* glsl */ `
  attribute float aTail;
  attribute float aCore;
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vTail;
  varying float vCore;
  void main() {
    vUv = uv;
    vColor = instanceColor;
    vTail = aTail;
    vCore = aCore;
    // An eye-facing quad: the instance's centre in view space, the corners offset in the view's plane by
    // the instance's radius (its scale), scaled as the cab frame is.
    vec4 centre = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.0);
    float radius = length(instanceMatrix[0].xyz) * length(modelViewMatrix[0].xyz);
    gl_Position = projectionMatrix * (centre + vec4(position.xy * radius, 0.0, 0.0));
  }
`;
const HALO_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vColor;
  varying float vTail;
  varying float vCore;
  void main() {
    float d = length(vUv * 2.0 - 1.0);
    float a = 1.0 - smoothstep(0.0, 1.0, d);
    // G2 fix: a beacon's hot core, white-amber at its brightest channel's strength, in the middle of its
    // red (HALO_CORE). The lamps' aCore is 0, so mix gives their colour exactly, as G1 accepted it.
    float s = max(vColor.r, max(vColor.g, vColor.b));
    vec3 color = mix(vColor, vec3(${HALO_CORE.color.map((c) => c.toFixed(2)).join(', ')}) * s, vCore * smoothstep(${HALO_CORE.from.toFixed(2)}, ${HALO_CORE.to.toFixed(2)}, a));
    gl_FragColor = vec4(color, pow(a, vTail));
    #include <colorspace_fragment>
  }
`;

/** G4.3: binnacle goal needle vertex layout in needle-local 2D (x right, y up = ahead): 2 triangles (6 verts). */
const NEEDLE_LOCAL_VERTS: readonly (readonly [number, number])[] = [
  // Left wing: tip -> left tail -> centre notch
  [0, LAMPS.needle.tipLen],
  [-LAMPS.needle.wingX, -LAMPS.needle.tailLen],
  [0, LAMPS.needle.notchY],
  // Right wing: tip -> centre notch -> right tail
  [0, LAMPS.needle.tipLen],
  [0, LAMPS.needle.notchY],
  [LAMPS.needle.wingX, -LAMPS.needle.tailLen],
];

export interface NeedleState {
  visible: boolean;
  targetRad: number | null;
  shownRad: number;
  nearlySealed: boolean;
  colorHex: number;
  pivotCab: THREE.Vector3;
  tipCab: THREE.Vector3;
}

export interface PauseLampState {
  paused: boolean;
  highlighted: boolean;
  colorHex: number;
  centreCab: THREE.Vector3;
}

export interface DashButtonLampState {
  near: boolean;
  pressed: boolean;
  ready: boolean;
  colorHex: number;
  centreCab: THREE.Vector3;
}

/** What the lamps show now (for the test hook): each lamp's colour (sRGB hex) and halo, the flashes so far. */
export interface LampState {
  colors: Record<LampName, number>;
  /** Each halo: its centre, its full radius whether lit or not (the size it draws at when lit), and how strongly it shows now (0: not drawn). */
  halos: Record<LampName, { centre: THREE.Vector3; radius: number; strength: number }>;
  flashAtSec: number;
  flashes: number;
  needle: NeedleState;
  pause: PauseLampState;
  buttons: Record<DashButtonId, DashButtonLampState>;
}

export class CabLamps {
  readonly group = new THREE.Group();
  /** The lenses, the star and the jewels: one emissive mesh, one colour range per lamp. */
  readonly emissive: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** The six halos and the beacons' slots: one instanced draw. */
  readonly halos: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly ranges: Record<LampName, { start: number; count: number }>;
  private readonly centres = lampCentres();
  private readonly radii: Record<LampName, number>;
  private readonly looks: Record<LampName, LampLook>;
  /** The three jewels' looks, held as one tuple so a frame passes it without building an array. */
  private readonly jewelTrio: [LampLook, LampLook, LampLook];
  /** G4.2: the five synergy hood lamps' looks (reused). */
  private readonly synergyRow: readonly LampLook[];
  private readonly lastHex: Record<LampName, number>;
  private gauges: GaugeModel | null = null;
  private speedCapped = false;
  private synergyMultiplier = 1;
  private synergyLit = 0;
  /** G4.3: goal needle embedded in `emissive` (0 extra draw calls). */
  private readonly needleRange: { start: number; count: number };
  private readonly needlePivot: THREE.Vector3;
  private readonly needleRight: THREE.Vector3;
  private readonly needleUp: THREE.Vector3;
  private needleTargetRad: number | null = null;
  private needleShownRad = 0;
  private needleHasAngle = false;
  private needleNearlySealed = false;
  private needleMode: 'goal' | 'gate' = 'goal';
  private needleLayerVisible = true;
  private needleLastHex = -1;
  private needleLastAngle = Number.NaN;
  private needleLastVisible = false;
  private readonly needleColor = new THREE.Color();
  private readonly needleV = new THREE.Vector3();
  /** C3 + D3: illuminated dash button pictograms (`pause`, `dye`, `surge`, `map`) embedded in `emissive` (0 extra draws). */
  private readonly buttonRanges: Record<DashButtonId, { start: number; count: number }>;
  private readonly buttonState: Record<DashButtonId, { near: boolean; pressed: boolean; ready: boolean; lastHex: number }> = {
    pause: { near: false, pressed: false, ready: true, lastHex: -1 },
    dye: { near: false, pressed: false, ready: true, lastHex: -1 },
    surge: { near: false, pressed: false, ready: false, lastHex: -1 },
    map: { near: false, pressed: false, ready: true, lastHex: -1 },
  };
  private readonly pauseLampInput = {
    near: false,
    pressed: false,
    ready: true,
    paused: false,
    highlighted: false,
  };
  private pausePaused = false;
  private pauseHighlighted = false;
  private readonly buttonColor = new THREE.Color();
  private flashAtSec = -Infinity;
  private liftAt = -Infinity;
  private readonly journeyLight = new THREE.Color(LAMP_COLORS.lens);

  /** Reuse the two existing pod lenses. Re-entering the campaign restores the normal lamp colour. */
  setJourneyLight(tint: string | null): void {
    this.liftAt = -Infinity;
    if (tint) this.journeyLight.set(tint);
    else this.journeyLight.setHex(LAMP_COLORS.lens);
    for (const name of ['lens-left', 'lens-right'] as const) {
      this.looks[name].color.copy(this.journeyLight);
    }
  }

  chargeFoils(nowSec: number): void {
    this.liftAt = nowSec;
  }
  private sealFlashAtSec = -Infinity;
  private flashes = 0;
  private disposed = false;
  private readonly m = new THREE.Matrix4();
  private readonly s = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly haloColor = new THREE.Color();
  /**
   * G2.3: the beacons as drawn (the cab's frame: middle, radius, colour times strength), and how many of
   * the slots they fill (set by setBeacons; the test hook only reads them, bringing them into the world).
   */
  readonly beacons: readonly BeaconHalo[] = Array.from({ length: BEACON_SLOTS }, () => ({ centre: new THREE.Vector3(), radius: 0, color: new THREE.Color() }));
  beaconCount = 0;
  /** G3.2: the lit kerb bulbs' halos as drawn (the cab's frame), and how many slots they fill (setKerbHalos). */
  readonly kerbHalos: readonly BeaconHalo[] = Array.from({ length: KERB_HALO_SLOTS }, () => ({ centre: new THREE.Vector3(), radius: 0, color: new THREE.Color() }));
  kerbCount = 0;
  private readonly eyeLocal = new THREE.Vector3();
  private readonly inverse = new THREE.Matrix4();

  constructor(renderOrder = -10) {
    this.group.name = 'cab-lamps';
    const geos = lampGeometries();
    const ready: THREE.BufferGeometry[] = [];
    this.ranges = {} as Record<LampName, { start: number; count: number }>;
    let start = 0;
    for (const name of LAMP_ORDER) {
      const src = geos[name];
      const g = src.index ? src.toNonIndexed() : src;
      if (g !== src) src.dispose();
      for (const a of Object.keys(g.attributes)) if (a !== 'position') g.deleteAttribute(a);
      g.clearGroups();
      const count = g.getAttribute('position').count;
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
      this.ranges[name] = { start, count };
      start += count;
      ready.push(g);
    }
    // G4.3: append the 6-vertex binnacle goal needle inside the same emissive mesh (0 extra draw calls).
    const N = LAMPS.needle;
    const goalM = cardMatrix(GOAL_CARD);
    this.needlePivot = onCard(GOAL_CARD, 0, GOAL_CARD.height / 2 + BINNACLE.margin + NEEDLE_DIAL.up, NEEDLE_DIAL.front + N.proud);
    this.needleRight = new THREE.Vector3(1, 0, 0).transformDirection(goalM);
    this.needleUp = new THREE.Vector3(0, 1, 0).transformDirection(goalM);
    const needleGeo = new THREE.BufferGeometry();
    const nCount = NEEDLE_LOCAL_VERTS.length;
    const nPos = new Float32Array(nCount * 3);
    for (let i = 0; i < nCount; i++) {
      nPos[i * 3] = this.needlePivot.x;
      nPos[i * 3 + 1] = this.needlePivot.y;
      nPos[i * 3 + 2] = this.needlePivot.z;
    }
    needleGeo.setAttribute('position', new THREE.BufferAttribute(nPos, 3));
    needleGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nCount * 3), 3));
    this.needleRange = { start, count: nCount };
    start += nCount;
    ready.push(needleGeo);

    // C3 + D3: append all 4 dash button pictograms (`pause`, `dye`, `surge`, `map`) inside `emissive` (0 extra draw calls).
    this.buttonRanges = {} as Record<DashButtonId, { start: number; count: number }>;
    for (const id of DASH_BUTTON_ORDER) {
      const rawBtn = dashButtonPictogramGeometry(id);
      const btnGeo = rawBtn.index ? rawBtn.toNonIndexed() : rawBtn;
      if (btnGeo !== rawBtn) rawBtn.dispose();
      for (const a of Object.keys(btnGeo.attributes)) if (a !== 'position') btnGeo.deleteAttribute(a);
      btnGeo.clearGroups();
      const bCount = btnGeo.getAttribute('position').count;
      btnGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(bCount * 3), 3));
      this.buttonRanges[id] = { start, count: bCount };
      start += bCount;
      ready.push(btnGeo);
    }

    const merged = mergeGeometries(ready, false);
    for (const g of ready) g.dispose();
    if (!merged) throw new Error('cab lamps: the lamps could not be merged');
    (merged.getAttribute('position') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    (merged.getAttribute('color') as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    merged.computeBoundingSphere();
    // No fog: the lamps are within arm's length, where it changes nothing but the shader program.
    this.emissive = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide, fog: false }));
    this.emissive.name = 'cab-lamp-lenses';
    this.emissive.material.name = 'cab-lamps';
    this.emissive.renderOrder = renderOrder;
    this.emissive.frustumCulled = false;

    const haloMaterial = new THREE.ShaderMaterial({
      vertexShader: HALO_VERT,
      fragmentShader: HALO_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
    });
    haloMaterial.name = 'cab-halos';
    const quad = new THREE.PlaneGeometry(2, 2);
    const kind = (name: LampName) => (name.startsWith('lens') ? 'lens' : name === 'star' ? 'star' : 'jewel');
    const slots = LAMP_ORDER.length + BEACON_SLOTS + KERB_HALO_SLOTS;
    const tails = [...LAMP_ORDER.map((n) => HALO_TAIL[kind(n)]), ...Array.from({ length: BEACON_SLOTS }, () => HALO_TAIL.beacon), ...Array.from({ length: KERB_HALO_SLOTS }, () => HALO_TAIL.kerb)];
    quad.setAttribute('aTail', new THREE.InstancedBufferAttribute(new Float32Array(tails), 1));
    const cores = [...LAMP_ORDER.map(() => 0), ...Array.from({ length: BEACON_SLOTS }, () => 1), ...Array.from({ length: KERB_HALO_SLOTS }, () => 0)];
    quad.setAttribute('aCore', new THREE.InstancedBufferAttribute(new Float32Array(cores), 1));
    this.halos = new THREE.InstancedMesh(quad, haloMaterial, slots);
    this.halos.name = 'cab-halos';
    this.halos.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(slots * 3), 3);
    this.halos.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.halos.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.halos.frustumCulled = false;

    const tan = (deg: number) => Math.tan(THREE.MathUtils.degToRad(deg / 2));
    this.radii = {} as Record<LampName, number>;
    this.looks = {} as Record<LampName, LampLook>;
    this.lastHex = {} as Record<LampName, number>;
    for (const name of LAMP_ORDER) {
      const deg = name.startsWith('lens')
        ? HALO_DEG.lens
        : name === 'star'
          ? HALO_DEG.star
          : name === 'jewel-cap'
            ? HALO_DEG.cap
            : name.startsWith('jewel-syn-')
              ? HALO_DEG.syn
              : HALO_DEG.jewel;
      this.radii[name] = this.centres[name].length() * tan(deg);
      this.looks[name] = { color: new THREE.Color(), halo: 0 };
      this.lastHex[name] = -1;
    }
    this.jewelTrio = [this.looks['jewel-surge'], this.looks['jewel-floss'], this.looks['jewel-city']];
    this.synergyRow = SYNERGY_LAMP_NAMES.map((n) => this.looks[n]);
    // The lenses' halos sit just ahead of the domes, so the domes never hide their middles.
    for (const name of ['lens-left', 'lens-right'] as const) this.centres[name].z -= LAMPS.pod.lens + 0.01;
    for (const name of ['lens-left', 'lens-right'] as const) {
      this.looks[name].color.setHex(LAMP_COLORS.lens);
      this.looks[name].halo = 0.55;
    }
    this.group.add(this.emissive, this.halos);
    this.update(0, true);
  }

  /** The gauges the dash shows now. Surge filling up flashes the star. */
  setGauges(g: GaugeModel | null, nowSec: number): void {
    if (g && g.surge >= 1 && (this.gauges?.surge ?? 0) < 1 && this.gauges !== null) this.flash(nowSec);
    this.gauges = g;
  }

  /** Q3c.3: whether Full speed is currently eased/capped in a tight space (lights the amber pip). */
  setSpeedCapped(capped: boolean): void {
    this.speedCapped = capped;
  }

  /** G4.2: the sim's synergy multiplier (`session.scoring.getSynergyMultiplier()`). */
  setSynergy(multiplier: number): void {
    this.synergyMultiplier = multiplier;
  }

  /** G4.2: current number of lit synergy hood lights (0..5). */
  get synergyLitCount(): number {
    return this.synergyLit;
  }

  /**
   * G4.3: updates the binnacle goal needle's cab-relative target bearing (`relBearingRad`, 0 = ahead,
   * +pi/2 = right, -pi/2 = left; `null` hides the needle), whether the current district is nearly
   * sealed (gold highlight), and optional `'gate'` mode when steering toward a Floss Zip crossing.
   */
  setGoalNeedle(relBearingRad: number | null, nearlySealed: boolean, mode: 'goal' | 'gate' = 'goal'): void {
    this.needleTargetRad = relBearingRad;
    this.needleNearlySealed = nearlySealed;
    this.needleMode = mode;
  }

  /** G4.3: hides/shows the needle layer independently of target (for guide on/off picture checks). */
  setNeedleVisible(visible: boolean): void {
    this.needleLayerVisible = visible;
  }

  /**
   * The jewels, the needle and the button pictograms, lit for driving: drawn, or left out while the cards
   * they belong to are put away (CabShell.setFlightView). The halos after the star go with them: the
   * jewels' own, and the beacons and kerb lamps of a street that is not there then.
   */
  setCardLamps(shown: boolean): void {
    this.emissive.geometry.setDrawRange(0, shown ? Infinity : this.ranges['jewel-surge'].start);
    this.halos.count = shown ? this.halos.instanceMatrix.count : LAMP_ORDER.indexOf('jewel-surge');
  }

  /** C3: updates whether gameplay is paused and whether the dash Pause pictogram is highlighted. */
  setPauseState(paused: boolean, highlighted = false): void {
    this.pausePaused = paused;
    this.pauseHighlighted = highlighted;
  }

  /** D3: updates poke proximity (`near`), press (`pressed`), and readiness (`ready`, e.g. Surge full) for one dash button. */
  setButtonState(id: DashButtonId, near: boolean, pressed: boolean, ready = true): void {
    const slot = this.buttonState[id];
    slot.near = near;
    slot.pressed = pressed;
    slot.ready = ready;
  }

  /** Turns the star gold for FLASH_SEC from now (Surge full, district sealed). */
  flash(nowSec: number): void {
    this.flashAtSec = nowSec;
    this.flashes++;
  }

  /** Lights the star, all five synergy hood lamps, and the goal needle warm gold when a zone seals. */
  flashSeal(nowSec: number): void {
    this.flash(nowSec);
    this.sealFlashAtSec = nowSec;
  }

  /**
   * G2.3: the skyline's beacons this frame (the first `count` of `beacons`, world: middle, radius, colour
   * times strength; at most BEACON_SLOTS, the rest dark), each drawn at most `maxDeg` across from the eye (world). Brought into
   * the cab's frame now, so call it once the cab has moved this frame; update() then draws them.
   */
  setBeacons(beacons: readonly BeaconHalo[], count: number, eye: THREE.Vector3, maxDeg: number): void {
    this.beaconCount = this.toCab(beacons, Math.min(BEACON_SLOTS, count, beacons.length), eye, maxDeg, this.beacons);
  }

  /**
   * G3.2: the lit kerb bulbs' halos this frame (world, as setBeacons takes them; at most KERB_HALO_SLOTS,
   * the rest dark), each at most `maxDeg` across from the eye.
   */
  setKerbHalos(halos: readonly BeaconHalo[], count: number, eye: THREE.Vector3, maxDeg: number): void {
    this.kerbCount = this.toCab(halos, Math.min(KERB_HALO_SLOTS, count, halos.length), eye, maxDeg, this.kerbHalos);
  }

  /** World halos into the cab's frame (`out`), each capped at `maxDeg` across from the eye; returns `count`. */
  private readonly cachedWorld = new Float32Array(16);
  private inverseValid = false;
  private cachedScale = 1;

  private toCab(src: readonly BeaconHalo[], count: number, eye: THREE.Vector3, maxDeg: number, out: readonly BeaconHalo[]): number {
    this.group.updateWorldMatrix(true, false);
    const els = this.group.matrixWorld.elements;
    let same = this.inverseValid;
    if (same) {
      for (let i = 0; i < 16; i++) {
        if (els[i] !== this.cachedWorld[i]) {
          same = false;
          break;
        }
      }
    }
    if (!same) {
      for (let i = 0; i < 16; i++) this.cachedWorld[i] = els[i];
      this.inverse.copy(this.group.matrixWorld).invert();
      this.cachedScale = this.group.matrixWorld.getMaxScaleOnAxis();
      this.inverseValid = true;
    }
    const scale = this.cachedScale;
    this.eyeLocal.copy(eye).applyMatrix4(this.inverse);
    const tan = Math.tan(THREE.MathUtils.degToRad(maxDeg / 2));
    for (let k = 0; k < count; k++) {
      const b = out[k];
      b.centre.copy(src[k].centre).applyMatrix4(this.inverse);
      b.radius = Math.min(src[k].radius / scale, b.centre.distanceTo(this.eyeLocal) * tan);
      b.color.copy(src[k].color);
    }
    return count;
  }

  /** The lamps this frame: the star's pulse and flash, the jewels from the gauges, the goal needle, and the halos. */
  update(nowSec: number, reducedMotion: boolean, dt = 0): void {
    const L = this.looks;
    starLook(nowSec, reducedMotion, this.flashAtSec, L.star);
    jewelLooks(this.gauges, this.jewelTrio);
    // A steady colour change on the two pods confirms new charge without covering the wayfinder.
    const lifted = nowSec >= this.liftAt && nowSec - this.liftAt < 0.55;
    const left = L['lens-left'], right = L['lens-right'];
    if (lifted) left.color.setHex(0xffedab);
    else left.color.copy(this.journeyLight);
    right.color.copy(left.color);
    left.halo = right.halo = lifted && !reducedMotion ? 0.76 : 0.55;
    capLook(this.speedCapped, L['jewel-cap']);
    this.synergyLit = synergyLooks(this.synergyMultiplier, nowSec, reducedMotion, this.synergyRow);
    const sealFlashing = nowSec >= this.sealFlashAtSec && nowSec - this.sealFlashAtSec < SEAL_FLASH_SEC;
    if (sealFlashing) {
      for (let i = 0; i < this.synergyRow.length; i++) {
        this.synergyRow[i].color.setHex(LAMP_COLORS.gold);
        this.synergyRow[i].halo = 0.85;
      }
    }
    const pos = this.emissive.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colour = this.emissive.geometry.getAttribute('color') as THREE.BufferAttribute;
    let dirty = false;
    let posDirty = false;
    for (let k = 0; k < LAMP_ORDER.length; k++) {
      const name = LAMP_ORDER[k];
      const look = L[name];
      const hex = look.color.getHex();
      if (hex !== this.lastHex[name]) {
        this.lastHex[name] = hex;
        const { start, count } = this.ranges[name];
        for (let i = start; i < start + count; i++) colour.setXYZ(i, look.color.r, look.color.g, look.color.b);
        dirty = true;
      }
      const r = look.halo > 0 ? this.radii[name] : 0;
      this.m.compose(this.centres[name], this.q, this.s.setScalar(r));
      this.halos.setMatrixAt(k, this.m);
      this.halos.setColorAt(k, this.haloColor.copy(look.color).multiplyScalar(look.halo));
    }

    // G4.3: update binnacle goal needle (eased shortest-arc in normal motion; instant jump under Reduce Motion).
    const showNeedle = this.needleLayerVisible && this.needleTargetRad !== null;
    if (showNeedle && this.needleTargetRad !== null) {
      if (reducedMotion || !this.needleHasAngle || dt <= 0) {
        this.needleShownRad = this.needleTargetRad;
        this.needleHasAngle = true;
      } else {
        const delta = wrapAngle(this.needleTargetRad - this.needleShownRad);
        this.needleShownRad = wrapAngle(this.needleShownRad + ease(0, delta, dt, LAMPS.needle.timeConstantSec));
      }
    } else if (this.needleTargetRad === null) {
      this.needleHasAngle = false;
    }
    const needleHex = sealFlashing
      ? LAMP_COLORS.gold
      : this.needleMode === 'gate'
        ? LAMP_COLORS.gate
        : this.needleNearlySealed
          ? LAMP_COLORS.gold
          : LAMP_COLORS.needle;
    if (showNeedle !== this.needleLastVisible || (showNeedle && Math.abs(this.needleShownRad - this.needleLastAngle) > 1e-5)) {
      this.needleLastVisible = showNeedle;
      this.needleLastAngle = this.needleShownRad;
      const { start, count } = this.needleRange;
      if (!showNeedle) {
        for (let i = 0; i < count; i++) {
          pos.setXYZ(start + i, this.needlePivot.x, this.needlePivot.y, this.needlePivot.z);
        }
      } else {
        const c = Math.cos(this.needleShownRad);
        const s = Math.sin(this.needleShownRad);
        for (let i = 0; i < count; i++) {
          const [lx, ly] = NEEDLE_LOCAL_VERTS[i];
          // Clockwise turn by relBearingRad in card (right, up): 0 = up (+ahead), +pi/2 = right.
          const rx = lx * c + ly * s;
          const ry = -lx * s + ly * c;
          this.needleV.copy(this.needlePivot).addScaledVector(this.needleRight, rx).addScaledVector(this.needleUp, ry);
          pos.setXYZ(start + i, this.needleV.x, this.needleV.y, this.needleV.z);
        }
      }
      posDirty = true;
    }
    if (needleHex !== this.needleLastHex) {
      this.needleLastHex = needleHex;
      this.needleColor.setHex(needleHex);
      const { start, count } = this.needleRange;
      for (let i = 0; i < count; i++) {
        colour.setXYZ(start + i, this.needleColor.r, this.needleColor.g, this.needleColor.b);
      }
      dirty = true;
    }

    // C3 + D3: update all 4 illuminated dash button pictograms only when their hex changes (zero allocations).
    this.pauseLampInput.near = this.buttonState.pause.near;
    this.pauseLampInput.pressed = this.buttonState.pause.pressed;
    this.pauseLampInput.paused = this.pausePaused;
    this.pauseLampInput.highlighted = this.pauseHighlighted;
    for (let b = 0; b < DASH_BUTTON_ORDER.length; b++) {
      const id = DASH_BUTTON_ORDER[b];
      const slot = this.buttonState[id];
      const hex = id === 'pause' ? dashButtonHex('pause', this.pauseLampInput) : dashButtonHex(id, slot);
      if (hex !== slot.lastHex) {
        slot.lastHex = hex;
        this.buttonColor.setHex(hex);
        const { start, count } = this.buttonRanges[id];
        for (let i = 0; i < count; i++) {
          colour.setXYZ(start + i, this.buttonColor.r, this.buttonColor.g, this.buttonColor.b);
        }
        dirty = true;
      }
    }

    for (let k = 0; k < BEACON_SLOTS; k++) {
      const b = this.beacons[k];
      const lit = k < this.beaconCount;
      this.m.compose(b.centre, this.q, this.s.setScalar(lit ? b.radius : 0));
      this.halos.setMatrixAt(LAMP_ORDER.length + k, this.m);
      this.halos.setColorAt(LAMP_ORDER.length + k, lit ? b.color : this.haloColor.setRGB(0, 0, 0));
    }
    for (let k = 0; k < KERB_HALO_SLOTS; k++) {
      const b = this.kerbHalos[k];
      const lit = k < this.kerbCount;
      const slot = LAMP_ORDER.length + BEACON_SLOTS + k;
      this.m.compose(b.centre, this.q, this.s.setScalar(lit ? b.radius : 0));
      this.halos.setMatrixAt(slot, this.m);
      this.halos.setColorAt(slot, lit ? b.color : this.haloColor.setRGB(0, 0, 0));
    }
    if (posDirty) pos.needsUpdate = true;
    if (dirty) colour.needsUpdate = true;
    this.halos.instanceMatrix.needsUpdate = true;
    this.halos.instanceColor!.needsUpdate = true;
  }

  /** What the lamps show now (test hook). */
  state(): LampState {
    const colors = {} as LampState['colors'];
    const halos = {} as LampState['halos'];
    for (const name of LAMP_ORDER) {
      colors[name] = this.looks[name].color.getHex();
      halos[name] = { centre: this.centres[name].clone(), radius: this.radii[name], strength: this.looks[name].halo };
    }
    const visible = this.needleLayerVisible && this.needleTargetRad !== null;
    const c = Math.cos(this.needleShownRad);
    const s = Math.sin(this.needleShownRad);
    const tipCab = this.needlePivot
      .clone()
      .addScaledVector(this.needleRight, LAMPS.needle.tipLen * s)
      .addScaledVector(this.needleUp, LAMPS.needle.tipLen * c);
    return {
      colors,
      halos,
      flashAtSec: this.flashAtSec,
      flashes: this.flashes,
      needle: {
        visible,
        targetRad: this.needleTargetRad,
        shownRad: this.needleShownRad,
        nearlySealed: this.needleNearlySealed,
        colorHex:
          this.needleMode === 'gate'
            ? LAMP_COLORS.gate
            : this.needleNearlySealed
              ? LAMP_COLORS.gold
              : LAMP_COLORS.needle,
        pivotCab: this.needlePivot.clone(),
        tipCab,
      },
      pause: {
        paused: this.pausePaused,
        highlighted: this.pauseHighlighted,
        colorHex: dashButtonHex('pause', {
          near: this.buttonState.pause.near,
          pressed: this.buttonState.pause.pressed,
          ready: true,
          paused: this.pausePaused,
          highlighted: this.pauseHighlighted,
        }),
        centreCab: PAUSE_BUTTON.centre.clone(),
      },
      buttons: {
        pause: {
          near: this.buttonState.pause.near,
          pressed: this.buttonState.pause.pressed,
          ready: true,
          colorHex: dashButtonHex('pause', {
            near: this.buttonState.pause.near,
            pressed: this.buttonState.pause.pressed,
            ready: true,
            paused: this.pausePaused,
            highlighted: this.pauseHighlighted,
          }),
          centreCab: DASH_BUTTONS.pause.centre.clone(),
        },
        dye: {
          near: this.buttonState.dye.near,
          pressed: this.buttonState.dye.pressed,
          ready: this.buttonState.dye.ready,
          colorHex: dashButtonHex('dye', this.buttonState.dye),
          centreCab: DASH_BUTTONS.dye.centre.clone(),
        },
        surge: {
          near: this.buttonState.surge.near,
          pressed: this.buttonState.surge.pressed,
          ready: this.buttonState.surge.ready,
          colorHex: dashButtonHex('surge', this.buttonState.surge),
          centreCab: DASH_BUTTONS.surge.centre.clone(),
        },
        map: {
          near: this.buttonState.map.near,
          pressed: this.buttonState.map.pressed,
          ready: this.buttonState.map.ready,
          colorHex: dashButtonHex('map', this.buttonState.map),
          centreCab: DASH_BUTTONS.map.centre.clone(),
        },
      },
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.emissive.geometry.dispose();
    this.emissive.material.dispose();
    this.halos.geometry.dispose();
    this.halos.material.dispose();
    this.halos.dispose();
  }
}
