import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

// The repository's own checks, run in throwaway copies with stand-ins for vite and claude.

const ROOT = join(__dirname, '..');
const made: string[] = [];
afterEach(() => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

/** A temporary tree holding copies of `scripts` and the given files. */
function copyOf(scripts: string[], files: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'mouthlife-tools-'));
  made.push(root);
  for (const script of scripts) {
    mkdirSync(dirname(join(root, script)), { recursive: true });
    copyFileSync(join(ROOT, script), join(root, script));
  }
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
    if (text.startsWith('#!')) chmodSync(join(root, name), 0o755);
  }
  return root;
}

function run(command: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}) {
  return new Promise<{ code: number; out: string }>((resolve) => {
    execFile(command, args, { cwd, env: { ...process.env, ...env }, timeout: 30_000 }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code ?? 1) : 0, out: `${stdout}${stderr}` });
    });
  });
}

describe('build-pages refuses to publish a test build', () => {
  const fakeVite = (extra: string) => `
    const fs = require('node:fs');
    const quest = process.argv.includes('quest');
    const out = quest ? 'dist-quest' : 'dist';
    fs.mkdirSync(out + '/assets', { recursive: true });
    fs.writeFileSync(out + '/index.html', '<title>x</title>');
    if (quest) fs.writeFileSync(out + '/sw.js', '');
    fs.writeFileSync(out + '/assets/' + (quest ? 'quest-abcdefgh.js' : 'index-abcdefgh.js'), ${JSON.stringify(extra)});
  `;
  const publish = async (bundle: string) => {
    const root = copyOf(['scripts/build-pages.mjs', 'scripts/quest/allowedFiles.mjs'], {
      'node_modules/vite/bin/vite.js': fakeVite(bundle),
      'store/store-versions.json': '{"windows":"1.0.0.0"}',
    });
    return run(process.execPath, [join(root, 'scripts/build-pages.mjs')], root);
  };

  it('passes a published build', async () => {
    const result = await publish('play()');
    expect(result.out).toContain('dist/ is ready');
    expect(result.code).toBe(0);
  });

  it.each(['__MOUTHLIFE_DEBUG__', 'data-share-test-diary', '__MOUTHLIFE_QUEST__'])('fails on %s', async (marker) => {
    const result = await publish(`window["${marker}"]=1`);
    expect(result.code).not.toBe(0);
    expect(result.out).toContain(marker);
  });
});

describe.skipIf(process.platform === 'win32')('capture scripts never picture another checkout', () => {
  const serveFrom = async (fakeVite: string, port: number) => {
    const root = copyOf(['scripts/ms-store/browser.mjs'], {
      'dist/assets/app.js': '__MOUTHLIFE_DEBUG__',
      'node_modules/.bin/vite': `#!/usr/bin/env node\n${fakeVite}`,
    });
    const module = pathToFileURL(join(root, 'scripts/ms-store/browser.mjs')).href;
    const program = `const { serveDist } = await import(${JSON.stringify(module)});
      try { (await serveDist(${port})).stop(); console.log('served'); }
      catch (error) { console.log('refused: ' + error.message); }`;
    return (await run(process.execPath, ['--input-type=module', '-e', program], root)).out;
  };

  it('refuses when its own server dies on a taken port, although the port answers', async () => {
    const other = createServer((_, res) => res.end('another build'));
    await new Promise<void>((resolve) => other.listen(0, resolve));
    try {
      const { port } = other.address() as { port: number };
      const out = await serveFrom("setTimeout(() => { console.error('Port in use'); process.exit(1); }, 400);", port);
      expect(out).toMatch(/^refused: .*port taken/);
    } finally {
      other.close();
    }
  });

  it('serves once its own server has announced itself and answers', async () => {
    const free = createServer();
    await new Promise<void>((resolve) => free.listen(0, resolve));
    const { port } = free.address() as { port: number };
    await new Promise((resolve) => free.close(resolve));
    const out = await serveFrom(
      `require('node:http').createServer((q, s) => s.end('ok')).listen(${port}, () => console.log('  Local:   here'));`,
      port
    );
    expect(out).toMatch(/^served/);
  });
});

describe.skipIf(process.platform === 'win32')('a code review passes only over checks that passed', () => {
  const review = async (checks: string, verdict: string) => {
    const root = copyOf(['scripts/quest/sonnetQa.sh'], {
      'report.txt': `Findings: none.\n\n${checks}\n${verdict}\n`,
      'bin/claude': '#!/bin/sh\ncat >/dev/null\ncat "$REPORT_TEXT"\n',
    });
    const git = (...args: string[]) =>
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t', '-c', 'commit.gpgsign=false', ...args], { cwd: root, stdio: 'pipe' });
    git('init', '-q');
    git('add', 'scripts');
    git('commit', '-qm', 'one');
    git('commit', '-qm', 'two', '--allow-empty');
    const result = await run('bash', ['scripts/quest/sonnetQa.sh', 'A1', 'HEAD~1', 'out.md'], root, {
      PATH: `${join(root, 'bin')}:${process.env.PATH}`,
      REPORT_TEXT: join(root, 'report.txt'),
    });
    return result.code;
  };
  const clean = 'CHECKS RAN: tsc ok; vitest 3 files, 40 passed, 0 failed';

  it('passes a clean run', async () => {
    expect(await review(clean, 'VERDICT: PASS')).toBe(0);
    expect(await review(`**${clean}**`, '**VERDICT: PASS**')).toBe(0);
  });

  it('keeps a FAIL a FAIL', async () => {
    expect(await review(clean, 'VERDICT: FAIL')).toBe(1);
  });

  it.each([
    'CHECKS RAN: tsc failed; vitest 3 files, 40 passed, 0 failed',
    'CHECKS RAN: tsc ok; vitest 3 files, 39 passed, 1 failed',
    'CHECKS RAN: tsc ok; vitest 3 files, 30 passed, 10 failed',
    'CHECKS RAN: tsc ok; vitest 3 files, 40 passed, 0 failed tests, 1 failed suite',
    `${'CHECKS RAN: tsc ok; vitest 3 files, 40 passed, 0 failed'}\nNot checked: the browser rounds.`,
  ])('never passes "%s"', async (checks) => {
    expect(await review(checks, 'VERDICT: PASS')).toBe(2);
  });
});
