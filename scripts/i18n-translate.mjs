#!/usr/bin/env node
/**
 * Translates src/i18n/strings.en.json (or src/quest/i18n/strings.en.json with `--set vr`)
 * with the Antigravity CLI (`agy`).
 *
 *   node scripts/i18n-translate.mjs es            only strings that are missing from es.json
 *   node scripts/i18n-translate.mjs es --set vr   only VR strings missing from vr-es.json
 *   node scripts/i18n-translate.mjs es --redo     translate everything again (a string whose new
 *        translation does not arrive keeps its old one). Exits 1 while any string is left.
 *   node scripts/i18n-translate.mjs es --model <id>  pick the model (default gemini-4-neon-high)
 *   node scripts/i18n-translate.mjs zh-Hant --reference zh   show the model an existing translation
 *        of each string (here the Simplified one) beside the English, to keep the meaning in step
 *   node scripts/i18n-translate.mjs zh-HK --from zh-Hant    adapt a finished file to a regional
 *        variety instead of translating from English: missing strings start as the other file's
 *        text and the model changes only what that region writes differently
 *
 * Output (default): src/i18n/locales/<lang>.json  ({ "English text": "translation" })
 *                   src/i18n/locales/<lang>.glossary.json  (fixed words for game terms, made on the first run)
 * Output (--set vr): src/quest/i18n/locales/vr-<lang>.json (reads shared glossaries, never writes them)
 *
 * agy runs in a scratch folder outside the repository, in plan mode inside its sandbox, and is only
 * asked for text, never to edit files. Every translation is checked before it is kept: same {0} slots, not empty.
 * Machine translations: have a native speaker review them before release.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const LANGS = {
  es: { name: 'Spanish (Latin American, neutral)', you: 'Use the informal "tú".' },
  fr: { name: 'French', you: 'Use the informal "tu".' },
  de: { name: 'German', you: 'Use the informal "du".' },
  pt: { name: 'Portuguese (Brazilian)', you: 'Use "você".' },
  ja: {
    name: 'Japanese',
    you: 'Write natural, concise Japanese for an all-ages audience (adults and families, never childish) in a friendly, plain polite です/ます style. Use standard everyday Jōyō kanji rather than hiragana substitutes, keeping kana only where normal in adult Japanese (onomatopoeia, and words with no everyday kanji such as うがい or かみ合わせ); keep game terms playful without sounding juvenile.',
  },
  zh: { name: 'Chinese (Simplified)', you: 'Use plain, friendly everyday words that read easily at any age.' },
  'zh-Hant': {
    name: 'Traditional Chinese as written in Taiwan (zh-Hant)',
    you: 'Use Traditional characters and everyday Taiwan wording and vocabulary (for example 軟體, 螢幕, 影片, 資訊, 牙齦), never Mainland terms written in Traditional characters. Use plain, friendly everyday words that read easily at any age. Use full-width Chinese punctuation (，。！？：「」) as Taiwan does.',
  },
  'zh-HK': {
    name: 'Traditional Chinese as written in Hong Kong (zh-HK, standard written Chinese)',
    you: 'Use Hong Kong standard written Chinese in Traditional characters, with Hong Kong vocabulary and Hong Kong character forms (for example 軟件, 屏幕, 網絡, 資訊). Do not write colloquial Cantonese (係, 唔, 嘅, 咗, 喺) in on-screen text. Use plain, friendly everyday words that read easily at any age.',
  },
  ko: { name: 'Korean', you: 'Use friendly 해요체.' },
};

const GLOSSARY_TERMS = [
  'Fluoride Ions', 'Habit Stamps', 'Smooth Bask', 'Fluoride Surge', 'Surge', 'Floss Zip', 'Dye Scan',
  'Saliva Spring', 'Miswak Spring', 'slime dome', 'helper germs', 'Supply Beacon', 'Overdrive', 'Pulp Rescue',
  'Dive', 'Hub', 'Lab', 'Brush-Along', 'Sync Code', 'Fluoride Gold', 'Plaque City', 'Gumline Crescent',
  'Neon Acid Clock', 'Fluoride Coast', 'Slime Dome', 'enamel', 'dentin', 'pulp', 'plaque', 'gumline', 'floss',
  'molar', 'premolar', 'canine', 'incisor', 'acid clock', 'Safe Patch', 'zone', 'colony',
];

const BATCH_CHARS = 6500;
const argAfter = (flag) => {
  for (let i = 2; i < process.argv.length; i++) {
    if (process.argv[i] === flag) return process.argv[i + 1] ?? null;
    if (process.argv[i].startsWith(`${flag}=`)) return process.argv[i].slice(flag.length + 1);
  }
  return null;
};

const setMode = argAfter('--set');
if (setMode !== null && setMode !== 'vr') {
  console.error(`Unknown --set option: ${JSON.stringify(setMode)} (expected "vr")`);
  process.exit(2);
}
const isVrSet = setMode === 'vr';

function findLangArg(argv) {
  if (LANGS[argv[2]]) return argv[2];
  const flagsWithValue = new Set(['--model', '--reference', '--from', '--set']);
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (flagsWithValue.has(a)) {
      i++;
      continue;
    }
    if (a.startsWith('--')) continue;
    return a;
  }
  return argv[2];
}

const lang = findLangArg(process.argv);
const model = argAfter('--model') ?? 'gemini-4-neon-high';
const fixOnly = process.argv.includes('--fix-only');
const redo = process.argv.includes('--redo');
const referenceLang = argAfter('--reference');
const fromLang = argAfter('--from');
if (!LANGS[lang]) {
  console.error(`Usage: node scripts/i18n-translate.mjs <${Object.keys(LANGS).join('|')}> [--set vr] [--redo]`);
  process.exit(2);
}

const work = join(tmpdir(), 'mouthlife-i18n');
mkdirSync(work, { recursive: true });
const sharedLocaleDir = join(ROOT, 'src', 'i18n', 'locales');
const localeDir = isVrSet ? join(ROOT, 'src', 'quest', 'i18n', 'locales') : sharedLocaleDir;
mkdirSync(localeDir, { recursive: true });
const fileNameFor = (code) => (isVrSet ? `vr-${code}.json` : `${code}.json`);
const outPath = join(localeDir, fileNameFor(lang));
const glossaryPath = join(sharedLocaleDir, `${lang}.glossary.json`);
const sourcePath = isVrSet
  ? join(ROOT, 'src', 'quest', 'i18n', 'strings.en.json')
  : join(ROOT, 'src', 'i18n', 'strings.en.json');
const source = JSON.parse(readFileSync(sourcePath, 'utf8'));
const existing = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : {};
const readLocale = (code) => JSON.parse(readFileSync(join(localeDir, fileNameFor(code)), 'utf8'));
const reference = referenceLang ? readLocale(referenceLang) : null;
const base = fromLang ? readLocale(fromLang) : null;

function log(msg) {
  console.log(`[${isVrSet ? `vr-${lang}` : lang}] ${msg}`);
}

function askAgy(prompt) {
  const res = spawnSync('agy', ['--model', model, '--mode', 'plan', '--sandbox', '--print-timeout', '600s', '-p', prompt], {
    cwd: work,
    // nothing on stdin: agy must never wait for a reply
    stdio: ['ignore', 'pipe', 'pipe'],
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  });
  if (res.error) throw res.error;
  // Signed out or cut off: whatever it printed is not an answer.
  if (res.status !== 0) throw new Error(`agy exited with ${res.status ?? res.signal}: ${`${res.stderr ?? ''}`.trim().slice(-300)}`);
  return `${res.stdout ?? ''}`;
}

/** First balanced {...} JSON object in the reply. */
function parseJsonObject(text) {
  const start = text.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try {
        return JSON.parse(text.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

const slots = (s) => (s.match(/\{\d+\}/g) ?? []).sort().join(',');

/**
 * Emoji and symbols that start the English (icons such as "🧑🏽‍🚀 " or "✦ ") must come through
 * exactly. Translators sometimes drop the invisible joiners inside combined emoji, which splits
 * one picture into two, so copy the English lead-in over the translation's.
 */
function repairLeadingSymbols(en, tr) {
  const lead = (str) => /^[^\p{L}\p{N}{]*/u.exec(str)?.[0] ?? '';
  const enLead = lead(en);
  const trLead = lead(tr);
  if (!/\p{Extended_Pictographic}|[✦★✓✕✨•↻←→▴▾]/u.test(enLead)) return tr;
  const strip = (x) => x.replace(/[‍️\s]/g, '');
  if (enLead === trLead || strip(enLead) !== strip(trLead)) return tr;
  return enLead + tr.slice(trLead.length);
}

function rules(glossary) {
  const g = glossary
    ? Object.entries(glossary).map(([en, tr]) => `  ${en} = ${tr}`).join('\n')
    : '  (none yet)';
  return `You are translating the on-screen text of MouthLife, a free game for players of all ages (adults
and families) that teaches tooth brushing, flossing and dental health. Translate from English to
${LANGS[lang].name}.

Rules:
1. Write for an all-ages audience in plain language: short, clear, friendly everyday words, never
   childish and never talking down. Keep about the same length as the English. Buttons and labels
   must stay short. ${LANGS[lang].you}
2. Keep every slot like {0} or {1} exactly, each once. You may move slots to fit the grammar.
3. Keep emoji, symbols (• → ✦ ★ ✓ ↗), numbers, units (mm, s, %, mL), "F⁻", "pH", tooth numbers (#19,
   FDI 11-48, Universal, Palmer) and keyboard keys ([E], [Q], [R], (M), Esc, WASD, Space) unchanged.
4. Do not translate: MouthLife, SmileOnU, HYDRA-1, Miswak, people's names. Use the usual local name
   for cities and countries.
5. If the English is in ALL CAPS, write the translation in capitals too (where the script has them).
   Some strings are pieces of a longer sentence (for example ", drops down to Lower Left"): translate
   them as pieces and keep their leading or trailing punctuation.
6. Always use these translations for game terms:
${g}
7. Reply with ONE JSON object that maps each number to its translation, and nothing else: no markdown
   fences, no comments.`;
}

function translateBatch(items, glossary) {
  const numbered = Object.fromEntries(
    items.map((s, i) => [String(i + 1), reference && reference[s] ? { en: s, [referenceLang]: reference[s] } : s])
  );
  const refNote = reference
    ? `\n\nSome strings come as {"en": English, "${referenceLang}": an existing ${LANGS[referenceLang]?.name ?? referenceLang} translation}. Translate the English; use the other translation only to keep the meaning and game terms in step with it (do not copy its regional wording).`
    : '';
  const prompt = `${rules(glossary)}${refNote}\n\nStrings:\n${JSON.stringify(numbered, null, 1)}`;
  const reply = askAgy(prompt);
  const obj = parseJsonObject(reply);
  if (!obj) throw new Error('agy did not answer with JSON');
  const out = {};
  items.forEach((en, i) => {
    const tr = obj[String(i + 1)];
    if (typeof tr === 'string' && tr.trim() && slots(tr) === slots(en)) out[en] = tr;
  });
  return out;
}

function saveOrdered(result) {
  const ordered = Object.fromEntries(
    source.filter((s) => s in result).map((s) => [s, repairLeadingSymbols(s, result[s])])
  );
  writeFileSync(outPath, JSON.stringify(ordered, null, 1) + '\n');
  return ordered;
}

/**
 * --from: adapt another variety's finished text (zh-Hant -> zh-HK). Each string starts as the other
 * file's text; the model returns only the strings this region writes differently.
 */
function adaptBatch(items, glossary) {
  const numbered = Object.fromEntries(items.map((s, i) => [String(i + 1), { en: s, [fromLang]: base[s] }]));
  const prompt = `${rules(glossary)}

You are not translating from scratch. Each item gives the English and a finished ${LANGS[fromLang]?.name ?? fromLang}
translation. Adapt that translation to ${LANGS[lang].name}: change vocabulary and character forms that
this region writes differently, and nothing else. Keep the meaning, length, tone, slots, emoji and symbols.
Reply with ONE JSON object containing ONLY the items you changed (number -> adapted text). If nothing in
the batch needs a change, reply {}.

Items:
${JSON.stringify(numbered, null, 1)}`;
  const obj = parseJsonObject(askAgy(prompt));
  // An item left out means "no change", so an error object must not pass for an answer.
  if (!obj || !Object.keys(obj).every((k) => Object.hasOwn(numbered, k))) throw new Error('agy did not answer with numbered JSON');
  const out = {};
  items.forEach((en, i) => {
    const tr = obj[String(i + 1)];
    if (tr === undefined) out[en] = base[en];
    // A broken answer is asked for again; until then the string keeps what it had.
    else if (typeof tr === 'string' && tr.trim() && slots(tr) === slots(en)) out[en] = tr;
  });
  return out;
}

if (fixOnly) {
  const fixed = saveOrdered(existing);
  log(`repaired and re-saved ${Object.keys(fixed).length} strings`);
  process.exit(0);
}

// 1. Glossary first, so every batch uses the same words for game terms.
// In `--set vr` mode, always read the shared glossary and never write it.
let glossary = existsSync(glossaryPath) ? JSON.parse(readFileSync(glossaryPath, 'utf8')) : null;
if (!isVrSet && (!glossary || redo)) {
  log('making glossary...');
  const prompt = `${rules(null)}

These are game terms. Choose one short, friendly translation for each that suits all ages. Words like "Dive" (start a
level), "Hub" (home screen) and "Lab" (upgrade shop) are menu names. "Safe Patch" is the protective
dressing a dentist puts on a hurt tooth (like a bandage), not a safe place. "Surge" is a wave of fluoride. Reply with ONE JSON object mapping
each English term to its translation, and nothing else.

${JSON.stringify(GLOSSARY_TERMS)}`;
  let fresh = null;
  for (let attempt = 0; attempt < 3 && !fresh; attempt++) {
    try {
      const reply = parseJsonObject(askAgy(prompt));
      // An error object is JSON too: a glossary names most of the terms.
      const named = GLOSSARY_TERMS.filter((t) => typeof reply?.[t] === 'string' && reply[t].trim()).length;
      if (named > GLOSSARY_TERMS.length / 2) fresh = reply;
    } catch (err) {
      log(`glossary attempt ${attempt + 1} failed: ${err.message}`);
    }
  }
  if (fresh) {
    glossary = fresh;
    writeFileSync(glossaryPath, JSON.stringify(glossary, null, 1) + '\n');
  } else if (glossary) log('no new glossary; keeping the old one');
  else throw new Error('agy did not return a glossary');
}

// 2. Batches of whatever is still missing, retried up to three rounds.
// The old translations stay until new ones arrive; `done` is what this run does not need to ask for.
const result = { ...existing };
const done = new Set(redo ? [] : Object.keys(existing));
for (let round = 1; round <= 3; round++) {
  const missing = source.filter((s) => !done.has(s) && (!base || s in base));
  if (missing.length === 0) break;
  const batches = [];
  let cur = [];
  let size = 0;
  for (const s of missing) {
    if (size + s.length > BATCH_CHARS && cur.length) {
      batches.push(cur);
      cur = [];
      size = 0;
    }
    cur.push(s);
    size += s.length + 8;
  }
  if (cur.length) batches.push(cur);
  log(`round ${round}: ${missing.length} strings in ${batches.length} batches`);
  for (const [bi, batch] of batches.entries()) {
    try {
      const answers = base ? adaptBatch(batch, glossary) : translateBatch(batch, glossary);
      Object.assign(result, answers);
      for (const s of Object.keys(answers)) done.add(s);
    } catch (err) {
      log(`batch ${bi + 1} failed: ${err.message}`);
    }
    // Save after every batch so a crash never loses finished work.
    const ordered = saveOrdered(result);
    log(`batch ${bi + 1}/${batches.length} done (${Object.keys(ordered).length}/${source.length})`);
  }
}
const left = source.filter((s) => !done.has(s));
if (left.length) {
  const english = left.filter((s) => !(s in result)).length;
  log(`finished with ${left.length} strings left (${english} still in English, the rest keep their old translation)`);
  process.exitCode = 1;
} else log('finished: all strings translated');
