import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Tokyo's painted evening has one Mount Fuji at most, and never in the east, where the stage has 1940 Chicago. The
 * stage strip leaves it to the drawing, which has it at the west end; the VR sky, whose city has no drawn one, paints
 * it in the west-south-west. Read from the shipped pictures: the snow's ribs make a level line across the mountain
 * uneven, and clear sky is smooth there.
 */
const look = readFileSync('scripts/quest/sky/tokyo.glsl', 'utf8');
const define = (name: string): number => Number(new RegExp(`^#define ${name} (\\S+)$`, 'm').exec(look)![1]);
/** The bearing where the mountain once stood, in the strip and in the VR sky. */
const EAST = 96;
/** Degrees up: well below the summit (17), well above the crystal range. */
const HEIGHT = 11;
/** The bearings, degrees to each side of the summit, that the line takes in. */
const ACROSS = [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5];

function picture(path: string): (x: number, y: number) => number {
  const pam = spawnSync('dwebp', ['-quiet', path, '-pam', '-o', '-'], { maxBuffer: 1 << 26 }).stdout;
  const [width, depth] = ['WIDTH', 'DEPTH'].map((k) => Number(new RegExp(`${k} (\\d+)`).exec(pam.toString('latin1', 0, 200))![1]));
  const data = pam.subarray(pam.indexOf('ENDHDR\n') + 7);
  return (x, y) => {
    const i = (Math.floor(y) * width + Math.floor(x)) * depth;
    return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  };
}
/** Brightest less darkest along a line, in levels of 255. */
const uneven = (line: number[]): number => Math.max(...line) - Math.min(...line);

describe.skipIf(spawnSync('dwebp', ['-version']).status !== 0)("Tokyo's painted sky", () => {
  it.each(['src/assets/models/sky/tokyo.webp', 'native-apple/MouthLifeApp/AppleModels/sky/tokyo.webp'])('%s: clear sky behind Chicago', (path) => {
    const at = picture(path);
    // bake.mjs: bearings 20 to 120 across 2048 pixels; 0.8 to 24.8 degrees up in the upper 384 rows
    const line = ACROSS.map((a) => at(((EAST + a - 20) / 100) * 2048, 384 * (1 - (HEIGHT - 0.8) / 24)));
    expect(uneven(line)).toBeLessThan(4);
  });

  it('VR: no mountain in the east, one in the west-south-west', () => {
    const fuji = ((define('CONE_AZ') + 180) % 360) - 180;
    expect(define('CONE_H')).toBeGreaterThan(HEIGHT);
    expect(fuji).toBeGreaterThan(-125);
    expect(fuji).toBeLessThan(-95);
    const line = (middle: number): number[] => {
      const face = picture(`src/quest/assets/sky/tokyo/${middle > 0 ? 'px' : 'nx'}.webp`);
      return ACROSS.map((a) => {
        const [az, el] = [middle + a, HEIGHT].map((d) => (d * Math.PI) / 180);
        // a cube face looking east (right is south) or west (right is north)
        const [right, down] = [Math.cos(az) / Math.abs(Math.sin(az)), -Math.tan(el) / Math.abs(Math.sin(az))];
        return face((middle > 0 ? right : -right) * 512 + 512, down * 512 + 512);
      });
    };
    expect(uneven(line(EAST))).toBeLessThan(4);
    expect(uneven(line(fuji))).toBeGreaterThan(8);
  });

  it('both looks are the same but for what the strip leaves out', () => {
    expect(readFileSync('scripts/web-models/sky/tokyo.glsl', 'utf8')).toBe(look);
  });
});
