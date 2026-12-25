// G2.1: sky v2, the cab's own night sky (docs/quest-cockpit.md §1, far). The table keeps its sky
// (madeWorld.ts) untouched: these objects are separate, drawn only in the cab, in place of it.
//
// - The dome: the same sphere, shaded by a small shader: a three-stop gradient from the view direction's
//   height (the city's own horizon glow, a teal-blue middle, deep navy overhead) and a soft aurora-like
//   ribbon from two sines of azimuth and time (no texture, no loop), drifting very slowly; still under
//   Reduce Motion. Once the place's painted sky has loaded (paintedSky.ts) it takes the gradient's and
//   the ribbon's place, its northern lights shimmering a little; the stars fade out where it is bright.
// - The round stars: the same points, sized in degrees, not pixels: each eye's own pixels per degree
//   (its viewport's height and its projection, read per eye as it is drawn) times the star's angle, held
//   to 2..9 px; a slow ±15% twinkle on each, none under Reduce Motion.
// - The art: a cratered moon and a dozen five-point stars, one instanced draw of textured quads on the
//   dome, from one 256 x 128 canvas atlas (the moon and a star drawn from the shared fivePointStar()
//   outline). They hang in city bearings (skyLook.ts): the group is turned against the cab's yaw, so the
//   moon keeps its bearing to Toronto's tower through a snap turn.
//
// Everything is depth-tested and never writes depth; the dome is drawn after the cab (render order −2),
// so the cab hides it, and the stars and art after the city's solid things.

import * as THREE from 'three';
import { fivePointStar } from '../cockpit/fivePointStar';
import { MUSEUM_GALLERY_SKY } from './museumGallery';
import { createPaintedSky, type PaintedSky } from './paintedSky';
import { setMuseumDefine } from './streetShader';
import { bearingDirection, FEATURE_STARS, MOON, RIBBON, SKY_BANDS, skyStops, STAR_DEG, STAR_PX, twinkleAmplitude, type CitySkyTime } from './skyLook';

/** Sizes in the sky group's own units (it is scaled with the made world's sky). */
export const CAB_SKY_RADIUS = { dome: 40, stars: 38, art: 36 } as const;
export const CAB_STAR_COUNT = 1200;
/** The domes are drawn last among the opaque things, so the city hides their pixels before they are shaded. */
export const SKY_DOME_ORDER = 10;
/** The atlas: two square cells side by side, the moon and the star. */
export const SKY_ATLAS = { cell: 128, cells: 2 } as const;

/** Deterministic pseudo-random numbers (the same sky on every load). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How much a painted sky's northern lights brighten and dim. */
const PAINTED_SHIMMER = 0.35;
/**
 * The opening's star, as a direction on the dome (its painted sky has it straight ahead, 35 degrees up), and how
 * its light comes: `uFront` is how far it has run out over the unit dome, in a straight line from the star.
 * From ALL_LIT on, which is where every other sky always is, the shaders skip all of this.
 */
export const OPENING_STAR = { x: 0, y: 0.5736, z: -0.8192 } as const;
export const ALL_LIT = 3;
/** The light's soft edge, and what is left of the sky, the star and the small stars before it comes. */
const FRONT = { soft: 0.5, sky: 0.03, stars: 0.5 } as const;
const REACHED = /* glsl */ `
  uniform float uFront;
  float fromStar(vec3 dir) {
    return distance(dir, vec3(${OPENING_STAR.x.toFixed(1)}, ${OPENING_STAR.y}, ${OPENING_STAR.z}));
  }
  float reached(vec3 dir) {
    return smoothstep(0.0, ${FRONT.soft.toFixed(2)}, uFront - fromStar(dir));
  }
`;
/** How bright the painted sky may be (linear, its brightest channel) before the stars over it start to go, and where they are gone. */
export const STAR_HIDE = { from: 0.05, to: 0.22 } as const;
/** A star nearer than this (in the sky group's own units) is dust floating by. Every real one is at 36 or more. */
const DUST_WITHIN = 20;
const STAR_SHOWS = /* glsl */ `
  uniform samplerCube uSky;
  uniform float uSkyMix;
  uniform float uStarFloor;
  ${REACHED}
  float starShows(vec3 dir) {
    if (dir.y < uStarFloor * length(dir)) return 0.0;
    vec3 c = texture(uSky, dir).rgb;
    float lit = uFront < ${ALL_LIT.toFixed(1)} ? mix(${FRONT.stars.toFixed(2)}, 1.0, reached(normalize(dir))) : 1.0;
    // Dust that hangs near the player (placeSky.ts) is in front of the painted sky, so nothing outshines it.
    if (dot(dir, dir) < ${(DUST_WITHIN * DUST_WITHIN).toFixed(1)}) return lit;
    return lit * (1.0 - uSkyMix * smoothstep(${STAR_HIDE.from.toFixed(2)}, ${STAR_HIDE.to.toFixed(2)}, max(c.r, max(c.g, c.b))));
  }
`;

const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    // At the far end of the depth range: the dome is drawn after the city and shades only what is left of the sky.
    gl_Position.z = gl_Position.w;
  }
`;

const DOME_FRAG = /* glsl */ `
  uniform vec3 uHorizon;
  uniform vec3 uMid;
  uniform vec3 uZenith;
  uniform vec3 uRibbonColor;
  uniform float uTime;
  uniform samplerCube uSky;
  uniform float uSkyMix;
  ${REACHED}
  #ifdef QUEST_MUSEUM
    #define SKY_MUSEUM true
  #else
    #define SKY_MUSEUM false
  #endif
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float y = d.y;
    vec3 col = vec3(0.0);
    if (SKY_MUSEUM || uSkyMix < 1.0) {
    col = mix(uHorizon, uMid, smoothstep(${SKY_BANDS.horizon0.toFixed(3)}, ${SKY_BANDS.horizon1.toFixed(3)}, y));
    col = mix(col, uZenith, smoothstep(${SKY_BANDS.mid0.toFixed(3)}, ${SKY_BANDS.mid1.toFixed(3)}, y));
    // The ribbon: a soft band whose height swings with two sines of the azimuth, drifting with time.
    float az = atan(d.x, -d.z);
    float el = degrees(asin(clamp(y, -1.0, 1.0)));
    float centre = ${RIBBON.elevation.toFixed(1)} + ${RIBBON.swing.toFixed(1)} * sin(2.0 * az + uTime * ${RIBBON.drift.toFixed(3)}) + ${RIBBON.swing2.toFixed(1)} * sin(3.0 * az - uTime * ${RIBBON.drift2.toFixed(3)});
    float band = (el - centre) / ${RIBBON.width.toFixed(1)};
    float glow = exp(-band * band) * (0.55 + 0.45 * sin(az * 2.0 + uTime * 0.05));
    col += uRibbonColor * glow * ${RIBBON.strength.toFixed(2)};
    // Museum Great Hall: twelve limestone bays with pilasters & arched niches, sunlit north window,
    // 40-deg cornice, coffered vault, oculus skylight, and six warm museum track spots (0 new programs).
    if (SKY_MUSEUM) {
      float bay = az * 1.9098593;
      float bx = fract(bay + 0.5) - 0.5;
      float north = 1.0 - smoothstep(0.45, 0.55, abs(bay));
      vec3 hall = mix(uMid, uZenith, smoothstep(44.0, 86.0, el));
      vec2 cf = vec2(fract(az * 3.8197186), fract((el - 42.0) / 7.5));
      float cof = smoothstep(0.05, 0.11, min(min(cf.x, 1.0 - cf.x), min(cf.y, 1.0 - cf.y)));
      hall *= 1.0 - 0.30 * cof * smoothstep(42.0, 44.0, el) * (1.0 - smoothstep(62.0, 76.0, el));
      float pd = 0.5 - abs(bx);
      vec3 stone = uHorizon * mix(0.34, 1.0, smoothstep(2.0, 38.0, el)) * (1.0 + 0.24 * (1.0 - smoothstep(0.050, 0.070, pd)) - 0.16 * smoothstep(0.070, 0.078, pd) * (1.0 - smoothstep(0.078, 0.115, pd)));
      float nx = bx * 30.0;
      float sd = el < 24.0 ? abs(nx) - 8.5 : length(vec2(nx, el - 24.0)) - 8.5;
      float niche = (1.0 - smoothstep(-0.35, 0.35, sd)) * smoothstep(5.0, 5.8, el);
      float mull = smoothstep(0.10, 0.28, min(abs(fract(nx / 4.25 + 0.5) - 0.5) * 4.25, abs(fract(el / 5.5 + 0.5) - 0.5) * 5.5));
      vec3 glass = vec3(0.50, 0.66, 0.95) * (0.55 + 0.9 * smoothstep(6.0, 32.0, el)) * (0.25 + 0.75 * mull);
      vec3 recess = uZenith * 1.6 + uRibbonColor * 0.10 * exp(-(el - 30.0) * (el - 30.0) / 30.0);
      stone = mix(stone, mix(recess, glass, north), niche);
      stone += uRibbonColor * 0.30 * (1.0 - smoothstep(0.4, 1.1, abs(el - 40.0)));
      hall = mix(hall, stone, 1.0 - smoothstep(39.0, 41.0, el));
      float zen = 90.0 - el;
      hall += vec3(0.80, 0.90, 1.0) * (1.6 * (1.0 - smoothstep(6.5, 8.5, zen)) + 0.22 * exp(-zen * zen / 420.0));
      vec2 lp = vec2((fract(az * 0.9549297 + 0.5) - 0.5) * 31.8, el - 58.0);
      hall += uRibbonColor * (2.0 * exp(-dot(lp, lp) / 2.4) + 0.20 * exp(-dot(lp, lp) / 110.0));
      vec3 floorCol = uZenith * 1.2 + uHorizon * 0.10 * smoothstep(-40.0, 0.0, el) + vec3(0.50, 0.66, 0.95) * 0.10 * north * smoothstep(-30.0, -2.0, el);
      col = mix(hall, floorCol, 1.0 - smoothstep(-1.5, 0.5, el));
    }
    }
    if (!SKY_MUSEUM && uSkyMix > 0.0) {
      vec3 painted = textureCube(uSky, d).rgb;
      // Where the picture is greener than it is red, high up, are its northern lights: they breathe slowly.
      float lights = max(0.0, painted.g - painted.r) * smoothstep(0.22, 0.5, y);
      painted *= 1.0 + min(1.0, lights * 6.0) * ${PAINTED_SHIMMER.toFixed(2)} * sin(d.x * 9.0 + d.z * 7.0 + uTime * 0.45) * sin(d.z * 13.0 - d.x * 5.0 - uTime * 0.31);
      col = mix(col, painted, uSkyMix);
    }
    if (uFront < ${ALL_LIT.toFixed(1)}) {
      // The star is a deep red ember in a shadow of the sky. It turns to gold in a glow that settles again, and a thin
      // ring of light, gold at first and blue farther out, runs through the dust with the sky waking behind it.
      float far = fromStar(d);
      vec3 awake = col;
      vec3 ember = vec3(0.12, 0.036, 0.018) * (1.0 - smoothstep(0.085, 0.12, far));
      col *= mix(${FRONT.sky.toFixed(2)} + ember, vec3(1.0), reached(d));
      float edge = (far - uFront) / 0.04;
      float ring = exp(-edge * edge) * smoothstep(0.12, 0.45, uFront) * (1.0 - smoothstep(0.9, 1.9, uFront));
      col += (awake * 0.8 + mix(vec3(0.055, 0.036, 0.018), vec3(0.010, 0.027, 0.050), smoothstep(0.3, 1.0, uFront))) * ring;
      vec3 glow = vec3(0.40, 0.21, 0.07) * exp(-far * far * 75.0) + vec3(0.090, 0.044, 0.020) * exp(-far * far * 13.0);
      col += glow * smoothstep(0.08, 0.5, uFront) * (1.0 - smoothstep(0.7, 2.3, uFront));
    }
    // Less than one step of noise, so the dark blends have no edges on the headset's screen.
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    col += grain / 255.0 * (0.077 + 1.4 * sqrt(max(col, 0.0)));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const STAR_VERT = /* glsl */ `
  attribute float aSizeDeg;
  attribute float aPhase;
  uniform float uHalfViewportH;
  uniform float uTime;
  uniform float uTwinkle;
  varying float vBright;
  ${STAR_SHOWS}
  void main() {
    // Pixels per degree at this eye's middle: half its viewport's height times its projection's focal term.
    float pxPerDeg = uHalfViewportH * projectionMatrix[1][1] * ${(Math.PI / 180).toFixed(8)};
    gl_PointSize = clamp(aSizeDeg * pxPerDeg, ${STAR_PX.min.toFixed(1)}, ${STAR_PX.max.toFixed(1)});
    vBright = (1.0 + uTwinkle * sin(uTime * (0.6 + 0.8 * fract(aPhase * 7.31)) + aPhase)) * starShows(position);
    vec3 at = position;
    float away = length(position);
    if (away < ${DUST_WITHIN.toFixed(1)}) {
      // Dust near the player is larger the nearer it hangs, and drifts within a hand's width, a centimetre a second.
      gl_PointSize = clamp(aSizeDeg * (1.0 + 3.2 / away) * pxPerDeg, ${STAR_PX.min.toFixed(1)}, ${STAR_PX.max.toFixed(1)});
      vBright *= 0.8;
      at += 0.07 * sin(uTime * vec3(0.17, 0.13, 0.11) + aPhase * vec3(1.0, 1.7, 2.3));
    }
    gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
  }
`;

const STAR_FRAG = /* glsl */ `
  varying float vBright;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = 1.0 - smoothstep(0.2, 1.0, d);
    gl_FragColor = vec4(vec3(0.8, 0.86, 0.94) * a * vBright, a);
  }
`;

const ART_VERT = /* glsl */ `
  attribute float aCell;
  attribute float aPhase;
  uniform float uTime;
  uniform float uTwinkle;
  varying vec2 vUv;
  varying vec4 vColor;
  uniform float uMoonShows;
  ${STAR_SHOWS}
  void main() {
    vUv = vec2((uv.x + aCell) / ${SKY_ATLAS.cells.toFixed(1)}, uv.y);
    // The moon (cell 0) holds still; the stars twinkle softly.
    float bright = aCell > 0.5 ? 1.0 + uTwinkle * sin(uTime * 0.7 + aPhase) : 1.0;
    vColor = vec4(instanceColor * bright, aCell > 0.5 ? starShows(instanceMatrix[3].xyz) : uMoonShows);
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const ART_FRAG = /* glsl */ `
  uniform sampler2D uAtlas;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vec4 t = texture2D(uAtlas, vUv);
    gl_FragColor = t * vColor;
    #include <colorspace_fragment>
  }
`;

/** Paints the atlas: the moon (cratered, a soft rim) and a five-point star (the shared outline), white on clear. */
export function paintSkyAtlas(ctx: CanvasRenderingContext2D): void {
  const C = SKY_ATLAS.cell;
  ctx.clearRect(0, 0, C * SKY_ATLAS.cells, C);
  // The moon: a cream disc, lit from the upper left, with a few soft craters.
  const cx = C / 2;
  const r = C * 0.44;
  const disc = ctx.createRadialGradient(cx - r * 0.3, cx - r * 0.35, r * 0.1, cx, cx, r);
  disc.addColorStop(0, '#fffaf0');
  disc.addColorStop(0.7, '#f1e8cf');
  disc.addColorStop(1, '#d8cba8');
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(cx, cx, r, 0, Math.PI * 2);
  ctx.fill();
  const craters: Array<[number, number, number]> = [
    [-0.32, -0.12, 0.17],
    [0.22, -0.3, 0.11],
    [0.12, 0.26, 0.2],
    [-0.18, 0.4, 0.09],
    [0.42, 0.08, 0.08],
  ];
  for (const [dx, dy, rr] of craters) {
    const x = cx + dx * r;
    const y = cx + dy * r;
    const g = ctx.createRadialGradient(x + rr * r * 0.25, y + rr * r * 0.25, 0, x, y, rr * r);
    g.addColorStop(0, 'rgba(176, 160, 128, 0.85)');
    g.addColorStop(0.8, 'rgba(196, 182, 150, 0.6)');
    g.addColorStop(1, 'rgba(196, 182, 150, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rr * r, 0, Math.PI * 2);
    ctx.fill();
  }
  // The star: the shared five-point outline, filled white, with a soft glow round it.
  const sx = C + C / 2;
  const pts = fivePointStar(C * 0.44, C * 0.2);
  ctx.save();
  ctx.shadowColor = 'rgba(255, 255, 255, 0.85)';
  ctx.shadowBlur = C * 0.05;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  pts.forEach((p, i) => (i === 0 ? ctx.moveTo(sx + p.x, cx - p.y) : ctx.lineTo(sx + p.x, cx - p.y)));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** The moon's and the stars' quads: the cell, the colour, the bearing and the angle across. */
export interface SkyArtItem {
  name: string;
  cell: 0 | 1;
  color: number;
  azimuth: number;
  elevation: number;
  size: number;
}

export function skyArtItems(): SkyArtItem[] {
  return [{ name: 'moon', cell: 0, color: 0xffffff, ...MOON }, ...FEATURE_STARS.map((s, i) => ({ name: `star-${i}`, cell: 1 as const, ...s }))];
}

export interface CabSky {
  group: THREE.Group;
  dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  stars: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  art: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  atlas: THREE.CanvasTexture;
  /** The place's painted sky, over the plain gradient once it has loaded. */
  painted: PaintedSky;
  /** Switches the cab sky between night-city and quiet deep-navy Museum Gallery dome (0 new programs). */
  setMuseumGallery(on: boolean, skyHorizonHex: number, time?: CitySkyTime): void;
  /** Which of the sky's lights this place has: no star below `floorY` (the sine of its height; something solid is painted there), and the moon or not. */
  setLights(floorY: number, moon: boolean): void;
  /** The opening: how far its star's light has come over the sky (0 to ALL_LIT, where every other sky stays). */
  setFront(front: number): void;
  /** Turns the sky to city bearings against the cab's yaw (the rig's yaw about +y). */
  setYaw(rigYaw: number): void;
  /** The clocks: the ribbon's drift and the twinkles (still, and no twinkle, under Reduce Motion). */
  update(nowSec: number, reducedMotion: boolean): void;
  dispose(): void;
}

/**
 * Builds the cab's sky (hidden until the cab shows it). `makeCanvas` gives the atlas's canvas (a test can
 * pass its own). `starFloorY` is the lowest star's height on the unit dome, `starScale` their size.
 */
export function buildCabSky(
  makeCanvas: (w: number, h: number) => HTMLCanvasElement | OffscreenCanvas = defaultCanvas,
  { starFloorY = -0.12, starCount = CAB_STAR_COUNT, starScale = 1, painted = createPaintedSky() }: { starFloorY?: number; starCount?: number; starScale?: number; painted?: PaintedSky } = {},
): CabSky {
  const group = new THREE.Group();
  group.name = 'quest-cab-sky';
  const uStarFloor = { value: -1 };
  const uMoonShows = { value: 1 };
  const uFront = { value: ALL_LIT };

  const stops = skyStops(0x14304a);
  const domeMat = new THREE.ShaderMaterial({
    uniforms: {
      uHorizon: { value: new THREE.Color(stops.horizon) },
      uMid: { value: new THREE.Color(stops.mid) },
      uZenith: { value: new THREE.Color(stops.zenith) },
      uRibbonColor: { value: new THREE.Color(RIBBON.color) },
      uTime: { value: 0 },
      uFront,
      ...painted.uniforms,
    },
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
  });
  domeMat.name = 'quest-cab-sky-dome';
  const dome = new THREE.Mesh(new THREE.SphereGeometry(CAB_SKY_RADIUS.dome, 32, 16), domeMat);
  dome.name = 'quest-cab-sky-dome';
  // After the city (opaque, order 0 and below); the stars and the rest of the sky are blended and follow.
  dome.renderOrder = SKY_DOME_ORDER;

  const rand = mulberry32(20261207);
  const positions = new Float32Array(starCount * 3);
  const sizes = new Float32Array(starCount);
  const phases = new Float32Array(starCount);
  const R = CAB_SKY_RADIUS.stars;
  for (let i = 0; i < starCount; i++) {
    // (1 - floor) keeps the cab's own stars exactly where they were.
    const y = starFloorY + rand() * (1 - starFloorY);
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = rand() * Math.PI * 2;
    positions.set([Math.cos(a) * r * R, y * R, Math.sin(a) * r * R], i * 3);
    sizes[i] = starScale * (STAR_DEG.min + rand() * rand() * rand() * (STAR_DEG.max - STAR_DEG.min));
    phases[i] = rand() * Math.PI * 2;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute('aSizeDeg', new THREE.BufferAttribute(sizes, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  starGeo.computeBoundingSphere();
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uHalfViewportH: { value: 300 }, uTime: { value: 0 }, uTwinkle: { value: 0 }, uStarFloor, uFront, ...painted.uniforms },
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  starMat.name = 'quest-cab-sky-stars';
  const stars = new THREE.Points(starGeo, starMat);
  stars.name = 'quest-cab-sky-stars';
  stars.renderOrder = -1;
  // Each eye's own viewport, as it is drawn (both eyes in a session, the canvas in the preview).
  const viewport = new THREE.Vector4();
  stars.onBeforeRender = (renderer) => {
    starMat.uniforms.uHalfViewportH.value = renderer.getCurrentViewport(viewport).w / 2;
    // Sent before this eye's draw even when nothing else about the material changed since the last eye.
    starMat.uniformsNeedUpdate = true;
  };

  const canvas = makeCanvas(SKY_ATLAS.cell * SKY_ATLAS.cells, SKY_ATLAS.cell);
  paintSkyAtlas(canvas.getContext('2d') as CanvasRenderingContext2D);
  const atlas = new THREE.CanvasTexture(canvas as HTMLCanvasElement);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.name = 'quest-sky-atlas';
  const items = skyArtItems();
  const quad = new THREE.PlaneGeometry(1, 1);
  quad.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(items.map((i) => i.cell)), 1));
  quad.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(items.map((_i, k) => k * 2.399)), 1));
  const artMat = new THREE.ShaderMaterial({
    uniforms: { uAtlas: { value: atlas }, uTime: { value: 0 }, uTwinkle: { value: 0 }, uStarFloor, uMoonShows, uFront, ...painted.uniforms },
    vertexShader: ART_VERT,
    fragmentShader: ART_FRAG,
    transparent: true,
    depthWrite: false,
  });
  artMat.name = 'quest-cab-sky-art';
  const art = new THREE.InstancedMesh(quad, artMat, items.length);
  art.name = 'quest-cab-sky-art';
  art.renderOrder = -1;
  art.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(items.length * 3), 3);
  const o = new THREE.Object3D();
  const color = new THREE.Color();
  const RA = CAB_SKY_RADIUS.art;
  items.forEach((it, k) => {
    const d = bearingDirection(it.azimuth, it.elevation);
    o.position.set(d.x * RA, d.y * RA, d.z * RA);
    o.lookAt(0, 0, 0);
    o.scale.setScalar(2 * RA * Math.tan(THREE.MathUtils.degToRad(it.size / 2)));
    o.updateMatrix();
    art.setMatrixAt(k, o.matrix);
    art.setColorAt(k, color.setHex(it.color));
  });
  art.computeBoundingSphere();

  group.add(dome, stars, art);
  group.traverse((obj) => {
    obj.frustumCulled = false;
  });
  group.visible = false;

  return {
    group,
    dome,
    stars,
    art,
    atlas,
    painted,
    setLights(floorY, moon) {
      uStarFloor.value = floorY;
      uMoonShows.value = moon ? 1 : 0;
    },
    setFront(front) {
      uFront.value = front;
    },
    setMuseumGallery(on, skyHorizonHex, time) {
      if (!on) {
        const s = skyStops(skyHorizonHex, time);
        (domeMat.uniforms.uHorizon.value as THREE.Color).setHex(s.horizon);
        (domeMat.uniforms.uMid.value as THREE.Color).setHex(s.mid);
        (domeMat.uniforms.uZenith.value as THREE.Color).setHex(s.zenith);
        (domeMat.uniforms.uRibbonColor.value as THREE.Color).setHex(RIBBON.color);
        setMuseumDefine(domeMat, false);
        stars.visible = true;
        art.visible = true;
        return;
      }
      (domeMat.uniforms.uHorizon.value as THREE.Color).setHex(MUSEUM_GALLERY_SKY.stoneHex);
      (domeMat.uniforms.uMid.value as THREE.Color).setHex(MUSEUM_GALLERY_SKY.vaultHex);
      (domeMat.uniforms.uZenith.value as THREE.Color).setHex(MUSEUM_GALLERY_SKY.zenithHex);
      (domeMat.uniforms.uRibbonColor.value as THREE.Color).setHex(MUSEUM_GALLERY_SKY.lampHex);
      setMuseumDefine(domeMat, true);
      stars.visible = false;
      art.visible = false;
    },
    setYaw(rigYaw) {
      group.rotation.set(0, -rigYaw, 0);
    },
    update(nowSec, reducedMotion) {
      const t = reducedMotion ? 0 : nowSec;
      domeMat.uniforms.uTime.value = t;
      starMat.uniforms.uTime.value = t;
      starMat.uniforms.uTwinkle.value = twinkleAmplitude('dots', reducedMotion);
      artMat.uniforms.uTime.value = t;
      artMat.uniforms.uTwinkle.value = twinkleAmplitude('feature', reducedMotion);
      // A place's clock stands still under Reduce Motion, so a fade on it would never end.
      if (reducedMotion) painted.finish();
      else painted.update(nowSec);
    },
    dispose() {
      painted.dispose();
      dome.geometry.dispose();
      domeMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      quad.dispose();
      artMat.dispose();
      art.dispose();
      atlas.dispose();
      group.removeFromParent();
    },
  };
}

function defaultCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
