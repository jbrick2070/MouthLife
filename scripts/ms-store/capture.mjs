#!/usr/bin/env node
// Takes the Microsoft Store desktop screenshots (1920 x 1080 PNG) from the web build the Windows app
// wraps, in each listing language: store/microsoft-store/screenshots/<language>/<name>.png.
//
//   npm run build:test
//   PLAYWRIGHT_DIR=/path/to/playwright node scripts/ms-store/capture.mjs [--lang en-us,ja-jp] [--only 04-city]
//
// Look at every picture afterwards (a contact sheet per language, sheet-<language>.jpg, is written to
// mouthlife-ms-shots/ in the system temp folder); retake any broken frame with --lang and --only.
// Setup notes: scripts/ms-store/browser.mjs. Needs ffmpeg for the contact sheets.

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APP_LANGUAGE, LANGUAGES, SHOTS, STORE_DIR } from '../ms-store-listing.mjs';
import { bootQa, CHROMIUM_ARGS, hold, loadPlaywright, newPage, serveDist } from './browser.mjs';

/** How each screenshot is staged, from Home with the QA save. `run(ms)` steps the game clock. */
export const SCENES = {
  '01-home': async () => {},
  '02-brush': async (page, run) => {
    await page.click('#btn-start-brush-along');
    await run(14000);
  },
  '03-floss': async (page, run) => {
    await page.click('#btn-start-brush-along');
    await run(3000);
    // The skip chip asks for a second tap.
    await page.click('#btn-pacer-skip-to-floss');
    await run(300);
    await page.click('#btn-pacer-skip-to-floss');
    await run(5000);
  },
  '04-city': async (page, run) => {
    await page.evaluate(() => window.__MOUTHLIFE_DEBUG__.launchStage('world_1'));
    await run(5000);
    await hold(page, run, ['KeyD'], 1500);
    await hold(page, run, ['KeyW'], 1000);
    await hold(page, run, ['KeyD'], 800);
    await run(300);
  },
  '05-finale': async (page, run) => {
    await page.evaluate(() => window.__MOUTHLIFE_DEBUG__.playFinale('city', 2));
    await run(12200);
  },
  '06-prize': async (page, run) => {
    await page.evaluate(() => window.__MOUTHLIFE_DEBUG__.playFinale('city', 2));
    await run(21000);
  },
  '07-campaign': async (page, run) => {
    await page.click('#tab-globe');
    await run(2500);
  },
  '08-tooth-chart': async (page, run) => {
    await page.click('#btn-toggle-hub-drawer');
    await run(800);
    await page.click('#btn-open-chart >> visible=true');
    await run(1500);
  },
  '09-how-to-play': async (page, run) => {
    await page.click('#btn-open-tutorial');
    await run(1200);
    // Card 5 of 12: "Your controls", with the keys for keyboard and mouse.
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press('ArrowRight');
      await run(700);
    }
  },
  '10-controls': async (page, run) => {
    await page.evaluate(() => window.__MOUTHLIFE_DEBUG__.launchStage('world_1'));
    await run(5000);
    await page.keyboard.press('Escape');
    await run(800);
    await page.click('#btn-pause-controls');
    await run(800);
    await page.click('#controls-tab-pad');
    await run(800);
    // Scroll the panel so the Keyboard / Controller tabs sit at its top, with the controller's
    // picture and button rows (each with Change) under them.
    await page.evaluate(() => document.querySelector('.controls-tabs')?.scrollIntoView({ block: 'start' }));
    await run(600);
  },
};

async function main(argv) {
  const arg = (f) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : null);
  const langs = arg('--lang') ? arg('--lang').split(',') : LANGUAGES;
  const only = arg('--only') ? arg('--only').split(',') : SHOTS;
  const { chromium } = loadPlaywright();
  const server = await serveDist(Number(arg('--port') ?? 4179));
  const browser = await chromium.launch({ args: CHROMIUM_ARGS });
  const sheetDir = join(tmpdir(), 'mouthlife-ms-shots');
  mkdirSync(sheetDir, { recursive: true });
  let count = 0;
  try {
    const gl = await (async () => {
      const { ctx, page } = await newPage(browser);
      await page.goto(server.url);
      const r = await page.evaluate(() => {
        const g = document.createElement('canvas').getContext('webgl2');
        const d = g && g.getExtension('WEBGL_debug_renderer_info');
        return g ? g.getParameter(d ? d.UNMASKED_RENDERER_WEBGL : g.RENDERER) : 'no WebGL 2';
      });
      await ctx.close();
      return r;
    })();
    console.log(`renderer: ${gl}`);
    if (/SwiftShader|no WebGL/i.test(gl)) throw new Error('no hardware WebGL 2: the pictures would not match the game');
    for (const lang of langs) {
      const dir = join(STORE_DIR, 'screenshots', lang);
      mkdirSync(dir, { recursive: true });
      for (const name of only) {
        const { ctx, page } = await newPage(browser, { lang: APP_LANGUAGE[lang], xboxPad: name === '10-controls' });
        const run = await bootQa(page, server.url);
        const shown = await page.evaluate(() => document.documentElement.lang);
        await SCENES[name](page, run);
        // Interface fades (CSS transitions) run on real time, not the game clock: let them finish.
        await page.waitForTimeout(800);
        const png = await page.screenshot({ type: 'png' });
        writeFileSync(join(dir, `${name}.png`), png);
        count++;
        console.log(`${lang} ${name}: ${png.length} bytes (page lang ${shown})`);
        await ctx.close();
      }
      const sheet = join(sheetDir, `sheet-${lang}.jpg`);
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-pattern_type', 'glob', '-i', join(dir, '*.png'),
        '-filter_complex', 'scale=480:-1,tile=5x2:color=0x333333', '-frames:v', '1', sheet]);
      console.log(`contact sheet: ${sheet}`);
    }
  } finally {
    await browser.close();
    server.stop();
  }
  console.log(`${count} screenshots written`);
}

main(process.argv.slice(2)).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
