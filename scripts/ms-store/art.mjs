#!/usr/bin/env node
// Makes the Microsoft Store logos and promotional art in store/microsoft-store/logos and promo:
//
//   logos/box-1080x1080.png, logos/tile-300x300.png, promo/optional-358x358.png
//       the app icon (native-apple/.../AppIcon.png, drawn by scripts/app-icon.swift), resized
//   promo/super-hero-1920x1080.png, promo/promo-2400x1200.png
//       the game's own finale, drawn by the web build with nothing but the 3D scene showing: Starlight
//       Sparkle, the finished prize tooth, in its stardust (no words, no interface, no flags)
//   logos/poster-720x1080.png, promo/optional-1000x800.png, promo/optional-414x180.png
//       the same scene with the MouthLife name in the top part
//
//   npm run build:test
//   PLAYWRIGHT_DIR=/path/to/playwright node scripts/ms-store/art.mjs
//
// Setup notes: scripts/ms-store/browser.mjs. Needs ffmpeg for the icon sizes.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { STORE_DIR } from '../ms-store-listing.mjs';
import { bootQa, CHROMIUM_ARGS, compose, dataUrl, loadPlaywright, newPage, ROOT, SCENE_ONLY_CSS, serveDist } from './browser.mjs';

const ICON = join(ROOT, 'native-apple/MouthLifeApp/Assets.xcassets/AppIcon.appiconset/AppIcon.png');
/** The ending's moment used for the art: the finished tooth turning in its stardust, before the credits. */
export const ART_MOMENT_MS = 42000;
const FINISHES = ['pristine', 'pristine', 'pristine', 'pristine', 'pristine'];

function resizeIcon(size, out) {
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', ICON, '-vf', `scale=${size}:${size}:flags=lanczos`, '-frames:v', '1', out]);
}

/** Draws the ending's finished tooth at `width` x `height` CSS pixels and `scale`, with only the 3D scene showing. */
async function renderScene(browser, url, width, height, scale) {
  const { ctx, page } = await newPage(browser, { width, height, scale });
  const run = await bootQa(page, url);
  await page.addStyleTag({ content: SCENE_ONLY_CSS });
  await page.evaluate((f) => window.__MOUTHLIFE_DEBUG__.playFinale('city+ending', 4, f), FINISHES);
  await run(ART_MOMENT_MS);
  const png = await page.screenshot({ type: 'png' });
  await ctx.close();
  return png;
}

async function main() {
  const logos = join(STORE_DIR, 'logos');
  const promo = join(STORE_DIR, 'promo');
  mkdirSync(logos, { recursive: true });
  mkdirSync(promo, { recursive: true });
  resizeIcon(1080, join(logos, 'box-1080x1080.png'));
  resizeIcon(300, join(logos, 'tile-300x300.png'));
  resizeIcon(358, join(promo, 'optional-358x358.png'));

  const { chromium } = loadPlaywright();
  const server = await serveDist(4180);
  const browser = await chromium.launch({ args: CHROMIUM_ARGS });
  try {
    const hero = await renderScene(browser, server.url, 1280, 720, 1.5);
    writeFileSync(join(promo, 'super-hero-1920x1080.png'), hero);
    const wide = await renderScene(browser, server.url, 1600, 800, 1.5);
    writeFileSync(join(promo, 'promo-2400x1200.png'), wide);
    const tall = await renderScene(browser, server.url, 480, 720, 1.5);
    writeFileSync(
      join(logos, 'poster-720x1080.png'),
      await compose(browser, { width: 720, height: 1080, background: dataUrl(tall), title: { size: 112, top: '64px' } })
    );
    const mid = await renderScene(browser, server.url, 1000, 800, 1);
    writeFileSync(
      join(promo, 'optional-1000x800.png'),
      await compose(browser, { width: 1000, height: 800, background: dataUrl(mid), title: { size: 96, top: '32px' } })
    );
    writeFileSync(
      join(promo, 'optional-414x180.png'),
      await compose(browser, { width: 414, height: 180, background: dataUrl(wide), title: { size: 42, top: '64px', left: '22px', align: 'left' },
        // The tooth in the right half, clear of the name (the picture is wider than the frame, left-aligned).
        imgStyle: 'inset:auto;left:0;top:-14px;width:600px;height:300px',
      })
    );
  } finally {
    await browser.close();
    server.stop();
  }
  for (const f of ['logos/box-1080x1080.png', 'logos/tile-300x300.png', 'logos/poster-720x1080.png', 'promo/super-hero-1920x1080.png', 'promo/promo-2400x1200.png', 'promo/optional-358x358.png', 'promo/optional-1000x800.png', 'promo/optional-414x180.png']) {
    const b = readFileSync(join(STORE_DIR, f));
    console.log(`${f}: ${b.readUInt32BE(16)}x${b.readUInt32BE(20)}, ${b.length} bytes`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
