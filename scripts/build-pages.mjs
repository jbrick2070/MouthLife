#!/usr/bin/env node
/**
 * Builds the website GitHub Pages serves into dist/: the web game at the root, and the VR edition in
 * dist/vr/.
 *
 *   npm run build:pages
 *
 * Only the website is built this way. The Windows and Android packages wrap what `npm run build`
 * makes, which has no vr/ folder and no link to one.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLOWED_QUEST_FILES } from './quest/allowedFiles.mjs';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const VITE = join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js');
const VR_BUILD = join(ROOT, 'dist-quest');
const VR_PUBLISHED = join(ROOT, 'dist', 'vr');

function build(label, args) {
  console.log(`Building ${label}.`);
  const env = { ...process.env, MOUTHLIFE_VR_PAGE: '1' };
  const result = spawnSync(process.execPath, [VITE, 'build', ...args], { cwd: ROOT, stdio: 'inherit', env });
  if (result.status !== 0) {
    console.error(`${label} did not build.`);
    process.exit(result.status ?? 1);
  }
}

build('the web game', []);
build('the VR edition', ['--mode', 'quest']);

if (existsSync(VR_PUBLISHED)) {
  console.error('The web build already has a vr/ folder, so the VR edition cannot go there.');
  process.exit(1);
}
const files = readdirSync(VR_BUILD, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(VR_BUILD, join(entry.parentPath, entry.name)).replace(/\\/g, '/'));
const unexpected = files.filter((f) => !ALLOWED_QUEST_FILES.some((re) => re.test(f)));
if (unexpected.length > 0) {
  console.error(`The VR build holds files that must not be published: ${unexpected.join(', ')}`);
  process.exit(1);
}
for (const needed of ['index.html', 'sw.js']) {
  if (!files.includes(needed)) {
    console.error(`The VR build has no ${needed}.`);
    process.exit(1);
  }
}
cpSync(VR_BUILD, VR_PUBLISHED, { recursive: true });
console.log(`dist/ is ready: the web game, and the VR edition in dist/vr/ (${files.length} files).`);
