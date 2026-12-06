// Browser smoke check for MouthLife for Quest (slice Q0, docs/quest-plan.md §3.5). Not part of
// `npm test`: it needs Playwright, which is not a dependency of the game (see the top of
// scripts/ms-store/browser.mjs).
//
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/quest/smoke.mjs          # dev server: preview, then IWER
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/quest/smoke.mjs --dist   # serves dist-quest/ (run build:quest first)
//
// Dev: the preview draws frames with no console or page errors; with `?iwer=1` the emulated Quest 3
// starts a VR session, renders stereo XR frames, ends it through the emulated device, and the preview
// resumes.
// Dist: the built page loads and draws (judged from a screenshot, since the test hook is not in a
// build), the hook is absent, and dist-quest/ holds no IWER, service worker or web manifest.
// Headless Chromium with software WebGL and muted audio: nothing appears on screen.

import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, relative } from 'node:path';
import { loadPlaywright, ROOT } from '../ms-store/browser.mjs';

const DIST = process.argv.includes('--dist');
const DIST_DIR = join(ROOT, 'dist-quest');
const CHROMIUM_ARGS = ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const srv = createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolvePort(port));
    });
  });
}

/** Starts `vite` (dev) or `vite preview` (dist) in quest mode on a free local port. */
async function startServer() {
  const port = await freePort();
  const args = DIST ? ['preview'] : [];
  args.push('--mode', 'quest', '--host', '127.0.0.1', '--port', String(port), '--strictPort');
  const child = spawn(join(ROOT, 'node_modules/.bin/vite'), args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  const url = `http://127.0.0.1:${port}/quest.html`;
  for (let i = 0; i < 150; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return { url, stop: () => child.kill() };
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error(`vite did not answer on ${url}\n${log}`);
}

/** Opens a page that records every console error and page error. */
async function openPage(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 960, height: 600 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  const offDevice = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
  // Nothing may leave the device: every request must stay on this local server (or be inline).
  const origin = new URL(url).origin;
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) offDevice.push(u);
  });
  await page.goto(url);
  return { ctx, page, errors, offDevice };
}

const hook = (page) => page.evaluate(() => {
  const h = window.__MOUTHLIFE_QUEST__;
  return h ? { frames: h.frames, xrFrames: h.xrFrames, xrViews: h.xrViews, presenting: h.presenting, mode: h.mode, support: h.support, lastError: h.lastError } : null;
});

async function waitFor(page, fn, arg, what, timeout = 20000) {
  try {
    await page.waitForFunction(fn, arg, { timeout, polling: 100 });
    return true;
  } catch {
    check(what, false, `timed out; hook: ${JSON.stringify(await hook(page))}`);
    return false;
  }
}

/** Counts coarse colours in a screenshot of the canvas: a drawn sky and table give many. */
async function distinctColours(page) {
  const png = await page.locator('#quest-canvas').screenshot({ type: 'png' });
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set();
    for (let i = 0; i < d.length; i += 4 * 7) seen.add(((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4));
    return seen.size;
  }, Buffer.from(png).toString('base64'));
}

function listFiles(dir) {
  const out = [];
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...listFiles(p));
    else out.push(p);
  }
  return out;
}

async function runDev(browser, url) {
  // 1. Preview, no emulation.
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, url);
    const ok = await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'preview draws frames');
    if (ok) check('preview draws frames', true, `frames=${(await hook(page)).frames}`);
    const colours = await distinctColours(page);
    check('preview picture shows the sky and table', colours >= 8, `${colours} coarse colours`);
    const h = await hook(page);
    check('hook is read-only', await page.evaluate(() => {
      const h = window.__MOUTHLIFE_QUEST__;
      try {
        h.frames = -1;
      } catch {
        /* frozen */
      }
      return h.frames !== -1 && Object.isFrozen(h);
    }));
    console.log(`      native support in headless Chromium: ${JSON.stringify(h?.support)}`);
    check('preview: no console or page errors', errors.length === 0, errors.join(' | '));
    check('preview: no requests leave the device', offDevice.length === 0, offDevice.join(' '));
    await ctx.close();
  }

  // 2. Emulated Quest 3 through IWER (dev server only, `?iwer=1`).
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, `${url}?iwer=1`);
    if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true, null, 'IWER: Enter VR offered'))) return ctx.close();
    check('IWER: Enter VR offered', await page.locator('#quest-enter-vr').isVisible());
    const ar = (await hook(page)).support.ar;
    check('IWER: Passthrough button matches support', (await page.locator('#quest-enter-ar').isVisible()) === ar, `immersive-ar supported: ${ar}`);
    await waitFor(page, () => window.__MOUTHLIFE_QUEST__.frames > 10, null, 'IWER: preview draws before the session');

    await page.locator('#quest-enter-vr').click();
    if (await waitFor(page, () => window.__MOUTHLIFE_QUEST__.presenting && window.__MOUTHLIFE_QUEST__.xrFrames > 10, null, 'IWER: session presents and renders')) {
      const h = await hook(page);
      check('IWER: session presents and renders', true, `xrFrames=${h.xrFrames}, mode=${h.mode}`);
      check('IWER: button reads Exit VR', (await page.locator('#quest-enter-vr').textContent()) === 'Exit VR');
      check('IWER: stereo (two eye views)', h.xrViews === 2, `views=${h.xrViews}`);
      const before = h.frames;
      // IWER covers the page with its own view while presenting, as a headset would; end the
      // session the way the headset's system menu would, through the emulated device.
      await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
      if (await waitFor(page, (n) => !window.__MOUTHLIFE_QUEST__.presenting && window.__MOUTHLIFE_QUEST__.frames > n + 10, before, 'IWER: session ends and the preview resumes')) {
        const after = await hook(page);
        check('IWER: session ends and the preview resumes', true, `frames ${before} -> ${after.frames}, lastError=${after.lastError}`);
        check('IWER: button reads Enter VR again', (await page.locator('#quest-enter-vr').textContent()) === 'Enter VR');
        check('IWER: no error recorded', after.lastError === null, String(after.lastError));
      }
    }
    // Passthrough the same way: it starts, renders, ends and hands back to the preview.
    if (ar) {
      const before = (await hook(page)).xrFrames;
      await page.locator('#quest-enter-ar').click();
      if (await waitFor(page, (n) => window.__MOUTHLIFE_QUEST__.mode === 'immersive-ar' && window.__MOUTHLIFE_QUEST__.xrFrames > n + 10, before, 'IWER: passthrough session renders')) {
        check('IWER: passthrough session renders', true, `xrFrames=${(await hook(page)).xrFrames}`);
        const frames = (await hook(page)).frames;
        await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
        if (await waitFor(page, (n) => !window.__MOUTHLIFE_QUEST__.presenting && window.__MOUTHLIFE_QUEST__.frames > n + 10, frames, 'IWER: passthrough ends and the preview resumes')) {
          check('IWER: passthrough ends and the preview resumes', true);
        }
      }
    }
    check('IWER: no console or page errors', errors.length === 0, errors.join(' | '));
    check('IWER: no requests leave the device', offDevice.length === 0, offDevice.join(' '));
    await ctx.close();
  }
}

async function runDist(browser, url) {
  // Files first: the build must carry nothing from the web shell or the emulator.
  const files = listFiles(DIST_DIR).map((p) => relative(DIST_DIR, p));
  const banned = files.filter((f) => /(^|\/)(sw\.js|manifest\.webmanifest)$/i.test(f) || /iwer/i.test(f));
  check('dist-quest/: no sw.js, manifest.webmanifest or IWER file', banned.length === 0, banned.join(' '));
  // Every file's bytes, audio included (read as latin1 so any byte sequence is searchable).
  const mentions = files.filter((f) => /iwer/i.test(readFileSync(join(DIST_DIR, f), 'latin1')));
  check('dist-quest/: no file contains iwer', mentions.length === 0, mentions.join(' '));
  // Nothing from the web's public folder (service worker, manifest, privacy page, icons).
  const web = new Set(readdirSync(join(ROOT, 'public')));
  const copied = files.filter((f) => !f.includes('/') && web.has(f));
  check('dist-quest/: nothing copied from public/', copied.length === 0, copied.join(' '));

  const { ctx, page, errors, offDevice } = await openPage(browser, url);
  await page.waitForTimeout(2500);
  check('dist: test hook is not in the build', await page.evaluate(() => window.__MOUTHLIFE_QUEST__ === undefined));
  const colours = await distinctColours(page);
  check('dist: page draws the sky and table', colours >= 8, `${colours} coarse colours`);
  const status = await page.locator('#quest-status').textContent();
  check('dist: status line filled in', Boolean(status && status.length > 0), status ?? '');
  check('dist: no console or page errors', errors.length === 0, errors.join(' | '));
  check('dist: no requests leave the device', offDevice.length === 0, offDevice.join(' '));
  await ctx.close();
}

async function main() {
  if (DIST && !existsSync(join(DIST_DIR, 'quest.html'))) throw new Error('dist-quest/ has no build: run npm run build:quest first');
  const { chromium } = loadPlaywright();
  const server = await startServer();
  const browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS });
  try {
    console.log(`MouthLife for Quest smoke (${DIST ? 'dist-quest/' : 'dev server'}): ${server.url}`);
    await (DIST ? runDist(browser, server.url) : runDev(browser, server.url));
  } finally {
    await browser.close();
    server.stop();
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${failed.length === 0 ? 'PASS' : 'FAIL'}: ${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length === 0 && results.length > 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(`FAIL: ${e.stack ?? e}`);
  process.exit(1);
});
