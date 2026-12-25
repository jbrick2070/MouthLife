#!/usr/bin/env node
/**
 * Builds the website GitHub Pages serves into dist/: the web game at the root, and the VR edition in
 * dist/vr/.
 *
 *   npm run build:pages
 *
 * Only the website is built this way. The Windows and Android packages wrap what `npm run build`
 * makes, which has no vr/ folder and no link to one.
 *
 * It also publishes store/store-versions.json at the website's root: the version live in the
 * Microsoft Store, which the Windows Store app reads to say that a newer one is there. It lives
 * outside public/ so the app packages never carry a copy and a change to it never touches them.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, readdirSync, readFileSync } from 'node:fs';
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

const STORE_VERSIONS = join(ROOT, 'store', 'store-versions.json');
const STORE_VERSIONS_PUBLISHED = join(ROOT, 'dist', 'store-versions.json');
if (existsSync(STORE_VERSIONS_PUBLISHED)) {
  console.error('The web build already has a store-versions.json; it belongs in store/, not public/.');
  process.exit(1);
}
const storeVersions = JSON.parse(readFileSync(STORE_VERSIONS, 'utf8'));
if (!/^\d{1,5}(?:\.\d{1,5}){3}$/.test(storeVersions.windows ?? '')) {
  console.error('store/store-versions.json needs "windows": the Store package version, such as "1.0.5.0".');
  process.exit(1);
}
copyFileSync(STORE_VERSIONS, STORE_VERSIONS_PUBLISHED);

// The website is public: none of the test hooks may be in it (stage.cjs and the Android bundle check
// the same for their packages).
const TEST_MARKERS = ['__MOUTHLIFE_DEBUG__', 'data-share-test-diary', '__MOUTHLIFE_QUEST__'];
const marked = readdirSync(join(ROOT, 'dist'), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && /\.(?:js|mjs|html|css|json|webmanifest)$/.test(entry.name))
  .flatMap((entry) => {
    const file = join(entry.parentPath, entry.name);
    const text = readFileSync(file, 'utf8');
    return TEST_MARKERS.filter((m) => text.includes(m)).map((m) => `${relative(ROOT, file).replace(/\\/g, '/')} (${m})`);
  });
if (marked.length > 0) {
  console.error(`A test build must not be published: ${marked.join(', ')}`);
  process.exit(1);
}
console.log(`dist/ is ready: the web game, the VR edition in dist/vr/ (${files.length} files) and store-versions.json (Windows ${storeVersions.windows}).`);
