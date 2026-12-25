import * as THREE from 'three';
import type { FlossToolStyle } from '../../config/brushCoach';
import toothbrushUrl from '../../assets/models/props/toothbrush.mlp?url&no-inline';
import toothbrushColorUrl from '../../assets/models/props/toothbrush.webp?url&no-inline';
import toothbrushNormalUrl from '../../assets/models/props/toothbrush_normal.webp?url&no-inline';
import flossPickUrl from '../../assets/models/props/floss_pick.mlp?url&no-inline';
import flossPickColorUrl from '../../assets/models/props/floss_pick.webp?url&no-inline';
import flossPickNormalUrl from '../../assets/models/props/floss_pick_normal.webp?url&no-inline';
import {
  COMPANION_ARCH_ORIGIN,
  COMPANION_UPPER_MIRROR_Y,
  type CompanionToothFrame,
} from './CartridgeMeshBuilder';
import {
  advanceCameraClock,
  brushContactLocal,
  flossContactLocal,
  flossGapFrac,
  flossGapMotion,
  type Vec3,
} from './brushCamera';
import { runInSteps } from './models/inSteps';
import { fetchModelBytes, fetchModelTexture } from './models/modelFetch';
import { decodeMeshSteps, type ModelMesh } from './models/modelFile';

/** All six model and texture URLs used by the high-detail brush and floss-pick rig. */
export const PACER_PROP_ASSET_URLS: readonly string[] = [
  toothbrushUrl,
  toothbrushColorUrl,
  toothbrushNormalUrl,
  flossPickUrl,
  flossPickColorUrl,
  flossPickNormalUrl,
];

/** What the Brush-Along timeline is doing right now (a slice of BrushPhaseState). */
export interface PacerVisualState {
  stage: 'brushing' | 'flossBonus' | 'mouthwashBonus';
  /** 0 upper-right, 1 upper-left, 2 lower-left, 3 lower-right (patient's sides). */
  quadrant: number;
  /** 0 outside, 1 chewing tops, 2 inside. */
  surface: number;
  flossIsUpper: boolean;
  /** 0..12, counted from the patient's right. */
  flossContactIndex: number;
  /** 0 slide in, 1 lean on one side, 2 lean on the other. */
  flossStepIndex: number;
  /** Defaults to the pick when an older caller omits the setting. */
  flossToolStyle?: FlossToolStyle;
  mouthwashProgress01: number;
  paused: boolean;
  /** Seconds elapsed in the current surface/arch phase (drives tooth-by-tooth sync & zoom-in). */
  phaseElapsedSec?: number;
  /** Duration of the current surface/arch phase in seconds. */
  phaseDurationSec?: number;
  /** Reduce Motion preference: quiets micro-scrub vibration while keeping tooth progression clear. */
  reducedMotion?: boolean;
  /** Rinse: where the swish is, -1 left cheek .. +1 right cheek (the brush screen's tilt model). */
  rinseSlosh?: number;
  /** Rinse: how far the phone is in a hand, 0..1 (0 without motion sensors). */
  rinseHandheld01?: number;
}

const PROP_VERT = /* glsl */ `
  attribute float aSilkCentre;
  uniform float uSilkBend;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vec3 p = position;
    // Move each ring as a unit so a taut thread keeps its thickness.
    p.x += aSilkCentre * (uSilkBend - 1.0);
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vPosW = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Soft wrap lighting plus underside bounce & rim so the brush/floss read crisply from above or below.
const PROP_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uGlow;
  uniform float uSilkBend;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  void main() {
    vec3 N = normalize(vNormalW);
    if (!gl_FrontFacing) N = -N;
    vec3 V = normalize(cameraPosition - vPosW);
    if (uSilkBend >= 0.0) {
      // A dark cyan edge stays legible on enamel and the white core on dark gum.
      gl_FragColor = vec4(mix(uColor, vec3(.94, 1., 1.), smoothstep(.42, .96, dot(N, V))), 1.);
      return;
    }
    vec3 L = normalize(vec3(0.36, 0.86, 0.35));
    vec3 L2 = normalize(vec3(0.18, -0.78, 0.60));
    float wrap = max(0.0, (dot(N, L) + 0.5) / 1.5);
    float bounce = max(0.0, (dot(N, L2) + 0.4) / 1.4) * 0.42;
    float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5);
    float spec = pow(max(dot(N, normalize(L + V)), 0.0), 40.0)
               + pow(max(dot(N, normalize(L2 + V)), 0.0), 40.0) * 0.35;
    vec3 col = uColor * (0.36 + 0.68 * wrap + bounce * 0.5) + vec3(0.85, 0.97, 1.0) * (spec * 0.42 + rim * 0.22);
    gl_FragColor = vec4(col + uColor * uGlow, 1.0);
  }
`;

const PROP_MODEL_VERT = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Matches PROP_FRAG wrap + underside bounce + rim + crisp specular over the baked sRGB colour map and tangent-space normal map.
const PROP_MODEL_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform sampler2D uNormalMap;
  uniform float uHasNormal;
  varying vec3 vNormalW;
  varying vec3 vPosW;
  varying vec2 vUv;
  void main() {
    vec4 tex = texture2D(uMap, vUv);
    // Tint the light plastic ocean blue, keeping the teal grip and the baked surface detail.
    float plastic = smoothstep(0.22, 0.65, min(tex.r, min(tex.g, tex.b)));
    vec3 base = tex.rgb * mix(vec3(1.0), vec3(0.014, 0.18, 0.62), plastic);
    vec3 N = normalize(vNormalW);
    if (!gl_FrontFacing) N = -N;
    if (uHasNormal > 0.5) {
      vec3 mapN = texture2D(uNormalMap, vUv).xyz * 2.0 - 1.0;
      vec3 q0 = dFdx(vPosW);
      vec3 q1 = dFdy(vPosW);
      vec2 st0 = dFdx(vUv);
      vec2 st1 = dFdy(vUv);
      float det = st0.x * st1.y - st1.x * st0.y;
      if (abs(det) > 1e-8) {
        vec3 T = sign(det) * normalize(q0 * st1.y - q1 * st0.y);
        vec3 B = -sign(det) * normalize(-q0 * st1.x + q1 * st0.x);
        N = normalize(T * (mapN.x * 0.65) + B * (mapN.y * 0.65) + N * max(0.2, mapN.z));
      }
    }
    vec3 V = normalize(cameraPosition - vPosW);
    vec3 L = normalize(vec3(0.36, 0.86, 0.35));
    vec3 L2 = normalize(vec3(0.18, -0.78, 0.60));
    float wrap = max(0.0, (dot(N, L) + 0.5) / 1.5);
    float bounce = max(0.0, (dot(N, L2) + 0.4) / 1.4) * 0.45;
    float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5);
    float spec = pow(max(dot(N, normalize(L + V)), 0.0), 36.0)
               + pow(max(dot(N, normalize(L2 + V)), 0.0), 36.0) * 0.38;
    vec3 col = base * (0.36 + 0.74 * wrap + bounce * 0.45) + vec3(0.88, 0.98, 1.0) * (spec * 0.54 + rim * 0.16);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

function propMaterial(hex: number, glow = 0): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: PROP_VERT,
    fragmentShader: PROP_FRAG,
    uniforms: { uColor: { value: new THREE.Color(hex) }, uGlow: { value: glow }, uSilkBend: { value: -1 } },
    side: THREE.DoubleSide,
  });
  mat.defaultAttributeValues.aSilkCentre = [0];
  return mat;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Indices into the lower-arch tooth list for one quadrant. Tooth 0 is on screen-left (the patient's
 * left in the mirror view) and tooth 13 on screen-right.
 */
export function quadrantToothRange(quadrant: number): { from: number; to: number } {
  const patientRight = quadrant === 0 || quadrant === 3;
  return patientRight ? { from: 7, to: 13 } : { from: 0, to: 6 };
}

/** Lower-arch tooth pair (j, j+1) for a floss contact counted from the patient's right. */
export function flossContactTeeth(contactIndex: number): { a: number; b: number } {
  const j = 12 - Math.max(0, Math.min(12, Math.round(contactIndex)));
  return { a: j, b: j + 1 };
}

/** Smooth back-and-forth 0..1..0 sweep. */
export function sweep01(timeSec: number, periodSec: number): number {
  const t = ((timeSec % periodSec) + periodSec) % periodSec;
  const tri = t < periodSec / 2 ? t / (periodSec / 2) : 2 - t / (periodSec / 2);
  return tri * tri * (3 - 2 * tri);
}

type LoadState = 'wanted' | 'asked' | 'failed' | 'refused';

/**
 * The guided 3D toothbrush and floss pick shown during Brush-Along, posed directly in true 3D
 * world space on either the lower mandibular arch or the inverted upper maxillary arch so the
 * player can follow tooth-by-tooth motion, 45° gumline tilt, vertical front-incisor heel-to-toe
 * handle rotation, and C-shape flossing.
 */
export class PacerPropRig {
  readonly group = new THREE.Group();
  /** Live world-space brush/floss contact point (used by SceneManager's close-up camera focus). */
  readonly contactWorldPos = new THREE.Vector3(COMPANION_ARCH_ORIGIN.x, COMPANION_ARCH_ORIGIN.y + 1.5, COMPANION_ARCH_ORIGIN.z);
  /** True when contactWorldPos holds an active brushing or flossing point this frame. */
  hasContact = false;
  /** Brush-Along target on the visible working jaw, matching the native coach. */
  activeCrownIndex: number | null = null;
  /** Outward lip/cheek normal XZ at the active contact point (for floss oblique framing). */
  activeOutwardX = 0;
  activeOutwardZ = 1;
  /**
   * The point the Brush-Along camera follows, arch-local, worked out as the native app does
   * (brushCamera.ts: `brushContactLocal`, `flossContactLocal`). The brush and pick drawn here keep
   * their own pose; only the camera follows this one. Valid while `hasContact`.
   */
  cameraContactLocal: Vec3 = { x: 0, y: 1.5, z: 0 };

  private readonly brush = new THREE.Group();
  private readonly floss = new THREE.Group();
  private readonly stringFloss: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly proceduralBrush = new THREE.Group();
  private readonly proceduralFloss = new THREE.Group();
  private modelBrush: THREE.Mesh | null = null;
  private modelFloss: THREE.Mesh | null = null;
  private highDetail = true;
  /**
   * How far each model is: its files that did not come are asked for once more when a brush starts; one whose shader
   * cannot run here is not.
   */
  private readonly loads = { brush: 'wanted' as LoadState, floss: 'wanted' as LoadState };
  private disposed = false;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];
  private readonly textures: THREE.Texture[] = [];

  private readonly pos = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private readonly outward = new THREE.Vector3();
  private readonly bristleDir = new THREE.Vector3();
  private readonly handleDir = new THREE.Vector3();
  private readonly side = new THREE.Vector3();
  private readonly basis = new THREE.Matrix4();
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpPosB = new THREE.Vector3();
  private clockSec = 0;

  constructor(
    private readonly warm?: (object: THREE.Object3D) => Promise<boolean>,
  ) {
    this.group.visible = false;

    const add = (parent: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.ShaderMaterial) => {
      this.geometries.push(geo);
      if (!this.materials.includes(mat)) this.materials.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      parent.add(mesh);
      return mesh;
    };

    // Toothbrush. Local axes: bristles point down (-Y), handle extends along +Z.
    const handleMat = propMaterial(0x22d3ee);
    const gripMat = propMaterial(0xf8fafc);
    const bristleMat = propMaterial(0xe0f2fe, 0.14);
    add(this.proceduralBrush, new THREE.BoxGeometry(0.62, 0.2, 1.5), gripMat).position.set(0, 0.36, 0);
    add(this.proceduralBrush, new THREE.CylinderGeometry(0.13, 0.17, 1.5, 12), handleMat)
      .rotateX(Math.PI / 2)
      .position.set(0, 0.36, 1.45);
    add(this.proceduralBrush, new THREE.CapsuleGeometry(0.24, 3.6, 6, 14), handleMat)
      .rotateX(Math.PI / 2)
      .position.set(0, 0.36, 4.1);
    // Three rows of bristle tufts read cleanly up close.
    for (let row = -1; row <= 1; row++) {
      add(this.proceduralBrush, new THREE.BoxGeometry(0.15, 0.42, 1.3), bristleMat).position.set(row * 0.19, 0.06, 0);
    }
    this.brush.add(this.proceduralBrush);
    this.brush.scale.setScalar(1.3);
    this.group.add(this.brush);

    // Floss pick: a Y-shaped bow holding a short taut strand. Local X is the strand, +Y rises out of the gap.
    const bowMat = propMaterial(0x34d399);
    const strandMat = propMaterial(0xfef9c3, 0.55);
    add(this.proceduralFloss, new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6), strandMat).rotateZ(Math.PI / 2);
    add(this.proceduralFloss, new THREE.BoxGeometry(0.12, 0.7, 0.12), bowMat).position.set(-0.75, 0.33, 0);
    add(this.proceduralFloss, new THREE.BoxGeometry(0.12, 0.7, 0.12), bowMat).position.set(0.75, 0.33, 0);
    add(this.proceduralFloss, new THREE.BoxGeometry(1.62, 0.12, 0.12), bowMat).position.set(0, 0.68, 0);
    add(this.proceduralFloss, new THREE.CapsuleGeometry(0.11, 2.4, 4, 10), bowMat).position.set(0, 2.0, 0);
    this.floss.add(this.proceduralFloss);
    this.floss.scale.setScalar(1.22);
    this.group.add(this.floss);

    // One continuous thread, crossing the gap at its midpoint. The C curves around
    // the selected wall and both free ends rise away from the gum under tension.
    const silk = new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.65, 2.9, -2.0),
      new THREE.Vector3(1.15, .64, -1.30),
      new THREE.Vector3(.41, .08, -1.03),
      new THREE.Vector3(.07, 0, -.61),
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(.07, 0, .61),
      new THREE.Vector3(.41, .08, 1.03),
      new THREE.Vector3(1.15, .64, 1.30),
      new THREE.Vector3(2.65, 2.9, 2.0),
    ]);
    const tube = new THREE.TubeGeometry(silk, 48, .058, 8);
    const centre = new Float32Array(tube.attributes.position.count);
    const stride = tube.parameters.radialSegments + 1;
    for (let i = 0; i <= tube.parameters.tubularSegments; i++) {
      centre.fill(silk.getPointAt(i / tube.parameters.tubularSegments).x, i * stride, (i + 1) * stride);
    }
    tube.setAttribute('aSilkCentre', new THREE.BufferAttribute(centre, 1));
    this.stringFloss = add(this.group, tube, propMaterial(0x0aaed5));
    this.stringFloss.name = 'pacer-string-floss';
  }

  /** Uses the Meshy brush/floss models on medium/high quality; keeps procedural shapes on low quality or before load. */
  setHighDetail(enabled: boolean): void {
    this.highDetail = enabled;
    this.applyModelVisibility();
  }

  private applyModelVisibility(): void {
    const showBrushModel = this.highDetail && this.modelBrush !== null;
    const showFlossModel = this.highDetail && this.modelFloss !== null;
    this.proceduralBrush.visible = !showBrushModel;
    if (this.modelBrush) this.modelBrush.visible = showBrushModel;
    this.proceduralFloss.visible = !showFlossModel;
    if (this.modelFloss) this.modelFloss.visible = showFlossModel;
  }

  /** Fetches the brush and the pick ahead of time, so a brush starts with them in the picture. */
  preload(): void {
    this.maybeStartModelLoad();
  }

  private maybeStartModelLoad(): void {
    if (this.disposed || !this.highDetail || (this.loads.brush !== 'wanted' && this.loads.floss !== 'wanted')) return;
    if (typeof fetch !== 'function' || typeof createImageBitmap !== 'function') return;
    const alive = () => !this.disposed;
    const loadOne = async (
      which: 'brush' | 'floss',
      name: string,
      mlpUrl: string,
      colUrl: string,
      normUrl: string,
    ): Promise<THREE.Mesh | null> => {
      if (this.loads[which] !== 'wanted') return null;
      this.loads[which] = 'asked';
      let color: THREE.Texture | null = null;
      let normal: THREE.Texture | null = null;
      let geo: THREE.BufferGeometry | null = null;
      let mat: THREE.ShaderMaterial | null = null;
      try {
        const [bytes, c, n] = await Promise.all([
          fetchModelBytes(mlpUrl).catch(() => null),
          fetchModelTexture(colUrl, 'colour').catch(() => null),
          fetchModelTexture(normUrl, 'normal').catch(() => null),
        ]);
        color = c;
        normal = n;
        if (!bytes || !color) throw new Error('Missing pacer asset');
        const meshData: ModelMesh | null = await runInSteps(
          decodeMeshSteps(new Uint8Array(bytes), name),
          alive,
        );
        if (!meshData || !alive()) throw new Error('Pacer mesh decode cancelled');
        geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(meshData.positions, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(meshData.normals, 3));
        if (meshData.uvs) geo.setAttribute('uv', new THREE.BufferAttribute(meshData.uvs, 2));
        geo.setIndex(new THREE.BufferAttribute(meshData.indices, 1));
        geo.computeBoundingSphere();
        mat = new THREE.ShaderMaterial({
          vertexShader: PROP_MODEL_VERT,
          fragmentShader: PROP_MODEL_FRAG,
          uniforms: {
            uMap: { value: color },
            uNormalMap: { value: normal ?? color },
            uHasNormal: { value: normal ? 1 : 0 },
          },
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.name = `pacer-model-${name}`;
        const runs = !this.warm || (await this.warm(mesh));
        if (!runs) this.loads[which] = 'refused';
        if (!runs || !alive()) {
          throw new Error('Pacer model unavailable');
        }
        this.geometries.push(geo);
        this.materials.push(mat);
        this.textures.push(color);
        if (normal) this.textures.push(normal);
        return mesh;
      } catch {
        if (this.loads[which] === 'asked') this.loads[which] = 'failed';
        mat?.dispose();
        geo?.dispose();
        color?.dispose();
        normal?.dispose();
        return null;
      }
    };
    void loadOne('brush', 'toothbrush', toothbrushUrl, toothbrushColorUrl, toothbrushNormalUrl).then((tb) => {
      if (!tb || this.disposed) return;
      this.modelBrush = tb;
      this.brush.add(tb);
      this.applyModelVisibility();
    });
    void loadOne('floss', 'floss_pick', flossPickUrl, flossPickColorUrl, flossPickNormalUrl).then((fp) => {
      if (!fp || this.disposed) return;
      this.modelFloss = fp;
      this.floss.add(fp);
      this.applyModelVisibility();
    });
  }

  /**
   * Updates brush/floss pose and publishes `contactWorldPos` for the live close-up camera.
   * @param teeth lower-arch tooth frames (world space at base COMPANION_ARCH_ORIGIN)
   */
  update(
    dt: number,
    state: PacerVisualState | null,
    teeth: readonly CompanionToothFrame[]
  ): void {
    // The scrub's clock, which the camera reads too (the rinse's sway as well): it stops while
    // paused or on a Start card, so the picture stands still.
    if (state) this.clockSec = advanceCameraClock(this.clockSec, dt, state.paused);
    if (!state || state.stage === 'mouthwashBonus' || teeth.length < 14) {
      this.group.visible = false;
      this.hasContact = false;
      this.activeCrownIndex = null;
      return;
    }
    if (!this.group.visible) {
      for (const which of ['brush', 'floss'] as const) if (this.loads[which] === 'failed') this.loads[which] = 'wanted';
    }
    this.group.visible = true;

    const brushing = state.stage === 'brushing';
    this.brush.visible = brushing;
    this.stringFloss.visible = !brushing && state.flossToolStyle === 'stringFloss';
    this.floss.visible = !brushing && !this.stringFloss.visible;
    if (!this.stringFloss.visible) this.maybeStartModelLoad();

    if (brushing) this.poseBrush(state, teeth);
    else this.poseFloss(state, teeth);
    this.hasContact = true;
  }

  /** The camera's clock (see `update`): seconds the Brush-Along has run, less any pause or Start card. */
  get cameraClockSec(): number {
    return this.clockSec;
  }

  private frameAt(teeth: readonly CompanionToothFrame[], index: number): CompanionToothFrame {
    return teeth[Math.max(0, Math.min(teeth.length - 1, index))];
  }

  /** World position of a tooth crown on either the lower arch or the vertically inverted upper arch. */
  private crownWorldPos(tooth: CompanionToothFrame, isUpper: boolean, out: THREE.Vector3): THREE.Vector3 {
    if (!isUpper) return out.copy(tooth.center);
    // Arch local Y = tooth.center.y - originY; upper local Y = upperMirrorY - localY.
    const upperWorldY = 2 * COMPANION_ARCH_ORIGIN.y + COMPANION_UPPER_MIRROR_Y - tooth.center.y;
    return out.set(tooth.center.x, upperWorldY, tooth.center.z);
  }

  private setInterpolatedAxes(a: CompanionToothFrame, b: CompanionToothFrame, f: number): void {
    const ox = Math.sin(a.yaw) * (1 - f) + Math.sin(b.yaw) * f;
    const oz = Math.cos(a.yaw) * (1 - f) + Math.cos(b.yaw) * f;
    const len = Math.hypot(ox, oz) || 1;
    this.outward.set(ox / len, 0, oz / len);
    // Arch tangent perpendicular to outward in XZ.
    this.tangent.set(this.outward.z, 0, -this.outward.x);
    this.activeOutwardX = this.outward.x;
    this.activeOutwardZ = this.outward.z;
  }

  private poseBrush(state: PacerVisualState, teeth: readonly CompanionToothFrame[]): void {
    const isUpper = state.quadrant <= 1;
    const isRightSide = state.quadrant === 0 || state.quadrant === 3;
    const gumSign = isUpper ? 1 : -1;
    const rm = Boolean(state.reducedMotion);

    // Mirror-matched tooth-by-tooth sweep matching native ProceduralMeshBuilder:
    //   - Patient Right (Q1, Q4) = Screen-Right (+X, crowns 13 -> 7: back molar -> front incisor)
    //   - Patient Left  (Q2, Q3) = Screen-Left  (-X, crowns 0 -> 6: back molar -> front incisor)
    //   - Chewing tops (surface 1) reverses front -> back for a natural continuous loop!
    let crownProgress: number;
    if (state.phaseElapsedSec !== undefined) {
      const dur = Math.max(1, state.phaseDurationSec ?? 10);
      const sFrac = clamp(state.phaseElapsedSec / dur, 0, 0.999);
      const u = state.surface === 1 ? 1 - sFrac : sFrac;
      crownProgress = isRightSide ? 13 - u * 6 : u * 6;
    } else {
      const { from, to } = quadrantToothRange(state.quadrant);
      crownProgress = from + sweep01(this.clockSec, 8) * (to - from);
    }

    this.activeCrownIndex = Math.round(crownProgress);
    const distFromBack = isRightSide ? 13 - crownProgress : crownProgress;
    const i0 = clamp(Math.floor(crownProgress), 0, 13);
    const i1 = Math.min(13, i0 + 1);
    const f = crownProgress - i0;
    const a = this.frameAt(teeth, i0);
    const b = this.frameAt(teeth, i1);

    this.setInterpolatedAxes(a, b, f);
    this.crownWorldPos(a, isUpper, this.pos);
    this.crownWorldPos(b, isUpper, this.tmpPosB);
    this.pos.lerp(this.tmpPosB, f);
    const halfD = a.halfD + (b.halfD - a.halfD) * f;
    const halfH = a.halfH + (b.halfH - a.halfH) * f;

    // The camera follows the app's contact on this tooth, not this brush's own (slightly different) one.
    this.cameraContactLocal = brushContactLocal(
      {
        x: this.pos.x - COMPANION_ARCH_ORIGIN.x,
        y: this.pos.y - COMPANION_ARCH_ORIGIN.y,
        z: this.pos.z - COMPANION_ARCH_ORIGIN.z,
      },
      { x: this.outward.x, z: this.outward.z },
      halfD,
      halfH,
      state.surface,
      isUpper,
      distFromBack,
      this.clockSec,
      rm
    );

    const microSweep = rm ? 0 : Math.sin(this.clockSec * 9.0) * 0.24;
    const microVert = rm ? 0 : Math.cos(this.clockSec * 9.0) * 0.07;

    if (state.surface === 0) {
      // OUTER: 45° Bass angle tucked gently into the gingival collar.
      this.pos.addScaledVector(this.outward, halfD * 1.02 + 0.14);
      this.pos.y += gumSign * (halfH * 0.36) + microVert;
      this.pos.addScaledVector(this.tangent, microSweep);
      this.bristleDir
        .copy(this.outward)
        .multiplyScalar(-1)
        .add(this.tmpA.set(0, gumSign * 0.84, 0))
        .normalize();
      this.handleDir.set(this.outward.x * 0.24, -gumSign * 0.12, 1.0).normalize();
    } else if (state.surface === 1) {
      // CHEWING: bristles flat onto occlusal cusps & grooves.
      this.pos.y += -gumSign * (halfH * 1.04 + 0.12);
      this.pos.addScaledVector(this.tangent, microSweep * 1.3);
      this.bristleDir.set(-this.outward.x * 0.12, gumSign, -0.08).normalize();
      this.handleDir.set(this.outward.x * 0.15, -gumSign * 0.06, 1.0).normalize();
    } else {
      // INNER: 45° inside collar on molars -> rotates vertically heel-to-toe behind front teeth!
      const frontBlend = smoothstep(2.8, 4.5, distFromBack);
      this.pos.addScaledVector(this.outward, -(halfD * 1.0 + 0.14));
      this.pos.y += gumSign * (halfH * 0.28) + microVert;
      this.pos.addScaledVector(this.tangent, microSweep * (1 - 0.5 * frontBlend));
      this.bristleDir
        .copy(this.outward)
        .add(this.tmpA.set(0, gumSign * (0.76 - 0.22 * frontBlend), 0))
        .normalize();
      // Smoothly blend molar horizontal handle into upright vertical heel-to-toe behind incisors!
      this.tmpA.set(-this.outward.x * 0.2, -gumSign * 0.18, 1.0).normalize();
      this.tmpB.set(0, -gumSign * 0.88, 0.48).normalize();
      this.handleDir.lerpVectors(this.tmpA, this.tmpB, frontBlend).normalize();
    }

    // Publish exact contact point on the enamel before offsetting back by bristle length.
    this.contactWorldPos.copy(this.pos);

    // Orthonormal right-handed basis: local -Y = bristleDir, local +Z = handleDir.
    this.handleDir.addScaledVector(this.bristleDir, -this.handleDir.dot(this.bristleDir));
    if (this.handleDir.lengthSq() < 1e-5) {
      this.handleDir.set(0, 0, 1).addScaledVector(this.bristleDir, -this.bristleDir.z);
    }
    this.handleDir.normalize();
    this.tmpB.copy(this.bristleDir).negate(); // local +Y (back of brush head)
    this.side.crossVectors(this.tmpB, this.handleDir).normalize();
    this.handleDir.crossVectors(this.side, this.tmpB).normalize();
    this.basis.makeBasis(this.side, this.tmpB, this.handleDir);
    this.brush.quaternion.setFromRotationMatrix(this.basis);
    // Offset slightly away from enamel along +Y so bristle tips cleanly kiss the surface.
    this.brush.position.copy(this.pos).addScaledVector(this.tmpB, 0.2);
  }

  private poseFloss(state: PacerVisualState, teeth: readonly CompanionToothFrame[]): void {
    const isUpper = state.flossIsUpper;
    const gumSign = isUpper ? 1 : -1;
    const rm = Boolean(state.reducedMotion);
    const pair = flossContactTeeth(state.flossContactIndex);
    this.activeCrownIndex = state.flossStepIndex === 2 ? pair.a : pair.b;
    const a = this.frameAt(teeth, pair.a);
    const b = this.frameAt(teeth, pair.b);

    this.setInterpolatedAxes(a, b, 0.5);
    this.crownWorldPos(a, isUpper, this.pos);
    this.crownWorldPos(b, isUpper, this.tmpPosB);
    this.pos.lerp(this.tmpPosB, 0.5);
    const halfH = (a.halfH + b.halfH) * 0.5;

    // The camera and the pick share the native slide, lean right, lean left and lift.
    // Along the arch is toward the right-hand tooth (b).
    const alongX = this.tmpPosB.x - this.pos.x;
    const alongZ = this.tmpPosB.z - this.pos.z;
    const alongLen = Math.hypot(alongX, alongZ);
    const archDir =
      4 * alongLen * alongLen > 1e-5
        ? { x: alongX / alongLen, z: alongZ / alongLen }
        : { x: this.outward.z, z: -this.outward.x };
    const gapFrac = flossGapFrac({ phaseElapsedSec: state.phaseElapsedSec ?? 0, phaseDurationSec: state.phaseDurationSec ?? 22.5 });
    const gapMotion = flossGapMotion(gapFrac, halfH, rm);
    this.cameraContactLocal = flossContactLocal(
      {
        x: this.pos.x - COMPANION_ARCH_ORIGIN.x,
        y: this.pos.y - COMPANION_ARCH_ORIGIN.y,
        z: this.pos.z - COMPANION_ARCH_ORIGIN.z,
      },
      { x: this.outward.x, z: this.outward.z },
      archDir,
      isUpper,
      gapMotion
    );

    const contact = this.cameraContactLocal;
    this.pos.set(
      COMPANION_ARCH_ORIGIN.x + contact.x,
      COMPANION_ARCH_ORIGIN.y + contact.y,
      COMPANION_ARCH_ORIGIN.z + contact.z
    );
    this.contactWorldPos.copy(this.pos);

    if (this.stringFloss.visible) {
      const silk = this.stringFloss;
      const right = this.activeCrownIndex === pair.b;
      const tooth = right ? b : a;
      // Release tension before changing walls. The phase clock drives the bend,
      // including through pause and Reduce Motion, without any separate wobble.
      const bend = Math.abs(gapMotion.leanSide) * (right ? 1 - smoothstep(.55, .65, gapFrac) : 1);
      silk.material.uniforms.uSilkBend.value = bend;
      silk.position.copy(this.pos);
      silk.rotation.y = Math.atan2(this.outward.x, this.outward.z);
      const depth = (a.halfD + b.halfD) * .5;
      silk.scale.set(right ? 1 : -1, -gumSign, depth + bend * (tooth.halfD - depth));
      return;
    }

    // Local X runs through the gap. Tilt the handle (local Y) along the row, toward
    // the selected crown, keeping it orthogonal to the strand on both jaws.
    this.side.copy(this.outward);
    const tilt = gapMotion.leanSide * 0.25;
    this.tmpB.set(archDir.x * tilt, -gumSign, archDir.z * tilt);
    this.tmpB.addScaledVector(this.side, -this.tmpB.dot(this.side)).normalize();
    this.handleDir.crossVectors(this.side, this.tmpB).normalize();
    this.basis.makeBasis(this.side, this.tmpB, this.handleDir);
    this.floss.quaternion.setFromRotationMatrix(this.basis);
    this.floss.position.copy(this.pos);
  }

  dispose(): void {
    this.disposed = true;
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
