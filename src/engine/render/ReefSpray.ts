// Five fans rise from each hot pool when the acid returns. One batch for
// the whole reef. The three districts can stop erupting independently.
import * as THREE from 'three';
import type { WorldCartridge } from '../types';
import { sampleTerrainHeight } from '../physics/CollisionSystem';
import { NO_SUN_SHADOW } from './SunShadowPass';

const VERT = /* glsl */ `
  attribute vec3 aLanding;
  attribute vec3 aDrop;
  attribute float aDistrict;
  uniform vec3 uAge;
  varying vec2 vCorner;
  varying float vFade;
  varying float vStream;
  void main() {
    float age = uAge[int(aDistrict)] - aDrop.x;
    float head = clamp(age / aDrop.y, 0.0, 1.0);
    float tail = clamp((age - 0.56) / aDrop.y, 0.0, 1.0);
    bool stream = aDrop.z < 0.0;
    float t = stream ? clamp(uv.y, tail, head) : head;
    float lift = 9.0 * aDrop.y * aDrop.y;
    vec3 p = mix(position, aLanding, t);
    p.y += lift * t * (1.0 - t);
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    if (stream) {
      // A tapered strip along the live part of the arc. Face the camera.
      vec3 tangent = aLanding - position;
      tangent.y += lift * (1.0 - 2.0 * t);
      vec2 dir = (modelViewMatrix * vec4(tangent, 0.0)).xy;
      vec2 across = vec2(-dir.y, dir.x) / max(length(dir), 0.01);
      float tip = smoothstep(0.0, 0.14, head - t);
      float root = smoothstep(0.0, 0.12, t - (age - 0.56) / aDrop.y);
      float width = -aDrop.z * (1.0 - 0.55 * t) * tip * root;
      view.xy += across * uv.x * width;
    } else {
      float life = smoothstep(0.0, 0.10, t) * (1.0 - smoothstep(0.80, 1.0, t));
      view.xy += uv * (life * aDrop.z);
    }
    gl_Position = projectionMatrix * view;
    // Fade before the spray reaches the top bar or thumbs.
    float screenY = gl_Position.y / max(gl_Position.w, 0.001);
    vFade = smoothstep(-0.64, -0.38, screenY) * (1.0 - smoothstep(0.56, 0.74, screenY));
    vCorner = vec2(uv.x, stream ? t : uv.y);
    vStream = stream ? 1.0 : 0.0;
  }
`;

const FRAG = /* glsl */ `
  uniform float uStrength;
  varying vec2 vCorner;
  varying float vFade;
  varying float vStream;
  void main() {
    vec2 q = vCorner;
    vec3 coral = vec3(1.0, 0.18, 0.34);
    float rim;
    vec3 c;
    if (vStream > 0.5) {
      rim = 0.8 * (1.0 - smoothstep(0.68, 1.0, abs(q.x)));
      c = mix(coral, vec3(1.0, 0.65, 0.24), smoothstep(0.05, 0.55, q.y));
      c = mix(c, vec3(1.0, 0.95, 0.82), 1.0 - smoothstep(0.06, 0.42, abs(q.x - 0.32)));
    } else {
      float r2 = dot(q, q);
      rim = 1.0 - smoothstep(0.55, 1.0, r2);
      vec2 shine = q - vec2(-0.29, 0.35);
      c = mix(coral, vec3(1.0, 0.89, 0.63), smoothstep(-0.65, 0.58, q.y));
      c = mix(c, vec3(1.0), 1.0 - smoothstep(0.03, 0.17, dot(shine, shine)));
    }
    gl_FragColor = vec4(c, rim * uStrength * vFade);
  }
`;

// Keep the middle open for the colony. Each stream breaks into
// droplets with different launch times, speeds and directions.
function sprayGeometry(city: WorldCartridge): THREE.BufferGeometry {
  const starts: number[] = [], ends: number[] = [], drops: number[] = [];
  const uv: number[] = [], districts: number[] = [], indices: number[] = [];
  for (const pool of city.erosionZones ?? []) {
    const { cx, cz, radius } = pool;
    const di = city.districts.findIndex(({ bounds: b }) =>
      cx >= b.minX && cx <= b.maxX && cz >= b.minZ && cz <= b.maxZ);
    if (di < 0 || di >= 3) continue;
    function point(angle: number, r: number) {
      const x = cx + Math.cos(angle) * r, z = cz + Math.sin(angle) * r;
      return [x, sampleTerrainHeight(city, x, z) + 0.04, z];
    }
    for (let i = 0; i < 5; ++i) {
      const angle = (i * 2 + 0.74) * Math.PI / 5;
      const delay = (i * 3 % 5) * 0.028;
      const duration = 0.86 - 0.075 * Math.sin(angle) - (i === 1 ? 0.16 : 0);
      const from = point(angle, 0.42 * radius);
      function vertex(to: number[], lag: number, life: number, size: number, u: number, v: number) {
        starts.push(...from);
        ends.push(...to);
        drops.push(delay + lag, life, size);
        districts.push(di);
        uv.push(u, v);
      }
      const end = point(angle, 0.88 * radius);
      for (let j = 0; j <= 16; ++j) {
        const b = districts.length;
        vertex(end, 0, duration, -0.145, -1, j / 16);
        vertex(end, 0, duration, -0.145, 1, j / 16);
        if (j > 0) indices.push(b - 2, b, b - 1, b - 1, b, b + 1);
      }
      for (let j = 0; j < 8; ++j) {
        const side = j % 2 ? -1 : 1;
        const to = point(angle + side * (0.11 + 0.045 * j), (j % 3 ? 0.79 : 0.94) * radius);
        const lag = j * 0.069;
        const life = duration * (j % 3 === 0 ? 1.06 : j % 3 === 1 ? 0.79 : 0.55);
        const size = j % 3 === 0 ? 0.115 : 0.076;
        const b = districts.length;
        vertex(to, lag, life, size, -1, -1);
        vertex(to, lag, life, size, 1, -1);
        vertex(to, lag, life, size, 1, 1);
        vertex(to, lag, life, size, -1, 1);
        indices.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(starts, 3));
  g.setAttribute('aLanding', new THREE.Float32BufferAttribute(ends, 3));
  g.setAttribute('aDrop', new THREE.Float32BufferAttribute(drops, 3));
  g.setAttribute('aDistrict', new THREE.Float32BufferAttribute(districts, 1));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeBoundingSphere();
  g.boundingSphere!.radius += 5;
  return g;
}

export class ReefSpray extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  constructor(city: WorldCartridge) {
    super(sprayGeometry(city), new THREE.ShaderMaterial({
      uniforms: { uAge: { value: new THREE.Vector3() }, uStrength: { value: 0 } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    }));
    this.name = 'reef-spray';
    this.userData[NO_SUN_SHADOW] = true;
    this.renderOrder = 3;
  }

  update(age: number, sealed: readonly boolean[], still: boolean): void {
    this.visible = age > 0 && age < 1.6 && !(sealed[0] && sealed[1] && sealed[2]);
    if (!this.visible) return;
    // Seals only accumulate during a dive. A district sealed in the same
    // step as a wash already has its jets switched off.
    const t = still ? 0.57 : age;
    this.material.uniforms.uAge.value.set(sealed[0] ? 0 : t, sealed[1] ? 0 : t, sealed[2] ? 0 : t);
    this.material.uniforms.uStrength.value = 0.95 * Math.min(1, age / 0.24, (1.6 - age) / 0.32);
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
