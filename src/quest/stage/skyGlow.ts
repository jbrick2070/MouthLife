// G2 fix (Neon item 1): the district skies as a glow on the cab's sky, not a board in front of it.
//
// The skyline drawings paint each district's sky as stacked bands, pale at the foot, orange, then deep
// blue, fading to black at the top (7.6 drawing units up), all times the district's dial (0.14 dirty, 1
// sealed). On the table the flat backdrop stands against a black sky, so that black top is the sky. In
// the cab the same bands stood as opaque quads 18 units north, in front of the cab's own dome (G2.1),
// which is a lit teal there: from the start they covered 0-31° of the view, and their upper half (deep
// blue to black, times the dial) made a dark band, 1-18 in luminance, between the orange below (66)
// and the dome over them (42-50). The G2 smoke's trough gate measured it at 40-106 below both sides.
//
// So in the cab they are drawn as light added to the dome instead: one additive mesh of all the
// district skies' bands (the cab skyline's own sky geometry and colours), each district times its own
// dial's colour, read from the backdrop's dial material every frame (so a district still brightens as
// it is cleaned). Black adds nothing, so each band fades into the dome above it; but a colour falling
// in a straight line to black still shows a crease where it stops (the screen's sRGB curve is steepest
// near black: the smoke measured a step of 13 over a dark dome at the sealed level), so the top
// GLOW_TOP_FEATHER units also fade on a smoothstep, ending flat. Its two outer ends fade out over
// GLOW_FEATHER units. The opaque sky meshes stay in the cab skyline (they are
// its district lights' handles, and their material is the dial this reads) but are no longer drawn.
// One draw for all districts, depth-tested, writing no depth, behind the haze and the beams.
// The glow stands in the cab skyline group's parent, beside the group (QuestStage puts it there), so the
// sky meshes are taken in that frame: their whole chain, the group's own transform included.

import * as THREE from 'three';
import type { CabSkyline } from './cabSkyline';

/** Districts a city can have (one dial uniform each). */
export const GLOW_MAX_DISTRICTS = 6;
/** How far in from each outer end the glow fades out (cartridge units). */
export const GLOW_FEATHER = 24;
/** How far down from each district sky's top the glow also fades on a smoothstep (cartridge units). */
export const GLOW_TOP_FEATHER = 6;

const VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aDistrict;
  attribute float aTop;
  uniform vec3 uDial[${GLOW_MAX_DISTRICTS}];
  varying vec3 vColor;
  varying float vX;
  varying float vBelowTop;
  void main() {
    vColor = aColor * uDial[int(aDistrict + 0.5)];
    vX = position.x;
    vBelowTop = aTop - position.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */ `
  uniform vec2 uEnds;
  uniform float uFeather;
  uniform float uTopFeather;
  varying vec3 vColor;
  varying float vX;
  varying float vBelowTop;
  void main() {
    float fade = smoothstep(uEnds.x, uEnds.x + uFeather, vX) * (1.0 - smoothstep(uEnds.y - uFeather, uEnds.y, vX)) * smoothstep(0.0, uTopFeather, vBelowTop);
    gl_FragColor = vec4(vColor * fade, 1.0);
    #include <colorspace_fragment>
  }
`;

export interface SkyGlow {
  /** The glow's mesh (no geometry for a city whose drawing has no district skies), hidden until the cab shows it. */
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Each district's dial colour (linear) as drawn now, by district. */
  readonly dials: readonly THREE.Color[];
  /** Takes each district's light level from its dial (call after the backdrop has moved its dials this frame). */
  update(): void;
  dispose(): void;
}

/** The glow for a mounted city's cab skyline, from its district sky meshes (which it stops drawing). It belongs in the cab skyline group's parent. */
export function buildSkyGlow(skyline: CabSkyline): SkyGlow {
  const skies = skyline.lights.filter((l) => l.step === -1 && l.group === -1 && l.district < GLOW_MAX_DISTRICTS);
  const positions: number[] = [];
  const colors: number[] = [];
  const district: number[] = [];
  const tops: number[] = [];
  let x0 = Infinity;
  let x1 = -Infinity;
  const p = new THREE.Vector3();
  // Each sky mesh's whole chain, the cab skyline group's own transform included, into the group's parent's frame.
  skyline.group.updateWorldMatrix(true, true);
  const fromWorld = new THREE.Matrix4();
  if (skyline.group.parent) fromWorld.copy(skyline.group.parent.matrixWorld).invert();
  const toGlow = new THREE.Matrix4();
  for (const l of skies) {
    // Drawn as a plain triangle list, so an indexed piece is unrolled first.
    const src = l.mesh.geometry.index ? l.mesh.geometry.toNonIndexed() : l.mesh.geometry;
    const pos = src.getAttribute('position');
    const col = src.getAttribute('color');
    toGlow.multiplyMatrices(fromWorld, l.mesh.matrixWorld);
    let top = -Infinity;
    for (let i = 0; i < pos.count; i++) top = Math.max(top, p.fromBufferAttribute(pos, i).applyMatrix4(toGlow).y);
    for (let i = 0; i < pos.count; i++) {
      tops.push(top);
      p.fromBufferAttribute(pos, i).applyMatrix4(toGlow);
      positions.push(p.x, p.y, p.z);
      colors.push(col.getX(i), col.getY(i), col.getZ(i));
      district.push(l.district);
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
    }
    l.mesh.visible = false;
  }
  const dials = Array.from({ length: GLOW_MAX_DISTRICTS }, () => new THREE.Color(0, 0, 0));
  const material = new THREE.ShaderMaterial({
    uniforms: { uDial: { value: dials }, uEnds: { value: new THREE.Vector2(x0, x1) }, uFeather: { value: GLOW_FEATHER }, uTopFeather: { value: GLOW_TOP_FEATHER } },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
  });
  material.name = 'quest-sky-glow';
  const geometry = new THREE.BufferGeometry();
  if (positions.length) {
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('aDistrict', new THREE.Float32BufferAttribute(district, 1));
    geometry.setAttribute('aTop', new THREE.Float32BufferAttribute(tops, 1));
    geometry.computeBoundingSphere();
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'quest-sky-glow';
  mesh.visible = false;
  // The farthest blended layer: before the haze (−0.5) and the beams (−0.25).
  mesh.renderOrder = -0.75;
  const sources = skies.map((l) => ({ district: l.district, color: (l.mesh.material as THREE.MeshBasicMaterial).color }));

  const glow: SkyGlow = {
    mesh,
    dials,
    update() {
      for (let i = 0; i < sources.length; i++) dials[sources[i].district].copy(sources[i].color);
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
  glow.update();
  return glow;
}
