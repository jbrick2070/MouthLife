import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeKit, decodeMesh, type ModelMesh } from '../src/engine/render/models/modelFile';

const bytes = (path: string): Uint8Array => new Uint8Array(readFileSync(path));
const buffer = (path: string): ArrayBuffer => {
  const b = readFileSync(path);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

function check(mesh: ModelMesh, name: string): void {
  expect(mesh.vertexCount, name).toBeGreaterThan(0);
  expect(mesh.indices.length % 3, name).toBe(0);
  for (const list of [mesh.positions, mesh.normals, mesh.colors]) expect(list.every(Number.isFinite), name).toBe(true);
  // its largest side is a real size, and no normal is missing
  expect(Math.max(...mesh.max.map((v, i) => v - mesh.min[i])), name).toBeGreaterThan(0.01);
}

describe('the 3D model files the game ships', () => {
  it('every city kit decodes', () => {
    const files = readdirSync('src/assets/models/cities').filter((f) => f.endsWith('.mlk'));
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const f of files) {
      const kit = decodeKit(buffer(`src/assets/models/cities/${f}`), f);
      expect(kit.size, f).toBeGreaterThan(0);
      for (const [name, model] of kit) {
        check(model.near, `${f} ${name}`);
        check(model.far, `${f} ${name}_far`);
      }
    }
  });

  it('every street prop decodes', () => {
    const files = readdirSync('src/assets/models/props').filter((f) => f.endsWith('.mlp'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) check(decodeMesh(bytes(`src/assets/models/props/${f}`), f), f);
  });

  it('a cut or foreign file is refused, not drawn', () => {
    const file = bytes('src/assets/models/props/kerb_lamp.mlp');
    expect(() => decodeMesh(file.subarray(0, file.length - 2), 'cut')).toThrow(/cut/);
    expect(() => decodeMesh(new Uint8Array(100), 'zeros')).toThrow(/not an MLP1/);
    expect(() => decodeKit(new ArrayBuffer(16), 'zeros')).toThrow(/not an MLK1/);
  });

  // A file under 4 KB would be built into the code as a data: address. The Windows app's rules let the game read
  // only its own files, so there the street lamps' bulbs were refused, and every street prop with them.
  it('every one stays a file of its own in the built game', () => {
    const dir = 'src/engine/render/models';
    const imports = readdirSync(dir)
      .filter((name) => name.endsWith('.ts'))
      .flatMap((name) => [...readFileSync(`${dir}/${name}`, 'utf8').matchAll(/from '([^']*assets\/models\/[^']*)'/g)].map((m) => m[1]));
    expect(imports.length).toBeGreaterThan(30);
    expect(imports.filter((spec) => !spec.endsWith('?url&no-inline'))).toEqual([]);
  });
});
