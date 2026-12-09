// Web parity for the Quest branch (slice Q3b): the web edition must come out of this branch exactly as it
// came out of the commit the Quest work started from. Shared code is not to change, and this proves it
// from the outside, on the built game:
//
// 1. Production assets: `npm run build` at the base commit (in a temporary worktree, removed after)
//    and here at HEAD. The dist/ file lists must match apart from the commit-stamped index-*.js,
//    every non-index file's bytes must match d9c7b17 byte for byte, the only shared web source file
//    touched since d9c7b17 must be src/engine/audio/SoundEngine.ts (authorized narrow G4.0 edit),
//    and the index-*.js chunk itself must match the G4.0 rebaseline commit (`--index-base`) byte for
//    byte once the embedded revision stamp is normalised. The bases are built with HEAD's stamp (its
//    source-archive marker), since the minifier's choice of short names follows the stamp's characters.
// 2. Pixels: `npm run build:test` at both (the web's own test build, with window.__MOUTHLIFE_DEBUG__),
//    each loaded in the same headless Chromium and software GL backend as the Quest smoke, at one
//    viewport, with the same synthetic save, Math.random seeded, no audio device, and Playwright's clock
//    held from each page's first script and stepped by hand (no frame ever runs on real time).
//    A recognisable gameplay frame (Toronto, driven a little with the keyboard) is taken twice from the
//    base build, to prove the frame repeats, then from HEAD (after one warm-up frame). Every pixel of the
//    3D frame must match within one grey level (per channel), and the HUD's text exactly; the script
//    reports the largest difference.
//
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/quest/webParity.mjs [--base d9c7b17] [--shots DIR] [--keep]
//
// It leaves dist/ holding HEAD's production build. Nothing is fetched from outside the machine.

import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, relative } from 'node:path';
import { loadPlaywright, ROOT } from '../ms-store/browser.mjs';

const arg = (name, fallback = null) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback);
const BASE = arg('--base', 'd9c7b17');
const INDEX_BASE = arg('--index-base', 'c5268b6');
const ALLOWED_SHARED_DIFF = ['src/engine/audio/SoundEngine.ts'];
const SHOTS = arg('--shots');
const KEEP = process.argv.includes('--keep');
const CHROMIUM_ARGS = ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const VIEWPORT = { width: 960, height: 600 };
const TEXT = /\.(js|css|html|json|webmanifest|svg|txt|xml|map)$/i;

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const rev12 = (cwd) => run('git', ['rev-parse', '--short=12', 'HEAD'], cwd).trim();

function listFiles(dir) {
  const out = [];
  const walk = (d) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) walk(p);
      else out.push(relative(dir, p));
    }
  };
  walk(dir);
  return out.sort();
}

/** Builds one checkout's production and test editions, copying each dist/ out before the next build. */
function buildBoth(cwd, into, name) {
  for (const [script, kind] of [
    ['build:test', 'test'],
    ['build', 'prod'],
  ]) {
    const t0 = Date.now();
    run('npm', ['run', script], cwd);
    cpSync(join(cwd, 'dist'), join(into, `${name}-${kind}`), { recursive: true });
    console.log(`      built ${name} ${kind} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
}

/** Production assets: the same files, byte for byte, once the revision stamp is normalised. */
function compareAssets(baseDir, indexBaseDir, headDir, revs, indexRevs) {
  const indexName = /index-[A-Za-z0-9_-]+\.js/g;
  const isIndex = (f) => /index-[A-Za-z0-9_-]+\.js$/.test(f);
  const norm = (f) => f.replace(indexName, 'index-*.js');
  const baseFiles = listFiles(baseDir);
  const headFiles = listFiles(headDir);
  const bn = baseFiles.map(norm);
  const hn = headFiles.map(norm);
  const onlyBase = bn.filter((f) => !hn.includes(f));
  const onlyHead = hn.filter((f) => !bn.includes(f));
  // Paired by normalised name (the stamped name can sort to a different place in each list).
  const headByNorm = new Map(headFiles.map((f) => [norm(f), f]));
  const pairs = baseFiles.filter((f) => headByNorm.has(norm(f))).map((f) => [f, headByNorm.get(norm(f))]);
  const stamped = pairs.filter(([a, b]) => a !== b).map(([a, b]) => `${a} / ${b}`);
  check(`dist/ file lists match apart from the stamped index-*.js (${baseFiles.length} files)`, onlyBase.length === 0 && onlyHead.length === 0 && stamped.length <= 1 && pairs.every(([a, b]) => a === b || isIndex(a)), `only at base: ${onlyBase.join(' ') || '-'}; only at HEAD: ${onlyHead.join(' ') || '-'}; names that differ: ${stamped.join(' ') || 'none'}`);

  const sharedChanged = run('git', ['diff', '--name-only', `${BASE}..HEAD`, '--', 'src/', 'public/', 'index.html'], ROOT)
    .split('\n')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.startsWith('src/quest/'));
  const unexpectedShared = sharedChanged.filter((f) => !ALLOWED_SHARED_DIFF.includes(f));
  check(`only authorized shared web files changed since ${BASE}`, unexpectedShared.length === 0, `changed: ${sharedChanged.join(', ') || 'none'}`);

  const differNonIndex = [];
  const differIndex = [];
  const indexBaseByNorm = new Map(listFiles(indexBaseDir).map((f) => [norm(f), f]));
  for (const [fa, fb] of pairs) {
    if (isIndex(fa)) {
      const fia = indexBaseByNorm.get(norm(fa));
      if (!fia) {
        differIndex.push(fa);
        continue;
      }
      const a = readFileSync(join(indexBaseDir, fia));
      const b = readFileSync(join(headDir, fb));
      const fix = (buf) => indexRevs.reduce((s, r) => s.split(r).join('REVISION'), buf.toString('utf8')).replace(indexName, 'index-*.js');
      if (fix(a) !== fix(b)) differIndex.push(fb);
      continue;
    }
    const a = readFileSync(join(baseDir, fa));
    const b = readFileSync(join(headDir, fb));
    if (TEXT.test(fa)) {
      const fix = (buf) => revs.reduce((s, r) => s.split(r).join('REVISION'), buf.toString('utf8')).replace(indexName, 'index-*.js');
      if (fix(a) !== fix(b)) differNonIndex.push(fa);
    } else if (!a.equals(b)) differNonIndex.push(fa);
  }
  const nonIndexCount = pairs.filter(([fa]) => !isIndex(fa)).length;
  check(`all ${nonIndexCount} non-index dist/ files match ${BASE} byte for byte, revision normalised`, differNonIndex.length === 0, differNonIndex.length ? `differ: ${differNonIndex.join(' ')}` : `${nonIndexCount} files compared (revisions ${revs.join(' / ')})`);
  check(`index-*.js chunk matches G4.0 audio rebaseline (${INDEX_BASE}) byte for byte, revision normalised`, differIndex.length === 0, differIndex.length ? `differ: ${differIndex.join(' ')}` : `1 chunk compared (revisions ${indexRevs.join(' / ')})`);
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' };

/** A static server for one dist folder on a free local port. */
function serve(dir) {
  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      let file = join(dir, path.endsWith('/') ? `${path}index.html` : path);
      if (!file.startsWith(dir) || !existsSync(file) || statSync(file).isDirectory()) file = join(dir, 'index.html');
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
      res.end(readFileSync(file));
    });
    server.listen(0, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}/`, stop: () => server.close() }));
  });
}

/** Seeds Math.random (mulberry32); window.__paritySeed(n) starts the sequence again. */
function SEEDED_RANDOM() {
  let s = 0;
  window.__paritySeed = (n) => {
    s = n >>> 0;
  };
  window.__paritySeed(20261206);
  Math.random = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One gameplay frame from a build: the synthetic save on Home, the clock held, Math.random seeded
 * afresh, then Toronto launched and driven with the keyboard for a few seconds of game time.
 */
async function gameplayFrame(browser, url, name) {
  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, serviceWorkers: 'block', locale: 'en-US', colorScheme: 'dark' });
  const page = await ctx.newPage();
  const errors = [];
  const offDevice = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  const origin = new URL(url).origin;
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) offDevice.push(u);
  });
  await page.addInitScript(SEEDED_RANDOM);
  // No audio device: the music's scheduler runs on the audio clock (real time, which Playwright's
  // clock does not hold) and draws on Math.random as it goes, so with sound the frame would depend on
  // real time. The game plays on without sound when there is no AudioContext (SoundEngine.ts).
  await page.addInitScript(() => {
    window.AudioContext = undefined;
    window.webkitAudioContext = undefined;
  });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('qa-seeded')) return;
    localStorage.setItem('mouthlife.voiceCoach.language', 'en');
    localStorage.setItem('mouthlife.voiceCoach.enabled', '0');
    localStorage.setItem('mouthlife.tutorial', JSON.stringify({ offers: 3, opened: true, edition: 3 }));
    localStorage.setItem('mouthlife.pacer.hasSeenIntro', '1');
  });
  // The clock is held from the first script of every page load: no frame or timer runs in real time,
  // ever. (Held only from Home, as before, the game drew a varying number of Home frames while it loaded
  // in real time; the shared particles carried that into the stage: one frame in six came out different.)
  await page.clock.install({ time: new Date('2026-12-06T10:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-06T10:00:01Z'));
  await page.goto(url);
  await page.waitForFunction(() => window.__MOUTHLIFE_DEBUG__);
  await page.evaluate(() => {
    const D = window.__MOUTHLIFE_DEBUG__;
    const s = D.getSave();
    s.hasSeenCosmicIntro = true;
    s.totalBrushStamps = 23;
    s.fluorideIons = 340;
    s.companion.unclaimedIdleIons = 0;
    D.saveSys.save(s);
    sessionStorage.setItem('qa-seeded', '1');
  });
  await page.reload();
  // The game's clock moves only when stepped. Loading that finishes in real time (the language pack,
  // textures, shader compiles) is waited for with the clock held, so it lands before the same game frame
  // every time; Home is then reached in steps of the held clock, each after a real-time wait.
  const settle = () => page.waitForTimeout(2500);
  const step = (ms) => page.clock.runFor(ms);
  await page.waitForFunction(() => window.__MOUTHLIFE_DEBUG__);
  await settle();
  for (let k = 0; k < 100 && (await page.evaluate(() => window.__MOUTHLIFE_DEBUG__.getMode())) !== 'HUB'; k++) {
    await step(100);
    await page.waitForTimeout(100);
  }
  // Then on to one fixed moment: the held clock can start a millisecond late on a page load (seen once in
  // six), and a jump to an absolute time takes that out.
  await page.clock.pauseAt(new Date('2026-12-06T10:01:00Z'));
  await settle();
  await step(1500);
  await settle();
  await page.evaluate(() => {
    const D = window.__MOUTHLIFE_DEBUG__;
    window.__paritySeed(7);
    // The fixed-step clock's leftover fraction depends on how many frames ran while Home loaded in real
    // time (and while pauseAt caught up): zeroed at the launch, so the sim's steps fall on the same frames.
    D.clock.accumulatorSec = 0;
    D.launchStage('world_1');
  });
  await settle();
  await step(500);
  await settle();
  await step(4500);
  for (const [key, ms] of [
    ['KeyD', 1500],
    ['KeyW', 1000],
    ['KeyD', 800],
  ]) {
    await page.keyboard.down(key);
    await step(ms);
    await page.keyboard.up(key);
  }
  await step(300);
  // The HUD is compared as text and the game's 3D frame as pixels: Chromium lays out one HUD label a
  // fraction of a pixel differently from run to run in the same build (seen: one label's glyph edges
  // only), so the picture is taken with the page's text hidden and only its canvases showing. CSS
  // transitions and animations run on real time, not the held clock: Playwright finishes the finite ones
  // and resets the endless ones for both.
  const hud = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
  const full = await page.screenshot({ type: 'png', animations: 'disabled' });
  await page.addStyleTag({ content: '* { visibility: hidden !important; } canvas { visibility: visible !important; }' });
  const png = await page.screenshot({ type: 'png', animations: 'disabled' });
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(join(SHOTS, `${name}.png`), full);
    writeFileSync(join(SHOTS, `${name}-3d.png`), png);
  }
  const mode = await page.evaluate(() => window.__MOUTHLIFE_DEBUG__.getMode());
  const pixels = await page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let s = '';
    for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000));
    return btoa(s);
  }, png.toString('base64'));
  await ctx.close();
  return { mode, hud, data: Buffer.from(pixels, 'base64'), errors, offDevice };
}

/** The largest per-channel difference between two frames, the pixels differing at all, and the colours seen. */
function compareFrames(a, b) {
  let max = 0;
  let differing = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    if (d > 0) differing++;
    if (d > max) max = d;
  }
  return { max, differing };
}

function colours(a) {
  const seen = new Set();
  for (let i = 0; i < a.length; i += 4 * 7) seen.add(((a[i] >> 4) << 8) | ((a[i + 1] >> 4) << 4) | (a[i + 2] >> 4));
  return seen.size;
}

async function main() {
  const work = mkdtempSync(join(tmpdir(), 'mouthlife-parity-'));
  const baseTree = join(work, 'base');
  const indexTree = INDEX_BASE === BASE ? baseTree : join(work, 'index-base');
  let browser = null;
  const servers = [];
  try {
    console.log(`Web parity: ${BASE} (index chunk rebaseline ${INDEX_BASE}) against HEAD (${rev12(ROOT)})`);
    const headFullSha = run('git', ['rev-parse', 'HEAD'], ROOT).trim();
    run('git', ['worktree', 'add', '--detach', baseTree, BASE], ROOT);
    // package.json and the lockfile are the same at both (shared files are untouched), so the base
    // checkout borrows this checkout's node_modules.
    symlinkSync(join(ROOT, 'node_modules'), join(baseTree, 'node_modules'), 'dir');
    // The base is built with HEAD's revision stamp (the source-archive marker vite.config.ts reads first).
    // The minifier picks its short names by how often each character occurs in the chunk, so two stamps
    // with different letters rename locals all through index-*.js even when the source is the same.
    writeFileSync(join(baseTree, '.git-archive-revision'), `${headFullSha}\n`);
    const revs = [rev12(baseTree), rev12(ROOT)];
    buildBoth(baseTree, work, 'base');
    let indexBaseProd = join(work, 'base-prod');
    let indexRevs = revs;
    if (indexTree !== baseTree) {
      run('git', ['worktree', 'add', '--detach', indexTree, INDEX_BASE], ROOT);
      symlinkSync(join(ROOT, 'node_modules'), join(indexTree, 'node_modules'), 'dir');
      writeFileSync(join(indexTree, '.git-archive-revision'), `${headFullSha}\n`);
      const t0 = Date.now();
      run('npm', ['run', 'build'], indexTree);
      indexBaseProd = join(work, 'index-base-prod');
      cpSync(join(indexTree, 'dist'), indexBaseProd, { recursive: true });
      console.log(`      built index-base prod (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
      indexRevs = [rev12(indexTree), rev12(ROOT)];
    }
    buildBoth(ROOT, work, 'head');
    compareAssets(join(work, 'base-prod'), indexBaseProd, join(work, 'head-prod'), revs, indexRevs);

    const { chromium } = loadPlaywright();
    browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS });
    const base = await serve(join(work, 'base-test'));
    const head = await serve(join(work, 'head-test'));
    servers.push(base, head);
    // A first frame to warm the browser up (shader and glyph caches), not compared.
    await gameplayFrame(browser, base.url, 'parity-warm-up');
    const a1 = await gameplayFrame(browser, base.url, 'parity-base-1');
    const a2 = await gameplayFrame(browser, base.url, 'parity-base-2');
    const h = await gameplayFrame(browser, head.url, 'parity-head');
    for (const [label, f] of [
      ['base, first', a1],
      ['base, second', a2],
      ['HEAD', h],
    ]) {
      check(`${label}: a gameplay frame of Toronto (mode ARCADE, many colours), no errors, nothing leaves the machine`, f.mode === 'ARCADE' && colours(f.data) >= 40 && f.errors.length === 0 && f.offDevice.length === 0, `mode ${f.mode}, ${colours(f.data)} coarse colours${f.errors.length ? `, errors: ${f.errors.join(' | ')}` : ''}${f.offDevice.length ? `, off-device: ${f.offDevice.join(' ')}` : ''}`);
    }
    const rep = compareFrames(a1.data, a2.data);
    check(`baseline against baseline: the base build's 3D frame repeats (max per-channel difference ${rep.max}) and its HUD text is the same`, rep.max <= 1 && a1.hud === a2.hud, `${rep.differing} pixels differ at all; HUD: ${a1.hud.slice(0, 120)}…`);
    const par = compareFrames(a1.data, h.data);
    check(`base against HEAD: every pixel of the 3D frame within one grey level (max per-channel difference ${par.max}), and the same HUD text`, par.max <= 1 && a1.hud === h.hud, `${par.differing} pixels differ at all${a1.hud === h.hud ? '' : `; HUD at HEAD: ${h.hud.slice(0, 120)}…`}`);
  } finally {
    if (browser) await browser.close();
    for (const s of servers) s.stop();
    try {
      run('git', ['worktree', 'remove', '--force', baseTree], ROOT);
    } catch (e) {
      console.error(`could not remove the base worktree: ${e.message}`);
    }
    if (indexTree !== baseTree) {
      try {
        run('git', ['worktree', 'remove', '--force', indexTree], ROOT);
      } catch (e) {
        console.error(`could not remove the index-base worktree: ${e.message}`);
      }
    }
    if (!KEEP) rmSync(work, { recursive: true, force: true });
    else console.log(`      kept ${work}`);
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${failed.length === 0 ? 'PASS' : 'FAIL'}: ${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length === 0 && results.length > 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(`FAIL: ${e.stack ?? e}`);
  process.exit(1);
});
