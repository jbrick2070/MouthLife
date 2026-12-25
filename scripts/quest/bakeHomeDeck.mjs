// Bakes the picture of Home's round deck (src/quest/places/homeDeck.ts): the plates' paint, the light of
// the lamp, the globe and the teal edge, and the soft shadows of the furniture where HOME_FURNITURE puts it.
//
//   [BLENDER=/path/to/blender] node scripts/quest/bakeHomeDeck.mjs
//
// The shapes come from the game's own code and the furniture from its .mlp files, so the shadows lie where
// the things stand. Run it again after moving either. vr_home_deck.webp: 1024 x 1024, seen from above, the
// far edge on the top row; two plain patches lie inside the window, where there is no floor.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '../..');
const esbuild = createRequire(join(root, 'node_modules/vite/package.json'))('esbuild');
const work = mkdtempSync(join(tmpdir(), 'home-deck-'));
try {
  await esbuild.build({
    stdin: {
      contents: `export * from './src/quest/places/homeDeck'; export { decodeProp } from './src/quest/stage/propAssets';`,
      resolveDir: root,
      loader: 'ts',
    },
    bundle: true, format: 'esm', platform: 'node', outfile: join(work, 'deck.mjs'), logLevel: 'error',
    banner: { js: 'const __glob = () => ({});' },
    define: { 'import.meta.glob': '__glob', 'import.meta.env.MODE': '"bake"', 'import.meta.env.DEV': 'false', 'import.meta.env.PROD': 'true' },
    plugins: [{ name: 'url', setup(b) {
      b.onResolve({ filter: /\?url$/ }, (a) => ({ path: a.path, namespace: 'url' }));
      b.onLoad({ filter: /.*/, namespace: 'url' }, () => ({ contents: 'export default ""' }));
    } }],
  });
  const deck = await import(pathToFileURL(join(work, 'deck.mjs')).href);
  const shapes = {};
  for (const [name, g] of Object.entries(deck.deckParts())) {
    const p = Array.from(g.getAttribute('position').array);
    shapes[name] = { positions: p, indices: g.index ? Array.from(g.index.array) : Array.from({ length: p.length / 3 }, (_, i) => i) };
  }
  for (const [name, at] of Object.entries(deck.HOME_FURNITURE)) {
    const file = readFileSync(join(root, `src/quest/assets/vr/${name}.mlp`));
    const m = deck.decodeProp(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), name);
    const [c, s] = [Math.cos(at.yaw), Math.sin(at.yaw)];
    const positions = [];
    for (let i = 0; i < m.positions.length; i += 3) {
      const [x, y, z] = [m.positions[i] * at.scale, m.positions[i + 1] * at.scale, m.positions[i + 2] * at.scale];
      positions.push(at.pos[0] + x * c + z * s, at.pos[1] + y, at.pos[2] - x * s + z * c);
    }
    let indices = Array.from(m.indices);
    // The lamp's ball gives the light, so it casts no shadow of its own.
    if (name === 'vr_home_lamp') {
      const all = indices;
      indices = all.filter((_, k) => [0, 1, 2].every((e) => m.positions[all[k - (k % 3) + e] * 3 + 1] < deck.LAMP_BALL.from));
    }
    shapes[name] = { positions, indices };
  }
  const lamp = deck.HOME_FURNITURE.vr_home_lamp;
  const about = {
    deck: deck.DECK,
    half: deck.DECK_PICTURE_HALF_M,
    lamp: { pos: [lamp.pos[0], lamp.pos[1] + deck.LAMP_BALL.y * lamp.scale, lamp.pos[2]], r: deck.LAMP_BALL.r * lamp.scale },
  };
  writeFileSync(join(work, 'shapes.json'), JSON.stringify({ shapes, about }));
  execFileSync(process.env.BLENDER ?? 'blender', [
    '--background', '--factory-startup', '--disable-autoexec', '--threads', '4', '--python-exit-code', '1',
    '--python', join(import.meta.dirname, 'bakeHomeDeck.py'), '--', '--shapes', join(work, 'shapes.json'), '--out', join(work, 'deck.png'),
  ], { stdio: ['ignore', 'ignore', 'inherit'] });
  const out = join(root, 'src/quest/assets/vr/vr_home_deck.webp');
  execFileSync('cwebp', ['-quiet', '-q', '90', '-m', '6', join(work, 'deck.png'), '-o', out]);
  if (process.env.KEEP_PNG) writeFileSync(process.env.KEEP_PNG, readFileSync(join(work, 'deck.png')));
  const bytes = readFileSync(out);
  console.log(`vr_home_deck.webp ${bytes.length} bytes ${createHash('sha256').update(bytes).digest('hex')}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
