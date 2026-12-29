import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import type { ConfigEnv, Plugin, UserConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import viteConfig from '../vite.config';
import { ALLOWED_QUEST_FILES, TEXT_FILE } from '../scripts/quest/allowedFiles.mjs';

// Quest slice Q0 (docs/quest-plan.md §3.2): MouthLife for Quest is a separate entry. Nothing the
// web page loads may reach src/quest/, and the Quest build has its own input, output folder and
// public folder while every other mode builds exactly as before.

const ROOT = resolve(__dirname, '..');
const QUEST_DIR = join(ROOT, 'src', 'quest');
const CODE = /\.(ts|tsx|js|mjs)$/;

/**
 * Every module specifier written in a source file: static, re-export, side-effect and dynamic
 * imports (with any `?url` / `?worker` / `?raw` query), plus file references Vite bundles without
 * an import: `new URL('…', import.meta.url)` (quoted or a plain template) and `new Worker('…')` /
 * `new SharedWorker('…')`.
 */
function specifiers(source: string): string[] {
  const out: string[] = [];
  const patterns = [
    /\b(?:import|export)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\bnew\s+URL\s*\(\s*['"`]([^'"`]+)['"`]\s*,\s*import\.meta\.url\s*\)/g,
    /\bnew\s+(?:Shared)?Worker\s*\(\s*['"]([^'"]+)['"]/g,
  ];
  for (const re of patterns) for (const m of source.matchAll(re)) out.push(m[1]);
  return out;
}

/** The specifiers written as `new URL('…', import.meta.url)` (often pictures, not code). */
function urlSpecifiers(source: string): Set<string> {
  return new Set([...source.matchAll(/\bnew\s+URL\s*\(\s*['"`]([^'"`]+)['"`]\s*,\s*import\.meta\.url\s*\)/g)].map((m) => m[1]));
}

/** The quoted patterns of each `import.meta.glob(...)` call. */
function globPatterns(source: string): string[] {
  const out: string[] = [];
  for (const call of source.matchAll(/import\.meta\.glob(?:<[^>]*>)?\s*\(\s*(\[[^\]]*\]|['"][^'"]+['"])/g)) {
    for (const m of call[1].matchAll(/['"]([^'"]+)['"]/g)) out.push(m[1]);
  }
  return out;
}

/** Where a specifier points before extensions are tried: `/x` is the project root's, as in Vite. */
function specifierPath(fromFile: string, spec: string, root: string): string {
  const path = spec.split('?')[0];
  return path.startsWith('/') ? join(root, path) : resolve(dirname(fromFile), path);
}

function resolveSpecifier(fromFile: string, spec: string, root: string): string | null {
  const base = specifierPath(fromFile, spec, root);
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts')]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

/** Files a glob pattern (relative to `fromFile`) matches, with `*` and `[...]` classes. */
function expandGlob(fromFile: string, pattern: string): string[] {
  const abs = resolve(dirname(fromFile), pattern);
  const dir = dirname(abs);
  if (!existsSync(dir)) return [];
  const name = abs.slice(dir.length + 1);
  const re = new RegExp(`^${name.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '[^/]*')}$`);
  return readdirSync(dir)
    .filter((f) => re.test(f))
    .map((f) => join(dir, f));
}

/**
 * Walks every relative import reachable from `entry`; returns all files reached. A specifier that
 * points into `questDir` is recorded even when no such file exists (a `new URL` or worker path to a
 * file not written yet still counts), so a guard on the result cannot be dodged by a typo.
 */
function walk(entry: string, questDir = QUEST_DIR, strict = true, root = ROOT): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!CODE.test(file)) continue; // json, css, pictures: reached, but import nothing
    const source = readFileSync(file, 'utf8');
    const urls = urlSpecifiers(source);
    for (const spec of specifiers(source)) {
      if (!spec.startsWith('.') && !spec.startsWith('/')) continue; // packages and virtual modules
      const raw = specifierPath(file, spec, root);
      if (raw === questDir || raw.startsWith(questDir + sep)) seen.add(raw);
      const target = resolveSpecifier(file, spec, root);
      if (!target) {
        // A picture or other asset named by new URL(...) may live elsewhere (a public folder);
        // only code must resolve. A hit under the Quest folder was recorded above either way.
        const ext = extname(raw);
        const asset = urls.has(spec) && ext !== '' && !CODE.test(ext);
        if (strict && !asset) throw new Error(`${relative(ROOT, file)}: cannot resolve ${spec}`);
        continue;
      }
      queue.push(target);
    }
    for (const pattern of globPatterns(source)) {
      // A glob pointing into the Quest folder counts even if it matches nothing today.
      if (resolve(dirname(file), pattern).startsWith(questDir + sep)) seen.add(resolve(dirname(file), pattern));
      queue.push(...expandGlob(file, pattern));
    }
  }
  return seen;
}

const inQuest = (files: Set<string>, questDir = QUEST_DIR) =>
  [...files].filter((f) => f === questDir || f.startsWith(questDir + sep));

describe('the web entry never reaches the Quest code', () => {
  it('walks src/main.ts without touching src/quest/', () => {
    const reached = walk(join(ROOT, 'src', 'main.ts'));
    // The walk really follows the game (a broken walker would pass vacuously).
    expect(reached.size).toBeGreaterThan(100);
    expect(reached.has(join(ROOT, 'src', 'engine', 'EventBus.ts'))).toBe(true);
    expect(inQuest(reached).map((f) => relative(ROOT, f))).toEqual([]);
  });

  it('the same walk does find Quest modules from the Quest entry', () => {
    const reached = walk(join(QUEST_DIR, 'entry.ts'));
    expect(reached.has(join(QUEST_DIR, 'startup.ts'))).toBe(true);
    expect(reached.has(join(QUEST_DIR, 'main.ts'))).toBe(true);
    expect(reached.has(join(QUEST_DIR, 'xrSupport.ts'))).toBe(true);
    expect(reached.has(join(QUEST_DIR, 'iwerDev.ts'))).toBe(true);
  });

  it('flags every way a file can pull in the Quest folder', () => {
    // A throwaway tree: one entry per pattern, each pointing at a file under quest/.
    const root = mkdtempSync(join(tmpdir(), 'quest-walk-'));
    try {
      mkdirSync(join(root, 'quest'));
      for (const f of ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts', 'f.ts', 'g.ts']) writeFileSync(join(root, 'quest', f), 'export {};\n');
      const cases: Record<string, string> = {
        static: "import { x } from './quest/a';",
        reexport: "export * from './quest/b';",
        dynamic: "void import('./quest/c');",
        url: "const u = new URL('./quest/d.ts', import.meta.url);",
        worker: "const w = new Worker('./quest/e.ts', { type: 'module' });",
        workerQuery: "import W from './quest/f?worker';",
        urlQuery: "import u from './quest/g.ts?url';",
        missingUrl: "const u = new URL('./quest/not-yet.ts', import.meta.url);",
        templateUrl: 'const u = new URL(`./quest/d.ts`, import.meta.url);',
        rootAbsolute: "import { x } from '/quest/a';",
        missingPicture: "const u = new URL('./quest/later.png', import.meta.url);",
      };
      for (const [name, line] of Object.entries(cases)) {
        const entry = join(root, `${name}.ts`);
        writeFileSync(entry, `${line}\n`);
        // Not strict: the last case names a file that does not exist (the real walk would throw).
        const reached = walk(entry, join(root, 'quest'), false, root);
        expect(inQuest(reached, join(root, 'quest')).length, name).toBeGreaterThan(0);
      }
      expect(specifiers(cases.url)).toEqual(['./quest/d.ts']);
      expect(specifiers(cases.worker)).toEqual(['./quest/e.ts']);
      expect(specifiers(cases.templateUrl)).toEqual(['./quest/d.ts']);
      // Strict mode: a missing picture named by new URL is recorded without throwing; missing code throws.
      const picture = walk(join(root, 'missingPicture.ts'), join(root, 'quest'), true, root);
      expect(inQuest(picture, join(root, 'quest'))).toEqual([join(root, 'quest', 'later.png')]);
      expect(() => walk(join(root, 'missingUrl.ts'), join(root, 'quest'), true, root)).toThrow(/cannot resolve/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('only the dev-only module imports IWER, and main.ts loads it behind import.meta.env.DEV', () => {
    const importers: string[] = [];
    const scan = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) scan(p);
        else if (CODE.test(p) && specifiers(readFileSync(p, 'utf8')).includes('iwer')) importers.push(relative(ROOT, p).split(sep).join('/'));
      }
    };
    scan(join(ROOT, 'src'));
    expect(importers).toEqual(['src/quest/iwerDev.ts']);
    const main = readFileSync(join(QUEST_DIR, 'main.ts'), 'utf8');
    expect(main).toMatch(/if \(import\.meta\.env\.DEV && [^\n]*\{\n\s*const \{ installEmulatedQuest \} = await import\('\.\/iwerDev'\);/);
  });
});

describe('vite.config.ts', () => {
  const configFor = (mode: string, command: ConfigEnv['command'] = 'build') =>
    (viteConfig as (env: ConfigEnv) => UserConfig)({ mode, command });

  it('builds the Quest page into dist-quest/ from public-quest/', () => {
    const config = configFor('quest');
    expect(config.build?.rollupOptions?.input).toBe(join(ROOT, 'quest.html'));
    expect(config.build?.outDir).toBe('dist-quest');
    expect(config.publicDir).toBe('public-quest');
    // The music plugin stays present for the virtual module, but returns an empty list and emits
    // no recordings in Quest modes (G4.1 synth music only).
    const musicPlugin = config.plugins?.find(
      (p): p is Plugin => Boolean(p && typeof p === 'object' && 'name' in p && p.name === 'mouthlife-bundled-music')
    );
    expect(musicPlugin).toBeDefined();
    const load = typeof musicPlugin?.load === 'function' ? musicPlugin.load : null;
    expect(load?.call({} as never, '\0virtual:bundled-music')).toBe('export const BUNDLED_MUSIC_FILES = [];');
    const emitted: unknown[] = [];
    const gen = typeof musicPlugin?.generateBundle === 'function' ? musicPlugin.generateBundle : null;
    gen?.call({ emitFile: (f: unknown) => emitted.push(f) } as never, {} as never, {} as never, false);
    expect(emitted).toEqual([]);
    const middlewares: unknown[] = [];
    const cfgSrv = typeof musicPlugin?.configureServer === 'function' ? musicPlugin.configureServer : null;
    cfgSrv?.call({} as never, { middlewares: { use: (...a: unknown[]) => middlewares.push(a) } } as never);
    expect(middlewares).toEqual([]);
    expect(config.define).toHaveProperty(['import.meta.env.VITE_APP_VERSION']);
    expect(config.define).toHaveProperty(['import.meta.env.VITE_APP_REVISION']);
    // The test hook is compiled in only under VITE_TEST_BUILD: the published Quest build never has it.
    expect(config.define).not.toHaveProperty(['import.meta.env.VITE_TEST_BUILD']);
  });

  it('builds the Quest test page (with the hook) into its own dist-quest-test/', () => {
    const config = configFor('quest-test');
    expect(config.build?.rollupOptions?.input).toBe(join(ROOT, 'quest.html'));
    expect(config.build?.outDir).toBe('dist-quest-test');
    expect(config.publicDir).toBe('public-quest');
    expect(config.define).toHaveProperty(['import.meta.env.VITE_TEST_BUILD'], JSON.stringify('1'));
    const musicPlugin = config.plugins?.find(
      (p): p is Plugin => Boolean(p && typeof p === 'object' && 'name' in p && p.name === 'mouthlife-bundled-music')
    );
    const load = typeof musicPlugin?.load === 'function' ? musicPlugin.load : null;
    expect(load?.call({} as never, '\0virtual:bundled-music')).toBe('export const BUNDLED_MUSIC_FILES = [];');
    const emitted: unknown[] = [];
    const gen = typeof musicPlugin?.generateBundle === 'function' ? musicPlugin.generateBundle : null;
    gen?.call({ emitFile: (f: unknown) => emitted.push(f) } as never, {} as never, {} as never, false);
    expect(emitted).toEqual([]);
  });

  it('the Quest dev server uses public-quest/ too', () => {
    expect(configFor('quest', 'serve').publicDir).toBe('public-quest');
  });

  it('fills QUEST_STREAM_MUSIC only when MOUTHLIFE_VR_PAGE=1 in Quest mode, keeping bundledMusic(false) empty', () => {
    const prev = process.env.MOUTHLIFE_VR_PAGE;
    try {
      delete process.env.MOUTHLIFE_VR_PAGE;
      const standalone = configFor('quest');
      expect(standalone.define?.['import.meta.env.QUEST_STREAM_MUSIC']).toBe(JSON.stringify(''));

      process.env.MOUTHLIFE_VR_PAGE = '1';
      const pagesQuest = configFor('quest');
      const rawDefine = pagesQuest.define?.['import.meta.env.QUEST_STREAM_MUSIC'];
      expect(typeof rawDefine).toBe('string');
      const decodedStr = JSON.parse(rawDefine as string) as string;
      const payload = JSON.parse(decodedStr) as { baseUrl: string; files: string[] };
      expect(payload.baseUrl).toBe('../music/');
      expect(payload.files.length).toBeGreaterThan(0);
      expect(payload.files.some((f) => f.startsWith('toronto.'))).toBe(true);
      expect(payload.files.some((f) => f.startsWith('finale_toronto.'))).toBe(true);
      // bundledMusic(false) still returns an empty list and emits zero audio into dist-quest/.
      const musicPlugin = pagesQuest.plugins?.find(
        (p): p is Plugin => Boolean(p && typeof p === 'object' && 'name' in p && p.name === 'mouthlife-bundled-music'),
      );
      const load = typeof musicPlugin?.load === 'function' ? musicPlugin.load : null;
      expect(load?.call({} as never, '\0virtual:bundled-music')).toBe('export const BUNDLED_MUSIC_FILES = [];');
      const emitted: unknown[] = [];
      const gen = typeof musicPlugin?.generateBundle === 'function' ? musicPlugin.generateBundle : null;
      gen?.call({ emitFile: (f: unknown) => emitted.push(f) } as never, {} as never, {} as never, false);
      expect(emitted).toEqual([]);

      // Flat production build never embeds QUEST_STREAM_MUSIC even when MOUTHLIFE_VR_PAGE=1.
      const pagesFlat = configFor('production');
      expect(pagesFlat.define?.['import.meta.env.QUEST_STREAM_MUSIC']).toBe(JSON.stringify(''));
    } finally {
      if (prev === undefined) delete process.env.MOUTHLIFE_VR_PAGE;
      else process.env.MOUTHLIFE_VR_PAGE = prev;
    }
  });

  for (const mode of ['production', 'development', 'test-build']) {
    it(`leaves the web build unchanged in ${mode} mode`, () => {
      const config = configFor(mode);
      const musicPlugin = config.plugins?.find(
        (p): p is Plugin => Boolean(p && typeof p === 'object' && 'name' in p && p.name === 'mouthlife-bundled-music')
      );
      expect(musicPlugin).toBeDefined();
      const load = typeof musicPlugin?.load === 'function' ? musicPlugin.load : null;
      const loaded = load?.call({} as never, '\0virtual:bundled-music') as string | undefined;
      expect(loaded).toBeDefined();
      expect(loaded).not.toBe('export const BUNDLED_MUSIC_FILES = [];');
      const emitted: unknown[] = [];
      const gen = typeof musicPlugin?.generateBundle === 'function' ? musicPlugin.generateBundle : null;
      gen?.call({ emitFile: (f: unknown) => emitted.push(f) } as never, {} as never, {} as never, false);
      expect(emitted.length).toBeGreaterThan(0);
      expect(config.build?.rollupOptions?.input).toBeUndefined();
      expect(config.build?.outDir).toBeUndefined();
      expect(config.publicDir).toBeUndefined();
      expect(config.build?.rollupOptions?.output).toEqual({ manualChunks: { three: ['three'] } });
    });
  }

  it('public-quest/ holds nothing from the web public folder', () => {
    const web = new Set(readdirSync(join(ROOT, 'public')));
    const quest = readdirSync(join(ROOT, 'public-quest'));
    expect(quest.filter((f) => web.has(f))).toEqual([]);
    expect(quest).not.toContain('sw.js');
    expect(quest).not.toContain('manifest.webmanifest');
  });
});

// The release gate is `node scripts/quest/smoke.mjs --dist`; this repeats its file checks whenever a
// Quest build happens to be present, so a stale or polluted dist-quest/ shows up in `npm test` too.
const DIST_QUEST = join(ROOT, 'dist-quest');
function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

it('the smoke script checks builds against the same shared allow-list', () => {
  const smoke = readFileSync(join(ROOT, 'scripts', 'quest', 'smoke.mjs'), 'utf8');
  expect(smoke).toContain("import { ALLOWED_QUEST_FILES, TEXT_FILE } from './allowedFiles.mjs';");
  expect(smoke).toMatch(/!ALLOWED_QUEST_FILES\.some\(/);
  // No second list of build files kept by hand.
  expect(smoke).not.toMatch(/\^index\\\.html\$/);
});

describe.skipIf(!existsSync(join(DIST_QUEST, 'index.html')))('dist-quest/ (skipped when absent: run npm run build:quest)', () => {
  const files = existsSync(DIST_QUEST) ? listFiles(DIST_QUEST).map((p) => relative(DIST_QUEST, p).split(sep).join('/')) : [];

  it('stores every file it holds for offline play, with its own worker and not the web game\'s', () => {
    const worker = readFileSync(join(DIST_QUEST, 'sw.js'), 'utf8');
    const stored = JSON.parse(/const FILES = (\[[^\]]*\]);/.exec(worker)![1]) as string[];
    expect([...stored].sort()).toEqual(files.filter((f) => f !== 'sw.js').map((f) => `./${f}`).sort());
    expect(worker).not.toContain('mouthlife-shell-');
  });

  it('holds only the page, its icon, its scripts, language packs and props (zero bundled recordings)', () => {
    expect(files.filter((f) => !ALLOWED_QUEST_FILES.some((re) => re.test(f)))).toEqual([]);
    expect(files.filter((f) => f.startsWith('music/'))).toEqual([]);
    expect(files).not.toContain('manifest.webmanifest');
  });

  it('no file mentions IWER or the test hook', () => {
    // Text files only: audio bytes could spell anything by chance.
    const hits = files.filter((f) => {
      if (/iwer/i.test(f)) return true;
      if (!TEXT_FILE.test(f)) return false;
      const text = readFileSync(join(DIST_QUEST, f), 'utf8');
      return /iwer/i.test(text) || text.includes('__MOUTHLIFE_QUEST__');
    });
    expect(hits).toEqual([]);
  });
});
