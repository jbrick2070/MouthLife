import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { cityArtForHost } from '../src/config/citySkylines';
import { buildCartridgeStageGroup } from '../src/engine/render/CartridgeMeshBuilder';
import { stageCityModelsSteps } from '../src/engine/render/models/cityStage';
import { skylineModelPlan } from '../src/engine/render/models/citySkylineModels';
import { runNow } from '../src/engine/render/models/inSteps';
import { decodeKit, decodeMesh } from '../src/engine/render/models/modelFile';
import { type ToothModelName, type ToothModels } from '../src/engine/render/models/mouthTeeth';
import type { WorldCartridge } from '../src/engine/types';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

const names: ToothModelName[] = ['incisor', 'canine', 'premolar', 'molar'];
const teeth: ToothModels = new Map(names.map(name => [
  name, decodeMesh(new Uint8Array(readFileSync(`src/assets/models/teeth/${name}_stage.mlp`)), name)
]));
const scene = new THREE.Scene();
const material = new THREE.ShaderMaterial();

// Check the actual index data independently of the bounds used by the renderer.
// Even a long triangle straddling the screen with all three vertices outside must survive.
function skipped(mesh: THREE.Mesh, camera: THREE.Camera): number {
  const geometry = mesh.geometry;
  const index = geometry.index!;
  const args = [{} as THREE.WebGLRenderer, scene, camera, geometry, material, new THREE.Group()] as const;
  const before = { ...geometry.drawRange };
  mesh.onBeforeRender(...args);
  const { start, count } = geometry.drawRange;
  mesh.onAfterRender(...args);
  expect(geometry.drawRange).toEqual(before);
  if (count === Infinity) return 0;
  expect(start % 3).toBe(0);
  expect(count % 3).toBe(0);
  expect(count).toBeGreaterThanOrEqual(0);
  expect(start + count).toBeLessThanOrEqual(index.count);
  const projection = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
  const view = new THREE.Frustum().setFromProjectionMatrix(projection);
  const box = new THREE.Box3(), point = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    if (i >= start && i < start + count) continue;
    box.makeEmpty();
    for (let j = i; j < i + 3; j++) box.expandByPoint(point.fromBufferAttribute(geometry.attributes.position, index.getX(j)));
    if (view.intersectsBox(box)) throw new Error(`Dropped triangle at index ${i} in view`);
  }
  return index.count - count;
}

function expectMatchingSurfaces(city: WorldCartridge) {
  const stage = buildCartridgeStageGroup(city, material, teeth, true, 'flat');
  // Exercise Three's unbatched transforms and normals. The reef and vault gum dips beneath
  // the floss, so keep that host and bypass the three-city optimization by ID.
  const reference = city.hostId === 'geyser_reef' || city.hostId === 'prism_vault'
    ? buildCartridgeStageGroup({ ...city, id: 'reference' }, material, teeth, true, 'flat')
    : buildCartridgeStageGroup(city, material, teeth, true, 'quest');
  const bytes = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  try {
    for (const i of [0, 2]) {
      const actual = (stage.group.children[i] as THREE.Mesh).geometry;
      const expected = (reference.group.children[i] as THREE.Mesh).geometry;
      expect(bytes(actual.index!.array).equals(bytes(expected.index!.array))).toBe(true);
      for (const key of ['position', 'normal', 'color', 'uv']) {
        const a = actual.getAttribute(key).array, b = expected.getAttribute(key).array;
        expect(bytes(a).equals(bytes(b)), `${i === 0 ? 'floor' : 'gum'} ${key}`).toBe(true);
      }
    }
  } finally {
    stage.dispose();
    reference.dispose();
  }
}

describe('one draw per merged surface in the three extra cities', () => {
  for (const id of ['world_7', 'world_6', 'world_8']) {
    it(`${id} matches Three's original floor and gum buffers byte for byte`, () => {
      expectMatchingSurfaces(PLAYABLE_CARTRIDGES[id]);
    });

    it(`${id} keeps every visible face through a turn, a shadow pass and a late arch`, () => {
      const city = PLAYABLE_CARTRIDGES[id];
      const stage = buildCartridgeStageGroup(city, material, null, false, 'flat');
      const plan = skylineModelPlan(city.hostId)!;
      const data = new Uint8Array(readFileSync(`src/assets/models/cities/${plan.kit}.mlk`));
      const kit = { city: plan.kit, models: decodeKit(data.buffer, plan.kit), picture: new THREE.Texture() };
      const town = runNow(stageCityModelsSteps(city, plan, cityArtForHost(city.hostId)!, kit, true, city.districts.map(() => new THREE.Vector4())));
      const camera = new THREE.PerspectiveCamera(42, 390 / 844, 0.05, 120);
      const sun = new THREE.OrthographicCamera(-11, 11, 11, -11, 0.1, 120);
      const walls = stage.group.children[1] as THREE.Mesh;
      let skippedGrid = 0, skippedBuildings = 0;
      try {
        for (const arch of [false, true]) {
          stage.restyle(material, teeth, arch)!.apply();
          stage.group.position.x = 1;
          stage.group.updateMatrixWorld();
          for (const x of [9, 32, 54]) {
            camera.position.set(x, 9, 17);
            sun.position.set(x - 12, 30, 23);
            for (const pass of [camera, sun]) {
              pass.lookAt(x, 0, 8);
              pass.updateMatrixWorld();
              for (const mesh of stage.group.children) {
                const saved = skipped(mesh as THREE.Mesh, pass);
                if (mesh !== walls) skippedGrid += saved;
              }
              for (const mesh of town.group.children) if (mesh instanceof THREE.Mesh) skippedBuildings += skipped(mesh, pass);
            }
            expect(skipped(walls, camera)).toBeGreaterThan(walls.geometry.index!.count / 3);
          }
        }
        expect(skippedGrid).toBeGreaterThan(0);
        expect(skippedBuildings).toBeGreaterThan(0);
        walls.frustumCulled = false;
        expect(skipped(walls, camera)).toBe(0);
      } finally {
        stage.dispose();
        town.dispose();
        kit.picture.dispose();
      }
    });
  }

  it('keeps overlapping hills, reversed grooves and rounded ends at column boundaries', () => {
    expectMatchingSurfaces({
      ...PLAYABLE_CARTRIDGES.world_8,
      heightCuspHills: [
        { cx: 17.5, cz: 12, radius: 5, height: 1.4 },
        { cx: 20, cz: 14, radius: 4.75, height: 1.9 },
        { cx: 19.25, cz: 11, radius: 3.25, height: 0.6 },
      ],
      marginBands: [
        { a: { x: 22, z: 14 }, b: { x: 15.5, z: 10 }, radius: 1, initialDensity: 0.8 },
        { a: { x: 18, z: 12 }, b: { x: 18, z: 12 }, radius: 1.25, initialDensity: 0.7 },
      ],
    });
  });

  it('leaves the original campaign and the Quest table on their full buffers', () => {
    for (const [id, view] of [['world_1', 'flat'], ['world_7', 'quest']] as const) {
      const stage = buildCartridgeStageGroup(PLAYABLE_CARTRIDGES[id], material, teeth, true, view);
      for (const mesh of stage.group.children) expect(mesh.onBeforeRender).toBe(THREE.Mesh.prototype.onBeforeRender);
      stage.dispose();
    }
  });
});
