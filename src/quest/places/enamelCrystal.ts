// The prologue's crystal: a cluster of six-sided enamel rods with the atoms that build it.
// The rods are cut like a gem: each wide face is a mosaic of shards whose normals lean a little apart, as the
// far facets of a clear stone look through its near ones, so tones cross a face as it turns. Their paint is
// gemPaint.ts: a sapphire matcap and a picture of the veils inside.
// Every material matches the flags of one the prologue already draws, so no shader program is added:
// the matcap ones those of the hardness samples (vertex colours and a picture), the light ones the story card's.
// The atoms are children of the crystal (they follow the hand), but their places are worked out in the
// room's frame, so the crystal's own slow turn never swings a ring down over the card.

import * as THREE from 'three';
import { patchMatcap, type CabPaint } from '../cockpit/cabMaterials';
import { OPENING_STAR } from '../stage/cabSky';
import { WHITE_MAP } from '../stage/streetProps';
import { TUNING } from '../tuning';
import { gemMatcap, gemVeils } from './gemPaint';
import {
  buildEnamelRodGeometry,
  ENAMEL_ATOMS,
  ENAMEL_RODS,
  FACE_HALF_RAD,
  ORBITS,
  orbitPoint,
  rodQuaternion,
  SLOTS_PER_RING,
  type EnamelElement,
} from '../../engine/render/models/enamelCrystal';

export {
  buildEnamelRodGeometry,
  ENAMEL_ATOMS,
  ENAMEL_RODS,
  orbitPoint,
  type EnamelElement,
  type EnamelRod,
  type EnamelRodGeometry,
} from '../../engine/render/models/enamelCrystal';

// --- Atoms ---
const ELEMENTS: readonly EnamelElement[] = ['calcium', 'phosphate', 'oxygen', 'fluoride'];
const ELEMENT_HEX: Record<EnamelElement, number> = { calcium: 0xfde68a, phosphate: 0xfb923c, oxygen: 0xf87171, fluoride: 0x2dd4bf };

/** The cluster is modelled for this `prologueCrystalRadiusM` and scaled from it. */
const MODEL_RADIUS_M = 0.075;
const ATOM_RADIUS_M = 0.0085;
const STREAM_SEC = 3;
const STREAM_STAGGER_SEC = 1;
const FLUORIDE_EVERY_SEC = 0.5;
const FLUORIDE_FLIGHT_SEC = 0.6;
/** How long atoms take to move to their new places when the part changes. */
const SETTLE_SEC = 0.8;

/**
 * Where each fluoride atom locks on: `on` the outward face of each outer rod, near its shoulder, and `off` from there
 * to the atom's middle. The rods grow in the opening and the atoms do not, so only `on` is scaled with them.
 */
function fluorideSeats(): { on: THREE.Vector3; off: THREE.Vector3 }[] {
  return ENAMEL_RODS.slice(1).map((rod) => {
    const q = rodQuaternion(rod);
    const inv = q.clone().invert();
    const outward = new THREE.Vector3(Math.cos(rod.heading), 0, Math.sin(rod.heading)).applyQuaternion(inv);
    // The wide face that looks most nearly away from the middle.
    const step = Math.PI / 3;
    const a = Math.round(Math.atan2(outward.z, outward.x) / step) * step;
    const r = rod.radius * Math.cos(FACE_HALF_RAD);
    const on = new THREE.Vector3(Math.cos(a) * r, rod.height * 0.62, Math.sin(a) * r)
      .applyQuaternion(q)
      .add(new THREE.Vector3(rod.x, rod.baseY, rod.z));
    const off = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).applyQuaternion(q).multiplyScalar(ATOM_RADIUS_M * 0.5);
    return { on, off };
  });
}

/** How far from the player's head the atoms leave the star, and how wide of its middle: inside its disc, which is 5 degrees to its edge. */
const STREAM_FROM_M = 1.9;
const STREAM_WIDE_M = 0.13;
/**
 * Where atom `i` comes in from: the disc of the sky's star, seen from the player's head, which is `head` away
 * from the crystal. Always above and beyond the crystal, never past the player's face.
 */
export function streamStart(i: number, head: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const a = i * 2.39996;
  const r = STREAM_WIDE_M * Math.sqrt((i + 0.5) / ENAMEL_ATOMS.length);
  const { x, y, z } = OPENING_STAR;
  return out
    .set(x * STREAM_FROM_M + Math.cos(a) * r, y * STREAM_FROM_M - z * Math.sin(a) * r, z * STREAM_FROM_M + y * Math.sin(a) * r)
    .add(head);
}

// --- Light (glow and halos) ---

/** A soft round spot, white, its strength in alpha: `tints` side by side make one atlas. */
export function spotTexture(tints: readonly number[], px: number, core: number): THREE.DataTexture {
  const w = px * tints.length;
  const data = new Uint8Array(w * px * 4);
  const rgb = new THREE.Color();
  tints.forEach((hex, t) => {
    rgb.setHex(hex, THREE.LinearSRGBColorSpace);
    for (let j = 0; j < px; j++) {
      for (let i = 0; i < px; i++) {
        const r = Math.hypot(((i + 0.5) / px) * 2 - 1, ((j + 0.5) / px) * 2 - 1);
        const fall = Math.max(0, 1 - r);
        const alpha = Math.min(1, fall * fall * (1 + core * Math.max(0, 1 - r * 2.5)));
        const k = (j * w + t * px + i) * 4;
        data[k] = Math.round(rgb.r * 255);
        data[k + 1] = Math.round(rgb.g * 255);
        data[k + 2] = Math.round(rgb.b * 255);
        data[k + 3] = Math.round(alpha * 255);
      }
    }
  });
  const tex = new THREE.DataTexture(data, w, px);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** The story card's flags, so the program is shared. */
export function lightMaterial(map: THREE.Texture): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    fog: false,
    toneMapped: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

/** Glow colour, strength and size in each of the four parts. */
const GLOW: ReadonlyArray<{ color: THREE.Color; strength: number; size: number; lift: number }> = [
  { color: new THREE.Color(0x3b82f6), strength: 0.6, size: 1, lift: 0 },
  { color: new THREE.Color(0x3b82f6), strength: 0.4, size: 0.8, lift: 0 },
  { color: new THREE.Color(0x14b8a6), strength: 0.75, size: 1.05, lift: 0.15 },
  { color: new THREE.Color(0x60a5fa), strength: 1, size: 1.3, lift: 1 },
];
const GLOW_SIZE_M = 0.42;
const GLOW_BEHIND_M = 0.075;
const HALO_HALF_M = 0.022;
/** The faint line each ring of atoms runs on: its colour, width and pieces. */
const TRACK_HEX = 0x466594;
const TRACK_HALF_M = 0.0045;
const TRACK_STEPS = 48;

export interface EnamelCrystal {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>;
  setBeat(i: number): void;
  /** Where the player's head is, seen from the crystal at rest: the atoms leave the star as that head sees it. */
  setHead(head: THREE.Vector3): void;
  /** The opening: how much light falls on the crystal (0 to 1), and the mesh's own scale, which its atoms' flight must not follow. */
  setOpening(light: number, scale: number): void;
  /**
   * Call after the mesh has been posed for the frame. `toViewer` points from the crystal to the player's
   * head, in the mesh's parent frame.
   */
  update(clockSec: number, dt: number, reducedMotion: boolean, held?: boolean, toViewer?: THREE.Vector3): void;
  /** Where atom `i` is now, in the mesh's own frame. */
  atomPosition(i: number, out: THREE.Vector3): THREE.Vector3;
  dispose(): void;
}

const NO_TINT: THREE.IUniform<number> = { value: 0 };

/** The rods' paint, for the crystal and the enamel sample. Its two pictures are kept; dispose only the material. */
export function gemMaterial(paint: CabPaint): THREE.MeshMatcapMaterial {
  const m = new THREE.MeshMatcapMaterial({ matcap: gemMatcap(), color: 0xffffff, vertexColors: true, map: gemVeils() });
  m.name = 'prologue-paint-gem';
  // A gem keeps its own blue: the cab's paint leans toward the city's colour, this does not.
  patchMatcap(m, paint.tint, NO_TINT);
  return m;
}

export function buildEnamelCrystal(paint: CabPaint): EnamelCrystal {
  const gloss = (): THREE.MeshMatcapMaterial => {
    const m = new THREE.MeshMatcapMaterial({ matcap: paint.matcaps.gloss, color: 0xffffff, vertexColors: true, map: WHITE_MAP });
    m.name = 'prologue-paint-gloss';
    patchMatcap(m, paint.tint, paint.tintMix);
    return m;
  };

  const rods = buildEnamelRodGeometry();
  const rodScale = TUNING.prologueCrystalRadiusM.value / MODEL_RADIUS_M;
  rods.geometry.scale(rodScale, rodScale, rodScale);
  const mesh = new THREE.Mesh(rods.geometry, gemMaterial(paint));
  mesh.name = 'quest-prologue-crystal';

  // All 24 atoms in one geometry (one draw call); their vertices are moved, never their material.
  const count = ENAMEL_ATOMS.length;
  const ball = new THREE.SphereGeometry(ATOM_RADIUS_M, 14, 10);
  const ballPos = Float32Array.from(ball.getAttribute('position').array);
  const ballNor = ball.getAttribute('normal').array;
  const ballIdx = ball.getIndex()!.array;
  const verts = ballPos.length / 3;
  const atomPos = new THREE.BufferAttribute(new Float32Array(ballPos.length * count), 3);
  atomPos.setUsage(THREE.DynamicDrawUsage);
  const atomNor = new Float32Array(ballPos.length * count);
  const atomCol = new Float32Array(ballPos.length * count);
  const atomIdx: number[] = [];
  const tmpColor = new THREE.Color();
  ENAMEL_ATOMS.forEach((atom, a) => {
    atomNor.set(ballNor, a * ballPos.length);
    tmpColor.setHex(ELEMENT_HEX[atom.element]);
    for (let v = 0; v < verts; v++) tmpColor.toArray(atomCol, (a * verts + v) * 3);
    for (let k = 0; k < ballIdx.length; k++) atomIdx.push(ballIdx[k] + a * verts);
  });
  ball.dispose();
  const atomGeo = new THREE.BufferGeometry();
  atomGeo.setAttribute('position', atomPos);
  atomGeo.setAttribute('normal', new THREE.BufferAttribute(atomNor, 3));
  atomGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(verts * count * 2), 2));
  atomGeo.setAttribute('color', new THREE.BufferAttribute(atomCol, 3));
  atomGeo.setIndex(atomIdx);
  const atomMesh = new THREE.Mesh(atomGeo, gloss());
  atomMesh.name = 'quest-prologue-atoms';
  atomMesh.frustumCulled = false;

  // A halo for each atom (what makes it a point of light while still far off), then the rings' tracks,
  // drawn together from one strip of spots: one tile an element and one for the tracks.
  const tiles = ELEMENTS.length + 1;
  const trackBase = count * 4;
  const trackVerts = ORBITS.length * (TRACK_STEPS + 1) * 2;
  const haloPos = new THREE.BufferAttribute(new Float32Array((trackBase + trackVerts) * 3), 3);
  haloPos.setUsage(THREE.DynamicDrawUsage);
  const haloUv = new Float32Array((trackBase + trackVerts) * 2);
  const haloIdx: number[] = [];
  ENAMEL_ATOMS.forEach((atom, a) => {
    const tile = ELEMENTS.indexOf(atom.element);
    const u0 = tile / tiles;
    const u1 = (tile + 1) / tiles;
    haloUv.set([u0, 0, u1, 0, u1, 1, u0, 1], a * 8);
    const v = a * 4;
    haloIdx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  });
  // A track samples the line down the middle of its spot, so it is bright along its centre and soft at its sides.
  const trackU = (ELEMENTS.length + 0.5) / tiles;
  for (let ring = 0; ring < ORBITS.length; ring++) {
    for (let i = 0; i <= TRACK_STEPS; i++) {
      const v = trackBase + (ring * (TRACK_STEPS + 1) + i) * 2;
      haloUv.set([trackU, 0.2, trackU, 0.8], v * 2);
      if (i < TRACK_STEPS) haloIdx.push(v, v + 1, v + 3, v, v + 3, v + 2);
    }
  }
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute('position', haloPos);
  haloGeo.setAttribute('uv', new THREE.BufferAttribute(haloUv, 2));
  haloGeo.setIndex(haloIdx);
  const haloTex = spotTexture([...ELEMENTS.map((e) => ELEMENT_HEX[e]), TRACK_HEX], 32, 1.5);
  const haloMesh = new THREE.Mesh(haloGeo, lightMaterial(haloTex));
  haloMesh.name = 'quest-prologue-halos';
  haloMesh.frustumCulled = false;
  haloMesh.renderOrder = 6;

  const glowTex = spotTexture([0xffffff], 64, 0.5);
  const glowGeo = new THREE.PlaneGeometry(GLOW_SIZE_M, GLOW_SIZE_M);
  const glow = new THREE.Mesh(glowGeo, lightMaterial(glowTex));
  glow.name = 'quest-prologue-glow';
  glow.renderOrder = 5;

  mesh.add(glow, atomMesh, haloMesh);

  const seats = fluorideSeats();
  for (const s of seats) s.on.multiplyScalar(rodScale);
  const starts = ENAMEL_ATOMS.map((_, i) => streamStart(i, new THREE.Vector3(0, -0.08, TUNING.prologueCrystalDistM.default), new THREE.Vector3()));
  /** Each atom's own size: nothing is seen of it until it leaves the star. */
  const grown = new Float32Array(count);
  const current = ENAMEL_ATOMS.map(() => new THREE.Vector3());
  const from = ENAMEL_ATOMS.map(() => new THREE.Vector3());
  /** The rings' frame inside the crystal's: undoes its turn while idle, kept as it was while held. */
  const frame = new THREE.Quaternion();
  /** How far a hand has turned the rings from upright; eased away once it lets go. */
  const ringTurn = new THREE.Quaternion();
  const upright = new THREE.Quaternion();
  const unturn = new THREE.Quaternion();
  const target = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3();
  const facing = new THREE.Quaternion();
  const ahead = new THREE.Vector3(0, 0, 1);
  const look3 = new THREE.Vector3();

  const seat = new THREE.Vector3();

  /** The rods' size in the opening. The atoms keep theirs, so a seat on the rods has to follow it. */
  let opened = 1;
  let beat = 0;
  let beatSec = 0;
  let settle = 1;
  let phase = 0;
  let spin = 1;
  /** The atoms' size: 0 while the hardness samples are out. */
  let shown = 1;
  /** How wide the rings' tracks are drawn, 0 to 1. */
  let tracks = 0;
  /** The star's light on the crystal, 0 to 1. */
  let light = 1;
  let glowStrength = GLOW[0].strength;
  let glowScale = GLOW[0].size;
  const glowColor = glow.material.color.copy(GLOW[0].color);

  const ease = (t: number) => {
    const u = Math.max(0, Math.min(1, t));
    return u * u * (3 - 2 * u);
  };

  function update(clockSec: number, dt: number, reducedMotion: boolean, held = false, toViewer?: THREE.Vector3): void {
    const step = Math.max(0, Math.min(0.05, dt));
    beatSec += step;
    const blend = reducedMotion ? 1 : Math.min(1, step * 4);
    settle = reducedMotion ? 1 : Math.min(1, settle + step / SETTLE_SEC);
    spin = held ? Math.max(0, spin - step * 2) : Math.min(1, spin + step * 2);
    if (!reducedMotion) phase += step * spin;
    const want = beat === 1 ? 0 : 1;
    shown = reducedMotion ? want : want > shown ? Math.min(1, shown + step * 2) : Math.max(0, shown - step * 2);

    unturn.copy(mesh.quaternion).invert();
    if (held) ringTurn.copy(mesh.quaternion).multiply(frame);
    else {
      if (reducedMotion) ringTurn.identity();
      else ringTurn.slerp(upright, Math.min(1, step * 6));
      frame.copy(unturn).multiply(ringTurn);
    }

    // The light quads face the player's head, however the crystal is turned or wherever it is held.
    look3.copy(toViewer ?? ahead);
    if (look3.lengthSq() < 1e-8) look3.copy(ahead);
    facing.setFromUnitVectors(ahead, look3.normalize());
    glow.quaternion.copy(unturn).multiply(facing);
    right.set(1, 0, 0).applyQuaternion(glow.quaternion);
    up.set(0, 1, 0).applyQuaternion(glow.quaternion);
    const pos = atomPos.array as Float32Array;
    const halo = haloPos.array as Float32Array;
    let fluoride = 0;
    for (let a = 0; a < count; a++) {
      const atom = ENAMEL_ATOMS[a];
      orbitPoint(atom.ring, (atom.slot / SLOTS_PER_RING) * Math.PI * 2 + atom.ring * 0.33 + phase * ORBITS[atom.ring].speed, target);
      let far = 0;
      let seen = 1;
      if (beat === 0 && !reducedMotion) {
        const delay = ((a * 7) % count) * (STREAM_STAGGER_SEC / count);
        const e = ease((beatSec - delay) / STREAM_SEC);
        far = 1 - e;
        // The star's glare hides an atom until it is on its way out.
        seen = ease((e - 0.02) / 0.2);
        if (far > 0) {
          // A spiral that opens as the atom leaves the star and tightens as it arrives.
          const angle = far * Math.PI * 4 + a;
          const wide = 0.22 * far * Math.min(1, e * 3);
          target.lerp(starts[a], far);
          target.x += Math.cos(angle) * wide;
          target.y += Math.sin(angle) * wide;
        }
      }
      grown[a] = reducedMotion ? 1 : Math.min(seen, grown[a] + step * 4);
      target.applyQuaternion(frame);

      let locked = 0;
      if (atom.element === 'fluoride') {
        // Each takes the face of its own outer rod.
        const k = fluoride++;
        if (beat === 2) {
          locked = reducedMotion ? 1 : ease((beatSec - SETTLE_SEC * 0.5 - k * FLUORIDE_EVERY_SEC) / FLUORIDE_FLIGHT_SEC);
          target.lerp(seat.copy(seats[k].on).multiplyScalar(opened).add(seats[k].off), locked);
        }
      }
      const at = current[a];
      if (settle < 1) at.lerpVectors(from[a], target, ease(settle));
      else at.copy(target);

      const size = shown * grown[a] * (1 + locked * 0.2);
      const base = a * ballPos.length;
      for (let v = 0; v < ballPos.length; v += 3) {
        pos[base + v] = at.x + ballPos[v] * size;
        pos[base + v + 1] = at.y + ballPos[v + 1] * size;
        pos[base + v + 2] = at.z + ballPos[v + 2] * size;
      }
      const half = shown * grown[a] * (HALO_HALF_M + 0.022 * far);
      for (let c = 0; c < 4; c++) {
        const sx = c === 1 || c === 2 ? half : -half;
        const sy = c >= 2 ? half : -half;
        const i = a * 12 + c * 3;
        halo[i] = at.x + right.x * sx + up.x * sy;
        halo[i + 1] = at.y + right.y * sx + up.y * sy;
        halo[i + 2] = at.z + right.z * sx + up.z * sy;
      }
    }
    // The tracks widen out of nothing as the first atoms arrive, and never jump when the part changes.
    const trackWant = beat === 1 ? 0 : beat === 0 && !reducedMotion ? ease((beatSec - STREAM_SEC * 0.6) / (STREAM_SEC * 0.6)) : 1;
    tracks = reducedMotion ? trackWant : tracks + Math.max(-step * 2, Math.min(step * 1.5, trackWant - tracks));
    for (let ring = 0; ring < ORBITS.length; ring++) {
      for (let i = 0; i <= TRACK_STEPS; i++) {
        orbitPoint(ring, (i / TRACK_STEPS) * Math.PI * 2, target);
        // Widened away from the ring's centre in the player's view.
        offset.set(target.x, target.y, 0).normalize().multiplyScalar(TRACK_HALF_M * tracks);
        const v = (trackBase + (ring * (TRACK_STEPS + 1) + i) * 2) * 3;
        right.copy(target).sub(offset).applyQuaternion(frame).toArray(halo, v);
        right.copy(target).add(offset).applyQuaternion(frame).toArray(halo, v + 3);
      }
    }
    atomPos.needsUpdate = true;
    haloPos.needsUpdate = true;
    atomMesh.visible = shown > 0;
    haloMesh.visible = shown > 0;

    const look = GLOW[beat];
    glowColor.lerp(look.color, blend);
    glowStrength += (look.strength - glowStrength) * blend;
    glowScale += (look.size - glowScale) * blend;
    const breathe = reducedMotion ? 0 : Math.sin(clockSec * 1.3) * 0.04;
    glow.material.opacity = glowStrength * light;
    glow.scale.setScalar(glowScale * (1 + breathe));
    glow.position.set(0, 0.012, -GLOW_BEHIND_M).applyQuaternion(glow.quaternion);
  }

  return {
    mesh,
    setBeat(i: number): void {
      beat = Math.max(0, Math.min(GLOW.length - 1, Math.round(i)));
      beatSec = 0;
      for (let a = 0; a < count; a++) from[a].copy(current[a]);
      // The first part has its own way in.
      settle = beat === 0 ? 1 : 0;
      rods.setTipLift(GLOW[beat].lift);
    },
    setHead(head: THREE.Vector3): void {
      starts.forEach((s, i) => streamStart(i, head, s));
    },
    setOpening(l: number, scale: number): void {
      light = l;
      mesh.material.color.setScalar(0.15 + 0.85 * l);
      opened = scale;
      atomMesh.scale.setScalar(1 / scale);
      haloMesh.scale.setScalar(1 / scale);
    },
    update,
    atomPosition(i: number, out: THREE.Vector3): THREE.Vector3 {
      return out.copy(current[i]);
    },
    dispose(): void {
      mesh.clear();
      for (const g of [rods.geometry, atomGeo, haloGeo, glowGeo]) g.dispose();
      for (const m of [mesh.material, atomMesh.material, haloMesh.material, glow.material]) m.dispose();
      haloTex.dispose();
      glowTex.dispose();
    },
  };
}
