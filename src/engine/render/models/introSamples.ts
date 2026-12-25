import * as THREE from 'three';
import goldMeshUrl from '../../../assets/models/sample_gold.mlp?url&no-inline';
import goldPictureUrl from '../../../assets/models/sample_gold.webp?url&no-inline';
import ironMeshUrl from '../../../assets/models/sample_iron.mlp?url&no-inline';
import ironPictureUrl from '../../../assets/models/sample_iron.webp?url&no-inline';
import quartzMeshUrl from '../../../assets/models/sample_quartz.mlp?url&no-inline';
import quartzPictureUrl from '../../../assets/models/sample_quartz.webp?url&no-inline';
import molarMeshUrl from '../../../assets/models/teeth/molar.mlp?url&no-inline';
import { buildCutDiamondGeometry } from './cutDiamond';
import { fetchModelBytes, fetchModelTexture } from './modelFetch';
import { decodeMesh } from './modelFile';

/** The hardness line-up as real samples: gold, iron, a tooth, quartz and a cut diamond. */

/** Half of each sample's height, in scene units. */
export const SAMPLE_HALF = 0.82;

const VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vToEye;
  varying vec3 vColor;
  varying vec2 vUv;
  void main() {
    vColor = color;
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNormal = mat3(modelMatrix) * normal;
    vToEye = cameraPosition - wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uTint;
  uniform float uMetal;
  uniform float uClear;
  varying vec3 vNormal;
  varying vec3 vToEye;
  varying vec3 vColor;
  varying vec2 vUv;
  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vToEye);
    vec3 key = normalize(vec3(0.42, 0.85, 0.38));
    vec3 paint = texture2D(uMap, vUv).rgb * vColor * uTint;
    float facing = clamp(dot(N, V), 0.0, 1.0);
    vec3 R = reflect(-V, N);
    // What a shiny thing mirrors here: a soft bright sky above, dim floor below and a lamp at each side.
    float sky = smoothstep(-0.3, 0.9, R.y) + 0.8 * pow(max(dot(R, normalize(vec3(-0.8, 0.2, 0.55))), 0.0), 10.0)
      + 0.5 * pow(max(dot(R, normalize(vec3(0.85, -0.1, 0.4))), 0.0), 14.0);
    float lit = 0.3 + 0.7 * max(dot(N, key), 0.0) + 0.2 * max(-N.x, 0.0);
    vec3 col = paint * mix(lit, 0.22 + 0.45 * lit + 0.85 * sky, uMetal);
    col += mix(vec3(0.5), paint * 1.3, uMetal) * pow(max(dot(N, normalize(key + V)), 0.0), mix(40.0, 70.0, uMetal));
    col += vec3(0.25, 0.4, 0.55) * pow(1.0 - facing, 3.0);
    // A cut stone: every facet mirrors its own part of the room, some with a touch of colour.
    if (uClear > 0.0) {
      float flash = pow(0.5 + 0.5 * sin(dot(R, vec3(5.1, 7.3, 3.7))), 3.0);
      col += uClear * (paint * sky * 0.35 + (0.5 + 0.5 * cos(6.2831 * (R.x + vec3(0.0, 0.33, 0.67)))) * flash * 0.32);
    }
    gl_FragColor = vec4(min(col, vec3(0.92)), 1.0);
    #include <colorspace_fragment>
  }
`;

const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
white.needsUpdate = true;

function material(map: THREE.Texture, tint: number, metal: number, clear: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uTint: { value: new THREE.Color(tint) }, uMetal: { value: metal }, uClear: { value: clear } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    vertexColors: true,
  });
}

/** Centres a shape on its middle and makes it `SAMPLE_HALF * 2` tall (a wide one, a little less). */
function sized(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const size = box.getSize(new THREE.Vector3());
  const middle = box.getCenter(new THREE.Vector3());
  geometry.translate(-middle.x, -middle.y, -middle.z);
  const k = (SAMPLE_HALF * 2) / Math.max(size.y, size.x * 1.1, size.z * 1.1);
  geometry.scale(k, k, k);
  return geometry;
}

async function mesh(url: string): Promise<THREE.BufferGeometry> {
  const data = decodeMesh(new Uint8Array(await fetchModelBytes(url)), url);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs ?? new Float32Array(data.vertexCount * 2), 2));
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
  return sized(geometry);
}

/** The five samples in the line-up's order, or null when a file is missing (the simple shapes stay). */
export async function loadIntroSamples(): Promise<THREE.Mesh[] | null> {
  try {
    const [gold, iron, quartz, molar, goldMap, ironMap, quartzMap] = await Promise.all([
      mesh(goldMeshUrl),
      mesh(ironMeshUrl),
      mesh(quartzMeshUrl),
      mesh(molarMeshUrl),
      fetchModelTexture(goldPictureUrl, 'colour'),
      fetchModelTexture(ironPictureUrl, 'colour'),
      fetchModelTexture(quartzPictureUrl, 'colour'),
    ]);
    // The tooth's file carries shade in its vertex colours and no picture.
    const diamond = sized(buildCutDiamondGeometry(1));
    return [
      new THREE.Mesh(gold, material(goldMap, 0xffffff, 1, 0)),
      new THREE.Mesh(iron, material(ironMap, 0xffffff, 0.7, 0)),
      new THREE.Mesh(molar, material(white, 0xf1ebdc, 0.12, 0)),
      new THREE.Mesh(quartz, material(quartzMap, 0xffffff, 0.2, 0.55)),
      new THREE.Mesh(diamond, material(white, 0xffffff, 0.3, 1)),
    ];
  } catch (error) {
    console.warn('The line-up keeps its simple shapes:', error);
    return null;
  }
}
