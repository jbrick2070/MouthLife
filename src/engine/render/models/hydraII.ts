import * as THREE from 'three';
import kit from '../../../../native-apple/MouthLifeApp/AppleModels/hydra-ii.json?raw';
import { NO_SUN_SHADOW } from '../SunShadowPass';

// Shared with HydraModel.swift. The stations of each rail are [x, y, z, half height, half width].
// +X is forward. Mirror the starboard half, shading the eight faces from top to keel, so even a
// low quality phone can draw both detailed foils in a single call without a texture or a light.
type Rail = [string, number[][]];
interface Kit { finishes: Record<string, string[]>; foils: Rail[]; wash: Rail[] }
const profile = [[-.6,1],[.6,1],[1,.55],[1,-.55],[.6,-1],[-.6,-1],[-1,-.55],[-1,.55]];

export function hydraIIMesh(wash: boolean): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const data = JSON.parse(kit) as Kit;
  const positions: number[] = [], colors: number[] = [];
  for (const [finish, rail] of wash ? data.wash : data.foils) {
    const swatch = data.finishes[finish].map((hex) => new THREE.Color('#' + hex));
    for (const sign of [-1, 1]) {
      const emit = ([x,y,z,h,w]: number[], side: number, tint: number) => {
        const [u,v] = profile[side % 8];
        positions.push(x, y + h * v, sign * (z + w * u));
        const {r,g,b} = swatch[tint];
        colors.push(r,g,b);
      };
      for (let i = 0; i < 8; i++) {
        const tint = Math.min(i, 8 - i);
        for (let j = 1; j < rail.length; j++) {
          const a = rail[j - 1], b = rail[j];
          emit(a,i,tint); emit(a,i+1,tint); emit(b,i,tint);
          emit(b,i,tint); emit(a,i+1,tint); emit(b,i+1,tint);
        }
        if (i > 0 && i < 7) {
          for (const end of [rail[0], rail[rail.length - 1]]) {
            emit(end,0,1); emit(end,i,1); emit(end,i+1,1);
          }
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, transparent: wash, depthWrite: !wash,
  }));
  mesh.material.forceSinglePass = true;
  mesh.userData[NO_SUN_SHADOW] = true;
  if (wash) mesh.position.x = -0.93;
  mesh.visible = false;
  return mesh;
}
