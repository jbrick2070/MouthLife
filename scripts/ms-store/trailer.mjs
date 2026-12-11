#!/usr/bin/env node
// Makes the Microsoft Store trailer and its thumbnail from the web build the Windows app wraps:
//
//   <out>/mouthlife-trailer.mp4                         about 49 s, 1920 x 1080, 30 fps, H.264 High at
//       50 Mbps with AAC-LC 48 kHz stereo music, the encoding Microsoft asks for (RULES.md). Too big
//       for git (about 300 MB): it stays in <out> and goes into the import folder with
//       `node scripts/ms-store-listing.mjs --assemble <dir> --trailer <out>/mouthlife-trailer.mp4`.
//   store/microsoft-store/trailer/thumbnail-1920x1080.png
//       the trailer's still: Starlight Sparkle landing at Station Aurora, with the MouthLife name.
//
//   npm run build:test
//   PLAYWRIGHT_DIR=/path/to/playwright node scripts/ms-store/trailer.mjs [--out <dir>] [--keep-frames] [--only starlight]
//
// No voice and no words but the game's own: the picture is the game playing in English (one trailer
// serves every listing language), the sound is the game's own grand-finale song, finale_ending.m4a
// (made for MouthLife under a commercial-use plan: docs/music/README.md). Every frame is drawn on a
// stepped game clock, 1/30 s at a time, so the video is smooth however slow the capture runs.
// Watch the result before using it. Setup notes: scripts/ms-store/browser.mjs. Needs ffmpeg.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { STORE_DIR, TRAILER, TRAILER_THUMB } from '../ms-store-listing.mjs';
import { bootQa, CHROMIUM_ARGS, compose, dataUrl, loadPlaywright, newPage, ROOT, SCENE_ONLY_CSS, serveDist } from './browser.mjs';

const FPS = 30;
const FADE = 0.6; // seconds of cross-fade between scenes
const MUSIC = join(ROOT, 'native-apple/MouthLifeApp/Music/finale_ending.m4a');
const FIVE_PRISTINE = ['pristine', 'pristine', 'pristine', 'pristine', 'pristine'];
const finale = (kind, world, finishes) => (page) =>
  page.evaluate(([k, w, f]) => window.__MOUTHLIFE_DEBUG__.playFinale(k, w, f ?? undefined), [kind, world, finishes ?? null]);

/** Keys held for each second of the city run: a loop around the tooth, scrubbing as it goes. */
const CITY_ROUTE = [['KeyD'], ['KeyD', 'KeyW'], ['KeyW'], ['KeyA', 'KeyW'], ['KeyA'], ['KeyA', 'KeyS'], ['KeyS'], ['KeyD', 'KeyS'], ['KeyD'], ['KeyD', 'KeyW'], ['KeyW']];

/**
 * The scenes, in order. `setup` stages the scene from Home on the QA save (`run(ms)` steps the game
 * clock); `seconds` of it are filmed; `at(page, second)` is called at each whole second of filming.
 */
export const SCENES = [
  { name: 'home', seconds: 3, setup: async () => {} },
  {
    name: 'brush',
    seconds: 6,
    setup: async (page, run) => {
      await page.click('#btn-start-brush-along');
      await run(1500);
    },
  },
  {
    name: 'floss',
    seconds: 5,
    setup: async (page, run) => {
      await page.click('#btn-start-brush-along');
      await run(3000);
      await page.click('#btn-pacer-skip-to-floss');
      await run(300);
      await page.click('#btn-pacer-skip-to-floss');
      await run(1500);
    },
  },
  {
    name: 'city',
    seconds: 11,
    setup: async (page, run) => {
      await page.evaluate(() => window.__MOUTHLIFE_DEBUG__.launchStage('world_1'));
      await run(4000);
    },
    // Floss at 5 s, the Fluoride Surge (full by then) at 8 s.
    at: async (page, s, held) => {
      for (const k of held.splice(0)) await page.keyboard.up(k);
      const keys = CITY_ROUTE[s] ?? [];
      for (const k of keys) await page.keyboard.down(k);
      held.push(...keys);
      if (s === 5) await page.keyboard.press('KeyL');
      if (s === 8) await page.keyboard.press('Semicolon');
    },
  },
  // A city's thank-you: the ship over Tokyo & Chicago, the host waving, fireworks.
  { name: 'city-finale', seconds: 10.5, setup: async (page, run) => (await finale('city', 2)(page), await run(2000)) },
  // The fifth piece lands at Station Aurora, and the climb to the top.
  {
    name: 'aurora',
    seconds: 7.5,
    setup: async (page, run) => (await finale('city+ending', 4, FIVE_PRISTINE)(page), await run(19500)),
  },
  // Starlight Sparkle, finished, in its stardust; the MouthLife name comes up over the last seconds.
  {
    name: 'starlight',
    seconds: 9.5,
    // The 3D scene alone: the MouthLife name takes the place of the game's own title here.
    setup: async (page, run) => {
      await page.addStyleTag({ content: SCENE_ONLY_CSS });
      await finale('city+ending', 4, FIVE_PRISTINE)(page);
      await run(33000);
    },
    endCard: 3.5,
  },
];

/** The thumbnail's moment: Starlight Sparkle coming down onto Station Aurora (the 3D scene alone). */
export const THUMB_MOMENT_MS = 20200;

async function film(browser, url, scene, dir) {
  mkdirSync(dir, { recursive: true });
  const { ctx, page } = await newPage(browser);
  const run = await bootQa(page, url);
  await scene.setup(page, run);
  const frames = Math.round(scene.seconds * FPS);
  const held = [];
  let clock = 0;
  for (let i = 0; i < frames; i++) {
    if (scene.at && i % FPS === 0) await scene.at(page, i / FPS, held);
    writeFileSync(join(dir, `${String(i).padStart(5, '0')}.jpg`), await page.screenshot({ type: 'jpeg', quality: 95 }));
    const next = Math.round(((i + 1) * 1000) / FPS);
    await run(next - clock);
    clock = next;
  }
  for (const k of held) await page.keyboard.up(k);
  await ctx.close();
  return frames;
}

async function thumbnail(browser, url) {
  const { ctx, page } = await newPage(browser);
  const run = await bootQa(page, url);
  await page.addStyleTag({ content: SCENE_ONLY_CSS });
  await finale('city+ending', 4, FIVE_PRISTINE)(page);
  await run(THUMB_MOMENT_MS);
  const still = await page.screenshot({ type: 'png' });
  await ctx.close();
  return compose(browser, { width: TRAILER.w, height: TRAILER.h, background: dataUrl(still), title: { size: 168, top: '84px' } });
}

/** ffmpeg arguments: the scenes cross-faded, the name over the end, the song under it all. */
export function encodeArgs({ frameDirs, frameCounts, wordmark, music, out }) {
  const lens = frameCounts.map((n) => n / FPS);
  const total = lens.reduce((a, b) => a + b, 0) - FADE * (lens.length - 1);
  const args = ['-v', 'error', '-y'];
  for (const d of frameDirs) args.push('-framerate', String(FPS), '-i', join(d, '%05d.jpg'));
  args.push('-loop', '1', '-framerate', String(FPS), '-i', wordmark, '-i', music);
  const filters = [];
  // The frames are JPEGs (full-range BT.601 with an ICC profile): make them TV-range BT.709 4:2:0 and
  // drop the profile, so players show the colours the game drew.
  const toVideo = 'sidedata=mode=delete:type=ICC_PROFILE,scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p';
  frameDirs.forEach((_, i) => filters.push(`[${i}:v]${toVideo},settb=1/${FPS},setpts=N/(${FPS}*TB)[s${i}]`));
  let prev = 's0';
  let offset = 0;
  for (let i = 1; i < frameDirs.length; i++) {
    offset += lens[i - 1] - FADE;
    filters.push(`[${prev}][s${i}]xfade=transition=fade:duration=${FADE}:offset=${offset.toFixed(4)}[x${i}]`);
    prev = `x${i}`;
  }
  const endCard = SCENES[SCENES.length - 1].endCard;
  const wmStart = total - endCard;
  const w = frameDirs.length;
  filters.push(`[${w}:v]sidedata=mode=delete:type=ICC_PROFILE,format=rgba,fade=t=in:st=${wmStart.toFixed(4)}:d=0.9:alpha=1[wm]`);
  filters.push(`[${prev}][wm]overlay=0:0:shortest=1,fade=t=in:st=0:d=0.5,fade=t=out:st=${(total - 1).toFixed(4)}:d=1,format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709[v]`);
  filters.push(`[${w + 1}:a]atrim=0:${total.toFixed(4)},asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.4,afade=t=out:st=${(total - 2.5).toFixed(4)}:d=2.5,aresample=48000[a]`);
  args.push('-filter_complex', filters.join(';'), '-map', '[v]', '-map', '[a]', '-t', total.toFixed(4));
  // Microsoft's MP4 recipe: H.264 High, progressive 4:2:0, 2 B-frames, a closed GOP of half the frame
  // rate, CABAC, 50 Mbps; AAC-LC 48 kHz stereo 384 kbps; the index at the front, no edit lists.
  args.push(
    '-c:v', 'libx264', '-profile:v', 'high', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-g', String(FPS / 2), '-keyint_min', String(FPS / 2), '-sc_threshold', '0', '-bf', '2', '-flags', '+cgop', '-coder', '1',
    '-b:v', '50M', '-maxrate', '50M', '-bufsize', '50M',
    '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-c:a', 'aac', '-profile:a', 'aac_low', '-ar', '48000', '-ac', '2', '-b:a', '384k',
    '-movflags', '+faststart', '-use_editlist', '0', out
  );
  return { args, total };
}

async function main(argv) {
  const arg = (f) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : null);
  const outDir = arg('--out') ?? join(tmpdir(), 'mouthlife-ms-trailer');
  const framesRoot = join(outDir, 'frames');
  // --only <scene,...> refilms just those scenes and reuses the rest from an earlier --keep-frames run.
  const only = arg('--only')?.split(',') ?? null;
  if (!only) rmSync(framesRoot, { recursive: true, force: true });
  mkdirSync(framesRoot, { recursive: true });
  const { chromium } = loadPlaywright();
  const server = await serveDist(Number(arg('--port') ?? 4182));
  const browser = await chromium.launch({ args: CHROMIUM_ARGS });
  const frameDirs = [];
  const frameCounts = [];
  const wordmark = join(outDir, 'wordmark.png');
  try {
    for (const [i, scene] of SCENES.entries()) {
      const dir = join(framesRoot, `${i}-${scene.name}`);
      if (only && !only.includes(scene.name) && existsSync(dir)) {
        frameDirs.push(dir);
        frameCounts.push(readdirSync(dir).length);
        continue;
      }
      rmSync(dir, { recursive: true, force: true });
      const n = await film(browser, server.url, scene, dir);
      frameDirs.push(dir);
      frameCounts.push(n);
      console.log(`${scene.name}: ${n} frames`);
    }
    // Under the turning tooth, clear of it.
    writeFileSync(wordmark, await compose(browser, { width: TRAILER.w, height: TRAILER.h, title: { size: 168, top: '836px' } }));
    const thumbPath = join(STORE_DIR, TRAILER_THUMB.file);
    mkdirSync(join(thumbPath, '..'), { recursive: true });
    writeFileSync(thumbPath, await thumbnail(browser, server.url));
    console.log(`wrote ${thumbPath}`);
  } finally {
    await browser.close();
    server.stop();
  }
  const out = join(outDir, 'mouthlife-trailer.mp4');
  const { args, total } = encodeArgs({ frameDirs, frameCounts, wordmark, music: MUSIC, out });
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
  console.log(`wrote ${out} (${total.toFixed(2)} s)`);
  if (!argv.includes('--keep-frames')) rmSync(framesRoot, { recursive: true, force: true });
  else console.log(`frames kept in ${framesRoot} (${readdirSync(framesRoot).length} scenes)`);
}

main(process.argv.slice(2)).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
