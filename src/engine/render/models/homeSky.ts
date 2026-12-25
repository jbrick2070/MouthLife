import * as THREE from 'three';

/**
 * Home's stars and city pins. The same sky as the Apple app: each star's height and turn come from its own two
 * hashes, so they fill it instead of standing on one line or in a grid, in the app's three sizes.
 */

export const STAR_COUNT = 340;
/** Faint, middling and bright, as a share of the material's size (the app's `AppFeel.starSize`). */
export const STAR_SIZES = [0.85, 1.25, 2.1] as const;

const fract = (v: number): number => v - Math.floor(v);

export function buildStarGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array(STAR_COUNT * 3);
  const colors = new Float32Array(STAR_COUNT * 3);
  const sizes = new Float32Array(STAR_COUNT);
  for (let i = 0; i < STAR_COUNT; i++) {
    const u = 1 - 2 * fract(Math.sin(i * 127.1 + 311.7) * 43758.5453);
    const theta = 2 * Math.PI * fract(Math.sin(i * 269.5 + 183.3) * 43758.5453);
    const r = 95 + (i % 7) * 14;
    const s = Math.sqrt(Math.max(0, 1 - u * u));
    positions.set([Math.cos(theta) * s * r, u * r * 0.75 + 10, Math.sin(theta) * s * r], i * 3);
    const tint = i % 3;
    colors.set([tint === 0 ? 0.85 : tint === 1 ? 1.0 : 0.75, tint === 0 ? 0.94 : tint === 1 ? 0.92 : 0.88, 1.0], i * 3);
    sizes[i] = STAR_SIZES[i % 29 === 0 ? 2 : i % 5 === 1 ? 1 : 0];
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  return geometry;
}

/** Points are squares by themselves: these fade to a soft round star, each at its own size. */
export function roundStars(material: THREE.PointsMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'attribute float aSize;\nvoid main() {')
      .replace('gl_PointSize = size;', 'gl_PointSize = size * aSize;');
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\n  diffuseColor.a *= smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));'
    );
  };
  material.customProgramCacheKey = () => 'round-stars';
}

const PIN_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vToEye;
  varying vec3 vTint;
  varying vec2 vDisc;
  void main() {
    vTint = vec3(1.0);
    #ifdef USE_INSTANCING_COLOR
      vTint = instanceColor;
    #endif
    vDisc = position.xz;
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vNormal = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
    vToEye = cameraPosition - wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

/** A drop of coloured light: its own colour, brighter at the rim, one small tinted glint. */
const DROP_FRAG = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vToEye;
  varying vec3 vTint;
  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vToEye);
    float facing = clamp(dot(N, V), 0.0, 1.0);
    float glint = pow(max(dot(N, normalize(V + vec3(0.35, 0.7, 0.3))), 0.0), 30.0);
    vec3 col = vTint * (0.62 + 0.42 * facing) + vTint * pow(1.0 - facing, 2.0) * 0.6 + vec3(0.4) * glint;
    gl_FragColor = vec4(min(col, vec3(0.92)), 1.0);
    #include <colorspace_fragment>
  }
`;

const POOL_FRAG = /* glsl */ `
  varying vec3 vTint;
  varying vec2 vDisc;
  void main() {
    float fall = max(0.0, 1.0 - length(vDisc) / 1.5);
    gl_FragColor = vec4(vTint, fall * fall * 0.75);
    #include <colorspace_fragment>
  }
`;

/** A teardrop standing on its point: up is its +y, the point at -0.6, the round head above. */
export function buildDropGeometry(): THREE.BufferGeometry {
  const profile = [
    [0, -0.62], [0.13, -0.38], [0.31, -0.08], [0.45, 0.2], [0.49, 0.42], [0.43, 0.66], [0.27, 0.83], [0, 0.9],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const geometry = new THREE.LatheGeometry(profile, 18);
  geometry.computeVertexNormals();
  return geometry;
}

export function createDropMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({ vertexShader: PIN_VERT, fragmentShader: DROP_FRAG });
}

/** The pool of light a drop stands in, flat on the ground under it. */
export function buildPoolGeometry(): THREE.BufferGeometry {
  return new THREE.CircleGeometry(1.5, 24).rotateX(-Math.PI / 2).translate(0, -0.14, 0);
}

export function createPoolMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: PIN_VERT,
    fragmentShader: POOL_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
