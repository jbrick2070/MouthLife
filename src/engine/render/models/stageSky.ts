/**
 * The painted evening behind a city stage: clouds, a glowing horizon and water
 * running on below it, in place of the drawing's flat bands. One picture strip a city (baked by
 * scripts/web-models/sky), on one flat piece that stands where the drawing does. It slides a little slower than
 * the city while you drive, which gives the street depth, and each district's part of it brightens as that
 * district's teeth get clean. On low the three journeys use a quarter of the pixels behind the drawn
 * buildings. The original cities keep their drawn skies. Twin: the Apple app's sky.
 */
import * as THREE from 'three';
import { skylineLightLevel, skylinePoint, SKYLINE_ART_WIDTH } from '../../../config/citySkylineGeometry';
import type { WorldCartridge } from '../../types';
import type { SkylineProgressSource } from '../CitySkylineBackdrop';
import geyserReefUrl from '../../../assets/models/sky/geyser_reef.webp?url&no-inline';
import lanternCanalsUrl from '../../../assets/models/sky/lantern_canals.webp?url&no-inline';
import prismVaultUrl from '../../../assets/models/sky/prism_vault.webp?url&no-inline';
import accraUrl from '../../../assets/models/sky/accra.webp?url&no-inline';
import newOrleansUrl from '../../../assets/models/sky/new_orleans.webp?url&no-inline';
import auroraUrl from '../../../assets/models/sky/orbit_aurora.webp?url&no-inline';
import tokyoUrl from '../../../assets/models/sky/tokyo.webp?url&no-inline';
import torontoUrl from '../../../assets/models/sky/toronto.webp?url&no-inline';
import type { SkylineDrawingBox } from './citySkylineModels';
import { fetchModelTexture } from './modelFetch';

const STRIPS: Readonly<Record<string, string>> = {
  toronto: torontoUrl,
  new_orleans: newOrleansUrl,
  tokyo: tokyoUrl,
  accra: accraUrl,
  orbit_aurora: auroraUrl,
  geyser_reef: geyserReefUrl,
  lantern_canals: lanternCanalsUrl,
  prism_vault: prismVaultUrl,
};

/**
 * The drawn sun, moon and water that the painted sky stands in for (drawing units, see the .txt files). The
 * strip has its own, and the flat ones would lie on top of its clouds.
 */
export const DRAWN_UNDER_SKY: Readonly<Record<string, readonly SkylineDrawingBox[]>> = {
  geyser_reef: [[17, 2.9, 20.8, 6.6]],
  lantern_canals: [[39.1, 4.4, 42.1, 7.3]],
  toronto: [[48.5, 0.15, 57.5, 4.7], [45.4, 0, 70, 0.56]],
  new_orleans: [[17, 4.4, 20, 6.8], [48.7, 0, 70, 0.55]],
  tokyo: [[11.6, 5.2, 13.4, 7]],
  accra: [[0.2, 0.25, 7.8, 4.1], [-7.1, 0, 14.1, 0.5]],
};

/**
 * What stood in the drawn water and comes down to the painted one, whose line is the drawing's foot: Toronto's island
 * with its trees, lighthouse and lamp, which hung in the sky. Drawing units.
 */
export const LOWERED_UNDER_SKY: Readonly<Record<string, { readonly box: SkylineDrawingBox; readonly by: number }>> = {
  toronto: { box: [60.7, 0.49, 69.9, 2.5], by: 0.5 },
};

/**
 * The haze the far row of buildings stands in, matched to the painted strip behind it: the strip's colour just
 * over its horizon at half light (a district not yet clean). The cartridge's own horizon colour belongs to the
 * drawing and left the row a blue or black seam against the painting.
 */
export const STRIP_HAZE: Readonly<Record<string, number>> = {
  toronto: 0x937474,
  new_orleans: 0x7f4c5d,
  tokyo: 0x863c7b,
};

const COMPACT_STRIP = { width: 1024, height: 256 };

export function loadStageSky(hostId: string, compact = false): Promise<THREE.Texture | null> {
  const url = STRIPS[hostId];
  return url ? fetchModelTexture(url, 'colour', compact ? COMPACT_STRIP : undefined) : Promise.resolve(null);
}

/**
 * Where the picture lies, in the drawing's units: the horizon is the drawing's foot, the strip's sky reaches
 * `top` above it and its water `deep` below. `wide` units hold the strip once across; it mirrors beyond.
 */
export const STAGE_SKY = {
  wide: 66,
  top: 8.5,
  deep: 14,
  /** How much of the camera's sideways travel the picture follows: 0 none, 1 all of it (which would pin it). */
  follow: 0.6,
  /** How far past the stage it reaches, left and right, and up and down. */
  beside: 48,
  above: 16,
  /** How bright the picture is for a district's light level (0.14 untouched, 0.6 clean, 1 sealed). */
  dim: 0.42,
  /** How far each side of a district's edge its light blends into the next. */
  blend: 3,
} as const;

/** The strip's brightness for a district's light level. */
export function stageSkyGain(level: number): number {
  return STAGE_SKY.dim + (1 - STAGE_SKY.dim) * level;
}

const f = (v: number): string => v.toFixed(3);

/**
 * The backdrops are drawn after everything solid, at the farthest depth: only the part that still shows is worked out.
 * Drawn first, a whole screen of sky lay under the city and cost a phone up to a sixth of its frames.
 */
export const AT_THE_BACK = 'gl_Position.z = gl_Position.w * 0.99999;';
export const BACKDROP_ORDER = { sky: 40, earth: 41 } as const;

/** The districts from west to east, the order the shaders blend them in, and where one gives way to the next. */
export function districtsAcross(districts: WorldCartridge['districts']): { order: number[]; edges: THREE.Vector3 } {
  const order = districts.map((_d, i) => i).sort((a, b) => districts[a].bounds.minX - districts[b].bounds.minX);
  const edges = [0, 1, 2].map((i) =>
    i + 1 < order.length ? (districts[order[i]].bounds.maxX + districts[order[i + 1]].bounds.minX) / 2 : 1e6
  );
  return { order, edges: new THREE.Vector3(...edges) };
}

/** Each district's light at world x: `uLevels` from west to east, blending `blend` units each side of `uEdges`. */
export const districtLight = (blend: number): string => /* glsl */ `
  uniform vec4 uLevels;
  uniform vec3 uEdges;
  float districtLight(float x) {
    float level = uLevels.x;
    level = mix(level, uLevels.y, smoothstep(uEdges.x - ${f(blend)}, uEdges.x + ${f(blend)}, x));
    level = mix(level, uLevels.z, smoothstep(uEdges.y - ${f(blend)}, uEdges.y + ${f(blend)}, x));
    return mix(level, uLevels.w, smoothstep(uEdges.z - ${f(blend)}, uEdges.z + ${f(blend)}, x));
  }
`;

/**
 * How a backdrop that comes late is laid over what is there, by its own alpha. Still in the opaque pass, so the
 * order among the backdrops stands (`transparent` would move it behind the Earth's turn). Its own program: build
 * it this way before it is readied, and leave it so.
 */
export const FADES_IN = {
  blending: THREE.CustomBlending,
  blendSrc: THREE.SrcAlphaFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
} as const;

const VERT = /* glsl */ `
  attribute vec2 aSpot;
  varying vec2 vSpot;
  void main() {
    vSpot = aSpot;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    ${AT_THE_BACK}
  }
`;

/** `vSpot`: world x and the drawing's y. The picture's first row is its top. */
const FRAG = /* glsl */ `
  uniform sampler2D uSky;
  uniform float uMiddle;
  uniform float uFade;
  varying vec2 vSpot;
  ${districtLight(STAGE_SKY.blend)}
  void main() {
    float u = 0.5 + (vSpot.x - uMiddle - ${f(STAGE_SKY.follow)} * (cameraPosition.x - uMiddle)) / ${f(STAGE_SKY.wide)};
    // three quarters of the strip is sky; the water below is squeezed more the farther down it goes
    float v = vSpot.y >= 0.0
      ? 0.75 - 0.75 * min(vSpot.y / ${f(STAGE_SKY.top)}, 1.0)
      : 0.75 + 0.25 * pow(clamp(-vSpot.y / ${f(STAGE_SKY.deep)}, 0.0, 1.0), 0.7);
    float level = districtLight(vSpot.x);
    // above the strip (a tall upright screen) the sky goes on into night
    float night = 1.0 - 0.6 * smoothstep(${f(STAGE_SKY.top - 0.5)}, ${f(STAGE_SKY.top + 5)}, vSpot.y);
    gl_FragColor = vec4(texture2D(uSky, vec2(u, v)).rgb * level * night, uFade);
    #include <colorspace_fragment>
    // half a level of noise, so the dimmed dark parts show no steps
    gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
  }
`;

export class StageSky {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Each district's light level as it eases, in district order. */
  private readonly levels: number[];
  /** The districts from west to east: the order the shader blends them in. */
  private readonly order: number[];

  constructor(
    cartridge: WorldCartridge,
    shift: readonly [number, number, number],
    private readonly picture: THREE.Texture,
    /** It comes after the stage is up: it starts unseen and `fade` brings it in. */
    late = false
  ) {
    picture.wrapS = THREE.MirroredRepeatWrapping;
    picture.wrapT = THREE.ClampToEdgeWrapping;
    const { districts, worldWidth } = cartridge;
    const { order, edges } = districtsAcross(districts);
    this.order = order;
    this.levels = districts.map(() => skylineLightLevel(0, false));

    const position: number[] = [];
    const spot: number[] = [];
    const offsetX = (worldWidth - SKYLINE_ART_WIDTH) * 0.5;
    const xs = [-STAGE_SKY.beside, worldWidth + STAGE_SKY.beside];
    const ys = [-STAGE_SKY.deep, STAGE_SKY.above];
    for (const y of ys) {
      for (const x of xs) {
        const p = skylinePoint(x - offsetX, y, 0, worldWidth);
        position.push(p[0] + shift[0], p[1] + shift[1], p[2] + shift[2]);
        spot.push(x, y);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('aSpot', new THREE.Float32BufferAttribute(spot, 2));
    geometry.setIndex([0, 1, 2, 2, 1, 3]);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uSky: { value: picture },
        uLevels: { value: new THREE.Vector4() },
        uEdges: { value: edges },
        uMiddle: { value: worldWidth / 2 },
        uFade: { value: late ? 0 : 1 },
      },
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.DoubleSide,
      depthWrite: false,
      ...(late ? FADES_IN : null),
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.name = 'PaintedSky';
    this.mesh.renderOrder = BACKDROP_ORDER.sky;
    this.mesh.frustumCulled = false;
    this.setLevels();
  }

  private setLevels(): void {
    const uniform = this.mesh.material.uniforms.uLevels.value as THREE.Vector4;
    for (let i = 0; i < 4; i++) {
      uniform.setComponent(i, stageSkyGain(this.levels[this.order[Math.min(i, this.order.length - 1)]]));
    }
  }

  /** How much of it shows, 0 to 1: for one that came late. */
  fade(share: number): void {
    this.mesh.material.uniforms.uFade.value = share;
  }

  /** Eases each district's part toward what its cleaning says, as the drawing's skies do. */
  update(frameDt: number, progress: SkylineProgressSource): void {
    const glide = 1 - Math.exp(-frameDt * 2.6);
    for (let district = 0; district < this.levels.length; district++) {
      const target = skylineLightLevel(progress.grid.getDistrictCleanRatio(district), progress.sealedDistricts[district] === true);
      this.levels[district] += (target - this.levels[district]) * glide;
    }
    this.setLevels();
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.picture.dispose();
  }
}
