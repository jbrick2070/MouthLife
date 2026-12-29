#!/usr/bin/env node
/**
 * Copies the web build into the Android app (`npx cap sync android`), after checking which kind of
 * build `dist/` holds, so a test build can never end up in a Play release by accident.
 *
 *   npm run build      && npm run android:sync        a release (refuses a test build in dist/)
 *   npm run build:test && npm run android:sync:test   a test build for the Play closed test
 *
 * `npm run build` and `npm run build:test` both write `dist/`, and the Android copy of it is not
 * kept in git, so nothing else would show which one went in. A test build carries the test diary's
 * share button (`data-share-test-diary`) and debug hook. A release build has neither.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const DIST = join(ROOT, 'dist');
const wantTest = process.argv.includes('--test');

if (!existsSync(join(DIST, 'assets')) || !existsSync(join(DIST, 'index.html'))) {
  console.error('dist/ has no build. Run `npm run build` (release) or `npm run build:test` first.');
  process.exit(1);
}

// Match verifyReleaseWebAssets and android-check-bundle before Capacitor
// replaces the current assets. Debug installs do not run the Gradle release guard.
const markers = ['data-share-test-diary', '__MOUTHLIFE_DEBUG__'];
const found = new Set();
for (const file of readdirSync(DIST, { recursive: true, withFileTypes: true })) {
  if (!file.isFile() || !/\.(js|html)$/.test(file.name)) continue;
  const text = readFileSync(join(file.parentPath, file.name), 'utf8');
  for (const marker of markers) if (text.includes(marker)) found.add(marker);
}
if (found.size > 0 && found.size !== markers.length) {
  console.error('dist/ has only part of a test build. Rebuild with `npm run build` or `npm run build:test` before syncing.');
  process.exit(1);
}
const isTestBuild = found.size === markers.length;

if (isTestBuild && !wantTest) {
  console.error('dist/ holds a TEST build (it keeps a test diary). Run `npm run build` for a release,');
  console.error('or `npm run android:sync:test` if a test build is what you want in the Android app.');
  process.exit(1);
}
if (!isTestBuild && wantTest) {
  console.error('dist/ holds a release build. Run `npm run build:test` first for a test build.');
  process.exit(1);
}

console.log(`dist/ holds a ${isTestBuild ? 'TEST' : 'release'} build: copying it into the Android app.`);
const cli = join(ROOT, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor');
const result = spawnSync(process.execPath, [cli, 'sync', 'android'], { cwd: ROOT, stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
