/**
 * The Starlight Sparkle's stardust as a GPU particle simulation in the browser and the Android app
 * (Sprint 11): WebGL2 "ping-pong" float textures through three's GPUComputationRenderer, on the
 * finale's own renderer. The law, the seeds, the shapes and the clock all come from the shared spec
 * (config/stardustSim.ts); the GLSL below is that spec's step, line for line (the native app's Metal
 * kernel is StardustMetal.swift; both are checked against the same CPU reference).
 *
 * One simulation per part of a show (the city's, the ending's), each made and warmed up before the
 * show starts: its textures, its two compute passes (position and velocity; both read the old
 * state, so each works out the whole step and keeps its half) and its points. A frame runs at most
 * two fixed 1/60 s steps, then draws every mote between the last two (so 120 Hz moves every frame),
 * in one batched draw per pass. Reduce Motion never steps: the motes keep their seeded resting
 * pose, and the shapes cross-fade in place.
 *
 * Where this cannot run (no float render targets, no vertex texture reads, a framebuffer that is
 * not complete, a shader that fails, a smoke test that reads back nonsense), the stage keeps the
 * closed-form swarm; a lost WebGL context drops the whole finale to its flat show.
 */
import * as THREE from 'three';
import { GPUComputationRenderer, type Variable } from 'three/examples/jsm/misc/GPUComputationRenderer.js';
import { FINALE_TIMES, STARDUST, type MolarFinish } from '../../config/cityFinale';
import {
  STARDUST_EMITTER,
  STARDUST_ROLES,
  STARDUST_SIM,
  STARDUST_STATE_STRIDE,
  stardustAdvance,
  stardustEmitterAlphas,
  stardustEmitterFrames,
  stardustInit,
  stardustLayout,
  stardustMorph,
  stardustShapeFrame,
  stardustShapeFrameVelocity,
  stardustStepFlags,
  stardustTapBurst,
  type StardustLayout,
  type StardustSegment,
  type StardustTier,
} from '../../config/stardustSim';

/** What the device offers the stardust: float or half-float render targets, or nothing (closed form). */
export interface StardustGpuProbe {
  type: THREE.TextureDataType | null;
  reason: string;
}

/**
 * Debug switches (window.__MOUTHLIFE_DEBUG__.stardust): never the GPU, or latch partway through a
 * show (show seconds); `status` says what the last show chose and whether it latched.
 */
export const stardustDebug: {
  forceClosedForm: boolean;
  latchAfterSec: number;
  status: { backend: string; tier: string | null; motes: number; reason: string } | null;
} = { forceClosedForm: false, latchAfterSec: -1, status: null };

/**
 * Probes the finale's own renderer: WebGL2, vertex texture reads, a renderable float (else
 * half-float) RGBA target that is framebuffer-complete, and a shader that writes to it and reads
 * back what it wrote. Runs once, before the show.
 */
export function probeStardustGpu(renderer: THREE.WebGLRenderer): StardustGpuProbe {
  if (stardustDebug.forceClosedForm) return { type: null, reason: 'forced' };
  const gl = renderer.getContext();
  if (typeof WebGL2RenderingContext === 'undefined' || !(gl instanceof WebGL2RenderingContext)) return { type: null, reason: 'no WebGL2' };
  if (renderer.capabilities.maxVertexTextures < 8) return { type: null, reason: 'no vertex textures' };
  const float = gl.getExtension('EXT_color_buffer_float');
  const half = float ? null : gl.getExtension('EXT_color_buffer_half_float');
  const type = float ? THREE.FloatType : half ? THREE.HalfFloatType : null;
  if (type === null) return { type: null, reason: 'no float targets' };
  const rt = new THREE.WebGLRenderTarget(4, 1, { type, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'void main() { gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
    fragmentShader: 'void main() { gl_FragColor = vec4(1.25, -2.5, 0.375, 3.0); }',
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
  scene.add(quad);
  const prev = renderer.getRenderTarget();
  let reason = '';
  try {
    renderer.setRenderTarget(rt);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) reason = 'framebuffer incomplete';
    else {
      renderer.render(scene, cam);
      const out = type === THREE.FloatType ? new Float32Array(16) : new Uint16Array(16);
      renderer.readRenderTargetPixels(rt, 0, 0, 4, 1, out);
      const v = (i: number): number => (type === THREE.FloatType ? (out as Float32Array)[i] : THREE.DataUtils.fromHalfFloat((out as Uint16Array)[i]));
      if (Math.abs(v(0) - 1.25) > 1e-3 || Math.abs(v(1) + 2.5) > 1e-3 || Math.abs(v(2) - 0.375) > 1e-3) reason = 'readback mismatch';
    }
  } catch (err) {
    reason = `probe threw: ${String(err)}`;
  } finally {
    renderer.setRenderTarget(prev);
    rt.dispose();
    mat.dispose();
    quad.geometry.dispose();
  }
  return reason ? { type: null, reason } : { type, reason: type === THREE.FloatType ? 'float' : 'half float' };
}

// ---------------------------------------------------------------------------------- the shaders

const f = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(v));

const PROXIES = STARDUST_SIM.proxies;
const C = STARDUST_SIM.curl;
const T = STARDUST_SIM.touch;
const S = STARDUST_SIM;

/** The step, the same law in the same order as stardustStep (and the Metal kernel). */
const STEP_GLSL = /* glsl */ `
  uniform sampler2D tA;
  uniform sampler2D tB;
  uniform sampler2D tC;
  uniform float uT0;
  uniform vec4 uMorph;
  uniform vec3 uShapeC;
  uniform vec3 uShapeR;
  uniform vec3 uShapeU;
  uniform vec3 uShapeCv;
  uniform vec3 uShapeRv;
  uniform vec3 uShapeUv;
  uniform vec4 uTouch0;
  uniform vec4 uTouch1;
  uniform vec4 uTouch2;
  uniform vec4 uEmitter[8];
  uniform vec4 uRole[8];
  uniform vec4 uFlags[8];
  uniform float uJoined[8];

  vec4 proxy(vec3 q) {
    float best = 1e9;
    vec3 bn = vec3(0.0, 0.0, 1.0);
    ${PROXIES.map(
      (p) => `{
      vec3 r = vec3(${f(p.r[0])}, ${f(p.r[1])}, ${f(p.r[2])});
      vec3 a = (q - vec3(${f(p.c[0])}, ${f(p.c[1])}, ${f(p.c[2])})) / r;
      vec3 b = a / r;
      float k0 = length(a);
      float k1 = length(b);
      float d = k1 < 1e-6 ? -${f(Math.min(p.r[0], p.r[1], p.r[2]))} : k0 * (k0 - 1.0) / k1;
      vec3 n = k1 < 1e-6 ? vec3(0.0, 0.0, 1.0) : b / k1;
      if (d < best) { best = d; bn = n; }
    }`
    ).join('\n    ')}
    return vec4(best, bn);
  }

  vec3 curl(vec3 q, float t) {
    vec3 c = vec3(0.0);
    ${[0, 1]
      .map((o) => {
        const af = f(C.amp[o] * C.freq[o]);
        const fr = f(C.freq[o]);
        const w = f(C.rate[o]);
        const p = C.phase[o].map(f);
        return `c.x += ${af} * (-sin(${fr} * q.y + ${p[5]}) - cos(${fr} * q.z + ${w} * t + ${p[2]}));
    c.y += ${af} * (-sin(${fr} * q.z + ${p[1]}) - cos(${fr} * q.x + ${w} * t + ${p[4]}));
    c.z += ${af} * (-sin(${fr} * q.x + ${p[3]}) - cos(${fr} * q.y + ${w} * t + ${p[0]}));`;
      })
      .join('\n    ')}
    return c;
  }

  vec3 touchAccel(vec3 q, vec3 w) {
    bool pressed = uTouch0.w > 0.5;
    float burst = uTouch1.w;
    if (!pressed && burst <= 0.0) return vec3(0.0);
    vec3 p = q - uTouch0.xyz;
    vec3 rv = p - uTouch1.xyz * dot(p, uTouch1.xyz);
    float r = length(rv);
    float inv = r > 1e-5 ? 1.0 / r : 0.0;
    vec3 a = vec3(0.0);
    if (pressed) {
      if (r < ${f(T.repelRadius)}) { float k = 1.0 - (r / ${f(T.repelRadius)}) * (r / ${f(T.repelRadius)}); a += rv * (${f(T.repel)} * k * k * inv); }
      if (r < ${f(T.dragRadius)}) { float k = 1.0 - (r / ${f(T.dragRadius)}) * (r / ${f(T.dragRadius)}); a += (uTouch2.xyz - w) * (${f(T.drag)} * k * k); }
    }
    if (burst > 0.0 && r < ${f(T.burstRadius)}) {
      float k = 1.0 - (r / ${f(T.burstRadius)}) * (r / ${f(T.burstRadius)});
      a += rv * (${f(T.burst)} * burst * k * k * inv);
    }
    float m = length(a);
    return m > ${f(T.maxAccel)} ? a * (${f(T.maxAccel)} / m) : a;
  }

  // One step for the mote at uv: p, v in its emitter's units, e its emitter.
  void stepMote(vec2 uv, inout vec3 p, inout vec3 v, inout float ef) {
    vec4 A = texture2D(tA, uv);
    vec4 B = texture2D(tB, uv);
    int e = int(ef + 0.5);
    int home = int(B.y + 0.5);
    int want = (B.z >= 0.0 && uJoined[home] > 0.5) ? int(B.z + 0.5) : home;
    if (want != e) {
      float s0 = uEmitter[e].w;
      float s1 = uEmitter[want].w;
      p = (uEmitter[e].xyz + p * s0 - uEmitter[want].xyz) / s1;
      v *= s0 / s1;
      e = want;
    }
    vec3 c = uEmitter[e].xyz;
    float sc = uEmitter[e].w;
    vec4 role = uRole[e];
    vec4 flags = uFlags[e];
    vec3 q = c + p * sc;
    float R = role.x + (role.y - role.x) * A.w;
    vec4 near = (flags.x > 0.5 || flags.y > 0.5) ? proxy(q) : vec4(1e9, 0.0, 0.0, 1.0);
    vec3 n;
    float off;
    if (flags.x < 0.5) {
      float d = length(p);
      n = d > 1e-6 ? p / d : vec3(1.0, 0.0, 0.0);
      off = d - R;
    } else {
      n = near.yzw;
      off = (near.x - R) / sc;
    }
    if (flags.z > 0.5) v += n * ${f(S.seat)};
    float vn = dot(v, n);
    vec3 a = n * (-${f(S.shellK)} * off) - n * (${f(S.shellDamping)} * vn);
    vec3 tg = cross(A.xyz, n);
    float tl = length(tg);
    bool swims = tl > 1e-3;
    if (swims) {
      tg /= tl;
      float target = (role.w - (role.w - role.z) * A.w) * B.x;
      a += tg * (${f(S.orbitK)} * (target - dot(v, tg)));
    }
    a += curl(q, uT0) - v * ${f(S.damping)};
    a += touchAccel(q, v * sc) / sc;
    float mo = uMorph.x;
    if (e == int(uMorph.z + 0.5) && mo > 0.0) {
      vec4 Cc = texture2D(tC, uv);
      vec2 sh = uMorph.y > 0.5 ? Cc.zw : Cc.xy;
      vec3 g = uShapeC + uShapeR * sh.x + uShapeU * sh.y;
      vec3 gv = uShapeCv + uShapeRv * sh.x + uShapeUv * sh.y;
      vec3 mm = ((g - q) * ${f(S.morphK)} + (gv - v * sc) * ${f(S.morphDamping)}) / sc;
      if (flags.y > 0.5 && near.x < ${f(S.keepOutMargin + S.slideBand)}) {
        float inward = dot(mm, near.yzw);
        if (inward < 0.0) {
          float mag = length(mm);
          vec3 side = mm - near.yzw * inward;
          float sl = length(side);
          if (sl > 1e-4) side *= mag / sl;
          else if (swims) side = tg * mag;
          mm = side;
        }
      }
      a = a * (1.0 - mo) + mm * mo;
    }
    v += a * ${f(S.dt)};
    float speed = length(v) * sc;
    if (speed > ${f(S.maxSpeed)}) v *= ${f(S.maxSpeed)} / speed;
    p += v * ${f(S.dt)};
    if (flags.y > 0.5) {
      vec3 wq = c + p * sc;
      vec4 pr = proxy(wq);
      if (pr.x < ${f(S.keepOutMargin)}) {
        float corr = min(${f(S.keepOutMargin)} - pr.x, ${f(S.keepOutMaxCorrection)});
        p = (wq + pr.yzw * corr - c) / sc;
        float inward = dot(v, pr.yzw);
        if (inward < 0.0) v -= pr.yzw * inward;
      }
    }
    float r = length(p);
    if (r > ${f(S.maxRadius)}) {
      p *= ${f(S.maxRadius)} / r;
      float outward = dot(v, p) / ${f(S.maxRadius)};
      if (outward > 0.0) v -= p * (outward / ${f(S.maxRadius)});
    }
    ef = float(e);
  }
`;

const POS_FRAG = /* glsl */ `
  ${STEP_GLSL}
  void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec4 P = texture2D(texturePos, uv);
    vec4 V = texture2D(textureVel, uv);
    vec3 p = P.xyz;
    vec3 v = V.xyz;
    float e = P.w;
    stepMote(uv, p, v, e);
    gl_FragColor = vec4(p, e);
  }
`;

const VEL_FRAG = /* glsl */ `
  ${STEP_GLSL}
  void main() {
    vec2 uv = gl_FragCoord.xy / resolution.xy;
    vec4 P = texture2D(texturePos, uv);
    vec4 V = texture2D(textureVel, uv);
    vec3 p = P.xyz;
    vec3 v = V.xyz;
    float e = P.w;
    stepMote(uv, p, v, e);
    gl_FragColor = vec4(v, 0.0);
  }
`;

/** Draws each mote between the last two steps, in the molar's frame (the points take its pose). */
const DRAW_VERT = /* glsl */ `
  attribute vec2 aRef;
  uniform sampler2D tPos;
  uniform sampler2D tVel;
  uniform sampler2D tInit;
  uniform sampler2D tB;
  uniform sampler2D tC;
  uniform sampler2D tD;
  uniform sampler2D tE;
  uniform sampler2D tF;
  uniform vec4 uEmitter[8];
  uniform float uAlpha[8];
  uniform float uInterp;
  uniform float uTwinkle;
  uniform float uRm;
  uniform vec4 uMorph;
  uniform vec3 uShapeC;
  uniform vec3 uShapeR;
  uniform vec3 uShapeU;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    bool still = uRm > 0.5;
    vec4 P = still ? texture2D(tInit, aRef) : texture2D(tPos, aRef);
    vec3 V = still ? vec3(0.0) : texture2D(tVel, aRef).xyz;
    int e = int(P.w + 0.5);
    vec3 q = uEmitter[e].xyz + (P.xyz + V * (${f(S.dt)} * (uInterp - 1.0))) * uEmitter[e].w;
    vec4 B = texture2D(tB, aRef);
    vec4 D = texture2D(tD, aRef);
    vec4 E = texture2D(tE, aRef);
    vec4 F = texture2D(tF, aRef);
    int home = int(B.y + 0.5);
    float s = sin(${f(STARDUST.twinkleRate)} * uTwinkle + F.w);
    float a = uAlpha[home] * E.w * (0.55 + 0.45 * s * s);
    bool shaped = e == int(uMorph.z + 0.5);
    float m = uMorph.x;
    vec3 shapeColor = uMorph.y > 0.5 ? F.rgb : E.rgb;
    vec3 color = D.rgb;
    float grow = 1.0;
    if (still && shaped) {
      // Reduce Motion: fade out where it rests, then in at its place in the shape (never flying)
      if (m >= 0.5) {
        vec4 Cc = texture2D(tC, aRef);
        vec2 sh = uMorph.y > 0.5 ? Cc.zw : Cc.xy;
        q = uShapeC + uShapeR * sh.x + uShapeU * sh.y;
        a *= 2.0 * m - 1.0;
        color = mix(D.rgb, shapeColor, ${f(S.shapeTint)});
        grow = 1.0 + ${f(S.shapeGrow)};
      } else {
        a *= home == ${STARDUST_EMITTER.shape} ? 0.0 : 1.0 - 2.0 * m;
      }
    } else if (shaped) {
      color = mix(D.rgb, shapeColor, ${f(S.shapeTint)} * m);
      grow = 1.0 + ${f(S.shapeGrow)} * m;
    }
    vec4 mv = modelViewMatrix * vec4(q, 1.0);
    vColor = color;
    vAlpha = a;
    float objScale = length(modelMatrix[0].xyz);
    gl_PointSize = a < 0.004 ? 0.0 : max(1.0, D.w * grow * ${f(2 * STARDUST.moteSize)} * objScale * uScale / max(0.3, -mv.z));
    gl_Position = projectionMatrix * mv;
  }
`;

const DRAW_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0 || vAlpha < 0.004) discard;
    float glow = 1.0 - smoothstep(0.0, 1.0, r);
    float core = 1.0 - smoothstep(0.0, 0.3, r);
    gl_FragColor = vec4(vColor * (0.45 * glow * glow + 0.9 * core) * vAlpha, 1.0);
    #include <colorspace_fragment>
  }
`;

// ---------------------------------------------------------------------------------- one part's simulation

/** Texture width for the mote grid (a mote per texel). */
const GRID_W = 32;

/** The touch record handed in each frame (stardustTouchAccel's layout): ray, active, tap time, velocity. */
export type StardustTouch = Float64Array;

/**
 * One part of a show's stardust on the GPU. Everything is made in the constructor; a frame sets
 * uniforms, runs at most two steps and draws. dispose() frees every texture, target and material.
 */
export class FinaleStardustGpu {
  readonly points: THREE.Points;
  readonly layout: StardustLayout;
  readonly count: number;
  /** False if the warm-up failed (the caller keeps the closed-form swarm). */
  ok = false;
  private readonly gpu: GPUComputationRenderer;
  private readonly posVar: Variable;
  private readonly velVar: Variable;
  private readonly textures: THREE.DataTexture[] = [];
  private readonly drawMat: THREE.ShaderMaterial;
  private readonly initPos: THREE.DataTexture;
  private readonly initVel: THREE.DataTexture;
  private readonly computeUniforms: Record<string, THREE.IUniform>[] = [];
  private readonly drawUniforms: Record<string, THREE.IUniform>;
  private readonly frames = new Float64Array(STARDUST_EMITTER.count * 4);
  private readonly alphas = new Float64Array(STARDUST_EMITTER.count);
  private readonly shapeFrame = new Float64Array(9);
  private readonly shapeVel = new Float64Array(9);
  private readonly flags = new Float64Array(STARDUST_EMITTER.count * 2);
  private readonly morphNow = { amount: 0, shape: 0 };
  private readonly advanceNow = { steps: 0, simT: 0, alpha: 0 };
  private simT = 0;
  private started = false;
  private readonly activeFrom: number;
  /** Milliseconds the last frame's own update took (for the test diary). */
  lastWorkMs = 0;
  /** Reduce Motion as of the last frame: switched off mid-show, the motes start from where they rest now. */
  private wasReduced: boolean;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    readonly segment: StardustSegment,
    private readonly worldIndex: number,
    private readonly finishes: readonly MolarFinish[],
    private reducedMotion: boolean,
    readonly tier: StardustTier,
    type: THREE.TextureDataType,
    pointScale: { value: number },
    camera: THREE.Camera,
    signIndex?: number
  ) {
    const L = stardustLayout(segment, worldIndex, finishes, tier, signIndex);
    this.layout = L;
    this.wasReduced = reducedMotion;
    this.activeFrom = segment === 'city' ? FINALE_TIMES.meet - 1 : 0;
    this.count = L.count;
    const H = Math.max(1, Math.ceil(L.count / GRID_W));
    this.gpu = new GPUComputationRenderer(GRID_W, H, renderer);
    this.gpu.setDataType(type);
    // anything made below is freed if a later step throws
    let built = false;
    try {
    const tex = (fill: (k: number, out: Float32Array, o: number) => void): THREE.DataTexture => {
      const data = new Float32Array(GRID_W * H * 4);
      for (let k = 0; k < L.count; k++) fill(k, data, k * 4);
      const t = new THREE.DataTexture(data, GRID_W, H, THREE.RGBAFormat, THREE.FloatType);
      t.needsUpdate = true;
      this.textures.push(t);
      return t;
    };
    const lin = new THREE.Color();
    const color = (hex: number, out: Float32Array, o: number): void => {
      lin.setHex(hex);
      out[o] = lin.r;
      out[o + 1] = lin.g;
      out[o + 2] = lin.b;
    };
    const tA = tex((k, d, o) => {
      d[o] = L.axis[k * 3];
      d[o + 1] = L.axis[k * 3 + 1];
      d[o + 2] = L.axis[k * 3 + 2];
      d[o + 3] = L.u1[k];
    });
    const tB = tex((k, d, o) => {
      d[o] = L.speed[k];
      d[o + 1] = L.home[k];
      d[o + 2] = L.join[k];
      d[o + 3] = L.joinCue[k];
    });
    const tC = tex((k, d, o) => {
      d[o] = L.shape0[k * 2];
      d[o + 1] = L.shape0[k * 2 + 1];
      d[o + 2] = L.shape1[k * 2];
      d[o + 3] = L.shape1[k * 2 + 1];
    });
    const tD = tex((k, d, o) => {
      color(STARDUST.colors[L.tint[k]], d, o);
      d[o + 3] = L.size[k];
    });
    const tE = tex((k, d, o) => {
      color(L.shapeColor0[k], d, o);
      d[o + 3] = L.alpha[k];
    });
    const tF = tex((k, d, o) => {
      color(L.shapeColor1[k], d, o);
      d[o + 3] = L.twinkle[k];
    });
    // the resting pose: where the motes start, and where they stay under Reduce Motion
    this.initPos = tex(() => undefined);
    this.initVel = tex(() => undefined);
    this.posVar = this.gpu.addVariable('texturePos', POS_FRAG, this.initPos);
    this.velVar = this.gpu.addVariable('textureVel', VEL_FRAG, this.initVel);
    this.gpu.setVariableDependencies(this.posVar, [this.posVar, this.velVar]);
    this.gpu.setVariableDependencies(this.velVar, [this.posVar, this.velVar]);
    for (const v of [this.posVar, this.velVar]) {
      const u = v.material.uniforms;
      u.tA = { value: tA };
      u.tB = { value: tB };
      u.tC = { value: tC };
      u.uT0 = { value: 0 };
      u.uMorph = { value: new THREE.Vector4(0, 0, L.morphEmitter, 0) };
      for (const k of ['uShapeC', 'uShapeR', 'uShapeU', 'uShapeCv', 'uShapeRv', 'uShapeUv']) u[k] = { value: new THREE.Vector3() };
      u.uTouch0 = { value: new THREE.Vector4() };
      u.uTouch1 = { value: new THREE.Vector4(0, 0, 1, 0) };
      u.uTouch2 = { value: new THREE.Vector4() };
      u.uEmitter = { value: Array.from({ length: STARDUST_EMITTER.count }, () => new THREE.Vector4(0, 0, 0, 1)) };
      u.uRole = {
        value: Array.from({ length: STARDUST_EMITTER.count }, (_, e) => {
          const r = STARDUST_ROLES[Math.max(0, L.roles[e])];
          return new THREE.Vector4(r.rMin, r.rMax, r.sMin, r.sMax);
        }),
      };
      u.uFlags = {
        value: Array.from({ length: STARDUST_EMITTER.count }, (_, e) => new THREE.Vector4(STARDUST_ROLES[Math.max(0, L.roles[e])].kind, L.keepOut[e], 0, 0)),
      };
      u.uJoined = { value: new Array<number>(STARDUST_EMITTER.count).fill(0) };
      this.computeUniforms.push(u);
    }
    const err = this.gpu.init();
    if (err) throw new Error(err);

    // the points: one per mote, each finding its texel
    const ref = new Float32Array(L.count * 2);
    for (let k = 0; k < L.count; k++) {
      ref[k * 2] = ((k % GRID_W) + 0.5) / GRID_W;
      ref[k * 2 + 1] = (Math.floor(k / GRID_W) + 0.5) / H;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(L.count * 3), 3));
    geo.setAttribute('aRef', new THREE.BufferAttribute(ref, 2));
    this.drawUniforms = {
      tPos: { value: null },
      tVel: { value: null },
      tInit: { value: this.initPos },
      tB: { value: tB },
      tC: { value: tC },
      tD: { value: tD },
      tE: { value: tE },
      tF: { value: tF },
      uEmitter: { value: Array.from({ length: STARDUST_EMITTER.count }, () => new THREE.Vector4(0, 0, 0, 1)) },
      uAlpha: { value: new Array<number>(STARDUST_EMITTER.count).fill(0) },
      uInterp: { value: 1 },
      uTwinkle: { value: 0 },
      uRm: { value: 0 },
      uMorph: { value: new THREE.Vector4(0, 0, L.morphEmitter, 0) },
      uShapeC: { value: new THREE.Vector3() },
      uShapeR: { value: new THREE.Vector3() },
      uShapeU: { value: new THREE.Vector3() },
      uScale: pointScale,
    };
    this.drawMat = new THREE.ShaderMaterial({
      vertexShader: DRAW_VERT,
      fragmentShader: DRAW_FRAG,
      uniforms: this.drawUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.drawMat);
    this.points.frustumCulled = false;
    this.points.matrixAutoUpdate = false;
    this.points.renderOrder = 9;
    this.points.visible = false;

    // warm up: the resting pose, one step (the compute shaders compile), the draw shader compiled,
    // and a readback that the step gave finite places within reach
    this.reset(0);
    this.ok = this.smokeTest(camera);
    built = true;
    } finally {
      if (!built) this.freeAll();
    }
  }

  /** Starts (or restarts) the simulation at show time t, from the seeded resting pose. */
  reset(t: number): void {
    const L = this.layout;
    const state = new Float64Array(L.count * STARDUST_STATE_STRIDE);
    stardustInit(L, t, state);
    const pos = this.initPos.image.data as Float32Array;
    const vel = this.initVel.image.data as Float32Array;
    for (let k = 0; k < L.count; k++) {
      const o = k * STARDUST_STATE_STRIDE;
      pos.set([state[o], state[o + 1], state[o + 2], state[o + 3]], k * 4);
      vel.set([state[o + 4], state[o + 5], state[o + 6], 0], k * 4);
    }
    this.initPos.needsUpdate = true;
    this.initVel.needsUpdate = true;
    for (const v of [this.posVar, this.velVar]) {
      this.gpu.renderTexture(v.initialValueTexture, v.renderTargets[0]);
      this.gpu.renderTexture(v.initialValueTexture, v.renderTargets[1]);
    }
    this.simT = t;
    this.started = true;
  }

  private smokeTest(camera: THREE.Camera): boolean {
    try {
      this.setUniforms(this.segment === 'city' ? 17 : 40, 1, null, 0);
      this.gpu.compute();
      const rt = this.gpu.getCurrentRenderTarget(this.posVar);
      const n = Math.min(4, this.count);
      const half = rt.texture.type === THREE.HalfFloatType;
      const out = half ? new Uint16Array(n * 4) : new Float32Array(n * 4);
      this.renderer.readRenderTargetPixels(rt, 0, 0, n, 1, out);
      for (let i = 0; i < n * 4; i++) {
        const v = half ? THREE.DataUtils.fromHalfFloat((out as Uint16Array)[i]) : (out as Float32Array)[i];
        if (!Number.isFinite(v) || Math.abs(v) > STARDUST_SIM.maxRadius + 8) return false;
      }
      // Render once into a 1x1 target so Three.js invokes WebGLProgram.onFirstUse() and onShaderError
      // while stardustCompiling is still true (compile() alone defers link checks until first draw).
      const scene = new THREE.Scene();
      const dot = new THREE.WebGLRenderTarget(1, 1);
      const prevTarget = this.renderer.getRenderTarget();
      const wasCulled = this.points.frustumCulled;
      this.points.visible = true;
      this.points.frustumCulled = false;
      scene.add(this.points);
      try {
        // The show draws to the canvas, and Three.js keys a program on the target's colour space and
        // tone mapping, so the 1x1 draw below builds a different program from the show's. Compile the
        // canvas one here as well, or the show's first frame stalls while it is built.
        this.renderer.setRenderTarget(null);
        this.renderer.compile(scene, camera);
        this.renderer.setRenderTarget(dot);
        this.renderer.render(scene, camera);
      } finally {
        this.renderer.setRenderTarget(prevTarget);
        scene.remove(this.points);
        this.points.frustumCulled = wasCulled;
        this.points.visible = false;
        dot.dispose();
      }
      this.reset(0);
      return true;
    } catch (err) {
      console.warn('[finale] GPU stardust failed its warm-up; keeping the closed-form swarm', err);
      return false;
    }
  }

  /** Follows a Reduce Motion change mid-show: the motes stop where they rest. */
  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  private setUniforms(t: number, steps: number, touch: StardustTouch | null, stepT: number): void {
    const L = this.layout;
    const rm = this.reducedMotion;
    stardustEmitterFrames(this.segment, t, this.worldIndex, rm, this.frames);
    stardustMorph(this.segment, t, this.morphNow);
    // where the shape stands matters only while one forms (both passes ignore it at 0)
    if (this.morphNow.amount > 0) {
      stardustShapeFrame(this.segment, t, rm, this.shapeFrame);
      if (steps > 0) stardustShapeFrameVelocity(this.segment, t, rm, this.shapeVel);
    }
    for (let i = 0; i < this.computeUniforms.length; i++) {
      const u = this.computeUniforms[i];
      const em = u.uEmitter.value as THREE.Vector4[];
      for (let e = 0; e < STARDUST_EMITTER.count; e++) em[e].set(this.frames[e * 4], this.frames[e * 4 + 1], this.frames[e * 4 + 2], this.frames[e * 4 + 3]);
      (u.uMorph.value as THREE.Vector4).set(this.morphNow.amount, this.morphNow.shape, L.morphEmitter, 0);
      (u.uShapeC.value as THREE.Vector3).fromArray(this.shapeFrame, 0);
      (u.uShapeR.value as THREE.Vector3).fromArray(this.shapeFrame, 3);
      (u.uShapeU.value as THREE.Vector3).fromArray(this.shapeFrame, 6);
      (u.uShapeCv.value as THREE.Vector3).fromArray(this.shapeVel, 0);
      (u.uShapeRv.value as THREE.Vector3).fromArray(this.shapeVel, 3);
      (u.uShapeUv.value as THREE.Vector3).fromArray(this.shapeVel, 6);
      if (touch) {
        (u.uTouch0.value as THREE.Vector4).set(touch[0], touch[1], touch[2], touch[3]);
        (u.uTouch1.value as THREE.Vector4).set(touch[4], touch[5], touch[6], stardustTapBurst(stepT, touch[7]));
        (u.uTouch2.value as THREE.Vector4).set(touch[8], touch[9], touch[10], 0);
      } else {
        (u.uTouch0.value as THREE.Vector4).set(0, 0, 0, 0);
        (u.uTouch1.value as THREE.Vector4).set(0, 0, 1, 0);
      }
    }
  }

  private setStep(t0: number, touch: StardustTouch | null): void {
    stardustStepFlags(this.layout, t0, this.flags);
    for (let i = 0; i < this.computeUniforms.length; i++) {
      const u = this.computeUniforms[i];
      u.uT0.value = t0;
      const fl = u.uFlags.value as THREE.Vector4[];
      const jn = u.uJoined.value as number[];
      for (let e = 0; e < STARDUST_EMITTER.count; e++) {
        fl[e].z = this.flags[e];
        jn[e] = this.flags[STARDUST_EMITTER.count + e];
      }
      if (touch) (u.uTouch1.value as THREE.Vector4).w = stardustTapBurst(t0, touch[7]);
    }
  }

  /**
   * One frame at show time t of this part: up to two steps, then the drawing's uniforms. `pose` is
   * the molar's world matrix (the points take it); `touch` the finger's record (or null).
   */
  frame(t: number, pose: THREE.Matrix4, touch: StardustTouch | null): void {
    const begin = performance.now();
    const L = this.layout;
    // Reduce Motion switched off mid-show: start swimming from where they rest now, not from the start
    if (!this.started || t < this.simT - 0.25 || (this.wasReduced && !this.reducedMotion)) this.reset(t);
    this.wasReduced = this.reducedMotion;
    // nothing to dispatch before the part's stardust first shows (a second before the prize is
    // taken, or the ending's start): the motes wait at rest
    if (t < this.activeFrom) this.simT = t;
    const adv = stardustAdvance(this.simT, t, this.reducedMotion, this.advanceNow);
    this.setUniforms(t, adv.steps, touch, adv.simT);
    for (let s = 0; s < adv.steps; s++) {
      this.setStep(adv.simT + s * STARDUST_SIM.dt, touch);
      this.gpu.compute();
    }
    if (!this.reducedMotion) this.simT = adv.simT + adv.steps * STARDUST_SIM.dt;
    stardustEmitterAlphas(this.segment, t, this.worldIndex, this.finishes, this.reducedMotion, this.alphas);
    const d = this.drawUniforms;
    d.tPos.value = this.gpu.getCurrentRenderTarget(this.posVar).texture;
    d.tVel.value = this.gpu.getCurrentRenderTarget(this.velVar).texture;
    const em = d.uEmitter.value as THREE.Vector4[];
    for (let e = 0; e < STARDUST_EMITTER.count; e++) em[e].set(this.frames[e * 4], this.frames[e * 4 + 1], this.frames[e * 4 + 2], this.frames[e * 4 + 3]);
    const al = d.uAlpha.value as number[];
    let any = 0;
    for (let e = 0; e < STARDUST_EMITTER.count; e++) {
      al[e] = this.alphas[e];
      any = Math.max(any, this.alphas[e]);
    }
    d.uInterp.value = adv.alpha;
    d.uTwinkle.value = this.reducedMotion ? STARDUST.stillTime : t;
    d.uRm.value = this.reducedMotion ? 1 : 0;
    (d.uMorph.value as THREE.Vector4).set(this.morphNow.amount, this.morphNow.shape, L.morphEmitter, 0);
    (d.uShapeC.value as THREE.Vector3).fromArray(this.shapeFrame, 0);
    (d.uShapeR.value as THREE.Vector3).fromArray(this.shapeFrame, 3);
    (d.uShapeU.value as THREE.Vector3).fromArray(this.shapeFrame, 6);
    this.points.matrix.copy(pose);
    this.points.matrixWorldNeedsUpdate = true;
    this.points.visible = any > 0.004;
    this.lastWorkMs = performance.now() - begin;
  }

  hide(): void {
    this.points.visible = false;
  }

  dispose(): void {
    this.points.removeFromParent();
    this.points.geometry.dispose();
    this.drawMat.dispose();
    this.freeAll();
  }

  /** The textures, targets and compute materials (also for a constructor that throws part way). */
  private freeAll(): void {
    this.gpu.dispose();
    for (const t of this.textures) t.dispose();
    this.posVar?.material.dispose();
    this.velVar?.material.dispose();
  }
}
