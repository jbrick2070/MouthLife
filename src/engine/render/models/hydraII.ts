import * as THREE from 'three';
import kit from '../../../../native-apple/MouthLifeApp/AppleModels/hydra-ii.json?raw';
import type { WorldRecord } from '../../types';
import { NO_SUN_SHADOW } from '../SunShadowPass';

// Shared with HydraModel.swift. The stations of each rail are [x, y, z, half height, half width].
// +X is forward. Mirror the starboard half, shading the eight faces from top to keel, so even a
// low quality phone can draw both detailed foils in a single call without a texture or a light.
type Rail = [string, number[][]];
interface Kit {
  finishes: Record<string, string[]>;
  foils: Rail[];
  wash: Rail[];
  canopy: number[][];
  canopyColors: string[][];
}

/** The three discoveries on the report, in ship space. No new saved state. */
export function hydraInlays(worlds: Record<string, WorldRecord> = {}) {
  return {
    reef: !!worlds.world_6?.completed,
    vault: !!worlds.world_8?.completed,
    baltimore: !!worlds.world_7?.completed,
  } as const;
}
export type HydraInlays = ReturnType<typeof hydraInlays>;

function paint(finish: string, sign: number, marks: HydraInlays) {
  // With the brush facing +X, port is -Z, even when we fly toward the camera.
  if (sign < 0 && marks.reef) return finish === 'iris' ? 'lagoon' : finish === 'pearl' ? 'foam' : finish;
  if (sign > 0 && marks.baltimore) return finish === 'iris' ? 'amber' : finish === 'pearl' ? 'sun' : finish;
  return finish;
}

const profile = [[-.6,1],[.6,1],[1,.55],[1,-.55],[.6,-1],[-.6,-1],[-1,-.55],[-1,.55]];

export function hydraIIGeometry(wash: boolean, marks: HydraInlays): THREE.BufferGeometry {
  const data = JSON.parse(kit) as Kit;
  const positions: number[] = [], colors: number[] = [];
  for (const [finish, rail] of wash ? data.wash : data.foils) {
    for (const sign of [-1, 1]) {
      const swatch = data.finishes[paint(finish, sign, marks)].map((hex) => new THREE.Color('#' + hex));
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
  if (!wash && marks.vault) {
    // Two tapered creases hug the canopy. Leave the glass and the live Surge Core clear.
    // Each station gives the ridge and where the two feet meet the hull. No end caps.
    const enamel = data.canopyColors.map(row => row.map(hex => new THREE.Color('#' + hex)));
    for (const sign of [-1, 1]) {
      for (const side of [-1, 1]) {
        const emit = (station: number, edge: number) => {
          const [x,y,z,h,w] = data.canopy[station];
          // Inside sill, the two faces at the ridge, outside sill.
          const { r, g, b } = enamel[side < 0 ? 1 - edge : 2 + edge][station];
          positions.push(x, y - edge * h, sign * (z + edge * side * w));
          colors.push(r,g,b);
        };
        for (let i = 1; i < data.canopy.length; i++) {
          const a = i - 1, b = i;
          emit(a,0); emit(a,1); emit(b,0);
          emit(b,0); emit(a,1); emit(b,1);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors,3));
  return geometry;
}

export function hydraIIMesh(wash: boolean, marks = hydraInlays()): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const mesh = new THREE.Mesh(hydraIIGeometry(wash, marks), new THREE.MeshBasicMaterial({
    vertexColors: true, side: THREE.DoubleSide, transparent: wash, depthWrite: !wash,
  }));
  mesh.material.forceSinglePass = true;
  mesh.userData[NO_SUN_SHADOW] = true;
  if (wash) mesh.position.x = -0.93;
  mesh.visible = false;
  return mesh;
}
