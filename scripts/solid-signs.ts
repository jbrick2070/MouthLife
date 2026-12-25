/**
 * The finale's solid signs, as numbers that both editions' tests read (tests/fixtures/solidSigns.json):
 *
 *   npx vite-node scripts/solid-signs.ts --write   after a deliberate change to a sign
 *   npx vite-node scripts/solid-signs.ts --check   fails if the file is out of date
 *
 * A city's sign is drawn twice: `@emblem` in its drawing file, for the stardust and the flat show, and the clean
 * outlines of src/engine/render/models/solidSigns.ts and its Swift twin SolidSigns.swift, for the raised badge, the
 * coins and the emblem fireworks. The file holds every solid outline, so the twins cannot drift apart, and a
 * fingerprint of each `@emblem`, so that a changed drawing cannot leave its solid sign behind unnoticed.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FINALE_HOST_IDS } from '../src/config/cityFinale';
import { cityArtForHost } from '../src/config/citySkylines';
import type { SkylinePiece } from '../src/config/citySkylineGeometry';
import { signLines, signShapes } from '../src/engine/render/models/solidSigns';

export const SOLID_SIGNS_PATH = join(process.cwd(), 'tests', 'fixtures', 'solidSigns.json');

/** Six places; adding 0 turns -0 into 0. */
const round6 = (v: number): number => Math.round(v * 1e6) / 1e6 + 0;

export interface SolidSignRow {
  host: string;
  /** Fingerprint of the drawing's own sign: its colours and triangles. */
  emblem: string;
  /** Colour and outline (x, y, x, y, …), back to front. */
  shapes: { color: number; outline: number[] }[];
  /** The gold lines on its face: two triangles a line. */
  lines: number[];
}

export function emblemFingerprint(emblem: readonly SkylinePiece[]): string {
  const rows = emblem.map((piece) => [piece.color, piece.tris.map(round6)]);
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex').slice(0, 16);
}

export function solidSignRows(): SolidSignRow[] {
  return FINALE_HOST_IDS.map((host, city) => ({
    host,
    emblem: emblemFingerprint(cityArtForHost(host)?.emblem ?? []),
    shapes: signShapes(city).map(([color, outline]) => ({ color, outline: outline.flatMap(([x, y]) => [round6(x), round6(y)]) })),
    lines: signLines(city).map(round6),
  }));
}

/** One line a shape, so that a change shows which one it is. */
export function renderSolidSigns(rows: readonly SolidSignRow[]): string {
  const city = (r: SolidSignRow): string =>
    `  {\n    "host": "${r.host}",\n    "emblem": "${r.emblem}",\n    "shapes": [\n${r.shapes.map((s) => `      ${JSON.stringify(s)}`).join(',\n')}\n    ],\n    "lines": ${JSON.stringify(r.lines)}\n  }`;
  return `[\n${rows.map(city).join(',\n')}\n]\n`;
}

// Runs only when asked to with --write or --check, so a test can import this file safely.
if (process.argv.includes('--write')) {
  writeFileSync(SOLID_SIGNS_PATH, renderSolidSigns(solidSignRows()));
  console.log(`wrote ${SOLID_SIGNS_PATH}`);
} else if (process.argv.includes('--check')) {
  if (readFileSync(SOLID_SIGNS_PATH, 'utf8') !== renderSolidSigns(solidSignRows())) {
    console.error('tests/fixtures/solidSigns.json is out of date. Run: npx vite-node scripts/solid-signs.ts --write');
    process.exit(1);
  }
  console.log('solid signs up to date');
}
