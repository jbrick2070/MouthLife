#!/usr/bin/env node
// Builds and checks the Microsoft Store listing CSV for Partner Center's "Import listings".
//
//   node scripts/ms-store-listing.mjs                  write store/microsoft-store/listing.csv
//   node scripts/ms-store-listing.mjs --check          check the CSV, its limits and the files it names
//   node scripts/ms-store-listing.mjs --check --import <dir>
//                                                      check an assembled import folder (<dir>/microsoft-store)
//   node scripts/ms-store-listing.mjs --assemble <dir> [--trailer <mp4>]
//                                                      copy the CSV and every file it names to
//                                                      <dir>/microsoft-store, then check that folder
//
// The CSV starts from Partner Center's own export (scripts/ms-store/template.csv): the same byte order
// mark, header, Field / ID / Type cells, row order and CRLF line endings; only value cells change.
// The text comes from store/microsoft-store/text/<language>.json. The rules this enforces, and where
// they come from, are in store/microsoft-store/RULES.md.

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const TEMPLATE_PATH = join(ROOT, 'scripts/ms-store/template.csv');
export const STORE_DIR = join(ROOT, 'store/microsoft-store');
export const CSV_PATH = join(STORE_DIR, 'listing.csv');
export const TEXT_DIR = join(STORE_DIR, 'text');
/** The import folder's name: Partner Center wants every asset path to start with it. */
export const FOLDER = 'microsoft-store';

export const LANGUAGES = ['zh-hans-cn', 'zh-hant-hk', 'zh-hant-tw', 'en-us', 'fr-fr', 'de-de', 'ja-jp', 'ko-kr', 'pt-br', 'es-es'];
/** The app's own language for each listing language (screenshots are taken in it). */
export const APP_LANGUAGE = {
  'zh-hans-cn': 'zh',
  'zh-hant-hk': 'zh-HK',
  'zh-hant-tw': 'zh-Hant',
  'en-us': 'en',
  'fr-fr': 'fr',
  'de-de': 'de',
  'ja-jp': 'ja',
  'ko-kr': 'ko',
  'pt-br': 'pt',
  'es-es': 'es',
};

/**
 * The desktop screenshots, in listing order. Each is taken in every listing language, in the app's
 * own language for it (screenshots/<language>/<name>.png), by scripts/ms-store/capture.mjs.
 */
export const SHOTS = [
  '01-home',
  '02-brush',
  '03-floss',
  '04-city',
  '05-finale',
  '06-prize',
  '07-campaign',
  '08-tooth-chart',
  '09-how-to-play',
  '10-controls',
];

/** Every image or video cell we fill, with the exact size Partner Center expects. */
export const ART = {
  StoreLogo720x1080: { file: 'logos/poster-720x1080.png', w: 720, h: 1080 },
  StoreLogo1080x1080: { file: 'logos/box-1080x1080.png', w: 1080, h: 1080 },
  StoreLogo300x300: { file: 'logos/tile-300x300.png', w: 300, h: 300 },
  PromoImage1920x1080: { file: 'promo/super-hero-1920x1080.png', w: 1920, h: 1080 },
  PromoImage2400x1200: { file: 'promo/promo-2400x1200.png', w: 2400, h: 1200 },
  OptionalPromo358x358: { file: 'promo/optional-358x358.png', w: 358, h: 358 },
  OptionalPromo1000x800: { file: 'promo/optional-1000x800.png', w: 1000, h: 800 },
  OptionalPromo414x180: { file: 'promo/optional-414x180.png', w: 414, h: 180 },
};
export const TRAILER = { file: 'trailer/mouthlife-trailer.mp4', w: 1920, h: 1080, maxSec: 60 };
export const TRAILER_THUMB = { file: 'trailer/thumbnail-1920x1080.png', w: 1920, h: 1080 };
/** Files too big for git: built by scripts, present only in an assembled import folder. */
export const GENERATED_ONLY = new Set([TRAILER.file]);

export const LIMITS = {
  Title: 256,
  Description: 10000,
  ReleaseNotes: 1500,
  ShortDescription: 270,
  ShortTitle: 50,
  SortTitle: 255,
  VoiceTitle: 255,
  DevStudio: 255,
  CopyrightTrademarkInformation: 200,
  AdditionalLicenseTerms: 10000,
  Feature: 200,
  Caption: 200,
  HardwareReq: 200,
  SearchTerm: 30,
  SearchTermWords: 21,
  TrailerTitle: 255,
  MaxDesktopScreenshots: 10,
  MaxFeatures: 20,
  MaxHardware: 11,
  MaxSearchTerms: 7,
  ImageBytes: 50 * 1024 * 1024,
  TrailerBytes: 2 * 1024 * 1024 * 1024,
};

// ---------------------------------------------------------------- CSV

const BOM = '﻿';
const EOL = '\r\n';

/** Parses RFC 4180 CSV (quoted fields may hold commas, doubled quotes and line breaks). */
export function parseCsv(text) {
  if (text.startsWith(BOM)) text = text.slice(1);
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        continue;
      }
      cell += c;
      i++;
      continue;
    }
    if (c === '"' && cell === '') {
      quoted = true;
      i++;
    } else if (c === ',') {
      row.push(cell);
      cell = '';
      i++;
    } else if (c === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 2;
    } else if (c === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else {
      cell += c;
      i++;
    }
  }
  if (quoted) throw new Error('CSV ends inside a quoted field');
  row.push(cell);
  rows.push(row);
  return rows;
}

export function quoteCell(value) {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Writes rows the way Partner Center's export does: BOM, CRLF between rows, none after the last. */
export function serializeCsv(rows) {
  return BOM + rows.map((r) => r.map(quoteCell).join(',')).join(EOL);
}

// ---------------------------------------------------------------- building

export function loadTemplate() {
  const text = readFileSync(TEMPLATE_PATH, 'utf8');
  return { text, rows: parseCsv(text) };
}

export function loadTexts() {
  const texts = {};
  for (const lang of LANGUAGES) {
    texts[lang] = JSON.parse(readFileSync(join(TEXT_DIR, `${lang}.json`), 'utf8'));
  }
  return texts;
}

export function shotPath(shot, lang) {
  return `${FOLDER}/screenshots/${lang}/${shot}.png`;
}

/** The value of every cell we fill, by Field name, for one language. */
export function languageValues(lang, t) {
  const v = {
    Description: t.description,
    ReleaseNotes: '',
    Title: t.title,
    ShortTitle: '',
    SortTitle: '',
    VoiceTitle: '',
    ShortDescription: t.shortDescription,
    DevStudio: t.developedBy,
    CopyrightTrademarkInformation: t.copyright,
    AdditionalLicenseTerms: '',
  };
  SHOTS.forEach((shot, i) => {
    v[`DesktopScreenshot${i + 1}`] = shotPath(shot, lang);
    v[`DesktopScreenshotCaption${i + 1}`] = t.captions[shot];
  });
  for (const [field, a] of Object.entries(ART)) v[field] = `${FOLDER}/${a.file}`;
  t.features.forEach((f, i) => (v[`Feature${i + 1}`] = f));
  t.minimumHardware.forEach((f, i) => (v[`MinimumHardwareReq${i + 1}`] = f));
  t.recommendedHardware.forEach((f, i) => (v[`RecommendedHardwareReq${i + 1}`] = f));
  t.searchTerms.forEach((f, i) => (v[`SearchTerm${i + 1}`] = f));
  v.TrailerToPlayAtTopOfListing = `${FOLDER}/${TRAILER.file}`;
  v.Trailer1 = `${FOLDER}/${TRAILER.file}`;
  v.TrailerTitle1 = t.trailerTitle;
  v.TrailerThumbnail1 = `${FOLDER}/${TRAILER_THUMB.file}`;
  return v;
}

export function buildRows(templateRows, texts) {
  const header = templateRows[0];
  const col = Object.fromEntries(header.map((h, i) => [h, i]));
  for (const lang of LANGUAGES) if (!(lang in col)) throw new Error(`template has no ${lang} column`);
  const values = Object.fromEntries(LANGUAGES.map((lang) => [lang, languageValues(lang, texts[lang])]));
  const known = new Set(templateRows.map((r) => r[0]));
  for (const lang of LANGUAGES) {
    for (const field of Object.keys(values[lang])) {
      if (!known.has(field)) throw new Error(`${lang}: no row named ${field} in the template`);
    }
  }
  return templateRows.map((r, i) => {
    if (i === 0 || r[0] === '') return [...r];
    const out = [...r];
    for (const lang of LANGUAGES) {
      if (r[0] in values[lang]) out[col[lang]] = values[lang][r[0]];
    }
    return out;
  });
}

export function buildCsv() {
  return serializeCsv(buildRows(loadTemplate().rows, loadTexts()));
}

// ---------------------------------------------------------------- file checks

export function pngInfo(file) {
  const b = readFileSync(file);
  const sig = '89504e470d0a1a0a';
  if (b.length < 33 || b.subarray(0, 8).toString('hex') !== sig || b.subarray(12, 16).toString('latin1') !== 'IHDR') {
    return null;
  }
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), bytes: b.length };
}

export function videoInfo(file) {
  try {
    const out = execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration,format_name:stream=codec_type,codec_name,profile,width,height,pix_fmt,sample_rate,channels,has_b_frames,field_order', '-of', 'json', file],
      { encoding: 'utf8' }
    );
    return JSON.parse(out);
  } catch (e) {
    return { error: String(e.message ?? e) };
  }
}

function checkVideo(file, errors) {
  const st = statSync(file);
  if (st.size >= LIMITS.TrailerBytes) errors.push(`${file}: ${st.size} bytes, must be under 2 GB`);
  const info = videoInfo(file);
  if (info.error) {
    errors.push(`${file}: ffprobe failed (${info.error.split('\n')[0]})`);
    return;
  }
  const v = info.streams.find((s) => s.codec_type === 'video');
  const a = info.streams.find((s) => s.codec_type === 'audio');
  const dur = Number(info.format.duration);
  if (!/mp4/.test(info.format.format_name)) errors.push(`${file}: not an MP4 container (${info.format.format_name})`);
  if (!v) errors.push(`${file}: no video stream`);
  else {
    if (v.codec_name !== 'h264') errors.push(`${file}: video codec ${v.codec_name}, must be H.264`);
    if (v.profile !== 'High') errors.push(`${file}: H.264 profile ${v.profile}, must be High`);
    if (v.width !== TRAILER.w || v.height !== TRAILER.h) errors.push(`${file}: ${v.width}x${v.height}, must be 1920x1080`);
    if (v.pix_fmt !== 'yuv420p') errors.push(`${file}: pixel format ${v.pix_fmt}, must be 4:2:0 (yuv420p)`);
    if (v.field_order && v.field_order !== 'progressive') errors.push(`${file}: not progressive (${v.field_order})`);
  }
  if (a) {
    if (a.codec_name !== 'aac' || (a.profile && a.profile !== 'LC')) errors.push(`${file}: audio ${a.codec_name}/${a.profile}, must be AAC-LC`);
    if (Number(a.sample_rate) !== 48000) errors.push(`${file}: audio at ${a.sample_rate} Hz, must be 48 kHz`);
    if (a.channels !== 2) errors.push(`${file}: ${a.channels} audio channels, must be stereo`);
  }
  if (!(dur > 0) || dur > TRAILER.maxSec + 0.05) errors.push(`${file}: ${dur} s long, must be 60 s or less`);
}

// ---------------------------------------------------------------- the check

const len = (s) => s.length; // UTF-16 units: never fewer than characters, so the stricter count
const URL_RE = /\bhttps?:\/\/|\bwww\.|@[a-z0-9-]+\.[a-z]/i;

/**
 * Checks a listing CSV against the template, Microsoft's limits and the files it names.
 * `folder` is the directory holding the CSV (asset paths start with its name, `microsoft-store`).
 * With `requireGenerated` false, files that are built rather than committed (the trailer) may be
 * missing; they are listed in `skipped`.
 */
export function checkListing({ csvText, templateText, folder, requireGenerated }) {
  const errors = [];
  const skipped = [];
  const counts = { languages: 0, rows: 0, textCells: 0, assetCells: 0, files: new Set() };

  if (!csvText.startsWith(BOM)) errors.push('listing.csv must start with a UTF-8 byte order mark, as the export does');
  if (/\r(?!\n)/.test(csvText.replace(/"(?:[^"]|"")*"/g, ''))) errors.push('stray CR outside a quoted field');
  if (csvText.endsWith('\n')) errors.push('listing.csv must not end with a line break (the export does not)');
  const outsideQuotes = csvText.replace(/"(?:[^"]|"")*"/g, '""');
  if (/(?<!\r)\n/.test(outsideQuotes)) errors.push('rows must be separated by CRLF, as in the export');

  const tRows = parseCsv(templateText);
  let rows;
  try {
    rows = parseCsv(csvText);
  } catch (e) {
    return { errors: [String(e.message)], skipped, counts };
  }
  // Re-serialising gives the same bytes, so with equal Field / ID / Type cells (checked below) every
  // row's first three cells are written exactly as the export wrote them.
  if (serializeCsv(rows) !== csvText) errors.push('listing.csv does not re-serialise to the same bytes (quoting or line endings differ)');
  counts.rows = rows.length;
  if (rows.length !== tRows.length) errors.push(`listing.csv has ${rows.length} rows, the export has ${tRows.length}`);
  const header = rows[0] ?? [];
  if (header.join(',') !== tRows[0].join(',')) errors.push(`header differs from the export: ${header.join(',')}`);
  const tLines = templateText.slice(1).split(EOL);
  if (tLines[0] !== header.map(quoteCell).join(',')) errors.push('header line is not byte-for-byte the export\'s');
  for (let i = 1; i < Math.min(rows.length, tRows.length); i++) {
    const a = rows[i];
    const b = tRows[i];
    if (a.length !== b.length) errors.push(`row ${i + 1} (${b[0]}): ${a.length} cells, the export has ${b.length}`);
    for (let c = 0; c < 3; c++) {
      if (a[c] !== b[c]) errors.push(`row ${i + 1}: column ${tRows[0][c]} is "${a[c]}", the export has "${b[c]}"`);
    }
    if (b[0] === '' && a.some((x) => x !== '')) errors.push(`row ${i + 1}: the export's empty rows must stay empty`);
  }
  const col = Object.fromEntries(tRows[0].map((h, i) => [h, i]));
  const byField = new Map(rows.slice(1).map((r) => [r[0], r]));
  const tByField = new Map(tRows.slice(1).map((r) => [r[0], r]));
  const cell = (field, lang) => byField.get(field)?.[col[lang]] ?? '';

  // The default column stays as exported (blank), so no language inherits anything by accident.
  for (const [field, r] of byField) {
    if (field === '') continue;
    const t = tByField.get(field);
    if (t && r[col.default] !== t[col.default]) errors.push(`${field}: the default column must stay as exported ("${t[col.default]}")`);
  }

  const assetCheck = (lang, field, value, spec) => {
    counts.assetCells++;
    if (!value.startsWith(`${FOLDER}/`) || value.includes('\\') || value.includes('..')) {
      errors.push(`${lang} ${field}: "${value}" must be a path starting "${FOLDER}/" with forward slashes`);
      return;
    }
    const rel = value.slice(FOLDER.length + 1);
    const file = join(folder, rel);
    if (!existsSync(file)) {
      if (!requireGenerated && GENERATED_ONLY.has(rel)) {
        if (!skipped.includes(rel)) skipped.push(rel);
        return;
      }
      errors.push(`${lang} ${field}: ${value} does not exist in ${folder}`);
      return;
    }
    counts.files.add(rel);
    if (spec.video) return checkVideo(file, errors);
    const info = pngInfo(file);
    if (!info) return errors.push(`${lang} ${field}: ${value} is not a PNG`);
    if (info.bytes > LIMITS.ImageBytes) errors.push(`${lang} ${field}: ${value} is over 50 MB`);
    if (spec.minW) {
      if (info.w < spec.minW || info.h < spec.minH) errors.push(`${lang} ${field}: ${value} is ${info.w}x${info.h}, at least ${spec.minW}x${spec.minH}`);
    }
    if (spec.w && (info.w !== spec.w || info.h !== spec.h)) errors.push(`${lang} ${field}: ${value} is ${info.w}x${info.h}, must be ${spec.w}x${spec.h}`);
  };
  const textCheck = (lang, field, value, max, { noUrl = false } = {}) => {
    counts.textCells += value ? 1 : 0;
    if (len(value) > max) errors.push(`${lang} ${field}: ${len(value)} characters, the limit is ${max}`);
    if (noUrl && URL_RE.test(value)) errors.push(`${lang} ${field}: no links or email addresses in listing text`);
    if (/^\s|\s$/.test(value) && value !== '') errors.push(`${lang} ${field}: starts or ends with white space`);
    if (/<[a-z/][^>]*>/i.test(value)) errors.push(`${lang} ${field}: plain text only (looks like HTML)`);
  };

  for (const lang of LANGUAGES) {
    if (!(lang in col)) {
      errors.push(`no ${lang} column`);
      continue;
    }
    counts.languages++;
    const title = cell('Title', lang);
    if (title !== 'MouthLife') errors.push(`${lang} Title must be the reserved name MouthLife (is "${title}")`);
    const desc = cell('Description', lang);
    if (!desc.trim()) errors.push(`${lang} Description is required`);
    textCheck(lang, 'Description', desc, LIMITS.Description, { noUrl: true });
    if (cell('ReleaseNotes', lang) !== '') errors.push(`${lang} ReleaseNotes must be blank for the first submission`);
    textCheck(lang, 'ShortDescription', cell('ShortDescription', lang), LIMITS.ShortDescription, { noUrl: true });
    if (!cell('ShortDescription', lang)) errors.push(`${lang} ShortDescription is empty`);
    for (const f of ['ShortTitle', 'SortTitle', 'VoiceTitle', 'AdditionalLicenseTerms']) {
      textCheck(lang, f, cell(f, lang), LIMITS[f]);
    }
    for (const f of ['DevStudio', 'CopyrightTrademarkInformation']) {
      if (!cell(f, lang)) errors.push(`${lang} ${f} is empty`);
      textCheck(lang, f, cell(f, lang), LIMITS[f], { noUrl: true });
    }

    // Screenshots: 1..10 filled in order, 11..30 and every other device family blank.
    let shots = 0;
    for (let n = 1; n <= 30; n++) {
      const v = cell(`DesktopScreenshot${n}`, lang);
      const cap = cell(`DesktopScreenshotCaption${n}`, lang);
      if (v) {
        if (n !== shots + 1) errors.push(`${lang} DesktopScreenshot${n}: screenshots must be filled from 1 with no gaps`);
        shots++;
        assetCheck(lang, `DesktopScreenshot${n}`, v, { minW: 1366, minH: 768, w: 1920, h: 1080 });
        if (!cap) errors.push(`${lang} DesktopScreenshotCaption${n} is empty`);
      } else if (cap) errors.push(`${lang} DesktopScreenshotCaption${n} has a caption but no screenshot`);
      textCheck(lang, `DesktopScreenshotCaption${n}`, cap, LIMITS.Caption, { noUrl: true });
    }
    if (shots < 1) errors.push(`${lang}: at least one screenshot is required`);
    if (shots > LIMITS.MaxDesktopScreenshots) errors.push(`${lang}: ${shots} desktop screenshots, at most 10`);
    for (const fam of ['Mobile', 'Xbox', 'Holographic', 'SurfaceHub']) {
      for (const [field] of byField) {
        if (field.startsWith(`${fam}Screenshot`) && cell(field, lang)) errors.push(`${lang} ${field}: MouthLife lists desktop screenshots only`);
      }
    }
    for (const f of ['XboxBrandedKeyArt584x800', 'XboxTitledHero1920x1080', 'XboxFeaturedPromo1080x1080', 'StoreLogoOverride150x150', 'StoreLogoOverride71x71']) {
      if (cell(f, lang)) errors.push(`${lang} ${f}: not used for a desktop-only app`);
    }
    for (const [field, spec] of Object.entries(ART)) {
      const v = cell(field, lang);
      if (v) assetCheck(lang, field, v, spec);
    }

    const list = (prefix, max, limit) => {
      const vals = [];
      for (let n = 1; n <= max; n++) {
        const v = cell(`${prefix}${n}`, lang);
        if (v && vals.length !== n - 1) errors.push(`${lang} ${prefix}${n}: fill from 1 with no gaps`);
        if (v) vals.push(v);
        textCheck(lang, `${prefix}${n}`, v, limit, { noUrl: true });
        if (/^[•\-*·]\s/.test(v)) errors.push(`${lang} ${prefix}${n}: no bullets (the Store adds them)`);
      }
      return vals;
    };
    const features = list('Feature', LIMITS.MaxFeatures, LIMITS.Feature);
    if (features.length < 1) errors.push(`${lang}: no product features`);
    list('MinimumHardwareReq', LIMITS.MaxHardware, LIMITS.HardwareReq);
    list('RecommendedHardwareReq', LIMITS.MaxHardware, LIMITS.HardwareReq);
    const terms = list('SearchTerm', LIMITS.MaxSearchTerms, LIMITS.SearchTerm);
    const words = terms.reduce((n, t) => n + t.trim().split(/\s+/).filter(Boolean).length, 0);
    if (words > LIMITS.SearchTermWords) errors.push(`${lang} search terms: ${words} words in all, at most 21`);
    if (new Set(terms.map((t) => t.toLowerCase())).size !== terms.length) errors.push(`${lang} search terms repeat`);
    for (const t of terms) {
      if (/\b(free|cheap|price|sale|discount)\b|无料|免費|免费|무료|gratuit|kostenlos|gratis|grátis/i.test(t)) errors.push(`${lang} search term "${t}": no pricing words`);
    }

    // Trailer 1 (one trailer for every language), its title and thumbnail; the rest blank.
    const top = cell('TrailerToPlayAtTopOfListing', lang);
    const tr = cell('Trailer1', lang);
    if (!tr) errors.push(`${lang} Trailer1 is empty`);
    else assetCheck(lang, 'Trailer1', tr, { video: true });
    if (top !== tr) errors.push(`${lang} TrailerToPlayAtTopOfListing must name Trailer1`);
    if (!cell('PromoImage1920x1080', lang)) errors.push(`${lang}: trailers need the 16:9 super hero art to play at the top`);
    const tt = cell('TrailerTitle1', lang);
    if (!tt) errors.push(`${lang} TrailerTitle1 is empty`);
    textCheck(lang, 'TrailerTitle1', tt, LIMITS.TrailerTitle, { noUrl: true });
    const th = cell('TrailerThumbnail1', lang);
    if (!th) errors.push(`${lang} TrailerThumbnail1 is empty`);
    else assetCheck(lang, 'TrailerThumbnail1', th, TRAILER_THUMB);
    for (let n = 2; n <= 15; n++) {
      for (const f of ['Trailer', 'TrailerTitle', 'TrailerThumbnail', 'TrailerClosedCaption', 'TrailerAudioDescription']) {
        if (cell(`${f}${n}`, lang)) errors.push(`${lang} ${f}${n}: only one trailer is supplied`);
      }
    }
    for (const f of ['TrailerClosedCaption1', 'TrailerAudioDescription1']) {
      if (cell(f, lang)) errors.push(`${lang} ${f}: not supplied (the trailer has no speech)`);
    }
    if (cell('OverrideLogosForWin10', lang) !== 'False') errors.push(`${lang} OverrideLogosForWin10 must stay False (the package tiles are used)`);
  }
  return { errors, skipped, counts: { ...counts, files: counts.files.size } };
}

// ---------------------------------------------------------------- command line

function referencedFiles(csvText) {
  const rows = parseCsv(csvText);
  const files = new Set();
  for (const r of rows.slice(1)) {
    for (const v of r.slice(3)) if (v.startsWith(`${FOLDER}/`)) files.add(v.slice(FOLDER.length + 1));
  }
  return [...files].sort();
}

function report(label, res) {
  for (const e of res.errors) console.error(`  ✗ ${e}`);
  console.log(
    `${label}: ${res.counts.languages} languages, ${res.counts.rows} rows, ${res.counts.textCells} text cells, ` +
      `${res.counts.assetCells} asset cells naming ${res.counts.files} files` +
      (res.skipped.length ? `, ${res.skipped.length} built file(s) not in git skipped (${res.skipped.join(', ')})` : '') +
      `: ${res.errors.length === 0 ? 'OK' : `${res.errors.length} problem(s)`}`
  );
  return res.errors.length === 0;
}

function main(argv) {
  const has = (f) => argv.includes(f);
  const arg = (f) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : null);
  const templateText = readFileSync(TEMPLATE_PATH, 'utf8');

  if (has('--check')) {
    const importDir = arg('--import');
    const folder = importDir ? join(resolve(importDir), FOLDER) : STORE_DIR;
    const csvFile = join(folder, 'listing.csv');
    if (!existsSync(csvFile)) {
      console.error(`✗ ${csvFile} does not exist (run node scripts/ms-store-listing.mjs)`);
      return 1;
    }
    const csvText = readFileSync(csvFile, 'utf8');
    let ok = true;
    if (!importDir) {
      const fresh = buildCsv();
      if (fresh !== csvText) {
        console.error('  ✗ listing.csv is out of date with the text files: run node scripts/ms-store-listing.mjs');
        ok = false;
      }
    } else {
      const csvs = execFileSync('find', [folder, '-name', '*.csv'], { encoding: 'utf8' }).trim().split('\n');
      if (csvs.length !== 1) {
        console.error(`  ✗ the import folder must hold exactly one .csv file (found ${csvs.length})`);
        ok = false;
      }
    }
    const res = checkListing({ csvText, templateText, folder, requireGenerated: Boolean(importDir) });
    ok = report(importDir ? `import folder ${folder}` : 'store/microsoft-store/listing.csv', res) && ok;
    return ok ? 0 : 1;
  }

  if (has('--assemble')) {
    const dest = join(resolve(arg('--assemble')), FOLDER);
    const trailer = arg('--trailer');
    const csvText = readFileSync(CSV_PATH, 'utf8');
    rmSync(dest, { recursive: true, force: true });
    mkdirSync(dest, { recursive: true });
    copyFileSync(CSV_PATH, join(dest, 'listing.csv'));
    for (const rel of referencedFiles(csvText)) {
      let src = join(STORE_DIR, rel);
      if (!existsSync(src) && rel === TRAILER.file && trailer) src = resolve(trailer);
      if (!existsSync(src)) {
        console.error(`✗ ${rel}: not found (for the trailer pass --trailer <mp4>)`);
        return 1;
      }
      mkdirSync(dirname(join(dest, rel)), { recursive: true });
      copyFileSync(src, join(dest, rel));
    }
    console.log(`assembled ${dest}`);
    return main(['--check', '--import', resolve(arg('--assemble'))]);
  }

  const csv = buildCsv();
  writeFileSync(CSV_PATH, csv);
  console.log(`wrote ${CSV_PATH} (${Buffer.byteLength(csv)} bytes)`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
