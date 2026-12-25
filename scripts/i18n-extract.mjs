#!/usr/bin/env node
/**
 * Collects every piece of English text the web game (or VR edition with `--set vr`) can show,
 * so it can be translated.
 *
 *   node scripts/i18n-extract.mjs                  writes src/i18n/strings.en.json
 *   node scripts/i18n-extract.mjs --check          fails if that file is out of date (for CI)
 *   node scripts/i18n-extract.mjs --set vr         writes src/quest/i18n/strings.en.json
 *   node scripts/i18n-extract.mjs --check --set vr fails if VR strings are out of date
 *
 * The game translates the page by matching the text it renders against this list (see
 * src/i18n/uiTranslator.ts and src/quest/i18n/vrText.ts), so the keys here are exactly what
 * appears on screen:
 *  - plain string literals that read like text
 *  - each text run and aria-label / title / placeholder / alt value inside HTML template strings,
 *    with every ${...} replaced by a numbered slot {0}, {1}, ...
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');
const OUT = join(ROOT, 'src', 'i18n', 'strings.en.json');
const VR_OUT = join(ROOT, 'src', 'quest', 'i18n', 'strings.en.json');

function parseSetArg(argv) {
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--set') return argv[i + 1] ?? '';
    if (argv[i].startsWith('--set=')) return argv[i].slice('--set='.length);
  }
  return null;
}

const setMode = parseSetArg(process.argv);
if (setMode !== null && setMode !== 'vr') {
  console.error(`Unknown --set option: ${JSON.stringify(setMode)} (expected "vr")`);
  process.exit(2);
}

const SCAN = ['src/ui', 'src/config', 'src/worlds', 'src/main.ts', 'src/engine/sim', 'src/engine/persistence/SaveSystem.ts'];
// Already translated by hand in 8 languages (the spoken brushing coach and its on-screen labels),
// plus the city skyline drawings and finale timing, whose only text is error messages for whoever
// edits a drawing.
const SKIP_FILES = new Set([
  'src/config/brushCoach.ts',
  'src/config/gameConfig.ts',
  'src/config/citySkylineGeometry.ts',
  'src/config/citySkylines.ts',
  'src/config/cityFinale.ts',
  // the GPU stardust's spec and shape table: numbers and shader code, no words on screen
  'src/config/stardustSim.ts',
  'src/config/stardustShapes.ts',
  // foldable split geometry and 2D mouth/stage map math: numbers and protocol tokens, no words on screen
  'src/config/duoSplit.ts',
  'src/config/mouthMapGeometry.ts',
]);

// Developer-only diagnostics, shader patchers, hull livery proper nouns, and test fixtures under src/quest/.
const VR_SKIP_FILES = new Set([
  'src/quest/cockpit/cabLivery.ts',
  'src/quest/frameTimer.ts',
  'src/quest/iwerDev.ts',
  'src/quest/testCity.ts',
  'src/quest/tuning.ts',
  'src/quest/stage/cabBristles.ts',
  'src/quest/stage/closeUp.ts',
  'src/quest/stage/gumShader.ts',
  'src/quest/stage/propPlacement.ts',
  'src/quest/stage/streetShader.ts',
]);

function listFiles(rel) {
  const abs = join(ROOT, rel);
  if (statSync(abs).isFile()) return [rel];
  return readdirSync(abs).flatMap((name) => listFiles(join(rel, name).replace(/\\/g, '/')));
}

// ---------------------------------------------------------------- tiny JS lexer

/** Yields { kind: 'str', value } for '…' / "…" and { kind: 'tpl', parts } for `…${expr}…`. */
function* lex(src, start = 0, end = src.length) {
  let i = start;
  let prevSignificant = '';
  const regexAllowedAfter = new Set(['', '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^']);
  while (i < end) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      while (i < end && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && n === '*') {
      const close = src.indexOf('*/', i + 2);
      i = close < 0 ? end : close + 2;
      continue;
    }
    if (c === "'" || c === '"') {
      let j = i + 1;
      let value = '';
      while (j < end && src[j] !== c) {
        if (src[j] === '\\') {
          value += unescapeChar(src[j + 1]);
          j += 2;
        } else {
          value += src[j++];
        }
      }
      yield { kind: 'str', value };
      i = j + 1;
      prevSignificant = 'x';
      continue;
    }
    if (c === '`') {
      const { parts, next } = readTemplate(src, i + 1, end);
      yield { kind: 'tpl', parts };
      for (const p of parts) if (p.expr !== undefined) yield* lex(p.exprSrc, 0, p.exprSrc.length);
      i = next;
      prevSignificant = 'x';
      continue;
    }
    if (c === '/' && regexAllowedAfter.has(prevSignificant)) {
      // Regular expression literal: skip it so quotes inside never start a string.
      let j = i + 1;
      let inClass = false;
      while (j < end && src[j] !== '\n') {
        if (src[j] === '\\') j += 2;
        else if (src[j] === '[') (inClass = true), j++;
        else if (src[j] === ']') (inClass = false), j++;
        else if (src[j] === '/' && !inClass) break;
        else j++;
      }
      i = j + 1;
      while (i < end && /[a-z]/i.test(src[i])) i++;
      prevSignificant = 'x';
      continue;
    }
    if (!/\s/.test(c)) {
      if (/[A-Za-z0-9_$)\].]/.test(c)) {
        // Words like `return` / `typeof` allow a regex after them.
        let j = i;
        while (j < end && /[A-Za-z0-9_$]/.test(src[j])) j++;
        const word = src.slice(i, j);
        if (word.length > 0) {
          prevSignificant = ['return', 'typeof', 'case', 'in', 'of'].includes(word) ? '' : 'x';
          i = j;
          continue;
        }
        prevSignificant = 'x';
      } else {
        prevSignificant = c;
      }
    }
    i++;
  }
}

function unescapeChar(ch) {
  return { n: '\n', t: '\t', r: '', '\\': '\\', "'": "'", '"': '"', '`': '`', $: '$' }[ch] ?? ch;
}

/** Reads a template literal body starting after the opening backtick. */
function readTemplate(src, start, end) {
  const parts = [];
  let text = '';
  let i = start;
  while (i < end) {
    const c = src[i];
    if (c === '\\') {
      text += unescapeChar(src[i + 1]);
      i += 2;
    } else if (c === '`') {
      parts.push({ text });
      return { parts, next: i + 1 };
    } else if (c === '$' && src[i + 1] === '{') {
      parts.push({ text });
      text = '';
      const exprStart = i + 2;
      let depth = 1;
      let j = exprStart;
      while (j < end && depth > 0) {
        const d = src[j];
        if (d === '`') {
          j = readTemplate(src, j + 1, end).next;
          continue;
        }
        if (d === "'" || d === '"') {
          j++;
          while (j < end && src[j] !== d) j += src[j] === '\\' ? 2 : 1;
          j++;
          continue;
        }
        if (d === '{') depth++;
        if (d === '}') depth--;
        j++;
      }
      parts.push({ expr: true, exprSrc: src.slice(exprStart, j - 1) });
      i = j;
    } else {
      text += c;
      i++;
    }
  }
  parts.push({ text });
  return { parts, next: end };
}

/** Finds the index just past the balanced closing delimiter starting right after `openCh`. */
function findBalancedEnd(src, start, openCh, closeCh) {
  let depth = 1;
  let i = start;
  const end = src.length;
  while (i < end && depth > 0) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      while (i < end && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && n === '*') {
      const close = src.indexOf('*/', i + 2);
      i = close < 0 ? end : close + 2;
      continue;
    }
    if (c === "'" || c === '"') {
      i++;
      while (i < end && src[i] !== c) i += src[i] === '\\' ? 2 : 1;
      i++;
      continue;
    }
    if (c === '`') {
      i = readTemplate(src, i + 1, end).next;
      continue;
    }
    if (c === openCh) depth++;
    else if (c === closeCh) depth--;
    i++;
  }
  return i;
}

/**
 * For `--set vr`: strips `if (TEST_HOOKS) { ... }` blocks and developer-facing error/console calls
 * (`new Error(...)`, `new DOMException(...)`, `console.warn(...)`, etc.) so only player-facing copy
 * enters the VR string catalogue.
 */
function stripVrDeveloperStrings(src) {
  let out = '';
  let i = 0;
  const end = src.length;
  while (i < end) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') {
      const start = i;
      while (i < end && src[i] !== '\n') i++;
      out += src.slice(start, i);
      continue;
    }
    if (c === '/' && n === '*') {
      const close = src.indexOf('*/', i + 2);
      const next = close < 0 ? end : close + 2;
      out += src.slice(i, next);
      i = next;
      continue;
    }
    if (c === "'" || c === '"') {
      const start = i++;
      while (i < end && src[i] !== c) i += src[i] === '\\' ? 2 : 1;
      i = Math.min(end, i + 1);
      out += src.slice(start, i);
      continue;
    }
    if (c === '`') {
      const next = readTemplate(src, i + 1, end).next;
      out += src.slice(i, next);
      i = next;
      continue;
    }
    if (i === 0 || !/[A-Za-z0-9_$.]/.test(src[i - 1])) {
      const rest = src.slice(i);
      const mHook = /^if\s*\(\s*TEST_HOOKS\s*\)\s*\{/.exec(rest);
      if (mHook) {
        const next = findBalancedEnd(src, i + mHook[0].length, '{', '}');
        out += src.slice(i, next).replace(/[^\n]/g, ' ');
        i = next;
        continue;
      }
      const mDev = /^(?:new\s+(?:Error|DOMException|TypeError|RangeError)|console\.(?:warn|error|debug|info|log))\s*\(/.exec(rest);
      if (mDev) {
        const next = findBalancedEnd(src, i + mDev[0].length, '(', ')');
        out += src.slice(i, next).replace(/[^\n]/g, ' ');
        i = next;
        continue;
      }
    }
    out += c;
    i++;
  }
  return out;
}

function isVrTechnicalToken(s) {
  // Three.js Euler rotation orders ('YXZ'), CSS font stacks, and binary asset headers ('MLK1', 'MLP1').
  if (/^[XYZ]{3}$/.test(s)) return true;
  if (/\bsans-serif\b|\bmonospace\b/.test(s)) return true;
  if (/^(MLK1|MLP1)$/.test(s)) return true;
  return false;
}

// ---------------------------------------------------------------- text runs

const SLOT = '\u0000';
const ATTRS = ['aria-label', 'title', 'placeholder', 'alt'];

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)));
}

/** Text runs of a template (or plain string) with slots renumbered per run. */
function runsOf(flat) {
  const runs = [];
  const looksHtml = /<\/?[a-z][\s\S]*?>/i.test(flat);
  if (!looksHtml) {
    runs.push(flat);
  } else {
    const tagRe = /<[^>]*>/g;
    let last = 0;
    let m;
    while ((m = tagRe.exec(flat))) {
      runs.push(flat.slice(last, m.index));
      for (const attr of ATTRS) {
        const am = new RegExp(`${attr}="([^"]*)"`).exec(m[0]);
        if (am) runs.push(am[1]);
      }
      last = m.index + m[0].length;
    }
    runs.push(flat.slice(last));
  }
  return runs
    .map((r) => decodeEntities(r).replace(/\s+/g, ' ').trim())
    .map((r) => {
      let k = 0;
      return r.replace(new RegExp(SLOT, 'g'), () => `{${k++}}`);
    });
}

function isTextLike(s) {
  if (s.length < 2 || s.length > 1200) return false;
  if (!/[A-Za-z]{2,}/.test(s)) return false;
  if (/^\{\d+\}$/.test(s)) return false;
  // The drawn icons' path data ("M12 2a10 10 0 1 0 0 20...").
  if (/^M-?[\d.]+[ -]/.test(s)) return false;
  // Launch arguments and regular-expression sources are not on-screen text.
  if (s.startsWith('--') || s.includes('\\s') || s.includes('\\(')) return false;
  if (/^(https?:|mailto:|data:|\.\.?\/|#|@|\?|ML2)/.test(s)) return false;
  if (/=>|;\s*$|\bfunction\b|\brgba?\(|\bvar\(--|^[.#][\w-]+\s*\{|px\b|\b(querySelector|innerHTML)\b/.test(s)) return false;
  if (/[{}]/.test(s.replace(/\{\d+\}/g, ''))) return false;
  // CSS selectors and media queries, e.g. "button, a, input" or "(prefers-reduced-motion: reduce)".
  // A key hint such as "[F] Full Screen" or "(E) Floss" is text, and so is its template "[{0}] Full Screen".
  const keyHint = /^[[(]([A-Z0-9]|\{\d+\})[\])]\s/.test(s);
  if ((!keyHint && /^[\[(=]/.test(s)) || /="/.test(s)) return false;
  if (/^[a-z]+(, ?[a-z\[\]="-]+)+$/.test(s)) return false;
  const tokens = s.split(' ');
  // CSS class lists such as "btn btn-sm hub-drawer-toggle".
  // A phrase that starts with a little English word ("or right-click") is text, not a class list.
  const startsLikeProse = /^(or|and|to|the|a|an|then|with|without|no)$/.test(tokens[0]) && tokens.length > 1;
  if (!startsLikeProse && tokens.every((t) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(t)) && tokens.some((t) => t.includes('-'))) return false;
  if (tokens.length === 1) {
    // Single words: keep real labels (Lab, Molar, SCRUB), drop ids and code names.
    if (/[_./\\:]/.test(s)) return false;
    if (/^[a-z]/.test(s)) return false;
    if (/^[A-Z][a-z]+[A-Z]/.test(s)) return false; // CamelCase identifiers
  } else if (tokens.every((t) => /^[a-z][a-zA-Z0-9]*$/.test(t)) && tokens.length <= 2 && !/^[a-z]+ [a-z]+$/.test(s)) {
    return false;
  }
  return true;
}

// ---------------------------------------------------------------- Swift (native app)

const SWIFT_SCAN = [
  'native-apple/MouthLifeApp/UI',
  'native-apple/MouthLifeApp/AppCoordinator.swift',
  'native-apple/Sources/MouthLifeCore/Config',
  'native-apple/Sources/MouthLifeCore/Worlds',
  'native-apple/Sources/MouthLifeCore/Sim/HudHelpers.swift',
  'native-apple/Sources/MouthLifeCore/Persistence/SaveSystem.swift',
];
const SWIFT_SKIP = new Set([
  'native-apple/Sources/MouthLifeCore/Config/BrushCoachSystem.swift',
  'native-apple/Sources/MouthLifeCore/Config/GameConfig.swift',
  'native-apple/Sources/MouthLifeCore/Config/L10n.swift',
  'native-apple/Sources/MouthLifeCore/Config/L10nCatalogs.swift',
  'native-apple/Sources/MouthLifeCore/Config/CitySkylines.swift',
  'native-apple/Sources/MouthLifeCore/Config/CitySkylineArt.swift',
  'native-apple/Sources/MouthLifeCore/Config/CityFinale.swift',
  'native-apple/Sources/MouthLifeCore/Config/StardustSim.swift',
  'native-apple/Sources/MouthLifeCore/Config/StardustMetal.swift',
  'native-apple/Sources/MouthLifeCore/Config/StardustShapes.swift',
]);

/** Yields the text of every "…" literal in Swift source, with \(…) and printf codes as slots. */
function* swiftStrings(src) {
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      const close = src.indexOf('*/', i + 2);
      i = close < 0 ? n : close + 2;
      continue;
    }
    if (c === '#' && src[i + 1] === '"') {
      // Raw strings hold shader or data text, never on-screen copy.
      const triple = src.startsWith('#"""', i);
      const close = src.indexOf(triple ? '"""#' : '"#', i + 2);
      i = close < 0 ? n : close + (triple ? 4 : 2);
      continue;
    }
    if (c === '"') {
      if (src.startsWith('"""', i)) {
        const close = src.indexOf('"""', i + 3);
        i = close < 0 ? n : close + 3;
        continue;
      }
      let j = i + 1;
      let out = '';
      while (j < n && src[j] !== '"' && src[j] !== '\n') {
        if (src[j] === '\\') {
          const e = src[j + 1];
          if (e === '(') {
            let depth = 1;
            j += 2;
            while (j < n && depth > 0) {
              if (src[j] === '"') {
                j++;
                while (j < n && src[j] !== '"') j += src[j] === '\\' ? 2 : 1;
              } else if (src[j] === '(') depth++;
              else if (src[j] === ')') depth--;
              j++;
            }
            out += SLOT;
            continue;
          }
          out += unescapeChar(e);
          j += 2;
        } else {
          out += src[j++];
        }
      }
      yield out.replace(/%(?:\d+\$)?[-+0 ]*\d*(?:\.\d+)?(?:lld|ld|d|f|g|@|s)/g, SLOT);
      i = j + 1;
      continue;
    }
    i++;
  }
}

// ---------------------------------------------------------------- main

if (setMode === 'vr') {
  const sharedKeys = new Set(JSON.parse(readFileSync(OUT, 'utf8')));
  const vrKeys = new Set();
  for (const rel of listFiles('src/quest')) {
    if (!/\.ts$/.test(rel) || VR_SKIP_FILES.has(rel) || rel.endsWith('.d.ts')) continue;
    const src = stripVrDeveloperStrings(readFileSync(join(ROOT, rel), 'utf8'));
    for (const tok of lex(src)) {
      let flat;
      if (tok.kind === 'str') flat = tok.value;
      else flat = tok.parts.map((p) => (p.expr ? SLOT : p.text)).join('');
      if (tok.kind === 'str' && /<\/?[a-z]/i.test(flat) === false) {
        const t = flat.replace(/\s+/g, ' ').trim();
        if (isTextLike(t) && !isVrTechnicalToken(t) && !sharedKeys.has(t)) vrKeys.add(t);
        continue;
      }
      for (const run of runsOf(flat)) {
        if (isTextLike(run) && !isVrTechnicalToken(run) && !sharedKeys.has(run)) vrKeys.add(run);
      }
    }
  }
  const sorted = [...vrKeys].sort((a, b) => a.localeCompare(b, 'en'));
  const json = JSON.stringify(sorted, null, 1) + '\n';
  if (process.argv.includes('--check')) {
    const current = existsSync(VR_OUT) ? readFileSync(VR_OUT, 'utf8') : '';
    if (current !== json) {
      console.error('src/quest/i18n/strings.en.json is out of date. Run: node scripts/i18n-extract.mjs --set vr');
      process.exit(1);
    }
    console.log(`src/quest/i18n/strings.en.json is up to date (${sorted.length} strings).`);
  } else {
    mkdirSync(dirname(VR_OUT), { recursive: true });
    writeFileSync(VR_OUT, json);
    console.log(`Wrote ${relative(ROOT, VR_OUT)} with ${sorted.length} strings.`);
  }
} else {
  const keys = new Set();
  for (const rel of SCAN.flatMap(listFiles)) {
    if (!/\.(ts)$/.test(rel) || SKIP_FILES.has(rel) || rel.endsWith('.d.ts')) continue;
    const src = readFileSync(join(ROOT, rel), 'utf8');
    for (const tok of lex(src)) {
      let flat;
      if (tok.kind === 'str') flat = tok.value;
      else flat = tok.parts.map((p) => (p.expr ? SLOT : p.text)).join('');
      if (tok.kind === 'str' && /<\/?[a-z]/i.test(flat) === false) {
        const t = flat.replace(/\s+/g, ' ').trim();
        if (isTextLike(t)) keys.add(t);
        continue;
      }
      for (const run of runsOf(flat)) if (isTextLike(run)) keys.add(run);
    }
  }

  for (const rel of SWIFT_SCAN.flatMap(listFiles)) {
    if (!rel.endsWith('.swift') || SWIFT_SKIP.has(rel)) continue;
    const src = readFileSync(join(ROOT, rel), 'utf8');
    for (const flat of swiftStrings(src)) {
      if (/^Invalid static |^mouthlife\.|^org\./.test(flat)) continue;
      let k = 0;
      const text = flat.replace(/\s+/g, ' ').trim().replace(new RegExp(SLOT, 'g'), () => `{${k++}}`);
      if (isTextLike(text)) keys.add(text);
    }
  }

  const sorted = [...keys].sort((a, b) => a.localeCompare(b, 'en'));
  const json = JSON.stringify(sorted, null, 1) + '\n';
  if (process.argv.includes('--check')) {
    const current = readFileSync(OUT, 'utf8');
    if (current !== json) {
      console.error('src/i18n/strings.en.json is out of date. Run: npm run i18n:extract');
      process.exit(1);
    }
    console.log(`strings.en.json is up to date (${sorted.length} strings).`);
  } else {
    writeFileSync(OUT, json);
    console.log(`Wrote ${relative(ROOT, OUT)} with ${sorted.length} strings.`);
  }
}
