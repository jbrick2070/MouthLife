import { readFileSync, readdirSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildCompanionArchGroup } from '../src/engine/render/CartridgeMeshBuilder';
import { decodeMesh } from '../src/engine/render/models/modelFile';

describe('the gum ridge of the mouth', () => {
  it('has no tip where a slice falls between two teeth or past the last one', () => {
    const arch = buildCompanionArchGroup(new THREE.ShaderMaterial());
    const gum = arch.group.children[1] as THREE.Mesh;
    const at = gum.geometry.getAttribute('position');
    const rows = 11;
    // how far the ridge's two feet stand apart, slice by slice along the arch
    const width = Array.from({ length: at.count / rows }, (_, a) =>
      Math.hypot(at.getX(a * rows) - at.getX(a * rows + rows - 1), at.getZ(a * rows) - at.getZ(a * rows + rows - 1)));
    const spikes: number[] = [];
    for (let a = 1; a < width.length - 1; a++) {
      if (width[a] - Math.max(width[a - 1], width[a + 1]) > 0.1) spikes.push(a);
    }
    expect(spikes).toEqual([]);
    arch.dispose();
  });
});

describe('the sculpted teeth', () => {
  const folder = 'src/assets/models/teeth';

  it('have no folded triangle, which shows as a black sliver', () => {
    for (const file of readdirSync(folder).filter((f) => f.endsWith('.mlp'))) {
      const mesh = decodeMesh(new Uint8Array(readFileSync(`${folder}/${file}`)), file);
      const point = (i: number) => new THREE.Vector3().fromArray(mesh.positions, i * 3);
      const folded: number[] = [];
      for (let t = 0; t < mesh.indices.length / 3; t++) {
        const corners = [0, 1, 2].map((k) => mesh.indices[t * 3 + k]);
        const [a, b, c] = corners.map(point);
        const face = b.sub(a).cross(c.sub(a));
        const lit = corners.reduce((sum, i) => sum.add(new THREE.Vector3().fromArray(mesh.normals, i * 3)), new THREE.Vector3());
        if (face.dot(lit) < 0) folded.push(t);
      }
      expect(folded, file).toEqual([]);
    }
  });
});
