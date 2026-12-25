import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const WORKFLOW = readFileSync(join(__dirname, '..', '.github/workflows/native-apple.yml'), 'utf8').replace(/\r\n/g, '\n');

/** Each `- name:` step of the native job, as raw text. */
const steps = (): Map<string, string> =>
  new Map(
    WORKFLOW.split(/\n {6}- name: /)
      .slice(1)
      .map((chunk) => [chunk.slice(0, chunk.indexOf('\n')).trim(), chunk] as const)
  );

describe('M09 native CI fails when the Swift tests fail', () => {
  it('runs every step with pipefail, so `swift test | tee` keeps the test exit code', () => {
    // GitHub runs an explicit `shell: bash` as `bash --noprofile --norc -eo pipefail {0}`; the
    // unspecified default is `bash -e {0}`, where a pipe reports only its last command.
    expect(WORKFLOW).toMatch(/defaults:\n\s+run:\n(?:\s+.*\n)*?\s+shell: bash\n/);
    const test = steps().get('Swift engine tests');
    expect(test).toBeDefined();
    expect(test).toMatch(/shell: bash/);
    expect(test).toMatch(/set -o pipefail\n\s+swift test 2>&1 \| tee \.\.\/native-out\/swift-test\.log/);
  });

  it('every piped step whose result matters either uses pipefail or checks the log itself', () => {
    for (const [name, body] of steps()) {
      const run = body.slice(body.indexOf('run:'));
      if (!/\|\s*tee\b/.test(run)) continue;
      const checksLog = /grep -q "BUILD SUCCEEDED"/.test(run);
      expect(/set -o pipefail|set -euo pipefail/.test(run) || checksLog, name).toBe(true);
    }
  });

  it('still writes the summary and uploads the logs after a failure', () => {
    const all = steps();
    expect(all.get('Summary')).toMatch(/if: always\(\)/);
    expect(all.get('Upload screenshots and logs')).toMatch(/if: always\(\)/);
    expect(all.get('Build for iPhone simulator')).toMatch(/if: \$\{\{ !cancelled\(\) \}\}/);
  });
});

describe('the native CI runs when a file the Swift tests read changes', () => {
  const root = join(__dirname, '..');
  const tests = join(root, 'native-apple/Tests');
  // Every repository path named in a Swift test string, outside native-apple/.
  const read = new Set<string>();
  for (const file of readdirSync(tests, { recursive: true, encoding: 'utf8' })) {
    if (!file.endsWith('.swift')) continue;
    for (const [, literal] of readFileSync(join(tests, file), 'utf8').matchAll(/"((?:src|tests|docs|scripts|public|store|android|windows)\/[^"\\\s]*)/g)) {
      const path = literal.replace(/\/$/, '');
      // A path that does not exist is one a test asserts is gone.
      if (existsSync(join(root, path))) read.add(path);
    }
  }
  const paths = WORKFLOW.slice(WORKFLOW.indexOf('    paths:'), WORKFLOW.indexOf('  workflow_dispatch:'));
  const watched = [...paths.matchAll(/^ {6}- '([^']+)'/gm)].map((m) => m[1]);

  it('watches each of them on push', () => {
    expect(read.size).toBeGreaterThan(8);
    const missed = [...read].filter((path) => {
      const probe = statSync(join(root, path)).isDirectory() ? `${path}/x` : path;
      return !watched.some((w) => (w.endsWith('/**') ? probe.startsWith(w.slice(0, -2)) : probe === w));
    });
    expect(missed).toEqual([]);
  });
});
