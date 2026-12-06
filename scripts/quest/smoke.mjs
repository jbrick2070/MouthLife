// Browser smoke check for MouthLife for Quest (slice Q0, docs/quest-plan.md §3.5). Not part of
// `npm test`: it needs Playwright, which is not a dependency of the game (see the top of
// scripts/ms-store/browser.mjs).
//
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/quest/smoke.mjs              # dev server
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/quest/smoke.mjs --dist       # dist-quest/ (npm run build:quest)
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/quest/smoke.mjs --dist-test  # dist-quest-test/ (npm run build:quest:test)
//
// Dev: the preview draws with no console or page errors and survives a lost WebGL context; with
// `?iwer=1` an emulated Quest 3 starts a VR session, renders stereo frames, ends, and the preview
// resumes at the window's new size (the window is resized mid-session); passthrough the same.
// Dist: the published build. Its files are only the expected ones (no IWER, service worker, web
// manifest, test hook or anything from public/), and the page loads and draws.
// Dist-test: the same page built with the test hook. IWER is injected from node_modules through
// Playwright's addInitScript (never bundled) and the dev session checks run on the built bundle.
//
// Deliberate deviations from the Q0 brief, agreed in review:
// - The published build has no test hook, so --dist judges drawing from a screenshot: the table's
//   region must differ clearly from the sky's, beside a coarse colour count.
// - While presenting, IWER lays its own view over the page (as a headset hides it), so sessions are
//   ended through the emulated device (`window.__MOUTHLIFE_IWER__.activeSession.end()`), as the
//   headset's system menu would, not by clicking Exit VR.
// Headless Chromium with software WebGL and muted audio: nothing appears on screen.

import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, relative } from 'node:path';
import { loadPlaywright, ROOT } from '../ms-store/browser.mjs';

const RUN = process.argv.includes('--dist-test') ? 'dist-test' : process.argv.includes('--dist') ? 'dist' : 'dev';
const BUILD = { dist: { dir: 'dist-quest', mode: 'quest', npm: 'build:quest' }, 'dist-test': { dir: 'dist-quest-test', mode: 'quest-test', npm: 'build:quest:test' } }[RUN];
const CHROMIUM_ARGS = ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const VIEWPORT = { width: 960, height: 600 };
const RESIZED = { width: 800, height: 500 };
const IWER_UMD = join(ROOT, 'node_modules/iwer/build/iwer.min.js');

/** Everything a Quest build may hold (same list as tests/questIsolation.test.ts). */
const ALLOWED_FILES = [
  /^quest\.html$/,
  /^quest-icon\.svg$/,
  /^assets\/(quest|three)-[A-Za-z0-9_-]{8}\.js$/,
  /^music\/[^/]+\.(m4a|mp3|aac|wav|ogg)$/,
];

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

/** Starts `vite` (dev) or `vite preview` (a build) on a free local port. */
async function startServer() {
  const port = await freePort();
  const args = BUILD ? ['preview', '--mode', BUILD.mode] : ['--mode', 'quest'];
  args.push('--host', '127.0.0.1', '--port', String(port), '--strictPort');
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

/** In-page: an emulated Quest 3 from the IWER UMD build, installed before the app's script runs. */
function INSTALL_IWER() {
  const device = new window.IWER.XRDevice(window.IWER.metaQuest3);
  device.installRuntime({ forceInstall: true });
  device.position.set(0, 1.6, 0);
  window.__MOUTHLIFE_IWER__ = device;
}

/** Opens a page that records every console error, page error and off-device request. */
async function openPage(browser, url, { injectIwer = false } = {}) {
  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  if (injectIwer) {
    await page.addInitScript({ path: IWER_UMD });
    await page.addInitScript(INSTALL_IWER);
  }
  const errors = [];
  const offDevice = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
  const origin = new URL(url).origin;
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) offDevice.push(u);
  });
  await page.goto(url);
  return { ctx, page, errors, offDevice };
}

const hook = (page) =>
  page.evaluate(() => {
    const h = window.__MOUTHLIFE_QUEST__;
    if (!h) return null;
    const { frames, xrFrames, xrViews, presenting, mode, support, lastError, contextLost, rigHeight } = h;
    return { frames, xrFrames, xrViews, presenting, mode, support, lastError, contextLost, rigHeight };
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

/**
 * Reads a screenshot of the canvas: a coarse colour count, and the mean colours of the table's
 * region (centre of the preview) and of the sky above it. A drawn frame has a brown table on a
 * night-blue sky; a blank or failed canvas has one colour everywhere.
 */
async function picture(page) {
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
    const mean = (fx, fy) => {
      const w = Math.round(c.width * 0.06);
      const h = Math.round(c.height * 0.04);
      const x0 = Math.round(c.width * fx - w / 2);
      const y0 = Math.round(c.height * fy - h / 2);
      const sum = [0, 0, 0];
      for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) {
          const i = (y * c.width + x) * 4;
          for (let k = 0; k < 3; k++) sum[k] += d[i + k];
        }
      }
      return sum.map((v) => Math.round(v / (w * h)));
    };
    const table = mean(0.5, 0.52);
    const sky = mean(0.5, 0.18);
    const distance = table.reduce((acc, v, k) => acc + Math.abs(v - sky[k]), 0);
    return { colours: seen.size, table, sky, distance };
  }, Buffer.from(png).toString('base64'));
}

async function checkPicture(page, label) {
  const p = await picture(page);
  check(`${label}: picture has many colours`, p.colours >= 8, `${p.colours} coarse colours`);
  // The table is warm and brighter in red than the sky; the sky is bluer than the table.
  const tableLooksLikeTable = p.table[0] > p.table[2] && p.sky[2] > p.sky[0];
  check(`${label}: table region differs from the sky`, p.distance >= 60 && tableLooksLikeTable, `table rgb(${p.table}) sky rgb(${p.sky}) distance ${p.distance}`);
}

function listFiles(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });
}

/** The build's files: only the expected ones, no IWER, and the hook only in the test build. */
function checkBuildFiles(dir, { hookExpected }) {
  const files = listFiles(dir).map((p) => relative(dir, p));
  const unexpected = files.filter((f) => !ALLOWED_FILES.some((re) => re.test(f)));
  check(`${BUILD.dir}/: only the page, its icon, its scripts and the music`, unexpected.length === 0, unexpected.join(' '));
  const banned = files.filter((f) => /(^|\/)(sw\.js|manifest\.webmanifest)$/i.test(f));
  check(`${BUILD.dir}/: no sw.js or manifest.webmanifest`, banned.length === 0, banned.join(' '));
  // Every file's bytes, audio included (latin1 makes any byte sequence searchable).
  const bytes = Object.fromEntries(files.map((f) => [f, readFileSync(join(dir, f), 'latin1')]));
  const iwer = files.filter((f) => /iwer/i.test(f) || /iwer/i.test(bytes[f]));
  check(`${BUILD.dir}/: no file contains iwer`, iwer.length === 0, iwer.join(' '));
  const withHook = files.filter((f) => bytes[f].includes('__MOUTHLIFE_QUEST__'));
  check(`${BUILD.dir}/: test hook ${hookExpected ? 'present' : 'absent'}`, hookExpected ? withHook.length > 0 : withHook.length === 0, withHook.join(' '));
  const web = new Set(readdirSync(join(ROOT, 'public')));
  const copied = files.filter((f) => !f.includes('/') && web.has(f));
  check(`${BUILD.dir}/: nothing copied from public/`, copied.length === 0, copied.join(' '));
}

/**
 * Starts a session from its button, checks it renders (stereo for VR), resizes the window while it
 * runs, ends it through the emulated device and checks the preview resumes at the new size.
 */
async function sessionRound(page, { mode, button, exitLabel, enterLabel, label }) {
  const start = await hook(page);
  await page.locator(button).click();
  const ok = await waitFor(
    page,
    ({ mode, n }) => window.__MOUTHLIFE_QUEST__.presenting && window.__MOUTHLIFE_QUEST__.mode === mode && window.__MOUTHLIFE_QUEST__.xrFrames > n + 10,
    { mode, n: start.xrFrames },
    `${label}: session presents and renders`,
  );
  if (!ok) return;
  const h = await hook(page);
  check(`${label}: session presents and renders`, true, `xrFrames=${h.xrFrames}`);
  check(`${label}: button reads ${exitLabel}`, (await page.locator(button).textContent()) === exitLabel);
  check(`${label}: stereo (two eye views)`, h.xrViews === 2, `views=${h.xrViews}`);
  check(`${label}: rig on the floor (local-floor granted)`, h.rigHeight === 0, `rigHeight=${h.rigHeight}`);

  await page.setViewportSize(RESIZED);
  await page.waitForTimeout(300);
  const before = (await hook(page)).frames;
  await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
  if (!(await waitFor(page, (n) => !window.__MOUTHLIFE_QUEST__.presenting && window.__MOUTHLIFE_QUEST__.frames > n + 10, before, `${label}: session ends and the preview resumes`))) return;
  const after = await hook(page);
  check(`${label}: session ends and the preview resumes`, true, `frames ${before} -> ${after.frames}`);
  const size = await page.evaluate(() => {
    const c = document.getElementById('quest-canvas');
    return { width: c.width, height: c.height };
  });
  check(`${label}: canvas fits the window resized during the session`, size.width === RESIZED.width && size.height === RESIZED.height, `${size.width}x${size.height}`);
  check(`${label}: button reads ${enterLabel} again`, (await page.locator(button).textContent()) === enterLabel);
  check(`${label}: no error recorded`, after.lastError === null, String(after.lastError));
  await page.setViewportSize(VIEWPORT);
}

/** Loses and restores the WebGL context: the status line says so and the preview carries on. */
async function contextLossRound(page, label) {
  const status = () => page.locator('#quest-status').textContent();
  const before = await status();
  await page.evaluate(() => {
    window.__questLoseContext = document.getElementById('quest-canvas').getContext('webgl2').getExtension('WEBGL_lose_context');
    window.__questLoseContext.loseContext();
  });
  if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__.contextLost, null, `${label}: context loss noticed`))) return;
  const paused = await status();
  check(`${label}: status says the graphics are paused`, paused.startsWith('Graphics paused'), paused);
  const frames = (await hook(page)).frames;
  await page.evaluate(() => window.__questLoseContext.restoreContext());
  if (await waitFor(page, (n) => !window.__MOUTHLIFE_QUEST__.contextLost && window.__MOUTHLIFE_QUEST__.frames > n + 10, frames, `${label}: drawing resumes after restore`)) {
    check(`${label}: drawing resumes after restore`, true, `frames ${frames} -> ${(await hook(page)).frames}`);
    check(`${label}: status line restored`, (await status()) === before, await status());
    await checkPicture(page, `${label} after restore`);
  }
}

/** The emulated-headset checks shared by the dev server and the test build. */
async function emulatedRounds(page, label) {
  if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true, null, `${label}: Enter VR offered`))) return;
  check(`${label}: Enter VR offered`, await page.locator('#quest-enter-vr').isVisible());
  const ar = (await hook(page)).support.ar;
  check(`${label}: Passthrough button matches support`, (await page.locator('#quest-enter-ar').isVisible()) === ar, `immersive-ar supported: ${ar}`);
  await waitFor(page, () => window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: preview draws before the session`);
  await sessionRound(page, { mode: 'immersive-vr', button: '#quest-enter-vr', exitLabel: 'Exit VR', enterLabel: 'Enter VR', label: `${label} VR` });
  if (ar) {
    await sessionRound(page, { mode: 'immersive-ar', button: '#quest-enter-ar', exitLabel: 'Exit passthrough', enterLabel: 'Passthrough', label: `${label} passthrough` });
  }
}

function checkClean(label, errors, offDevice) {
  check(`${label}: no console or page errors`, errors.length === 0, errors.join(' | '));
  check(`${label}: no requests leave the device`, offDevice.length === 0, offDevice.join(' '));
}

async function runDev(browser, url) {
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, url);
    if (await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'preview draws frames')) {
      check('preview draws frames', true, `frames=${(await hook(page)).frames}`);
    }
    await checkPicture(page, 'preview');
    check(
      'hook is read-only',
      await page.evaluate(() => {
        const h = window.__MOUTHLIFE_QUEST__;
        try {
          h.frames = -1;
        } catch {
          /* frozen */
        }
        return h.frames !== -1 && Object.isFrozen(h);
      }),
    );
    console.log(`      native support in headless Chromium: ${JSON.stringify((await hook(page))?.support)}`);
    await contextLossRound(page, 'preview');
    checkClean('preview', errors, offDevice);
    await ctx.close();
  }
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, `${url}?iwer=1`);
    await emulatedRounds(page, 'IWER');
    checkClean('IWER', errors, offDevice);
    await ctx.close();
  }
}

async function runDist(browser, url) {
  checkBuildFiles(join(ROOT, BUILD.dir), { hookExpected: false });
  const { ctx, page, errors, offDevice } = await openPage(browser, url);
  await page.waitForTimeout(2500);
  check('dist: test hook is not in the page', await page.evaluate(() => window.__MOUTHLIFE_QUEST__ === undefined));
  await checkPicture(page, 'dist');
  const status = await page.locator('#quest-status').textContent();
  check('dist: status line filled in', Boolean(status && status.length > 0), status ?? '');
  checkClean('dist', errors, offDevice);
  await ctx.close();
}

async function runDistTest(browser, url) {
  checkBuildFiles(join(ROOT, BUILD.dir), { hookExpected: true });
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, url);
    if (await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'dist-test: preview draws frames')) {
      check('dist-test: preview draws frames', true);
    }
    await checkPicture(page, 'dist-test');
    await contextLossRound(page, 'dist-test');
    checkClean('dist-test preview', errors, offDevice);
    await ctx.close();
  }
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { injectIwer: true });
    await emulatedRounds(page, 'dist-test IWER');
    checkClean('dist-test IWER', errors, offDevice);
    await ctx.close();
  }
}

async function main() {
  if (BUILD && !existsSync(join(ROOT, BUILD.dir, 'quest.html'))) throw new Error(`${BUILD.dir}/ has no build: run npm run ${BUILD.npm} first`);
  const { chromium } = loadPlaywright();
  const server = await startServer();
  const browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS });
  try {
    console.log(`MouthLife for Quest smoke (${BUILD ? `${BUILD.dir}/` : 'dev server'}): ${server.url}`);
    await { dev: runDev, dist: runDist, 'dist-test': runDistTest }[RUN](browser, server.url);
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
