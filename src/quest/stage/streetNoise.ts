// The shared enamel shader's noise (valueNoise in EnamelBiophysicsMaterial.ts) as a small picture of its
// cells, for the Quest's street (streetShader.ts). Near the eye that shader asks for the noise more than ten
// times a pixel, and each time works out four cells; read from the picture, the graphics chip blends the
// four in one step. Measured on a phone, that is 2 to 3 ms of a 25 ms frame for both eyes.
//
// The pattern is the same one: hash21 takes 34x and 21y by their share of 100, so it repeats after 50 cells
// along x and 100 along y, and the picture holds exactly one repeat.
import * as THREE from 'three';

/** One repeat of the noise, in cells. */
export const NOISE_CELLS = { x: 50, y: 100 } as const;

/** hash21 of the shared shader, for a whole-numbered cell (0 to 1). */
export function noiseCell(x: number, y: number): number {
  const share = (v: number) => (v - 100 * Math.floor((v + 0.5) * 0.01)) * 0.01;
  const px = share(x * 34);
  const py = share(y * 21);
  const d = px * (px + 45.32) + py * (py + 45.32);
  const v = (px + d) * (py + d);
  return v - Math.floor(v);
}

function noisePicture(): THREE.DataTexture {
  const data = new Uint16Array(NOISE_CELLS.x * NOISE_CELLS.y);
  for (let y = 0; y < NOISE_CELLS.y; y++) for (let x = 0; x < NOISE_CELLS.x; x++) data[y * NOISE_CELLS.x + x] = THREE.DataUtils.toHalfFloat(noiseCell(x, y));
  const t = new THREE.DataTexture(data, NOISE_CELLS.x, NOISE_CELLS.y, THREE.RedFormat, THREE.HalfFloatType);
  t.name = 'quest-street-noise';
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** One picture for the app: every city's street shares it. */
export const streetNoiseUniforms: { uQuestCells: THREE.IUniform<THREE.Texture> } = { uQuestCells: { value: noisePicture() } };
