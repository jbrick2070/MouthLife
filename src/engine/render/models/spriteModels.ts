import * as THREE from 'three';
import colonyMeshUrl from '../../../assets/models/colony.mlp?url&no-inline';
import colonyPictureUrl from '../../../assets/models/colony.webp?url&no-inline';
import colonyDetailUrl from '../../../assets/models/colony_normal.webp?url&no-inline';
import germMeshUrl from '../../../assets/models/germ.mlp?url&no-inline';
import germPictureUrl from '../../../assets/models/germ.webp?url&no-inline';
import germDetailUrl from '../../../assets/models/germ_normal.webp?url&no-inline';
import hydraMeshUrl from '../../../assets/models/hydra1.mlp?url&no-inline';
import hydraPictureUrl from '../../../assets/models/hydra1.webp?url&no-inline';
import hydraDetailUrl from '../../../assets/models/hydra1_normal.webp?url&no-inline';
import sugarMeshUrl from '../../../assets/models/sugar.mlp?url&no-inline';
import sugarPictureUrl from '../../../assets/models/sugar.webp?url&no-inline';
import sugarDetailUrl from '../../../assets/models/sugar_normal.webp?url&no-inline';
import { fetchModelBytes, fetchModelTexture } from './modelFetch';
import { decodeMesh } from './modelFile';
import { MAX_COLONIES, MAX_GERMS, MAX_SUGARS } from './spriteSizes';
import { COOL_RIM, createSpriteMaterial, WARM_RIM, type SpriteLook } from './spriteLook';

/**
 * HYDRA-1, the rolling germ, the sugar crystal and the colony flower as 3D models, the Apple app's own meshes
 * (scripts/web-models/exportSprites.py). `EntityBatchRenderer` draws them in place of its built-up shapes once
 * they are here; the low quality level, and a device where a file fails, keep the shapes.
 */

type Finish = Omit<SpriteLook, 'colour' | 'normal'>;
const SHIP: Finish = { glow: 0.24, normalStrength: 1.25, roughness: 0.16, clearCoat: 0.85, clearCoatRoughness: 0.06, ship: true };
const TOY: Finish = { glow: 0.28, normalStrength: 1.2, roughness: 0.22, clearCoat: 0.6, clearCoatRoughness: 0.08 };

async function loadOne(mesh: string, picture: string, detail: string, finish: Finish): Promise<{ geometry: THREE.BufferGeometry; material: THREE.ShaderMaterial }> {
  const [bytesRes, colourRes, normalRes] = await Promise.allSettled([
    fetchModelBytes(mesh),
    fetchModelTexture(picture, 'colour'),
    fetchModelTexture(detail, 'normal'),
  ]);
  if (bytesRes.status !== 'fulfilled' || colourRes.status !== 'fulfilled' || normalRes.status !== 'fulfilled') {
    if (colourRes.status === 'fulfilled') colourRes.value.dispose();
    if (normalRes.status === 'fulfilled') normalRes.value.dispose();
    if (bytesRes.status === 'rejected') throw bytesRes.reason;
    if (colourRes.status === 'rejected') throw colourRes.reason;
    throw (normalRes as PromiseRejectedResult).reason;
  }
  const bytes = bytesRes.value;
  const colour = colourRes.value;
  const normal = normalRes.value;
  try {
    const data = decodeMesh(new Uint8Array(bytes), mesh);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs ?? new Float32Array(data.vertexCount * 2), 2));
    geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
    return { geometry, material: createSpriteMaterial({ ...finish, colour, normal }) };
  } catch (err) {
    colour.dispose();
    normal.dispose();
    throw err;
  }
}

/** A thin ring of light with eight small spikes, leaning round each sugar crystal (`sucrose_orbit_ring`). */
function buildOrbitRing(): THREE.BufferGeometry {
  const parts: Array<{ geometry: THREE.BufferGeometry; hex: number }> = [
    { geometry: new THREE.TorusGeometry(1.05, 0.035, 6, 36).rotateX(Math.PI / 2), hex: 0xc084fc },
  ];
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const spike = new THREE.ConeGeometry(0.1, 0.3, 4);
    spike.applyMatrix4(
      new THREE.Matrix4().compose(
        new THREE.Vector3(Math.cos(angle) * 1.12, 0.08, Math.sin(angle) * 1.12),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -angle, -0.45, 'ZYX')),
        new THREE.Vector3(1, 1, 1)
      )
    );
    parts.push({ geometry: spike, hex: i % 2 === 0 ? 0xe879f9 : 0x67e8f9 });
  }
  const positions: number[] = [];
  const colors: number[] = [];
  const colour = new THREE.Color();
  for (const { geometry, hex } of parts) {
    const flat = geometry.toNonIndexed();
    const p = flat.getAttribute('position');
    colour.setHex(hex);
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      colors.push(colour.r, colour.g, colour.b);
    }
    flat.dispose();
    geometry.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  merged.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.34, 0, -0.26, 'ZYX')));
  return merged;
}

/** HYDRA-1's shape and paint. */
export interface ShipModel {
  readonly geometry: THREE.BufferGeometry;
  readonly material: THREE.ShaderMaterial;
}

let shipInMemory: ShipModel | null = null;

/** HYDRA-1's 3D model if the stage has it in memory this very moment, else null; loads nothing. For the endings. */
export function shipModelNow(): ShipModel | null {
  return shipInMemory;
}

export class SpriteModels {
  /** Everything here, off until `EntityBatchRenderer` takes it in. */
  readonly group = new THREE.Group();
  /** In the ship's own space, facing +x. */
  readonly ship: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** The Surge Core, glowing at the top of the ship's dome. */
  readonly core: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly germs: THREE.InstancedMesh;
  readonly sugars: THREE.InstancedMesh;
  readonly sugarRings: THREE.InstancedMesh;
  readonly colonies: THREE.InstancedMesh;
  private readonly shipMaterial: THREE.ShaderMaterial;

  private constructor(parts: Record<'ship' | 'germ' | 'sugar' | 'colony', Awaited<ReturnType<typeof loadOne>>>) {
    this.group.name = 'sprite_models';
    this.shipMaterial = parts.ship.material;
    this.ship = new THREE.Mesh(parts.ship.geometry, parts.ship.material);
    this.core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14, 0),
      new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.98, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.core.position.set(0.24, 0.28, 0);
    this.germs = this.batch(parts.germ.geometry, parts.germ.material, MAX_GERMS);
    this.sugars = this.batch(parts.sugar.geometry, parts.sugar.material, MAX_SUGARS);
    this.sugarRings = this.batch(
      buildOrbitRing(),
      new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.88, depthWrite: false }),
      MAX_SUGARS
    );
    this.colonies = this.batch(parts.colony.geometry, parts.colony.material, MAX_COLONIES);
    this.group.add(this.ship, this.core);
  }

  private batch(geometry: THREE.BufferGeometry, material: THREE.Material, count: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    const white = new THREE.Color(1, 1, 1);
    for (let i = 0; i < count; i++) mesh.setColorAt(i, white);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.group.add(mesh);
    return mesh;
  }

  /** The four models, or null when a file is missing or unreadable (the built-up shapes stay). */
  static async load(): Promise<SpriteModels | null> {
    try {
      const results = await Promise.allSettled([
        loadOne(hydraMeshUrl, hydraPictureUrl, hydraDetailUrl, SHIP),
        loadOne(germMeshUrl, germPictureUrl, germDetailUrl, TOY),
        loadOne(sugarMeshUrl, sugarPictureUrl, sugarDetailUrl, TOY),
        loadOne(colonyMeshUrl, colonyPictureUrl, colonyDetailUrl, TOY),
      ]);
      const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
      if (failed) {
        for (const r of results) {
          if (r.status === 'fulfilled') {
            r.value.geometry.dispose();
            const uniforms = r.value.material.uniforms as Record<string, THREE.IUniform> | undefined;
            for (const u of Object.values(uniforms ?? {})) if (u.value instanceof THREE.Texture) u.value.dispose();
            r.value.material.dispose();
          }
        }
        throw failed.reason;
      }
      const [ship, germ, sugar, colony] = results.map((r) => (r as PromiseFulfilledResult<Awaited<ReturnType<typeof loadOne>>>).value);
      const models = new SpriteModels({ ship, germ, sugar, colony });
      shipInMemory = ship;
      return models;
    } catch (error) {
      console.warn('models: the ship and its neighbours could not be loaded; the built-up shapes are used', error);
      return null;
    }
  }

  /** Orbit Aurora's mint floor gets the warm edge light, every other stage the cool one. */
  setStage(hostId: string): void {
    (this.shipMaterial.uniforms.uRimTint.value as THREE.Vector3).copy(hostId === 'orbit_aurora' ? WARM_RIM : COOL_RIM);
  }

  dispose(): void {
    if (shipInMemory?.geometry === this.ship.geometry) shipInMemory = null;
    const meshes: THREE.Mesh[] = [this.ship, this.core, this.germs, this.sugars, this.sugarRings, this.colonies];
    for (const mesh of meshes) {
      mesh.geometry.dispose();
      const material = mesh.material as THREE.Material;
      const uniforms = (material as THREE.ShaderMaterial).uniforms as Record<string, THREE.IUniform> | undefined;
      for (const u of Object.values(uniforms ?? {})) if (u.value instanceof THREE.Texture) u.value.dispose();
      material.dispose();
      if (mesh instanceof THREE.InstancedMesh) mesh.dispose();
    }
  }
}
