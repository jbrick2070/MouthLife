// Browser smoke check for MouthLife for Quest (slices Q0, Q1 and Q2, docs/quest-plan.md §3.5). Not part of
// `npm test`: it needs Playwright, which is not a dependency of the game (see the top of
// scripts/ms-store/browser.mjs).
//
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/quest/smoke.mjs              # dev server
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/quest/smoke.mjs --dist       # dist-quest/ (npm run build:quest)
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/quest/smoke.mjs --dist-test  # dist-quest-test/ (npm run build:quest:test)
//   ... --shots <dir>                                                # also save screenshots there
//
// Dev: the preview draws with no console or page errors and survives a lost WebGL context; with
// `?iwer=1` an emulated Quest 3 starts a VR session, renders stereo frames, ends, and the preview
// resumes at the window's new size (the window is resized mid-session); passthrough the same.
// Dist: the published build. Its files are only the expected ones (no IWER, service worker, web
// manifest, test hook or anything from public/), and the page loads and draws.
// Dist-test: the same page built with the test hook. IWER is injected from node_modules through
// Playwright's addInitScript (never bundled) and the dev session checks run on the built bundle.
//
// Q1, with the hook (dev and dist-test): every city in the picker mounts at identity with no errors;
// its board is drawn with many colours; its plaque is visible (the same projected enamel patch is
// compared at its starting plaque and with every cell wiped to zero, camera and time held still under
// Reduce Motion, then put back); GPU memory returns to where it started after a full lap of the
// picker. Toronto is seen from the front, at 45 degrees and from behind (orbit drags): its CN Tower's
// base reads as the tower (grey) from the front and oblique views and as the back of the skyline's
// warm sky strip from behind (the backdrop is a double-sided painted flat, so from behind its first-
// painted sky strips cover the buildings: that is the accepted rear look), the same in two consecutive
// frames. In VR with Toronto, the emulated headset looks down at the table from a seated eye: both
// eyes are where the rig puts them (their separation is the headset's IPD at the rig's scale), the
// board's centre and edges fall inside both eyes' views with a disparity between them, every object
// is drawn in both eyes (twice the preview's draw calls, so none is culled), and IWER's own view of
// the session shows the board, not the sky, where the left eye projects its centre.
// Q1, without the hook (dist): the picker takes the pointer and every city draws a table that differs
// from the sky and from the city before it.
// The Q1 rendering rounds hold the sim (the hook's holdSim), so nothing plays while they look.
//
// Q2, with the hook (dev and dist-test): in a VR session on a fresh, held Toronto run, the emulated
// right controller's own target ray aims at a known off-centre board point; B at an empty meter is
// taken by the sim and fires nothing; the left trigger and X each disclose (the event at HYDRA-1, the
// shader's wave from the same origin, dye on screen inside the wave and none far outside); one patch
// is driven to with the brush off, scrubbed at rest, and checked in the sim and on screen with HYDRA-1
// driven clear and its foam gone (a control patch stays as it was); a fresh run is swept with the
// emulated stick and right trigger (the autopilot of tests/questDrive.test.ts, run in the page, only
// moving the controllers) until zone 1 seals, and the goal line ("Restore 10 colonies" to "Restore 7"),
// zone bar segment 1 and zone 1's skyline lights change on screen (segment 3 and zone 2's lights as
// controls); a Floss Zip with no aim point through the north alley zips, its beam's ends are the sim's
// endpoints and its pixels lie along the shader's curve (not beside it), and HYDRA-1 lands at the far
// mouth; B at a full meter fires the Surge (event, origin, the ring on screen); the save holds only
// `mouthlife_quest_` keys. In the preview, W and D drive HYDRA-1 away from the camera and to its
// right, R discloses and Q at an empty meter does nothing, and the panel in German (a longer line)
// fits its card. Dist (no hook), looking straight down: W then S, and D then A, drive HYDRA-1 out and
// back; the pixels changed both ways (where it started and where it got to) make a box taller (W) or
// wider (D) than it is across, and with no key held nothing changes there.
//
// Deliberate deviations from the Q0 brief, agreed in review:
// - The published build has no test hook, so --dist judges drawing from a screenshot: the table's
//   region must differ clearly from the sky's, beside a coarse colour count.
// - While presenting, IWER lays its own view over the page (as a headset hides it), so sessions are
//   ended through the emulated device (`window.__MOUTHLIFE_IWER__.activeSession.end()`), as the
//   headset's system menu would, not by clicking Exit VR.
// Headless Chromium with software WebGL and muted audio: nothing appears on screen.

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join, relative } from 'node:path';
import { loadPlaywright, ROOT } from '../ms-store/browser.mjs';
import { ALLOWED_QUEST_FILES, TEXT_FILE } from './allowedFiles.mjs';

const RUN = process.argv.includes('--dist-test') ? 'dist-test' : process.argv.includes('--dist') ? 'dist' : 'dev';
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
const BUILD = { dist: { dir: 'dist-quest', mode: 'quest', npm: 'build:quest' }, 'dist-test': { dir: 'dist-quest-test', mode: 'quest-test', npm: 'build:quest:test' } }[RUN];
const CHROMIUM_ARGS = ['--mute-audio', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const VIEWPORT = { width: 960, height: 600 };
const RESIZED = { width: 800, height: 500 };
const IWER_UMD = join(ROOT, 'node_modules/iwer/build/iwer.min.js');

/** The picker's cities in dev and test builds: the registry's six, then the made-up future city. */
const CITY_IDS = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5', 'pulp_rescue', 'future_city'];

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
async function openPage(browser, url, { injectIwer = false, still = false } = {}) {
  // `still`: Reduce Motion, so the skyline rests and the shaders' motion clock stops (pictures repeat).
  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, serviceWorkers: 'block', reducedMotion: still ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  if (injectIwer) {
    await page.addInitScript({ path: IWER_UMD });
    await page.addInitScript(INSTALL_IWER);
  }
  const errors = [];
  const offDevice = [];
  page.on('console', (m) => {
    // WebGL reports a failed draw (a shader or texture mismatch) as a warning, not an error.
    if (m.type() === 'error' || /GL_INVALID|WebGL:/.test(m.text())) errors.push(`console: ${m.text()}`);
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
    const { frames, xrFrames, xrViews, presenting, mode, support, lastError, contextLost, rigHeight, cityId, cityIdentity } = h;
    return { frames, xrFrames, xrViews, presenting, mode, support, lastError, contextLost, rigHeight, cityId, cityIdentity };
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

// ---- Q1: cities, views and the stereo rig ----

/** Saves a screenshot when --shots was given; returns the PNG either way. */
async function shoot(page, name) {
  const png = await page.locator('#quest-canvas').screenshot({ type: 'png' });
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    writeFileSync(join(SHOTS, `${name}.png`), png);
  }
  return png;
}

/**
 * Measures pixel rectangles of a screenshot ({x0, y0, x1, y1} in canvas pixels, clipped): each one's
 * mean colour, its coarse colour count and the spread of its brightness (90th minus 10th percentile).
 */
async function measure(page, png, rects) {
  return page.evaluate(
    async ({ b64, rects }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      return rects.map((r) => {
        const x0 = Math.max(0, Math.floor(r.x0));
        const y0 = Math.max(0, Math.floor(r.y0));
        const x1 = Math.min(c.width, Math.ceil(r.x1));
        const y1 = Math.min(c.height, Math.ceil(r.y1));
        const sum = [0, 0, 0];
        const seen = new Set();
        const lum = [];
        let n = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const i = (y * c.width + x) * 4;
            for (let k = 0; k < 3; k++) sum[k] += d[i + k];
            seen.add(((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4));
            lum.push(0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2]);
            n++;
          }
        }
        lum.sort((a, b) => a - b);
        const pct = (q) => (n ? lum[Math.min(n - 1, Math.floor(q * n))] : 0);
        return { mean: sum.map((v) => (n ? Math.round(v / n) : 0)), colours: seen.size, spread: Math.round(pct(0.9) - pct(0.1)), n };
      });
    },
    { b64: Buffer.from(png).toString('base64'), rects },
  );
}

/** The reticle's teal (RETICLE.color). */
const TEAL_RETICLE = [94, 234, 212];

/**
 * Inside a reticle marker of `r` pixels at `c`: the teal share of the star's core (within 0.2 r), of
 * the rim (0.86 to 0.98 r), and the mean luminance of the rim and of the dark halo (1.06 to 1.3 r).
 */
async function reticleRings(page, png, c, r) {
  return page.evaluate(
    async ({ b64, c, r, teal }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const cv = document.createElement('canvas');
      cv.width = img.width;
      cv.height = img.height;
      const g = cv.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, cv.width, cv.height).data;
      const acc = { star: [0, 0], rim: [0, 0, 0], halo: [0, 0] };
      for (let y = Math.max(0, Math.floor(c.y - 1.4 * r)); y < Math.min(cv.height, c.y + 1.4 * r); y++) {
        for (let x = Math.max(0, Math.floor(c.x - 1.4 * r)); x < Math.min(cv.width, c.x + 1.4 * r); x++) {
          const q = Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y) / r;
          const i = (y * cv.width + x) * 4;
          const isTeal = Math.abs(d[i] - teal[0]) + Math.abs(d[i + 1] - teal[1]) + Math.abs(d[i + 2] - teal[2]) <= 90;
          const lum = 0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2];
          if (q <= 0.2) {
            acc.star[0] += isTeal ? 1 : 0;
            acc.star[1]++;
          } else if (q >= 0.86 && q <= 0.98) {
            acc.rim[0] += isTeal ? 1 : 0;
            acc.rim[1] += lum;
            acc.rim[2]++;
          } else if (q >= 1.06 && q <= 1.3) {
            acc.halo[0] += lum;
            acc.halo[1]++;
          }
        }
      }
      const div = (a, b) => a / Math.max(1, b);
      return { star: div(acc.star[0], acc.star[1]), rim: div(acc.rim[0], acc.rim[2]), rimLum: div(acc.rim[1], acc.rim[2]), haloLum: div(acc.halo[0], acc.halo[1]) };
    },
    { b64: Buffer.from(png).toString('base64'), c, r, teal: TEAL_RETICLE },
  );
}

const colourDistance = (a, b) => a.reduce((acc, v, k) => acc + Math.abs(v - b[k]), 0);
const box = (p, r) => ({ x0: p.x - r, y0: p.y - r, x1: p.x + r + 1, y1: p.y + r + 1 });
const project = (page, p) => page.evaluate(({ x, y, z }) => window.__MOUTHLIFE_QUEST__.project(x, y, z), p);
/** Waits until `n` more preview frames have been drawn. */
const settle = (page, n = 4) =>
  page.evaluate(
    (n) =>
      new Promise((done) => {
        const start = window.__MOUTHLIFE_QUEST__.frames;
        const tick = () => (window.__MOUTHLIFE_QUEST__.frames >= start + n ? done() : requestAnimationFrame(tick));
        tick();
      }),
    n,
  );

/** The picker must take the pointer (the bar around it lets it through to the canvas). */
async function checkPickerTakesPointer(page, label) {
  const takes = await page.evaluate(() => {
    const el = document.getElementById('quest-city');
    const r = el.getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el && getComputedStyle(el).pointerEvents !== 'none';
  });
  check(`${label}: city picker takes the pointer`, takes);
}

async function pickCity(page, id) {
  await page.selectOption('#quest-city', id);
}

/** Board rectangle on screen: the projected bounds of the board's four corners at crown height. */
async function boardRect(page, cartridge) {
  const pts = [];
  for (const [x, z] of [
    [0, 0],
    [cartridge.w, 0],
    [0, cartridge.d],
    [cartridge.w, cartridge.d],
  ])
    pts.push(await project(page, { x, y: 0.25, z }));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** Every city in the picker, with the hook: identity, drawing, visible plaque, then GPU memory. */
async function cityRounds(page, label, expectCities) {
  // Rendering checks, not play: the sim is held so every city is looked at in its starting state.
  await page.evaluate(() => window.__MOUTHLIFE_QUEST__.holdSim(true));
  await checkPickerTakesPointer(page, label);
  const ids = await page.evaluate(() => window.__MOUTHLIFE_QUEST__.cities);
  check(`${label}: picker lists every registry city and the test city`, JSON.stringify(ids) === JSON.stringify(expectCities), ids.join(' '));
  const options = await page.$$eval('#quest-city option', (os) => os.map((o) => o.value));
  check(`${label}: picker options match the hook`, JSON.stringify(options) === JSON.stringify(ids), options.join(' '));
  let memoryAtStart = null;
  for (const id of [...ids, ids[0]]) {
    await pickCity(page, id);
    if (!(await waitFor(page, (id) => window.__MOUTHLIFE_QUEST__.cityId === id, id, `${label} ${id}: mounted`))) continue;
    await settle(page, 6);
    const h = await page.evaluate(() => {
      const q = window.__MOUTHLIFE_QUEST__;
      return { cityId: q.cityId, identity: q.cityIdentity, world: q.cityWorld, fit: q.fit, memory: q.memory, lastError: q.lastError };
    });
    if (memoryAtStart === null) memoryAtStart = h.memory;
    else if (id === ids[0]) {
      check(`${label}: GPU memory back where it started after a lap of the picker`, JSON.stringify(h.memory) === JSON.stringify(memoryAtStart), `${JSON.stringify(memoryAtStart)} -> ${JSON.stringify(h.memory)}`);
      continue;
    }
    check(`${label} ${id}: hook reports the city at identity`, h.cityId === id && h.identity === true, `${h.cityId} identity=${h.identity}`);
    check(`${label} ${id}: no error recorded`, h.lastError === null, String(h.lastError));
    const size = { w: h.world.width, d: h.world.depth };
    // The drawn board's longer side is 1.1 m, on a table 5 cm bigger all round.
    const across = Math.max(h.fit.drawnWidthM, h.fit.drawnDepthM);
    const rim = [h.fit.table.width - h.fit.drawnWidthM, h.fit.table.depth - h.fit.drawnDepthM];
    check(
      `${label} ${id}: drawn board 1.1 m across on a table with a 5 cm rim`,
      Math.abs(across - 1.1) < 1e-9 && rim.every((r) => Math.abs(r - 0.1) < 1e-9),
      `${h.fit.drawnWidthM.toFixed(3)} x ${h.fit.drawnDepthM.toFixed(3)} m on ${h.fit.table.width.toFixed(3)} x ${h.fit.table.depth.toFixed(3)} m`,
    );
    const rect = await boardRect(page, size);
    const png = await shoot(page, `city-${id}`);
    const [board, sky] = await measure(page, png, [rect, { x0: 400, y0: 30, x1: 560, y1: 70 }]);
    check(
      `${label} ${id}: board drawn with many colours, unlike the sky`,
      board.n > 2000 && board.colours >= 24 && colourDistance(board.mean, sky.mean) >= 60,
      `board ${board.n}px, ${board.colours} colours, rgb(${board.mean}); sky rgb(${sky.mean})`,
    );

    // Plaque: the same patch at its starting plaque, wiped to zero, and put back.
    const spot = await page.evaluate(() => window.__MOUTHLIFE_QUEST__.plaqueSpot());
    if (!spot) {
      check(`${label} ${id}: a plaque-covered cell to look at`, false);
      continue;
    }
    const at = await project(page, spot);
    const patch = box(at, 3);
    const [before] = await measure(page, await shoot(page, `plaque-${id}-start`), [patch]);
    await page.evaluate(() => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(true));
    await settle(page);
    const cleanPng = await shoot(page, `plaque-${id}-wiped`);
    const [wiped, cleanBoard] = await measure(page, cleanPng, [patch, rect]);
    await page.evaluate(() => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(false));
    await settle(page);
    const [back] = await measure(page, await shoot(page, `plaque-${id}-back`), [patch]);
    check(
      `${label} ${id}: plaque visible (patch at density ${spot.density.toFixed(2)} vs wiped to 0)`,
      colourDistance(before.mean, wiped.mean) >= 40 && colourDistance(before.mean, back.mean) <= 6,
      `at (${spot.x.toFixed(2)}, ${spot.z.toFixed(2)}) px (${Math.round(at.x)}, ${Math.round(at.y)}): rgb(${before.mean}) -> wiped rgb(${wiped.mean}) -> back rgb(${back.mean})`,
    );
    // Relief: with the plaque gone, light and shade alone still vary across the board.
    check(`${label} ${id}: relief on the clean board (brightness spread)`, cleanBoard.spread >= 30, `spread ${cleanBoard.spread}`);
  }
}

/** Drags the preview round the table by `dx` pixels (yaw changes by -dx * 0.005 rad). */
async function orbitBy(page, dx) {
  const y = 120;
  const x0 = dx < 0 ? 900 : 60;
  await page.mouse.move(x0, y);
  await page.mouse.down();
  await page.mouse.move(x0 + dx, y, { steps: 12 });
  await page.mouse.up();
}

/** A point of Toronto's skyline drawing in world units (citySkylineGeometry.ts skylinePoint, order 0). */
const skylineWorld = (x, y) => ({ x, y: -0.35 + y * Math.cos(0.5), z: 2.2 - y * Math.sin(0.5) });

/** Toronto from the front, at 45 degrees and from behind: the skyline draws and holds still. */
async function viewRounds(page, label) {
  await page.evaluate(() => window.__MOUTHLIFE_QUEST__.holdSim(true));
  await pickCity(page, 'world_1');
  if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__.cityId === 'world_1', null, `${label}: Toronto mounted for the views`))) return;
  await settle(page, 6);
  const base = skylineWorld(30, 1.0); // the CN Tower's flared base (#cbd5e1), in front of the dawn sky strip
  const views = [
    { name: 'front', dx: 0, yaw: 0, rear: false },
    { name: 'oblique', dx: -157, yaw: 0.785, rear: false },
    { name: 'rear', dx: -471, yaw: Math.PI, rear: true },
  ];
  for (const v of views) {
    if (v.dx) await orbitBy(page, v.dx);
    await settle(page, 6);
    const yaw = await page.evaluate(() => window.__MOUTHLIFE_QUEST__.orbitYaw);
    check(`${label} ${v.name}: orbit at ${v.yaw.toFixed(2)} rad`, Math.abs(yaw - v.yaw) < 0.02, `yaw ${yaw.toFixed(3)}`);
    // The world panel turns to face the camera: let it settle first.
    await until(async () => !(await page.evaluate(() => window.__MOUTHLIFE_QUEST__.panel?.turning)), 3000);
    await settle(page, 2);
    let at = await project(page, base);
    if (v.rear) {
      // From behind, the panel (now facing this way) stands in front of part of the sky strip: judge the
      // strip's back at the first point along it that the panel does not cover (the strip runs on past
      // the board's ends, beyond the panel).
      const corners = (await page.evaluate(() => window.__MOUTHLIFE_QUEST__.panel)).corners;
      const px = await Promise.all(corners.map((c) => project(page, c)));
      const covered = (q) => q.x >= Math.min(...px.map((p) => p.x)) - 4 && q.x <= Math.max(...px.map((p) => p.x)) + 4 && q.y >= Math.min(...px.map((p) => p.y)) - 4 && q.y <= Math.max(...px.map((p) => p.y)) + 4;
      for (const x of [30, -4, 68, -8, 72]) {
        const q = await project(page, skylineWorld(x, 1.0));
        if (!covered(q)) {
          at = q;
          break;
        }
      }
    }
    const a = await shoot(page, `toronto-${v.name}`);
    await settle(page, 1);
    const b = await page.locator('#quest-canvas').screenshot({ type: 'png' });
    const [landmark, sky] = await measure(page, a, [box(at, 1), { x0: 400, y0: 30, x1: 560, y1: 70 }]);
    const [again] = await measure(page, b, [box(at, 1)]);
    const [r, g, bl] = landmark.mean;
    // Front and oblique: the tower's grey (blue at least as strong as red). Rear: the sky strip's warm foot.
    const looksRight = v.rear ? r > bl + 40 : bl >= r - 10 && r + g + bl > 300;
    check(
      `${label} ${v.name}: skyline landmark drawn (${v.rear ? 'back of the warm sky strip' : 'CN Tower base'})`,
      looksRight && colourDistance(landmark.mean, sky.mean) >= 60,
      `px (${Math.round(at.x)}, ${Math.round(at.y)}) rgb(${landmark.mean}); sky rgb(${sky.mean})`,
    );
    check(`${label} ${v.name}: landmark the same in two consecutive frames`, colourDistance(landmark.mean, again.mean) <= 3, `rgb(${landmark.mean}) then rgb(${again.mean})`);
    check(`${label} ${v.name}: city still at identity`, await page.evaluate(() => window.__MOUTHLIFE_QUEST__.cityIdentity));
  }
  // Back to the front for whatever comes next.
  await orbitBy(page, 628);
  await settle(page, 2);
}

/** Room metres to cartridge units through the hook's rig fit (rig.ts roomToCartridge). */
const roomToCartridge = (fit, p) => ({
  x: fit.anchor.x + p.x * fit.scale,
  y: fit.anchor.y + (p.y - fit.tableHeight) * fit.scale,
  z: fit.anchor.z + p.z * fit.scale,
});

/** The seated pose the VR round uses: eye 1.2 m up, looking down at the table's middle. */
const SEATED = { height: 1.2, pitch: -0.5 };

/** Inside a VR session with Toronto: stereo eyes carry the rig, both frame the board, nothing culled. */
async function vrCityChecks(page, label, previewCalls) {
  const s = await page.evaluate(() => {
    const q = window.__MOUTHLIFE_QUEST__;
    return { fit: q.fit, world: q.cityWorld, stand: q.stand, scale: q.rigScale, calls: q.xrCalls, ipd: window.__MOUTHLIFE_IWER__.ipd, cityId: q.cityId };
  });
  check(`${label}: Toronto mounted in the session`, s.cityId === 'world_1', String(s.cityId));
  const W = s.world.width;
  const D = s.world.depth;
  const pts = [
    { x: W / 2, y: 0.25, z: D / 2 },
    { x: 0, y: 0.25, z: D / 2 },
    { x: W, y: 0.25, z: D / 2 },
    { x: W / 2, y: 0.25, z: 0 },
    { x: W / 2, y: 0.25, z: D },
  ];
  const eyes = await page.evaluate((pts) => window.__MOUTHLIFE_QUEST__.xrEyes(pts), pts);
  check(`${label}: two eyes`, eyes.length === 2, `eyes=${eyes.length}`);
  if (eyes.length !== 2) return;
  const [L, R] = eyes;
  const sep = Math.hypot(L.eye.x - R.eye.x, L.eye.y - R.eye.y, L.eye.z - R.eye.z) / s.scale;
  check(`${label}: eye separation is the headset IPD at the rig's scale`, Math.abs(sep - s.ipd) < 0.001, `${sep.toFixed(4)} m vs IPD ${s.ipd} m (rig scale ${s.scale})`);
  const mid = { x: (L.eye.x + R.eye.x) / 2, y: (L.eye.y + R.eye.y) / 2, z: (L.eye.z + R.eye.z) / 2 };
  const want = roomToCartridge(s.fit, { x: s.stand.x, y: s.stand.y + SEATED.height, z: s.stand.z });
  const off = Math.hypot(mid.x - want.x, mid.y - want.y, mid.z - want.z) / s.scale;
  check(`${label}: head where the rig puts the seated player`, off < 0.01, `${(off * 100).toFixed(2)} cm off`);
  const inView = (n) => Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1 && n.z > -1 && n.z < 1;
  check(
    `${label}: board centre and edges inside both eyes' views`,
    L.ndc.every(inView) && R.ndc.every(inView),
    `L ${L.ndc.map((n) => `${n.x.toFixed(2)},${n.y.toFixed(2)}`).join(' ')} | R ${R.ndc.map((n) => `${n.x.toFixed(2)},${n.y.toFixed(2)}`).join(' ')}`,
  );
  // The left eye sees the centre further right than the right eye does.
  check(`${label}: disparity between the eyes`, L.ndc[0].x - R.ndc[0].x > 0.01, `${(L.ndc[0].x - R.ndc[0].x).toFixed(3)} NDC`);
  // Apparent size: the board's width spans this much of each eye's view (wide but within it).
  const span = L.ndc[2].x - L.ndc[1].x;
  check(`${label}: board fills a good part of the view`, span > 0.4 && span < 2, `west-east span ${span.toFixed(2)} NDC`);
  check(`${label}: every object drawn in both eyes (none culled)`, s.calls === 2 * previewCalls, `${s.calls} XR calls vs ${previewCalls} preview calls`);
  // IWER shows the session on the page: the board must be where the left eye projects its centre.
  const png = await shoot(page, 'toronto-vr');
  const at = { x: ((L.ndc[0].x + 1) / 2) * VIEWPORT.width, y: ((1 - L.ndc[0].y) / 2) * VIEWPORT.height };
  const [centre, sky] = await measure(page, png, [box(at, 4), { x0: 400, y0: 10, x1: 560, y1: 40 }]);
  check(`${label}: IWER's view shows the board at its centre's projection`, colourDistance(centre.mean, sky.mean) >= 60, `rgb(${centre.mean}) vs sky rgb(${sky.mean})`);
}

// ---- Q2: driving HYDRA-1 (the hook in dev and the test build; a screenshot check in the published build) ----

/** The scripted driver shared with tests/questDrive.test.ts, as page script (its exports dropped). */
const AUTOPILOT_SRC = readFileSync(join(ROOT, 'scripts/quest/autopilot.mjs'), 'utf8').replace(/^export /gm, '');

/**
 * In-page: the autopilot and a driver that sets the emulated controllers every animation frame from
 * the hook's probe position, as a player's thumb would: the left stick toward a point or along a
 * zone sweep, the right trigger held when scrubbing. Only the controllers move; the game reads them.
 */
function driverSource() {
  return `(() => {
    ${AUTOPILOT_SRC}
    const q = () => window.__MOUTHLIFE_QUEST__;
    const dev = () => window.__MOUTHLIFE_IWER__;
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    let job = null;
    const set = (x, y, scrub, full = false) => {
      dev().controllers.left.updateAxes('thumbstick', clamp(x), clamp(y));
      dev().controllers.right.updateButtonValue('trigger', scrub ? 1 : 0);
      dev().controllers.left.updateButtonValue('squeeze', full ? 1 : 0);
    };
    // In the cab (Q3a) the stick steers along the cab's heading, sideways at 60%: the driver steers by
    // the cab's forward and pushes sideways 1/0.6 as far, so HYDRA-1 still heads for the point.
    const forCab = (stick) => {
      if (q().view !== 'cab') return stick;
      const x = stick.x / 0.6;
      const len = Math.hypot(x, stick.y);
      const k = len > 1 ? 1 / len : 1;
      return { x: x * k, y: stick.y * k };
    };
    const tick = () => {
      if (job) {
        const s = q().sim;
        const forward = q().view === 'cab' ? q().cab?.forward ?? { x: 1, z: 0 } : q().input.latchedForward ?? { x: 0, z: -1 };
        let stick = { x: 0, y: 0 };
        if (s && s.running && !s.held.sim && !s.zipping) {
          if (job.kind === 'goto') {
            const d = Math.hypot(job.target.x - s.probe.x, job.target.z - s.probe.z);
            if (d < job.reach) job.arrived = true;
            else {
              // Ease off near the point (past the 0.18 dead zone), so HYDRA-1 stops on it.
              const k = 0.2 + 0.8 * Math.min(1, d / 1.4);
              const full = stickToward(s.probe, job.target, forward);
              stick = { x: full.x * k, y: full.y * k };
            }
          } else {
            stick = job.sweeper.stick(s.probe, forward);
          }
          stick = forCab(stick);
        }
        set(stick.x, stick.y, job.scrub, job.full);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.__questDriver = {
      goto(target, { scrub = false, reach = 0.3, full = false } = {}) {
        job = { kind: 'goto', target, scrub, reach, full, arrived: false };
      },
      sweep(cartridge, zone, { scrub = true, full = false } = {}) {
        const grid = () => q().densityGrid();
        job = { kind: 'sweep', scrub, full, sweeper: new ZoneSweeper(cartridge, zone, grid, { spacing: 1.2, margin: 0.6 }) };
      },
      stop() {
        job = null;
        set(0, 0, false);
      },
      get arrived() {
        return job?.arrived ?? false;
      },
    };
  })()`;
}

/** The cartridge fields the autopilot reads (zone bounds, playable boxes, helper sites). */
const autopilotCartridge = (page) =>
  page.evaluate(() => window.__MOUTHLIFE_QUEST__.autopilotCartridge());

const q2 = (page, fn, arg) => page.evaluate(fn, arg);
const sim = (page) => q2(page, () => window.__MOUTHLIFE_QUEST__.sim);
const events = (page) => q2(page, () => window.__MOUTHLIFE_QUEST__.events);

/** Waits until `n` more XR frames have been drawn. */
async function xrFrames(page, n = 3) {
  const start = await q2(page, () => window.__MOUTHLIFE_QUEST__.xrFrames);
  await page.waitForFunction((m) => window.__MOUTHLIFE_QUEST__.xrFrames >= m, start + n, { timeout: 20000, polling: 'raf' });
}

/** Presses and lets go of one emulated controller button, held for a few XR frames. */
async function press(page, hand, id) {
  await q2(page, ({ hand, id }) => window.__MOUTHLIFE_IWER__.controllers[hand].updateButtonValue(id, 1), { hand, id });
  await xrFrames(page, 3);
  await q2(page, ({ hand, id }) => window.__MOUTHLIFE_IWER__.controllers[hand].updateButtonValue(id, 0), { hand, id });
  await xrFrames(page, 3);
}

/** Polls `cond(page)` (node side) every 100 ms until true or `ms` pass. */
async function until(cond, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await cond()) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

/** Cartridge points to pixels in the left eye's view (what IWER shows on the page). */
async function eyePx(page, pts) {
  const eyes = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrEyes(pts), pts);
  return eyes[0].ndc.map((n) => ({ x: ((n.x + 1) / 2) * VIEWPORT.width, y: ((1 - n.y) / 2) * VIEWPORT.height, inView: Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1 && n.z > -1 && n.z < 1 }));
}

/** The pixel box of a set of cartridge points in the left eye, shrunk by `inset` pixels. */
async function eyeBox(page, pts, inset = 0) {
  const px = await eyePx(page, pts);
  const xs = px.map((p) => p.x);
  const ys = px.map((p) => p.y);
  return { x0: Math.min(...xs) + inset, y0: Math.min(...ys) + inset, x1: Math.max(...xs) - inset, y1: Math.max(...ys) - inset, inView: px.every((p) => p.inView) };
}

/** A box on the world panel (fractions u, v) as cartridge points: its four corners. */
function panelPoints(corners, b) {
  const [tl, tr, br, bl] = corners;
  const at = (u, v) => {
    const top = { x: tl.x + (tr.x - tl.x) * u, y: tl.y + (tr.y - tl.y) * u, z: tl.z + (tr.z - tl.z) * u };
    const bot = { x: bl.x + (br.x - bl.x) * u, y: bl.y + (br.y - bl.y) * u, z: bl.z + (br.z - bl.z) * u };
    return { x: top.x + (bot.x - top.x) * v, y: top.y + (bot.y - top.y) * v, z: top.z + (bot.z - top.z) * v };
  };
  return [at(b.u0, b.v0), at(b.u1, b.v0), at(b.u1, b.v1), at(b.u0, b.v1)];
}

/** The skyline lights' pixel boxes in the left eye, by zone (a light belongs to the zone its centre's x is in). */
async function skylineBoxes(page, zones) {
  const lights = await q2(page, () => window.__MOUTHLIFE_QUEST__.skylineLights());
  const out = zones.map(() => []);
  for (const l of lights) {
    const cx = (l.min.x + l.max.x) / 2;
    const zi = zones.findIndex((z) => cx >= z.minX && cx < z.maxX);
    if (zi < 0) continue;
    const corners = [];
    for (const x of [l.min.x, l.max.x]) for (const y of [l.min.y, l.max.y]) for (const z of [l.min.z, l.max.z]) corners.push({ x, y, z });
    const b = await eyeBox(page, corners);
    if (b.inView && b.x1 - b.x0 >= 1 && b.y1 - b.y0 >= 1) out[zi].push({ ...b, level: l.level });
  }
  return out;
}

/** Mean colour change of each box between two screenshots (sum of channel differences). */
async function boxChange(page, pngA, pngB, rects) {
  const a = await measure(page, pngA, rects);
  const b = await measure(page, pngB, rects);
  return rects.map((_r, i) => colourDistance(a[i].mean, b[i].mean));
}

/** The largest single-pixel colour change inside each box between two screenshots. */
async function maxChange(page, pngA, pngB, rects) {
  return page.evaluate(
    async ({ a, b, rects }) => {
      const load = async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return { d: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
      };
      const A = await load(a);
      const B = await load(b);
      return rects.map((r) => {
        let best = 0;
        for (let y = Math.max(0, Math.floor(r.y0)); y < Math.min(A.h, Math.ceil(r.y1)); y++) {
          for (let x = Math.max(0, Math.floor(r.x0)); x < Math.min(A.w, Math.ceil(r.x1)); x++) {
            const i = (y * A.w + x) * 4;
            best = Math.max(best, Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]));
          }
        }
        return best;
      });
    },
    { a: Buffer.from(pngA).toString('base64'), b: Buffer.from(pngB).toString('base64'), rects },
  );
}

/** The median single-pixel colour change inside each box between two screenshots. */
async function medianChange(page, pngA, pngB, rects) {
  return page.evaluate(
    async ({ a, b, rects }) => {
      const load = async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return { d: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
      };
      const A = await load(a);
      const B = await load(b);
      return rects.map((r) => {
        const all = [];
        for (let y = Math.max(0, Math.floor(r.y0)); y < Math.min(A.h, Math.ceil(r.y1)); y++) {
          for (let x = Math.max(0, Math.floor(r.x0)); x < Math.min(A.w, Math.ceil(r.x1)); x++) {
            const i = (y * A.w + x) * 4;
            all.push(Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]));
          }
        }
        all.sort((p, q) => p - q);
        return all.length ? all[Math.floor(all.length / 2)] : 0;
      });
    },
    { a: Buffer.from(pngA).toString('base64'), b: Buffer.from(pngB).toString('base64'), rects },
  );
}

/** A board point (x, z) on its surface, lifted `lift` units. */
const surface = async (page, x, z, lift = 0) => ({ x, y: (await q2(page, ({ x, z }) => window.__MOUTHLIFE_QUEST__.terrainY(x, z), { x, z })) + lift, z });

/** The floss filament's centre line, as FLOSS_VERT bends it (EntityBatchRenderer.ts), at t in (0, 1). */
function flossPoint(f, t) {
  const ab = { x: f.b.x - f.a.x, y: f.b.y - f.a.y, z: f.b.z - f.a.z };
  const len = Math.hypot(ab.x, ab.y, ab.z);
  const dir = { x: ab.x / len, y: ab.y / len, z: ab.z / len };
  // side = normalize(cross(dir, up))
  const sx = -dir.z;
  const sz = dir.x;
  const sl = Math.hypot(sx, sz) || 1;
  const c = Math.sin(Math.PI * t);
  return { x: f.a.x + ab.x * t + (sx / sl) * c * f.bend, y: f.a.y + ab.y * t + c * 0.22, z: f.a.z + ab.z * t + (sz / sl) * c * f.bend };
}

/**
 * In a VR session on a fresh Toronto run (sim held, nothing played yet): the right controller's real
 * target ray aims where it points; B at an empty meter does nothing; the left trigger discloses
 * (event, rendered origin, the dye on screen); one patch is scrubbed clean (sim and screen, HYDRA-1
 * driven clear first); then a fresh run is swept with the stick and the trigger until the first zone
 * seals, and the zone bar, the goal line and that zone's skyline lights change on screen (the next
 * zone's lights as the control); X discloses; a Floss Zip through the north alley draws its beam
 * between the sim's endpoints and lands HYDRA-1 at the far mouth; B at a full meter fires the Surge
 * (event, rendered origin, the ring on screen).
 */
async function vrPlayRound(page, label) {
  await page.evaluate(driverSource());
  const cart = await autopilotCartridge(page);
  const zones = cart.districts.map((d) => d.bounds);
  const h0 = await sim(page);
  check(`${label}: fresh Toronto run, held, untouched`, h0.held.sim && h0.simSec === 0 && h0.sealed.every((s) => !s), `simSec ${h0.simSec} sealed ${h0.sealed}`);

  // Aim: the right controller's own target ray (IWER's targetRaySpace), at an off-centre point.
  const s0 = await q2(page, () => ({ fit: window.__MOUTHLIFE_QUEST__.fit, stand: window.__MOUTHLIFE_QUEST__.stand }));
  const aimAt = { x: 14.5, z: 22.5 };
  const room = cartridgeToRoomPt(s0.fit, { x: aimAt.x, y: h0.probe.y, z: aimAt.z });
  const ref = { x: room.x - s0.stand.x, y: room.y - s0.stand.y, z: room.z - s0.stand.z };
  await q2(page, ({ ref }) => {
    const c = window.__MOUTHLIFE_IWER__.controllers.right;
    const o = { x: 0.25, y: 0.95, z: -0.2 };
    c.position.set(o.x, o.y, o.z);
    const d = [ref.x - o.x, ref.y - o.y, ref.z - o.z];
    const len = Math.hypot(...d);
    const t = d.map((v) => v / len);
    // The rotation taking the ray's −z onto t: axis (−z) × t, w = 1 + (−z)·t.
    const cross = [t[1], -t[0], 0];
    const w = 1 - t[2];
    const n = Math.hypot(cross[0], cross[1], cross[2], w);
    c.quaternion.set(cross[0] / n, cross[1] / n, cross[2] / n, w / n);
  }, { ref });
  await xrFrames(page, 4);
  const aim = (await q2(page, () => window.__MOUTHLIFE_QUEST__.input)).aim;
  check(`${label}: right controller's target ray aims at its board point (${aimAt.x}, ${aimAt.z})`, !!aim && Math.hypot(aim.x - aimAt.x, aim.z - aimAt.z) < 0.01, aim ? `aim (${aim.x.toFixed(3)}, ${aim.z.toFixed(3)})` : 'no aim');
  // Back to the default pose (pointing level, past the board): no aim, so floss uses the sim's smart aim.
  await q2(page, () => {
    const c = window.__MOUTHLIFE_IWER__.controllers.right;
    c.position.set(0.25, 1.5, -0.4);
    c.quaternion.set(0, 0, 0, 1);
  });
  await xrFrames(page, 4);
  check(`${label}: a ray that misses the board gives no aim`, (await q2(page, () => window.__MOUTHLIFE_QUEST__.input)).aim === null);

  // The stick's forward from the real head pose (not the driver's reading of it), and the panel from
  // the east side; then the session losing focus pauses the run; then a fresh run again.
  await bearingAndPanelChecks(page, label);
  await pauseCheck(page, label);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 6);

  // B at an empty meter: the press reaches the sim, which does nothing with it.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  const takenBefore = (await q2(page, () => window.__MOUTHLIFE_QUEST__.input)).taken;
  await press(page, 'right', 'b-button');
  await page.waitForTimeout(500);
  const afterB = await q2(page, () => ({ taken: window.__MOUTHLIFE_QUEST__.input.taken, events: window.__MOUTHLIFE_QUEST__.events, meter: window.__MOUTHLIFE_QUEST__.sim.surgeMeter }));
  check(
    `${label}: B at an empty meter is taken by the sim and fires nothing`,
    afterB.taken.surge === takenBefore.surge + 1 && !afterB.events.some((e) => e.type === 'rinse:surged'),
    `surge presses ${takenBefore.surge} -> ${afterB.taken.surge}, meter ${afterB.meter.toFixed(1)}, rinse events ${afterB.events.filter((e) => e.type === 'rinse:surged').length}`,
  );

  // Disclose with the left trigger: the event, the shader's origin, and the dye on screen.
  await discloseCheck(page, `${label}: Disclose (left trigger)`, 'left', 'trigger', 'disclose-trigger');

  // Scrub one patch.
  await scrubPatchCheck(page, label);

  // A fresh run, swept until the first zone seals.
  await q2(page, () => {
    window.__questDriver.stop();
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 6);
  const fresh = await sim(page);
  const panel0 = await q2(page, () => window.__MOUTHLIFE_QUEST__.panel);
  check(`${label}: goal line before the seal`, panel0.goalEnglish === 'Restore 10 colonies — scrub glowing rings!' && panel0.visible, panel0.goalEnglish);
  const segBoxes = await Promise.all(panel0.boxes.segments.map((b) => eyeBox(page, panelPoints(panel0.corners, b), 2)));
  const goalBox = await eyeBox(page, panelPoints(panel0.corners, panel0.boxes.goal), 2);
  const lights0 = await skylineBoxes(page, zones);
  check(`${label}: the panel and zones 1 and 2's skyline lights are in view`, segBoxes.every((b) => b.inView) && goalBox.inView && lights0[0].length > 0 && lights0[1].length > 0, `lights ${lights0.map((l) => l.length).join('/')}`);
  const beforeSeal = await shoot(page, 'drive-before-seal');
  await q2(page, ({ cart }) => {
    window.__MOUTHLIFE_QUEST__.holdOn('district:sealed');
    window.__questDriver.sweep(cart, 0, { scrub: true });
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  }, { cart });
  const driveStart = Date.now();
  const sealed = await until(async () => (await sim(page)).held.sim, 240000);
  await q2(page, () => window.__questDriver.stop());
  const h1 = await sim(page);
  const sealEvents = (await events(page)).filter((e) => e.type === 'district:sealed');
  check(
    `${label}: the sweep seals zone 1 (district:sealed)`,
    sealed && sealEvents.length === 1 && sealEvents[0].payload.districtIdx === 0 && h1.sealed[0] && !h1.sealed[1],
    `${h1.simSec.toFixed(1)} s of sim time, ${((Date.now() - driveStart) / 1000).toFixed(0)} s of browser time, from simSec ${fresh.simSec}; sealed ${h1.sealed}`,
  );
  // The panel redraws and the skyline dials ease while the sim stays held.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdVisuals(false));
  await page.waitForTimeout(2500);
  const panel1 = await q2(page, () => window.__MOUTHLIFE_QUEST__.panel);
  const afterSeal = await shoot(page, 'drive-after-seal');
  check(`${label}: goal line after the seal`, panel1.goalEnglish === 'Restore 7 colonies — scrub glowing rings!', panel1.goalEnglish);
  check(`${label}: zone bar segment 1 sealed, the others not`, panel1.segments[0].sealed && !panel1.segments[1].sealed && !panel1.segments[2].sealed);
  const [seg1, seg2, seg3] = await boxChange(page, beforeSeal, afterSeal, segBoxes);
  check(`${label}: on screen, zone bar segment 1 changes and segment 3 does not`, seg1 >= 60 && seg3 <= 12, `segment changes ${seg1}, ${seg2}, ${seg3}`);
  // Segment 1 after the seal is the seal's gold (#facc15), not the filling teal (#2dd4bf).
  const [segShare] = await colourShares(page, afterSeal, [segBoxes[0]], [GOLD, TEAL]);
  check(`${label}: on screen, zone bar segment 1 is the seal's gold, not teal`, segShare[0] >= 0.5 && segShare[1] <= 0.05, `gold ${(segShare[0] * 100).toFixed(0)}%, teal ${(segShare[1] * 100).toFixed(0)}% of its pixels`);
  // The goal line redrawn on the texture: a few hundred of its pixels change, and the text has contrast.
  const goalPixels = (await changedPixels(page, beforeSeal, afterSeal, 60)).filter((q) => q.x >= goalBox.x0 && q.x <= goalBox.x1 && q.y >= goalBox.y0 && q.y <= goalBox.y1).length;
  const goalSpread = await measure(page, afterSeal, [goalBox]);
  check(`${label}: on screen, the goal line changes ("10" to "7")`, goalPixels >= 200 && goalSpread[0].spread >= 40, `${goalPixels} goal box pixels change, text contrast ${goalSpread[0].spread}`);
  const lightsAfter = await q2(page, () => window.__MOUTHLIFE_QUEST__.skylineLights());
  const zoneLevel = (zi) => {
    const own = lightsAfter.filter((l) => {
      const cx = (l.min.x + l.max.x) / 2;
      return cx >= zones[zi].minX && cx < zones[zi].maxX;
    });
    return own.reduce((a, l) => a + l.level, 0) / Math.max(1, own.length);
  };
  check(`${label}: zone 1's skyline lights at full, zone 2's still low`, zoneLevel(0) > 0.9 && zoneLevel(1) < 0.5, `levels ${zoneLevel(0).toFixed(2)} / ${zoneLevel(1).toFixed(2)}`);
  const light1 = await boxChange(page, beforeSeal, afterSeal, lights0[0]);
  const light2 = await boxChange(page, beforeSeal, afterSeal, lights0[1]);
  const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  check(`${label}: on screen, zone 1's skyline lights brighten; zone 2's do not`, mean(light1) >= 40 && mean(light2) <= 12, `mean change ${mean(light1).toFixed(0)} (${light1.length} lights) vs ${mean(light2).toFixed(0)} (${light2.length})`);

  // X: the other Disclose binding, from inside zone 2 (the sealed zone has no plaque left to dye).
  await q2(page, () => {
    window.__questDriver.goto({ x: 26.5, z: 16 }, { scrub: false, reach: 0.4 });
    window.__MOUTHLIFE_QUEST__.holdVisuals(false);
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  });
  await until(() => q2(page, () => window.__questDriver.arrived), 20000);
  await q2(page, () => window.__questDriver.stop());
  await discloseCheck(page, `${label}: Disclose (X)`, 'left', 'x-button', 'disclose-x');

  // Floss Zip through the north alley.
  await flossZipCheck(page, label);

  // B at a full meter: Surge.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  if ((await sim(page)).surgeMeter < 100) {
    await q2(page, ({ cart }) => window.__questDriver.sweep(cart, 1, { scrub: true }), { cart });
    await until(async () => (await sim(page)).surgeMeter >= 100, 60000);
    await q2(page, () => window.__questDriver.stop());
  }
  const meter = (await sim(page)).surgeMeter;
  check(`${label}: the Surge meter is full`, meter >= 100, `meter ${meter.toFixed(1)}`);
  await waveCheck(page, `${label}: Surge (B at a full meter)`, 'b-button', 'rinse:surged', 'rinse', 'surge-b');

  const save = await q2(page, () => window.__MOUTHLIFE_QUEST__.save);
  check(`${label}: the save writes only mouthlife_quest_ keys`, save.keys.length > 0 && save.keys.every((k) => k.startsWith('mouthlife_quest_')), save.keys.join(' '));
}

/** Room metres from cartridge units through a fit (rig.ts cartridgeToRoom). */
const cartridgeToRoomPt = (fit, p) => ({
  x: (p.x - fit.anchor.x) * fit.metresPerUnit,
  y: fit.tableHeight + (p.y - fit.anchor.y) * fit.metresPerUnit,
  z: (p.z - fit.anchor.z) * fit.metresPerUnit,
});

/** A Disclose press: the event at HYDRA-1, the shader's wave from the same origin, and dye on screen. */
async function discloseCheck(page, label, hand, button, shot) {
  await waveCheck(page, label, button, 'disclose:pulsed', 'disclose', shot, hand);
}

/**
 * Presses `button` with the sim running and holds everything straight after the step that emits
 * `type`; then lets the sim run on a little so the wave spreads, holds again, and checks the event's
 * origin, the shader's origin and radius, and the colour change on screen inside the wave against a
 * patch far outside it.
 */
async function waveCheck(page, label, button, type, effect, shot, hand = 'right') {
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
  await xrFrames(page, 3);
  const before = await shoot(page, `${shot}-before`);
  await q2(page, (type) => {
    window.__MOUTHLIFE_QUEST__.holdOn(type);
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  }, type);
  await press(page, hand, button);
  const fired = await until(async () => (await sim(page)).held.sim, 5000);
  const ev = (await events(page)).filter((e) => e.type === type).at(-1);
  if (!fired || !ev) {
    check(`${label}: ${type} fires`, false);
    return;
  }
  const at = ev.payload.origin;
  const probe = (await sim(page)).probe;
  check(`${label}: ${type} fires at HYDRA-1`, Math.hypot(at.x - probe.x, at.z - probe.z) < 0.5, `origin (${at.x.toFixed(2)}, ${at.z.toFixed(2)}), probe (${probe.x.toFixed(2)}, ${probe.z.toFixed(2)})`);
  // Let it spread (Disclose grows slowly, the rinse ring fast), then hold the sim and the render clock.
  const spreadSec = effect === 'disclose' ? 1.2 : 0.45;
  const t0 = (await sim(page)).simSec;
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdVisuals(false);
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  });
  await until(async () => (await sim(page)).simSec >= t0 + spreadSec, 8000);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.holdVisuals(true);
  });
  await xrFrames(page, 3);
  const fx = (await q2(page, () => window.__MOUTHLIFE_QUEST__.effects))[effect];
  check(
    `${label}: the shader draws the wave from the event's origin`,
    Math.hypot(fx.x - at.x, fx.z - at.z) < 1e-3 && fx.strength > 0 && fx.radius > 1,
    `uniform origin (${fx.x.toFixed(2)}, ${fx.z.toFixed(2)}), radius ${fx.radius.toFixed(2)}, strength ${fx.strength.toFixed(2)}`,
  );
  const after = await shoot(page, `${shot}-after`);
  // Disclose dyes everything inside its radius; the rinse is a ring at its radius.
  const r = effect === 'disclose' ? fx.radius * 0.5 : Math.max(0, fx.radius - 0.8);
  const inside = [];
  for (const [dx, dz] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) inside.push(await surface(page, at.x + dx * r, at.z + dz * r));
  // Far outside: five points 18 units away (on the side with more board). Germs keep wandering while
  // the wave spreads, so each far patch is judged by the median change of its pixels (a germ crossing
  // part of a patch is play, not the wave) and the five patches by their median.
  const side = at.x > 32 ? -1 : 1;
  const far = [];
  for (const dz of [-6, -3, 0, 3, 6]) far.push(await surface(page, at.x + side * 18, Math.min(26, Math.max(6, at.z + dz))));
  const boxes = await eyePx(page, [...inside, ...far]);
  const changes = (await boxChange(page, before, after, boxes.slice(0, 4).map((p) => box(p, 2)))).concat(await medianChange(page, before, after, boxes.slice(4).map((p) => box(p, 2))));
  const inMean = changes.slice(0, 4).reduce((a, b) => a + b, 0) / 4;
  const farChanges = changes.slice(4);
  check(`${label}: on screen, the board changes inside the wave and not far outside it`, inMean >= 30 && median(farChanges) <= 15, `inside ${changes.slice(0, 4).join(', ')} (mean ${inMean.toFixed(0)}); far ${farChanges.join(', ')}`);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdVisuals(false));
}

/** Puts the emulated head 0.3 m south of and 0.26 m above board point (x, z), looking down at it. */
async function leanOver(page, x, z) {
  const s = await q2(page, () => ({ fit: window.__MOUTHLIFE_QUEST__.fit, stand: window.__MOUTHLIFE_QUEST__.stand }));
  const y = (await surface(page, x, z)).y;
  const room = cartridgeToRoomPt(s.fit, { x, y, z });
  const at = { x: room.x - s.stand.x, y: room.y - s.stand.y + 0.26, z: room.z - s.stand.z + 0.3 };
  const pitch = -Math.atan2(0.26, 0.3);
  await q2(page, ({ at, pitch }) => {
    const d = window.__MOUTHLIFE_IWER__;
    d.position.set(at.x, at.y, at.z);
    d.quaternion.set(Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2));
  }, { at, pitch });
  await xrFrames(page, 6);
  await panelSettled(page);
}

/** Waits (up to 3 s) until the world panel has finished turning toward the head. */
async function panelSettled(page) {
  await xrFrames(page, 2);
  await until(async () => !(await q2(page, () => window.__MOUTHLIFE_QUEST__.panel?.turning)), 3000);
}

/** Back to the seated pose the VR round started in. */
async function sitBack(page) {
  await q2(page, ({ height, pitch }) => {
    const d = window.__MOUTHLIFE_IWER__;
    d.position.set(0, height, 0);
    d.quaternion.set(Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2));
  }, SEATED);
  await xrFrames(page, 4);
  await panelSettled(page);
}

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

const GOLD = [250, 204, 21];
const TEAL = [45, 212, 191];

/** For each box, the share of its pixels within 90 (summed channels) of each target colour. */
async function colourShares(page, png, rects, targets) {
  return page.evaluate(
    async ({ b64, rects, targets }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      return rects.map((r) => {
        const hits = targets.map(() => 0);
        let n = 0;
        for (let y = Math.max(0, Math.floor(r.y0)); y < Math.min(c.height, Math.ceil(r.y1)); y++) {
          for (let x = Math.max(0, Math.floor(r.x0)); x < Math.min(c.width, Math.ceil(r.x1)); x++) {
            const i = (y * c.width + x) * 4;
            n++;
            targets.forEach((t, k) => {
              if (Math.abs(d[i] - t[0]) + Math.abs(d[i + 1] - t[1]) + Math.abs(d[i + 2] - t[2]) <= 90) hits[k]++;
            });
          }
        }
        return hits.map((h) => h / Math.max(1, n));
      });
    },
    { b64: Buffer.from(png).toString('base64'), rects, targets },
  );
}

/** The emulated head at a room point (metres), turned to look at another room point. */
async function headAt(page, room, lookAt) {
  const stand = await q2(page, () => window.__MOUTHLIFE_QUEST__.stand);
  const at = { x: room.x - stand.x, y: room.y - stand.y, z: room.z - stand.z };
  const d = { x: lookAt.x - room.x, y: lookAt.y - room.y, z: lookAt.z - room.z };
  // Yaw about y (forward is -z at yaw 0), then pitch about the turned x axis: q = yaw * pitch.
  const yaw = Math.atan2(-d.x, -d.z);
  const pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  const [cy, sy, cp, sp] = [Math.cos(yaw / 2), Math.sin(yaw / 2), Math.cos(pitch / 2), Math.sin(pitch / 2)];
  const q = { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp };
  await q2(page, ({ at, q }) => {
    const dev = window.__MOUTHLIFE_IWER__;
    dev.position.set(at.x, at.y, at.z);
    dev.quaternion.set(q.x, q.y, q.z, q.w);
  }, { at, q });
  await xrFrames(page, 4);
}

/** The latched forward after one push of the left stick (then let go), and what it is once let go. */
async function stickPush(page) {
  const stick = (x, y) => q2(page, ({ x, y }) => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', x, y), { x, y });
  await stick(0, -1);
  await xrFrames(page, 3);
  const pushed = (await q2(page, () => window.__MOUTHLIFE_QUEST__.input)).latchedForward;
  await stick(0, 0);
  await xrFrames(page, 3);
  const released = (await q2(page, () => window.__MOUTHLIFE_QUEST__.input)).latchedForward;
  return { pushed, released };
}

/**
 * The stick's bearing through the real session: seated south of the table, a push latches north
 * (0, -1); standing at the east side, west (-1, 0). From the east, the world panel turns to face the
 * eye and its goal line reads (wide on screen, the right way round, with contrast). The sim is held,
 * so nothing moves.
 */
async function bearingAndPanelChecks(page, label) {
  const fmt = (f) => (f ? `(${f.x.toFixed(3)}, ${f.z.toFixed(3)})` : 'none');
  const near = (f, x, z) => !!f && Math.hypot(f.x - x, f.z - z) < 0.02;
  const seated = await stickPush(page);
  check(`${label}: seated at the south edge, a stick push latches forward north (0, -1)`, near(seated.pushed, 0, -1) && seated.released === null, `latched ${fmt(seated.pushed)}, after letting go ${fmt(seated.released)}`);

  const fit = await q2(page, () => window.__MOUTHLIFE_QUEST__.fit);
  const panel0 = await q2(page, () => window.__MOUTHLIFE_QUEST__.panel);
  const centre = (cs) => cs.reduce((a, c) => ({ x: a.x + c.x / 4, y: a.y + c.y / 4, z: a.z + c.z / 4 }), { x: 0, y: 0, z: 0 });
  const toRoom = (p) => cartridgeToRoomPt(fit, p);
  const panelRoom = toRoom(centre(panel0.corners));
  // The east side: just off the table's east edge, level with the board's middle, seated height.
  const east = { x: fit.table.width / 2 + 0.35, y: SEATED.height, z: 0 };
  await headAt(page, east, { x: 0, y: fit.tableHeight, z: 0 });
  const fromEast = await stickPush(page);
  check(`${label}: at the east side, a stick push latches forward west (-1, 0)`, near(fromEast.pushed, -1, 0) && fromEast.released === null, `latched ${fmt(fromEast.pushed)}`);

  // Look at the panel from there and let it turn.
  await headAt(page, east, panelRoom);
  await panelSettled(page);
  const panel = await q2(page, () => window.__MOUTHLIFE_QUEST__.panel);
  const [tl, tr, , bl] = panel.corners;
  const c = centre(panel.corners);
  const u = { x: tr.x - tl.x, z: tr.z - tl.z };
  const v = { x: bl.x - tl.x, y: bl.y - tl.y, z: bl.z - tl.z };
  // The front's normal is (bl - tl) x (tr - tl), on the floor plane.
  const n = { x: v.y * (tr.z - tl.z) - v.z * (tr.y - tl.y), z: v.x * (tr.y - tl.y) - v.y * (tr.x - tl.x) };
  const eye = (await q2(page, () => window.__MOUTHLIFE_QUEST__.xrEyes([])))[0].eye;
  const toEye = { x: eye.x - c.x, z: eye.z - c.z };
  const facing = (n.x * toEye.x + n.z * toEye.z) / (Math.hypot(n.x, n.z) * Math.hypot(toEye.x, toEye.z));
  const goalPts = panelPoints(panel.corners, panel.boxes.goal);
  const goalPx = await eyePx(page, goalPts);
  const goalBox = await eyeBox(page, goalPts, 2);
  const png = await shoot(page, 'panel-east');
  const [spread] = await measure(page, png, [goalBox]);
  check(
    `${label}: from the east side the panel turns to face the eye, and its goal line reads`,
    !panel.turning && facing > 0.995 && goalBox.inView && goalPx[1].x - goalPx[0].x >= 120 && spread.spread >= 40 && Math.hypot(u.x, u.z) > 0,
    `facing ${facing.toFixed(4)} (1 = straight on), goal line ${Math.round(goalPx[1].x - goalPx[0].x)} px wide left to right, text contrast ${spread.spread}`,
  );
  await sitBack(page);
  const back = await q2(page, () => window.__MOUTHLIFE_QUEST__.panel);
  const cs = centre(back.corners);
  const seatEye = (await q2(page, () => window.__MOUTHLIFE_QUEST__.xrEyes([])))[0].eye;
  const [btl, btr, , bbl] = back.corners;
  const bn = { x: (bbl.y - btl.y) * (btr.z - btl.z) - (bbl.z - btl.z) * (btr.y - btl.y), z: (bbl.x - btl.x) * (btr.y - btl.y) - (bbl.y - btl.y) * (btr.x - btl.x) };
  const bt = { x: seatEye.x - cs.x, z: seatEye.z - cs.z };
  const backFacing = (bn.x * bt.x + bn.z * bt.z) / (Math.hypot(bn.x, bn.z) * Math.hypot(bt.x, bt.z));
  check(`${label}: back in the seat, the panel turns back to face it`, backFacing > 0.995, `facing ${backFacing.toFixed(4)}`);
}

/**
 * The session losing focus (IWER's visibility to visible-blurred) while the stick and trigger are
 * held: the run pauses (no steps, the sim clock and HYDRA-1 stand still, the last command unchanged,
 * held input let go). Back to visible with both still held: no burst of steps or time jump, then the
 * sim runs on at the real rate.
 */
async function pauseCheck(page, label) {
  const dev = (fn, arg) => q2(page, fn, arg);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await dev(() => {
    window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, -1);
    window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 1);
  });
  await xrFrames(page, 12);
  const driving = await q2(page, () => ({ sim: window.__MOUTHLIFE_QUEST__.sim, input: window.__MOUTHLIFE_QUEST__.input }));
  await dev(() => window.__MOUTHLIFE_IWER__.updateVisibilityState('visible-blurred'));
  const paused = await until(async () => (await sim(page)).paused, 3000);
  const p0 = await q2(page, () => ({ sim: window.__MOUTHLIFE_QUEST__.sim, input: window.__MOUTHLIFE_QUEST__.input, xr: window.__MOUTHLIFE_QUEST__.xrFrames }));
  await page.waitForTimeout(1000);
  const p1 = await q2(page, () => ({ sim: window.__MOUTHLIFE_QUEST__.sim, input: window.__MOUTHLIFE_QUEST__.input, xr: window.__MOUTHLIFE_QUEST__.xrFrames }));
  check(
    `${label}: the session losing focus pauses the run: no steps, nothing moves, held input let go`,
    driving.input.scrubHeld && driving.input.latchedForward !== null && driving.sim.steps > 0 && paused &&
      p1.xr > p0.xr + 10 && p1.sim.steps === p0.sim.steps && p1.sim.simSec === p0.sim.simSec &&
      p1.sim.probe.x === p0.sim.probe.x && p1.sim.probe.z === p0.sim.probe.z &&
      JSON.stringify(p1.input.lastCommand) === JSON.stringify(p0.input.lastCommand) && !p1.input.scrubHeld && p1.input.latchedForward === null,
    `while driving: scrub ${driving.input.scrubHeld}, steps ${driving.sim.steps}; paused ${paused}; over ${p1.xr - p0.xr} XR frames steps ${p0.sim.steps} -> ${p1.sim.steps}, simSec ${p0.sim.simSec.toFixed(3)} -> ${p1.sim.simSec.toFixed(3)}; scrub ${p1.input.scrubHeld}, latched ${p1.input.latchedForward ? 'yes' : 'none'}`,
  );
  const xrAtPause = p1.xr;
  await dev(() => window.__MOUTHLIFE_IWER__.updateVisibilityState('visible'));
  const resumed = await until(async () => !(await sim(page)).paused, 3000);
  const r0 = await sim(page);
  const t0 = Date.now();
  await page.waitForTimeout(1000);
  const r1 = await sim(page);
  const wall = (Date.now() - t0) / 1000;
  // The frames since the pause: the first one back takes no step (the clock counts from zero) and none
  // takes more than a frame's worth (at 30-40 frames a second, one or two steps; three with jitter).
  const log = (await q2(page, () => window.__MOUTHLIFE_QUEST__.frameLog)).filter((f) => f.xrFrame >= xrAtPause);
  const firstBack = log.findIndex((f, i) => !f.paused && i > 0 && log[i - 1].paused);
  const back = firstBack >= 0 ? log.slice(firstBack) : [];
  const most = Math.max(0, ...back.map((f) => f.steps));
  check(
    `${label}: back in focus: no burst of steps or time jump, then the sim runs on at the real rate`,
    resumed && firstBack > 0 && back[0].steps === 0 && most <= 3 && log.slice(0, firstBack).every((f) => f.steps === 0) && r1.simSec > r0.simSec + 0.3 && r1.simSec - r0.simSec <= wall + 0.1,
    `first frame back ${back.length ? back[0].steps : '-'} steps, most in a frame since ${most} (${back.length} frames); ${(r1.simSec - r0.simSec).toFixed(2)} s of sim time in ${wall.toFixed(2)} s`,
  );
  await dev(() => {
    window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 0);
    window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 0);
  });
  await xrFrames(page, 3);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
}

/**
 * Drives to a plaque-covered patch with the brush off, scrubs it at rest, drives clear, compares.
 * The head leans in over the patch for the pictures (the seated view puts a patch on a few pixels).
 */
async function scrubPatchCheck(page, label) {
  // A patch in the first zone away from the start and the helper sites, and control patches around it.
  const target = { x: 13.5, z: 15.5 };
  const controls = [
    { x: 16.5, z: 19 },
    { x: 17, z: 12.5 },
    { x: 11, z: 19.5 },
  ];
  // Let the Disclose wave from the last check finish first: its dye would colour the before picture.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.effects)).disclose.strength === 0, 10000);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
  await leanOver(page, target.x, target.z);
  const dens = (p) => q2(page, (p) => window.__MOUTHLIFE_QUEST__.density(p.x, p.z), p);
  const d0 = await dens(target);
  const c0 = await Promise.all(controls.map(dens));
  const pts = [await surface(page, target.x, target.z)];
  for (const c of controls) pts.push(await surface(page, c.x, c.z));
  const px = await eyePx(page, pts);
  const before = await shoot(page, 'scrub-before');
  await q2(page, ({ target }) => {
    window.__questDriver.goto(target, { scrub: false, reach: 0.3 });
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  }, { target });
  await until(() => q2(page, () => window.__questDriver.arrived), 20000);
  // Scrub at rest for a second and a half of sim time.
  await q2(page, ({ target }) => window.__questDriver.goto(target, { scrub: true, reach: 99 }), { target });
  const t0 = (await sim(page)).simSec;
  await until(async () => (await sim(page)).simSec >= t0 + 1.5, 10000);
  const d1 = await dens(target);
  // Drive clear (brush off) so HYDRA-1's hull and foam are nowhere near the patch, and let the foam go.
  const away = { x: 8.5, z: 15.5 };
  await q2(page, ({ away }) => window.__questDriver.goto(away, { scrub: false, reach: 0.4 }), { away });
  await until(() => q2(page, () => window.__questDriver.arrived), 20000);
  // The foam laid while scrubbing shows for 2.4 s of render time.
  await page.waitForTimeout(2800);
  await q2(page, () => {
    window.__questDriver.stop();
    window.__MOUTHLIFE_QUEST__.holdSim(true);
  });
  await xrFrames(page, 3);
  const h = await sim(page);
  const fx = await q2(page, () => window.__MOUTHLIFE_QUEST__.effects);
  const after = await shoot(page, 'scrub-after');
  const [patch, ...ctrl] = await boxChange(page, before, after, px.map((p) => box(p, 4)));
  const d2 = await dens(target);
  const c2 = await Promise.all(controls.map(dens));
  await sitBack(page);
  check(
    `${label}: scrubbing a patch cleans it in the sim`,
    d0 >= 0.4 && d1 <= 0.1,
    `density at (${target.x}, ${target.z}) ${d0.toFixed(2)} -> ${d1.toFixed(2)} (scrubbed), ${d2.toFixed(2)} later; controls ${c0.map((v) => v.toFixed(2))} -> ${c2.map((v) => v.toFixed(2))}`,
  );
  check(
    `${label}: the same patch changes on screen, HYDRA-1 clear of it, the control patches do not`,
    px.every((p) => p.inView) && patch >= 40 && median(ctrl) <= 15 && Math.hypot(h.probe.x - target.x, h.probe.z - target.z) > 4 && fx.foam === 0,
    `patch change ${patch}, controls ${ctrl.join(', ')}; HYDRA-1 ${Math.hypot(h.probe.x - target.x, h.probe.z - target.z).toFixed(1)} units away, foam ${fx.foam}`,
  );
}

/**
 * Floss with no aim point near the north alley's west mouth: a zip, its beam on screen, the far mouth.
 * The beam's pixels are found exactly by drawing the held frame with and without the filament.
 */
async function flossZipCheck(page, label) {
  // A known start, not wherever a drive stopped: HYDRA-1 placed at rest just west of the north alley's
  // west mouth, facing east (the spot the drive used to reach), with the sim held; the floss's smart
  // aim must pick that alley before A is pressed.
  const start = { x: 28.48, z: 10.54 };
  const farMouth = { x: 33.8, z: 10.5 };
  await q2(page, ({ start }) => {
    window.__questDriver.stop();
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.placeProbe(start.x, start.z, 0);
  }, { start });
  await xrFrames(page, 3);
  const placed = await sim(page);
  const mouth = await q2(page, () => window.__MOUTHLIFE_QUEST__.smartZipMouth());
  check(
    `${label}: HYDRA-1 placed by the north alley's west mouth, and the smart aim picks that alley`,
    Math.hypot(placed.probe.x - start.x, placed.probe.z - start.z) < 1e-6 && !placed.zipping && placed.flossCooldown <= 0 && !!mouth && Math.hypot(mouth.exit.x - farMouth.x, mouth.exit.z - farMouth.z) < 0.3,
    `probe (${placed.probe.x.toFixed(2)}, ${placed.probe.z.toFixed(2)}), floss cooldown ${placed.flossCooldown.toFixed(2)}, mouth ${mouth ? `(${mouth.entry.x.toFixed(2)}, ${mouth.entry.z.toFixed(2)}) to (${mouth.exit.x.toFixed(2)}, ${mouth.exit.z.toFixed(2)})` : 'none'}`,
  );
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdOn('floss:sliced'));
  // Lean in over the alley (the stick rests, so nothing is steered by it).
  await leanOver(page, 31.2, 10.5);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await press(page, 'right', 'a-button');
  await until(async () => (await sim(page)).held.sim, 5000);
  await xrFrames(page, 3);
  const ev = (await events(page)).filter((e) => e.type === 'floss:sliced').at(-1);
  if (!ev) {
    check(`${label}: A flosses`, false);
    await sitBack(page);
    return;
  }
  const p = ev.payload;
  check(`${label}: A flosses with no aim point and zips (floss:sliced.zipped)`, p.zipped === true, `from (${p.from.x.toFixed(2)}, ${p.from.z.toFixed(2)}) to (${p.to.x.toFixed(2)}, ${p.to.z.toFixed(2)}), zipped ${p.zipped}`);
  const f = (await q2(page, () => window.__MOUTHLIFE_QUEST__.effects)).floss;
  check(
    `${label}: the beam's ends are the sim's endpoints, at the terrain height + 0.55`,
    f.visible && Math.hypot(f.a.x - p.from.x, f.a.z - p.from.z) < 1e-3 && Math.hypot(f.b.x - p.to.x, f.b.z - p.to.z) < 1e-3 &&
      Math.abs(f.a.y - ((await surface(page, p.from.x, p.from.z)).y + 0.55)) < 1e-3,
    `a (${f.a.x.toFixed(2)}, ${f.a.y.toFixed(2)}, ${f.a.z.toFixed(2)}) b (${f.b.x.toFixed(2)}, ${f.b.y.toFixed(2)}, ${f.b.z.toFixed(2)}) bend ${f.bend.toFixed(2)}`,
  );
  // The same held frame with and without the filament: what differs is the beam and nothing else.
  const withBeam = await shoot(page, 'floss-beam');
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideFloss(true));
  await xrFrames(page, 3);
  const without = await shoot(page, 'floss-hidden');
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideFloss(false));
  const curve = Array.from({ length: 41 }, (_v, i) => flossPoint(f, i / 40));
  const curvePx = await eyePx(page, curve);
  const beamPx = await changedPixels(page, without, withBeam, 60);
  const distToCurve = (q) => {
    let best = Infinity;
    for (let i = 0; i < curvePx.length - 1; i++) {
      const a = curvePx[i];
      const b = curvePx[i + 1];
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((q.x - a.x) * vx + (q.y - a.y) * vy) / (vx * vx + vy * vy || 1)));
      best = Math.min(best, Math.hypot(q.x - a.x - vx * t, q.y - a.y - vy * t));
    }
    return best;
  };
  // The filament is 0.32 units wide: allow its half-width on screen plus a pixel or two.
  const unitPx = Math.hypot(curvePx[40].x - curvePx[0].x, curvePx[40].y - curvePx[0].y) / Math.hypot(f.b.x - f.a.x, f.b.z - f.a.z);
  const slack = 0.3 * unitPx + 2.5;
  const far = beamPx.filter((q) => distToCurve(q) > slack).length;
  // Samples every 0.05 along the curve (ends left out, where HYDRA-1 and the far mouth sit). The
  // filament threads through the biofilm bridge it cuts, so where the bridge stands between the eye and
  // the curve (a ray from the eye says so) the beam rightly cannot show; every sample the eye can see
  // must have a beam pixel within the slack, with samples in sight on both sides of the bridge. The
  // thin, anti-aliased filament is about a pixel wide, so the nearest beam pixel is judged, not the
  // exact projected pixel.
  const sampleIdx = Array.from({ length: 17 }, (_v, i) => i * 2 + 4);
  const hidden = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrOccluded(pts), sampleIdx.map((i) => curve[i]));
  const nearest = sampleIdx.map((i) => beamPx.reduce((m, b) => Math.min(m, Math.hypot(b.x - curvePx[i].x, b.y - curvePx[i].y)), Infinity));
  const seen = sampleIdx.map((_i, k) => k).filter((k) => !hidden[k]);
  const missing = seen.filter((k) => nearest[k] > slack);
  const fmtSample = (k) => `${(sampleIdx[k] / 40).toFixed(2)}${hidden[k] ? ' hidden' : ''} ${Number.isFinite(nearest[k]) ? nearest[k].toFixed(1) : '-'}`;
  check(
    `${label}: on screen, the beam lies along the curve between the endpoints, and nowhere else`,
    curvePx.every((q) => q.inView) && seen.length >= 8 && seen.some((k) => sampleIdx[k] < 20) && seen.some((k) => sampleIdx[k] > 20) && missing.length === 0 && beamPx.length > 30 && far <= beamPx.length * 0.02,
    `${seen.length} of ${sampleIdx.length} samples in sight, ${missing.length} with no beam pixel within ${slack.toFixed(1)} px (t, px to the nearest beam pixel: ${sampleIdx.map((_i, k) => fmtSample(k)).join('; ')}); ${beamPx.length} beam pixels, ${far} further than that from the curve (${unitPx.toFixed(1)} px per unit)`,
  );
  // Let the zip run, held again on the step it lands HYDRA-1 (where it is read, before anything after
  // the landing can move it).
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdOn('zip:ended');
    window.__MOUTHLIFE_QUEST__.holdVisuals(false);
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  });
  await until(async () => (await sim(page)).held.sim, 5000);
  const h = await sim(page);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdVisuals(false));
  await sitBack(page);
  check(`${label}: the zip lands HYDRA-1 at the far mouth`, !h.zipping && Math.hypot(h.probe.x - p.to.x, h.probe.z - p.to.z) < 0.6, `probe (${h.probe.x.toFixed(2)}, ${h.probe.z.toFixed(2)}), mouth (${p.to.x}, ${p.to.z})`);
}

/** Every pixel whose colour differs by at least `min` (summed channels) between two screenshots. */
async function changedPixels(page, pngA, pngB, min) {
  return page.evaluate(
    async ({ a, b, min }) => {
      const load = async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return { d: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
      };
      const A = await load(a);
      const B = await load(b);
      const out = [];
      for (let y = 0; y < A.h; y++) {
        for (let x = 0; x < A.w; x++) {
          const i = (y * A.w + x) * 4;
          if (Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]) >= min) out.push({ x: x + 0.5, y: y + 0.5 });
        }
      }
      return out;
    },
    { a: Buffer.from(pngA).toString('base64'), b: Buffer.from(pngB).toString('base64'), min },
  );
}

/**
 * The preview with the keyboard (dev and the test build): W drives HYDRA-1 away from the camera
 * (north), D to its right (east); R discloses and Q at an empty meter does nothing; then the panel
 * in German, fitted and not cut.
 */
async function keyboardRound(page, label) {
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await settle(page, 4);
  await page.locator('#quest-canvas').click({ position: { x: 480, y: 560 } });
  const drive = async (key, ms) => {
    const a = (await sim(page)).probe;
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
    await page.keyboard.down(key);
    await page.waitForTimeout(ms);
    await page.keyboard.up(key);
    await page.waitForTimeout(150);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
    const b = (await sim(page)).probe;
    return { dx: b.x - a.x, dz: b.z - a.z };
  };
  const w = await drive('KeyW', 500);
  check(`${label}: W drives HYDRA-1 north (away from the camera)`, w.dz < -1 && Math.abs(w.dx) < Math.abs(w.dz) * 0.2, `moved (${w.dx.toFixed(2)}, ${w.dz.toFixed(2)})`);
  const d = await drive('KeyD', 500);
  check(`${label}: D drives HYDRA-1 east (to the camera's right)`, d.dx > 1 && Math.abs(d.dz) < d.dx * 0.2, `moved (${d.dx.toFixed(2)}, ${d.dz.toFixed(2)})`);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await page.keyboard.press('KeyR');
  await page.keyboard.press('KeyQ');
  await page.waitForTimeout(500);
  const ev = await events(page);
  check(`${label}: R discloses; Q at an empty meter does nothing`, ev.some((e) => e.type === 'disclose:pulsed') && !ev.some((e) => e.type === 'rinse:surged'), ev.map((e) => e.type).join(' '));
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));

  // The panel in German: a longer line, fitted to the card, never cut.
  const en = await q2(page, () => window.__MOUTHLIFE_QUEST__.panel);
  const lang = await q2(page, () => window.__MOUTHLIFE_QUEST__.setLanguage('de'));
  await settle(page, 6);
  const de = await q2(page, () => window.__MOUTHLIFE_QUEST__.panel);
  await shoot(page, 'panel-de');
  check(
    `${label}: the panel in German (a longer line) fits its card`,
    lang === 'de' && de.language === 'de' && de.goal !== de.goalEnglish && de.goal.length > en.goal.length && de.widestPx <= de.maxPx && de.lines.join(' ').replace(/\s+/g, ' ') === de.goal.replace(/\s+/g, ' '),
    `"${de.goal}" in ${de.lines.length} line(s) at ${de.fontPx}px, widest ${Math.round(de.widestPx)} of ${de.maxPx}px (English "${en.goal}" at ${en.fontPx}px)`,
  );
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setLanguage('en'));
}

/**
 * The published build, no hook: the keyboard drives HYDRA-1 visibly. The preview is dragged to look
 * straight down (its steepest pitch). Each key is held briefly and then its opposite for as long, so
 * HYDRA-1 goes out and back over the same pixels; the pixels that changed both ways mark where it
 * started and where it got to (one blob, or two side by side), while anything that moved while no
 * key was held is left out.
 * W's blob is taller than wide, D's wider than tall, and with no key held nothing changes there.
 */
async function distKeyboardRound(page, label) {
  await pickCity(page, 'world_1');
  await page.waitForTimeout(1200);
  // Drag down: the orbit pitches up to look at the board from above.
  await page.mouse.move(480, 120);
  await page.mouse.down();
  await page.mouse.move(480, 470, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const still = async () => page.locator('#quest-canvas').screenshot({ type: 'png' });
  /**
   * The connected blobs (gaps of up to 2 px bridged) of pixels that changed from a to b and from b to c,
   * leaving out pixels near anything that changed between the idle pictures (things pulsing in place);
   * the biggest blob together with any other of 40 px or more within 12 px of it, as one box.
   */
  const outAndBack = (a, b, c, idle) =>
    page.evaluate(
      async ({ a, b, c, idle }) => {
        const load = async (b64) => {
          const img = new Image();
          img.src = `data:image/png;base64,${b64}`;
          await img.decode();
          const cv = document.createElement('canvas');
          cv.width = img.width;
          cv.height = img.height;
          const g = cv.getContext('2d');
          g.drawImage(img, 0, 0);
          return { d: g.getImageData(0, 0, cv.width, cv.height).data, w: cv.width, h: cv.height };
        };
        const [A, B, C] = [await load(a), await load(b), await load(c)];
        const I = [];
        for (const p of idle) I.push(await load(p));
        const { w, h } = A;
        const diff = (P, Q, k) => Math.abs(P.d[k] - Q.d[k]) + Math.abs(P.d[k + 1] - Q.d[k + 1]) + Math.abs(P.d[k + 2] - Q.d[k + 2]);
        const busy = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) {
          let moving = false;
          for (let k = 1; k < I.length && !moving; k++) moving = diff(I[k - 1], I[k], i * 4) >= 60;
          if (!moving) continue;
          const x = i % w;
          const y = (i - x) / w;
          for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (x + dx >= 0 && x + dx < w && y + dy >= 0 && y + dy < h) busy[(y + dy) * w + x + dx] = 1;
        }
        const on = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) on[i] = !busy[i] && diff(A, B, i * 4) >= 90 && diff(B, C, i * 4) >= 90 ? 1 : 0;
        const seen = new Uint8Array(w * h);
        const blobs = [];
        for (let start = 0; start < w * h; start++) {
          if (!on[start] || seen[start]) continue;
          const stack = [start];
          seen[start] = 1;
          let n = 0;
          let x0 = w;
          let y0 = h;
          let x1 = 0;
          let y1 = 0;
          while (stack.length) {
            const i = stack.pop();
            const x = i % w;
            const y = (i - x) / w;
            n++;
            x0 = Math.min(x0, x);
            y0 = Math.min(y0, y);
            x1 = Math.max(x1, x);
            y1 = Math.max(y1, y);
            for (let dy = -2; dy <= 2; dy++) {
              for (let dx = -2; dx <= 2; dx++) {
                const nx = x + dx;
                const ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                const j = ny * w + nx;
                if (on[j] && !seen[j]) {
                  seen[j] = 1;
                  stack.push(j);
                }
              }
            }
          }
          if (n >= 40) blobs.push({ n, x0, y0, x1, y1 });
        }
        // HYDRA-1 where it started and where the key took it: one blob if the two overlap, two side by
        // side if it moved further than its own size. Join the biggest blob with any other near it.
        if (!blobs.length) return { n: 0, w: 0, h: 0, x0: 0, y0: 0, parts: 0 };
        blobs.sort((p, q) => q.n - p.n);
        const big = blobs[0];
        // The gap between two boxes (0 when they overlap); germs wander a few dozen pixels off.
        const gap = (p, q) => Math.max(0, p.x0 - q.x1, q.x0 - p.x1, p.y0 - q.y1, q.y0 - p.y1);
        const near = blobs.filter((b) => gap(b, big) <= 12);
        const box = near.reduce((r, b) => ({ x0: Math.min(r.x0, b.x0), y0: Math.min(r.y0, b.y0), x1: Math.max(r.x1, b.x1), y1: Math.max(r.y1, b.y1), n: r.n + b.n }), { x0: w, y0: h, x1: 0, y1: 0, n: 0 });
        return { n: box.n, w: box.x1 - box.x0 + 1, h: box.y1 - box.y0 + 1, x0: box.x0, y0: box.y0, parts: near.length, all: blobs.slice(0, 6).map((b) => `${b.n}@${b.x0},${b.y0}-${b.x1},${b.y1}`).join(' ') };
      },
      { a: Buffer.from(a).toString('base64'), b: Buffer.from(b).toString('base64'), c: Buffer.from(c).toString('base64'), idle: idle.map((p) => Buffer.from(p).toString('base64')) },
    );
  const hold = async (key, ms) => {
    await page.keyboard.down(key);
    await page.waitForTimeout(ms);
    await page.keyboard.up(key);
    await page.waitForTimeout(150);
    return still();
  };
  // Pictures with no key held, spaced as the driving ones are: what moves on its own.
  const idle = [await still()];
  for (let i = 0; i < 4; i++) idle.push(await hold('Shift', 350)); // Shift is not a game key
  const there = async (key, back) => {
    const a = await still();
    const b = await hold(key, 350);
    const c = await hold(back, 350);
    return { a, b, c, blob: await outAndBack(a, b, c, idle) };
  };
  const w = await there('KeyW', 'KeyS');
  const d = await there('KeyD', 'KeyA');
  const idleA = await still();
  await page.waitForTimeout(500);
  const idleB = await still();
  if (SHOTS) {
    writeFileSync(join(SHOTS, 'dist-keys-start.png'), w.a);
    writeFileSync(join(SHOTS, 'dist-keys-after-w.png'), w.b);
    writeFileSync(join(SHOTS, 'dist-keys-after-d.png'), d.b);
    writeFileSync(join(SHOTS, 'dist-keys-d-start.png'), d.a);
    writeFileSync(join(SHOTS, 'dist-keys-d-back.png'), d.c);
  }
  const fmt = (r) => `${r.parts} blob(s), ${r.n} px, ${r.w}x${r.h} at (${r.x0}, ${r.y0}) [${r.all}]`;
  check(`${label}: W (then S) moves HYDRA-1 up the screen and back (a tall blob)`, w.blob.n > 60 && w.blob.h > w.blob.w * 1.3, fmt(w.blob));
  check(`${label}: D (then A) moves HYDRA-1 across the screen and back (a wide blob)`, d.blob.n > 60 && d.blob.w > d.blob.h * 1.3, fmt(d.blob));
  const where = { x0: Math.min(w.blob.x0, d.blob.x0), y0: Math.min(w.blob.y0, d.blob.y0), x1: Math.max(w.blob.x0 + w.blob.w, d.blob.x0 + d.blob.w), y1: Math.max(w.blob.y0 + w.blob.h, d.blob.y0 + d.blob.h) };
  const [idleThere] = await maxChange(page, idleA, idleB, [where]);
  check(`${label}: with no key held HYDRA-1 stays put`, idleThere < 90, `largest change ${idleThere} in (${where.x0}, ${where.y0})-(${where.x1}, ${where.y1})`);
}

/** Without the hook (the published build): the picker works and every city draws. */
async function distCityRounds(page, label) {
  await checkPickerTakesPointer(page, label);
  const ids = await page.$$eval('#quest-city option', (os) => os.map((o) => o.value));
  check(`${label}: picker lists the six registry cities (no test city)`, ids.length === 6 && !ids.includes('future_city'), ids.join(' '));
  let last = null;
  for (const id of ids) {
    await pickCity(page, id);
    await page.waitForTimeout(1200);
    const png = await shoot(page, `dist-city-${id}`);
    const [table, sky] = await measure(page, png, [
      { x0: 280, y0: 260, x1: 680, y1: 400 },
      { x0: 400, y0: 30, x1: 560, y1: 70 },
    ]);
    check(`${label} ${id}: table region drawn, unlike the sky`, table.colours >= 24 && colourDistance(table.mean, sky.mean) >= 60, `${table.colours} colours rgb(${table.mean}); sky rgb(${sky.mean})`);
    // Tile by tile, so two cities with similar overall colour still count as different pictures.
    const tiles = await measure(page, png, Array.from({ length: 24 }, (_v, i) => ({ x0: (i % 6) * 160, y0: Math.floor(i / 6) * 115, x1: (i % 6) * 160 + 160, y1: Math.floor(i / 6) * 115 + 115 })));
    if (last) {
      const diff = tiles.reduce((acc, t, i) => acc + colourDistance(t.mean, last[i].mean), 0);
      check(`${label} ${id}: picture changed from the last city`, diff >= 60, `tile difference ${diff}`);
    }
    last = tiles;
  }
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
  const unexpected = files.filter((f) => !ALLOWED_QUEST_FILES.some((re) => re.test(f)));
  check(`${BUILD.dir}/: only the page, its icon, its scripts and the music`, unexpected.length === 0, unexpected.join(' '));
  const banned = files.filter((f) => /(^|\/)(sw\.js|manifest\.webmanifest)$/i.test(f));
  check(`${BUILD.dir}/: no sw.js or manifest.webmanifest`, banned.length === 0, banned.join(' '));
  // Every text file's contents (scripts, page, icon); audio bytes could match by chance.
  const bytes = Object.fromEntries(files.filter((f) => TEXT_FILE.test(f)).map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
  const iwer = files.filter((f) => /iwer/i.test(f) || /iwer/i.test(bytes[f] ?? ''));
  check(`${BUILD.dir}/: no file contains iwer`, iwer.length === 0, iwer.join(' '));
  const withHook = files.filter((f) => (bytes[f] ?? '').includes('__MOUTHLIFE_QUEST__'));
  const withTestCity = files.filter((f) => (bytes[f] ?? '').includes('future_host'));
  check(`${BUILD.dir}/: made-up test city ${hookExpected ? 'present' : 'absent'}`, hookExpected ? withTestCity.length > 0 : withTestCity.length === 0, withTestCity.join(' '));
  check(`${BUILD.dir}/: test hook ${hookExpected ? 'present' : 'absent'}`, hookExpected ? withHook.length > 0 : withHook.length === 0, withHook.join(' '));
  // What the hook drives (main.ts's TEST_HOOKS statements) goes with it.
  const testOnly = /hideFloss|throwFrame|throwOnce|frameLog|xrOccluded|holdSim|placeProbe|smartZipMouth|placeCab|setComfort|cabToWorld|refFromCartridge|lastFlossAim|xrFirstHit|skylineLightPoints|eyeLog|lastShown|pinVisualClock|hideOverlay|drawnEyes|arrivalCount|arrivals|capMm|cjkMm|inkRows/;
  const withTestOnly = files.filter((f) => testOnly.test(bytes[f] ?? ''));
  check(
    `${BUILD.dir}/: test-only code (hideFloss, throwFrame, throwOnce, frameLog, xrOccluded, holdSim, placeProbe, smartZipMouth) ${hookExpected ? 'present' : 'absent'}`,
    hookExpected ? withTestOnly.length > 0 : withTestOnly.length === 0,
    withTestOnly.map((f) => `${f}: ${[...new Set((bytes[f].match(new RegExp(testOnly.source, 'g')) ?? []))].join(',')}`).join(' '),
  );
  const web = new Set(readdirSync(join(ROOT, 'public')));
  const copied = files.filter((f) => !f.includes('/') && web.has(f));
  check(`${BUILD.dir}/: nothing copied from public/`, copied.length === 0, copied.join(' '));
}

/**
 * Starts a session from its button, checks it renders (stereo for VR), resizes the window while it
 * runs, ends it through the emulated device and checks the preview resumes at the new size.
 */
async function sessionRound(page, { mode, button, exitLabel, enterLabel, label, inSession = null }) {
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
  if (inSession) await inSession();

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
  // Nothing moves across the loss (sim and render clock held), so the pictures before and after can
  // only differ by what the restore got wrong.
  await page.evaluate(() => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.holdVisuals(true);
  });
  await settle(page, 3);
  const pictureBefore = await shoot(page, 'context-before');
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
    // The same view as before the loss: the plaque grid and entity textures came back (regions of a
    // 4 x 3 grid over the picture keep their colour, give or take what moves).
    await page.waitForTimeout(500);
    const pictureAfter = await shoot(page, 'context-after');
    const regions = [];
    for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 4; gx++) regions.push({ x0: (gx * VIEWPORT.width) / 4, y0: (gy * VIEWPORT.height) / 3, x1: ((gx + 1) * VIEWPORT.width) / 4, y1: ((gy + 1) * VIEWPORT.height) / 3 });
    const changes = await boxChange(page, pictureBefore, pictureAfter, regions);
    check(`${label}: after restore the picture matches the one before the loss`, Math.max(...changes) <= 30 && median(changes) <= 10, `region changes ${changes.join(', ')}`);
  }
  await page.evaluate(() => {
    window.__MOUTHLIFE_QUEST__.holdVisuals(false);
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  });
}

/** A frame that throws (the hook's throwOnce): reported on the status line and the hook, and the loop carries on. */
async function thrownFrameRound(page, label) {
  const before = await hook(page);
  await page.evaluate(() => window.__MOUTHLIFE_QUEST__.throwOnce());
  const ok = await waitFor(page, (n) => window.__MOUTHLIFE_QUEST__.lastError !== null && window.__MOUTHLIFE_QUEST__.frames > n + 20, before.frames, `${label}: a thrown frame is reported`);
  const after = await hook(page);
  const status = await page.locator('#quest-status').textContent();
  check(
    `${label}: a frame that throws is reported (status line, lastError) and the loop keeps drawing`,
    ok && before.lastError === null && /A test frame that throws/.test(after.lastError ?? '') && status === 'Something went wrong. Try the button again.' && after.frames > before.frames + 20,
    `lastError ${after.lastError}; status "${status}"; frames ${before.frames} -> ${after.frames}`,
  );
}

/** The emulated-headset checks shared by the dev server and the test build. */
async function emulatedRounds(page, label) {
  if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true, null, `${label}: Enter VR offered`))) return;
  check(`${label}: Enter VR offered`, await page.locator('#quest-enter-vr').isVisible());
  const ar = (await hook(page)).support.ar;
  check(`${label}: Passthrough button matches support`, (await page.locator('#quest-enter-ar').isVisible()) === ar, `immersive-ar supported: ${ar}`);
  await waitFor(page, () => window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: preview draws before the session`);
  // A seated player looking down at the table's middle (the page starts on Toronto).
  await page.evaluate(({ height, pitch }) => {
    const d = window.__MOUTHLIFE_IWER__;
    d.position.set(0, height, 0);
    d.quaternion.set(Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2));
  }, SEATED);
  // A fresh Toronto run, held: the preview's and the session's draw counts compare like with like, and
  // the play round starts from untouched Toronto.
  await page.evaluate(() => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await settle(page, 6);
  const previewCalls = await page.evaluate(() => window.__MOUTHLIFE_QUEST__.previewCalls);
  await sessionRound(page, {
    mode: 'immersive-vr',
    button: '#quest-enter-vr',
    exitLabel: 'Exit VR',
    enterLabel: 'Enter VR',
    label: `${label} VR`,
    inSession: async () => {
      await vrCityChecks(page, `${label} VR Toronto`, previewCalls);
      await vrPlayRound(page, `${label} VR play`);
    },
  });
  if (ar) {
    await sessionRound(page, { mode: 'immersive-ar', button: '#quest-enter-ar', exitLabel: 'Exit passthrough', enterLabel: 'Passthrough', label: `${label} passthrough` });
  }
}

// ---- Q3a: HYDRA-1's cab (a normal-motion page starts there; Reduce Motion starts at the table) ----

/** The seated head for the cab: 1.2 m over the reference origin, facing −z, looking a little down. */
const CAB_HEAD = { x: 0, y: 1.2, z: 0, yaw: 0, pitch: -0.25 };
const TORONTO_START = { x: 7.5, z: 16 };
const NORTH_MOUTH = { x: 28.48, z: 10.54 };
const FAR_MOUTH = { x: 33.8, z: 10.5 };

const cabState = (page) =>
  q2(page, () => {
    const q = window.__MOUTHLIFE_QUEST__;
    return { view: q.view, cab: q.cab, sim: q.sim, input: q.input, reticle: q.reticle, mapSwitch: q.mapSwitch, sessionId: q.sessionId, rigYaw: q.rigYaw, dash: q.dash };
  });

/** The emulated head at a reference-space point (metres), turned by yaw then pitch. */
async function setHead(page, { x, y, z, yaw = 0, pitch = 0 }, frames = 3) {
  const [cy, sy, cp, sp] = [Math.cos(yaw / 2), Math.sin(yaw / 2), Math.cos(pitch / 2), Math.sin(pitch / 2)];
  const q = { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp };
  await q2(page, ({ x, y, z, q }) => {
    const d = window.__MOUTHLIFE_IWER__;
    d.position.set(x, y, z);
    d.quaternion.set(q.x, q.y, q.z, q.w);
  }, { x, y, z, q });
  if (frames) await xrFrames(page, frames);
}

const padStick = (page, hand, x, y) => q2(page, ({ hand, x, y }) => window.__MOUTHLIFE_IWER__.controllers[hand].updateAxes('thumbstick', x, y), { hand, x, y });
const padButton = (page, hand, id, v) => q2(page, ({ hand, id, v }) => window.__MOUTHLIFE_IWER__.controllers[hand].updateButtonValue(id, v), { hand, id, v });

/** Points the right controller, held at `from` (reference metres), at a cartridge point. */
async function aimRightAt(page, target, from = { x: 0.2, y: 0.95, z: -0.3 }) {
  const ref = await q2(page, (p) => window.__MOUTHLIFE_QUEST__.refFromCartridge(p), target);
  await q2(page, ({ ref, o }) => {
    const c = window.__MOUTHLIFE_IWER__.controllers.right;
    c.position.set(o.x, o.y, o.z);
    const d = [ref.x - o.x, ref.y - o.y, ref.z - o.z];
    const len = Math.hypot(...d);
    const t = d.map((v) => v / len);
    const cross = [t[1], -t[0], 0];
    const w = 1 - t[2];
    const n = Math.hypot(cross[0], cross[1], cross[2], w);
    c.quaternion.set(cross[0] / n, cross[1] / n, cross[2] / n, w / n);
  }, { ref, o: from });
  await xrFrames(page, 4);
}

/** The right controller pointing a little up (no street within reach): no deliberate aim. */
async function aimRightUp(page) {
  await q2(page, () => {
    const c = window.__MOUTHLIFE_IWER__.controllers.right;
    c.position.set(0.25, 1.0, -0.3);
    c.quaternion.set(Math.sin(0.15), 0, 0, Math.cos(0.15));
  });
  await xrFrames(page, 4);
}

/** Holds the sim and seats the cab at (x, z) facing `heading`. */
async function seatAt(page, x, z, heading) {
  await q2(page, ({ x, z, heading }) => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.placeCab(x, z, heading);
  }, { x, z, heading });
  await xrFrames(page, 4);
}

/** Both eyes' NDC for cartridge points. */
const bothEyes = (page, pts) => q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrEyes(pts), pts);
const inNdc = (n) => Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1 && n.z > -1 && n.z < 1;
const toPx = (n) => ({ x: ((n.x + 1) / 2) * VIEWPORT.width, y: ((1 - n.y) / 2) * VIEWPORT.height });

/**
 * For each rect: the share of its pixels that picture `on` shows at half the luminance of picture `off`
 * or darker (the same frame with and without an overlay), among those not already dark in `off`.
 */
async function darkenedShares(page, on, off, rects) {
  return page.evaluate(
    async ({ a, b, rects }) => {
      const load = async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return { d: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
      };
      const A = await load(a);
      const B = await load(b);
      const lum = (d, i) => 0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2];
      return rects.map((r) => {
        let n = 0;
        let dark = 0;
        for (let y = Math.max(0, Math.floor(r.y0)); y < Math.min(A.h, r.y1); y++) {
          for (let x = Math.max(0, Math.floor(r.x0)); x < Math.min(A.w, r.x1); x++) {
            const i = (y * A.w + x) * 4;
            const lo = lum(B.d, i);
            if (lo < 24) continue;
            n++;
            if (lum(A.d, i) <= lo * 0.5) dark++;
          }
        }
        return dark / Math.max(1, n);
      });
    },
    { a: Buffer.from(on).toString('base64'), b: Buffer.from(off).toString('base64'), rects },
  );
}

/**
 * What an overlay does to each screen pixel, for several looks: each look is the same frozen frame with
 * the overlay (`on`) and without it (`off`). A pixel's darkening is 1 − on/off (where `off` is bright
 * enough to measure), so it depends only on where the pixel is on screen, whatever the scene behind.
 * Per look and rect: the mean darkening, and the mean difference from look 0's darkening at the same
 * pixels (those measurable in both), with how many pixels that compared.
 */
async function overlayDarkening(page, shots, rects) {
  return page.evaluate(
    async ({ shots, rects }) => {
      const load = async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return { d: g.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
      };
      const lum = (d, i) => 0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2];
      const maps = [];
      let w = 0;
      let h = 0;
      for (const s of shots) {
        const A = await load(s.on);
        const B = await load(s.off);
        w = A.w;
        h = A.h;
        const m = new Float32Array(w * h).fill(NaN);
        for (let p = 0; p < w * h; p++) {
          const lo = lum(B.d, p * 4);
          if (lo >= 40) m[p] = Math.max(0, Math.min(1, 1 - lum(A.d, p * 4) / lo));
        }
        maps.push(m);
      }
      return maps.map((m) => rects.map((r) => {
        let n = 0;
        let sum = 0;
        let both = 0;
        let diff = 0;
        for (let y = Math.max(0, Math.floor(r.y0)); y < Math.min(h, r.y1); y++) {
          for (let x = Math.max(0, Math.floor(r.x0)); x < Math.min(w, r.x1); x++) {
            const p = y * w + x;
            if (Number.isNaN(m[p])) continue;
            n++;
            sum += m[p];
            if (Number.isNaN(maps[0][p])) continue;
            both++;
            diff += Math.abs(m[p] - maps[0][p]);
          }
        }
        return { dark: sum / Math.max(1, n), diff: diff / Math.max(1, both), n: both };
      }));
    },
    { shots: shots.map((s) => ({ on: Buffer.from(s.on).toString('base64'), off: Buffer.from(s.off).toString('base64') })), rects },
  );
}

/** The share of a screenshot's pixels (in `rect`, or all) darker than `lum`. */
async function darkShare(page, png, lum, rect = null) {
  return page.evaluate(
    async ({ b64, lum, rect }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      const r = rect ?? { x0: 0, y0: 0, x1: c.width, y1: c.height };
      let n = 0;
      let dark = 0;
      for (let y = Math.max(0, Math.floor(r.y0)); y < Math.min(c.height, r.y1); y++) {
        for (let x = Math.max(0, Math.floor(r.x0)); x < Math.min(c.width, r.x1); x++) {
          const i = (y * c.width + x) * 4;
          n++;
          if (0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2] < lum) dark++;
        }
      }
      return dark / Math.max(1, n);
    },
    { b64: Buffer.from(png).toString('base64'), lum, rect },
  );
}

/** The preview's cab: W along the heading, Shift for Full, C snaps 30°, M to the table and back. */
async function previewCabKeys(page, label) {
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await settle(page, 4);
  await page.locator('#quest-canvas').click({ position: { x: 480, y: 300 } });
  const drive = async (keys, ms) => {
    const a = (await sim(page)).probe;
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
    for (const k of keys) await page.keyboard.down(k);
    await page.waitForTimeout(ms);
    for (const k of [...keys].reverse()) await page.keyboard.up(k);
    await page.waitForTimeout(200);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
    const b = (await sim(page)).probe;
    return { dx: b.x - a.x, dz: b.z - a.z, d: Math.hypot(b.x - a.x, b.z - a.z) };
  };
  const h0 = (await cabState(page)).cab.heading;
  const w = await drive(['KeyW'], 500);
  const along = (m, h) => Math.abs(Math.atan2(m.dz, m.dx) - h);
  check(`${label}: W drives along the cab's heading`, w.d > 1 && along(w, h0) < 0.1, `moved (${w.dx.toFixed(2)}, ${w.dz.toFixed(2)}), heading ${h0.toFixed(3)}`);
  const full = await drive(['ShiftLeft', 'KeyW'], 500);
  check(`${label}: Shift+W drives at Full (about twice Cruise)`, full.d > w.d * 1.6 && along(full, h0) < 0.1, `${full.d.toFixed(2)} vs ${w.d.toFixed(2)} units in 0.5 s`);
  // The desktop preview while driving at Full: the vignette darkens only the window's edges; no dark wall
  // stands over the cab view (the headset's overlay is not drawn here as well).
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await page.keyboard.down('ShiftLeft');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(500);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.holdVisuals(true);
  });
  await settle(page, 3);
  const pv = await cabState(page);
  const pvPng = await shoot(page, 'cab-preview-driving');
  // The same frozen frame without the overlay: the difference is exactly what the overlay darkens.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideOverlay(true));
  await settle(page, 2);
  const pvOff = await page.locator('#quest-canvas').screenshot({ type: 'png' });
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideOverlay(false));
  await page.keyboard.up('KeyW');
  await page.keyboard.up('ShiftLeft');
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdVisuals(false));
  const W = VIEWPORT.width;
  const H = VIEWPORT.height;
  const [pvCentre, pvBand, pvLeft, pvRight] = await darkenedShares(page, pvPng, pvOff, [
    { x0: W / 2 - 200, y0: H / 2 - 120, x1: W / 2 + 200, y1: H / 2 + 120 },
    { x0: 120, y0: H / 2 - 40, x1: W - 120, y1: H / 2 + 40 },
    { x0: 0, y0: 0, x1: 60, y1: H },
    { x0: W - 60, y0: 0, x1: W, y1: H },
  ]);
  check(
    `${label}: the desktop preview at Full: the vignette on the window's edges only, no dark wall over the cab view`,
    pv.input.tier === 'full' && pv.cab.overlay.vignette > 0.4 && pvCentre <= 0.01 && pvBand <= 0.02 && pvLeft >= 0.3 && pvRight >= 0.3 && Math.abs(pvLeft - pvRight) <= 0.05,
    `strength ${pv.cab.overlay.vignette.toFixed(2)}; share darkened by half or more: centre ${(pvCentre * 100).toFixed(1)}%, middle band ${(pvBand * 100).toFixed(1)}%, edges ${(pvLeft * 100).toFixed(0)}% / ${(pvRight * 100).toFixed(0)}%`,
  );
  await page.keyboard.press('KeyC');
  await settle(page, 4);
  const h1 = (await cabState(page)).cab.heading;
  check(`${label}: C snaps the cab 30° right, once`, Math.abs(h1 - h0 - Math.PI / 6) < 1e-9, `heading ${h0.toFixed(4)} -> ${h1.toFixed(4)}`);
  const w2 = await drive(['KeyW'], 500);
  check(`${label}: W then drives along the new heading`, w2.d > 1 && along(w2, h1) < 0.1, `moved (${w2.dx.toFixed(2)}, ${w2.dz.toFixed(2)})`);
  await page.keyboard.press('KeyM');
  const toTable = await until(async () => (await cabState(page)).view === 'table' && (await cabState(page)).mapSwitch.phase === 'idle', 3000);
  await page.keyboard.press('KeyM');
  const back = await until(async () => (await cabState(page)).view === 'cab' && (await cabState(page)).mapSwitch.phase === 'idle', 3000);
  const h2 = (await cabState(page)).cab?.heading;
  check(`${label}: M goes to the table and back, the cab's heading kept`, toTable && back && h2 === h1, `heading ${h2}`);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.restartRun());
  await settle(page, 4);
}

/** Inside a VR session, Toronto parked in the cab: the seat, stereo, the shell and dash, what is ahead. */
async function cabParkedChecks(page, label) {
  const st = await cabState(page);
  const ipd = await q2(page, () => window.__MOUTHLIFE_IWER__.ipd);
  const c = st.cab;
  check(`${label}: parked in the cab on Toronto's start`, st.view === 'cab' && !!c && Math.hypot(st.sim.probe.x - TORONTO_START.x, st.sim.probe.z - TORONTO_START.z) < 1e-6 && Math.abs(c.heading - st.sim.probe.facing) < 1e-9, c ? `seat (${c.seatEye.x.toFixed(2)}, ${c.seatEye.y.toFixed(2)}, ${c.seatEye.z.toFixed(2)}), heading ${c.heading}` : 'no cab');
  if (!c) return;
  check(`${label}: the seat is the head's pose at entry (calibrated)`, Math.hypot(c.calib.x - CAB_HEAD.x, c.calib.y - CAB_HEAD.y, c.calib.z - CAB_HEAD.z) < 1e-4 && Math.abs(c.calib.yaw - CAB_HEAD.yaw) < 1e-4, JSON.stringify(c.calib));
  const ground = (await surface(page, st.sim.probe.x, st.sim.probe.z)).y;
  const eyes = await bothEyes(page, [{ x: 0, y: 0, z: 0 }]);
  const [L, R] = eyes;
  const sep = Math.hypot(L.eye.x - R.eye.x, L.eye.y - R.eye.y, L.eye.z - R.eye.z) * c.metresPerUnit;
  const mid = { x: (L.eye.x + R.eye.x) / 2, y: (L.eye.y + R.eye.y) / 2, z: (L.eye.z + R.eye.z) / 2 };
  check(`${label}: stereo, the eyes the headset's IPD apart at the cab's scale`, eyes.length === 2 && Math.abs(sep - ipd) < 0.001, `${sep.toFixed(4)} m vs ${ipd} m at ${c.metresPerUnit} m/unit`);
  check(
    `${label}: the eyes sit on the seat, 1 m over the enamel under HYDRA-1`,
    Math.hypot(mid.x - c.seatEye.x, mid.y - c.seatEye.y, mid.z - c.seatEye.z) < 0.01 && Math.abs((mid.y - ground) * c.metresPerUnit - 1) < 0.01,
    `mid eye (${mid.x.toFixed(3)}, ${mid.y.toFixed(3)}, ${mid.z.toFixed(3)}), ground ${ground.toFixed(3)}`,
  );
  // The shell and the dash: the dash's corners, the dash shelf's front edge and the boom's collar in both eyes.
  const shellPts = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabToWorld([
    { x: 0, y: -0.5, z: -0.44 },
    { x: -0.3, y: -0.5, z: -0.44 },
    { x: 0.3, y: -0.5, z: -0.44 },
  ]));
  const dash = st.dash;
  const shellEyes = await bothEyes(page, [...shellPts, ...dash.corners, ...dash.gaugeCorners]);
  check(`${label}: the dash shelf, the dash panel and its gauges are in both eyes' views`, shellEyes.every((e) => e.ndc.every(inNdc)), shellEyes.map((e) => e.ndc.map((n) => `${n.x.toFixed(2)},${n.y.toFixed(2)}`).join(' ')).join(' | '));
  const png = await shoot(page, 'cab-parked');
  const shelfPx = toPx(shellEyes[0].ndc[0]);
  const [shelf] = await measure(page, png, [box({ x: shelfPx.x, y: shelfPx.y - 3 }, 2)]);
  check(`${label}: on screen, the dash shelf's trim (HYDRA-1's cyan) where its front edge projects`, shelf.mean[2] > shelf.mean[0] + 40 && shelf.mean[1] > 90, `rgb(${shelf.mean})`);
  const dashPx = shellEyes[0].ndc.slice(3, 7).map(toPx);
  const dashBox = { x0: Math.min(...dashPx.map((p) => p.x)), y0: Math.min(...dashPx.map((p) => p.y)), x1: Math.max(...dashPx.map((p) => p.x)), y1: Math.max(...dashPx.map((p) => p.y)) };
  const goalBox = await eyeBox(page, panelPoints(dash.corners, dash.boxes.goal), 2);
  const [goal] = await measure(page, png, [goalBox]);
  check(`${label}: on screen, the dash's goal line has text contrast`, goal.spread >= 40, `spread ${goal.spread}`);
  // What is ahead: the bristles just in front of their tufts, a plaque patch and the first colony, seen by both eyes.
  const p = st.sim.probe;
  const f = { x: Math.cos(p.facing), z: Math.sin(p.facing) };
  const side = { x: -f.z, z: f.x };
  // Just in front of the two outer tufts, a little over the enamel there.
  const tufts = await Promise.all([-0.17, 0.17].map((o) => surface(page, p.x + f.x * 0.93 + side.x * o, p.z + f.z * 0.93 + side.z * o, 0.12)));
  const grid = await q2(page, () => window.__MOUTHLIFE_QUEST__.densityGrid());
  let patch = null;
  for (let d = 3; d <= 9 && !patch; d += 0.5) {
    for (const o of [0, -1, 1, -2, 2]) {
      const x = p.x + f.x * d + side.x * o;
      const z = p.z + f.z * d + side.z * o;
      const gx = Math.floor(x / grid.cellSize);
      const gz = Math.floor(z / grid.cellSize);
      if (grid.density[gz * grid.gridW + gx] >= 0.4) {
        patch = await surface(page, x, z, 0.03);
        break;
      }
    }
  }
  const cart = await autopilotCartridge(page);
  // The first colony through the glass: the nearest whose centre is in both eyes' views (Toronto's
  // nearest site of all, (10.5, 10), is 63° to the left of the start heading, outside the view).
  const sites = await Promise.all(cart.commensalSiteSpawns.map((s) => surface(page, s.pos.x, s.pos.z, 0.3)));
  const siteEyes = await bothEyes(page, sites);
  const colony = sites.filter((_s, i) => siteEyes.every((e) => inNdc(e.ndc[i]))).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0] ?? null;
  const ahead = [...tufts, patch, colony].filter(Boolean);
  // The first thing each eye meets on the way to each point: never the cab's shell, and for each point
  // nothing more than its own allowance short of it: a bristle tuft and the plaque patch 0.25 units
  // (the tuft's own tip round the point), the colony 0.6 (its own dome stands round its centre).
  const allowance = [...tufts.map(() => 0.25), ...(patch ? [0.25] : []), ...(colony ? [0.6] : [])];
  const hits = [await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), ahead), await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 1), ahead)];
  const clear = hits.every((eye) => eye.every((h, i) => !h || (!h.cab && h.gap <= allowance[i])));
  const aheadEyes = await bothEyes(page, ahead);
  const underDash = aheadEyes[0].ndc.map(toPx).map((q) => q.x >= dashBox.x0 && q.x <= dashBox.x1 && q.y >= dashBox.y0 && q.y <= dashBox.y1);
  const names = (eye) => eye.map((h) => (h ? `${h.name}${h.cab ? ' (cab)' : ''} ${h.gap.toFixed(2)} short` : '-')).join(', ');
  check(
    `${label}: the bristles, a plaque patch and the first colony ahead are in view for both eyes; nothing of the cab or dash covers them`,
    ahead.length === 4 && clear && aheadEyes.every((e) => e.ndc.every(inNdc)) && underDash.every((u) => !u),
    `points ${ahead.map((a, i) => `(${a.x.toFixed(1)}, ${a.y.toFixed(2)}, ${a.z.toFixed(1)}) at ${aheadEyes[0].ndc[i].x.toFixed(2)},${aheadEyes[0].ndc[i].y.toFixed(2)}`).join(' ')}; first hits L [${names(hits[0])}] R [${names(hits[1])}]; under the dash ${underDash}`,
  );
}

/** Looking hard left, the stick still drives along the cab; a flick snaps once; the stick follows the new heading. */
async function cabSteeringChecks(page, label) {
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  await setHead(page, { ...CAB_HEAD, yaw: 1.0 });
  const drive = async (ms) => {
    const a = (await sim(page)).probe;
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
    await padStick(page, 'left', 0, -1);
    await page.waitForTimeout(ms);
    await padStick(page, 'left', 0, 0);
    await xrFrames(page, 12);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
    const b = (await sim(page)).probe;
    return { dx: b.x - a.x, dz: b.z - a.z, d: Math.hypot(b.x - a.x, b.z - a.z), dir: Math.atan2(b.z - a.z, b.x - a.x) };
  };
  const m1 = await drive(600);
  check(`${label}: looking 57° left, the stick drives along the cab's heading (east), not the head's`, m1.d > 1 && Math.abs(m1.dir) < 0.08, `moved (${m1.dx.toFixed(2)}, ${m1.dz.toFixed(2)})`);
  const before = await cabState(page);
  await padStick(page, 'right', 1, 0);
  await xrFrames(page, 10);
  await padStick(page, 'right', 0, 0);
  await xrFrames(page, 4);
  const after = await cabState(page);
  const turn = after.cab.heading - before.cab.heading;
  check(`${label}: a held right flick snaps exactly once, 30° right`, Math.abs(turn - Math.PI / 6) < 1e-9 && Math.abs(after.rigYaw - before.rigYaw + Math.PI / 6) < 1e-9, `heading ${before.cab.heading.toFixed(4)} -> ${after.cab.heading.toFixed(4)}, rig yaw ${before.rigYaw.toFixed(4)} -> ${after.rigYaw.toFixed(4)}`);
  const m2 = await drive(600);
  check(`${label}: the stick then drives along the new heading`, m2.d > 1 && Math.abs(m2.dir - after.cab.heading) < 0.08, `moved (${m2.dx.toFixed(2)}, ${m2.dz.toFixed(2)}) at ${m2.dir.toFixed(3)} rad`);
  await setHead(page, CAB_HEAD);
}

/** From the cab, a Full sweep with the trigger held seals zone 1: the dash's goal and zone bar, and the skyline lights. */
async function cabSealChecks(page, label) {
  await page.evaluate(driverSource());
  const cart = await autopilotCartridge(page);
  const zones = cart.districts.map((d) => d.bounds);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 6);
  // A fixed pose for the before and after pictures: on zone 1's hill, looking north between zone 1's
  // skyline (left) and zone 2's (right). Only light pixels the left eye sees unhidden in both pictures
  // are measured (a colony restored by the seal grows and can stand in front of a light).
  const POSE = { x: 12.5, z: 18, heading: -1.45 };
  // Both pictures are drawn at one moment of the render clock, so the skyline's twinkle, its blinking
  // beacons, streetcars and clock hands, and the enamel's shimmer stand exactly as they did. The moment
  // is 10 minutes ahead of now: the seal (a few minutes at most) starts before it, so its sweep is long
  // over, and nothing stamped by the clock while driving (foam, the seal) is younger than it.
  const moment = (await q2(page, () => window.__MOUTHLIFE_QUEST__.pinVisualClock(null))) + 600;
  /** One picture at the pinned moment (frames still run, so the cab and the lights' levels settle). */
  const pinnedShot = async (name) => {
    await q2(page, (t) => window.__MOUTHLIFE_QUEST__.pinVisualClock(t), moment);
    await xrFrames(page, 4);
    const png = await shoot(page, name);
    const at = await q2(page, () => window.__MOUTHLIFE_QUEST__.pinVisualClock(null));
    return { png, at };
  };
  await setHead(page, { ...CAB_HEAD, pitch: -0.12 });
  await seatAt(page, POSE.x, POSE.z, POSE.heading);
  const dash0 = (await cabState(page)).dash;
  check(`${label}: the dash's goal before the seal`, dash0.goal.includes('Restore 10 colonies'), dash0.goal);
  const segBoxes = await Promise.all(dash0.boxes.segments.map((b) => eyeBox(page, panelPoints(dash0.corners, b), 2)));
  const goalBox = await eyeBox(page, panelPoints(dash0.corners, dash0.boxes.goal), 2);
  const lights0 = await seenLightPixels(page, zones);
  check(`${label}: the dash and zones 1 and 2's skyline lights are in view from the cab`, segBoxes.every((b) => b.inView) && goalBox.inView && lights0[0].size >= 10 && lights0[1].size >= 10, `light pixels seen ${lights0.map((l) => l.size).join('/')}`);
  const { png: beforeSeal, at: beforeAt } = await pinnedShot('cab-before-seal');
  // Drive: back to the start, a Full sweep with the trigger held, held on the seal.
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  await setHead(page, CAB_HEAD);
  await q2(page, ({ cart }) => {
    window.__MOUTHLIFE_QUEST__.holdOn('district:sealed');
    window.__questDriver.sweep(cart, 0, { scrub: true, full: true });
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  }, { cart });
  await page.waitForTimeout(1500);
  const driving = await cabState(page);
  await shoot(page, 'cab-driving');
  check(`${label}: driving from the cab at Full, the vignette is on`, driving.input.tier === 'full' && driving.cab.overlay.vignette > 0.4, `tier ${driving.input.tier}, vignette ${driving.cab.overlay.vignette.toFixed(2)}`);
  const t0 = Date.now();
  const sealed = await until(async () => (await sim(page)).held.sim, 240000);
  await q2(page, () => window.__questDriver.stop());
  const h1 = await sim(page);
  const sealEvents = (await events(page)).filter((e) => e.type === 'district:sealed');
  check(`${label}: the cab's sweep seals zone 1`, sealed && sealEvents.length === 1 && sealEvents[0].payload.districtIdx === 0 && h1.sealed[0] && !h1.sealed[1], `${h1.simSec.toFixed(1)} s of sim time, ${((Date.now() - t0) / 1000).toFixed(0)} s of browser time`);
  await setHead(page, { ...CAB_HEAD, pitch: -0.12 });
  await seatAt(page, POSE.x, POSE.z, POSE.heading);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdVisuals(false));
  await page.waitForTimeout(2500);
  const dash1 = (await cabState(page)).dash;
  const { png: afterSeal, at: afterAt } = await pinnedShot('cab-after-seal');
  const stillOverlay = (await cabState(page)).cab.overlay;
  check(`${label}: both pictures at one moment of the render clock, nothing over the view`, beforeAt === moment && afterAt === moment && stillOverlay.vignette < 0.01 && stillOverlay.fade === 0, `render clock ${beforeAt} and ${afterAt} (pinned ${moment}), vignette ${stillOverlay.vignette.toFixed(3)}, fade ${stillOverlay.fade}`);
  check(`${label}: the dash's goal after the seal`, dash1.goal.includes('Restore 7 colonies') && dash1.segments[0].sealed && !dash1.segments[1].sealed && !dash1.segments[2].sealed, dash1.goal);
  const [seg1, seg2, seg3] = await boxChange(page, beforeSeal, afterSeal, segBoxes);
  check(`${label}: on screen, the dash's zone segment 1 changes and segment 3 does not`, seg1 >= 60 && seg3 <= 12, `segment changes ${seg1}, ${seg2}, ${seg3}`);
  const [segShare] = await colourShares(page, afterSeal, [segBoxes[0]], [GOLD, TEAL]);
  check(`${label}: on screen, the dash's zone segment 1 is the seal's gold`, segShare[0] >= 0.5 && segShare[1] <= 0.05, `gold ${(segShare[0] * 100).toFixed(0)}%, teal ${(segShare[1] * 100).toFixed(0)}%`);
  const goalPixels = (await changedPixels(page, beforeSeal, afterSeal, 60)).filter((q) => q.x >= goalBox.x0 && q.x <= goalBox.x1 && q.y >= goalBox.y0 && q.y <= goalBox.y1).length;
  const goalSpread = await measure(page, afterSeal, [goalBox]);
  check(`${label}: on screen, the dash's goal line changes ("10" to "7")`, goalPixels >= 100 && goalSpread[0].spread >= 40, `${goalPixels} goal box pixels change, contrast ${goalSpread[0].spread}`);
  const lights1 = await seenLightPixels(page, zones);
  const both = (z) => [...lights0[z]].filter(([k]) => lights1[z].has(k)).map(([, b]) => b);
  const light1 = await boxChange(page, beforeSeal, afterSeal, both(0));
  const light2 = await boxChange(page, beforeSeal, afterSeal, both(1));
  const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  check(`${label}: on screen, zone 1's skyline lights brighten from the cab; zone 2's do not`, light1.length >= 10 && light2.length >= 10 && mean(light1) >= 40 && mean(light2) <= 12, `mean change ${mean(light1).toFixed(0)} (${light1.length}) vs ${mean(light2).toFixed(0)} (${light2.length})`);
  await setHead(page, CAB_HEAD);
}

/**
 * The skyline lights' pixels from the cab, by zone: points on each light mesh that the left eye sees
 * unhidden (nothing more than 0.3 units short of the point, nor of four points 2 pixels round it), as
 * 3-pixel boxes keyed by mesh and point.
 * From the seat the lights are near and their merged meshes wide, so a whole-mesh box would not fit
 * the view; these are the lights' own pixels.
 */
async function seenLightPixels(page, zones) {
  const lights = await q2(page, () => window.__MOUTHLIFE_QUEST__.skylineLights());
  const pts = await q2(page, () => window.__MOUTHLIFE_QUEST__.skylineLightPoints(240));
  const flat = [];
  pts.forEach((list, i) => {
    const cx = (lights[i].min.x + lights[i].max.x) / 2;
    const zi = zones.findIndex((z) => cx >= z.minX && cx < z.maxX);
    if (zi >= 0) list.forEach((p, j) => flat.push({ p, zi, key: `${i}:${j}` }));
  });
  const eyes = await bothEyes(page, flat.map((f) => f.p));
  const ndc = eyes[0].ndc;
  // Each point and four more about 2 pixels round it (across the eye's ray): a germ or a colony that
  // covers any of them would change the point's box, so all five must be unhidden.
  const e = eyes[0].eye;
  const ring = flat.flatMap(({ p }) => {
    const d = { x: p.x - e.x, y: p.y - e.y, z: p.z - e.z };
    const len = Math.hypot(d.x, d.y, d.z);
    const r = { x: -d.z, y: 0, z: d.x };
    const rl = Math.hypot(r.x, r.z) || 1;
    const right = { x: r.x / rl, y: 0, z: r.z / rl };
    const up = { x: right.y * d.z - right.z * d.y, y: right.z * d.x - right.x * d.z, z: right.x * d.y - right.y * d.x };
    const ul = Math.hypot(up.x, up.y, up.z) || 1;
    const k = len * 0.004;
    const at = (a, b) => ({ x: p.x + (right.x * a + (up.x / ul) * b) * k, y: p.y + (right.y * a + (up.y / ul) * b) * k, z: p.z + (right.z * a + (up.z / ul) * b) * k });
    return [p, at(1, 0), at(-1, 0), at(0, 1), at(0, -1)];
  });
  const ringHits = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), ring);
  const hidden = flat.map((_f, k) => ringHits.slice(k * 5, k * 5 + 5).some((h) => h && h.gap > 0.3));
  const out = zones.map(() => new Map());
  const seenPx = new Set();
  flat.forEach((f, k) => {
    const n = ndc[k];
    if (Math.abs(n.x) > 0.97 || Math.abs(n.y) > 0.97 || n.z <= -1 || n.z >= 1) return;
    if (hidden[k]) return;
    const px = toPx(n);
    const cell = `${Math.round(px.x / 3)},${Math.round(px.y / 3)}`;
    if (seenPx.has(cell)) return;
    seenPx.add(cell);
    out[f.zi].set(f.key, box(px, 1));
  });
  return out;
}

/** The aimed zip: the reticle at the far mouth, A zips, the view blinks once and opens there; Y mid-zip; no-aim A. */
async function cabZipChecks(page, label) {
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 6);
  await seatAt(page, NORTH_MOUTH.x, NORTH_MOUTH.z, 0);
  const aimAt = await surface(page, 31.0, 10.5);
  await aimRightAt(page, aimAt);
  const r = (await cabState(page)).reticle;
  check(`${label}: aimed down the north alley, the reticle shows its far mouth`, r?.shown && r.dest.x > FAR_MOUTH.x - 0.5, r ? `${r.reason}, dest ${r.dest ? `(${r.dest.x.toFixed(2)}, ${r.dest.z.toFixed(2)})` : '-'}` : 'none');
  if (!r?.shown) return;
  const png = await shoot(page, 'cab-reticle');
  const destPt = await surface(page, r.dest.x, r.dest.z, 0.06);
  const [destPx] = (await bothEyes(page, [destPt]))[0].ndc.map(toPx);
  const [destHit] = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), [destPt]);
  // The ground ring round the destination: a box on its rim (0.36 units out, toward the eye's right).
  const ringPts = [0, 1, 2, 3].map((k) => ({ x: destPt.x + 0.36 * Math.cos((k * Math.PI) / 2), y: destPt.y, z: destPt.z + 0.36 * Math.sin((k * Math.PI) / 2) }));
  const ringPx = (await bothEyes(page, ringPts))[0].ndc.map(toPx);
  const ringShares = await colourShares(page, png, ringPx.map((q) => box(q, 1)), [TEAL_RETICLE]);
  const ringTeal = ringShares.filter((sh) => sh[0] >= 0.3).length;
  check(`${label}: on screen, the ground ring is drawn round the destination (seen even where the street there is hidden)`, ringTeal >= 2, `${ringTeal}/4 ring points teal at (${destPx.x.toFixed(0)}, ${destPx.y.toFixed(0)}); the eye's first hit toward it: ${destHit ? destHit.name : 'nothing'}`);
  // The marker above it: at least 2° in radius from the seat, a teal star in a teal rim on a dark halo,
  // readable where it overlaps the dash.
  const d = r.drawn;
  const seat = (await cabState(page)).cab.seatEye;
  const angDeg = (Math.atan(d.radius / Math.hypot(d.marker.x - seat.x, d.marker.y - seat.y, d.marker.z - seat.z)) * 180) / Math.PI;
  const [mPx, topPx] = (await bothEyes(page, [d.marker, { ...d.marker, y: d.marker.y + d.radius }]))[0].ndc.map(toPx);
  const rPx = Math.hypot(topPx.x - mPx.x, topPx.y - mPx.y);
  const rings = await reticleRings(page, png, mPx, rPx);
  const dash = (await cabState(page)).dash;
  const dashBox = await eyeBox(page, dash.corners);
  const onDash = mPx.x >= dashBox.x0 && mPx.x <= dashBox.x1 && mPx.y >= dashBox.y0 && mPx.y <= dashBox.y1;
  check(
    `${label}: on screen, the reticle's marker is big and clear: 2° or more, a teal five-point star and rim on a dark halo`,
    d.drawn && angDeg >= 1.99 && rPx >= 10 && rings.star >= 0.6 && rings.rim >= 0.5 && rings.haloLum <= 45 && rings.rimLum - rings.haloLum >= 80,
    `radius ${angDeg.toFixed(2)}° (${rPx.toFixed(1)} px) at (${mPx.x.toFixed(0)}, ${mPx.y.toFixed(0)})${onDash ? ', over the dash' : ''}; star teal ${(rings.star * 100).toFixed(0)}%, rim teal ${(rings.rim * 100).toFixed(0)}%, halo luminance ${rings.haloLum.toFixed(0)} vs rim ${rings.rimLum.toFixed(0)}`,
  );
  const before = await cabState(page);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await press(page, 'right', 'a-button');
  await until(async () => (await cabState(page)).cab.arrivalCount > before.cab.arrivalCount, 5000);
  await page.waitForTimeout(600);
  const after = await cabState(page);
  const ev = (await events(page)).filter((e) => e.type === 'floss:sliced').at(-1);
  const arrivals = after.cab.arrivals.slice(after.cab.arrivals.length - (after.cab.arrivalCount - before.cab.arrivalCount));
  const a = arrivals[0];
  check(
    `${label}: A with the reticle zips, and the cab arrives once at the destination the reticle showed`,
    ev?.payload.zipped && arrivals.length === 1 && a.reason === 'zip' && Math.hypot(a.x - r.dest.x, a.z - r.dest.z) < 1e-3 && Math.hypot(ev.payload.to.x - r.dest.x, ev.payload.to.z - r.dest.z) < 1e-6 && after.input.lastFlossAim && Math.hypot(after.input.lastFlossAim.x - r.aim.x, after.input.lastFlossAim.z - r.aim.z) < 0.3 && after.cab.floss.kept === before.cab.floss.kept + 1 && after.cab.floss.dropped === before.cab.floss.dropped,
    `the press's latched destination kept ${after.cab.floss.kept - before.cab.floss.kept}, dropped ${after.cab.floss.dropped - before.cab.floss.dropped}; arrivals ${JSON.stringify(arrivals)}, zip to ${ev ? `(${ev.payload.to.x.toFixed(3)}, ${ev.payload.to.z.toFixed(3)})` : '-'}, shown (${r.dest.x.toFixed(3)}, ${r.dest.z.toFixed(3)}), press aim ${JSON.stringify(after.input.lastFlossAim)}`,
  );
  const log = after.cab.eyeLog;
  const jump = log.findIndex((e, i) => i > 0 && Math.hypot(e.x - log[i - 1].x, e.z - log[i - 1].z) > 1);
  check(
    `${label}: the seat jumps only on a closed frame after a closed frame was drawn, and the view opens again`,
    jump > 1 && log[jump].level === 1 && log[jump - 1].level === 1 && log.slice(0, jump).every((e, i, arr) => i === 0 || Math.hypot(e.x - arr[i - 1].x, e.z - arr[i - 1].z) < 0.2) && after.cab.blink.phase === 'open' && after.cab.blink.level === 0,
    `jump at frame ${jump} (levels ${log[jump - 1]?.level}, ${log[jump]?.level}); blink now ${after.cab.blink.phase}`,
  );
  check(`${label}: the cab's heading is kept across the zip`, after.cab.heading === before.cab.heading, `${before.cab.heading} -> ${after.cab.heading}`);

  // Y mid-zip: held on the slice, the view closes and stays closed; the head still tracks; Y to the
  // table and back mid-zip; the landing is one arrival.
  await seatAt(page, NORTH_MOUTH.x, NORTH_MOUTH.z, 0);
  await xrFrames(page, 30); // the floss cooldown is over
  await aimRightAt(page, aimAt);
  const r2 = (await cabState(page)).reticle;
  const n0 = (await cabState(page)).cab.arrivalCount;
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdOn('floss:sliced');
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  });
  await press(page, 'right', 'a-button');
  await until(async () => (await sim(page)).held.sim, 5000);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdVisuals(false));
  await xrFrames(page, 20);
  const mid = await cabState(page);
  check(`${label}: mid-zip (sim held), the view is closed`, mid.sim.zipping && mid.cab.blink.phase === 'closed' && mid.cab.blink.level === 1 && mid.cab.overlay.fade === 1, `zipping ${mid.sim.zipping}, blink ${mid.cab.blink.phase} ${mid.cab.blink.level}, fade ${mid.cab.overlay.fade}`);
  const e0 = await bothEyes(page, [{ x: 0, y: 0, z: 0 }]);
  await setHead(page, { ...CAB_HEAD, x: 0.1 });
  const e1 = await bothEyes(page, [{ x: 0, y: 0, z: 0 }]);
  const moved = Math.hypot(e1[0].eye.x - e0[0].eye.x, e1[0].eye.z - e0[0].eye.z) * mid.cab.metresPerUnit;
  check(`${label}: the head still tracks while the view is closed`, Math.abs(moved - 0.1) < 0.005, `the eye moved ${moved.toFixed(4)} m for a 0.1 m head move`);
  await setHead(page, CAB_HEAD);
  await press(page, 'left', 'y-button');
  const atTable = await until(async () => (await cabState(page)).view === 'table', 3000);
  await press(page, 'left', 'y-button');
  const backInCab = await until(async () => (await cabState(page)).view === 'cab', 3000);
  const waiting = await cabState(page);
  check(`${label}: Y mid-zip to the table and back: the cab waits closed until the landing`, atTable && backInCab && waiting.sim.zipping && waiting.cab.blink.phase === 'closed', `table ${atTable}, cab ${backInCab}, zipping ${waiting.sim.zipping}, blink ${waiting.cab.blink.phase}`);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await until(async () => (await cabState(page)).cab.arrivalCount > waiting.cab.arrivalCount, 5000);
  await page.waitForTimeout(800);
  const landed = await cabState(page);
  const arr2 = landed.cab.arrivals.slice(landed.cab.arrivals.length - (landed.cab.arrivalCount - n0));
  check(`${label}: the Y mid-zip landing is one arrival, at the shown destination, view open`, arr2.length === 1 && r2?.dest && Math.hypot(arr2[0].x - r2.dest.x, arr2[0].z - r2.dest.z) < 1e-3 && landed.cab.blink.phase === 'open', `arrivals ${JSON.stringify(arr2)}`);

  // No deliberate aim: no reticle, and A carries no aim point (the smart aim zips from the mouth).
  await seatAt(page, NORTH_MOUTH.x, NORTH_MOUTH.z, 0);
  await xrFrames(page, 30);
  await aimRightUp(page);
  const r3 = (await cabState(page)).reticle;
  const taken0 = (await cabState(page)).input.taken.floss;
  const evN = (await events(page)).filter((e) => e.type === 'floss:sliced').length;
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await press(page, 'right', 'a-button');
  await page.waitForTimeout(800);
  const s3 = await cabState(page);
  const ev3 = (await events(page)).filter((e) => e.type === 'floss:sliced');
  check(`${label}: no aim, no reticle: A takes no aim point to the sim, whose smart aim zips`, r3 && !r3.shown && r3.aim === null && s3.input.taken.floss === taken0 + 1 && s3.input.lastFlossAim === null && ev3.length === evN + 1 && ev3.at(-1).payload.zipped, `reticle ${r3?.reason}, press aim ${JSON.stringify(s3.input.lastFlossAim)}, zipped ${ev3.at(-1)?.payload.zipped}`);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
}

/** Y to the map room and back on the same run, every held control waiting for rest both ways. */
async function cabMapRoomChecks(page, label) {
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 6);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await xrFrames(page, 6);
  // A snap first, so the table must put its own orientation back.
  await padStick(page, 'right', 1, 0);
  await xrFrames(page, 4);
  await padStick(page, 'right', 0, 0);
  await xrFrames(page, 4);
  const s0 = await cabState(page);
  // Hold everything: stick forward, Full, scrub, and a snap flick (which snaps once now).
  await padStick(page, 'left', 0, -1);
  await padButton(page, 'left', 'squeeze', 1);
  await padButton(page, 'right', 'trigger', 1);
  await padStick(page, 'right', 1, 0);
  await xrFrames(page, 10);
  const held = await cabState(page);
  const id0 = held.sessionId;
  const simAt = [];
  const t0 = Date.now();
  simAt.push({ t: 0, s: held.sim.simSec });
  await padButton(page, 'left', 'y-button', 1);
  await xrFrames(page, 3);
  await padButton(page, 'left', 'y-button', 0);
  const reached = await until(async () => {
    const s = await cabState(page);
    simAt.push({ t: (Date.now() - t0) / 1000, s: s.sim.simSec });
    return s.view === 'table';
  }, 4000);
  const t = await cabState(page);
  const p1 = t.sim.probe;
  await page.waitForTimeout(700);
  const t2 = await cabState(page);
  simAt.push({ t: (Date.now() - t0) / 1000, s: t2.sim.simSec });
  const steady = simAt.every((x, i) => i === 0 || x.s >= simAt[i - 1].s);
  const rate = (simAt.at(-1).s - simAt[0].s) / Math.max(0.001, simAt.at(-1).t);
  check(`${label}: Y switches to the table; the table's own orientation is back`, reached && s0.rigYaw !== 0 && t.rigYaw === 0, `rig yaw before ${s0.rigYaw.toFixed(4)}, at the table ${t.rigYaw}`);
  check(`${label}: across the switch the run steps on (sim time continuous), the same session`, steady && rate > 0.3 && t2.sessionId === id0 && t2.sim.running, `sim ${simAt[0].s.toFixed(2)} -> ${simAt.at(-1).s.toFixed(2)} s over ${simAt.at(-1).t.toFixed(2)} s of page time; session ${id0} -> ${t2.sessionId}`);
  check(
    `${label}: at the table, the stick, Full, scrub and snap held from the cab wait for rest`,
    ['move', 'full', 'scrub', 'snap'].every((c) => t2.input.neutralWait.includes(c)) && Math.hypot(t2.sim.probe.x - p1.x, t2.sim.probe.z - p1.z) < 1e-6 && !t2.input.scrubHeld,
    `waiting ${t2.input.neutralWait.join(',')}; moved ${Math.hypot(t2.sim.probe.x - p1.x, t2.sim.probe.z - p1.z).toFixed(4)}`,
  );
  // Let go of everything, push again: it drives at the table.
  await padStick(page, 'left', 0, 0);
  await padButton(page, 'left', 'squeeze', 0);
  await padButton(page, 'right', 'trigger', 0);
  await padStick(page, 'right', 0, 0);
  await xrFrames(page, 4);
  const p2 = (await sim(page)).probe;
  await padStick(page, 'left', 0, -1);
  await page.waitForTimeout(500);
  const p3 = (await sim(page)).probe;
  check(`${label}: once at rest and pushed again, the stick drives at the table`, (await cabState(page)).input.neutralWait.length === 0 && Math.hypot(p3.x - p2.x, p3.z - p2.z) > 0.5, `moved ${Math.hypot(p3.x - p2.x, p3.z - p2.z).toFixed(2)}`);
  // Y back with the stick held: the cab, its heading kept, the stick waiting for rest.
  await padButton(page, 'left', 'y-button', 1);
  await xrFrames(page, 3);
  await padButton(page, 'left', 'y-button', 0);
  const backed = await until(async () => (await cabState(page)).view === 'cab', 4000);
  const c1 = await cabState(page);
  await page.waitForTimeout(600);
  const c2 = await cabState(page);
  check(
    `${label}: Y back to the cab: HYDRA-1's spot, the saved heading, the held stick waiting`,
    backed && c2.cab.heading === held.cab.heading && c2.input.neutralWait.includes('move') && Math.hypot(c2.sim.probe.x - c1.sim.probe.x, c2.sim.probe.z - c1.sim.probe.z) < 1e-6 && Math.hypot(c2.cab.seatEye.x - c2.sim.probe.x, c2.cab.seatEye.z - c2.sim.probe.z) < 1e-6 && c2.sessionId === id0,
    `heading ${held.cab.heading.toFixed(4)} -> ${c2.cab.heading.toFixed(4)}, waiting ${c2.input.neutralWait.join(',')}`,
  );
  await padStick(page, 'left', 0, 0);
  await xrFrames(page, 4);
  const q0 = (await sim(page)).probe;
  await padStick(page, 'left', 0, -1);
  await page.waitForTimeout(500);
  await padStick(page, 'left', 0, 0);
  await xrFrames(page, 10);
  const q1 = (await sim(page)).probe;
  const dir = Math.atan2(q1.z - q0.z, q1.x - q0.x);
  check(`${label}: then the stick drives along the cab's heading again`, Math.hypot(q1.x - q0.x, q1.z - q0.z) > 0.5 && Math.abs(dir - c2.cab.heading) < 0.1, `moved at ${dir.toFixed(3)} rad, heading ${c2.cab.heading.toFixed(3)}`);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
  await shoot(page, 'cab-map-room-back');
}

/** Aurora: up and over its 2.3-high hill at Full; every drawn frame keeps the eye 0.8 m clear of the terrain under the seat. */
async function cabHillChecks(page, label) {
  await pickCity(page, 'world_5');
  await until(async () => (await cabState(page)).view === 'cab' && (await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) === 'world_5', 5000);
  await xrFrames(page, 6);
  await seatAt(page, 58, 10, Math.PI / 2);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await padButton(page, 'left', 'squeeze', 1);
  await padStick(page, 'left', 0, -1);
  const crossed = await until(async () => (await sim(page)).probe.z >= 19, 15000);
  await padStick(page, 'left', 0, 0);
  await padButton(page, 'left', 'squeeze', 0);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
  // The clearance from the eyes as each XR frame drew them (the midpoint of both eye cameras), over the
  // terrain under that midpoint.
  const onHill = (await cabState(page)).cab.drawnEyes.filter((e) => Math.abs(e.x - 58) < 0.5 && e.z >= 10);
  const minClear = Math.min(...onHill.map((e) => e.clearM));
  const top = Math.max(...onHill.map((e) => e.terrainY));
  check(`${label}: Aurora's hill at Full: up and over, the drawn eyes never under 0.8 m over the terrain below them`, crossed && onHill.length > 20 && top > 2.5 && minClear >= 0.8 - 1e-6, `${onHill.length} drawn frames from z ${onHill[0]?.z.toFixed(2)} to ${onHill.at(-1)?.z.toFixed(2)}, terrain top ${top.toFixed(2)}, least clearance ${minClear.toFixed(3)} m`);
  // One frame parked on the steepest part of the climb: no floor or other cab part between the eye and
  // the street just ahead and to either side (the old floor disc sat on the enamel and poked through).
  const zs = Array.from({ length: 37 }, (_v, i) => 10 + i * 0.25);
  const ys = await Promise.all(zs.map((z) => q2(page, ({ z }) => window.__MOUTHLIFE_QUEST__.terrainY(58, z), { z })));
  let steep = 1;
  for (let i = 1; i < zs.length; i++) if (ys[i] - ys[i - 1] > ys[steep] - ys[steep - 1]) steep = i;
  await seatAt(page, 58, zs[steep], Math.PI / 2);
  await xrFrames(page, 6);
  await shoot(page, 'cab-aurora-hill');
  const hs = await cabState(page);
  const seat = hs.cab.seatEye;
  const ground = [];
  for (const side of [-0.5, 0, 0.5]) {
    for (let d = 0.5; d <= 8; d += 0.25) {
      const a = hs.cab.heading + side;
      const x = seat.x + Math.cos(a) * d;
      const z = seat.z + Math.sin(a) * d;
      const y = await q2(page, ({ x, z }) => window.__MOUTHLIFE_QUEST__.terrainY(x, z), { x, z });
      ground.push({ x, y, z });
    }
  }
  const gNdc = (await bothEyes(page, ground))[0].ndc;
  const gHits = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), ground);
  const inView = ground.map((_g, i) => i).filter((i) => Math.abs(gNdc[i].x) < 0.95 && Math.abs(gNdc[i].y) < 0.95 && gNdc[i].z > -1 && gNdc[i].z < 1);
  const byCab = inView.filter((i) => gHits[i]?.cab);
  const seen = inView.filter((i) => !gHits[i]);
  // Only the parts out in front (the nose, the boom and the brush head's collar, and the dash's shelf
  // and sill below the view) may stand in front of the street; never a floor round the seat.
  const FRONT = ['cab-nose', 'cab-boom', 'cab-collar', 'cab-spool', 'cab-dash', 'cab-dash-trim', 'cab-sill', 'cab-sill-trim'];
  const cabNames = [...new Set(byCab.map((i) => gHits[i].name))];
  check(
    `${label}: on Aurora's hill, parked on the steepest climb: no floor in the cab, the street ahead and to the sides seen`,
    inView.length >= 20 && seen.length >= 20 && cabNames.every((n) => FRONT.includes(n)),
    `slope ${(ys[steep] - ys[steep - 1]).toFixed(2)} per 0.25 units at z ${zs[steep]}; ${inView.length} street points in view, ${seen.length} seen, ${byCab.length} behind ${cabNames.join('/') || 'no cab part'}, ${inView.length - seen.length - byCab.length} behind the street itself`,
  );
  await pickCity(page, 'world_1');
  await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) === 'world_1', 5000);
  await xrFrames(page, 6);
}

/** The vignette at rest, at Cruise and at Full from one head pose; the Porthole's still outside; the lean fade. */
async function cabComfortChecks(page, label) {
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  // East from (5, 16): open enamel for over 10 units (the first colony's dome is at x 19, the divider at 30.6).
  await setHead(page, CAB_HEAD);
  await seatAt(page, 5, 16, 0);
  await xrFrames(page, 20);
  const edge = (png) => Promise.all([
    darkShare(page, png, 12, { x0: 0, y0: 0, x1: 96, y1: VIEWPORT.height }),
    darkShare(page, png, 12, { x0: VIEWPORT.width - 96, y0: 0, x1: VIEWPORT.width, y1: VIEWPORT.height }),
  ]).then(([a, b]) => (a + b) / 2);
  /** Freezes the run and the picture as they are (the vignette keeps its strength), for a screenshot. */
  const freeze = (on) => q2(page, (on) => {
    window.__MOUTHLIFE_QUEST__.holdSim(on);
    window.__MOUTHLIFE_QUEST__.holdVisuals(on);
  }, on);
  // The vignette is head-locked: with the head turned 60° and pitched, what it darkens at each point of
  // the screen matches the head-forward case (the edges of the eye's view dark, the centre clear). Each
  // look is taken twice on one frozen frame, with the overlay and without it (test hook hideOverlay), so
  // a pixel's darkening is the overlay's alone, whatever the scene behind; a second, cab-locked overlay
  // would darken the turned looks differently.
  const LOOKS = [
    { name: 'ahead', head: CAB_HEAD },
    { name: 'left-down', head: { ...CAB_HEAD, yaw: (60 * Math.PI) / 180, pitch: -0.55 } },
    { name: 'right-up', head: { ...CAB_HEAD, yaw: (-60 * Math.PI) / 180, pitch: 0.2 } },
  ];
  const W = VIEWPORT.width;
  const H = VIEWPORT.height;
  const REGIONS = {
    left: { x0: 0, y0: 0, x1: 96, y1: H },
    right: { x0: W - 96, y0: 0, x1: W, y1: H },
    top: { x0: 0, y0: 0, x1: W, y1: 60 },
    bottom: { x0: 0, y0: H - 60, x1: W, y1: H },
    centre: { x0: W / 2 - 160, y0: H / 2 - 100, x1: W / 2 + 160, y1: H / 2 + 100 },
  };
  /** Each look's darkening per region (and its difference from ahead's); the head put back ahead after. */
  const looks = async (tag) => {
    const shots = [];
    for (const l of LOOKS) {
      await setHead(page, l.head, 3);
      const on = await shoot(page, `cab-vignette-${tag}-${l.name}`);
      await q2(page, () => window.__MOUTHLIFE_QUEST__.hideOverlay(true));
      await xrFrames(page, 2);
      const off = await page.locator('#quest-canvas').screenshot({ type: 'png' });
      await q2(page, () => window.__MOUTHLIFE_QUEST__.hideOverlay(false));
      await xrFrames(page, 2);
      shots.push({ on, off });
    }
    await setHead(page, CAB_HEAD, 3);
    const per = await overlayDarkening(page, shots, Object.values(REGIONS));
    return Object.fromEntries(LOOKS.map((l, j) => [l.name, Object.fromEntries(Object.keys(REGIONS).map((k, i) => [k, per[j][i]]))]));
  };
  const fmt = (p, first) => Object.entries(p).map(([k, v]) => `${k} ${(v.dark * 100).toFixed(0)}%${first ? '' : ` (±${(v.diff * 100).toFixed(1)}% over ${v.n} px)`}`).join(' ');
  const rest = await cabState(page);
  const restDark = await edge(await shoot(page, 'cab-comfort-rest'));
  await padStick(page, 'left', 0, -1);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await page.waitForTimeout(900);
  await freeze(true);
  await xrFrames(page, 3);
  const cruise = await cabState(page);
  const cruiseDark = await edge(await shoot(page, 'cab-comfort-cruise'));
  const cruiseLooks = await looks('cruise');
  const cruiseAfter = await cabState(page);
  await padButton(page, 'left', 'squeeze', 1);
  await freeze(false);
  await page.waitForTimeout(600);
  await freeze(true);
  await xrFrames(page, 3);
  const full = await cabState(page);
  const fullDark = await edge(await shoot(page, 'cab-comfort-full'));
  const fullLooks = await looks('full');
  const fullAfter = await cabState(page);
  await padStick(page, 'left', 0, 0);
  await padButton(page, 'left', 'squeeze', 0);
  await freeze(false);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
  check(
    `${label}: the vignette: none at rest, medium at Cruise, tighter at Full (and darker edges on screen)`,
    rest.cab.overlay.vignette < 0.01 && Math.abs(cruise.cab.overlay.vignette - 0.5) < 0.08 && full.cab.overlay.vignette > 0.75 && full.cab.overlay.innerDeg < cruise.cab.overlay.innerDeg && restDark < cruiseDark && cruiseDark < fullDark,
    `strength ${rest.cab.overlay.vignette.toFixed(2)} / ${cruise.cab.overlay.vignette.toFixed(2)} / ${full.cab.overlay.vignette.toFixed(2)}, clear ${cruise.cab.overlay.innerDeg.toFixed(0)}° / ${full.cab.overlay.innerDeg.toFixed(0)}°, dark edge share ${(restDark * 100).toFixed(0)}% / ${(cruiseDark * 100).toFixed(0)}% / ${(fullDark * 100).toFixed(0)}%; HYDRA-1 at x ${cruise.sim.probe.x.toFixed(1)} then ${full.sim.probe.x.toFixed(1)}`,
  );
  for (const [tier, set, a, b] of [['Cruise', cruiseLooks, cruise, cruiseAfter], ['Full', fullLooks, full, fullAfter]]) {
    const ahead = set.ahead;
    // Per pixel, within 6% darkening: an 8-bit step is 2.5% at the darkest pixels measured, and a
    // second, cab-locked vignette would add its own darkening, over 25% at the edges even at Cruise.
    // Every region compares at least 500 pixels except the top strip, which in the head-forward look is
    // mostly the dark roof ring and night sky (too dark to measure); it is held to the same 6% where
    // 50 or more pixels compare.
    const same = LOOKS.slice(1).every((l) => Object.entries(set[l.name]).every(([k, v]) => (k === 'top' ? v.n < 50 || v.diff <= 0.06 : v.n >= 500 && v.diff <= 0.06)));
    check(
      `${label}: at ${tier}, the vignette with the head turned 60° and pitched matches head-forward (edges dark, centre clear)`,
      same && ahead.left.dark >= 0.2 && ahead.right.dark >= 0.2 && Math.abs(ahead.left.dark - ahead.right.dark) <= 0.1 && ahead.centre.dark <= 0.02 && Math.abs(a.cab.overlay.vignette - b.cab.overlay.vignette) < 1e-9,
      `${LOOKS.map((l, j) => `${l.name}: ${fmt(set[l.name], j === 0)}`).join('; ')}; strength ${a.cab.overlay.vignette.toFixed(2)}`,
    );
  }
  await xrFrames(page, 30);
  const stopped = await cabState(page);
  check(`${label}: held (or paused, or finished), the run is at rest and the vignette goes`, stopped.cab.overlay.vignette < 0.05, `strength ${stopped.cab.overlay.vignette.toFixed(3)}`);

  // The Porthole: outside its window nothing changes while driving; through it, the street moves.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ glass: 'porthole' }));
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  await xrFrames(page, 6);
  const still = await shoot(page, 'cab-porthole');
  const centre = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabToWorld([{ x: 0, y: -Math.sin((15 * Math.PI) / 180) * 0.62, z: -Math.cos((15 * Math.PI) / 180) * 0.62 }]));
  const [cPx] = (await bothEyes(page, centre))[0].ndc.map(toPx);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await padStick(page, 'left', 0, -1);
  await page.waitForTimeout(800);
  const moving = await shoot(page, 'cab-porthole-driving');
  const pv = await cabState(page);
  await padStick(page, 'left', 0, 0);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
  const outside = [{ x0: 0, y0: 0, x1: 160, y1: 110 }, { x0: VIEWPORT.width - 160, y0: 0, x1: VIEWPORT.width, y1: 110 }, { x0: 0, y0: VIEWPORT.height - 90, x1: 140, y1: VIEWPORT.height }];
  const outMax = await maxChange(page, still, moving, outside);
  const inside = await boxChange(page, still, moving, [{ x0: cPx.x - 50, y0: cPx.y - 120, x1: cPx.x + 50, y1: cPx.y - 50 }]);
  check(`${label}: the Porthole: no vignette, nothing outside the window changes while driving, the street through it does`, pv.cab.glass === 'porthole' && pv.cab.overlay.vignette === 0 && outMax.every((m) => m <= 6) && inside[0] >= 15, `outside max change ${outMax.join(', ')}; inside change ${inside[0]}; window centre (${cPx.x.toFixed(0)}, ${cPx.y.toFixed(0)})`);
  // The reticle in the Porthole: drawn when its destination (and the marker) is inside the window,
  // hidden when it is outside (it would otherwise draw on the pod's wall).
  await seatAt(page, NORTH_MOUTH.x, NORTH_MOUTH.z, 0);
  await xrFrames(page, 30);
  const farAim = await surface(page, 31.0, 10.5);
  await aimRightAt(page, farAim);
  const pIn = (await cabState(page)).reticle;
  const pInPng = await shoot(page, 'cab-porthole-reticle');
  const pInPx = pIn?.drawn.drawn ? (await bothEyes(page, [pIn.drawn.marker]))[0].ndc.map(toPx)[0] : null;
  const [pInTeal] = pInPx ? await colourShares(page, pInPng, [box(pInPx, 1)], [TEAL_RETICLE]) : [[0]];
  check(
    `${label}: the Porthole: a destination inside the window shows the reticle there`,
    pIn?.shown && pIn.drawn.drawn && pIn.drawn.porthole <= 22.5 && pInTeal[0] >= 0.5,
    pIn ? `${pIn.reason}, ${pIn.drawn.porthole?.toFixed(1)}° off the window's axis, teal ${(pInTeal[0] * 100).toFixed(0)}% at the marker` : 'none',
  );
  await seatAt(page, NORTH_MOUTH.x, NORTH_MOUTH.z, -0.65);
  await xrFrames(page, 6);
  await aimRightAt(page, farAim);
  const pOut = (await cabState(page)).reticle;
  const pOutPng = await shoot(page, 'cab-porthole-reticle-outside');
  // Where it would be: the ground ring at the destination and the marker above it.
  const seatO = (await cabState(page)).cab.seatEye;
  const gO = pOut?.dest ? await surface(page, pOut.dest.x, pOut.dest.z, 0.06) : null;
  const sizeO = gO ? Math.max(0.12, Math.hypot(gO.x - seatO.x, gO.y - seatO.y, gO.z - seatO.z) * Math.tan((2 * Math.PI) / 180)) : 0;
  const wouldPx = gO ? (await bothEyes(page, [gO, { ...gO, y: gO.y + sizeO * 2.8 }]))[0].ndc.map(toPx) : [];
  const wouldIn = wouldPx.filter((q) => q.x >= 0 && q.x < VIEWPORT.width && q.y >= 0 && q.y < VIEWPORT.height);
  const wouldTeal = wouldIn.length ? await colourShares(page, pOutPng, wouldIn.map((q) => box(q, 4)), [TEAL_RETICLE]) : [];
  check(
    `${label}: the Porthole: a destination outside the window hides the reticle (none on the pod's wall)`,
    pOut?.shown && pOut.dest && !pOut.drawn.drawn && pOut.drawn.porthole > 22.5 && wouldIn.length >= 1 && wouldTeal.every((sh) => sh[0] === 0),
    pOut ? `${pOut.reason}, ${pOut.drawn.porthole?.toFixed(1)}° off the window's axis, drawn ${pOut.drawn.drawn}; teal where it would be ${wouldTeal.map((sh) => `${(sh[0] * 100).toFixed(0)}%`).join(', ') || 'off screen'}` : 'none',
  );
  await aimRightUp(page);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ glass: 'canopy' }));

  // Leaning out of the seat: nothing at 0.38 m, fading just past 0.4 m, closed by 0.55 m.
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  const lean = async (x) => {
    await setHead(page, { ...CAB_HEAD, x }, 6);
    return cabState(page);
  };
  const l1 = await lean(0.38);
  const l2 = await lean(0.43);
  const l3 = await lean(0.7);
  const dark = await darkShare(page, await shoot(page, 'cab-lean-out'), 12);
  await setHead(page, CAB_HEAD, 6);
  check(
    `${label}: the lean fade: none at 0.38 m, partly closed at 0.43 m, closed at 0.7 m`,
    Math.abs(l1.cab.lean - 0.38) < 1e-3 && l1.cab.overlay.fade === 0 && l2.cab.overlay.fade > 0 && l2.cab.overlay.fade < 1 && l3.cab.overlay.fade === 1 && dark > 0.97,
    `fade ${l1.cab.overlay.fade.toFixed(2)} / ${l2.cab.overlay.fade.toFixed(2)} / ${l3.cab.overlay.fade.toFixed(2)}; ${(dark * 100).toFixed(1)}% of the picture dark`,
  );
}

/** The dash's goal line, wrapped in German and in Japanese: its drawn glyphs at least 14 mm (caps) and 18 mm (CJK). */
async function cabDashTextChecks(page, label) {
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  for (const lang of ['de', 'ja']) {
    await q2(page, (l) => window.__MOUTHLIFE_QUEST__.setLanguage(l), lang);
    await xrFrames(page, 12);
    const d = (await cabState(page)).dash;
    const g = d.glyphs;
    const inkMm = g.inkRows.map((r) => ((r.bottom - r.top + 1) / g.pxPerMetre) * 1000);
    const cjk = lang === 'ja';
    check(
      `${label}: the dash in ${lang}: ${d.lines.length} line(s) at ${d.fontPx}px, ${cjk ? 'CJK' : 'caps'} at least ${cjk ? 18 : 14} mm, fitted and not cut`,
      d.lines.length >= (cjk ? 1 : 2) && (cjk ? g.cjkMm >= 18 : g.capMm >= 14) && inkMm.every((m) => m >= (cjk ? 18 : 14)) && d.widestPx <= d.maxPx && !d.overflow && d.lines.join('').replace(/\s/g, '') === d.goal.replace(/\s/g, ''),
      `"${d.goal}": caps ${g.capMm.toFixed(1)} mm, CJK ${g.cjkMm.toFixed(1)} mm, drawn line heights ${inkMm.map((m) => m.toFixed(1)).join(', ')} mm, widest ${Math.round(d.widestPx)} of ${d.maxPx}px`,
    );
    if (lang === 'de') {
      await setHead(page, { ...CAB_HEAD, pitch: -0.36 }, 6);
      await shoot(page, 'cab-dash-closeup');
      await setHead(page, CAB_HEAD, 4);
    }
  }
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setLanguage('en'));
  await xrFrames(page, 6);
}

/** The cab, in the preview and then in an emulated VR session (dev and the test build, normal motion). */
async function cabRounds(page, label) {
  if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: page ready`))) return;
  const st = await cabState(page);
  check(`${label}: a normal-motion page starts in the cab`, st.view === 'cab' && !!st.cab && Math.hypot(st.cab.seatEye.x - TORONTO_START.x, st.cab.seatEye.z - TORONTO_START.z) < 1e-6, `view ${st.view}`);
  await previewCabKeys(page, `${label} preview keys`);
  // A city with no skyline drawing, from the cab.
  await pickCity(page, 'future_city');
  await settle(page, 8);
  const noArt = await picture(page);
  await shoot(page, 'cab-no-art-city');
  check(`${label}: the no-art city from the cab draws (many colours)`, (await cabState(page)).view === 'cab' && noArt.colours >= 8, `${noArt.colours} coarse colours`);
  await pickCity(page, 'world_1');
  await settle(page, 6);

  await setHead(page, CAB_HEAD, 0);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await settle(page, 6);
  const start = await hook(page);
  await page.locator('#quest-enter-vr').click();
  const ok = await waitFor(page, (n) => window.__MOUTHLIFE_QUEST__.presenting && window.__MOUTHLIFE_QUEST__.xrFrames > n + 10, start.xrFrames, `${label} VR: session presents`);
  if (!ok) return;
  check(`${label} VR: session presents in the cab, stereo`, (await hook(page)).xrViews === 2 && (await cabState(page)).view === 'cab');
  await cabParkedChecks(page, `${label} VR parked`);
  await cabSteeringChecks(page, `${label} VR steering`);
  await cabZipChecks(page, `${label} VR zip`);
  await cabMapRoomChecks(page, `${label} VR map room`);
  await cabComfortChecks(page, `${label} VR comfort`);
  await cabDashTextChecks(page, `${label} VR dash`);
  await cabHillChecks(page, `${label} VR hill`);
  await cabSealChecks(page, `${label} VR seal`);
  await q2(page, () => window.__questDriver?.stop());
  // The table after Y (the screenshot the report asks for), then out of the session.
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'table', 3000);
  await xrFrames(page, 20);
  await shoot(page, 'table-after-y');
  await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
  const ended = await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} VR: session ends`);
  check(`${label} VR: session ends, no error recorded`, ended && (await hook(page)).lastError === null, String((await hook(page)).lastError));
}

/**
 * The published build, no hook, normal motion: it starts in the cab (a picture unlike the table's at
 * Reduce Motion), W changes the view far more than idle frames do, and M goes to the table.
 */
async function distCockpitRound(browser, url, label) {
  const still = await openPage(browser, url, { still: true });
  await still.page.waitForTimeout(2500);
  const tablePng = await shoot(still.page, 'dist-table');
  checkClean(`${label} (table page)`, still.errors, still.offDevice);
  await still.ctx.close();
  const { ctx, page, errors, offDevice } = await openPage(browser, url);
  await page.waitForTimeout(2500);
  const cabPng = await shoot(page, 'dist-cab');
  const regions = [];
  for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 4; gx++) regions.push({ x0: (gx * VIEWPORT.width) / 4, y0: (gy * VIEWPORT.height) / 3, x1: ((gx + 1) * VIEWPORT.width) / 4, y1: ((gy + 1) * VIEWPORT.height) / 3 });
  const differ = await boxChange(page, tablePng, cabPng, regions);
  check(`${label}: a normal-motion page opens in the cab, not at the table`, median(differ) >= 25, `region changes from the table's picture ${differ.join(', ')}`);
  await page.locator('#quest-canvas').click({ position: { x: 480, y: 300 } });
  const idleA = await shoot(page, 'dist-cab-idle-a');
  await page.waitForTimeout(700);
  const idleB = await shoot(page, 'dist-cab-idle-b');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(700);
  const driveB = await shoot(page, 'dist-cab-driving');
  await page.keyboard.up('KeyW');
  const idle = (await changedPixels(page, idleA, idleB, 60)).length;
  const drive = (await changedPixels(page, idleB, driveB, 60)).length;
  check(`${label}: W drives the cab: the view changes far more than in idle frames`, drive >= VIEWPORT.width * VIEWPORT.height * 0.08 && drive >= idle * 3, `${drive} pixels change driving vs ${idle} idle`);
  await page.keyboard.press('KeyM');
  await page.waitForTimeout(1500);
  await checkPicture(page, `${label}: M goes to the table`);
  checkClean(label, errors, offDevice);
  await ctx.close();
}

function checkClean(label, errors, offDevice) {
  check(`${label}: no console or page errors`, errors.length === 0, errors.join(' | '));
  check(`${label}: no requests leave the device`, offDevice.length === 0, offDevice.join(' '));
}

async function runDev(browser, url) {
  {
    // Still (Reduce Motion): the city starts at the table, whose picture this round checks (Q3a: a
    // normal-motion page starts in the cab; the cockpit rounds below check that).
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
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
    await thrownFrameRound(page, 'preview');
    checkClean('preview', errors, offDevice);
    await ctx.close();
  }
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'cities: preview draws');
    await cityRounds(page, 'cities', CITY_IDS);
    await viewRounds(page, 'Toronto');
    checkClean('cities and views', errors, offDevice);
    await ctx.close();
  }
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'keyboard: preview draws');
    await keyboardRound(page, 'keyboard');
    checkClean('keyboard', errors, offDevice);
    await ctx.close();
  }
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, `${url}?iwer=1`, { still: true });
    await emulatedRounds(page, 'IWER');
    checkClean('IWER', errors, offDevice);
    await ctx.close();
  }
  {
    // Q3a: normal motion, so the city starts in HYDRA-1's cab.
    const { ctx, page, errors, offDevice } = await openPage(browser, `${url}?iwer=1`);
    await cabRounds(page, 'cab');
    checkClean('cab', errors, offDevice);
    await ctx.close();
  }
}

async function runDist(browser, url) {
  checkBuildFiles(join(ROOT, BUILD.dir), { hookExpected: false });
  // Still: the table's picture and the picker (a normal-motion page starts in the cab: distCockpitRound).
  const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
  await page.waitForTimeout(2500);
  check('dist: test hook is not in the page', await page.evaluate(() => window.__MOUTHLIFE_QUEST__ === undefined));
  await checkPicture(page, 'dist');
  const status = await page.locator('#quest-status').textContent();
  check('dist: status line filled in', Boolean(status && status.length > 0), status ?? '');
  await distCityRounds(page, 'dist');
  checkClean('dist', errors, offDevice);
  await ctx.close();
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    await page.waitForTimeout(2500);
    await distKeyboardRound(page, 'dist keyboard');
    checkClean('dist keyboard', errors, offDevice);
    await ctx.close();
  }
  await distCockpitRound(browser, url, 'dist cockpit');
}

async function runDistTest(browser, url) {
  checkBuildFiles(join(ROOT, BUILD.dir), { hookExpected: true });
  {
    // Still: the table's picture (normal motion starts in the cab: the cockpit rounds check that).
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    if (await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'dist-test: preview draws frames')) {
      check('dist-test: preview draws frames', true);
    }
    await checkPicture(page, 'dist-test');
    await contextLossRound(page, 'dist-test');
    await thrownFrameRound(page, 'dist-test');
    checkClean('dist-test preview', errors, offDevice);
    await ctx.close();
  }
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'dist-test cities: preview draws');
    await cityRounds(page, 'dist-test cities', CITY_IDS);
    await viewRounds(page, 'dist-test Toronto');
    checkClean('dist-test cities and views', errors, offDevice);
    await ctx.close();
  }
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'dist-test keyboard: preview draws');
    await keyboardRound(page, 'dist-test keyboard');
    checkClean('dist-test keyboard', errors, offDevice);
    await ctx.close();
  }
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { injectIwer: true, still: true });
    await emulatedRounds(page, 'dist-test IWER');
    checkClean('dist-test IWER', errors, offDevice);
    await ctx.close();
  }
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { injectIwer: true });
    await cabRounds(page, 'dist-test cab');
    checkClean('dist-test cab', errors, offDevice);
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
