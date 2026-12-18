import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { QUEST_PAGE_TEXT } from '../src/quest/pageText';

const ROOT = resolve(__dirname, '..');
const PUBLIC_QUEST = join(ROOT, 'public-quest');
const DIST_QUEST = join(ROOT, 'dist-quest');

function readPngDimensions(path: string): { width: number; height: number } {
  const buf = readFileSync(path);
  // Standard 8-byte PNG signature: 89 50 4E 47 0D 0A 1A 0A
  expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

describe('C5: Quest launch page structure, keyboard/SR order, and installable PWA assets', () => {
  const html = readFileSync(join(ROOT, 'quest.html'), 'utf8');

  it('orders title, Enter VR/Passthrough, status, Options, and hidden settings inside #quest-bar', () => {
    expect(html).toContain('<title>MouthLife VR</title>');
    expect(html).toContain('rel="manifest" href="./quest.webmanifest"');
    expect(html).toContain('href="./quest-icon-192.png"');
    expect(html).not.toContain('Q10');

    const titleIdx = html.indexOf('id="quest-title"');
    const enterVrIdx = html.indexOf('id="quest-enter-vr"');
    const enterArIdx = html.indexOf('id="quest-enter-ar"');
    const statusIdx = html.indexOf('id="quest-status"');
    const optionsIdx = html.indexOf('id="quest-options"');
    const settingsIdx = html.indexOf('id="quest-settings"');

    expect(titleIdx).toBeGreaterThan(0);
    expect(enterVrIdx).toBeGreaterThan(titleIdx);
    expect(enterArIdx).toBeGreaterThan(enterVrIdx);
    expect(statusIdx).toBeGreaterThan(enterArIdx);
    expect(optionsIdx).toBeGreaterThan(statusIdx);
    expect(settingsIdx).toBeGreaterThan(optionsIdx);

    expect(html).toMatch(/<button id="quest-options"[^>]*aria-expanded="false"[^>]*aria-controls="quest-settings"/);
    expect(html).toMatch(/<div id="quest-settings"[^>]*\bhidden\b/);
    expect(html).toContain('#quest-settings[hidden]');
  });

  it('registers #quest-title and #quest-options in QUEST_PAGE_TEXT for translation', () => {
    const selectors = new Set(QUEST_PAGE_TEXT.map((e) => e.selector));
    expect(selectors.has('#quest-title')).toBe(true);
    expect(selectors.has('#quest-options')).toBe(true);
  });

  it('ships valid quest.webmanifest and 192px/512px PNG icons flat in public-quest/', () => {
    const manifestPath = join(PUBLIC_QUEST, 'quest.webmanifest');
    const icon192Path = join(PUBLIC_QUEST, 'quest-icon-192.png');
    const icon512Path = join(PUBLIC_QUEST, 'quest-icon-512.png');

    expect(existsSync(manifestPath)).toBe(true);
    expect(existsSync(icon192Path)).toBe(true);
    expect(existsSync(icon512Path)).toBe(true);

    expect(readPngDimensions(icon192Path)).toEqual({ width: 192, height: 192 });
    expect(readPngDimensions(icon512Path)).toEqual({ width: 512, height: 512 });

    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      name: string;
      short_name: string;
      start_url: string;
      scope: string;
      display: string;
      background_color: string;
      theme_color: string;
      icons: Array<{ src: string; sizes: string; type: string }>;
    };
    expect(manifest.name).toBe('MouthLife VR');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    expect(manifest.display).toBe('fullscreen');
    expect(manifest.background_color).toBe('#050b16');
    expect(manifest.theme_color).toBe('#050b16');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
    for (const icon of manifest.icons) {
      const cleanSrc = icon.src.replace(/^\.\//, '');
      expect(existsSync(join(PUBLIC_QUEST, cleanSrc)), `manifest icon ${icon.src} exists`).toBe(true);
    }
    // questPage() in vite.config.ts enumerates every non-dotfile flat in public-quest/ into sw.js FILES.
    const flatPublicFiles = readdirSync(PUBLIC_QUEST).filter((f) => !f.startsWith('.'));
    expect(flatPublicFiles).toContain('quest.webmanifest');
    expect(flatPublicFiles).toContain('quest-icon-192.png');
    expect(flatPublicFiles).toContain('quest-icon-512.png');
  });

  it.skipIf(!existsSync(join(DIST_QUEST, 'sw.js')))(
    'includes quest.webmanifest and both PNG icons in dist-quest/sw.js precache FILES',
    () => {
      const sw = readFileSync(join(DIST_QUEST, 'sw.js'), 'utf8');
      const stored = JSON.parse(/const FILES = (\[[^\]]*\]);/.exec(sw)![1]) as string[];
      expect(stored).toContain('./quest.webmanifest');
      expect(stored).toContain('./quest-icon-192.png');
      expect(stored).toContain('./quest-icon-512.png');
    },
  );
});
