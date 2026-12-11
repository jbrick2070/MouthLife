// The made world: a starry night dome and a table, in room metres with the floor at y = 0 and the
// table top centred over the origin. It hangs from the camera rig (docs/quest-plan.md §3.1), so it
// keeps its real size round the player however far the rig is scaled to make the city a table-top
// model; the city stands on the table top at identity in its own units.

import * as THREE from 'three';

/**
 * Table height and its starting top size in metres. Each city resizes the top to its drawn board
 * plus a rim (rig.ts fitTable); the height and the legs never change.
 */
export const TABLE = { height: 0.74, width: 1.2, depth: 0.8, thickness: 0.04 } as const;

export interface MadeWorld {
  /** Everything that belongs to the made world; hidden in passthrough. */
  sky: THREE.Group;
  /** The table's own night sky (the dome and its stars), inside `sky`; the cab draws its own instead (stage/cabSky.ts). */
  tableSky: THREE.Group;
  table: THREE.Group;
  /** Resizes the table top (metres), keeping a leg under each corner. */
  sizeTable(width: number, depth: number): void;
}

/** Deterministic pseudo-random numbers, so the sky is the same on every load. */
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

/** A night-blue gradient dome, darker overhead, drawn from inside. */
function buildDome(radius: number): THREE.Mesh {
  const geo = new THREE.SphereGeometry(radius, 32, 16);
  const pos = geo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  const horizon = new THREE.Color(0x14304a);
  const zenith = new THREE.Color(0x02060f);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = THREE.MathUtils.clamp(pos.getY(i) / radius, -1, 1);
    c.copy(horizon).lerp(zenith, Math.max(0, h) ** 0.6);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, depthWrite: false, fog: false });
  const dome = new THREE.Mesh(geo, mat);
  dome.name = 'quest-sky-dome';
  dome.renderOrder = -2;
  return dome;
}

/** Round, soft star points (a radial falloff in the fragment shader; no pointed sparkle shapes). */
function buildStars(radius: number, count: number): THREE.Points {
  const rand = mulberry32(20261205);
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    // Uniform on the upper part of the sphere, a little below the horizon too.
    const y = -0.15 + rand() * 1.15;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = rand() * Math.PI * 2;
    positions.set([Math.cos(a) * r * radius, y * radius, Math.sin(a) * r * radius], i * 3);
    sizes[i] = 1.5 + rand() * rand() * 4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float size;
      void main() {
        gl_PointSize = size;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = 1.0 - smoothstep(0.2, 1.0, d);
        gl_FragColor = vec4(vec3(0.85, 0.92, 1.0) * a, a);
      }`,
  });
  const stars = new THREE.Points(geo, mat);
  stars.name = 'quest-sky-stars';
  stars.renderOrder = -1;
  stars.frustumCulled = false;
  return stars;
}

/** A plain wooden table: top and four legs, standing on the floor at the origin. */
function buildTable(): { table: THREE.Group; size(width: number, depth: number): void } {
  const table = new THREE.Group();
  table.name = 'quest-table';
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a3b, roughness: 0.7, metalness: 0 });
  // A unit top scaled to size: an axis-aligned scale keeps a box's normals right.
  const top = new THREE.Mesh(new THREE.BoxGeometry(1, TABLE.thickness, 1), wood);
  top.position.y = TABLE.height - TABLE.thickness / 2;
  top.name = 'quest-table-top';
  table.add(top);
  const legGeo = new THREE.BoxGeometry(0.05, TABLE.height - TABLE.thickness, 0.05);
  const legs: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const leg = new THREE.Mesh(legGeo, wood);
    legs.push(leg);
    table.add(leg);
  }
  const size = (width: number, depth: number) => {
    top.scale.set(width, 1, depth);
    legs.forEach((leg, i) => {
      const sx = i & 1 ? 1 : -1;
      const sz = i & 2 ? 1 : -1;
      leg.position.set(sx * (width / 2 - 0.06), (TABLE.height - TABLE.thickness) / 2, sz * (depth / 2 - 0.06));
    });
  };
  size(TABLE.width, TABLE.depth);
  return { table, size };
}

/** Adds the made world and its lights to `room` (the room frame, a child of the rig). */
export function buildMadeWorld(room: THREE.Object3D): MadeWorld {
  const sky = new THREE.Group();
  sky.name = 'quest-sky';
  const tableSky = new THREE.Group();
  tableSky.name = 'quest-table-sky';
  tableSky.add(buildDome(40), buildStars(38, 1200));
  sky.add(tableSky);
  // Never culled, like everything round the rig (see QuestStage.mount).
  sky.traverse((o) => {
    o.frustumCulled = false;
  });
  room.add(sky);

  const { table, size } = buildTable();
  // Never culled: three.js's XR culling frustum is wrong under a scaled rig (see QuestStage.mount).
  table.traverse((o) => {
    o.frustumCulled = false;
  });
  room.add(table);

  room.add(new THREE.HemisphereLight(0x9fb8ff, 0x2a1a10, 1.2));
  // The light and its target both live in the room, so its direction turns with the room, if ever.
  const key = new THREE.DirectionalLight(0xfff2e0, 1.6);
  key.position.set(1.5, 3, 2);
  room.add(key, key.target);

  return { sky, tableSky, table, sizeTable: size };
}
