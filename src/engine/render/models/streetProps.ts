import * as THREE from 'three';
import {
  SKYLINE_PROP_PLACE,
  skylineDistrictIndex,
  skylinePropAnchors,
  skylinePropStep,
} from '../../../config/citySkylineGeometry';
import lampUrl from '../../../assets/models/props/kerb_lamp.mlp?url&no-inline';
import bulbUrl from '../../../assets/models/props/kerb_lamp_bulb.mlp?url&no-inline';
import canoeUrl from '../../../assets/models/props/accra_canoe.mlp?url&no-inline';
import canoePictureUrl from '../../../assets/models/props/accra_canoe.webp?url&no-inline';
import satelliteUrl from '../../../assets/models/props/aurora_satellite.mlp?url&no-inline';
import satellitePictureUrl from '../../../assets/models/props/aurora_satellite.webp?url&no-inline';
import riverboatUrl from '../../../assets/models/props/neworleans_riverboat.mlp?url&no-inline';
import riverboatPictureUrl from '../../../assets/models/props/neworleans_riverboat.webp?url&no-inline';
import vendingUrl from '../../../assets/models/props/tokyo_vending.mlp?url&no-inline';
import vendingPictureUrl from '../../../assets/models/props/tokyo_vending.webp?url&no-inline';
import waterTowerUrl from '../../../assets/models/props/toronto_watertower.mlp?url&no-inline';
import waterTowerPictureUrl from '../../../assets/models/props/toronto_watertower.webp?url&no-inline';
import type { WorldCartridge } from '../../types';
import { runInSteps } from './inSteps';
import { fetchModelBytes, fetchModelTexture } from './modelFetch';
import { decodeMeshSteps, type ModelMesh } from './modelFile';
import { modelTransform } from './modelPlacing';

/**
 * The 3D street props down both sides of a stage: kerb lamps whose bulbs light as their district gets clean
 * and, on the top quality tier, each city's own landmark piece at one depth on each side. The models are the
 * VR edition's, in this game's own copies (src/assets/models/props). Decoration only: hit areas, walls and scoring never move.
 *
 * The numbers are the checked twin of the app's `MouthLifeCore/Config/CityStreetProps.swift`, the look is
 * `StreetPropModels.swift`'s (tests/streetProps.test.ts reads both): change them together.
 */
export const STREET_PROPS = {
  lampModel: 'kerb_lamp',
  bulbModel: 'kerb_lamp_bulb',
  /** World height of a kerb lamp, to the top of its bulb. */
  lampHeight: 2.5,
  /** World length of a landmark's largest side. */
  landmarkSize: 2.4,
  /** Which of the drawing's prop depths gets the landmark (the others get lamps). */
  landmarkDepthIndex: 2,
  turnDeg: 60,
  bulbHex: 0x3a3326,
  bulbGlowHex: 0xffd27a,
  bulbGlow: 1.6,
  /** How much of its own colour a landmark gives off, so it reads in the dim corners of the stage. */
  landmarkGlow: 0.18,
} as const;

/** Each city's own landmark piece, by host. */
export const STREET_LANDMARKS: Readonly<Record<string, string>> = {
  toronto: 'toronto_watertower',
  new_orleans: 'neworleans_riverboat',
  tokyo: 'tokyo_vending',
  accra: 'accra_canoe',
  orbit_aurora: 'aurora_satellite',
};

/**
 * The landmark that stands at an anchor of `skylinePropAnchors` (they come in pairs, west then east, one pair
 * per depth), or null for a lamp. `landmarks` is false where the budget leaves them out.
 */
export function streetLandmarkAt(anchorIndex: number, hostId: string, landmarks: boolean): string | null {
  if (!landmarks || Math.floor(anchorIndex / 2) !== STREET_PROPS.landmarkDepthIndex) return null;
  return STREET_LANDMARKS[hostId] ?? null;
}

/** How far a prop turns to face the stage: the west row looks east, the east row west, a little to the south. */
export function streetPropTurnDeg(mirrored: boolean): number {
  return mirrored ? -STREET_PROPS.turnDeg : STREET_PROPS.turnDeg;
}

const LANDMARK_URLS: Readonly<Record<string, { mesh: string; picture: string }>> = {
  toronto_watertower: { mesh: waterTowerUrl, picture: waterTowerPictureUrl },
  neworleans_riverboat: { mesh: riverboatUrl, picture: riverboatPictureUrl },
  tokyo_vending: { mesh: vendingUrl, picture: vendingPictureUrl },
  accra_canoe: { mesh: canoeUrl, picture: canoePictureUrl },
  aurora_satellite: { mesh: satelliteUrl, picture: satellitePictureUrl },
};

/** The files of one stage's props. Whoever asks for them frees the landmark's picture. */
export interface StreetPropFiles {
  readonly lamp: ModelMesh;
  readonly bulb: ModelMesh;
  readonly landmark: { readonly mesh: ModelMesh; readonly picture: THREE.Texture } | null;
}

async function readMesh(url: string, name: string, wanted: () => boolean): Promise<ModelMesh | null> {
  return runInSteps(decodeMeshSteps(new Uint8Array(await fetchModelBytes(url)), name), wanted);
}

/**
 * Reads a stage's props. Null when the lamp cannot be read (the drawing's flat pieces stay) or when they are
 * no longer wanted. Without its landmark a stage has lamps all the way down.
 */
export async function loadStreetProps(
  hostId: string,
  landmarks: boolean,
  wanted: () => boolean
): Promise<StreetPropFiles | null> {
  // Cities without a modelled landmark have their own light-up drawings at every
  // anchor (coral, hanging lanterns, prism locks). Keep those on every quality tier.
  if (!STREET_LANDMARKS[hostId]) return null;
  const name = landmarks ? STREET_LANDMARKS[hostId] : undefined;
  const urls = name ? LANDMARK_URLS[name] : undefined;
  const pictureComing = urls ? fetchModelTexture(urls.picture, 'colour').catch(() => null) : Promise.resolve(null);
  try {
    const [lamp, bulb, mesh] = await Promise.all([
      readMesh(lampUrl, STREET_PROPS.lampModel, wanted),
      readMesh(bulbUrl, STREET_PROPS.bulbModel, wanted),
      urls ? readMesh(urls.mesh, name!, wanted).catch(() => null) : null,
    ]);
    const picture = await pictureComing;
    if (lamp && bulb && wanted()) {
      if (mesh && picture) return { lamp, bulb, landmark: { mesh, picture } };
      if (urls) console.warn(`models: no ${name}; lamps stand in its place`);
      picture?.dispose();
      return { lamp, bulb, landmark: null };
    }
    picture?.dispose();
    return null;
  } catch (error) {
    console.warn('models: the street lamps could not be loaded; the drawn ones are used', error);
    void pictureComing.then((picture) => picture?.dispose());
    return null;
  }
}

/**
 * The app lights its props with SceneKit's physically based look: a warm key light from the camera's side, a
 * soft blue sky all round and a small highlight. The web stage has no scene lights, so it is written out here.
 * Expects `vWorld` and `vNormal`.
 */
const PROP_LIGHT = /* glsl */ `
  vec3 propN = normalize(vNormal);
  vec3 propV = normalize(cameraPosition - vWorld);
  const vec3 PROP_KEY = vec3(0.4618, 0.7057, 0.5373);
  vec3 propLight = mix(vec3(0.17, 0.17, 0.21), vec3(0.33, 0.39, 0.48), propN.y * 0.5 + 0.5);
  propLight += vec3(1.0, 0.93, 0.83) * max(0.0, dot(propN, PROP_KEY)) * 0.62;
  float propShine = pow(max(0.0, dot(propN, normalize(PROP_KEY + propV))), 28.0);
  float propEdge = pow(1.0 - max(0.0, dot(propN, propV)), 3.0);
`;

const LAMP_VERT = /* glsl */ `
  attribute float bulb;
  uniform float uBulbs[BULBS];
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying float vLevel;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = mat3(modelMatrix) * normal;
    vColor = color;
    // a post has no bulb: -1
    vLevel = bulb < 0.0 ? -1.0 : uBulbs[int(bulb + 0.5)];
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const LAMP_FRAG = /* glsl */ `
  uniform vec3 uBulbOff;
  uniform vec3 uBulbGlow;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec3 vColor;
  varying float vLevel;
  void main() {
    vec3 col;
    if (vLevel < -0.5) {
      ${PROP_LIGHT}
      col = vColor * propLight + vec3(1.0, 0.96, 0.88) * propShine * 0.3 + vec3(0.45, 0.62, 0.8) * propEdge * 0.12;
    } else {
      // Unlit, the bulb is frosted glass in the same light as its post (a flat brown disc before); it warms
      // into its glow as the lamp's level rises past the drawing's resting one.
      ${PROP_LIGHT}
      vec3 frost = vec3(0.22, 0.29, 0.36) * propLight + vec3(0.85, 0.93, 1.0) * propShine * 0.35 + vec3(0.30, 0.45, 0.60) * propEdge * 0.35;
      col = mix(frost, uBulbOff + uBulbGlow * vLevel, clamp((vLevel - 0.14) / 0.68, 0.0, 1.0));
    }
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const LANDMARK_VERT = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const LANDMARK_FRAG = /* glsl */ `
  uniform sampler2D uPicture;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  void main() {
    ${PROP_LIGHT}
    vec3 own = texture2D(uPicture, vUv).rgb;
    vec3 col = own * (propLight + ${STREET_PROPS.landmarkGlow.toFixed(2)});
    col += vec3(1.0, 0.96, 0.88) * propShine * 0.14 + vec3(0.45, 0.62, 0.8) * propEdge * 0.08;
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/** One standing copy of a mesh. `bulb` is its anchor's place in the list of bulbs, -1 for a post. */
interface LampPart {
  mesh: ModelMesh;
  transform: THREE.Matrix4;
  bulb: number;
}

/** One row of lamps as one mesh: posts in their own colours, bulbs marked with which one they are. */
function* lampRowSteps(parts: readonly LampPart[]): Generator<void, THREE.BufferGeometry> {
  let corners = 0;
  let points = 0;
  for (const { mesh } of parts) {
    corners += mesh.vertexCount;
    points += mesh.indices.length;
  }
  const position = new THREE.BufferAttribute(new Float32Array(corners * 3), 3);
  const normal = new THREE.BufferAttribute(new Float32Array(corners * 3), 3);
  const color = new Float32Array(corners * 3);
  const bulb = new Float32Array(corners);
  const index = new Uint16Array(points);
  const v = new THREE.Vector3();
  const box = new THREE.Box3();
  let base = 0;
  let at = 0;
  for (const part of parts) {
    const { mesh, transform } = part;
    for (let i = 0; i < mesh.vertexCount; i++) {
      v.fromArray(mesh.positions, i * 3).applyMatrix4(transform);
      position.setXYZ(base + i, v.x, v.y, v.z);
      box.expandByPoint(v);
      v.fromArray(mesh.normals, i * 3).transformDirection(transform);
      normal.setXYZ(base + i, v.x, v.y, v.z);
      if (i % 500 === 499) yield;
    }
    color.set(mesh.colors, base * 3);
    bulb.fill(part.bulb, base, base + mesh.vertexCount);
    for (const i of mesh.indices) index[at++] = base + i;
    base += mesh.vertexCount;
    yield;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', normal);
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  geometry.setAttribute('bulb', new THREE.BufferAttribute(bulb, 1));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  return geometry;
}

const centred = (mesh: ModelMesh): THREE.Matrix4 =>
  new THREE.Matrix4().makeTranslation(-(mesh.min[0] + mesh.max[0]) / 2, -mesh.min[1], -(mesh.min[2] + mesh.max[2]) / 2);

/** Where each prop of a stage stands: its model's own frame to the world. */
export function streetPropTransform(
  anchor: { x: number; z: number; mirrored: boolean },
  model: ModelMesh,
  scale: number
): THREE.Matrix4 {
  return modelTransform({
    x: anchor.x,
    y: SKYLINE_PROP_PLACE.baseY,
    z: anchor.z,
    size: scale,
    turnDeg: streetPropTurnDeg(anchor.mirrored),
  }).multiply(centred(model));
}

/** The bulb is the glass head on top of the post, in the post's own frame: both share one scale and foot. */
export const lampScale = (lamp: ModelMesh, bulb: ModelMesh): number => STREET_PROPS.lampHeight / (bulb.max[1] - lamp.min[1]);
export const landmarkScale = (m: ModelMesh): number =>
  STREET_PROPS.landmarkSize / Math.max(m.max[0] - m.min[0], m.max[1] - m.min[1], m.max[2] - m.min[2]);

/**
 * A stage's props, standing: one mesh for each side's lamps and one for each side's landmark, so a side that
 * is out of view costs nothing.
 */
export class StreetProps {
  readonly group = new THREE.Group();
  readonly bulbLevels: number[] = [];
  readonly bulbs: Array<{ district: number; step: number }> = [];
  readonly disposables: Array<{ dispose(): void }> = [];

  constructor() {
    this.group.name = 'StreetProps';
  }

  /** `windowSteps`: each district's four light levels, as the skyline's windows have them now. */
  update(windowSteps: readonly THREE.Vector4[]): void {
    for (let i = 0; i < this.bulbs.length; i++) {
      const { district, step } = this.bulbs[i];
      this.bulbLevels[i] = windowSteps[district]?.getComponent(step) ?? 0;
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.group.clear();
  }
}

/**
 * Stands a stage's props, as a job that can be spread over frames. Once it is done the landmark's picture
 * belongs to the props and goes with them.
 */
export function* streetPropsSteps(cartridge: WorldCartridge, files: StreetPropFiles): Generator<void, StreetProps> {
  const out = new StreetProps();
  const { lamp, bulb, landmark } = files;
  let completed = false;
  try {
    const anchors = skylinePropAnchors(cartridge.worldWidth, cartridge.worldDepth);
    const scale = lampScale(lamp, bulb);
    const rows = new Map<boolean, LampPart[]>([[false, []], [true, []]]);
    const landmarks: THREE.Matrix4[] = [];
    anchors.forEach((anchor, index) => {
      if (landmark && streetLandmarkAt(index, cartridge.hostId, true)) {
        landmarks.push(streetPropTransform(anchor, landmark.mesh, landmarkScale(landmark.mesh)));
        return;
      }
      const transform = streetPropTransform(anchor, lamp, scale);
      rows.get(anchor.mirrored)!.push(
        { mesh: lamp, transform, bulb: -1 },
        { mesh: bulb, transform, bulb: out.bulbs.length }
      );
      out.bulbs.push({ district: skylineDistrictIndex(cartridge.districts, anchor.x), step: skylinePropStep(index) });
      out.bulbLevels.push(0);
    });

    const lampLook = new THREE.ShaderMaterial({
      defines: { BULBS: Math.max(1, out.bulbs.length) },
      uniforms: {
        uBulbs: { value: out.bulbLevels },
        uBulbOff: { value: new THREE.Color(STREET_PROPS.bulbHex) },
        uBulbGlow: { value: new THREE.Color(STREET_PROPS.bulbGlowHex).multiplyScalar(STREET_PROPS.bulbGlow) },
      },
      vertexShader: LAMP_VERT,
      fragmentShader: LAMP_FRAG,
      vertexColors: true,
      toneMapped: false,
      fog: false,
    });
    out.disposables.push(lampLook);
    for (const parts of rows.values()) {
      if (parts.length === 0) continue;
      const geometry = yield* lampRowSteps(parts);
      out.disposables.push(geometry);
      out.group.add(new THREE.Mesh(geometry, lampLook));
    }

    if (landmark) {
      const m = landmark.mesh;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(m.uvs ?? new Float32Array(m.vertexCount * 2), 2));
      geometry.setIndex(new THREE.BufferAttribute(m.indices, 1));
      geometry.boundingSphere = new THREE.Box3(new THREE.Vector3(...m.min), new THREE.Vector3(...m.max)).getBoundingSphere(new THREE.Sphere());
      const look = new THREE.ShaderMaterial({
        uniforms: { uPicture: { value: landmark.picture } },
        vertexShader: LANDMARK_VERT,
        fragmentShader: LANDMARK_FRAG,
        toneMapped: false,
        fog: false,
      });
      out.disposables.push(geometry, look, landmark.picture);
      for (const transform of landmarks) {
        const mesh = new THREE.Mesh(geometry, look);
        transform.decompose(mesh.position, mesh.quaternion, mesh.scale);
        out.group.add(mesh);
      }
    }
    completed = true;
    return out;
  } finally {
    if (!completed) {
      out.dispose();
    }
  }
}
