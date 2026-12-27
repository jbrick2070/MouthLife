// The colours a painted sky lends to the haze, the far towers and the teeth, measured from the shipped pictures:
//   node scripts/quest/sky/measureSky.mjs
// prints the lines of CITY_SKY_LIGHT (src/quest/stage/skyLook.ts). Needs ffmpeg. Run it again after a new bake.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const SKIES = join(import.meta.dirname, '../../../src/quest/assets/sky');
const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const encoded = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

/** The mean colour (linear light) between two bearings and two heights, in degrees, as sRGB hex. */
function mean(faces, size, [west, east], [low, high]) {
  const sum = [0, 0, 0];
  let n = 0;
  for (let bearing = west; bearing <= east; bearing++) {
    for (let height = low; height <= high; height += 0.5) {
      const a = (bearing * Math.PI) / 180;
      const e = (height * Math.PI) / 180;
      const [x, y, z] = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
      const [ax, ay, az] = [x, y, z].map(Math.abs);
      const [face, u, v, m] =
        ax >= ay && ax >= az ? [x > 0 ? 'px' : 'nx', x > 0 ? -z : z, -y, ax] : ay >= az ? [y > 0 ? 'py' : 'ny', x, y > 0 ? z : -z, ay] : [z > 0 ? 'pz' : 'nz', z > 0 ? x : -x, -y, az];
      const at = (t) => Math.min(size - 1, Math.floor((t / m / 2 + 0.5) * size));
      const i = (at(v) * size + at(u)) * 3;
      for (let k = 0; k < 3; k++) sum[k] += linear(faces[face][i + k] / 255);
      n++;
    }
  }
  return `0x${sum.map((c) => Math.round(encoded(c / n) * 255).toString(16).padStart(2, '0')).join('')}`;
}

for (const city of ['toronto', 'new_orleans', 'tokyo', 'accra', 'orbit_aurora', 'geyser_reef', 'prism_vault', 'lantern_canals']) {
  const faces = {};
  for (const f of ['px', 'nx', 'py', 'ny', 'pz', 'nz']) {
    faces[f] = execFileSync('ffmpeg', ['-v', 'error', '-i', join(SKIES, city, `${f}.webp`), '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 });
  }
  const size = Math.sqrt(faces.px.length / 3);
  console.log(`  ${city}: { horizon: ${mean(faces, size, [-60, 60], [0, 3])}, up: ${mean(faces, size, [-180, 179], [28, 32])} },`);
}
