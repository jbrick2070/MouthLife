// Browser smoke check for MouthLife for Quest (slices Q0, Q1 and Q2, docs/quest-plan.md §3.5). Not part of
// `npm test`: it needs Playwright, which is not a dependency of the game (see the top of
// scripts/ms-store/browser.mjs).
//
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/quest/smoke.mjs              # dev server
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/quest/smoke.mjs --dist       # dist-quest/ (npm run build:quest)
//   PLAYWRIGHT_DIR=/tmp/pw node scripts/quest/smoke.mjs --dist-test  # dist-quest-test/ (npm run build:quest:test)
//   ... --shots <dir>                                                # also save screenshots there
//   ... --jobs 2                                                     # the same rounds, shared out: the GPU and 2 more browsers
//   ... --only iwer,q3c --jobs 2                                     # a task's groups together
//
// --jobs (dev and --dist-test) gives every round its own process, page and browser, and takes the cab's one
// long VR session apart into its steps (CAB_STEPS: the one list both ways of running read). The rounds of
// GPU_ROUNDS run on this Mac's GPU, one at a time; the others share --jobs software-WebGL browsers, each
// held to its share of the processor (one browser alone takes ten cores, half of it overhead). The parent
// merges what the rounds read, runs the end-of-run budget checks itself, and fails if a round did not
// finish or a check named in smokeChecks.json did not run. A round that failed is run once more, alone and
// in software, the reference (a round of FRAME_ROUNDS on the GPU): only that result counts, and the verdict names the round. Without --jobs
// nothing is split and everything is drawn in software: the last run before a push is that one.
//
// Dev: the preview draws with no console or page errors and survives a lost WebGL context; with
// `?iwer=1` an emulated Quest 3 starts a VR session, renders stereo frames, ends, and the preview
// resumes at the window's new size (the window is resized mid-session); passthrough the same.
// Dist: the published build. Its files are only the expected ones (no IWER, web manifest, test hook or
// anything from public/; the offline worker is its own), and the page loads and draws.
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
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHomeRounds } from './homeRounds.mjs';
import { burstFrames, burstRun } from './frameBurst.mjs';
import { maxReversalsInWindow } from './flashWindow.mjs';
import { loadPlaywright, ROOT } from '../ms-store/browser.mjs';
import { ALLOWED_QUEST_FILES, TEXT_FILE } from './allowedFiles.mjs';

const RUN = process.argv.includes('--dist-test') ? 'dist-test' : process.argv.includes('--dist') ? 'dist' : 'dev';
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
/** `--only cab` or `--only iwer`: the dev run's cab or IWER block alone (for working on one; a full run is the check). */
let ONLY = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
/** `--jobs 2`: share the rounds out, that many software browsers beside the GPU's. 0: one after another in one browser. */
const JOBS = process.argv.includes('--jobs') ? Number(process.argv[process.argv.indexOf('--jobs') + 1]) : 0;
/** A `--jobs` child's own round, its parent's server, and where it writes what it read. Never typed by hand. */
const UNIT = process.argv.includes('--unit') ? process.argv[process.argv.indexOf('--unit') + 1] : null;
const UNIT_URL = process.argv.includes('--unit-url') ? process.argv[process.argv.indexOf('--unit-url') + 1] : null;
const UNIT_OUT = process.argv.includes('--unit-out') ? process.argv[process.argv.indexOf('--unit-out') + 1] : null;
/**
 * The built run has no blocks of its own: there `--only` picks whole rounds by name, "cab" for all of the cab's,
 * "street" for "cab:street" and so on. It needs --jobs, and a name that picks nothing is an error.
 */
const PICK = RUN === 'dist-test' && ONLY ? ONLY.split(',') : null;
if (PICK) ONLY = null;
const PICK_NAMES = { life: 'sky life', body: 'shell', g3: 'G3' };
const picks = (name, id) => id === name || id.startsWith(`${name}:`) || id === `cab:${PICK_NAMES[name] ?? name}`;
/** `--rounds cab:street,q3c` (with --jobs): only those rounds of the run, to look at a fix. Never the check. */
const ROUNDS = process.argv.includes('--rounds') ? process.argv[process.argv.indexOf('--rounds') + 1].split(',') : null;
/**
 * The name of every check a whole run makes, by run, and each round's seconds (the longest starts first).
 * A whole run fails if a name here was not checked. `--write-checks` adds a passing run's new names and
 * never takes one out: that is done by hand, with the reason in the commit.
 */
const CHECKS_FILE = join(dirname(fileURLToPath(import.meta.url)), 'smokeChecks.json');
const BUILD = { dist: { dir: 'dist-quest', mode: 'quest', npm: 'build:quest' }, 'dist-test': { dir: 'dist-quest-test', mode: 'quest-test', npm: 'build:quest:test' } }[RUN];
/** A `--jobs` child whose round runs on the GPU (GPU_ROUNDS). */
const ON_GPU = process.argv.includes('--unit-gpu');
const CHROMIUM_ARGS = ['--mute-audio', '--disable-audio-output', ...(ON_GPU ? ['--use-angle=metal'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--ignore-gpu-blocklist'];
/**
 * The rounds that make every check on this Mac's GPU as they do in software (the same thresholds, the same
 * counts), in a fraction of the time. A round joins after three passes there and one in software on the
 * same commit; one that then fails there and passes in software leaves. The others need software: they
 * compare a frame with itself or with a stored picture, or read single pixels at an edge. The two budget
 * rounds stay there too: the GPU's quick frames catch fewer effects alive at once, and read a peak up to
 * ten calls too low.
 */
const GPU_ROUNDS = new Set(['long', 'files', 'preview', 'cities', 'keyboard', 'tune', 'prewarm', 'flight', 'hands', ...['graphics', 'parked', 'paint', 'shell', 'lamps', 'controls', 'steering', 'map room', 'dash', 'hill', 'gum', 'sky', 'haze', 'trough', 'sky life'].map((s) => `cab:${s}`)]);
/**
 * Rounds that count how often the brightness turns within a second. Software draws six or seven frames in that
 * second, too few to see it, so they run on the GPU, and alone there when they fail.
 */
const FRAME_ROUNDS = new Set(['vg5']);
/** Rounds timed by the wall clock that a shared machine spoils: they run last, one at a time, in software with every core. */
const ALONE_ROUNDS = new Set(['cab:comfort']);
const VIEWPORT = { width: 960, height: 600 };
const RESIZED = { width: 800, height: 500 };
const IWER_UMD = join(ROOT, 'node_modules/iwer/build/iwer.min.js');

/** The picker's cities in dev and test builds: the registry's nine, then the made-up future city. */
const CITY_IDS = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5', 'pulp_rescue', 'world_6', 'world_8', 'world_7', 'future_city'];

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

/** While a parent asks which rounds a run has: their ids, and nothing runs. */
let listing = null;
/** The rounds this process ran to their end, with their seconds. */
const unitsRun = [];
/** One round: run here, or only named for a `--jobs` parent, or left to another child. */
async function unit(id, run) {
  if (listing) {
    listing.push(id);
    return;
  }
  if (UNIT && UNIT !== id) return;
  const t0 = performance.now();
  await run();
  unitsRun.push({ id, sec: (performance.now() - t0) / 1000 });
}

/** A round no whole run makes: only when asked for by its name (`--dist-test --only long --jobs 1`). */
async function askedUnit(id, run) {
  if (UNIT === id || PICK?.includes(id)) await unit(id, run);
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

/** Starts `vite` (dev, with file watching & HMR off so external .claude/worktrees jobs cannot reload pages) or `vite preview` (a build) on a free local port. */
async function startServer() {
  const port = await freePort();
  // The dev server serves quest.html as it is; a build writes it as index.html (vite.config.ts).
  const url = `http://127.0.0.1:${port}/${BUILD ? '' : 'quest.html'}`;
  if (!BUILD) {
    const { createServer: createViteServer } = await import('vite');
    const srv = await createViteServer({
      root: ROOT,
      mode: 'quest',
      logLevel: 'silent',
      server: {
        host: '127.0.0.1',
        port,
        strictPort: true,
        hmr: false,
        watch: null,
      },
    });
    await srv.listen();
    return { url, stop: () => srv.close() };
  }
  const args = ['preview', '--mode', BUILD.mode, '--host', '127.0.0.1', '--port', String(port), '--strictPort'];
  const child = spawn(join(ROOT, 'node_modules/.bin/vite'), args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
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

/** J3: In-page audio-node counter installed before app scripts load (OscillatorNode + AudioBufferSourceNode). */
function SPY_AUDIO_NODES() {
  const stats = { started: 0, ended: 0, live: 0, peak: 0 };
  window.__MOUTHLIFE_AUDIO_NODES__ = stats;
  const wrapCreator = (proto, name) => {
    const orig = proto && proto[name];
    if (typeof orig !== 'function') return;
    proto[name] = function (...args) {
      const node = orig.apply(this, args);
      if (node && typeof node.start === 'function') {
        const origStart = node.start;
        let counted = false;
        let ended = false;
        const onEnd = () => {
          if (counted && !ended) {
            ended = true;
            stats.ended++;
            stats.live = Math.max(0, stats.started - stats.ended);
          }
        };
        node.start = function (...sArgs) {
          if (!counted) {
            counted = true;
            stats.started++;
            stats.live = stats.started - stats.ended;
            if (stats.live > stats.peak) stats.peak = stats.live;
            if (typeof node.addEventListener === 'function') node.addEventListener('ended', onEnd, { once: true });
          }
          return origStart.apply(this, sArgs);
        };
      }
      return node;
    };
  };
  for (const Ctor of [window.AudioContext, window.webkitAudioContext]) {
    if (Ctor?.prototype) {
      wrapCreator(Ctor.prototype, 'createOscillator');
      wrapCreator(Ctor.prototype, 'createBufferSource');
    }
  }
}

/** Opens a page that records every console error, page error and off-device request. */
async function openPage(browser, url, { injectIwer = false, still = false, spyLayer = false, spyGl = false, spyAudio = false, spyAudioNodes = false, home = false, prologue = false } = {}) {
  // H2/H3: non-Home/non-Prologue test rounds append ?start=city; home rounds append ?start=home; release builds ignore ?start.
  if (RUN !== 'dist' && !prologue && !/[?&]start=/.test(url)) {
    const startVal = home ? 'home' : 'city';
    url = `${url}${url.includes('?') ? '&' : '?'}start=${startVal}`;
  }
  // `still`: Reduce Motion, so the skyline rests and the shaders' motion clock stops (pictures repeat).
  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1, serviceWorkers: 'block', reducedMotion: still ? 'reduce' : 'no-preference' });
  const page = await ctx.newPage();
  // Q3b: a spy on XRWebGLLayer, to see the framebuffer scale each session's layer is made with.
  if (spyLayer) await page.addInitScript(SPY_XR_LAYER);
  // G1.1: a spy on the WebGL2 context's program links and first texture uploads.
  if (spyGl) await page.addInitScript(SPY_GL);
  // G4.1: a spy on AudioContext.prototype.createStereoPanner so desk checks read real panner values.
  if (spyAudio) await page.addInitScript(SPY_AUDIO);
  // J3: count live OscillatorNode / AudioBufferSourceNode instances before page scripts load.
  if (spyAudioNodes) await page.addInitScript(SPY_AUDIO_NODES);
  if (injectIwer) {
    await page.addInitScript({ path: IWER_UMD });
    await page.addInitScript(INSTALL_IWER);
  }
  const errors = [];
  const offDevice = [];
  const musicRequests = [];
  page.on('console', (m) => {
    // WebGL reports a failed draw (a shader or texture mismatch) as a warning, not an error.
    if (m.type() === 'error' || /GL_INVALID|WebGL:/.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
  const origin = new URL(url).origin;
  page.on('request', (r) => {
    const u = r.url();
    if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) offDevice.push(u);
    if (/\/music\/|\.(m4a|mp3|aac|wav|ogg)(\?|$)/i.test(u)) {
      musicRequests.push(u);
      errors.push(`unexpected recording request: ${u}`);
    }
  });
  await page.goto(url);
  return { ctx, page, errors, offDevice, musicRequests };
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

/** Opens the Options drawer only when `#quest-settings` is currently hidden. */
async function openOptions(page) {
  const btn = page.locator('#quest-options');
  if ((await btn.count()) === 0) return;
  const state = await page.evaluate(() => ({
    hidden: Boolean(document.getElementById('quest-settings')?.hidden),
    presenting: Boolean(window.__MOUTHLIFE_QUEST__?.presenting),
  }));
  if (!state.hidden) return;
  // While IWER presents, its runtime overlay covers the page coordinates; dispatch click directly in VR,
  // and keep real pointer click hit-testing outside VR.
  if (state.presenting) await btn.dispatchEvent('click');
  else await btn.click();
}

/** Closes the Options drawer when `#quest-settings` is currently visible. */
async function closeOptions(page) {
  const btn = page.locator('#quest-options');
  if ((await btn.count()) === 0) return;
  const state = await page.evaluate(() => ({
    hidden: Boolean(document.getElementById('quest-settings')?.hidden),
    presenting: Boolean(window.__MOUTHLIFE_QUEST__?.presenting),
  }));
  if (state.hidden) return;
  if (state.presenting) await btn.dispatchEvent('click');
  else await btn.click();
}

/** The picker must take the pointer (the bar around it lets it through to the canvas). */
async function checkPickerTakesPointer(page, label) {
  await openOptions(page);
  const takes = await page.evaluate(() => {
    const el = document.getElementById('quest-city');
    const r = el.getBoundingClientRect();
    return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === el && getComputedStyle(el).pointerEvents !== 'none';
  });
  await closeOptions(page);
  check(`${label}: city picker takes the pointer`, takes);
}

async function pickCity(page, id) {
  await openOptions(page);
  await page.selectOption('#quest-city', id);
  await closeOptions(page);
  // In a headset the city opens in the dark until its painted sky is up (skyVeil.ts CitySkyVeil).
  await page.waitForFunction(() => { const q = window.__MOUTHLIFE_QUEST__; return !q?.presenting || q.recenterState.phase === 'idle'; }, null, { timeout: 5000 }).catch(() => undefined);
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
    let pausedJob = null;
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
      pause() {
        pausedJob = job;
        job = null;
        set(0, 0, false);
      },
      resume() {
        if (pausedJob) {
          job = pausedJob;
          pausedJob = null;
        }
      },
      stop() {
        job = null;
        pausedJob = null;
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

/** Waits until the sim has run `sec` more seconds: what a drive needs, however slowly the machine draws. */
async function simRuns(page, sec) {
  const from = await q2(page, () => window.__MOUTHLIFE_QUEST__.sim.simSec);
  await page.waitForFunction((t) => window.__MOUTHLIFE_QUEST__.sim.simSec >= t, from + sec, { timeout: 30000, polling: 'raf' });
}

/** One flick of the right stick (dir -1 left, 1 right), let go within a few frames: holding it longer turns again (SNAP_REPEAT_SEC). */
async function snapFlick(page, dir) {
  await q2(page, async (dir) => {
    const q = window.__MOUTHLIFE_QUEST__;
    const stick = window.__MOUTHLIFE_IWER__.controllers.right;
    const start = q.xrFrames;
    stick.updateAxes('thumbstick', dir, 0);
    while (q.xrFrames < start + 2) await new Promise((r) => setTimeout(r, 1));
    stick.updateAxes('thumbstick', 0, 0);
  }, dir);
  await xrFrames(page, 4);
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

/** The longest wait for the scripted sweep's seal, well inside the 30 minutes a `--jobs` round is given. */
const SEAL_WAIT_MS = 20 * 60 * 1000;
/** A game clock that stands this long is not going to reach the seal. */
const SEAL_STALL_MS = 2 * 60 * 1000;
/** A render-clock moment this far ahead of now is after the seal, however long the sweep waited for it (seconds). */
const SEAL_PIN_AHEAD_SEC = SEAL_WAIT_MS / 1000 + 600;

/**
 * The scripted sweep's seal, by the game's own clock (Toronto's first zone seals after about 71 s of it), so a page
 * that runs slowly on a busy machine takes longer and does not fail. A clock that has stopped gives up sooner.
 */
async function untilSealed(page) {
  let simSec = -1;
  let movedAt = Date.now();
  await until(async () => {
    const s = await sim(page);
    if (s.simSec !== simSec) {
      simSec = s.simSec;
      movedAt = Date.now();
    }
    return s.held.sim || s.simSec > 110 || Date.now() - movedAt > SEAL_STALL_MS;
  }, SEAL_WAIT_MS);
  return (await sim(page)).held.sim;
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

/** Where HYDRA-1's blue body is inside a box of a screenshot: the middle of its blue pixels and how many there are. */
async function blueBody(page, png, r) {
  return page.evaluate(
    async ({ b64, r }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let n = 0;
      let sx = 0;
      let sy = 0;
      for (let y = Math.max(0, Math.floor(r.y0)); y < Math.min(c.height, Math.ceil(r.y1)); y++) {
        for (let x = Math.max(0, Math.floor(r.x0)); x < Math.min(c.width, Math.ceil(r.x1)); x++) {
          const i = (y * c.width + x) * 4;
          if (d[i + 2] > 90 && d[i + 2] > d[i] + 50 && d[i + 2] > d[i + 1] + 35) {
            n++;
            sx += x;
            sy += y;
          }
        }
      }
      return { n, x: n ? sx / n : 0, y: n ? sy / n : 0 };
    },
    { b64: Buffer.from(png).toString('base64'), r },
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
  check(`${label}: goal line before the seal`, panel0.goalEnglish === 'Restore 10 colonies, scrub glowing rings!' && panel0.visible, panel0.goalEnglish);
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
  const sealed = await untilSealed(page);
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
  // The "Sealed!" banner stands on the goal line first.
  await until(async () => !(await q2(page, () => window.__MOUTHLIFE_QUEST__.panel)).goalEnglish.includes('Sealed!'), 8000);
  const panel1 = await q2(page, () => window.__MOUTHLIFE_QUEST__.panel);
  const afterSeal = await shoot(page, 'drive-after-seal');
  check(`${label}: goal line after the seal`, panel1.goalEnglish === 'Restore 7 colonies, scrub glowing rings!', panel1.goalEnglish);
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

/** D2: Tracked hands via IWER — switching from controllers keeps the run live (hasUsableInput) and pinching a Pause card button activates it. */
async function handTrackingChecks(page, label) {
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.position.set(0, 1.2, 0);
    window.__MOUTHLIFE_IWER__.quaternion.set(0, 0, 0, 1);
  });
  await press(page, 'left', 'y-button');
  await waitFor(page, () => window.__MOUTHLIFE_QUEST__.view === 'cab' && window.__MOUTHLIFE_QUEST__.mapSwitch.phase === 'idle', null, `${label}: enter cab`);
  await xrFrames(page, 6);

  // Open Pause card via left stick-click hold (> 0.65 s), then release stick click.
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 0);
    window.__MOUTHLIFE_IWER__.controllers.left.updateButtonValue('thumbstick', 1);
  });
  const pauseOpened = await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.card === 'pause', null, `${label}: Pause opens`);
  await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateButtonValue('thumbstick', 0));
  await page.waitForTimeout(350);

  // Switch mid-run from controllers to tracked hands: run stays unpaused for input presence, both hands track.
  await q2(page, () => {
    const d = window.__MOUTHLIFE_IWER__;
    d.primaryInputMode = 'hand';
    d.hands.right.setPinchValueImmediate(0);
    d.hands.left.setPinchValueImmediate(0);
    // Position right hand directly in front of eye aiming straight along -Z at Pause button 0 (Resume), palm down.
    d.hands.right.position.set(0, 1.215, -0.35);
    d.hands.right.quaternion.set(0, 0, 0, 1);
  });
  await xrFrames(page, 10);
  const trackedSnap = await q2(page, () => ({
    hands: window.__MOUTHLIFE_QUEST__.handsState,
    life: window.__MOUTHLIFE_QUEST__.sessionLifeState,
    card: window.__MOUTHLIFE_QUEST__.finale.card,
  }));
  check(
    `${label}: switching to tracked hands mid-run keeps input usable and tracks hands via fillPoses`,
    pauseOpened &&
      trackedSnap.card === 'pause' &&
      !trackedSnap.life.controllerMissing &&
      trackedSnap.hands.modality === 'hands' &&
      trackedSnap.hands.right.tracked &&
      trackedSnap.hands.right.gloveAlpha >= 0.9,
    JSON.stringify(trackedSnap),
  );

  // Pinch while pointing at Resume button on the Pause card -> closes the Pause card!
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(1);
  });
  await xrFrames(page, 12);
  const afterPinch = await q2(page, () => ({
    hands: window.__MOUTHLIFE_QUEST__.handsState,
    card: window.__MOUTHLIFE_QUEST__.finale.card,
  }));
  // Restore controllers cleanly for subsequent rounds.
  await q2(page, () => {
    const d = window.__MOUTHLIFE_IWER__;
    d.hands.right.setPinchValueImmediate(0);
    d.primaryInputMode = 'controller';
    d.position.set(0, 1.2, 0);
    d.quaternion.set(Math.sin(-0.5 / 2), 0, 0, Math.cos(-0.5 / 2));
  });
  await xrFrames(page, 6);
  check(
    `${label}: pinching a Pause card button in IWER activates it (closes Pause)`,
    afterPinch.hands.right.pinching && afterPinch.hands.handSelect && afterPinch.card === 'none',
    JSON.stringify(afterPinch),
  );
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
  // The frames since the pause: the first one back takes no step (the clock counts from zero), and no
  // frame, nor any run of frames, takes more steps than its own real time owes. A frame's real time is
  // the gap between its timestamp and the last frame's (the XR frame's own clock, not the loop's): a
  // frame of dt owes at most ceil(dt / step) steps, a run sum(steps) <= ceil(sum(dt) / step), proved from
  // src/quest/loop.ts in frameBurst.mjs. A catch-up burst (time spent paused counted back in) takes more
  // than its dt owes, at once or spread over a few frames.
  const log = (await q2(page, () => window.__MOUTHLIFE_QUEST__.frameLog)).filter((f) => f.xrFrame >= xrAtPause);
  const firstBack = log.findIndex((f, i) => !f.paused && i > 0 && log[i - 1].paused);
  const back = firstBack >= 0 ? log.slice(firstBack) : [];
  const most = Math.max(0, ...back.map((f) => f.steps));
  const burst = burstFrames(back);
  const spread = burstRun(back);
  const worst = back.slice(1).reduce((w, f, i) => (f.steps > (w?.steps ?? -1) ? { steps: f.steps, dtMs: f.timeMs - back[i].timeMs } : w), null);
  check(
    `${label}: back in focus: no burst of steps or time jump (no frame, nor run of frames, takes more steps than its real time owes), then the sim runs on at the real rate`,
    resumed && firstBack > 0 && back.length > 10 && back[0].steps === 0 && burst.length === 0 && spread === null && log.slice(0, firstBack).every((f) => f.steps === 0) && r1.simSec > r0.simSec + 0.3 && r1.simSec - r0.simSec <= wall + 0.1,
    `first frame back ${back.length ? back[0].steps : '-'} steps; most in a frame since ${most}${worst ? ` (in ${worst.dtMs.toFixed(1)} ms)` : ''} over ${back.length} frames; frames over what their time owes: ${burst.map((b) => `${b.steps} steps in ${b.dtMs.toFixed(1)} ms (owed ${b.owed})`).join(', ') || 'none'}; runs over: ${spread ? `frames ${spread.from}-${spread.to}, ${spread.steps} steps in ${spread.dtMs.toFixed(1)} ms (owed ${spread.owed})` : 'none'}; ${(r1.simSec - r0.simSec).toFixed(2)} s of sim time in ${wall.toFixed(2)} s`,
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
  await page.locator('#quest-canvas').click({ position: { x: 480, y: 300 } });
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
  await checkUiKitCanvas(page, label);
}

function buildUiKitBrowserSlots() {
  const enList = JSON.parse(readFileSync(join(ROOT, 'src/quest/i18n/strings.en.json'), 'utf8'));
  const enMap = Object.fromEntries(enList.map((s) => [s, s]));
  const vrDir = join(ROOT, 'src/quest/i18n/locales');
  const sharedDir = join(ROOT, 'src/i18n/locales');
  const packs = { en: enMap };
  for (const f of readdirSync(vrDir).sort()) {
    const m = /^vr-(.+)\.json$/.exec(f);
    if (!m) continue;
    const lang = m[1];
    let shared = {};
    const sp = join(sharedDir, `${lang}.json`);
    if (existsSync(sp)) shared = JSON.parse(readFileSync(sp, 'utf8'));
    const vr = JSON.parse(readFileSync(join(vrDir, f), 'utf8'));
    packs[lang] = { ...shared, ...vr };
  }
  const expand = (t) =>
    t
      .replace(/\{0\}/g, 'Accra & Colorado')
      .replace(/\{1\}/g, '10')
      .replace(/\{2\}/g, '13,700')
      .replace(/\{3\}/g, '98%')
      .replace(/\{4\}/g, '2:35');
  // Each size is the smallest box the card really draws that text in (tests/support/questCardSlots.ts,
  // which tests/questCardFit.test.ts holds to the drawn cards). Keep the two tables in step.
  const templates = [
    { id: 'victory.heroBadge', w: 460, h: 68, sizePx: 32, weight: 800, keys: ['✓ ALL 5 ARCHES RESTORED', '✓ PULP PROTECTED', 'SAFE PATCH APPLIED', '✓ ARCH RESTORED'] },
    { id: 'victory.title', w: 1416, h: 66, sizePx: 64, weight: 800, keys: ['All 5 Cities Cleared!', 'Pulp Stabilized!', 'Pulp Rescued!', '{0} Clear!'] },
    { id: 'victory.praiseLine', w: 1304, h: 168, sizePx: 38, weight: 600, multiline: true, keys: ['Tooth saved — enamel restored and pulp protected!', 'Calcium hydroxide shielded the tooth at 50%.', 'All zones sealed — Smooth Bask is back!', 'Starlight Sparkle: {0}/5 Cusps • {1} Pristine'] },
    { id: 'victory.pillarLabel', w: 620, h: 74, sizePx: 34, weight: 700, keys: ['Surface Restoration', 'Gentle Brushing & Combos', 'Helper Germs ({0}/{1})', 'Par Time ({0})'] },
    { id: 'victory.actionButton', w: 373, h: 84, sizePx: 38, weight: 800, keys: ['Next city', 'Keep exploring', 'Try Pulp Rescue', 'Try again', 'Play Again', 'Replay', 'More', 'Result', 'Details', 'Did you know', 'Map Room', 'Back to Cab'] },
    { id: 'pause.menuButton', w: 992, h: 84, sizePx: 40, weight: 800, keys: ['Resume', 'Restart city', 'Cities', 'Settings', 'Home', 'One-handed play', 'Keep playing', 'Switch City', 'Cities, Comfort & Sound', 'Play Again', 'Watch the flight again', 'All cities', 'Back'] },
    { id: 'settings.tabButton', w: 289, h: 84, sizePx: 38, weight: 800, keys: ['Play', 'Comfort', 'Sound', 'Access'] },
    { id: 'settings.rowLabel', w: 648, h: 86, sizePx: 40, weight: 700, keys: ['Hand', 'One-handed', 'Full speed', 'Drive speed', 'Quality', 'City look', 'Turning', 'Comfort edge', 'Glass', 'Ending', 'Seat height', 'Reset my seat', 'Music volume', 'Effects volume', 'Mono', 'Mute', 'Vibration', 'Text size', 'High contrast', 'Captions', 'Language'] },
    { id: 'settings.rowValue', w: 620, h: 86, sizePx: 40, weight: 800, keys: ['Right', 'Left', 'On', 'Off', 'Hold', 'Toggle', 'Gentle (3.5 m/s)', 'Cruise (4.5 m/s)', 'Standard (scale next VR)', 'High (scale next VR)', 'Canopy', 'Porthole', 'Flight', 'Still views', 'Still views (Reduce Motion)', 'Muted', 'Sound on', 'Standard (100%)', 'Medium (120%)', 'Large (140%)'] },
    { id: 'cities.cityTileTitle', w: 409, h: 88, sizePx: 40, weight: 800, keys: ['Toronto', 'New Orleans', 'Tokyo & Chicago', 'Accra & Colorado', 'Station Aurora', 'Pulp Rescue', 'Geyser Reef', 'Prism Vault', 'Baltimore'] },
    { id: 'cities.cityTileTagline', w: 409, h: 88, sizePx: 40, weight: 800, keys: ['Lakefront Fireworks', 'Mardi Gras Second Line', 'Midnight Neon Pulse', 'Coastal Lanterns & Balloons', 'Orbital Northern Lights', 'Emergency Enamel Shield', 'Twin hot springs', 'Crystal chambers'] },
    { id: 'cities.statusPill', w: 188, h: 68, sizePx: 32, weight: 800, keys: ['Pristine', 'Polished', '✓ Clean', 'Ready', '✓ Rescued', 'Rescue Mode'] },
    { id: 'victory.touchFooter', w: 1416, h: 64, sizePx: 32, weight: 600, keys: ['Point and pinch, or touch a button'] },
    { id: 'pause.touchFooter', w: 1408, h: 68, sizePx: 32, weight: 600, keys: ['Point and pinch, or touch a button'] },
    { id: 'settings.touchFooter', w: 1416, h: 68, sizePx: 32, weight: 600, keys: ['Point and pinch, or touch a button'] },
    { id: 'cities.touchFooter', w: 1416, h: 68, sizePx: 32, weight: 600, keys: ['Point and pinch, or touch a button'] },
  ];
  const slots = [];
  for (const [locale, dict] of Object.entries(packs)) {
    for (const tpl of templates) {
      slots.push({
        id: `${tpl.id}[${locale}]`,
        w: tpl.w,
        h: tpl.h,
        sizePx: tpl.sizePx,
        weight: tpl.weight,
        multiline: tpl.multiline,
        strings: tpl.keys.map((k) => expand(dict[k] ?? k)),
      });
    }
    slots.push({
      id: `vrPackLongest[${locale}]`,
      w: 1320,
      h: 400,
      sizePx: 38,
      weight: 500,
      multiline: true,
      strings: enList.map((k) => expand(dict[k] ?? k)),
    });
  }
  return slots;
}

async function checkUiKitCanvas(page, label) {
  const slots = buildUiKitBrowserSlots();
  const res = await q2(page, (s) => window.__MOUTHLIFE_QUEST__.measureUiSlotsOnCanvas(s), slots);
  check(
    `${label}: C1 UI kit fits every language's longest string at 1.4x on a real 2D canvas (>= 32 px, never cut)`,
    res.checked >= slots.length && res.failures.length === 0,
    res.failures.length > 0 ? res.failures.slice(0, 5).join(' | ') : `${res.checked} slotxlocale checks passed`,
  );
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
  const rest = [await still()];
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(500);
    rest.push(await still());
  }
  if (SHOTS) {
    writeFileSync(join(SHOTS, 'dist-keys-start.png'), w.a);
    writeFileSync(join(SHOTS, 'dist-keys-after-w.png'), w.b);
    writeFileSync(join(SHOTS, 'dist-keys-after-d.png'), d.b);
    writeFileSync(join(SHOTS, 'dist-keys-d-start.png'), d.a);
    writeFileSync(join(SHOTS, 'dist-keys-d-back.png'), d.c);
    rest.forEach((png, i) => writeFileSync(join(SHOTS, `dist-keys-rest-${i}.png`), png));
  }
  const fmt = (r) => `${r.parts} blob(s), ${r.n} px, ${r.w}x${r.h} at (${r.x0}, ${r.y0}) [${r.all}]`;
  check(`${label}: W (then S) moves HYDRA-1 up the screen and back (a tall blob)`, w.blob.n > 60 && w.blob.h > w.blob.w * 1.3, fmt(w.blob));
  check(`${label}: D (then A) moves HYDRA-1 across the screen and back (a wide blob)`, d.blob.n > 60 && d.blob.w > d.blob.h * 1.3, fmt(d.blob));
  const where = { x0: Math.min(w.blob.x0, d.blob.x0), y0: Math.min(w.blob.y0, d.blob.y0), x1: Math.max(w.blob.x0 + w.blob.w, d.blob.x0 + d.blob.w), y1: Math.max(w.blob.y0 + w.blob.h, d.blob.y0 + d.blob.h) };
  // HYDRA-1 itself, not every pixel: germs wander through this box, further the slower the machine runs.
  // A germ that reaches it bumps it (PROBE_KNOCKBACK_SEC, 0.3 s, at times across two gaps, and once in a
  // while a second germ comes), so it must be still over half of the eight gaps; a drift would show in all
  // of them. The pictures after W and after D show that this measure sees a real move.
  const at = [];
  for (const png of rest) at.push(await blueBody(page, png, where));
  const [afterW, afterD] = [await blueBody(page, w.b, where), await blueBody(page, d.b, where)];
  const apart = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
  const moved = at.slice(1).map((p, i) => apart(p, at[i]));
  check(
    `${label}: with no key held HYDRA-1 stays put (but for one germ's bump)`,
    at.every((p) => p.n >= 20) && moved.filter((m) => m < 1).length >= 4 && apart(at[0], afterW) > 4 && apart(at[0], afterD) > 4,
    `moved ${moved.map((m) => m.toFixed(2)).join(', ')} px over eight half-second gaps; ${apart(at[0], afterW).toFixed(1)} px from its place after W, ${apart(at[0], afterD).toFixed(1)} px after D`,
  );
}

/** Without the hook (the published build): the picker works and every city draws. */
async function distCityRounds(page, label) {
  await checkPickerTakesPointer(page, label);
  const ids = await page.$$eval('#quest-city option', (os) => os.map((o) => o.value));
  check(`${label}: picker lists the nine registry cities (no test city)`, ids.join() === CITY_IDS.slice(0, -1).join(), ids.join(' '));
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
  check(`${BUILD.dir}/: only the page, its icon, its scripts, language packs and props`, unexpected.length === 0, unexpected.join(' '));
  const recordings = files.filter((f) => f.startsWith('music/') || /\.(m4a|mp3|aac|wav|ogg)$/i.test(f));
  const recordingBytes = recordings.reduce((acc, f) => acc + statSync(join(dir, f)).size, 0);
  check(`${BUILD.dir}/: zero bundled recording files and bytes`, recordings.length === 0 && recordingBytes === 0, `${recordings.length} files, ${recordingBytes} bytes`);
  const banned = files.filter((f) => /(^|\/)manifest\.webmanifest$/i.test(f));
  check(`${BUILD.dir}/: no manifest.webmanifest`, banned.length === 0, banned.join(' '));
  const worker = readFileSync(join(dir, 'sw.js'), 'utf8');
  check(`${BUILD.dir}/: the offline worker is the VR edition's own`, worker.includes('mouthlife-vr-') && !worker.includes('mouthlife-shell-'));
  // Every text file's contents (scripts, page, icon); audio bytes could match by chance.
  const bytes = Object.fromEntries(files.filter((f) => TEXT_FILE.test(f)).map((f) => [f, readFileSync(join(dir, f), 'utf8')]));
  const iwer = files.filter((f) => /iwer/i.test(f) || /iwer/i.test(bytes[f] ?? ''));
  check(`${BUILD.dir}/: no file contains iwer`, iwer.length === 0, iwer.join(' '));
  const withHook = files.filter((f) => (bytes[f] ?? '').includes('__MOUTHLIFE_QUEST__'));
  const withTestCity = files.filter((f) => {
    const t = bytes[f] ?? '';
    return t.includes('future_host') || t.includes('future_city') || t.includes('FUTURE_CITY_ROUTE');
  });
  check(`${BUILD.dir}/: made-up test city ${hookExpected ? 'present' : 'absent'}`, hookExpected ? withTestCity.length > 0 : withTestCity.length === 0, withTestCity.join(' '));
  check(`${BUILD.dir}/: test hook ${hookExpected ? 'present' : 'absent'}`, hookExpected ? withHook.length > 0 : withHook.length === 0, withHook.join(' '));
  // What the hook drives (main.ts's TEST_HOOKS statements) goes with it — exact literal list (no broad regexes).
  const TEST_ONLY_NAMES = [
    'hideFloss', 'throwFrame', 'throwOnce', 'frameLog', 'xrOccluded', 'holdSim', 'placeProbe', 'smartZipMouth',
    'placeCab', 'setComfort', 'cabToWorld', 'refFromCartridge', 'lastFlossAim', 'xrFirstHit', 'skylineLightPoints',
    'eyeLog', 'lastShown', 'pinVisualClock', 'hideOverlay', 'drawnEyes', 'arrivalCount', 'arrivals', 'capMm', 'cjkMm',
    'inkRows', 'graphicsSettings', 'setStreetPatch', 'moundState', 'burstsNear', 'burstEventsNear', 'clearBurstLog',
    'closeUpState', 'tuftPoints', 'germSpots', 'placeGerm', 'cabSkylineLights', 'cabSkylineBlocks', 'cullingState',
    'forceNoCulling', 'drawBudget', 'setTuning', 'hideLayer', 'liveSparks', 'soloSpark', 'entitySpots', 'sparkNearFade', 'hideTuft',
    'prewarmState', 'readMsaa', 'xrMsaa', 'programOwners', 'cabPaint', 'cabLivery', 'cabBezel', 'lampState', 'lampFlash',
    'setSurge', 'haloFootprint', 'cabLamps', 'cabHalos', 'controlState', 'controlPoints', 'cabControls', 'xrLineHits',
    'sparkSlot', 'bristleFieldPoints', 'binnacleStrutAxes', 'setGumPatch', 'gumSurface', 'ridgeSurface', 'cabSkyDome',
    'cabSkyStars', 'cabSkyArt', 'cabSkyState', 'cabSkyStarList', 'oldSkyInCab', 'setPlainSky', 'paintedSkyState', 'paintedSkyAt', 'skyHaze', 'hazeState', 'setSkyDials',
    'skyBeacons', 'skyBeams', 'skyRibbon', 'skyLifeState', 'testLayers', 'beaconsOff', 'beaconState', 'gumBed',
    'gumMeshes', 'starSizesDeg', 'districtGlow', 'skyGlowState', 'propState', 'omitProp', 'sealFixture', 'setPlaqueCell',
    'lightPool', 'quietPlaque', 'lightPoolLook', 'quietPlaqueLook', 'setStreetLookForTest', 'registerTestRoute', 'moteState', 'kerbHalosOff',
    'hideRim', 'g3Bubbles', 'setBubblesHiddenForTest',
    'g3Batch', 'g3Hover', 'g3Bulbs', 'g3Crumbs', 'g3Shadows', 'g3Stars', 'g3KerbHalos', 'g3Motes', 'wakeRings',
    'omitBatchObject', 'omittedBatchId', 'batchTriangles', 'drawnCrumbs', 'drawnMotes', 'future_city',
    'failNextSession', 'holdViewerPose', 'sessionLifeState', 'sessionLifeSnapshot', 'sessionLifePauseReasons', 'awaiting-pose', 'recenterState', 'tablePoseState', 'tightSpaceState', 'mountCorridorFixture',
    'g4Columns', 'g4Needle', 'audioState', 'resetAudioCounters', 'scrubFeelState', 'toggleTuftFeedback', 'forceScrubSample', 'tuftPoseWorld', 'pulseSynergyTool', 'stepScoring', 'guideState', 'setColonyRestored', 'sampleColonySectorsNow', 'paintPlaqueRect', 'setGermMoving', 'forceScrub', 'forceBite', 'tuningState', 'Unknown ?tune', 'Invalid ?tune', 'cityBudgetPlaces', 'primeCityBudgetPose', 'startFlightForTest', 'jumpFlightTimeForTest', 'addBudgetObjectsForTest', 'whatIsDrawn', 'frameTimerState', 'quest-timer-strip', 'quest-timer-table', 'quest-timer-copy', 'measureUiSlotsOnCanvas', 'allocProbe', 'handsState', 'wristState', 'handState', 'cabCityState', 'vg1', 'coachState', 'flightPlaquePillForTest', 'homeState', 'prologueState', 'openHomeForTest', 'openPrologueForTest', 'closePlacesForTest', 'emitForTest',
  ];
  const testHits = (text) => TEST_ONLY_NAMES.filter((name) => text.includes(name));
  const withTestOnly = files.filter((f) => testHits(bytes[f] ?? '').length > 0);
  check(
    `${BUILD.dir}/: test-only code (exact literal list, ${TEST_ONLY_NAMES.length} names) ${hookExpected ? 'present' : 'absent'}`,
    hookExpected ? withTestOnly.length > 0 : withTestOnly.length === 0,
    withTestOnly.map((f) => `${f}: ${testHits(bytes[f]).join(',')}`).join(' '),
  );
  const withDiagLiteral = files.filter((f) => (bytes[f] ?? '').includes('awaiting-pose'));
  check(
    `${BUILD.dir}/: session-life diagnostic literal ('awaiting-pose') ${hookExpected ? 'present' : 'absent'}`,
    hookExpected ? withDiagLiteral.length > 0 : withDiagLiteral.length === 0,
    withDiagLiteral.join(' '),
  );
  const web = new Set(readdirSync(join(ROOT, 'public')));
  // (Its sw.js is its own offline worker, checked above, not the web game's.)
  const copied = files.filter((f) => f !== 'sw.js' && !f.includes('/') && web.has(f));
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
  await page.evaluate(() => window.__MOUTHLIFE_QUEST__.holdVisuals(true));
  await settle(page, 3);
  const pictureBefore = await shoot(page, 'context-before');
  await page.evaluate(() => {
    window.__questLoseContext = document.getElementById('quest-canvas').getContext('webgl2').getExtension('WEBGL_lose_context');
    window.__questLoseContext.loseContext();
  });
  if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__.contextLost, null, `${label}: context loss noticed`))) return;
  const paused = await status();
  check(`${label}: status says the graphics are paused`, paused.startsWith('Graphics paused'), paused);
  const pausedSim = await page.evaluate(() => window.__MOUTHLIFE_QUEST__.sim);
  await page.waitForTimeout(300);
  const afterLoss = await page.evaluate(() => window.__MOUTHLIFE_QUEST__.sim);
  check(
    `${label}: graphics loss parks the live simulation`,
    pausedSim.paused && afterLoss.paused && afterLoss.steps === pausedSim.steps && afterLoss.simSec === pausedSim.simSec,
    `steps ${pausedSim.steps} -> ${afterLoss.steps}`,
  );
  // Hold the sim only for the picture comparison after restoration.
  await page.evaluate(() => window.__MOUTHLIFE_QUEST__.holdSim(true));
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
  check(
    `${label}: the live simulation resumes after graphics recovery`,
    await waitFor(page, (steps) => !window.__MOUTHLIFE_QUEST__.sim.paused && window.__MOUTHLIFE_QUEST__.sim.steps > steps, pausedSim.steps, `${label}: sim resumes`),
  );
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
  // C5: launch page starts with Options closed, Enter VR before Options before Settings, and fits 360 px wide.
  const launchState = await page.evaluate(() => {
    const settings = document.getElementById('quest-settings');
    const options = document.getElementById('quest-options');
    const vr = document.getElementById('quest-enter-vr');
    const orderOk =
      Boolean(vr && options && settings) &&
      Boolean(vr.compareDocumentPosition(options) & Node.DOCUMENT_POSITION_FOLLOWING) &&
      Boolean(options.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING);
    return {
      closedAtStart: Boolean(settings?.hidden) && options?.getAttribute('aria-expanded') === 'false',
      orderOk,
    };
  });
  check(
    `${label}: launch page starts with Options closed in Enter VR -> Options -> Settings order`,
    launchState.closedAtStart && launchState.orderOk,
    JSON.stringify(launchState),
  );
  await page.setViewportSize({ width: 360, height: 640 });
  const fitClosed = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
  await openOptions(page);
  const fitOpen = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    iw: window.innerWidth,
    expanded: document.getElementById('quest-options')?.getAttribute('aria-expanded') === 'true',
  }));
  await page.locator('#quest-options').click();
  await page.setViewportSize(VIEWPORT);
  check(
    `${label}: launch page fits 360 px width without horizontal overflow (Options closed and open)`,
    fitClosed.sw <= fitClosed.iw && fitOpen.sw <= fitOpen.iw && fitOpen.expanded,
    `closed ${fitClosed.sw}/${fitClosed.iw}, open ${fitOpen.sw}/${fitOpen.iw} expanded=${fitOpen.expanded}`,
  );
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
      await tableRestoreChecks(page, `${label} VR table restore`);
      await vrPlayRound(page, `${label} VR play`);
      await handTrackingChecks(page, `${label} VR hands`);
      // Exercise the actual selector, asynchronous model/cubemap loading and both eyes in WebXR.
      for (const [city, host] of [['world_6', 'geyser_reef'], ['world_8', 'prism_vault'], ['world_7', 'lantern_canals']]) {
        await freshCity(page, city);
        await page.waitForFunction(() => {
          const q = window.__MOUTHLIFE_QUEST__;
          return q.cabCityState?.settled && q.paintedSkyState.settled;
        }, null, { timeout: 15000 });
        const frame = await q2(page, () => {
          const q = window.__MOUTHLIFE_QUEST__;
          return { city: q.cityId, sky: q.paintedSkyState.id, models: q.cabCityState, eyes: q.xrEyes([{ x: 32, y: 0.25, z: 16 }]), world: q.cityWorld };
        });
        const stereo = frame.eyes.length === 2 && frame.eyes.every((eye) => Object.values(eye.ndc[0]).every(Number.isFinite));
        check(`${label} VR ${city}: stereo view, 64 × 32 stage and lit skyline`,
          stereo && frame.city === city && frame.world.width === 64 && frame.world.depth === 32 &&
          frame.sky === host && frame.models?.attached && frame.models.triangles > 0, JSON.stringify(frame));
      }
      await freshCity(page, 'world_1');
    },
  });
  if (ar) {
    await sessionRound(page, {
      mode: 'immersive-ar',
      button: '#quest-enter-ar',
      exitLabel: 'Exit passthrough',
      enterLabel: 'Passthrough',
      label: `${label} passthrough`,
      inSession: async () => {
        const s = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkyState);
        const h = await q2(page, () => window.__MOUTHLIFE_QUEST__.hazeState);
        check(`${label} passthrough: neither sky nor the haze is drawn (the room shows through)`, !s.shown && !s.tableShown && !h.shown, JSON.stringify({ shown: s.shown, tableShown: s.tableShown, haze: h.shown }));
      },
    });
  }
}

// ---- Q3a: HYDRA-1's cab (a normal-motion page starts there; Reduce Motion starts at the table) ----

/** The seated head for the cab: 1.2 m over the reference origin, facing −z, looking a little down. */
const CAB_HEAD = { x: 0, y: 1.2, z: 0, yaw: 0, pitch: -0.25 };
const TORONTO_START = { x: 7.5, z: 16 };
/** How far behind HYDRA-1's centre the seat is, metres (CAB_EYE_BACK_M in src/quest/rig.ts). */
const SEAT_BACK_M = 0.28;
/** The eye's height over the enamel under HYDRA-1, metres (CAB_EYE_HEIGHT_M). */
const SEAT_UP_M = 1.3;
/** Sitting up this much (metres) looks over the goal card at the street 2.5 m ahead, and is under the 0.4 m where leaning fades the view. */
const SIT_UP_M = 0.38;
/** How far a cab state's seat is from where it belongs: behind HYDRA-1 at `at`, along the cab's heading, cartridge units. */
const seatOffBy = (cab, at) => {
  const back = SEAT_BACK_M / cab.metresPerUnit;
  return Math.hypot(cab.seatEye.x - (at.x - Math.cos(cab.heading) * back), cab.seatEye.z - (at.z - Math.sin(cab.heading) * back));
};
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

/**
 * Lowers IWER's default standing controllers (y = 1.5 m) to a seated lap rest below CAB_HEAD (y = 1.2 m)
 * so D4's hand-following gloves do not float 30 cm above the seated pilot's forehead.
 */
async function setSeatedControllers(page) {
  await q2(page, () => {
    const d = window.__MOUTHLIFE_IWER__;
    if (d?.controllers?.left) d.controllers.left.position.set(-0.25, 0.72, -0.15);
    if (d?.controllers?.right) d.controllers.right.position.set(0.25, 0.72, -0.15);
  });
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
    await simRuns(page, ms / 1000);
    for (const k of [...keys].reverse()) await page.keyboard.up(k);
    await page.waitForTimeout(200);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
    const b = (await sim(page)).probe;
    return { dx: b.x - a.x, dz: b.z - a.z, d: Math.hypot(b.x - a.x, b.z - a.z) };
  };
  check(`${label}: driving starts at the gentle speed`, (await cabState(page)).cab.base === 'gentle');
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ base: 'cruise' })); // the speeds below are cruise's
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
  await simRuns(page, 0.8);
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
    `${label}: the eyes sit on the seat, 1.3 m over the enamel under HYDRA-1`,
    Math.hypot(mid.x - c.seatEye.x, mid.y - c.seatEye.y, mid.z - c.seatEye.z) < 0.01 && Math.abs((mid.y - ground) * c.metresPerUnit - SEAT_UP_M) < 0.01,
    `mid eye (${mid.x.toFixed(3)}, ${mid.y.toFixed(3)}, ${mid.z.toFixed(3)}), ground ${ground.toFixed(3)}`,
  );
  // The shell and the dash: the dash shelf's trim line and the dash's corners in both eyes. The trim runs
  // along the crest of the shelf's rounded front edge (DASH_SHELF topY, frontZ + SHELF_ROUND 0.03).
  const shellPts = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabToWorld([
    { x: 0, y: -0.5, z: -0.41 },
    { x: -0.3, y: -0.5, z: -0.41 },
    { x: 0.3, y: -0.5, z: -0.41 },
  ]));
  const dash = st.dash;
  const shellEyes = await bothEyes(page, [...shellPts, ...dash.corners, ...dash.gaugeCorners]);
  check(`${label}: the dash shelf, the dash panel and its gauges are in both eyes' views`, shellEyes.every((e) => e.ndc.every(inNdc)), shellEyes.map((e) => e.ndc.map((n) => `${n.x.toFixed(2)},${n.y.toFixed(2)}`).join(' ')).join(' | '));
  const png = await shoot(page, 'cab-parked');
  const shelfPx = toPx(shellEyes[0].ndc[0]);
  const [shelf] = await measure(page, png, [box({ x: shelfPx.x, y: shelfPx.y - 3 }, 2)]);
  check(`${label}: on screen, the dash shelf's trim (HYDRA-1's cyan) along the crest of its rounded front edge`, shelf.mean[2] > shelf.mean[0] + 40 && shelf.mean[1] > 90, `rgb(${shelf.mean})`);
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
  // (the goal card stands over the street straight ahead, so the first patch clear of it)
  for (let d = 3; d <= 9 && !patch; d += 0.5) {
    for (const o of [0, -1, 1, -2, 2, -3, 3]) {
      const x = p.x + f.x * d + side.x * o;
      const z = p.z + f.z * d + side.z * o;
      const gx = Math.floor(x / grid.cellSize);
      const gz = Math.floor(z / grid.cellSize);
      if (grid.density[gz * grid.gridW + gx] >= 0.4) {
        const at = await surface(page, x, z, 0.03);
        const met = [0, 1].map((eye) => q2(page, ({ at, eye }) => window.__MOUTHLIFE_QUEST__.xrFirstHit([at], eye)[0], { at, eye }));
        if ((await Promise.all(met)).some((h) => h && (h.cab || h.gap > 0.25))) continue;
        patch = at;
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
    await simRuns(page, ms / 1000);
    await padStick(page, 'left', 0, 0);
    await xrFrames(page, 12);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
    const b = (await sim(page)).probe;
    return { dx: b.x - a.x, dz: b.z - a.z, d: Math.hypot(b.x - a.x, b.z - a.z), dir: Math.atan2(b.z - a.z, b.x - a.x) };
  };
  const m1 = await drive(600);
  check(`${label}: looking 57° left, the stick drives along the cab's heading (east), not the head's`, m1.d > 1 && Math.abs(m1.dir) < 0.08, `moved (${m1.dx.toFixed(2)}, ${m1.dz.toFixed(2)})`);
  const before = await cabState(page);
  await snapFlick(page, 1);
  const after = await cabState(page);
  const turn = after.cab.heading - before.cab.heading;
  check(`${label}: a right flick snaps exactly once, 30° right`, Math.abs(turn - Math.PI / 6) < 1e-9 && Math.abs(after.rigYaw - before.rigYaw + Math.PI / 6) < 1e-9, `heading ${before.cab.heading.toFixed(4)} -> ${after.cab.heading.toFixed(4)}, rig yaw ${before.rigYaw.toFixed(4)} -> ${after.rigYaw.toFixed(4)}`);
  const m2 = await drive(600);
  check(`${label}: the stick then drives along the new heading`, m2.d > 1 && Math.abs(m2.dir - after.cab.heading) < 0.08, `moved (${m2.dx.toFixed(2)}, ${m2.dz.toFixed(2)}) at ${m2.dir.toFixed(3)} rad`);
  await setHead(page, CAB_HEAD);
}

/** From the cab, a Full sweep with the trigger held seals zone 1: the dash's goal and zone bar, and the skyline lights. */
async function cabSealChecks(page, label) {
  await page.evaluate(driverSource());
  const cart = await autopilotCartridge(page);
  const zones = cart.districts.map((d) => d.bounds);
  const prevCoachDone = await page.evaluate(() => {
    const k = 'mouthlife_quest_coach_done_v1';
    const prev = window.localStorage.getItem(k);
    window.localStorage.setItem(k, '1');
    return prev;
  });
  try {
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 6);
  // A fixed pose for the before and after pictures: on zone 1's hill, looking north between zone 1's
  // skyline (left) and zone 2's (right). Only light pixels the left eye sees unhidden in both pictures
  // are measured (a colony restored by the seal grows and can stand in front of a light).
  // Q3b: the solid skyline stands three times as wide as the flat one, so the pose is the first of a few
  // on zone 1's hill that sees at least 10 light pixels of each of zones 1 and 2 (the same every run).
  const POSES = [
    { x: 12.5, z: 18, heading: -1.45 },
    { x: 6, z: 26, heading: -Math.PI / 2 },
    { x: 4, z: 28, heading: -1.35 },
    { x: 9, z: 28, heading: -1.75 },
    { x: 3, z: 22, heading: -1.2 },
  ];
  // Both pictures are drawn at one moment of the render clock, so the skyline's twinkle, its blinking
  // beacons, streetcars and clock hands, and the enamel's shimmer stand exactly as they did. The moment
  // lies past the longest wait for the seal (SEAL_PIN_AHEAD_SEC), so the seal starts before it, its sweep is
  // long over, and nothing stamped by the clock while driving (foam, the seal) is younger than it.
  const moment = (await q2(page, () => window.__MOUTHLIFE_QUEST__.pinVisualClock(null))) + SEAL_PIN_AHEAD_SEC;
  /** One picture at the pinned moment (frames still run, so the cab and the lights' levels settle). */
  const pinnedShot = async (name) => {
    await q2(page, (t) => window.__MOUTHLIFE_QUEST__.pinVisualClock(t), moment);
    await xrFrames(page, 4);
    const png = await shoot(page, name);
    const at = await q2(page, () => window.__MOUTHLIFE_QUEST__.pinVisualClock(null));
    return { png, at };
  };
  await setHead(page, { ...CAB_HEAD, pitch: -0.12 });
  let POSE = POSES[0];
  for (const p of POSES) {
    await seatAt(page, p.x, p.z, p.heading);
    const seen = await seenLightPixels(page, zones);
    POSE = p;
    if (seen[0].size >= 10 && seen[1].size >= 10) break;
  }
  await seatAt(page, POSE.x, POSE.z, POSE.heading);
  const dash0 = (await cabState(page)).dash;
  check(`${label}: the dash's goal before the seal`, dash0.goal.includes('Restore 10 colonies'), dash0.goal);
  const segBoxes = await Promise.all(dash0.boxes.segments.map((b) => eyeBox(page, panelPoints(dash0.corners, b), 2)));
  const goalBox = await eyeBox(page, panelPoints(dash0.corners, dash0.boxes.goal), 2);
  const lights0 = await seenLightPixels(page, zones);
  check(`${label}: the dash and zones 1 and 2's skyline lights are in view from the cab`, segBoxes.every((b) => b.inView) && goalBox.inView && lights0[0].size >= 10 && lights0[1].size >= 10, `light pixels seen ${lights0.map((l) => l.size).join('/')} from (${POSE.x}, ${POSE.z}) heading ${POSE.heading.toFixed(2)}`);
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
  const sealed = await untilSealed(page);
  await q2(page, () => window.__questDriver.stop());
  const h1 = await sim(page);
  const sealEvents = (await events(page)).filter((e) => e.type === 'district:sealed');
  const dashAtSeal = (await cabState(page)).dash;
  // Surge filled up on the way here and flashed the star by itself: the seal's flash is counted from the hold.
  const flashesAtSeal = (await q2(page, () => window.__MOUTHLIFE_QUEST__.lampState)).flashes;
  check(`${label}: the cab's sweep seals zone 1`, sealed && sealEvents.length === 1 && sealEvents[0].payload.districtIdx === 0 && h1.sealed[0] && !h1.sealed[1], `${h1.simSec.toFixed(1)} s of sim time, ${((Date.now() - t0) / 1000).toFixed(0)} s of browser time`);
  await setHead(page, { ...CAB_HEAD, pitch: -0.12 });
  await seatAt(page, POSE.x, POSE.z, POSE.heading);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdVisuals(false));
  await page.waitForTimeout(2500);
  let dash1 = (await cabState(page)).dash;
  // The seal's own line stays on the dash for 2.8 s of the visuals' clock; then the next goal comes.
  for (let i = 0; i < 24 && dash1.goal.startsWith('★'); i++) {
    await page.waitForTimeout(250);
    dash1 = (await cabState(page)).dash;
  }
  // The seal's stars fly into the segment first (at most 0.9 s of the visuals' clock, held at the seal); the lamps answer as they land.
  const flashesAfter = (await q2(page, () => window.__MOUTHLIFE_QUEST__.lampState)).flashes;
  check(`${label}: the zone's segment waits for the seal's stars, then turns gold`, !dashAtSeal.segments[0].sealed && dash1.segments[0].sealed, `sealed on the dash: at the seal ${dashAtSeal.segments[0].sealed}, 2.5 s on ${dash1.segments[0].sealed}`);
  check(`${label}: the seal flashes the antenna star (G1.4)`, sealed && flashesAfter === flashesAtSeal + 1, `flashes ${flashesAtSeal} at the seal -> ${flashesAfter}`);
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
  } finally {
    await page.evaluate((prev) => {
      const k = 'mouthlife_quest_coach_done_v1';
      if (prev === null) window.localStorage.removeItem(k);
      else window.localStorage.setItem(k, prev);
    }, prevCoachDone);
  }
}

/**
 * The skyline lights' pixels from the cab, by zone: points on each light mesh that the left eye sees
 * unhidden (nothing more than 0.3 units short of the point, nor of four points 2 pixels round it), as
 * 3-pixel boxes keyed by mesh and point.
 * From the seat the lights are near and their merged meshes wide, so a whole-mesh box would not fit
 * the view; these are the lights' own pixels.
 */
async function seenLightPixels(page, zones) {
  // Q3b: in the cab the flat backdrop is not drawn; the solid skyline's light meshes are, each with its
  // authored district (the hook reports it; nothing is inferred from where a light stands).
  const lights = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkylineLights(240));
  const flat = [];
  lights.forEach((l, i) => {
    if (l.district >= 0 && l.district < zones.length) l.points.forEach((p, j) => flat.push({ p, zi: l.district, key: `${i}:${j}` }));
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
  await snapFlick(page, 1);
  const s0 = await cabState(page);
  // Hold everything: stick forward, Full and scrub, after a snap flick (held, the stick would keep turning).
  await padStick(page, 'left', 0, -1);
  await padButton(page, 'left', 'squeeze', 1);
  await padButton(page, 'right', 'trigger', 1);
  await snapFlick(page, 1);
  await xrFrames(page, 6);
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
    `${label}: at the table, the stick, Full and scrub held from the cab wait for rest`,
    ['move', 'full', 'scrub'].every((c) => t2.input.neutralWait.includes(c)) && Math.hypot(t2.sim.probe.x - p1.x, t2.sim.probe.z - p1.z) < 1e-6 && !t2.input.scrubHeld,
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
    backed && c2.cab.heading === held.cab.heading && c2.input.neutralWait.includes('move') && Math.hypot(c2.sim.probe.x - c1.sim.probe.x, c2.sim.probe.z - c1.sim.probe.z) < 1e-6 && seatOffBy(c2.cab, c2.sim.probe) < 1e-6 && c2.sessionId === id0,
    `heading ${held.cab.heading.toFixed(4)} -> ${c2.cab.heading.toFixed(4)}, waiting ${c2.input.neutralWait.join(',')}`,
  );
  await padStick(page, 'left', 0, 0);
  await xrFrames(page, 4);
  // From open street: the Full drive above can end at a wall, where HYDRA-1 slides along it.
  await seatAt(page, 9, 12, c2.cab.heading);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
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
  await waitFor(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state === 'done', null, `${label}: Aurora prewarm done`, 20000);
  await seatAt(page, 58, 5.5, Math.PI / 2);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await padButton(page, 'left', 'squeeze', 1);
  await padStick(page, 'left', 0, -1);
  const crossed = await until(async () => (await sim(page)).probe.z >= 25.5, 15000);
  await padStick(page, 'left', 0, 0);
  await padButton(page, 'left', 'squeeze', 0);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
  // The clearance from the eyes as each XR frame drew them (the midpoint of both eye cameras), over the
  // terrain under that midpoint.
  const onHill = (await cabState(page)).cab.drawnEyes.filter((e) => Math.abs(e.x - 58) < 0.5 && e.z >= 5.5);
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
  const climb = await controlClearance(page);
  check(`${label}: on the steepest climb, in both eyes the stick and the lever stay clear of every tuft, the contact patch and both cards (G1.5)`, climb.overlaps.length === 0 && climb.tufts > 0, climb.overlaps.length ? climb.overlaps.join('; ') : `${climb.tested} pairs over ${climb.tufts} tufts`);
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
  // Only the parts out in front (the nose, the boom and the brush's head and collar, the dash's shelf and
  // binnacle, and the sill below the view) may stand in front of the street; never a floor round the seat.
  const FRONT = ['cab-nose', 'cab-boom', 'cab-collar', 'cab-brush-head', 'cab-spool', 'cab-dash', 'cab-dash-trim', 'cab-screw', 'cab-grip', 'cab-sill', 'cab-sill-trim', 'cab-binnacle', 'cab-bezel', 'cab-rivet', 'cab-binnacle-strut', 'cab-gauge-hood', 'cab-headlamp', 'cab-headlamp-arm', 'cab-lamp-lenses', 'cab-stick', 'cab-lever', 'cab-stick-boot', 'cab-lever-boot', 'cab-pause-pod', 'cab-pause-rim', 'cab-pause-button', 'cab-dye-pod', 'cab-dye-rim', 'cab-dye-button', 'cab-surge-pod', 'cab-surge-rim', 'cab-surge-button', 'cab-map-pod', 'cab-map-rim', 'cab-map-button'];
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
  // The dash has teal of its own out there (the goal card's gauges), so the pixels are compared with a
  // picture that holds no reticle: aiming at nothing, away from any mouth that would offer a zip (the pod
  // and its dash look the same from every seat).
  await aimRightUp(page);
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  await xrFrames(page, 30);
  const pNone = (await cabState(page)).reticle;
  const pNonePng = await shoot(page, 'cab-porthole-reticle-none');
  const wouldChange = wouldIn.length ? await maxChange(page, pOutPng, pNonePng, wouldIn.map((q) => box(q, 4))) : [];
  check(
    `${label}: the Porthole: a destination outside the window hides the reticle (none on the pod's wall)`,
    pOut?.shown && pOut.dest && !pOut.drawn.drawn && pOut.drawn.porthole > 22.5 && !pNone?.shown && !pNone?.drawn.drawn && wouldIn.length >= 1 && wouldChange.every((m) => m <= 6),
    pOut ? `${pOut.reason}, ${pOut.drawn.porthole?.toFixed(1)}° off the window's axis, drawn ${pOut.drawn.drawn}; largest change where it would be, against a picture with no reticle (shown ${pNone?.shown}, drawn ${pNone?.drawn.drawn}), ${wouldChange.join(', ') || 'off screen'}` : 'none',
  );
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
// ---- Q3b: the street look from the seat ----

/** The draw budget measured in the Q3b rounds (printed at the end of a run). */
const budgetRows = [];
/** G1.1: each prewarm tour's program counts and steps, and what the XR draw had bound (MSAA). */
const prewarmReport = [];
const msaaReport = [];
/** G1 fix: the antenna star's size from the seat, per eye (printed after the run). */
const starReport = [];

/** A screenshot's pixels in Node: RGBA bytes, row by row. */
async function rgba(page, png) {
  const { b64, w, h } = await page.evaluate(async (src) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let s = '';
    for (let i = 0; i < d.length; i += 0x8000) s += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000));
    return { b64: btoa(s), w: c.width, h: c.height };
  }, Buffer.from(png).toString('base64'));
  return { d: Buffer.from(b64, 'base64'), w, h };
}

const wholeOf = (img) => ({ x0: 0, y0: 0, x1: img.w, y1: img.h });

/** Calls fn(x, y, i) for each pixel of a rect (clipped to the picture). */
function eachPx(img, r, fn) {
  const x0 = Math.max(0, Math.floor(r.x0));
  const y0 = Math.max(0, Math.floor(r.y0));
  const x1 = Math.min(img.w, Math.ceil(r.x1));
  const y1 = Math.min(img.h, Math.ceil(r.y1));
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) fn(x, y, (y * img.w + x) * 4);
}

/** The colour change at a pixel: the sum of its channels' differences. */
const pxChange = (A, B, i) => Math.abs(A.d[i] - B.d[i]) + Math.abs(A.d[i + 1] - B.d[i + 1]) + Math.abs(A.d[i + 2] - B.d[i + 2]);

/** The mean colour (r, g, b) of a picture over a pixel box. */
function meanIn(img, r) {
  const sum = [0, 0, 0];
  let n = 0;
  eachPx(img, r, (_x, _y, i) => {
    for (let k = 0; k < 3; k++) sum[k] += img.d[i + k];
    n++;
  });
  return sum.map((v) => v / Math.max(1, n));
}

/** In a rect: the summed change of every pixel (each pixel's channel differences added). */
function sumChange(A, B, r) {
  let sum = 0;
  eachPx(A, r, (_x, _y, i) => {
    sum += pxChange(A, B, i);
  });
  return sum;
}

/**
 * The backdrop round a spark's pixel (a picture with the sparks left out) against the spark's own colour
 * `own`: over the central 3 x 3 pixels, the least and the mean contrast (the three channel differences
 * added), and over the 9 x 9 box the share of pixels within SPARK_BACKDROP_EVEN of the centre pixel.
 */
function backdropAround(img, p, own) {
  const c = { x: Math.floor(p.x), y: Math.floor(p.y) };
  const at = (i) => own.reduce((sum, v, k) => sum + Math.abs(v - img.d[i + k]), 0);
  let min = Infinity;
  let total = 0;
  let n = 0;
  eachPx(img, box(c, 1), (_x, _y, i) => {
    const v = at(i);
    min = Math.min(min, v);
    total += v;
    n++;
  });
  const ci = (Math.min(img.h - 1, Math.max(0, c.y)) * img.w + Math.min(img.w - 1, Math.max(0, c.x))) * 4;
  let even = 0;
  let all = 0;
  eachPx(img, box(c, 4), (_x, _y, i) => {
    all++;
    if (Math.abs(img.d[i] - img.d[ci]) + Math.abs(img.d[i + 1] - img.d[ci + 1]) + Math.abs(img.d[i + 2] - img.d[ci + 2]) <= SPARK_BACKDROP_EVEN) even++;
  });
  return { min: n ? min : 0, mean: n ? total / n : 0, even: all ? even / all : 0 };
}

/** In a rect: the largest change, the pixels changed by at least `min`, their bounds, and the pixel count. */
function diffIn(A, B, r, min = 30) {
  let max = 0;
  let count = 0;
  let n = 0;
  const bounds = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  eachPx(A, r, (x, y, i) => {
    const c = pxChange(A, B, i);
    n++;
    if (c > max) max = c;
    if (c >= min) {
      count++;
      bounds.x0 = Math.min(bounds.x0, x);
      bounds.y0 = Math.min(bounds.y0, y);
      bounds.x1 = Math.max(bounds.x1, x + 1);
      bounds.y1 = Math.max(bounds.y1, y + 1);
    }
  });
  return { max, count, n, bounds };
}

const lumAt = (img, i) => 0.299 * img.d[i] + 0.587 * img.d[i + 1] + 0.114 * img.d[i + 2];
/** Plaque's yellow from the seat: red and green well over blue (clean enamel is a pale, near-grey beige). */
const isPlaquePx = (img, i) => (img.d[i] + img.d[i + 1]) / 2 - img.d[i + 2] > 70;

/** Fine texture along one row segment: the standard deviation of its luminance about a fitted straight line. */
function rowVariation(img, r) {
  const y = Math.round(r.y0);
  const xs = [];
  const ls = [];
  for (let x = Math.ceil(r.x0); x < Math.floor(r.x1); x++) {
    xs.push(x);
    ls.push(lumAt(img, (y * img.w + x) * 4));
  }
  const n = xs.length;
  if (n < 4) return 0;
  const mx = xs.reduce((a, v) => a + v, 0) / n;
  const ml = ls.reduce((a, v) => a + v, 0) / n;
  const k = xs.reduce((a, v, i) => a + (v - mx) * (ls[i] - ml), 0) / xs.reduce((a, v) => a + (v - mx) ** 2, 0);
  return Math.sqrt(ls.reduce((a, v, i) => a + (v - (ml + k * (xs[i] - mx))) ** 2, 0) / n);
}

/**
 * Freezes the frame for a pair of pictures: the sim and the effects held and the render clock pinned,
 * so only what the test changes between the two pictures differs. Returns a function that lets it go.
 */
async function freezeFrame(page) {
  await q2(page, () => {
    const q = window.__MOUTHLIFE_QUEST__;
    q.holdSim(true);
    q.holdVisuals(true);
    q.pinVisualClock(q.pinVisualClock(null));
  });
  await xrFrames(page, 3);
  return () =>
    q2(page, () => {
      const q = window.__MOUTHLIFE_QUEST__;
      q.holdVisuals(false);
      q.pinVisualClock(null);
    });
}

/** A picture after `change` (run in the page) and 3 XR frames. */
async function shotAfter(page, name, change, arg) {
  if (change) await q2(page, change, arg);
  await xrFrames(page, 3);
  return rgba(page, await shoot(page, name));
}

const budgetNow = (page) => q2(page, () => window.__MOUTHLIFE_QUEST__.drawBudget);
const heading = (from, to) => Math.atan2(to.z - from.z, to.x - from.x);
const flatDist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Culling, first thing in the session (before any xrFirstHit call, which refreshes instanced bounds):
 * on in the cab; along a driven Full sweep from a fresh run (germs and sparks moving, mounds chosen
 * afresh, colony rings placed), each frozen frame drawn culled and unculled must match in both eyes,
 * facing ahead and turned left; then Y to the table turns it off, and Y back on.
 */
async function cabCullingChecks(page, label) {
  const cs = () => q2(page, () => window.__MOUTHLIFE_QUEST__.cullingState);
  const c0 = await cs();
  check(`${label}: in the cab the city's static meshes are frustum-culled`, c0.on && c0.meshes >= 10 && c0.culled === c0.meshes, JSON.stringify(c0));
  await page.evaluate(driverSource());
  const cart = await autopilotCartridge(page);
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = true;
  });
  await q2(page, ({ cart }) => {
    const q = window.__MOUTHLIFE_QUEST__;
    q.holdSim(true);
    q.restartRun();
    window.__questDriver.sweep(cart, 0, { scrub: true, full: true });
  }, { cart });
  await xrFrames(page, 6);
  let worst = 0;
  let repeat = 0;
  let darkHalves = 0;
  let selfUnculled = true;
  let savedCalls = 0;
  const notes = [];
  // The self-bounded batches (mounds, colony rings) near the frustum's sides in either eye: inside within
  // the outer fifth of the view, or just outside it, where a bound a little too small would cull them.
  let edgeMounds = 0;
  let edgeRings = 0;
  const nearEdge = async (pts) => {
    if (pts.length === 0) return 0;
    const ys = await q2(page, (pts) => pts.map((p) => window.__MOUTHLIFE_QUEST__.terrainY(p.x, p.z)), pts);
    const eyes = await bothEyes(page, pts.map((p, k) => ({ x: p.x, y: ys[k] + 0.05, z: p.z })));
    let n = 0;
    for (let k = 0; k < pts.length; k++) {
      if (eyes.some((e) => e.ndc[k].z > -1 && e.ndc[k].z < 1 && Math.abs(e.ndc[k].y) < 1.2 && Math.abs(e.ndc[k].x) >= 0.8 && Math.abs(e.ndc[k].x) <= 1.25)) n++;
    }
    return n;
  };
  for (let stop = 0; stop < 3; stop++) {
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
    await page.waitForTimeout(1600);
    const release = await freezeFrame(page);
    const ringList = (await q2(page, () => window.__MOUTHLIFE_QUEST__.closeUpState)).rings;
    const rings = ringList.length;
    for (const yaw of [0, 1.75, 0.8, -0.8]) {
      const poseName = { 0: 'ahead', 1.75: 'left', 0.8: 'half-left', '-0.8': 'half-right' }[yaw];
      await setHead(page, { ...CAB_HEAD, yaw }, 4);
      // The mounds follow the head: only the street in front of it is drawn.
      const m = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState);
      const em = await nearEdge(m.drawn);
      const er = await nearEdge(ringList);
      edgeMounds += em;
      edgeRings += er;
      const on = await shotAfter(page, `q3b-cull-${stop}-${poseName}-on`);
      const callsOn = (await budgetNow(page)).calls;
      const again = await shotAfter(page, `q3b-cull-${stop}-${poseName}-again`);
      const off = await shotAfter(page, `q3b-cull-${stop}-${poseName}-off`, () => window.__MOUTHLIFE_QUEST__.forceNoCulling(true));
      const offState = await cs();
      if (offState.on || offState.culled !== 0 || offState.selfCulled !== 0) selfUnculled = false;
      const callsOff = (await budgetNow(page)).calls;
      await q2(page, () => window.__MOUTHLIFE_QUEST__.forceNoCulling(false));
      if ((await cs()).selfCulled !== 4) selfUnculled = false;
      const halves = [
        { x0: 0, y0: 0, x1: on.w / 2, y1: on.h },
        { x0: on.w / 2, y0: 0, x1: on.w, y1: on.h },
      ];
      const d = halves.map((r) => diffIn(on, off, r, 1).max);
      for (const r of halves) {
        let sum = 0;
        let n = 0;
        eachPx(on, r, (_x, _y, i) => {
          sum += lumAt(on, i);
          n++;
        });
        if (sum / n < 15) darkHalves++;
      }
      repeat = Math.max(repeat, diffIn(on, again, wholeOf(on), 1).max);
      worst = Math.max(worst, ...d);
      savedCalls = Math.max(savedCalls, callsOff - callsOn);
      notes.push(`stop ${stop} ${poseName}: L ${d[0]} R ${d[1]}, calls ${callsOn}/${callsOff}, mounds ${m.count} (${em} by an edge), rings ${rings} (${er} by an edge)`);
    }
    await release();
  }
  await q2(page, () => {
    window.__questDriver.stop();
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_IWER__.stereoEnabled = false;
  });
  await setHead(page, CAB_HEAD);
  check(`${label}: both eyes drawn side by side for the comparison`, darkHalves === 0, `${darkHalves} dark halves`);
  check(`${label}: a frozen frame draws the same twice (max change ${repeat})`, repeat === 0, `max channel-sum change ${repeat}`);
  check(`${label}: along a driven Full sweep, culled and unculled pictures match in both eyes, at four headings (the unculled picture unculls the mounds and colony rings too)`, worst === 0 && selfUnculled, `max channel-sum change ${worst}; ${notes.join('; ')}`);
  check(`${label}: the comparison had mounds and colony rings by the frustum's sides (where a stale bound would show)`, edgeMounds >= 20 && edgeRings >= 6, `${edgeMounds} mound and ${edgeRings} ring placements by an edge over 12 frames`);
  check(`${label}: culling skips draws (turned left, fewer draw calls culled than unculled)`, savedCalls > 0, `up to ${savedCalls} draw calls fewer`);
  // Y to the table: nothing culled there, and no cab-only layers; Y back: culled again.
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'table', 3000);
  await xrFrames(page, 10);
  const t = await cs();
  const mt = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState);
  const ct = await q2(page, () => window.__MOUTHLIFE_QUEST__.closeUpState);
  check(`${label}: Y to the table: nothing culled, no mounds, no colony rings or dome shells`, (await cabState(page)).view === 'table' && !t.on && t.culled === 0 && !mt.visible && !ct.cab && ct.rings.length === 0, `culling ${JSON.stringify(t)}, mounds visible ${mt.visible}, close-up cab ${ct.cab}`);
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'cab', 3000);
  await xrFrames(page, 10);
  const c2 = await cs();
  check(`${label}: Y back to the cab: culled again`, (await cabState(page)).view === 'cab' && c2.on && c2.culled === c2.meshes, JSON.stringify(c2));
  // Back to a fresh Toronto run, parked on its start, for the Q3a checks that follow.
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 8);
}

/**
 * The table restored (in the Reduce Motion session, which starts at the table): nothing culled at the
 * start; Y to the cab culls; Y back gives the table's picture exactly as before.
 */
async function tableRestoreChecks(page, label) {
  const cs = () => q2(page, () => window.__MOUTHLIFE_QUEST__.cullingState);
  const c0 = await cs();
  check(`${label}: a Reduce Motion start at the table: nothing culled`, (await cabState(page)).view === 'table' && !c0.on && c0.culled === 0, JSON.stringify(c0));
  const moment = await q2(page, () => {
    const q = window.__MOUTHLIFE_QUEST__;
    q.holdSim(true);
    return q.pinVisualClock(q.pinVisualClock(null));
  });
  await xrFrames(page, 10);
  const before = await rgba(page, await shoot(page, 'q3b-table-before-y'));
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'cab', 3000);
  await xrFrames(page, 20);
  const c1 = await cs();
  const inCab = await q2(page, () => ({ mounds: window.__MOUTHLIFE_QUEST__.moundState.count, cab: window.__MOUTHLIFE_QUEST__.closeUpState.cab }));
  check(`${label}: Y to the cab: culled, the cab's close-up looks in`, (await cabState(page)).view === 'cab' && c1.on && c1.culled === c1.meshes && inCab.cab && inCab.mounds > 0, `culling ${JSON.stringify(c1)}, mounds ${inCab.mounds}`);
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'table', 3000);
  await xrFrames(page, 40);
  const after = await rgba(page, await shoot(page, 'q3b-table-after-y-and-back'));
  const c2 = await cs();
  const d = diffIn(before, after, wholeOf(before), 1);
  check(`${label}: Y back to the table: nothing culled, and the table's picture is the one before Y→cab→Y`, !c2.on && c2.culled === 0 && d.max <= 3, `max channel-sum change ${d.max} (${d.count} pixels changed at all), render clock pinned at ${moment.toFixed(2)}`);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.pinVisualClock(null));
}

/** The graphics settings: chosen before the session, they reach its layer (seen by a spy on XRWebGLLayer). */
async function cabGraphicsChecks(page, label) {
  const inits = await page.evaluate(() => window.__q3bLayerInits ?? null);
  const g = await q2(page, () => window.__MOUTHLIFE_QUEST__.graphicsSettings);
  check(`${label}: the session's layer was made at the framebuffer scale chosen before it (0.9, not the default)`, Array.isArray(inits) && inits.length >= 1 && inits[inits.length - 1].framebufferScaleFactor === 0.9, JSON.stringify(inits));
  // G1.1: MSAA. three.js asks for it (the context's antialias on the base layer path, a 4-sample target
  // on the projection layer path); what the eyes are drawn into is read during one XR draw.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.readMsaa());
  await xrFrames(page, 3);
  const msaa = await q2(page, () => window.__MOUTHLIFE_QUEST__.xrMsaa);
  const askedAa = msaa && msaa.contextAntialias === true && (msaa.path === 'projection layer' || (inits?.length && inits[inits.length - 1].antialias !== false && msaa.layerAntialias === true));
  // Under IWER the base layer's framebuffer is the page canvas's own (the default framebuffer), so its
  // SAMPLES is the canvas context's antialias, not a headset layer's: the effective headset samples
  // stay unverified. Only a drawn-into framebuffer of the session's own could say more.
  const own = msaa && msaa.framebuffer !== 'default';
  const msaaText = msaa
    ? `${msaa.path}, context antialias ${msaa.contextAntialias}, layer antialias ${msaa.layerAntialias}: ${own ? `drawn into the session's ${msaa.framebuffer} framebuffer with SAMPLES ${msaa.samples}` : `MSAA configured; effective headset samples unverified under IWER (default framebuffer, canvas context AA reads ${msaa.samples})`}`
    : 'not read';
  msaaReport.push({ label, text: msaaText });
  check(`${label}: MSAA asked for on the session's layer path (effective samples reported, not passed on)`, Boolean(askedAa), msaaText);
  check(`${label}: high fixed foveation handed to three.js, the cab drawn at detail 1`, g.foveation === 1 && g.xrFoveation === 1 && g.detail === 1 && g.detailDrawn === 1, JSON.stringify(g));
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ detail: 2 }));
  await xrFrames(page, 3);
  const g2 = await q2(page, () => window.__MOUTHLIFE_QUEST__.graphicsSettings);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ detail: 1 }));
  await xrFrames(page, 3);
  check(`${label}: the cab's detail setting is drawn on the next frame`, g2.detailDrawn === 2 && (await q2(page, () => window.__MOUTHLIFE_QUEST__.graphicsSettings)).detailDrawn === 1, `detail 2 drawn as ${g2.detailDrawn}`);
}

/**
 * Ground points round the cab that the left eye sees: in view (inside the edge), nothing in front of
 * them, between `near` and `far` metres flat from the eye. `filter(x, z)` picks the cells wanted.
 */
async function seenGround(page, { near, far, step = 0.5, filter = () => true, max = 400 }) {
  const eye = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0].eye;
  const g = await q2(page, () => window.__MOUTHLIFE_QUEST__.densityGrid());
  const board = { w: g.gridW * g.cellSize, d: g.gridH * g.cellSize };
  const cand = [];
  for (let dz = -far; dz <= far; dz += step) {
    for (let dx = -far; dx <= far; dx += step) {
      const d = Math.hypot(dx, dz);
      if (d < near || d > far) continue;
      const x = eye.x + dx;
      const z = eye.z + dz;
      if (x < 0.5 || z < 0.5 || x > board.w - 0.5 || z > board.d - 0.5) continue;
      if (filter(x, z)) cand.push({ x, z, d });
    }
  }
  const pts = await q2(page, (cand) => cand.map((c) => ({ x: c.x, y: window.__MOUTHLIFE_QUEST__.terrainY(c.x, c.z) + 0.01, z: c.z, d: c.d })), cand);
  const ndc = (await bothEyes(page, pts))[0].ndc;
  const inView = pts.filter((_p, k) => Math.abs(ndc[k].x) < 0.9 && Math.abs(ndc[k].y) < 0.9 && ndc[k].z > -1 && ndc[k].z < 1);
  const hits = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), inView);
  const seen = inView.filter((_p, k) => hits[k] === null);
  const px = await eyePx(page, seen);
  return seen.slice(0, max).map((p, k) => ({ ...p, px: px[k] }));
}

/** What each near-faded batch is, for check names. */
const FADE_BATCH_WHAT = { siteInst: 'colony crystal', acidPoolInst: 'acid pool', bridgeInst: 'bridge', sucroseInst: 'sucrose crystal', springInst: 'spring', beaconInst: 'beacon', siteHaloInst: 'colony halo', mutansInst: 'germ', mutansAuraInst: 'germ glow', shadowInst: 'ground shadow' };

/**
 * For each batch: its instance nearest the cab (sim held), looked at from 5 m on the first side whose
 * line to it meets nothing but itself, with and without its batch on one frozen frame. Returns one
 * result per batch: absent (no instance drawn), or ok with the pixels changed round it.
 */
async function fadeBatchesAt5m(page, label, names) {
  const out = [];
  const start = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0].eye;
  // The dash panel floats mid-view in front of the cab: left out of every picture here (both of each pair).
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('dash', true));
  for (const name of names) {
    // Acid pools are dropped by germs as they roam (one each 7 s at most): the sim runs until one lies.
    if (name === 'acidPoolInst' && (await q2(page, (n) => window.__MOUTHLIFE_QUEST__.entitySpots(n), name)).length === 0) {
      await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
      const lay = await until(async () => (await q2(page, (n) => window.__MOUTHLIFE_QUEST__.entitySpots(n), name)).length > 0, 40000);
      await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
      await xrFrames(page, 3);
      if (!lay) {
        out.push({ name, what: FADE_BATCH_WHAT[name], ok: false, detail: 'no acid pool was laid in 40 s of running sim' });
        continue;
      }
    }
    const spots = await q2(page, (n) => window.__MOUTHLIFE_QUEST__.entitySpots(n), name);
    if (spots.length === 0) {
      out.push({ name, absent: true });
      continue;
    }
    const what = FADE_BATCH_WHAT[name] ?? name;
    const flat = name === 'acidPoolInst';
    const sorted = spots.slice().sort((a, b) => flatDist(a, start) - flatDist(b, start));
    let done = null;
    for (const spot of sorted.slice(0, 4)) {
      // An acid pool lies on the street: look at a point just above its middle.
      const target = flat ? await surface(page, spot.x, spot.z, 0.03) : { x: spot.x, y: spot.y, z: spot.z };
      // Broadside first: a bridge is a thin cord along its axis, nearly nothing end on.
      const sides = [90, -90, 45, -45, 135, -135, 0, 180].map((deg) => spot.axis + (deg * Math.PI) / 180);
      for (const a of sides) {
        const back = { x: spot.x + 5 * Math.cos(a), z: spot.z + 5 * Math.sin(a) };
        // The brush and the dash sit mid-cab and turn with it: the cab faces 0.6 rad left of the instance
        // and the head turns 0.6 rad right, so the instance is mid-view and the cab's furniture left of it.
        await seatAt(page, back.x, back.z, heading(back, spot) - FADE_LOOK_ASIDE);
        const eye = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0].eye;
        const pitch = Math.atan2(target.y - eye.y, Math.hypot(target.x - eye.x, target.z - eye.z));
        await setHead(page, { ...CAB_HEAD, yaw: -FADE_LOOK_ASIDE, pitch: Math.max(-0.6, Math.min(0.4, pitch)) }, 4);
        const ndc = (await bothEyes(page, [target]))[0].ndc[0];
        if (!(Math.abs(ndc.x) < 0.7 && Math.abs(ndc.y) < 0.7 && ndc.z < 1)) continue;
        const [hit] = await q2(page, (p) => window.__MOUTHLIFE_QUEST__.xrFirstHit(p, 0), [target]);
        // Nothing in the way, or only the instance itself (the ray meets its near side, within its own size).
        if (hit !== null && (hit.cab || hit.gap > Math.max(0.6, spot.size * 1.5))) continue;
        const [px] = await eyePx(page, [target]);
        const release = await freezeFrame(page);
        const shown = await shotAfter(page, `q3b-fade-${name}-5m`);
        const hidden = await shotAfter(page, `q3b-fade-${name}-5m-hidden`, (n) => window.__MOUTHLIFE_QUEST__.hideLayer(n, true), name);
        await q2(page, (n) => window.__MOUTHLIFE_QUEST__.hideLayer(n, false), name);
        await release();
        const d = diffIn(shown, hidden, box(px, 14), 20);
        const flatDistance = Math.hypot(target.x - eye.x, target.z - eye.z);
        done = { name, what, ok: d.count >= FADE_SEEN_PX, detail: `${d.count} pixels changed by more than 20 round (${px.x.toFixed(0)}, ${px.y.toFixed(0)}), ${flatDistance.toFixed(2)} m flat from the eye, instance ${spot.i} of ${spots.length}, size ${spot.size.toFixed(2)}${hit ? `, ray met its own near side ${hit.gap.toFixed(2)} short of the centre` : ''}` };
        break;
      }
      if (done) break;
    }
    out.push(done ?? { name, what, ok: false, detail: `no side with a clear line to any of its ${spots.length} instances` });
  }
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('dash', false));
  await setHead(page, CAB_HEAD);
  return out;
}

/**
 * The ragged edge: the on-minus-off edge series must spread at least this far about its median (px).
 * Measured 1.33 px in three runs with the warp capped at 0.12 (the frame is frozen and the pose fixed, so
 * it repeats). With no warp it would be near 0, not exactly 0: the grain and the rim colour still nudge
 * the colour-threshold edge a little. 0.5 px leaves a margin of more than 2.5x.
 */
const RAGGED_MIN_PX = 0.5;
/**
 * Grain: a spot counts as finer at this ratio of its texture on to off, and this share of the spots must.
 * Measured on the wiped street from the seat: 88% of about 400 spots at x1.1 (90% at x1.05), and 88-94%
 * from three other seats.
 */
const GRAIN_SPOT_RATIO = 1.1;
const GRAIN_SPOT_SHARE = 0.75;
/** Without the patch, a spot of clean enamel spreads 0.5 levels or less; over this many, something else is in its box. */
const GRAIN_EDGE = 2;
/** A near-faded entity 5 m out must change at least this many pixels round its centre when hidden. */
const FADE_SEEN_PX = 25;
/** How far the cab faces aside of a near-faded entity looked at from 5 m (rad); the head turns back to it. */
const FADE_LOOK_ASIDE = 0.6;

/**
 * The lone foam spark from 3 m (G1 fix rounds). Its backdrop, sparks left out, must stand out from the
 * spark's own colour (the three channel differences added) at every one of the central 3 x 3 pixels by at
 * least SPARK_BACKDROP_CONTRAST, and be even: SPARK_BACKDROP_EVEN_SHARE of the 9 x 9 box round it within
 * SPARK_BACKDROP_EVEN of the centre pixel (so a dot of 2 to 4 px falls on that colour wherever it lands).
 * A white spark on the Rogers Centre's white roof changes almost nothing. Of the clear lines tried for a
 * spark, the one with the highest least contrast is taken.
 */
const SPARK_BACKDROP_CONTRAST = 120;
const SPARK_BACKDROP_EVEN = 60;
const SPARK_BACKDROP_EVEN_SHARE = 0.9;
/** A puff of foam thins out at the end of its life: only one drawn at this cover or more is judged. */
const SPARK_MIN_COVER = 0.6;
/**
 * Seen from 3 m: the summed change over a 9 x 9 box round its pixel must reach SPARK_ENERGY_FLOOR, and its
 * largest change anywhere SPARK_ANYWHERE_MIN. Both go with the backdrop's contrast times the puff's cover:
 * over fifteen runs (contrast 247 to 543, cover 0.70 to 1, every control 0) the energy read 4.6 to 20 times
 * that and the largest change 0.81 to 1.07 times. The floors are half of the worst reading at the least
 * contrast (SPARK_BACKDROP_CONTRAST) and cover (SPARK_MIN_COVER) the rules let through.
 */
const SPARK_ENERGY_FLOOR = 165;
const SPARK_ANYWHERE_MIN = 29;

/** The street look, Toronto: the plaque edge, grain, mounds, a real scrub, rings, a germ, foam, tufts, the skyline and the budget. */
async function cabStreetChecks(page, label) {
  await page.evaluate(driverSource());
  const cart = await autopilotCartridge(page);
  const Q = () => window.__MOUTHLIFE_QUEST__;
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 6);

  // Budget 1: parked on Toronto's start.
  await setHead(page, CAB_HEAD);
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  await xrFrames(page, 4);
  await shoot(page, 'q3b-cab-parked-toronto');

  // ---- The far field: the near street patch (5-12 m) changes nothing 14 m and further out (G3.1's whole-street ambient and dense-plaque look held off so this isolates Q3b's near detail) ----
  await setHead(page, { ...CAB_HEAD, pitch: -0.05 });
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  const farField = await seenGround(page, { near: 14, far: 34, step: 2 });
  let release = await freezeFrame(page);
  const farOn = await shotAfter(page, 'q3b-far-patch-on', () => {
    window.__MOUTHLIFE_QUEST__.lightPoolLook('g2');
    window.__MOUTHLIFE_QUEST__.quietPlaqueLook(false);
  });
  const farOff = await shotAfter(page, 'q3b-far-patch-off', () => window.__MOUTHLIFE_QUEST__.setStreetPatch(false));
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.setStreetPatch(true);
    window.__MOUTHLIFE_QUEST__.lightPoolLook('pool');
    window.__MOUTHLIFE_QUEST__.quietPlaqueLook(true);
  });
  await release();
  // Floor fractional projected coordinates before building pixel boxes so radius 0 reads exactly 1 pixel and radius 2 reads 25 pixels (5x5).
  const farPx = (p) => ({ x: Math.floor(p.x), y: Math.floor(p.y) });
  const farCenterD = farField.map((c) => diffIn(farOn, farOff, box(farPx(c.px), 0), 1).max);
  // A far spot peeking <0.45° (~3 px) over a foreground hill crest inside the 5-12 m patch band has near-field
  // enamel inside its 5x5 box(c.px, 2) (e.g. Toronto's incisor crest at d=8.5 m sits 1.6 px below (19.5, 7.97),
  // uncovered once G3 varied mound heights). Keep the full 5x5 box on every non-grazing far spot AND the exact
  // centre pixel on all far spots.
  const farEye = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0].eye;
  const farClearMask = await q2(page, ({ spots, eye }) => {
    const q = window.__MOUTHLIFE_QUEST__;
    return spots.map((c) => {
      const flat = Math.hypot(c.x - eye.x, c.z - eye.z);
      const angT = Math.atan2(c.y - eye.y, flat);
      const ux = (c.x - eye.x) / flat;
      const uz = (c.z - eye.z) / flat;
      for (let d = 3; d <= 12.5; d += 0.5) {
        const y = q.terrainY(eye.x + ux * d, eye.z + uz * d);
        if (y !== null && ((angT - Math.atan2(y - eye.y, d)) * 180) / Math.PI < 0.45) return false;
      }
      return true;
    });
  }, { spots: farField, eye: farEye });
  const farBoxD = farField.filter((_c, i) => farClearMask[i]).map((c) => diffIn(farOn, farOff, box(farPx(c.px), 2), 1).max);
  const nearField = await seenGround(page, { near: 2, far: 5, step: 0.5 });
  const nearD = nearField.filter((c) => diffIn(farOn, farOff, box(c.px, 2), 1).max > 3).length;
  check(
    `${label}: the far field (14 m and out) is unchanged by the street patch, while the street near the nose changes`,
    farField.length >= 5 && farBoxD.length >= 5 && Math.max(...farCenterD) <= 3 && Math.max(...farBoxD) <= 3 && nearD >= nearField.length * 0.5,
    `max centre change ${Math.max(0, ...farCenterD)} over ${farField.length} far spots, max 5x5 box change ${Math.max(0, ...farBoxD)} over ${farBoxD.length} crest-clear far spots; ${nearD}/${nearField.length} spots 2-5 m out change`,
  );

  // ---- Mounds: drawn near the nose and seen ----
  await setHead(page, { ...CAB_HEAD, pitch: -0.35 });
  const P0 = { x: TORONTO_START.x, z: 19.5 };
  const toward = -Math.PI / 2; // north
  await seatAt(page, P0.x, P0.z, toward);
  await xrFrames(page, 4);
  const ms = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState);
  const eye0 = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0].eye;
  const moundPts = [];
  for (const m of ms.drawn) {
    const d = flatDist(m, eye0);
    if (d >= 2.5 && d <= 8) moundPts.push(await surface(page, m.x, m.z, 0.05));
  }
  const mNdc = (await bothEyes(page, moundPts))[0].ndc;
  const mInView = moundPts.filter((_p, k) => Math.abs(mNdc[k].x) < 0.9 && Math.abs(mNdc[k].y) < 0.9 && mNdc[k].z < 1);
  const mHits = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), mInView);
  // A mound's own top is in front of the point on it; anything else in front (the cab, a colony) hides it.
  const mSeen = mInView.filter((_p, k) => !mHits[k] || /mound/.test(mHits[k].name));
  const mPx = await eyePx(page, mSeen);
  release = await freezeFrame(page);
  const withM = await shotAfter(page, 'q3b-mounds');
  const withoutM = await shotAfter(page, 'q3b-mounds-hidden', () => window.__MOUTHLIFE_QUEST__.hideLayer('mounds', true));
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('mounds', false));
  await release();
  const mChanged = mPx.filter((p) => diffIn(withM, withoutM, box(p, 2), 12).count >= 5).length;
  check(`${label}: mounds stand on the dirty street near the nose, seen from the seat (2.5-8 m)`, ms.visible && ms.count > 20 && ms.count <= ms.cap && mSeen.length >= 10 && mChanged >= mSeen.length * 0.6, `${ms.count} drawn (cap ${ms.cap}); ${mChanged}/${mSeen.length} seen mounds change the picture when hidden`);

  // ---- A real scrub: drive 2 units ahead with the trigger held; the edge moves, a control does not ----
  const stripZ = [14.2, 12.4]; // far enough ahead to show over the goal card
  const stripPts = (dx) => [stripZ[0], (stripZ[0] + stripZ[1]) / 2, stripZ[1]].map((z) => ({ x: P0.x + dx, z }));
  const project = async (pts) => eyePx(page, await Promise.all(pts.map((p) => surface(page, p.x, p.z, 0.01))));
  const scrubBox = async (dx) => {
    const px = await project(stripPts(dx));
    const xs = px.map((p) => p.x);
    const ys = px.map((p) => p.y);
    // A thin column up the strip's middle.
    return { x0: Math.min(...xs) - 3, x1: Math.max(...xs) + 3, y0: Math.min(...ys), y1: Math.max(...ys) };
  };
  const strip = await scrubBox(0);
  const control = await scrubBox(-2.5);
  const share = (img, r) => {
    let p = 0;
    let n = 0;
    eachPx(img, r, (_x, _y, i) => {
      n++;
      if (isPlaquePx(img, i)) p++;
    });
    return n ? p / n : 0;
  };
  /** The lowest plaque row up the strip's middle column (the near edge of the dirt), in pixels. */
  const edgeRow = (img, r) => {
    const x = Math.round((r.x0 + r.x1) / 2);
    for (let y = Math.ceil(r.y1); y >= Math.floor(r.y0) - 60 && y >= 0; y--) {
      let run = 0;
      for (let k = 0; k < 4; k++) if (isPlaquePx(img, ((y - k) * img.w + x) * 4)) run++;
      if (run === 4) return y;
    }
    return -1;
  };
  release = await freezeFrame(page);
  const beforeScrub = await shotAfter(page, 'q3b-edge-before-scrub');
  await release();
  const pops0 = (await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState)).pops.length;
  await seatAt(page, P0.x, stripZ[0] + 0.2, toward);
  await q2(page, (z) => {
    window.__questDriver.goto({ x: 7.5, z }, { scrub: true, reach: 0.15 });
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  }, stripZ[1] - 0.2);
  // The first mound popped on the way, with its burst still alive in the same frame.
  const pop = await page
    .waitForFunction(
      (n) => {
        const q = window.__MOUTHLIFE_QUEST__;
        const pops = q.moundState.pops;
        if (pops.length <= n) return false;
        const p = pops[pops.length - 1];
        // The pop's own burst: its sparks are 0.18 in size (foam's are 0.7).
        const own = q.liveSparks().filter((s) => Math.abs(s.size - 0.18) < 1e-6 && Math.hypot(s.x - p.x, s.z - p.z) <= 0.6).length;
        return { ...p, bursts: own, near: q.burstsNear(p.x, p.z, 0.6) };
      },
      pops0,
      { timeout: 8000, polling: 'raf' },
    )
    .then((h) => h.jsonValue())
    .catch(() => null);
  await until(() => q2(page, () => window.__questDriver.arrived), 8000);
  await q2(page, () => {
    window.__questDriver.stop();
    window.__MOUTHLIFE_QUEST__.holdSim(true);
  });
  const msAfter = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState);
  check(`${label}: scrubbing a mounded cell pops it through a burst, and that mound is gone`, !!pop && pop.bursts >= 3 && !msAfter.drawn.some((d) => d.cell === pop.cell), pop ? `cell ${pop.cell} at (${pop.x.toFixed(2)}, ${pop.z.toFixed(2)}): ${pop.bursts} of its own burst sparks there (${pop.near} sparks in all); ${msAfter.pops.length - pops0} pops in all` : 'no pop');
  await seatAt(page, P0.x, P0.z, toward);
  release = await freezeFrame(page);
  const afterScrub = await shotAfter(page, 'q3b-edge-after-scrub');
  await release();
  // The raggedness, seen from beside the strip (its edges run up the view, left of the dash).
  await setHead(page, { ...CAB_HEAD, pitch: -0.45 });
  await seatAt(page, P0.x + 1.8, 18.6, toward);
  release = await freezeFrame(page);
  const sideOn = await shotAfter(page, 'q3b-edge-strip-patch-on');
  const sideOff = await shotAfter(page, 'q3b-edge-strip-patch-off', () => window.__MOUTHLIFE_QUEST__.setStreetPatch(false));
  const gScrub = await q2(page, () => window.__MOUTHLIFE_QUEST__.graphicsSettings);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setStreetPatch(true));
  await release();
  // The strip's two edges are a known boundary: the sim's brush swept them straight along z. Across the
  // strip's projected middle line (stepping along its longer screen axis), the first plaque pixel on each
  // side; an edge's raggedness is how far it wanders from its own running median over 11 steps (the slow
  // bend of perspective and the strip's ends taken out), patch on against off, same frame and detail.
  const mids = await project([{ x: P0.x, z: stripZ[0] - 0.15 }, { x: P0.x, z: stripZ[1] + 0.25 }]);
  const alongX = Math.abs(mids[1].x - mids[0].x) >= Math.abs(mids[1].y - mids[0].y);
  const edges = (img) => {
    const out = [];
    const [a0, a1] = alongX ? [mids[0].x, mids[1].x] : [mids[0].y, mids[1].y];
    for (let s = Math.ceil(Math.min(a0, a1)); s <= Math.floor(Math.max(a0, a1)); s++) {
      const t = (s - a0) / (a1 - a0);
      const c = Math.round(alongX ? mids[0].y + (mids[1].y - mids[0].y) * t : mids[0].x + (mids[1].x - mids[0].x) * t);
      const at = (u) => (alongX ? (u * img.w + s) * 4 : (s * img.w + u) * 4);
      const lim = alongX ? img.h : img.w;
      if (isPlaquePx(img, at(c))) continue;
      const scan = (dir) => {
        for (let k = 1; k < 160; k++) {
          const u = c + dir * k;
          if (u < 1 || u + dir < 1 || u >= lim - 2) return null;
          if (isPlaquePx(img, at(u)) && isPlaquePx(img, at(u + dir))) return u;
        }
        return null;
      };
      const lo = scan(-1);
      const hi = scan(1);
      if (lo !== null && hi !== null) out.push({ s, lo, hi });
    }
    return out;
  };
  const wander = (rows, key) => {
    if (rows.length < 12) return { mean: 0, n: rows.length };
    let tot = 0;
    for (let q = 0; q < rows.length; q++) {
      const win = rows.slice(Math.max(0, q - 5), q + 6).map((r) => r[key]).sort((x, y) => x - y);
      tot += Math.abs(rows[q][key] - win[win.length >> 1]);
    }
    return { mean: tot / rows.length, n: rows.length };
  };
  const eOn = edges(sideOn);
  const eOff = edges(sideOff);
  const [lOn, rOn, lOff, rOff] = [wander(eOn, 'lo'), wander(eOn, 'hi'), wander(eOff, 'lo'), wander(eOff, 'hi')];
  const ragOn = (lOn.mean + rOn.mean) / 2;
  const ragOff = (lOff.mean + rOff.mean) / 2;
  // The patch's own raggedness: on the same frame and pose, at each step both pictures have, how far the
  // patched edge sits from the unpatched one; its spread about its median (a steady shift taken out) is
  // what the warp adds, whatever the unpatched edge does.
  const offAt = new Map(eOff.map((r) => [r.s, r]));
  const both = eOn.filter((r) => offAt.has(r.s));
  const spreadOf = (key) => {
    const d = both.map((r) => r[key] - offAt.get(r.s)[key]);
    if (d.length === 0) return 0;
    const med = d.slice().sort((x, y) => x - y)[d.length >> 1];
    return d.reduce((a, v) => a + Math.abs(v - med), 0) / d.length;
  };
  const ragDiff = (spreadOf('lo') + spreadOf('hi')) / 2;
  check(`${label}: the plaque edge is ragged from the seat: on one frame and pose, the strip's swept edges with the patch wander from where they are without it (by at least ${RAGGED_MIN_PX} px about their median shift; detail ${gScrub.detailDrawn})`, both.length >= 20 && ragDiff >= RAGGED_MIN_PX, `mean spread of the on-minus-off edge series ${ragDiff.toFixed(2)} px over ${both.length} steps along ${alongX ? 'x' : 'y'}; wander about their own smooth line ${ragOn.toFixed(2)} px on vs ${ragOff.toFixed(2)} px off (edges ${lOn.mean.toFixed(2)}/${rOn.mean.toFixed(2)} vs ${lOff.mean.toFixed(2)}/${rOff.mean.toFixed(2)})`);
  // Grain: clean enamel 2-6 m ahead, spots every 0.25 m: the luminance spread along each row of a small
  // box round each clean spot (a straight-line trend removed), patch on against off, one frozen frame.
  // A fresh run has no clean enamel in view of the seat (the old alley's clean spots were off the paintable
  // enamel), so the plaque is wiped for the measurement (a test fixture, sim held) and put back after;
  // the pops' sparks are left out of both pictures. The seat looks north up the street from the start.
  await setHead(page, { ...CAB_HEAD, pitch: -0.5 });
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.setPlaqueCleared(true);
    window.__MOUTHLIFE_QUEST__.hideLayer('sparks', true);
  });
  await seatAt(page, TORONTO_START.x, TORONTO_START.z + 2, -Math.PI / 2);
  const gridE = await q2(page, () => window.__MOUTHLIFE_QUEST__.densityGrid());
  const boardW = gridE.gridW * gridE.cellSize;
  const boardD = gridE.gridH * gridE.cellSize;
  const paintableAt = (x, z) => x >= 0 && z >= 0 && x < boardW && z < boardD && gridE.paintable[Math.floor(z / gridE.cellSize) * gridE.gridW + Math.floor(x / gridE.cellSize)] === 1;
  const cleanSpots = await seenGround(page, { near: 2, far: 6, step: 0.25, filter: (x, z) => [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].every(([dx, dz]) => paintableAt(x + dx, z + dz)) });
  const grainPose = { x: TORONTO_START.x, z: TORONTO_START.z + 2 };
  release = await freezeFrame(page);
  const alleyOn = await shotAfter(page, 'q3b-grain-street-patch-on');
  const alleyOff = await shotAfter(page, 'q3b-grain-street-patch-off', () => window.__MOUTHLIFE_QUEST__.setStreetPatch(false));
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setStreetPatch(true));
  await release();
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.setPlaqueCleared(false);
    window.__MOUTHLIFE_QUEST__.hideLayer('sparks', false);
  });
  const spread = (img, c) => {
    let t = 0;
    for (let y = Math.round(c.px.y) - 8; y <= Math.round(c.px.y) + 8; y++) t += rowVariation(img, { x0: c.px.x - 10, x1: c.px.x + 10, y0: y });
    return t / 17;
  };
  // A pillar, a card or the brush in a spot's box puts a hard edge into both pictures and says nothing of the
  // street. Clean enamel drawn without the patch is smooth, so a spot over GRAIN_EDGE there is left out.
  const plainSpots = cleanSpots.map((c) => ({ on: spread(alleyOn, c), off: spread(alleyOff, c) })).filter((g) => g.off <= GRAIN_EDGE);
  const perOn = plainSpots.map((g) => g.on);
  const perOff = plainSpots.map((g) => g.off);
  const tOn = perOn.reduce((a, v) => a + v, 0) / Math.max(1, plainSpots.length);
  const tOff = perOff.reduce((a, v) => a + v, 0) / Math.max(1, plainSpots.length);
  // Not only on average: most spots, each on its own, have more texture with the patch.
  const grainRatios = perOn.map((v, k) => v / Math.max(1e-9, perOff[k]));
  const finer = grainRatios.filter((r) => r >= GRAIN_SPOT_RATIO).length;
  check(`${label}: grain: clean enamel near the nose has more fine texture with the patch than without, on average and at ${Math.round(GRAIN_SPOT_SHARE * 100)}% of the spots each (same frame and detail)`, plainSpots.length >= Math.max(8, cleanSpots.length / 2) && tOn >= tOff * 1.12 && finer >= plainSpots.length * GRAIN_SPOT_SHARE, `luminance spread along rows (trend removed) ${tOn.toFixed(2)} vs ${tOff.toFixed(2)} (x${(tOn / Math.max(1e-9, tOff)).toFixed(2)}) round ${plainSpots.length} of ${cleanSpots.length} clean spots 2-6 m out (the others have an edge in their box; seat ${grainPose.x.toFixed(1)}, ${grainPose.z.toFixed(1)}, plaque wiped); ${finer}/${plainSpots.length} spots at x${GRAIN_SPOT_RATIO} or more (per spot x${Math.min(Infinity, ...grainRatios).toFixed(2)}-x${Math.max(0, ...grainRatios).toFixed(2)}, median x${(grainRatios.slice().sort((a, b) => a - b)[grainRatios.length >> 1] ?? 0).toFixed(2)})`);
  const [s0, s1, c0, c1] = [share(beforeScrub, strip), share(afterScrub, strip), share(beforeScrub, control), share(afterScrub, control)];
  const [e0, e1] = [edgeRow(beforeScrub, strip), edgeRow(afterScrub, strip)];
  check(`${label}: a real scrub clears the strip it drove (plaque share before vs after) and leaves a control strip 2.5 units over as it was`, s0 >= 0.6 && s1 <= 0.25 && Math.abs(c1 - c0) <= 0.1, `strip ${(s0 * 100).toFixed(0)}% -> ${(s1 * 100).toFixed(0)}%, control ${(c0 * 100).toFixed(0)}% -> ${(c1 * 100).toFixed(0)}%`);
  check(`${label}: the plaque's near edge moves up the strip, toward the dirty side, by 10 px or more (the strip is about 18 px deep)`, e0 >= 0 && e1 >= 0 && e0 - e1 >= 10, `edge row ${e0} -> ${e1}`);

  // ---- A colony ring, 5 m off: drawn, and the right size on screen ----
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 6);
  await setHead(page, { ...CAB_HEAD, pitch: -0.3 });
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  const rings = (await q2(page, () => window.__MOUTHLIFE_QUEST__.closeUpState)).rings;
  const ring = rings.slice().sort((a, b) => flatDist(a, TORONTO_START) - flatDist(b, TORONTO_START))[0];
  if (ring) {
    const back = { x: ring.x - 5, z: ring.z };
    await seatAt(page, back.x, back.z, heading(back, ring));
    const rim = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map((k) => surface(page, ring.x + ring.radius * Math.cos((k * Math.PI) / 4), ring.z + ring.radius * Math.sin((k * Math.PI) / 4), 0.04)));
    const rimPx = await eyePx(page, rim);
    const want = { x0: Math.min(...rimPx.map((p) => p.x)), x1: Math.max(...rimPx.map((p) => p.x)) };
    release = await freezeFrame(page);
    const withR = await shotAfter(page, 'q3b-colony-ring');
    const withoutR = await shotAfter(page, 'q3b-colony-ring-hidden', () => window.__MOUTHLIFE_QUEST__.hideLayer('rings', true));
    await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('rings', false));
    await release();
    const pad = (want.x1 - want.x0) * 0.5;
    const ys = rimPx.map((p) => p.y);
    const d = diffIn(withR, withoutR, { x0: want.x0 - pad, x1: want.x1 + pad, y0: Math.min(...ys) - 10, y1: Math.max(...ys) + 10 }, 8); // (a farther ring shows just above)
    const ratio = (d.bounds.x1 - d.bounds.x0) / (want.x1 - want.x0);
    check(`${label}: a colony's ground ring is drawn 2 m across: on screen its width matches the projected 2 m within 15%`, rimPx.every((p) => p.inView) && d.count >= 100 && ratio >= 0.85 && ratio <= 1.15, `${d.count} ring pixels, width ${(d.bounds.x1 - d.bounds.x0).toFixed(0)} px vs ${(want.x1 - want.x0).toFixed(0)} px projected (ratio ${ratio.toFixed(2)}), radius ${ring.radius} units`);
  } else check(`${label}: a colony ring to look at`, false, 'no rings');

  // ---- A germ: seen at 5 m; at 0.5 m from the seat it fades and nothing lands on the cab; out again, seen ----
  await setHead(page, CAB_HEAD);
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  const spawned = await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.germSpots())).length > 0, 30000);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
  if (spawned) {
    await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
    const eye = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0].eye;
    // An unobstructed window 5 m out: the first bearing whose germ-height points nothing covers.
    let spot = null;
    for (const deg of [-25, 25, -15, 15, -35, 35, -5, 5]) {
      const a = (deg * Math.PI) / 180;
      const at = { x: eye.x + 5 * Math.cos(a), z: eye.z + 5 * Math.sin(a) };
      const pts = [await surface(page, at.x, at.z, 0.25), await surface(page, at.x, at.z, 0.5)];
      const ndc = (await bothEyes(page, pts))[0].ndc;
      const hits = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), pts);
      if (ndc.every((n) => Math.abs(n.x) < 0.8 && Math.abs(n.y) < 0.8 && n.z < 1) && hits.every((h) => h === null || /mutans|germ|strep/i.test(h.name))) {
        spot = { ...at, a, px: (await eyePx(page, [pts[0]]))[0] };
        break;
      }
    }
    const away = { x: eye.x - 20, z: eye.z };
    const germAt = (p) => q2(page, (p) => window.__MOUTHLIFE_QUEST__.placeGerm(0, p.x, p.z), p);
    if (spot) {
      release = await freezeFrame(page);
      await germAt(spot);
      const far5 = await shotAfter(page, 'q3b-germ-5m');
      await germAt(away);
      const none = await shotAfter(page, 'q3b-germ-away');
      const near = { x: eye.x + 0.5 * Math.cos(spot.a), z: eye.z + 0.5 * Math.sin(spot.a) };
      await germAt(near);
      const close = await shotAfter(page, 'q3b-germ-0.5m');
      await germAt(spot);
      const back5 = await shotAfter(page, 'q3b-germ-5m-again');
      // A germ beside the cab, for the screenshot: 2.2 m out, 50° to the right.
      await germAt({ x: eye.x + 2.2 * Math.cos(0.87), z: eye.z + 2.2 * Math.sin(0.87) });
      await setHead(page, { ...CAB_HEAD, yaw: -0.6, pitch: -0.35 }, 4);
      await shoot(page, 'q3b-germ-beside-cab');
      await setHead(page, CAB_HEAD, 4);
      await release();
      const win = box(spot.px, 30);
      const seen5 = diffIn(far5, none, win, 30).count;
      const again5 = diffIn(back5, none, win, 30).count;
      const closeD = diffIn(close, none, wholeOf(close), 30);
      const closeAll = closeD.count;
      check(`${label}: a germ 5 m out in an open window is seen`, seen5 >= 60, `${seen5} pixels changed round (${spot.px.x.toFixed(0)}, ${spot.px.y.toFixed(0)})`);
      check(`${label}: the germ 0.5 m from the seat has faded out: no pixels of it anywhere, none on the cab shell`, closeAll === 0, `${closeAll} pixels changed against no germ${closeAll ? ` in x ${closeD.bounds.x0}-${closeD.bounds.x1}, y ${closeD.bounds.y0}-${closeD.bounds.y1}` : ''}`);
      check(`${label}: moved back out to 5 m, the germ is seen again`, again5 >= 60 && Math.abs(again5 - seen5) <= seen5 * 0.1, `${again5} pixels (first time ${seen5})`);
    } else check(`${label}: an open window 5 m out for the germ`, false, 'every bearing covered');
  } else check(`${label}: a germ spawns in Toronto within 30 s`, false, 'none');

  // ---- The per-fragment near fade leaves the street's other entities whole at 5 m ----
  // Each batch the near fade patches per fragment (closeUp.ts): one instance looked at from 5 m on a side
  // whose line to it meets nothing else, the batch hidden and shown on one frozen frame; the instance must
  // change the picture round its own pixel. Batches the city does not have are reported, not failed.
  // Toronto always has colony crystals and germs (whose acid pools are waited for), so the check can't
  // pass on an empty street: the colony crystal must be there, and at least four batches checked.
  const fadeSeen = await fadeBatchesAt5m(page, label, ['siteInst', 'acidPoolInst', 'bridgeInst', 'sucroseInst', 'springInst', 'beaconInst']);
  for (const r of fadeSeen) {
    if (r.absent) console.log(`      (${label}: no ${r.name} in this city)`);
    else check(`${label}: near fade: a ${r.what} 5 m out is drawn (hiding its batch changes the picture round it)`, r.ok, r.detail);
  }
  const fadeChecked = fadeSeen.filter((r) => !r.absent);
  check(`${label}: near fade: the colony crystals are on the street, and at least 4 batches were checked`, fadeChecked.some((r) => r.name === 'siteInst') && fadeChecked.length >= 4, `checked: ${fadeChecked.map((r) => r.name).join(', ') || 'none'}; absent: ${fadeSeen.filter((r) => r.absent).map((r) => r.name).join(', ') || 'none'}`);

  // ---- Foam at Full; budget 2 (driving at Full) and 3 (a disclose with foam) ----
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 6);
  await setHead(page, CAB_HEAD);
  await q2(page, ({ cart }) => {
    window.__questDriver.sweep(cart, 0, { scrub: true, full: true });
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  }, { cart });
  await page.waitForTimeout(1500);
  await shoot(page, 'q3b-foam-scrubbing-full');
  await press(page, 'left', 'x-button');
  await page.waitForTimeout(250);
  release = await freezeFrame(page);
  await q2(page, () => window.__questDriver.stop());
  const sparks = await q2(page, () => window.__MOUTHLIFE_QUEST__.liveSparks());
  const eyeF = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0].eye;
  // One puff of foam (not a bubble, which is clear in the middle, nor one about to go) looked at from 3 m, 1 m and
  // 0.5 m, drawn alone: every other spark and mote is left out of both pictures of each pair, so nothing
  // else can cross the pixel measured, and the pair is that spark against no sparks at all, at one
  // pinned moment. The side to look from is one whose line to the spark meets nothing solid at 3 m.
  const foam = sparks.filter((p) => p.kind === 'puff' && p.cover >= SPARK_MIN_COVER && p.y > eyeF.y - 1.2);
  const clearance = (p) => Math.min(Infinity, ...sparks.filter((o) => o !== p).map((o) => Math.hypot(o.x - p.x, o.y - p.y, o.z - p.z)));
  // Candidates, the most isolated first. A spark can be boxed in (under the cab, by a colony, against a
  // slope), so each is tried from eight bearings, level and from 30° above, until the lines from 3 m to
  // its middle and round its disc meet nothing solid; the next candidate is tried if none does.
  const candidates = foam.sort((a, b) => clearance(b) - clearance(a)).slice(0, 6);
  if (candidates.length > 0 && sparks.length >= 5) {
    // The head leaves the seat to look at one spark: the lean fade would black the view, so it is left out.
    // The dash cards float over everything (no depth test), and a line through a card's face passes its
    // frame without meeting anything solid: from out of the seat a card can stand over the spark. They
    // are left out of every picture here, so the spark is judged on the spark.
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.hideOverlay(true);
      window.__MOUTHLIFE_QUEST__.hideLayer('dash', true);
    });
    const fwd = (await cabState(page)).cab.forward;
    let pick = null;
    let refP = null;
    const headAt = async (dir, dist) => {
      const head = { x: pick.x + dir.x * dist, y: pick.y + dir.y * dist, z: pick.z + dir.z * dist };
      const ref = await q2(page, (p) => window.__MOUTHLIFE_QUEST__.refFromCartridge(p), head);
      const d = { x: refP.x - ref.x, y: refP.y - ref.y, z: refP.z - ref.z };
      await setHead(page, { x: ref.x, y: ref.y, z: ref.z, yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)) }, 4);
    };
    // Bearings round the cab's forward, side-on first (the cab's own furniture is ahead and behind).
    const bearings = [90, -90, 45, -45, 135, -135, 180, 0].map((deg) => Math.atan2(fwd.z, fwd.x) + (deg * Math.PI) / 180);
    const dirs = [];
    for (const up of [0, Math.PI / 6]) for (const b of bearings) dirs.push({ x: Math.cos(b) * Math.cos(up), y: Math.sin(up), z: Math.sin(b) * Math.cos(up) });
    let dir = null;
    let tried = 0;
    const backdrops = [];
    let chosen = null;
    for (const cand of candidates) {
      pick = cand;
      const { color } = await q2(page, (i) => window.__MOUTHLIFE_QUEST__.sparkSlot(i), pick.slot);
      refP = await q2(page, (p) => window.__MOUTHLIFE_QUEST__.refFromCartridge(p), pick);
      let best = null;
      for (const d of dirs) {
        tried++;
        await headAt(d, 3);
        // The whole puff, not only its middle, must be in the clear: with its middle in the open, most of
        // it can still be behind an edge (the street, a rail of the cab), and then it barely changes the
        // picture from 3 m. Its middle and four points round it, across the line of sight.
        const len = Math.hypot(d.z, d.x) || 1;
        const R = { x: -d.z / len, y: 0, z: d.x / len };
        const U = { x: d.y * R.z - d.z * R.y, y: d.z * R.x - d.x * R.z, z: d.x * R.y - d.y * R.x };
        const r = pick.size * 0.15;
        const disc = [pick, ...[R, U].flatMap((v) => [1, -1].map((k) => ({ x: pick.x + v.x * r * k, y: pick.y + v.y * r * k, z: pick.z + v.z * r * k })))];
        const hits = await q2(page, (p) => window.__MOUTHLIFE_QUEST__.xrFirstHit(p, 0), disc);
        if (!hits.every((h) => h === null)) continue;
        // It must also stand out from what is behind it: foam is pale, and against the white of the Rogers
        // Centre's roof (or a white tower) it changes the picture by about as little as nothing. So the
        // backdrop round its pixel, sparks left out, must differ from its own colour by SPARK_BACKDROP_CONTRAST.
        // Judged per pixel over the central 3 x 3 (the least contrast) with an even 9 x 9 round it, and of
        // the lines that pass, the one with the highest least contrast is kept.
        const [bpx] = await eyePx(page, [pick]);
        const backdrop = await shotAfter(page, `q3b-spark-backdrop-${tried}`, () => window.__MOUTHLIFE_QUEST__.hideLayer('sparks', true));
        await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('sparks', false));
        const own = [1, 3, 5].map((k) => parseInt(color.slice(k, k + 2), 16));
        const bd = backdropAround(backdrop, bpx, own);
        const passes = bpx.inView && bd.min >= SPARK_BACKDROP_CONTRAST && bd.even >= SPARK_BACKDROP_EVEN_SHARE;
        backdrops.push(`${tried}: ${color} least ${bd.min.toFixed(0)} mean ${bd.mean.toFixed(0)} even ${(bd.even * 100).toFixed(0)}%${passes ? ' (clear)' : ''}`);
        if (passes && (!best || bd.min > best.bd.min)) best = { d, bd };
      }
      if (best) {
        dir = best.d;
        chosen = best.bd;
        break;
      }
    }
    if (dir) await q2(page, (slot) => window.__MOUTHLIFE_QUEST__.soloSpark(slot), pick.slot);
    const lookFrom = async (dist, unfaded = false, control = false) => {
      await headAt(dir, dist);
      const [px] = await eyePx(page, [pick]);
      const tag = `${dist}m${unfaded ? '-unfaded' : ''}`;
      let shown;
      let hidden;
      let hidden2 = null;
      if (unfaded) await q2(page, () => window.__MOUTHLIFE_QUEST__.sparkNearFade(false));
      try {
        shown = await shotAfter(page, `q3b-spark-${tag}`);
        hidden = await shotAfter(page, `q3b-spark-${tag}-hidden`, () => window.__MOUTHLIFE_QUEST__.hideLayer('sparks', true));
        // The control: a second picture with the spark still left out (what two pictures of no spark differ by).
        if (control) hidden2 = await shotAfter(page, `q3b-spark-${tag}-hidden-again`);
      } finally {
        await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('sparks', false));
        if (unfaded) await q2(page, () => window.__MOUTHLIFE_QUEST__.sparkNearFade(true));
      }
      const d = diffIn(shown, hidden, wholeOf(shown), 1);
      // Phase-invariant: the summed change over a 9 x 9 box round its pixel (a 4 px dot's light lands in
      // the box wherever it falls between pixels), and over the whole picture.
      const energy = sumChange(shown, hidden, box(px, 4));
      const whole = sumChange(shown, hidden, wholeOf(shown));
      const ctrl = hidden2 ? { energy: sumChange(hidden, hidden2, box(px, 4)), whole: sumChange(hidden, hidden2, wholeOf(shown)), max: diffIn(hidden, hidden2, wholeOf(shown), 1).max } : null;
      const slot = await q2(page, (i) => window.__MOUTHLIFE_QUEST__.sparkSlot(i), pick.slot);
      const [line] = await q2(page, (p) => window.__MOUTHLIFE_QUEST__.xrLineHits(p, 0), [pick]);
      const bg = meanIn(hidden, box(px, 4)).map((v) => v.toFixed(0)).join(',');
      const diag = `slot ${slot.active ? 'live' : 'dead'} ${slot.shown ? 'shown' : 'hidden'} ${slot.color} on rgb ${bg} scale ${slot.scale.toFixed(3)} at ${slot.x.toFixed(2)},${slot.y.toFixed(2)},${slot.z.toFixed(2)} of ${slot.count}; px ${px.x.toFixed(0)},${px.y.toFixed(0)}${px.inView ? "" : " (out of view)"}; on the line: ${line.filter((h) => h.gap > 0.02).map((h) => `${h.name}${h.solid ? '' : '(not solid)'}${h.blended ? '(blended)' : ''}@${h.gap.toFixed(2)}`).join(' ') || 'nothing'}`;
      // Its change at its own pixel box, and anywhere in the picture (only it differs between the two).
      return { at: diffIn(shown, hidden, box(px, dist < 1 ? 8 : 3), 1).max, anywhere: d.max, energy, whole, ctrl, px, diag };
    };
    if (dir) {
      const at3 = await lookFrom(3, false, true);
      const at1 = await lookFrom(1);
      const at05 = await lookFrom(0.5);
      // The fade's own measure: the same spark from the same 0.5 m with the near fade off. (Against the
      // 3 m picture it was not steady: there the spark is a dot of about 4 px, so its peak change is a
      // blend with the pixels round it, 55 to 209 over runs, and a third of that a moving bar.)
      const at05Off = await lookFrom(0.5, true);
      // Calibration line for the floors (see SPARK_ENERGY_FLOOR): backdrop contrast, cover and energy at 3 m.
      console.log(`SPARKCAL ${label} least ${chosen.min.toFixed(0)} mean ${chosen.mean.toFixed(1)} cover ${pick.cover.toFixed(3)} energy ${at3.energy} anywhere ${at3.anywhere} control ${at3.ctrl.energy}/${at3.ctrl.max}`);
      check(`${label}: foam: one puff drawn alone (at ${SPARK_MIN_COVER} of its cover or more), 3 m off against an even backdrop it stands out from (every central pixel ${SPARK_BACKDROP_CONTRAST}+), is seen (its summed change in a 9 x 9 box at least ${SPARK_ENERGY_FLOOR}, its largest anywhere at least ${SPARK_ANYWHERE_MIN}); within 1 m of the eye it is faded (0.5 m: under a third of its change there with the near fade off, anywhere in the picture)`, at3.energy >= SPARK_ENERGY_FLOOR && at3.anywhere >= SPARK_ANYWHERE_MIN && at05Off.anywhere >= 30 && at05.anywhere <= at05Off.anywhere / 3, `backdrop taken: least ${chosen.min.toFixed(0)}, mean ${chosen.mean.toFixed(0)}, even ${(chosen.even * 100).toFixed(0)}%; backdrops tried ${backdrops.join('; ')}; max change at its pixel: 3 m ${at3.at}, 1 m ${at1.at}, 0.5 m ${at05.at}, 0.5 m with no near fade ${at05Off.at} (anywhere: ${at3.anywhere}, ${at1.anywhere}, ${at05.anywhere}, ${at05Off.anywhere}); spark size ${pick.size.toFixed(2)}, ${sparks.length} sparks live, candidate ${candidates.indexOf(pick) + 1} of ${candidates.length}, looked at from ${dir.x.toFixed(2)},${dir.y.toFixed(2)},${dir.z.toFixed(2)} (${tried} lines tried); 3 m: ${at3.diag}; 1 m: ${at1.diag}; summed in its 9 x 9 box: 3 m ${at3.energy} (sanity, not gated: two pictures without it differ by ${at3.ctrl.energy} there, ${at3.ctrl.whole} over the whole picture, ${at3.ctrl.max} at most), 1 m ${at1.energy}; whole picture: 3 m ${at3.whole}, 0.5 m ${at05.whole}, 0.5 m no fade ${at05Off.whole}`);
    } else check(`${label}: foam: a clear line from 3 m to one of the ${candidates.length} most isolated puffs of foam, from some side, against an even backdrop it stands out from`, false, `${tried} lines tried; backdrops ${backdrops.join('; ') || 'none (no clear line)'}; ${JSON.stringify(candidates)}`);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.soloSpark(null));
  } else check(`${label}: sparks live while scrubbing at Full`, false, `${sparks.length} sparks, ${foam.length} foam`);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.hideOverlay(false);
    window.__MOUTHLIFE_QUEST__.hideLayer('dash', false);
  });
  await setHead(page, CAB_HEAD);
  await release();
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));

  // ---- The bristles from the seat: tufts, taller than wide on screen, and drawn ----
  // The brush stands on the street (brushPose.ts: no hover), and the tufts sway a little with the visual
  // clock. The clock is pinned, so the pose is the same every run.
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  await xrFrames(page, 4);
  release = await freezeFrame(page);
  const tuftNow = await q2(page, () => window.__MOUTHLIFE_QUEST__.pinVisualClock(null));
  const tuftMoment = (Math.ceil((tuftNow + 60) * 6.5 / (2 * Math.PI)) * 2 * Math.PI) / 6.5;
  await q2(page, (t) => window.__MOUTHLIFE_QUEST__.pinVisualClock(t), tuftMoment);
  // The dash cards float over everything (no depth test): left out of every picture here, so a tuft is
  // judged on whether the tufts themselves draw.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('dash', true));
  await xrFrames(page, 3);
  // Read while pinned: the tufts sway, so their points must be the drawn frame's.
  const tufts = await q2(page, () => window.__MOUTHLIFE_QUEST__.tuftPoints());
  const tuftPng = await shotAfter(page, 'q3b-tufts');
  let tall = 0;
  let lit = 0;
  const open = new Set();
  const unlit = [];
  const slivers = [];
  const ratios = [];
  try {
    for (let i = 0; i < tufts.length; i++) {
      const t0 = tufts[i];
      // A tuft's foot hangs into the enamel (the brush pressed onto it): measure the part above the ground.
      // The ground height g under its root cuts it at k (0..0.9 of the way from root to tip), so the 1.5x
      // below is for the visible part, from the ground to the tip, not for the whole tuft's geometry
      // (which is taller still: its hidden foot is not counted).
      const g = (await surface(page, t0.root.x, t0.root.z)).y;
      const k = Math.max(0, Math.min(0.9, (g - t0.root.y) / (t0.tip.y - t0.root.y)));
      // Its width where it is measured, halfway up the part above the ground (the tuft tapers to its tip).
      const radius = t0.radius + (t0.tipRadius - t0.radius) * ((k + 1) / 2);
      const t = { ...t0, radius, root: { x: t0.root.x + (t0.tip.x - t0.root.x) * k, y: t0.root.y + (t0.tip.y - t0.root.y) * k, z: t0.root.z + (t0.tip.z - t0.root.z) * k } };
      const mid = { x: (t.root.x + t.tip.x) / 2, y: (t.root.y + t.tip.y) / 2, z: (t.root.z + t.tip.z) / 2 };
      const eyeT = (await bothEyes(page, [mid]))[0].eye;
      const v = { x: mid.x - eyeT.x, z: mid.z - eyeT.z };
      const vl = Math.hypot(v.x, v.z) || 1;
      const side = { x: (-v.z / vl) * t.radius, z: (v.x / vl) * t.radius };
      const [r, tip, a, b] = await eyePx(page, [t.root, t.tip, { x: mid.x - side.x, y: mid.y, z: mid.z - side.z }, { x: mid.x + side.x, y: mid.y, z: mid.z + side.z }]);
      const h = Math.hypot(tip.x - r.x, tip.y - r.y);
      const w = Math.hypot(b.x - a.x, b.y - a.y);
      ratios.push(h / w);
      if (h / w >= 1.5) tall++;
      // Open to the eye: some point up its visible axis is on screen and the first thing the eye's ray
      // meets there is this tuft's own near side (within its width), not another tuft, the handle or the
      // street. A tuft wholly behind others is not counted either way.
      const axis = [0.15, 0.35, 0.55, 0.75, 0.95].map((f) => ({ x: t.root.x + (t.tip.x - t.root.x) * f, y: t.root.y + (t.tip.y - t.root.y) * f, z: t.root.z + (t.tip.z - t.root.z) * f }));
      const axisPx = await eyePx(page, axis);
      const hits = await q2(page, (p) => window.__MOUTHLIFE_QUEST__.xrFirstHit(p, 0), axis);
      // The ray's first hit must be this tuft itself (the tufts' mesh, this instance) within its width:
      // a neighbour or the handle just in front does not make it open.
      const seenAt = axis.filter((_p, j) => axisPx[j].inView && (hits[j] === null || (hits[j].tuft && hits[j].instance === i && hits[j].gap <= t.radius * 1.8)));
      if (seenAt.length === 0) continue;
      // Drawn: this one tuft left out of the same pinned frame changes the picture inside its silhouette's box.
      const without = await shotAfter(page, `q3b-tuft-${i}-hidden`, (j) => window.__MOUTHLIFE_QUEST__.hideTuft(j), i);
      await q2(page, () => window.__MOUTHLIFE_QUEST__.hideTuft(null));
      const xs = [r.x, tip.x, a.x, b.x];
      const ys = [r.y, tip.y];
      const changed = diffIn(tuftPng, without, { x0: Math.round(Math.min(...xs)), x1: Math.round(Math.max(...xs)), y0: Math.round(Math.min(...ys)), y1: Math.round(Math.max(...ys)) }, 20).count;
      // A single open point can be a sliver between two others, thinner than a pixel: such a tuft counts only if it is drawn.
      if (changed < 5 && seenAt.length === 1) {
        slivers.push(i);
        continue;
      }
      open.add(i);
      if (changed >= 5) lit++;
      else unlit.push(`${i} (${changed} px, ${seenAt.length} open points)`);
    }
  } finally {
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.hideTuft(null);
      window.__MOUTHLIFE_QUEST__.hideLayer('dash', false);
    });
    await release();
  }
  check(`${label}: from the seat the bristles are tufts: each silhouette (above the ground) at least 1.5 times as tall as wide`, tufts.length >= 8 && tall === tufts.length, `${tall}/${tufts.length} tall (height/width ${Math.min(...ratios).toFixed(1)}-${Math.max(...ratios).toFixed(1)}), clock pinned`);
  // The brush's head covers its far rows on purpose, and its round neck the middle of the row nearest the
  // pilot (three tufts to a row across, the nearest first): the six on either side of the neck are what
  // makes it a brush from the seat.
  const nearRow = Array.from({ length: tufts.length / 3 }, (_v, k) => k * 3);
  const besideNeck = nearRow.filter((i) => i !== nearRow[(nearRow.length - 1) / 2]);
  check(`${label}: from the seat every tuft open to the eye is drawn (left out alone, it changes the picture in its silhouette box), and the near row's six beside the brush's neck are open`, besideNeck.length === 6 && besideNeck.every((i) => open.has(i)) && lit === open.size && slivers.length <= 2, `${lit}/${open.size} open tufts drawn (${[...open].join(', ')}; the others under the head, behind the neck or off screen)${unlit.length ? `; not drawn: ${unlit.join(', ')}` : ''}${slivers.length ? `; open at one point and not drawn (2 at most): ${slivers.join(', ')}` : ''}`);

  // ---- The skyline from the board's middle, facing north: 25-40° high on screen, the tower north ----
  await setHead(page, { ...CAB_HEAD, pitch: 0.3 });
  await seatAt(page, 32, 16, -Math.PI / 2);
  await xrFrames(page, 4);
  const sky = await skylineFromSeat(page, 'q3b-skyline-north-toronto');
  check(`${label}: the solid skyline stands 25-40° high on screen from the board's middle (80th percentile of its top, 80° facing north)`, sky.p80 >= 25 && sky.p80 <= 40 && sky.columns >= 30, `${sky.p80.toFixed(1)}° over ${sky.columns} bearings (highest ${sky.top.el.toFixed(1)}° at ${sky.top.az}°)`);
  check(`${label}: Toronto's tower (the skyline's highest point on screen) stands north, within 20°`, Math.abs(sky.top.az) <= 20, `highest at bearing ${sky.top.az}°`);
  await setHead(page, CAB_HEAD);
  const mEnd = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState);
  check(`${label}: the mounds never went over their cap`, mEnd.maxCount <= mEnd.cap, `most drawn ${mEnd.maxCount}, cap ${mEnd.cap}`);
}

/**
 * The skyline from the seat: pictures with the cab skyline and without it; for each bearing in the 80°
 * facing the cab's way (2° steps), the highest elevation whose pixel the skyline changes.
 */
async function skylineFromSeat(page, name) {
  const fwd = (await cabState(page)).cab.forward;
  const eye = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0].eye;
  const base = Math.atan2(fwd.z, fwd.x);
  const dirs = [];
  for (let az = -40; az <= 40; az += 2) {
    for (let el = 0; el <= 60; el += 0.5) {
      const a = base + (az * Math.PI) / 180;
      const e = (el * Math.PI) / 180;
      dirs.push({ az, el, p: { x: eye.x + 60 * Math.cos(e) * Math.cos(a), y: eye.y + 60 * Math.sin(e), z: eye.z + 60 * Math.cos(e) * Math.sin(a) } });
    }
  }
  const px = await eyePx(page, dirs.map((d) => d.p));
  const release = await freezeFrame(page);
  const withS = await shotAfter(page, name);
  const withoutS = await shotAfter(page, `${name}-hidden`, () => window.__MOUTHLIFE_QUEST__.hideLayer('cabSkyline', true));
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('cabSkyline', false));
  await release();
  const tops = new Map();
  dirs.forEach((d, k) => {
    const p = px[k];
    if (!p.inView || p.x < 1 || p.y < 1 || p.x > withS.w - 2 || p.y > withS.h - 2) return;
    if (diffIn(withS, withoutS, box({ x: Math.round(p.x), y: Math.round(p.y) }, 0), 20).count > 0) tops.set(d.az, Math.max(tops.get(d.az) ?? -1, d.el));
  });
  const list = [...tops.entries()].map(([az, el]) => ({ az, el })).sort((a, b) => a.el - b.el);
  const top = list[list.length - 1] ?? { az: NaN, el: -1 };
  return { p80: list.length ? list[Math.floor(list.length * 0.8)].el : -1, columns: list.length, top };
}

/** Other cities from the cab: Aurora's dome shell and its floss cut, Tokyo's landmark, and the no-art city's colony. */
async function cabCityLookChecks(page, label) {
  // ---- Aurora: the dome shell, whole before the cut, open along the real floss cut, none round an eye inside ----
  await pickCity(page, 'world_5');
  await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) === 'world_5', 5000);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 8);
  const dome = (await q2(page, () => window.__MOUTHLIFE_QUEST__.closeUpState)).domes[0];
  // The pictures are taken from a seat 5.5 units south of the rim, the whole shell in view; the floss is
  // thrown from a seat nearer and off to the west of the middle line, so its crack (2.25 units either side
  // of its 4-unit segment) leaves the dome's east and north sides whole to compare with.
  const seat = { x: dome.cx, z: dome.cz + dome.radius + 5.5 };
  const flossSeat = { x: dome.cx - 2.2, z: dome.cz + dome.radius + 1.6 };
  await setHead(page, { ...CAB_HEAD, pitch: -0.05 });
  await seatAt(page, seat.x, seat.z, -Math.PI / 2);
  await xrFrames(page, 4);
  await shoot(page, 'q3b-aurora-from-cab');
  const eye = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0].eye;
  const groundY = (await surface(page, dome.cx, dome.cz)).y - 0.1;
  const H = dome.radius * 0.8;
  // Points over the whole shell; for each, where the eye's ray through it enters and leaves the shell
  // (both are drawn, the shell being two-sided and see-through).
  const shell = [];
  const o = { x: (eye.x - dome.cx) / dome.radius, y: (eye.y - groundY) / H, z: (eye.z - dome.cz) / dome.radius };
  for (let u = -0.95; u <= 0.951; u += 0.06) {
    for (let v = -0.95; v <= 0.951; v += 0.06) {
      const s2 = 1 - u * u - v * v;
      if (s2 <= 0.03) continue;
      const p = { x: dome.cx + u * dome.radius, y: groundY + H * Math.sqrt(s2), z: dome.cz + v * dome.radius };
      const dv = { x: (p.x - eye.x) / dome.radius, y: (p.y - eye.y) / H, z: (p.z - eye.z) / dome.radius };
      const A = dv.x * dv.x + dv.y * dv.y + dv.z * dv.z;
      const B = 2 * (o.x * dv.x + o.y * dv.y + o.z * dv.z);
      const C = o.x * o.x + o.y * o.y + o.z * o.z - 1;
      const disc = Math.sqrt(Math.max(0, B * B - 4 * A * C));
      const at = (t) => ({ x: eye.x + (p.x - eye.x) * t, y: eye.y + (p.y - eye.y) * t, z: eye.z + (p.z - eye.z) * t });
      const enter = at((-B - disc) / (2 * A));
      const leave = at((-B + disc) / (2 * A));
      // Keep a point only where it is the ray's entry (its pixel's front surface); the exit counts if above the ground.
      if (Math.hypot(enter.x - p.x, enter.y - p.y, enter.z - p.z) > 0.05) continue;
      shell.push({ p, far: leave.y >= groundY ? leave : null });
    }
  }
  const shellPx = await eyePx(page, shell.map((s) => s.p));
  const present = (on, off) => shellPx.map((p) => p.inView && diffIn(on, off, box({ x: Math.round(p.x), y: Math.round(p.y) }, 1), 10).count >= 3);
  let release = await freezeFrame(page);
  const before = await shotAfter(page, 'q3b-dome-before-cut');
  const beforeHidden = await shotAfter(page, 'q3b-dome-before-cut-hidden', () => window.__MOUTHLIFE_QUEST__.hideLayer('domes', true));
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('domes', false));
  await release();
  const pre = present(before, beforeHidden);
  const fade0 = (await q2(page, () => window.__MOUTHLIFE_QUEST__.closeUpState)).domes[0].fade;
  check(`${label}: Aurora's dome shell stands whole from 2 m outside its rim`, fade0 === 1 && pre.filter(Boolean).length >= shell.length * 0.85, `${pre.filter(Boolean).length}/${shell.length} shell points drawn, fade ${fade0}`);
  // Culled against unculled with the shell by the frustum's sides, both eyes: the dome shells keep their
  // own bound (set once, when placed for this city), and the unculled picture unculls them too.
  {
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.stereoEnabled = true;
    });
    const rim = [];
    for (let k = 0; k < 16; k++) rim.push({ x: dome.cx + dome.radius * Math.cos((k * Math.PI) / 8), y: groundY + 0.2, z: dome.cz + dome.radius * Math.sin((k * Math.PI) / 8) });
    let worstDome = 0;
    let straddles = 0;
    const domeNotes = [];
    const rel = await freezeFrame(page);
    for (const yaw of [0.7, -0.7, 0.95, -0.95]) {
      await setHead(page, { ...CAB_HEAD, pitch: -0.05, yaw }, 4);
      const eyesR = await bothEyes(page, rim);
      const inside = eyesR.map((e) => e.ndc.filter((n) => Math.abs(n.x) <= 1 && n.z < 1).length);
      const straddle = inside.some((c) => c > 0 && c < rim.length);
      if (straddle) straddles++;
      const on = await shotAfter(page, `q3b-dome-cull-${yaw}-on`);
      const off = await shotAfter(page, `q3b-dome-cull-${yaw}-off`, () => window.__MOUTHLIFE_QUEST__.forceNoCulling(true));
      const st = await q2(page, () => window.__MOUTHLIFE_QUEST__.cullingState);
      await q2(page, () => window.__MOUTHLIFE_QUEST__.forceNoCulling(false));
      const d = Math.max(diffIn(on, off, { x0: 0, y0: 0, x1: on.w / 2, y1: on.h }, 1).max, diffIn(on, off, { x0: on.w / 2, y0: 0, x1: on.w, y1: on.h }, 1).max);
      worstDome = Math.max(worstDome, st.selfCulled === 0 ? d : 999);
      domeNotes.push(`yaw ${yaw}: change ${d}, rim points in view L ${inside[0]}/R ${inside[1]} of ${rim.length}`);
    }
    await rel();
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.stereoEnabled = false;
    });
    await setHead(page, { ...CAB_HEAD, pitch: -0.05 });
    check(`${label}: Aurora's dome shell by the frustum's sides: culled and unculled pictures match in both eyes`, worstDome === 0 && straddles >= 2, `max channel-sum change ${worstDome}; ${straddles} headings with the shell across a side; ${domeNotes.join('; ')}`);
  }
  // The real floss: aimed at the dome's middle, A.
  await seatAt(page, flossSeat.x, flossSeat.z, -Math.PI / 2);
  await xrFrames(page, 4);
  const ev0 = (await events(page)).length;
  await aimRightAt(page, await surface(page, dome.cx, dome.cz));
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await press(page, 'right', 'a-button');
  await until(async () => (await events(page)).slice(ev0).some((e) => e.type === 'floss:sliced'), 3000);
  await xrFrames(page, 6);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
  await aimRightUp(page);
  const slice = (await events(page)).slice(ev0).find((e) => e.type === 'floss:sliced');
  if (slice && slice.payload.epsCellsCracked > 0) {
    const { from, to } = slice.payload;
    await seatAt(page, seat.x, seat.z, -Math.PI / 2);
    await xrFrames(page, 4);
    release = await freezeFrame(page);
    const after = await shotAfter(page, 'q3b-dome-after-cut');
    const afterHidden = await shotAfter(page, 'q3b-dome-after-cut-hidden', () => window.__MOUTHLIFE_QUEST__.hideLayer('domes', true));
    await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('domes', false));
    await release();
    const post = present(after, afterHidden);
    // The sim's crack: cells within EPS_FLOSS_CRACK_HALF_WIDTH (2.25) of its segment. A point is "cut" if
    // it and the far side its ray goes on to are both well inside that strip, "whole" if both well outside.
    const segDist = (q) => {
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const t = Math.max(0, Math.min(1, ((q.x - from.x) * dx + (q.z - from.z) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(q.x - (from.x + dx * t), q.z - (from.z + dz * t));
    };
    const cls = (q) => (q === null ? 'none' : segDist(q) <= 2.25 - 0.4 ? 'cut' : segDist(q) >= 2.25 + 0.4 ? 'whole' : 'edge');
    const cut = [];
    const whole = [];
    shell.forEach((s, k) => {
      if (!shellPx[k].inView || !pre[k]) return;
      const a = cls(s.p);
      const b = s.far ? cls(s.far) : 'none';
      if (a === 'cut' && (b === 'cut' || b === 'none')) cut.push(post[k]);
      if (a === 'whole' && (b === 'whole' || b === 'none')) whole.push(post[k]);
    });
    const share = (a) => a.filter(Boolean).length / Math.max(1, a.length);
    check(`${label}: the shell opens along the real floss cut (the sim's segment), and stays whole away from it`, cut.length >= 8 && whole.length >= 8 && share(cut) <= 0.2 && share(whole) >= 0.75, `segment (${from.x.toFixed(1)}, ${from.z.toFixed(1)}) -> (${to.x.toFixed(1)}, ${to.z.toFixed(1)}), ${slice.payload.epsCellsCracked} armour cells cracked; shell still drawn at ${(share(cut) * 100).toFixed(0)}% of ${cut.length} cut points, ${(share(whole) * 100).toFixed(0)}% of ${whole.length} whole points`);
  } else check(`${label}: the floss cuts Aurora's dome armour`, false, JSON.stringify(slice?.payload ?? 'no slice'));
  // Entering: the shell fades out before the eye reaches it; inside, none of it is drawn.
  const steps = [];
  for (const out of [1.0, 0.5, 0.2, -0.5, -1.5]) {
    await seatAt(page, dome.cx, dome.cz + dome.radius + out - SEAT_BACK_M, -Math.PI / 2); // the eye, `out` from the rim
    await xrFrames(page, 3);
    const f = (await q2(page, () => window.__MOUTHLIFE_QUEST__.closeUpState)).domes[0].fade;
    let changed = -1;
    if (f === 0) {
      release = await freezeFrame(page);
      const a = await shotAfter(page, `q3b-dome-entry-${out}`);
      const b = await shotAfter(page, `q3b-dome-entry-${out}-hidden`, () => window.__MOUTHLIFE_QUEST__.hideLayer('domes', true));
      await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('domes', false));
      await release();
      changed = diffIn(a, b, wholeOf(a), 1).count;
    }
    steps.push({ out, f, changed });
  }
  const inside = steps.filter((s) => s.out < 0);
  check(`${label}: driving into the dome: the shell fades out by 0.3 m from the rim, and with the eye inside no shell pixel is drawn`, steps.every((s, i) => i === 0 || s.f <= steps[i - 1].f) && steps.find((s) => s.out === 0.2).f === 0 && inside.every((s) => s.f === 0 && s.changed === 0), steps.map((s) => `${s.out} m: fade ${s.f.toFixed(2)}${s.changed >= 0 ? `, ${s.changed} px` : ''}`).join('; '));

  // ---- Tokyo: facing its landmark (the tallest piece of the drawing) ----
  await pickCity(page, 'world_3');
  await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) === 'world_3', 5000);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 8);
  const blocks = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkylineBlocks());
  const tallest = blocks.slice().sort((a, b) => b.top.y - a.top.y)[0];
  if (tallest) {
    const lm = { x: tallest.top.x, z: tallest.top.z };
    const from = { x: 32, z: 16 };
    await setHead(page, { ...CAB_HEAD, pitch: 0.25 });
    await seatAt(page, from.x, from.z, heading(from, lm));
    await xrFrames(page, 4);
    await shoot(page, 'q3b-skyline-tokyo-landmark');
    const [p] = await eyePx(page, [tallest.top]);
    check(`${label}: Tokyo's landmark (the drawing's highest point) is in view facing it from the board's middle`, p.inView, `top (${tallest.top.x.toFixed(1)}, ${tallest.top.y.toFixed(1)}, ${tallest.top.z.toFixed(1)}) at (${p.x.toFixed(0)}, ${p.y.toFixed(0)})`);
    await setHead(page, CAB_HEAD);
  } else check(`${label}: Tokyo has a cab skyline`, false, 'no blocks');

  // ---- The no-art city: drive toward its colony at (34, 20) ----
  await pickCity(page, 'future_city');
  await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) === 'future_city', 5000);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 8);
  const colony = { x: 34, z: 20 };
  const start = { x: 30.8, z: 20 };
  await setHead(page, CAB_HEAD);
  await seatAt(page, start.x, start.z, heading(start, colony));
  await xrFrames(page, 4);
  const st = await cabState(page);
  const ringNA = (await q2(page, () => window.__MOUTHLIFE_QUEST__.closeUpState)).rings.find((r) => flatDist(r, colony) < 1.5);
  const dashBox = await eyeBox(page, panelPoints(st.dash.corners, { u0: 0, v0: 0, u1: 1, v1: 1 }));
  let ringSeen = 0;
  let ringPts = [];
  if (ringNA) {
    ringPts = await Promise.all([0, 1, 2, 3].map((k) => surface(page, ringNA.x + ringNA.radius * Math.cos((k * Math.PI) / 2), ringNA.z + ringNA.radius * Math.sin((k * Math.PI) / 2), 0.04)));
    const rp = await eyePx(page, ringPts);
    const release2 = await freezeFrame(page);
    const a = await shotAfter(page, 'q3b-no-art-city-from-cab');
    const b = await shotAfter(page, 'q3b-no-art-city-rings-hidden', () => window.__MOUTHLIFE_QUEST__.hideLayer('rings', true));
    await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('rings', false));
    await release2();
    ringSeen = rp.filter((p) => p.inView && diffIn(a, b, box({ x: Math.round(p.x), y: Math.round(p.y) }, 3), 20).count >= 3).length;
    const terrain = await measure(page, await shoot(page, 'q3b-no-art-city-terrain'), [{ x0: 0, y0: VIEWPORT.height * 0.3, x1: VIEWPORT.width, y1: VIEWPORT.height * 0.6 }]);
    check(`${label}: the no-art city from the cab: its colony ring, the terrain and the dash in view`, ringSeen >= 2 && dashBox.inView && terrain[0].colours >= 8 && terrain[0].spread >= 20, `${ringSeen}/4 ring points drawn, dash in view ${dashBox.inView}, terrain band ${terrain[0].colours} colours, spread ${terrain[0].spread}`);
  } else check(`${label}: the no-art city has a colony ring at (34, 20)`, false, 'none');
  const clean0 = (await sim(page)).districtClean.reduce((s, v) => s + v, 0);
  const ev1 = (await events(page)).length;
  await q2(page, () => {
    window.__questDriver.goto({ x: 33.2, z: 20 }, { scrub: true, reach: 0.3 });
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  });
  await until(() => q2(page, () => window.__questDriver.arrived), 8000);
  await page.waitForTimeout(800);
  await q2(page, () => {
    window.__questDriver.stop();
    window.__MOUTHLIFE_QUEST__.holdSim(true);
  });
  const clean1 = (await sim(page)).districtClean.reduce((s, v) => s + v, 0);
  const kinds = [...new Set((await events(page)).slice(ev1).map((e) => e.type))];
  check(`${label}: driving at the no-art city's colony with the brush on cleans the street (a cleaning response)`, clean1 > clean0, `zone clean ratios summed ${clean0.toFixed(3)} -> ${clean1.toFixed(3)}; events ${kinds.join(', ') || 'none'}`);
  check(`${label}: no error recorded in the other cities`, (await hook(page)).lastError === null, String((await hook(page)).lastError));
  await pickCity(page, 'world_1');
  await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) === 'world_1', 5000);
  await xrFrames(page, 6);
}

// ---- G1: the draw budget, pinned ----

/** The stereo budget every hook-enabled run must keep (docs/quest-cockpit.md's Q5 budget, as a stereo total). */
const BUDGET_MAX = { calls: 120, triangles: 400000, programs: 56 };
/** The budget poses, in the order printed (G3 adds the sixth: a dense route with props and an active seal). */
const BUDGET_POSES = ['parked at spawn', 'driving at Full', 'a disclose with foam', 'facing the skyline', 'closest to the haze', 'dense route + seal', 'all columns visible'];
/** Where the two driving rows are read from: the cab placed here once its frame is frozen (Toronto, east). */
const BUDGET_DRIVE_POSE = { x: 10.5, z: 16, heading: 0 };
/**
 * G2: the closest the cab comes to the skyline's haze: the playable street's north edge (every city's
 * playable boxes start at z = 5) at the board's middle, facing north, the head level.
 */
const HAZE_NEAR_POSE = { x: 32, z: 5.5, heading: -Math.PI / 2 };
const HAZE_NEAR_HEAD = { ...CAB_HEAD, pitch: 0 };

/** Holds the sim and the effects, pins the render clock where it is, seats the cab, draws a few frames. */
async function pinnedPose(page, head, pose) {
  await q2(page, () => {
    const q = window.__MOUTHLIFE_QUEST__;
    q.holdSim(true);
    q.holdVisuals(true);
    q.pinVisualClock(q.pinVisualClock(null));
  });
  await setHead(page, head, 0);
  await seatAt(page, pose.x, pose.z, pose.heading);
  await xrFrames(page, 4);
}

async function budgetRow(page, pose) {
  const b = await budgetNow(page);
  const m = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState.count);
  budgetRows.push({ pose, ...b, mounds: m });
}

async function unpin(page) {
  await q2(page, () => {
    const q = window.__MOUTHLIFE_QUEST__;
    q.holdVisuals(false);
    q.pinVisualClock(null);
  });
}

/**
 * The five budget rows, each read with the cab placed by placeCab, the sim held and the render clock
 * pinned: parked on Toronto's start; after 1.5 s of a Full scrubbing sweep (its foam and the vignette
 * frozen as they were, the cab placed at BUDGET_DRIVE_POSE); the same a moment after a Disclose;
 * facing the skyline from the board's middle; and (G2) at HAZE_NEAR_POSE, the closest the street comes
 * to the skyline. Each row also records the mounds drawn.
 */
async function budgetChecks(page, label) {
  await page.evaluate(driverSource());
  const cart = await autopilotCartridge(page);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 6);
  await pinnedPose(page, CAB_HEAD, { ...TORONTO_START, heading: 0 });
  await budgetRow(page, BUDGET_POSES[0]);
  await unpin(page);
  await q2(page, ({ cart }) => {
    window.__questDriver.sweep(cart, 0, { scrub: true, full: true });
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  }, { cart });
  await page.waitForTimeout(1500);
  await pinnedPose(page, CAB_HEAD, BUDGET_DRIVE_POSE);
  await budgetRow(page, BUDGET_POSES[1]);
  await unpin(page);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
  await press(page, 'left', 'x-button');
  await page.waitForTimeout(250);
  await pinnedPose(page, CAB_HEAD, BUDGET_DRIVE_POSE);
  await budgetRow(page, BUDGET_POSES[2]);
  await q2(page, () => window.__questDriver.stop());
  await unpin(page);
  await pinnedPose(page, { ...CAB_HEAD, pitch: 0.3 }, { x: 32, z: 16, heading: -Math.PI / 2 });
  await budgetRow(page, BUDGET_POSES[3]);
  await unpin(page);
  await pinnedPose(page, HAZE_NEAR_HEAD, HAZE_NEAR_POSE);
  await budgetRow(page, BUDGET_POSES[4]);
  await unpin(page);
  // G3: the sixth row, props in view and a seal's effects running.
  await denseSealRow(page);
  // G4: the seventh row, every open colony column in District 0 visible at once + projected coverage in both eyes.
  await allColumnsRow(page);
  await setHead(page, CAB_HEAD);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await xrFrames(page, 6);
  console.log(`      (${label}: ${budgetRows.length} budget rows read, pinned)`);
}

/**
 * The G1 seat pictures (--only shots, with --shots): the same poses before and after the sprint, each
 * on a frozen frame. Only hooks that existed before G1 are used, so the start head can take them too.
 */
async function g1Shots(page) {
  const fresh = async (city) => {
    if ((await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) !== city) {
      await pickCity(page, city);
      await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) === city, 5000);
    }
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.holdSim(true);
      window.__MOUTHLIFE_QUEST__.restartRun();
    });
    await xrFrames(page, 8);
  };
  const still = async (name, head, pose) => {
    await pinnedPose(page, head, pose);
    await xrFrames(page, 6);
    await shoot(page, name);
    await unpin(page);
  };
  const start = { ...TORONTO_START, heading: 0 };
  await fresh('world_1');
  await still('g1-cab-parked-toronto', CAB_HEAD, start);
  await still('g1-dash-closeup', { ...CAB_HEAD, pitch: -0.42 }, start);
  await still('g1-antenna-up', { ...CAB_HEAD, pitch: 0.75 }, start);
  // The controls with the left stick neutral, then pushed forward with the trigger held (the cab held still).
  await still('g1-gloves-neutral', { ...CAB_HEAD, pitch: -0.62 }, start);
  await padStick(page, 'left', 0, -1);
  await padButton(page, 'right', 'trigger', 1);
  await xrFrames(page, 20);
  await still('g1-gloves-pushed', { ...CAB_HEAD, pitch: -0.62 }, start);
  await padStick(page, 'left', 0, 0);
  await padButton(page, 'right', 'trigger', 0);
  await xrFrames(page, 6);
  // Surge filled by play (a scrubbing sweep), then the gauges from the seat.
  await page.evaluate(driverSource());
  const cart = await autopilotCartridge(page);
  await q2(page, ({ cart }) => {
    window.__questDriver.sweep(cart, 1, { scrub: true });
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  }, { cart });
  await until(async () => (await sim(page)).surgeMeter >= 100, 90000);
  await q2(page, () => {
    window.__questDriver.stop();
    window.__MOUTHLIFE_QUEST__.holdSim(true);
  });
  await still('g1-surge-full', { ...CAB_HEAD, yaw: -0.3, pitch: -0.4 }, start);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ glass: 'porthole' }));
  await still('g1-porthole', CAB_HEAD, start);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ glass: 'canopy' }));
  await fresh('world_5');
  const aurora = await sim(page);
  await still('g1-cab-aurora', CAB_HEAD, { x: aurora.probe.x, z: aurora.probe.z, heading: aurora.probe.facing });
  await fresh('future_city');
  const noArt = await sim(page);
  await still('g1-no-art-city', CAB_HEAD, { x: noArt.probe.x, z: noArt.probe.z, heading: noArt.probe.facing });
  await fresh('world_1');
}

/** G2: the materials whose programs the session's prewarm must have linked (each sprint item adds its own). */
const G2_PROGRAM_MATERIALS = ['quest-cab-sky-dome', 'quest-cab-sky-stars', 'quest-cab-sky-art', 'quest-horizon-haze', 'quest-sky-glow', 'quest-searchlights'];

/** G2: the render clock every G2 picture pair and reference is pinned at (seconds). */
const G2_CLOCK = 100;

/** A fresh, held run of `city` (picked if it is not the mounted one). */
async function freshCity(page, city) {
  if ((await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) !== city) {
    await pickCity(page, city);
    await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) === city, 5000);
  }
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
  });
  await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state)) === 'done', 20000);
  await xrFrames(page, 8);
}

/** Holds the sim and the effects, pins the render clock at `sec`, seats the cab and lets it settle. */
async function pinnedAtClock(page, head, pose, sec = G2_CLOCK) {
  await q2(page, (sec) => {
    const q = window.__MOUTHLIFE_QUEST__;
    q.holdSim(true);
    q.holdVisuals(true);
    q.pinVisualClock(sec);
  }, sec);
  await setHead(page, head, 0);
  await seatAt(page, pose.x, pose.z, pose.heading);
  await xrFrames(page, 6);
}

// ---- G2.4: the gum walls, calm at distance and textured near ----

/** The pixel indices where two pictures differ by at least `min`, each with every pixel within `erode` also differing. */
function diffMask(A, B, min, erode, r = { x0: 0, y0: 0, x1: A.w, y1: A.h }) {
  const { w, h } = A;
  const on = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) on[k] = pxChange(A, B, k * 4) >= min ? 1 : 0;
  const keep = [];
  for (let y = Math.max(erode, Math.ceil(r.y0)); y < Math.min(h - erode, Math.floor(r.y1)); y++) {
    for (let x = Math.max(erode, Math.ceil(r.x0)); x < Math.min(w - erode, Math.floor(r.x1)); x++) {
      if (!on[y * w + x]) continue;
      let all = true;
      for (let dy = -erode; dy <= erode && all; dy++) for (let dx = -erode; dx <= erode && all; dx++) if (!on[(y + dy) * w + x + dx]) all = false;
      if (all) keep.push((y * w + x) * 4);
    }
  }
  return keep;
}

/** Per-pixel change between two pictures over a mask: the count, the median, the 90th percentile and the share changed by at least `min`. */
function maskChange(A, B, mask, min = GUM_CHANGED) {
  const all = mask.map((i) => pxChange(A, B, i)).sort((p, q) => p - q);
  const at = (f) => (all.length ? all[Math.min(all.length - 1, Math.floor(all.length * f))] : 0);
  return { n: all.length, median: at(0.5), p90: at(0.9), p99: at(0.99), count: all.filter((c) => c >= min).length, changed: all.length ? all.filter((c) => c >= min).length / all.length : 0, max: all.length ? all[all.length - 1] : 0 };
}

/** Fine detail over a mask: the mean absolute 4-neighbour Laplacian of luminance. */
function maskDetail(img, mask) {
  if (!mask.length) return 0;
  const row = img.w * 4;
  let t = 0;
  for (const i of mask) t += Math.abs(4 * lumAt(img, i) - lumAt(img, i - 4) - lumAt(img, i + 4) - lumAt(img, i - row) - lumAt(img, i + row));
  return t / mask.length;
}

/** A pixel counts as changed by the head shift at this channel-sum change. */
const GUM_CHANGED = 12;
/** The gum mask: pixels the gum bed's hiding changes by at least this, eroded by GUM_ERODE_PX. */
const GUM_MASK_MIN = 30;
const GUM_ERODE_PX = 1;
/** The head shift (metres, sideways in the room) and the far and near poses (cartridge units; the cab is 1 m a unit). */
const GUM_SHIFT_M = 0.002;
/** A seated sway, the supporting pair: ten times the shift. */
const GUM_SWAY_M = 0.02;
/**
 * The shimmer gates, calibrated on the pinned frame (every run reads the same numbers). At the
 * emulator's 5.2 px/deg a 2 mm shift moves the far kerb by about 0.04 px, so the median pixel changes
 * by 0 either way (the plan's median gates, off > 20 and on < 8, cannot be read at this scale); the
 * shimmer is a sparse set of glinting pixels, so it is counted. From Toronto's start, patched: 0 of 3916
 * changed, max 7. Gates: at most 2 changed and a max under 40. What the patch is for shows where the light
 * falls on the kerb toward the eye (GUM_GLINT): there 2 mm change 5 of 732 pixels unpatched (max 28; in
 * software 11, max 57) and none patched (max 3), and a 20 mm sway 107 (max 163) and 8 (max 24). Until
 * 2026-12-25 the start showed it too, on the ridge of gum that stood across the street 14 m ahead
 * (gumRidge.ts laid it low).
 */
const GUM_SHIMMER = { onCount: 2, onMax: 40, glintOff: 3, swayOff: 30, swayShare: 0.5 };
/** Eroded far gum pixels needed from the start (measured 3916). */
const GUM_FAR_MIN_PX = 1500;
/** Where the unpatched kerb glitters: 18 m from Toronto's north kerb, looking at it; the kerb's box, and the pixels needed (measured 732). */
const GUM_GLINT = { pose: { x: 12, z: 23, heading: -Math.PI / 2 }, box: [2, 22, 2.5, 5.2], minPx: 300 };
/** Near: gum pixels needed, the folds' median change (the plan's 6; measured 15) and the fine detail kept (measured 0.96). */
const GUM_NEAR = { minPx: 20000, foldMedian: 6, detailKept: 0.85 };
const GUM_FAR_HEAD = { ...CAB_HEAD, pitch: -0.12 };
const GUM_NEAR_HEAD = { ...CAB_HEAD, pitch: -0.3 };

/**
 * G2.4. Which surface shimmers, and the patch's effect on it: at the far pose (Toronto's start, facing
 * east: the north kerb 17-30 m off, the east kerb 53 m) two frames with the head moved 2 mm sideways,
 * orientation, sim, lights and the render clock held, patch off and on, inside the gum bed's eroded
 * visible mask (the pixels its hiding changes), and the same over the contact ridges' mask; a 20 mm sway
 * where the kerb glitters; then at 2 m from the north kerb, the patch on and off (the folds) and the fine
 * detail kept.
 */
async function gumChecks(page, label) {
  await freshCity(page, 'world_1');
  const layer = (name, on) => q2(page, ({ name, on }) => window.__MOUTHLIFE_QUEST__.hideLayer(name, on), { name, on });
  const patch = (on) => q2(page, (on) => window.__MOUTHLIFE_QUEST__.setGumPatch(on), on);
  // The particles (the drifting motes round HYDRA-1 and any burst sparks) are left out of every picture
  // here. Held with the visuals, the motes stand wherever the wall clock left them, often at eye height
  // 8 m off, which is right over the far kerb; a 2 mm shift moves their edges by up to ~45 (seen once in
  // a full dev run: 11 changed pixels, max 47, with the patch on). They are not the gum.
  await layer('sparks', true);
  const shiftPair = async (head, tag, by = GUM_SHIFT_M) => {
    await setHead(page, head);
    const a = await shotAfter(page, `g2-gum-${tag}-a`);
    const eyeA = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0];
    await setHead(page, { ...head, x: head.x + by });
    const b = await shotAfter(page, `g2-gum-${tag}-b`);
    const eyeB = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0];
    await setHead(page, head);
    return { a, b, moved: Math.hypot(eyeB.eye.x - eyeA.eye.x, eyeB.eye.y - eyeA.eye.y, eyeB.eye.z - eyeA.eye.z) };
  };

  // ---- Far: the shimmer ----
  await pinnedAtClock(page, GUM_FAR_HEAD, { x: TORONTO_START.x, z: TORONTO_START.z, heading: 0 });
  const eye = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0].eye;
  // A point 1 km ahead: a turn of the head would move it; 2 mm of travel moves it by 2e-6 rad.
  const ahead = { x: eye.x + 1000, y: eye.y, z: eye.z };
  const ndcAt = async () => (await bothEyes(page, [ahead]))[0].ndc[0];
  const base = await shotAfter(page, 'g2-gum-far');
  const again = await shotAfter(page, 'g2-gum-far-again');
  const noGum = await shotAfter(page, 'g2-gum-far-hidden', () => window.__MOUTHLIFE_QUEST__.hideLayer('gumSurface', true));
  await layer('gumSurface', false);
  const noRidge = await shotAfter(page, 'g2-gum-far-ridges-hidden', () => window.__MOUTHLIFE_QUEST__.hideLayer('ridgeSurface', true));
  await layer('ridgeSurface', false);
  await xrFrames(page, 3);
  const corners = (x0, x1, z0, z1, y0 = -1.2, y1 = 1.6) => {
    const out = [];
    for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) out.push({ x, y, z });
    return out;
  };
  // Every gum point in these boxes is 14 m or more from the eye (the patch's far field, where it skips the stipple and glint).
  const northBox = await eyeBox(page, corners(18, 40, 2.5, 5.2));
  const eastBox = await eyeBox(page, corners(59, 64, 5, 27));
  const farMask = [...diffMask(base, noGum, GUM_MASK_MIN, GUM_ERODE_PX, northBox), ...diffMask(base, noGum, GUM_MASK_MIN, GUM_ERODE_PX, eastBox)];
  const ridgeMask = diffMask(base, noRidge, GUM_MASK_MIN, GUM_ERODE_PX);
  const n0 = await ndcAt();
  await patch(false);
  const off = await shiftPair(GUM_FAR_HEAD, 'far-off');
  await patch(true);
  const on = await shiftPair(GUM_FAR_HEAD, 'far-on');
  const n1 = await ndcAt();
  const control = maskChange(base, again, farMask);
  const sOff = maskChange(off.a, off.b, farMask);
  const sOn = maskChange(on.a, on.b, farMask);
  const rOff = maskChange(off.a, off.b, ridgeMask);
  const rOn = maskChange(on.a, on.b, ridgeMask);
  const look = maskChange(off.a, on.a, farMask);
  const fmt = (m) => `n ${m.n}, median ${m.median}, p90 ${m.p90}, p99 ${m.p99}, changed ${m.count} (${(m.changed * 100).toFixed(2)}%), max ${m.max}`;
  const moved = [off.moved, on.moved];
  const drift = Math.hypot(n1.x - n0.x, n1.y - n0.y);
  check(
    `${label}: the head shift moves the eye ${GUM_SHIFT_M * 1000} mm with its orientation held, and the same pose twice reads exactly 0`,
    moved.every((m) => Math.abs(m - GUM_SHIFT_M) <= GUM_SHIFT_M * 0.02) && drift <= 1e-6 && control.max === 0,
    `eye moved ${moved.map((m) => m.toFixed(5)).join(' / ')} units; a point 1 km ahead drifts ${drift.toExponential(1)} NDC; control ${fmt(control)}`,
  );
  check(
    `${label}: the far gum (14 m and out) is in view, and it is the gingiva that sparkles: the patch changes its look`,
    farMask.length >= GUM_FAR_MIN_PX && look.count >= farMask.length * 0.05,
    `${farMask.length} eroded gum pixels; patch off vs on, one pose: ${fmt(look)}`,
  );
  // The contact ridges are enamel: the gum patch leaves them as they were (their own shimmer is printed for the record).
  check(`${label}: the contact ridges (enamel) are in view and untouched by the gum patch`, ridgeMask.length >= 500 && rOn.count === rOff.count && rOn.max === rOff.max, `${ridgeMask.length} eroded ridge pixels; ${GUM_SHIFT_M * 1000} mm shift, patch off: ${fmt(rOff)}; on: ${fmt(rOn)}`);
  console.log(`      G2.4 far shimmer (${GUM_SHIFT_M * 1000} mm): gum off ${fmt(sOff)} | gum on ${fmt(sOn)} | ridges ${fmt(rOff)}`);
  await unpin(page);

  // ---- Far, where the light falls on the kerb toward the eye: the glitter ----
  await pinnedAtClock(page, GUM_FAR_HEAD, GUM_GLINT.pose);
  const glintBase = await shotAfter(page, 'g2-gum-glint');
  const glintBare = await shotAfter(page, 'g2-gum-glint-hidden', () => window.__MOUTHLIFE_QUEST__.hideLayer('gumSurface', true));
  await layer('gumSurface', false);
  await xrFrames(page, 3);
  const glintMask = diffMask(glintBase, glintBare, GUM_MASK_MIN, GUM_ERODE_PX, await eyeBox(page, corners(...GUM_GLINT.box)));
  await patch(false);
  const off2 = await shiftPair(GUM_FAR_HEAD, 'glint-off');
  const off20 = await shiftPair(GUM_FAR_HEAD, 'glint-off-20', GUM_SWAY_M);
  await patch(true);
  const on2 = await shiftPair(GUM_FAR_HEAD, 'glint-on');
  const on20 = await shiftPair(GUM_FAR_HEAD, 'glint-on-20', GUM_SWAY_M);
  const s2Off = maskChange(off2.a, off2.b, glintMask);
  const s2On = maskChange(on2.a, on2.b, glintMask);
  check(
    `${label}: patched, the far gum holds still under a ${GUM_SHIFT_M * 1000} mm head shift`,
    sOn.count <= GUM_SHIMMER.onCount && sOn.max < GUM_SHIMMER.onMax && sOn.p99 <= sOff.p99
      && s2Off.count >= GUM_SHIMMER.glintOff && s2On.count <= s2Off.count * GUM_SHIMMER.swayShare && s2On.max <= s2Off.max * GUM_SHIMMER.swayShare,
    `from the start, off: ${fmt(sOff)}; on: ${fmt(sOn)}. Where the kerb glitters, off: ${fmt(s2Off)}; on: ${fmt(s2On)}`,
  );
  const s20Off = maskChange(off20.a, off20.b, glintMask);
  const s20On = maskChange(on20.a, on20.b, glintMask);
  check(
    `${label}: under a ${GUM_SWAY_M * 1000} mm sway the patched far gum changes on under ${GUM_SHIMMER.swayShare * 100}% as many pixels as the unpatched`,
    glintMask.length >= GUM_GLINT.minPx && s20Off.count >= GUM_SHIMMER.swayOff && s20On.count <= s20Off.count * GUM_SHIMMER.swayShare,
    `off: ${fmt(s20Off)}; on: ${fmt(s20On)}`,
  );
  await unpin(page);

  // ---- Near: 2 m from the north kerb's crest (z 4.5), the folds ----
  await pinnedAtClock(page, GUM_NEAR_HEAD, { x: 12, z: 7.5, heading: -Math.PI / 2 });
  const seat = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0].eye;
  await pinnedAtClock(page, GUM_NEAR_HEAD, { x: 12, z: 7.5 - (seat.z - 6.5), heading: -Math.PI / 2 });
  const nearEye = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0].eye;
  const nOn = await shotAfter(page, 'g2-gum-near-on');
  const nOff = await shotAfter(page, 'g2-gum-near-off', () => window.__MOUTHLIFE_QUEST__.setGumPatch(false));
  const nHidden = await shotAfter(page, 'g2-gum-near-hidden', () => window.__MOUTHLIFE_QUEST__.hideLayer('gumSurface', true));
  await layer('gumSurface', false);
  await patch(true);
  await xrFrames(page, 3);
  const nearBox = await eyeBox(page, corners(nearEye.x - 3, nearEye.x + 3, 3.2, 5.4));
  const nearMask = diffMask(nOff, nHidden, GUM_MASK_MIN, GUM_ERODE_PX, nearBox);
  const folds = maskChange(nOn, nOff, nearMask);
  const detail = { on: maskDetail(nOn, nearMask), off: maskDetail(nOff, nearMask) };
  check(
    `${label}: 2 m from the kerb the patch adds the folds (median change >= ${GUM_NEAR.foldMedian}) and keeps the stipple's fine detail`,
    Math.abs(nearEye.z - 6.5) < 0.01 && nearMask.length >= GUM_NEAR.minPx && folds.median >= GUM_NEAR.foldMedian && detail.on >= detail.off * GUM_NEAR.detailKept,
    `eye ${nearEye.z.toFixed(2)} (crest at 4.5); ${nearMask.length} gum pixels; patch on vs off ${fmt(folds)}; fine detail on ${detail.on.toFixed(2)}, off ${detail.off.toFixed(2)}`,
  );
  await unpin(page);
  await layer('sparks', false);
}

// ---- G2.1: the cab's sky ----

const DEG = Math.PI / 180;
/** A direction in city bearings (degrees from north toward east, and elevation): north is -z, east +x. */
const bearingDir = (az, el) => ({ x: Math.sin(az * DEG) * Math.cos(el * DEG), y: Math.sin(el * DEG), z: -Math.cos(az * DEG) * Math.cos(el * DEG) });
/** The cab heading (sim convention: atan2(z, x)) that faces a bearing. */
const headingFor = (az) => Math.atan2(-Math.cos(az * DEG), Math.sin(az * DEG));
const bearingOf = (d) => Math.atan2(d.x, -d.z) / DEG;
const elevationOf = (d) => Math.atan2(d.y, Math.hypot(d.x, d.z)) / DEG;
const sub3 = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const hexRgb = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const rgbDist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
/** The round star's profile integral J = the integral of a(r)^2 r dr over 0..1 (a = smoothstep(1, 0.2, r), cabSky.ts STAR_FRAG). */
const STAR_J = (() => {
  let j = 0;
  const n = 20000;
  for (let k = 0; k < n; k++) {
    const r = (k + 0.5) / n;
    const t = Math.min(1, Math.max(0, (r - 1) / (0.2 - 1)));
    const a = t * t * (3 - 2 * t);
    j += a * a * r * (1 / n);
  }
  return j;
})();
/** The round stars' colour (cabSky.ts STAR_FRAG), 0..1. */
const STAR_RGB = [0.8, 0.86, 0.94];
/** The mid stop's hue band (teal-blue) and the gradient's tolerance against skyLook's own colours (channel sum). */
const SKY_MID_HUE = { min: 182, max: 202 };
const SKY_COLOUR_TOL = 24;
/** IWER's vertical field of view for a wanted pixels per degree at a viewport height. */
const fovyFor = (ppd, vpH) => 2 * Math.atan((vpH / 2) * DEG / ppd);
const STAR_PPD = 22;
/** A star's measured side against its nominal one (or the clamp's), as a share. */
const STAR_SIZE_TOL = 0.15;

/** IWER's 4x multisample positions in a pixel (the standard pattern): a point sprite covers a pixel by the share of these inside its square. */
const MSAA4 = [[0.375, 0.125], [0.875, 0.375], [0.125, 0.625], [0.625, 0.875]];
const starAlpha = (d) => {
  const t = Math.min(1, Math.max(0, (d - 1) / (0.2 - 1)));
  return t * t * (3 - 2 * t);
};
/**
 * A point sprite's summed change (channel sums) as the rasteriser draws it: a square of side `size`
 * centred at `c` (pixels), each pixel covered by the share of its samples inside the square, shaded once
 * at its centre (STAR_FRAG: the colour times a^2, additive, each channel held to what the background
 * leaves of 255).
 */
function spriteEnergy(c, size, bright, bg) {
  const h = size / 2;
  let e = 0;
  for (let y = Math.floor(c.y - h) - 1; y <= Math.ceil(c.y + h) + 1; y++) {
    for (let x = Math.floor(c.x - h) - 1; x <= Math.ceil(c.x + h) + 1; x++) {
      const cov = MSAA4.filter(([sx, sy]) => Math.abs(x + sx - c.x) <= h && Math.abs(y + sy - c.y) <= h).length / 4;
      if (!cov) continue;
      const d = Math.hypot(x + 0.5 - c.x, y + 0.5 - c.y) / h;
      const a2 = starAlpha(d) ** 2;
      for (let ch = 0; ch < 3; ch++) e += cov * Math.min(255 - bg[ch], 255 * STAR_RGB[ch] * bright * a2);
    }
  }
  return e;
}

/**
 * A star's drawn size (pixels) from its stars-on and stars-off pictures round its projected centre: its
 * footprint's summed change, matched to spriteEnergy's (bisection on the side; the energy rises with it).
 */
function starSize(on, off, c, bright, r = 16) {
  const rect = box({ x: Math.round(c.x), y: Math.round(c.y) }, r);
  let e = 0;
  let peak = 0;
  let lit = 0;
  eachPx(on, rect, (_x, _y, i) => {
    const d = pxChange(on, off, i);
    e += d;
    peak = Math.max(peak, d);
    if (d >= 8) lit++;
  });
  const bg = meanIn(off, box({ x: Math.round(c.x), y: Math.round(c.y) }, 1));
  let lo = 0.5;
  let hi = 40;
  for (let k = 0; k < 40; k++) {
    const m = (lo + hi) / 2;
    if (spriteEnergy(c, m, bright, bg) < e) lo = m;
    else hi = m;
  }
  return { size: (lo + hi) / 2, energy: e, peak, lit };
}

/**
 * G2.1. The cab's sky in the cab and the table's at the table; the gradient falls from the horizon up
 * (facing south, the skyline behind), its middle is teal-blue and its horizon the city's own (the G1
 * dome, shown in its place, fails both); the moon is a filled cream disc and a feature star has five
 * points; round stars measure their angle times each eye's pixels per degree at two viewport sizes, and
 * the clamp holds at both ends; the moon keeps its bearing to Toronto's tower through a snap turn; each
 * of the three layers changes the picture.
 */
/** Runs checks of the plain gradient and what stands against it with the painted sky taken off (it covers the gradient). */
const onPlainSky = (checks) => async (page, label) => {
  const plain = (on) => q2(page, (on) => window.__MOUTHLIFE_QUEST__.setPlainSky(on), on);
  await plain(true);
  try {
    await checks(page, label);
  } finally {
    await plain(false);
  }
};

/** The painted sky's colour against its own picture (channel sum): the frame's dither and the stars left out. */
const PAINTED_TOL = 14;
/** How long a warm-up waits for its pictures before it goes on without them (inTime.ts). */
const PICTURE_WAIT_MS = Number(/PICTURE_WAIT_MS = (\d+)/.exec(readFileSync(join(ROOT, 'src/quest/stage/inTime.ts'), 'utf8'))?.[1]);
/**
 * A city's sky pictures are held back this long into its warm-up at most: longer than a warm-up takes without them,
 * and short enough for them to arrive before it stops waiting.
 */
const SKY_HOLD_MS = 0.7 * PICTURE_WAIT_MS;

/** The addresses of one city's sky pictures: in a build found by their bytes (a face under 4 kB is inlined: no request). */
function skyFiles(host) {
  const source = join(ROOT, 'src/quest/assets/sky', host);
  const names = readdirSync(source);
  if (!BUILD) return new Set(names.map((f) => `/src/quest/assets/sky/${host}/${f}`));
  const faces = names.map((f) => readFileSync(join(source, f)));
  const assets = join(ROOT, BUILD.dir, 'assets');
  return new Set(readdirSync(assets).filter((f) => f.endsWith('.webp') && faces.some((face) => face.equals(readFileSync(join(assets, f))))).map((f) => `/assets/${f}`));
}

/**
 * Picks `city` with its sky pictures held back, as on a slow line, and reads the sky in the frame its warm-up
 * first reads done (or failed, past its limit). `early`: it read so while the pictures were still held.
 */
async function pickWithSlowSky(page, city, host) {
  const files = skyFiles(host);
  const match = (url) => files.has(url.pathname);
  let release;
  const held = new Promise((done) => (release = done));
  let asked = 0;
  await page.route(match, async (route) => {
    asked++;
    await held;
    await route.continue();
  });
  try {
    await q2(page, (city) => {
      window.__skyAtDone = null;
      window.__skyHeldMs = () => (from ? performance.now() - from : 0);
      let from = 0;
      const look = () => {
        const q = window.__MOUTHLIFE_QUEST__;
        const warm = q.cityId === city ? q.prewarmState.state : 'other';
        if (warm !== 'other') from ||= performance.now();
        if (warm === 'done' || warm === 'failed') window.__skyAtDone = { warm, ms: Math.round(q.prewarmState.timings.totalMs ?? 0), ...q.paintedSkyState };
        else setTimeout(look, 10);
      };
      look();
    }, city);
    const done = () => q2(page, () => window.__skyAtDone !== null);
    // Counted from the warm-up's own start, while the picker still closes and the city waits in the dark for its sky.
    const picked = pickCity(page, city);
    let early = false;
    await until(async () => (early = await done()) || (await q2(page, () => window.__skyHeldMs())) >= SKY_HOLD_MS, 20000);
    release();
    await picked;
    await until(done, 20000);
    const atDone = await q2(page, () => window.__skyAtDone);
    return { files: files.size, asked, early, atDone };
  } finally {
    release();
    await page.unroute(match);
  }
}

/**
 * The painted skies: each city has its own, there when its warm-up ends, the right way up and round (a bearing on
 * each side against the picture itself; the control, the picture mirrored, is not that), mirrored by the street.
 */
async function paintedSkyChecks(page, label) {
  const layer = (name, on) => q2(page, ({ name, on }) => window.__MOUTHLIFE_QUEST__.hideLayer(name, on), { name, on });
  const rows = [];
  // Every city is mounted anew here (Toronto last), so that its pictures have to be fetched.
  if ((await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) === 'world_2') await freshCity(page, 'world_1');
  for (const [city, host] of [['world_2', 'new_orleans'], ['world_3', 'tokyo'], ['world_4', 'accra'], ['world_5', 'orbit_aurora'], ['world_1', 'toronto']]) {
    const slow = await pickWithSlowSky(page, city, host);
    // So late a sky comes when the city is in view already, and fades in there (skyVeil.ts): on this visit, not the next.
    await until(() => q2(page, () => window.__MOUTHLIFE_QUEST__.paintedSkyState.mix === 1), 15000);
    const state = await q2(page, () => window.__MOUTHLIFE_QUEST__.paintedSkyState);
    await freshCity(page, city);
    const probe = (await sim(page)).probe;
    for (const l of ['mouthArch', 'cabSkyStars', 'cabSkyArt', 'cabSkyline', 'districtGlow', 'skyBeams']) await layer(l, true);
    const off = [];
    for (const az of [100, -100]) {
      await pinnedAtClock(page, { ...CAB_HEAD, pitch: 24 * DEG }, { x: probe.x, z: probe.z, heading: headingFor(az) });
      const { eye } = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0];
      // Beside the antenna, over the dash.
      const at = [az - 14, 24];
      const d = bearingDir(...at);
      const pt = { x: eye.x + d.x * 150, y: eye.y + d.y * 150, z: eye.z + d.z * 150 };
      const [hidden] = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrOccluded(pts), [pt]);
      const [px] = await eyePx(page, [pt]);
      const img = await shotAfter(page, `painted-${host}-${az}`);
      const seen = meanIn(img, box({ x: Math.round(px.x), y: Math.round(px.y) }, 2)).map(Math.round);
      // The nearest of the picture's colours within a degree and a half: the dome's centre is not quite the eye.
      const near = async (az) => {
        const grid = [-1.5, -0.75, 0, 0.75, 1.5].flatMap((a) => [-1.5, -0.75, 0, 0.75, 1.5].map((e) => [az + a, at[1] + e]));
        const want = await q2(page, (grid) => grid.map((at) => window.__MOUTHLIFE_QUEST__.paintedSkyAt(...at)), grid);
        return want.every(Boolean) ? want.sort((a, b) => rgbDist(seen, a) - rgbDist(seen, b))[0] : null;
      };
      const want = await near(at[0]);
      const mirrored = await near(-at[0]);
      off.push({ az, hidden, seen, want, by: want ? rgbDist(seen, want) : Infinity, mirroredBy: mirrored ? rgbDist(seen, mirrored) : 0 });
      await unpin(page);
    }
    for (const l of ['mouthArch', 'cabSkyStars', 'cabSkyArt', 'cabSkyline', 'districtGlow', 'skyBeams']) await layer(l, false);
    rows.push({ host, state, off, slow });
  }
  // There when the warm-up ends, or, where a slow machine took too long over them, not before the game stopped waiting.
  const inItsTime = (at) => at.settled || at.ms >= PICTURE_WAIT_MS;
  check(
    `${label}: each city's own painted sky is there when its warm-up ends, however late its pictures, comes all the way up, and is mirrored by its street`,
    rows.every((r) => r.slow.files >= 5 && r.slow.asked === r.slow.files && !r.slow.early && r.slow.atDone?.warm === 'done' && r.slow.atDone.id === r.host && inItsTime(r.slow.atDone)) &&
      rows.every((r) => r.state.id === r.host && r.state.settled && r.state.mix === 1 && r.state.mirror === 1),
    JSON.stringify(rows.map((r) => ({ ...r.slow, now: r.state }))),
  );
  check(
    `${label}: on both sides of every city the sky is the picture's own colour there (within ${PAINTED_TOL}); the picture mirrored, the control, is not`,
    // Tokyo's two sides are much alike, so four of the five have to tell.
    rows.every((r) => r.off.every((o) => !o.hidden && o.by <= PAINTED_TOL)) && rows.filter((r) => r.off.some((o) => o.mirroredBy > 2 * PAINTED_TOL)).length >= 4,
    rows.map((r) => `${r.host} ${r.off.map((o) => `${o.az}°: rgb(${o.seen}) want rgb(${o.want}), mirrored ${Math.round(o.mirroredBy)} off${o.hidden ? ' HIDDEN' : ''}`).join(', ')}`).join('; '),
  );
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlainSky(true));
  const plain = await q2(page, () => window.__MOUTHLIFE_QUEST__.paintedSkyState);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlainSky(false));
  check(`${label}: without its picture a city falls back to the plain sky, and its street mirrors nothing`, plain.mix === 0 && plain.mirror === 0, JSON.stringify(plain));
}

async function cabSkyChecks(page, label) {
  await freshCity(page, 'world_1');
  const st = () => q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkyState);
  const layer = (name, on) => q2(page, ({ name, on }) => window.__MOUTHLIFE_QUEST__.hideLayer(name, on), { name, on });
  const occluded = (pts) => q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrOccluded(pts), pts);
  const eyeAt = async () => (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[0].eye;
  const s0 = await st();
  check(`${label}: in the cab the cab's sky is drawn and the table's is not`, s0.shown && !s0.tableShown, JSON.stringify({ shown: s0.shown, tableShown: s0.tableShown }));

  // ---- The gradient, facing south (the skyline behind): 5, 25 and 60 degrees up, each at the view's centre ----
  const south = 180;
  // The 3D teeth and the buildings (they stand on every side) reach over the low samples, so the sky is
  // measured without them.
  await layer('mouthArch', true);
  await layer('cabSkyline', true);
  const GRAD_POSE = { x: TORONTO_START.x, z: TORONTO_START.z, heading: headingFor(south) };
  await pinnedAtClock(page, { ...CAB_HEAD, pitch: 0 }, GRAD_POSE);
  await layer('cabSkyStars', true);
  await layer('cabSkyArt', true);
  const sampleAt = async (el, name) => {
    await setHead(page, { ...CAB_HEAD, pitch: el * DEG });
    const eye = await eyeAt();
    const d = bearingDir(south, el);
    const pt = { x: eye.x + d.x * 150, y: eye.y + d.y * 150, z: eye.z + d.z * 150 };
    const [hidden] = await occluded([pt]);
    const [px] = await eyePx(page, [pt]);
    const img = await shotAfter(page, name);
    return { el, hidden, px, rgb: meanIn(img, box({ x: Math.round(px.x), y: Math.round(px.y) }, 4)).map(Math.round) };
  };
  const grad = [];
  for (const el of [5, 25, 60]) grad.push(await sampleAt(el, `g2-sky-grad-${el}`));
  const mid = await sampleAt(30, 'g2-sky-mid');
  const want = (el, s = s0) => hexRgb(s.expected.find((e) => e.el === el).hex);
  const sums = grad.map((g) => g.rgb[0] + g.rgb[1] + g.rgb[2]);
  check(
    `${label}: facing south the sky falls in brightness from 5 to 25 to 60 degrees up, the 5-degree sample at least 40 over the 60, and matches the gradient's colours`,
    grad.every((g) => !g.hidden) && sums[0] > sums[1] && sums[1] > sums[2] && sums[0] - sums[2] >= 40 && rgbDist(grad[0].rgb, want(5)) <= SKY_COLOUR_TOL && rgbDist(grad[1].rgb, want(25)) <= SKY_COLOUR_TOL,
    grad.map((g) => `${g.el}°: rgb(${g.rgb}) sum ${g.rgb[0] + g.rgb[1] + g.rgb[2]} want rgb(${want(g.el)})${g.hidden ? ' HIDDEN' : ''}`).join('; '),
  );
  const midHue = hueOf(mid.rgb);
  // The control: the G1 dome in the cab's place, the same sample.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.oldSkyInCab(true));
  const midOld = await sampleAt(30, 'g2-sky-mid-g1-control');
  const lowOld = await sampleAt(5, 'g2-sky-grad-5-g1-control');
  await q2(page, () => window.__MOUTHLIFE_QUEST__.oldSkyInCab(false));
  const oldHue = hueOf(midOld.rgb);
  check(
    `${label}: the sky's middle (30 degrees up) is teal-blue (hue ${SKY_MID_HUE.min}-${SKY_MID_HUE.max}); the G1 dome there, the control, is not`,
    !mid.hidden && midHue >= SKY_MID_HUE.min && midHue <= SKY_MID_HUE.max && !(oldHue >= SKY_MID_HUE.min && oldHue <= SKY_MID_HUE.max),
    `cab sky rgb(${mid.rgb}) hue ${midHue.toFixed(1)}; G1 dome rgb(${midOld.rgb}) hue ${oldHue.toFixed(1)}`,
  );
  await layer('cabSkyStars', false);
  await layer('cabSkyArt', false);
  await unpin(page);

  // ---- The city's horizon: Tokyo's glow 4 degrees up, facing south; Toronto's for comparison; the G1 dome fails ----
  const torontoLow = want(4);
  await layer('mouthArch', false); // Toronto's own teeth
  await layer('cabSkyline', false);
  await freshCity(page, 'world_3');
  const tokyo = await st();
  const tProbe = (await sim(page)).probe;
  await pinnedAtClock(page, { ...CAB_HEAD, pitch: 0 }, { x: tProbe.x, z: tProbe.z, heading: headingFor(south) });
  await layer('mouthArch', true);
  await layer('cabSkyline', true);
  await layer('cabSkyStars', true);
  await layer('cabSkyArt', true);
  await layer('g3Batch', true);
  await layer('g3Bulbs', true);
  const tLow = await sampleAt(4, 'g2-sky-tokyo-horizon');
  await q2(page, () => window.__MOUTHLIFE_QUEST__.oldSkyInCab(true));
  const tOld = await sampleAt(4, 'g2-sky-tokyo-horizon-g1-control');
  await q2(page, () => window.__MOUTHLIFE_QUEST__.oldSkyInCab(false));
  await layer('cabSkyStars', false);
  await layer('cabSkyArt', false);
  await layer('g3Batch', false);
  await layer('g3Bulbs', false);
  await layer('mouthArch', false);
  await layer('cabSkyline', false);
  const tWant = want(4, tokyo);
  check(
    `${label}: Tokyo's horizon glows in Tokyo's colour (within ${SKY_COLOUR_TOL} of it, far from Toronto's); the G1 dome there, the control, is not`,
    !tLow.hidden && rgbDist(tLow.rgb, tWant) <= SKY_COLOUR_TOL && rgbDist(tLow.rgb, torontoLow) > 80 && rgbDist(tOld.rgb, tWant) > 80,
    `Tokyo rgb(${tLow.rgb}) want rgb(${tWant}); Toronto's rgb(${torontoLow}); G1 dome rgb(${tOld.rgb})`,
  );
  await unpin(page);
  await freshCity(page, 'world_1');

  // ---- The moon: a filled cream disc (the art left out to find its pixels) ----
  const ART_SEAT = { x: 12, z: 25 };
  const ART_LOOK_OFFSET = 20;
  const artShots = async (item, name) => {
    // The cab faces 20 degrees right of the item and the head turns back to it, so the antenna's star is
    // not in front of it.
    await pinnedAtClock(page, { ...CAB_HEAD, yaw: ART_LOOK_OFFSET * DEG, pitch: item.el * DEG }, { ...ART_SEAT, heading: headingFor(item.az + ART_LOOK_OFFSET) });
    const s = await st();
    const a = s.art.find((x) => x.name === item.name);
    const hidden = (await occluded([a.centre, ...a.corners])).some(Boolean);
    const px = await eyePx(page, [a.centre, ...a.corners]);
    const on = await shotAfter(page, name);
    const off = await shotAfter(page, `${name}-art-hidden`, () => window.__MOUTHLIFE_QUEST__.hideLayer('cabSkyArt', true));
    await layer('cabSkyArt', false);
    await unpin(page);
    return { a, hidden, c: px[0], corners: px.slice(1), on, off };
  };
  const moon = await artShots({ name: 'moon', az: 24, el: 44 }, 'g2-sky-moon');
  {
    const xs = moon.corners.map((p) => p.x);
    const ys = moon.corners.map((p) => p.y);
    const r = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    let n = 0;
    let lit = 0;
    let max = 0;
    eachPx(moon.on, r, (_x, _y, i) => {
      n++;
      const d = pxChange(moon.on, moon.off, i);
      max = Math.max(max, d);
      if (d >= 60) lit++;
    });
    const centre = meanIn(moon.on, box({ x: Math.round(moon.c.x), y: Math.round(moon.c.y) }, 2)).map(Math.round);
    const cornerMax = Math.max(...moon.corners.map((p) => maxChangeAt(moon.on, moon.off, { x: p.x + Math.sign(moon.c.x - p.x) * 2, y: p.y + Math.sign(moon.c.y - p.y) * 2 })));
    const fill = lit / Math.max(1, n);
    check(
      `${label}: the moon is a filled cream disc (lit share of its square near pi 0.44^2 = 0.61, its corners clear, on/off max change >= 150)`,
      !moon.hidden && n >= 600 && fill >= 0.45 && fill <= 0.75 && cornerMax < 40 && max >= 150 && centre[0] >= 200 && centre[0] >= centre[1] && centre[1] >= centre[2],
      `${n} px square, ${(fill * 100).toFixed(1)}% lit, corners ${cornerMax}, max ${max}, centre rgb(${centre})${moon.hidden ? ', OCCLUDED' : ''}`,
    );
  }

  // ---- A feature star, close up (IWER's field narrowed to about 22 px a degree): five points ----
  const devFovy = await q2(page, () => window.__MOUTHLIFE_IWER__.fovy);
  const setFovy = async (f) => {
    await q2(page, (f) => {
      window.__MOUTHLIFE_IWER__.fovy = f;
    }, f);
    await xrFrames(page, 3);
  };
  await setFovy(fovyFor(STAR_PPD, VIEWPORT.height));
  const big = await artShots({ name: 'star-0', az: -38, el: 58 }, 'g2-sky-feature-star');
  {
    const top = { x: (big.corners[0].x + big.corners[1].x) / 2, y: (big.corners[0].y + big.corners[1].y) / 2 };
    const half = Math.hypot(top.x - big.c.x, top.y - big.c.y);
    const R = 0.44 * 2 * half;
    const up = Math.atan2(top.y - big.c.y, top.x - big.c.x);
    const at = (ang, rr) => ({ x: big.c.x + Math.cos(ang) * rr, y: big.c.y + Math.sin(ang) * rr });
    const tips = [0, 1, 2, 3, 4].map((k) => maxChangeAt(big.on, big.off, at(up + k * 72 * DEG, 0.72 * R)));
    const notches = [0, 1, 2, 3, 4].map((k) => maxChangeAt(big.on, big.off, at(up + (k * 72 + 36) * DEG, 0.72 * R)));
    const xs = big.corners.map((p) => p.x);
    const ys = big.corners.map((p) => p.y);
    let n = 0;
    let lit = 0;
    eachPx(big.on, { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, (_x, _y, i) => {
      n++;
      if (pxChange(big.on, big.off, i) >= 60) lit++;
    });
    const fill = lit / Math.max(1, n);
    check(
      `${label}: a feature star has five points: lit at its five tips, clear in the five notches between them, filling about a quarter of its square`,
      !big.hidden && R >= 15 && tips.every((t) => t >= 100) && notches.every((t) => t < 40) && fill >= 0.17 && fill <= 0.4,
      `outer radius ${R.toFixed(1)} px; tips ${tips.join(',')}; notches ${notches.join(',')}; ${(fill * 100).toFixed(1)}% of ${n} px lit${big.hidden ? ', OCCLUDED' : ''}`,
    );
  }

  // ---- Round stars sized in degrees: each eye's own viewport and projection, at two viewport sizes ----
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = true;
  });
  const stars = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkyStarList());
  await pinnedAtClock(page, { ...CAB_HEAD, pitch: 0.6 }, { ...ART_SEAT, heading: headingFor(0) });
  const seatEye = await eyeAt();
  const artDirs = (await st()).art.map((a) => sub3(a.centre, seatEye));
  const angle = (u, v) => Math.acos(Math.min(1, (u.x * v.x + u.y * v.y + u.z * v.z) / (Math.hypot(u.x, u.y, u.z) * Math.hypot(v.x, v.y, v.z)))) / DEG;
  const dirs = stars.map((s) => sub3(s, seatEye));
  /** Isolated stars of an angle range, 25-70 degrees up, clear of the art and of every other star by `gap` degrees, unoccluded. */
  const pick = async (minDeg, maxDeg, gap) => {
    const cands = [];
    stars.forEach((s, i) => {
      if (s.sizeDeg < minDeg || s.sizeDeg > maxDeg) return;
      const el = elevationOf(dirs[i]);
      if (el < 25 || el > 70) return;
      if (artDirs.some((a) => angle(a, dirs[i]) < 6)) return;
      let near = 180;
      dirs.forEach((d, j) => {
        if (j !== i) near = Math.min(near, angle(d, dirs[i]));
      });
      if (near >= gap) cands.push({ i, near });
    });
    cands.sort((a, b) => b.near - a.near);
    for (const c of cands.slice(0, 12)) if (!(await occluded([stars[c.i]]))[0]) return c.i;
    return -1;
  };
  const measureStar = async (i, name) => {
    const d = dirs[i];
    await pinnedAtClock(page, { ...CAB_HEAD, pitch: elevationOf(d) * DEG }, { ...ART_SEAT, heading: headingFor(bearingOf(d)) });
    const size = page.viewportSize();
    const s = await st();
    const ndc = (await bothEyes(page, [stars[i]])).map((e) => e.ndc[0]);
    const bright = (await q2(page, (i) => window.__MOUTHLIFE_QUEST__.cabSkyStarList()[i].bright, i));
    const on = await shotAfter(page, name);
    const off = await shotAfter(page, `${name}-stars-hidden`, () => window.__MOUTHLIFE_QUEST__.hideLayer('cabSkyStars', true));
    await layer('cabSkyStars', false);
    await unpin(page);
    return ndc.map((n, eye) => {
      const px = { x: eye * (size.width / 2) + ((n.x + 1) / 2) * (size.width / 2), y: ((1 - n.y) / 2) * size.height };
      const ppd = (s.eyes[eye].viewport.h / 2) * s.eyes[eye].p11 * DEG;
      return { eye, ppd, vpH: s.eyes[eye].viewport.h, nominal: stars[i].sizeDeg * ppd, ...starSize(on, off, px, bright) };
    });
  };
  const fmtStar = (m) => `eye ${m.eye}: viewport ${m.vpH} px high, ${m.ppd.toFixed(2)} px/deg, nominal ${m.nominal.toFixed(2)} px, measured ${m.size.toFixed(2)} px (energy ${m.energy}, peak ${m.peak}, ${m.lit} px lit)`;
  await setFovy(fovyFor(STAR_PPD, VIEWPORT.height));
  const mid1 = await pick(0.24, 0.34, 2);
  const at1 = mid1 >= 0 ? await measureStar(mid1, 'g2-sky-star-scale-1.0') : [];
  // A 0.9 framebuffer scale: the same projection on eye viewports 0.9 times the size. IWER sizes the
  // eyes from the canvas's drawing buffer, set from the window as the session starts; the window and
  // the buffer go to 0.9 together, so the page shows the buffer pixel for pixel.
  const sizeCanvas = async (w, h) => {
    await page.setViewportSize({ width: w, height: h });
    await q2(page, ({ w, h }) => {
      const c = document.getElementById('quest-canvas');
      c.width = w;
      c.height = h;
    }, { w, h });
    await xrFrames(page, 8);
  };
  await sizeCanvas(Math.round(VIEWPORT.width * 0.9), Math.round(VIEWPORT.height * 0.9));
  const at09 = mid1 >= 0 ? await measureStar(mid1, 'g2-sky-star-scale-0.9') : [];
  await sizeCanvas(VIEWPORT.width, VIEWPORT.height);
  const sizeOk = (m) => Math.abs(m.size / m.nominal - 1) <= STAR_SIZE_TOL && m.nominal > 2.5 && m.nominal < 8.5;
  check(
    `${label}: an isolated round star measures its angle times each eye's pixels per degree (within ${STAR_SIZE_TOL * 100}%), at viewport scale 1.0 and 0.9, in both eyes`,
    mid1 >= 0 && at1.length === 2 && at09.length === 2 && [...at1, ...at09].every(sizeOk) && at09.every((m, k) => Math.abs(m.vpH / at1[k].vpH - 0.9) < 0.01),
    `star ${mid1} (${stars[mid1]?.sizeDeg.toFixed(3)}°); 1.0: ${at1.map(fmtStar).join('; ')}; 0.9: ${at09.map(fmtStar).join('; ')}`,
  );
  const ratios = at1.map((m, k) => ({ size: at09[k]?.size / m.size, energy: at09[k]?.energy / m.energy }));
  check(
    `${label}: at scale 0.9 the star is 0.9 times as wide (energy 0.81 times), in both eyes`,
    ratios.length === 2 && ratios.every((r) => Math.abs(r.size - 0.9) <= 0.06 && Math.abs(r.energy - 0.81) <= 0.1),
    ratios.map((r, eye) => `eye ${eye}: size ${r.size?.toFixed(3)}, energy ${r.energy?.toFixed(3)}`).join('; '),
  );
  // The clamp: the 2 px floor at IWER's own field (5.2 px/deg: a 0.1-degree star would be half a pixel), and the 9 px ceiling at 60 px/deg.
  await setFovy(devFovy);
  const small = await pick(0.1, 0.14, 2);
  const lo = small >= 0 ? await measureStar(small, 'g2-sky-star-floor') : [];
  await setFovy(fovyFor(60, VIEWPORT.height));
  const large = await pick(0.32, 0.42, 1.2);
  const hi = large >= 0 ? await measureStar(large, 'g2-sky-star-ceiling') : [];
  await setFovy(devFovy);
  check(
    `${label}: the clamp holds: a star under 2 px drawn at the 2 px floor, and one over 9 px at the 9 px ceiling (within ${STAR_SIZE_TOL * 100}%), in both eyes`,
    lo.length === 2 && hi.length === 2 && lo.every((m) => m.nominal < 1 && Math.abs(m.size / 2 - 1) <= STAR_SIZE_TOL && m.peak >= 30) && hi.every((m) => m.nominal > 15 && Math.abs(m.size / 9 - 1) <= STAR_SIZE_TOL),
    `floor: star ${small}: ${lo.map(fmtStar).join('; ')}; ceiling: star ${large}: ${hi.map(fmtStar).join('; ')}`,
  );
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = false;
  });
  await xrFrames(page, 3);

  // ---- City north: the moon keeps its bearing (and its angle to Toronto's tower) through a snap turn ----
  await pinnedAtClock(page, CAB_HEAD, { ...TORONTO_START, heading: headingFor(0) });
  const tower = await q2(page, () => {
    const b = window.__MOUTHLIFE_QUEST__.cabSkylineBlocks();
    return b.reduce((a, x) => (x.top.y > a.top.y ? x : a), b[0]);
  });
  const moonView = async () => {
    const eye = await eyeAt();
    const m = sub3((await st()).art.find((a) => a.name === 'moon').centre, eye);
    const t = sub3(tower.top, eye);
    return { eye, towerAway: Math.hypot(t.x, t.y, t.z), bearing: bearingOf(m), elevation: elevationOf(m), toTower: angle(m, t), yaw: (await st()).yaw, rigYaw: (await cabState(page)).rigYaw };
  };
  const mv0 = await moonView();
  await snapFlick(page, 1);
  const mv1 = await moonView();
  check(
    `${label}: the moon hangs at bearing 24 degrees (north-north-east), 44 up, and keeps its bearing and (but for the seat's own swing round HYDRA-1) its angle to Toronto's tower through a snap turn`,
    Math.abs(mv0.bearing - 24) < 0.5 && Math.abs(mv0.elevation - 44) < 1.5 && Math.abs(mv1.bearing - mv0.bearing) < 0.05 && Math.abs(mv1.toTower - mv0.toTower) < 0.05 + Math.hypot(mv1.eye.x - mv0.eye.x, mv1.eye.z - mv0.eye.z) / mv0.towerAway / DEG && Math.abs(mv1.rigYaw - mv0.rigYaw) > 0.5,
    `before: bearing ${mv0.bearing.toFixed(3)}°, ${mv0.elevation.toFixed(2)}° up, ${mv0.toTower.toFixed(3)}° from the tower top, rig yaw ${mv0.rigYaw.toFixed(3)}; after: ${mv1.bearing.toFixed(3)}°, ${mv1.elevation.toFixed(2)}°, ${mv1.toTower.toFixed(3)}°, rig yaw ${mv1.rigYaw.toFixed(3)}`,
  );
  await unpin(page);

  // ---- Each new layer changes the picture (looking up) ----
  await pinnedAtClock(page, { ...CAB_HEAD, pitch: 0.8 }, { ...TORONTO_START, heading: headingFor(0) });
  const upOn = await shotAfter(page, 'g2-sky-layers-on');
  const diffs = {};
  for (const name of ['cabSkyDome', 'cabSkyStars', 'cabSkyArt']) {
    const off = await shotAfter(page, `g2-sky-layer-${name}-hidden`, (n) => window.__MOUTHLIFE_QUEST__.hideLayer(n, true), name);
    await layer(name, false);
    diffs[name] = diffIn(upOn, off, { x0: 0, y0: 0, x1: VIEWPORT.width, y1: VIEWPORT.height }, 30).count;
  }
  check(`${label}: hiding each new sky layer (dome, stars, art) changes the picture`, Object.values(diffs).every((n) => n > 0), JSON.stringify(diffs));
  await unpin(page);
}

// ---- G2.2: the horizon haze ----

/** The plain gradient's checks, and then the haze against every city's painted sky, which is what players see. */
const hazeRound = async (page, label) => {
  await onPlainSky(hazeChecks)(page, label);
  await paintedHazeChecks(page, label);
};

/** A tower's foot: the largest step between vertically adjacent pixels over its bottom 12 rows (and the row under it) must be under .on with the haze, over .off without it (the art plan's numbers). */
const HAZE_FOOT_STEP = { on: 60, off: 120, rows: 12 };
/**
 * G2 fix: the district glow's top edge (the old opaque skies' seam, which the haze's edge strips used to
 * cover): the largest vertical step within .rows of it, with the glow, at most .slack over the same step
 * with the glow left out (the dome alone). The old opaque skies' black top edge stepped 40 or more there.
 * Why the excess step can read 5 here (G3 carry-over, measured at 6319cff): the step is |dR| + |dG| + |dB|
 * between vertically adjacent 8-bit rows, and the sampling window moves with the trimmed mesh edge (so this
 * 5-level excess against the dome-only control sits within a 6-level 3-channel rounding bound rather than
 * proving rounding alone). In the paired full-frame before/after pictures (…/g2/fill.log), the trimmed band
 * itself (rows 260-400 of 600) changed by at most 1 level (8,862 px at 1, none over; the frame's 115 px over
 * 2, max 80, are 6 small sprites low on the roof at rows 420-461 that moved between the two runs). Keep 5 vs 6.
 */
const GLOW_EDGE_STEP = { slack: 6, rows: 6 };
/** Feet and sky-edge columns needed per eye, at least this many pixels apart. */
const HAZE_MIN_SAMPLES = 4;
const HAZE_SAMPLE_GAP_PX = 8;
/** The haze any column of the view crosses (degrees). */
const HAZE_COLUMN_MAX_DEG = 6;
/**
 * The strips' summed projected area in clear view (overlap counted twice), at most this share of an eye: what is behind the board, a tower
 * or the cab fails the depth test and is never shaded.
 */
const HAZE_AREA_MAX = 0.08;
/** The cab skyline's feet (CAB_SKYLINE_PLACE.baseY, cartridge units). */
const SKYLINE_BASE_Y = -0.6;
/** The two dial levels the sky edge is pictured at. */
const HAZE_DIAL_LEVELS = { dark: 0.12, bright: 1 };
/** The seats facing north: the start, the closest reachable to the skyline, and on high ground. */
const HAZE_POSES = [
  { name: 'start', x: 7.5, z: 16 },
  { name: 'closest', x: 32, z: 5.5 },
  { name: 'high', x: 49, z: 8.75 },
];

/** Where every city's haze is seen down past its lower edge (the 3D teeth left out). */
const HAZE_SKY_SEAT = { x: 60, z: 8.75 };
/** Left out there: the teeth and the dash in the way, and the stars and the motes (a white dot is a step of its own). */
const HAZE_SKY_HIDDEN = ['mouthArch', 'dash', 'cabSkyStars', 'g3Motes'];
/** A step no more than this over the same step with the haze hidden is not the haze's: a wall's, or the kerb's in front. */
const HAZE_STEP_SLACK = 6;

/** The largest step between vertically adjacent pixels in rows y0..y1 of columns x-1..x+1 (the middle of the three). */
function verticalStep(img, x, y0, y1) {
  const steps = [];
  for (let cx = Math.round(x) - 1; cx <= Math.round(x) + 1; cx++) {
    let m = 0;
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(img.h - 1, Math.round(y1)); y++) {
      const i = (y * img.w + cx) * 4;
      const j = ((y + 1) * img.w + cx) * 4;
      m = Math.max(m, Math.abs(img.d[i] - img.d[j]) + Math.abs(img.d[i + 1] - img.d[j + 1]) + Math.abs(img.d[i + 2] - img.d[j + 2]));
    }
    steps.push(m);
  }
  return steps.sort((a, b) => a - b)[1];
}

/**
 * The haze over each city's painted sky, which is dark just under the horizon: from the towers' bottom rows,
 * over their feet and down past the haze's lower edge, it draws no hard line in either eye.
 */
async function paintedHazeChecks(page, label) {
  const hide = (names, on) => q2(page, ({ names, on }) => names.forEach((n) => window.__MOUTHLIFE_QUEST__.hideLayer(n, on)), { names, on });
  const stereo = (on) => q2(page, (on) => (window.__MOUTHLIFE_IWER__.stereoEnabled = on), on);
  const rows = [];
  await stereo(true);
  for (const city of ['world_1', 'world_2', 'world_3', 'world_4', 'world_5']) {
    await freshCity(page, city);
    await hide(HAZE_SKY_HIDDEN, true);
    await pinnedAtClock(page, { ...CAB_HEAD, pitch: 0.05 }, { ...HAZE_SKY_SEAT, heading: headingFor(0) });
    const { mix } = await q2(page, () => window.__MOUTHLIFE_QUEST__.paintedSkyState);
    const cs = (await q2(page, () => window.__MOUTHLIFE_QUEST__.hazeState)).strips[0].columns;
    // Down the middle between two columns: the haze's line, the feet, the haze's lower edge.
    const at = cs.slice(1).map((c, i) => ({ x: (c.x + cs[i].x) / 2, z: (c.z + cs[i].z) / 2, low: (c.y[0] + cs[i].y[0]) / 2, line: (c.y[1] + cs[i].y[1]) / 2 }));
    const on = await shotAfter(page, `haze-painted-${city}`);
    await hide(['skyHaze'], true);
    const off = await shotAfter(page, `haze-painted-${city}-hidden`);
    await hide(['skyHaze'], false);
    for (const k of [0, 1]) {
      const { ndc } = (await bothEyes(page, at.flatMap((p) => [p.line, SKYLINE_BASE_Y, p.low].map((y) => ({ x: p.x, y, z: p.z })))))[k];
      const px = ndc.map((n) => ({ x: ((k + (n.x + 1) / 2) * VIEWPORT.width) / 2, y: ((1 - n.y) / 2) * VIEWPORT.height, inView: Math.abs(n.x) <= 0.95 && Math.abs(n.y) <= 0.9 && n.z > -1 && n.z < 1 }));
      // In clear view all the way: at the haze's line, at its lower edge and 4 rows under that.
      const under = at.map((p, i) => p.low - (4 * (p.line - p.low)) / Math.max(1e-3, px[3 * i + 2].y - px[3 * i].y));
      const hits = await q2(page, ({ pts, k }) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, k), { k, pts: at.flatMap((p, i) => [p.line, p.low, under[i]].map((y) => ({ x: p.x, y, z: p.z }))) });
      const seen = [];
      at.forEach((_p, i) => {
        const [line, foot, low] = px.slice(3 * i, 3 * i + 3);
        if (!line.inView || !low.inView || hits.slice(3 * i, 3 * i + 3).some((h) => h && h.gap > 0.05)) return;
        if (seen.some((s) => Math.abs(s.x - low.x) < HAZE_SAMPLE_GAP_PX)) return;
        // The hardest row the haze itself makes.
        let step = 0;
        for (let y = Math.round(foot.y) - HAZE_FOOT_STEP.rows; y < low.y + 4; y++) {
          const own = verticalStep(on, low.x, y, y + 1);
          if (own > verticalStep(off, low.x, y, y + 1) + HAZE_STEP_SLACK) step = Math.max(step, own);
        }
        seen.push({ x: low.x, y: low.y, step });
      });
      rows.push({ city, eye: k, mix, seen });
    }
    await unpin(page);
  }
  await freshCity(page, 'world_1');
  await hide(HAZE_SKY_HIDDEN, false);
  await stereo(false);
  await xrFrames(page, 3);
  check(
    `${label}: over every city's painted sky the haze draws no hard line: at least ${HAZE_MIN_SAMPLES} columns in clear view down past its lower edge in each eye, and from ${HAZE_FOOT_STEP.rows} rows over the feet to under that edge every step of its own below ${HAZE_FOOT_STEP.on}`,
    rows.length === 10 && rows.every((r) => r.mix === 1 && r.seen.length >= HAZE_MIN_SAMPLES && r.seen.every((s) => s.step < HAZE_FOOT_STEP.on)),
    rows.map((r) => `${r.city} eye ${r.eye}: ${r.seen.map((s) => `(${s.x.toFixed(0)},${s.y.toFixed(0)}) ${s.step}`).join(' ')}`).join('; '),
  );
}

/** The strips' area on screen as shares of eye `k`: the part in clear view (`share`) and all of it (`whole`). Each quad in four rows, seen or hidden by its middle. */
async function hazeShare(page, strips, k) {
  const quads = [];
  for (const s of strips) {
    for (let i = 1; i < s.columns.length; i++) {
      const at = (c, r, t) => ({ x: c.x, y: c.y[r] + (c.y[r + 1] - c.y[r]) * t, z: c.z });
      const [a, b] = [s.columns[i - 1], s.columns[i]];
      for (const r of [0, 1]) for (const t of [0, 0.25, 0.5, 0.75]) quads.push([at(a, r, t), at(b, r, t), at(b, r, t + 0.25), at(a, r, t + 0.25)]);
    }
  }
  const { ndc } = (await bothEyes(page, quads.flat()))[k];
  const clip = (v) => Math.min(1, Math.max(0, v));
  const areas = quads.map((_q, i) => {
    const ns = ndc.slice(4 * i, 4 * i + 4);
    if (ns.some((n) => n.z <= -1 || n.z >= 1)) return 0;
    const ps = ns.map((n) => ({ x: clip((n.x + 1) / 2), y: clip((1 - n.y) / 2) }));
    return Math.abs(ps.reduce((sum, p, j) => sum + p.x * ps[(j + 1) % 4].y - ps[(j + 1) % 4].x * p.y, 0)) / 2;
  });
  const on = quads.map((_q, i) => i).filter((i) => areas[i] > 0);
  const middle = (q) => ({ x: (q[0].x + q[2].x) / 2, y: (q[0].y + q[1].y + q[2].y + q[3].y) / 4, z: (q[0].z + q[2].z) / 2 });
  const hits = await q2(page, ({ pts, k }) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, k), { k, pts: on.map((i) => middle(quads[i])) });
  const sum = (list) => list.reduce((n, i) => n + areas[i], 0);
  return { share: sum(on.filter((_i, j) => !hits[j] || hits[j].gap < 0.05)), whole: sum(on) };
}

async function hazeChecks(page, label) {
  await freshCity(page, 'world_1');
  // The 3D teeth round the board stand in front of the towers' feet from most seats: the haze is measured without them.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('mouthArch', true));
  const hs = () => q2(page, () => window.__MOUTHLIFE_QUEST__.hazeState);
  const layer = (name, on) => q2(page, ({ name, on }) => window.__MOUTHLIFE_QUEST__.hideLayer(name, on), { name, on });
  const firstHit = (pts, eye) => q2(page, ({ pts, eye }) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, eye), { pts, eye });
  const size = page.viewportSize();
  const toPx = (n, eye) => ({ x: eye * (size.width / 2) + ((n.x + 1) / 2) * (size.width / 2), y: ((1 - n.y) / 2) * size.height, inView: Math.abs(n.x) <= 0.95 && Math.abs(n.y) <= 0.95 && n.z > -1 && n.z < 1 });
  const h0 = await hs();
  const g0 = await q2(page, () => window.__MOUTHLIFE_QUEST__.skyGlowState);
  check(
    `${label}: in the cab the haze is drawn (the foot band) and the district skies glow (one top edge per district)`,
    h0.shown && h0.strips.length === 1 && h0.strips[0].kind === 'foot' && g0.shown && g0.tops.length >= 2,
    `haze shown ${h0.shown}, strips ${h0.strips.map((s) => s.kind).join(',')}; glow shown ${g0.shown}, ${g0.tops.length} top edges`,
  );
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = true;
  });

  // ---- Per pose: the worst column of haze (degrees from the eye) and the strips' summed area on screen, both eyes ----
  const lerp = (a, b, t) => a + (b - a) * t;
  const spans = [];
  for (const pose of HAZE_POSES) {
    await pinnedAtClock(page, { ...CAB_HEAD, pitch: 0.05 }, { x: pose.x, z: pose.z, heading: headingFor(0) });
    const h = await hs();
    const verts = h.strips.flatMap((s) => s.columns.flatMap((c) => [0, 1, 2].map((r) => ({ x: c.x, y: c.y[r], z: c.z }))));
    const eyes = await bothEyes(page, verts);
    for (const [k, e] of eyes.entries()) {
      // The column span: at each x across the foot band, the union of every strip's bottom-to-top angle from this eye.
      const foot = h.strips[0].columns;
      let worst = 0;
      let worstX = 0;
      for (let x = foot[0].x; x <= foot[foot.length - 1].x; x += 0.25) {
        const iv = [];
        for (const s of h.strips) {
          const cs = s.columns;
          if (x < cs[0].x || x > cs[cs.length - 1].x) continue;
          const i = Math.max(1, cs.findIndex((c) => c.x >= x));
          const t = cs[i].x === cs[i - 1].x ? 0 : (x - cs[i - 1].x) / (cs[i].x - cs[i - 1].x);
          const el = (r) => elevationOf(sub3({ x, y: lerp(cs[i - 1].y[r], cs[i].y[r], t), z: lerp(cs[i - 1].z, cs[i].z, t) }, e.eye));
          iv.push([el(0), el(2)]);
        }
        iv.sort((a, b) => a[0] - b[0]);
        let sum = 0;
        let end = -Infinity;
        for (const [lo, hi] of iv) {
          if (hi <= end) continue;
          sum += hi - Math.max(lo, end);
          end = hi;
        }
        if (sum > worst) [worst, worstX] = [sum, x];
      }
      spans.push({ pose: pose.name, eye: k, worst, worstX, ...(await hazeShare(page, h.strips, k)) });
    }
    await shoot(page, `g2-haze-${pose.name}`);
    await unpin(page);
  }
  check(
    `${label}: facing north at the start, the closest seat and on high ground, no column of either eye crosses more than ${HAZE_COLUMN_MAX_DEG} degrees of haze, and the strips' summed area in clear view (overlap counted twice) is at most ${HAZE_AREA_MAX * 100}% of the eye`,
    spans.length === HAZE_POSES.length * 2 && spans.every((s) => s.worst <= HAZE_COLUMN_MAX_DEG && s.worst > 2 && s.share <= HAZE_AREA_MAX && s.share > 0),
    spans.map((s) => `${s.pose} eye ${s.eye}: worst ${s.worst.toFixed(2)}° at x ${s.worstX.toFixed(1)}, area ${(s.share * 100).toFixed(2)}% (${(s.whole * 100).toFixed(2)}% with what the board and the cab hide)`).join('; '),
  );

  // ---- Tower feet, from high ground (the feet clear of the kerb), both eyes: hard without the haze, soft with it ----
  const feetPose = { x: 49, z: 8.75, heading: headingFor(0) };
  await pinnedAtClock(page, { ...CAB_HEAD, pitch: 0.05 }, feetPose);
  const footStrip = (await hs()).strips[0];
  const baseY = SKYLINE_BASE_Y;
  // Aims behind the back row, so each ray meets the first block face in its way; props stand south of every face.
  const cabCityInfo = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabCityState);
  const probeZ = cabCityInfo?.attached ? cabCityInfo.rearZ - 2 : -10.5;
  const frontZ = Math.max(...footStrip.columns.map((c) => c.z));
  const xs = [];
  for (let x = footStrip.columns[0].x; x <= footStrip.columns[footStrip.columns.length - 1].x; x += 0.4) xs.push(x);
  const feetOn = await shotAfter(page, 'g2-haze-feet');
  const feetOff = await shotAfter(page, 'g2-haze-feet-hidden', () => window.__MOUTHLIFE_QUEST__.hideLayer('skyHaze', true));
  const feet = [];
  for (const k of [0, 1]) {
    const eye = (await bothEyes(page, [{ x: 0, y: 0, z: 0 }]))[k].eye;
    const aims = xs.map((x) => ({ x, y: baseY + 0.25, z: probeZ }));
    const hits = await firstHit(aims, k);
    // Where each aim first meets a skyline block: that face's foot, just under it.
    const cands = [];
    hits.forEach((hit, i) => {
      if (!hit || !hit.name.startsWith('cab-skyline-') || hit.name.includes('light') || hit.name.includes('sky:')) return;
      const a = aims[i];
      const d = sub3(a, eye);
      const len = Math.hypot(d.x, d.y, d.z);
      const at = { x: a.x - (d.x / len) * hit.gap, z: a.z - (d.z / len) * hit.gap };
      // Roadside props share the blocks' mesh but stand on the board, south of the skyline's nearest face.
      if (at.z > frontZ) return;
      cands.push({ top: { x: at.x, y: baseY + 0.25, z: at.z + 0.01 }, foot: { x: at.x, y: baseY + 0.02, z: at.z + 0.01 }, base: { x: at.x, y: baseY, z: at.z + 0.01 } });
    });
    // The foot and the rows round it must be clear: nothing in front at the foot, 12 rows up, or 3 rows under it.
    const ndcs = (await bothEyes(page, cands.flatMap((c) => [c.base, { ...c.base, y: c.base.y + 1 }])))[k].ndc;
    const rowsUp = cands.map((c, i) => {
      const perUnit = Math.abs(toPx(ndcs[2 * i], k).y - toPx(ndcs[2 * i + 1], k).y);
      return { up: (HAZE_FOOT_STEP.rows + 1) / Math.max(1e-3, perUnit), down: 3 / Math.max(1e-3, perUnit) };
    });
    const clear = await firstHit(cands.flatMap((c, i) => [c.foot, { ...c.base, y: c.base.y + rowsUp[i].up }, { ...c.base, y: c.base.y - rowsUp[i].down }]), k);
    const seen = [];
    cands.forEach((c, i) => {
      if (clear.slice(3 * i, 3 * i + 3).some((h) => h && h.gap > 0.05)) return;
      const p = toPx(ndcs[2 * i], k);
      if (!p.inView || seen.some((q) => Math.abs(q.x - p.x) < HAZE_SAMPLE_GAP_PX)) return;
      const off = verticalStep(feetOff, p.x, p.y - HAZE_FOOT_STEP.rows, p.y + 1);
      if (off <= HAZE_FOOT_STEP.off) return;
      seen.push({ eye: k, x: p.x, y: p.y, off, on: verticalStep(feetOn, p.x, p.y - HAZE_FOOT_STEP.rows, p.y + 1) });
    });
    feet.push(...seen);
  }
  await layer('skyHaze', false);
  const perEye = [0, 1].map((k) => feet.filter((f) => f.eye === k));
  check(
    `${label}: at least ${HAZE_MIN_SAMPLES} visible tower feet in each eye step over ${HAZE_FOOT_STEP.off} in their bottom ${HAZE_FOOT_STEP.rows} rows with the haze hidden, and every one under ${HAZE_FOOT_STEP.on} with it`,
    perEye.every((f) => f.length >= HAZE_MIN_SAMPLES && f.every((q) => q.on < HAZE_FOOT_STEP.on)),
    perEye.map((f, k) => `eye ${k}: ${f.map((q) => `(${q.x.toFixed(0)},${q.y.toFixed(0)}) ${q.off}->${q.on}`).join(' ')}`).join('; '),
  );
  await unpin(page);

  // ---- The district glow's top edge, at a dark and a bright district level, both eyes: no step over the dome's own ----
  const edgePose = { x: TORONTO_START.x, z: TORONTO_START.z, heading: headingFor(0) };
  const edgeRows = [];
  const levelPics = {};
  for (const [levelName, level] of Object.entries(HAZE_DIAL_LEVELS)) {
    await pinnedAtClock(page, { ...CAB_HEAD, pitch: 0.5 }, edgePose);
    await q2(page, (l) => window.__MOUTHLIFE_QUEST__.setSkyDials(l), level);
    // The stars and the sky art left out: a star just over the edge is a step of its own.
    await layer('cabSkyStars', true);
    await layer('cabSkyArt', true);
    await xrFrames(page, 4);
    const g = await q2(page, () => window.__MOUTHLIFE_QUEST__.skyGlowState);
    const on = await shotAfter(page, `g2-glow-edge-${levelName}`);
    const off = await shotAfter(page, `g2-glow-edge-${levelName}-hidden`, () => window.__MOUTHLIFE_QUEST__.hideLayer('districtGlow', true));
    await layer('districtGlow', false);
    levelPics[levelName] = on;
    const pts = g.tops.flatMap((t) => {
      const out = [];
      for (let x = t.x0; x <= t.x1; x += 0.5) out.push({ x, y: t.y, z: t.z, district: t.district });
      return out;
    });
    for (const k of [0, 1]) {
      // Clear of anything in front just under and just over the edge.
      const under = await firstHit(pts.map((p) => ({ x: p.x, y: p.y - 0.4, z: p.z })), k);
      const over = await firstHit(pts.map((p) => ({ x: p.x, y: p.y + 0.6, z: p.z })), k);
      const ndc = (await bothEyes(page, pts))[k].ndc;
      const seen = [];
      pts.forEach((p, i) => {
        if ((under[i] && under[i].gap > 0.05) || (over[i] && over[i].gap > 0.05)) return;
        const q = toPx(ndc[i], k);
        if (!q.inView || seen.some((s) => Math.abs(s.x - q.x) < HAZE_SAMPLE_GAP_PX)) return;
        const o = verticalStep(off, q.x, q.y - GLOW_EDGE_STEP.rows, q.y + GLOW_EDGE_STEP.rows);
        seen.push({ eye: k, x: q.x, y: q.y, district: p.district, off: o, on: verticalStep(on, q.x, q.y - GLOW_EDGE_STEP.rows, q.y + GLOW_EDGE_STEP.rows) });
      });
      edgeRows.push({ level: levelName, eye: k, seen, dials: g.dials.slice(0, 3) });
    }
    await layer('cabSkyStars', false);
    await layer('cabSkyArt', false);
    await unpin(page);
  }
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdVisuals(false));
  const levelDiff = diffIn(levelPics.dark, levelPics.bright, { x0: 0, y0: 0, x1: size.width, y1: size.height }, 30).count;
  check(
    `${label}: the district glow's top edge, at a dark and a bright level (the pictures differ), in both eyes: at least ${HAZE_MIN_SAMPLES} visible columns, each step with the glow at most ${GLOW_EDGE_STEP.slack} over the dome's own step there`,
    levelDiff > 1000 && edgeRows.length === 4 && edgeRows.every((r) => r.seen.length >= HAZE_MIN_SAMPLES && r.seen.every((s) => s.on <= s.off + GLOW_EDGE_STEP.slack)),
    `levels differ at ${levelDiff} px; ` + edgeRows.map((r) => `${r.level} eye ${r.eye} (dials ${r.dials.map((d) => d.toFixed(2)).join(',')}): ${r.seen.length} columns, worst ${r.seen.reduce((w, s) => Math.max(w, s.on - s.off), -Infinity).toFixed(0)} over the dome's step; ${r.seen.filter((s) => s.on > s.off + GLOW_EDGE_STEP.slack).map((s) => `over at (${s.x.toFixed(0)},${s.y.toFixed(0)}) district ${s.district}: ${s.off}->${s.on}`).join(' ') || r.seen.slice(0, 6).map((s) => `${s.off}->${s.on}`).join(' ')}`).join('; '),
  );

  // ---- The layer changes the picture; the haze is hidden at the table ----
  await pinnedAtClock(page, { ...CAB_HEAD, pitch: 0.05 }, feetPose);
  const a = await shotAfter(page, 'g2-haze-layer-on');
  const b = await shotAfter(page, 'g2-haze-layer-hidden', () => window.__MOUTHLIFE_QUEST__.hideLayer('skyHaze', true));
  await layer('skyHaze', false);
  const layerDiff = diffIn(a, b, { x0: 0, y0: 0, x1: size.width, y1: size.height }, 30).count;
  const c = await shotAfter(page, 'g2-glow-layer-on');
  const d = await shotAfter(page, 'g2-glow-layer-hidden', () => window.__MOUTHLIFE_QUEST__.hideLayer('districtGlow', true));
  await layer('districtGlow', false);
  const glowDiff = diffIn(c, d, { x0: 0, y0: 0, x1: size.width, y1: size.height }, 30).count;
  await unpin(page);
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = false;
  });
  await xrFrames(page, 3);
  check(`${label}: hiding the haze layer changes the picture`, layerDiff > 0, `${layerDiff} px`);
  check(`${label}: hiding the district glow layer changes the picture`, glowDiff > 0, `${glowDiff} px`);
}

// ---- G2 fix: no dark band between the skyline and the sky (Neon item 1) ----

/**
 * The luminance trough gate: in each clear column of the view, from just over the skyline's roofs up to
 * TROUGH_TOP_DEG above the horizon, the profile is binned by TROUGH_BIN_DEG of elevation; its darkest
 * bin may sit at most TROUGH_MAX (luminance, 0..255) below the lesser of the brightest bin under it
 * and the brightest bin over it (a band darker than both its neighbours is a trough).
 */
const TROUGH_MAX = 6;
/**
 * The brief's 30°, raised to 45°: from Tokyo's landmark seat (the closest pose) the district skies' top
 * edge stands about 41° up, so a 30° profile would stop inside the band it looks for. The dome alone
 * darkens steadily up to there (skyLook.ts), and the ribbon (a band by design, from about 41° up) is left
 * out of these pictures.
 */
const TROUGH_TOP_DEG = 45;
const TROUGH_BIN_DEG = 1;
const TROUGH_STEP_DEG = 0.5;
/** Clear columns needed per pose and level, and the bins each must have. */
const TROUGH_MIN_COLUMNS = 6;
const TROUGH_MIN_BINS = 12;

/**
 * One pose's columns (left eye, mono): for azimuths across the view, rays at TROUGH_STEP_DEG steps of
 * elevation; a sample is sky when nothing depth-writing stands in front of a point far out along it, or
 * only a district sky (the layer under test); the cab's own parts (and half a degree round them) are left
 * out (and a degree round them); anything else (a block, the gum walls) is ground, and the profile starts
 * 0.75° over the highest.
 */
async function troughColumns(page, img) {
  const { eye } = (await bothEyes(page, []))[0];
  const dirAt = (az, el) => ({ x: eye.x + 200 * Math.sin(az * DEG) * Math.cos(el * DEG), y: eye.y + 200 * Math.sin(el * DEG), z: eye.z - 200 * Math.cos(az * DEG) * Math.cos(el * DEG) });
  // Azimuths whose top point is well inside the eye (each sample is then kept only if it is inside too).
  const azs = [];
  for (let az = -180; az < 180; az += 1) azs.push(az);
  const ends = (await bothEyes(page, azs.map((az) => dirAt(az, TROUGH_TOP_DEG))))[0].ndc;
  const inside = (n) => Math.abs(n.x) <= 0.9 && Math.abs(n.y) <= 0.95 && n.z > -1 && n.z < 1;
  const cols = azs.filter((_a, i) => inside(ends[i]));
  const els = [];
  for (let el = -4; el <= TROUGH_TOP_DEG + 1e-9; el += TROUGH_STEP_DEG) els.push(el);
  const pts = cols.flatMap((az) => els.map((el) => dirAt(az, el)));
  const hits = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), pts);
  const ndc = (await bothEyes(page, pts))[0].ndc;
  const out = [];
  cols.forEach((az, ci) => {
    const samples = els.map((el, k) => {
      const j = ci * els.length + k;
      const h = hits[j];
      const kind = !h ? 'sky' : h.cab ? 'cab' : h.name.startsWith('cab-skyline-sky:') ? 'sky' : 'ground';
      return { el, kind, px: toPx(ndc[j]), seen: inside(ndc[j]) };
    });
    const ground = samples.filter((q) => q.kind === 'ground').reduce((m, q) => Math.max(m, q.el), -Infinity);
    const cabEls = samples.filter((q) => q.kind === 'cab').map((q) => q.el);
    const start = (Number.isFinite(ground) ? ground : -4) + 0.75;
    const bins = new Map();
    for (const q of samples) {
      if (!q.seen || q.kind !== 'sky' || q.el < start || cabEls.some((c) => Math.abs(c - q.el) <= 1)) continue;
      // The median of the 3 x 3 pixels round the sample (an edge the ray just missed does not pull it).
      const ls = [];
      eachPx(img, box({ x: Math.round(q.px.x), y: Math.round(q.px.y) }, 1), (_x, _y, i) => ls.push(lumAt(img, i)));
      const b = Math.floor((q.el - start) / TROUGH_BIN_DEG);
      const e = bins.get(b) ?? { el: start + (b + 0.5) * TROUGH_BIN_DEG, sum: 0, n: 0 };
      e.sum += median(ls);
      e.n++;
      bins.set(b, e);
    }
    const prof = [...bins.entries()].sort((a, b) => a[0] - b[0]).map(([, e]) => ({ el: e.el, lum: e.sum / e.n }));
    if (prof.length < TROUGH_MIN_BINS || prof[prof.length - 1].el < TROUGH_TOP_DEG - 3) return;
    let m = 0;
    for (let i = 1; i < prof.length; i++) if (prof[i].lum < prof[m].lum) m = i;
    const below = Math.max(-Infinity, ...prof.slice(0, m).map((p) => p.lum));
    const above = Math.max(-Infinity, ...prof.slice(m + 1).map((p) => p.lum));
    const depth = Number.isFinite(below) && Number.isFinite(above) ? Math.min(below, above) - prof[m].lum : 0;
    out.push({ az, start, depth, minEl: prof[m].el, min: prof[m].lum, below, above, bins: prof.length });
  });
  return out;
}

/** The poses: Toronto looking up and facing north (the G2 pictures' poses), Tokyo facing its landmark, and the city with no drawing. */
async function troughPoses(page) {
  const north = -Math.PI / 2;
  const tokyo = async () => {
    const blocks = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkylineBlocks());
    const tallest = blocks.slice().sort((a, b) => b.top.y - a.top.y)[0];
    const from = { x: tallest.top.x, z: 6.5 };
    return { head: { ...CAB_HEAD, pitch: 0.25 }, pose: { ...from, heading: heading(from, { x: tallest.top.x, z: tallest.top.z }) } };
  };
  const noArt = async () => {
    const s = await sim(page);
    return { head: { ...CAB_HEAD, pitch: 0.1 }, pose: { x: s.probe.x, z: s.probe.z, heading: north } };
  };
  return [
    { city: 'world_1', name: 'Toronto sky up', at: async () => ({ head: { ...CAB_HEAD, pitch: 0.8 }, pose: { ...TORONTO_START, heading: north } }) },
    { city: 'world_1', name: 'Toronto north', at: async () => ({ head: { ...CAB_HEAD, pitch: 0.15 }, pose: { x: 24, z: 7, heading: north } }) },
    { city: 'world_3', name: 'Tokyo landmark', at: tokyo },
    { city: 'future_city', name: 'no-art city', at: noArt },
  ];
}

async function troughChecks(page, label) {
  const layer = (name, on) => q2(page, ({ name, on }) => window.__MOUTHLIFE_QUEST__.hideLayer(name, on), { name, on });
  // Left out of the pictures: the stars, the moon and feature stars, the beams, the beacons and the cab's
  // halos (bright points of their own), and the ribbon (a band by design).
  const out = ['cabSkyStars', 'cabSkyArt', 'skyBeams', 'skyBeacons', 'cabHalos', 'skyRibbon'];
  const rows = [];
  for (const p of await troughPoses(page)) {
    await freshCity(page, p.city);
    const { head, pose } = await p.at();
    for (const [levelName, level] of Object.entries(HAZE_DIAL_LEVELS)) {
      await pinnedAtClock(page, head, pose);
      await q2(page, (l) => window.__MOUTHLIFE_QUEST__.setSkyDials(l), level);
      for (const n of out) await layer(n, true);
      await xrFrames(page, 4);
      const img = await shotAfter(page, `g2-trough-${p.name.replace(/ /g, '-')}-${levelName}`);
      const cols = await troughColumns(page, img);
      for (const n of out) await layer(n, false);
      await unpin(page);
      const worst = cols.reduce((w, c) => (c.depth > (w?.depth ?? -Infinity) ? c : w), null);
      const tied = worst ? cols.filter((c) => c.depth === worst.depth).length : 0;
      rows.push({ name: p.name, level: levelName, cols: cols.length, worst, tied, over3: cols.filter((c) => c.depth > 3).length, median: median(cols.map((c) => c.depth)) });
    }
  }
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdVisuals(false));
  // The deepest trough and its column; when several columns share it (every column 0.0 when the profile only
  // darkens upward, its darkest bin at the top), how many, so a tie isn't read as the dark and bright levels matching.
  const fmt = (r) => {
    if (!r.worst) return `${r.name} ${r.level}: no clear column`;
    const w = r.worst;
    const lum = (v) => (Number.isFinite(v) ? v.toFixed(1) : 'none');
    const where = `darkest ${w.min.toFixed(1)} at ${w.minEl.toFixed(1)}°, brightest under it ${lum(w.below)}, over it ${lum(w.above)}`;
    return `${r.name} ${r.level}: ${r.cols} columns, max depth ${w.depth.toFixed(1)} at bearing ${w.az}°${r.tied > 1 ? ` (shared by ${r.tied} columns; the first)` : ''} (${where}, from ${w.start.toFixed(1)}°), ${r.over3} columns over 3, median ${r.median.toFixed(1)}`;
  };
  check(
    `${label}: from the roofs to ${TROUGH_TOP_DEG}° up (ribbon left out), no band of the sky sits more than ${TROUGH_MAX} below both its neighbours (Toronto up and north, Tokyo, the no-art city; dark and bright district levels; at least ${TROUGH_MIN_COLUMNS} clear columns each)`,
    rows.length === 8 && rows.every((r) => r.cols >= TROUGH_MIN_COLUMNS && r.worst.depth <= TROUGH_MAX),
    rows.map(fmt).join('; '),
  );
}

// ---- G2.3: skyline life, beacons and searchlights ----

/** A visible beacon's box: the largest change between its on and off moments (the art plan's 120). */
const BEACON_BLINK_MIN = 120;
/** A beacon's own pixels: the largest change in its box with the beacons left out. */
const BEACON_LAYER_MIN = 60;
/** The beacons' blink period (BEACON.period, seconds), for choosing on and off moments. */
const BEACON_PERIOD = 2.4;
/**
 * A lit beacon's hot core: the pixel at its middle at least this bright (r, g, b); and, so that a white roof
 * or lit window behind it can't pass for the core, the same pixel with the beacons left out falls short of
 * it in at least one channel.
 */
const BEACON_CORE_MIN = [240, 200, 180];
/** A beam's occluded samples: the most any changes with the beams left out. */
const BEAM_HIDDEN_MAX = 3;
/**
 * A beam's cross-section (G2 fix, replacing a max-in-box reading that passed a 1 px wire): across the beam's
 * line on screen at each open-sky sample, the run of pixels round its brightest that change by at least
 * BEAM_EDGE_MIN with the beams left out; the median run must be BEAM_WIDTH_PX wide, and fall off from the
 * brightest on both sides (no step back up of more than BEAM_BELL_SLACK).
 */
const BEAM_WIDTH_PX = { min: 8, max: 24 };
const BEAM_EDGE_MIN = 8;
const BEAM_BELL_SLACK = 8;
const BEAM_WALK_PX = 20;
/** Samples a beam must show of each kind, at least this many pixels from the other beam. */
const BEAM_MIN_SAMPLES = 4;
const BEAM_MIN_OCCLUDED = 2;
const BEAM_APART_PX = 24;
/** Between the two phases: each beam turns at least this much (degrees) and its first footprint changes by this much (mean). */
const BEAM_TURN_MIN_DEG = 8;
const BEAM_MOVE_MIN = 20;
/** The moments for a beam's pictures are chosen from this many seconds after G2_CLOCK, at least BEAM_GAP_SEC apart. */
const BEAM_SEARCH_SEC = 30;
const BEAM_GAP_SEC = 4;
/** Where skyline life is pictured: Toronto's start facing north, looking up over the skyline. */
const LIFE_HEAD = { ...CAB_HEAD, pitch: 0.45 };
const LIFE_POSE = { x: TORONTO_START.x, z: TORONTO_START.z, heading: headingFor(0) };

/** The next moment at or after `from` when a beacon of this phase is at its brightest. */
const beaconOnAt = (phase, from) => (Math.ceil(from / BEACON_PERIOD + phase) - phase) * BEACON_PERIOD;

/** A world point's pixel and pixel radius (for a world radius) in the left eye. */
async function pxDisc(page, centre, radius) {
  const [c, u] = await eyePx(page, [centre, { x: centre.x, y: centre.y + radius, z: centre.z }]);
  return { x: c.x, y: c.y, r: Math.max(2, Math.abs(c.y - u.y)), inView: c.inView };
}

/** The brightest pixel in the 3 x 3 round a point, by its least share of BEACON_CORE_MIN: its colour and that share. */
function hotCore(img, p) {
  let best = { rgb: [0, 0, 0], share: -1 };
  eachPx(img, box({ x: Math.round(p.x), y: Math.round(p.y) }, 1), (_x, _y, i) => {
    const rgb = [img.d[i], img.d[i + 1], img.d[i + 2]];
    const share = Math.min(...rgb.map((v, k) => v / BEACON_CORE_MIN[k]));
    if (share > best.share) best = { rgb, share };
  });
  return best;
}

/**
 * A beam's cross-section at pixel `p`, the beam running toward pixel `q`: walking across the line (BEAM_WALK_PX
 * each way), the run of pixels round the brightest within 3 px of `p` whose change from `off` is at least
 * BEAM_EDGE_MIN; its width (px), its peak, and whether it falls off from the peak on both sides.
 */
function beamCrossSection(on, off, p, q) {
  const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
  const n = { x: -(q.y - p.y) / l, y: (q.x - p.x) / l };
  const prof = [];
  for (let k = -BEAM_WALK_PX; k <= BEAM_WALK_PX; k++) {
    const x = Math.round(p.x + n.x * k);
    const y = Math.round(p.y + n.y * k);
    prof.push(x < 0 || y < 0 || x >= on.w || y >= on.h ? 0 : pxChange(on, off, (y * on.w + x) * 4));
  }
  let peak = BEAM_WALK_PX;
  for (let k = BEAM_WALK_PX - 3; k <= BEAM_WALK_PX + 3; k++) if (prof[k] > prof[peak]) peak = k;
  if (prof[peak] < BEAM_EDGE_MIN) return { width: 0, peak: prof[peak], bell: false };
  let lo = peak;
  let hi = peak;
  while (lo > 0 && prof[lo - 1] >= BEAM_EDGE_MIN) lo--;
  while (hi < prof.length - 1 && prof[hi + 1] >= BEAM_EDGE_MIN) hi++;
  let bell = lo > 0 && hi < prof.length - 1;
  for (let k = peak; k > lo; k--) if (prof[k - 1] > prof[k] + BEAM_BELL_SLACK) bell = false;
  for (let k = peak; k < hi; k++) if (prof[k + 1] > prof[k] + BEAM_BELL_SLACK) bell = false;
  return { width: hi - lo + 1, peak: prof[peak], bell };
}

/** The largest change in a disc's box. */
function maxChangeIn(A, B, d) {
  let m = 0;
  eachPx(A, box({ x: Math.round(d.x), y: Math.round(d.y) }, Math.ceil(d.r)), (_x, _y, i) => {
    m = Math.max(m, pxChange(A, B, i));
  });
  return m;
}

async function skyLifeChecks(page, label) {
  await freshCity(page, 'world_1');
  // The beams and beacons are measured against the towers, so without the 3D teeth that stand before them.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('mouthArch', true));
  const life = () => q2(page, () => window.__MOUTHLIFE_QUEST__.skyLifeState);
  const layer = (name, on) => q2(page, ({ name, on }) => window.__MOUTHLIFE_QUEST__.hideLayer(name, on), { name, on });
  const firstHit = (pts) => q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), pts);
  const pinAt = async (sec) => {
    await q2(page, (sec) => {
      const q = window.__MOUTHLIFE_QUEST__;
      q.holdSim(true);
      q.holdVisuals(true);
      q.pinVisualClock(sec);
    }, sec);
    await xrFrames(page, 4);
  };

  // ---- Beacons: each visible one blinks in its own box (the beams left out) ----
  await pinnedAtClock(page, LIFE_HEAD, LIFE_POSE);
  const s0 = await life();
  await layer('skyBeams', true);
  check(`${label}: in the cab the beams are shown and Toronto's beacons stand on their roofs (drawn where their anchors are)`, s0.beamsShown && s0.beacons.length >= 3 && s0.beacons.every((b) => Math.hypot(b.centre.x - b.anchor.x, b.centre.y - b.anchor.y, b.centre.z - b.anchor.z) < 1e-3), `${s0.beacons.length} beacons; beams shown ${s0.beamsShown}`);
  const hits = await firstHit(s0.beacons.map((b) => b.centre));
  const discs = [];
  for (const [k, b] of s0.beacons.entries()) {
    const d = await pxDisc(page, b.centre, b.radius);
    if (d.inView && !(hits[k] && hits[k].gap > 0.05)) discs.push({ k, d, phase: b.phase });
  }
  const blinks = [];
  for (const { k, d, phase } of discs) {
    const on = beaconOnAt(phase, G2_CLOCK);
    await pinAt(on);
    const onPic = await shotAfter(page, `g2-life-beacon-${k}-on`);
    const sOn = (await life()).beacons[k].strength;
    const noBeacons = await shotAfter(page, `g2-life-beacon-${k}-left-out`, () => window.__MOUTHLIFE_QUEST__.hideLayer('skyBeacons', true));
    await layer('skyBeacons', false);
    await pinAt(on + BEACON_PERIOD / 2);
    const offPic = await shotAfter(page, `g2-life-beacon-${k}-off`);
    const sOff = (await life()).beacons[k].strength;
    blinks.push({ k, px: d, blink: maxChangeIn(onPic, offPic, d), own: maxChangeIn(onPic, noBeacons, d), sOn, sOff, core: hotCore(onPic, d), coreLeftOut: hotCore(noBeacons, d) });
  }
  check(
    `${label}: every beacon in view blinks in its own box (on vs off at least ${BEACON_BLINK_MIN}), and the light there is the beacon's (with it left out at least ${BEACON_LAYER_MIN})`,
    blinks.length >= 2 && blinks.every((b) => b.blink >= BEACON_BLINK_MIN && b.own >= BEACON_LAYER_MIN),
    blinks.map((b) => `beacon ${b.k} at (${b.px.x.toFixed(0)},${b.px.y.toFixed(0)}) r ${b.px.r.toFixed(1)} px: blink ${b.blink} (strength ${b.sOn.toFixed(2)} -> ${b.sOff.toFixed(2)}), own ${b.own}`).join('; ') || 'none in view',
  );
  check(
    `${label}: every lit beacon in view has a hot core: a pixel at its middle of at least (${BEACON_CORE_MIN.join(', ')}), which the same pixels with the beacons left out fall short of`,
    blinks.length >= 2 && blinks.every((b) => b.core.share >= 1 && b.coreLeftOut.share < 1),
    blinks.map((b) => `beacon ${b.k}: lit (${b.core.rgb.join(',')}), left out (${b.coreLeftOut.rgb.join(',')})`).join('; ') || 'none in view',
  );

  // ---- A roof beacon stays on its roof through a snap turn and a drive ----
  const first = discs[0]?.k ?? 0;
  const attached = async (name) => {
    const s = await life();
    const b = s.beacons[first];
    const on = beaconOnAt(b.phase, G2_CLOCK);
    await pinAt(on);
    const d = await pxDisc(page, b.centre, b.radius);
    const withB = await shotAfter(page, `g2-life-attached-${name}`);
    const without = await shotAfter(page, `g2-life-attached-${name}-left-out`, () => window.__MOUTHLIFE_QUEST__.hideLayer('skyBeacons', true));
    await layer('skyBeacons', false);
    return { off: Math.hypot(b.centre.x - b.anchor.x, b.centre.y - b.anchor.y, b.centre.z - b.anchor.z), anchor: b.anchor, own: d.inView ? maxChangeIn(withB, without, d) : 0, d, rigYaw: (await cabState(page)).rigYaw, seat: (await cabState(page)).cab.seatEye };
  };
  const a0 = await attached('before');
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdVisuals(false);
    window.__MOUTHLIFE_QUEST__.pinVisualClock(null);
  });
  await snapFlick(page, -1);
  await setHead(page, { ...LIFE_HEAD, yaw: -Math.PI / 6 });
  const a1 = await attached('after-snap');
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdVisuals(false);
    window.__MOUTHLIFE_QUEST__.pinVisualClock(null);
    window.__MOUTHLIFE_QUEST__.holdSim(false);
  });
  await padStick(page, 'left', 0, -1);
  await page.waitForTimeout(500);
  await padStick(page, 'left', 0, 0);
  await xrFrames(page, 12);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
  const a2 = await attached('after-drive');
  const moved = Math.hypot(a2.seat.x - a1.seat.x, a2.seat.z - a1.seat.z);
  const anchorMoved = Math.max(...[a1, a2].map((a) => Math.hypot(a.anchor.x - a0.anchor.x, a.anchor.y - a0.anchor.y, a.anchor.z - a0.anchor.z)));
  check(
    `${label}: beacon ${first} stays on its roof (drawn within 0.001 units of its anchor, its own light in its box) through a snap turn and a drive`,
    [a0, a1, a2].every((a) => a.off < 1e-3 && a.own >= BEACON_LAYER_MIN) && anchorMoved < 1e-6 && Math.abs(a1.rigYaw - a0.rigYaw) > 0.4 && moved > 0.5,
    [['before', a0], ['after the snap', a1], ['after the drive', a2]].map(([n, a]) => `${n}: ${a.off.toExponential(1)} off, own ${a.own} at (${a.d.x.toFixed(0)},${a.d.y.toFixed(0)}), rig yaw ${a.rigYaw.toFixed(3)}`).join('; ') + `; drove ${moved.toFixed(2)} units`,
  );
  await unpin(page);
  await layer('skyBeams', false);

  // ---- Each beam: a footprint in the sky, hidden behind the towers, and moving between two phases ----
  // Each is pictured from the start's row straight in front of its foot, facing north, so it is in view whichever way it leans
  // (from the start itself the farther beam lines up with the skyline's rows and hides behind them).
  const beamPics = async (sec, name) => {
    await pinAt(sec);
    const s = await life();
    const on = await shotAfter(page, `g2-life-beams-${name}`);
    const off = await shotAfter(page, `g2-life-beams-${name}-left-out`, () => window.__MOUTHLIFE_QUEST__.hideLayer('skyBeams', true));
    await layer('skyBeams', false);
    return { s, on, off };
  };
  const lerp3 = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t });
  const sampleBeams = async (s) => {
    const all = s.beams.map((b) => Array.from({ length: 44 }, (_v, i) => lerp3(b.foot, b.tip, 0.04 + i * 0.02)));
    const px = await eyePx(page, all.flat());
    const hit = await firstHit(all.flat());
    return all.map((pts, bi) =>
      pts.map((p, i) => {
        const j = bi * pts.length + i;
        return { p, px: px[j], occluded: !!hit[j] && hit[j].gap > 0.05 && hit[j].name.startsWith('cab-skyline'), blocked: !!hit[j] && hit[j].gap > 0.05 };
      }),
    );
  };
  // Behind a block: a sample whose neighbours along the beam are behind it too (so its 5 x 5 box is clear of the block's edge).
  const inside = (samples) => samples.filter((q, i) => q.px.inView && q.occluded && samples[i - 1]?.occluded && samples[i + 1]?.occluded);
  const tilt = (b) => (Math.atan2(b.tip.x - b.foot.x, b.tip.y - b.foot.y) * 180) / Math.PI;
  const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const beamRows = [];
  for (const [bi, beam] of s0.beams.entries()) {
    await pinnedAtClock(page, LIFE_HEAD, { ...LIFE_POSE, x: beam.foot.x });
    await layer('skyBeacons', true);
    const other = (q, samples) => samples[1 - bi].filter((o) => o.px.inView).every((o) => Math.hypot(o.px.x - q.px.x, o.px.y - q.px.y) >= BEAM_APART_PX);
    // Two moments for the pictures, from where the beam stands at each second (no pictures yet): the first with
    // enough of it in the open sky and behind a block, the second at least BEAM_GAP_SEC later with it turned and still in the open.
    const plan = [];
    for (let k = 0; k <= BEAM_SEARCH_SEC; k++) {
      await pinAt(G2_CLOCK + k);
      const st = await life();
      const sm = await sampleBeams(st);
      plan.push({ t: G2_CLOCK + k, tilt: tilt(st.beams[bi]), open: sm[bi].filter((q) => q.px.inView && !q.blocked && other(q, sm)).length, behind: inside(sm[bi]).filter((q) => other(q, sm)).length });
    }
    const pa = plan.find((c) => c.open >= 2 * BEAM_MIN_SAMPLES && c.behind >= BEAM_MIN_OCCLUDED) ?? plan[0];
    const pb = plan.find((c) => c.t >= pa.t + BEAM_GAP_SEC && c.open >= 2 * BEAM_MIN_SAMPLES && Math.abs(c.tilt - pa.tilt) >= 1.5 * BEAM_TURN_MIN_DEG) ?? plan[plan.length - 1];
    const tA = pa.t;
    const tB = pb.t;
    const A = await beamPics(tA, `${bi + 1}-a`);
    const B = await beamPics(tB, `${bi + 1}-b`);
    await layer('skyBeacons', false);
    await unpin(page);
    const samplesA = await sampleBeams(A.s);
    const samplesB = await sampleBeams(B.s);
    const seen = samplesA[bi].filter((q) => q.px.inView && !q.blocked && other(q, samplesA));
    const hidden = inside(samplesA[bi]).filter((q) => other(q, samplesA));
    const seenB = samplesB[bi].filter((q) => q.px.inView && !q.blocked && other(q, samplesB));
    // Each open-sky sample's cross-section, across the beam's line toward the next sample along it.
    const sections = (samples, pic) => samples[bi].flatMap((q, i) => (seen.includes(q) || seenB.includes(q)) && samples[bi][i + 1] ? [beamCrossSection(pic.on, pic.off, q.px, samples[bi][i + 1].px)] : []);
    const cutsA = sections(samplesA, A);
    const cutsB = sections(samplesB, B);
    beamRows.push({
      bi,
      tA,
      tB,
      seen: seen.length,
      cutsA,
      widthA: median(cutsA.map((c) => c.width)),
      bellA: cutsA.filter((c) => c.bell).length,
      hidden: hidden.length,
      hiddenMax: Math.max(0, ...hidden.map((q) => maxChangeAt(A.on, A.off, q.px))),
      seenB: seenB.length,
      widthB: median(cutsB.map((c) => c.width)),
      turn: Math.abs(tilt(B.s.beams[bi]) - tilt(A.s.beams[bi])),
      moved: mean(seen.map((q) => maxChangeAt(A.on, B.on, q.px))),
    });
  }
  for (const r of beamRows) {
    const wide = (w) => w >= BEAM_WIDTH_PX.min && w <= BEAM_WIDTH_PX.max;
    check(
      `${label}: beam ${r.bi + 1} shows in the sky as a soft band, not a wire (at least ${BEAM_MIN_SAMPLES} samples; across the beam the median run changing at least ${BEAM_EDGE_MIN} is ${BEAM_WIDTH_PX.min}-${BEAM_WIDTH_PX.max} px, most falling off from the middle on both sides) and not through the towers (at least ${BEAM_MIN_OCCLUDED} samples well behind a block, none changing more than ${BEAM_HIDDEN_MAX})`,
      r.seen >= BEAM_MIN_SAMPLES && r.cutsA.length >= BEAM_MIN_SAMPLES && wide(r.widthA) && r.bellA * 2 > r.cutsA.length && r.hidden >= BEAM_MIN_OCCLUDED && r.hiddenMax <= BEAM_HIDDEN_MAX,
      `at ${r.tA} s: ${r.seen} samples seen, cross-sections ${r.cutsA.map((c) => `${c.width}${c.bell ? '' : '!'}/${c.peak}`).join(' ')} (width/peak, ! not a bell), median ${r.widthA} px; ${r.hidden} behind a block, worst ${r.hiddenMax}`,
    );
    check(
      `${label}: beam ${r.bi + 1} moves between two moments (at least ${BEAM_GAP_SEC} s apart): it turns at least ${BEAM_TURN_MIN_DEG}°, its first footprint changes (mean at least ${BEAM_MOVE_MIN}) and it shows at the second phase too (its median cross-section ${BEAM_WIDTH_PX.min}-${BEAM_WIDTH_PX.max} px)`,
      r.turn >= BEAM_TURN_MIN_DEG && r.moved >= BEAM_MOVE_MIN && r.seenB >= BEAM_MIN_SAMPLES && wide(r.widthB),
      `${r.tA} s to ${r.tB} s: turned ${r.turn.toFixed(1)}°, footprint change ${r.moved.toFixed(1)}, ${r.seenB} samples seen at the second phase (median cross-section ${r.widthB} px)`,
    );
  }

  // ---- Reduce Motion's opposite: with motion on, each moving part changes between two moments ----
  await lifeMotionCheck(page, label, false);
}

/**
 * The moving parts of the cab's sky, pictured at two moments (the render clock pinned): the ribbon, the
 * stars' twinkle, the beacons and the beams, each by its own footprint (the pixels that change when it
 * is left out). Under Reduce Motion each must be visible and identical at both; with motion, each must change.
 */
async function lifeMotionCheck(page, label, still) {
  const layer = (name, on) => q2(page, ({ name, on }) => window.__MOUTHLIFE_QUEST__.hideLayer(name, on), { name, on });
  const s = await q2(page, () => window.__MOUTHLIFE_QUEST__.skyLifeState);
  const t1 = beaconOnAt(s.beacons[0]?.phase ?? 0, G2_CLOCK);
  // Ten and a half blinks later: the beacons off again, the ribbon, twinkle and beams well moved on.
  const t2 = t1 + 10.5 * BEACON_PERIOD;
  const parts = [
    ['ribbon', 'skyRibbon', 6],
    ['twinkle', 'cabSkyStars', 20],
    // Only beacon 0 is sure to be on at the first moment and off at the second: its disc is a few pixels across.
    ['beacons', 'skyBeacons', 12],
    ['beams', 'skyBeams', 30],
  ];
  const rows = [];
  const painted = () => q2(page, () => window.__MOUTHLIFE_QUEST__.paintedSkyState);
  const plain = (on) => q2(page, (on) => window.__MOUTHLIFE_QUEST__.setPlainSky(on), on);
  for (const [name, lay] of parts) {
    // A city's painted sky stands in the ribbon's place, so the ribbon is measured on the plain sky it
    // belongs to (what shows while the picture loads, or if it never does).
    const covered = name === 'ribbon' && (await painted()).mix > 0;
    if (covered) await plain(true);
    const pics = [];
    for (const [i, t] of [t1, t2].entries()) {
      await pinnedAtClock(page, { ...CAB_HEAD, pitch: 0.55 }, LIFE_POSE, t);
      const on = await shotAfter(page, `g2-life-${still ? 'still' : 'motion'}-${name}-${i + 1}`);
      const off = await shotAfter(page, `g2-life-${still ? 'still' : 'motion'}-${name}-${i + 1}-left-out`, (n) => window.__MOUTHLIFE_QUEST__.hideLayer(n, true), lay);
      // The beacons' footprint is small (12 px): a second picture with them still left out stands for a
      // broken variant that draws no beacons, whose footprint must come to 0 (G2 fix, should-fix 2).
      const again = name === 'beacons' ? await shotAfter(page, `g2-life-${still ? 'still' : 'motion'}-${name}-${i + 1}-left-out-again`) : null;
      await layer(lay, false);
      await unpin(page);
      pics.push({ on, off, again });
    }
    if (covered) {
      await plain(false);
      // The other parts are measured with the painted sky back over the dome, as the player has it.
      await waitFor(page, () => { const p = window.__MOUTHLIFE_QUEST__.paintedSkyState; return p.settled && p.mix === 1; }, null, `${label}: the painted sky is back`);
    }
    // The footprint: pixels the part changes by at least `min` at either moment.
    const min = 8;
    const foot = [];
    eachPx(pics[0].on, wholeOf(pics[0].on), (_x, _y, i) => {
      if (pxChange(pics[0].on, pics[0].off, i) >= min || pxChange(pics[1].on, pics[1].off, i) >= min) foot.push(i);
    });
    let maxD = 0;
    let changed = 0;
    for (const i of foot) {
      const d = pxChange(pics[0].on, pics[1].on, i);
      maxD = Math.max(maxD, d);
      if (d >= min) changed++;
    }
    const own = [0, 1].map((k) => {
      let n = 0;
      for (const i of foot) if (pxChange(pics[k].on, pics[k].off, i) >= min) n++;
      return n;
    });
    // The broken variant (beacons only): the same footprint, measured with the part left out of the "on" pictures too.
    let broken = null;
    if (pics[0].again) {
      broken = 0;
      eachPx(pics[0].on, wholeOf(pics[0].on), (_x, _y, i) => {
        if (pxChange(pics[0].again, pics[0].off, i) >= min || pxChange(pics[1].again, pics[1].off, i) >= min) broken++;
      });
    }
    rows.push({ name, need: parts.find((p) => p[0] === name)[2], foot: foot.length, own, maxD, changed, broken });
  }
  const brokenOk = rows.every((r) => r.broken === null || r.broken === 0);
  const brokenNote = rows.filter((r) => r.broken !== null).map((r) => `; ${r.name} left out of both: footprint ${r.broken} px (a variant drawing none fails the ${r.need} px need)`).join('');
  if (still) {
    check(
      `${label}: under Reduce Motion the ribbon, the twinkle, the beacons and the beams each show (a footprint at both moments) and stay identical between two moments ${(t2 - t1).toFixed(1)} s apart`,
      rows.every((r) => r.own.every((n) => n >= r.need) && r.maxD === 0) && brokenOk,
      rows.map((r) => `${r.name}: footprint ${r.own.join('/')} px, largest change between the moments ${r.maxD}`).join('; ') + brokenNote,
    );
  } else {
    check(
      `${label}: with motion on, the ribbon, the twinkle, the beacons and the beams each change between two moments ${(t2 - t1).toFixed(1)} s apart (in their own footprints)`,
      rows.every((r) => r.own.some((n) => n >= r.need) && r.changed >= r.need) && brokenOk,
      rows.map((r) => `${r.name}: footprint ${r.own.join('/')} px, ${r.changed} px change between the moments (largest ${r.maxD})`).join('; ') + brokenNote,
    );
  }
}

/** G2.3: Reduce Motion on its own page: into VR at the table, Y into the cab, then the sky's moving parts held still. */
async function stillSkyRound(browser, url, { injectIwer = false } = {}) {
  const vrUrl = injectIwer ? url : `${url}?iwer=1`;
  const { ctx, page, errors, offDevice } = await openPage(browser, vrUrl, { still: true, injectIwer });
  if ((await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, 'still sky: page ready')) && (await enterCabVr(page, 'still sky'))) {
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.holdSim(true);
      window.__MOUTHLIFE_QUEST__.restartRun();
    });
    await xrFrames(page, 8);
    const atTable = (await cabState(page)).view === 'table';
    await press(page, 'left', 'y-button');
    const inCab = await until(async () => (await cabState(page)).view === 'cab', 3000);
    const s = await q2(page, () => window.__MOUTHLIFE_QUEST__.skyLifeState);
    check('still sky: a Reduce Motion page enters VR at the table and Y takes it into the cab, Reduce Motion on', atTable && inCab && s.reducedMotion, JSON.stringify({ atTable, inCab, reducedMotion: s.reducedMotion }));
    if (inCab) await lifeMotionCheck(page, 'still sky', true);
  }
  checkClean('still sky', errors, offDevice);
  await ctx.close();
}

/** The headset's pixels per degree at the eye's middle, for the fill ledger's estimate (Quest 3S: about 1830 x 1920 per eye over about 96° x 90°). */
const HEADSET_PX_PER_DEG = 20;
/** The cab's round stars (CAB_STAR_COUNT). */
const CAB_STAR_COUNT_SMOKE = 1200;
/**
 * G2 fix round 2: the district glow's share of the left eye at the two ledger views, at most (the largest
 * blended layer by far). Set from the trimmed glow's measurement (up 35.92%, north 41.37%; untrimmed they
 * were 36.56% and 42.25%) with 15% headroom.
 */
const GLOW_FILL_MAX = { up: 0.413, north: 0.476 };

/**
 * G2 fill ledger (--only fill): the blended rectangles the cab's sky draws in the left eye at the worst
 * upward and north-facing views, as a share of the eye: the round stars' point sprites (each a whole
 * square of fragments, soft corners included), the art's quads, the halo quads (the six lamps and the
 * beacons), the beams' triangles and the haze's strips. Shares are the emulator's; the stars, whose
 * sprites are held to 2..9 px, are also given at the headset's pixels per degree.
 */
async function fillLedger(page, label) {
  await freshCity(page, 'world_1');
  const north = -Math.PI / 2;
  const views = [
    { name: 'up', head: { ...CAB_HEAD, pitch: 0.8 }, pose: { ...TORONTO_START, heading: north } },
    { name: 'north', head: { ...CAB_HEAD, pitch: 0.15 }, pose: { x: 24, z: 7, heading: north } },
  ];
  const rows = [];
  for (const v of views) {
    await pinnedAtClock(page, v.head, v.pose);
    const sky = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkyState);
    const starList = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkyStarList());
    const lamps = await q2(page, () => window.__MOUTHLIFE_QUEST__.lampState);
    const life = await q2(page, () => window.__MOUTHLIFE_QUEST__.skyLifeState);
    const haze = await q2(page, () => window.__MOUTHLIFE_QUEST__.hazeState);
    const glowState = await q2(page, () => window.__MOUTHLIFE_QUEST__.skyGlowState);
    const eye0 = sky.eyes[0];
    const W = eye0.viewport.w;
    const H = eye0.viewport.h;
    const ppd = (H / 2) * eye0.p11 * (Math.PI / 180);
    const ndcOf = async (pts) => (await bothEyes(page, pts))[0];
    const { eye } = await ndcOf([]);
    const front = (n) => n.z > -1 && n.z < 1;
    const clip = (n) => ({ x: Math.max(-1, Math.min(1, n.x)), y: Math.max(-1, Math.min(1, n.y)) });
    // A polygon's share of the eye (NDC area / 4), its corners clamped to the eye: none counted if any is behind the eye.
    const share = (ns) => {
      if (!ns.every(front)) return 0;
      const ps = ns.map(clip);
      let a = 0;
      for (let q = 0; q < ps.length; q++) a += ps[q].x * ps[(q + 1) % ps.length].y - ps[(q + 1) % ps.length].x * ps[q].y;
      return Math.abs(a) / 2 / 4;
    };
    // Stars: each in view a square of its own size (pixels).
    const sNdc = (await ndcOf(starList.map((p) => ({ x: p.x, y: p.y, z: p.z })))).ndc;
    const inView = starList.filter((_p, i) => front(sNdc[i]) && Math.abs(sNdc[i].x) <= 1 && Math.abs(sNdc[i].y) <= 1);
    const px = (deg, d) => Math.min(9, Math.max(2, deg * d));
    const starPx = inView.reduce((a, p) => a + px(p.sizeDeg, ppd) ** 2, 0);
    const starPxHs = inView.reduce((a, p) => a + px(p.sizeDeg, HEADSET_PX_PER_DEG) ** 2, 0);
    // Art: each quad.
    let art = 0;
    for (const it of sky.art) art += share((await ndcOf(it.corners)).ndc);
    // Halos: a square of side twice the radius, facing the eye (lamps and beacons).
    const disc = async (c, r) => {
      const d = sub3(c, eye);
      const dist = Math.hypot(d.x, d.y, d.z);
      const n = (await ndcOf([c])).ndc[0];
      if (!front(n)) return 0;
      const side = ((2 * r) / dist) * (180 / Math.PI) * ppd;
      return (side * side) / (W * H);
    };
    let lampHalo = 0;
    for (const h of Object.values(lamps.halos)) lampHalo += await disc(h.centre, h.radius);
    let beaconHalo = 0;
    for (const b of life.beacons) beaconHalo += await disc(b.centre, b.radius);
    // Beams: each a quad, its foot's and tip's two corners turned to face the eye as the shader does.
    let beams = 0;
    for (const b of life.beams) {
      const ax = sub3(b.tip, b.foot);
      const corner = (at, width, sign) => {
        const to = sub3(at, eye);
        const c = { x: ax.y * to.z - ax.z * to.y, y: ax.z * to.x - ax.x * to.z, z: ax.x * to.y - ax.y * to.x };
        const h = (sign * width) / 2 / (Math.hypot(c.x, c.y, c.z) || 1);
        return { x: at.x + c.x * h, y: at.y + c.y * h, z: at.z + c.z * h };
      };
      const corners = [corner(b.foot, b.base, -1), corner(b.foot, b.base, 1), corner(b.tip, b.width, 1), corner(b.tip, b.width, -1)];
      beams += share((await ndcOf(corners)).ndc);
    }
    // Haze: each quad of each strip (overlap counted twice).
    let hz = 0;
    const hv = haze.strips.flatMap((st) => st.columns.flatMap((c) => [0, 1, 2].map((r) => ({ x: c.x, y: c.y[r], z: c.z }))));
    const hn = (await ndcOf(hv)).ndc;
    let vi = 0;
    for (const st of haze.strips) {
      for (let ci = 0; ci < st.columns.length; ci++, vi += 3) {
        if (ci === 0) continue;
        for (let r = 0; r < 2; r++) hz += share([vi - 3 + r, vi + r, vi + r + 1, vi - 3 + r + 1].map((id) => hn[id]));
      }
    }
    // District glow (G2 fix): each of its triangles (it replaced the opaque district sky boards, which covered the same area).
    let glow = 0;
    const gn = (await ndcOf(glowState.triangles.flat())).ndc;
    for (let t = 0; t < glowState.triangles.length; t++) glow += share([gn[t * 3], gn[t * 3 + 1], gn[t * 3 + 2]]);
    rows.push({ view: v.name, W, H, ppd, stars: inView.length, starShare: starPx / (W * H), starShareHs: starPxHs / ((HEADSET_PX_PER_DEG / ppd) ** 2 * W * H), art, artCount: sky.art.length, lampHalo, lampCount: Object.keys(lamps.halos).length, beaconHalo, beaconCount: life.beacons.length, beams, haze: hz, glow, glowTris: glowState.triangles.length });
    await unpin(page);
  }
  const pct = (x) => `${(x * 100).toFixed(2)}%`;
  console.log(`G2 fill ledger, Toronto cab, left eye (shares of the eye; the emulator's eye is ${rows[0]?.W} x ${rows[0]?.H} px at ${rows[0]?.ppd.toFixed(1)} px/deg):`);
  for (const r of rows) {
    const total = r.starShare + r.art + r.lampHalo + r.beaconHalo + r.beams + r.haze + r.glow;
    console.log(`  ${r.view.padEnd(6)} stars ${String(r.stars).padStart(4)}/${CAB_STAR_COUNT_SMOKE} sprites ${pct(r.starShare)} (at ${HEADSET_PX_PER_DEG} px/deg ${pct(r.starShareHs)}) | art ${r.artCount} quads ${pct(r.art)} | halos ${r.lampCount} lamps ${pct(r.lampHalo)} + ${r.beaconCount} beacons ${pct(r.beaconHalo)} | beams 2 quads ${pct(r.beams)} | haze ${pct(r.haze)} | district glow ${r.glowTris} triangles ${pct(r.glow)} | total ${pct(total)}`);
  }
  check(`${label}: the fill ledger is read at the upward and north-facing views`, rows.length === 2 && rows.every((r) => r.stars > 0 && r.haze >= 0), rows.map((r) => r.view).join(', '));
  check(
    `${label}: the district glow covers at most ${pct(GLOW_FILL_MAX.up)} of the eye looking up and ${pct(GLOW_FILL_MAX.north)} facing north`,
    rows.length === 2 && rows.every((r) => r.glowTris > 0 && r.glow <= GLOW_FILL_MAX[r.view]),
    rows.map((r) => `${r.view} ${pct(r.glow)} (${r.glowTris} triangles)`).join(', '),
  );
}

/** The largest change in the 5 x 5 pixels round a point. */
function maxChangeAt(A, B, p) {
  let best = 0;
  eachPx(A, box({ x: Math.round(p.x), y: Math.round(p.y) }, 2), (_x, _y, i) => {
    best = Math.max(best, pxChange(A, B, i));
  });
  return best;
}

/**
 * The G2 seat pictures (--only g2shots, with --shots): the same poses before and after the sprint, each
 * on a frame frozen at G2_CLOCK. Only hooks that existed before G2 are used, so the G1 head takes them too.
 */
async function g2Shots(page) {
  const still = async (name, head, pose) => {
    await pinnedAtClock(page, head, pose);
    await shoot(page, name);
    await unpin(page);
  };
  const north = -Math.PI / 2;
  await freshCity(page, 'world_1');
  await still('g2-sky-up', { ...CAB_HEAD, pitch: 0.8 }, { ...TORONTO_START, heading: north });
  await still('g2-toronto-north', { ...CAB_HEAD, pitch: 0.15 }, { x: 24, z: 7, heading: north });
  await still('g2-gum-far', { ...CAB_HEAD, pitch: -0.12 }, { ...TORONTO_START, heading: 0 });
  await freshCity(page, 'world_3');
  const blocks = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkylineBlocks());
  const tallest = blocks.slice().sort((a, b) => b.top.y - a.top.y)[0];
  // From the street's north edge in front of it, so the board's crowns do not stand in the way.
  const from = { x: tallest.top.x, z: 6.5 };
  await still('g2-tokyo-landmark', { ...CAB_HEAD, pitch: 0.25 }, { ...from, heading: heading(from, { x: tallest.top.x, z: tallest.top.z }) });
  await freshCity(page, 'world_5');
  const aurora = await sim(page);
  await still('g2-aurora', CAB_HEAD, { x: aurora.probe.x, z: aurora.probe.z, heading: aurora.probe.facing });
  await freshCity(page, 'future_city');
  const noArt = await sim(page);
  await still('g2-no-art-city', { ...CAB_HEAD, pitch: 0.1 }, { x: noArt.probe.x, z: noArt.probe.z, heading: north });
  await freshCity(page, 'world_1');
  await pinnedAtClock(page, CAB_HEAD, { ...TORONTO_START, heading: 0 });
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'table', 3000);
  await xrFrames(page, 40);
  await shoot(page, 'g2-table-after-y');
  await unpin(page);
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'cab', 3000);
  await xrFrames(page, 10);
}

// ---- G3: things in the street ----

/** G3: the materials whose programs the session's prewarm must have linked. */
const G3_PROGRAM_MATERIALS = ['quest-prop', 'quest-prop-glow', 'quest-prop-shadow', 'quest-prop-star', 'quest-ambient-motes'];
/**
 * G3.2: each city's landmark seen from its route (a route point about 12 m off with no wall between,
 * worked out from propRoutes.ts and LANDMARKS; heading towards the landmark).
 */
const LANDMARK_POSES = {
  world_1: { x: 15.5, z: 16, heading: 0.644 },
  world_2: { x: 17.9, z: 21.25, heading: -3.079 },
  world_3: { x: 24.5, z: 19.5, heading: 0.519 },
  world_4: { x: 39.8, z: 21.88, heading: Math.atan2(26 - 21.88, 38.9 - 39.8) },
  world_5: { x: 14.89, z: 12.89, heading: 1.309 },
};
const LANDMARK_HEAD = { ...CAB_HEAD, pitch: 0.12 };
/**
 * A landmark's own silhouette in each eye (pixels changed by 30+ with only it left out, 480 x 600 per
 * eye): 0.3% of the eye. Measured: Toronto's water tower 11,600, Tokyo's vending machine 12,300, New
 * Orleans' riverboat 7,000, Aurora's satellite 6,900, Accra's canoe 1,100 (the smallest from its route:
 * a low hull).
 */
const LANDMARK_MIN_PX = 800;
/** The head for the seal and gate pictures: up at the keystone. */
const GATE_HEAD = { ...CAB_HEAD, pitch: 0.3 };
/** How far in front of a gate's keystone the seal pictures are taken from (metres = units in the cab). */
const GATE_VIEW_M = 8;
/** A bulb counts as drawn where its own pixels change by this much with the bulbs left out; lit where sealing changes them by this much. */
const BULB_SEEN = 60;
const BULB_LIT = 120;
/** A glint or a gate star: pixels changed by this much with the stars left out make its shape. */
const STAR_PX_MIN = 40;
/** A seal glint 16-24 m off (0.24 m across its tips: about 0.7 degrees) covers at least this many pixels changed by STAR_PX_MIN. */
const GLINT_FAR_PX = 10;
/** A star's box: width over height (a five-point star is 1.05). */
const STAR_ASPECT = [0.85, 1.15];
/** A crumb at 6 m stands at least this many pixels tall (Neon 3's check, at the smoke's eye resolution). */
const CRUMB_MIN_PX = 14;
/** The contact shadow: share of a lamp foot's ring that its shadow darkens (on against off), at two head heights. */
const SHADOW_RING_SHARE = 0.8;
/** Motes per eye: changed pixels with them on against off, moving pixels between two phases, the largest blob across (px). */
const MOTE_PX = { min: 40, max: 600, moving: 30, diameter: 7, changed: 12 };
/** The light pool: C against B lifts the pool's middle by at least this (luminance ratio), and the sides by at most SIDE. */
const POOL_LIFT = { centre: 1.08, side: 1.03 };
/** The ambient change: B against A over the street (luminance ratio). */
const POOL_AMBIENT = [0.84, 0.96];
/** The rebound: at 4, 13 and 20 m off-axis, the ratio C/A may rise with distance by at most this. */
const POOL_REBOUND_SLACK = 0.02;
/** Where the rebound is read from: Toronto's north-west avenue looking east (4, 13 and 20 m stay flat-to-uphill, clear of hills, walls, colonies and gums). */
const REBOUND_SEAT = { x: 4.5, z: 9, heading: 0 };
/** The quieter dense plaque: full plaque's luminance near the seat drops this much (1 - quiet over loud). */
const QUIET_DROP = [0.06, 0.2];
/**
 * The far mounds' screen-door checker energy (the mean absolute horizontal second difference of the
 * mounds' own luminance change) in the far kerb band, measured with this smoke at the G2 head (6319cff,
 * the discard dither), per identified mound. G3's sink must take more than MOUND_CHECKER_DROP off their sum.
 *
 * Since only the mounds in front of the head are drawn (cap 192, it was 256 all round), the counts are this build's own.
 */
// Measured at 6319cff with this file's moundFarEnergy (--only g3mounds); only the mounds with measurable
// checker energy there (1.0 or more) are kept: those the dither was showing on.
const G2_MOUND_CHECKER = { ordinary: { count: 142, per: [{ cell: 14144, energy: 1.35 }, { cell: 9014, energy: 4 }, { cell: 25900, energy: 1.59 }, { cell: 7728, energy: 9.67 }, { cell: 7213, energy: 21.46 }, { cell: 25133, energy: 11.16 }, { cell: 24369, energy: 3.6 }, { cell: 25387, energy: 1.52 }, { cell: 18233, energy: 1.38 }, { cell: 24360, energy: 1.61 }] }, 'cap-limited': { count: 192 } };
/**
 * The cap-limited edge no longer falls on the mounds G2 measured, so its mean checker energy, over every mound
 * measured there, is held under a fixed limit: between the sunk mounds' (0.5) and the dithered G2 build's at the
 * nearest seat it was measured, its cap setting the edge there too (1.4, over 35 mounds).
 */
const MOUND_CAPPED_MAX = 0.8;
const MOUND_CHECKER_DROP = 0.7; // (0.8 from the old 1.0 m eye; from 1.3 m more of each mound's top shows)

/** The pixels of a rect changed by at least `min` between two pictures, as a mask over the picture. */
function changeMask(A, B, r, min) {
  const m = new Uint8Array(A.w * A.h);
  let n = 0;
  eachPx(A, r, (x, y, i) => {
    if (pxChange(A, B, i) >= min) {
      m[y * A.w + x] = 1;
      n++;
    }
  });
  return { m, n, w: A.w, h: A.h };
}

/** Four-connected blobs of a mask: each blob's pixel count, bounds and centroid. */
function blobsOf(mask) {
  const { m, w, h } = mask;
  const seen = new Uint8Array(w * h);
  const out = [];
  for (let k = 0; k < w * h; k++) {
    if (!m[k] || seen[k]) continue;
    const stack = [k];
    seen[k] = 1;
    const b = { n: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, cx: 0, cy: 0 };
    while (stack.length) {
      const q = stack.pop();
      const x = q % w;
      const y = (q - x) / w;
      b.n++;
      b.cx += x;
      b.cy += y;
      b.x0 = Math.min(b.x0, x);
      b.y0 = Math.min(b.y0, y);
      b.x1 = Math.max(b.x1, x + 1);
      b.y1 = Math.max(b.y1, y + 1);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nk = ny * w + nx;
        if (m[nk] && !seen[nk]) {
          seen[nk] = 1;
          stack.push(nk);
        }
      }
    }
    b.cx /= b.n;
    b.cy /= b.n;
    out.push(b);
  }
  return out;
}

/**
 * A star's shape from its mask round a point: the blob nearest `p`, its box's aspect, and its tips: the
 * peaks of its outline's radius about its centroid (5-degree bins, smoothed), each well above the
 * notches' level and at least 40 degrees from the next.
 */
function starShape(mask, p) {
  const all = blobsOf(mask).filter((b) => b.n >= 12);
  if (!all.length) return { found: false, tips: 0, aspect: 0, n: 0, radius: 0 };
  const b = all.reduce((a, c) => (Math.hypot(c.cx - p.x, c.cy - p.y) < Math.hypot(a.cx - p.x, a.cy - p.y) ? c : a));
  const bins = new Array(72).fill(0);
  for (let y = b.y0; y < b.y1; y++) {
    for (let x = b.x0; x < b.x1; x++) {
      if (!mask.m[y * mask.w + x]) continue;
      const dx = x + 0.5 - b.cx - 0.5;
      const dy = y + 0.5 - b.cy - 0.5;
      const r = Math.hypot(dx, dy);
      const k = Math.floor(((Math.atan2(dy, dx) / (2 * Math.PI)) * 72 + 72) % 72);
      bins[k] = Math.max(bins[k], r);
    }
  }
  const s = bins.map((_, k) => (bins[(k + 71) % 72] + 2 * bins[k] + bins[(k + 1) % 72]) / 4);
  const hi = Math.max(...s);
  const lo = Math.min(...s);
  const level = lo + (hi - lo) * 0.55;
  const peaks = [];
  for (let k = 0; k < 72; k++) {
    if (s[k] < level) continue;
    let top = true;
    for (let d = 1; d <= 3 && top; d++) if (s[(k + d) % 72] > s[k] || s[(k + 72 - d) % 72] > s[k]) top = false;
    if (top && !peaks.some((q) => Math.min(Math.abs(q - k), 72 - Math.abs(q - k)) < 8)) peaks.push(k);
  }
  return { found: true, tips: peaks.length, aspect: (b.x1 - b.x0) / Math.max(1, b.y1 - b.y0), n: b.n, radius: hi, depth: hi > 0 ? lo / hi : 1, box: { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 } };
}

/** The half of a stereo picture an eye fills. */
const eyeHalf = (img, eye) => ({ x0: eye * (img.w / 2), y0: 0, x1: (eye + 1) * (img.w / 2), y1: img.h });

/** Mean luminance over a pixel box. */
function lumIn(img, r) {
  let t = 0;
  let n = 0;
  eachPx(img, r, (_x, _y, i) => {
    t += lumAt(img, i);
    n++;
  });
  return n ? t / n : 0;
}

/** A small ground box (cartridge points round x, z, half-size `half` units) as a mono pixel box, with whether the cab stands in front of its middle. */
async function groundBox(page, x, z, half = 0.3) {
  const pts = [];
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push(await surface(page, x + dx * half, z + dz * half, 0.01));
  const mid = await surface(page, x, z, 0.01);
  const b = await eyeBox(page, pts);
  const [hit] = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), [mid]);
  return { ...b, hidden: !!(hit && hit.gap > 0.05), name: hit?.name ?? null };
}

const propState = (page) => q2(page, () => window.__MOUTHLIFE_QUEST__.propState);
const layerOn = (page, name, on) => q2(page, ({ name, on }) => window.__MOUTHLIFE_QUEST__.hideLayer(name, !on), { name, on });
/** The street's moving and G3 extras left out (or back), so a picture pair isolates the layer under test. */
async function quietStreet(page, quiet, keep = []) {
  for (const name of ['sparks', 'g3Motes', 'g3Stars', 'g3KerbHalos', 'cabHalos']) if (!keep.includes(name)) await layerOn(page, name, !quiet);
}

/** Pins the render clock at `sec` (sim and effects held) and draws a few frames. */
async function pinClock(page, sec) {
  await q2(page, (sec) => {
    const q = window.__MOUTHLIFE_QUEST__;
    q.holdSim(true);
    q.holdVisuals(true);
    q.pinVisualClock(sec);
  }, sec);
  await xrFrames(page, 4);
}

/**
 * G3's checks (the cab, normal motion): props placed and drawn, each landmark's own silhouette in both
 * eyes, the seal's bulbs, gate stars and glints, a crumb's pop and its glints, the contact shadows, the
 * crumbs' size, the light pool's A/B/C renders, the quieter dense plaque, the far mounds' sink, the
 * motes, Reduce Motion and the table.
 */
async function g3Checks(page, label) {
  // ---- Placed and drawn ----
  await freshCity(page, 'world_1');
  const s0 = await propState(page);
  check(
    `${label}: Toronto's street props are placed and drawn in the cab: at least 12 objects in the static batch (lamps, gates, the landmark), the bulbs, crumbs on dirty ground and their shadows`,
    !!s0 && s0.shown && s0.objects.length >= 12 && s0.lamps.length >= 6 && s0.gates.length >= 1 && !!s0.landmark && s0.draws.batch.visible && s0.draws.bulbs.count === s0.lamps.length && s0.crumbs.length > 0 && s0.draws.shadows.count > 0,
    s0 ? `${s0.objects.length} objects (${s0.lamps.length} lamps, ${s0.gates.length} gates, landmark ${s0.landmark?.asset}), batch ${s0.batchTriangles} triangles, ${s0.crumbs.length} crumbs drawn of ${s0.placedCrumbs}, ${s0.draws.shadows.count} shadows` : 'no prop state',
  );
  const inRangeObj = s0.objects.find((o) => o.inRange);
  const farLampExcluded = s0.objects.some((o) => o.kind === 'lamp' && !o.inRange);
  const omitted = await q2(page, (id) => {
    const q = window.__MOUTHLIFE_QUEST__;
    const before = q.propState.batchTriangles;
    q.omitProp(id);
    const after = q.propState.batchTriangles;
    q.omitProp(null);
    return { before, after, back: q.propState.batchTriangles };
  }, inRangeObj.id);
  check(
    `${label}: static kit range selection excludes far lamps beyond 24 m, and omitting one in-range placed object takes exactly its triangles out of the submitted batch`,
    farLampExcluded && omitted.before - omitted.after === inRangeObj.triangles && omitted.back === omitted.before,
    JSON.stringify({ ...omitted, id: inRangeObj.id, own: inRangeObj.triangles, farLampExcluded }),
  );
  // Parked Toronto on/off diff and bristles sightline: props read clearly from the seat, and none stand in the bristles' box.
  {
    await pinnedAtClock(page, CAB_HEAD, { ...TORONTO_START, heading: 0 });
    await quietStreet(page, true);
    const pOn = await shotAfter(page, 'g3-parked-props-on');
    const propLayers = ['g3Batch', 'g3Bulbs', 'g3Crumbs', 'g3Shadows'];
    for (const n of propLayers) await layerOn(page, n, false);
    const pOff = await shotAfter(page, 'g3-parked-props-off');
    for (const n of propLayers) await layerOn(page, n, true);
    const tufts = await q2(page, () => window.__MOUTHLIFE_QUEST__.tuftPoints());
    const bBox = await eyeBox(page, tufts.flatMap((t) => [t.root, t.tip]));
    await quietStreet(page, false);
    await unpin(page);
    const whole = diffIn(pOn, pOff, wholeOf(pOn), 30);
    const inBristles = diffIn(pOn, pOff, bBox, 12);
    check(
      `${label}: at the parked Toronto pose, props change at least 400 px (max 100+) and put 0 pixels inside the bristles' box`,
      whole.count >= 400 && whole.max >= 100 && inBristles.count === 0,
      `whole ${whole.count} px (max ${whole.max}); bristles box ${inBristles.count} px (max ${inBristles.max})`,
    );
  }

  // ---- Each landmark: its own silhouette in both eyes, only it left out ----
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = true;
  });
  const lmNotes = [];
  let lmOk = 0;
  for (const [city, pose] of Object.entries(LANDMARK_POSES)) {
    await freshCity(page, city);
    await pinnedAtClock(page, LANDMARK_HEAD, pose);
    await quietStreet(page, true);
    const st = await propState(page);
    const lm = st?.landmark;
    if (!lm) {
      lmNotes.push(`${city}: no landmark`);
      continue;
    }
    const on = await shotAfter(page, `g3-landmark-${city}-on`);
    const off = await shotAfter(page, `g3-landmark-${city}-left-out`, (hover) => (hover ? window.__MOUTHLIFE_QUEST__.hideLayer('g3Hover', true) : window.__MOUTHLIFE_QUEST__.omitProp('landmark')), lm.hover);
    const others = await propState(page);
    await q2(page, (hover) => (hover ? window.__MOUTHLIFE_QUEST__.hideLayer('g3Hover', false) : window.__MOUTHLIFE_QUEST__.omitProp(null)), lm.hover);
    await quietStreet(page, false);
    await unpin(page);
    const px = [0, 1].map((e) => diffIn(on, off, eyeHalf(on, e), 30).count);
    // Only the landmark left the batch: the rest submit what they did.
    const onlyIt = lm.hover ? others.batchTriangles === st.batchTriangles : st.batchTriangles - others.batchTriangles === st.objects.find((o) => o.id === 'landmark').triangles;
    if (px.every((n) => n >= LANDMARK_MIN_PX) && onlyIt) lmOk++;
    lmNotes.push(`${city} ${lm.asset}${lm.hover ? ' (hovering)' : ''}: L ${px[0]} px, R ${px[1]} px${onlyIt ? '' : ', OTHERS CHANGED'}`);
  }
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = false;
  });
  check(`${label}: each city's landmark, seen from its route with only it left out, covers at least ${LANDMARK_MIN_PX} px in each eye`, lmOk === Object.keys(LANDMARK_POSES).length, lmNotes.join('; '));
  {
    await freshCity(page, 'future_city');
    const noArtSim = await sim(page);
    await pinnedAtClock(page, { ...CAB_HEAD, pitch: 0.12 }, { x: noArtSim.probe.x, z: noArtSim.probe.z, heading: -Math.PI / 2 });
    const st = await propState(page);
    await quietStreet(page, true, ['g3Stars']);
    const nOn = await shotAfter(page, 'g3-no-art-on');
    // Isolate pylons strictly above any visible kerb lamp top, plus isolate the gold north pylon and its finial star individually.
    const lampTops = await eyePx(page, st.lamps.filter((l) => l.inRange).map((l) => ({ x: l.bulb.x, y: l.bulb.y + 0.5, z: l.bulb.z })));
    const visLampTops = lampTops.filter((p) => p.inView).map((p) => p.y);
    const pylonBandBottom = visLampTops.length ? Math.max(0, Math.floor(Math.min(...visLampTops)) - 4) : nOn.h;
    const goldPylon = st.pylons.find((p) => p.gold);
    const finial = st.stars.find((s) => s.group === 'finial');
    const nNoGold = await shotAfter(page, 'g3-no-art-no-gold', (id) => window.__MOUTHLIFE_QUEST__.omitProp(id), goldPylon.id);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.omitProp(null));
    const nNoFinial = await shotAfter(page, 'g3-no-art-no-finial', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
    await layerOn(page, 'g3Batch', false);
    const nOff = await shotAfter(page, 'g3-no-art-off');
    await layerOn(page, 'g3Batch', true);
    await layerOn(page, 'g3Stars', true);
    await quietStreet(page, false);
    await unpin(page);
    const upperRect = { x0: 0, y0: 0, x1: nOn.w, y1: pylonBandBottom };
    const nDiff = diffIn(nOn, nOff, upperRect, 30);
    const goldDiff = diffIn(nOn, nNoGold, wholeOf(nOn), 30);
    const finPx = finial ? (await eyePx(page, [finial]))[0] : { x: 0, y: 0, inView: false };
    const finDiff = finPx.inView ? diffIn(nOn, nNoFinial, box(finPx, 24), 30) : { count: 0, max: 0 };
    check(
      `${label}: the no-art city has its 16 pylons (one gold, with its finial star), no landmark, and isolated pylons above lamps draw 400+ px facing north`,
      !!st && st.pylons.length === 16 && st.pylons.filter((p) => p.gold).length === 1 && !st.landmark && !!finial && nDiff.count >= 400 && nDiff.max >= 100 && goldDiff.count >= 60 && goldDiff.max >= 100 && finDiff.count >= 16 && finDiff.max >= 100,
      st ? `${st.pylons.length} pylons, gold ${goldDiff.count} px (max ${goldDiff.max}), finial ${finDiff.count} px (max ${finDiff.max}); upper pylon band (y < ${pylonBandBottom}) ${nDiff.count} px (max ${nDiff.max})` : 'none',
    );
  }

  // ---- The seal: bulbs by district, the earned gate's star, glints lamp to lamp ----
  await sealChecks(page, label);
  // ---- A crumb's pop ----
  await crumbChecks(page, label);
  // ---- The light pool ----
  await poolChecks(page, label);
  // ---- Quieter dense plaque, the far mounds' sink ----
  await plaqueChecks(page, label);
  await moundSinkChecks(page, label);
  // ---- Motes ----
  await moteChecks(page, label);
  // ---- Reduce Motion ----
  await g3StillChecks(page, label);
  await freshCity(page, 'world_1');
}

/** The gate whose keystone the seal pictures look at, and the pose in front of it (`side`: 'front' or 'rear'). */
function gatePose(g, side) {
  const star = g[side];
  const n = Math.hypot(star.normal.x, star.normal.z) || 1;
  const from = { x: star.centre.x + (star.normal.x / n) * GATE_VIEW_M, z: star.centre.z + (star.normal.z / n) * GATE_VIEW_M };
  return { ...from, heading: heading(from, star.centre) };
}

async function sealChecks(page, label) {
  await freshCity(page, 'world_1');
  const st = await propState(page);
  // Gate 1 (district 2): from (60, 19) looking southwest, district 2's first three lamps (lamp-1, lamp-2, lamp-3) and district 1's control lamp (lamp-0) stand unobstructed within 24 m.
  const gate = st.gates[1];
  const d = gate.district;
  const T = G2_CLOCK;
  // Both `before` and `lit` are captured at the exact same pinned clock (T + 5).
  const lampPose = { x: 60, z: 19, heading: 2.45 };
  const lampHead = { ...CAB_HEAD, pitch: 0.08 };
  await pinnedAtClock(page, lampHead, lampPose, T + 5);
  await layerOn(page, 'dash', false);
  await quietStreet(page, true);
  const before = await shotAfter(page, 'g3-seal-before');
  // Sealed at T (the stage takes the seal's start from the render clock), then returned to T + 5: every lamp lit, glints gone.
  await pinClock(page, T);
  await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, true), d);
  await xrFrames(page, 3);
  await pinClock(page, T + 5);
  const lit = await shotAfter(page, 'g3-seal-lit');
  const noBulbs = await shotAfter(page, 'g3-seal-lit-no-bulbs', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Bulbs', true));
  await layerOn(page, 'g3Bulbs', true);
  const sLit = await propState(page);
  // In-range lamps in view (the mono eye) whose bulb nothing stands in front of (the first hit is the bulb itself).
  const px = await eyePx(page, sLit.lamps.map((l) => l.bulb));
  const hits = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), sLit.lamps.map((l) => l.bulb));
  const seen = sLit.lamps.map((l, i) => ({ l, p: px[i], hidden: !!(hits[i] && hits[i].gap > l.bulbRadius + 0.05) })).filter((x) => x.l.inRange && x.p.inView && !x.hidden);
  const rows = seen.map(({ l, p }) => ({ id: l.id, district: l.district, lit: l.lit, own: nearChange(lit, noBulbs, p), change: nearChange(lit, before, p) }));
  const sealed = rows.filter((r) => r.district === d);
  const ctl = rows.filter((r) => r.district !== d);
  check(
    `${label}: sealing district ${d} lights its bulbs in view (each drawn, changing by ${BULB_LIT}+), while the other districts' bulbs in view stay dim (drawn, unchanged)`,
    sealed.length >= 2 && ctl.length >= 1 && rows.every((r) => r.own >= BULB_SEEN) && sealed.every((r) => r.lit && r.change >= BULB_LIT) && ctl.every((r) => !r.lit && r.change <= 6),
    rows.map((r) => `${r.id} (d${r.district}${r.lit ? ', lit' : ''}): own ${r.own}, sealed change ${r.change}`).join('; ') + `; ${sLit.lamps.length - seen.length} lamps out of view or behind something`,
  );
  // The kerb halos: the lit bulbs' halos in the cab's halo batch (on against off, round the nearest lit bulb).
  await layerOn(page, 'g3KerbHalos', true);
  await layerOn(page, 'cabHalos', true);
  const hOn = await shotAfter(page, 'g3-seal-halos-on');
  const kerbHalos = (await propState(page)).kerbHalos;
  const hOff = await shotAfter(page, 'g3-seal-halos-off', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3KerbHalos', true));
  // Lit bulbs at >= 11 m (closer than ~10 m a 0.55 m bulb already subtends ~3.8°, filling the 4° comfort cap): each carries a visible halo.
  const haloTargets = sealed.filter((r) => flatDist(lampPose, sLit.lamps.find((l) => l.id === r.id).bulb) >= 11);
  const litPx = await eyePx(page, haloTargets.map((r) => sLit.lamps.find((l) => l.id === r.id).bulb));
  const haloPx = litPx.map((p) => diffIn(hOn, hOff, box(p, 30), 12).count);
  check(`${label}: the lit bulbs in view carry small halos in the cab's halo batch (no draw of their own): each changes pixels round its bulb`, kerbHalos > 0 && haloPx.length >= 2 && haloPx.every((n) => n >= 8), `${kerbHalos} kerb halos; ${haloTargets.map((r, i) => `${r.id} ${haloPx[i]} px`).join(', ')}`);
  await quietStreet(page, true);
  // The earned gate's star: five tips on its projected keystone, only after the seal, only on that gate, from both sides.
  const rear = gatePose(gate, 'rear');
  await setHead(page, GATE_HEAD);
  await seatAt(page, rear.x, rear.z, rear.heading);
  await xrFrames(page, 3);
  await layerOn(page, 'g3Stars', true);
  const rOn = await shotAfter(page, 'g3-seal-rear-stars');
  const rOff = await shotAfter(page, 'g3-seal-rear-no-stars', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
  await layerOn(page, 'g3Stars', true);
  const keystone = (await eyePx(page, [gate.rear.centre]))[0];
  const shape = starShape(changeMask(rOn, rOff, box(keystone, 40), STAR_PX_MIN), keystone);
  const beforeStars = st.stars.filter((s) => s.group === 'gate').length;
  const gateStars = (await propState(page)).stars.filter((s) => s.group === 'gate');
  // The keystone star faces along the route (not the eye): seen from below it is foreshortened, so only its tips are counted.
  const okShape = (sh) => sh.found && sh.tips === 5;
  // From the front, the front star reads as five tips too.
  const front = gatePose(gate, 'front');
  await seatAt(page, front.x, front.z, front.heading);
  await xrFrames(page, 3);
  const fOn = await shotAfter(page, 'g3-seal-front-stars');
  const fOff = await shotAfter(page, 'g3-seal-front-no-stars', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
  await layerOn(page, 'g3Stars', true);
  const fk = (await eyePx(page, [gate.front.centre]))[0];
  const fShape = starShape(changeMask(fOn, fOff, box(fk, 40), STAR_PX_MIN), fk);
  check(
    `${label}: after the seal (only then) the earned gate's keystone shows a five-point star (five tips) from both sides, and no other gate gains one`,
    beforeStars === 0 && gateStars.length === 2 && gateStars.every((s) => s.owner.startsWith(`${gate.id}:`)) && okShape(shape) && okShape(fShape),
    `gate stars before ${beforeStars}, after ${gateStars.map((s) => s.owner).join(', ')}; rear at (${keystone.x.toFixed(0)},${keystone.y.toFixed(0)}): ${shape.tips} tips, aspect ${shape.aspect.toFixed(2)}, ${shape.n} px; front: ${fShape.tips} tips, aspect ${fShape.aspect.toFixed(2)}, ${fShape.n} px`,
  );
  // Glints lamp to lamp: back at lampPose (all three d1 lamps within 24 m), seal lifted and remade at T + 10.
  await setHead(page, lampHead);
  await seatAt(page, lampPose.x, lampPose.z, lampPose.heading);
  await quietStreet(page, true);

  // Glints lamp to lamp: the seal lifted, then made again at T + 10 (its start), pinned at moments after it.
  await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, false), d);
  await pinClock(page, T + 10);
  await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, true), d);
  await xrFrames(page, 3);
  await layerOn(page, 'g3Stars', true);
  const runs = [];
  for (const k of [0, 1, 2]) {
    await pinClock(page, T + 10 + k * 0.15 + 0.1);
    const ps = await propState(page);
    const glints = ps.stars.filter((s) => s.group === 'glint');
    const newest = glints.reduce((a, b) => (!a || b.birthSec > a.birthSec ? b : a), null);
    if (!newest) {
      runs.push({ k, owner: null });
      continue;
    }
    const lamp = ps.lamps.find((l) => l.id === newest.owner);
    // Project the lamp's independent bulb top (+0.35 m), not the glint's own reported xyz, so distinct labels over one lamp cannot pass.
    const target = lamp ? { x: lamp.bulb.x, y: lamp.bulb.y + 0.35, z: lamp.bulb.z } : newest;
    const p = (await eyePx(page, [target]))[0];
    const on = await shotAfter(page, `g3-seal-glint-${k}`);
    const off = await shotAfter(page, `g3-seal-glint-${k}-off`, () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
    await layerOn(page, 'g3Stars', true);
    runs.push({ k, owner: newest.owner, district: lamp?.district, bulb: lamp?.bulb, nearLamp: !!lamp && flatDist(newest, lamp.bulb) < 0.05, inView: p.inView, px: p.inView ? changeMask(on, off, box(p, 24), STAR_PX_MIN).n : 0 });
  }
  const owners = runs.map((r) => r.owner);
  const distinctBulbs = runs.every((r, i) => runs.every((q, j) => i === j || (r.bulb && q.bulb && flatDist(r.bulb, q.bulb) > 1)));
  check(
    `${label}: the seal's glints run lamp to lamp: at 0.1, 0.25 and 0.4 s the newest glint stands at an independently projected distinct lamp of the sealed district`,
    runs.every((r) => r.owner && r.district === d && r.nearLamp && r.inView && r.px >= GLINT_FAR_PX) && new Set(owners).size === 3 && distinctBulbs,
    runs.map((r) => `${r.k}: ${r.owner ?? 'none'} (d${r.district}) ${r.inView ? `${r.px} px` : 'out of view'}`).join('; '),
  );
  await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, false), d);
  await layerOn(page, 'dash', true);
  await quietStreet(page, false);
  await layerOn(page, 'g3Stars', true);
  await unpin(page);
}

async function crumbChecks(page, label) {
  await freshCity(page, 'world_1');
  // The drawn crumb nearest the start; the seat 5 m from it, looking at it over the goal card. The glints sit round the
  // crumb at 0.6 + k·π/2 rad (streetProps glintsAt), so the seats tried first look across that ring at
  // 45° to every spoke, where no outer glint stands in front of the middle one.
  const st = await propState(page);
  const ms0 = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState);
  // Prefer a drawn crumb near start that has no neighboring mound right beside it (so a real-brush scrub isolates its star silhouette cleanly).
  const near = st.crumbs
    .slice()
    .sort((a, b) => {
      const ma = Math.min(99, ...ms0.drawn.map((m) => flatDist(a, m)));
      const mb = Math.min(99, ...ms0.drawn.map((m) => flatDist(b, m)));
      const aClear = ma >= 0.9 ? 0 : 1;
      const bClear = mb >= 0.9 ? 0 : 1;
      if (aClear !== bClear) return aClear - bClear;
      return flatDist(a, TORONTO_START) - flatDist(b, TORONTO_START);
    });
  let pick = null;
  const across = [0, 1, 2, 3].map((k) => 0.6 + Math.PI / 4 + (k * Math.PI) / 2);
  for (const c of near.slice(0, 8)) {
    for (const a of [...across, 0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const from = { x: c.x + Math.cos(a) * 5, z: c.z + Math.sin(a) * 5 };
      // Pitch gently down (-0.08) so both the crumb and its lifted hero glint (+0.45 m) sit cleanly in the open windshield above the binnacle and struts.
      await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.08 }, { ...from, heading: heading(from, c) });
      const checkPts = [
        { x: c.x, y: c.y + 0.1, z: c.z },
        { x: c.x, y: c.y + 0.45, z: c.z },
        { x: c.x, y: c.y + 0.22, z: c.z },
        { x: c.x, y: c.y + 0.68, z: c.z },
      ];
      const ps = await eyePx(page, checkPts);
      const hits = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), checkPts);
      const still = (await propState(page)).crumbs.some((x) => x.id === c.id);
      const clear = ps.every((p) => p.inView) && hits.every((hit) => !(hit && hit.gap > 0.05 && !String(hit.name).startsWith('quest-prop')));
      if (still && clear) {
        pick = { c, from };
        break;
      }
    }
    if (pick) break;
  }
  if (!pick) {
    check(`${label}: a dirty crumb near the start can be seen from 5 m`, false, `${st.crumbs.length} crumbs drawn`);
    await unpin(page);
    return;
  }
  const { c } = pick;
  const T = G2_CLOCK;
  // The dash cards stand in front of the street a little below the horizon: left out for the pop's pictures.
  await layerOn(page, 'dash', false);
  await quietStreet(page, true);
  await layerOn(page, 'g3Stars', true);
  const pops0 = (await propState(page)).crumbPops;
  const shown = await shotAfter(page, 'g3-crumb-before');
  // Pre-weaken only c's cell to 0.25 (still dirty > CLEAN_THRESHOLD 0.12 and still drawn) so the real brush finishes crossing CLEAN_THRESHOLD in a couple frames without popping neighboring mounds into the star silhouette box.
  const dxFrom = pick.from.x - c.x;
  const dzFrom = pick.from.z - c.z;
  const dFrom = Math.hypot(dxFrom, dzFrom) || 1;
  await q2(page, ({ cell, x, z, h }) => {
    const q = window.__MOUTHLIFE_QUEST__;
    q.setPlaqueCell(cell, 0.25);
    q.clearBurstLog();
    q.placeCab(x, z, h);
    q.holdSim(false);
    window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 1);
  }, { cell: c.cell, x: c.x + (dxFrom / dFrom) * 1.35, z: c.z + (dzFrom / dFrom) * 1.35, h: heading(pick.from, c) });
  await until(async () => (await propState(page)).crumbPops > pops0, 6000);
  const crumbBursts = await q2(page, ({ x, z }) => {
    window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 0);
    const q = window.__MOUTHLIFE_QUEST__;
    q.holdSim(true);
    return { events: q.burstEventsNear(x, z, 0.15), live: q.liveSparks().filter((s) => Math.abs(s.size - 0.18) < 1e-6 && Math.hypot(s.x - x, s.z - z) <= 0.8).length };
  }, c);
  await seatAt(page, pick.from.x, pick.from.z, heading(pick.from, c));
  await xrFrames(page, 2);
  const sPop = await propState(page);
  const popped = sPop.crumbPops - pops0;
  const glints = sPop.stars.filter((s) => s.group === 'glint' && s.owner === c.id);
  await pinClock(page, T + 0.1);
  const at01 = await shotAfter(page, 'g3-crumb-pop-0.1s');
  const at01off = await shotAfter(page, 'g3-crumb-pop-0.1s-no-stars', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
  await layerOn(page, 'g3Stars', true);
  const g0 = glints[0];
  const gp = g0 ? (await eyePx(page, [g0]))[0] : { x: 0, y: 0, inView: false };
  const shape = g0 ? starShape(changeMask(at01, at01off, box(gp, 30), STAR_PX_MIN), gp) : { found: false, tips: 0, aspect: 0, n: 0 };
  await pinClock(page, T + 0.6);
  const s06 = await propState(page);
  const at06 = await shotAfter(page, 'g3-crumb-pop-0.6s');
  const at06off = await shotAfter(page, 'g3-crumb-pop-0.6s-no-stars', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
  await layerOn(page, 'g3Stars', true);
  const left06 = s06.stars.filter((s) => s.group === 'glint' && s.owner === c.id).length;
  const gone = diffIn(at06, at06off, box(gp, 30), STAR_PX_MIN).count;
  const crumbGone = !s06.crumbs.some((x) => x.id === c.id) && diffIn(shown, at06off, box((await eyePx(page, [c]))[0], 12), 30).count > 0;
  const oneCrumbBurst = crumbBursts.events.length === 1 && crumbBursts.events[0].count === 7 && crumbBursts.events[0].colorHex === 0xffe588 && crumbBursts.live >= 4;
  check(
    `${label}: a dirty crumb scrubbed with the real brush pops once through a single sugar-gold burst at its cell, and goes`,
    popped === 1 && crumbGone && glints.length === 4 && oneCrumbBurst,
    `pops ${popped}; crumb ${c.id} at (${c.x.toFixed(2)}, ${c.z.toFixed(2)}) cell ${c.cell}, gone ${crumbGone}; ${glints.length} glints; bursts ${JSON.stringify(crumbBursts.events)} (live ${crumbBursts.live})`,
  );
  check(
    `${label}: the crumb's glint is a camera-facing five-point star at +0.1 s (box ${STAR_ASPECT[0]}-${STAR_ASPECT[1]} wide over tall, five tips) and gone by +0.6 s`,
    gp.inView && shape.found && shape.tips === 5 && shape.aspect >= STAR_ASPECT[0] && shape.aspect <= STAR_ASPECT[1] && left06 === 0 && gone === 0,
    `at (${gp.x.toFixed(0)},${gp.y.toFixed(0)}): ${shape.tips} tips, aspect ${shape.aspect.toFixed(2)}, ${shape.n} px, outer ${shape.radius?.toFixed(1)} px; at 0.6 s ${left06} glints, ${gone} px`,
  );
  // Mound scrub glints (G3.4): scrub a non-crumb mounded cell with the real brush, check >=3 mint glints and >=120 max pixel change at +0.1 s, and expiry at +0.6 s.
  {
    await freshCity(page, 'world_1');
    await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.08 }, { x: TORONTO_START.x, z: TORONTO_START.z, heading: 0 }, T);
    await layerOn(page, 'dash', false);
    await quietStreet(page, true);
    await layerOn(page, 'g3Stars', true);
    const psM = await propState(page);
    const msM = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState);
    const crumbCells = new Set(psM.crumbs.map((k) => k.cell));
    const mCand = msM.drawn.find((m) => !crumbCells.has(m.cell) && flatDist(m, TORONTO_START) >= 3 && flatDist(m, TORONTO_START) <= 9 && m.x > TORONTO_START.x + 1);
    let mGlints = [];
    let mDistinctMint = [];
    let mLeft06 = -1;
    let mPx06 = -1;
    let mBurstCount = 0;
    if (mCand) {
      const mPops0 = msM.pops.length;
      const viewFrom = { x: mCand.x - 4, z: mCand.z };
      await q2(page, ({ x, z }) => {
        const q = window.__MOUTHLIFE_QUEST__;
        q.clearBurstLog();
        q.placeCab(x - 0.5, z, 0);
        q.holdSim(false);
        window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 1);
      }, mCand);
      await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState.pops)).slice(mPops0).some((p) => p.cell === mCand.cell), 6000);
      mBurstCount = await q2(page, ({ x, z }) => {
        window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 0);
        const q = window.__MOUTHLIFE_QUEST__;
        q.holdSim(true);
        return q.burstEventsNear(x, z, 0.5).length;
      }, mCand);
      await seatAt(page, viewFrom.x, viewFrom.z, heading(viewFrom, mCand));
      await pinClock(page, T + 0.1);
      mGlints = (await propState(page)).stars.filter((s) => s.group === 'glint' && s.owner === `mound-${mCand.cell}`);
      const mOn = await shotAfter(page, 'g3-mound-glint-0.1s');
      const mOff = await shotAfter(page, 'g3-mound-glint-0.1s-off', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
      await layerOn(page, 'g3Stars', true);
      const mPts = await eyePx(page, mGlints);
      // Flood-fill 4-connected components of >=120-changed pixels and verify hue STRICTLY on each component's
      // own pixels (never scanning a bounding box over other components), rejecting both pure white and sugar-gold.
      const moundMask = changeMask(mOn, mOff, wholeOf(mOn), 120);
      const compSeen = new Uint8Array(mOn.w * mOn.h);
      const comps = [];
      for (let k = 0; k < moundMask.m.length; k++) {
        if (!moundMask.m[k] || compSeen[k]) continue;
        const stack = [k];
        compSeen[k] = 1;
        const comp = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, pixels: [] };
        while (stack.length) {
          const q = stack.pop();
          comp.pixels.push(q);
          const x = q % mOn.w;
          const y = (q - x) / mOn.w;
          if (x < comp.x0) comp.x0 = x;
          if (y < comp.y0) comp.y0 = y;
          if (x + 1 > comp.x1) comp.x1 = x + 1;
          if (y + 1 > comp.y1) comp.y1 = y + 1;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= mOn.w || ny >= mOn.h) continue;
            const nk = ny * mOn.w + nx;
            if (moundMask.m[nk] && !compSeen[nk]) {
              compSeen[nk] = 1;
              stack.push(nk);
            }
          }
        }
        comps.push(comp);
      }
      const usedComps = new Set();
      for (const mp of mPts) {
        if (!mp.inView) continue;
        let bestIdx = -1;
        let bestDist = Infinity;
        for (let ci = 0; ci < comps.length; ci++) {
          if (usedComps.has(ci)) continue;
          const b = comps[ci];
          const dx = mp.x < b.x0 ? b.x0 - mp.x : mp.x > b.x1 ? mp.x - b.x1 : 0;
          const dy = mp.y < b.y0 ? b.y0 - mp.y : mp.y > b.y1 ? mp.y - b.y1 : 0;
          const dist = Math.hypot(dx, dy);
          if (dist <= 14 && dist < bestDist) {
            bestDist = dist;
            bestIdx = ci;
          }
        }
        if (bestIdx < 0) continue;
        const b = comps[bestIdx];
        let peak = 0;
        let peakRgb = [0, 0, 0];
        let mintPx = 0;
        for (const q of b.pixels) {
          const i = q * 4;
          const d = pxChange(mOn, mOff, i);
          const r = mOn.d[i];
          const g = mOn.d[i + 1];
          const bl = mOn.d[i + 2];
          if (g >= 170 && bl >= 170 && g - r >= 15 && bl - r >= 15) {
            mintPx++;
            if (d > peak) {
              peak = d;
              peakRgb = [r, g, bl];
            }
          }
        }
        if (mintPx > 0 && peak >= 120) {
          usedComps.add(bestIdx);
          mDistinctMint.push({ comp: bestIdx, n: b.pixels.length, mintPx, peak, rgb: peakRgb });
        }
      }
      await pinClock(page, T + 0.6);
      mLeft06 = (await propState(page)).stars.filter((s) => s.group === 'glint' && s.owner === `mound-${mCand.cell}`).length;
      const m06On = await shotAfter(page, 'g3-mound-glint-0.6s');
      const m06Off = await shotAfter(page, 'g3-mound-glint-0.6s-off', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
      await layerOn(page, 'g3Stars', true);
      mPx06 = 0;
      for (const mp of mPts) if (mp.inView) mPx06 += diffIn(m06On, m06Off, box(mp, 24), STAR_PX_MIN).count;
    }
    await layerOn(page, 'dash', true);
    await quietStreet(page, false);
    check(
      `${label}: scrubbing a non-crumb mound pops one burst and shows >=3 distinct visible mint glints (each >=120 change at +0.1 s), gone by +0.6 s`,
      !!mCand && mBurstCount === 1 && mGlints.length >= 3 && mDistinctMint.length >= 3 && mLeft06 === 0 && mPx06 === 0,
      mCand ? `mound cell ${mCand.cell}: bursts ${mBurstCount}, ${mDistinctMint.length}/${mGlints.length} distinct visible mint glints (${mDistinctMint.map((g) => `Δ${g.peak} rgb(${g.rgb.join(',')})`).join(', ')}), at +0.6 s ${mLeft06} glints (${mPx06} px)` : 'no non-crumb mound found',
    );
  }
  // Overlapping crumb + mound deduplication (Tokyo cell 8658): one burst, four sugar-gold glints, four bubbles — no duplication.
  {
    await freshCity(page, 'world_3');
    const tokSpot = await q2(page, () => {
      const g = window.__MOUTHLIFE_QUEST__.densityGrid();
      const gx = 8658 % g.gridW;
      const gz = Math.floor(8658 / g.gridW);
      return { x: (gx + 0.5) * g.cellSize, z: (gz + 0.5) * g.cellSize };
    });
    await pinnedAtClock(page, CAB_HEAD, { x: tokSpot.x - 1.2, z: tokSpot.z, heading: 0 }, T);
    const psO = await propState(page);
    const msO = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState);
    const over = psO.crumbs.find((k) => k.cell === 8658) ?? null;
    const bothShown = !!over && msO.drawn.some((m) => m.cell === 8658);
    let overRes = null;
    if (over) {
      const popsBefore = psO.crumbPops;
      await q2(page, () => {
        const q = window.__MOUTHLIFE_QUEST__;
        q.clearBurstLog();
        q.holdSim(false);
        window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 1);
      });
      await until(async () => (await propState(page)).crumbPops > popsBefore, 6000);
      const burstsAt = await q2(page, ({ x, z }) => {
        window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 0);
        const q = window.__MOUTHLIFE_QUEST__;
        q.holdSim(true);
        return q.burstEventsNear(x, z, 0.15);
      }, over);
      await pinClock(page, T + 0.25);
      const psAfter = await propState(page);
      const msAfter = await q2(page, () => window.__MOUTHLIFE_QUEST__.moteState);
      const crumbGlints = psAfter.stars.filter((s) => s.group === 'glint' && s.owner === over.id);
      const dupMoundGlints = psAfter.stars.filter((s) => s.group === 'glint' && s.owner === 'mound-8658');
      const cellBubbles = msAfter.points.filter((p) => p.kind === 'bubble' && flatDist(p, over) <= 0.45);
      overRes = { burstsAt, crumbGlints, dupMoundGlints, cellBubbles, owner: over.id };
    }
    check(
      `${label}: an overlapping crumb+mound cell (Tokyo 8658) emits exactly one sugar-gold burst, four crumb glints and four bubbles (no duplication)`,
      bothShown && !!overRes && overRes.burstsAt.length === 1 && overRes.burstsAt[0].colorHex === 0xffe588 && overRes.crumbGlints.length === 4 && overRes.dupMoundGlints.length === 0 && overRes.cellBubbles.length === 4,
      overRes ? `bothShown ${bothShown}; bursts ${JSON.stringify(overRes.burstsAt)}; crumb glints ${overRes.crumbGlints.length}, dup mound glints ${overRes.dupMoundGlints.length}; bubbles ${overRes.cellBubbles.length}` : 'Tokyo cell 8658 crumb not found',
    );
  }
  await freshCity(page, 'world_1');
  await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.08 }, { ...pick.from, heading: heading(pick.from, c) }, T);
  // Range exit: a drawn crumb's cell wiped in the same frame the cab leaves its range: no pop.
  const st2 = await propState(page);
  const other = st2.crumbs.find((x) => x.id !== c.id);
  const pops1 = st2.crumbPops;
  if (other) {
    await q2(page, ({ cell }) => {
      const q = window.__MOUTHLIFE_QUEST__;
      q.setPlaqueCell(cell, 0);
      q.placeCab(60, 16, 0);
    }, { cell: other.cell });
    await xrFrames(page, 4);
  }
  const pops2 = (await propState(page)).crumbPops;
  // City replacement: crumbs drawn, the city changed: no pop.
  await freshCity(page, 'world_1');
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  const drawn = (await propState(page)).crumbs.length;
  const pops3 = (await propState(page)).crumbPops;
  await pickCity(page, 'world_3');
  await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) === 'world_3', 5000);
  await xrFrames(page, 8);
  const pops4 = (await propState(page)).crumbPops;
  check(`${label}: leaving a crumb's range as it is cleaned, and replacing the city, pop nothing`, !!other && pops2 === pops1 && drawn > 0 && pops4 === pops3, `range exit ${pops1} -> ${pops2}; city change with ${drawn} crumbs drawn ${pops3} -> ${pops4}`);

  // Crumb size: a drawn crumb 6 m ahead, its own pixels (crumbs on against off).
  await freshCity(page, 'world_1');
  const st3 = await propState(page);
  const sizes = [];
  for (const k of st3.crumbs.slice(0, 6)) {
    const from = { x: k.x - 6, z: k.z };
    await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.15 }, { ...from, heading: 0 });
    if (!(await propState(page)).crumbs.some((x) => x.id === k.id)) continue;
    const p = (await eyePx(page, [k]))[0];
    if (!p.inView) continue;
    const on = await shotAfter(page, `g3-crumb-6m-${k.id}`);
    const off = await shotAfter(page, `g3-crumb-6m-${k.id}-off`, () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Crumbs', true));
    await layerOn(page, 'g3Crumbs', true);
    const b = blobsOf(changeMask(on, off, box(p, 30), 30)).sort((a, q) => q.n - a.n)[0];
    if (b) sizes.push({ id: k.id, kind: k.kind, h: b.y1 - b.y0, w: b.x1 - b.x0 });
    if (sizes.length >= 3) break;
  }
  await unpin(page);
  check(`${label}: a crumb 6 m away stands at least ${CRUMB_MIN_PX} px tall`, sizes.length >= 2 && sizes.every((s) => s.h >= CRUMB_MIN_PX), sizes.map((s) => `${s.id} (${s.kind}) ${s.w} x ${s.h} px`).join('; ') || 'none measured');

  // Contact shadows: the ring round a lamp's foot is darker with them, at two head heights (no z-fighting: every ring pixel darker, both times).
  const lamp = st3.lamps.slice().sort((a, b) => flatDist(a.bulb, TORONTO_START) - flatDist(b.bulb, TORONTO_START))[0];
  const shares = [];
  for (const [n, h] of [['seat', { ...CAB_HEAD, y: CAB_HEAD.y + SIT_UP_M - 0.07, pitch: -0.3 }], ['raised', { ...CAB_HEAD, y: CAB_HEAD.y + SIT_UP_M, pitch: -0.3 }]]) {
    const from = { x: lamp.bulb.x - 4, z: lamp.bulb.z };
    await pinnedAtClock(page, h, { ...from, heading: 0 });
    await quietStreet(page, true);
    const on = await shotAfter(page, `g3-shadow-${n}-on`);
    const off = await shotAfter(page, `g3-shadow-${n}-off`, () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Shadows', true));
    await layerOn(page, 'g3Shadows', true);
    // The ring: ground points 0.32-0.45 m out from the foot, all round (the pole itself excluded).
    const ring = [];
    for (let a = 0; a < 16; a++) for (const r of [0.32, 0.4]) ring.push(await surface(page, lamp.bulb.x + Math.cos((a * Math.PI) / 8) * r, lamp.bulb.z + Math.sin((a * Math.PI) / 8) * r, 0.005));
    const rp = (await eyePx(page, ring)).filter((p) => p.inView);
    const hits = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), ring);
    let darker = 0;
    let n2 = 0;
    rp.forEach((p, i) => {
      if (hits[i] && hits[i].gap > 0.05) return;
      const k = (Math.floor(p.y) * on.w + Math.floor(p.x)) * 4;
      n2++;
      if (lumAt(on, k) < lumAt(off, k) - 1) darker++;
    });
    shares.push({ n, share: n2 ? darker / n2 : 0, n2 });
  }
  await quietStreet(page, false);
  await unpin(page);
  check(`${label}: a lamp's contact shadow darkens the ring round its foot (at least ${SHADOW_RING_SHARE * 100}% of ring pixels, at two head heights, so no z-fighting)`, shares.every((s) => s.n2 >= 10 && s.share >= SHADOW_RING_SHARE), shares.map((s) => `${s.n}: ${(s.share * 100).toFixed(0)}% of ${s.n2}`).join('; '));
}

/** The pool's pinned renders (A 'g2', B 'ambient', C 'pool', plus optional 'control' without boom lift or ambient) at one frozen pose. */
async function poolRenders(page, name, looks = ['g2', 'ambient', 'pool']) {
  const out = {};
  for (const look of looks) out[look] = await shotAfter(page, `g3-pool-${name}-${look}`, (look) => window.__MOUTHLIFE_QUEST__.lightPoolLook(look), look);
  return out;
}

async function poolChecks(page, label) {
  await freshCity(page, 'world_1');
  const grid = await q2(page, () => window.__MOUTHLIFE_QUEST__.densityGrid());
  const paintable = (x, z) => x >= 0 && z >= 0 && x < grid.gridW * grid.cellSize && z < grid.gridH * grid.cellSize && grid.paintable[Math.floor(z / grid.cellSize) * grid.gridW + Math.floor(x / grid.cellSize)] === 1;
  const seat = { x: TORONTO_START.x, z: TORONTO_START.z, heading: 0 };
  const head = { ...CAB_HEAD, y: CAB_HEAD.y + SIT_UP_M, pitch: -0.45 };
  const at = (h, d, l) => ({ x: seat.x + Math.cos(h) * d - Math.sin(h) * l, z: seat.z + Math.sin(h) * d + Math.cos(h) * l });
  await setSeatedControllers(page);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(true));
  await pinnedAtClock(page, head, seat);
  await quietStreet(page, true);
  // Hide props, tufts, mounds, wake rings and the depthTest:false dash cards so enamel luminance is read directly without overlays.
  const poolHidden = ['g3Crumbs', 'g3Shadows', 'g3Batch', 'g3Bulbs', 'tufts', 'wakeRings', 'mounds', 'dash'];
  for (const n of poolHidden) await layerOn(page, n, false);
  const r0 = await poolRenders(page, 'east', ['ambient', 'pool']);
  // Inside the pool 3-6 m ahead: a lobe's middle (the lobes stand ±0.45 m across) or between them, where
  // they overlap (at 4 m the two together still give about 0.8 of one lobe's peak), the first box that
  // neither the boom nor the binnacle strut hides; and the street 2.6 m out either side.
  const lobeBox = async (h) => {
    let first = null;
    for (const [d, l] of [[4, -0.45], [4, 0.45], [4.5, 0], [3, 0], [4, 0], [5, -0.45], [5, 0.45], [4, -0.7], [4, 0.7], [3.5, -0.45], [3.5, 0.45], [5, 0], [6, -0.45], [6, 0.45], [6, 0]]) {
      const b = await groundBox(page, ...Object.values(at(h, d, l)), 0.15);
      first ??= b;
      if (b.inView && !b.hidden) return { ...b, d, l };
    }
    return first;
  };
  const centre = await lobeBox(0);
  const sides = [await groundBox(page, ...Object.values(at(0, 4, 2.6)), 0.15), await groundBox(page, ...Object.values(at(0, 4, -2.6)), 0.15)];
  const ratio = (A, B, r) => lumIn(A, r) / Math.max(1, lumIn(B, r));
  const cLift = ratio(r0.pool, r0.ambient, centre);
  const sLift = sides.map((s) => ratio(r0.pool, r0.ambient, s));
  check(
    `${label}: the light pool (C against B, wiped enamel): the pool 3-6 m ahead (within 0.7 m of a lobe's middle) lifts by ${POOL_LIFT.centre}x or more, the street 2.6 m out by ${POOL_LIFT.side}x at most`,
    !centre.hidden && sides.every((s) => !s.hidden) && cLift >= POOL_LIFT.centre && sLift.every((v) => v <= POOL_LIFT.side),
    `lobe at ${centre.d} m, ${centre.l} m across: ${cLift.toFixed(3)}${centre.hidden ? ' (HIDDEN by ' + centre.name + ')' : ''}; sides ${sLift.map((v) => v.toFixed(3)).join(', ')}${sides.some((s) => s.hidden) ? ' (HIDDEN by ' + sides.map((s) => (s.hidden ? s.name : 'ok')).join(', ') + ')' : ''}`,
  );
  // B against the control (the cab's street without the ambient change): cooler and about 10% dimmer across the street. And
  // A against the control: the original boom headlamp's lift is suppressed inside its footprint. Measured on the plaque, which is
  // the same film in all three: the clean street is a pearl lit by its own sky (QUEST_STREET_PEARL), which A has not.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(false));
  await xrFrames(page, 3);
  const film = await poolRenders(page, 'film', ['g2', 'control', 'ambient']);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(true));
  await xrFrames(page, 3);
  const wide = { x0: 0, y0: VIEWPORT.height * 0.55, x1: VIEWPORT.width, y1: VIEWPORT.height };
  const amb = ratio(film.ambient, film.control, sides[0]);
  const mA = meanIn(film.control, sides[0]);
  const mB = meanIn(film.ambient, sides[0]);
  const coolerB = mB[2] / Math.max(1, mB[0]) > mA[2] / Math.max(1, mA[0]);
  const ab = diffIn(film.control, film.ambient, wide, 6).count;
  // Original boom headlamp sits 0.95 m ahead of probe (3.4 m radius): sample an unobstructed spot within 3.6 m of it (beside the nose or right ahead).
  let boomBox = null;
  for (const [d, l] of [[2.6, -1.2], [2.6, 1.2], [2.8, -1.1], [2.8, 1.1], [3.0, -1.0], [3.0, 1.0], [3.2, -0.9], [3.2, 0.9], [3.5, 0], [4.0, 0], [4.5, 0]]) {
    const b = await groundBox(page, ...Object.values(at(0, d, l)), 0.15);
    if (b.inView && !b.hidden) {
      boomBox = { ...b, d, l };
      break;
    }
  }
  const boomCtrl = boomBox ? ratio(film.control, film.g2, boomBox) : 1;
  const sideCtrl = ratio(film.control, film.g2, sides[0]);
  const boomSuppressed = !!boomBox && boomCtrl <= 0.97 && boomCtrl <= sideCtrl - 0.02;
  check(
    `${label}: B against A: the cab street is ${POOL_AMBIENT[0]}-${POOL_AMBIENT[1]} as bright off the pool and cooler (blue over red up), and the old boom headlamp lift is suppressed`,
    amb >= POOL_AMBIENT[0] && amb <= POOL_AMBIENT[1] && coolerB && ab > 1000 && boomSuppressed,
    `side ratio ${amb.toFixed(3)}; boom footprint (${boomBox ? `${boomBox.d}m,${boomBox.l}m` : 'none'}) control/A ${boomCtrl.toFixed(3)}, beside it ${sideCtrl.toFixed(3)}; blue/red ${(mA[2] / mA[0]).toFixed(3)} -> ${(mB[2] / mB[0]).toFixed(3)}; ${ab} px changed by 6+ below the horizon`,
  );
  // A 90-degree snap with the boom fixed: from (7.5, 11) where both east (0) and south (+PI/2) rise onto the
  // north-facing (unclipped) flank of the incisor crown above the binnacle, snap the cab south while keeping
  // the probe (and its boom headlamp) facing east.
  const snapSeat = { x: 7.5, z: 11 };
  const snapAt = (h, d, l) => ({ x: snapSeat.x + Math.cos(h) * d - Math.sin(h) * l, z: snapSeat.z + Math.sin(h) * d + Math.cos(h) * l });
  await q2(page, ({ x, z }) => {
    const q = window.__MOUTHLIFE_QUEST__;
    q.placeCab(x, z, Math.PI / 2);
    q.placeProbe(x, z, 0);
  }, snapSeat);
  await xrFrames(page, 4);
  const facing = (await sim(page)).probe.facing;
  const r1 = await poolRenders(page, 'snapped');
  const snapLobeBox = async (h) => {
    let first = null;
    for (const [d, l] of [[4, -0.45], [4, 0.45], [4.5, 0], [4, 0], [5, -0.45], [5, 0.45], [3.5, -0.45], [3.5, 0.45], [5, 0], [6, -0.45], [6, 0.45], [6, 0]]) {
      const b = await groundBox(page, ...Object.values(snapAt(h, d, l)), 0.15);
      first ??= { ...b, d, l };
      if (b.inView && !b.hidden) return { ...b, d, l };
    }
    return first;
  };
  const newC = await snapLobeBox(Math.PI / 2);
  const nLift = ratio(r1.pool, r1.ambient, newC);
  // Turn the head 90 degrees left (facing east, along the fixed boom) to prove the boom's direction does NOT lift.
  await setHead(page, { ...head, yaw: Math.PI / 2 });
  const r1Boom = await poolRenders(page, 'snapped-boom');
  const oldC = await snapLobeBox(0);
  const oLift = oldC.inView ? ratio(r1Boom.pool, r1Boom.ambient, oldC) : 99;
  await setHead(page, head);
  check(
    `${label}: after a 90-degree snap with the boom fixed (probe still facing east), the pool follows the cab's seat and heading: its new middle lifts ${POOL_LIFT.centre}x or more, the boom's direction does not`,
    Math.abs(facing) < 1e-6 && !newC.hidden && nLift >= POOL_LIFT.centre && oldC.inView && !oldC.hidden && oLift <= POOL_LIFT.side,
    `probe facing ${facing.toFixed(3)}; new middle (${newC.d}m,${newC.l}m${newC.hidden ? ' HIDDEN:' + newC.name : ''}) ${nLift.toFixed(3)}; east box (${oldC.d}m,${oldC.l}m${oldC.hidden ? ' HIDDEN:' + oldC.name : ''}) ${oldC.inView ? oLift.toFixed(3) : 'out of view'}`,
  );
  await seatAt(page, seat.x, seat.z, seat.heading);
  // The rebound: off-axis boxes at 4, 13 and 20 m, C over A, wiped and dirty enamel.
  // An off-axis line whose ground at 4, 13 and 20 m is paintable and seen from the seat (nothing in front of it):
  // from east-of-middle looking west along the southern street, well off-axis (2.5-3.5 m) so neither the pool nor the old boom headlamp hits 4 m.
  const rb = REBOUND_SEAT;
  const atR = (d, l) => ({ x: rb.x + Math.cos(rb.heading) * d - Math.sin(rb.heading) * l, z: rb.z + Math.sin(rb.heading) * d + Math.cos(rb.heading) * l });
  await seatAt(page, rb.x, rb.z, rb.heading);
  await setHead(page, { ...CAB_HEAD, pitch: -0.15 });
  let lateral = null;
  for (const l of [-2.2, -2.5, -2.0, 2.2, 2.5, 2.0, -2.8, 2.8]) {
    if (![4, 13, 20].every((d) => paintable(atR(d, l).x, atR(d, l).z))) continue;
    const pts = await Promise.all([4, 13, 20].map((d) => surface(page, atR(d, l).x, atR(d, l).z, 0.01)));
    const hs = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), pts);
    const ps = await eyePx(page, pts);
    if (hs.every((h) => !(h && h.gap > 0.05)) && ps.every((p) => p.inView)) {
      lateral = l;
      break;
    }
  }
  const rebound = [];
  for (const [enamel, cleared] of [['wiped', true], ['dirty', false]]) {
    await q2(page, (c) => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(c), cleared);
    await xrFrames(page, 3);
    // Compare C ('pool') against matched un-dimmed 'control' (same material/slope, boom lift suppressed, no ambient dim)
    // so the old boom headlamp's inverse-square falloff at 4 m does not mask whether the cab ambient rebounds at 13-20 m.
    const r = await poolRenders(page, `rebound-${enamel}`, ['control', 'pool']);
    const vals = [];
    for (const d of [4, 13, 20]) {
      const b = await groundBox(page, ...Object.values(atR(d, lateral ?? -2.2)), 0.25);
      vals.push({ d, v: ratio(r.pool, r.control, b), hidden: b.hidden || !b.inView });
    }
    rebound.push({ enamel, vals });
  }
  check(
    `${label}: no rebound: off-axis at 4, 13 and 20 m, the street's ambient change (C over matched no-boom control) never rises with distance by more than ${POOL_REBOUND_SLACK}, wiped and dirty`,
    lateral !== null && rebound.every((r) => r.vals.every((v) => !v.hidden) && r.vals[1].v <= r.vals[0].v + POOL_REBOUND_SLACK && r.vals[2].v <= r.vals[1].v + POOL_REBOUND_SLACK),
    `lateral ${lateral} m; ` + rebound.map((r) => `${r.enamel}: ${r.vals.map((v) => `${v.d} m ${v.v.toFixed(3)}${v.hidden ? ' HIDDEN' : ''}`).join(', ')}`).join('; '),
  );
  // Detail off keeps the accepted path: all four looks match exactly.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(true));
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ detail: 0 }));
  await xrFrames(page, 4);
  const r2 = await poolRenders(page, 'detail-off', ['g2', 'control', 'ambient', 'pool']);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ detail: 1 }));
  const offDiff = Math.max(diffIn(r2.g2, r2.pool, wholeOf(r2.g2), 1).max, diffIn(r2.g2, r2.ambient, wholeOf(r2.g2), 1).max, diffIn(r2.g2, r2.control, wholeOf(r2.g2), 1).max);
  check(`${label}: with the cab's detail off the street takes its accepted path: A, B and C are the same picture`, offDiff === 0, `max channel-sum change ${offDiff}`);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.lightPoolLook('pool'));
  for (const n of poolHidden) await layerOn(page, n, true);
  await quietStreet(page, false);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(false));
  await unpin(page);
  // The table: the pool's looks do not reach it.
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'table', 3000);
  await xrFrames(page, 30);
  const rel = await freezeFrame(page);
  const tPool = await shotAfter(page, 'g3-table-pool');
  const tG2 = await shotAfter(page, 'g3-table-g2', () => window.__MOUTHLIFE_QUEST__.lightPoolLook('g2'));
  const tQuiet = await shotAfter(page, 'g3-table-plaque-loud', () => window.__MOUTHLIFE_QUEST__.quietPlaqueLook(false));
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.lightPoolLook('pool');
    window.__MOUTHLIFE_QUEST__.quietPlaqueLook(true);
  });
  const mState = await q2(page, () => window.__MOUTHLIFE_QUEST__.moteState);
  const pState = await propState(page);
  await rel();
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'cab', 3000);
  await xrFrames(page, 10);
  const tDiff = Math.max(diffIn(tPool, tG2, wholeOf(tPool), 1).max, diffIn(tPool, tQuiet, wholeOf(tPool), 1).max);
  check(`${label}: at the table the light pool and the quieter plaque change nothing, and the props and motes are not drawn`, tDiff === 0 && !mState.shown && !pState.shown, `max change ${tDiff}; motes shown ${mState.shown}; props shown ${pState.shown}`);
}

async function plaqueChecks(page, label) {
  // Full plaque (a fixture: the cells of a strip ahead set to density 1, the sim held) is quieter near the
  // seat, fading out through the 5-12 m band; measured on ground boxes in the strip, quiet against loud.
  // The seat: the nearest to the run's start whose strip (1.5-12 m ahead, 1.75 m either side) is all
  // paintable street and whose boxes are seen (two or more at each distance, nothing in front: a start's
  // own street has the boom, crowns and germs on it), the near boxes from a lower look, the far ones
  // from a higher one (the dash stands in front of 8-11.5 m at the lower look).
  const rows = [];
  const PLAQUE_D = [3, 4.5, 8, 11.5];
  const PLAQUE_L = [-1.5, -1, 1, 1.5];
  const PLAQUE_PITCH = (d) => (d <= 4.5 ? -0.3 : -0.12);
  for (const city of ['world_1', 'world_5']) {
    await freshCity(page, city);
    const s = await sim(page);
    const grid = await q2(page, () => window.__MOUTHLIFE_QUEST__.densityGrid());
    const cu = await q2(page, () => window.__MOUTHLIFE_QUEST__.closeUpState);
    const gw = grid.gridW * grid.cellSize;
    const gh = grid.gridH * grid.cellSize;
    const paintable = (x, z) => x >= 0 && z >= 0 && x < gw && z < gh && grid.paintable[Math.floor(z / grid.cellSize) * grid.gridW + Math.floor(x / grid.cellSize)] === 1;
    // Stay off Aurora's EPS domes (their rigid blue armor covers the plaque under them).
    const clearOfDomes = (x, z) => cu.domes.every((dome) => Math.hypot(x - dome.cx, z - dome.cz) > dome.radius + 1.0);
    const cands = [];
    for (let x = 1; x < gw; x += 1) for (let z = 1; z < gh; z += 1) for (const h of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const fw = { x: Math.cos(h), z: Math.sin(h) };
      let ok = paintable(x, z);
      for (let d = 1.5; d <= 12 && ok; d += 0.5) for (let l = -1.75; l <= 1.75 && ok; l += 0.5) {
        const px = x + fw.x * d - fw.z * l;
        const pz = z + fw.z * d + fw.x * l;
        if (!paintable(px, pz) || !clearOfDomes(px, pz)) ok = false;
      }
      if (ok) cands.push({ x, z, heading: h, dist: Math.hypot(x - s.probe.x, z - s.probe.z) });
    }
    cands.sort((p, q) => p.dist - q.dist);
    // Spread tries across distinct spots (>= 2.5 m apart per heading) so a steep hill near spawn doesn't consume all 40 tries.
    const spread = [];
    for (const c of cands) {
      if (!spread.some((k) => k.heading === c.heading && Math.hypot(k.x - c.x, k.z - c.z) < 2.5)) spread.push(c);
    }
    const plaqueHidden = ['g3Crumbs', 'g3Shadows', 'g3Batch', 'g3Bulbs', 'mounds', 'wakeRings', 'dash', 'springInst', 'domes', 'siteInst', 'siteHaloInst', 'sucroseInst'];
    for (const n of plaqueHidden) await layerOn(page, n, false);
    let seat = null;
    for (const c of spread.slice(0, 40)) {
      const fw = { x: Math.cos(c.heading), z: Math.sin(c.heading) };
      const seen = new Map();
      for (const pitch of [-0.3, -0.12]) {
        await pinnedAtClock(page, { ...CAB_HEAD, pitch }, c);
        const spots = PLAQUE_D.filter((d) => PLAQUE_PITCH(d) === pitch).flatMap((d) => PLAQUE_L.map((l) => ({ d, l })));
        const pts = [];
        for (const q of spots) pts.push(await surface(page, c.x + fw.x * q.d - fw.z * q.l, c.z + fw.z * q.d + fw.x * q.l, 0.01));
        const hs = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), pts);
        const ps = await eyePx(page, pts);
        spots.forEach((q, k) => seen.set(q.d, (seen.get(q.d) ?? 0) + (ps[k].inView && !(hs[k] && hs[k].gap > 0.05) ? 1 : 0)));
      }
      if (PLAQUE_D.every((d) => (seen.get(d) ?? 0) >= 2)) {
        seat = c;
        break;
      }
    }
    if (!seat) {
      for (const n of plaqueHidden) await layerOn(page, n, true);
      await unpin(page);
      rows.push({ city, drops: PLAQUE_D.map((d) => ({ d, drop: NaN })), seat: null });
      continue;
    }
    const fw = { x: Math.cos(seat.heading), z: Math.sin(seat.heading) };
    const rt = { x: -fw.z, z: fw.x };
    await q2(page, ({ seat, fw, rt }) => {
      const q = window.__MOUTHLIFE_QUEST__;
      const g = q.densityGrid();
      for (let d = 1.5; d <= 14; d += g.cellSize / 2) {
        for (let l = -2.4; l <= 2.4; l += g.cellSize / 2) {
          const x = seat.x + fw.x * d + rt.x * l;
          const z = seat.z + fw.z * d + rt.z * l;
          const gx = Math.floor(x / g.cellSize);
          const gz = Math.floor(z / g.cellSize);
          if (gx >= 0 && gz >= 0 && gx < g.gridW && gz < g.gridH) q.setPlaqueCell(gz * g.gridW + gx, 1);
        }
      }
    }, { seat, fw, rt });
    const drops = [];
    for (const pitch of [-0.3, -0.12]) {
      await pinnedAtClock(page, { ...CAB_HEAD, pitch }, seat);
      await quietStreet(page, true);
      const tag = pitch === -0.3 ? 'near' : 'far';
      const on = await shotAfter(page, `g3-plaque-${city}-${tag}-quiet`);
      const off = await shotAfter(page, `g3-plaque-${city}-${tag}-loud`, () => window.__MOUTHLIFE_QUEST__.quietPlaqueLook(false));
      await q2(page, () => window.__MOUTHLIFE_QUEST__.quietPlaqueLook(true));
      for (const d of PLAQUE_D.filter((d) => PLAQUE_PITCH(d) === pitch)) {
        const vals = [];
        for (const l of PLAQUE_L) {
          const b = await groundBox(page, seat.x + fw.x * d + rt.x * l, seat.z + fw.z * d + rt.z * l, 0.2);
          if (b.inView && !b.hidden) vals.push(1 - lumIn(on, b) / Math.max(1, lumIn(off, b)));
        }
        drops.push({ d, drop: vals.length ? vals.reduce((t, v) => t + v, 0) / vals.length : NaN });
      }
      await quietStreet(page, false);
    }
    for (const n of plaqueHidden) await layerOn(page, n, true);
    await unpin(page);
    rows.push({ city, drops, seat });
  }
  const near = (r) => r.drops.filter((x) => x.d <= 4.5);
  check(
    `${label}: the quieter dense plaque darkens full plaque near the seat by ${QUIET_DROP[0] * 100}-${QUIET_DROP[1] * 100}% and falls off measurably at 8 m and again to <=2% at 11.5 m, in Toronto and Aurora`,
    rows.every((r) => near(r).every((x) => x.drop >= QUIET_DROP[0] && x.drop <= QUIET_DROP[1]) && r.drops[2].drop <= Math.max(r.drops[0].drop, r.drops[1].drop) - 0.04 && r.drops[2].drop < r.drops[1].drop && r.drops[3].drop <= r.drops[2].drop - 0.02 && r.drops[3].drop <= 0.02),
    rows.map((r) => `${r.city}${r.seat ? ` from (${r.seat.x}, ${r.seat.z}) heading ${r.seat.heading.toFixed(2)}` : ' (no clear strip found)'}: ${r.drops.map((x) => `${x.d} m ${Number.isNaN(x.drop) ? 'unseen' : (x.drop * 100).toFixed(1) + '%'}`).join(', ')}`).join('; '),
  );
  // Colony rims against their surround: the cab's colony rings (their own pixels, rings on against off)
  // against the ground just outside them, quiet against loud, from a seat 5 m beyond the rim.
  const rims = [];
  for (const city of ['world_1', 'world_5']) {
    await freshCity(page, city);
    const s = await sim(page);
    await seatAt(page, s.probe.x, s.probe.z, s.probe.facing);
    await xrFrames(page, 4);
    const rg = await q2(page, () => window.__MOUTHLIFE_QUEST__.densityGrid());
    const onBoard = (p) => p.x >= 0.5 && p.z >= 0.5 && p.x <= rg.gridW * rg.cellSize - 0.5 && p.z <= rg.gridH * rg.cellSize - 0.5;
    // The nearest colony's rim (its ring, or Aurora's dome) that shows from 5 m beyond it: seen from the
    // start's side first, then from the other sides, at a lower and then a higher look (a dome's shell
    // stands up from the street; from some sides a nearer dome or crown is in front of it).
    const cu = await q2(page, () => window.__MOUTHLIFE_QUEST__.closeUpState);
    const rims0 = [...cu.rings.map((r, index) => ({ ...r, layer: 'rings', index })), ...cu.domes.map((d, index) => ({ x: d.cx, z: d.cz, radius: d.radius, layer: 'domes', index }))];
    const nearest = rims0.sort((p, q) => flatDist(p, s.probe) - flatDist(q, s.probe)).slice(0, 3);
    let found = null;
    for (const ring of nearest) {
      const toStart = Math.atan2(s.probe.z - ring.z, s.probe.x - ring.x);
      for (const back of [toStart, toStart + Math.PI / 2, toStart - Math.PI / 2, toStart + Math.PI]) {
        for (const pitch of [-0.4, -0.15]) {
          const from = { x: ring.x + Math.cos(back) * (ring.radius + 5), z: ring.z + Math.sin(back) * (ring.radius + 5) };
          if (!onBoard(from)) continue;
          // Angle the cab 0.42 rad right and look 0.42 rad left through the open windshield past the binnacle housing
          // so the entire colony ring and its surrounding plaque are read directly instead of clipped by the binnacle.
          await pinnedAtClock(page, { ...CAB_HEAD, pitch, yaw: 0.42 }, { ...from, heading: heading(from, ring) + 0.42 });
          await quietStreet(page, true);
          await layerOn(page, 'dash', false);
          await layerOn(page, 'wakeRings', false);
          const qOn = await shotAfter(page, `g3-rim-${city}-quiet`);
          // Toggle ONLY the single selected ring/dome instance (never the whole rings/domes batch).
          const qOff = await shotAfter(page, `g3-rim-${city}-quiet-no-rim`, ({ layer, index }) => window.__MOUTHLIFE_QUEST__.hideRim(layer, index, true), { layer: ring.layer, index: ring.index });
          await q2(page, ({ layer, index }) => window.__MOUTHLIFE_QUEST__.hideRim(layer, index, false), { layer: ring.layer, index: ring.index });
          await xrFrames(page, 2);
          // Restrict measurement strictly to the named ring/dome's own projected bounding box so no other colony can satisfy the mask.
          const rimPts = [];
          for (let k = 0; k < 8; k++) {
            const a = (k / 8) * Math.PI * 2;
            rimPts.push(await surface(page, ring.x + Math.cos(a) * ring.radius, ring.z + Math.sin(a) * ring.radius, 0.05));
          }
          if (ring.layer === 'domes') rimPts.push(await surface(page, ring.x, ring.z, ring.radius));
          const ringRect = await eyeBox(page, rimPts, -14);
          const clippedRect = {
            x0: Math.max(0, Math.floor(ringRect.x0)),
            y0: Math.max(Math.floor(qOn.h * 0.4), Math.floor(ringRect.y0)),
            x1: Math.min(qOn.w, Math.ceil(ringRect.x1)),
            y1: Math.min(qOn.h, Math.ceil(ringRect.y1)),
          };
          const mask = changeMask(qOn, qOff, clippedRect, 40);
          if (mask.n >= 40) {
            found = { ring, from, pitch, qOn, mask, rect: clippedRect };
            break;
          }
          await layerOn(page, 'dash', true);
          await layerOn(page, 'wakeRings', true);
          await quietStreet(page, false);
        }
        if (found) break;
      }
      if (found) break;
    }
    if (!found) {
      await unpin(page);
      rims.push({ city, n: 0 });
      continue;
    }
    const { ring, qOn, mask } = found;
    const lOn = await shotAfter(page, `g3-rim-${city}-loud`, () => window.__MOUTHLIFE_QUEST__.quietPlaqueLook(false));
    await q2(page, () => window.__MOUTHLIFE_QUEST__.quietPlaqueLook(true));
    await layerOn(page, 'dash', true);
    await layerOn(page, 'wakeRings', true);
    await quietStreet(page, false);
    await unpin(page);
    // Ring pixels, and the surround: within 6 px of a ring pixel, not a ring pixel, in the lower half.
    const W = qOn.w;
    const ringPx = [];
    const around = [];
    for (let k = 0; k < mask.m.length; k++) {
      if (mask.m[k]) {
        ringPx.push(k * 4);
        continue;
      }
      const x = k % W;
      const y = (k - x) / W;
      if (y < qOn.h * 0.4) continue;
      let close = false;
      for (let dy = -6; dy <= 6 && !close; dy += 3) for (let dx = -6; dx <= 6 && !close; dx += 3) if (mask.m[(y + dy) * W + x + dx]) close = true;
      if (close) around.push(k * 4);
    }
    const mean = (img, ps) => ps.reduce((t, i) => t + lumAt(img, i), 0) / Math.max(1, ps.length);
    rims.push({ city, layer: ring.layer, from: found.from, pitch: found.pitch, n: ringPx.length, quiet: Math.abs(mean(qOn, ringPx) - mean(qOn, around)), loud: Math.abs(mean(lOn, ringPx) - mean(lOn, around)) });
  }
  check(
    `${label}: a colony's rim (its ring, or Aurora's dome) stands out more against the street round it with the quieter plaque, in Toronto and Aurora`,
    rims.every((r) => r.n >= 40 && r.quiet > r.loud),
    rims.map((r) => (r.n ? `${r.city}: ${r.n} px of its ${r.layer === 'domes' ? 'dome' : 'ring'} from (${r.from.x.toFixed(1)}, ${r.from.z.toFixed(1)}) at pitch ${r.pitch}, contrast ${r.loud.toFixed(1)} -> ${r.quiet.toFixed(1)}` : `${r.city}: no ring`)).join('; '),
  );
  // Wiped enamel: the quieter plaque changes nothing.
  await freshCity(page, 'world_1');
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(true));
  await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.4 }, { x: TORONTO_START.x, z: TORONTO_START.z, heading: 0 });
  await quietStreet(page, true);
  const wOn = await shotAfter(page, 'g3-plaque-wiped-quiet');
  const wOff = await shotAfter(page, 'g3-plaque-wiped-loud', () => window.__MOUTHLIFE_QUEST__.quietPlaqueLook(false));
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.quietPlaqueLook(true);
    window.__MOUTHLIFE_QUEST__.setPlaqueCleared(false);
  });
  await quietStreet(page, false);
  await unpin(page);
  const wDiff = diffIn(wOn, wOff, wholeOf(wOn), 1).max;
  check(`${label}: on wiped enamel the quieter plaque changes nothing (only the plaque change toggled)`, wDiff === 0, `max change ${wDiff}`);
}

/**
 * The far mounds' checker energy in a far kerb band: over the pixels round each far mound that the
 * mounds change (on against off), the mean of each pixel's checker step (where the mounds' change there
 * stands above or below all four neighbours', the smallest of those four steps; else 0).
 * Old hooks only (moundState, hideLayer('mounds')), so the same code measures the G2 head.
 */
async function moundFarEnergy(page, name, pose, head) {
  await pinnedAtClock(page, head, pose);
  const ms = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState);
  const seat = { x: pose.x, z: pose.z };
  const far = ms.drawn.map((m) => ({ ...m, d: flatDist(m, seat) })).sort((a, b) => b.d - a.d);
  const edge = far[0]?.d ?? 0;
  const band = far.filter((m) => m.d >= edge * 0.8);
  const on = await shotAfter(page, `g3-mounds-${name}-on`);
  const off = await shotAfter(page, `g3-mounds-${name}-off`, () => window.__MOUTHLIFE_QUEST__.hideLayer('mounds', true));
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('mounds', false));
  const pts = await Promise.all(band.map((m) => surface(page, m.x, m.z, 0.05)));
  const px = await eyePx(page, pts);
  const per = [];
  band.forEach((m, k) => {
    const p = px[k];
    if (!p.inView) return;
    let e = 0;
    let n = 0;
    const row = on.w * 4;
    eachPx(on, box(p, 6), (x, y, i) => {
      if (x < 1 || y < 1 || x >= on.w - 1 || y >= on.h - 1) return;
      const dl = (j) => lumAt(on, j) - lumAt(off, j);
      const c = dl(i);
      const nb = [dl(i - 4), dl(i + 4), dl(i - row), dl(i + row)];
      if (Math.abs(c) < 2 && nb.every((v) => Math.abs(v) < 2)) return;
      n++;
      // A checker pixel: above (or below) all four neighbours; its energy is the smallest of the four steps.
      const steps = nb.map((v) => c - v);
      if (steps.every((v) => v > 0) || steps.every((v) => v < 0)) e += Math.min(...steps.map(Math.abs));
    });
    if (n >= 4) per.push({ cell: m.cell, d: m.d, energy: e / n, n });
  });
  await unpin(page);
  return { name, count: ms.count, edge, band: band.length, per, mean: per.length ? per.reduce((t, v) => t + v.energy, 0) / per.length : 0 };
}

/**
 * The far mound poses, both at Toronto's western start edge: an ordinary uncapped edge at the full 12 m (the street
 * round the cab is scrubbed first, so fewer mounds than the cap are left) and a cap-limited one (all its dirt). Only
 * the mounds in front of the head count toward the cap, so looking down the board it no longer cuts the street short.
 */
const MOUND_FAR_POSES = [
  { name: 'ordinary', city: 'world_1', pose: { x: 4.5, z: 16, heading: 0 }, head: { ...CAB_HEAD, pitch: -0.08 }, scrubbed: 6 },
  { name: 'cap-limited', city: 'world_1', pose: { x: 4.5, z: 16, heading: 0 }, head: { ...CAB_HEAD, pitch: -0.08 } },
];

/** A fresh city for a far mound pose, its near street scrubbed where the pose asks for it (the pops' sparks gone). */
async function moundFarCity(page, m) {
  await freshCity(page, m.city);
  if (!m.scrubbed) return;
  await q2(page, ({ x, z, r }) => window.__MOUTHLIFE_QUEST__.paintPlaqueRect(x - r, z - r, x + r, z + r, 0), { x: m.pose.x, z: m.pose.z, r: m.scrubbed });
  await page.waitForTimeout(1500);
}

async function moundSinkChecks(page, label) {
  const rows = [];
  for (const m of MOUND_FAR_POSES) {
    await moundFarCity(page, m);
    rows.push({ ...(await moundFarEnergy(page, m.name, m.pose, m.head)), cap: (await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState)).cap });
  }
  for (const r of rows) console.log(`      (${label}: far mounds ${r.name}: ${r.count} drawn (cap ${r.cap}), edge ${r.edge.toFixed(1)} units, ${r.band} in the far band, ${r.per.length} measured, mean checker energy ${r.mean.toFixed(2)}; ${r.per.map((p) => `${p.cell}:${p.energy.toFixed(1)}`).join(' ')})`);
  if (!G2_MOUND_CHECKER) {
    check(`${label}: the far mounds' checker energy is measured at both edges (no G2 baseline recorded yet)`, false, 'G2_MOUND_CHECKER is not set');
    return;
  }
  const notes = [];
  const preconditions = rows.length === MOUND_FAR_POSES.length && rows[0].count < rows[0].cap && rows[0].edge >= 11.0 && rows[1].count === rows[1].cap && rows[1].edge < 11.0;
  let ok = preconditions;
  for (const r of rows) {
    const g2 = G2_MOUND_CHECKER[r.name];
    if (!g2.per) {
      if (!(r.per.length >= 10 && r.mean < MOUND_CAPPED_MAX && Math.abs(r.count - g2.count) <= g2.count * 0.05)) ok = false;
      notes.push(`${r.name}: ${r.per.length} mounds measured (edge ${r.edge.toFixed(1)} m, ${r.count}/${r.cap}), mean energy ${r.mean.toFixed(2)} (limit ${MOUND_CAPPED_MAX})`);
      continue;
    }
    // Mounds G2 measured with real checker energy, matched by cell.
    const same = r.per.filter((p) => g2.per.some((q) => q.cell === p.cell));
    const before = same.reduce((t, p) => t + g2.per.find((q) => q.cell === p.cell).energy, 0);
    const after = same.reduce((t, p) => t + p.energy, 0);
    const drop = before > 0 ? 1 - after / before : 0;
    if (!(same.length >= 3 && drop > MOUND_CHECKER_DROP && Math.abs(r.count - g2.count) <= g2.count * 0.05)) ok = false;
    notes.push(`${r.name}: ${same.length} mounds matched (edge ${r.edge.toFixed(1)} m, ${r.count}/${r.cap}), energy ${before.toFixed(1)} -> ${after.toFixed(1)} (${(drop * 100).toFixed(0)}% off)`);
  }
  check(`${label}: the far mounds sink instead of dithering: screen-door checker energy more than ${MOUND_CHECKER_DROP * 100}% below G2's at an ordinary uncapped edge and under ${MOUND_CAPPED_MAX} at a cap-limited edge, the mound counts within 5%`, ok, notes.join('; '));
}

/** The far mounds' checker energy at the poses, printed as JSON (--only g3mounds; old hooks only, so the G2 head runs it too). */
async function g3MoundBaseline(page) {
  const out = {};
  for (const m of MOUND_FAR_POSES) {
    await moundFarCity(page, m);
    const r = await moundFarEnergy(page, m.name, m.pose, m.head);
    out[m.name] = { count: r.count, edge: r.edge, mean: r.mean, per: r.per.map((p) => ({ cell: p.cell, energy: Math.round(p.energy * 100) / 100 })) };
  }
  console.log(`G3 MOUND CHECKER ${JSON.stringify(out)}`);
}

async function moteChecks(page, label) {
  await freshCity(page, 'world_1');
  const seat = { x: TORONTO_START.x, z: TORONTO_START.z, heading: 0 };
  // Measure coverage, motion and widest blob separately in each eye (L and R) in stereo.
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = true;
  });
  let eyes = [];
  let ms0 = null;
  try {
    const phase = async (sec, k) => {
      await pinnedAtClock(page, CAB_HEAD, seat, sec);
      await layerOn(page, 'sparks', false);
      const ms = await q2(page, () => window.__MOUTHLIFE_QUEST__.moteState);
      const on = await shotAfter(page, `g3-motes-${k}-on`);
      const off = await shotAfter(page, `g3-motes-${k}-off`, () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Motes', true));
      await layerOn(page, 'g3Motes', true);
      await layerOn(page, 'sparks', true);
      return { ms, masks: [0, 1].map((e) => changeMask(on, off, eyeHalf(on, e), MOTE_PX.changed)) };
    };
    const a = await phase(G2_CLOCK, 'a');
    const b = await phase(G2_CLOCK + 1.5, 'b');
    ms0 = a.ms;
    eyes = [0, 1].map((e) => {
      let moving = 0;
      for (let k = 0; k < a.masks[e].m.length; k++) if (a.masks[e].m[k] !== b.masks[e].m[k]) moving++;
      const widest = Math.max(0, ...[a.masks[e], b.masks[e]].flatMap((m) => blobsOf(m).map((x) => Math.max(x.x1 - x.x0, x.y1 - x.y0))));
      return { eye: e === 0 ? 'L' : 'R', na: a.masks[e].n, nb: b.masks[e].n, moving, widest };
    });
  } finally {
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.stereoEnabled = false;
    });
  }
  check(
    `${label}: motes in the cab, per eye in stereo: ${MOTE_PX.min}-${MOTE_PX.max} pixels changed by them, ${MOTE_PX.moving}+ moving between two pinned phases, none wider than ${MOTE_PX.diameter} px`,
    !!ms0?.shown && eyes.length === 2 && eyes.every((e) => e.na >= MOTE_PX.min && e.na <= MOTE_PX.max && e.nb >= MOTE_PX.min && e.nb <= MOTE_PX.max && e.moving >= MOTE_PX.moving && e.widest <= MOTE_PX.diameter),
    `${ms0?.points.length ?? 0} motes live (cap ${ms0?.cap ?? 0}); ` + eyes.map((e) => `${e.eye}: ${e.na}/${e.nb} px, moving ${e.moving} px, widest ${e.widest} px`).join('; '),
  );
  // Fresh-clean bubbles: pop a crumb in view at T, advance to positive age T + 0.35 s, toggle ONLY bubbles at the same clock (all 188 ambient motes stay drawn) and count unique changed pixels over a deduplicated union mask.
  const st = await propState(page);
  const c = st.crumbs.slice().sort((a, b) => flatDist(a, TORONTO_START) - flatDist(b, TORONTO_START))[0];
  let bubbles = 0;
  let totalPts = 0;
  let cap = 220;
  let bubblePx = 0;
  let motesKept = 0;
  if (c) {
    const viewFrom = { x: c.x - 5.5, z: c.z };
    const T = G2_CLOCK;
    await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.05 }, { ...viewFrom, heading: heading(viewFrom, c) }, T);
    await layerOn(page, 'dash', false);
    await layerOn(page, 'sparks', false);
    await q2(page, (cell) => window.__MOUTHLIFE_QUEST__.setPlaqueCell(cell, 0), c.cell);
    await xrFrames(page, 2);
    // Positive bubble age (+0.35 s): shader alpha > 0 and bubbles have risen visibly off the enamel.
    await pinClock(page, T + 0.35);
    const ms = await q2(page, () => window.__MOUTHLIFE_QUEST__.moteState);
    const bPts = ms.points.filter((p) => p.kind === 'bubble');
    bubbles = bPts.length;
    totalPts = ms.points.length;
    cap = ms.cap;
    const bOn = await shotAfter(page, 'g3-bubbles-on');
    const bOff = await shotAfter(page, 'g3-bubbles-off', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Bubbles', true));
    motesKept = (await q2(page, () => window.__MOUTHLIFE_QUEST__.moteState)).points.filter((p) => p.kind === 'mote').length;
    await layerOn(page, 'g3Bubbles', true);
    await layerOn(page, 'dash', true);
    await layerOn(page, 'sparks', true);
    const projected = await eyePx(page, bPts);
    const seen = new Uint8Array(bOn.w * bOn.h);
    for (const bp of projected) {
      if (!bp.inView) continue;
      eachPx(bOn, box(bp, 14), (x, y, i) => {
        const k = y * bOn.w + x;
        if (!seen[k] && pxChange(bOn, bOff, i) >= MOTE_PX.changed) {
          seen[k] = 1;
          bubblePx++;
        }
      });
    }
  }
  check(
    `${label}: a fresh clean adds rising bubbles visible at positive age (+0.35 s, bubble-only toggle with ambient motes kept), and motes and bubbles together stay inside the ${cap}-point cap`,
    !!c && bubbles > 0 && motesKept === 188 && totalPts <= cap && bubblePx >= 4,
    `${bubbles} bubbles (${bubblePx} unique visible px at +0.35 s, ${motesKept} ambient motes kept), ${totalPts}/${cap} points`,
  );
  await unpin(page);
}

/** Reduce Motion: cab entered from table under RM, AND toggling RM ON mid-seal immediately stops live travelling glints while keeping visible bulbs lit and gate star shown. */
async function g3StillChecks(page, label) {
  const measureStill = async (tag, gate, T, phases) => {
    const rows = [];
    for (const sec of phases) {
      await pinClock(page, sec);
      const s = await propState(page);
      const ms = await q2(page, () => window.__MOUTHLIFE_QUEST__.moteState);
      const on = await shotAfter(page, `g3-still-${tag}-${(sec - T).toFixed(2)}`);
      const noBulbs = await shotAfter(page, `g3-still-${tag}-${(sec - T).toFixed(2)}-no-bulbs`, () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Bulbs', true));
      await layerOn(page, 'g3Bulbs', true);
      const noMotes = await shotAfter(page, `g3-still-${tag}-${(sec - T).toFixed(2)}-no-motes`, () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Motes', true));
      await layerOn(page, 'g3Motes', true);
      const noStars = await shotAfter(page, `g3-still-${tag}-${(sec - T).toFixed(2)}-no-stars`, () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
      await layerOn(page, 'g3Stars', true);
      const kp = (await eyePx(page, [gate.rear.centre]))[0];
      const dLamps = s.lamps.filter((l) => l.district === gate.district && l.inRange);
      const lPx = await eyePx(page, dLamps.map((l) => l.bulb));
      const lHits = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), dLamps.map((l) => l.bulb));
      const visLit = dLamps.filter((l, i) => l.lit && lPx[i].inView && !(lHits[i] && lHits[i].gap > l.bulbRadius + 0.05) && nearChange(on, noBulbs, lPx[i]) >= BULB_SEEN).length;
      const budget = await budgetNow(page);
      rows.push({
        sec: sec - T,
        litAll: s.lamps.filter((l) => l.district === gate.district).every((l) => l.lit),
        visLit,
        glints: s.stars.filter((x) => x.group === 'glint').length,
        gateStars: s.stars.filter((x) => x.group === 'gate').length,
        starPx: changeMask(on, noStars, box(kp, 40), STAR_PX_MIN).n,
        motes: ms.points.length,
        moteShown: ms.shown,
        motePx: diffIn(on, noMotes, wholeOf(on), 1).count,
        calls: budget.calls,
        on,
      });
    }
    return { rows, still: diffIn(rows[0].on, rows[1].on, wholeOf(rows[0].on), 1).count };
  };

  await freshCity(page, 'world_1');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  try {
    await press(page, 'left', 'y-button');
    await until(async () => (await cabState(page)).view === 'table', 3000);
    await xrFrames(page, 10);
    await page.waitForTimeout(800); // (a press during the change of view is not taken)
    await press(page, 'left', 'y-button');
    const inCab = await until(async () => (await cabState(page)).view === 'cab', 3000);
    await xrFrames(page, 30);
    const st = await propState(page);
    const gate = st.gates[0];
    const T = G2_CLOCK;
    await pinnedAtClock(page, GATE_HEAD, gatePose(gate, 'rear'), T);
    // Keep sparks visible and fire the real district:sealed event under Reduce Motion.
    await layerOn(page, 'sparks', true);
    await q2(page, (d) => {
      const q = window.__MOUTHLIFE_QUEST__;
      q.sealFixture(d, true, true);
      q.setSkyDials(1);
    }, gate.district);
    await xrFrames(page, 6);
    // Both phases lie inside the cab antenna star's 1 s gold flash (and span the 0.45 s normal-motion seal cascade) so Reduce Motion holds 0 px diff.
    await layerOn(page, 'dash', false); // (its goal line says "Sealed!" and then the next goal)
    const { rows, still } = await measureStill('start', gate, T, [T + 0.1, T + 0.8]);
    await layerOn(page, 'dash', true);
    check(
      `${label}: under Reduce Motion (cab entered from table) a real seal is static: visible bulbs lit at once, gate star shown, no glints, no motes, within 120 calls`,
      inCab && still === 0 && rows.every((r) => r.litAll && r.visLit >= 1 && r.glints === 0 && r.gateStars === 2 && r.starPx >= 20 && r.motes === 0 && !r.moteShown && r.motePx === 0 && r.calls <= 120),
      rows.map((r) => `${r.sec.toFixed(1)} s: visLit ${r.visLit}, glints ${r.glints}, gate stars ${r.gateStars} (${r.starPx} px), motes ${r.motes} (${r.motePx} px), calls ${r.calls}`).join('; ') + `; diff ${still} px`,
    );
    await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, false), gate.district);
    // Mid-seal Reduce Motion toggle on a real district:sealed event with sparks VISIBLE:
    // keep holdVisuals(false) (positive frameDt!) right across the emulateMedia toggle so the VERY FIRST
    // stage.update observing Reduce Motion runs with live frameDt > 0 (no intervening held frame can mask a late freeze).
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await pinClock(page, T + 20);
    await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, true, true), gate.district);
    await xrFrames(page, 2);
    // Capture sp0 before releasing visuals, register a synchronous matchMedia('change') listener to snapshot
    // spAtToggle at the exact instant RM turns ON (while holdVisuals is FALSE), then release visuals for 1 live frame.
    const normalStart = await page.evaluate(
      (sec) =>
        new Promise((resolve) => {
          const q = window.__MOUTHLIFE_QUEST__;
          q.pinVisualClock(sec);
          const sp0 = q.liveSparks();
          const start = q.xrFrames;
          window.__g3RmToggle = null;
          const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
          mq.addEventListener(
            'change',
            (e) => {
              if (e.matches) {
                window.__g3RmToggle = {
                  spAtToggle: q.liveSparks(),
                  glints: q.propState.stars.filter((x) => x.group === 'glint').length,
                  xrFrames: q.xrFrames,
                };
              }
            },
            { once: true },
          );
          q.holdVisuals(false);
          const wait = () => {
            if (q.xrFrames >= start + 1) {
              resolve({ sp0, glints: q.propState.stars.filter((x) => x.group === 'glint').length });
              return;
            }
            requestAnimationFrame(wait);
          };
          requestAnimationFrame(wait);
        }),
      T + 20.35,
    );
    // Flip Reduce Motion ON while holdVisuals is FALSE (live frameDt > 0 on the very first RM frame!).
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // Await the queued matchMedia 'change' snapshot, then let 3 live RM frames (frameDt > 0) run from its recorded xrFrames.
    const rmSample = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const q = window.__MOUTHLIFE_QUEST__;
          const startWait = q.xrFrames;
          let heldAt = -1;
          const wait = () => {
            const tok = window.__g3RmToggle;
            if (!tok) {
              if (q.xrFrames >= startWait + 12) {
                q.holdVisuals(true);
                delete window.__g3RmToggle;
                resolve({ fired: false, spAtToggle: [], glintsAtToggle: 0, rmLiveFrames: 0, spRm1: q.liveSparks() });
                return;
              }
              requestAnimationFrame(wait);
              return;
            }
            if (heldAt < 0 && q.xrFrames >= tok.xrFrames + 3) {
              q.holdVisuals(true);
              heldAt = q.xrFrames;
            }
            if (heldAt >= 0 && q.xrFrames >= heldAt + 1) {
              const out = {
                fired: true,
                spAtToggle: tok.spAtToggle,
                glintsAtToggle: tok.glints,
                rmLiveFrames: heldAt - tok.xrFrames,
                spRm1: q.liveSparks(),
              };
              delete window.__g3RmToggle;
              resolve(out);
              return;
            }
            requestAnimationFrame(wait);
          };
          requestAnimationFrame(wait);
        }),
    );
    const dispStats = (a, b) => {
      const bySlot = new Map(a.map((p) => [p.slot, p]));
      let max = 0;
      let matched = 0;
      for (const p of b) {
        const q = bySlot.get(p.slot);
        if (q) {
          matched++;
          max = Math.max(max, Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z));
        }
      }
      return { max, matched };
    };
    const { sp0 } = normalStart;
    const { fired: rmListenerFired, spAtToggle, glintsAtToggle, rmLiveFrames, spRm1 } = rmSample;
    const midActiveGlints = Math.max(normalStart.glints, glintsAtToggle);
    const normalStats = dispStats(sp0, spAtToggle);
    const acrossRmStats = dispStats(spAtToggle, spRm1);
    // Pin two timestamps inside the 1 s flash with sparks STILL visible: 0 px diff, AND confirm a positive
    // spark-only pixel diff at the pinned pose so frozen seal sparks are proven visibly rendered.
    const mid = await measureStill('mid', gate, T + 20, [T + 20.4, T + 20.9]);
    await pinClock(page, T + 20.4);
    const midWithSparks = await shotAfter(page, 'g3-still-mid-sparks-on');
    const midNoSparks = await shotAfter(page, 'g3-still-mid-sparks-off', () => window.__MOUTHLIFE_QUEST__.hideLayer('sparks', true));
    await layerOn(page, 'sparks', true);
    const midSparkPx = diffIn(midWithSparks, midNoSparks, wholeOf(midWithSparks), 12).count;
    check(
      `${label}: enabling Reduce Motion mid-seal on a real seal event immediately stops live burst particles and travelling glints while keeping visible bulbs lit, gate star shown, and zero motes`,
      rmListenerFired && rmLiveFrames >= 3 && midActiveGlints >= 1 && normalStats.matched >= 20 && normalStats.max > 0.05 && acrossRmStats.matched >= 20 && acrossRmStats.max === 0 && midSparkPx >= 20 && mid.still === 0 && mid.rows.every((r) => r.litAll && r.visLit >= 1 && r.glints === 0 && r.gateStars === 2 && r.starPx >= 20 && r.motes === 0 && !r.moteShown && r.motePx === 0 && r.calls <= 120),
      `before toggle ${midActiveGlints} glints, ${normalStats.matched} sparks travelling ${normalStats.max.toFixed(3)} m; live-dt RM toggle (fired=${rmListenerFired}, ${rmLiveFrames} live frames) ${acrossRmStats.matched} matched sparks travelling ${acrossRmStats.max.toFixed(4)} m (${midSparkPx} rendered spark px); ` + mid.rows.map((r) => `${r.sec.toFixed(2)} s: visLit ${r.visLit}, glints ${r.glints}, gate stars ${r.gateStars} (${r.starPx} px), motes ${r.motes}, calls ${r.calls}`).join('; ') + `; diff ${mid.still} px`,
    );
    await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, false), gate.district);
    await unpin(page);
  } finally {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  }
}

/**
 * The sixth budget row: a dense route pose with props in view (lamps, a gate, crumbs, the landmark's
 * bearing) and real seal effects active: Toronto's 3 districts sealed with their real district:sealed
 * burst at the pinned clock, read 0.3 s on (bulbs lighting, gate stars up, glints running lamp to lamp,
 * kerb halos on, live seal burst sparks, and the shared star draw confirmed at 1 draw per eye in stereo).
 */
const DENSE_SEAL_POSE = { x: 20.5, z: 16, heading: 0 };
async function denseSealRow(page) {
  const T = G2_CLOCK;
  await pinnedAtClock(page, { ...CAB_HEAD, pitch: 0 }, DENSE_SEAL_POSE, T);
  await q2(page, () => {
    const q = window.__MOUTHLIFE_QUEST__;
    q.clearBurstLog();
    for (let d = 0; d < 3; d++) q.sealFixture(d, true, true);
  });
  await xrFrames(page, 3);
  await pinClock(page, T + 0.3);
  const ps = await propState(page);
  const sealBursts = await q2(page, () => window.__MOUTHLIFE_QUEST__.burstEventsNear(20.5, 16, 1.0).filter((b) => b.count === 36));
  const sparks = (await q2(page, () => window.__MOUTHLIFE_QUEST__.liveSparks())).length;
  // Measure shared-star draw call count in stereo: must submit exactly 1 draw per eye (2 stereo calls).
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = true;
  });
  await xrFrames(page, 3);
  const bOn = await budgetNow(page);
  const mCount = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState.count);
  await layerOn(page, 'g3Stars', false);
  await xrFrames(page, 3);
  const bNoStars = await budgetNow(page);
  await layerOn(page, 'g3Stars', true);
  await xrFrames(page, 3);
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = false;
  });
  const starStereoCalls = bOn.calls - bNoStars.calls;
  const glints = ps.stars.filter((s) => s.group === 'glint').length;
  const gateStars = ps.stars.filter((s) => s.group === 'gate').length;
  const litBulbs = ps.lamps.filter((l) => l.lit).length;
  check(
    `budget (dense route + active seal): three real 36-spark seal events and all seal effects are submitted (glints, gate stars, lit bulbs, crumbs, kerb halos, burst sparks) and shared stars submit once per eye`,
    sealBursts.length === 3 && glints > 0 && gateStars > 0 && litBulbs > 0 && ps.crumbs.length > 0 && ps.kerbHalos > 0 && sparks >= 100 && ps.draws.stars.visible && starStereoCalls === 2,
    `${sealBursts.length}x36 seal bursts, ${glints} glints, ${gateStars} gate stars, ${litBulbs} bulbs lit, ${ps.crumbs.length} crumbs, ${ps.kerbHalos} kerb halos, ${sparks} live sparks, shared star stereo calls ${starStereoCalls}`,
  );
  // Record the exact stereo-on budget sample directly into budgetRows.
  budgetRows.push({
    pose: BUDGET_POSES[5],
    ...bOn,
    mounds: mCount,
    note: `${sealBursts.length}x36 seal bursts, ${glints} glints, ${gateStars} gate stars, ${litBulbs} bulbs lit, ${ps.crumbs.length} crumbs, ${ps.kerbHalos} kerb halos, ${sparks} sparks, stars ${starStereoCalls} calls`,
  });
  await q2(page, () => {
    const q = window.__MOUTHLIFE_QUEST__;
    for (let d = 0; d < 3; d++) q.sealFixture(d, false);
  });
  await unpin(page);
}

/**
 * G4: the seventh budget row — Toronto District 2 (4 open molar colonies, the city's densest single district)
 * viewed from its west edge so all 4 light columns are in view in both eyes at once, measuring stereo calls,
 * triangles, per-eye projected column coverage, and angular width <= 1.0 deg.
 */
const G4_ALL_COLS_POSE = { x: 42.5, z: 5.5, heading: Math.atan2(16.0 - 5.5, 53.5 - 42.5) };
const G4_ALL_COLS_HEAD = { ...CAB_HEAD, pitch: 0.06 };

async function allColumnsRow(page) {
  await freshCity(page, 'world_1');
  await pinnedAtClock(page, G4_ALL_COLS_HEAD, G4_ALL_COLS_POSE, G2_CLOCK);
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = true;
  });
  await xrFrames(page, 4);
  const gs = await q2(page, () => window.__MOUTHLIFE_QUEST__.guideState);
  const bOn = await budgetNow(page);
  const mCount = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState.count);
  const pngOn = await rgba(page, await shoot(page, 'g4-budget-columns-on'));
  await layerOn(page, 'g4Columns', false);
  await xrFrames(page, 3);
  const bOff = await budgetNow(page);
  const pngOff = await rgba(page, await shoot(page, 'g4-budget-columns-off'));
  await layerOn(page, 'g4Columns', true);
  await xrFrames(page, 2);
  // Check visibility and angular width of every submitted column in both eyes while stereo is active.
  const pts = gs.columns.flatMap((c) => [
    { x: c.x, y: c.y + c.height * 0.2, z: c.z },
    { x: c.x, y: c.y + c.height * 0.55, z: c.z },
  ]);
  const eyes = pts.length ? await bothEyes(page, pts) : [];
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = false;
  });
  const colStereoCalls = bOn.calls - bOff.calls;
  const halfW = Math.floor(pngOn.w / 2);
  const eyeArea = halfW * pngOn.h;
  let covL = 0;
  let covR = 0;
  for (let y = 0; y < pngOn.h; y++) {
    for (let x = 0; x < pngOn.w; x++) {
      const k = (y * pngOn.w + x) * 4;
      if (pxChange(pngOn, pngOff, k) >= 8) {
        if (x < halfW) covL++;
        else covR++;
      }
    }
  }
  const pctL = (covL / eyeArea) * 100;
  const pctR = (covR / eyeArea) * 100;
  let allSeenBothEyes = gs.columns.length === 4;
  let maxDeg = 0;
  for (let i = 0; i < gs.columns.length; i++) {
    const c = gs.columns[i];
    for (let e = 0; e < 2; e++) {
      const n0 = eyes[e]?.ndc[i * 2];
      const n1 = eyes[e]?.ndc[i * 2 + 1];
      if (!n0 || !n1 || (!inStereoNdc(n0) && !inStereoNdc(n1))) allSeenBothEyes = false;
      const eye = eyes[e]?.eye;
      if (eye) {
        const dHoriz = Math.hypot(c.x - eye.x, c.z - eye.z);
        const effW = Math.min(c.width, dHoriz * 0.0172);
        const deg = (2 * 180 / Math.PI) * Math.atan((effW * 0.5) / Math.max(1e-4, dHoriz));
        if (deg > maxDeg) maxDeg = deg;
      }
    }
  }
  check(
    `budget (all columns visible): all 4 District 2 columns in view in both eyes, <= 1.0 deg wide, 1 stereo draw/eye, projected coverage measured`,
    gs.columns.length === 4 && allSeenBothEyes && maxDeg <= 1.01 && colStereoCalls === 2 && covL >= 100 && covR >= 100,
    `${gs.columns.length} cols, allSeen=${allSeenBothEyes}, maxDeg=${maxDeg.toFixed(2)} deg, stereoCalls=+${colStereoCalls}, eyeCover L=${pctL.toFixed(2)}% (${covL} px) / R=${pctR.toFixed(2)}% (${covR} px)`,
  );
  budgetRows.push({
    pose: BUDGET_POSES[6],
    ...bOn,
    mounds: mCount,
    note: `${gs.columns.length} cols, max ${maxDeg.toFixed(2)} deg, eye cover L ${pctL.toFixed(2)}% / R ${pctR.toFixed(2)}%, cols +${colStereoCalls} calls`,
  });
  await unpin(page);
}

/**
 * The G3 seat pictures (--only g3shots, with --shots): the same poses before and after the sprint, each
 * on a frozen frame. Hooks G3 added are used only where they exist, so the G2 head takes the same poses.
 */
async function g3Shots(page) {
  const has = (name) => q2(page, (name) => name in window.__MOUTHLIFE_QUEST__, name);
  const g3 = await has('propState');
  const still = async (name, head, pose, sec = G2_CLOCK) => {
    await pinnedAtClock(page, head, pose, sec);
    await shoot(page, name);
  };
  for (const [city, pose] of Object.entries(LANDMARK_POSES)) {
    await freshCity(page, city);
    await still(`g3-landmark-${city}`, LANDMARK_HEAD, pose);
    await unpin(page);
  }
  // Kerb lamps before and after a seal, and the sealed gate, from in front of Toronto's first gate.
  await freshCity(page, 'world_1');
  const gate = g3 ? (await propState(page)).gates[0] : null;
  const gp = G3_SHOT_GATE_POSE;
  await still('g3-kerb-lamps-unsealed', GATE_HEAD, gp);
  if (g3) {
    await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, true), gate.district);
    await xrFrames(page, 3);
    await pinClock(page, G2_CLOCK + 0.5);
  }
  await shoot(page, 'g3-kerb-lamps-sealing');
  if (g3) await pinClock(page, G2_CLOCK + 5);
  await shoot(page, 'g3-gate-sealed');
  if (g3) await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, false), gate.district);
  await unpin(page);
  // Crumbs, and a crumb's pop with its glints: looking along Toronto's south margin band straight at crumb-0 (7.37, 25.57) from 5.1 m so the star clears the dashboard.
  await freshCity(page, 'world_1');
  await still('g3-crumbs', { ...CAB_HEAD, pitch: -0.06 }, G3_SHOT_CRUMB_POSE);
  if (g3) {
    const st = await propState(page);
    const near = st.crumbs.slice().sort((a, b) => flatDist(a, G3_SHOT_CRUMB_TARGET) - flatDist(b, G3_SHOT_CRUMB_TARGET))[0];
    if (near) {
      await q2(page, (cell) => window.__MOUTHLIFE_QUEST__.setPlaqueCell(cell, 0), near.cell);
      await xrFrames(page, 2);
      await pinClock(page, G2_CLOCK + 0.12);
    }
  }
  await shoot(page, 'g3-crumb-pop');
  await unpin(page);
  // The headlamp pool on wiped enamel (Toronto's open north-west avenue so both warm twin lobes show clearly above the dashboard), the motes, the no-art ring, the table after Y.
  await freshCity(page, 'world_1');
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(true));
  await still('g3-headlamp-pool', { ...CAB_HEAD, pitch: -0.22 }, { x: 4.5, z: 9, heading: 0 });
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(false));
  await unpin(page);
  await still('g3-motes', CAB_HEAD, { x: TORONTO_START.x, z: TORONTO_START.z, heading: 0 });
  await unpin(page);
  await freshCity(page, 'future_city');
  const noArt = await sim(page);
  await still('g3-no-art-ring', { ...CAB_HEAD, pitch: 0.12 }, { x: noArt.probe.x, z: noArt.probe.z, heading: -Math.PI / 2 });
  await unpin(page);
  // Table after Y: hide ambient sparks so the G2 before and G3 after table captures match pixel-for-pixel (0 px diff).
  await freshCity(page, 'world_1');
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  await layerOn(page, 'sparks', false);
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'table', 3000);
  await setHead(page, TABLE_REF_HEADS.table);
  await xrFrames(page, 40);
  await pinClock(page, G2_CLOCK);
  await shoot(page, 'g3-table-after-y');
  await layerOn(page, 'sparks', true);
  await unpin(page);
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'cab', 3000);
  await xrFrames(page, 10);
}
/** The G3 picture poses the G2 head cannot ask for (it has no prop hooks): the same numbers G3 works out. */
const G3_SHOT_GATE_POSE = { x: 13.75, z: 16, heading: 0 };
const G3_SHOT_CRUMB_TARGET = { x: 7.37, z: 25.57 };
const G3_SHOT_CRUMB_POSE = { x: 11.7, z: 22.8, heading: Math.atan2(25.57 - 22.8, 7.37 - 11.7) };

// ---- G2: the map room against the accepted G1 table ----

/** The accepted G1 table's pictures (scripts/quest/g1TableReference.json), written once at the G1 head. */
const TABLE_REF_FILE = join(ROOT, 'scripts/quest/g1TableReference.json');
const WRITE_TABLE_REF = process.argv.includes('--write-table-ref');
/** The table's two pictures: looking down at the city, and up at the stars (the head at the seat, metres). */
const TABLE_REF_HEADS = { table: { x: 0, y: 1.2, z: 0, pitch: -0.5 }, up: { x: 0, y: 1.2, z: 0, pitch: 1.25 } };
/** The fingerprint's block (pixels) and what makes a pixel a star: its channels over its block's mean by this much, summed. */
const TABLE_REF_BLOCK = 16;
const TABLE_REF_STAR = 45;

/**
 * A picture's fingerprint: each 16 x 16 block's mean colour (rounded), and (with `stars`, for the view up
 * at the sky) every pixel that stands out from its block's mean by TABLE_REF_STAR or more, with its colour.
 */
function tableFingerprint(img, withStars) {
  const B = TABLE_REF_BLOCK;
  const bw = Math.ceil(img.w / B);
  const bh = Math.ceil(img.h / B);
  const means = new Uint8Array(bw * bh * 3);
  const stars = [];
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      const r = { x0: bx * B, y0: by * B, x1: (bx + 1) * B, y1: (by + 1) * B };
      const m = meanIn(img, r);
      for (let k = 0; k < 3; k++) means[(by * bw + bx) * 3 + k] = Math.round(m[k]);
      const ms = m[0] + m[1] + m[2];
      eachPx(img, r, (x, y, i) => {
        if (withStars && img.d[i] + img.d[i + 1] + img.d[i + 2] - ms >= TABLE_REF_STAR) stars.push([x, y, img.d[i], img.d[i + 1], img.d[i + 2]]);
      });
    }
  }
  return { w: img.w, h: img.h, block: B, means: Buffer.from(means).toString('base64'), stars };
}

/**
 * The table's two pinned pictures on the page's current path to it (a Reduce Motion page enters at the
 * table; a normal one comes by Y; the caller starts the run afresh first, as a restart puts a normal page
 * back in the cab): the sim held, the render clock at G2_CLOCK, the panel settled.
 * Returns each picture's fingerprint and the stereo draw calls then.
 */
async function tableShots(page, prefix) {
  const out = {};
  await q2(page, (sec) => {
    const q = window.__MOUTHLIFE_QUEST__;
    q.holdSim(true);
    q.holdVisuals(true);
    q.pinVisualClock(sec);
  }, G2_CLOCK);
  for (const [name, head] of Object.entries(TABLE_REF_HEADS)) {
    await setHead(page, head, 0);
    await xrFrames(page, 20);
    await panelSettled(page);
    await xrFrames(page, 6);
    const img = await rgba(page, await shoot(page, `${prefix}-${name}`));
    out[name] = { ...tableFingerprint(img, name === 'up'), calls: (await budgetNow(page)).calls };
  }
  await unpin(page);
  return out;
}

/**
 * Compares a fingerprint with its G1 reference: every block's mean within `tol` per channel, every
 * reference star pixel still there (its colour within 3 x tol summed) and no star pixel the reference
 * lacks; the draw calls the same.
 */
function compareFingerprint(ref, now, tol = 2) {
  const a = Buffer.from(ref.means, 'base64');
  const b = Buffer.from(now.means, 'base64');
  let worst = 0;
  let blocks = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    worst = Math.max(worst, d);
    if (d > tol) blocks++;
  }
  const key = (p) => `${p[0]},${p[1]}`;
  const nowStars = new Map(now.stars.map((p) => [key(p), p]));
  const refStars = new Set(ref.stars.map(key));
  const lost = ref.stars.filter((p) => {
    const q = nowStars.get(key(p));
    return !q || Math.abs(p[2] - q[2]) + Math.abs(p[3] - q[3]) + Math.abs(p[4] - q[4]) > 3 * tol;
  }).length;
  const added = now.stars.filter((p) => !refStars.has(key(p))).length;
  return { ok: a.length === b.length && blocks === 0 && lost === 0 && added === 0 && ref.calls === now.calls, worst, blocks, lost, added, stars: ref.stars.length, calls: `${ref.calls} -> ${now.calls}` };
}

/** `--only tableref`: the table's pictures on both paths, written with --write-table-ref (the G1 head), else checked. */
/** G2.1: at the table the table's own sky is drawn and the cab's is not. */
async function tableSkyCheck(page, label) {
  const s = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkyState);
  check(`${label}: at the table the table's sky is drawn and the cab's is not`, s.tableShown && !s.shown, JSON.stringify({ shown: s.shown, tableShown: s.tableShown }));
  const h = await q2(page, () => window.__MOUTHLIFE_QUEST__.hazeState);
  check(`${label}: at the table the cab's horizon haze is not drawn`, !h.shown, JSON.stringify({ shown: h.shown }));
}

async function tableRefRound(browser, url, { injectIwer = false } = {}) {
  // Dev pages load IWER with ?iwer=1; the built test page has it injected.
  const vrUrl = injectIwer ? url : `${url}?iwer=1`;
  const ref = existsSync(TABLE_REF_FILE) ? JSON.parse(readFileSync(TABLE_REF_FILE, 'utf8')) : null;
  const got = {};
  {
    // Direct: a Reduce Motion page starts at the table, in VR too.
    const { ctx, page, errors, offDevice } = await openPage(browser, vrUrl, { still: true, injectIwer });
    if ((await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, 'tableref: page ready')) && (await enterCabVr(page, 'tableref direct'))) {
      await q2(page, () => {
        window.__MOUTHLIFE_QUEST__.holdSim(true);
        window.__MOUTHLIFE_QUEST__.restartRun();
      });
      await xrFrames(page, 8);
      check('tableref: a Reduce Motion page enters VR at the table', (await cabState(page)).view === 'table');
      got.direct = await tableShots(page, 'g2-table-direct');
      if (!WRITE_TABLE_REF) await tableSkyCheck(page, 'tableref direct');
    }
    checkClean('tableref direct', errors, offDevice);
    await ctx.close();
  }
  {
    // After Y: a normal page starts in the cab.
    const { ctx, page, errors, offDevice } = await openPage(browser, vrUrl, { injectIwer });
    if ((await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, 'tableref: page ready')) && (await enterCabVr(page, 'tableref after Y'))) {
      await q2(page, () => {
        window.__MOUTHLIFE_QUEST__.holdSim(true);
        window.__MOUTHLIFE_QUEST__.restartRun();
      });
      await xrFrames(page, 8);
      await press(page, 'left', 'y-button');
      const atTable = await until(async () => (await cabState(page)).view === 'table', 3000);
      check('tableref: a normal page goes from the cab to the table by Y', atTable);
      got.afterY = await tableShots(page, 'g2-table-after-y');
      if (!WRITE_TABLE_REF) await tableSkyCheck(page, 'tableref after Y');
      check('tableref: still at the table after its pictures', (await cabState(page)).view === 'table');
    }
    checkClean('tableref after Y', errors, offDevice);
    await ctx.close();
  }
  if (WRITE_TABLE_REF) {
    writeFileSync(TABLE_REF_FILE, `${JSON.stringify({ note: 'The accepted table (first at G1; recorded anew in software drawing after the graphics night: molar crowns, soft gum folds, the sweep fan drawn once): see tableFingerprint in smoke.mjs.', clock: G2_CLOCK, heads: TABLE_REF_HEADS, ...got })}\n`);
    console.log(`      (wrote ${relative(ROOT, TABLE_REF_FILE)}: ${Object.keys(got).join(', ')})`);
    return;
  }
  for (const path of ['direct', 'afterY']) {
    for (const view of ['table', 'up']) {
      const c = ref?.[path]?.[view] && got[path]?.[view] ? compareFingerprint(ref[path][view], got[path][view]) : null;
      check(`tableref: the ${path === 'direct' ? 'table entered directly' : 'table after Y'}, ${view === 'up' ? 'looking up at the stars' : 'looking at the city'}, matches the accepted G1 picture`, !!c?.ok, c ? JSON.stringify(c) : 'not read');
    }
  }
}

/** Opens the cab page's VR session from a fresh Toronto run (the framebuffer scale chosen first). */
async function enterCabVr(page, label) {
  await setHead(page, CAB_HEAD, 0);
  await setSeatedControllers(page);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.restartRun();
    window.__MOUTHLIFE_QUEST__.setComfort({ framebufferScale: 0.9 });
  });
  await settle(page, 6);
  const start = await hook(page);
  await page.locator('#quest-enter-vr').click();
  return waitFor(page, (n) => window.__MOUTHLIFE_QUEST__.presenting && window.__MOUTHLIFE_QUEST__.xrFrames > n + 10, start.xrFrames, `${label} VR: session presents`);
}

/** `--only budget` and `--only shots`: a fresh cab page, straight into VR, then the one job. */
async function onlyRound(page, label, job) {
  if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: page ready`))) return;
  if (!(await enterCabVr(page, label))) return;
  await job(page, label);
  await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
  await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} VR: session ends`);
}

// ---- G1.2: the cab's paint, measured on its own surfaces ----

/** The paint check: the hull's light spread (95th minus 5th percentile luminance) inside its eroded mask. */
/** Measured on the pinned seat frame (the merged shell, livery off): paint 138.9, the old Lambert shading 25.9, a flat matcap 0. */
const PAINT_MIN_SPREAD = 40;
/** Pixels a mask pixel must be from any non-mask pixel to count (no edge, trim or glyph pixels). */
const PAINT_ERODE_PX = 3;

/** The pixels of a picture that are the mask's magenta, each at least `erode` pixels inside it. */
function erodedMask(img, erode) {
  const { w, h, d } = img;
  const on = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) on[k] = d[k * 4] > 200 && d[k * 4 + 1] < 60 && d[k * 4 + 2] > 200 ? 1 : 0;
  const keep = [];
  for (let y = erode; y < h - erode; y++) {
    for (let x = erode; x < w - erode; x++) {
      if (!on[y * w + x]) continue;
      let all = true;
      for (let dy = -erode; dy <= erode && all; dy++) for (let dx = -erode; dx <= erode && all; dx++) if (!on[(y + dy) * w + x + dx]) all = false;
      if (all) keep.push((y * w + x) * 4);
    }
  }
  return keep;
}

/** The luminance spread inside a mask: 95th minus 5th percentile, and the mean colour there. */
function maskSpread(img, mask) {
  const l = mask.map((i) => lumAt(img, i)).sort((a, b) => a - b);
  const pct = (p) => l[Math.min(l.length - 1, Math.floor(p * l.length))];
  const mean = [0, 1, 2].map((c) => mask.reduce((s, i) => s + img.d[i + c], 0) / Math.max(1, mask.length));
  return { spread: pct(0.95) - pct(0.05), p5: pct(0.05), p95: pct(0.95), mean };
}

/** Hue of an rgb triple, degrees. */
function hueOf([r, g, b]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max === min) return 0;
  let h;
  if (max === r) h = ((g - b) / (max - min)) % 6;
  else if (max === g) h = (b - r) / (max - min) + 2;
  else h = (r - g) / (max - min) + 4;
  return (h * 60 + 360) % 360;
}

/**
 * The paint job, on one pinned frame from the seat (the dash cards left out, they float over the
 * shelf): the hull's own pixels (a magenta mask, eroded), and the light spread there with the matcap
 * paint, with the old Lambert shading, and with a deliberately flat matcap. The paint must spread at
 * least PAINT_MIN_SPREAD; the flat matcap must not (so the check can fail); the Lambert picture is the
 * calibration it must beat. The paint stays HYDRA-1's blue.
 */
async function cabPaintChecks(page, label) {
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  await setHead(page, { ...CAB_HEAD, pitch: -0.45 }, 4);
  const release = await freezeFrame(page);
  // The paint alone: the dash cards (they float over the shelf) and the livery (its seams and marks
  // would spread the light even under a flat matcap) left out.
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.hideLayer('dash', true);
    window.__MOUTHLIFE_QUEST__.hideLayer('cabLivery', true);
  });
  const shots = {};
  try {
    for (const mode of ['mask', 'paint', 'lambert', 'flat']) shots[mode] = await shotAfter(page, `g1-paint-${mode}`, (m) => window.__MOUTHLIFE_QUEST__.cabPaint(m), mode);
  } finally {
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.cabPaint('paint');
      window.__MOUTHLIFE_QUEST__.hideLayer('dash', false);
      window.__MOUTHLIFE_QUEST__.hideLayer('cabLivery', false);
    });
    await release();
  }
  await setHead(page, CAB_HEAD);
  const mask = erodedMask(shots.mask, PAINT_ERODE_PX);
  const paint = maskSpread(shots.paint, mask);
  const lambert = maskSpread(shots.lambert, mask);
  const flat = maskSpread(shots.flat, mask);
  const onOff = mask.filter((i) => pxChange(shots.paint, shots.lambert, i) >= 20).length;
  const hullHue = hueOf([0x1e, 0x40, 0xaf]);
  const hue = hueOf(paint.mean);
  const hueOff = Math.min(Math.abs(hue - hullHue), 360 - Math.abs(hue - hullHue));
  const detail = `mask ${mask.length} px (eroded ${PAINT_ERODE_PX}); spread p95-p5: paint ${paint.spread.toFixed(1)} (${paint.p5.toFixed(0)}-${paint.p95.toFixed(0)}), Lambert ${lambert.spread.toFixed(1)}, flat matcap ${flat.spread.toFixed(1)}; ${onOff} mask pixels change by 20+ paint vs Lambert`;
  check(`${label}: the hull's own pixels are on screen (an eroded mask of at least 2000 pixels)`, mask.length >= 2000, detail);
  check(`${label}: the paint gives the hull light and shade: its spread is at least ${PAINT_MIN_SPREAD} and beats the old Lambert shading; a flat matcap fails the same test`, paint.spread >= PAINT_MIN_SPREAD && paint.spread > lambert.spread && flat.spread < PAINT_MIN_SPREAD && onOff > mask.length * 0.25, detail);
  check(`${label}: the painted hull is still HYDRA-1's blue (mean hue within 15° of the hull colour's)`, hueOff <= 15, `hue ${hue.toFixed(1)}° vs ${hullHue.toFixed(1)}°, mean rgb(${paint.mean.map((v) => v.toFixed(0))})`);
}

// ---- G1.3: the merged shell's livery and the dash binnacle ----

/** The livery check: the median change over the shelf top's box with the livery on and off. */
const LIVERY_MIN_MEDIAN = 12;
/** A bezel edge counts as drawn when this share of its samples change by BEZEL_MIN_CHANGE or more. */
const BEZEL_EDGE_SHARE = 0.6;
const BEZEL_MIN_CHANGE = 30;

/**
 * Left eye (0) or right eye (1) NDC to a pixel of the side-by-side stereo picture. Project while the
 * stereo picture is on: IWER then gives each eye its half of the page's aspect.
 */
const toStereoPx = (n, eye) => ({ x: eye * (VIEWPORT.width / 2) + ((n.x + 1) / 2) * (VIEWPORT.width / 2), y: ((1 - n.y) / 2) * VIEWPORT.height });
const inStereoNdc = (n) => Math.abs(n.x) <= 0.98 && Math.abs(n.y) <= 0.98 && n.z > -1 && n.z < 1;

/** The largest change in the 3 x 3 pixels round a point. */
function nearChange(A, B, p) {
  let best = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = Math.round(p.x) + dx;
      const y = Math.round(p.y) + dy;
      if (x < 0 || y < 0 || x >= A.w || y >= A.h) continue;
      best = Math.max(best, pxChange(A, B, (y * A.w + x) * 4));
    }
  }
  return best;
}

/**
 * The merged shell, on pinned frames from the seat: the livery on the shelf top (on and off, its median
 * change over the shelf's box), and the bezel round each dash card in both eyes (the inner and outer
 * rims projected per eye; along each edge seen, the band between them must change with the bezel off).
 */
async function cabBodyChecks(page, label) {
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  // The livery: looking down at the shelf, the cards left out.
  await setHead(page, { ...CAB_HEAD, pitch: -0.45 }, 4);
  let release = await freezeFrame(page);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('dash', true));
  let on;
  let off;
  try {
    on = await shoot(page, 'g1-livery-on');
    await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('cabLivery', true));
    await xrFrames(page, 3);
    off = await shoot(page, 'g1-livery-off');
  } finally {
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.hideLayer('cabLivery', false);
      window.__MOUTHLIFE_QUEST__.hideLayer('dash', false);
    });
    await release();
  }
  const shelfPts = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabToWorld([
    { x: -0.4, y: -0.5, z: -0.38 },
    { x: 0.4, y: -0.5, z: -0.38 },
    { x: 0.4, y: -0.5, z: -0.28 },
    { x: -0.4, y: -0.5, z: -0.28 },
  ]));
  const shelfBox = await eyeBox(page, shelfPts, 2);
  const [liveryMedian] = await medianChange(page, on, off, [shelfBox]);
  check(`${label}: the livery marks the shelf top (median change over the shelf's box at least ${LIVERY_MIN_MEDIAN}, livery on vs off)`, shelfBox.inView && liveryMedian >= LIVERY_MIN_MEDIAN, `median ${liveryMedian} over ${Math.round(shelfBox.x1 - shelfBox.x0)} x ${Math.round(shelfBox.y1 - shelfBox.y0)} px, in view ${shelfBox.inView}`);

  // The bezel: both eyes side by side, at the seat's head pose, the cards left out (they draw over the
  // shell).
  await setHead(page, CAB_HEAD, 4);
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = true;
    window.__MOUTHLIFE_QUEST__.hideLayer('dash', true);
  });
  await xrFrames(page, 3);
  release = await freezeFrame(page);
  let bOn;
  let bOff;
  try {
    bOn = await shotAfter(page, 'g1-bezel-on');
    bOff = await shotAfter(page, 'g1-bezel-off', () => window.__MOUTHLIFE_QUEST__.hideLayer('cabBezel', true));
  } finally {
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.hideLayer('cabBezel', false);
    });
    await release();
  }
  const rims = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabBezelRims());
  // Along each edge of each card: 9 points on the band between the rims (cartridge units).
  const N = 9;
  const lerp = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: p.z + (q.z - p.z) * t });
  const samples = [];
  for (const [name, r] of [['goal', rims.goal], ['gauges', rims.gauge]]) {
    ['bottom', 'right', 'top', 'left'].forEach((edge, k) => {
      const k2 = (k + 1) % 4;
      for (let s = 1; s <= N; s++) {
        const t = s / (N + 1);
        samples.push({ name, edge, p: lerp(lerp(r.inner[k], r.inner[k2], t), lerp(r.outer[k], r.outer[k2], t), 0.5) });
      }
    });
  }
  const eyes = await bothEyes(page, samples.map((x) => x.p));
  // A sample another shell part stands in front of (the gauge hood over the gauges' top bar) is not seen.
  const hits = [];
  for (let eye = 0; eye < 2; eye++) hits.push(await q2(page, ({ pts, eye }) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, eye), { pts: samples.map((x) => x.p), eye }));
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = false;
    window.__MOUTHLIFE_QUEST__.hideLayer('dash', false);
  });
  await xrFrames(page, 3);
  const notes = [];
  const seen = [0, 0];
  let failedEdges = 0;
  for (let eye = 0; eye < 2; eye++) {
    for (let e = 0; e < samples.length; e += N) {
      let shown = 0;
      let changed = 0;
      for (let s = e; s < e + N; s++) {
        const h = hits[eye][s];
        if (!inStereoNdc(eyes[eye].ndc[s]) || (h && h.name !== 'cab-bezel' && h.name !== 'cab-rivet')) continue;
        shown++;
        if (nearChange(bOn, bOff, toStereoPx(eyes[eye].ndc[s], eye)) >= BEZEL_MIN_CHANGE) changed++;
      }
      const tag = `${samples[e].name} ${samples[e].edge} ${eye ? 'R' : 'L'}`;
      if (shown < 5) {
        notes.push(`${tag} not seen`);
        continue;
      }
      seen[eye]++;
      const short = changed / shown < BEZEL_EDGE_SHARE;
      if (short) failedEdges++;
      notes.push(`${tag} ${changed}/${shown}${short ? ' SHORT' : ''}`);
    }
  }
  check(
    `${label}: the bezel frames each dash card in both eyes: along every edge seen, the band between its rims changes with the bezel off`,
    seen[0] >= 6 && seen[1] >= 6 && failedEdges === 0,
    `${seen[0]} edges seen by the left eye, ${seen[1]} by the right; ${failedEdges} edges short of ${Math.round(BEZEL_EDGE_SHARE * 100)}% changed by ${BEZEL_MIN_CHANGE}+: ${notes.join(', ')}`,
  );
  // G1 fix: the binnacle's struts stay out of the bristles' field: in both eyes, at the seat and at a
  // lean either way, no strut sample lies over the base brush's sweep fan (at the scrub's peak) or any
  // tuft, and every seen sample keeps STRUT_MIN_GAP_PX from the fan. The frame is frozen and every
  // hook read in one pinned state. The brush stands on the street now and no longer rides HYDRA-1's hover
  // (sin(6.5 t) x 0.08): the clearance is still the least over that bob at rest and at both extremes, so a
  // brush that moved with it again would show. The widest fan
  // (Bass with overdrive) is measured and printed too but not gated: it spreads past both cards' outer
  // corners and behind the gauges card, so no strut from the frames can clear it without moving them.
  const strutOverlaps = [];
  const strutShort = [];
  const strutFails = [];
  const now = await q2(page, () => {
    const q = window.__MOUTHLIFE_QUEST__;
    const t = q.pinVisualClock(null);
    q.pinVisualClock(t);
    return t;
  });
  const bobPeriod = (2 * Math.PI) / 6.5;
  const bobBase = Math.ceil((now + 1) / bobPeriod) * bobPeriod;
  release = await freezeFrame(page);
  try {
    for (const fan of STRUT_FANS) {
      for (const [phase, dt] of STRUT_BOB_PHASES) {
        await q2(page, (t) => window.__MOUTHLIFE_QUEST__.pinVisualClock(t), bobBase + dt);
        await xrFrames(page, 4);
        for (const [pose, head, minSeen] of STRUT_POSES) {
          await setHead(page, head, 4);
          const r = await strutClearance(page, fan);
          r.eyes.forEach((e, k) => {
            const eye = k ? 'R' : 'L';
            strutReport.push({ label, fan, phase, pose, eye, ...e, fanY: r.fanY });
            if (fan !== 'base') return;
            for (const o of e.overlaps) strutOverlaps.push(`${fan} fan, ${pose}, ${phase}: ${eye} ${o}`);
            if (e.overlaps.length === 0 && e.near.d < STRUT_MIN_GAP_PX) strutOverlaps.push(`${fan} fan, ${pose}, ${phase}: ${eye} strut ${e.near.strut} sample ${e.near.k} at ${e.near.d.toFixed(0)} px from the fan (at least ${STRUT_MIN_GAP_PX})`);
            // No vacuous pass: the one arm (on the right) shows at least 8 samples at the seat and at a
            // lean right; at a lean left it may leave the view.
            e.seen.forEach((n, i) => n < minSeen[i] && strutShort.push(`${fan} fan, ${pose}, ${phase}: ${eye} strut ${i} seen at ${n} of ${STRUT_SAMPLES} samples (at least ${minSeen[i]})`));
            if (e.fieldSeen < 3) strutFails.push(`${fan} fan, ${pose}, ${phase}: ${eye} the fan not seen (${e.fieldSeen} points)`);
          });
        }
      }
    }
  } finally {
    await release();
  }
  const worst = (fan, pose) => Math.min(...strutReport.filter((r) => r.label === label && r.fan === fan && r.pose === pose).map((r) => r.near.d));
  const summary = STRUT_POSES.map(([pose]) => `${pose} ${worst('base', pose).toFixed(0)} px`).join(', ');
  const widest = strutReport.filter((r) => r.label === label && r.fan === 'widest');
  const widestOver = widest.filter((r) => r.overlaps.length > 0).length;
  console.log(`NOTE  ${label}: the widest sweep fan (Bass with overdrive, not gated): struts over it in ${widestOver} of ${widest.length} pose x phase x eye rows; least gap ${STRUT_POSES.map(([pose]) => `${pose} ${worst('widest', pose).toFixed(0)} px`).join(', ')}`);
  check(
    `${label}: the binnacle's struts stay ${STRUT_MIN_GAP_PX}+ px clear of the bristles' field (the base brush's sweep fan at the scrub's peak, and every tuft) in both eyes, at the seat and at a lean either way, over HYDRA-1's hover bob, each strut seen`,
    strutOverlaps.length === 0 && strutShort.length === 0 && strutFails.length === 0,
    [...strutOverlaps, ...strutShort, ...strutFails].join('; ') || `least gap to the base fan over the bob, both eyes: ${summary}`,
  );
  await setHead(page, CAB_HEAD);
}

/** The strut clearance round's fans, bob phases (render-clock offsets from a bob rest) and head poses (with the least samples the arm must show per eye). */
const STRUT_FANS = ['base', 'widest'];
const STRUT_BOB_PHASES = [['at rest', 0], ['bobbed up', Math.PI / 13], ['bobbed down', (3 * Math.PI) / 13]];
const STRUT_POSES = [
  ['the seat', CAB_HEAD, [8]],
  ['a lean right', { ...CAB_HEAD, z: CAB_HEAD.z - 0.3, x: 0.12, pitch: -0.35 }, [8]],
  ['a lean left', { ...CAB_HEAD, z: CAB_HEAD.z - 0.3, x: -0.12, pitch: -0.35 }, [0]],
];
const STRUT_SAMPLES = 41;
/**
 * The least gap (px, 960 x 600 per eye) between a seen strut sample and the base fan's outline. Set from
 * the measured worst case, not ahead of it: 43 px (a lean right, bobbed up, left eye), deterministic under
 * the pinned clock and pose (identical over 6 runs), rounded down to 40; 50 px (the seat, right eye) since
 * the cards face the eye and the arm starts at the gauges' side. The fan's outline is the hull of
 * its seen points, which is never smaller than the real sector, so the gap it gives is conservative. The
 * widest fan (the Bass upgrade with overdrive) overlaps the struts and is printed, not judged: a
 * documented deviation, on the headset-day list.
 */
const STRUT_MIN_GAP_PX = 40;
/** Every row of the strut clearance round (printed after the run). */
const strutReport = [];

/**
 * The binnacle struts against the bristles' field in both eyes at the current head pose. The field is
 * the tufts' sweep fan (`fan`: 'base' or 'widest', at the scrub's peak) as the eye sees it: its points in
 * view, not behind the cab's shell, not under a dash card (the cards draw over everything). A strut is
 * sampled along its axis (sample 0 at the card, the last at the pillar); a sample counts where the eye
 * sees it: in view, not under a card, not behind another part of the shell. Per eye: every seen strut
 * sample inside the field's outline or a tuft's silhouette, how many samples of each strut are seen, and
 * the closest seen sample to the field's outline (its gap in pixels, strut, sample and pixel).
 */
const FAN_POINTS = 11 * 25;
async function strutClearance(page, fan) {
  const st = await cabState(page);
  const struts = await q2(page, () => window.__MOUTHLIFE_QUEST__.binnacleStrutAxes());
  const fieldAll = await q2(page, (f) => window.__MOUTHLIFE_QUEST__.bristleFieldPoints(f), fan);
  const tufts = await q2(page, () => window.__MOUTHLIFE_QUEST__.tuftPoints());
  const [o, ox] = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabToWorld([{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }]));
  const l = Math.hypot(ox.x - o.x, ox.y - o.y, ox.z - o.z);
  const R = { x: (ox.x - o.x) / l, y: (ox.y - o.y) / l, z: (ox.z - o.z) / l };
  const side = (p, r, k) => ({ x: p.x + R.x * r * k, y: p.y + R.y * r * k, z: p.z + R.z * r * k });
  const sil = tufts.map((t) => [side(t.root, t.radius, -1), side(t.root, t.radius, 1), side(t.tip, t.tipRadius, 1), side(t.tip, t.tipRadius, -1)]);
  const last = STRUT_SAMPLES - 1;
  const samples = struts.flatMap((s, i) => Array.from({ length: STRUT_SAMPLES }, (_v, k) => ({ i, k, p: { x: s.from.x + ((s.to.x - s.from.x) * k) / last, y: s.from.y + ((s.to.y - s.from.y) * k) / last, z: s.from.z + ((s.to.z - s.from.z) * k) / last } })));
  const pts = [...samples.map((s) => s.p), ...fieldAll, ...sil.flat(), ...st.dash.corners, ...st.dash.gaugeCorners];
  const eyes = await bothEyes(page, pts);
  const hits = await q2(page, (p) => [0, 1].map((e) => window.__MOUTHLIFE_QUEST__.xrFirstHit(p, e)), [...samples.map((s) => s.p), ...fieldAll]);
  const radius = struts[0]?.radius ?? 0;
  const out = [];
  for (let e = 0; e < 2; e++) {
    const ndc = eyes[e].ndc;
    const px = ndc.map(toPx);
    const nS = samples.length;
    const nF = fieldAll.length;
    const off = nS + nF;
    const silHulls = sil.map((_t, j) => hull(px.slice(off + j * 4, off + j * 4 + 4)));
    const cards = [hull(px.slice(off + sil.length * 4, off + sil.length * 4 + 4)), hull(px.slice(off + sil.length * 4 + 4, off + sil.length * 4 + 8))];
    const underCard = (q) => cards.some((c) => insideConvex(c, q));
    const fieldPx = [];
    for (let k = 0; k < nF; k++) {
      const h = hits[e][nS + k];
      if (inNdc(ndc[nS + k]) && (h === null || !h.cab) && !underCard(px[nS + k])) fieldPx.push(px[nS + k]);
    }
    const res = { fieldSeen: fieldPx.length, seen: struts.map(() => 0), overlaps: [], near: { d: Infinity, strut: -1, k: -1, x: NaN, y: NaN } };
    out.push(res);
    if (fieldPx.length < 3) continue;
    const fieldHull = hull(fieldPx);
    for (let k = 0; k < nS; k++) {
      const h = hits[e][k];
      // Seen: in view, not under a card, and the eye's ray meets nothing of the shell before the strut itself.
      const hidden = h !== null && h.cab && h.name !== 'cab-binnacle-strut' && h.gap > radius * 2;
      if (!inNdc(ndc[k]) || underCard(px[k]) || hidden) continue;
      const q = px[k];
      res.seen[samples[k].i]++;
      if (insideConvex(fieldHull, q)) res.overlaps.push(`strut ${samples[k].i} sample ${samples[k].k} over the sweep fan at (${q.x.toFixed(0)}, ${q.y.toFixed(0)})`);
      silHulls.forEach((t, j) => insideConvex(t, q) && res.overlaps.push(`strut ${samples[k].i} sample ${samples[k].k} over tuft ${j}`));
      const d = distToPoly(fieldHull, q);
      if (d < res.near.d) res.near = { d, strut: samples[k].i, k: samples[k].k, x: q.x, y: q.y };
    }
    // One line per strut is enough to read.
    res.overlaps = res.overlaps.filter((x, i, all) => all.findIndex((y) => y.split(' sample ')[0] === x.split(' sample ')[0]) === i);
  }
  const fanY = fieldAll.reduce((sum, p) => sum + p.y, 0) / Math.max(1, fieldAll.length);
  return { eyes: out, fanY };
}

/** Whether a point lies inside a convex polygon (either winding). */
function insideConvex(poly, q) {
  let sign = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const c = (b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x);
    if (c === 0) continue;
    if (sign === 0) sign = Math.sign(c);
    else if (Math.sign(c) !== sign) return false;
  }
  return true;
}

/** A point's distance to a convex polygon's outline (0 inside). */
function distToPoly(poly, p) {
  if (insideConvex(poly, p)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const q = poly[i];
    const r = poly[(i + 1) % poly.length];
    const dx = r.x - q.x;
    const dy = r.y - q.y;
    const t = Math.max(0, Math.min(1, ((p.x - q.x) * dx + (p.y - q.y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p.x - (q.x + dx * t), p.y - (q.y + dy * t)));
  }
  return best;
}


// ---- G1.4: HYDRA-1's lamps: the antenna star, the halos, the jewels ----

/** The star's colour (HYDRA-1's teal) and how much of its box it must fill, and its on/off change. */
const STAR_MIN_SHARE = 0.25;
const STAR_MIN_CHANGE = 150;
/** A halo is seen when this share of the points on a ring at 60% of its radius change by HALO_MIN_CHANGE. */
const HALO_RING_SHARE = 0.6;
const HALO_MIN_CHANGE = 20;
/** The halo guard: each at most this many degrees across from either eye at the seat. */
const HALO_MAX_DEG = 4;

/** A render-clock moment at the star's pulse peak (or trough) a little ahead of `now`. */
function pulseMoment(now, peak = true) {
  const period = (2 * Math.PI) / 1.6;
  return Math.ceil((now + 30) / period) * period + (peak ? period / 4 : (3 * period) / 4);
}

/** A pinned picture at a render-clock moment (frames still run, so everything settles). */
async function pinnedAt(page, name, moment) {
  await q2(page, (t) => window.__MOUTHLIFE_QUEST__.pinVisualClock(t), moment);
  await xrFrames(page, 4);
  return shoot(page, name);
}

/** The lamps' halos in cartridge units, by name. */
const lampState = (page) => q2(page, () => window.__MOUTHLIFE_QUEST__.lampState);

/** Points on a ring round `centre` (cartridge units) facing the left eye, `radius` across its middle. */
async function facingRing(page, centre, radius, n = 16) {
  const eye = (await bothEyes(page, [centre]))[0].eye;
  const d = { x: centre.x - eye.x, y: centre.y - eye.y, z: centre.z - eye.z };
  const norm = (v) => {
    const l = Math.hypot(v.x, v.y, v.z);
    return { x: v.x / l, y: v.y / l, z: v.z / l };
  };
  const cross = (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
  const R = norm(cross(d, { x: 0, y: 1, z: 0 }));
  const U = norm(cross(R, d));
  const out = [];
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    const c = Math.cos(a) * radius;
    const s = Math.sin(a) * radius;
    out.push({ x: centre.x + R.x * c + U.x * s, y: centre.y + R.y * c + U.y * s, z: centre.z + R.z * c + U.z * s });
  }
  return out;
}

/** Points on a ring at `frac` of a halo's radius (a halo faces the eye). */
const haloRing = (page, h, frac, n = 16) => facingRing(page, h.centre, h.radius * frac, n);

/** The share of a halo's ring points (left eye, in view) whose pixels change by HALO_MIN_CHANGE between two pictures. */
async function haloRingShare(page, h, on, off) {
  const ring = await haloRing(page, h, 0.6);
  const px = await eyePx(page, ring);
  const shown = px.filter((p) => p.inView);
  const changed = shown.filter((p) => nearChange(on, off, p) >= HALO_MIN_CHANGE).length;
  return { share: shown.length ? changed / shown.length : 0, shown: shown.length };
}

/**
 * The lamps from the seat, on pinned frames. The antenna star (looking up-forward, the halos left out):
 * its box mostly HYDRA-1's teal at the pulse's peak, and a large change with the lamps off. The halos
 * (a separate pair, the lamps on): a ring round the star's and each lens's middle changes with the halos
 * off. The halo guard: each at most 4° across from either eye at the seat; the six's projected areas
 * summed per eye at the closest lean (reported). The jewels: Surge set full through the sim, the Surge
 * jewel turns from teal to gold (and the star flashes). Reduce Motion: the pulse holds still between two
 * moments, a seal's flash still turns the star gold.
 */
async function cabLampChecks(page, label) {
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  const UP = { ...CAB_HEAD, pitch: 0.55 };
  await setHead(page, UP, 4);
  const now = await q2(page, () => window.__MOUTHLIFE_QUEST__.pinVisualClock(null));
  const peak = pulseMoment(now, true);
  const trough = pulseMoment(now, false);
  const st0 = await lampState(page);
  const star = st0.halos.star;
  const box = await eyeBox(page, st0.starOutline, 0);
  let starOn;
  let starOff;
  let haloOn;
  let haloOff;
  let troughPng;
  let glowOn;
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdVisuals(true));
  try {
    await shoot(page, 'g1-lamps-up');
    // The star and its halo together (for the glow between its arms), then the star alone (the halos
    // left out), then neither; the halos alone (the lamps left out), then neither.
    glowOn = await rgba(page, await pinnedAt(page, 'g1-star-glow', peak));
    await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('cabHalos', true));
    starOn = await pinnedAt(page, 'g1-star-on', peak);
    troughPng = await pinnedAt(page, 'g1-star-trough', trough);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('cabLamps', true));
    starOff = await pinnedAt(page, 'g1-star-off', peak);
    haloOff = await rgba(page, starOff);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('cabHalos', false));
    haloOn = await rgba(page, await pinnedAt(page, 'g1-halos-alone', peak));
  } finally {
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.hideLayer('cabLamps', false);
      window.__MOUTHLIFE_QUEST__.hideLayer('cabHalos', false);
    });
  }
  const [[teal]] = await colourShares(page, starOn, [box], [TEAL_RETICLE]);
  const [starChange] = await maxChange(page, starOn, starOff, [box]);
  const [pulseChange] = await maxChange(page, starOn, troughPng, [box]);
  check(`${label}: the antenna's five-point star from the seat: its box at least ${STAR_MIN_SHARE * 100}% HYDRA-1's teal, a change of ${STAR_MIN_CHANGE}+ with the lamps off`, box.inView && teal >= STAR_MIN_SHARE && starChange >= STAR_MIN_CHANGE, `teal ${(teal * 100).toFixed(0)}% of a ${Math.round(box.x1 - box.x0)} x ${Math.round(box.y1 - box.y0)} px box, max change ${starChange}`);
  check(`${label}: the star pulses (its peak and its trough differ)`, pulseChange >= 20, `max change ${pulseChange}`);
  // The star's halo is smaller than the star, so it shows in the five notches between the arms: a point
  // out from each notch, halfway to the halo's rim, changes with the halos off (the lamps on in both).
  {
    const sc = star.centre;
    const notches = st0.starOutline.filter((_p, i) => i % 2 === 1).map((p) => {
      const v = { x: p.x - sc.x, y: p.y - sc.y, z: p.z - sc.z };
      const rin = Math.hypot(v.x, v.y, v.z);
      const k = (rin + star.radius) / 2 / rin;
      return { x: sc.x + v.x * k, y: sc.y + v.y * k, z: sc.z + v.z * k };
    });
    const npx = (await eyePx(page, notches)).filter((p) => p.inView);
    const starOnPx = await rgba(page, starOn);
    const glowing = npx.filter((p) => nearChange(glowOn, starOnPx, p) >= HALO_MIN_CHANGE).length;
    check(`${label}: the star's halo glows in the notches between its arms (a point out from at least 4 of the 5 changes by ${HALO_MIN_CHANGE}+ with the halos off, the star shown)`, npx.length === 5 && glowing >= 4, `${glowing} of ${npx.length} notches; changes ${npx.map((p) => nearChange(glowOn, starOnPx, p)).join(', ')}`);
  }
  // Its size from the seat, per eye: glancing up (this pose) and looking straight up.
  const starPx = async () => {
    const eyes = await bothEyes(page, st0.starOutline);
    return eyes.map((e) => {
      const px = e.ndc.map(toPx);
      const xs = px.map((p) => p.x);
      const ys = px.map((p) => p.y);
      const inView = e.ndc.every((n) => Math.abs(n.x) <= 1 && Math.abs(n.y) <= 1 && n.z < 1);
      return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), inView };
    });
  };
  const glance = await starPx();
  await setHead(page, { ...CAB_HEAD, pitch: 1.5 }, 4);
  const straight = await starPx();
  await setHead(page, UP, 4);
  const fmtPx = (r) => r.map((e, i) => `${i ? 'R' : 'L'} ${e.w.toFixed(0)} x ${e.h.toFixed(0)} px${e.inView ? '' : ' (not wholly in view)'}`).join(', ');
  const eyeS = (await bothEyes(page, [star.centre]))[0].eye;
  const tipS = st0.starOutline[0];
  const starDeg = (2 * 180 / Math.PI) * Math.atan(Math.hypot(tipS.x - star.centre.x, tipS.y - star.centre.y, tipS.z - star.centre.z) / Math.hypot(star.centre.x - eyeS.x, star.centre.y - eyeS.y, star.centre.z - eyeS.z));
  starReport.push({ label, text: `antenna star ${starDeg.toFixed(1)}° across; glancing up (pitch 0.55): ${fmtPx(glance)}; looking straight up (pitch 1.5): ${fmtPx(straight)} (canvas ${VIEWPORT.width} x ${VIEWPORT.height})` });
  // The 24 px gate is set for this 960 px wide eye: the star's projected width is analytic (its outer
  // radius over its distance, through the eye's projection), so it moves only with LAMPS.antenna or the
  // canvas. G1 fix 2 grew the star 8.8% (26 px -> 28 px glancing up, 37 x 49 px looking straight up).
  check(`${label}: glancing up, the antenna star is at least 24 px across in each eye (canvas ${VIEWPORT.width} wide)`, glance.every((e) => e.inView && e.w >= 24), fmtPx(glance));
  const starRing = await haloRingShare(page, star, haloOn, haloOff);
  // The lenses' halos from the seat's head pose, the lamps left out.
  await setHead(page, CAB_HEAD, 4);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('cabLamps', true));
  const lensOn = await rgba(page, await pinnedAt(page, 'g1-halos-lens-on', peak));
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('cabHalos', true));
  const lensOff = await rgba(page, await pinnedAt(page, 'g1-halos-lens-off', peak));
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.hideLayer('cabHalos', false);
    window.__MOUTHLIFE_QUEST__.hideLayer('cabLamps', false);
  });
  const st1 = await lampState(page);
  const lensL = await haloRingShare(page, st1.halos['lens-left'], lensOn, lensOff);
  const lensR = await haloRingShare(page, st1.halos['lens-right'], lensOn, lensOff);
  check(
    `${label}: the halos glow round the star and both headlamp lenses on their own (the lamps left out, a ring at 60% of each halo's radius changes with the halos off)`,
    [starRing, lensL, lensR].every((r) => r.shown >= 8 && r.share >= HALO_RING_SHARE),
    `star ${(starRing.share * 100).toFixed(0)}% of ${starRing.shown}, left lens ${(lensL.share * 100).toFixed(0)}% of ${lensL.shown}, right lens ${(lensR.share * 100).toFixed(0)}% of ${lensR.shown}`,
  );
  // The halo guard from the seat, and the closest lean's areas.
  const seat = await q2(page, () => [0, 1].map((e) => window.__MOUTHLIFE_QUEST__.haloFootprint(e)));
  const widest = Math.max(...seat.flat().map((h) => h.deg));
  check(`${label}: every halo is at most ${HALO_MAX_DEG}° across from either eye at the seat`, seat.every((e) => e.length === 12) && widest <= HALO_MAX_DEG, seat.map((e, i) => `${i ? 'R' : 'L'} ${e.map((h) => `${h.name} ${h.deg.toFixed(2)}°`).join(', ')}`).join('; '));
  await setHead(page, { ...CAB_HEAD, z: CAB_HEAD.z - 0.4, pitch: -0.45 }, 6);
  const lean = await q2(page, () => [0, 1].map((e) => window.__MOUTHLIFE_QUEST__.haloFootprint(e)));
  const leanArea = lean.map((e) => e.reduce((s, h) => s + h.area, 0));
  check(`${label}: at the closest lean (0.4 m ahead), the twelve halos together cover under 1% of each eye`, leanArea.every((a) => a < 0.01), `left ${(leanArea[0] * 100).toFixed(3)}%, right ${(leanArea[1] * 100).toFixed(3)}% of the eye; widest ${Math.max(...lean.flat().map((h) => h.deg)).toFixed(2)}°`);
  // The jewels: Surge from empty to full through the sim; the jewel's box from teal to gold.
  const GAUGE_LOOK = { ...CAB_HEAD, yaw: -0.42, pitch: -0.32 };
  await setHead(page, GAUGE_LOOK, 4);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setSurge(0));
  await xrFrames(page, 8);
  const st1j = await lampState(page);
  const jBox = await eyeBox(page, await facingRing(page, st1j.halos['jewel-surge'].centre, st1j.sizes.jewel * 1.2, 12), 0);
  const flashes0 = (await lampState(page)).flashes;
  const empty = await pinnedAt(page, 'g1-jewels-empty', peak);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setSurge(100));
  await xrFrames(page, 8);
  const st2 = await lampState(page);
  const full = await pinnedAt(page, 'g1-jewels-full', peak);
  const [[goldBefore, tealBefore]] = await colourShares(page, empty, [jBox], [GOLD, TEAL]);
  const [[goldAfter]] = await colourShares(page, full, [jBox], [GOLD, TEAL]);
  check(
    `${label}: the Surge jewel mirrors the gauge: Surge full through the sim turns it gold (from teal), and the star flashes`,
    jBox.inView && goldAfter >= 0.3 && goldBefore <= 0.05 && st2.colors['jewel-surge'] === 0xfacc15 && st2.flashes === flashes0 + 1,
    `gold ${(goldBefore * 100).toFixed(0)}% -> ${(goldAfter * 100).toFixed(0)}% (teal before ${(tealBefore * 100).toFixed(0)}%) of a ${Math.round(jBox.x1 - jBox.x0)} x ${Math.round(jBox.y1 - jBox.y0)} px box; flashes ${flashes0} -> ${st2.flashes}`,
  );
  // Reduce Motion: the pulse holds; a seal's flash still turns the star gold.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await setHead(page, UP, 4);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('cabHalos', true));
  let still1;
  let still2;
  let flashPng;
  try {
    // Well after the Surge's flash (pinned at the peak above), a peak and a trough moment.
    const later = 10 * ((2 * Math.PI) / 1.6);
    still1 = await pinnedAt(page, 'g1-star-still-1', peak + later);
    still2 = await pinnedAt(page, 'g1-star-still-2', trough + later);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.lampFlash());
    flashPng = await pinnedAt(page, 'g1-star-flash-still', trough + later + 0.5);
  } finally {
    await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('cabHalos', false));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  }
  const [stillChange] = await maxChange(page, still1, still2, [box]);
  const [[goldFlash]] = await colourShares(page, flashPng, [box], [GOLD]);
  check(`${label}: under Reduce Motion the star's pulse holds (peak and trough moments the same) and a seal's flash still turns it gold`, stillChange === 0 && goldFlash >= STAR_MIN_SHARE, `max change ${stillChange}, gold ${(goldFlash * 100).toFixed(0)}% of the star's box`);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.pinVisualClock(null);
    window.__MOUTHLIFE_QUEST__.holdVisuals(false);
  });
  await setHead(page, CAB_HEAD);
}

// ---- G1.5: the stick and the lever ----

/** A convex hull (pixel points), counter-clockwise. */
function hull(pts) {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** Whether two convex polygons (pixel points) overlap (separating axes). */
function convexOverlap(A, B) {
  for (const P of [A, B]) {
    for (let i = 0; i < P.length; i++) {
      const a = P[i];
      const b = P[(i + 1) % P.length];
      const n = { x: b.y - a.y, y: a.x - b.x };
      const proj = (Q) => Q.map((q) => q.x * n.x + q.y * n.y);
      const pa = proj(A);
      const pb = proj(B);
      if (Math.max(...pa) < Math.min(...pb) || Math.max(...pb) < Math.min(...pa)) return false;
    }
  }
  return true;
}

/**
 * The controls' clearance in both eyes at one pose (the cab held, the controls settled): the stick's and
 * the lever's projected hulls must not meet any bristle tuft's silhouette, the patch where the tufts
 * meet the street, or either card. Returns the overlaps found (empty when clear) and how much was tested.
 */
async function controlClearance(page) {
  const st = await cabState(page);
  const pts = await q2(page, () => window.__MOUTHLIFE_QUEST__.controlPoints());
  const tufts = await q2(page, () => window.__MOUTHLIFE_QUEST__.tuftPoints());
  const [o, ox] = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabToWorld([{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }]));
  const l = Math.hypot(ox.x - o.x, ox.y - o.y, ox.z - o.z);
  const R = { x: (ox.x - o.x) / l, y: (ox.y - o.y) / l, z: (ox.z - o.z) / l };
  const side = (p, r, s) => ({ x: p.x + R.x * r * s, y: p.y + R.y * r * s, z: p.z + R.z * r * s });
  const silhouettes = tufts.map((t) => [side(t.root, t.radius, -1), side(t.root, t.radius, 1), side(t.tip, t.tipRadius, 1), side(t.tip, t.tipRadius, -1)]);
  const patch = tufts.flatMap((t) => [side(t.root, t.radius * 1.5, -1), side(t.root, t.radius * 1.5, 1)]);
  const groups = { stick: pts.stick, lever: pts.lever };
  const all = [...pts.stick, ...pts.lever, ...silhouettes.flat(), ...patch, ...st.dash.corners, ...st.dash.gaugeCorners];
  const eyes = await bothEyes(page, all);
  const overlaps = [];
  let tested = 0;
  for (let e = 0; e < 2; e++) {
    let k = 0;
    const take = (n) => {
      const px = eyes[e].ndc.slice(k, k + n).map(toPx);
      k += n;
      return px;
    };
    const stick = hull(take(groups.stick.length));
    const lever = hull(take(groups.lever.length));
    const sil = silhouettes.map(() => hull(take(4)));
    const patchHull = hull(take(patch.length));
    const goal = hull(take(4));
    const gauges = hull(take(4));
    const targets = [...sil.map((s, i) => [`tuft ${i}`, s]), ['contact patch', patchHull], ['goal card', goal], ['gauges card', gauges]];
    for (const [cn, c] of [['stick', stick], ['lever', lever]]) {
      for (const [tn, t] of targets) {
        tested++;
        if (convexOverlap(c, t)) overlaps.push(`${e ? 'R' : 'L'} ${cn} over ${tn}`);
      }
    }
  }
  return { overlaps, tested, tufts: tufts.length };
}

/** Lets the controls settle (they follow real frame time, so held visuals do not stop them). */
async function settleControls(page) {
  await xrFrames(page, 12);
}

/**
 * The stick and the lever mirror the inputs with the cab held still: the stick tips 15°+ pushed
 * forward and its box changes (neutral against pushed, same cab pose, so a stick not wired to the input
 * cannot pass); the lever pulls with the scrub trigger, back to rest on release and when the right
 * controller is lost. In both eyes at neutral, full stick on both axes, full trigger, grip and a lean,
 * neither control meets a tuft's silhouette, the contact patch or a card.
 */
async function cabControlChecks(page, label) {
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(true);
    window.__MOUTHLIFE_QUEST__.holdVisuals(true);
  });
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  const LOOK = { ...CAB_HEAD, pitch: -0.62 };
  await setHead(page, LOOK, 4);
  await settleControls(page);
  const c0 = await q2(page, () => window.__MOUTHLIFE_QUEST__.controlState);
  const pts = await q2(page, () => window.__MOUTHLIFE_QUEST__.controlPoints());
  const stickBox = await eyeBox(page, pts.stick, -4);
  const leverBox = await eyeBox(page, pts.lever, -4);
  const neutral = await shoot(page, 'g1-controls-neutral');
  await padStick(page, 'left', 0, -1);
  await padButton(page, 'right', 'trigger', 1);
  await settleControls(page);
  const c1 = await q2(page, () => window.__MOUTHLIFE_QUEST__.controlState);
  const pushed = await shoot(page, 'g1-controls-pushed');
  const [stickChange, leverChange] = await maxChange(page, neutral, pushed, [stickBox, leverBox]);
  const seatSame = await q2(page, () => window.__MOUTHLIFE_QUEST__.sim.probe);
  check(
    `${label}: the stick tips with the left stick (15°+ forward) and the lever pulls with scrub, each one's box changing (100+) with the cab held still`,
    Math.abs(c0.stickDeg.x) < 0.5 && c1.stickDeg.x <= -15 && c0.lever.level < 0.05 && c1.lever.level > 0.95 && stickChange >= 100 && leverChange >= 100 && stickBox.inView && leverBox.inView && Math.hypot(seatSame.x - TORONTO_START.x, seatSame.z - TORONTO_START.z) < 1e-9,
    `stick ${c0.stickDeg.x.toFixed(1)}° -> ${c1.stickDeg.x.toFixed(1)}°, lever ${c0.lever.level.toFixed(2)} -> ${c1.lever.level.toFixed(2)}; max change stick ${stickChange}, lever ${leverChange}`,
  );
  await padButton(page, 'right', 'trigger', 0);
  await settleControls(page);
  const released = (await q2(page, () => window.__MOUTHLIFE_QUEST__.controlState)).lever.level;
  await padButton(page, 'right', 'trigger', 1);
  await settleControls(page);
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.controllers.right.connected = false;
  });
  await settleControls(page);
  const lost = (await q2(page, () => window.__MOUTHLIFE_QUEST__.controlState)).lever.level;
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.controllers.right.connected = true;
  });
  await padButton(page, 'right', 'trigger', 0);
  await padStick(page, 'left', 0, 0);
  await settleControls(page);
  check(`${label}: the lever goes back to rest when scrub is let go, and when the right controller is lost`, released < 0.02 && lost < 0.02, `lever ${released.toFixed(3)} after release, ${lost.toFixed(3)} with the controller gone`);
  // Clearance in both eyes.
  const poses = [
    ['neutral', async () => {}],
    ['full stick ahead-right', async () => padStick(page, 'left', 1, -1)],
    ['full stick back-left', async () => padStick(page, 'left', -1, 1)],
    ['full trigger', async () => padButton(page, 'right', 'trigger', 1)],
    ['grip', async () => padButton(page, 'left', 'squeeze', 1)],
    ['a lean', async () => setHead(page, { ...CAB_HEAD, z: CAB_HEAD.z - 0.3, x: 0.12, pitch: -0.35 }, 4)],
  ];
  const notes = [];
  let overlaps = [];
  await setHead(page, CAB_HEAD, 4);
  for (const [name, set] of poses) {
    await set();
    await settleControls(page);
    const r = await controlClearance(page);
    overlaps = overlaps.concat(r.overlaps.map((x) => `${name}: ${x}`));
    notes.push(`${name} ${r.tested} pairs over ${r.tufts} tufts`);
    await padStick(page, 'left', 0, 0);
    await padButton(page, 'right', 'trigger', 0);
    await padButton(page, 'left', 'squeeze', 0);
    await setHead(page, CAB_HEAD, 2);
  }
  check(`${label}: in both eyes the stick and the lever stay clear of every tuft, the contact patch and both cards (neutral, full stick both ways, full trigger, grip, a lean)`, overlaps.length === 0, overlaps.length ? overlaps.join('; ') : notes.join('; '));
  // D1: Left-handed swaps stick & lever (right stick drives, left trigger scrubs) and stays clear of tufts/cards.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ hand: 'left', oneHanded: false }));
  await setHead(page, LOOK, 4);
  await settleControls(page);
  await padStick(page, 'right', 0, -1);
  await padButton(page, 'left', 'trigger', 1);
  await settleControls(page);
  const cLeft = await q2(page, () => window.__MOUTHLIFE_QUEST__.controlState);
  await shoot(page, 'd1-controls-left-handed');
  await setHead(page, CAB_HEAD, 4);
  await settleControls(page);
  const leftClear = await controlClearance(page);
  await padStick(page, 'right', 0, 0);
  await padButton(page, 'left', 'trigger', 0);
  // D1: One-handed drives stick + scrubs lever from a single right controller while left is disconnected.
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.setComfort({ hand: 'right', oneHanded: true });
    window.__MOUTHLIFE_IWER__.controllers.left.connected = false;
  });
  await padStick(page, 'right', 0, -1);
  await padButton(page, 'right', 'trigger', 1);
  await settleControls(page);
  const cOne = await q2(page, () => window.__MOUTHLIFE_QUEST__.controlState);
  await padStick(page, 'right', 0, 0);
  await padButton(page, 'right', 'trigger', 0);
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.controllers.left.connected = true;
    window.__MOUTHLIFE_QUEST__.setComfort({ hand: 'right', oneHanded: false });
  });
  await settleControls(page);
  check(
    `${label}: D1 left-handed swaps stick/lever cleanly and one-handed drives both from one controller`,
    cLeft.stickDeg.x <= -15 && cLeft.lever.level > 0.95 && leftClear.overlaps.length === 0 && cOne.stickDeg.x <= -15 && cOne.lever.level > 0.95,
    `left-handed stick ${cLeft.stickDeg.x.toFixed(1)}°, lever ${cLeft.lever.level.toFixed(2)}, overlaps ${leftClear.overlaps.length}; one-handed stick ${cOne.stickDeg.x.toFixed(1)}°, lever ${cOne.lever.level.toFixed(2)}`,
  );
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdVisuals(false));
}

// ---- G1.1: the prewarm, proved on a fresh page ----

/**
 * Counts, on the page's WebGL2 context, every program link and every texture's first upload (the first
 * texImage/texStorage call on a texture object that has had none), with the names of what was bound.
 * Installed before the page's scripts, so it sees the renderer's context from the start.
 */
function SPY_GL() {
  const P = WebGL2RenderingContext.prototype;
  const spy = { links: 0, created: 0, firstUploads: 0, uploads: [], allocated: new WeakSet(), bound: new Map(), unit: 0 };
  window.__glSpy = spy;
  const wrap = (name, after) => {
    const orig = P[name];
    P[name] = function (...args) {
      const r = orig.apply(this, args);
      after.call(this, args, r);
      return r;
    };
  };
  wrap('linkProgram', () => spy.links++);
  wrap('createTexture', () => spy.created++);
  wrap('activeTexture', ([unit]) => (spy.unit = unit));
  wrap('bindTexture', ([target, tex]) => spy.bound.set(`${spy.unit}:${target}`, tex));
  const upload = function (args) {
    const target = args[0];
    // A cube face's target names the cube map's binding.
    const bindTarget = target >= 0x8515 && target <= 0x851a ? 0x8513 : target;
    const tex = spy.bound.get(`${spy.unit}:${bindTarget}`);
    if (!tex || spy.allocated.has(tex)) return;
    spy.allocated.add(tex);
    spy.firstUploads++;
    // Its size: texStorage2D(target, levels, format, w, h); texImage2D(target, level, format, w, h, …) or (…, source).
    const size = typeof args[3] === 'number' && typeof args[4] === 'number' ? `${args[3]}x${args[4]}` : args[5] && args[5].width ? `${args[5].width}x${args[5].height}` : '?';
    spy.uploads.push({ at: window.__MOUTHLIFE_QUEST__?.xrFrames ?? -1, size, stack: new Error().stack.split('\n').slice(3, 9).map((l) => l.trim().replace(/\(http[^)]*\/([^/)]+)\)/, '($1)')).join(' < ') });
    if (spy.uploads.length > 32) spy.uploads.shift();
  };
  for (const n of ['texImage2D', 'texStorage2D', 'texImage3D', 'texStorage3D', 'compressedTexImage2D']) wrap(n, upload);
}

const glSpy = (page) => q2(page, () => ({ links: window.__glSpy.links, created: window.__glSpy.created, firstUploads: window.__glSpy.firstUploads, programs: window.__MOUTHLIFE_QUEST__.prewarmState.programIds, names: window.__MOUTHLIFE_QUEST__.prewarmState.programNames }));

/**
 * The prewarm, on a fresh page no earlier round has warmed: in VR, once the session's prewarm reports
 * done, each first use (the reticle, a blink, the Porthole, Y to the table and back, a burst, a
 * disclose, a seal) must link no program, upload no texture for the first time, and add no program
 * id. Endpoint counts alone could hide a compile and a release, so every step is checked.
 */
async function prewarmRound(page, label) {
  if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: page ready`))) return;
  // The mounted city's prewarm compiles on the GPU's own time (parallel compile where the context has
  // it): waited for, up to 20 s, before VR, so a slow host does not read it while it is still running.
  const mountDone = await waitFor(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state === 'done', null, `${label}: the mounted city's prewarm finishes before VR`, 20000);
  const mount = await q2(page, () => window.__MOUTHLIFE_QUEST__.prewarmState);
  if (mountDone) check(`${label}: the mounted city's prewarm finished before VR`, mount.state === 'done', JSON.stringify({ ...mount, programIds: mount.programIds.length }));
  if (!(await enterCabVr(page, label))) return;
  const warmed = await waitFor(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state === 'done' && window.__MOUTHLIFE_QUEST__.prewarmState.presenting, null, `${label}: the session's prewarm finishes`, 20000);
  if (!warmed) return;
  await xrFrames(page, 20);
  await page.evaluate(driverSource());
  const cart = await autopilotCartridge(page);
  const afterMount = await glSpy(page);
  // G2: the sprint's programs and its atlas are already there, so the tour's zero-new check covers them.
  const g2Owners = (await q2(page, (ids) => window.__MOUTHLIFE_QUEST__.programOwners(ids), afterMount.programs)).flatMap((o) => o.owners);
  const g2Need = G2_PROGRAM_MATERIALS.filter((n) => !g2Owners.some((o) => o.includes(` ${n} on `)));
  const g2Atlas = (await q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkyState)).atlasUploaded;
  check(`${label}: after the session's prewarm the G2 programs (${G2_PROGRAM_MATERIALS.join(', ')}) are linked and the sky atlas is on the GPU`, g2Need.length === 0 && g2Atlas, `missing ${JSON.stringify(g2Need)}; atlas ${g2Atlas}`);
  const g3Need = G3_PROGRAM_MATERIALS.filter((n) => !g2Owners.some((o) => o.includes(` ${n} on `)));
  check(`${label}: after the session's prewarm the G3 programs (${G3_PROGRAM_MATERIALS.join(', ')}) are linked`, g3Need.length === 0, `missing ${JSON.stringify(g3Need)}`);
  const G4_PROGRAM_MATERIALS = ['quest-colony-columns'];
  const g4Need = G4_PROGRAM_MATERIALS.filter((n) => !g2Owners.some((o) => o.includes(` ${n} on `)));
  check(`${label}: after the session's prewarm the G4 programs (${G4_PROGRAM_MATERIALS.join(', ')}) are linked`, g4Need.length === 0, `missing ${JSON.stringify(g4Need)}`);
  // G1: check quest-cab-city separately (never change G2_PROGRAM_MATERIALS).
  const g1CityLinked = g2Owners.some((o) => o.includes(' quest-cab-city on '));
  check(`${label}: after the session's prewarm quest-cab-city is linked`, g1CityLinked, `city ${JSON.stringify(await q2(page, () => window.__MOUTHLIFE_QUEST__.cabCityState))}`);
  const steps = [];
  let last = afterMount;
  const step = async (name, act) => {
    const ok = await act();
    await xrFrames(page, 12);
    const now = await glSpy(page);
    const fresh = now.programs.filter((id) => !last.programs.includes(id));
    const newUploads = now.firstUploads - last.firstUploads;
    const owners = fresh.length > 0 ? await q2(page, (ids) => window.__MOUTHLIFE_QUEST__.programOwners(ids), fresh) : [];
    if (owners.length) {
      console.log(`      (${label}: ${name}: new programs' owners ${JSON.stringify(owners)})`);
      // The closest program already there, by its cache key: what about the variant changed.
      for (const id of fresh) {
        const key = now.names[now.programs.indexOf(id)].split(',');
        let best = null;
        for (const [k, other] of last.names.entries()) {
          const o = other.split(',');
          const diff = key.map((v, j) => (v === o[j] ? null : `${j}: ${o[j]} -> ${v}`)).filter(Boolean);
          if (o.length === key.length && (!best || diff.length < best.diff.length)) best = { id: last.programs[k], diff };
        }
        console.log(`      (${label}: ${name}: program ${id} differs from ${best?.id} at ${JSON.stringify(best?.diff.slice(0, 8))})`);
      }
    }
    const uploads = newUploads > 0 ? await q2(page, (n) => window.__glSpy.uploads.slice(-n), Math.min(newUploads, 32)) : [];
    steps.push({ name, ok, links: now.links - last.links, uploads: newUploads, created: now.created - last.created, fresh: fresh.length, freshNames: fresh.map((id) => now.names[now.programs.indexOf(id)]), uploadSizes: uploads.map((u) => u.size), uploadStacks: uploads.map((u) => u.stack) });
    last = now;
  };
  // The fresh page's own city, as the session's prewarm left it (a restart would mount a new one).
  await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
  await xrFrames(page, 6);
  await step('reticle', async () => {
    await seatAt(page, NORTH_MOUTH.x, NORTH_MOUTH.z, 0);
    await aimRightAt(page, await surface(page, 31.0, 10.5));
    return (await cabState(page)).reticle?.shown === true;
  });
  await step('blink (a zip)', async () => {
    const before = (await cabState(page)).cab.arrivalCount;
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
    await press(page, 'right', 'a-button');
    const ok = await until(async () => (await cabState(page)).cab.arrivalCount > before, 5000);
    await page.waitForTimeout(600);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
    return ok;
  });
  await aimRightUp(page);
  await step('Porthole', async () => {
    await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ glass: 'porthole' }));
    await xrFrames(page, 10);
    const ok = (await cabState(page)).cab.glass === 'porthole';
    await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ glass: 'canopy' }));
    return ok;
  });
  await step('look up at the sky', async () => {
    await seatAt(page, TORONTO_START.x, TORONTO_START.z, Math.PI / 2);
    await setHead(page, { ...CAB_HEAD, pitch: 0.9 });
    return (await q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkyState)).shown;
  });
  await step('face the skyline', async () => {
    await seatAt(page, 24, 7, -Math.PI / 2);
    await setHead(page, { ...CAB_HEAD, pitch: 0.15 });
    await xrFrames(page, 6);
    await setHead(page, CAB_HEAD);
    return (await cabState(page)).view === 'cab';
  });
  await step('Y to the table and back', async () => {
    await press(page, 'left', 'y-button');
    const atTable = await until(async () => (await cabState(page)).view === 'table', 3000);
    await xrFrames(page, 20);
    const mid = await glSpy(page);
    const midFresh = mid.programs.filter((id) => !last.programs.includes(id));
    if (midFresh.length) console.log(`      (${label}: at the table: new programs' owners ${JSON.stringify(await q2(page, (ids) => window.__MOUTHLIFE_QUEST__.programOwners(ids), midFresh))})`);
    await press(page, 'left', 'y-button');
    const back = await until(async () => (await cabState(page)).view === 'cab', 3000);
    return atTable && back;
  });
  // G3: the first bulb, gate star and glint (a seal fixture on the first gate's district), then the first crumb pop.
  await step('a first bulb, gate star and glint', async () => {
    const st = await propState(page);
    if (!st?.gates.length) return false;
    const g = st.gates[0];
    const p = gatePose(g, 'front');
    await seatAt(page, p.x, p.z, p.heading);
    await setHead(page, GATE_HEAD);
    await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, true), g.district);
    let seen = { bulb: false, gate: false, glint: false };
    await until(async () => {
      const s = await propState(page);
      seen = { bulb: seen.bulb || s.lamps.some((l) => l.lit), gate: seen.gate || s.stars.some((x) => x.group === 'gate'), glint: seen.glint || s.stars.some((x) => x.group === 'glint') };
      return seen.bulb && seen.gate && seen.glint;
    }, 4000);
    await xrFrames(page, 6);
    await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, false), g.district);
    await setHead(page, CAB_HEAD);
    return seen.bulb && seen.gate && seen.glint;
  });
  await step('a first crumb pop', async () => {
    await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
    const st = await propState(page);
    const c = st?.crumbs[0];
    if (!c) return false;
    await q2(page, (cell) => window.__MOUTHLIFE_QUEST__.setPlaqueCell(cell, 0), c.cell);
    return until(async () => (await propState(page)).crumbPops > st.crumbPops, 3000);
  });
  await step('G4 needle, columns and ring sectors', async () => {
    await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
    await xrFrames(page, 6);
    const gs = await q2(page, () => window.__MOUTHLIFE_QUEST__.guideState);
    return (
      gs.needle.visible &&
      gs.columns.length > 0 &&
      gs.rings.length > 0 &&
      gs.rings.some((r) => r.sectors.some((v) => v > 0.1))
    );
  });
  await step('a burst (mounds scrubbed clean) + G4 scrub flecks & loaded tufts', async () => {
    const pops0 = (await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState)).pops.length;
    const flecks0 = (await q2(page, () => window.__MOUTHLIFE_QUEST__.scrubFeelState)).fleckCount;
    await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
    await q2(page, ({ cart }) => {
      window.__questDriver.sweep(cart, 0, { scrub: true, full: true });
      window.__MOUTHLIFE_QUEST__.holdSim(false);
    }, { cart });
    const ok = await until(
      async () => {
        const m = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState);
        const sf = await q2(page, () => window.__MOUTHLIFE_QUEST__.scrubFeelState);
        return m.pops.length > pops0 && sf.fleckCount > flecks0;
      },
      30000,
    );
    await page.waitForTimeout(500);
    return ok;
  });
  await step('a disclose', async () => {
    await press(page, 'left', 'x-button');
    await page.waitForTimeout(400);
    return (await events(page)).some((e) => e.type === 'disclose:pulsed');
  });
  await step('a seal', async () => {
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdOn('district:sealed'));
    const ok = await until(async () => (await events(page)).some((e) => e.type === 'district:sealed'), 150000);
    // The sim holds on the seal; the seal's sweep plays on the render clock.
    await page.waitForTimeout(2500);
    return ok;
  });
  await q2(page, () => {
    window.__questDriver.stop();
    window.__MOUTHLIFE_QUEST__.holdSim(true);
  });
  const detail = steps.map((s) => `${s.name}${s.ok ? '' : ' (NOT DONE)'}: ${s.links} links, ${s.uploads} first uploads, ${s.fresh} new programs`).join('; ');
  check(`${label}: every step of the tour happened`, steps.every((s) => s.ok), detail);
  check(`${label}: after the prewarm, no first use links a program, uploads a texture for the first time or adds a program`, steps.every((s) => s.links === 0 && s.uploads === 0 && s.fresh === 0), `${detail}; programs after the session's prewarm ${afterMount.programs.length}, after the tour ${last.programs.length}`);
  prewarmReport.push({ label, afterMount: afterMount.programs.length, afterTour: last.programs.length, steps });
  for (const s of steps.filter((x) => x.fresh > 0 || x.uploads > 0)) console.log(`      (${label}: ${s.name}: new programs ${JSON.stringify(s.freshNames)}; first uploads ${JSON.stringify(s.uploadSizes)} from ${JSON.stringify(s.uploadStacks)})`);
  await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
  await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} VR: session ends`);
}

/** G4.1 + E2: records StereoPannerNode and 3D PannerNode instances created on the page's AudioContext so checks inspect real spatial audio values. */
function SPY_AUDIO() {
  window.__g4Panners = [];
  window.__g4Panners3d = [];
  window.__g4PannerWrites3d = [];
  window.__g4AudioContexts = [];
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor || !Ctor.prototype) return;
  if (typeof Ctor.prototype.createStereoPanner === 'function') {
    const orig = Ctor.prototype.createStereoPanner;
    Ctor.prototype.createStereoPanner = function (...args) {
      if (!window.__g4AudioContexts.includes(this)) window.__g4AudioContexts.push(this);
      const node = orig.apply(this, args);
      const entry = { node, setValues: [] };
      if (node && node.pan && typeof node.pan.setValueAtTime === 'function') {
        const origSet = node.pan.setValueAtTime.bind(node.pan);
        node.pan.setValueAtTime = (v, t) => {
          entry.setValues.push(v);
          return origSet(v, t);
        };
      }
      window.__g4Panners.push(entry);
      return node;
    };
  }
  if (typeof Ctor.prototype.createPanner === 'function') {
    const orig3d = Ctor.prototype.createPanner;
    Ctor.prototype.createPanner = function (...args) {
      if (!window.__g4AudioContexts.includes(this)) window.__g4AudioContexts.push(this);
      const node = orig3d.apply(this, args);
      const entry = { node, writes: [] };
      const record = () => {
        const w = {
          x: node.positionX?.value ?? 0,
          y: node.positionY?.value ?? 0,
          z: node.positionZ?.value ?? 0,
          model: node.panningModel,
        };
        entry.writes.push(w);
        window.__g4PannerWrites3d.push(w);
      };
      if (node.positionZ && typeof node.positionZ.setValueAtTime === 'function') {
        const origZ = node.positionZ.setValueAtTime.bind(node.positionZ);
        node.positionZ.setValueAtTime = (v, t) => {
          const r = origZ(v, t);
          record();
          return r;
        };
      } else if (typeof node.setPosition === 'function') {
        const origPos = node.setPosition.bind(node);
        node.setPosition = (x, y, z) => {
          const r = origPos(x, y, z);
          const w = { x, y, z, model: node.panningModel };
          entry.writes.push(w);
          window.__g4PannerWrites3d.push(w);
          return r;
        };
      }
      window.__g4Panners3d.push(entry);
      return node;
    };
  }
}

/** Wraps XRWebGLLayer (native or the emulator's) so the smoke can see the options each session layer was made with. */
function SPY_XR_LAYER() {
  window.__q3bLayerInits = [];
  const wrap = (C) => {
    if (typeof C !== 'function' || C.__q3bSpy) return C;
    class Spy extends C {
      constructor(session, gl, init) {
        super(session, gl, init);
        window.__q3bLayerInits.push(init ? { ...init } : {});
      }
    }
    Spy.__q3bSpy = true;
    return Spy;
  };
  let current = wrap(window.XRWebGLLayer);
  Object.defineProperty(window, 'XRWebGLLayer', {
    configurable: true,
    get: () => current,
    set: (v) => {
      current = wrap(v);
    },
  });
}

/**
 * The cab's VR rounds in the order one session runs them, each labelled by its name. `--jobs` gives each
 * row of CAB_UNITS its own fresh page and session. A new round goes here, and nowhere else.
 */
const CAB_STEPS = {
  // Q3b: culling first, before anything calls xrFirstHit (which refreshes instanced bounds).
  culling: cabCullingChecks,
  graphics: cabGraphicsChecks,
  parked: cabParkedChecks,
  paint: cabPaintChecks,
  shell: cabBodyChecks,
  lamps: cabLampChecks,
  controls: cabControlChecks,
  steering: cabSteeringChecks,
  zip: cabZipChecks,
  'map room': cabMapRoomChecks,
  comfort: cabComfortChecks,
  dash: cabDashTextChecks,
  hill: cabHillChecks,
  street: cabStreetChecks,
  gum: gumChecks,
  sky: onPlainSky(cabSkyChecks),
  haze: hazeRound,
  trough: onPlainSky(troughChecks),
  'sky life': onPlainSky(skyLifeChecks),
  'painted sky': paintedSkyChecks,
  budget: budgetChecks,
  seal: cabSealChecks,
  G3: g3Checks,
  cities: cabCityLookChecks,
};
const CAB_UNITS = Object.keys(CAB_STEPS).map((name) => [name]);

/** `steps`: the rounds of one `--jobs` page. Its first page also checks the preview, its last one the way out. */
async function cabRounds(page, label, steps = Object.keys(CAB_STEPS)) {
  const names = Object.keys(CAB_STEPS);
  const first = steps.includes(names[0]);
  const last = steps.includes(names[names.length - 1]);
  if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: page ready`))) return;
  if (first) {
    const st = await cabState(page);
    check(`${label}: a normal-motion page starts in the cab`, st.view === 'cab' && !!st.cab && seatOffBy(st.cab, TORONTO_START) < 1e-6, `view ${st.view}`);
    await previewCabKeys(page, `${label} preview keys`);
    // A city with no skyline drawing, from the cab.
    await pickCity(page, 'future_city');
    await settle(page, 8);
    const noArt = await picture(page);
    await shoot(page, 'cab-no-art-city');
    check(`${label}: the no-art city from the cab draws (many colours)`, (await cabState(page)).view === 'cab' && noArt.colours >= 8, `${noArt.colours} coarse colours`);
    await pickCity(page, 'world_1');
    await settle(page, 6);
  }

  // Q3b: a framebuffer scale under the default, chosen before the session (the emulator draws at the canvas's size whatever it is).
  if (!(await enterCabVr(page, label))) return;
  if (first) check(`${label} VR: session presents in the cab, stereo`, (await hook(page)).xrViews === 2 && (await cabState(page)).view === 'cab');
  if (ONLY === 'street') {
    // A quick pass over the culling sweep and the street rounds alone, while working on them.
    await cabCullingChecks(page, `${label} VR culling`);
    await cabStreetChecks(page, `${label} VR street`);
    return;
  }
  for (const name of steps) {
    if (name === 'cities') {
      // It drives with the sweeper an earlier round left on the page: on a page of its own, put it there.
      if (await q2(page, () => !window.__questDriver)) await page.evaluate(driverSource());
      await q2(page, () => window.__questDriver.stop());
    }
    await CAB_STEPS[name](page, `${label} VR ${name}`);
  }
  if (last) {
    // The table after Y (the screenshot the report asks for), then out of the session.
    await press(page, 'left', 'y-button');
    await until(async () => (await cabState(page)).view === 'table', 3000);
    await xrFrames(page, 20);
    await shoot(page, 'table-after-y');
  }
  await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
  const ended = await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} VR: session ends`);
  check(`${label} VR: session ends, no error recorded`, ended && (await hook(page)).lastError === null, String((await hook(page)).lastError));
}

/** The cab's rounds on one page (`unit` 'cab'), or for `--jobs` one unit and one page for each row of CAB_UNITS. */
async function cabPages(open, label) {
  const onPage = async (steps) => {
    const { ctx, page, errors, offDevice } = await open();
    await cabRounds(page, label, steps);
    checkClean(label, errors, offDevice);
    await ctx.close();
  };
  if ((!JOBS && !UNIT) || ONLY === 'street') {
    await unit('cab', () => onPage());
    return;
  }
  for (const steps of CAB_UNITS) await unit(`cab:${steps.join('+')}`, () => onPage(steps));
}

/**
 * Q3c: session life (visibility blur/hidden + neutral gate + drawn controls, cab & table reference-space
 * recenter via IWER recenter(), two consecutive same-page exit/re-entry cycles including refused second
 * requestSession, mid-zip single-landing continuity, and real mission:complete persisted Quest save delta
 * compared against an uninterrupted baseline), real-input Gentle/Cruise/Full speeds, and tight-space ease
 * (real Toronto/Tokyo alleys, synthetic walkable corridor Full->Cruise->Full, rendered amber pip & budget).
 */
async function q3cRound(browser, url, { injectIwer = false } = {}) {
  const label = injectIwer ? 'dist-test Q3c' : 'Q3c';
  const vrUrl = injectIwer ? url : `${url}?iwer=1`;
  const dev = (page, fn, arg) => q2(page, fn, arg);
  /** Seats the cab at (x, z, heading) while keeping the sim running (unlike seatAt, which holds the sim). */
  const placeLive = async (page, x, z, heading) => {
    await q2(page, ({ x, z, heading }) => {
      window.__MOUTHLIFE_QUEST__.placeCab(x, z, heading);
      window.__MOUTHLIFE_QUEST__.holdSim(false);
    }, { x, z, heading });
    await xrFrames(page, 4);
  };
  let interruptedSave = null;

  // ---- Page 1: visibility, recenter, speeds, tight-space ease, amber pip, and two exit/re-entry cycles ----
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, vrUrl, { injectIwer, spyLayer: true });
    if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: page ready`))) {
      await ctx.close();
      return;
    }
    if (!(await enterCabVr(page, label))) {
      await ctx.close();
      return;
    }

    // 1. Visibility blur & hidden + neutral gate + drawn controls easing back to rest.
    await q2(page, () => window.__MOUTHLIFE_QUEST__.restartRun());
    await setHead(page, CAB_HEAD);
    await placeLive(page, 12, 16, 0);
    await dev(page, () => {
      const c = window.__MOUTHLIFE_IWER__.controllers;
      c.left.updateAxes('thumbstick', 0, -1);
      c.left.updateButtonValue('squeeze', 1);
      c.right.updateButtonValue('trigger', 1);
      c.right.updateAxes('thumbstick', 1, 0);
    });
    await xrFrames(page, 14);
    const driving = await q2(page, () => ({
      sim: window.__MOUTHLIFE_QUEST__.sim,
      input: window.__MOUTHLIFE_QUEST__.input,
      ctrl: window.__MOUTHLIFE_QUEST__.controlState,
      cab: window.__MOUTHLIFE_QUEST__.cab,
      life: window.__MOUTHLIFE_QUEST__.sessionLifeState,
    }));
    await dev(page, () => window.__MOUTHLIFE_IWER__.updateVisibilityState('visible-blurred'));
    const pausedBlur = await until(async () => (await sim(page)).paused, 3000);
    await xrFrames(page, 4);
    const b0 = await q2(page, () => ({
      sim: window.__MOUTHLIFE_QUEST__.sim,
      xr: window.__MOUTHLIFE_QUEST__.xrFrames,
      dash: window.__MOUTHLIFE_QUEST__.dash,
      life: window.__MOUTHLIFE_QUEST__.sessionLifeState,
    }));
    await page.waitForTimeout(550);
    await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.xrFrames)) > b0.xr + 5, 3000);
    const b1 = await q2(page, () => ({
      sim: window.__MOUTHLIFE_QUEST__.sim,
      xr: window.__MOUTHLIFE_QUEST__.xrFrames,
      ctrl: window.__MOUTHLIFE_QUEST__.controlState,
      dash: window.__MOUTHLIFE_QUEST__.dash,
      life: window.__MOUTHLIFE_QUEST__.sessionLifeState,
      input: window.__MOUTHLIFE_QUEST__.input,
    }));
    const stickRest = Math.hypot(b1.ctrl.stickDeg.x, b1.ctrl.stickDeg.z);
    check(
      `${label}: visible-blurred pauses sim (0 steps), shows Paused on dash, and eases drawn stick/lever back to rest`,
      driving.sim.steps > 0 && driving.input.scrubHeld && driving.ctrl.lever.level > 0.3 &&
        pausedBlur && b1.life.paused && b1.life.blurred && b1.dash?.goal === 'Paused' &&
        b1.xr > b0.xr + 5 && b1.sim.steps === b0.sim.steps && b1.sim.simSec === b0.sim.simSec &&
        b1.sim.probe.x === b0.sim.probe.x && b1.sim.probe.z === b0.sim.probe.z &&
        !b1.input.scrubHeld && stickRest < 2.0 && b1.ctrl.lever.level < 0.05,
      `driving=(steps=${driving.sim.steps},scrub=${driving.input.scrubHeld},lever=${driving.ctrl.lever.level.toFixed(2)}), dash="${b1.dash?.goal}", steps ${b0.sim.steps}->${b1.sim.steps}, stickDeg=${stickRest.toFixed(2)}, lever=${b1.ctrl.lever.level.toFixed(3)}`,
    );
    await dev(page, () => window.__MOUTHLIFE_IWER__.updateVisibilityState('hidden'));
    await page.waitForTimeout(300);
    const hid = await q2(page, () => ({ sim: window.__MOUTHLIFE_QUEST__.sim, life: window.__MOUTHLIFE_QUEST__.sessionLifeState }));
    check(
      `${label}: hidden visibility keeps run paused with 0 steps`,
      hid.life.visibility === 'hidden' && hid.life.paused && hid.sim.paused && hid.sim.steps === b1.sim.steps && hid.sim.simSec === b1.sim.simSec,
      JSON.stringify({ vis: hid.life.visibility, lifePaused: hid.life.paused, simPaused: hid.sim.paused, steps: hid.sim.steps }),
    );
    // Re-assert buttons while hidden (IWER clears buttons silently on hidden, keeping axes deflected) so all 4 held controls are active on return to visible.
    await dev(page, () => {
      const c = window.__MOUTHLIFE_IWER__.controllers;
      c.left.updateAxes('thumbstick', 0, -1);
      c.left.updateButtonValue('squeeze', 1);
      c.right.updateButtonValue('trigger', 1);
      c.right.updateAxes('thumbstick', 1, 0);
    });
    const xrBeforeResume = (await hook(page)).xrFrames;
    const headBeforeResume = (await cabState(page)).cab.heading;
    const probeBeforeResume = hid.sim.probe;
    // Return to visible WITH stick, grip, scrub, and right-stick snap STILL HELD.
    await dev(page, () => window.__MOUTHLIFE_IWER__.updateVisibilityState('visible'));
    const resumedVis = await until(async () => !(await sim(page)).paused, 3000);
    await xrFrames(page, 12);
    const stillHeld = await q2(page, () => ({
      sim: window.__MOUTHLIFE_QUEST__.sim,
      input: window.__MOUTHLIFE_QUEST__.input,
      cab: window.__MOUTHLIFE_QUEST__.cab,
      dash: window.__MOUTHLIFE_QUEST__.dash,
      log: window.__MOUTHLIFE_QUEST__.frameLog.filter((f) => f.xrFrame >= 0),
    }));
    const backFrames = stillHeld.log.filter((f) => f.xrFrame >= xrBeforeResume);
    const firstBackIdx = backFrames.findIndex((f, i) => !f.paused && i > 0 && backFrames[i - 1].paused);
    const firstBackSteps = firstBackIdx >= 0 ? backFrames[firstBackIdx].steps : -1;
    check(
      `${label}: back to visible with controls held: first frame takes 0 steps, neutral gate blocks movement/scrub/snap/full, dash clears Paused`,
      resumedVis && firstBackSteps === 0 &&
        ['move', 'full', 'scrub', 'snap'].every((c) => stillHeld.input.neutralWait.includes(c)) &&
        !stillHeld.input.scrubHeld &&
        Math.hypot(stillHeld.sim.probe.x - probeBeforeResume.x, stillHeld.sim.probe.z - probeBeforeResume.z) < 0.01 &&
        Math.abs(stillHeld.cab.heading - headBeforeResume) < 1e-6 &&
        stillHeld.dash?.goal !== 'Paused',
      `firstBackSteps=${firstBackSteps}, neutralWait=${JSON.stringify(stillHeld.input.neutralWait)}, moved=${Math.hypot(stillHeld.sim.probe.x - probeBeforeResume.x, stillHeld.sim.probe.z - probeBeforeResume.z).toFixed(3)}, dash="${stillHeld.dash?.goal}"`,
    );
    // Release everything to neutral, confirm neutralWait clears, then re-actuate and confirm controls work again.
    await dev(page, () => {
      const c = window.__MOUTHLIFE_IWER__.controllers;
      c.left.updateAxes('thumbstick', 0, 0);
      c.left.updateButtonValue('squeeze', 0);
      c.right.updateButtonValue('trigger', 0);
      c.right.updateAxes('thumbstick', 0, 0);
    });
    await xrFrames(page, 6);
    const clearedWait = (await q2(page, () => window.__MOUTHLIFE_QUEST__.input)).neutralWait;
    const beforeReact = await q2(page, () => ({ probe: window.__MOUTHLIFE_QUEST__.sim.probe, heading: window.__MOUTHLIFE_QUEST__.cab.heading }));
    await dev(page, () => {
      const c = window.__MOUTHLIFE_IWER__.controllers;
      c.left.updateAxes('thumbstick', 0, -1);
      c.left.updateButtonValue('squeeze', 1);
      c.right.updateButtonValue('trigger', 1);
      c.right.updateAxes('thumbstick', 1, 0);
    });
    await xrFrames(page, 14);
    const afterReact = await q2(page, () => ({
      probe: window.__MOUTHLIFE_QUEST__.sim.probe,
      input: window.__MOUTHLIFE_QUEST__.input,
      heading: window.__MOUTHLIFE_QUEST__.cab.heading,
    }));
    await dev(page, () => {
      const c = window.__MOUTHLIFE_IWER__.controllers;
      c.left.updateAxes('thumbstick', 0, 0);
      c.left.updateButtonValue('squeeze', 0);
      c.right.updateButtonValue('trigger', 0);
      c.right.updateAxes('thumbstick', 0, 0);
    });
    await xrFrames(page, 4);
    check(
      `${label}: releasing controls clears neutral gate and re-actuating restores drive, scrub, Full grip, and snap turn`,
      clearedWait.length === 0 &&
        Math.hypot(afterReact.probe.x - beforeReact.probe.x, afterReact.probe.z - beforeReact.probe.z) > 0.3 &&
        afterReact.input.scrubHeld && afterReact.input.tier === 'full' &&
        Math.abs(afterReact.heading - beforeReact.heading) > 0.1,
      `cleared=${JSON.stringify(clearedWait)}, moved=${Math.hypot(afterReact.probe.x - beforeReact.probe.x, afterReact.probe.z - beforeReact.probe.z).toFixed(2)}, tier=${afterReact.input.tier}, dHead=${(afterReact.heading - beforeReact.heading).toFixed(2)}`,
    );

    // 2. Reference-space recenter (cab, >200 ms tracking gap, and table with unheld input on the reset frame).
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
    await seatAt(page, 24, 15, 0.5236);
    await setHead(page, { x: 0.35, y: 1.48, z: -0.25, yaw: 0.55, pitch: 0 }, 6);
    const cabBeforeRec = await q2(page, () => ({
      rec: window.__MOUTHLIFE_QUEST__.recenterState,
      cab: window.__MOUTHLIFE_QUEST__.cab,
      drawnCount: window.__MOUTHLIFE_QUEST__.cab.drawnEyes.length,
    }));
    const cabRecSample = await page.evaluate(
      () =>
        new Promise((resolve) => {
          let peak = 0;
          let viewChanged = false;
          let mapMoved = false;
          let frames = 0;
          window.__MOUTHLIFE_IWER__.recenter();
          const tick = () => {
            const q = window.__MOUTHLIFE_QUEST__;
            const r = q.recenterState;
            if (r.level > peak) peak = r.level;
            if (q.view !== 'cab') viewChanged = true;
            if (q.mapSwitch.phase !== 'idle') mapMoved = true;
            frames++;
            if ((frames > 25 && r.phase === 'idle' && r.level === 0) || frames > 120) {
              resolve({ peak, viewChanged, mapMoved, frames, rec: r, cab: q.cab });
            } else {
              requestAnimationFrame(tick);
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    const recDrawn = cabRecSample.cab.drawnEyes.slice(cabBeforeRec.drawnCount);
    const minRecClearM = recDrawn.length > 0 ? Math.min(...recDrawn.map((d) => d.clearM)) : 0;
    const lastDrawn = cabRecSample.cab.drawnEyes[cabRecSample.cab.drawnEyes.length - 1];
    check(
      `${label}: cab recenter via IWER recenter() closes fade to 1 without switching view, preserves cab heading, restores seat calibration, and keeps >= 0.80 m floor on every drawn frame`,
      cabBeforeRec.cab.lean > 0.15 &&
        cabRecSample.rec.attached && cabRecSample.rec.count === cabBeforeRec.rec.count + 1 &&
        cabRecSample.peak === 1 && cabRecSample.rec.phase === 'idle' && cabRecSample.rec.level === 0 &&
        !cabRecSample.viewChanged && !cabRecSample.mapMoved &&
        Math.abs(cabRecSample.cab.heading - cabBeforeRec.cab.heading) < 1e-6 &&
        cabRecSample.cab.lean < 0.03 && recDrawn.length > 5 && minRecClearM >= 0.8 - 1e-3 && (lastDrawn?.clearM ?? 0) >= 0.8 - 1e-3,
      `lean ${cabBeforeRec.cab.lean.toFixed(3)}->${cabRecSample.cab.lean.toFixed(3)}, count ${cabBeforeRec.rec.count}->${cabRecSample.rec.count}, peak=${cabRecSample.peak.toFixed(2)}, minClearM=${minRecClearM.toFixed(3)}, lastClearM=${lastDrawn?.clearM?.toFixed(3)}, viewChanged=${cabRecSample.viewChanged}`,
    );

    // Tracking gap (>200 ms null getViewerPose) during recenter: fade MUST stay closed at 1 until tracking returns and calibrates,
    // and every drawn frame from tracking recovery onward must honor the >= 0.80 m terrain floor.
    await setHead(page, { x: 0.3, y: 1.5, z: -0.2, yaw: 0.45, pitch: 0 }, 5);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdViewerPose(true));
    await dev(page, () => window.__MOUTHLIFE_IWER__.recenter());
    await page.waitForTimeout(260);
    const duringGap = await q2(page, () => ({
      rec: window.__MOUTHLIFE_QUEST__.recenterState,
      overlay: window.__MOUTHLIFE_QUEST__.cab.overlay,
      drawnStart: window.__MOUTHLIFE_QUEST__.cab.drawnEyes.length,
    }));
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdViewerPose(false));
    const gapOpened = await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.recenterState)).phase === 'idle', 3000);
    await xrFrames(page, 6);
    const afterGap = await q2(page, () => ({ rec: window.__MOUTHLIFE_QUEST__.recenterState, cab: window.__MOUTHLIFE_QUEST__.cab }));
    const gapDrawn = afterGap.cab.drawnEyes.slice(duringGap.drawnStart);
    const gapMinClear = gapDrawn.length > 0 ? Math.min(...gapDrawn.map((d) => d.clearM)) : 0;
    check(
      `${label}: recenter fade stays closed at 1 across a 260 ms tracking gap (>150 ms) and keeps >= 0.80 m floor on every recovery frame`,
      duringGap.rec.phase === 'closed' && duringGap.rec.level === 1 && duringGap.overlay.fade === 1 &&
        gapOpened && afterGap.rec.level === 0 && afterGap.cab.lean < 0.03 &&
        gapDrawn.length > 5 && gapMinClear >= 0.8 - 1e-3,
      `duringGap=${JSON.stringify({ rec: duringGap.rec, fade: duringGap.overlay.fade })}, opened=${gapOpened}, afterLean=${afterGap.cab.lean.toFixed(3)}, recoveryFrames=${gapDrawn.length}, minClearM=${gapMinClear.toFixed(3)}`,
    );

    // Table recenter with UNHELD sim AND stick held across a null-pose tracking gap:
    // First establish a sideways (west) fallback bearing before reset, then recenter with null pose while pushing forward:
    // input defers during the gap, waits for neutral at recovery, then latches north {x:0, z:-1}.
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(false));
    await setHead(page, { x: 0.45, y: 1.42, z: -0.35, yaw: 0.55, pitch: 0 }, 5);
    await press(page, 'left', 'y-button');
    await until(async () => (await cabState(page)).view === 'table' && (await cabState(page)).mapSwitch.phase === 'idle', 4000);
    await xrFrames(page, 6);
    // Walk/turn east of the board and push stick once so TableSteer's internal fallback `last` is west (-1, 0), not north!
    await setHead(page, { x: 2.0, y: 1.5, z: -0.7, yaw: 1.57, pitch: 0 }, 4);
    await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, -1));
    await xrFrames(page, 4);
    const preResetLatched = (await q2(page, () => window.__MOUTHLIFE_QUEST__.input)).latchedForward;
    await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 0));
    await xrFrames(page, 3);
    const tblBefore = await q2(page, () => ({ rec: window.__MOUTHLIFE_QUEST__.recenterState, tbl: window.__MOUTHLIFE_QUEST__.tablePoseState }));
    // Trigger recenter with a 180 ms tracking gap while holding stick forward continuously across recovery!
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdViewerPose(true));
    await dev(page, () => {
      window.__MOUTHLIFE_IWER__.recenter();
      window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, -1);
    });
    await page.waitForTimeout(180);
    const tblDuringGap = await q2(page, () => ({
      rec: window.__MOUTHLIFE_QUEST__.recenterState,
      latched: window.__MOUTHLIFE_QUEST__.input.latchedForward,
      sim: window.__MOUTHLIFE_QUEST__.sim,
    }));
    const tblRecSample = await page.evaluate(
      () =>
        new Promise((resolve) => {
          let peak = 0;
          let viewChanged = false;
          let mapMoved = false;
          let frames = 0;
          window.__MOUTHLIFE_QUEST__.holdViewerPose(false);
          const tick = () => {
            const q = window.__MOUTHLIFE_QUEST__;
            const r = q.recenterState;
            if (r.level > peak) peak = r.level;
            if (q.view !== 'table') viewChanged = true;
            if (q.mapSwitch.phase !== 'idle') mapMoved = true;
            frames++;
            if ((frames > 25 && r.phase === 'idle' && r.level === 0) || frames > 120) {
              const latched = q.input.latchedForward;
              window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 0);
              resolve({ peak, viewChanged, mapMoved, rec: r, tbl: q.tablePoseState, latched, neutralWait: q.input.neutralWait });
            } else {
              requestAnimationFrame(tick);
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    await xrFrames(page, 4);
    await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, -1));
    await xrFrames(page, 4);
    const recoveredLatched = (await q2(page, () => window.__MOUTHLIFE_QUEST__.input)).latchedForward;
    await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 0));
    check(
      `${label}: table recenter pauses across a null-pose gap, updates the rig under fade, and latches north after the stick returns to neutral`,
      Math.hypot(tblBefore.tbl.calib.x, tblBefore.tbl.calib.z) > 0.3 && Math.abs(tblBefore.tbl.rigYaw) > 0.4 &&
        Boolean(preResetLatched) && Math.abs(preResetLatched.x) > 0.4 &&
        tblDuringGap.rec.phase === 'closed' && tblDuringGap.rec.level === 1 && tblDuringGap.latched === null && tblDuringGap.sim.paused &&
        tblRecSample.rec.count === tblBefore.rec.count + 1 &&
        tblRecSample.peak === 1 && tblRecSample.rec.phase === 'idle' && tblRecSample.rec.level === 0 &&
        !tblRecSample.viewChanged && !tblRecSample.mapMoved &&
        Math.hypot(tblRecSample.tbl.calib.x, tblRecSample.tbl.calib.z) < 0.05 && Math.abs(tblRecSample.tbl.rigYaw) < 0.05 &&
        tblRecSample.latched === null && tblRecSample.neutralWait.includes('move') &&
        Boolean(recoveredLatched) && recoveredLatched.z < -0.95 && Math.abs(recoveredLatched.x) < 0.15,
      `preLatched=${JSON.stringify(preResetLatched)}, gapLatched=${JSON.stringify(tblDuringGap.latched)}, heldLatched=${JSON.stringify(tblRecSample.latched)}, recoveredLatched=${JSON.stringify(recoveredLatched)}`,
    );
    await press(page, 'left', 'y-button');
    await until(async () => (await cabState(page)).view === 'cab' && (await cabState(page)).mapSwitch.phase === 'idle', 4000);
    await setHead(page, CAB_HEAD);

    // 3. Real-input drive per tier (Gentle, Cruise, Full) in IWER on a fresh run (no stray acid pools at (10,16)).
    await q2(page, () => window.__MOUTHLIFE_QUEST__.restartRun());
    await xrFrames(page, 4);
    const tierSpeeds = {};
    for (const [tier, base, sq] of [
      ['gentle', 'gentle', 0],
      ['cruise', 'cruise', 0],
      ['full', 'cruise', 1],
    ]) {
      await placeLive(page, 10, 16, 0);
      await q2(page, (b) => window.__MOUTHLIFE_QUEST__.setComfort({ base: b }), base);
      await dev(page, (sq) => {
        const c = window.__MOUTHLIFE_IWER__.controllers;
        c.left.updateAxes('thumbstick', 0, -1);
        c.left.updateButtonValue('squeeze', sq);
      }, sq);
      // The top speed over 22 frames: on a slow machine that is long enough to reach the far wall and stop.
      tierSpeeds[tier] = await q2(page, async () => {
        const q = window.__MOUTHLIFE_QUEST__;
        const end = q.xrFrames + 22;
        let top = 0;
        while (q.xrFrames < end) {
          top = Math.max(top, q.sim.probeSpeed);
          await new Promise((done) => setTimeout(done, 2));
        }
        return top;
      });
      await dev(page, () => {
        const c = window.__MOUTHLIFE_IWER__.controllers;
        c.left.updateAxes('thumbstick', 0, 0);
        c.left.updateButtonValue('squeeze', 0);
      });
      await xrFrames(page, 4);
    }
    await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ base: 'cruise' }));
    check(
      `${label}: real-input drive speeds match Gentle (~3.5), Cruise (~4.5), and Full (~9.2 u/s) in IWER`,
      tierSpeeds.gentle >= 3.1 && tierSpeeds.gentle <= 3.9 &&
        tierSpeeds.cruise >= 4.0 && tierSpeeds.cruise <= 5.0 &&
        tierSpeeds.full >= 8.2 && tierSpeeds.full <= 9.6,
      `gentle=${tierSpeeds.gentle.toFixed(2)}, cruise=${tierSpeeds.cruise.toFixed(2)}, full=${tierSpeeds.full.toFixed(2)} u/s`,
    );

    // 4a. Tight-space ease on real Toronto north alley and Tokyo west crossing gap (engage -> zip -> exit release).
    await placeLive(page, 27.6, 10.5, 0);
    await dev(page, () => {
      const c = window.__MOUTHLIFE_IWER__.controllers;
      c.left.updateAxes('thumbstick', 0, -1);
      c.left.updateButtonValue('squeeze', 1);
    });
    const torEngaged = await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.tightSpaceState)).capActive, 4000);
    await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 0));
    await aimRightAt(page, { x: 33.8, y: 0.5, z: 10.5 });
    await press(page, 'right', 'a-button');
    const torZipped = await until(async () => {
      const s = await sim(page);
      return !s.zipping && s.probe.x > 33.0;
    }, 4000);
    await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, -1));
    const torReleased = await until(async () => !(await q2(page, () => window.__MOUTHLIFE_QUEST__.tightSpaceState)).capped, 4000);
    await dev(page, () => {
      const c = window.__MOUTHLIFE_IWER__.controllers;
      c.left.updateAxes('thumbstick', 0, 0);
      c.left.updateButtonValue('squeeze', 0);
    });
    check(
      `${label}: Toronto north alley engages tight-space cap on approach, zips cleanly, and releases past 2 u exit margin`,
      torEngaged && torZipped && torReleased,
      `engaged=${torEngaged}, zipped=${torZipped}, released=${torReleased}`,
    );

    await pickCity(page, 'world_3');
    await xrFrames(page, 8);
    await placeLive(page, 12.0, 18.6, -Math.PI / 2);
    await dev(page, () => {
      const c = window.__MOUTHLIFE_IWER__.controllers;
      c.left.updateAxes('thumbstick', 0, -1);
      c.left.updateButtonValue('squeeze', 1);
    });
    const tokEngaged = await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.tightSpaceState)).capActive, 4000);
    await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 0));
    await aimRightAt(page, { x: 12.0, y: 0.5, z: 12.0 });
    await press(page, 'right', 'a-button');
    const tokZipped = await until(async () => {
      const s = await sim(page);
      return !s.zipping && s.probe.z < 12.6;
    }, 4000);
    await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, -1));
    const tokReleased = await until(async () => !(await q2(page, () => window.__MOUTHLIFE_QUEST__.tightSpaceState)).capped, 4000);
    await dev(page, () => {
      const c = window.__MOUTHLIFE_IWER__.controllers;
      c.left.updateAxes('thumbstick', 0, 0);
      c.left.updateButtonValue('squeeze', 0);
    });
    check(
      `${label}: Tokyo west crossing gap engages tight-space cap on approach, zips north, and releases past 2 u exit margin`,
      tokEngaged && tokZipped && tokReleased,
      `engaged=${tokEngaged}, zipped=${tokZipped}, released=${tokReleased}`,
    );

    // 4b. Walkable corridor fixture (mountCorridorFixture): Full->Cruise->Full settled speeds + rendered amber pip + budget.
    await q2(page, () => window.__MOUTHLIFE_QUEST__.mountCorridorFixture());
    await xrFrames(page, 6);
    await placeLive(page, 9.5, 20.0, 0);
    const fixMeta = await q2(page, () => window.__MOUTHLIFE_QUEST__.tightSpaceState);
    await dev(page, () => {
      const c = window.__MOUTHLIFE_IWER__.controllers;
      c.left.updateAxes('thumbstick', 0, -1);
      c.left.updateButtonValue('squeeze', 1);
    });
    const corrLog = await page.evaluate(
      () =>
        new Promise((resolve) => {
          let beforeSpeed = 0;
          let insideSpeed = 0;
          let insideSamples = 0;
          let afterSpeed = 0;
          let enterTransitions = 0;
          let exitTransitions = 0;
          let prevCapped = false;
          const t0 = performance.now();
          const tick = () => {
            const q = window.__MOUTHLIFE_QUEST__;
            const x = q.sim.probe.x;
            const spd = q.sim.probeSpeed;
            const ts = q.tightSpaceState;
            if (ts.capped && !prevCapped) enterTransitions++;
            if (!ts.capped && prevCapped) exitTransitions++;
            prevCapped = ts.capped;
            if (x >= 12.0 && x <= 14.3 && !ts.capped) beforeSpeed = Math.max(beforeSpeed, spd);
            if (x >= 18.5 && x <= 26.0 && ts.capped && ts.capLevel >= 0.99) {
              insideSpeed += spd;
              insideSamples++;
            }
            if (x >= 32.5 && !ts.capped && ts.capLevel <= 0.01) afterSpeed = Math.max(afterSpeed, spd);
            if (x >= 35.5 || performance.now() - t0 > 12000) {
              resolve({ beforeSpeed, insideSpeed: insideSamples > 0 ? insideSpeed / insideSamples : 0, insideSamples, afterSpeed, enterTransitions, exitTransitions, finalX: x });
            } else {
              requestAnimationFrame(tick);
            }
          };
          requestAnimationFrame(tick);
        }),
    );
    await dev(page, () => {
      const c = window.__MOUTHLIFE_IWER__.controllers;
      c.left.updateAxes('thumbstick', 0, 0);
      c.left.updateButtonValue('squeeze', 0);
    });
    check(
      `${label}: walkable corridor fixture eases Full -> Cruise (4.5 +/- 5%) inside and returns to Full after exit with 1 enter/1 exit transition`,
      fixMeta.walkablePassages === 1 && corrLog.enterTransitions === 1 && corrLog.exitTransitions === 1 &&
        corrLog.beforeSpeed >= 8.2 && corrLog.insideSamples >= 5 &&
        corrLog.insideSpeed >= 4.27 && corrLog.insideSpeed <= 4.73 && corrLog.afterSpeed >= 8.2,
      JSON.stringify(corrLog),
    );

    // Rendered amber pip check with Full grip HELD in BOTH uncapped (open space) and capped (inside corridor) states,
    // plus matched stereo draw-call comparison proving 0 extra draw calls when lit.
    const GAUGE_LOOK = { ...CAB_HEAD, yaw: -0.42, pitch: -0.32 };
    await setHead(page, GAUGE_LOOK, 4);
    await placeLive(page, 10.0, 20.0, 0);
    await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateButtonValue('squeeze', 1));
    await xrFrames(page, 12);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
    await xrFrames(page, 4);
    const pipOffState = await q2(page, () => ({ lamps: window.__MOUTHLIFE_QUEST__.lampState, ts: window.__MOUTHLIFE_QUEST__.tightSpaceState, tier: window.__MOUTHLIFE_QUEST__.input.tier }));
    const capBoxOff = await eyeBox(page, await facingRing(page, pipOffState.lamps.halos['jewel-cap'].centre, 0.0062 * 1.15, 12), 0);
    const pipOffPng = await shoot(page, 'q3c-cap-off');
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.stereoEnabled = true;
    });
    await xrFrames(page, 4);
    const pipBudgetOff = await budgetNow(page);
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.stereoEnabled = false;
    });

    // Move into tight corridor WITH Full grip STILL HELD -> pip lights amber, 0 extra draw calls!
    await placeLive(page, 22.0, 20.0, 0);
    await xrFrames(page, 14);
    await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
    await xrFrames(page, 4);
    const pipOnState = await q2(page, () => ({ lamps: window.__MOUTHLIFE_QUEST__.lampState, ts: window.__MOUTHLIFE_QUEST__.tightSpaceState, tier: window.__MOUTHLIFE_QUEST__.input.tier }));
    const capBoxOn = await eyeBox(page, await facingRing(page, pipOnState.lamps.halos['jewel-cap'].centre, 0.0062 * 1.15, 12), 0);
    const pipOnPng = await shoot(page, 'q3c-cap-on');
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.stereoEnabled = true;
    });
    await xrFrames(page, 4);
    const pipBudgetOn = await budgetNow(page);
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.stereoEnabled = false;
    });
    await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateButtonValue('squeeze', 0));
    const pipOffImg = await rgba(page, pipOffPng);
    const pipOnImg = await rgba(page, pipOnPng);
    const wBox = Math.min(Math.round(capBoxOff.x1 - capBoxOff.x0), Math.round(capBoxOn.x1 - capBoxOn.x0));
    const hBox = Math.min(Math.round(capBoxOff.y1 - capBoxOff.y0), Math.round(capBoxOn.y1 - capBoxOn.y0));
    const x0Off = Math.floor(capBoxOff.x0);
    const y0Off = Math.floor(capBoxOff.y0);
    const x0On = Math.floor(capBoxOn.x0);
    const y0On = Math.floor(capBoxOn.y0);
    let pipDiffMax = 0;
    let pipChanged = 0;
    let amberDeltaPx = 0;
    let amberCoreBefore = 0;
    let amberCoreAfter = 0;
    for (let dy = 0; dy < hBox; dy++) {
      for (let dx = 0; dx < wBox; dx++) {
        const iOff = ((y0Off + dy) * pipOffImg.w + (x0Off + dx)) * 4;
        const iOn = ((y0On + dy) * pipOnImg.w + (x0On + dx)) * 4;
        const dr = pipOnImg.d[iOn] - pipOffImg.d[iOff];
        const dg = pipOnImg.d[iOn + 1] - pipOffImg.d[iOff + 1];
        const db = pipOnImg.d[iOn + 2] - pipOffImg.d[iOff + 2];
        const mag = Math.abs(dr) + Math.abs(dg) + Math.abs(db);
        if (mag > pipDiffMax) pipDiffMax = mag;
        if (mag >= 40) pipChanged++;
        if (dr >= 25 && dg >= 12 && dr > dg && dg > db + 8) amberDeltaPx++;
        if (pipOffImg.d[iOff] >= 160 && pipOffImg.d[iOff + 1] >= 80 && pipOffImg.d[iOff] - pipOffImg.d[iOff + 2] >= 60) amberCoreBefore++;
        if (pipOnImg.d[iOn] >= 160 && pipOnImg.d[iOn + 1] >= 80 && pipOnImg.d[iOn] - pipOnImg.d[iOn + 2] >= 60) amberCoreAfter++;
      }
    }
    check(
      `${label}: speed-cap amber pip lights on screen with Full held in both uncapped and capped states (0 extra stereo calls)`,
      capBoxOff.inView && capBoxOn.inView &&
        pipOffState.tier === 'full' && !pipOffState.ts.capActive &&
        pipOnState.tier === 'full' && pipOnState.ts.capActive &&
        pipOffState.lamps.colors['jewel-cap'] !== 0xf59e0b && pipOffState.lamps.halos['jewel-cap'].strength === 0 &&
        pipOnState.lamps.colors['jewel-cap'] === 0xf59e0b && pipOnState.lamps.halos['jewel-cap'].strength > 0.5 &&
        pipDiffMax >= 200 && pipChanged >= 10 && amberDeltaPx >= 6 && amberCoreBefore === 0 && amberCoreAfter >= 2 &&
        pipBudgetOn.calls === pipBudgetOff.calls && pipBudgetOn.calls <= BUDGET_MAX.calls && pipBudgetOn.triangles <= BUDGET_MAX.triangles,
      `box=${wBox}x${hBox}, diffMax=${pipDiffMax}, changed=${pipChanged}, amberDelta=${amberDeltaPx}, core=${amberCoreBefore}->${amberCoreAfter}, calls=${pipBudgetOff.calls}->${pipBudgetOn.calls} (tris ${pipBudgetOn.triangles})`,
    );
    await setHead(page, CAB_HEAD);

    // 5a. Exit & re-entry Cycle 1: mid-zip continuity + refused second requestSession.
    await pickCity(page, 'world_1');
    await xrFrames(page, 8);
    await placeLive(page, 29.8, 10.5, 0.5236);
    await aimRightAt(page, { x: 33.8, y: 0.5, z: 10.5 });
    const zipExitSnap = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const c = window.__MOUTHLIFE_IWER__.controllers.right;
          c.updateButtonValue('a-button', 1);
          const t0 = performance.now();
          const watch = () => {
            const q = window.__MOUTHLIFE_QUEST__;
            if (q.sim.zipping) {
              c.updateButtonValue('a-button', 0);
              const snap = {
                sessionId: q.sessionId,
                simSec: q.sim.simSec,
                heading: q.cab.heading,
                arrivals: q.cab.arrivalCount,
                zipping: q.sim.zipping,
              };
              window.__MOUTHLIFE_IWER__.activeSession.end();
              resolve(snap);
              return;
            }
            if (performance.now() - t0 > 4000) {
              c.updateButtonValue('a-button', 0);
              resolve(null);
              return;
            }
            requestAnimationFrame(watch);
          };
          requestAnimationFrame(watch);
        }),
    );
    const exited1 = await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label}: cycle 1 exited`);
    const prev0 = await q2(page, () => ({ frames: window.__MOUTHLIFE_QUEST__.frames, sim: window.__MOUTHLIFE_QUEST__.sim }));
    await page.waitForTimeout(500);
    await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.frames)) > prev0.frames + 5, 3000);
    const prev1 = await q2(page, () => ({
      frames: window.__MOUTHLIFE_QUEST__.frames,
      sim: window.__MOUTHLIFE_QUEST__.sim,
      life: window.__MOUTHLIFE_QUEST__.sessionLifeState,
      sessionId: window.__MOUTHLIFE_QUEST__.sessionId,
      status: document.querySelector('#quest-status')?.textContent ?? '',
    }));
    check(
      `${label}: cycle 1 exit parks mid-zip run (preview keeps rendering, sim frozen, zip & sessionId kept, status shows Run paused)`,
      Boolean(zipExitSnap?.zipping) && exited1 && prev1.frames > prev0.frames + 5 &&
        prev1.life.exited && prev1.sim.paused && prev1.sim.zipping &&
        prev1.sim.simSec === zipExitSnap.simSec && prev1.sessionId === zipExitSnap.sessionId &&
        prev1.status.includes('Run paused'),
      `frames ${prev0.frames}->${prev1.frames}, simSec ${zipExitSnap?.simSec?.toFixed(3)}->${prev1.sim.simSec.toFixed(3)}, zipping=${prev1.sim.zipping}, status="${prev1.status}"`,
    );

    // Refused second requestSession keeps run parked and recovers cleanly.
    await q2(page, () => window.__MOUTHLIFE_QUEST__.failNextSession('NotAllowedError'));
    await page.locator('#quest-enter-vr').click();
    const refused = await waitFor(
      page,
      () => window.__MOUTHLIFE_QUEST__.lastError !== null && !window.__MOUTHLIFE_QUEST__.sessionLifeState.starting,
      null,
      `${label}: refused requestSession handled`,
    );
    const afterRefuse = await q2(page, () => ({
      presenting: window.__MOUTHLIFE_QUEST__.presenting,
      life: window.__MOUTHLIFE_QUEST__.sessionLifeState,
      sim: window.__MOUTHLIFE_QUEST__.sim,
      sessionId: window.__MOUTHLIFE_QUEST__.sessionId,
      status: document.querySelector('#quest-status')?.textContent ?? '',
    }));
    check(
      `${label}: refused second requestSession records friendly error and leaves parked mid-zip run untouched`,
      refused && !afterRefuse.presenting && afterRefuse.life.exited && afterRefuse.sim.paused &&
        afterRefuse.sim.zipping && afterRefuse.sim.simSec === zipExitSnap.simSec &&
        afterRefuse.sessionId === zipExitSnap.sessionId && afterRefuse.status.includes('Run paused.'),
      `status="${afterRefuse.status}", exited=${afterRefuse.life.exited}, zipping=${afterRefuse.sim.zipping}`,
    );

    // Re-enter VR (Cycle 1) starting blurred with head displaced -> move head while blurred -> become visible:
    // proves initial calibration is NOT consumed during blurred startup, and in-flight zip lands at exact (33.8, 10.5)!
    await setHead(page, { x: 0.35, y: 1.48, z: -0.25, yaw: 0.5, pitch: 0 }, 0);
    await dev(page, () => window.__MOUTHLIFE_IWER__.updateVisibilityState('visible-blurred'));
    const xrBeforeRe1 = (await hook(page)).xrFrames;
    await page.locator('#quest-enter-vr').click();
    await waitFor(
      page,
      (n) => window.__MOUTHLIFE_QUEST__.presenting && window.__MOUTHLIFE_QUEST__.xrFrames > n + 4,
      xrBeforeRe1,
      `${label}: cycle 1 entered blurred`,
    );
    const blurredRe1 = await q2(page, () => ({
      life: window.__MOUTHLIFE_QUEST__.sessionLifeState,
      sim: window.__MOUTHLIFE_QUEST__.sim,
      drawnStart: window.__MOUTHLIFE_QUEST__.cab.drawnEyes.length,
    }));
    // Move head to neutral pose WHILE still blurred, then return visibility to visible.
    await setHead(page, CAB_HEAD, 3);
    const visDrawnStart = await q2(page, () => window.__MOUTHLIFE_QUEST__.cab.drawnEyes.length);
    await dev(page, () => window.__MOUTHLIFE_IWER__.updateVisibilityState('visible'));
    const reentered1 = await waitFor(
      page,
      () => window.__MOUTHLIFE_QUEST__.presenting && !window.__MOUTHLIFE_QUEST__.sim.paused,
      null,
      `${label}: cycle 1 visible and unpaused`,
    );
    const landed1 = await until(async () => !(await sim(page)).zipping, 4000);
    await xrFrames(page, 6);
    const afterLand1 = await q2(page, () => ({
      view: window.__MOUTHLIFE_QUEST__.view,
      sessionId: window.__MOUTHLIFE_QUEST__.sessionId,
      cab: window.__MOUTHLIFE_QUEST__.cab,
      sim: window.__MOUTHLIFE_QUEST__.sim,
      life: window.__MOUTHLIFE_QUEST__.sessionLifeState,
    }));
    const visDrawn = afterLand1.cab.drawnEyes.slice(visDrawnStart);
    const visMinClear = visDrawn.length > 0 ? Math.min(...visDrawn.map((d) => d.clearM)) : 0;
    check(
      `${label}: cycle 1 blurred re-entry defers calibration until visible, keeps >= 0.80 m floor on every visible frame, keeps cab view/sessionId/heading, and lands zip at exact (33.8, 10.5) with 1 arrival`,
      blurredRe1.life.paused && blurredRe1.life.blurred && blurredRe1.sim.zipping &&
        reentered1 && landed1 && afterLand1.view === 'cab' && afterLand1.sessionId === zipExitSnap.sessionId &&
        !afterLand1.life.exited && Math.abs(afterLand1.cab.heading - zipExitSnap.heading) < 1e-6 &&
        afterLand1.cab.lean < 0.03 &&
        visDrawn.length > 5 && visMinClear >= 0.8 - 1e-3 &&
        Math.abs(afterLand1.cab.calib.x) < 0.05 && Math.abs(afterLand1.cab.calib.z) < 0.05 &&
        Math.abs(afterLand1.sim.probe.x - 33.8) <= 0.15 && Math.abs(afterLand1.sim.probe.z - 10.5) <= 0.15 &&
        afterLand1.cab.arrivalCount === zipExitSnap.arrivals + 1,
      `sid ${zipExitSnap.sessionId}->${afterLand1.sessionId}, calib=(${afterLand1.cab.calib.x.toFixed(2)},${afterLand1.cab.calib.z.toFixed(2)}), lean=${afterLand1.cab.lean.toFixed(3)}, visFrames=${visDrawn.length}, minClearM=${visMinClear.toFixed(3)}, pos=(${afterLand1.sim.probe.x.toFixed(2)},${afterLand1.sim.probe.z.toFixed(2)}), arrivals ${zipExitSnap.arrivals}->${afterLand1.cab.arrivalCount}`,
    );

    // 5b. Exit & re-entry Cycle 2 (same page): cross real mission:complete award boundary after an exit+re-entry!
    const readPersistedSave = (p) =>
      q2(p, () => {
        const key = Object.keys(window.localStorage).find((k) => k.startsWith('mouthlife_quest_') && k.includes('save'));
        return key ? { key, raw: JSON.parse(window.localStorage.getItem(key) ?? 'null') } : null;
      });
    await page.evaluate(driverSource());
    const cart = await autopilotCartridge(page);
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.holdSim(true);
      window.__MOUTHLIFE_QUEST__.restartRun();
      window.__MOUTHLIFE_QUEST__.sealFixture(1, true, false);
      window.__MOUTHLIFE_QUEST__.sealFixture(2, true, false);
    });
    await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state)) !== 'running', 20000);
    await xrFrames(page, 4);
    const saveBefore1 = await q2(page, () => window.__MOUTHLIFE_QUEST__.save);
    await q2(page, ({ cart }) => {
      window.__questDriver.sweep(cart, 0, { scrub: true, full: true });
      window.__MOUTHLIFE_QUEST__.holdSim(false);
    }, { cart });
    const midClean = await until(async () => (await sim(page)).districtClean[0] >= 0.45, 150000);
    const snap2 = await page.evaluate(() => {
      window.__questDriver.pause();
      const q = window.__MOUTHLIFE_QUEST__;
      const snap = {
        sessionId: q.sessionId,
        simSec: q.sim.simSec,
        report: q.report,
        ions: q.save.fluorideIons,
      };
      window.__MOUTHLIFE_IWER__.activeSession.end();
      return snap;
    });
    const exited2 = await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label}: cycle 2 exited`);
    const parked2a = await q2(page, () => window.__MOUTHLIFE_QUEST__.sim.simSec);
    await page.waitForTimeout(300);
    const parked2 = await q2(page, () => ({
      life: window.__MOUTHLIFE_QUEST__.sessionLifeState,
      sim: window.__MOUTHLIFE_QUEST__.sim,
      report: window.__MOUTHLIFE_QUEST__.report,
      ions: window.__MOUTHLIFE_QUEST__.save.fluorideIons,
    }));
    const xrBeforeRe2 = (await hook(page)).xrFrames;
    await page.locator('#quest-enter-vr').click();
    const reentered2 = await waitFor(
      page,
      (n) => window.__MOUTHLIFE_QUEST__.presenting && window.__MOUTHLIFE_QUEST__.xrFrames > n + 3 && !window.__MOUTHLIFE_QUEST__.sim.paused,
      xrBeforeRe2,
      `${label}: cycle 2 re-entered`,
    );
    await q2(page, () => window.__questDriver.resume());
    const won1 = await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.report)) !== null, 240000);
    await q2(page, () => window.__questDriver.stop());
    await xrFrames(page, 4);
    const persisted1 = await readPersistedSave(page);
    interruptedSave = await q2(page, () => ({
      before: null,
      after: window.__MOUTHLIFE_QUEST__.save,
      persisted: null,
      report: window.__MOUTHLIFE_QUEST__.report,
      completeCount: window.__MOUTHLIFE_QUEST__.events.filter((e) => e.type === 'mission:complete').length,
      sessionId: window.__MOUTHLIFE_QUEST__.sessionId,
    }));
    interruptedSave.before = saveBefore1;
    interruptedSave.persisted = persisted1;
    check(
      `${label}: cycle 2 exit+re-entry keeps same sessionId and crosses real mission:complete exactly once`,
      midClean && exited2 && parked2.life.exited && parked2.sim.simSec === parked2a && parked2.report === null &&
        reentered2 && won1 && interruptedSave.sessionId === snap2.sessionId &&
        interruptedSave.report?.won === true && interruptedSave.completeCount === 1,
      `sid ${snap2.sessionId}->${interruptedSave.sessionId}, parkedSec ${parked2a.toFixed(3)}->${parked2.sim.simSec.toFixed(3)}, won=${interruptedSave.report?.won}, completeEvents=${interruptedSave.completeCount}, ions ${saveBefore1.fluorideIons}->${interruptedSave.after.fluorideIons}`,
    );
    await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
    await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label}: page 1 session ends`);
    checkClean(`${label} (interrupted)`, errors, offDevice);
    await ctx.close();
  }

  // ---- Page 2: fresh uninterrupted baseline crossing the same mission:complete award boundary ----
  if (interruptedSave?.report?.won) {
    const { ctx, page, errors, offDevice } = await openPage(browser, vrUrl, { injectIwer, spyLayer: true });
    if ((await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label} baseline: ready`)) &&
        (await enterCabVr(page, `${label} baseline`))) {
      await page.evaluate(driverSource());
      const cart = await autopilotCartridge(page);
      await q2(page, () => {
        window.__MOUTHLIFE_QUEST__.holdSim(true);
        window.__MOUTHLIFE_QUEST__.restartRun();
        window.__MOUTHLIFE_QUEST__.sealFixture(1, true, false);
        window.__MOUTHLIFE_QUEST__.sealFixture(2, true, false);
      });
      await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state)) !== 'running', 20000);
      await xrFrames(page, 4);
      const saveBefore2 = await q2(page, () => window.__MOUTHLIFE_QUEST__.save);
      await q2(page, ({ cart }) => {
        window.__questDriver.sweep(cart, 0, { scrub: true, full: true });
        window.__MOUTHLIFE_QUEST__.holdSim(false);
      }, { cart });
      const won2 = await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.report)) !== null, 300000);
      await q2(page, () => window.__questDriver.stop());
      await xrFrames(page, 4);
      const persisted2 = await q2(page, () => {
        const key = Object.keys(window.localStorage).find((k) => k.startsWith('mouthlife_quest_') && k.includes('save'));
        return key ? { key, raw: JSON.parse(window.localStorage.getItem(key) ?? 'null') } : null;
      });
      const base = await q2(page, () => ({
        after: window.__MOUTHLIFE_QUEST__.save,
        report: window.__MOUTHLIFE_QUEST__.report,
        completeCount: window.__MOUTHLIFE_QUEST__.events.filter((e) => e.type === 'mission:complete').length,
      }));
      const p1 = interruptedSave.persisted?.raw;
      const p2 = persisted2?.raw;
      const dInt = p1
        ? {
            ions: p1.fluorideIons - interruptedSave.before.fluorideIons,
            stamps: p1.totalBrushStamps - interruptedSave.before.totalBrushStamps,
            clears: p1.worlds.world_1.timesCleared - interruptedSave.before.worlds.world_1.timesCleared,
            w1Done: p1.worlds.world_1.completed,
            w2Open: p1.worlds.world_2.unlocked,
          }
        : null;
      const dBase = p2
        ? {
            ions: p2.fluorideIons - saveBefore2.fluorideIons,
            stamps: p2.totalBrushStamps - saveBefore2.totalBrushStamps,
            clears: p2.worlds.world_1.timesCleared - saveBefore2.worlds.world_1.timesCleared,
            w1Done: p2.worlds.world_1.completed,
            w2Open: p2.worlds.world_2.unlocked,
          }
        : null;
      check(
        `${label}: reloaded localStorage Quest save delta across exit+re-entry matches uninterrupted baseline exactly (no lost or doubled award)`,
        won2 && base.completeCount === 1 && Boolean(dInt && dBase) &&
          p1.fluorideIons === interruptedSave.after.fluorideIons && p2.fluorideIons === base.after.fluorideIons &&
          dInt.ions === interruptedSave.report.breakdown.ionsEarned &&
          dBase.ions === base.report.breakdown.ionsEarned &&
          dInt.ions === dBase.ions &&
          dInt.stamps === dBase.stamps && dInt.stamps === 1 &&
          dInt.clears === dBase.clears && dInt.clears === 1 &&
          dInt.w1Done === dBase.w1Done && dInt.w1Done === true &&
          dInt.w2Open === dBase.w2Open && dInt.w2Open === true,
        `key=${interruptedSave.persisted?.key}, interrupted=${JSON.stringify(dInt)} (earned ${interruptedSave.report.breakdown.ionsEarned}) vs uninterrupted=${JSON.stringify(dBase)} (earned ${base.report?.breakdown?.ionsEarned})`,
      );
      await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
      await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} baseline: ends`);
    }
    checkClean(`${label} (baseline)`, errors, offDevice);
    await ctx.close();
  }

  // 7. A4: While visible-blurred on a card, A / trigger / stick do nothing (even if held across unblur);
  //    and leaving VR during the report still opens the report's black veil on the desktop page.
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, vrUrl, { injectIwer });
    if (await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label} (A4): page ready`)) {
      if (await enterCabVr(page, `${label} (A4)`)) {
        await q2(page, () => {
          window.__MOUTHLIFE_QUEST__.holdSim(false);
          window.__MOUTHLIFE_QUEST__.winRun();
        });
        await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'playing', null, `${label} (A4): flight opens`, 30000);
        // Launch out of waiting with A, advance past FINALE_TIMES.skipAfter (1.5 s) in both real & frame dt, then hold B to skip.
        await xrFrames(page, 2);
        await press(page, 'right', 'a-button');
        await xrFrames(page, 18);
        await page.waitForTimeout(1600);
        await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('b-button', 1));
        await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'sanctuary' && window.__MOUTHLIFE_QUEST__.finale.card === 'victory', null, `${label} (A4): report card up`, 20000);
        await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('b-button', 0));
        await xrFrames(page, 14);
        await page.waitForTimeout(1200);

        const beforeBlur = await q2(page, () => window.__MOUTHLIFE_QUEST__.finale);
        await dev(page, () => window.__MOUTHLIFE_IWER__.updateVisibilityState('visible-blurred'));
        await xrFrames(page, 4);

        // Press & release A, trigger, and stick while blurred, then hold A + trigger + stick across unblur.
        await dev(page, () => {
          const c = window.__MOUTHLIFE_IWER__.controllers;
          c.left.updateAxes('thumbstick', 0, 1);
          c.right.updateButtonValue('a-button', 1);
          c.right.updateButtonValue('trigger', 1);
        });
        await xrFrames(page, 6);
        await dev(page, () => {
          const c = window.__MOUTHLIFE_IWER__.controllers;
          c.right.updateButtonValue('a-button', 0);
          c.right.updateButtonValue('trigger', 0);
          c.left.updateAxes('thumbstick', 0, 0);
        });
        await xrFrames(page, 4);
        await dev(page, () => {
          const c = window.__MOUTHLIFE_IWER__.controllers;
          c.right.updateButtonValue('a-button', 1);
          c.right.updateButtonValue('trigger', 1);
          c.left.updateAxes('thumbstick', 0, 1);
        });
        await xrFrames(page, 4);
        const duringBlur = await q2(page, () => window.__MOUTHLIFE_QUEST__.finale);

        // Unblur with A, trigger, and stick still held -> card still does not move or activate!
        await dev(page, () => window.__MOUTHLIFE_IWER__.updateVisibilityState('visible'));
        await xrFrames(page, 10);
        const afterUnblurHeld = await q2(page, () => window.__MOUTHLIFE_QUEST__.finale);

        await dev(page, () => {
          const c = window.__MOUTHLIFE_IWER__.controllers;
          c.right.updateButtonValue('a-button', 0);
          c.right.updateButtonValue('trigger', 0);
          c.left.updateAxes('thumbstick', 0, 0);
        });
        await xrFrames(page, 4);

        check(
          `${label}: while visible-blurred (and across unblur while held), A, trigger and stick leave the card untouched`,
          beforeBlur.card === 'victory' &&
            duringBlur.card === 'victory' &&
            afterUnblurHeld.card === 'victory' &&
            duringBlur.selected === beforeBlur.selected &&
            afterUnblurHeld.selected === beforeBlur.selected &&
            duringBlur.stage === 'sanctuary' &&
            afterUnblurHeld.stage === 'sanctuary',
          `before=${JSON.stringify(beforeBlur)}, during=${JSON.stringify(duringBlur)}, afterHeld=${JSON.stringify(afterUnblurHeld)}`,
        );

        // Now start a fresh report and leave VR immediately while the report's veil is still closed -> veil opens on desktop!
        await q2(page, () => {
          window.__MOUTHLIFE_QUEST__.restartRun();
          window.__MOUTHLIFE_QUEST__.holdSim(false);
          window.__MOUTHLIFE_QUEST__.winRun();
        });
        await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'playing', null, `${label} (A4): second flight opens`, 30000);
        await xrFrames(page, 2);
        await press(page, 'right', 'a-button');
        await xrFrames(page, 18);
        await page.waitForTimeout(1600);
        await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('b-button', 1));
        await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'sanctuary', null, `${label} (A4): second sanctuary entered`, 20000);
        await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('b-button', 0));
        // Leave VR immediately at the start of the report.
        await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
        await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} (A4): left VR during report`);
        await page.waitForTimeout(1000);
        const deskReportPng = await shoot(page, 'q3c-a4-desktop-report-veil-open');
        const [deskWhole] = await measure(page, deskReportPng, [{ x0: 80, y0: 60, x1: VIEWPORT.width - 80, y1: VIEWPORT.height - 60 }]);
        const deskLum = 0.3 * deskWhole.mean[0] + 0.55 * deskWhole.mean[1] + 0.15 * deskWhole.mean[2];
        check(
          `${label}: leaving VR during the report still opens its black veil on the desktop page`,
          deskWhole.colours >= 20 && deskLum >= 16,
          `colours=${deskWhole.colours}, mean=rgb(${deskWhole.mean}) lum=${deskLum.toFixed(1)}`,
        );
      }
    }
    checkClean(`${label} (A4)`, errors, offDevice);
    await ctx.close();
  }
}

/** Paints a rectangle of plaque using G4's paintPlaqueRect when present, or pre-G4 densityGrid+setPlaqueCell for before shots. */
async function paintRectCompat(page, x0, z0, x1, z1, density) {
  await q2(
    page,
    ({ x0, z0, x1, z1, density }) => {
      const q = window.__MOUTHLIFE_QUEST__;
      if (typeof q.paintPlaqueRect === 'function') {
        q.paintPlaqueRect(x0, z0, x1, z1, density);
        return;
      }
      const dg = q.densityGrid();
      if (!dg) return;
      const minGx = Math.max(0, Math.floor(Math.min(x0, x1) / dg.cellSize));
      const maxGx = Math.min(dg.gridW - 1, Math.floor(Math.max(x0, x1) / dg.cellSize));
      const minGz = Math.max(0, Math.floor(Math.min(z0, z1) / dg.cellSize));
      const maxGz = Math.min(dg.gridH - 1, Math.floor(Math.max(z0, z1) / dg.cellSize));
      for (let gz = minGz; gz <= maxGz; gz++) {
        for (let gx = minGx; gx <= maxGx; gx++) {
          const idx = gz * dg.gridW + gx;
          if (dg.paintable[idx]) q.setPlaqueCell(idx, density);
        }
      }
    },
    { x0, z0, x1, z1, density },
  );
}

/**
 * G4 seat pictures (--only g4shots, with --shots): all 6 before/after shot pairs from identical poses.
 * Uses only pre-G4 hooks when G4 hooks are absent so ea5fbb0 produces matching before pictures.
 */
async function g4Shots(page) {
  const has = (name) => q2(page, (name) => name in window.__MOUTHLIFE_QUEST__, name);
  const g4 = await has('guideState');

  // 1. Brush straddling a dirty edge, both halves (frozen pose, facing East at (18, 16), looking down at brush).
  await freshCity(page, 'world_1');
  const brushPose = { x: 18, z: 16, heading: 0 };
  const brushHead = { ...CAB_HEAD, pitch: -0.45 };
  await pinnedAtClock(page, brushHead, brushPose, G2_CLOCK);
  await paintRectCompat(page, 15, 13, 21, 16, 0.9);
  await paintRectCompat(page, 15, 16, 21, 19, 0.0);
  if (g4) await q2(page, () => window.__MOUTHLIFE_QUEST__.forceScrubSample(true, 0.78));
  await xrFrames(page, 6);
  await shoot(page, 'g4-brush-left-dirty');
  await paintRectCompat(page, 15, 13, 21, 16, 0.0);
  await paintRectCompat(page, 15, 16, 21, 19, 0.9);
  await xrFrames(page, 6);
  await shoot(page, 'g4-brush-right-dirty');
  if (g4) await q2(page, () => window.__MOUTHLIFE_QUEST__.forceScrubSample(false, null));
  await unpin(page);

  // 2. Synergy hood lights empty vs full (also showcases the larger 68 px 2-line goal text & binnacle needle).
  await freshCity(page, 'world_1');
  const synPose = { ...TORONTO_START, heading: 0 };
  const synHead = { ...CAB_HEAD, pitch: -0.34 };
  await pinnedAtClock(page, synHead, synPose, G2_CLOCK);
  await xrFrames(page, 6);
  await shoot(page, 'g4-synergy-empty');
  if (g4) {
    await q2(page, () => {
      const q = window.__MOUTHLIFE_QUEST__;
      const seq = ['brush', 'floss', 'rinse', 'brush', 'floss', 'rinse', 'brush', 'floss', 'rinse'];
      for (const k of seq) q.pulseSynergyTool(k);
    });
    await xrFrames(page, 6);
  }
  await shoot(page, 'g4-synergy-full');
  await unpin(page);

  // 3. Colony ring with one dirty side (Colony 0 at (10.5, 10.0), East dirty & S/W/N clean, close view past binnacle).
  await freshCity(page, 'world_1');
  await paintRectCompat(page, 8.0, 7.5, 13.0, 12.5, 0.0);
  await paintRectCompat(page, 10.6, 8.8, 12.8, 11.2, 0.92);
  if (g4) await q2(page, () => window.__MOUTHLIFE_QUEST__.sampleColonySectorsNow());
  await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.22, yaw: 0.58 }, { x: 10.5, z: 14.4, heading: -Math.PI / 2 + 0.58 }, G2_CLOCK);
  await xrFrames(page, 6);
  await shoot(page, 'g4-ring-one-dirty-side');
  await unpin(page);

  // 4. Light columns across a district (District 2, all 4 molar columns in view).
  await freshCity(page, 'world_1');
  await pinnedAtClock(page, G4_ALL_COLS_HEAD, G4_ALL_COLS_POSE, G2_CLOCK);
  await xrFrames(page, 6);
  await shoot(page, 'g4-columns-district');
  await unpin(page);

  // 5. Binnacle needle before and after a 90 deg right snap turn (3 x 30 deg snaps).
  await freshCity(page, 'world_1');
  const needleHead = { ...CAB_HEAD, pitch: -0.22 };
  await seatAt(page, 6.0, 16.0, 0);
  await setHead(page, needleHead, 12);
  await pinnedAtClock(page, needleHead, { x: 6.0, z: 16.0, heading: 0 }, G2_CLOCK);
  await xrFrames(page, 6);
  await shoot(page, 'g4-needle-before-snap');
  await unpin(page);
  await seatAt(page, 6.0, 16.0, Math.PI / 2);
  await setHead(page, needleHead, 20);
  await pinnedAtClock(page, needleHead, { x: 6.0, z: 16.0, heading: Math.PI / 2 }, G2_CLOCK);
  await xrFrames(page, 6);
  await shoot(page, 'g4-needle-after-snap');
  await unpin(page);

  // 6. No-art synthetic city (future_city) in District 1 looking toward open colony (34, 20) showing needle, ring, column and larger goal text.
  await freshCity(page, 'future_city');
  await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.15 }, { x: 26, z: 20, heading: 0 }, G2_CLOCK);
  await xrFrames(page, 6);
  await shoot(page, 'g4-no-art-city');
  await unpin(page);
  await freshCity(page, 'world_1');
}

/**
 * G4: Feel and guidance (sound & live-run gate, head-relative germ pan, settings persistence & web isolation,
 * brush tuft response in both eyes, isolated scrub flecks, 5 synergy hood lamps, Reduce Motion, 4-sector
 * colony rings & compaction, light columns, binnacle goal needle, and larger 68 px 2-line goal text).
 */
async function g4Round(browser, url, { injectIwer = false } = {}) {
  const label = injectIwer ? 'dist-test G4' : 'G4';
  const vrUrl = injectIwer ? url : `${url}?iwer=1`;
  const dev = (page, fn, arg) => q2(page, fn, arg);

  // ---- G4.1: Audio, live-run gate, hidden-doc XR, real seal, head-relative germ pan, settings & web isolation ----
  {
    const { ctx, page, errors, offDevice, musicRequests } = await openPage(browser, vrUrl, { injectIwer, spyLayer: true, spyAudio: true });
    const webPrefsSeed = JSON.stringify({ muted: false, musicVolume: 0.81, sfxVolume: 0.92 });
    if (await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label} audio: ready`)) {
      // Seed pre-existing web preference before Quest touches anything; verify it is never overwritten.
      await page.evaluate((raw) => window.localStorage.setItem('mouthlife.audioPrefs', raw), webPrefsSeed);

      // Pre-entry: AudioContext uninitialized, 0 recordings, starting defaults in engine & DOM.
      const pre = await q2(page, () => ({
        audio: window.__MOUTHLIFE_QUEST__.audioState,
        muteText: document.querySelector('#quest-sound-mute')?.textContent ?? '',
        musicVal: Number(document.querySelector('#quest-music-vol')?.value ?? -1),
        sfxVal: Number(document.querySelector('#quest-sfx-vol')?.value ?? -1),
      }));
      check(
        `${label}: pre-entry audio is uninitialized, zero bundled tracks/requests, starting levels 0.35/0.64 unmuted`,
        pre.audio.debug.ctxState === 'uninitialized' && pre.audio.debug.bundledTracks === 0 && !pre.audio.live &&
          Math.abs(pre.audio.debug.musicVolume - 0.35) < 0.01 && Math.abs(pre.audio.debug.sfxVolume - 0.64) < 0.01 &&
          !pre.audio.debug.muted && pre.muteText.includes('On') &&
          Math.abs(pre.musicVal - 35) <= 1 && Math.abs(pre.sfxVal - 64) <= 1 && musicRequests.length === 0,
        `ctx=${pre.audio.debug.ctxState}, tracks=${pre.audio.debug.bundledTracks}, vol=(${pre.audio.debug.musicVolume}, ${pre.audio.debug.sfxVolume}), dom=(${pre.muteText}, ${pre.musicVal}, ${pre.sfxVal}), musicReqs=${musicRequests.length}`,
      );

      if (await enterCabVr(page, `${label} audio`)) {
        await xrFrames(page, 6);
        const post = await q2(page, () => window.__MOUTHLIFE_QUEST__.audioState);
        check(
          `${label}: Enter VR synchronously unlocks AudioContext to running and opens live-run gate with 0 bundled tracks`,
          post.debug.ctxState === 'running' && post.live && !post.debug.paused && !post.debug.hidden && post.debug.bundledTracks === 0 && musicRequests.length === 0,
          `ctx=${post.debug.ctxState}, live=${post.live}, paused=${post.debug.paused}, hidden=${post.debug.hidden}, tracks=${post.debug.bundledTracks}`,
        );

        // Visible XR session while document reports hidden must stay live!
        await page.evaluate(() => {
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await xrFrames(page, 6);
        const hiddenDoc = await q2(page, () => window.__MOUTHLIFE_QUEST__.audioState);
        await page.evaluate(() => {
          delete document.visibilityState;
          document.dispatchEvent(new Event('visibilitychange'));
        });
        check(
          `${label}: visible XR session stays live and unhidden even when document.visibilityState reports hidden`,
          hiddenDoc.live && !hiddenDoc.debug.hidden && hiddenDoc.debug.ctxState === 'running',
          `live=${hiddenDoc.live}, engineHidden=${hiddenDoc.debug.hidden}, ctx=${hiddenDoc.debug.ctxState}`,
        );

        // Blur pause silences audio and discards pending cues with zero replay on return.
        await q2(page, () => {
          window.__MOUTHLIFE_QUEST__.holdSim(true);
          window.__MOUTHLIFE_QUEST__.restartRun();
          window.__MOUTHLIFE_QUEST__.placeCab(13.5, 15.5, 0);
          window.__MOUTHLIFE_QUEST__.paintPlaqueRect(10, 12, 17, 19, 0.85);
          window.__MOUTHLIFE_QUEST__.resetAudioCounters();
          window.__MOUTHLIFE_QUEST__.holdSim(false);
        });
        await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state)) !== 'running', 20000);
        await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 1));
        await xrFrames(page, 14);
        const preBlur = await q2(page, () => window.__MOUTHLIFE_QUEST__.audioState);
        await dev(page, () => window.__MOUTHLIFE_IWER__.updateVisibilityState('visible-blurred'));
        await until(async () => (await sim(page)).paused, 3000);
        await q2(page, () => window.__MOUTHLIFE_QUEST__.resetAudioCounters());
        await page.waitForTimeout(350);
        const duringBlur = await q2(page, () => window.__MOUTHLIFE_QUEST__.audioState);
        await dev(page, () => {
          window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 0);
          window.__MOUTHLIFE_IWER__.updateVisibilityState('visible');
        });
        await until(async () => !(await sim(page)).paused, 3000);
        await xrFrames(page, 10);
        const afterReturn = await q2(page, () => window.__MOUTHLIFE_QUEST__.audioState);
        check(
          `${label}: blur closes live-run gate and stops scrub; return resumes live with zero queued replay`,
          preBlur.counters.scrubDirtySteps > 0 &&
            !duringBlur.live && duringBlur.debug.paused && duringBlur.debug.hidden &&
            duringBlur.counters.scrubDirtySteps === 0 && duringBlur.counters.scrubCleanSteps === 0 &&
            afterReturn.live && !afterReturn.debug.paused &&
            afterReturn.counters.scrubDirtySteps === 0 && afterReturn.counters.scrubCleanSteps === 0 && afterReturn.counters.scrubSteps === 0,
          `preBlur dirty=${preBlur.counters.scrubDirtySteps}/steps=${preBlur.counters.scrubSteps}; blur live=${duringBlur.live}/dirty=${duringBlur.counters.scrubDirtySteps}; return live=${afterReturn.live}/dirty=${afterReturn.counters.scrubDirtySteps}/clean=${afterReturn.counters.scrubCleanSteps}`,
        );

        // Clean enamel vs dirty enamel scrub routing (chime only on newlyCleaned > 0).
        await q2(page, () => {
          window.__MOUTHLIFE_QUEST__.holdSim(true);
          window.__MOUTHLIFE_QUEST__.placeCab(13.5, 15.5, 0);
          window.__MOUTHLIFE_QUEST__.paintPlaqueRect(9, 11, 18, 20, 0.0);
          window.__MOUTHLIFE_QUEST__.resetAudioCounters();
          window.__MOUTHLIFE_QUEST__.holdSim(false);
        });
        await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 1));
        await xrFrames(page, 18);
        await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 0));
        await xrFrames(page, 4);
        const cleanAud = await q2(page, () => window.__MOUTHLIFE_QUEST__.audioState.counters);
        await q2(page, () => {
          window.__MOUTHLIFE_QUEST__.holdSim(true);
          window.__MOUTHLIFE_QUEST__.paintPlaqueRect(9, 11, 18, 20, 0.85);
          window.__MOUTHLIFE_QUEST__.resetAudioCounters();
          window.__MOUTHLIFE_QUEST__.holdSim(false);
        });
        await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 1));
        await xrFrames(page, 18);
        await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 0));
        await xrFrames(page, 4);
        const dirtyAud = await q2(page, () => window.__MOUTHLIFE_QUEST__.audioState.counters);
        check(
          `${label}: scrub audio distinguishes clean enamel (no dirty step) from dirty biofilm (newlyCleaned > 0)`,
          cleanAud.scrubCleanSteps > 0 && cleanAud.scrubDirtySteps === 0 &&
            dirtyAud.scrubDirtySteps > 0,
          `clean=(clean:${cleanAud.scrubCleanSteps}, dirty:${cleanAud.scrubDirtySteps}); dirty=(clean:${dirtyAud.scrubCleanSteps}, dirty:${dirtyAud.scrubDirtySteps})`,
        );

        // Real district:sealed event (> 0) matched 1:1 with audio seal cue.
        await q2(page, () => {
          window.__MOUTHLIFE_QUEST__.holdSim(true);
          window.__MOUTHLIFE_QUEST__.restartRun();
          // Wipe District 0 clean, then leave a dirty patch directly inside HYDRA-1's forward brush sweep over Colony 0 (10.5, 10.0).
          window.__MOUTHLIFE_QUEST__.paintPlaqueRect(2.5, 4.5, 22.0, 27.5, 0.0);
          window.__MOUTHLIFE_QUEST__.paintPlaqueRect(10.0, 9.3, 11.4, 10.7, 0.85);
          window.__MOUTHLIFE_QUEST__.placeCab(9.4, 10.0, 0);
          window.__MOUTHLIFE_QUEST__.resetAudioCounters();
          window.__MOUTHLIFE_QUEST__.holdSim(false);
        });
        await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state)) !== 'running', 20000);
        await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 1));
        const sealedNow = await until(
          async () => (await events(page)).some((e) => e.type === 'district:sealed'),
          10000,
        );
        await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 0));
        await xrFrames(page, 4);
        const sealEvCount = (await events(page)).filter((e) => e.type === 'district:sealed').length;
        const sealAud = await q2(page, () => window.__MOUTHLIFE_QUEST__.audioState.counters);
        check(
          `${label}: real district seal produces positive seal count matched 1:1 by audio districtSealed cue`,
          sealedNow && sealEvCount >= 1 && sealAud.districtSealed === sealEvCount && sealAud.siteRestored >= 1,
          `events=${sealEvCount}, audio.districtSealed=${sealAud.districtSealed}, siteRestored=${sealAud.siteRestored}`,
        );

        // Head-relative germ approach pan: cab fixed at (18, 16, heading 0), identical germ from South (+Z), head yaw 0 vs PI.
        const runApproach = async (headYaw) => {
          await q2(page, () => {
            window.__MOUTHLIFE_QUEST__.holdSim(true);
            window.__MOUTHLIFE_QUEST__.restartRun();
            window.__MOUTHLIFE_QUEST__.placeCab(18, 16, 0);
            window.__MOUTHLIFE_QUEST__.resetAudioCounters();
          });
          await setHead(page, { ...CAB_HEAD, yaw: headYaw }, 4);
          const pStart = await page.evaluate(() => ({
            stereo: window.__g4Panners.length,
            writes3d: window.__g4PannerWrites3d.length,
          }));
          await q2(page, () => {
            window.__MOUTHLIFE_QUEST__.setGermMoving(0, 18, 21.8, 0, -2.5);
            window.__MOUTHLIFE_QUEST__.holdSim(false);
          });
          const fired = await until(
            async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.audioState.counters.germApproach)) >= 1,
            5000,
          );
          await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
          const info = await page.evaluate((s) => {
            const pans = window.__g4Panners.slice(s.stereo).map((e) => ({
              val: e.node.pan.value,
              set: e.setValues,
            }));
            const ctx = window.__g4AudioContexts[window.__g4AudioContexts.length - 1];
            const L = ctx?.listener;
            const listener = L
              ? {
                  px: L.positionX?.value ?? 0,
                  py: L.positionY?.value ?? 0,
                  pz: L.positionZ?.value ?? 0,
                  fx: L.forwardX?.value ?? 0,
                  fy: L.forwardY?.value ?? 0,
                  fz: L.forwardZ?.value ?? -1,
                  ux: L.upX?.value ?? 0,
                  uy: L.upY?.value ?? 1,
                  uz: L.upZ?.value ?? 0,
                }
              : null;
            const last3d =
              window.__g4PannerWrites3d.length > s.writes3d
                ? window.__g4PannerWrites3d[window.__g4PannerWrites3d.length - 1]
                : null;
            let pan3d = NaN;
            if (last3d && listener) {
              // Listener horizontal right = forward x up; project source direction onto it.
              const rx = listener.fy * listener.uz - listener.fz * listener.uy;
              const rz = listener.fx * listener.uy - listener.fy * listener.ux;
              const rLen = Math.hypot(rx, rz) || 1;
              const dx = last3d.x - listener.px;
              const dz = last3d.z - listener.pz;
              const dLen = Math.hypot(dx, dz) || 1;
              pan3d = (dx * rx + dz * rz) / (dLen * rLen);
            }
            return {
              pans,
              pan3d,
              model3d: last3d?.model ?? null,
              panners3dCount: window.__g4Panners3d.length,
              lastGermPan: window.__MOUTHLIFE_QUEST__.audioState.counters.lastGermPan,
              count: window.__MOUTHLIFE_QUEST__.audioState.counters.germApproach,
            };
          }, pStart);
          return { fired, ...info };
        };
        const appEast = await runApproach(0);
        const appWest = await runApproach(Math.PI);
        await setHead(page, CAB_HEAD, 4);
        // E2 places germApproach through the 8-PannerNode HRTF pool (0 StereoPannerNodes); fallback reads StereoPannerNode.
        const germPanOf = (app) =>
          Number.isFinite(app.pan3d)
            ? app.pan3d
            : app.pans.filter((p) => p.set.some((v) => Math.abs(v) > 0.5)).at(-1)?.val ?? NaN;
        const realPanEast = germPanOf(appEast);
        const realPanWest = germPanOf(appWest);
        const hrtfOk = appEast.panners3dCount === 8 && appEast.model3d === 'HRTF' && appWest.model3d === 'HRTF';
        check(
          `${label}: germ approach reads real 3D HRTF PannerNode + AudioListener signed pan and reverses sign when head turns 180 deg (cab fixed)`,
          appEast.fired && appWest.fired && hrtfOk && Number.isFinite(realPanEast) && Number.isFinite(realPanWest) &&
            realPanEast > 0.5 && realPanWest < -0.5 &&
            Math.abs(realPanEast - appEast.lastGermPan) < 0.02 && Math.abs(realPanWest - appWest.lastGermPan) < 0.02,
          `panners3d=${appEast.panners3dCount} (${appEast.model3d}/${appWest.model3d}), yaw=0 pan=${realPanEast.toFixed(3)} (tracker ${appEast.lastGermPan?.toFixed(3)}), yaw=PI pan=${realPanWest.toFixed(3)} (tracker ${appWest.lastGermPan?.toFixed(3)})`,
        );

        // The stick clicks are unbound (pushing hard while turning must not mute): N mutes, and the dash says so in VR.
        const sound = () => q2(page, () => ({ muted: window.__MOUTHLIFE_QUEST__.audioState.debug.muted, goal: window.__MOUTHLIFE_QUEST__.dash?.goal ?? '' }));
        const muteBefore = await sound();
        await press(page, 'right', 'thumbstick');
        await xrFrames(page, 4);
        const muteStick = await sound();
        await page.keyboard.press('KeyN');
        await xrFrames(page, 8);
        const muteMid = await sound();
        await page.keyboard.press('KeyN');
        await xrFrames(page, 8);
        const muteAfter = await sound();
        check(
          `${label}: in VR the stick click never mutes; the mute key does, and back, with the dash saying so`,
          !muteBefore.muted && !muteStick.muted && muteMid.muted && !muteAfter.muted && muteMid.goal.includes('muted') && muteAfter.goal.includes('Sound on'),
          `${muteBefore.muted} -> ${muteStick.muted} -> ${muteMid.muted} ("${muteMid.goal}") -> ${muteAfter.muted} ("${muteAfter.goal}")`,
        );

        await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
        await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} audio: session ends`);
      }

      // Settings persistence via #quest-sound across reload, leaving web mouthlife.audioPrefs untouched!
      await openOptions(page);
      await page.locator('#quest-sound-mute').click();
      await page.locator('#quest-music-vol').evaluate((el) => {
        el.value = '22';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.locator('#quest-sfx-vol').evaluate((el) => {
        el.value = '51';
        el.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await page.reload();
      await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.frames > 10, null, `${label} audio: reloaded`);
      const reloaded = await q2(page, () => ({
        debug: window.__MOUTHLIFE_QUEST__.audioState.debug,
        webRaw: window.localStorage.getItem('mouthlife.audioPrefs'),
        muteText: document.querySelector('#quest-sound-mute')?.textContent ?? '',
        musicVal: Number(document.querySelector('#quest-music-vol')?.value ?? -1),
        sfxVal: Number(document.querySelector('#quest-sfx-vol')?.value ?? -1),
      }));
      check(
        `${label}: Quest mute and volumes persist across reload while pre-existing web mouthlife.audioPrefs is untouched`,
        reloaded.debug.muted === true &&
          Math.abs(reloaded.debug.musicVolume - 0.22) < 0.01 &&
          Math.abs(reloaded.debug.sfxVolume - 0.51) < 0.01 &&
          reloaded.muteText.includes('Off') &&
          Math.abs(reloaded.musicVal - 22) <= 1 && Math.abs(reloaded.sfxVal - 51) <= 1 &&
          reloaded.webRaw === webPrefsSeed && musicRequests.length === 0,
        `reloaded=(muted:${reloaded.debug.muted}, music:${reloaded.debug.musicVolume}, sfx:${reloaded.debug.sfxVolume}, dom:${reloaded.musicVal}/${reloaded.sfxVal}), webPrefsIntact=${reloaded.webRaw === webPrefsSeed}, musicReqs=${musicRequests.length}`,
      );
    }
    checkClean(`${label} audio`, errors, offDevice);
    await ctx.close();
  }

  // ---- G4.2 & G4.3: Brush tufts (both eyes), flecks, synergy lamps, rings+compaction, columns, needle, larger goal text ----
  {
    const { ctx, page, errors, offDevice, musicRequests } = await openPage(browser, vrUrl, { injectIwer, spyLayer: true });
    if (
      (await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label} visuals: ready`)) &&
      (await enterCabVr(page, `${label} visuals`))
    ) {
      // G4.2a: Frozen-pose dirty-half swap on tufts in BOTH eyes (roots stay pinned, loaded tips shift and swap sides).
      await freshCity(page, 'world_1');
      const brushPose = { x: 18, z: 16, heading: 0 };
      const brushHead = { ...CAB_HEAD, pitch: -0.45 };
      await pinnedAtClock(page, brushHead, brushPose, G2_CLOCK);
      await q2(page, () => {
        window.__MOUTHLIFE_IWER__.stereoEnabled = true;
        window.__MOUTHLIFE_QUEST__.forceScrubSample(true, 0.78);
      });
      const measureTuftSide = async (sideTag, northDens, southDens) => {
        await paintRectCompat(page, 15, 13, 21, 16, northDens);
        await paintRectCompat(page, 15, 16, 21, 19, southDens);
        await xrFrames(page, 4);
        const sf = await q2(page, () => window.__MOUTHLIFE_QUEST__.scrubFeelState);
        const onPose = await q2(page, () => window.__MOUTHLIFE_QUEST__.tuftPoseWorld());
        const pngOn = await rgba(page, await shoot(page, `g4-tuft-${sideTag}-on`));
        await q2(page, () => window.__MOUTHLIFE_QUEST__.toggleTuftFeedback(false));
        await xrFrames(page, 4);
        const offPose = await q2(page, () => window.__MOUTHLIFE_QUEST__.tuftPoseWorld());
        const pngOff = await rgba(page, await shoot(page, `g4-tuft-${sideTag}-off`));
        await q2(page, () => window.__MOUTHLIFE_QUEST__.toggleTuftFeedback(true));
        await xrFrames(page, 2);
        const ptsOn = onPose.flatMap((t) => [t.root, t.tip]);
        const ptsOff = offPose.flatMap((t) => [t.root, t.tip]);
        const eyesOn = await bothEyes(page, ptsOn);
        const eyesOff = await bothEyes(page, ptsOff);
        let maxRootPx = 0;
        const tipShift = [
          [0, 0, 0],
          [0, 0, 0],
        ];
        const pixDiff = [
          [0, 0, 0],
          [0, 0, 0],
        ];
        for (let eye = 0; eye < 2; eye++) {
          for (let i = 0; i < onPose.length; i++) {
            const g = onPose[i].group;
            const rOn = toStereoPx(eyesOn[eye].ndc[i * 2], eye);
            const rOff = toStereoPx(eyesOff[eye].ndc[i * 2], eye);
            const tOn = toStereoPx(eyesOn[eye].ndc[i * 2 + 1], eye);
            const tOff = toStereoPx(eyesOff[eye].ndc[i * 2 + 1], eye);
            maxRootPx = Math.max(maxRootPx, Math.hypot(rOn.x - rOff.x, rOn.y - rOff.y));
            const ts = Math.hypot(tOn.x - tOff.x, tOn.y - tOff.y);
            if (ts > tipShift[eye][g]) tipShift[eye][g] = ts;
            // Measure pixel change at the outermost rows' unflexed tip positions (row 0 = i 0..2, row 6 = i 18..20)
            // so adjacent middle rows cannot overlap the clean outer row's pixel box.
            const isOuter = i < 3 || i >= 18;
            if (isOuter && inStereoNdc(eyesOff[eye].ndc[i * 2 + 1])) {
              const b = box({ x: Math.round(tOff.x), y: Math.round(tOff.y) }, 7);
              const d = diffIn(pngOn, pngOff, b, 14).count;
              pixDiff[eye][g] += d;
            }
          }
        }
        return { sf, maxRootPx, tipShift, pixDiff };
      };
      const sideA = await measureTuftSide('left-dirty', 0.9, 0.0);
      const sideB = await measureTuftSide('right-dirty', 0.0, 0.9);
      await q2(page, () => {
        window.__MOUTHLIFE_QUEST__.forceScrubSample(false, null);
        window.__MOUTHLIFE_IWER__.stereoEnabled = false;
      });
      await unpin(page);
      check(
        `${label}: frozen-pose dirty-half swap flexes loaded tuft tips in both eyes with pinned roots (0 px root shift) and swaps cleanly`,
        sideA.sf.loads[0] > 0.5 && sideA.sf.loads[2] < 0.1 &&
          sideB.sf.loads[2] > 0.5 && sideB.sf.loads[0] < 0.1 &&
          sideA.maxRootPx < 0.05 && sideB.maxRootPx < 0.05 &&
          sideA.tipShift[0][0] >= 1.2 && sideA.tipShift[1][0] >= 1.2 && sideA.tipShift[0][2] < 0.05 && sideA.tipShift[1][2] < 0.05 &&
          sideB.tipShift[0][2] >= 1.2 && sideB.tipShift[1][2] >= 1.2 && sideB.tipShift[0][0] < 0.05 && sideB.tipShift[1][0] < 0.05 &&
          sideA.pixDiff[0][0] > sideA.pixDiff[0][2] && sideA.pixDiff[1][0] > sideA.pixDiff[1][2] &&
          sideB.pixDiff[0][2] > sideB.pixDiff[0][0] && sideB.pixDiff[1][2] > sideB.pixDiff[1][0],
        `sideA loads=${sideA.sf.loads.map((v) => v.toFixed(2))} root=${sideA.maxRootPx.toFixed(3)}px tipL=[${sideA.tipShift[0].map((v) => v.toFixed(1))}] tipR=[${sideA.tipShift[1].map((v) => v.toFixed(1))}] pixL=[${sideA.pixDiff[0]}] pixR=[${sideA.pixDiff[1]}]; sideB loads=${sideB.sf.loads.map((v) => v.toFixed(2))} tipL=[${sideB.tipShift[0].map((v) => v.toFixed(1))}] tipR=[${sideB.tipShift[1].map((v) => v.toFixed(1))}] pixL=[${sideB.pixDiff[0]}] pixR=[${sideB.pixDiff[1]}]`,
      );

      // G4.2b: Isolated scrub flecks: 0 on clean enamel, 1..14 (capped <= 6/s) over ~2 s of dirty brushing.
      await freshCity(page, 'world_1');
      await q2(page, () => {
        window.__MOUTHLIFE_QUEST__.placeCab(12.0, 16.0, 0);
        window.__MOUTHLIFE_QUEST__.paintPlaqueRect(8, 12, 21, 20, 0.0);
        window.__MOUTHLIFE_QUEST__.holdSim(false);
      });
      const f0 = (await q2(page, () => window.__MOUTHLIFE_QUEST__.scrubFeelState)).fleckCount;
      await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 1));
      await page.waitForTimeout(1600);
      await dev(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('trigger', 0));
      const fClean = (await q2(page, () => window.__MOUTHLIFE_QUEST__.scrubFeelState)).fleckCount - f0;

      await q2(page, () => {
        window.__MOUTHLIFE_QUEST__.holdSim(true);
        window.__MOUTHLIFE_QUEST__.placeCab(10.0, 16.0, 0);
        window.__MOUTHLIFE_QUEST__.paintPlaqueRect(8, 12, 21, 20, 0.9);
        window.__MOUTHLIFE_QUEST__.holdSim(false);
      });
      const f1 = (await q2(page, () => window.__MOUTHLIFE_QUEST__.scrubFeelState)).fleckCount;
      await dev(page, () => {
        const c = window.__MOUTHLIFE_IWER__.controllers;
        c.left.updateAxes('thumbstick', 0, -0.5);
        c.right.updateButtonValue('trigger', 1);
      });
      const simT0 = (await sim(page)).simSec;
      await until(async () => (await sim(page)).simSec >= simT0 + 2.0, 10000);
      await dev(page, () => {
        const c = window.__MOUTHLIFE_IWER__.controllers;
        c.left.updateAxes('thumbstick', 0, 0);
        c.right.updateButtonValue('trigger', 0);
      });
      const simDt = (await sim(page)).simSec - simT0;
      const fDirty = (await q2(page, () => window.__MOUTHLIFE_QUEST__.scrubFeelState)).fleckCount - f1;
      const fleckRate = fDirty / Math.max(0.1, simDt);
      await q2(page, () => window.__MOUTHLIFE_QUEST__.holdSim(true));
      check(
        `${label}: scrub flecks stay 0 on clean enamel and emit <= 6/s while actively scrubbing biofilm`,
        fClean === 0 && fDirty >= 4 && fleckRate <= 6.5,
        `clean=${fClean}, dirty=${fDirty} over ${simDt.toFixed(2)}s (${fleckRate.toFixed(2)}/s)`,
      );

      // G4.2c: Synergy hood lights: 0 at mount, 0 on brush-only, 5 on alternation with rendered pixels, decays to 0.
      await freshCity(page, 'world_1');
      await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.34 }, { ...TORONTO_START, heading: 0 }, G2_CLOCK);
      const synMount = (await q2(page, () => window.__MOUTHLIFE_QUEST__.scrubFeelState)).synergyLit;
      await q2(page, () => {
        for (let i = 0; i < 6; i++) window.__MOUTHLIFE_QUEST__.pulseSynergyTool('brush');
      });
      await xrFrames(page, 4);
      const synBrush = (await q2(page, () => window.__MOUTHLIFE_QUEST__.scrubFeelState)).synergyLit;
      const pngSyn0 = await rgba(page, await shoot(page, 'g4-syn-check-0'));
      await q2(page, () => {
        const seq = ['brush', 'floss', 'rinse', 'brush', 'floss', 'rinse', 'brush', 'floss', 'rinse'];
        for (const k of seq) window.__MOUTHLIFE_QUEST__.pulseSynergyTool(k);
      });
      await xrFrames(page, 5);
      const synFull = await q2(page, () => window.__MOUTHLIFE_QUEST__.scrubFeelState);
      const pngSyn5 = await rgba(page, await shoot(page, 'g4-syn-check-5'));
      const lamps = await lampState(page);
      const synPts = [0, 1, 2, 3, 4].map((i) => lamps.halos[`jewel-syn-${i}`].centre);
      const synBox = await eyeBox(page, synPts, -12);
      const synDiff = diffIn(pngSyn0, pngSyn5, synBox, 35);
      await q2(page, () => window.__MOUTHLIFE_QUEST__.stepScoring(18));
      await xrFrames(page, 5);
      const synDecayed = (await q2(page, () => window.__MOUTHLIFE_QUEST__.scrubFeelState)).synergyLit;
      await unpin(page);
      check(
        `${label}: 5 synergy hood lamps stay 0 on mount & brush-only, light all 5 on alternation with rendered pixel change, and decay back to 0`,
        synMount === 0 && synBrush === 0 && synFull.synergyLit === 5 && synFull.synergyMultiplier >= 2.95 &&
          synBox.inView && synDiff.count >= 25 && synDecayed === 0,
        `mount=${synMount}, brushOnly=${synBrush}, full=${synFull.synergyLit} (${synFull.synergyMultiplier.toFixed(2)}x), diffPx=${synDiff.count}, decayed=${synDecayed}`,
      );

      // G4.3a: 4-sector colony rings (one dirty side solid vs dashed clean, world-locked, compaction across restoration between ticks).
      await freshCity(page, 'world_1');
      await paintRectCompat(page, 8.0, 7.5, 13.0, 12.5, 0.0);
      await paintRectCompat(page, 10.6, 8.8, 12.8, 11.2, 0.92); // Colony 0 East (+X) dirty
      await paintRectCompat(page, 12.0, 20.0, 17.0, 25.0, 0.0);
      await paintRectCompat(page, 12.2, 21.3, 14.4, 23.7, 0.92); // Colony 1 West (-X) dirty
      await q2(page, () => window.__MOUTHLIFE_QUEST__.sampleColonySectorsNow());
      await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.22, yaw: 0.58 }, { x: 10.5, z: 14.4, heading: -Math.PI / 2 + 0.58 }, G2_CLOCK);
      await xrFrames(page, 4);
      const gs0 = await q2(page, () => window.__MOUTHLIFE_QUEST__.guideState);
      const ringOnPng = await rgba(page, await shoot(page, 'g4-ring-check-on'));
      await q2(page, () => window.__MOUTHLIFE_QUEST__.hideRim('rings', 0, true));
      await xrFrames(page, 3);
      const ringOffPng = await rgba(page, await shoot(page, 'g4-ring-check-off'));
      await q2(page, () => window.__MOUTHLIFE_QUEST__.hideRim('rings', 0, false));
      await xrFrames(page, 2);
      // Compare East (+X, solid dirty) arc vs West (-X, dashed clean) arc of Colony 0 ring on screen.
      const ringR = gs0.rings[0]?.radius ?? 0.8;
      const eastArcPts = [];
      const westArcPts = [];
      for (let k = -6; k <= 6; k++) {
        const a = (k / 7) * 0.62;
        eastArcPts.push(await surface(page, 10.5 + Math.cos(a) * ringR * 0.94, 10.0 + Math.sin(a) * ringR * 0.94, 0.04));
        westArcPts.push(await surface(page, 10.5 - Math.cos(a) * ringR * 0.94, 10.0 + Math.sin(a) * ringR * 0.94, 0.04));
      }
      const eastPx = await eyePx(page, eastArcPts);
      const westPx = await eyePx(page, westArcPts);
      const arcBright = (pts) =>
        pts.reduce((acc, p) => {
          if (!p.inView) return acc;
          let s = 0;
          eachPx(ringOnPng, box({ x: Math.round(p.x), y: Math.round(p.y) }, 4), (_x, _y, i) => {
            const c = pxChange(ringOnPng, ringOffPng, i);
            if (c >= 6) s += c;
          });
          return acc + s;
        }, 0);
      const eastSum = arcBright(eastPx);
      const westSum = arcBright(westPx);
      // Snap cab 90 deg and verify East sector stays world-locked on Colony 0; then restore Colony 0 while clock is pinned
      // (zero 4 Hz sampler ticks) and confirm surviving Colony 1 compacts into slot 0 keeping its own West-dirty sectors!
      await seatAt(page, 16.0, 10.0, Math.PI);
      await xrFrames(page, 4);
      const gsSnapped = await q2(page, () => window.__MOUTHLIFE_QUEST__.guideState);
      await q2(page, () => window.__MOUTHLIFE_QUEST__.setColonyRestored(0, true));
      await xrFrames(page, 3);
      const gsCompacted = await q2(page, () => window.__MOUTHLIFE_QUEST__.guideState);
      await unpin(page);
      const r0 = gs0.rings[0];
      const r1 = gs0.rings[1];
      const rComp = gsCompacted.rings[0];
      check(
        `${label}: colony rings show solid dirty vs dashed clean world-locked sectors and survive compaction between 4 Hz ticks`,
        r0?.siteId === 'site_d0_1' && r0.sectors[0] > 0.5 && r0.sectors[2] < 0.1 &&
          r1?.siteId === 'site_d0_2' && r1.sectors[2] > 0.5 && r1.sectors[0] < 0.1 &&
          eastSum > westSum * 1.25 && westSum > 0 &&
          gsSnapped.rings[0]?.sectors[0] > 0.5 && gsSnapped.rings[0]?.sectors[2] < 0.1 &&
          rComp?.siteId === 'site_d0_2' && rComp.sectors[2] > 0.5 && rComp.sectors[0] < 0.1 &&
          gs0.sectorCellsMaxTick <= 2500,
        `r0=${r0?.sectors.map((v) => v.toFixed(2))}, eastSum=${eastSum} vs westSum=${westSum}, compacted=${rComp?.siteId}:${rComp?.sectors.map((v) => v.toFixed(2))}, maxCells/tick=${gs0.sectorCellsMaxTick}`,
      );

      // G4.3b: Light columns drop cleanly when a colony restores.
      await freshCity(page, 'world_1');
      await pinnedAtClock(page, G4_ALL_COLS_HEAD, G4_ALL_COLS_POSE, G2_CLOCK);
      const col4 = (await q2(page, () => window.__MOUTHLIFE_QUEST__.guideState)).columns.length;
      await q2(page, () => window.__MOUTHLIFE_QUEST__.setColonyRestored(6, true));
      await xrFrames(page, 3);
      const col3 = (await q2(page, () => window.__MOUTHLIFE_QUEST__.guideState)).columns.length;
      await unpin(page);
      check(
        `${label}: restoring a colony immediately removes its light column`,
        col4 === 4 && col3 === 3,
        `columns ${col4} -> ${col3}`,
      );

      // G4.3c: Binnacle needle (snap right 3x30 deg changes angle by -90 deg & moves pixels, head yaw invariant,
      // local colonies done -> dirty patch fallback, no-art future_city points at open colony).
      await freshCity(page, 'world_1');
      const needleHead = { ...CAB_HEAD, pitch: -0.22 };
      await seatAt(page, 6.0, 16.0, 0);
      await setHead(page, needleHead, 16);
      const n0 = (await q2(page, () => window.__MOUTHLIFE_QUEST__.guideState)).needle;
      // Head yaw +0.85 rad leaves cab-relative targetRad invariant!
      await setHead(page, { ...needleHead, yaw: 0.85 }, 6);
      const nYawed = (await q2(page, () => window.__MOUTHLIFE_QUEST__.guideState)).needle;
      await setHead(page, needleHead, 6);
      const nBox = await eyeBox(page, [n0.pivot, n0.tip], -20);
      await q2(page, () => window.__MOUTHLIFE_QUEST__.holdVisuals(true));
      const pngN0 = await rgba(page, await shoot(page, 'g4-needle-on'));
      await layerOn(page, 'g4Needle', false);
      await xrFrames(page, 3);
      const pngNOff = await rgba(page, await shoot(page, 'g4-needle-off'));
      await layerOn(page, 'g4Needle', true);
      await q2(page, () => window.__MOUTHLIFE_QUEST__.holdVisuals(false));
      const needleLayerDiff = diffIn(pngN0, pngNOff, nBox, 25).count;
      // Snap right 30 deg x 3 = +90 deg cab heading -> cab-relative bearing shifts by -90 deg.
      for (let k = 0; k < 3; k++) {
        await snapFlick(page, 1);
      }
      await xrFrames(page, 12);
      await xrFrames(page, 12);
      const n1 = (await q2(page, () => window.__MOUTHLIFE_QUEST__.guideState)).needle;
      const pngN1 = await rgba(page, await shoot(page, 'g4-needle-snapped'));
      const nBoxFull = await eyeBox(page, [n0.pivot, n0.tip, n1.tip], -20);
      const needleSnapDiff = diffIn(pngN0, pngN1, nBoxFull, 25).count;
      const wrapDiff = (a, b) => {
        let d = a - b;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        return d;
      };
      const deltaRad = wrapDiff(n1.targetRad, n0.targetRad);
      // Restore all 3 local D0 colonies while D0 is still dirty -> falls back to dirty-patch target!
      await q2(page, () => {
        window.__MOUTHLIFE_QUEST__.setColonyRestored(0, true);
        window.__MOUTHLIFE_QUEST__.setColonyRestored(1, true);
        window.__MOUTHLIFE_QUEST__.setColonyRestored(2, true);
      });
      await page.waitForTimeout(450);
      await xrFrames(page, 6);
      const gDirt = await q2(page, () => window.__MOUTHLIFE_QUEST__.guideState);
      // Synthetic no-art city (future_city):
      // - at spawn (8, 20) in District 0 (no local colonies, dirty south margin z=33.5), targets 'dirt';
      // - in District 1 at (26, 20) facing North (-PI/2), points East (+PI/2) within 10 deg of open colony (34, 20).
      await freshCity(page, 'future_city');
      const fcSim = await sim(page);
      await seatAt(page, fcSim.probe.x, fcSim.probe.z, fcSim.probe.facing);
      await page.waitForTimeout(350);
      await xrFrames(page, 6);
      const gFcDirt = await q2(page, () => window.__MOUTHLIFE_QUEST__.guideState);
      await seatAt(page, 26, 20, -Math.PI / 2);
      await xrFrames(page, 12);
      const gFc = await q2(page, () => window.__MOUTHLIFE_QUEST__.guideState);
      const fcWant = wrapDiff(Math.atan2(20 - 20, 34 - 26), -Math.PI / 2);
      const fcErr = Math.abs(wrapDiff(gFc.needle.targetRad, fcWant));
      check(
        `${label}: binnacle needle tracks cab snaps (-90 deg), ignores head yaw, falls back to dirty patches, and aims in future_city`,
        n0.visible && Math.abs(wrapDiff(nYawed.targetRad, n0.targetRad)) < 0.01 &&
          Math.abs(deltaRad + Math.PI / 2) < 0.06 && needleLayerDiff >= 40 && needleSnapDiff >= 40 &&
          gDirt.goal?.kind === 'dirt' && gDirt.needle.visible &&
          gFcDirt.needle.visible && gFcDirt.goal?.kind === 'dirt' &&
          gFc.needle.visible && gFc.goal?.kind === 'colony' && fcErr < 0.17,
        `n0=${n0.targetRad.toFixed(2)}, yawDelta=${Math.abs(wrapDiff(nYawed.targetRad, n0.targetRad)).toFixed(4)}, snapDelta=${deltaRad.toFixed(2)}, layerPx=${needleLayerDiff}, snapPx=${needleSnapDiff}, dirtKind=${gDirt.goal?.kind}, fcDirt=${gFcDirt.goal?.kind}, fcErr=${(fcErr * 180 / Math.PI).toFixed(1)} deg`,
      );

      // G4.3d (G2 Astra add-on): Larger goal text on real canvas measureText:
      // - Toronto English cap height >= +25% over the pinned pre-G4 ea5fbb0 baseline (48 px single-line -> 16.5 mm cap height);
      // - German (de) and Japanese (ja) checked on BOTH Toronto and Aurora (world_5, the longest EPS-dome goal lines in de/ja)
      //   for zero clipping/overflow and physical glyph heights >= 14 mm Latin / >= 18 mm CJK.
      const PRE_G4_TORONTO_CAP_MM = 16.5;
      await freshCity(page, 'world_1');
      await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
      await q2(page, () => window.__MOUTHLIFE_QUEST__.setLanguage('en'));
      await xrFrames(page, 8);
      const dEn = (await cabState(page)).dash;
      await q2(page, () => window.__MOUTHLIFE_QUEST__.setLanguage('de'));
      await xrFrames(page, 8);
      const dDe = (await cabState(page)).dash;
      await q2(page, () => window.__MOUTHLIFE_QUEST__.setLanguage('ja'));
      await xrFrames(page, 8);
      const dJa = (await cabState(page)).dash;
      // Also exercise Aurora (world_5) — longer dome-goal wording — in German (longest Latin) and Japanese (longest CJK).
      await freshCity(page, 'world_5');
      await q2(page, () => window.__MOUTHLIFE_QUEST__.setLanguage('de'));
      await xrFrames(page, 8);
      const dAuDe = (await cabState(page)).dash;
      await q2(page, () => window.__MOUTHLIFE_QUEST__.setLanguage('ja'));
      await xrFrames(page, 8);
      const dAuJa = (await cabState(page)).dash;
      await q2(page, () => window.__MOUTHLIFE_QUEST__.setLanguage('en'));
      await xrFrames(page, 4);
      const capGain = dEn.glyphs.capMm / PRE_G4_TORONTO_CAP_MM;
      const fitsClean = (d, minMm, isCjk) =>
        !d.overflow && d.widestPx <= d.maxPx && (isCjk ? d.glyphs.cjkMm >= minMm : d.glyphs.capMm >= minMm) &&
        d.lines.join('').replace(/\s/g, '') === d.goal.replace(/\s/g, '');
      check(
        `${label}: larger goal text grows Toronto cap height by +${((capGain - 1) * 100).toFixed(0)}% vs pinned ${PRE_G4_TORONTO_CAP_MM} mm baseline (>= +25%) and fits Toronto & Aurora de/ja unclipped above 14/18 mm`,
        dEn.fontPx === 68 && dEn.lines.length === 2 && fitsClean(dEn, 14, false) && capGain >= 1.25 &&
          fitsClean(dDe, 14, false) && fitsClean(dJa, 18, true) &&
          fitsClean(dAuDe, 14, false) && fitsClean(dAuJa, 18, true) &&
          musicRequests.length === 0,
        `en=${dEn.fontPx}px (${dEn.lines.length}L, cap ${dEn.glyphs.capMm.toFixed(1)} mm vs ${PRE_G4_TORONTO_CAP_MM} mm = +${((capGain - 1) * 100).toFixed(0)}%), torDe=${dDe.fontPx}px/${dDe.glyphs.capMm.toFixed(1)}mm, torJa=${dJa.fontPx}px/${dJa.glyphs.cjkMm.toFixed(1)}mm, aurDe=${dAuDe.fontPx}px(${dAuDe.lines.length}L)/${dAuDe.glyphs.capMm.toFixed(1)}mm, aurJa=${dAuJa.fontPx}px(${dAuJa.lines.length}L)/${dAuJa.glyphs.cjkMm.toFixed(1)}mm`,
      );

      await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
      await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} visuals: session ends`);
    }
    checkClean(`${label} visuals`, errors, offDevice);
    await ctx.close();
  }

  // ---- G4 Reduce Motion: advancing visual clock -> tint-only tufts (0 displacement), strictly still lever, live synergy count ----
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, vrUrl, { injectIwer, still: true, spyLayer: true });
    if (await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label} still: ready`)) {
      await page.locator('#quest-enter-vr').click();
      await waitFor(page, () => window.__MOUTHLIFE_QUEST__.presenting && window.__MOUTHLIFE_QUEST__.xrFrames > 6, null, `${label} still: VR`);
      // Reduce Motion opens at table; mount fresh city first, THEN press Y to enter cab.
      await freshCity(page, 'world_1');
      await press(page, 'left', 'y-button');
      await until(async () => (await cabState(page)).view === 'cab' && (await cabState(page)).mapSwitch.phase === 'idle', 4000);
      await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.45 }, { x: 18, z: 16, heading: 0 }, 10.0);
      await paintRectCompat(page, 15, 13, 21, 16, 0.9);
      await paintRectCompat(page, 15, 16, 21, 19, 0.0);
      await q2(page, () => window.__MOUTHLIFE_QUEST__.forceScrubSample(true, 0.85));
      await xrFrames(page, 4);
      const rm1 = await q2(page, () => ({
        tufts: window.__MOUTHLIFE_QUEST__.tuftPoseWorld(),
        lever: window.__MOUTHLIFE_QUEST__.controlState.lever.deg,
      }));
      await q2(page, () => window.__MOUTHLIFE_QUEST__.pinVisualClock(11.37));
      await xrFrames(page, 4);
      const rm2 = await q2(page, () => ({
        tufts: window.__MOUTHLIFE_QUEST__.tuftPoseWorld(),
        lever: window.__MOUTHLIFE_QUEST__.controlState.lever.deg,
      }));
      await q2(page, () => window.__MOUTHLIFE_QUEST__.toggleTuftFeedback(false));
      await xrFrames(page, 4);
      const rmOff = await q2(page, () => window.__MOUTHLIFE_QUEST__.tuftPoseWorld());
      await q2(page, () => {
        window.__MOUTHLIFE_QUEST__.toggleTuftFeedback(true);
        window.__MOUTHLIFE_QUEST__.forceScrubSample(false, null);
      });
      // Compare tip displacement vs feedback-off and color tint difference on loaded vs unloaded groups.
      let maxDisp = 0;
      for (let i = 0; i < rm1.tufts.length; i++) {
        const a = rm1.tufts[i].tip;
        const b = rmOff[i].tip;
        const c = rm2.tufts[i].tip;
        maxDisp = Math.max(maxDisp, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z));
      }
      const loadedTint = rm1.tufts.find((t) => t.group === 0)?.colorHex;
      const cleanTint = rm1.tufts.find((t) => t.group === 2)?.colorHex;
      // Synergy count still updates under Reduce Motion.
      await q2(page, () => {
        const seq = ['brush', 'floss', 'rinse', 'brush', 'floss', 'rinse', 'brush', 'floss', 'rinse'];
        for (const k of seq) window.__MOUTHLIFE_QUEST__.pulseSynergyTool(k);
      });
      await xrFrames(page, 4);
      const rmSyn = (await q2(page, () => window.__MOUTHLIFE_QUEST__.scrubFeelState)).synergyLit;
      await unpin(page);
      check(
        `${label}: Reduce Motion keeps tufts tint-only (0 displacement), lever strictly still across advancing clock, and synergy count live`,
        maxDisp < 1e-5 && loadedTint !== cleanTint && Math.abs(rm1.lever - rm2.lever) < 1e-6 && rmSyn === 5,
        `maxTipDisp=${maxDisp.toFixed(6)}, tint=${loadedTint?.toString(16)} vs ${cleanTint?.toString(16)}, lever=${rm1.lever.toFixed(4)}->${rm2.lever.toFixed(4)}, syn=${rmSyn}`,
      );
      await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
      await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} still: ends`);
    }
    checkClean(`${label} still`, errors, offDevice);
    await ctx.close();
  }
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

// ---- A3: comfort edge in flights, veil closure, and zero mid-flight shader compiles ----

async function flightRound(browser, url, label, { injectIwer = false } = {}) {
  const { ctx, page, errors, offDevice } = await openPage(browser, injectIwer ? url : `${url}?iwer=1`, { injectIwer, spyLayer: true, spyGl: true });
  try {
    if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: page ready`))) return;
    await waitFor(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state === 'done', null, `${label}: city prewarm done`, 20000);
    if (!(await enterCabVr(page, label))) return;
    await waitFor(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state === 'done' && window.__MOUTHLIFE_QUEST__.prewarmState.presenting, null, `${label}: XR prewarm done`, 20000);
    await xrFrames(page, 6);

    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.stereoEnabled = true;
      window.__MOUTHLIFE_QUEST__.startFlightForTest('world_1');
    });
    if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'playing', null, `${label}: flight playing`, 30000))) return;
    await xrFrames(page, 4);
    const spyStart = await glSpy(page);

    // 1. At elapsed t=0 (partT=-12.5) and t=48.498 (partT=35.998 end-fade), the black veil closes fully across both eyes.
    await q2(page, () => window.__MOUTHLIFE_QUEST__.jumpFlightTimeForTest(0));
    await xrFrames(page, 3);
    const veilStartPng = await shoot(page, 'flight-veil-start');
    await q2(page, () => window.__MOUTHLIFE_QUEST__.jumpFlightTimeForTest(48.498));
    await xrFrames(page, 3);
    const veilEndPng = await shoot(page, 'flight-veil-end');
    const veilStats = await page.evaluate(async ({ a, b }) => {
      const inspect = async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, c.width, c.height).data;
        let maxLum = 0;
        for (let i = 0; i < d.length; i += 4) {
          const lum = 0.3 * d[i] + 0.55 * d[i + 1] + 0.15 * d[i + 2];
          if (lum > maxLum) maxLum = lum;
        }
        return maxLum;
      };
      return { startMaxLum: await inspect(a), endMaxLum: await inspect(b) };
    }, { a: veilStartPng.toString('base64'), b: veilEndPng.toString('base64') });
    check(
      `${label}: black veil closes fully at start and end of flight`,
      veilStats.startMaxLum <= 14 && veilStats.endMaxLum <= 14,
      `startMaxLum=${veilStats.startMaxLum.toFixed(1)}, endMaxLum=${veilStats.endMaxLum.toFixed(1)}`,
    );

    // 2. The way there is open: at 24.0 s (8 m/s, under three quarters of the top speed) no edge is drawn,
    // and none of the cockpit's cards stand in the view. The edge closes over the fastest stretch, through
    // the rings of teeth (44.0 s, 12.4 m/s).
    await q2(page, () => window.__MOUTHLIFE_QUEST__.jumpFlightTimeForTest(6.0));
    await xrFrames(page, 4);
    if (SHOTS) await shoot(page, 'flight-tour-mid');
    await q2(page, () => window.__MOUTHLIFE_QUEST__.jumpFlightTimeForTest(24.0));
    await xrFrames(page, 30);
    const openView = await q2(page, () => ({ vignette: window.__MOUTHLIFE_QUEST__.cab.overlay.vignette, dash: window.__MOUTHLIFE_QUEST__.dash?.visible ?? null, ghost: window.__MOUTHLIFE_QUEST__.coachState.ghostVisible }));
    check(`${label}: the view is open on the way, with the dash cards and the see-through glove put away`, openView.vignette < 0.01 && openView.dash === false && openView.ghost === false, JSON.stringify(openView));
    await q2(page, () => window.__MOUTHLIFE_QUEST__.jumpFlightTimeForTest(44.0));
    await xrFrames(page, 15);
    await xrFrames(page, 15);
    const vigOnPng = await shoot(page, 'flight-mid-vignette-on');
    await q2(page, () => window.__MOUTHLIFE_QUEST__.hideOverlay(true));
    await xrFrames(page, 3);
    const vigOffPng = await shoot(page, 'flight-mid-vignette-off');
    await q2(page, () => window.__MOUTHLIFE_QUEST__.hideOverlay(false));
    await xrFrames(page, 3);

    const W = VIEWPORT.width;
    const H = VIEWPORT.height;
    const halfW = Math.floor(W / 2);
    const eyeRects = [
      // Left eye outer edge, inner edge, top edge, centre
      { x0: 0, y0: 40, x1: 44, y1: H - 40 },
      { x0: halfW - 44, y0: 40, x1: halfW, y1: H - 40 },
      { x0: Math.floor(halfW * 0.5) - 60, y0: Math.floor(H * 0.5) - 45, x1: Math.floor(halfW * 0.5) + 60, y1: Math.floor(H * 0.5) + 45 },
      // Right eye inner edge, outer edge, centre
      { x0: halfW, y0: 40, x1: halfW + 44, y1: H - 40 },
      { x0: W - 44, y0: 40, x1: W, y1: H - 40 },
      { x0: halfW + Math.floor(halfW * 0.5) - 60, y0: Math.floor(H * 0.5) - 45, x1: halfW + Math.floor(halfW * 0.5) + 60, y1: Math.floor(H * 0.5) + 45 },
    ];
    const [darkStats] = await overlayDarkening(
      page,
      [{ on: vigOnPng, off: vigOffPng }],
      eyeRects,
    );
    const leftEdgeDark = Math.max(darkStats[0].dark, darkStats[1].dark);
    const leftCentreDark = darkStats[2].dark;
    const rightEdgeDark = Math.max(darkStats[3].dark, darkStats[4].dark);
    const rightCentreDark = darkStats[5].dark;
    check(
      `${label}: mid-flight comfort vignette darkens each eye's edge while leaving each eye's centre clear`,
      leftEdgeDark >= 0.08 && rightEdgeDark >= 0.08 && leftCentreDark <= 0.005 && rightCentreDark <= 0.005,
      `L edge ${(leftEdgeDark * 100).toFixed(1)}% centre ${(leftCentreDark * 100).toFixed(2)}% | R edge ${(rightEdgeDark * 100).toFixed(1)}% centre ${(rightCentreDark * 100).toFixed(2)}%`,
    );

    // 3. Porthole glass draws no vignette in flight either.
    await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ glass: 'porthole' }));
    await xrFrames(page, 4);
    const portOnPng = await shoot(page, 'flight-porthole-on');
    await q2(page, () => window.__MOUTHLIFE_QUEST__.hideOverlay(true));
    await xrFrames(page, 3);
    const portOffPng = await shoot(page, 'flight-porthole-off');
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.hideOverlay(false);
      window.__MOUTHLIFE_QUEST__.setComfort({ glass: 'canopy' });
    });
    await xrFrames(page, 3);
    const [portStats] = await overlayDarkening(
      page,
      [{ on: portOnPng, off: portOffPng }],
      [eyeRects[0], eyeRects[4]],
    );
    check(
      `${label}: Porthole glass draws no vignette in flight`,
      portStats[0].dark <= 0.005 && portStats[1].dark <= 0.005,
      `L ${(portStats[0].dark * 100).toFixed(2)}% R ${(portStats[1].dark * 100).toFixed(2)}%`,
    );

    // 4. Sweep across the whole flight (every 2 s, 0..48.5 s including the 12.5 s opening landmark tour) and confirm zero shaders compile.
    for (let t = 0; t <= 48; t += 2) {
      await q2(page, (sec) => window.__MOUTHLIFE_QUEST__.jumpFlightTimeForTest(sec), t);
      await xrFrames(page, 2);
      if (SHOTS) await shoot(page, `flight-world_1-t${String(t).padStart(2, '0')}`);
    }
    const spyAfterFlight = await glSpy(page);
    const freshPrograms = spyAfterFlight.programs.filter((id) => !spyStart.programs.includes(id));
    const freshOwners = freshPrograms.length ? await q2(page, (ids) => window.__MOUTHLIFE_QUEST__.programOwners(ids), freshPrograms) : [];
    const freshNames = freshPrograms.map((id) => spyAfterFlight.names[spyAfterFlight.programs.indexOf(id)]);
    if (freshPrograms.length) console.log('FRESH FLIGHT PROGRAMS:', JSON.stringify({ freshOwners, freshNames }));
    check(
      `${label}: no shader compiles during the flight`,
      spyAfterFlight.links === spyStart.links && freshPrograms.length === 0,
      `links ${spyStart.links} -> ${spyAfterFlight.links}, freshPrograms=${freshPrograms.length}`,
    );

    // 5. Finishing into Sanctuary clears cab.vignette to 0 so the report card has no leftover dark edge.
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.jumpFlightTimeForTest(48.35);
      window.__MOUTHLIFE_QUEST__.jumpFlightTimeForTest(null);
    });
    await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'sanctuary', null, `${label}: flight reaches sanctuary`, 10000);
    await xrFrames(page, 4);
    const sanctVig = await q2(page, () => window.__MOUTHLIFE_QUEST__.cab?.overlay.vignette ?? 0);
    check(`${label}: entering Sanctuary resets flight vignette to 0`, sanctVig === 0, `vignette=${sanctVig}`);

    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.stereoEnabled = false;
    });
    await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
    await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} VR: session ends`);
    checkClean(label, errors, offDevice);
  } finally {
    await ctx.close();
  }

  // When --shots is set, also capture every 2 s (0..36 s) across the remaining four campaign city flights (A5).
  if (SHOTS && !injectIwer) {
    const restPairs = [['world_2', 'world_3'], ['world_4', 'world_5']];
    for (const pair of restPairs) {
      const { ctx: c2, page: p2, errors: e2, offDevice: o2 } = await openPage(browser, `${url}?iwer=1`, { spyLayer: true });
      try {
        if (await waitFor(p2, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label} (${pair.join('+')}): ready`)) {
          if (await enterCabVr(p2, `${label} (${pair.join('+')})`)) {
            await q2(p2, () => {
              window.__MOUTHLIFE_IWER__.stereoEnabled = true;
            });
            for (const cityId of pair) {
              await q2(p2, (cid) => window.__MOUTHLIFE_QUEST__.startFlightForTest(cid), cityId);
              if (await waitFor(p2, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'playing', null, `${label} (${cityId}): playing`, 30000)) {
                for (let t = 0; t <= 48; t += 2) {
                  await q2(p2, (sec) => window.__MOUTHLIFE_QUEST__.jumpFlightTimeForTest(sec), t);
                  await xrFrames(p2, 2);
                  await shoot(p2, `flight-${cityId}-t${String(t).padStart(2, '0')}`);
                }
                await q2(p2, () => window.__MOUTHLIFE_QUEST__.restartRun());
                await xrFrames(p2, 2);
              }
            }
            await p2.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession?.end());
            await waitFor(p2, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} (${pair.join('+')}): ends`);
          }
        }
        checkClean(`${label} (${pair.join('+')})`, e2, o2);
      } finally {
        await c2.close();
      }
    }
  }
}

// ---- A2: budget across all nine levels, eight city flights, and the grand ending ----

const PLAYABLE_BUDGET_LEVELS = CITY_IDS.slice(0, -1);
const FLIGHT_BUDGET_TARGETS = [
  { target: 'world_1', durationSec: 48.5 },
  { target: 'world_2', durationSec: 48.5 },
  { target: 'world_3', durationSec: 48.5 },
  { target: 'world_4', durationSec: 48.5 },
  { target: 'world_5', durationSec: 48.5 },
  { target: 'world_6', durationSec: 30 },
  { target: 'world_8', durationSec: 30 },
  { target: 'world_7', durationSec: 30 },
  { target: 'ending', durationSec: 72 },
];
const BUDGET_HEADINGS = [
  { label: 'E (0 deg)', rad: 0 },
  { label: 'S (90 deg)', rad: Math.PI / 2 },
  { label: 'W (180 deg)', rad: Math.PI },
  { label: 'N (-90 deg)', rad: -Math.PI / 2 },
];

async function cityBudgetRound(browser, url, label, { injectIwer = false } = {}) {
  const force40 = process.env.QUEST_FORCE_40_OBJECTS === '1' || process.argv.includes('--fail-budget-40');
  let worstOverall = null;
  let worstCity = null;
  const summaryRows = [];
  const allErrors = [];
  const allOffDevice = [];

  // Part 1: all 9 playable levels (12 fixed places inside playableMaskBoxes x 4 headings) + 40-object negative control
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, injectIwer ? url : `${url}?iwer=1`, { injectIwer, spyLayer: true });
    try {
      if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: page ready`))) return;
      if (!(await enterCabVr(page, label))) return;
      if (force40) {
        await q2(page, () => window.__MOUTHLIFE_QUEST__.addBudgetObjectsForTest(40));
      }

      for (const levelId of PLAYABLE_BUDGET_LEVELS) {
        if ((await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) !== levelId) {
          await pickCity(page, levelId);
          await waitFor(page, (id) => window.__MOUTHLIFE_QUEST__.cityId === id, levelId, `${label}: mount ${levelId}`, 15000);
        }
        await waitFor(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state === 'done', null, `${label}: ${levelId} prewarm done`, 20000);

        const levelScan = await page.evaluate(async ({ levelId, headings }) => {
          const q = window.__MOUTHLIFE_QUEST__;
          const waitXr = async (n) => {
            const f0 = q.xrFrames;
            while (q.xrFrames < f0 + n) await new Promise((r) => setTimeout(r, 2));
          };
          const cart = q.autopilotCartridge();
          const boxes = cart?.playableMaskBoxes ?? [];
          const places = q.cityBudgetPlaces();
          const allInside = places.length === 12 && places.every((p) => boxes.some((b) => p.x >= b.minX && p.x <= b.maxX && p.z >= b.minZ && p.z <= b.maxZ));
          let maxCalls = 0;
          let maxTris = 0;
          let maxProgs = 0;
          let effectsOk = true;
          let worst = null;

          for (let pi = 0; pi < places.length; pi++) {
            const p = places[pi];
            for (const h of headings) {
              q.primeCityBudgetPose(p.x, p.z, h.rad);
              await waitXr(2);
              const b = q.drawBudget;
              const drawnNow = q.whatIsDrawn();
              const spCount = Math.max(drawnNow.scenePrograms, b.programs);
              const eff = q.effects;
              const germs = q.germSpots().length;
              if (!eff || eff.foam < 1 || eff.disclose.strength <= 0 || germs < 1) {
                effectsOk = false;
              }
              if (b.calls > maxCalls) maxCalls = b.calls;
              if (b.triangles > maxTris) maxTris = b.triangles;
              if (spCount > maxProgs) maxProgs = spCount;
              const score = Math.max(b.calls / 120, b.triangles / 400000);
              if (!worst || score > worst.score || (score === worst.score && b.triangles > worst.triangles)) {
                worst = {
                  kind: 'city',
                  id: levelId,
                  where: `(${p.x.toFixed(2)}, ${p.z.toFixed(2)}) facing ${h.label}`,
                  x: p.x,
                  z: p.z,
                  headingRad: h.rad,
                  calls: b.calls,
                  triangles: b.triangles,
                  programs: spCount,
                  score,
                  drawn: drawnNow,
                };
              }
            }
          }
          q.forceScrubSample(false);
          return { placesCount: places.length, allInside, effectsOk, maxCalls, maxTris, maxProgs, worst };
        }, { levelId, headings: BUDGET_HEADINGS });

        summaryRows.push({ kind: 'city', id: levelId, calls: levelScan.maxCalls, triangles: levelScan.maxTris, programs: levelScan.maxProgs, samples: levelScan.placesCount * BUDGET_HEADINGS.length });
        check(
          `${label} ${levelId}: 12 fixed places inside playableMaskBoxes x 4 headings with live germs, foam and Dye Scan within ${BUDGET_MAX.calls} calls / ${BUDGET_MAX.triangles} triangles / ${BUDGET_MAX.programs} programs`,
          levelScan.allInside && levelScan.effectsOk && levelScan.maxCalls <= BUDGET_MAX.calls && levelScan.maxTris <= BUDGET_MAX.triangles && levelScan.maxProgs <= BUDGET_MAX.programs,
          `max ${levelScan.maxCalls} calls, ${levelScan.maxTris} triangles, ${levelScan.maxProgs} programs (inside=${levelScan.allInside}, effects=${levelScan.effectsOk})`,
        );
        if (levelScan.worst && (!worstCity || levelScan.worst.score > worstCity.score)) worstCity = levelScan.worst;
        if (levelScan.worst && (!worstOverall || levelScan.worst.score > worstOverall.score)) worstOverall = levelScan.worst;
      }

      if (!force40) {
        await q2(page, () => window.__MOUTHLIFE_QUEST__.addBudgetObjectsForTest(40));
        await xrFrames(page, 3);
        const tripped = await q2(page, () => window.__MOUTHLIFE_QUEST__.drawBudget);
        await q2(page, () => window.__MOUTHLIFE_QUEST__.addBudgetObjectsForTest(0));
        await xrFrames(page, 3);
        const restored = await q2(page, () => window.__MOUTHLIFE_QUEST__.drawBudget);
        check(
          `${label}: adding 40 objects via TEST_HOOKS exceeds BUDGET_MAX and removing them restores budget`,
          tripped.calls > BUDGET_MAX.calls && restored.calls <= BUDGET_MAX.calls,
          `with 40 objects: ${tripped.calls} calls; restored: ${restored.calls} calls`,
        );
      }

      await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
      await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} cities VR: session ends`);
      allErrors.push(...errors);
      allOffDevice.push(...offDevice);
    } finally {
      await ctx.close();
    }
  }

  // Part 2: all 8 city flights and the grand ending, sampled every half second (2 flights per software-GL context)
  for (let gi = 0; gi < FLIGHT_BUDGET_TARGETS.length; gi += 2) {
    const batch = FLIGHT_BUDGET_TARGETS.slice(gi, gi + 2);
    const { ctx, page, errors, offDevice } = await openPage(browser, injectIwer ? url : `${url}?iwer=1`, { injectIwer, spyLayer: true });
    try {
      if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label} flights: page ready`))) return;
      if (!(await enterCabVr(page, `${label} flights`))) return;
      if (force40) {
        await q2(page, () => window.__MOUTHLIFE_QUEST__.addBudgetObjectsForTest(40));
      }

      for (const fl of batch) {
        await q2(page, (target) => window.__MOUTHLIFE_QUEST__.startFlightForTest(target), fl.target);
        if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'playing', null, `${label}: flight ${fl.target} playing`, 30000))) continue;

        const times = [];
        for (let t = 0; t < fl.durationSec; t += 0.5) times.push(Number(t.toFixed(2)));
        times.push(Number((fl.durationSec - 0.05).toFixed(2)));

        const flightScan = await page.evaluate(async ({ target, times }) => {
          const q = window.__MOUTHLIFE_QUEST__;
          const waitXr = async (n) => {
            const f0 = q.xrFrames;
            while (q.xrFrames < f0 + n) await new Promise((r) => setTimeout(r, 2));
          };
          await waitXr(2);
          const startIds = new Set(q.prewarmState.programIds);
          let newCompiled = 0;
          let maxCalls = 0;
          let maxTris = 0;
          let maxProgs = 0;
          let worst = null;
          for (const t of times) {
            q.jumpFlightTimeForTest(t);
            await waitXr(2);
            const b = q.drawBudget;
            const drawnNow = q.whatIsDrawn();
            // Live flight scene budget (docs/vr-plan.md:350 "In every scene: at most 56 shader programs").
            // RideWorld's 8-11 shaders sit temporarily beside the resident gameplay scene (54) and are freed on exit (verified by longRound returning to 54/56).
            const spCount = drawnNow.scenePrograms;
            for (const id of q.prewarmState.programIds) {
              if (!startIds.has(id)) {
                startIds.add(id);
                newCompiled++;
              }
            }
            if (b.calls > maxCalls) maxCalls = b.calls;
            if (b.triangles > maxTris) maxTris = b.triangles;
            if (spCount > maxProgs) maxProgs = spCount;
            const score = Math.max(b.calls / 120, b.triangles / 400000);
            if (!worst || score > worst.score || (score === worst.score && b.triangles > worst.triangles)) {
              worst = {
                kind: 'flight',
                id: `flight:${target}`,
                where: `t=${t.toFixed(2)}s`,
                t,
                calls: b.calls,
                triangles: b.triangles,
                programs: spCount,
                score,
                drawn: drawnNow,
              };
            }
          }
          q.jumpFlightTimeForTest(null);
          return { samples: times.length, maxCalls, maxTris, maxProgs, newCompiled, worst };
        }, { target: fl.target, times });

        summaryRows.push({ kind: 'flight', id: `flight:${fl.target}`, calls: flightScan.maxCalls, triangles: flightScan.maxTris, programs: flightScan.maxProgs, samples: flightScan.samples });
        check(
          `${label} flight ${fl.target}: ${flightScan.samples} half-second samples within ${BUDGET_MAX.calls} calls / ${BUDGET_MAX.triangles} triangles / ${BUDGET_MAX.programs} scene programs (0 compiled mid-flight)`,
          flightScan.maxCalls <= BUDGET_MAX.calls && flightScan.maxTris <= BUDGET_MAX.triangles && flightScan.maxProgs <= BUDGET_MAX.programs && flightScan.newCompiled === 0,
          `max ${flightScan.maxCalls} calls, ${flightScan.maxTris} triangles, ${flightScan.maxProgs} scene programs, ${flightScan.newCompiled} compiled mid-flight`,
        );
        if (flightScan.worst && (!worstOverall || flightScan.worst.score > worstOverall.score)) worstOverall = flightScan.worst;
      }

      await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
      await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} flights VR: session ends`);
      allErrors.push(...errors);
      allOffDevice.push(...offDevice);
    } finally {
      await ctx.close();
    }
  }

  console.log(`\nCity & flight stereo budget summary (${label}; limits ${BUDGET_MAX.calls} calls, ${BUDGET_MAX.triangles} triangles, ${BUDGET_MAX.programs} programs):`);
  for (const r of summaryRows) {
    console.log(`  ${r.id.padEnd(18)} (${String(r.samples).padStart(3)} views)  max calls ${String(r.calls).padStart(4)}  max triangles ${String(r.triangles).padStart(7)}  programs ${r.programs}`);
  }
  const printWorst = (title, w) => {
    if (!w) return;
    console.log(`\n${title}: ${w.id} at ${w.where} -> ${w.calls} stereo calls, ${w.triangles} stereo triangles, ${w.programs} programs`);
    for (const item of w.drawn.items.slice(0, 18)) {
      console.log(`    ${String(item.triangles * 2).padStart(7)} stereo tris (${String(item.triangles).padStart(7)} scene, ${String(item.instances).padStart(4)}x ${item.type.padEnd(13)})  ${item.name}`);
    }
  };
  printWorst('Worst city view (for headset test)', worstCity);
  if (worstOverall && worstOverall !== worstCity) printWorst('Worst overall view', worstOverall);
  checkClean(label, allErrors, allOffDevice);
}

// ---- The ending: the flight from the cockpit, and the report ----

/** Most one frame may draw with both eyes counted (docs/vr-plan.md). */
const ENDING_MOST = { calls: 120, triangles: 400_000 };

async function endingRound(page, label) {
  if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: page ready`))) return;
  if (!(await enterCabVr(page, label))) return;
  const finale = () => q2(page, () => window.__MOUTHLIFE_QUEST__.finale);
  const stageIs = (stage, what, ms = 40000) => waitFor(page, (x) => window.__MOUTHLIFE_QUEST__.finale.stage === x, stage, what, ms);
  const seatOff = async (f) => Math.hypot(f.seat.x - ENDING_HEAD.x, f.seat.z - ENDING_HEAD.z);
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.holdSim(false);
    window.__MOUTHLIFE_QUEST__.winRun();
  });
  if (!(await stageIs('playing', `${label}: a win from the cockpit opens the ending`))) return;
  await page.waitForTimeout(1200);
  const start = await finale();
  check(`${label}: the flight waits for the player`, start.waiting && start.speed === 0 && start.part === 'city', JSON.stringify(start));
  check(`${label}: it is set round the player's own seat`, Math.hypot(start.seat.x - CAB_HEAD.x, start.seat.z - CAB_HEAD.z) < 0.3, JSON.stringify(start.seat));
  await press(page, 'right', 'a-button');
  const most = { calls: 0, triangles: 0 };
  let fastest = 0;
  for (let i = 0; i < 24; i++) {
    await page.waitForTimeout(250);
    const b = await q2(page, () => window.__MOUTHLIFE_QUEST__.drawBudget);
    most.calls = Math.max(most.calls, b.calls);
    most.triangles = Math.max(most.triangles, b.triangles);
    fastest = Math.max(fastest, (await finale()).speed ?? 0);
  }
  check(`${label}: A takes off`, fastest > 3 && fastest <= 14.1, `fastest ${fastest.toFixed(1)} m/s`);
  check(`${label}: the flight draws within the budget`, most.calls <= ENDING_MOST.calls && most.triangles <= ENDING_MOST.triangles, `${most.calls} calls, ${most.triangles} triangles, both eyes`);

  // Out of VR in the middle, and back from another chair.
  await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
  await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting && window.__MOUTHLIFE_QUEST__.finale.paused, null, `${label}: leaving VR pauses the flight`);
  await setHead(page, ENDING_HEAD, 0);
  await page.locator('#quest-enter-vr').click();
  await waitFor(page, () => window.__MOUTHLIFE_QUEST__.presenting && !window.__MOUTHLIFE_QUEST__.finale.paused, null, `${label}: coming back carries on`);
  await xrFrames(page, 10);
  const back = await finale();
  check(`${label}: back in VR the flight goes on, round where the player sits now`, back.stage === 'playing' && back.speed > 0 && (await seatOff(back)) < 0.3, JSON.stringify(back));

  // Hold B: to the report.
  await page.waitForTimeout(400);
  await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('b-button', 1));
  const reported = await stageIs('sanctuary', `${label}: holding B skips to the report`);
  await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('b-button', 0));
  if (!reported) return;
  await page.waitForTimeout(1500);
  const report = await finale();
  check(`${label}: the report is open, round the player`, report.card === 'victory' && report.view === 'result' && report.buttons.join(',') === 'primary,secondary,more' && (await seatOff(report)) < 0.3, JSON.stringify(report));
  // Stick left/right cycles the 3 short views (Result -> Details -> Did you know).
  await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 1, 0));
  await xrFrames(page, 4);
  await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 0));
  await xrFrames(page, 4);
  const view1 = (await finale()).view;
  await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 1, 0));
  await xrFrames(page, 4);
  await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 0));
  await xrFrames(page, 4);
  const view2 = (await finale()).view;
  check(`${label}: stick left/right changes view (Result -> Details -> Did you know)`, view1 === 'details' && view2 === 'fact', `${view1} -> ${view2}`);
  // Walk stick to More, press A to open More list, then walk stick to All cities ('cities') and press A.
  const wantMore = report.buttons.indexOf('more');
  for (let i = 0; i < report.buttons.length && (await finale()).selected !== wantMore; i++) {
    await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 1));
    await xrFrames(page, 4);
    await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 0));
    await xrFrames(page, 4);
  }
  await press(page, 'right', 'a-button');
  await page.waitForTimeout(300);
  const moreState = await finale();
  check(`${label}: More opens the short list with Watch the flight again, All cities, Map Room, and Back`, moreState.card === 'victory' && moreState.moreOpen === true && moreState.buttons.includes('cities') && moreState.buttons.includes('finale') && moreState.buttons.includes('back'), JSON.stringify(moreState));
  const want = moreState.buttons.indexOf('cities');
  for (let i = 0; i < moreState.buttons.length && (await finale()).selected !== want; i++) {
    await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 1));
    await xrFrames(page, 4);
    await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 0));
    await xrFrames(page, 4);
  }
  await press(page, 'right', 'a-button');
  check(`${label}: A presses the button the stick chose`, (await finale()).card === 'cities', JSON.stringify(await finale()));
  await page.waitForTimeout(500);
  await press(page, 'right', 'b-button');
  await page.waitForTimeout(700);
  check(`${label}: B goes back to the report`, (await finale()).card === 'victory', JSON.stringify(await finale()));

  // Another run: the cockpit is the player's again, and drives.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.restartRun());
  await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'idle' && window.__MOUTHLIFE_QUEST__.finale.card === 'none', null, `${label}: a new run closes the ending`);
  await xrFrames(page, 20);
  const eyes = await q2(page, () => ({ view: window.__MOUTHLIFE_QUEST__.view, clock: window.__MOUTHLIFE_QUEST__.finale.paused }));
  check(`${label}: back in the cab and running`, eyes.view === 'cab' && !eyes.clock, JSON.stringify(eyes));
  await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
  await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} VR: session ends`);
}

/** Another chair: to the side of and behind the first. */
const ENDING_HEAD = { ...CAB_HEAD, x: CAB_HEAD.x + 0.7, z: CAB_HEAD.z + 0.5 };

async function tuneRound(browser, url, label) {
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, `${url}?tune=strokeCm:5,pinchCloseCm:0.1`, { still: true });
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 5, null, `${label}: override page draws`);
    const ts = await page.evaluate(() => window.__MOUTHLIFE_QUEST__.tuningState);
    check(`${label}: ?tune overrides and clamps values`, ts.error === null && ts.values.strokeCm === 5 && ts.values.pinchCloseCm === 0.5, JSON.stringify({ error: ts.error, strokeCm: ts.values.strokeCm, pinchCloseCm: ts.values.pinchCloseCm }));
    checkClean(`${label} valid`, errors, offDevice);
    await ctx.close();
  }
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, `${url}?tune=wrongTuneName:3`, { still: true });
    await waitFor(
      page,
      () => {
        const s = document.getElementById('quest-status')?.textContent ?? '';
        return (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 5 && s !== 'Looking for a headset…';
      },
      null,
      `${label}: error status shown after startup`,
    );
    const status = (await page.locator('#quest-status').textContent()) ?? '';
    check(`${label}: wrong ?tune name shows an error on the page after startup`, status.includes('Unknown ?tune name: wrongTuneName'), status);
    checkClean(`${label} wrong name`, errors, offDevice);
    await ctx.close();
  }
  // A8: ?timer=1 enables the dash-side timer strip, the score card footer line, and the outside-VR table + Copy button (memory only).
  {
    const injectIwer = label.includes('dist-test');
    const timerUrl = injectIwer ? `${url}?timer=1` : `${url}?iwer=1&timer=1`;
    const { ctx, page, errors, offDevice } = await openPage(browser, timerUrl, { injectIwer });
    try {
      const ready = await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 12, null, `${label} (?timer=1): ready`);
      if (ready && (await enterCabVr(page, `${label} (?timer=1)`))) {
        await xrFrames(page, 20);
        const inCabTimer = await q2(page, () => window.__MOUTHLIFE_QUEST__.frameTimerState);
        const inCabPrewarm = await q2(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.timings);
        await q2(page, () => {
          window.__MOUTHLIFE_QUEST__.holdSim(false);
          window.__MOUTHLIFE_QUEST__.winRun();
        });
        await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'playing', null, `${label} (?timer=1): flight`, 30000);
        await xrFrames(page, 2);
        await press(page, 'right', 'a-button');
        await xrFrames(page, 18);
        await page.waitForTimeout(1600);
        await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('b-button', 1));
        await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'sanctuary', null, `${label} (?timer=1): report`, 20000);
        await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('b-button', 0));
        await xrFrames(page, 8);
        const atReport = await q2(page, () => window.__MOUTHLIFE_QUEST__.frameTimerState);
        await page.evaluate(() => window.__MOUTHLIFE_IWER__.activeSession.end());
        await waitFor(page, () => !window.__MOUTHLIFE_QUEST__.presenting, null, `${label} (?timer=1): exited`);
        await page.waitForTimeout(200);
        const pageUi = await page.evaluate(() => {
          const panel = document.getElementById('quest-timer-table');
          const btn = document.getElementById('quest-timer-copy');
          const timerKeys = Object.keys(localStorage).filter((k) => /timer/i.test(k));
          return {
            shown: Boolean(panel && !panel.hidden),
            title: panel?.querySelector('strong')?.textContent ?? '',
            header: panel?.querySelector('thead')?.textContent ?? '',
            rows: panel ? panel.querySelectorAll('tbody tr').length : 0,
            rowText: panel ? Array.from(panel.querySelectorAll('tbody tr')).map((tr) => tr.textContent ?? '') : [],
            copyText: btn?.textContent ?? null,
            timerKeys,
          };
        });
        const sceneNames = atReport.scenes.map((s) => s.scene);
        const tsvHeader = (atReport.copyTsv || '').split('\n')[0] || '';
        check(
          `${label}: ?timer=1 records city and flight scenes, populates score-card footer, and renders outside-VR table with Copy button in memory only`,
          inCabTimer.enabled === true &&
            sceneNames.includes('world_1') &&
            sceneNames.includes('flight:world_1') &&
            typeof atReport.footer === 'string' &&
            atReport.footer.includes('cb/s') &&
            atReport.footer.includes('lost') &&
            !atReport.footer.includes('% ok') &&
            atReport.footer.includes('Hz') &&
            tsvHeader.includes('achieved_hz') &&
            tsvHeader.includes('lost_slots') &&
            tsvHeader.includes('over_budget') &&
            tsvHeader.includes('percentiles_scope') &&
            inCabTimer.warmActive === true &&
            typeof inCabPrewarm?.totalMs === 'number' &&
            inCabPrewarm.totalMs >= 0 &&
            typeof inCabPrewarm?.toFirstInputMs === 'number' &&
            inCabPrewarm.toFirstInputMs >= 0 &&
            inCabTimer.stripText.length > 0 &&
            inCabTimer.stripText.includes('cb/s') &&
            inCabTimer.stripText.includes('lost') &&
            pageUi.shown &&
            pageUi.title.includes('retained') &&
            pageUi.header.includes('cb/s') &&
            pageUi.header.includes('Lost/Over/Late') &&
            pageUi.rows >= 2 &&
            pageUi.copyText === 'Copy' &&
            pageUi.timerKeys.length === 0,
          `scenes=${JSON.stringify(sceneNames)}, footer=${JSON.stringify(atReport.footer)}, strip=${JSON.stringify(inCabTimer.stripText)}, prewarm=${JSON.stringify(inCabPrewarm)}, ui=${JSON.stringify(pageUi)}`,
        );
        // A10: reloading after a saved Toronto (world_1) win mounts the first unfinished campaign city (world_2).
        await page.reload();
        await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, `${label} (A10 reload): draws`);
        const reloadedCityId = await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId);
        check(
          `${label}: reloading after winning Toronto starts in New Orleans (world_2)`,
          reloadedCityId === 'world_2',
          `cityId=${reloadedCityId}`,
        );
      }
      checkClean(`${label} (?timer=1)`, errors, offDevice);
    } finally {
      await ctx.close();
    }
  }
}

/**
 * D5 (--only hands): 100% real IWER tracked-hand round (dev and dist-test):
 * 1) Steering inner wrist faces the eyes >= 0.3 s -> WristPanel opens with palmYield; other hand pokes
 *    the Dye button through D3's pokeStep and fires Dye Scan; turning wrist away > 60 deg closes it.
 * 2) Left hand grasps the virtual stick ('fist') and twists sideways past 30 deg -> turns the cab.
 * 3) Left hand holds & tilts the virtual stick while right hand pinches to scrub -> plays Toronto
 *    using tracked hands alone until District 1 seals.
 */
async function handsRound(browser, url, label, { injectIwer = false } = {}) {
  const target = injectIwer ? url : `${url}?iwer=1`;
  const { ctx, page, errors, offDevice } = await openPage(browser, target, { injectIwer });
  try {
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, `${label}: preview draws`);
    await page.locator('#quest-enter-vr').click();
    await waitFor(
      page,
      () => window.__MOUTHLIFE_QUEST__?.mode === 'immersive-vr' && window.__MOUTHLIFE_QUEST__?.view === 'cab' && window.__MOUTHLIFE_QUEST__?.xrFrames >= 6,
      null,
      `${label}: enters cab VR`,
    );
    await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.prewarmState.state === 'done', null, `${label}: prewarm done`);

    // Head straight at default calibration height (y=1.6, zero lean), switch IWER completely to tracked hands.
    await q2(page, () => {
      const d = window.__MOUTHLIFE_IWER__;
      d.position.set(0, 1.6, 0);
      d.quaternion.set(0, 0, 0, 1);
      d.primaryInputMode = 'hand';
      d.hands.left.poseId = 'open';
      d.hands.right.poseId = 'point';
      d.hands.left.setPinchValueImmediate(0);
      d.hands.right.setPinchValueImmediate(0);
      d.hands.left.position.set(-0.2, 1.35, -0.35);
      d.hands.left.quaternion.set(0, 0, 0, 1);
      d.hands.right.position.set(0.25, 1.35, -0.35);
      d.hands.right.quaternion.set(0, 0, 0, 1);
    });
    await xrFrames(page, 10);

    // 1) Wrist panel: raise left inner wrist above dash facing eyes (180 deg around X flips -mm_up toward eyes).
    await q2(page, () => {
      const d = window.__MOUTHLIFE_IWER__;
      d.hands.left.position.set(-0.18, 1.36, -0.36);
      d.hands.left.quaternion.set(1, 0, 0, 0);
    });
    const wristOpened = await waitFor(
      page,
      () => window.__MOUTHLIFE_QUEST__?.wristState.shown && window.__MOUTHLIFE_QUEST__?.wristState.visible,
      null,
      `${label}: wrist panel opens after 0.3 s facing eyes`,
      5000,
    );
    const wristOpenSnap = await q2(page, () => ({
      wrist: window.__MOUTHLIFE_QUEST__.wristState,
      hands: window.__MOUTHLIFE_QUEST__.handsState,
    }));
    await shoot(page, 'd5-wrist-panel');
    check(
      `${label}: inner wrist facing eyes >= 0.3 s opens WristPanel while palmYield suppresses steering-hand pinches`,
      wristOpened && wristOpenSnap.wrist.shown && wristOpenSnap.wrist.visible && wristOpenSnap.hands.left.palmYield,
      JSON.stringify({ shown: wristOpenSnap.wrist.shown, angleDeg: wristOpenSnap.wrist.angleDeg, palmYield: wristOpenSnap.hands.left.palmYield }),
    );

    // Poke the Dye button on the WristPanel with the right fingertip ('point' pose).
    const scanBefore = await q2(page, () => window.__MOUTHLIFE_QUEST__.input.taken.scan);
    await q2(page, () => {
      const d = window.__MOUTHLIFE_IWER__;
      const q = window.__MOUTHLIFE_QUEST__;
      const dye = q.wristState.buttons.dye;
      const tip = q.handState.rightIndexTipRef;
      const offX = d.hands.right.position.x - tip.x;
      const offY = d.hands.right.position.y - tip.y;
      const offZ = d.hands.right.position.z - tip.z;
      // Start 4 cm in front of the Dye button face (+refNormal).
      d.hands.right.position.set(
        dye.refCentre.x + dye.refNormal.x * 0.04 + offX,
        dye.refCentre.y + dye.refNormal.y * 0.04 + offY,
        dye.refCentre.z + dye.refNormal.z * 0.04 + offZ,
      );
    });
    await xrFrames(page, 18);
    await q2(page, () => {
      const d = window.__MOUTHLIFE_IWER__;
      const q = window.__MOUTHLIFE_QUEST__;
      const dye = q.wristState.buttons.dye;
      const tip = q.handState.rightIndexTipRef;
      const offX = d.hands.right.position.x - tip.x;
      const offY = d.hands.right.position.y - tip.y;
      const offZ = d.hands.right.position.z - tip.z;
      // Push 6 mm through the Dye button face (-refNormal).
      d.hands.right.position.set(
        dye.refCentre.x - dye.refNormal.x * 0.006 + offX,
        dye.refCentre.y - dye.refNormal.y * 0.006 + offY,
        dye.refCentre.z - dye.refNormal.z * 0.006 + offZ,
      );
    });
    await xrFrames(page, 18);
    await q2(page, () => {
      const d = window.__MOUTHLIFE_IWER__;
      d.hands.right.position.set(0.25, 1.35, -0.35);
    });
    await xrFrames(page, 8);
    const scanAfter = await q2(page, () => window.__MOUTHLIFE_QUEST__.input.taken.scan);
    check(
      `${label}: right fingertip poke on wrist Dye button fires Dye Scan`,
      scanAfter > scanBefore,
      `scan ${scanBefore} -> ${scanAfter}`,
    );

    // Turn left wrist away (> 60 deg) -> WristPanel hides cleanly.
    await q2(page, () => {
      const d = window.__MOUTHLIFE_IWER__;
      d.hands.left.quaternion.set(0, 0, 0, 1);
    });
    const wristClosed = await waitFor(
      page,
      () => !window.__MOUTHLIFE_QUEST__?.wristState.shown && !window.__MOUTHLIFE_QUEST__?.wristState.visible,
      null,
      `${label}: wrist panel closes when turned away`,
      3000,
    );
    check(`${label}: turning wrist away past 60 deg closes WristPanel`, wristClosed);

    // 2) Grab virtual stick with left hand ('fist') and twist clockwise past 30 deg -> turns the cab.
    await q2(page, () => {
      const d = window.__MOUTHLIFE_IWER__;
      const q = window.__MOUTHLIFE_QUEST__;
      const pivot = q.handState.stickPivotRef;
      const palm = q.handState.leftPalmRef;
      const offX = d.hands.left.position.x - palm.x;
      const offY = d.hands.left.position.y - palm.y;
      const offZ = d.hands.left.position.z - palm.z;
      d.hands.left.poseId = 'open';
      d.hands.left.quaternion.set(0, 0, 0, 1);
      d.hands.left.position.set(pivot.x + offX, pivot.y + offY, pivot.z + offZ);
      window.__d5StickOrigin = { x: pivot.x + offX, y: pivot.y + offY, z: pivot.z + offZ };
    });
    await xrFrames(page, 16);
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.hands.left.poseId = 'fist';
    });
    const grabbed = await waitFor(
      page,
      () => window.__MOUTHLIFE_QUEST__?.handState.stickHeld === true,
      null,
      `${label}: left hand grabs virtual stick`,
      3000,
    );
    const headingBefore = await q2(page, () => window.__MOUTHLIFE_QUEST__.cab.heading);
    // Roll left hand +42 deg clockwise around forward (-Z => qz = -sin(21 deg), qw = cos(21 deg)) -> turn right.
    await q2(page, () => {
      const half = (42 * Math.PI) / 360;
      window.__MOUTHLIFE_IWER__.hands.left.quaternion.set(0, 0, -Math.sin(half), Math.cos(half));
    });
    await xrFrames(page, 6);
    const twistSnap = await q2(page, () => ({
      twistAxis: window.__MOUTHLIFE_QUEST__.handState.twistAxis,
      headingAfter: window.__MOUTHLIFE_QUEST__.cab.heading,
    }));
    // Roll back counter-clockwise briefly so cab returns near east-facing (heading ~ 0) for fast east-west sweep rows.
    await q2(page, () => {
      const half = (42 * Math.PI) / 360;
      window.__MOUTHLIFE_IWER__.hands.left.quaternion.set(0, 0, Math.sin(half), Math.cos(half));
    });
    await xrFrames(page, 6);
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.hands.left.quaternion.set(0, 0, 0, 1);
    });
    await xrFrames(page, 6);
    const headingDelta = Math.abs(twistSnap.headingAfter - headingBefore);
    check(
      `${label}: grabbing virtual stick ('fist') and twisting sideways past 30 deg turns the cab`,
      grabbed && twistSnap.twistAxis === 1 && headingDelta > 0.1,
      `grabbed=${grabbed}, twistAxis=${twistSnap.twistAxis}, headingDelta=${headingDelta.toFixed(3)}`,
    );

    // 3) Play a fresh Toronto run using ONLY real IWER tracked hands (held stick drives, right pinch scrubs,
    //    and right fingertip pokes the dash Surge button when full) until District 1 seals!
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.holdSim(true);
      window.__MOUTHLIFE_QUEST__.restartRun();
      const d = window.__MOUTHLIFE_IWER__;
      const origin = window.__d5StickOrigin;
      d.hands.left.poseId = 'open';
      d.hands.left.position.set(origin.x, origin.y, origin.z);
      d.hands.left.quaternion.set(0, 0, 0, 1);
      d.hands.right.poseId = 'point';
      d.hands.right.position.set(0.24, 1.32, -0.34);
      d.hands.right.quaternion.set(0, 0, 0, 1);
      d.hands.right.setPinchValueImmediate(0);
    });
    await xrFrames(page, 14);
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.hands.left.poseId = 'fist';
    });
    await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.handState.stickHeld === true, null, `${label}: re-grab stick for fresh run`, 4000);
    const cart = await autopilotCartridge(page);
    await page.evaluate(
      ({ src, cartridge }) => {
        // Re-use ZoneSweeper from autopilot.mjs, translating its desired stick vector into real left-hand
        // position offsets (+-7.5 cm around stick origin) and right-hand pinch for scrubbing.
        const fn = new Function(`${src}; return { ZoneSweeper, stickToward };`);
        const { ZoneSweeper } = fn();
        const q = () => window.__MOUTHLIFE_QUEST__;
        const d = () => window.__MOUTHLIFE_IWER__;
        const sweeper = new ZoneSweeper(cartridge, 0, () => q().densityGrid(), { spacing: 1.6, margin: 0.55 });
        const origin = window.__d5StickOrigin;
        // Ensure left hand stays cleanly grabbed on the virtual stick at origin before releasing sim hold.
        d().hands.left.position.set(origin.x, origin.y, origin.z);
        d().hands.left.quaternion.set(0, 0, 0, 1);
        d().hands.left.poseId = 'fist';
        d().hands.right.poseId = 'point';
        d().hands.right.position.set(0.24, 1.32, -0.34);
        d().hands.right.quaternion.set(0, 0, 0, 1);
        d().hands.right.setPinchValueImmediate(0);
        window.__d5HandDriverStop = false;
        window.__d5HandSurgePokes = 0;
        let lastXr = -1;
        let surgePhase = 0; // 0 = pinching scrub, 1..14 = approach Surge cap, 15..28 = push through Surge cap, 29..34 = pull back
        let tipOff = { x: 0, y: 0, z: 0 };
        let started = false;
        const step = () => {
          if (window.__d5HandDriverStop) return;
          const xr = q().xrFrames;
          if (xr !== lastXr) {
            lastXr = xr;
            if (!started) {
              // Capture right index-tip offset in 'point' pose once, then switch to scrubbing pinch and start sim!
              const tip = q().handState.rightIndexTipRef;
              tipOff = {
                x: d().hands.right.position.x - tip.x,
                y: d().hands.right.position.y - tip.y,
                z: d().hands.right.position.z - tip.z,
              };
              d().hands.right.poseId = 'default';
              d().hands.right.setPinchValueImmediate(1);
              q().holdOn('district:sealed');
              q().holdSim(false);
              started = true;
            }
            const s = q().sim;
            if (s && s.running && !s.sealed?.[0]) {
              const fwd = q().cab?.forward ?? { x: 1, z: 0 };
              const raw = sweeper.stick(s.probe, fwd);
              const sx = raw.x / 0.6;
              const len = Math.hypot(sx, raw.y);
              const k = len > 1 ? 1 / len : 1;
              const cx = sx * k;
              const cy = raw.y * k;
              // Push left hand +-7.5 cm in cab XZ around the grab origin so One-Euro reaches full tilt cleanly.
              d().hands.left.position.set(origin.x + cx * 0.075, origin.y, origin.z + cy * 0.075);

              // When Surge fills to 100%, poke the physical dash Surge button (+0.14, 1.6-0.488, -0.31) with the right fingertip!
              if (surgePhase === 0 && s.surgeMeter >= 100) {
                surgePhase = 1;
                d().hands.right.setPinchValueImmediate(0);
                d().hands.right.poseId = 'point';
              }
              if (surgePhase > 0) {
                // Dash Surge cap centre in XR ref metres (calib = (0, 1.6, 0), normal ~(0, 0.927, 0.375)).
                const sxC = 0.14;
                const syC = 1.6 - 0.488;
                const szC = -0.31;
                if (surgePhase <= 14) {
                  d().hands.right.position.set(sxC + tipOff.x, syC + 0.045 + tipOff.y, szC + 0.018 + tipOff.z);
                } else if (surgePhase <= 28) {
                  d().hands.right.position.set(sxC + tipOff.x, syC - 0.008 + tipOff.y, szC - 0.004 + tipOff.z);
                } else if (surgePhase <= 34) {
                  d().hands.right.position.set(sxC + tipOff.x, syC + 0.045 + tipOff.y, szC + 0.018 + tipOff.z);
                } else {
                  surgePhase = 0;
                  window.__d5HandSurgePokes++;
                  d().hands.right.poseId = 'default';
                  d().hands.right.position.set(0.24, 1.32, -0.34);
                  d().hands.right.setPinchValueImmediate(1);
                }
                if (surgePhase > 0) surgePhase++;
              }
            }
          }
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      },
      { src: AUTOPILOT_SRC, cartridge: cart },
    );

    const sealed = await waitFor(
      page,
      () => Boolean(window.__MOUTHLIFE_QUEST__?.sim?.sealed?.[0]),
      null,
      `${label}: District 1 seals via tracked hands`,
      200000,
    );
    await q2(page, () => {
      window.__d5HandDriverStop = true;
      window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(0);
    });
    const endSnap = await q2(page, () => ({
      modality: window.__MOUTHLIFE_QUEST__.handsState.modality,
      sealed: Boolean(window.__MOUTHLIFE_QUEST__.sim?.sealed?.[0]),
      clean: window.__MOUTHLIFE_QUEST__.sim?.districtClean?.[0] ?? 0,
      simSec: window.__MOUTHLIFE_QUEST__.sim?.simSec ?? 0,
      stickHeld: window.__MOUTHLIFE_QUEST__.handState.stickHeld,
      surgesTaken: window.__MOUTHLIFE_QUEST__.input.taken.surge,
      surgePokes: window.__d5HandSurgePokes ?? 0,
    }));
    await shoot(page, 'd5-hands-sealed');
    check(
      `${label}: real IWER tracked hands play Toronto until District 1 seals (modality=hands, zero controllers)`,
      sealed && endSnap.sealed && endSnap.modality === 'hands',
      JSON.stringify(endSnap),
    );

    // 4) H1: Bare hands in a flight — start (launch pinch), Still views (ray+pinch on pill), Skip (ray+hold pinch).
    await q2(page, () => {
      const d = window.__MOUTHLIFE_IWER__;
      d.primaryInputMode = 'hand';
      d.hands.left.poseId = 'open';
      d.hands.right.poseId = 'point';
      d.hands.left.setPinchValueImmediate(0);
      d.hands.right.setPinchValueImmediate(0);
      d.hands.right.position.set(0.18, 1.45, -0.35);
      d.hands.right.quaternion.set(0, 0, 0, 1);
      window.__MOUTHLIFE_QUEST__.winRun();
    });
    const enteredFlight = await waitFor(
      page,
      () => window.__MOUTHLIFE_QUEST__?.finale.stage === 'playing' && window.__MOUTHLIFE_QUEST__?.finale.waiting === true,
      null,
      `${label}: H1 flight waits for launch`,
      15000,
    );
    const aimRightHandAt = async (pt) => {
      await q2(page, (target) => {
        const d = window.__MOUTHLIFE_IWER__;
        const hx = 0.0;
        const hy = 1.45;
        const hz = -0.3;
        d.hands.right.position.set(hx, hy, hz);
        const dx = target.x - hx;
        const dy = target.y - hy;
        const dz = target.z - hz;
        const yaw = Math.atan2(-dx, -dz);
        const horiz = Math.hypot(dx, dz);
        const pitch = Math.atan2(dy, Math.max(1e-6, horiz));
        const cy = Math.cos(yaw * 0.5);
        const sy = Math.sin(yaw * 0.5);
        const cx = Math.cos(pitch * 0.5);
        const sx = Math.sin(pitch * 0.5);
        d.hands.right.quaternion.set(cy * sx, sy * cx, -sy * sx, cy * cx);
      }, pt);
    };
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(1);
    });
    const tookOff = await waitFor(
      page,
      () => window.__MOUTHLIFE_QUEST__?.finale.waiting === false && window.__MOUTHLIFE_QUEST__?.finale.stage === 'playing',
      null,
      `${label}: H1 bare-hand launch pinch takes off`,
      5000,
    );
    await page.waitForTimeout(1800);
    const stillPlayingAfterLaunchHold = await q2(page, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'playing');
    const viewsPt = await q2(page, () => window.__MOUTHLIFE_QUEST__.flightPlaquePillForTest?.('views') ?? null);
    let viewToggled = false;
    if (viewsPt) {
      await aimRightHandAt(viewsPt);
      await q2(page, () => window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(0));
      await xrFrames(page, 6);
      const speedBefore = await q2(page, () => window.__MOUTHLIFE_QUEST__.finale.speed);
      await q2(page, () => window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(1));
      await xrFrames(page, 8);
      const speedAfter = await q2(page, () => window.__MOUTHLIFE_QUEST__.finale.speed);
      await q2(page, () => window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(0));
      await xrFrames(page, 4);
      viewToggled = speedBefore !== null && speedAfter !== null && (speedBefore > 0) !== (speedAfter > 0);
    }
    const skipPt = await q2(page, () => window.__MOUTHLIFE_QUEST__.flightPlaquePillForTest?.('skip') ?? null);
    let skipped = false;
    if (skipPt) {
      await aimRightHandAt(skipPt);
      await q2(page, () => window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(0));
      await xrFrames(page, 6);
      await q2(page, () => window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(1));
      skipped = await waitFor(
        page,
        () => window.__MOUTHLIFE_QUEST__?.finale.stage === 'sanctuary',
        null,
        `${label}: H1 bare-hand Skip completes flight`,
        5000,
      );
      await q2(page, () => window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(0));
    }
    check(
      `${label}: H1 bare hands start flight, toggle Still views on plaque, and Skip (launch pinch ignored)`,
      enteredFlight && tookOff && stillPlayingAfterLaunchHold && Boolean(viewsPt) && viewToggled && Boolean(skipPt) && skipped,
      JSON.stringify({ enteredFlight, tookOff, stillPlayingAfterLaunchHold, viewsPt: Boolean(viewsPt), viewToggled, skipPt: Boolean(skipPt), skipped }),
    );
    // H2: bare-hand table view shows TableHandBar ("Pause" and "Back to cab").
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(0);
    });
    // Exit sanctuary via Victory primary button ("Next city" -> world_2 cab) after the 1.0 s arm window.
    await page.waitForTimeout(1200);
    await xrFrames(page, 6);
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.primaryInputMode = 'controller';
      window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('a-button', 1);
    });
    await xrFrames(page, 4);
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.controllers.right.updateButtonValue('a-button', 0);
    });
    await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.finale.stage === 'idle' && window.__MOUTHLIFE_QUEST__?.cityId === 'world_2', null, `${label}: back in city after flight`, 8000);
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.holdSim(false);
      window.__MOUTHLIFE_QUEST__.holdVisuals(false);
    });
    await page.waitForTimeout(900);
    await xrFrames(page, 10);
    await press(page, 'left', 'y-button');
    const switchedToTable = await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.view === 'table' && window.__MOUTHLIFE_QUEST__?.mapSwitch?.phase === 'idle', null, `${label}: switches to table view`, 8000);
    if (!switchedToTable) {
      const diag = await q2(page, () => ({
        view: window.__MOUTHLIFE_QUEST__?.view,
        mapSwitch: window.__MOUTHLIFE_QUEST__?.mapSwitch,
        card: window.__MOUTHLIFE_QUEST__?.finale?.card,
        modality: window.__MOUTHLIFE_QUEST__?.handsState?.modality,
      }));
      console.log(`      ${label}: table switch diag ${JSON.stringify(diag)}`);
    }
    await q2(page, () => {
      const d = window.__MOUTHLIFE_IWER__;
      d.primaryInputMode = 'hand';
      d.hands.left.poseId = 'open';
      d.hands.right.poseId = 'point';
      d.hands.right.setPinchValueImmediate(0);
      d.hands.left.position.set(-0.2, 1.35, -0.35);
      d.hands.right.position.set(0.25, 1.35, -0.35);
    });
    await xrFrames(page, 8);
    const barShown = await waitFor(
      page,
      () => window.__MOUTHLIFE_QUEST__?.homeState?.tableHandBar?.visible === true,
      null,
      `${label}: H2 table hand bar visible in bare hands`,
      5000,
    );
    let tablePauseOk = false;
    let tableCabOk = false;
    const pausePt = await q2(page, () => window.__MOUTHLIFE_QUEST__.homeState.tableHandBar.pause);
    if (pausePt) {
      await aimRightHandAt(pausePt);
      await xrFrames(page, 4);
      await q2(page, () => window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(1));
      tablePauseOk = await waitFor(
        page,
        () => window.__MOUTHLIFE_QUEST__?.finale?.card === 'pause',
        null,
        `${label}: H2 table hand bar Pause opens Pause`,
        4000,
      );
      await q2(page, () => window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(0));
      await xrFrames(page, 6);
      await page.keyboard.press('Escape');
      await xrFrames(page, 6);
    }
    const cabPt = await q2(page, () => window.__MOUTHLIFE_QUEST__.homeState.tableHandBar.cab);
    if (cabPt) {
      await aimRightHandAt(cabPt);
      await xrFrames(page, 4);
      await q2(page, () => window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(1));
      tableCabOk = await waitFor(
        page,
        () => window.__MOUTHLIFE_QUEST__?.view === 'cab',
        null,
        `${label}: H2 table hand bar Back to cab switches to cab`,
        5000,
      );
      await q2(page, () => window.__MOUTHLIFE_IWER__.hands.right.setPinchValueImmediate(0));
    }
    check(
      `${label}: H2 bare-hand table bar shows Pause and Back to cab and activates both`,
      barShown && tablePauseOk && tableCabOk,
      JSON.stringify({ barShown, tablePauseOk, tableCabOk }),
    );
    checkClean(label, errors, offDevice);
  } finally {
    await ctx.close();
  }
}

async function vg1Round(browser, url, label, { injectIwer = false } = {}) {
  const { ctx, page, errors, offDevice } = await openPage(browser, injectIwer ? url : `${url}?iwer=1`, { injectIwer, spyLayer: true });
  try {
    if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: page ready`))) return;
    if (!(await enterCabVr(page, label))) return;
    await waitFor(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state === 'done' && window.__MOUTHLIFE_QUEST__.prewarmState.presenting, null, `${label}: prewarm done`, 20000);

    const cities = [
      { cid: 'world_1', north: [16, 16], ne: [22, 18], south: [16, 16] },
      { cid: 'world_2', north: [36, 16], ne: [16, 18] },
      { cid: 'world_3', north: [32, 22], ne: [22, 22] },
      { cid: 'world_4', north: [32, 22], ne: [18, 22] },
      { cid: 'world_5', north: [32, 16], ne: [16, 18] },
      { cid: 'pulp_rescue', north: [16, 16], ne: [12, 18] },
      { cid: 'world_6', north: [32, 23.5], ne: [8, 20] },
      { cid: 'world_8', north: [32, 22], ne: [8, 13] },
      { cid: 'world_7', north: [32, 24], ne: [6, 8.5] },
    ];
    const rows = [];
    for (const { cid, north, ne, south } of cities) {
      await freshCity(page, cid);
      const cc = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabCityState);
      const blocks = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkylineBlocks());
      await setHead(page, { ...CAB_HEAD, pitch: 0.08 });
      await seatAt(page, north[0], north[1], headingFor(0));
      await xrFrames(page, 4);
      const northBudget = await q2(page, () => window.__MOUTHLIFE_QUEST__.drawBudget);
      await shoot(page, `vg1-${cid}-north`);

      await seatAt(page, ne[0], ne[1], headingFor(35));
      await xrFrames(page, 4);
      await shoot(page, `vg1-${cid}-ne`);

      // Check XR frustum culling drops triangles when facing south away from the skyline (on Toronto).
      let southBudget = null;
      if (south) {
        await seatAt(page, south[0], south[1], headingFor(180));
        await xrFrames(page, 4);
        southBudget = await q2(page, () => window.__MOUTHLIFE_QUEST__.drawBudget);
      }
      rows.push({ cid, cc, blocks: blocks.length, northTris: northBudget.triangles, southTris: southBudget?.triangles ?? null, programs: northBudget.programs });
    }
    check(
      `${label}: all 8 cities and pulp_rescue attach 3D buildings with culling on and <= 55 programs`,
      rows.every((r) => r.cc?.attached && r.cc.settled && r.cc.culled && r.blocks > 0 && r.programs <= 55),
      JSON.stringify(rows),
    );
    const t0 = rows.find((r) => r.cid === 'world_1');
    check(
      `${label}: facing south in world_1 culls the 3D city triangles`,
      Boolean(t0 && t0.southTris !== null && t0.southTris < t0.northTris),
      `north=${t0?.northTris} south=${t0?.southTris}`,
    );

    // Fallback: future_city has no CAB_CITY entry, keeps drawn blocks.
    await freshCity(page, 'future_city');
    const bareCc = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabCityState);
    const bareBlocks = await q2(page, () => window.__MOUTHLIFE_QUEST__.cabSkylineBlocks());
    check(`${label}: future_city falls back cleanly without cabCity`, bareCc?.attached === false && bareCc?.settled === true, JSON.stringify({ bareCc, bareBlocks: bareBlocks.length }));

    checkClean(label, errors, offDevice);
  } finally {
    await ctx.close();
  }

  // Fallback: museum look keeps cabCity off (opened via ?look=museum in its own context).
  const musUrl = injectIwer ? `${url}?look=museum` : `${url}?iwer=1&look=museum`;
  const { ctx: musCtx, page: musPage, errors: musErrors, offDevice: musOff } = await openPage(browser, musUrl, { injectIwer, spyLayer: true });
  try {
    if (!(await waitFor(musPage, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: museum page ready`))) return;
    if (!(await enterCabVr(musPage, `${label} museum`))) return;
    await waitFor(musPage, () => window.__MOUTHLIFE_QUEST__.prewarmState.state === 'done' && window.__MOUTHLIFE_QUEST__.prewarmState.presenting, null, `${label}: museum prewarm done`, 20000);
    await freshCity(musPage, 'world_1');
    const musCc = await q2(musPage, () => window.__MOUTHLIFE_QUEST__.cabCityState);
    const musOn = await q2(musPage, () => window.__MOUTHLIFE_QUEST__.museumMode);
    check(`${label}: museum look keeps cabCity off`, musOn === true && musCc?.attached === false && musCc?.settled === true, JSON.stringify({ musOn, musCc }));
    checkClean(`${label} museum`, musErrors, musOff);
  } finally {
    await musCtx.close();
  }
}

async function vg5Round(browser, url, label, { injectIwer = false } = {}) {
  const { ctx, page, errors, offDevice } = await openPage(browser, injectIwer ? url : `${url}?iwer=1`, { injectIwer, spyLayer: true });
  try {
    if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: page ready`))) return;
    if (!(await enterCabVr(page, label))) return;
    await waitFor(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state === 'done' && window.__MOUTHLIFE_QUEST__.prewarmState.presenting, null, `${label}: prewarm done`, 20000);
    await freshCity(page, 'world_1');
    await q2(page, () => {
      window.__MOUTHLIFE_QUEST__.holdSim(false);
      window.__MOUTHLIFE_QUEST__.holdVisuals(false);
    });
    await xrFrames(page, 6);

    const sampleGrid = async () => {
      const png = await page.screenshot({ type: 'png' });
      return page.evaluate(async (b64) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const W = 160;
        const H = 96;
        const off = document.createElement('canvas');
        off.width = W;
        off.height = H;
        const g = off.getContext('2d', { willReadFrequently: true });
        g.imageSmoothingEnabled = true;
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, 0, 0, W, H);
        const d = g.getImageData(0, 0, W, H).data;
        const lums = new Array(64);
        for (let cy = 0; cy < 8; cy++) {
          for (let cx = 0; cx < 8; cx++) {
            let sum = 0;
            for (let y = cy * 12; y < (cy + 1) * 12; y++) {
              for (let x = cx * 20; x < (cx + 1) * 20; x++) {
                const idx = (y * W + x) * 4;
                sum += 0.2126 * d[idx] + 0.7152 * d[idx + 1] + 0.0722 * d[idx + 2];
              }
            }
            lums[cy * 8 + cx] = sum / 240;
          }
        }
        return lums;
      }, Buffer.from(png).toString('base64'));
    };

    const captureMoment = async (trigger, durationMs, checkCityProgs = true, allowOneGapSec = 0.35, step = 12) => {
      const durationSec = Math.max(1.1, durationMs / 1000);
      // Warm up 2D readback BEFORE invoking trigger() so tick 0 right after trigger() captures onset with no dropped frame.
      await page.evaluate(() => {
        const off = document.createElement('canvas');
        off.width = 160;
        off.height = 96;
        const g2d = off.getContext('2d', { willReadFrequently: true });
        const canvas = document.querySelector('canvas[data-engine]') || document.querySelector('canvas');
        if (canvas && g2d) {
          try {
            g2d.drawImage(canvas, 0, 0, 160, 96);
            g2d.getImageData(0, 0, 1, 1);
          } catch {
            /* ignore warmup readback errors */
          }
        }
      });
      // Start capture BEFORE invoking trigger() so the entire onset is included.
      const capPromise = page.evaluate(
        ({ checkProgs, durSec }) =>
          new Promise((resolve) => {
            const W = 160;
            const H = 96;
            const samples = [];
            const visualTimes = [];
            let maxCalls = 0;
            let maxTris = 0;
            let maxProgs = 0;
            let minMeanLum = Infinity;
            let startMs = null;
            const off = document.createElement('canvas');
            off.width = W;
            off.height = H;
            const g2d = off.getContext('2d', { willReadFrequently: true });
            if (g2d) {
              g2d.imageSmoothingEnabled = true;
              g2d.imageSmoothingQuality = 'high';
            }
            const canvas =
              document.querySelector('canvas[data-engine]') ||
              document.querySelector('canvas');
            const tick = (nowMs) => {
              if (startMs === null) startMs = nowMs;
              const elapsedSec = (nowMs - startMs) / 1000;
              const q = window.__MOUTHLIFE_QUEST__;
              if (q) {
                const b = q.drawBudget;
                maxCalls = Math.max(maxCalls, b.calls);
                maxTris = Math.max(maxTris, b.triangles);
                if (checkProgs && (q.finale?.stage ?? 'idle') === 'idle') {
                  maxProgs = Math.max(maxProgs, b.programs);
                }
              }
              if (canvas && g2d) {
                try {
                  g2d.drawImage(canvas, 0, 0, W, H);
                  const d = g2d.getImageData(0, 0, W, H).data;
                  const lums = new Array(64);
                  let frameSum = 0;
                  for (let cy = 0; cy < 8; cy++) {
                    for (let cx = 0; cx < 8; cx++) {
                      let sum = 0;
                      for (let y = cy * 12; y < (cy + 1) * 12; y++) {
                        for (let x = cx * 20; x < (cx + 1) * 20; x++) {
                          const idx = (y * W + x) * 4;
                          sum += 0.2126 * d[idx] + 0.7152 * d[idx + 1] + 0.0722 * d[idx + 2];
                        }
                      }
                      const cellLum = sum / 240;
                      lums[cy * 8 + cx] = cellLum;
                      frameSum += cellLum;
                    }
                  }
                  minMeanLum = Math.min(minMeanLum, frameSum / 64);
                  samples.push(lums);
                  visualTimes.push(elapsedSec);
                } catch {
                  /* skip unreadable canvas frame */
                }
              }
              // N8/#29: stop strictly by elapsed duration; scale safety cap for >=144 Hz so 4 s dyeScan never truncates at 360.
              const maxSamples = Math.max(360, Math.ceil((durSec + 0.5) * 144));
              if ((samples.length >= 12 && elapsedSec >= durSec) || samples.length >= maxSamples || elapsedSec >= durSec + 0.5) {
                resolve({ samples, visualTimes, maxCalls, maxTris, maxProgs, minMeanLum });
                return;
              }
              requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
          }),
        { checkProgs: checkCityProgs, durSec: durationSec },
      );
      await trigger();
      const { samples, visualTimes, maxCalls, maxTris, maxProgs, minMeanLum } = await capPromise;
      const { worstRev, adequateSampling } = maxReversalsInWindow(samples, visualTimes, 1, step, 0.165, 0.35, allowOneGapSec);
      const revPerSec = worstRev;
      const budgetOk = maxCalls <= 120 && maxTris <= 400000 && maxProgs <= 55;
      const nonBlank = Number.isFinite(minMeanLum) && minMeanLum > 2.0;
      return {
        ok: adequateSampling && nonBlank && revPerSec < 3 && budgetOk,
        detail: { samples: samples.length, adequateSampling, minMeanLum: +minMeanLum.toFixed(1), worstRev, revPerSec, maxCalls, maxTris, maxProgs },
      };
    };

    const measureMoment = async (name, trigger, durationMs, checkCityProgs = true) => {
      const r = await captureMoment(trigger, durationMs, checkCityProgs);
      check(`${label}: ${name} stays within budget and < 3 reversals/s`, r.ok, JSON.stringify(r.detail));
    };

    // 1. Dye Scan (full 4.0 s window covers the entire 3.8 s dye tint)
    await measureMoment('dyeScan', () => press(page, 'left', 'x-button'), 4000);
    // 2. Surge (full meter + B)
    const pourSurge = async () => {
      await q2(page, () => window.__MOUTHLIFE_QUEST__.setSurge(100));
      await press(page, 'right', 'b-button');
    };
    await measureMoment('surge', pourSurge, 1600);
    // The wave meets other ground and other light in every city. Held there to the standard's own step, a tenth of full white.
    const poured = [];
    for (const city of [...CITY_IDS.slice(1), CITY_IDS[0]]) {
      await freshCity(page, city);
      await q2(page, () => {
        window.__MOUTHLIFE_QUEST__.holdSim(false);
        window.__MOUTHLIFE_QUEST__.holdVisuals(false);
      });
      await xrFrames(page, 6);
      if (city !== CITY_IDS[0]) poured.push({ city, ...(await captureMoment(pourSurge, 1600, false, 0.35, 25.5)) });
    }
    check(
      `${label}: in every other city the Surge turns by a tenth of full white fewer than 3 times a second`,
      poured.length === CITY_IDS.length - 1 && poured.every((r) => r.ok),
      JSON.stringify(poured.map((r) => ({ city: r.city, ...r.detail }))),
    );
    // 3. Real Zone Seal (2.0 s seal lamp, enamel wave, skyline lights) + 4. City Won (1.6 s)
    const sealRes = await captureMoment(
      () => q2(page, () => window.__MOUTHLIFE_QUEST__.sealFixture(0, true, true)),
      2000,
      true,
    );
    // cityWon eagerly constructs RideWorld + uploads BatchedMesh internal textures (#16) during the
    // single idle -> curtain transition (~0.58 s in SwiftShader), so allow that one load-frame gap there
    // while keeping dyeScan, surge, and zoneSeal at the strict 0.35 s gap limit.
    const winRes = await captureMoment(
      () => q2(page, () => window.__MOUTHLIFE_QUEST__.winRun()),
      1600,
      true,
      0.75,
    );
    check(
      `${label}: zoneSeal and cityWon stays within budget and < 3 reversals/s`,
      sealRes.ok && winRes.ok,
      JSON.stringify({ zoneSeal: sealRes.detail, cityWon: winRes.detail }),
    );
    checkClean(label, errors, offDevice);
  } finally {
    await ctx.close();
  }
}

const { prologueRound, homeRound } = createHomeRounds({
  openPage, waitFor, xrFrames, q2, shoot, check, press, checkClean, until,
});

async function runDev(browser, url) {
  if (!ONLY) await unit('preview', async () => {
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
  });
  if (!ONLY) await unit('cities', async () => {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'cities: preview draws');
    await cityRounds(page, 'cities', CITY_IDS);
    await viewRounds(page, 'Toronto');
    checkClean('cities and views', errors, offDevice);
    await ctx.close();
  });
  if (!ONLY) await unit('keyboard', async () => {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'keyboard: preview draws');
    await keyboardRound(page, 'keyboard');
    checkClean('keyboard', errors, offDevice);
    await ctx.close();
  });
  if (!ONLY || ONLY === 'iwer') await unit('iwer', async () => {
    await tuneRound(browser, url, 'IWER tune');
    const { ctx, page, errors, offDevice } = await openPage(browser, `${url}?iwer=1`, { still: true });
    await emulatedRounds(page, 'IWER');
    checkClean('IWER', errors, offDevice);
    await ctx.close();
  });
  if (!ONLY || ONLY === 'prewarm') await unit('prewarm', async () => {
    // Its own fresh page, before any other round has warmed an effect on it.
    const { ctx, page, errors, offDevice } = await openPage(browser, `${url}?iwer=1`, { spyLayer: true, spyGl: true });
    await prewarmRound(page, 'prewarm');
    checkClean('prewarm', errors, offDevice);
    await ctx.close();
  });
  if (!ONLY || ONLY === 'ending') await unit('ending', async () => {
    const { ctx, page, errors, offDevice } = await openPage(browser, `${url}?iwer=1`);
    await endingRound(page, 'ending');
    checkClean('ending', errors, offDevice);
    await ctx.close();
  });
  if (!ONLY || ONLY === 'citybudget') await unit('citybudget', () => cityBudgetRound(browser, url, 'citybudget'));
  if (!ONLY || ONLY === 'vg1') await unit('vg1', () => vg1Round(browser, url, 'vg1'));
  if (!ONLY || ONLY === 'vg5') await unit('vg5', () => vg5Round(browser, url, 'vg5'));
  if (!ONLY || ONLY === 'prologue') await unit('prologue', () => prologueRound(browser, url, 'prologue'));
  if (!ONLY || ONLY === 'home') await unit('home', () => homeRound(browser, url, 'home'));
  if (!ONLY || ONLY === 'flight') await unit('flight', () => flightRound(browser, url, 'flight'));
  if (!ONLY || ONLY === 'hands') await unit('hands', () => handsRound(browser, url, 'hands'));
  if (!ONLY || ONLY === 'tableref') await unit('tableref', () => tableRefRound(browser, url));
  if (!ONLY || ONLY === 'still') await unit('still', () => stillSkyRound(browser, url));
  if (!ONLY || ONLY === 'q3c') await unit('q3c', () => q3cRound(browser, url));
  if (!ONLY || ONLY === 'g4') await unit('g4', () => g4Round(browser, url));
  if (!ONLY || ONLY === 'uikit') await unit('uikit', async () => {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'uikit: preview draws');
    await checkUiKitCanvas(page, 'uikit');
    checkClean('uikit', errors, offDevice);
    await ctx.close();
  });
  const ONLY_JOBS = { trough: onPlainSky(troughChecks), fill: fillLedger, life: onPlainSky(skyLifeChecks), haze: hazeRound, sky: onPlainSky(cabSkyChecks), painted: paintedSkyChecks, gum: gumChecks, budget: budgetChecks, shots: g1Shots, g2shots: g2Shots, paint: cabPaintChecks, body: cabBodyChecks, lamps: cabLampChecks, controls: cabControlChecks, g3: g3Checks, g3shots: g3Shots, g3mounds: g3MoundBaseline, g4shots: g4Shots };
  if (ONLY_JOBS[ONLY]) await unit(ONLY, async () => {
    const { ctx, page, errors, offDevice } = await openPage(browser, `${url}?iwer=1`, { spyLayer: true });
    await onlyRound(page, ONLY, ONLY_JOBS[ONLY]);
    checkClean(ONLY, errors, offDevice);
    await ctx.close();
  });
  // Q3a: normal motion, so the city starts in HYDRA-1's cab.
  if (!ONLY || ONLY === 'cab' || ONLY === 'street') await cabPages(() => openPage(browser, `${url}?iwer=1`, { spyLayer: true }), 'cab');
}

/** Release build: Home and the city it travels to differ at least this much (median over twelve regions of the picture). */
const DIST_TRAVEL_CHANGE = 25;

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
  {
    // H2/H3: release build ignores ?start=city, enters VR through Prologue, Skip (B) leads Home, A travels to Toronto.
    const { ctx, page, errors, offDevice } = await openPage(browser, `${url}?start=city`, { injectIwer: true, prologue: true });
    await page.waitForTimeout(1500);
    check('dist home: test hook absent', await page.evaluate(() => window.__MOUTHLIFE_QUEST__ === undefined));
    const canEnter = await page.locator('#quest-enter-vr').isEnabled();
    if (canEnter) {
      await page.locator('#quest-enter-vr').click();
      const tap = async (id) => {
        const button = (value) => page.evaluate(({ id, value }) => window.__MOUTHLIFE_IWER__?.controllers?.right?.updateButtonValue(id, value), { id, value });
        await button(1);
        await page.waitForTimeout(250);
        await button(0);
      };
      // The release build has no hook: its save says when the opening is over. The opening ignores B until its
      // story card can be read, so B is pressed again until then.
      const introSeen = () => page.evaluate(() => Object.entries(window.localStorage).some(([k, v]) => k.endsWith('mouthlife_save_v2') && v.includes('"hasSeenCosmicIntro":true')));
      await page.waitForTimeout(1000);
      const seenBefore = await introSeen();
      let skipped = false;
      for (let i = 0; i < 40 && !skipped; i++) {
        await tap('b-button');
        await page.waitForTimeout(500);
        skipped = await introSeen();
      }
      // Home may stay dark for up to 1.5 s until its sky is there, and takes no press before that.
      await page.waitForTimeout(2600);
      const homePng = await shoot(page, 'dist-home');
      const regions = [];
      for (let gy = 0; gy < 3; gy++) for (let gx = 0; gx < 4; gx++) regions.push({ x0: (gx * VIEWPORT.width) / 4, y0: (gy * VIEWPORT.height) / 3, x1: ((gx + 1) * VIEWPORT.width) / 4, y1: ((gy + 1) * VIEWPORT.height) / 3 });
      let travelled = 0;
      for (let i = 0; i < 3 && travelled < DIST_TRAVEL_CHANGE; i++) {
        await tap('a-button');
        await page.waitForTimeout(4000);
        travelled = median(await boxChange(page, homePng, await shoot(page, 'dist-home-city'), regions));
        console.log(`      (dist home: after A press ${i + 1}, the median region change from Home is ${travelled.toFixed(1)})`);
      }
      check('dist home: ?start=city ignored, Prologue Skip leads Home, and A travels into city', !seenBefore && skipped && travelled >= DIST_TRAVEL_CHANGE, `intro seen before ${seenBefore}, after Skip ${skipped}; A changes the picture's regions by ${travelled.toFixed(1)} (median)`);
      await page.evaluate(() => window.__MOUTHLIFE_IWER__?.activeSession?.end?.().catch(() => undefined));
      await page.waitForTimeout(400);
    } else {
      check('dist home: Enter VR enabled with injected IWER', false);
    }
    checkClean('dist home', errors, offDevice);
    await ctx.close();
  }
  {
    const { ctx, page, errors, offDevice } = await openPage(browser, `${url}?tune=wrongTuneName:3`, { still: true });
    await page.waitForTimeout(1500);
    const status = (await page.locator('#quest-status').textContent()) ?? '';
    check('dist: release build ignores ?tune', !status.includes('wrongTuneName') && !status.includes('?tune') && status !== 'Looking for a headset…', status);
    checkClean('dist tune ignored', errors, offDevice);
    await ctx.close();
  }
}

/**
 * J3: Long-run soak round (invoked ONLY via `--only long` / `gate.sh long`, never in a whole sweep).
 * Loops through all 9 levels (~20 s sweep each), all 8 city flights + `'ending'`,
 * Pause via left stick click, Home, and Prologue, returning to `world_1` cab after each lap.
 * Set `LONG_LAPS=1` for a dry run; otherwise runs at least 3,600 s wall clock.
 */
async function longRound(browser, url) {
  const label = 'dist-test long';
  const targetLaps = Number(process.env.LONG_LAPS || 0);
  const minDurationMs = targetLaps > 0 ? 0 : 3_600_000;
  const startMs = Date.now();
  const { ctx, page, errors, offDevice } = await openPage(browser, url, {
    injectIwer: true,
    spyGl: true,
    spyAudioNodes: true,
  });
  const snap = async () => q2(page, () => {
    const q = window.__MOUTHLIFE_QUEST__;
    const m = q.memory;
    const b = q.drawBudget;
    const p = q.prewarmState;
    const a = window.__MOUTHLIFE_AUDIO_NODES__ || { started: 0, ended: 0, live: 0, peak: 0 };
    // Three.js embeds incrementing shader source IDs (`"name 377,378,highp..."`); strip those IDs so names+flags compare stably across remounts (§16.5 J3).
    const names = Array.isArray(p.programNames)
      ? p.programNames.map((n) => String(n).replace(/ \d+,\d+,/, ' ')).sort()
      : [];
    const ids = Array.isArray(p.programIds) ? [...p.programIds].sort((x, y) => x - y) : [];
    return {
      geometries: m.geometries,
      textures: m.textures,
      programs: b.programs,
      programNames: names,
      programIds: ids,
      audioLive: a.live,
      audioStarted: a.started,
      audioPeak: a.peak,
    };
  });
  const sameNames = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const strictlyRising = (vals) => vals.length >= 2 && vals.every((v, i) => i === 0 || v > vals[i - 1]);
  const openPause = async (why) => {
    await q2(page, () => {
      window.__MOUTHLIFE_IWER__.controllers.left.updateAxes('thumbstick', 0, 0);
      window.__MOUTHLIFE_IWER__.controllers.left.updateButtonValue('thumbstick', 1);
    });
    const ok = await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.card === 'pause', null, `${label}: ${why} pause opens`, 10000);
    await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateButtonValue('thumbstick', 0));
    await page.waitForTimeout(350); // let Pause card guard.open(0.2) expire before pressing Resume (A)
    return ok;
  };
  const closePause = async (why) => {
    // Pause button 0 is Resume (A); fallback to left stick-click toggle only if needed.
    await press(page, 'right', 'a-button');
    const closed = await page.waitForFunction(() => window.__MOUTHLIFE_QUEST__.finale.card !== 'pause', null, { timeout: 3000, polling: 100 }).then(() => true).catch(() => false);
    if (closed) return true;
    await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateButtonValue('thumbstick', 1));
    const ok = await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.card !== 'pause', null, `${label}: ${why} pause closes`, 10000);
    await q2(page, () => window.__MOUTHLIFE_IWER__.controllers.left.updateButtonValue('thumbstick', 0));
    return ok;
  };
  /** Drains scheduled music lookahead voices while paused (~2.5 s) so audioLive measures only persistent nodes. */
  const snapAtRest = async (why) => {
    const opened = await openPause(why);
    await page.waitForTimeout(2500);
    const s = await snap();
    if (opened) await closePause(why);
    return s;
  };
  try {
    if (!(await waitFor(page, () => window.__MOUTHLIFE_QUEST__?.support.vr === true && window.__MOUTHLIFE_QUEST__.frames > 10, null, `${label}: page ready`))) return;
    if (!(await enterCabVr(page, label))) return;
    await waitFor(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state === 'done' && window.__MOUTHLIFE_QUEST__.prewarmState.presenting, null, `${label}: initial prewarm done`, 30000);
    await xrFrames(page, 12);

    const coldBaseline = await snapAtRest('cold');
    console.log(`[long] cold baseline: ${JSON.stringify({ geometries: coldBaseline.geometries, textures: coldBaseline.textures, programs: coldBaseline.programs, nameCount: coldBaseline.programNames.length, audioLive: coldBaseline.audioLive, audioStarted: coldBaseline.audioStarted })}`);

    const laps = [];
    let lap = 0;
    while (true) {
      lap++;
      for (const cityId of CITY_IDS) {
        await pickCity(page, cityId);
        await waitFor(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state === 'done', null, `${label} lap ${lap}: ${cityId} prewarm`, 30000);
        // ~20 s active drive + scrub sweep per city (capped at 20 s).
        await q2(page, () => {
          const d = window.__MOUTHLIFE_IWER__;
          d.primaryInputMode = 'controller';
          d.controllers.left.updateAxes('thumbstick', 0, -0.7);
          d.controllers.right.updateButtonValue('trigger', 1);
        });
        await page.waitForTimeout(10_000);
        await q2(page, () => {
          const d = window.__MOUTHLIFE_IWER__;
          d.controllers.left.updateAxes('thumbstick', 0.6, 0.4);
          d.controllers.right.updateButtonValue('trigger', 1);
        });
        await page.waitForTimeout(10_000);
        await q2(page, () => {
          const d = window.__MOUTHLIFE_IWER__;
          d.controllers.left.updateAxes('thumbstick', 0, 0);
          d.controllers.right.updateButtonValue('trigger', 0);
        });
      }

      // Every city flight and the grand ending.
      for (const fl of FLIGHT_BUDGET_TARGETS) {
        await q2(page, (t) => window.__MOUTHLIFE_QUEST__.startFlightForTest(t), fl.target);
        await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'playing', null, `${label} lap ${lap}: flight ${fl.target} playing`, 30000);
        await xrFrames(page, 4);
        await q2(page, (sec) => window.__MOUTHLIFE_QUEST__.jumpFlightTimeForTest(sec), fl.durationSec * 0.5);
        await xrFrames(page, 4);
        await q2(page, (sec) => window.__MOUTHLIFE_QUEST__.jumpFlightTimeForTest(sec), Math.max(0, fl.durationSec - 0.1));
        await xrFrames(page, 4);
        await q2(page, () => {
          window.__MOUTHLIFE_QUEST__.jumpFlightTimeForTest(null);
          window.__MOUTHLIFE_QUEST__.closePlacesForTest();
        });
        await waitFor(page, () => window.__MOUTHLIFE_QUEST__.finale.stage === 'idle', null, `${label} lap ${lap}: flight ${fl.target} exited`, 20000);
      }

      // Pause via left stick click hold, then resume.
      await openPause(`lap ${lap}`);
      await xrFrames(page, 4);
      await closePause(`lap ${lap}`);

      // Home and Prologue places.
      await q2(page, () => window.__MOUTHLIFE_QUEST__.openHomeForTest());
      await waitFor(page, () => window.__MOUTHLIFE_QUEST__.homeState?.active === true, null, `${label} lap ${lap}: Home opens`, 15000);
      await xrFrames(page, 6);
      await q2(page, () => window.__MOUTHLIFE_QUEST__.openPrologueForTest());
      await waitFor(page, () => window.__MOUTHLIFE_QUEST__.prologueState?.active === true, null, `${label} lap ${lap}: Prologue opens`, 15000);
      await xrFrames(page, 6);
      await q2(page, () => window.__MOUTHLIFE_QUEST__.closePlacesForTest());

      // Return to world_1 cab baseline and settle.
      await pickCity(page, 'world_1');
      await waitFor(page, () => window.__MOUTHLIFE_QUEST__.prewarmState.state === 'done', null, `${label} lap ${lap}: world_1 settle`, 30000);
      await xrFrames(page, 12);
      const cur = await snapAtRest(`lap ${lap} rest`);
      const elapsedSec = Math.round((Date.now() - startMs) / 1000);
      const rec = { lap, elapsedSec, ...cur };
      laps.push(rec);
      const ref = laps[0];
      if (lap === 1) {
        console.log(`[long] cold -> warm (lap 1): geo ${coldBaseline.geometries}->${cur.geometries}, tex ${coldBaseline.textures}->${cur.textures}, prog ${coldBaseline.programs}->${cur.programs}, audioLive ${coldBaseline.audioLive}->${cur.audioLive}`);
      }
      const namesOk = sameNames(ref.programNames, cur.programNames);
      console.log(`[long] lap ${lap} (${elapsedSec}s): ${JSON.stringify({ geometries: cur.geometries, textures: cur.textures, programs: cur.programs, nameCount: cur.programNames.length, sameNames: namesOk, sameIds: sameNames(ref.programIds, cur.programIds), audioLive: cur.audioLive, audioStarted: cur.audioStarted })}`);
      if (!namesOk) {
        const refSet = new Set(ref.programNames);
        const curSet = new Set(cur.programNames);
        const removed = ref.programNames.filter((n) => !curSet.has(n));
        const added = cur.programNames.filter((n) => !refSet.has(n));
        console.log(`[long] lap ${lap} program diff: removed=${JSON.stringify(removed)} added=${JSON.stringify(added)}`);
      }

      if (targetLaps > 0 && lap >= targetLaps) break;
      if (minDurationMs > 0 && Date.now() - startMs >= minDurationMs) break;
    }

    const warm = laps[0];
    const last = laps[laps.length - 1];
    const audioAllZero = last.audioStarted === 0 && coldBaseline.audioStarted === 0;
    if (audioAllZero) {
      console.log('[long] NOTE: headless browser created 0 audio sources throughout (audioStarted=0); note this as unproven in J4.');
    }
    const geoSeries = laps.map((l) => l.geometries);
    const texSeries = laps.map((l) => l.textures);
    const progSeries = laps.map((l) => l.programs);
    const audioSeries = laps.map((l) => l.audioLive);
    const namesStable = laps.every((l) => sameNames(warm.programNames, l.programNames));
    const idsStable = laps.every((l) => sameNames(warm.programIds, l.programIds));
    console.log(`[long] summary (vs warm lap 1): laps=${laps.length} elapsedSec=${last.elapsedSec} namesStable=${namesStable} idsStable=${idsStable} geo=${geoSeries.join(',')} tex=${texSeries.join(',')} prog=${progSeries.join(',')} audioLive=${audioSeries.join(',')}`);

    const audioCeiling = Math.max(warm.audioLive, coldBaseline.audioLive) + 24;
    const audioBounded = audioSeries.every((n) => n <= audioCeiling);
    const endMatches =
      last.geometries === warm.geometries &&
      last.textures === warm.textures &&
      last.programs === warm.programs &&
      namesStable &&
      audioBounded;
    // Across 2 points a 1-node audio jitter is not a leak; require >=3 samples for audio monotonicity.
    const anyMonotonic =
      strictlyRising(geoSeries) ||
      strictlyRising(texSeries) ||
      strictlyRising(progSeries) ||
      (audioSeries.length >= 3 && strictlyRising(audioSeries));
    const fullHourOk = targetLaps > 0 || last.elapsedSec >= 3600;

    check(
      `${label}: renderer stays within the shader program limit`,
      progSeries.every((n) => n <= BUDGET_MAX.programs),
      progSeries.join(','),
    );
    check(
      `${label}: ${laps.length} lap(s) in ${last.elapsedSec}s return to warm baseline (geometries, textures, program names+counts, bounded audio nodes)`,
      endMatches && !anyMonotonic && fullHourOk,
      JSON.stringify({ cold: { geo: coldBaseline.geometries, tex: coldBaseline.textures, prog: coldBaseline.programs, audioLive: coldBaseline.audioLive }, warm: { geo: warm.geometries, tex: warm.textures, prog: warm.programs, audioLive: warm.audioLive }, last: { geo: last.geometries, tex: last.textures, prog: last.programs, audioLive: last.audioLive }, namesStable, idsStable, audioBounded, audioCeiling, anyMonotonic, fullHourOk, audioAllZero }),
    );
    checkClean(label, errors, offDevice);
  } finally {
    await ctx.close();
  }
}

async function runDistTest(browser, url) {
  await unit('files', async () => checkBuildFiles(join(ROOT, BUILD.dir), { hookExpected: true }));
  await unit('preview', async () => {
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
  });
  await unit('cities', async () => {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'dist-test cities: preview draws');
    await cityRounds(page, 'dist-test cities', CITY_IDS);
    await viewRounds(page, 'dist-test Toronto');
    checkClean('dist-test cities and views', errors, offDevice);
    await ctx.close();
  });
  await unit('keyboard', async () => {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'dist-test keyboard: preview draws');
    await keyboardRound(page, 'dist-test keyboard');
    checkClean('dist-test keyboard', errors, offDevice);
    await ctx.close();
  });
  await unit('tune', () => tuneRound(browser, url, 'dist-test tune'));
  await unit('iwer', async () => {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { injectIwer: true, still: true });
    await emulatedRounds(page, 'dist-test IWER');
    checkClean('dist-test IWER', errors, offDevice);
    await ctx.close();
  });
  await unit('prewarm', async () => {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { injectIwer: true, spyLayer: true, spyGl: true });
    await prewarmRound(page, 'dist-test prewarm');
    checkClean('dist-test prewarm', errors, offDevice);
    await ctx.close();
  });
  await unit('uikit', async () => {
    const { ctx, page, errors, offDevice } = await openPage(browser, url, { still: true });
    await waitFor(page, () => (window.__MOUTHLIFE_QUEST__?.frames ?? 0) > 10, null, 'dist-test uikit: preview draws');
    await checkUiKitCanvas(page, 'dist-test uikit');
    checkClean('dist-test uikit', errors, offDevice);
    await ctx.close();
  });
  await unit('tableref', () => tableRefRound(browser, url, { injectIwer: true }));
  await unit('still', () => stillSkyRound(browser, url, { injectIwer: true }));
  await unit('q3c', () => q3cRound(browser, url, { injectIwer: true }));
  await unit('g4', () => g4Round(browser, url, { injectIwer: true }));
  await unit('citybudget', () => cityBudgetRound(browser, url, 'dist-test citybudget', { injectIwer: true }));
  await unit('vg1', () => vg1Round(browser, url, 'dist-test vg1', { injectIwer: true }));
  await unit('vg5', () => vg5Round(browser, url, 'dist-test vg5', { injectIwer: true }));
  await unit('prologue', () => prologueRound(browser, url, 'dist-test prologue', { injectIwer: true }));
  await unit('home', () => homeRound(browser, url, 'dist-test home', { injectIwer: true }));
  await unit('flight', () => flightRound(browser, url, 'dist-test flight', { injectIwer: true }));
  await unit('hands', () => handsRound(browser, url, 'dist-test hands', { injectIwer: true }));
  await askedUnit('long', () => longRound(browser, url));
  await cabPages(() => openPage(browser, url, { injectIwer: true, spyLayer: true }), 'dist-test cab');
}

/** Rounds that failed at first and passed alone. */
const alone = [];
const RUNS = { dev: runDev, dist: runDist, 'dist-test': runDistTest };

/** One sweep at a time on this Mac: two would starve each other into timeouts. */
function takeLock() {
  const file = join(tmpdir(), 'mouthlife-smoke.lock');
  if (existsSync(file)) {
    const pid = Number(readFileSync(file, 'utf8'));
    let alive = false;
    if (Number.isInteger(pid) && pid > 0) {
      try {
        process.kill(pid, 0);
        alive = true;
      } catch {
        /* left over from a run that was stopped */
      }
    }
    if (alive) throw new Error(`another smoke.mjs is running (process ${pid}): wait for it`);
  }
  writeFileSync(file, String(process.pid));
  process.on('exit', () => rmSync(file, { force: true }));
}

/** A whole run made every check it made before (`smokeChecks.json`). */
function checkNames() {
  const all = existsSync(CHECKS_FILE) ? JSON.parse(readFileSync(CHECKS_FILE, 'utf8')) : {};
  const want = all[RUN]?.checks ?? [];
  // Not the parent's own "round …: ran to its end" lines: a run in one browser has none. Some names quote what
  // was measured, so names are matched with their numbers taken out, and counted.
  const key = (n) => n.replace(/\d+(\.\d+)?/g, '#');
  const tally = (names) => names.reduce((m, n) => m.set(key(n), (m.get(key(n)) ?? 0) + 1), new Map());
  const over = (names, than) => {
    const left = tally(than);
    return names.filter((n) => {
      const k = left.get(key(n)) ?? 0;
      left.set(key(n), k - 1);
      return k <= 0;
    });
  };
  const ran = [...new Set(results.map((r) => r.name).filter((n) => !n.startsWith('round ')))];
  const missing = over(want, ran);
  const added = over(ran, want);
  const clean = results.every((r) => r.ok);
  const writes = process.argv.includes('--write-checks');
  check(`checks: every check named for ${RUN} in smokeChecks.json ran`, (want.length > 0 || (writes && clean)) && missing.length === 0, want.length ? `${want.length} named, ${missing.length} missing${missing.length ? `: ${missing.join(' | ')}` : ''}, ${added.length} new` : 'none named: --write-checks records them');
  if (!writes) return;
  if (!clean || missing.length) {
    console.log('(--write-checks: nothing written, this run did not pass)');
    return;
  }
  if (!added.length) {
    console.log('(--write-checks: no new names, smokeChecks.json is as it was)');
    return;
  }
  const sec = { ...all[RUN]?.sec };
  for (const u of unitsRun) sec[u.id] = Math.round(u.sec);
  all[RUN] = { checks: [...want, ...added].sort(), sec };
  writeFileSync(CHECKS_FILE, `${JSON.stringify(all, null, 1)}\n`);
  console.log(`(--write-checks: ${added.length} new names in smokeChecks.json)`);
}

/** `--jobs`: every round in its own process, the longest first, then the failed ones once more alone. */
async function shareOut(url) {
  const rounds = [];
  const wanted = ONLY;
  for (const only of wanted ? wanted.split(',') : [null]) {
    ONLY = only;
    listing = [];
    await RUNS[RUN](null, url);
    if (!listing.length) throw new Error(`--only ${only}: no such round`);
    for (const id of listing) if (!rounds.some((r) => r.id === id)) rounds.push({ id, only });
    listing = null;
  }
  ONLY = wanted;
  for (const name of PICK ?? []) if (!rounds.some((r) => picks(name, r.id))) throw new Error(`--only ${name}: no such round; there are ${rounds.map((r) => r.id).join(', ')}`);
  for (const id of ROUNDS ?? []) if (!rounds.some((r) => r.id === id)) throw new Error(`--rounds ${id}: no such round; there are ${rounds.map((r) => r.id).join(', ')}`);
  const todo = rounds.filter((r) => (!ROUNDS || ROUNDS.includes(r.id)) && (!PICK || PICK.some((name) => picks(name, r.id))));
  const sec = existsSync(CHECKS_FILE) ? (JSON.parse(readFileSync(CHECKS_FILE, 'utf8'))[RUN]?.sec ?? {}) : {};
  const queue = [...todo].sort((a, b) => (sec[b.id] ?? 1e9) - (sec[a.id] ?? 1e9));
  const dir = mkdtempSync(join(tmpdir(), 'mouthlife-smoke-'));
  // Chromium's software WebGL reads this from the folder it is started in. Alone, a round has every core.
  const shared = join(dir, 'shared');
  mkdirSync(shared);
  const threads = Math.max(2, Math.floor((availableParallelism() - 2) / JOBS));
  writeFileSync(join(shared, 'SwiftShader.ini'), `[Processor]\nThreadCount=${threads}\n`);
  const children = new Set();
  const stopAll = () => children.forEach((c) => c.kill());
  process.on('exit', stopAll);
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1));
  const run = ({ id, only }, how) =>
    new Promise((done) => {
      const out = join(dir, `${id.replace(/[^a-z0-9]+/gi, '-')}.json`);
      rmSync(out, { force: true });
      const args = [fileURLToPath(import.meta.url), ...(BUILD ? [`--${RUN}`] : []), '--unit', id, '--unit-url', url, '--unit-out', out, ...(only ? ['--only', only] : []), ...(SHOTS ? ['--shots', resolve(SHOTS)] : []), ...(how === 'gpu' ? ['--unit-gpu'] : [])];
      const t0 = performance.now();
      const child = spawn(process.execPath, args, { cwd: how === 'shared' ? shared : dir, stdio: ['ignore', 'pipe', 'pipe'] });
      children.add(child);
      // A round that hangs is a failed round, not a sweep that never ends.
      const limit = setTimeout(() => child.kill(), (id === 'long' ? 110 : 30) * 60 * 1000);
      let log = '';
      child.stdout.on('data', (d) => (log += d));
      child.stderr.on('data', (d) => (log += d));
      child.on('close', (code) => {
        clearTimeout(limit);
        children.delete(child);
        const got = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null;
        done({ id, only, log, got, ok: code === 0 && !!got && got.results.length > 0 && got.results.every((r) => r.ok), sec: (performance.now() - t0) / 1000 });
      });
    });
  const finished = new Map();
  const failedFirst = [];
  const t0 = performance.now();
  const lane = async (how, rounds) => {
    for (let next = rounds.shift(); next; next = rounds.shift()) {
      const r = await run(next, how);
      finished.set(r.id, r);
      if (!r.ok) failedFirst.push(r);
      console.log(`\n--- ${r.id}${how === 'gpu' ? ' (GPU)' : how === 'alone' ? ' (alone)' : ''}: ${r.ok ? 'ok' : `failed here, to be run alone ${FRAME_ROUNDS.has(r.id) ? 'on the GPU' : 'in software'}`}, ${r.sec.toFixed(0)} s (${finished.size} of ${todo.length})\n${r.ok ? r.log.trimEnd() : r.log.trimEnd().replace(/^/gm, '  | ')}`);
    }
  };
  const onGpu = (r) => GPU_ROUNDS.has(r.id) || FRAME_ROUNDS.has(r.id);
  const gpu = queue.filter(onGpu);
  const solo = queue.filter((r) => ALONE_ROUNDS.has(r.id));
  const software = queue.filter((r) => !onGpu(r) && !ALONE_ROUNDS.has(r.id));
  await Promise.all([lane('gpu', gpu), ...Array.from({ length: JOBS }, () => lane('shared', software))]);
  await lane('alone', solo);
  for (const f of failedFirst) {
    // The hour-long round has no short second try: it is read, fixed and run again by hand.
    if (f.id === 'long') continue;
    const where = FRAME_ROUNDS.has(f.id) ? 'on the GPU' : 'in software';
    const r = await run(f, FRAME_ROUNDS.has(f.id) ? 'gpu' : 'alone');
    finished.set(r.id, r);
    if (r.ok) alone.push(r.id);
    console.log(`\n--- ${r.id}, alone ${where}: ${r.ok ? 'ok' : 'FAILED'}, ${r.sec.toFixed(0)} s\n${r.log.trimEnd()}`);
  }
  for (const { id } of todo) {
    const { got } = finished.get(id);
    check(`round ${id}: ran to its end and checked something`, !!got?.unitsRun.some((u) => u.id === id) && got.results.length > 0);
    if (!got) continue;
    results.push(...got.results);
    unitsRun.push(...got.unitsRun);
    budgetRows.push(...got.budgetRows);
    prewarmReport.push(...got.prewarmReport);
    msaaReport.push(...got.msaaReport);
    starReport.push(...got.starReport);
    strutReport.push(...got.strutReport);
  }
  rmSync(dir, { recursive: true, force: true });
  const work = [...finished.values()].reduce((n, r) => n + r.sec, 0);
  console.log(`\nRounds: ${todo.length} in ${((performance.now() - t0) / 60000).toFixed(1)} min, the GPU and ${JOBS} software browsers of ${threads} threads (${(work / 60).toFixed(1)} min of rounds): ${[...finished.values()].sort((a, b) => b.sec - a.sec).map((r) => `${r.id} ${r.sec.toFixed(0)} s`).join(', ')}`);
}

async function main() {
  if (BUILD && !existsSync(join(ROOT, BUILD.dir, 'index.html'))) throw new Error(`${BUILD.dir}/ has no build: run npm run ${BUILD.npm} first`);
  if (process.argv.includes('--jobs') && !(Number.isInteger(JOBS) && JOBS >= 1 && JOBS <= 4)) throw new Error('--jobs takes a number from 1 to 4');
  if (JOBS && RUN === 'dist') throw new Error('--dist takes a minute and is never split: leave --jobs out');
  if (RUN === 'dist' && (ONLY || ROUNDS)) throw new Error('--dist is one round: leave --only and --rounds out');
  if (PICK && !JOBS) throw new Error('--dist-test --only needs --jobs');
  if (!JOBS && (ROUNDS || ONLY?.includes(','))) throw new Error('--rounds and a list after --only need --jobs');
  if (!UNIT) takeLock();
  const server = UNIT_URL ? { url: UNIT_URL, stop: () => {} } : await startServer();
  if (!UNIT_URL) process.on('exit', () => { void server.stop(); });
  if (!UNIT) console.log(`MouthLife for Quest smoke (${BUILD ? `${BUILD.dir}/` : 'dev server'}): ${server.url}`);
  if (JOBS) {
    try {
      await shareOut(server.url);
    } finally {
      await server.stop();
    }
    report();
    return;
  }
  const { chromium } = loadPlaywright();
  const browser = await chromium.launch({ headless: true, args: CHROMIUM_ARGS });
  try {
    await RUNS[RUN](browser, server.url);
  } finally {
    await browser.close();
    await server.stop();
  }
  if (UNIT) {
    writeFileSync(UNIT_OUT, JSON.stringify({ results, unitsRun, budgetRows, prewarmReport, msaaReport, starReport, strutReport }));
    process.exit(results.length > 0 && results.every((r) => r.ok) ? 0 : 1);
  }
  report();
}

/** Everything read, and the verdict: the same for one browser and for many. */
function report() {
  const partial = ONLY || PICK ? `--only ${ONLY ?? PICK.join(',')}` : ROUNDS ? `--rounds ${ROUNDS.join(',')}` : null;
  if (budgetRows.length) {
    // docs/quest-cockpit.md's Q5 budget (about 120 draw calls and 250k triangles) does not say per eye or
    // per stereo frame, so both are printed, labelled, and the note says which of them is over it.
    console.log('\nDraw budget, Toronto cab (stereo: both eyes in one frame; per eye: half of that; programs: renderer-wide):');
    for (const b of budgetRows) {
      const eyeCalls = Math.round(b.calls / 2);
      const eyeTris = Math.round(b.triangles / 2);
      const over = (c, t) => c > BUDGET_MAX.calls || t > BUDGET_MAX.triangles;
      const maxK = Math.round(BUDGET_MAX.triangles / 1000);
      const note = over(eyeCalls, eyeTris) ? `  (over the budget of ${BUDGET_MAX.calls} calls / ${maxK}k triangles even per eye)` : over(b.calls, b.triangles) ? `  (over the budget of ${BUDGET_MAX.calls} calls / ${maxK}k triangles as a stereo total, within it per eye)` : '';
      console.log(`  ${b.pose.padEnd(22)} stereo: calls ${String(b.calls).padStart(4)}  triangles ${String(b.triangles).padStart(7)}  |  per eye: calls ${String(eyeCalls).padStart(4)}  triangles ${String(eyeTris).padStart(7)}  |  programs ${b.programs}  |  mounds ${b.mounds}${note}${b.note ? `  |  ${b.note}` : ''}`);
    }
  }
  for (const r of prewarmReport) console.log(`\nPrewarm (${r.label}): ${r.afterMount} programs after the session's prewarm, ${r.afterTour} after the tour; ${r.steps.map((x) => `${x.name} ${x.links}/${x.uploads}/${x.fresh}`).join(', ')} (links/first uploads/new programs)`);
  for (const m of msaaReport) console.log(`MSAA (${m.label}): ${m.text}`);
  for (const r of starReport) console.log(`Star (${r.label}): ${r.text}`);
  if (strutReport.length) {
    console.log('Strut clearance (least gap in px from a seen strut sample to the sweep fan outline; sample 0 at the card, 40 at the pillar):');
    for (const r of strutReport) console.log(`  ${r.label} | ${r.fan} fan | ${r.pose} | ${r.phase} | ${r.eye}: ${Number.isFinite(r.near.d) ? `${r.near.d.toFixed(0)} px at strut ${r.near.strut} sample ${r.near.k} (${r.near.x.toFixed(0)}, ${r.near.y.toFixed(0)})` : 'none seen'}; seen ${r.seen.join('/')} of ${STRUT_SAMPLES}; fan points seen ${r.fieldSeen}; fan y ${r.fanY.toFixed(3)}`);
  }
  // G1.0: the hard budget, in every run with the hook. The runs that reach the cab's budget round (a full
  // run, --only budget, --only cab) must read all four pinned rows; --only street and the other blocks
  // read none. Every row read, in any run, is held to the budget.
  if (RUN !== 'dist') {
    const readBudget = ONLY !== 'street' && unitsRun.some((u) => u.id === 'budget' || u.id === 'cab' || /^cab:(.*\+)?budget(\+|$)/.test(u.id));
    const expected = !partial || readBudget ? BUDGET_POSES : [];
    if (expected.length) {
      const seen = expected.map((p) => budgetRows.find((b) => b.pose === p));
      check(`budget: all ${expected.length} pinned rows read (${expected.join(', ')})`, seen.every(Boolean), `${budgetRows.length} rows`);
    }
    for (const b of budgetRows) {
      check(`budget: ${b.pose}: at most ${BUDGET_MAX.calls} calls and ${BUDGET_MAX.triangles} triangles per stereo frame`, b.calls <= BUDGET_MAX.calls && b.triangles <= BUDGET_MAX.triangles, `${b.calls} calls, ${b.triangles} triangles, ${b.mounds} mounds`);
    }
    if (!expected.length && !budgetRows.length) console.log(`(budget: ${partial} reads no budget rows; none expected)`);
  }
  const long = unitsRun.find((u) => u.id === 'long');
  if (long && !process.env.LONG_LAPS) check('long: it ran for 3,600 s or more', long.sec >= 3600, `${Math.round(long.sec)} s`);
  if (!partial) checkNames();
  const failed = results.filter((r) => !r.ok);
  // A run of one block (--only) is not the check: it prints PARTIAL, never PASS, though it still exits 0
  // when every check it ran passed.
  const verdict = failed.length > 0 ? 'FAIL' : partial ? `PARTIAL (${partial}; a full run is the check)` : 'PASS';
  for (const r of failed) if (JOBS) console.log(`FAIL  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
  console.log(`\n${verdict}: ${results.length - failed.length}/${results.length} checks passed${alone.length ? `; passed only alone: ${alone.join(', ')}` : ''}`);
  process.exit(failed.length === 0 && results.length > 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(`FAIL: ${e.stack ?? e}`);
  process.exit(1);
});
