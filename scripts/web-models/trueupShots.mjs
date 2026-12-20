#!/usr/bin/env node
// Step 8 2D Web True-Up verification (§16.8):
// Serves dist/, opens Brush-Along at 390x844 (phone) and 1280x800 (desktop), verifies real Meshy
// toothbrush (13,500 indices = 4,500 tris) and floss_pick (12,600 indices = 4,200 tris) draws,
// captures upper brush and floss screenshots, asserts 0 console/page errors, and with `--time-gpu`
// measures trimmed browser animation-frame intervals on the Mac GPU.

import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const pwDir = process.env.PLAYWRIGHT_DIR;
if (!pwDir) {
  console.error('Set PLAYWRIGHT_DIR (e.g. export PLAYWRIGHT_DIR=/Users/jab/stageforge-agents)');
  process.exit(2);
}
const { chromium } = require(join(pwDir, 'node_modules/playwright'));

const ROOT = resolve(import.meta.dirname, '../..');
const OUT = process.env.SHOTS_OUT || join(ROOT, 'reports/trueup-shots');
const TIME_GPU = process.argv.includes('--time-gpu');
mkdirSync(OUT, { recursive: true });

const PORT = 4189;
const URL = `http://127.0.0.1:${PORT}/`;

async function startServer() {
  const child = spawn(
    join(ROOT, 'node_modules/.bin/vite'),
    ['preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  child.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(URL);
      if (r.ok) return () => child.kill();
    } catch {
      /* waiting */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error(`vite preview did not start on ${URL}\n${log}`);
}

async function openBrushAlong(page, errors) {
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const orig = proto.drawElements;
    window.propCounts = {};
    proto.drawElements = function (mode, count, ...args) {
      if (mode === this.TRIANGLES) {
        window.propCounts[count] = (window.propCounts[count] ?? 0) + 1;
      }
      return orig.call(this, mode, count, ...args);
    };
  });
  page.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID|WebGL:/.test(m.text())) errors.push(`console: ${m.text()}`);
  });
  page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
  await page.goto(URL, { waitUntil: 'networkidle' });
  const skipBtn = page.locator('#btn-skip-cosmic');
  if (await skipBtn.isVisible({ timeout: 2500 }).catch(() => false)) {
    await skipBtn.click();
  }
  const brushBtn = page.locator('#btn-start-brush-along');
  await brushBtn.waitFor({ state: 'visible', timeout: 10000 });
  await brushBtn.click();
  const startBtn = page.getByRole('button', { name: /start 2-min brush/i });
  if (await startBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
    await startBtn.click();
  }
}

async function runViewport(browser, name, vp) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  await openBrushAlong(page, errors);
  await page.waitForFunction(() => (window.propCounts?.[13500] ?? 0) >= 2, { timeout: 12000 });
  await page.screenshot({ path: join(OUT, `${name}-brush-upper.png`) });

  let meanFrameMs = null;
  if (TIME_GPU) {
    meanFrameMs = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const dts = [];
          let last = performance.now();
          let count = 0;
          const tick = (now) => {
            if (count > 0) dts.push(now - last);
            last = now;
            if (++count >= 61) {
              dts.sort((a, b) => a - b);
              const trim = dts.slice(5, -5);
              resolve(trim.reduce((a, b) => a + b, 0) / trim.length);
              return;
            }
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
    );
  }
  await ctx.close();

  // Separate context for floss so SwiftShader's qualityGovernor never downgrades before floss starts.
  const flossCtx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const flossPage = await flossCtx.newPage();
  await openBrushAlong(flossPage, errors);
  const skipToFloss = flossPage.locator('#btn-pacer-skip-to-floss');
  await skipToFloss.waitFor({ state: 'visible', timeout: 6000 });
  await skipToFloss.click();
  await flossPage.waitForTimeout(200);
  await skipToFloss.click();
  const startFloss = flossPage.locator('#btn-pacer-start-floss');
  if (await startFloss.isVisible({ timeout: 1500 }).catch(() => false)) {
    await startFloss.click();
  }
  await flossPage.locator('#btn-pacer-done-floss').waitFor({ state: 'visible', timeout: 6000 });
  await flossPage.waitForFunction(() => (window.propCounts?.[12600] ?? 0) >= 2, { timeout: 12000 });
  await flossPage.screenshot({ path: join(OUT, `${name}-floss.png`) });
  await flossCtx.close();

  console.log(`[trueup] ${name} (${vp.width}x${vp.height}): errors=${errors.length}${meanFrameMs !== null ? ` meanFrameMs=${meanFrameMs.toFixed(2)}` : ''} brush+floss verified`);
  if (errors.length > 0) {
    console.error(errors.join('\n'));
    return false;
  }
  return true;
}

const stop = await startServer();
const launchArgs = TIME_GPU
  ? ['--use-gl=angle', '--use-angle=metal', '--enable-webgl', '--ignore-gpu-blocklist']
  : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ headless: true, args: launchArgs });
let ok = true;
try {
  ok = (await runViewport(browser, 'phone', { width: 390, height: 844 })) && ok;
  ok = (await runViewport(browser, 'desktop', { width: 1280, height: 800 })) && ok;
} finally {
  await browser.close();
  stop();
}
console.log(`[trueup] shots saved in ${OUT}`);
process.exit(ok ? 0 : 1);
