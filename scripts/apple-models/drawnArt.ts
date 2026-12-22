/**
 * Writes the panels' drawings (src/ui/drawnArt.ts: the chart's teeth and a picture for each upgrade) into the
 * Apple app's asset catalog as vector pictures, so both editions show the same art from one source.
 *
 *   npx vite-node scripts/apple-models/drawnArt.ts --write
 *
 * tests/graphicsRefresh.test.ts fails if a written picture is out of date.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { ToothCategory } from '../../src/config/dentalChart';
import { UPGRADE_CATALOG } from '../../src/config/upgrades';
import { chartToothSvg, upgradeArtSvg } from '../../src/ui/drawnArt';

export const CATALOG = 'native-apple/MouthLifeApp/Assets.xcassets/DrawnArt';

/** The outline each kind of tooth has on the web's chart (`.tooth-cell.cat-*` in main.css). */
const EDGE: Readonly<Record<ToothCategory, string>> = { incisor: '#cffafe', canine: '#fef3c7', premolar: '#dbeafe', molar: '#f3e8ff' };

/** A drawing as a file of its own: its size, and paint in place of the web's style sheet. */
function standalone(svg: string, w: number, h: number, edge = ''): string {
  const body = svg
    .replace(/^.*?(<svg)[^>]*>/s, `$1 xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`)
    .replace(/<\/svg>.*$/s, '</svg>\n')
    .replace('class="tooth-art-root"', 'fill="#e9d3ae"')
    .replace('class="tooth-art-crown"', `fill="#f5fbff" stroke="${edge}" stroke-width="1.2"`)
    .replace('class="tooth-art-line"', 'fill="none" stroke="#a9c1d3" stroke-width="1.3" stroke-linecap="round"');
  if (body.includes('class=')) throw new Error('a drawing still needs the web style sheet');
  return body;
}

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;
const INFO = { author: 'xcode', version: 1 };

/** Every file of the catalog folder: its path under `CATALOG`, and its text. */
export function drawnArtFiles(): Map<string, string> {
  const files = new Map([['Contents.json', json({ info: INFO })]]);
  const add = (name: string, svg: string): void => {
    files.set(`${name}.imageset/${name}.svg`, svg);
    files.set(
      `${name}.imageset/Contents.json`,
      json({ images: [{ filename: `${name}.svg`, idiom: 'universal' }], info: INFO, properties: { 'preserves-vector-representation': true } })
    );
  };
  // Upper teeth only: the Apple chart is an arch, and turns each tooth to its place on it.
  for (const c of Object.keys(EDGE) as ToothCategory[]) add(`chart_${c}`, standalone(chartToothSvg(c, false), 32, 44, EDGE[c]));
  for (const u of UPGRADE_CATALOG) add(`upgrade_${u.id}`, standalone(upgradeArtSvg(u.id), 80, 80));
  return files;
}

if (process.argv.includes('--write')) {
  for (const [path, text] of drawnArtFiles()) {
    const file = join(CATALOG, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  console.log(`wrote ${drawnArtFiles().size} files to ${CATALOG}`);
}
