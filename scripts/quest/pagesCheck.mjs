// Browser check of the whole website as GitHub Pages serves it: the web game at /MouthLife/ and the VR
// edition at /MouthLife/vr/, each with its own offline worker. Not part of `npm test`.
//
//   npm run build:pages
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/quest/pagesCheck.mjs
//
// PLAYWRIGHT_DIR is any folder with `playwright` installed; it is not a dependency of the game.
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..');
const DIST = join(ROOT, 'dist');
const require = createRequire(import.meta.url);
const IWER_UMD = join(ROOT, 'node_modules', 'iwer', 'build', 'iwer.min.js');

if (!process.env.PLAYWRIGHT_DIR) throw new Error('Set PLAYWRIGHT_DIR to a folder with playwright installed.');
const { chromium } = require(join(process.env.PLAYWRIGHT_DIR, 'node_modules', 'playwright'));
for (const needed of ['index.html', 'sw.js', 'vr/index.html', 'vr/sw.js']) {
  if (!existsSync(join(DIST, needed))) throw new Error(`dist/${needed} is missing: run npm run build:pages first`);
}

let failed = 0;
function check(what, ok, detail = '') {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${what}${!ok && detail ? `  (${detail})` : ''}`);
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg',
};
const server = createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://local').pathname));
  let file = path.startsWith('/MouthLife/') ? join(DIST, path.slice('/MouthLife/'.length)) : '';
  if (file && existsSync(file) && statSync(file).isDirectory()) file = join(file, 'index.html');
  if (!file || !existsSync(file)) {
    res.statusCode = 404;
    res.end('not found');
    return;
  }
  res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
  res.setHeader('Cache-Control', 'max-age=600'); // as GitHub Pages sends
  createReadStream(file).pipe(res);
});
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
const FLAT = `http://127.0.0.1:${server.address().port}/MouthLife/`;
const VR = `${FLAT}vr/`;

const browser = await chromium.launch({ headless: true, args: ['--mute-audio', ...(process.platform === 'darwin' ? ['--use-gl=angle', '--use-angle=metal'] : [])] });

/** A fresh browser profile, with an emulated headset when asked. */
async function profile({ headset = false } = {}) {
  const context = await browser.newContext({ serviceWorkers: 'allow', viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  if (headset) {
    await page.addInitScript({ path: IWER_UMD });
    await page.addInitScript(() => {
      new window.IWER.XRDevice(window.IWER.metaQuest3).installRuntime({ forceInstall: true });
    });
  }
  const problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  return { context, page, problems };
}

const open = (page, url) => page.goto(url, { waitUntil: 'load' }).then(() => 'opened', (e) => e.message.split('\n')[0]);
const settle = (page, ms = 1500) => page.waitForTimeout(ms);
const workerReady = (page, scope) =>
  page.evaluate(async (wanted) => {
    for (let i = 0; i < 150; i++) {
      const found = await navigator.serviceWorker.getRegistration(wanted);
      if (found?.active?.state === 'activated' && found.scope === wanted) return true;
      await new Promise((r) => setTimeout(r, 100));
    }
    return false;
  }, scope);
/** How many different colours the 3D view shows; a canvas that never drew has one. */
async function coloursDrawn(page, selector) {
  const png = (await page.locator(selector).screenshot({ type: 'png' })).toString('base64');
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 100;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, 160, 100);
    const seen = new Set();
    const px = g.getImageData(0, 0, 160, 100).data;
    for (let i = 0; i < px.length; i += 4) seen.add(`${px[i] >> 4},${px[i + 1] >> 4},${px[i + 2] >> 4}`);
    return seen.size;
  }, png);
}

try {
  {
    const { context, page, problems } = await profile();
    await open(page, FLAT);
    check('the web game opens and its worker is ready', await workerReady(page, FLAT));
    await settle(page, 2000);
    // Dismiss the Cosmic Intro prologue if shown and wait until flat Home is actually mounted before checking #link-play-vr.
    const skipBtn = page.locator('[id*="skip"], button:has-text("Skip")').first();
    if ((await skipBtn.count()) > 0 && (await skipBtn.isVisible().catch(() => false))) {
      await skipBtn.click();
    }
    await page.locator('.companion-hub').waitFor({ state: 'visible', timeout: 10000 });
    check('no VR link without a headset', (await page.locator('#link-play-vr').count()) === 0);
    check('the web game shows no errors', problems.length === 0, problems.join(' | '));

    // Never been to the VR page, and now no connection: the browser must say so, not show a blank game.
    await context.setOffline(true);
    const answer = await open(page, VR);
    check('offline, a VR page never visited fails plainly', answer.includes('ERR_INTERNET_DISCONNECTED') || answer.includes('ERR_FAILED'), answer);
    // In another tab: the browser's own error page is still settling in this one.
    const tab = await context.newPage();
    const flatAgain = await open(tab, FLAT);
    check('offline, the web game still opens', flatAgain === 'opened' && (await tab.title()).startsWith('MouthLife'), flatAgain);
    await context.close();
  }
  {
    const { context, page, problems } = await profile({ headset: true });
    await open(page, FLAT);
    await workerReady(page, FLAT);
    // Home comes after the prologue, which a first visit plays.
    await page.evaluate(() => document.querySelector('[id*="skip"]')?.click());
    const link = page.locator('#link-play-vr');
    const shown = await link.waitFor({ state: 'visible', timeout: 15000 }).then(() => true, () => false);
    check('with a headset, Home links to the VR edition', shown);
    const musicResponses = [];
    const musicRequests = [];
    page.on('request', (req) => {
      if (req.url().includes('/music/')) musicRequests.push(req.url());
    });
    page.on('response', (res) => {
      if (res.url().includes('/music/')) musicResponses.push({ url: res.url(), status: res.status() });
    });
    if (shown) {
      await link.click();
      await page.waitForURL(VR, { timeout: 15000 }).catch(() => undefined);
    } else {
      await open(page, VR);
    }
    check('the link leads to the VR page', page.url() === VR, page.url());
    check("the VR page has its own worker", await workerReady(page, VR));
    const said = await page.locator('#quest-offline').filter({ hasText: 'Ready to play offline.' }).waitFor({ timeout: 20000 }).then(() => true, () => false);
    check('the VR page says it can be played offline', said, await page.locator('#quest-offline').textContent());
    // E1: Online, the VR page streams a song from ../music/ (HTTP 200) without caching audio in the VR worker.
    for (let i = 0; i < 40 && !musicResponses.some((r) => r.status === 200); i++) {
      await settle(page, 100);
    }
    check(
      'online, the VR page streams a song from ../music/ (HTTP 200)',
      musicResponses.some((r) => r.url.includes('/MouthLife/music/') && r.status === 200),
      JSON.stringify(musicResponses),
    );
    const stores = await page.evaluate(async () => Object.fromEntries(await Promise.all((await caches.keys()).map(async (k) => [k, (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)]))));
    const flatStore = Object.entries(stores).find(([name]) => name.startsWith('mouthlife-shell-'))?.[1] ?? [];
    const vrStore = Object.entries(stores).find(([name]) => name.startsWith('mouthlife-vr-'))?.[1] ?? [];
    check("nothing of the VR edition is in the web game's store", flatStore.length > 0 && !flatStore.some((p) => p.includes('/vr/')), flatStore.join(' '));
    check(
      'the VR worker never stores songs',
      vrStore.length > 0 && !vrStore.some((p) => p.includes('/music/') || /\.(m4a|mp3|aac|wav|ogg)$/i.test(p)),
      vrStore.filter((p) => p.includes('/music/') || /\.(m4a|mp3|aac|wav|ogg)$/i.test(p)).join(' '),
    );

    await context.setOffline(true);
    problems.length = 0;
    const bareVrUrl = VR.replace(/\/$/, '');
    const bareTab = await context.newPage();
    const bareAnswer = await open(bareTab, bareVrUrl);
    const bareTitle = bareAnswer === 'opened' ? await bareTab.title() : '';
    console.log(`      (A9 offline ${bareVrUrl} without slash -> ${bareAnswer}${bareTitle ? `, title=${JSON.stringify(bareTitle)}` : ''})`);
    check(
      'offline, /vr without the slash is never answered with the flat game',
      bareAnswer.includes('ERR_INTERNET_DISCONNECTED') || bareAnswer.includes('ERR_FAILED') || bareTitle === 'MouthLife VR',
      `${bareAnswer} ${bareTitle}`.trim(),
    );
    await bareTab.close();
    problems.length = 0;
    musicRequests.length = 0;
    check('offline, the VR page opens', (await open(page, VR)) === 'opened' && (await page.title()) === 'MouthLife VR');
    await settle(page, 5000);
    check('offline, it draws its city', (await coloursDrawn(page, '#quest-canvas')) > 40);
    check('offline, Enter VR is offered', await page.locator('#quest-enter-vr').isVisible());
    check('offline, the VR page requests no songs', musicRequests.length === 0, musicRequests.join(' '));
    check('offline, the VR page shows no errors', problems.length === 0, problems.join(' | '));
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}
console.log(failed === 0 ? 'All website checks passed.' : `${failed} website check(s) failed.`);
process.exit(failed === 0 ? 0 : 1);
