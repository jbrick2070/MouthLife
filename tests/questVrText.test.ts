import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { ConfigEnv, Plugin, UserConfig } from 'vite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import viteConfig from '../vite.config';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { CatalogMatcher } from '../src/i18n/uiTranslator';
import { FinalePlaques } from '../src/quest/finale/FinalePlaques';
import {
  availableVrPackLanguages,
  resolveVrLanguage,
  VrTranslator,
  vrT,
  vrTranslator,
} from '../src/quest/i18n/vrText';
import { OFFLINE_TEXT } from '../src/quest/offline';
import { applyPageText, QUEST_PAGE_TEXT, QUEST_PAGE_TITLE, type PageElementLike } from '../src/quest/pageText';
import { DashPanel } from '../src/quest/panel/DashPanel';
import { OverlayCard } from '../src/quest/panel/OverlayCard';
import { WorldPanel } from '../src/quest/panel/WorldPanel';
import { gaugeModel, panelModel } from '../src/quest/panel/panelModel';
import type { CityPickerItem, SettingsRowSpec, VictoryViewModel } from '../src/quest/panel/victoryModel';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

const ROOT = join(__dirname, '..');
const SHARED_EN: string[] = JSON.parse(readFileSync(join(ROOT, 'src/i18n/strings.en.json'), 'utf8'));
const VR_EN: string[] = JSON.parse(readFileSync(join(ROOT, 'src/quest/i18n/strings.en.json'), 'utf8'));
const VR_LOCALE_DIR = join(ROOT, 'src/quest/i18n/locales');

const slotSignature = (s: string): string => (s.match(/\{\d+\}/g) ?? []).sort().join(',');

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...listTsFiles(full));
    else if (full.endsWith('.ts') && !full.endsWith('.d.ts')) out.push(full);
  }
  return out.sort();
}

/**
 * Extracts argument lists for every call matching `token` (e.g. `.fillText(`, `.drawBanner(`, `wrapCanvasLines(`)
 * in TypeScript source, skipping comments and string/template literals cleanly.
 */
function extractCallArgs(src: string, token: string): string[][] {
  const calls: string[][] = [];
  let i = 0;
  const n = src.length;
  const skipString = (quote: string, from: number): number => {
    let j = from + 1;
    while (j < n && src[j] !== quote) {
      if (quote === '`' && src[j] === '$' && src[j + 1] === '{') {
        let depth = 1;
        j += 2;
        while (j < n && depth > 0) {
          const ch = src[j];
          if (ch === "'" || ch === '"' || ch === '`') {
            j = skipString(ch, j);
            continue;
          }
          if (ch === '{') depth++;
          else if (ch === '}') depth--;
          j++;
        }
        continue;
      }
      j += src[j] === '\\' ? 2 : 1;
    }
    return Math.min(n, j + 1);
  };

  while (i < n) {
    const c = src[i];
    const next = src[i + 1];
    if (c === '/' && next === '/') {
      while (i < n && src[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && next === '*') {
      const close = src.indexOf('*/', i + 2);
      i = close < 0 ? n : close + 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      i = skipString(c, i);
      continue;
    }
    const boundaryOk =
      token.startsWith('.') || i === 0 || !/[A-Za-z0-9_$.]/.test(src[i - 1]);
    if (boundaryOk && src.startsWith(token, i)) {
      const argStart = i + token.length;
      if (src.slice(Math.max(0, i - 9), i).endsWith('function ')) {
        i = argStart;
        continue;
      }
      let j = argStart;
      let depth = 1;
      let curStart = argStart;
      const args: string[] = [];
      while (j < n && depth > 0) {
        const ch = src[j];
        const nx = src[j + 1];
        if (ch === '/' && nx === '/') {
          while (j < n && src[j] !== '\n') j++;
          continue;
        }
        if (ch === '/' && nx === '*') {
          const cl = src.indexOf('*/', j + 2);
          j = cl < 0 ? n : cl + 2;
          continue;
        }
        if (ch === "'" || ch === '"' || ch === '`') {
          j = skipString(ch, j);
          continue;
        }
        if (ch === '(' || ch === '[' || ch === '{') depth++;
        else if (ch === ')' || ch === ']' || ch === '}') {
          depth--;
          if (depth === 0) {
            args.push(src.slice(curStart, j).trim());
            break;
          }
        } else if (ch === ',' && depth === 1) {
          args.push(src.slice(curStart, j).trim());
          curStart = j + 1;
        }
        j++;
      }
      calls.push(args);
      i = argStart;
      continue;
    }
    i++;
  }
  return calls;
}

/**
 * Returns true if an expression (or a local `const`/`let` variable it references in `fileSrc`)
 * contains any bare English string or template literal outside a `vrT(...)` call.
 */
function hasBareEnglishLiteral(expr: string, fileSrc = '', depth = 0): boolean {
  let cleaned = '';
  let i = 0;
  const n = expr.length;
  while (i < n) {
    if ((i === 0 || !/[A-Za-z0-9_$]/.test(expr[i - 1])) && /^vrT\s*\(/.test(expr.slice(i))) {
      const openIdx = expr.indexOf('(', i);
      let d = 1;
      let j = openIdx + 1;
      while (j < n && d > 0) {
        const ch = expr[j];
        if (ch === "'" || ch === '"' || ch === '`') {
          const q = ch;
          j++;
          while (j < n && expr[j] !== q) j += expr[j] === '\\' ? 2 : 1;
          j++;
          continue;
        }
        if (ch === '(') d++;
        else if (ch === ')') d--;
        j++;
      }
      cleaned += 'VR_TRANSLATED';
      i = j;
      continue;
    }
    cleaned += expr[i++];
  }
  // Ignore equality comparison discriminants (`x === 'lookouts' ? vrT(...) : vrT(...)`) and `toLocaleString('en-US')`.
  const withoutComparisons = cleaned.replace(/(?:===|!==)\s*(?:'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*")/g, '=== TAG');
  const literalMatches = withoutComparisons.match(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g) ?? [];
  const nonLocaleLiterals = literalMatches.filter((lit) => !/^['"]en-US['"]$/.test(lit));
  if (nonLocaleLiterals.some((lit) => /[A-Za-z]{2,}/.test(lit.replace(/\$\{[^}]*\}/g, '')))) {
    return true;
  }
  // If a simple identifier is passed (`fillText(hintLine, ...)`), also inspect its local initializer(s).
  if (depth < 2 && fileSrc && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(expr.trim())) {
    const id = expr.trim();
    const assignRe = new RegExp(`\\b(?:const|let)\\s+${id}(?:\\s*:[^=;]+)?\\s*=\\s*([^;]+);`, 'g');
    let m: RegExpExecArray | null;
    while ((m = assignRe.exec(fileSrc)) !== null) {
      if (hasBareEnglishLiteral(m[1].trim(), fileSrc, depth + 1)) return true;
    }
  }
  return false;
}

function findUntranslatedCanvasCalls(src: string): string[] {
  const hits: string[] = [];
  for (const args of extractCallArgs(src, '.fillText(')) {
    if (args[0] && hasBareEnglishLiteral(args[0], src)) hits.push(`fillText(${args[0]})`);
  }
  for (const args of extractCallArgs(src, '.drawBanner(')) {
    if (args[3] && hasBareEnglishLiteral(args[3], src)) hits.push(`drawBanner title(${args[3]})`);
    if (args[4] && hasBareEnglishLiteral(args[4], src)) hits.push(`drawBanner subtitle(${args[4]})`);
  }
  for (const args of extractCallArgs(src, 'wrapCanvasLines(')) {
    if (args[1] && hasBareEnglishLiteral(args[1], src)) hits.push(`wrapCanvasLines(${args[1]})`);
  }
  return hits;
}

function makeRecordingCanvasEnv(drawnTexts: string[]) {
  const makeCtx = () => ({
    font: '',
    fillStyle: '',
    strokeStyle: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    clearRect() {},
    fillRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    arcTo() {},
    strokeRect() {},
    measureText: (s: string) => ({ width: [...s].length * 11 }),
    ellipse() {},
    closePath() {},
    fill() {},
    stroke() {},
    clip() {},
    save() {},
    restore() {},
    fillText(text: string) {
      drawnTexts.push(text);
    },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
  });
  return {
    documentElement: { lang: 'en' },
    createElement: (tag: string) => (tag === 'canvas' ? { width: 0, height: 0, getContext: () => makeCtx() } : {}),
  };
}

const SAMPLE_VICTORY: VictoryViewModel = {
  won: true,
  heroBadge: '✓ ARCH RESTORED',
  hostCityLabel: 'Toronto, Canada',
  themeTagline: 'Lakefront Fireworks',
  themeAccent: '#facc15',
  themeSecondary: '#f87171',
  title: 'Plaque City Clear!',
  subtitle: 'All zones sealed — Smooth Bask is back!',
  gradeLabel: 'Fluoride Gold',
  starCount: 5,
  totalScore: 12450,
  scoreText: '12,450',
  ionsText: '+40 F⁻',
  cleanText: '99%',
  timeText: '2:15',
  newBest: true,
  upgradesText: null,
  campaignMastered: false,
  sparkleSummary: 'Starlight Sparkle: 2/5 Cusps • 1 Pristine',
  pillars: [
    { id: 'restoration', label: 'Surface Restoration', value: 6000, accent: '#38bdf8' },
    { id: 'ecology', label: 'Helper Germs (10/10)', value: 3000, accent: '#5eead4' },
    { id: 'technique', label: 'Gentle Brushing & Combos', value: 2000, accent: '#facc15' },
    { id: 'partime', label: 'Par Time (2:15)', value: 1450, accent: '#a78bfa' },
  ],
  lesson: {
    kind: 'pearl',
    badge: 'DENTAL PEARL',
    title: 'Gumline Care',
    meta: 'Molars',
    body: 'Soft bristles sweep plaque gently from the gumline.',
  },
  buttons: [
    { id: 'primary', label: 'Next: Gumline Crescent', hint: 'A', action: { kind: 'city', cityId: 'world_2' }, primary: true },
    { id: 'secondary', label: 'Replay', hint: 'B', action: { kind: 'replay' }, primary: false },
  ],
};

const SAMPLE_ROWS: SettingsRowSpec[] = [
  { id: 'fullSpeed', label: 'Full speed', value: 'Hold' },
  { id: 'turn', label: 'Turning', value: 'Snap 30°' },
  { id: 'quality', label: 'Quality', value: 'Standard (scale next VR)' },
];

const SAMPLE_CITIES: CityPickerItem[] = [
  {
    id: 'world_1',
    slotLabel: 'CITY 1 • TORONTO',
    label: 'Plaque City',
    shortCity: 'Toronto',
    tagline: 'Lakefront Fireworks',
    accentCss: '#facc15',
    secondaryCss: '#f87171',
    finish: 'pristine',
    statusText: 'Pristine',
    isCurrent: true,
  },
];

describe('B5: VR translation layer, extraction, fillText guard, offline precache, and async redraw', () => {
  it('fails if any fillText, drawBanner, wrapCanvasLines, or local variable fed to fillText in src/quest/ has a bare English literal', () => {
    // Verify the detector catches direct literals, templates, ternaries, local variables, drawBanner, and wrapCanvasLines.
    expect(findUntranslatedCanvasCalls("g.fillText('TOTAL SCORE', 10, 20);")).toEqual(["fillText('TOTAL SCORE')"]);
    expect(findUntranslatedCanvasCalls('g.fillText(`${clean} Clean`, 10, 20);')).toEqual(['fillText(`${clean} Clean`)']);
    expect(findUntranslatedCanvasCalls("g.fillText(armed ? 'Ready now' : vrT('Wait'), 10, 20);")).toHaveLength(1);
    expect(findUntranslatedCanvasCalls("const bad = 'Bare Label'; g.fillText(bad, 10, 20);")).toEqual(['fillText(bad)']);
    expect(findUntranslatedCanvasCalls("this.drawBanner(g, W, 62, 'Ready to Fly?', vrT('Sub'), '#fff');")).toEqual([
      "drawBanner title('Ready to Fly?')",
    ]);
    expect(findUntranslatedCanvasCalls("wrapCanvasLines(g, 'Bare paragraph words', 400, 3);")).toEqual([
      "wrapCanvasLines('Bare paragraph words')",
    ]);
    expect(findUntranslatedCanvasCalls("const ok = vrT('TOTAL SCORE'); g.fillText(ok, 10, 20);")).toEqual([]);
    expect(findUntranslatedCanvasCalls("g.fillText(vrT('{0} Clean  •  {1}', vm.cleanText, vm.timeText), 10, 20);")).toEqual([]);

    const offenders: string[] = [];
    // frameTimer.ts is the dev-only `?timer=1` telemetry overlay stripped from shipping builds.
    for (const file of listTsFiles(join(ROOT, 'src/quest')).filter((f) => !f.endsWith('frameTimer.ts'))) {
      const src = readFileSync(file, 'utf8');
      for (const hit of findUntranslatedCanvasCalls(src)) {
        offenders.push(`${file.slice(ROOT.length + 1)}: ${hit}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('looks up VR pack -> shared translator -> English, survives shared loader rejection, and translates slots', async () => {
    const sharedMatcher = new CatalogMatcher({
      Replay: 'Nochmal',
      'Plaque City': 'Plaque-Stadt',
      'Gumline Crescent': 'Zahnfleisch-Halbmond',
      Toronto: 'Toronto',
      Canada: 'Kanada',
      'Helper Germs ({0}/{1})': 'Helferkeime ({0}/{1})',
      'Restore {0} colonies, scrub glowing rings!': 'Stelle {0} Kolonien wieder her!',
    });
    const tr = new VrTranslator(
      {
        './locales/vr-de.json': async () => ({
          default: {
            'Choose Any City': 'Beliebige Stadt wählen',
            Replay: 'VR-Wiederholung',
            'Next: {0}': 'Weiter: {0}',
            '{0} Clear!': '{0} geschafft!',
            '★ {0} Sealed! ({1}/{2})': '★ {0} versiegelt! ({2} gesamt, {1} fertig)',
            '{0} More Cities to the Summit!': 'Noch {0} Städte bis zum Gipfel!',
          },
        }),
      },
      (en) => sharedMatcher.translate(en),
      async () => {
        throw new Error('offline shared pack rejection');
      },
    );

    // Default English: fills slots cleanly without losing 0 or multi-slot values.
    expect(tr.t('Choose Any City')).toBe('Choose Any City');
    expect(tr.t('{0} More Cities to the Summit!', 3)).toBe('3 More Cities to the Summit!');
    expect(tr.t('★ {0} Sealed! ({1}/{2})', 'Harbour', 0, 3)).toBe('★ Harbour Sealed! (0/3)');

    // Even when the shared language loader rejects, setLanguage resolves cleanly and installs the VR pack.
    await expect(tr.setLanguage('de')).resolves.toBe('de');

    // 1. VR pack first (even when shared also has "Replay"):
    expect(tr.t('Choose Any City')).toBe('Beliebige Stadt wählen');
    expect(tr.t('Replay')).toBe('VR-Wiederholung');

    // 2. Shared pack fallback when VR pack omits the key:
    expect(tr.t('Helper Germs (10/10)')).toBe('Helferkeime (10/10)');
    expect(tr.t('Helper Germs ({0}/{1})', 4, 10)).toBe('Helferkeime (4/10)');
    expect(tr.t('Restore 10 colonies, scrub glowing rings!')).toBe('Stelle 10 Kolonien wieder her!');

    // 3. English fallback when neither pack has the key (slots still filled, never lost):
    expect(tr.t('Brand New Line {0} of {1}', 2, 5)).toBe('Brand New Line 2 of 5');

    // 4. Numbers and city names in slots (both explicit slots and pre-formatted pattern strings):
    expect(tr.t('{0} More Cities to the Summit!', 4)).toBe('Noch 4 Städte bis zum Gipfel!');
    expect(tr.t('Next: {0}', 'Gumline Crescent')).toBe('Weiter: Zahnfleisch-Halbmond');
    expect(tr.t('Next: Gumline Crescent')).toBe('Weiter: Zahnfleisch-Halbmond');
    expect(tr.t('Plaque City Clear!')).toBe('Plaque-Stadt geschafft!');
    // Reordered slots + special characters ($1, {0}) inside slot values never lose or corrupt slots:
    expect(tr.t('★ {0} Sealed! ({1}/{2})', 'Plaque City', 2, 3)).toBe('★ Plaque-Stadt versiegelt! (3 gesamt, 2 fertig)');
    expect(tr.t('Next: {0}', 'Zone $1 {1}')).toBe('Weiter: Zone $1 {1}');
    // Trailing arrow & comma composite city/country labels:
    expect(tr.t('Plaque City ▸')).toBe('Plaque-Stadt ▸');
    expect(tr.t('Toronto, Canada')).toBe('Toronto, Kanada');
  });

  it('resolves auto through detectCoachLanguage across all supported scripts and regions', () => {
    expect(resolveVrLanguage('auto', ['de-DE', 'en-US'])).toBe('de');
    expect(resolveVrLanguage('auto', ['ja-JP'])).toBe('ja');
    expect(resolveVrLanguage('auto', ['zh-CN'])).toBe('zh');
    expect(resolveVrLanguage('auto', ['zh-TW'])).toBe('zh-Hant');
    expect(resolveVrLanguage('auto', ['zh-Hant-HK'])).toBe('zh-HK');
    expect(resolveVrLanguage('auto', ['yue-HK'])).toBe('zh-HK');
    expect(resolveVrLanguage('auto', ['sv-SE'])).toBe('en');
    expect(resolveVrLanguage('fr', ['ja-JP'])).toBe('fr');
  });

  it('injects all 9 VR packs and all 9 shared packs into the VR offline worker FILES list at build time', () => {
    const cfg = (viteConfig as (env: ConfigEnv) => UserConfig)({ mode: 'quest', command: 'build' });
    const questPlugin = cfg.plugins?.find(
      (p): p is Plugin => Boolean(p && typeof p === 'object' && 'name' in p && p.name === 'mouthlife-quest-page'),
    );
    expect(questPlugin).toBeDefined();

    const langs = availableVrPackLanguages();
    const fakeBundle: Record<string, { type: string; source?: string }> = {
      'quest.html': { type: 'asset', source: '<!doctype html><script type="module" src="./assets/quest-AbCdEf12.js"></script>' },
      'assets/quest-AbCdEf12.js': { type: 'chunk' },
    };
    for (const code of langs) {
      fakeBundle[`assets/${code}-12345678.js`] = { type: 'chunk' };
      fakeBundle[`assets/vr-${code}-87654321.js`] = { type: 'chunk' };
    }
    const emitted: Array<{ fileName: string; source: string }> = [];
    const gen = questPlugin!.generateBundle as { handler: (opts: unknown, bundle: unknown) => void };
    gen.handler.call(
      {
        emitFile: (f: { fileName: string; source: string | Uint8Array }) =>
          emitted.push({ fileName: f.fileName, source: String(f.source) }),
      },
      {},
      fakeBundle,
    );
    const sw = emitted.find((e) => e.fileName === 'sw.js');
    expect(sw).toBeDefined();
    const filesList = JSON.parse(/const FILES = (\[[\s\S]*?\]);/.exec(sw!.source)![1]) as string[];
    for (const code of langs) {
      expect(filesList).toContain(`./assets/vr-${code}-87654321.js`);
      expect(filesList).toContain(`./assets/${code}-12345678.js`);
    }

    // Also verify the real built dist-quest/sw.js whenever dist-quest/ is present on disk.
    const distSwPath = join(ROOT, 'dist-quest/sw.js');
    if (existsSync(distSwPath)) {
      const distSw = readFileSync(distSwPath, 'utf8');
      const distFiles = JSON.parse(/const FILES = (\[[\s\S]*?\]);/.exec(distSw)![1]) as string[];
      for (const code of langs) {
        expect(distFiles.some((f) => new RegExp(`^\\./assets/vr-${code}-[A-Za-z0-9_-]{8}\\.js$`).test(f))).toBe(true);
        expect(distFiles.some((f) => new RegExp(`^\\./assets/${code}-[A-Za-z0-9_-]{8}\\.js$`).test(f))).toBe(true);
      }
    }
  });

  describe('redraws cards, panels, dash, and plaques when an async VR pack arrives after initial draw', () => {
    const savedDoc = globalThis.document;
    let drawnTexts: string[] = [];

    beforeEach(() => {
      drawnTexts = [];
      (globalThis as unknown as { document: unknown }).document = makeRecordingCanvasEnv(drawnTexts);
      vrTranslator.installCatalog('en', null, 'en');
    });

    afterEach(() => {
      vrTranslator.installCatalog('en', null, 'en');
      (globalThis as unknown as { document: unknown }).document = savedDoc;
    });

    it('invalidates drawnKey across OverlayCard, WorldPanel, DashPanel, and FinalePlaques on pack arrival', async () => {
      let resolvePack!: (mod: { default: Record<string, string> }) => void;
      const delayedTranslator = new VrTranslator(
        {
          './locales/vr-de.json': () =>
            new Promise((resolve) => {
              resolvePack = resolve;
            }),
        },
        (en) => (en === 'Restore 10 colonies, scrub glowing rings!' ? 'Stelle 10 Kolonien wieder her!' : en),
        async () => undefined,
      );

      // Start loading German asynchronously, while surfaces draw immediately in English.
      const pendingLoad = delayedTranslator.setLanguage('de');
      expect(delayedTranslator.getLanguage()).toBe('en');

      const card = new OverlayCard(8, () => 1000);
      const worldPanel = new WorldPanel();
      const dash = new DashPanel(8);
      const plaques = new FinalePlaques(0, ['pristine', 'clean', 'empty', 'empty', 'empty'], 8, () => 1000);
      const stage = new QuestStage();
      const city = stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
      const model = panelModel(city.session, city.mode, vrT);
      const gauges = gaugeModel(city.session, city.mode);

      card.showVictory(SAMPLE_VICTORY, 1, 0, null, 1, true);
      worldPanel.paint(model);
      dash.paint(model, gauges);
      plaques.updateCityHud(0, false, 'ride', true, 0, true);
      expect(drawnTexts).toContain('TOTAL SCORE');
      expect(drawnTexts).toContain('Ready to Fly?');

      // Clear recorded draws; re-calling with identical state before pack arrival does NOT redraw.
      drawnTexts.length = 0;
      card.showVictory(SAMPLE_VICTORY, 1, 0, null, 1, true);
      worldPanel.paint(model);
      dash.paint(model, gauges);
      plaques.updateCityHud(0, false, 'ride', true, 0, true);
      expect(drawnTexts).toEqual([]);

      // Now the async pack arrives: install into the active vrTranslator and verify immediate redraw.
      const dePack = {
        'TOTAL SCORE': 'GESAMTPUNKTZAHL',
        Settings: 'Einstellungen',
        Play: 'Spielen',
        'Choose Any City': 'Beliebige Stadt wählen',
        'Ready to Fly?': 'Bereit zum Abflug?',
        'Starlight Sparkle Complete!': 'Sternenglanz komplett!',
      };
      resolvePack({ default: dePack });
      await pendingLoad;
      expect(delayedTranslator.getLanguage()).toBe('de');

      vrTranslator.installCatalog('de', dePack, 'de');
      card.showVictory(SAMPLE_VICTORY, 1, 0, null, 1, true);
      worldPanel.paint(model);
      dash.paint(model, gauges);
      plaques.updateCityHud(0, false, 'ride', true, 0, true);
      expect(drawnTexts).toContain('GESAMTPUNKTZAHL');
      expect(drawnTexts).toContain('Bereit zum Abflug?');

      // Settings, Cities, and Grand Ending HUD also redraw when the pack changes mid-view:
      vrTranslator.installCatalog('en', null, 'en');
      card.showSettings(SAMPLE_ROWS, 0, null);
      drawnTexts.length = 0;
      vrTranslator.installCatalog('de', dePack, 'de');
      card.showSettings(SAMPLE_ROWS, 0, null);
      expect(drawnTexts).toContain('Einstellungen');
      expect(drawnTexts).toContain('Spielen');

      vrTranslator.installCatalog('en', null, 'en');
      card.showCities(SAMPLE_CITIES, 'All 5 Campaign Cities + Emergency Pulp Rescue', 0, null);
      drawnTexts.length = 0;
      vrTranslator.installCatalog('de', dePack, 'de');
      card.showCities(SAMPLE_CITIES, 'All 5 Campaign Cities + Emergency Pulp Rescue', 0, null);
      expect(drawnTexts).toContain('Beliebige Stadt wählen');

      vrTranslator.installCatalog('en', null, 'en');
      plaques.updateEndingHud(10, false, 'ride', true, 0, {
        faceAlpha: 0,
        wink: false,
        happyEyes: false,
        hugArms: 0,
        hugOpen: 0,
        hugFold: 0,
        hugSqueeze: 0,
        creditCityIndex: -1,
        creditAlpha: 0,
      });
      drawnTexts.length = 0;
      vrTranslator.installCatalog('de', dePack, 'de');
      plaques.updateEndingHud(10, false, 'ride', true, 0, {
        faceAlpha: 0,
        wink: false,
        happyEyes: false,
        hugArms: 0,
        hugOpen: 0,
        hugFold: 0,
        hugSqueeze: 0,
        creditCityIndex: -1,
        creditAlpha: 0,
      });
      expect(drawnTexts).toContain('Sternenglanz komplett!');

      card.dispose();
      worldPanel.dispose();
      dash.dispose();
      plaques.dispose();
      stage.dispose();
    });
  });

  it('fills quest.html via pageText.ts without removing nested <select>/<input> controls and keeps offline English ready text', () => {
    const html = readFileSync(join(ROOT, 'quest.html'), 'utf8');
    expect(html).toContain(`<title>${QUEST_PAGE_TITLE}</title>`);
    expect(OFFLINE_TEXT.ready).toBe('Ready to play offline.');

    const elements = new Map<string, PageElementLike & { attrs: Record<string, string>; selectKept: boolean }>();
    for (const entry of QUEST_PAGE_TEXT) {
      const textNode = { nodeType: 3, data: `${entry.english} `, textContent: `${entry.english} ` };
      const nestedControl = { nodeType: 1, textContent: '' };
      const attrs: Record<string, string> = {};
      elements.set(entry.selector, {
        textContent: entry.english,
        childNodes: entry.kind === 'leadingText' ? [textNode, nestedControl] : [textNode],
        attrs,
        selectKept: true,
        setAttribute(name: string, value: string) {
          attrs[name] = value;
        },
      });
    }
    const fakeDoc = {
      title: QUEST_PAGE_TITLE,
      querySelector: (sel: string) => elements.get(sel) ?? null,
    };

    applyPageText(fakeDoc, (en) => `[DE:${en}]`);
    expect(fakeDoc.title).toBe('[DE:MouthLife VR]');
    expect(elements.get('#quest-canvas')!.attrs['aria-label']).toBe('[DE:MouthLife VR 3D view]');
    expect(elements.get('#quest-enter-vr')!.textContent).toBe('[DE:Enter VR]');
    const cityLabel = elements.get('#quest-city-label')!;
    expect(cityLabel.childNodes[0].data).toBe('[DE:City] ');
    // Nested <select> element inside <label> is untouched:
    expect(cityLabel.childNodes[1].nodeType).toBe(1);
  });

  it('passes both i18n-extract --check and --check --set vr, pins the shared catalogue including the exact storage and clipboard alerts, and validates all 9 VR packs', () => {
    const sharedCheck = spawnSync(process.execPath, [join(ROOT, 'scripts/i18n-extract.mjs'), '--check'], {
      encoding: 'utf8',
    });
    expect(sharedCheck.stderr).toBe('');
    expect(sharedCheck.status).toBe(0);

    const vrCheck = spawnSync(process.execPath, [join(ROOT, 'scripts/i18n-extract.mjs'), '--check', '--set', 'vr'], {
      encoding: 'utf8',
    });
    expect(vrCheck.stderr).toBe('');
    expect(vrCheck.status).toBe(0);

    // Preserve every byte of 992085f and insert only the explicit, translated
    // phone and desktop alerts and keyboard shortcuts. Reject deletions, reordering and extra text.
    const baseShared = spawnSync('git', ['show', '992085f:src/i18n/strings.en.json'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    expect(baseShared.status).toBe(0);
    const expectedShared = baseShared.stdout.replace(
      ' "Could not open Google Play on this device.",',
      ' "Could not confirm erase. Some data may remain.",\n$&'
    ).replace(' "Copy your portable",', ' "Copy failed. Copy the selected code manually.",\n$&')
      .replace(' "Cupola Front-Tooth Deck",', ' "Ctrl+C",\n "Ctrl+V",\n$&');
    expect(readFileSync(join(ROOT, 'src/i18n/strings.en.json'), 'utf8')).toBe(expectedShared);

    const sharedSet = new Set(SHARED_EN);
    expect(VR_EN.length).toBeGreaterThan(100);
    expect(new Set(VR_EN).size).toBe(VR_EN.length);
    expect(VR_EN.filter((s) => sharedSet.has(s))).toEqual([]);

    // Developer errors and binary headers never enter VR strings.en.json:
    expect(VR_EN.some((s) => s.includes('?tune') || s === 'MLK1' || s === 'MLP1')).toBe(false);
    expect(VR_EN).not.toContain('Quest save storage is unavailable.');

    // All 9 non-English VR locale files cover the VR catalogue with zero stale keys and intact {0} slots:
    const langs = availableVrPackLanguages();
    expect(langs).toEqual(['de', 'es', 'fr', 'ja', 'ko', 'pt', 'zh', 'zh-HK', 'zh-Hant']);
    const knownVr = new Set(VR_EN);
    for (const code of langs) {
      const pack: Record<string, string> = JSON.parse(
        readFileSync(join(VR_LOCALE_DIR, `vr-${code}.json`), 'utf8'),
      );
      const badSlots = Object.entries(pack).filter(([en, tr]) => slotSignature(en) !== slotSignature(tr));
      expect(badSlots, `vr-${code}.json lost or altered slots`).toEqual([]);
      const empty = Object.entries(pack).filter(([, tr]) => !tr.trim());
      expect(empty, `vr-${code}.json has empty values`).toEqual([]);
      const unknown = Object.keys(pack).filter((k) => !knownVr.has(k));
      expect(unknown, `vr-${code}.json has stale keys`).toEqual([]);
      const covered = VR_EN.filter((s) => s in pack).length;
      expect(covered / VR_EN.length, `vr-${code}.json coverage`).toBeGreaterThan(0.95);
    }
  });
});
