// Station Aurora's slime domes as domes, for the flat game: a wobbling glass-green half sphere over each of the
// cartridge's `epsDomes`, with light on its edge and faint ribs. The look follows the VR edition's shells
// (copied, not imported: `tests/questIsolation.test.ts` keeps the two apart).
//
// The rule is the game's, not this file's: a cell of the plaque grid wears armour (`CellFlag.EPS_ARMOR`, the
// texture's blue channel) until a Floss cast or a Surge cracks it, and the shell is open wherever that
// channel is under half, with a bright lip round the cut. So the domes open exactly as they are cracked.
//
// All domes are one mesh and one draw call, front faces only: one see-through layer. It is one mesh rather
// than instances so that each rim can sit on the tooth's cusps.

import * as THREE from 'three';
import { sampleTerrainHeight } from '../physics/CollisionSystem';
import type { QualityTier, WorldCartridge } from '../types';
import { NO_SUN_SHADOW } from './SunShadowPass';

export const SLIME_DOME = {
  /** Height for radius: a low greenhouse, as in VR. */
  height: 0.8,
  /** Parts round and up, as in VR. */
  around: 40,
  up: 14,
  /** The rim sits this far under the tooth's surface, so no gap shows. */
  sink: 0.02,
  /** How far the shell breathes, as a part of its radius; none at the rim, and held under Reduce Motion. */
  wobble: 0.035,
  /** The armour is read this far in from the shell's own point, so cells just past the radius do not fray the rim. */
  read: 0.93,
} as const;

const VERT = /* glsl */ `
  attribute vec3 aLocal;
  attribute vec4 aDome;
  uniform float uMotionTime;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying vec3 vLocal;
  varying vec2 vArmourXZ;
  void main() {
    // At the top both are zero, where the angle has no meaning and a phone tore the shell open: the nudge gives it one.
    float around = atan(aLocal.z, aLocal.x + 0.000001);
    float breathe = sin(uMotionTime * 2.1 + around * 3.0 + aDome.w) * sin(uMotionTime * 1.4 + aLocal.y * 5.0 + aDome.w * 2.0);
    vec3 p = position + aLocal * aDome.z * ${SLIME_DOME.wobble.toFixed(4)} * breathe * smoothstep(0.0, 0.35, aLocal.y);
    vWorldPos = (modelMatrix * vec4(p, 1.0)).xyz;
    vNormalW = normalize(vec3(aLocal.x, aLocal.y / ${SLIME_DOME.height.toFixed(4)}, aLocal.z));
    vLocal = aLocal;
    vArmourXZ = aDome.xy + aLocal.xz * aDome.z * ${SLIME_DOME.read.toFixed(4)};
    gl_Position = projectionMatrix * viewMatrix * vec4(vWorldPos, 1.0);
  }
`;

// Colours are screen colours, written as they are (as the stage's enamel does). The brightest is under the
// near-white mark (luma 235), and the shell never covers more than 85 % of what is behind it.
const FRAG = /* glsl */ `
  uniform sampler2D uSurfaceTex;
  uniform vec2 uWorldSize;
  uniform float uMotionTime;
  varying vec3 vWorldPos;
  varying vec3 vNormalW;
  varying vec3 vLocal;
  varying vec2 vArmourXZ;
  void main() {
    float armour = texture2D(uSurfaceTex, clamp(vArmourXZ / uWorldSize, vec2(0.001), vec2(0.999))).b;
    if (armour < 0.5) discard;
    vec3 N = normalize(vNormalW);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float facing = clamp(dot(N, V), 0.0, 1.0);
    float fres = pow(1.0 - facing, 2.2);
    // A clear line of light round the outline, so the shape reads at once against green plaque.
    float outline = 1.0 - smoothstep(0.14, 0.36, facing);
    float around = atan(vLocal.z, vLocal.x) / 6.2831853;
    float lon = fract(around * 12.0);
    float lat = fract(vLocal.y * 2.6 + 0.5);
    float rib = max(1.0 - smoothstep(0.012, 0.045, min(lon, 1.0 - lon)), 1.0 - smoothstep(0.012, 0.045, min(lat, 1.0 - lat)));
    float foot = 1.0 - smoothstep(0.07, 0.17, vLocal.y);
    float lip = 1.0 - smoothstep(0.55, 0.85, armour);
    float band = 0.5 + 0.5 * sin(vLocal.y * 9.0 + around * 18.85 + uMotionTime * 0.6);
    float glint = smoothstep(0.955, 0.995, dot(N, normalize(V + vec3(-0.45, 0.8, 0.2))));
    vec3 glass = mix(vec3(0.04, 0.48, 0.31), vec3(0.14, 0.70, 0.47), band);
    vec3 light = vec3(0.45, 0.86, 0.63);
    float edge = clamp(fres * 1.2 + outline + foot + lip + rib * 0.55 + glint, 0.0, 1.0);
    vec3 col = mix(glass, light, edge);
    float a = 0.2 + 0.55 * fres + 0.55 * outline + 0.26 * rib + 0.66 * foot + 0.66 * lip + 0.55 * glint;
    gl_FragColor = vec4(col, min(a, 0.85));
  }
`;

/** One mesh of all the cartridge's domes, or null for a city without any. */
function domeGeometry(cartridge: WorldCartridge): THREE.BufferGeometry | null {
  const domes = cartridge.epsDomes ?? [];
  if (!domes.length) return null;
  const unit = new THREE.SphereGeometry(1, SLIME_DOME.around, SLIME_DOME.up, 0, Math.PI * 2, 0, Math.PI / 2);
  const src = unit.getAttribute('position');
  const count = src.count;
  const position = new Float32Array(domes.length * count * 3);
  const local = new Float32Array(domes.length * count * 3);
  const own = new Float32Array(domes.length * count * 4);
  const index: number[] = [];
  domes.forEach((dome, d) => {
    const middle = sampleTerrainHeight(cartridge, dome.cx, dome.cz);
    for (let i = 0; i < count; i++) {
      const x = src.getX(i);
      const y = Math.max(0, src.getY(i));
      const z = src.getZ(i);
      const wx = dome.cx + x * dome.radius;
      const wz = dome.cz + z * dome.radius;
      // The rim follows the cusps; higher up the shell eases back to a true dome over its middle.
      const ground = THREE.MathUtils.lerp(sampleTerrainHeight(cartridge, wx, wz), middle, y);
      const v = d * count + i;
      position.set([wx, ground - SLIME_DOME.sink + y * dome.radius * SLIME_DOME.height, wz], v * 3);
      local.set([x, y, z], v * 3);
      own.set([dome.cx, dome.cz, dome.radius, d * 1.7], v * 4);
    }
    const tris = unit.index!;
    for (let i = 0; i < tris.count; i++) index.push(d * count + tris.getX(i));
  });
  unit.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('aLocal', new THREE.BufferAttribute(local, 3));
  geometry.setAttribute('aDome', new THREE.BufferAttribute(own, 4));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** How strongly the floor keeps its own armour pattern under a drawn dome: enough to mark the footprint. */
export const FLOOR_UNDER_DOME = 0.3;

/** Low keeps the floor pattern alone; above it the domes stand, and the floor under them calms down. */
export function showSlimeDomes(domes: THREE.Object3D | null, enamel: Record<string, THREE.IUniform>, tier: QualityTier): void {
  const shown = !!domes && tier !== 'low';
  if (domes) domes.visible = shown;
  enamel.uEpsFloor.value = shown ? FLOOR_UNDER_DOME : 1;
}

/**
 * The city's domes, reading the enamel's own plaque grid: the same uniform objects, so every upload of the
 * grid reaches them, and its motion clock, which stands still under Reduce Motion.
 */
export function createSlimeDomes(
  cartridge: WorldCartridge,
  enamel: Record<string, THREE.IUniform>,
): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null {
  const geometry = domeGeometry(cartridge);
  if (!geometry) return null;
  const material = new THREE.ShaderMaterial({
    uniforms: { uSurfaceTex: enamel.uSurfaceTex, uWorldSize: enamel.uWorldSize, uMotionTime: enamel.uMotionTime },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'slime-domes';
  // Glass over everything inside it.
  mesh.renderOrder = 4;
  mesh.userData[NO_SUN_SHADOW] = true;
  return mesh;
}
