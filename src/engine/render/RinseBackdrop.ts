import * as THREE from 'three';
import { BRUSH_ALONG_FLOSS_BONUS_SEC, BRUSH_ALONG_TOTAL_SEC } from '../../config/gameConfig';
import { autoRinseSlosh } from '../../config/rinseVisuals';
import type { PacerVisualState } from './PacerPropRig';
import type { BrushCameraTarget } from './brushCamera';

const VERTEX = /* glsl */ `
  varying vec2 p;
  varying vec2 screen;
  varying float aspect;
  void main() {
    // Use the same optical centre as the mouth, including a side deck or a tall phone's timer.
    screen = uv;
    p = (position.xy + projectionMatrix[2].xy) * 0.5;
    aspect = projectionMatrix[1].y / projectionMatrix[0].x;
    p.x *= aspect;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

// Display-space colours like the finale sky. A single far-plane draw, after the opaque teeth.
// Polar repetition is confined to the last few seconds. No raymarch or render targets.
const FRAGMENT = /* glsl */ `
  varying vec2 p;
  varying vec2 screen;
  varying float aspect;
  uniform float time;
  uniform float slosh;
  uniform float drain;
  uniform float shine;
  uniform float points;
  uniform float fill;

  vec2 hash(vec2 cell) {
    vec3 q = fract(cell.xyx * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
  }
  mat2 turn(float a) {
    float c = cos(a), s = sin(a);
    return mat2(c, s, -s, c);
  }
  // A star of five points, one straight up; r reaches from the middle to a tip.
  float star(vec2 q, float r) {
    const vec2 k = vec2(.809017, -.587785);
    q.x = abs(q.x);
    q -= 2.0*max(dot(k, q), 0.0)*k;
    q -= 2.0*max(dot(vec2(-k.x, k.y), q), 0.0)*vec2(-k.x, k.y);
    q.x = abs(q.x);
    q.y -= r;
    vec2 side = .45*vec2(-k.y, k.x) - vec2(0.0, 1.0);
    float h = clamp(dot(q, side)/dot(side, side), 0.0, r);
    return 1.0 - smoothstep(-.12, .12, length(q - side*h) * sign(q.y*side.x - q.x*side.y));
  }
  // The tiny lights are round: too small to show points.
  float glint(vec2 q) {
    return 1.0 - smoothstep(.06, .5, length(q));
  }
  float bubbles(vec2 q) {
    vec2 seed = hash(floor(q));
    vec2 v = fract(q) - (.2 + .6 * seed);
    float size = .028 + .083 * seed.x * seed.x;
    v /= size;
    float r = length(v);
    float body = 1.0 - smoothstep(.84, 1.08, r);
    float rim = smoothstep(.55, .88, r) * (.53 + v.x * .28);
    float light = 1.0 - smoothstep(.08, .35, length(v - vec2(-.31, .43)));
    // Glints travel with the bubbles. Let a few catch the light at different times.
    float twinkle = smoothstep(.53, .98, sin(time*3.1 + seed.y*23.0));
    vec2 lit = (v - vec2(-.45, .61)) * .55;
    // five points on the large bubbles; on the small ones a dot
    float spark = (size > .06 ? star(lit, .7) : glint(lit)) * twinkle * smoothstep(.2,.8,seed.x);
    return body * (rim + light - .07) + spark * 1.35;
  }
  // The night sky's lights: the few large ones five-pointed, the rest round.
  float stars(vec2 q) {
    vec2 seed = hash(floor(q));
    vec2 v = fract(q) - (.19 + .62 * seed);
    float size = .025 + .15 * pow(seed.x, 6.0);
    return (size > .07 ? star(v / size, .62) : glint(v / size)) * (.4 + .6 * seed.y);
  }

  vec3 night(float r) {
    vec3 sky = vec3(.033,.041,.132) + vec3(.144,.078,.27)*exp(-r*4.9);
    sky += vec3(.71,.83,1.) * (stars(p*11.) + .44*stars(p*26.));
    return sky;
  }

  void main() {
    float d = smoothstep(.0, .96, drain);
    float r = length(p);
    if (drain >= 1.0) {
      // The water is gone. Skip all its shading for the rest of the summary.
      float a = atan(p.y, p.x + .000001);
      vec3 col = night(r) + vec3(.46,.32,.58)*exp(-11.*r)*(1.0-shine);
      // A warm central star and a daily constellation of miniature copies.
      vec2 v = p / (.043 + .022*shine);
      float s = star(v, .72);
      float sector = 6.2831853/points;
      float angle = sector * floor(a/sector+.5);
      vec2 local = turn(-angle)*v;
      // turned back, so each small star stands upright
      s += star(turn(angle)*(local - vec2(.83,0.)) * 4.7, .72);
      s += .73*glint((local - vec2(1.44,0.)) * 9.);
      col += shine * (vec3(1.,.79,.34)*s + vec3(.62,.28,.13)*exp(-r*19.));
      gl_FragColor = vec4(col, 1.0);
      return;
    }
    vec2 flow = p;
    if (drain > 0.0) {
      // The outer water starts moving first. Stretch the ribbons round the centre as it empties.
      flow = turn(d * (1.6 * log(.063 + r) - 2.2 * d)) * p * (1.0 + .95*d);
    }
    float t = time * 1.19;
    vec2 q = flow;
    q.x -= slosh * (.067 + .045 * cos(12.0*q.y)) + .012*sin(t*1.35 + q.y*23.0);
    q.y += .12 * slosh*q.x;
    // Broad rolling eddies, then shallow ripples carried by that same current.
    vec2 wave = q*10.4;
    wave += .65 * sin(wave.yx * 1.28 + vec2(t*.49, -t*.58));
    wave += .27 * sin(wave.yx * 2.14 - vec2(t*.35, t*.71));
    float crest = wave.y + .48 * sin(wave.x + t*.64) + .14 * wave.x;
    float depth = .5 + .5*cos(crest*1.57 + .6*sin(wave.x));
    float channel = depth + .13*sin(wave.x*1.84 + t*.68);
    // An open arc of liquid curls across the slower, deeper current. Vary both its thickness
    // and curvature, leaving the centre and parts of the silhouette clear.
    vec2 arc = flow - vec2(.048*slosh, .009*cos(t*.88));
    arc.x *= mix(.9, .385, smoothstep(.68, 1.6, aspect)*(1.0-d));
    float radius = length(arc);
    float ripple = sin(arc.x*40. + arc.y*13. + t*1.76);
    float bend = radius - .232 + .032*sin(arc.x*10. + t*1.26) + .007*ripple
                 + .002*sin(81.*arc.x - 3.*t + 23.*arc.y)*ripple;
    float width = .032 + .018*cos(arc.x*23. - t*1.34 + arc.y*12.) + .008*sin(wave.y*3.);
    float band = bend / width;
    float stream = smoothstep(-.16,.085,arc.x*sin(t*.86) + arc.y*.51 + .071);
    float skin = (1.0-smoothstep(.90,1.05,abs(band)))*stream;
    float ribbon = smoothstep(.12,.52,channel);
    vec3 water = mix(vec3(.012,.009,.046), vec3(.21,.045,.52)+vec3(.17,.05,.17)*depth, ribbon);
    water *= .42+.58*smoothstep(.02,.17,r);
    // A rounded glassy surface. Derivatives of its height supply a normal for the
    // travelling softbox reflection, the dark underside and the slim backlit rim.
    float body = sqrt(max(.0,1.0-band*band));
    float height = width*body*stream + .018*ribbon + .002*sin(bend*235. + wave.x*2.)*skin
                   + .0014*sin(bend*476. + wave.y*2.)*skin + .004*sin(crest*5.7)*ribbon;
    float pixel = max(fwidth(p.x), .00001);
    vec3 normal = normalize(vec3(-dFdx(height), -dFdy(height), pixel));
    float light = dot(normal, vec3(-.47,.74,.48));
    float fresnel = 1.0-normal.z;
    float glare = max(.0,dot(normal,vec3(-.28,.39,.876)));
    float edge = 1.0-smoothstep(.0,.09,abs(abs(band)-.91));
    vec3 liquid = mix(vec3(.16,.028,.34), vec3(.61,.285,.79), .52+.48*light);
    water = mix(water, liquid + .18*water, skin*.88);
    water += vec3(.42,.26,.56) * (fresnel + .59*edge*stream);
    water += vec3(.85,.76,.81) * (pow(glare, 46.) + .32*pow(glare, 9.)) * (.36+.64*skin);
    water += vec3(.17,.085,.13)*skin*(.52+.48*sin(band*6.+wave.x));
    water += vec3(.29,.15,.36) * (1.0-smoothstep(.0,.043,abs(channel-.43))) * (.4+.32*sin(wave.x));
    water *= 1.0 - .24 * smoothstep(.25,.78,length(screen-.5));

    vec2 drift = flow - vec2(.044*slosh + .007*sin(11.0*flow.y + t*1.65), 0.0);
    float air = bubbles(8.7*drift - vec2(.0, t*.49));
    air += .72*bubbles(14.0*drift - vec2(.21, t*.70));

    // A curling surface with a narrow, broken reflection on the light-facing lip.
    float surface = screen.y - mix(-.1, 1.26, fill) + .10 * slosh*p.x
                    + .019*sin(12.0*p.x + 1.28*t) + .009*sin(20.0*p.x - t*.86);
    float lip = 1.0-smoothstep(.0,.0038,abs(surface));
    water += air*vec3(.73,.84,1.0)*(1.0-smoothstep(-.015,.0,surface)*(1.0-d));
    water += vec3(.094,.071,.13) * exp(-abs(surface+.013)*48.0)*(1.0-d);
    water = mix(water, vec3(.018,.01,.066), smoothstep(-.005,.012,surface)*(1.0-d));
    water += (1.0-d)*vec3(.58,.52,.70)*(lip*(.45+.4*sin(wave.x*2.0)) + .21*exp(-abs(surface)*93.0));

    vec3 col = water;
    if (drain > 0.0) {
      float a = atan(p.y, p.x + .000001);
      float lr = log(max(.002, r));
      float spin = a + 1.18 * lr - 2.2*d;
      // Each halving of the radius repeats the folded spiral rosette, like the win sky.
      float petals = cos(5.0*spin + .44*sin(10.0*spin));
      float ring = fract((lr + .13*petals) * 1.442695 + 2.4*d);
      float filament = 1.0-smoothstep(.0,.095,abs(ring-.5));
      float ray = pow(.5 + .5*petals, 6.0);
      float curl = smoothstep(.0,.35,d) * (1.0-smoothstep(.18,.62,r));
      water += curl * (vec3(.18,.41,.57)*ray + vec3(.57,.42,.33)*filament) * (.51+.49*cos(r*28.0));
      float edge = mix(1.35,-.04,smoothstep(.29,1.0,drain)) * (.82+.13*petals);
      float pool = 1.0-smoothstep(edge-.027,edge+.027,r);
      float rim = 1.0-smoothstep(.0,.019,abs(r-edge));
      col = mix(night(r),water,pool) + vec3(.47,.5,.77)*rim;
      col += vec3(.46,.32,.58)*exp(-11.*r)*d;
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

export class RinseBackdrop {
  private readonly uniforms = {
    time: { value: 0 }, slosh: { value: 0 }, drain: { value: 0 },
    shine: { value: 0 }, points: { value: 6 }, fill: { value: 0 },
  };
  readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.uniforms,
    depthWrite: false, toneMapped: false,
  }));

  private untilDrawSec = 1 / 60;
  private lastDuration = 0;
  private drainOffset = 0;

  // Present the water at up to 60 Hz on touch displays. Carry fractional time across
  // callbacks so alternating short and long frames do not double the GPU work.
  shouldDraw(rawDt: number, touch: boolean): boolean {
    if (!this.mesh.visible || !touch || !(rawDt > 0)) {
      this.untilDrawSec = 1 / 60;
      return true;
    }
    this.untilDrawSec -= rawDt;
    if (this.untilDrawSec > .0005) return false;
    this.untilDrawSec = Math.max(0, this.untilDrawSec + 1 / 60);
    return true;
  }

  /** The canvas was just cleared (a resize): draw on the next callback, whatever the pace. */
  drawNext(): void {
    this.untilDrawSec = 0;
  }

  constructor() {
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 999;
  }

  update(dt: number, pacer: PacerVisualState | null, points: number, quiet: boolean): void {
    const u = this.uniforms;
    const rinse = pacer?.stage === 'mouthwashBonus';
    this.mesh.visible = rinse || points > 0;
    if (!this.mesh.visible) {
      u.time.value = u.drain.value = u.shine.value = u.slosh.value = u.fill.value = 0;
      this.lastDuration = this.drainOffset = 0;
      return;
    }
    if (!rinse) {
      u.drain.value = 1;
      u.points.value = points;
      u.shine.value = quiet ? 1 : Math.min(1, u.shine.value + dt / .85);
      return;
    }
    u.shine.value = 0;
    if (quiet) {
      u.time.value = u.slosh.value = u.drain.value = 0;
      this.lastDuration = this.drainOffset = 0;
      u.fill.value = 1;
      return;
    }
    if (pacer.paused) return;
    u.time.value += dt;
    u.fill.value = Math.max(u.fill.value, THREE.MathUtils.smootherstep(u.time.value, 0, 1.15));
    // The three coaching steps each last a third of the chosen rinse duration.
    const duration = 3 * (pacer.phaseDurationSec ?? 20);
    const elapsed = pacer.mouthwashProgress01 * duration;
    const hand = pacer.rinseHandheld01 ?? 0;
    const swing = autoRinseSlosh(BRUSH_ALONG_TOTAL_SEC + BRUSH_ALONG_FLOSS_BONUS_SEC + elapsed);
    const target = swing * (1 - hand) + hand * (pacer.rinseSlosh ?? 0);
    u.slosh.value += (target - u.slosh.value) * (1 - Math.exp(-10 * dt));

    // A length change preserves percentage, which can move the end by several seconds.
    // Ease the old picture into the new timeline without jumping the jaws or resetting the timer.
    const left = duration - elapsed;
    const drain = THREE.MathUtils.clamp(1 - left / 4.5, 0, 1);
    if (this.lastDuration && this.lastDuration !== duration) this.drainOffset = u.drain.value - drain;
    this.lastDuration = duration;
    this.drainOffset *= Math.exp(-dt * 6);
    u.drain.value = THREE.MathUtils.clamp(drain + this.drainOffset * Math.min(1, left / .45), 0, 1);
  }

  /** Leave space between the front teeth for the spiral. No camera animation under Reduce Motion. */
  frame(target: BrushCameraTarget, quiet: boolean): void {
    if (!this.mesh.visible || quiet) return;
    const open = THREE.MathUtils.smootherstep(this.uniforms.drain.value, 0, .55);
    target.upperJaw.offset.y += 1.42 * open;
    target.lowerJaw.offset.y -= 1.42 * open;
    target.distPortrait += 2.5 * open;
    target.distLandscape += 3.0 * open;
    target.yaw *= 1 - open;
    target.pitch *= 1 - open;
  }
}
