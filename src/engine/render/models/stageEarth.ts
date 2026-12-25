/**
 * The real night side of the Earth under Station Aurora's stage, on the medium and ultra tiers, in place of the
 * drawing's flat blue wedge: a wide curved edge with a thin blue line of air, coastlines, and town lights that
 * come on, district by district, as the teeth get clean. The ending's cap and picture (finaleEarth.ts), placed for
 * the stage's camera. The picture is the ending's: it is not let go here. Twin: the Apple app's `CityStageEarth`.
 */
import * as THREE from 'three';
import { SKYLINE_LIGHT_STEPS, SKYLINE_STEP_OFF, skylineStepLevel } from '../../../config/citySkylineGeometry';
import type { WorldCartridge } from '../../types';
import type { SkylineProgressSource } from '../CitySkylineBackdrop';
import { NO_SUN_SHADOW } from '../SunShadowPass';
import { FINALE_EARTH, finaleEarthGeometry } from './finaleEarth';
import { AT_THE_BACK, BACKDROP_ORDER, districtLight, districtsAcross, FADES_IN } from './stageSky';

/**
 * Far below and a little behind the board: from the stage's camera its edge lies about a fifth of the way down
 * the picture, in landscape and upright, and it stays clear of the ground.
 */
export const STAGE_EARTH_CENTER = [32, -99, -24] as const;

/** How far each side of a district's edge its towns blend into the next's: softer than the sky, as they lie farther off. */
export const STAGE_TOWN_BLEND = 6;

/**
 * How brightly the towns along a district burn (0..1): the drawn lights' four steps together, so a few more towns'
 * worth of light with each, and all of it once the district is sealed. 0 is the few that burn from the start.
 */
export function stageTownLevel(cleanRatio: number, sealed: boolean): number {
  let sum = 0;
  for (let step = 0; step < SKYLINE_LIGHT_STEPS; step++) sum += skylineStepLevel(cleanRatio, sealed, step);
  return (sum / SKYLINE_LIGHT_STEPS - SKYLINE_STEP_OFF) / (1 - SKYLINE_STEP_OFF);
}

const f = (v: number): string => v.toFixed(4);

const vert = (back: string): string => /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vNormal = normal;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
    ${back}
  }
`;

/** The air's colour in a direction, as in the ending: blue, and warm where the sun is coming up. */
const AIR = /* glsl */ `
  float sunAt(vec3 dir) {
    float a = (atan(-dir.x, -dir.z) - ${f(FINALE_EARTH.sun)}) / ${f(FINALE_EARTH.sunWidth)};
    return exp(-a * a);
  }
  vec3 airColour(float sun) { return mix(vec3(0.07, 0.36, 1.0), vec3(1.0, 0.55, 0.22), sun * 0.8) * (0.55 + 0.75 * sun); }
`;

const GROUND_FRAG = /* glsl */ `
  uniform sampler2D uPicture;
  uniform float uLevel;
  uniform float uFade;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vUv;
  ${AIR}
  ${districtLight(STAGE_TOWN_BLEND)}
  void main() {
    vec3 v = normalize(cameraPosition - vWorld);
    float edge = 1.0 - clamp(dot(normalize(vNormal), v), 0.0, 1.0);
    vec3 tex = texture2D(uPicture, vUv).rgb;
    float towns = smoothstep(0.02, 0.22, tex.r - tex.b);
    // a few towns burn from the start; the rest wake, and light the land, with the district they lie along
    float lit = districtLight(vWorld.x);
    vec3 col = tex * (0.6 + 0.45 * lit) + tex * towns * (0.35 + 1.85 * lit);
    col = mix(col, airColour(sunAt(-v)) * (0.3 + 0.3 * uLevel), pow(edge, 5.0) * 0.8);
    gl_FragColor = vec4(col, uFade);
    #include <colorspace_fragment>
  }
`;

/** The thin line of air above the edge: how near each line of sight comes to the ground. */
const AIR_FRAG = /* glsl */ `
  uniform float uLevel;
  uniform float uFade;
  varying vec3 vWorld;
  ${AIR}
  void main() {
    vec3 dir = normalize(vWorld - cameraPosition);
    vec3 to = vec3(${STAGE_EARTH_CENTER.map(f).join(', ')}) - cameraPosition;
    float height = (length(cross(dir, to)) - ${f(FINALE_EARTH.radius)}) / ${f(FINALE_EARTH.air)};
    float sun = sunAt(dir);
    // only above the edge: the ground writes no depth here, so the shell's far side would veil it all
    float above = smoothstep(-0.06, 0.0, height);
    float glow = above * (exp(-max(0.0, height) * mix(9.0, 6.0, sun)) * (1.0 - smoothstep(0.6, 1.0, height)));
    // faded by its alpha, which the adding goes by: at 1 the whole shell would be solid black over an unseen ground
    gl_FragColor = vec4(airColour(sun) * glow * (0.5 + 0.35 * uLevel), uFade);
    #include <colorspace_fragment>
  }
`;

export class StageEarth {
  readonly group = new THREE.Group();
  /** The air: how clean the whole stage is. */
  private readonly level = { value: 0 };
  /** Each district's towns as they ease, in district order, and from west to east as the shader reads them. */
  private readonly towns: number[];
  private readonly order: number[];
  private readonly townLevels = { value: new THREE.Vector4(0, 0, 0, 0) };
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly shown: { value: number };

  /** `late`: it comes after the stage is up, so it starts unseen and `fade` brings it in. */
  constructor({ districts }: WorldCartridge, picture: THREE.Texture, late = false) {
    this.shown = { value: late ? 0 : 1 };
    const { order, edges } = districtsAcross(districts);
    this.order = order;
    this.towns = districts.map(() => 0);
    this.group.name = 'StageEarth';
    this.group.userData[NO_SUN_SHADOW] = true;
    picture.wrapS = picture.wrapT = THREE.MirroredRepeatWrapping;
    picture.needsUpdate = true;
    const add = (lift: number, fragmentShader: string, air: boolean): void => {
      const geometry = finaleEarthGeometry(lift, STAGE_EARTH_CENTER);
      const material = new THREE.ShaderMaterial({
        uniforms: { uPicture: { value: picture }, uFade: this.shown, uLevel: this.level, uLevels: this.townLevels, uEdges: { value: edges } },
        vertexShader: vert(air ? '' : AT_THE_BACK),
        fragmentShader,
        side: air ? THREE.BackSide : THREE.FrontSide,
        transparent: air,
        depthWrite: false,
        blending: air ? THREE.AdditiveBlending : THREE.NormalBlending,
        ...(late && !air ? FADES_IN : null),
      });
      const mesh = new THREE.Mesh(geometry, material);
      // The ground over the painted sky; the air is in the see-through pass, before anything else there.
      mesh.renderOrder = air ? -9 : BACKDROP_ORDER.earth;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.disposables.push(geometry, material);
    };
    add(0, GROUND_FRAG, false);
    add(FINALE_EARTH.air, AIR_FRAG, true);
  }

  /** How much of it shows, 0 to 1: for one that came late. */
  fade(share: number): void {
    this.shown.value = share;
  }

  /** The towns along a district come on with its steps, as fast as its windows; the air brightens with the whole stage. */
  update(frameDt: number, progress: SkylineProgressSource): void {
    const districts = this.towns.length;
    const snap = 1 - Math.exp(-frameDt * 7);
    let clean = 0;
    for (let i = 0; i < districts; i++) {
      const sealed = progress.sealedDistricts[i] === true;
      const ratio = progress.grid.getDistrictCleanRatio(i);
      clean += sealed ? 1 : ratio;
      this.towns[i] += (stageTownLevel(ratio, sealed) - this.towns[i]) * snap;
    }
    for (let i = 0; i < 4 && districts > 0; i++) {
      this.townLevels.value.setComponent(i, this.towns[this.order[Math.min(i, districts - 1)]]);
    }
    const target = districts > 0 ? clean / districts : 0;
    this.level.value += (target - this.level.value) * (1 - Math.exp(-frameDt * 2.6));
  }

  get lit(): number {
    return this.level.value;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.group.clear();
  }
}
