import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { NO_SUN_SHADOW, SUN_DEPTH_MATERIAL, SunShadowPass } from '../src/engine/render/SunShadowPass';

/** Stands in for the renderer: notes what the sun's camera would draw, and in which material. */
function cast(pass: SunShadowPass, scene: THREE.Scene): Map<THREE.Object3D, THREE.Material> {
  const drawn = new Map<THREE.Object3D, THREE.Material>();
  const renderer = {
    getRenderTarget: () => null,
    setRenderTarget: () => {},
    clear: () => {},
    render: (world: THREE.Scene, camera: THREE.Camera) =>
      world.traverseVisible((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh && mesh.layers.test(camera.layers)) drawn.set(mesh, mesh.material as THREE.Material);
      }),
  };
  pass.render(renderer as unknown as THREE.WebGLRenderer, scene, new THREE.Vector3(), 10, 512, 0.5, 1.6);
  return drawn;
}

describe('the sun shadow pass', () => {
  const box = new THREE.BoxGeometry();
  const paint = new THREE.MeshBasicMaterial();

  it('stops drawing something told to cast no shadow after it has cast one', () => {
    const pass = new SunShadowPass();
    const scene = new THREE.Scene();
    const gem = new THREE.Mesh(box, paint);
    const group = new THREE.Group();
    const inside = new THREE.Mesh(box, paint);
    scene.add(gem, group.add(inside));
    expect([...cast(pass, scene).keys()]).toEqual([gem, inside]);
    gem.userData[NO_SUN_SHADOW] = true;
    group.userData[NO_SUN_SHADOW] = true;
    expect(cast(pass, scene).size).toBe(0);
  });

  it('never draws glows or see-through things, and gives everything its own paint back', () => {
    const pass = new SunShadowPass();
    const scene = new THREE.Scene();
    const solid = new THREE.Mesh(box, paint);
    const glow = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    scene.add(solid, glow);
    expect([...cast(pass, scene).keys()]).toEqual([solid]);
    expect(solid.material).toBe(paint);
    expect(solid.layers.mask).toBe(1);
  });

  it('gives unlike meshes depth materials of their own, the same ones every frame', () => {
    const pass = new SunShadowPass();
    const scene = new THREE.Scene();
    const one = new THREE.Mesh(box, paint);
    const two = new THREE.Mesh(box, paint);
    const many = new THREE.InstancedMesh(box, paint, 2);
    const coloured = new THREE.InstancedMesh(box, paint, 2);
    coloured.setColorAt(0, new THREE.Color());
    const ship = new THREE.Mesh(box, paint);
    const shipDepth = new THREE.MeshBasicMaterial();
    ship.userData[SUN_DEPTH_MATERIAL] = shipDepth;
    scene.add(one, two, many, coloured, ship);
    const first = cast(pass, scene);
    expect(first.get(one)).toBe(first.get(two));
    expect(first.get(ship)).toBe(shipDepth);
    expect(new Set([one, many, coloured, ship].map((m) => first.get(m))).size).toBe(4);
    expect([...cast(pass, scene)]).toEqual([...first]);
  });
});
