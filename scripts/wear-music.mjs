#!/usr/bin/env node
/**
 * Copies the Apple Watch's three stage songs (native-apple/MouthLifeWatch/Music/watch_*.m4a: the
 * phone's songs cut per stage and made mono for a watch speaker, by make-watch-music.sh) into the
 * Wear OS app's res/raw, byte for byte (docs/wearos-plan.md §3.2, Q7: the same low-resolution watch
 * audio). docs/music/README.md ("Bundled Audio Rights") records them as the owner's own.
 *
 *   node scripts/wear-music.mjs --write   copy them again
 *   node scripts/wear-music.mjs --check   exit 1 when a copy is missing or differs (the Kotlin
 *                                         MusicAssetsTest checks the same SHA-256 sums)
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const FROM = join(ROOT, 'native-apple', 'MouthLifeWatch', 'Music');
const TO = join(ROOT, 'android', 'wear', 'src', 'main', 'res', 'raw');
const SONGS = ['watch_brush.m4a', 'watch_floss.m4a', 'watch_rinse.m4a'];

const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');

const write = process.argv.includes('--write');
const check = process.argv.includes('--check');
if (write === check) {
  console.error('usage: node scripts/wear-music.mjs --write | --check');
  process.exit(2);
}

let stale = 0;
for (const song of SONGS) {
  const from = join(FROM, song);
  const to = join(TO, song);
  if (write) {
    mkdirSync(TO, { recursive: true });
    copyFileSync(from, to);
    console.log(`${song} ${sha256(to)}`);
  } else if (!existsSync(to) || sha256(from) !== sha256(to)) {
    console.error(`stale: ${to} (run node scripts/wear-music.mjs --write)`);
    stale++;
  }
}
if (check) {
  if (stale) process.exit(1);
  console.log(`wear-music: ${SONGS.length} songs match the Apple Watch's cuts`);
}
