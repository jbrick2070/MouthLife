// Home's markers: a glossy bead on a stem for each city, the station and the rescue molar as small models,
// and one soft glow behind whichever is chosen. The paint has the flags the prologue's crystal and Home's
// room props already draw with, and the glow those of the story card, so no shader program is added.

import * as THREE from 'three';
import vrHomeRescueUrl from '../assets/vr/vr_home_rescue.mlp?url';
import vrHomeRescueTexUrl from '../assets/vr/vr_home_rescue.webp?url';
import vrHomeStationUrl from '../assets/vr/vr_home_station.mlp?url';
import vrHomeStationTexUrl from '../assets/vr/vr_home_station.webp?url';
import { patchMatcap, type CabPaint, type MatcapKind } from '../cockpit/cabMaterials';
import { decodeProp, type PropMesh } from '../stage/propAssets';
import { WHITE_MAP } from '../stage/streetProps';
import { lightMaterial, spotTexture } from './enamelCrystal';
import { HOME_PIN_BALL_M, HOME_PIN_STEM_M, pinFacesViewer, type HomePin, type Vec3Plain } from './homeLayout';

// ---------------------------------------------------------------- loading

export interface HomePropEntry {
  readonly mesh: PropMesh;
  readonly color: THREE.Texture | null;
}

/** A fetched picture as a texture whose v runs down, as the props' does. Null where pictures cannot be decoded. */
export async function pictureTexture(res: Response, maxAniso: number): Promise<THREE.Texture | null> {
  if (typeof createImageBitmap !== 'function') return null;
  const bmp = await createImageBitmap(await res.blob());
  const color = new THREE.Texture(bmp);
  color.addEventListener('dispose', () => bmp.close());
  color.colorSpace = THREE.SRGBColorSpace;
  color.flipY = false;
  color.wrapS = THREE.ClampToEdgeWrapping;
  color.wrapT = THREE.ClampToEdgeWrapping;
  color.minFilter = THREE.LinearMipmapLinearFilter;
  color.magFilter = THREE.LinearFilter;
  color.generateMipmaps = true;
  color.anisotropy = Math.max(1, Math.min(4, maxAniso));
  color.needsUpdate = true;
  return color;
}

export async function fetchPropPair(mlpUrl: string, webpUrl: string, maxAniso: number): Promise<HomePropEntry> {
  const [mRes, tRes] = await Promise.all([fetch(mlpUrl), fetch(webpUrl)]);
  if (!mRes.ok) throw new Error(`HTTP ${mRes.status} for ${mlpUrl}`);
  // A missing picture fails the pair, so it is asked for again and never kept plain white.
  if (!tRes.ok) throw new Error(`HTTP ${tRes.status} for ${webpUrl}`);
  const mesh = decodeProp(await mRes.arrayBuffer());
  const color = await pictureTexture(tRes, maxAniso);
  return { mesh, color };
}

export function buildPropGeo(pm: PropMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pm.positions.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(pm.normals.slice(), 3));
  const cols = pm.colors ? pm.colors.slice() : new Float32Array(pm.vertexCount * 3).fill(1);
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  if (pm.uvs) g.setAttribute('uv', new THREE.BufferAttribute(pm.uvs.slice(), 2));
  g.setIndex(new THREE.BufferAttribute(pm.indices.slice(), 1));
  g.computeBoundingSphere();
  return g;
}

type ModelKind = 'station' | 'rescue';

interface ModelSpec {
  readonly mlp: string;
  readonly webp: string;
  /** Its size along `axis` once placed (`longest`: whichever side is longest). */
  readonly sizeM: number;
  readonly axis: 'longest' | 'y';
  /** How far above 1 the paint is lifted, so it reads against the dark sky. */
  readonly gain: number;
}

export const HOME_MARKER_MODELS: Readonly<Record<ModelKind, ModelSpec>> = {
  station: { mlp: vrHomeStationUrl, webp: vrHomeStationTexUrl, sizeM: 0.1, axis: 'longest', gain: 1.5 },
  rescue: { mlp: vrHomeRescueUrl, webp: vrHomeRescueTexUrl, sizeM: 0.08, axis: 'y', gain: 1.45 },
};

/** Each model loads and fails by itself; a failed one is asked for again next time. */
const loading: Partial<Record<ModelKind, Promise<HomePropEntry | null>>> = {};
const textures: THREE.Texture[] = [];

function loadModelOnce(kind: ModelKind, maxAniso: number): Promise<HomePropEntry | null> {
  const known = loading[kind];
  if (known) return known;
  const spec = HOME_MARKER_MODELS[kind];
  const job = fetchPropPair(spec.mlp, spec.webp, maxAniso)
    .then((entry) => {
      if (entry.color) textures.push(entry.color);
      // Without its picture a model is a white lump; the stand-in says more.
      else if (typeof createImageBitmap === 'function') throw new Error(`no picture for ${spec.webp}`);
      return entry;
    })
    .catch((err: unknown) => {
      console.warn(`home: the ${kind} marker did not load; keeping its stand-in`, err);
      delete loading[kind];
      return null;
    });
  loading[kind] = job;
  return job;
}

/** Asks for both models ahead, so Home opens with them and never with their stand-ins. */
export function loadHomeMarkerModels(maxAniso: number): void {
  void loadModelOnce('station', maxAniso);
  void loadModelOnce('rescue', maxAniso);
}
/** Their pictures once loaded, to be uploaded before a player can meet them. */
export const homeMarkerPictures = (): readonly THREE.Texture[] => textures;

export function disposeHomeMarkerModels(): void {
  for (const t of textures) t.dispose();
  textures.length = 0;
  delete loading.station;
  delete loading.rescue;
}

// ---------------------------------------------------------------- shapes

const STEM_HEX = 0xdbeafe;
const COLLAR_HEX = 0xf8fafc;
/** The gloss matcap darkens a face turned from its light; this keeps the accent clear. */
const BEAD_GAIN = 1.35;
const STEM_RADIUS_M = 0.0022;

/** Adds the colour and uv the shared paint reads, in one colour, to a part that has none. */
function tinted(source: THREE.BufferGeometry, hex: number, gain: number): THREE.BufferGeometry {
  const g = source.index ? source.toNonIndexed() : source.clone();
  source.dispose();
  const n = g.getAttribute('position').count;
  const c = new THREE.Color(hex).multiplyScalar(gain);
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}

/** A bead on a stem with a collar where they meet (the bead's centre at the origin, the stem down -Y). */
function makePinGeometry(accent: number): THREE.BufferGeometry {
  const parts = [
    tinted(new THREE.SphereGeometry(HOME_PIN_BALL_M, 18, 12), accent, BEAD_GAIN),
    tinted(new THREE.CylinderGeometry(STEM_RADIUS_M, STEM_RADIUS_M * 0.7, HOME_PIN_STEM_M, 8, 1, true).translate(0, -HOME_PIN_STEM_M / 2, 0), STEM_HEX, 1.15),
    tinted(new THREE.CylinderGeometry(HOME_PIN_BALL_M * 0.78, HOME_PIN_BALL_M * 0.62, HOME_PIN_BALL_M * 0.34, 24).translate(0, -HOME_PIN_BALL_M * 0.96, 0), COLLAR_HEX, 1.6),
  ];
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
    const arrays = parts.map((p) => p.getAttribute(name).array as Float32Array);
    const merged = new Float32Array(arrays.reduce((sum, a) => sum + a.length, 0));
    let at = 0;
    for (const a of arrays) {
      merged.set(a, at);
      at += a.length;
    }
    out.setAttribute(name, new THREE.BufferAttribute(merged, size));
  }
  for (const p of parts) p.dispose();
  out.computeBoundingSphere();
  return out;
}

function makeStandInGeometry(kind: ModelKind, accent: number): THREE.BufferGeometry {
  return tinted(kind === 'station' ? new THREE.BoxGeometry(0.055, 0.026, 0.036) : new THREE.OctahedronGeometry(0.028, 0), accent, BEAD_GAIN);
}

/** A model's geometry, centred on its own middle and scaled to its size, so the marker's scale stays the highlight's. */
function makeModelGeometry(kind: ModelKind, mesh: PropMesh): THREE.BufferGeometry {
  const spec = HOME_MARKER_MODELS[kind];
  const g = buildPropGeo(mesh);
  g.computeBoundingBox();
  const box = g.boundingBox!;
  const size = box.getSize(new THREE.Vector3());
  const scale = spec.sizeM / (spec.axis === 'y' ? size.y : Math.max(size.x, size.y, size.z));
  const c = box.getCenter(new THREE.Vector3());
  g.translate(-c.x, -c.y, -c.z);
  g.scale(scale, scale, scale);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// ---------------------------------------------------------------- the markers

/** The station leans its top (and its vanes) toward the player, who sees it from below. */
export const STATION_TILT_RAD = (60 * Math.PI) / 180;
export const STATION_YAW_RAD = (35 * Math.PI) / 180;
const STATION_DRIFT_RAD_S = (4 * Math.PI) / 180;
const RESCUE_BOB_M = 0.004;
const RESCUE_BOB_HZ = 0.25;

/** The glow's width for each kind, how far behind its marker it sits, and its strength. */
const HALO = {
  earth: { sizeM: 0.13, behindM: 0, opacity: 1 },
  station: { sizeM: 0.3, behindM: 0.06, opacity: 1 },
  rescue: { sizeM: 0.26, behindM: 0.055, opacity: 1 },
} as const;
const HALO_BREATHE = 0.08;
const HALO_HZ = 0.4;
const PIN_UP = new THREE.Vector3(0, 1, 0);

export interface HomeMarkersFrame {
  readonly clockSec: number;
  readonly reducedMotion: boolean;
  readonly selectedIdx: number;
  readonly hoveredIdx: number;
  /** Every pin's place in the world, in the pins' order. */
  readonly worldPins: ReadonlyArray<{ readonly pos: Vec3Plain }>;
  readonly centre: Vec3Plain;
  readonly viewer: Vec3Plain;
}

export interface HomeMarkers {
  /** One mesh for each pin, in the pins' order. */
  readonly meshes: ReadonlyArray<THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>>;
  readonly halo: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** True once both models are on show. */
  readonly modelsShown: boolean;
  /** Call once the markers' groups are placed, each frame. */
  update(frame: HomeMarkersFrame): void;
  dispose(): void;
}

export function createHomeMarkers(opts: {
  readonly pins: readonly HomePin[];
  readonly paint: CabPaint;
  /** Turns with the Earth: the city pins. */
  readonly spin: THREE.Object3D;
  /** Does not turn: the station and the rescue marker. */
  readonly still: THREE.Object3D;
  /** Where the glow lives; its frame is the room's. */
  readonly root: THREE.Object3D;
  readonly maxAnisotropy: number;
}): HomeMarkers {
  const { pins, paint } = opts;
  let disposed = false;
  let shownModels = 0;
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  const material = (kind: MatcapKind, map: THREE.Texture, gain: number): THREE.MeshMatcapMaterial => {
    const m = new THREE.MeshMatcapMaterial({ matcap: paint.matcaps[kind], color: 0xffffff, vertexColors: true, map });
    m.color.setScalar(gain);
    m.name = `home-marker-${kind}`;
    patchMatcap(m, paint.tint, paint.tintMix);
    materials.add(m);
    return m;
  };
  const gloss = material('gloss', WHITE_MAP, 1);

  const accents = pins.map((p) => {
    const hex = Number.parseInt(p.accentHex.replace('#', ''), 16);
    return Number.isFinite(hex) ? hex : 0x38bdf8;
  });

  const meshes = pins.map((pin, i) => {
    const geometry = pin.kind === 'earth' ? makePinGeometry(accents[i]) : makeStandInGeometry(pin.kind, accents[i]);
    geometries.add(geometry);
    const mesh = new THREE.Mesh(geometry, gloss);
    mesh.name = `quest-home-pin-${pin.worldId}`;
    mesh.position.set(pin.pos.x, pin.pos.y, pin.pos.z);
    if (pin.kind === 'earth') {
      mesh.quaternion.setFromUnitVectors(PIN_UP, mesh.position.clone().normalize());
      opts.spin.add(mesh);
    } else {
      opts.still.add(mesh);
    }
    return mesh;
  });

  pins.forEach((pin, i) => {
    const kind = pin.kind;
    if (kind === 'earth') return;
    void loadModelOnce(kind, opts.maxAnisotropy).then((entry) => {
      if (!entry || disposed) return;
      const mesh = meshes[i];
      const geometry = makeModelGeometry(kind, entry.mesh);
      mesh.geometry.dispose();
      geometries.delete(mesh.geometry);
      mesh.geometry = geometry;
      geometries.add(geometry);
      mesh.material = material('satin', entry.color ?? WHITE_MAP, HOME_MARKER_MODELS[kind].gain);
      shownModels++;
    });
  });

  // Deepened, and no channel past 1: added light that clips would drift off the accent's hue.
  const haloColors = accents.map((hex) => {
    const c = new THREE.Color(hex);
    c.multiply(c);
    return c.multiplyScalar(1 / Math.max(c.r, c.g, c.b, 1e-3));
  });
  const haloTex = spotTexture([0xffffff], 64, 2);
  const haloGeo = new THREE.PlaneGeometry(1, 1);
  const haloMat = lightMaterial(haloTex);
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.name = 'quest-home-halo';
  halo.renderOrder = 5;
  halo.visible = false;
  opts.root.add(halo);

  const away = new THREE.Vector3();
  const local = new THREE.Vector3();
  const viewerLocal = new THREE.Vector3();

  return {
    meshes,
    halo,
    get modelsShown(): boolean {
      return shownModels === 2;
    },
    update(frame: HomeMarkersFrame): void {
      const t = frame.reducedMotion ? 0 : frame.clockSec;
      viewerLocal.set(frame.viewer.x, frame.viewer.y, frame.viewer.z);
      opts.still.worldToLocal(viewerLocal);
      for (let i = 0; i < pins.length; i++) {
        const mesh = meshes[i];
        const pin = pins[i];
        mesh.scale.setScalar(i === frame.hoveredIdx ? 1.48 : i === frame.selectedIdx ? 1.28 : 1);
        if (pin.kind === 'station') {
          mesh.rotation.set(STATION_TILT_RAD, STATION_YAW_RAD + t * STATION_DRIFT_RAD_S, 0);
        } else if (pin.kind === 'rescue') {
          mesh.position.y = pin.pos.y + (frame.reducedMotion ? 0 : Math.sin(t * Math.PI * 2 * RESCUE_BOB_HZ) * RESCUE_BOB_M);
          mesh.rotation.set(0, Math.atan2(viewerLocal.x - pin.pos.x, viewerLocal.z - pin.pos.z), 0);
        }
      }

      const i = frame.selectedIdx;
      const pin = pins[i];
      const at = frame.worldPins[i];
      halo.visible = !!pin && !!at && (pin.kind !== 'earth' || pinFacesViewer(at.pos, frame.centre, frame.viewer));
      if (!halo.visible) return;
      const look = HALO[pin.kind];
      local.set(at.pos.x, at.pos.y, at.pos.z);
      away.set(at.pos.x - frame.viewer.x, at.pos.y - frame.viewer.y, at.pos.z - frame.viewer.z).normalize();
      local.addScaledVector(away, look.behindM);
      opts.root.worldToLocal(local);
      halo.position.copy(local);
      // Turned in the world, so the glow faces the head however the room is set.
      halo.lookAt(frame.viewer.x, frame.viewer.y, frame.viewer.z);
      const breathe = frame.reducedMotion ? 0 : Math.sin(t * Math.PI * 2 * HALO_HZ) * HALO_BREATHE;
      halo.scale.setScalar(look.sizeM * (1 + breathe));
      haloMat.color.copy(haloColors[i]);
      haloMat.opacity = look.opacity;
    },
    dispose(): void {
      disposed = true;
      for (const m of meshes) m.removeFromParent();
      halo.removeFromParent();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      haloTex.dispose();
    },
  };
}
