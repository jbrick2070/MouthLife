#!/usr/bin/env node
/**
 * Compares two Android App Bundles (or APKs) entry by entry: the same names and the same bytes.
 * Signature files under META-INF (*.SF, *.RSA, *.DSA, *.EC, MANIFEST.MF) are left out, since signing
 * is the one step expected to differ. Read-only: it unzips into a temporary folder and deletes it.
 *
 *   node scripts/android-compare-bundles.mjs <before.aab> <after.aab>
 *
 * Used to show that adding the Wear OS module did not change the phone bundle
 * (docs/wearos-plan.md §4): build the phone bundle from the same web assets before and after the
 * change and compare. `android:check-bundle` cannot show this and is not used for it.
 * Needs `unzip`. Exit 0: identical; 1: they differ (each difference is listed); 2: bad arguments.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

const [before, after] = process.argv.slice(2);
if (!before || !after || !existsSync(before) || !existsSync(after)) {
  console.error('usage: android-compare-bundles.mjs <before.aab> <after.aab> (both must exist)');
  process.exit(2);
}

const SIGNATURE = /^META-INF\/([^/]+\.(SF|RSA|DSA|EC)|MANIFEST\.MF)$/i;
const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));

const entries = (zip, work) => {
  const out = join(work, 'x');
  const r = spawnSync('unzip', ['-q', '-o', zip, '-d', out], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`could not unzip ${zip}: ${r.stderr.trim()}`);
  return new Map(walk(out)
    .map((f) => [relative(out, f).split(sep).join('/'), f])
    .filter(([rel]) => !SIGNATURE.test(rel))
    .map(([rel, f]) => [rel, createHash('sha256').update(readFileSync(f)).digest('hex')]));
};

const workA = mkdtempSync(join(tmpdir(), 'mouthlife-cmp-a-'));
const workB = mkdtempSync(join(tmpdir(), 'mouthlife-cmp-b-'));
try {
  const a = entries(before, workA);
  const b = entries(after, workB);
  const lines = [];
  for (const k of [...a.keys()].sort()) {
    if (!b.has(k)) lines.push(`only in before: ${k}`);
    else if (a.get(k) !== b.get(k)) lines.push(`changed: ${k}`);
  }
  for (const k of [...b.keys()].sort()) if (!a.has(k)) lines.push(`only in after: ${k}`);
  if (lines.length) {
    console.log(`${lines.length} difference(s):\n${lines.join('\n')}`);
    process.exitCode = 1; // not process.exit: that would skip the cleanup below
  } else {
    console.log(`identical: ${a.size} entries compared (signature files aside)`);
  }
} finally {
  rmSync(workA, { recursive: true, force: true });
  rmSync(workB, { recursive: true, force: true });
}
