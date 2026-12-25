// The mark of the brush's sweep, from the cab: while HYDRA-1 scrubs, a fine soft line of light runs over the
// street like a ripple, from the brush to where its cleaning ends, over the ground's own bumps and as wide as
// the sim cleans; nothing at rest. Under Reduce Motion it lies still where the cleaning ends. The flat green
// fan it takes the place of (EntityBatchRenderer, kept at the table) stood in the air like a sheet of glass.
//
// The material is the dash cards' own kind (a picture, see-through, no fog), so it adds no program.

import * as THREE from 'three';
import type { BrushPose, Ground } from './brushPose';

/**
 * The arc's soft band where its run ends (cartridge units from HYDRA-1's centre, for the plain brush), how far
 * back it starts, its runs in a second (well under the three flashes a second that are too many), and how it
 * is drawn. `opacity` is what the fine line has at its best, halfway; at less than half of this it was lost in
 * the plaque's own pattern. Over the whole band it comes to less than 0.09.
 */
export const SWEEP = { inner: 1.44, outer: 1.84, run: 0.42, perSec: 1.4, lift: 0.02, opacity: 0.4, fadeSec: 0.08 } as const;

const ALONG = 32;
const ACROSS = 4;

/** The place on the street `radius` from HYDRA-1's centre and `angle` to the right of the brush's heading, a hair above the ground. */
export function onStreet(brush: BrushPose, ground: Ground, radius: number, angle: number, out: THREE.Vector3): THREE.Vector3 {
  const a = brush.yaw + angle;
  const x = brush.from.x + Math.cos(a) * radius;
  const z = brush.from.z + Math.sin(a) * radius;
  return out.set(x, ground(x, z) + SWEEP.lift, z);
}

/** The arc's line of light, and the shade right outside it (sRGB). */
const LIGHT = [214, 255, 248] as const;
const SHADE = [6, 62, 78] as const;

/**
 * The arc's picture, its strength in alpha: a fine line of light round the outer side with a softer shade in
 * front of it, and a faint veil of light back towards the brush. Light beside shade is what the eye finds, on
 * yellow plaque and on clean enamel alike, and it whitens nothing. It fades to nothing at every edge.
 */
export function sweepPicture(w = 64, h = 64): Uint8Array {
  const out = new Uint8Array(w * h * 4);
  const { smoothstep, lerp } = THREE.MathUtils;
  for (let j = 0; j < h; j++) {
    const v = (j + 0.5) / h;
    const line = Math.exp(-Math.pow((v - 0.64) / 0.09, 2));
    const shade = 0.6 * Math.exp(-Math.pow((v - 0.8) / 0.09, 2));
    const veil = 0.22 * smoothstep(v, 0, 0.64) * (1 - smoothstep(v, 0.64, 0.74));
    const dark = smoothstep(v, 0.68, 0.78);
    for (let i = 0; i < w; i++) {
      const off = Math.abs(((i + 0.5) / w) * 2 - 1);
      const ends = smoothstep(1 - off, 0, 0.4);
      const rim = i === 0 || j === 0 || i === w - 1 || j === h - 1 ? 0 : 1;
      const k = (j * w + i) * 4;
      for (let c = 0; c < 3; c++) out[k + c] = Math.round(lerp(LIGHT[c], SHADE[c], dark));
      out[k + 3] = Math.round(255 * ends * Math.max(line, shade, veil) * rim);
    }
  }
  return out;
}

export class SweepArc {
  readonly geometry = new THREE.BufferGeometry();
  readonly picture: THREE.DataTexture;
  readonly material: THREE.MeshBasicMaterial;
  private readonly at = new THREE.Vector3();
  private shown = 0;
  /** How far along its run the arc is: 0 at the brush, 1 where the cleaning ends. */
  private ran = 0;

  constructor() {
    const uv: number[] = [];
    const index: number[] = [];
    for (let j = 0; j <= ACROSS; j++) for (let i = 0; i <= ALONG; i++) uv.push(i / ALONG, j / ACROSS);
    const row = ALONG + 1;
    for (let j = 0; j < ACROSS; j++) {
      for (let i = 0; i < ALONG; i++) {
        const k = j * row + i;
        // Seen from above: along the arc from left to right, across it from its near edge to its far one.
        index.push(k, k + 1, k + row, k + 1, k + row + 1, k + row);
      }
    }
    const position = new THREE.BufferAttribute(new Float32Array((ACROSS + 1) * row * 3), 3);
    position.setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', position);
    this.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    this.geometry.setIndex(index);
    // Its points are laid anew every frame, so it is never culled by where they were first.
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.picture = new THREE.DataTexture(sweepPicture(), 64, 64, THREE.RGBAFormat);
    this.picture.colorSpace = THREE.SRGBColorSpace;
    this.picture.magFilter = THREE.LinearFilter;
    this.picture.minFilter = THREE.LinearFilter;
    this.picture.needsUpdate = true;
    this.material = new THREE.MeshBasicMaterial({
      map: this.picture,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      toneMapped: false,
      fog: false,
      // It lies two centimetres over the enamel: drawn a hair nearer, so no bump cuts into it.
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
  }

  /**
   * Lays the arc under `mesh` for this frame, and shows it only while the brush scrubs. `reach` is how much
   * farther than the plain brush the player's own cleans, `halfArc` how far to each side (radians). A frame
   * with no time in it (a held picture) shows it at once. `still` keeps it at the end of its run.
   */
  lay(mesh: THREE.Mesh, brush: BrushPose, ground: Ground, scrubbing: boolean, reach: number, halfArc: number, dt: number, still: boolean): void {
    const k = dt > 0 ? 1 - Math.exp(-dt / SWEEP.fadeSec) : 1;
    // A new scrub starts a new run, already in sight.
    if (scrubbing && this.shown <= 0.02) this.ran = 0.3;
    else this.ran = (this.ran + dt * SWEEP.perSec) % 1;
    this.shown += ((scrubbing ? 1 : 0) - this.shown) * k;
    // It rises out of the brush's feet and is gone where the cleaning ends.
    this.material.opacity = SWEEP.opacity * this.shown * (still ? 1 : Math.sin(Math.PI * this.ran));
    mesh.visible = this.shown > 0.02;
    if (!mesh.visible) return;
    const back = still ? 0 : SWEEP.run * (1 - this.ran);
    const position = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    let v = 0;
    for (let j = 0; j <= ACROSS; j++) {
      const radius = (SWEEP.inner - back + ((SWEEP.outer - SWEEP.inner) * j) / ACROSS) * reach;
      for (let i = 0; i <= ALONG; i++) {
        const p = onStreet(brush, ground, radius, ((i / ALONG) * 2 - 1) * halfArc, this.at);
        position.setXYZ(v++, p.x, p.y, p.z);
      }
    }
    position.needsUpdate = true;
  }

  /** Off at once (the table's own fan takes the mesh back). */
  hide(): void {
    this.shown = 0;
  }

  dispose(): void {
    this.geometry.dispose();
    this.picture.dispose();
    this.material.dispose();
  }
}
