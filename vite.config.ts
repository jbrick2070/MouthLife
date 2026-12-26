/// <reference types="vitest/config" />
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import { configDefaults } from 'vitest/config';

/**
 * The web edition plays the same recordings the native app bundles, straight from the native
 * Music folder, so nobody has to keep two copies of about 40 MB of audio in sync. In dev the folder is
 * served as `music/` (with Range support, which <audio> needs to seek and loop); in a build the
 * files are copied to `dist/music/`. The file list reaches the app as `virtual:bundled-music`.
 */
const MUSIC_DIR = fileURLToPath(new URL('./native-apple/MouthLifeApp/Music', import.meta.url));
const MUSIC_TYPES: Record<string, string> = {
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.aac': 'audio/aac',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
};

function listMusicFiles(): string[] {
  if (!existsSync(MUSIC_DIR)) return [];
  return readdirSync(MUSIC_DIR)
    .filter((f) => extname(f).toLowerCase() in MUSIC_TYPES)
    .sort();
}

function bundledMusic(enabled = true): Plugin {
  const VIRTUAL_ID = 'virtual:bundled-music';
  const RESOLVED_ID = '\0' + VIRTUAL_ID;
  return {
    name: 'mouthlife-bundled-music',
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : null;
    },
    load(id) {
      if (id !== RESOLVED_ID) return null;
      return `export const BUNDLED_MUSIC_FILES = ${JSON.stringify(enabled ? listMusicFiles() : [])};`;
    },
    configureServer(server) {
      if (!enabled) return;
      server.middlewares.use('/music', (req, res, next) => {
        const name = decodeURIComponent((req.url ?? '/').split('?')[0].replace(/^\/+/, ''));
        if (!name || /[\\/]/.test(name) || name.includes('..')) return next();
        const type = MUSIC_TYPES[extname(name).toLowerCase()];
        const file = resolve(MUSIC_DIR, name);
        if (!type || !existsSync(file)) return next();
        const size = statSync(file).size;
        res.setHeader('Content-Type', type);
        res.setHeader('Accept-Ranges', 'bytes');
        res.setHeader('Cache-Control', 'no-cache');
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
        if (!range) {
          res.statusCode = 200;
          res.setHeader('Content-Length', String(size));
          createReadStream(file).pipe(res);
          return;
        }
        let start = range[1] ? Number(range[1]) : 0;
        let end = range[2] ? Number(range[2]) : size - 1;
        if (!range[1] && range[2]) {
          start = Math.max(0, size - Number(range[2]));
          end = size - 1;
        }
        if (start >= size || end >= size || start > end) {
          res.statusCode = 416;
          res.setHeader('Content-Range', `bytes */${size}`);
          res.end();
          return;
        }
        res.statusCode = 206;
        res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
        res.setHeader('Content-Length', String(end - start + 1));
        createReadStream(file, { start, end }).pipe(res);
      });
    },
    generateBundle() {
      if (!enabled) return;
      for (const f of listMusicFiles()) {
        this.emitFile({ type: 'asset', fileName: `music/${f}`, source: readFileSync(resolve(MUSIC_DIR, f)) });
      }
    },
  };
}

/** Version and source revision of the web bundle, available offline from Settings. */
// The Windows package names its own version (windows/msix/stage.cjs).
const APP_VERSION: string = process.env.MOUTHLIFE_APP_VERSION ||
  JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;

function sourceRevision(): string {
  // `git archive` writes the archived commit here (export-subst in .gitattributes), so a source
  // archive embeds the same revision as the checkout it came from. A checkout keeps the placeholder.
  try {
    const archived = readFileSync(new URL('./.git-archive-revision', import.meta.url), 'utf8').trim();
    if (/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(archived)) return archived.slice(0, 12);
  } catch {
    // No marker: fall back to Git.
  }
  try {
    return execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
      cwd: fileURLToPath(new URL('./', import.meta.url)),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    // Source archives may be built without Git metadata.
    return '';
  }
}

/**
 * MouthLife for Quest (`--mode quest`, docs/quest-plan.md §3.2) builds its own page into its own
 * folder from its own public folder, so the web's service worker, manifest and privacy page never
 * reach it and `dist/` is never touched. `--mode quest-test` is the same page with the test hook,
 * into `dist-quest-test/`, for the smoke script; the published `dist-quest/` never has the hook.
 * Every other mode builds the web edition as before.
 */
const QUEST_HTML = fileURLToPath(new URL('./quest.html', import.meta.url));
const QUEST_PUBLIC = fileURLToPath(new URL('./public-quest', import.meta.url));
const VR_WORKER = fileURLToPath(new URL('./src/quest/offlineWorker.js', import.meta.url));

function questOutDir(mode: string): string | null {
  if (mode === 'quest') return 'dist-quest';
  if (mode === 'quest-test') return 'dist-quest-test';
  return null;
}

/**
 * Finishes the VR build's folder. The page is written as `index.html`, so a copy of the folder can be
 * served from any address (GitHub Pages serves it at `vr/`, see scripts/build-pages.mjs). Its offline
 * worker is written as `sw.js` with the list of every file in the build.
 */
function questPage(): Plugin {
  return {
    name: 'mouthlife-quest-page',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const page = bundle['quest.html'];
        if (!page || page.type !== 'asset') throw new Error('The VR build made no quest.html.');
        delete bundle['quest.html'];
        const hashed = Object.keys(bundle).filter((f) => f.startsWith('assets/')).sort();
        // The entry evaluates the game only after WebGL2 succeeds. Name the game in the page
        // so the offline worker also checks it before accepting an online update.
        const game = hashed.find((f) => /^assets\/main-[A-Za-z0-9_-]{8}\.js$/.test(f));
        const html = typeof page.source === 'string' ? page.source : new TextDecoder().decode(page.source);
        if (!game || !html.includes('</head>')) throw new Error('Missing Quest game preload target.');
        page.source = html.replace('</head>', `<link rel="modulepreload" crossorigin href="./${game}">\n  </head>`);
        this.emitFile({ type: 'asset', fileName: 'index.html', source: page.source });

        const named = readdirSync(QUEST_PUBLIC).filter((f) => !f.startsWith('.')).sort();
        const strays = Object.keys(bundle).filter((f) => !f.startsWith('assets/') && f !== 'index.html');
        if (strays.length > 0) throw new Error(`Files the offline worker would miss: ${strays.join(', ')}`);

        // Hashed names stand for their contents; the page and the public files are read.
        const build = createHash('sha256').update(hashed.join('\n')).update(page.source).update(readFileSync(VR_WORKER));
        for (const f of named) build.update(f).update(readFileSync(resolve(QUEST_PUBLIC, f)));
        const files = ['index.html', ...named, ...hashed].map((f) => `./${f}`);
        const worker = readFileSync(VR_WORKER, 'utf8')
          .replace("'__VR_BUILD__'", JSON.stringify(build.digest('hex').slice(0, 12)))
          .replace("['__VR_FILES__']", JSON.stringify(files, null, 2));
        if (worker.includes('__VR_')) throw new Error('The offline worker still has an unfilled slot.');
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: worker });
      },
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [bundledMusic(questOutDir(mode) === null), ...(questOutDir(mode) ? [questPage()] : [])],
  ...(questOutDir(mode) ? { publicDir: 'public-quest' } : {}),
  define: {
    ...(mode === 'test-build' || mode === 'quest-test' ? { 'import.meta.env.VITE_TEST_BUILD': JSON.stringify('1') } : {}),
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(APP_VERSION),
    'import.meta.env.VITE_APP_REVISION': JSON.stringify(sourceRevision()),
    // '1' only when the VR edition is published beside this build (scripts/build-pages.mjs). The
    // Windows and Android packages have no VR page, so they get no link to one.
    'import.meta.env.VITE_VR_PAGE': JSON.stringify(process.env.MOUTHLIFE_VR_PAGE === '1' ? '1' : ''),
    // E1: Website VR build streams the shared recordings from `../music/` without copying audio into `vr/`.
    // Empty in every other build (standalone Quest, dev, and flat web builds).
    'import.meta.env.QUEST_STREAM_MUSIC': JSON.stringify(
      process.env.MOUTHLIFE_VR_PAGE === '1' && questOutDir(mode) !== null
        ? JSON.stringify({ baseUrl: '../music/', files: listMusicFiles() })
        : '',
    ),
  },
  server: {
    port: 5173,
    host: true,
  },
  test: {
    setupFiles: ['tests/setup.ts'],
    // No test measures speed by this. GitHub's machines take up to eight times as long as a desktop,
    // and with the usual 5 s a slow moment there stopped the website from being published.
    testTimeout: 30_000,
    // Agents work in copies of the repository under .claude/worktrees; their tests are not ours.
    // Saved agent reports under reports/ are not tests either.
    exclude: [...configDefaults.exclude, '**/.claude/**', 'reports/**'],
  },
  build: {
    ...(questOutDir(mode) ? { outDir: questOutDir(mode)! } : {}),
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      ...(questOutDir(mode) ? { input: QUEST_HTML } : {}),
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
}));
