import * as THREE from 'three';
import { buildCutDiamondGeometry } from './cutDiamond';

/**
 * The flat game's stage trinkets, simple shapes built in code: a cut gem over a sleeping colony and for a beacon,
 * the clear lens of water in a spring, and a sagging, dripping strand of slime. The gem and the strand are drawn
 * on medium and ultra; low keeps the plain octahedron and capsule.
 */

export const SITE_GEM_RADIUS = 0.66;
export const BEACON_GEM_RADIUS = 0.72;

/** A plain shape with white vertex colours, so it can share a material that reads them. */
export function whitened(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3).fill(1), 3));
  return geometry;
}

/** The brilliant in neutral greys, so its instance colour alone says what it is. */
export function gemGeometry(radius: number): THREE.BufferGeometry {
  return buildCutDiamondGeometry(radius, true);
}

/**
 * A strand from x = -0.5 to 0.5 (the caller stretches it to the gap): thick at both ends, sagging in the middle,
 * with three drops hanging from it. The drops are narrow along x, as the stretch widens them.
 */
export function strandGeometry(): THREE.BufferGeometry {
  const sag = (t: number): number => 0.2 - 0.26 * Math.sin(Math.PI * t);
  const path = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => new THREE.Vector3(i / 8 - 0.5, sag(i / 8), 0)));
  const segments = 20;
  const sides = 8;
  const tube = new THREE.TubeGeometry(path, segments, 0.15, sides, false);
  const at = tube.getAttribute('position');
  const centre = new THREE.Vector3();
  const point = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    path.getPointAt(i / segments, centre);
    const thick = 1 - 0.48 * Math.sin((Math.PI * i) / segments);
    for (let j = 0; j <= sides; j++) {
      const v = i * (sides + 1) + j;
      point.fromBufferAttribute(at, v).sub(centre).multiplyScalar(thick).add(centre);
      at.setXYZ(v, point.x, point.y, point.z);
    }
  }
  tube.computeVertexNormals();
  const parts: THREE.BufferGeometry[] = [tube];
  for (const [t, size] of [[0.27, 0.8], [0.52, 1.15], [0.74, 0.65]]) {
    const profile = [[0, -1], [0.55, -0.8], [0.68, -0.45], [0.45, 0.05], [0.16, 0.6], [0.1, 1]].map(
      ([x, y]) => new THREE.Vector2(x, y)
    );
    const drop = new THREE.LatheGeometry(profile, 9);
    drop.scale(0.075 * size, 0.17 * size, 0.15 * size);
    drop.translate(t - 0.5, sag(t) - 0.17 * size - 0.02, 0);
    parts.push(drop);
  }
  const merged = new THREE.BufferGeometry();
  const positions: number[] = [];
  const normals: number[] = [];
  for (const part of parts) {
    const flat = part.toNonIndexed();
    positions.push(...flat.getAttribute('position').array);
    normals.push(...flat.getAttribute('normal').array);
    flat.dispose();
    part.dispose();
  }
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return merged;
}

/** A dome of water filling the spring's ring. */
export function lensGeometry(): THREE.BufferGeometry {
  return new THREE.SphereGeometry(0.72, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.46, 1);
}

/** Clear in the middle, bright at the rim, one small glint; blended over the floor, so it never glows white. */
export function lensMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vToEye;
      varying float vOut;
      void main() {
        vOut = length(position.xz) / 0.72;
        vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        // Right as they are: scale() in lensGeometry has already leaned them out for the flattened dome.
        vNormal = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
        vToEye = cameraPosition - wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vToEye;
      varying float vOut;
      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vToEye);
        float rim = smoothstep(0.62, 0.98, vOut);
        float glint = pow(max(dot(N, normalize(V + vec3(-0.3, 0.75, -0.25))), 0.0), 60.0);
        vec3 col = mix(vec3(0.03, 0.36, 0.56), vec3(0.5, 0.86, 0.95), rim);
        // no brighter than the rim, or it would be a white spot in the middle of the water
        col = mix(col, vec3(0.45, 0.82, 0.92), glint);
        gl_FragColor = vec4(col, clamp(0.34 + 0.5 * rim + glint, 0.0, 0.92));
        #include <colorspace_fragment>
      }
    `,
  });
}
