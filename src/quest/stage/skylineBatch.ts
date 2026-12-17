// The cab skyline drawn in one call. cabSkyline.ts builds the city as up to 27 small meshes (the standing
// blocks, each district's window lights in four steps, each moving group's blocks and lights), because
// each borrows its own light material from the flat backdrop. Drawn one by one, in both eyes, they took
// up to 48 draws in Station Aurora and put four of the cities over the cab's draw budget.
//
// Here they are one mesh. Each corner carries its part's dial (which borrowed material lights it) and its
// node (which moving group it belongs to); both are read from uniforms that point at the same colours the
// backdrop eases every frame, so the windows still wake up, twinkle and blink exactly as they did.
//
// The small meshes stay in the skyline's group, not drawn: they are the test hooks' handles, and the moving
// groups' nodes are where each group's position comes from. The district skies are not taken: skyGlow.ts
// draws those.

import * as THREE from 'three';

/** Light dials one skyline may have: the standing blocks' own, four steps in each of six districts, and each moving group's. */
export const BATCH_MAX_DIALS = 48;
/** Moving groups one skyline may have, with node 0 for everything that stands still. */
export const BATCH_MAX_NODES = 16;

const VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute vec2 aPart;
  uniform vec3 uDial[${BATCH_MAX_DIALS}];
  uniform vec4 uNode[${BATCH_MAX_NODES}];
  varying vec3 vColor;
  void main() {
    vColor = aColor * uDial[int(aPart.x + 0.5)];
    // A moving group: turned about its pivot (xy), then slid along the horizon (z); w is the turn.
    vec4 node = uNode[int(aPart.y + 0.5)];
    float c = cos(node.w);
    float s = sin(node.w);
    vec2 from = position.xy - node.xy;
    vec3 p = vec3(node.x + c * from.x - s * from.y + node.z, node.y + s * from.x + c * from.y, position.z);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vColor;
  void main() {
    gl_FragColor = vec4(vColor, 1.0);
    #include <colorspace_fragment>
  }
`;

/** One small mesh to draw in the batch. */
export interface SkylinePart {
  mesh: THREE.Mesh;
  /** The moving group's node it hangs from (its children stand at the node's resting place), or null. */
  node: { group: THREE.Group; rest: THREE.Vector3; maxSlide: number } | null;
}

export interface SkylineBatch {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** The small mesh a triangle of the batch came from, by its name (a ray that meets the skyline still names the part). */
  partOf(triangle: number): string | null;
  /** Takes each moving group's place from its node (call after the nodes have moved this frame). */
  update(): void;
  dispose(): void;
}

/**
 * Joins the parts into one mesh and stops drawing them. Parts must be plain triangle lists with vertex
 * colours and a MeshBasicMaterial, as cabSkyline.ts builds them. Throws when a drawing has more dials or
 * moving groups than the shader has room for: a light must never quietly follow the wrong district.
 */
export function buildSkylineBatch(parts: readonly SkylinePart[]): SkylineBatch {
  const dials: THREE.MeshBasicMaterial[] = [];
  const nodes: NonNullable<SkylinePart['node']>[] = [];
  const total = parts.reduce((n, p) => n + p.mesh.geometry.getAttribute('position').count, 0);
  const positions = new Float32Array(total * 3);
  const colors = new Float32Array(total * 3);
  const which = new Float32Array(total * 2);
  const ranges: { name: string; endTriangle: number }[] = [];
  const bounds = new THREE.Box3();
  const point = new THREE.Vector3();
  let at = 0;
  for (const { mesh, node } of parts) {
    const material = mesh.material as THREE.MeshBasicMaterial;
    let dial = dials.indexOf(material);
    if (dial < 0) dial = dials.push(material) - 1;
    let nodeIndex = 0;
    if (node) {
      nodeIndex = nodes.indexOf(node) + 1;
      if (nodeIndex === 0) nodeIndex = nodes.push(node);
    }
    const pos = mesh.geometry.getAttribute('position');
    const col = mesh.geometry.getAttribute('color');
    let reach = 0;
    for (let i = 0; i < pos.count; i++, at++) {
      point.fromBufferAttribute(pos, i);
      if (node) {
        reach = Math.max(reach, Math.hypot(point.x, point.y));
        point.add(node.rest);
      }
      point.toArray(positions, at * 3);
      colors[at * 3] = col.getX(i);
      colors[at * 3 + 1] = col.getY(i);
      colors[at * 3 + 2] = col.getZ(i);
      which[at * 2] = dial;
      which[at * 2 + 1] = nodeIndex;
      bounds.expandByPoint(point);
      // Wherever a group turns or slides to, it stays inside the bounds the city is culled with.
      if (node) {
        for (const slide of [0, node.maxSlide]) {
          bounds.expandByPoint(point.set(node.rest.x + slide - reach, node.rest.y - reach, positions[at * 3 + 2]));
          bounds.expandByPoint(point.set(node.rest.x + slide + reach, node.rest.y + reach, positions[at * 3 + 2]));
        }
      }
    }
    ranges.push({ name: mesh.name, endTriangle: at / 3 });
    mesh.visible = false;
  }
  if (dials.length > BATCH_MAX_DIALS) throw new Error(`Cab skyline: ${dials.length} light dials, room for ${BATCH_MAX_DIALS}`);
  if (nodes.length + 1 > BATCH_MAX_NODES) throw new Error(`Cab skyline: ${nodes.length} moving groups, room for ${BATCH_MAX_NODES - 1}`);

  const unused = new THREE.Color(1, 1, 1);
  // All zero: node 0 stands still (a Vector4's own w is 1, which would turn the whole city a radian).
  const nodeValues = Array.from({ length: BATCH_MAX_NODES }, () => new THREE.Vector4(0, 0, 0, 0));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      // The backdrop's own colour objects, not copies: what it sets this frame is what is drawn.
      uDial: { value: Array.from({ length: BATCH_MAX_DIALS }, (_v, i) => dials[i]?.color ?? unused) },
      uNode: { value: nodeValues },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
  });
  material.name = 'quest-cab-skyline';
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aPart', new THREE.BufferAttribute(which, 2));
  geometry.boundingBox = bounds;
  geometry.boundingSphere = bounds.getBoundingSphere(new THREE.Sphere());
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'cab-skyline-batch';

  const batch: SkylineBatch = {
    mesh,
    partOf(triangle) {
      return ranges.find((r) => triangle < r.endTriangle)?.name ?? null;
    },
    update() {
      nodes.forEach((n, i) => {
        nodeValues[i + 1].set(n.rest.x, n.rest.y, n.group.position.x - n.rest.x, n.group.rotation.z);
      });
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.removeFromParent();
    },
  };
  batch.update();
  return batch;
}
