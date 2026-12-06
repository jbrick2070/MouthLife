// Browser smoke check for MouthLife for Quest (slices Q0 and Q1, docs/quest-plan.md §3.5). Not part of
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
    const at = await project(page, base);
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
  // A seated player looking down at the table's middle (the page starts on Toronto).
  await page.evaluate(({ height, pitch }) => {
    const d = window.__MOUTHLIFE_IWER__;
    d.position.set(0, height, 0);
    d.quaternion.set(Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2));
  }, SEATED);
  const previewCalls = await page.evaluate(() => window.__MOUTHLIFE_QUEST__.previewCalls);
  await sessionRound(page, {
    mode: 'immersive-vr',
    button: '#quest-enter-vr',
    exitLabel: 'Exit VR',
    enterLabel: 'Enter VR',
    label: `${label} VR`,
    inSession: () => vrCityChecks(page, `${label} VR Toronto`, previewCalls),
  });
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
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'cities: preview draws');
    await cityRounds(page, 'cities', CITY_IDS);
    await viewRounds(page, 'Toronto');
    checkClean('cities and views', errors, offDevice);
    await ctx.close();
  }
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, `${url}?iwer=1`, { still: true });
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
  await distCityRounds(page, 'dist');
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
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'dist-test cities: preview draws');
    await cityRounds(page, 'dist-test cities', CITY_IDS);
    await viewRounds(page, 'dist-test Toronto');
    checkClean('dist-test cities and views', errors, offDevice);
    await ctx.close();
  }
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { injectIwer: true, still: true });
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
