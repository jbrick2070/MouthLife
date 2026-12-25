import { execFile } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

// The translation script, run in throwaway copies with a stand-in for agy.

const ROOT = join(__dirname, '..');
const made: string[] = [];
afterEach(() => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function copyOf(script: string, files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'mouthlife-i18n-test-'));
  made.push(root);
  mkdirSync(dirname(join(root, script)), { recursive: true });
  copyFileSync(join(ROOT, script), join(root, script));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  return root;
}

function run(args: string[], cwd: string, env: NodeJS.ProcessEnv = {}) {
  return new Promise<{ code: number; out: string }>((resolve) => {
    execFile(process.execPath, args, { cwd, env: { ...process.env, ...env }, timeout: 30_000 }, (error, stdout, stderr) => {
      resolve({ code: error ? Number(error.code ?? 1) : 0, out: `${stdout}${stderr}` });
    });
  });
}

const EN = ['Brush', 'Floss', 'Rinse'];
const OLD = { Brush: 'Cepilla', Floss: 'Usa hilo', Rinse: 'Enjuaga' };
const BASE = { Brush: 'base 1', Floss: 'base 2', Rinse: 'base 3' };
const OLD_GLOSSARY = { floss: 'hilo' };

/** `agy` answers the glossary prompt and the batch prompt with these two replies. */
async function translate(reply: { glossary?: string; batch: string; status?: number }, ...flags: string[]) {
  return translateTo('es', reply, ...flags);
}

async function translateTo(lang: string, reply: { glossary?: string; batch: string; again?: string; status?: number }, ...flags: string[]) {
  const root = copyOf('scripts/i18n-translate.mjs', {
    'src/i18n/strings.en.json': JSON.stringify(EN),
    [`src/i18n/locales/${lang}.json`]: JSON.stringify(OLD),
    [`src/i18n/locales/${lang}.glossary.json`]: JSON.stringify(OLD_GLOSSARY),
    'src/i18n/locales/zh-Hant.json': JSON.stringify(BASE),
    'bin/agy': `#!/usr/bin/env node
      const prompt = process.argv[process.argv.length - 1];
      process.stdout.write(prompt.includes('These are game terms') ? ${JSON.stringify(reply.glossary ?? 'no')} : prompt.includes('"3":') ? ${JSON.stringify(reply.batch)} : ${JSON.stringify(reply.again ?? '{}')});
      process.exit(${reply.status ?? 0});`,
  });
  chmodSync(join(root, 'bin/agy'), 0o755);
  const result = await run([join(root, 'scripts/i18n-translate.mjs'), lang, ...flags], root, {
    PATH: `${join(root, 'bin')}:${process.env.PATH}`,
    TMPDIR: root,
  });
  const read = (file: string) => JSON.parse(readFileSync(join(root, 'src/i18n/locales', file), 'utf8'));
  return { ...result, strings: read(`${lang}.json`), glossary: read(`${lang}.glossary.json`) };
}

describe.skipIf(process.platform === 'win32')('a translation run cannot empty a language', () => {
  it.each([
    ['signed out', { batch: '{"1":"Please sign in"}', status: 1 }],
    ['not answering with JSON', { batch: 'Please sign in.' }],
  ])('keeps every string when agy is %s, and says so', async (_, reply) => {
    const result = await translate(reply, '--redo');
    expect(result.strings).toEqual(OLD);
    expect(result.glossary).toEqual(OLD_GLOSSARY);
    expect(result.code).toBe(1);
    expect(result.out).toContain('3 strings left');
  });

  it('--redo replaces what arrives, keeps the rest and reports them', async () => {
    const result = await translate({ batch: '{"2":"Pasa el hilo"}' }, '--redo');
    expect(result.strings).toEqual({ ...OLD, Floss: 'Pasa el hilo' });
    expect(result.code).toBe(1);
  });

  it('--redo makes a fresh glossary and exits 0 when everything arrives', async () => {
    const terms = /const GLOSSARY_TERMS = \[([\s\S]*?)\];/.exec(readFileSync(join(ROOT, 'scripts/i18n-translate.mjs'), 'utf8'))![1];
    const fresh = Object.fromEntries([...terms.matchAll(/'([^']+)'/g)].map((m) => [m[1], `nuevo ${m[1]}`]));
    const result = await translate({ glossary: JSON.stringify(fresh), batch: '{"1":"A","2":"B","3":"C"}' }, '--redo');
    expect(result.strings).toEqual({ Brush: 'A', Floss: 'B', Rinse: 'C' });
    expect(result.glossary).toEqual(fresh);
    expect(result.code).toBe(0);
  });

  it('does not take an error object for a glossary', async () => {
    const result = await translate({ glossary: '{"error":"quota"}', batch: '{"1":"A","2":"B","3":"C"}' }, '--redo');
    expect(result.glossary).toEqual(OLD_GLOSSARY);
    expect(result.out).toContain('keeping the old one');
  });

  it('adapting another region does not take an error object for "no change"', async () => {
    const result = await translateTo('zh-HK', { batch: '{"error":"quota"}' }, '--from', 'zh-Hant', '--redo');
    expect(result.strings).toEqual(OLD);
    expect(result.code).toBe(1);
  });

  it('adapting keeps the old text for a broken answer, and takes the other region’s where nothing changes', async () => {
    const result = await translateTo('zh-HK', { batch: '{"1":"new {0}","2":"new 2"}', again: '{"1":"new {0}"}' }, '--from', 'zh-Hant', '--redo');
    expect(result.strings).toEqual({ Brush: OLD.Brush, Floss: 'new 2', Rinse: BASE.Rinse });
    expect(result.code).toBe(1);
  });
});
