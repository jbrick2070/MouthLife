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
import lightHull from '../../../assets/models/hydra1_light.mlp?url&no-inline';
import lightPaint from '../../../assets/models/hydra1_light.webp?url&no-inline';
import lightDetail from '../../../assets/models/hydra1_light_normal.webp?url&no-inline';
import lightColonyMeshUrl from '../../../assets/models/colony_light.mlp?url&no-inline';
import lightColonyPictureUrl from '../../../assets/models/colony_light.webp?url&no-inline';
import lightColonyDetailUrl from '../../../assets/models/colony_light_normal.webp?url&no-inline';
import lightGermMeshUrl from '../../../assets/models/germ_light.mlp?url&no-inline';
import lightGermPictureUrl from '../../../assets/models/germ_light.webp?url&no-inline';
import lightGermDetailUrl from '../../../assets/models/germ_light_normal.webp?url&no-inline';
import lightSugarMeshUrl from '../../../assets/models/sugar_light.mlp?url&no-inline';
import lightSugarPictureUrl from '../../../assets/models/sugar_light.webp?url&no-inline';
import lightSugarDetailUrl from '../../../assets/models/sugar_light_normal.webp?url&no-inline';
import { buildOrbitRing, orbitMaterial } from './stageGems';
import { fetchModelBytes, fetchModelTexture } from './modelFetch';
import { decodeMesh } from './modelFile';
import { type CompactSprite, MAX_COLONIES, MAX_GERMS, MAX_SUGARS } from './spriteSizes';
import { COOL_RIM, createSpriteMaterial, WARM_RIM, type SpriteLook } from './spriteLook';

/**
 * HYDRA-1, the rolling germ, the sugar crystal and the colony flower as 3D models, the Apple app's own meshes
 * (scripts/web-models/exportSprites.py). `EntityBatchRenderer` draws them in place of its built-up shapes once
 * they are here. On Low, HYDRA-II loads the hull and three compact sprites independently, with a fallback for each.
 */

type Finish = Omit<SpriteLook, 'colour' | 'normal'>;
const SHIP: Finish = { glow: 0.24, normalStrength: 1.25, roughness: 0.16, clearCoat: 0.85, clearCoatRoughness: 0.06, ship: true };
const TOY: Finish = { glow: 0.28, normalStrength: 1.2, roughness: 0.22, clearCoat: 0.6, clearCoatRoughness: 0.08 };

const COMPACT_FILES: Record<CompactSprite, readonly [string, string, string, number]> = {
  sugar: [lightSugarMeshUrl, lightSugarPictureUrl, lightSugarDetailUrl, MAX_SUGARS],
  germ: [lightGermMeshUrl, lightGermPictureUrl, lightGermDetailUrl, MAX_GERMS],
  colony: [lightColonyMeshUrl, lightColonyPictureUrl, lightColonyDetailUrl, MAX_COLONIES],
};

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

function surgeCore() {
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.14, 0),
    new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.98, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  core.position.set(0.24, 0.28, 0);
  return core;
}

/** Low owns just the painted hull and its light. The wings and exhaust stay on the probe. */
export class CompactShip extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  readonly core = surgeCore();

  constructor(model: ShipModel) {
    super(model.geometry, model.material);
    this.add(this.core);
  }

  dispose(): void {
    this.material.uniforms.uColour.value.dispose();
    this.material.uniforms.uDetail.value.dispose();
    this.material.dispose();
    this.geometry.dispose();
    this.core.material.dispose();
    this.core.geometry.dispose();
  }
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
    this.core = surgeCore();
    this.germs = SpriteModels.batch(parts.germ.geometry, parts.germ.material, MAX_GERMS);
    this.sugars = SpriteModels.batch(parts.sugar.geometry, parts.sugar.material, MAX_SUGARS);
    this.sugarRings = SpriteModels.batch(
      buildOrbitRing(),
      orbitMaterial(),
      MAX_SUGARS
    );
    this.colonies = SpriteModels.batch(parts.colony.geometry, parts.colony.material, MAX_COLONIES);
    this.group.add(this.germs, this.sugars, this.sugarRings, this.colonies, this.ship, this.core);
  }

  private static batch(geometry: THREE.BufferGeometry, material: THREE.Material, count: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    const white = new THREE.Color(1, 1, 1);
    for (let i = 0; i < count; i++) mesh.setColorAt(i, white);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    return mesh;
  }

  static async loadCompactShip(): Promise<CompactShip | null> {
    try {
      const model = await loadOne(lightHull, lightPaint, lightDetail, SHIP);
      model.material.uniforms.uColour.value.anisotropy = model.material.uniforms.uDetail.value.anisotropy = 1;
      return new CompactShip(model);
    } catch (error) {
      console.warn('models: compact hull unavailable, keeping the built-up ship', error);
      return null;
    }
  }

  /** Low uses a 900-triangle wheel, 600-triangle cluster and 500-triangle flower, each with two shared 512px maps. */
  static async loadCompact(kind: CompactSprite, flowerAccent?: THREE.Vector4): Promise<THREE.InstancedMesh | null> {
    try {
      const [mesh, picture, normal, capacity] = COMPACT_FILES[kind];
      const { geometry, material } = await loadOne(mesh, picture, normal, kind === 'colony' ? { ...TOY, flowerAccent } : TOY);
      const batch = SpriteModels.batch(geometry, material, capacity);
      const colour: THREE.Texture = material.uniforms.uColour.value;
      const detail: THREE.Texture = material.uniforms.uDetail.value;
      colour.anisotropy = detail.anisotropy = 1;
      batch.addEventListener('dispose', () => {
        geometry.dispose();
        colour.dispose();
        detail.dispose();
        material.dispose();
      });
      return batch;
    } catch (error) {
      console.warn('models: compact sprite unavailable, keeping the built-up shape', kind, error);
      return null;
    }
  }

  /** The four models, or null when a file is missing or unreadable (the built-up shapes stay). */
  static async load(flowerAccent?: THREE.Vector4): Promise<SpriteModels | null> {
    try {
      const results = await Promise.allSettled([
        loadOne(hydraMeshUrl, hydraPictureUrl, hydraDetailUrl, SHIP),
        loadOne(germMeshUrl, germPictureUrl, germDetailUrl, TOY),
        loadOne(sugarMeshUrl, sugarPictureUrl, sugarDetailUrl, TOY),
        loadOne(colonyMeshUrl, colonyPictureUrl, colonyDetailUrl, { ...TOY, flowerAccent }),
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
