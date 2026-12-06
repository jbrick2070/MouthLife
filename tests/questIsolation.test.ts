import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import type { ConfigEnv, UserConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import viteConfig from '../vite.config';

// Quest slice Q0 (docs/quest-plan.md §3.2): MouthLife for Quest is a separate entry. Nothing the
// web page loads may reach src/quest/, and the Quest build has its own input, output folder and
// public folder while every other mode builds exactly as before.

const ROOT = resolve(__dirname, '..');
const QUEST_DIR = join(ROOT, 'src', 'quest');
const CODE = /\.(ts|tsx|js|mjs)$/;

/** Every module specifier written in a source file: static, re-export, side-effect and dynamic. */
function specifiers(source: string): string[] {
  const out: string[] = [];
  const patterns = [
    /\b(?:import|export)\s[^'"`;]*?\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  for (const re of patterns) for (const m of source.matchAll(re)) out.push(m[1]);
  return out;
}

/** The quoted patterns of each `import.meta.glob(...)` call. */
function globPatterns(source: string): string[] {
  const out: string[] = [];
  for (const call of source.matchAll(/import\.meta\.glob(?:<[^>]*>)?\s*\(\s*(\[[^\]]*\]|['"][^'"]+['"])/g)) {
    for (const m of call[1].matchAll(/['"]([^'"]+)['"]/g)) out.push(m[1]);
  }
  return out;
}

function resolveRelative(fromFile: string, spec: string): string | null {
  const base = resolve(dirname(fromFile), spec.split('?')[0]);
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

/** Walks every relative import reachable from `entry`; returns all files reached. */
function walk(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!CODE.test(file)) continue; // json, css, pictures: reached, but import nothing
    const source = readFileSync(file, 'utf8');
    for (const spec of specifiers(source)) {
      if (!spec.startsWith('.')) continue; // packages and virtual modules
      const target = resolveRelative(file, spec);
      if (!target) throw new Error(`${relative(ROOT, file)}: cannot resolve ${spec}`);
      queue.push(target);
    }
    for (const pattern of globPatterns(source)) {
      // A glob pointing into the Quest folder counts even if it matches nothing today.
      if (resolve(dirname(file), pattern).startsWith(QUEST_DIR + '/')) seen.add(resolve(dirname(file), pattern));
      queue.push(...expandGlob(file, pattern));
    }
  }
  return seen;
}

const inQuest = (files: Set<string>) => [...files].filter((f) => f === QUEST_DIR || f.startsWith(QUEST_DIR + '/'));

describe('the web entry never reaches the Quest code', () => {
  it('walks src/main.ts without touching src/quest/', () => {
    const reached = walk(join(ROOT, 'src', 'main.ts'));
    // The walk really follows the game (a broken walker would pass vacuously).
    expect(reached.size).toBeGreaterThan(100);
    expect(reached.has(join(ROOT, 'src', 'engine', 'EventBus.ts'))).toBe(true);
    expect(inQuest(reached).map((f) => relative(ROOT, f))).toEqual([]);
  });

  it('the same walk does find Quest modules from the Quest entry', () => {
    const reached = walk(join(QUEST_DIR, 'main.ts'));
    expect(reached.has(join(QUEST_DIR, 'xrSupport.ts'))).toBe(true);
    expect(reached.has(join(QUEST_DIR, 'iwerDev.ts'))).toBe(true);
  });

  it('only the dev-only module imports IWER, and main.ts loads it behind import.meta.env.DEV', () => {
    const importers: string[] = [];
    const scan = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) scan(p);
        else if (CODE.test(p) && specifiers(readFileSync(p, 'utf8')).includes('iwer')) importers.push(relative(ROOT, p));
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
    // The music plugin and the version defines stay in the Quest build.
    expect(config.plugins?.some((p) => p && typeof p === 'object' && 'name' in p && p.name === 'mouthlife-bundled-music')).toBe(true);
    expect(config.define).toHaveProperty(['import.meta.env.VITE_APP_VERSION']);
    expect(config.define).toHaveProperty(['import.meta.env.VITE_APP_REVISION']);
  });

  it('the Quest dev server uses public-quest/ too', () => {
    expect(configFor('quest', 'serve').publicDir).toBe('public-quest');
  });

  for (const mode of ['production', 'development', 'test-build']) {
    it(`leaves the web build unchanged in ${mode} mode`, () => {
      const config = configFor(mode);
      expect(config.build?.rollupOptions?.input).toBeUndefined();
      expect(config.build?.outDir).toBeUndefined();
      expect(config.publicDir).toBeUndefined();
      expect(config.build?.rollupOptions?.output).toEqual({ manualChunks: { three: ['three'] } });
    });
  }

  it('public-quest/ holds nothing from the web public folder', () => {
    const web = new Set(readdirSync(join(ROOT, 'public')));
    const quest = readdirSync(join(ROOT, 'public-quest')).filter((f) => f !== '.gitkeep');
    expect(quest.filter((f) => web.has(f))).toEqual([]);
    expect(quest).not.toContain('sw.js');
    expect(quest).not.toContain('manifest.webmanifest');
  });
});
