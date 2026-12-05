/**
 * Shows the game in the player's language without changing how screens are built.
 *
 * Screens keep writing English. This watches the page and swaps every text run and
 * aria-label / title / placeholder / alt value it recognises for the translation from
 * src/i18n/locales/<lang>.json. Text with numbers in it is matched by patterns: the key
 * "Restore {0} colonies" also matches "Restore 10 colonies".
 *
 * The English original of every node is remembered, so switching language mid-game simply
 * translates the page again. Add data-no-translate to an element (player names, sync codes)
 * to leave it and everything inside it alone.
 */
import type { CoachLanguage } from '../config/brushCoach';

export type Catalog = Readonly<Record<string, string>>;

const ATTRS = ['aria-label', 'title', 'placeholder', 'alt'] as const;
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'NOSCRIPT']);
const CACHE_LIMIT = 4000;

const norm = (s: string): string => s.replace(/\s+/g, ' ').trim();

interface Pattern {
  re: RegExp;
  out: string;
  /** Literal characters in the key: longer keys are more specific and are tried first. */
  weight: number;
}

/** Builds lookup tables for one language. Pure, so it can be tested without a page. */
export class CatalogMatcher {
  private readonly exact = new Map<string, string>();
  private readonly patterns: Pattern[] = [];
  private readonly cache = new Map<string, string | null>();

  constructor(catalog: Catalog) {
    for (const [key, value] of Object.entries(catalog)) {
      if (!value) continue;
      const k = norm(key);
      if (/\{\d+\}/.test(k)) {
        const literal = k.replace(/\{\d+\}/g, '');
        if (literal.replace(/[^A-Za-z]/g, '').length < 2) continue; // too vague to match safely
        const order: number[] = [];
        const source = k
          .split(/(\{\d+\})/)
          .map((part) => {
            const m = /^\{(\d+)\}$/.exec(part);
            if (m) {
              order.push(Number(m[1]));
              // a slot may be empty ("root{1}" for one root), so match zero or more characters
              return '(.*?)';
            }
            return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          })
          .join('');
        // Slots in the translation refer to slot numbers in the key; map them to capture groups.
        const out = value.replace(/\{(\d+)\}/g, (_, n) => {
          const idx = order.indexOf(Number(n));
          return idx >= 0 ? `$${idx + 1}` : '';
        });
        this.patterns.push({ re: new RegExp(`^${source}$`), out, weight: literal.length });
      } else {
        this.exact.set(k, value);
      }
    }
    this.patterns.sort((a, b) => b.weight - a.weight);
  }

  /** Translation of an English text run, or null when there is none. */
  lookup(text: string): string | null {
    const k = norm(text);
    if (!k || !/[A-Za-z]/.test(k)) return null;
    const hit = this.exact.get(k);
    if (hit !== undefined) return hit;
    const cached = this.cache.get(k);
    if (cached !== undefined) return cached;
    // Patterns fill their slots; a slot that is itself known text (a world or city name) is translated too.
    let result: string | null = this.matchPatterns(k);
    if (result === null) {
      // Screens sometimes put an icon in front of a known line ("🎯 " + objective): translate the rest.
      const m = /^([^\p{L}\p{N}]+?)\s*(\p{L}[\s\S]*)$/u.exec(k);
      if (m && /[^\s]/.test(m[1])) {
        const rest = this.exact.get(m[2]) ?? this.matchPatterns(m[2]);
        if (rest !== null) result = `${m[1].trimEnd()} ${rest}`;
      }
    }
    if (this.cache.size > CACHE_LIMIT) this.cache.clear();
    this.cache.set(k, result);
    return result;
  }

  private matchPatterns(k: string): string | null {
    for (const p of this.patterns) {
      const m = p.re.exec(k);
      if (m) {
        return p.out.replace(/\$(\d+)/g, (_, n) => {
          const part = m[Number(n)] ?? '';
          // A slot that is itself known text is translated too. It may carry the spaces round it
          // (" & +1 Habit Stamp!"): looked up without them, put back with them (native twin:
          // `L10nMatcher.matchPatterns`).
          const core = part.trim();
          const hit = core ? this.exact.get(core) : undefined;
          if (hit === undefined) return part;
          const lead = part.slice(0, part.length - part.trimStart().length);
          const trail = part.slice(part.trimEnd().length);
          return lead + hit + trail;
        });
      }
    }
    return null;
  }

  /** Translate keeping the original's leading and trailing spaces. */
  translate(text: string): string {
    const t = this.lookup(text);
    if (t === null) return text;
    const lead = /^\s*/.exec(text)?.[0] ?? '';
    const trail = /\s*$/.exec(text)?.[0] ?? '';
    return lead + t + trail;
  }
}

type Loader = () => Promise<{ default: Catalog } | Catalog>;
// "de.json", and Chinese with its script or region ("zh-Hant.json", "zh-HK.json"); never the
// glossaries ("zh.glossary.json") or review notes beside them.
const LOADERS = import.meta.glob<{ default: Catalog }>([
  './locales/[a-z][a-z].json',
  './locales/[a-z][a-z]-[A-Z][A-Za-z].json',
  './locales/[a-z][a-z]-[A-Z][a-z][a-z][a-z].json',
]) as Record<string, Loader>;

/** The language a pack's path holds ("./locales/zh-Hant.json" -> "zh-Hant"), or null for any other file. */
export function languageOfLocaleFile(path: string): string | null {
  return /(?:^|\/)([a-z]{2}(?:-[A-Z][A-Za-z]{1,3})?)\.json$/.exec(path)?.[1] ?? null;
}

/**
 * The page's `lang`: Simplified and Traditional need their script named so the browser draws
 * the matching Chinese glyphs (the same character is drawn differently in each).
 */
export function documentLanguageTag(lang: CoachLanguage | 'en'): string {
  return lang === 'zh' ? 'zh-Hans' : lang;
}

/** Loads every language pack once, so a later switch works offline (the files are cached as they load). */
export function warmAllLanguagePacks(): void {
  for (const load of Object.values(LOADERS)) void load().catch(() => undefined);
}

export function availableUiLanguages(): string[] {
  return ['en', ...Object.keys(LOADERS).map((p) => languageOfLocaleFile(p) ?? '').filter(Boolean)];
}

export class UiTranslator {
  private lang: CoachLanguage | 'en' = 'en';
  private matcher: CatalogMatcher | null = null;
  private observer: MutationObserver | null = null;
  private root: HTMLElement | null = null;
  /** English text of each text node, and what we last wrote into it. */
  private readonly textOrig = new WeakMap<Text, string>();
  private readonly textWritten = new WeakMap<Text, string>();
  private readonly attrOrig = new WeakMap<Element, Map<string, string>>();
  private readonly attrWritten = new WeakMap<Element, Map<string, string>>();
  private loadToken = 0;
  /** Screens that put text on the page already translated in code (see `onLanguageChange`). */
  private languageListeners = new Set<() => void>();

  getLanguage(): string {
    return this.lang;
  }

  /** Start translating everything under root (normally document.body). */
  attach(root: HTMLElement): void {
    this.root = root;
    this.observer?.disconnect();
    this.observer = new MutationObserver((records) => this.onMutations(records));
    this.observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRS],
    });
    this.translateTree(root);
  }

  /** Switch language; resolves once the new text is on screen. English needs no file. */
  async setLanguage(lang: CoachLanguage | 'en'): Promise<void> {
    const token = ++this.loadToken;
    let matcher: CatalogMatcher | null = null;
    if (lang !== 'en') {
      const loader = LOADERS[`./locales/${lang}.json`];
      if (loader) {
        try {
          const mod = await loader();
          const catalog = ('default' in mod ? mod.default : mod) as Catalog;
          matcher = new CatalogMatcher(catalog);
        } catch {
          matcher = null; // missing or broken file: stay readable in English
        }
      }
    }
    if (token !== this.loadToken) return; // a newer request won
    this.lang = lang;
    this.matcher = matcher;
    // the page's language is the one actually on screen (English when a pack failed to load)
    if (typeof document !== 'undefined') document.documentElement.lang = matcher || lang === 'en' ? documentLanguageTag(lang) : 'en';
    if (this.root) this.translateTree(this.root);
    for (const redraw of [...this.languageListeners]) redraw();
  }

  /**
   * Text translated in code (with `t`) reaches the page already in one language, so the page's
   * own pass cannot switch it later; a screen that shows such text redraws it here after a
   * language change. Returns the function that stops listening.
   */
  onLanguageChange(redraw: () => void): () => void {
    this.languageListeners.add(redraw);
    return () => {
      this.languageListeners.delete(redraw);
    };
  }

  /** Translate one string from code (for things that never reach the page as text). */
  t(english: string): string {
    return this.matcher ? this.matcher.translate(english) : english;
  }

  private skip(el: Element | null): boolean {
    for (let e = el; e; e = e.parentElement) {
      if (SKIP_TAGS.has(e.tagName) || e.hasAttribute('data-no-translate') || (e as HTMLElement).isContentEditable) {
        return true;
      }
    }
    return false;
  }

  private onMutations(records: MutationRecord[]): void {
    for (const r of records) {
      if (r.type === 'characterData' && r.target.nodeType === Node.TEXT_NODE) {
        this.translateText(r.target as Text);
      } else if (r.type === 'attributes' && r.attributeName) {
        this.translateAttr(r.target as Element, r.attributeName);
      } else if (r.type === 'childList') {
        r.addedNodes.forEach((n) => {
          if (n.nodeType === Node.TEXT_NODE) this.translateText(n as Text);
          else if (n.nodeType === Node.ELEMENT_NODE) this.translateTree(n as Element);
        });
      }
    }
  }

  private translateTree(root: Element): void {
    if (this.skip(root)) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode: (node) =>
        node.nodeType === Node.ELEMENT_NODE && (SKIP_TAGS.has((node as Element).tagName) || (node as Element).hasAttribute('data-no-translate'))
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    });
    this.translateAttrs(root);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (n.nodeType === Node.TEXT_NODE) this.translateText(n as Text, true);
      else this.translateAttrs(n as Element);
    }
    // A text box's contents are the player's own words and stay untouched, but its placeholder and
    // label are ours ("Paste ML2:... code here").
    root.querySelectorAll('textarea').forEach((box) => {
      if (!box.closest('[data-no-translate]')) this.translateAttrs(box);
    });
  }

  private translateText(node: Text, parentChecked = false): void {
    const current = node.data;
    if (this.textWritten.get(node) === current) {
      // Our own write coming back, unless the language changed since: then redo from the original.
      const orig = this.textOrig.get(node);
      if (orig === undefined) return;
      const next = this.matcher ? this.matcher.translate(orig) : orig;
      if (next !== current) this.writeText(node, next);
      return;
    }
    if (!/[A-Za-z]/.test(current)) {
      this.textOrig.delete(node);
      return;
    }
    if (!parentChecked && this.skip(node.parentElement)) return;
    this.textOrig.set(node, current);
    const next = this.matcher ? this.matcher.translate(current) : current;
    if (next !== current) this.writeText(node, next);
    else this.textWritten.delete(node);
  }

  private writeText(node: Text, value: string): void {
    this.textWritten.set(node, value);
    node.data = value;
  }

  private translateAttrs(el: Element): void {
    for (const a of ATTRS) if (el.hasAttribute(a)) this.translateAttr(el, a);
  }

  private translateAttr(el: Element, name: string): void {
    const current = el.getAttribute(name);
    if (current === null) return;
    let orig = this.attrOrig.get(el);
    let written = this.attrWritten.get(el);
    if (!orig) this.attrOrig.set(el, (orig = new Map()));
    if (!written) this.attrWritten.set(el, (written = new Map()));
    if (written.get(name) !== current) orig.set(name, current);
    const english = orig.get(name) ?? current;
    const next = this.matcher ? this.matcher.translate(english) : english;
    if (next !== current) {
      written.set(name, next);
      el.setAttribute(name, next);
    }
  }
}

/** The one translator for the whole page. */
export const uiTranslator = new UiTranslator();
