// VR translation layer (Sprint B5):
// `vrT(english, ...slots)` looks up text in the loaded VR pack (`src/quest/i18n/locales/vr-<lang>.json`),
// falls back to the shared translator (`src/i18n/uiTranslator.ts`), and otherwise returns the English
// with any `{0}`, `{1}`, ... slots filled.
//
// `auto` resolves through `detectCoachLanguage` (`src/config/brushCoach.ts`).
// Every canvas card/panel/plaque includes `vrTextKey()` in its `drawnKey` / `stateKey` so a language
// pack that finishes loading after a surface was drawn immediately invalidates and redraws it.

import { detectCoachLanguage, type CoachLanguage } from '../../config/brushCoach';
import { documentLanguageTag, uiTranslator, type Catalog } from '../../i18n/uiTranslator';
import type { LanguagePref } from '../comfortPrefs';

export type VrPackLoader = () => Promise<{ default: Catalog } | Catalog>;

const VR_LOADERS = import.meta.glob<{ default: Catalog }>([
  './locales/vr-[a-z][a-z].json',
  './locales/vr-[a-z][a-z]-[A-Z][A-Za-z].json',
  './locales/vr-[a-z][a-z]-[A-Z][a-z][a-z][a-z].json',
]) as Record<string, VrPackLoader>;
// Offline precaching: Vite emits each dynamic import above as `assets/vr-<lang>-<hash>.js`, and
// `questPage()` in `vite.config.ts` injects every `assets/*` file into `dist-quest/sw.js`'s `FILES`
// array so `src/quest/offlineWorker.js` (`storeBuild`) caches all 9 VR packs and all 9 shared packs
// during worker `install` without parsing unused packs into Quest V8 memory.

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

interface VrPattern {
  readonly re: RegExp;
  readonly order: readonly number[];
  readonly template: string;
  readonly weight: number;
}

function preserveOuterSpaces(original: string, translatedCore: string): string {
  const lead = /^\s*/.exec(original)?.[0] ?? '';
  const trail = /\s*$/.exec(original)?.[0] ?? '';
  return lead + translatedCore + trail;
}

/** Single-pass `{0}`, `{1}`, ... substitution (never re-expands braces or `$` inside slot values). */
export function fillVrSlots(template: string, values: readonly (string | undefined | null)[]): string {
  return template.replace(/\{(\d+)\}/g, (full, digits) => {
    const idx = Number(digits);
    if (idx < 0 || idx >= values.length) return full;
    const v = values[idx];
    return v === undefined || v === null ? '' : v;
  });
}

function browserPreferredLanguages(): readonly string[] {
  if (typeof navigator === 'undefined') return [];
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
    return navigator.languages;
  }
  return typeof navigator.language === 'string' && navigator.language.length > 0
    ? [navigator.language]
    : [];
}

/** Resolves `'auto'` through `detectCoachLanguage` and keeps an explicit `CoachLanguage` unchanged. */
export function resolveVrLanguage(
  pref: LanguagePref,
  preferredLanguages: readonly string[] = browserPreferredLanguages(),
): CoachLanguage {
  if (pref === 'auto') return detectCoachLanguage(preferredLanguages);
  return pref;
}

/** The language code encoded in a VR pack filename (`./locales/vr-zh-Hant.json` -> `zh-Hant`). */
export function languageOfVrLocaleFile(path: string): string | null {
  return /(?:^|\/)vr-([a-z]{2}(?:-[A-Z][A-Za-z]{1,3})?)\.json$/.exec(path)?.[1] ?? null;
}

export function availableVrPackLanguages(): string[] {
  return Object.keys(VR_LOADERS)
    .map((p) => languageOfVrLocaleFile(p) ?? '')
    .filter(Boolean)
    .sort();
}

/**
 * Pure, self-contained VR translator instance (unit-testable with custom VR/shared catalogs or delayed
 * async loaders without touching global state).
 */
export class VrTranslator {
  private pref: LanguagePref = 'en';
  private lang: CoachLanguage = 'en';
  private revision = 0;
  private loadToken = 0;
  /** Every non-empty key in the active VR pack, normalized, including `{0}` templates. */
  private templates = new Map<string, string>();
  /** Plain keys without `{0}` slots. */
  private exact = new Map<string, string>();
  /** Compiled pattern matchers for pre-formatted strings (`"Plaque City Clear!"` -> `"{0} Clear!"`). */
  private patterns: VrPattern[] = [];
  private readonly noSlotCache = new Map<string, string>();
  private cachedTextKey = 'en#0';
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly loaders: Readonly<Record<string, VrPackLoader>> = VR_LOADERS,
    private readonly sharedTranslate: (english: string) => string = (s) => uiTranslator.t(s),
    private readonly setSharedLanguage: (lang: CoachLanguage) => Promise<void> = (l) => uiTranslator.setLanguage(l),
  ) {}

  getLanguage(): CoachLanguage {
    return this.lang;
  }

  getPreference(): LanguagePref {
    return this.pref;
  }

  getRevision(): number {
    return this.revision;
  }

  /** Key fragment included in every canvas `drawnKey` / `stateKey` so async pack arrival triggers redraws. */
  getTextKey(): string {
    return this.cachedTextKey;
  }

  onLanguageChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** Synchronously installs a VR catalog (used after async load settles, and directly in unit tests). */
  installCatalog(lang: CoachLanguage, catalog: Catalog | null, pref: LanguagePref = lang): void {
    this.pref = pref;
    this.lang = lang;
    this.templates.clear();
    this.exact.clear();
    this.noSlotCache.clear();
    this.patterns = [];
    if (lang !== 'en' && catalog) {
      for (const [rawKey, value] of Object.entries(catalog)) {
        if (!value) continue;
        const k = norm(rawKey);
        if (!k) continue;
        this.templates.set(k, value);
        if (/\{\d+\}/.test(k)) {
          const literal = k.replace(/\{\d+\}/g, '');
          if (literal.replace(/[^A-Za-z]/g, '').length < 2) continue;
          const order: number[] = [];
          const source = k
            .split(/(\{\d+\})/)
            .map((part) => {
              const m = /^\{(\d+)\}$/.exec(part);
              if (m) {
                order.push(Number(m[1]));
                return '(.*?)';
              }
              return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            })
            .join('');
          this.patterns.push({
            re: new RegExp(`^${source}$`),
            order,
            template: value,
            weight: literal.length,
          });
        } else {
          this.exact.set(k, value);
        }
      }
      this.patterns.sort((a, b) => b.weight - a.weight);
    }
    this.revision++;
    this.cachedTextKey = `${this.lang}#${this.revision}`;
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = documentLanguageTag(lang);
    }
    for (const cb of [...this.listeners]) cb();
  }

  /**
   * Switches to `pref` (`'auto'` or a `CoachLanguage`), loading the VR pack first and switching the
   * shared translator only when that succeeds; on failure both stay as they were.
   */
  async setLanguage(
    pref: LanguagePref,
    preferredLanguages?: readonly string[],
  ): Promise<CoachLanguage> {
    const target = resolveVrLanguage(pref, preferredLanguages);
    const token = ++this.loadToken;
    let vrCatalog: Catalog | null = null;
    if (target !== 'en') {
      const loader = this.loaders[`./locales/vr-${target}.json`];
      if (!loader) return this.lang;
      try {
        const mod = await loader();
        const loaded = (mod && 'default' in mod ? mod.default : mod) as Catalog | null | undefined;
        if (!loaded || typeof loaded !== 'object') return this.lang;
        vrCatalog = loaded;
      } catch {
        return this.lang;
      }
      if (token !== this.loadToken) return this.lang;
    }
    try {
      await this.setSharedLanguage(target);
    } catch {
      // Shared pack may be unavailable offline; the VR pack already loaded, so still install it.
    }
    if (token !== this.loadToken) return this.lang;
    this.installCatalog(target, vrCatalog, pref);
    return this.lang;
  }

  /**
   * Translates `english` (looking in the VR pack, then the shared translator, then falling back to English)
   * and substitutes any `{0}`, `{1}`, ... slots (translating known city/world names inside slots too).
   */
  t(english: string, ...slots: readonly (string | number | undefined | null)[]): string {
    if (!english) return english;
    if (this.lang === 'en') {
      return slots.length > 0
        ? fillVrSlots(english, slots.map((s) => (s === undefined || s === null ? '' : String(s))))
        : english;
    }

    if (slots.length > 0) {
      const translatedSlots = slots.map((s) => this.translateSlotValue(s));
      const k = norm(english);
      const vrTemplate = this.templates.get(k);
      if (vrTemplate !== undefined) {
        return preserveOuterSpaces(english, fillVrSlots(vrTemplate, translatedSlots));
      }
      // Fall back to the shared translator using private-use sentinels so reordered slots stay intact.
      const sentinels = slots.map((_, i) => `\uE000${i}\uE001`);
      const probe = fillVrSlots(k, sentinels);
      const shared = this.sharedTranslate(probe);
      if (shared !== probe) {
        const filled = shared.replace(/\uE000(\d+)\uE001/g, (full, digits) => {
          const idx = Number(digits);
          return idx >= 0 && idx < translatedSlots.length ? translatedSlots[idx] : full;
        });
        return preserveOuterSpaces(english, filled);
      }
      return fillVrSlots(english, translatedSlots);
    }

    const cached = this.noSlotCache.get(english);
    if (cached !== undefined) return cached;
    const found = this.lookupNormalized(norm(english));
    const result = found !== null ? preserveOuterSpaces(english, found) : english;
    if (this.noSlotCache.size < 2048) this.noSlotCache.set(english, result);
    return result;
  }

  private translateSlotValue(slot: string | number | undefined | null): string {
    if (slot === undefined || slot === null) return '';
    if (typeof slot === 'number') return String(slot);
    const core = slot.trim();
    if (!core || !/[A-Za-z]/.test(core)) return slot;
    const direct = this.lookupNormalized(norm(core));
    if (direct !== null) {
      const lead = slot.slice(0, slot.length - slot.trimStart().length);
      const trail = slot.slice(slot.trimEnd().length);
      return lead + direct + trail;
    }
    return slot;
  }

  private lookupSingleCore(k: string): string | null {
    if (!k || !/[A-Za-z]/.test(k)) return null;
    const exactHit = this.exact.get(k);
    if (exactHit !== undefined) return exactHit;
    const patternHit = this.matchPatterns(k);
    if (patternHit !== null) return patternHit;
    const shared = this.sharedTranslate(k);
    if (shared !== k) return norm(shared);
    return null;
  }

  private lookupNormalized(k: string): string | null {
    if (!k || !/[A-Za-z]/.test(k)) return null;
    const direct = this.lookupSingleCore(k);
    if (direct !== null) return direct;

    // Leading icon or check symbol ("✓ Clean", "🎯 Restore 10 colonies..."):
    const leadMatch = /^([^\p{L}\p{N}]+?)\s*(\p{L}[\s\S]*)$/u.exec(k);
    if (leadMatch && /[^\s]/.test(leadMatch[1])) {
      const rest = this.lookupSingleCore(leadMatch[2]);
      if (rest !== null) return `${leadMatch[1].trimEnd()} ${rest}`;
    }

    // Trailing arrow/disclosure indicator ("Plaque City ▸", "All Cities ▸"):
    const trailMatch = /^([\s\S]*?[\p{L}\p{N})])\s*([▸▹►→←]+)$/u.exec(k);
    if (trailMatch) {
      const base = this.lookupSingleCore(trailMatch[1]);
      if (base !== null) return `${base} ${trailMatch[2]}`;
    }

    // Bullet or comma composites built from known labels ("1955 • Molars", "Toronto, Canada", upgrade lists):
    for (const sep of [' • ', ', '] as const) {
      if (k.includes(sep)) {
        const parts = k.split(sep);
        let anyTranslated = false;
        const mapped = parts.map((p) => {
          const hit = this.lookupSingleCore(p.trim());
          if (hit !== null) {
            anyTranslated = true;
            return hit;
          }
          return p.trim();
        });
        if (anyTranslated) return mapped.join(sep);
      }
    }

    return null;
  }

  private matchPatterns(k: string): string | null {
    for (const p of this.patterns) {
      const m = p.re.exec(k);
      if (!m) continue;
      const values: string[] = [];
      for (let gi = 0; gi < p.order.length; gi++) {
        const slotIdx = p.order[gi];
        values[slotIdx] = this.translateSlotValue(m[gi + 1] ?? '');
      }
      return fillVrSlots(p.template, values);
    }
    return null;
  }
}

export const vrTranslator = new VrTranslator();

export function vrT(english: string, ...slots: readonly (string | number | undefined | null)[]): string {
  return vrTranslator.t(english, ...slots);
}

export function setVrLanguage(
  pref: LanguagePref,
  preferredLanguages?: readonly string[],
): Promise<CoachLanguage> {
  return vrTranslator.setLanguage(pref, preferredLanguages);
}

export function getVrLanguage(): CoachLanguage {
  return vrTranslator.getLanguage();
}

// One formatter per language, made when the language changes: the Victory card formats up to five
// numbers on every frame of its count-up, and a formatter built per call costs far more than its use.
let numberFormat: Intl.NumberFormat | null = null;
let numberFormatLang = '';

/**
 * A whole number with its digits grouped as the VR language writes them (12,450 in English, 12.450 in
 * German, where a comma would read as a decimal point). The language codes are the browser's own
 * (BCP 47); should it refuse one all the same, the English grouping is used.
 */
export function formatVrNumber(value: number): string {
  const lang = vrTranslator.getLanguage();
  if (numberFormat === null || numberFormatLang !== lang) {
    try {
      numberFormat = new Intl.NumberFormat(lang);
    } catch {
      numberFormat = new Intl.NumberFormat('en-US');
    }
    numberFormatLang = lang;
  }
  return numberFormat.format(value);
}

export function vrTextKey(): string {
  return vrTranslator.getTextKey();
}

export function onVrLanguageChange(listener: () => void): () => void {
  return vrTranslator.onLanguageChange(listener);
}
