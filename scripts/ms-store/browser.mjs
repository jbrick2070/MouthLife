// Shared by the Microsoft Store capture scripts: a hidden, muted Chromium playing the web build
// (the same build the Windows app wraps in Electron), a synthetic QA save, and a stepped clock so
// every picture and video frame is the same on every run.
//
// Needs a test build in dist/ (`npm run build:test`): the scripts stage screens through
// window.__MOUTHLIFE_DEBUG__, which only the development server and test builds have. The screens
// themselves are the published game's.
//
// Playwright is not a dependency of the game. Install a pinned copy outside the repository and point
// PLAYWRIGHT_DIR at it, for example:
//   mkdir -p /tmp/pw && cd /tmp/pw && npm init -y && npm install playwright@1.65.1
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/ms-store/capture.mjs
// (1.65.1 drives Chromium build 1255; `npx playwright@1.65.1 install chromium` fetches it if missing.)

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export function loadPlaywright() {
  const dir = process.env.PLAYWRIGHT_DIR;
  const req = createRequire(dir ? join(resolve(dir), 'package.json') : import.meta.url);
  try {
    return req('playwright');
  } catch {
    throw new Error('Playwright not found: set PLAYWRIGHT_DIR to a folder with playwright installed (see the top of scripts/ms-store/browser.mjs)');
  }
}

/** Serves dist/ with `vite preview` on a free port; resolves to { url, stop }. */
export async function serveDist(port = 4179) {
  const dist = join(ROOT, 'dist');
  const assets = existsSync(join(dist, 'assets')) ? readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.js')) : [];
  const hasHook = assets.some((f) => readFileSync(join(dist, 'assets', f), 'utf8').includes('__MOUTHLIFE_DEBUG__'));
  if (!hasHook) throw new Error('dist/ is not a test build: run npm run build:test first');
  const url = `http://localhost:${port}/`;
  const stop = await startPreview(join(ROOT, 'node_modules/.bin/vite'), ['preview', '--port', String(port), '--strictPort'], { cwd: ROOT, url });
  return { url, stop };
}

/**
 * Starts `vite preview` and resolves to its stop() once that process has announced its address and
 * answers there. An answer alone proves nothing: another checkout's server may hold the port, and
 * --strictPort then ends ours a moment later, so pictures would come from the wrong build.
 */
export async function startPreview(command, args, { cwd, url, tries = 150 }) {
  const env = { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' };
  const child = spawn(command, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  let ended = false;
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  child.on('error', (error) => ((ended = true), (log += error.message)));
  child.on('exit', () => (ended = true));
  for (let i = 0; i < tries && !ended; i++) {
    if (log.replace(/\x1b\[[0-9;]*m/g, '').includes('Local:')) {
      try {
        const r = await fetch(url);
        if (r.ok && !ended) return () => child.kill();
      } catch {
        /* not up yet */
      }
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error(`vite preview ${ended ? 'exited (is the port taken?)' : 'did not answer'} on ${url}\n${log}`);
}

export const CHROMIUM_ARGS = ['--mute-audio', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'];

/**
 * A page at 1280 x 720 CSS pixels drawn at 1.5x: 1920 x 1080 pictures with the interface at a size
 * people can read in a Store listing (a 1280-wide window on a 1080p screen at 150%, a common
 * Windows laptop setting).
 */
export async function newPage(browser, { lang = 'en', width = 1280, height = 720, scale = 1.5, xboxPad = false } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: scale,
    serviceWorkers: 'block',
    locale: 'en-US',
    colorScheme: 'dark',
    // The Windows app's own user agent: the game picks Windows defaults from it (Xbox button names
    // for controllers, K10 item 6), as it does inside the Electron app.
    userAgent: windowsAppUserAgent(browser.version()),
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.warn(`  page error: ${e.message}`));
  await page.addInitScript((lang) => {
    if (sessionStorage.getItem('qa-seeded')) return;
    localStorage.setItem('mouthlife.voiceCoach.language', lang);
    localStorage.setItem('mouthlife.voiceCoach.enabled', '0');
    localStorage.setItem('mouthlife.tutorial', JSON.stringify({ offers: 3, opened: true, edition: 3 }));
    localStorage.setItem('mouthlife.pacer.hasSeenIntro', '1');
  }, lang);
  if (xboxPad) await page.addInitScript(XBOX_PAD_FIXTURE);
  return { ctx, page };
}

export function windowsAppUserAgent(chromeVersion) {
  return `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) MouthLife/1.0.0 Chrome/${chromeVersion} Electron/45.6.1 Safari/537.36`;
}

/**
 * A connected Xbox controller at rest (standard mapping, nothing pressed), as Chromium on Windows
 * reports one: lets the Controls screen show what it shows with a real controller plugged in.
 */
function XBOX_PAD_FIXTURE() {
  const pad = {
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
    index: 0,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    timestamp: 1,
    vibrationActuator: null,
  };
  Object.defineProperty(Navigator.prototype, 'getGamepads', { value: () => [pad, null, null, null], configurable: true });
  addEventListener('load', () => {
    const ev = new Event('gamepadconnected');
    ev.gamepad = pad;
    dispatchEvent(ev);
  });
}

/**
 * The synthetic QA save: three cities cleaned (S, A and Fluoride Gold), the fourth open, 23 stamps,
 * 340 ions. Written through the game's own save system, then the page reloads onto Home with the
 * clock stepped by hand from there on (`run(ms)`).
 */
export async function bootQa(page, url) {
  await page.clock.install();
  await page.goto(url);
  await page.waitForFunction(() => window.__MOUTHLIFE_DEBUG__);
  await page.evaluate(() => {
    const D = window.__MOUTHLIFE_DEBUG__;
    const s = D.getSave();
    s.hasSeenCosmicIntro = true;
    s.totalBrushStamps = 23;
    s.fluorideIons = 340;
    s.companion.unclaimedIdleIons = 0;
    const grades = { world_1: 'S', world_2: 'A', world_3: 'FLUORAPATITE_GOLD' };
    for (const [id, bestGrade] of Object.entries(grades)) {
      Object.assign(s.worlds[id], {
        unlocked: true,
        completed: true,
        timesCleared: 2,
        bestScore: 9000,
        bestGrade,
        bestCleanlinessPct: 96,
        sitesRestoredMax: 6,
      });
    }
    s.worlds.world_4.unlocked = true;
    D.saveSys.save(s);
    sessionStorage.setItem('qa-seeded', '1');
  });
  await page.reload();
  await page.waitForFunction(() => window.__MOUTHLIFE_DEBUG__ && window.__MOUTHLIFE_DEBUG__.getMode() === 'HUB');
  // Let the language pack and the first frames land in real time, then hold the clock.
  await page.waitForTimeout(2500);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 500);
  const run = (ms) => page.clock.runFor(ms);
  await run(1500);
  return run;
}

/** Holds keys (by physical position, KeyboardEvent.code) for a stretch of game time. */
export async function hold(page, run, keys, ms) {
  for (const k of keys) await page.keyboard.down(k);
  await run(ms);
  for (const k of keys) await page.keyboard.up(k);
}

/** Hides everything in the finale but its 3D scene: no words, no host, no buttons. */
export const SCENE_ONLY_CSS = '.finale-shell > :not(.finale-canvas3d) { visibility: hidden !important; }';

export const dataUrl = (png) => `data:image/png;base64,${Buffer.from(png).toString('base64')}`;

/**
 * Lays the MouthLife name over a picture (a data URL) in a plain page and returns the PNG. Without a
 * background the page is see-through: the name alone, for laying over video.
 */
export async function compose(browser, { width, height, background = null, title, imgStyle = '' }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const { size, top, left = '50%', align = 'center' } = title;
  await page.setContent(`<!doctype html><html><body style="margin:0;width:${width}px;height:${height}px;overflow:hidden;background:${background ? '#020814' : 'transparent'}">
    ${background ? `<img src="${background}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;${imgStyle}">` : ''}
    <div style="position:absolute;top:${top};left:${left};transform:translateX(${align === 'center' ? '-50%' : '0'});
      font:800 ${size}px/1 'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;letter-spacing:-0.02em;
      color:#ffffff;white-space:nowrap;text-shadow:0 2px 18px rgba(2,8,20,0.85),0 0 4px rgba(2,8,20,0.9)">MouthLife</div>
  </body></html>`);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
  const png = await page.screenshot({ type: 'png', omitBackground: !background });
  await ctx.close();
  return png;
}
