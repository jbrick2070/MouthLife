import { it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { decodeProp } from '/private/tmp/mouthlife-quest/src/quest/stage/propAssets';
it('b', () => {
  const dir = '/private/tmp/mouthlife-quest/src/quest/assets/props/';
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.mlp'))) {
    const m = decodeProp(readFileSync(dir + f), f);
    console.log(f, m.min.map((v) => v.toFixed(3)).join(','), m.max.map((v) => v.toFixed(3)).join(','), m.indexCount / 3);
  }
});
