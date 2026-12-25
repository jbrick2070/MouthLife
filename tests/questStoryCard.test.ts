// Every text on the opening's four story cards, in every language, as the card really draws it: the
// place is opened for real, page by page and sample by sample, onto a canvas that writes down each
// line with its size and place and measures as the unit tests' stub does.
import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CabPaint } from '../src/quest/cockpit/cabMaterials';
import { setVrLanguage, vrT } from '../src/quest/i18n/vrText';
import { stubTextMeasure, UI_TYPE } from '../src/quest/panel/uiKit';
import { PlaceSession } from '../src/quest/places/PlaceSession';
import { PROLOGUE_SAMPLES, prologueBeats, prologueBody } from '../src/quest/places/prologueModel';
import { PrologueWorld, type PrologueStepContext } from '../src/quest/places/PrologueWorld';
import { COSMIC_BEATS } from '../src/ui/CosmicIntroOverlay';

const LANGUAGES = ['en', 'de', 'es', 'fr', 'ja', 'ko', 'pt', 'zh', 'zh-HK', 'zh-Hant'] as const;
/** The card's canvas: its border, and the row its buttons stand in. */
const CARD = { left: 40, right: 896 - 40, middle: 448, buttonsTop: 444 };

interface Drawn {
  readonly text: string;
  readonly px: number;
  readonly y: number;
  readonly width: number;
  /** How wide the canvas may draw it before it squeezes the letters. */
  readonly room: number;
}
let drawn: Drawn[] = [];

function stubPage(): void {
  const gradient = { addColorStop: () => undefined };
  const font = { size: 0, weight: 0 };
  const ctx = new Proxy({}, {
    get: (_t, name) => {
      if (name === 'measureText') return (s: string) => ({ width: stubTextMeasure(s, font.size, font.weight) });
      if (name === 'clearRect') return () => (drawn = []);
      if (name === 'fillText') {
        return (text: string, x: number, y: number, room = Infinity) => {
          expect([CARD.middle, 182, 656], text).toContain(x);
          drawn.push({ text, px: font.size, y, width: stubTextMeasure(text, font.size, font.weight), room });
        };
      }
      return String(name).startsWith('create') ? () => gradient : () => undefined;
    },
    set: (_t, name, value: string) => {
      const m = name === 'font' ? /^(\d+)\s+([\d.]+)px/.exec(value) : null;
      if (m) [font.weight, font.size] = [Number(m[1]), Number(m[2])];
      return true;
    },
  });
  vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => ctx }) });
  vi.stubGlobal('fetch', () => new Promise(() => undefined));
}

const plain = (s: string): string => s.replace(/\s+/g, '');

describe('the story card', () => {
  let paint: CabPaint;
  beforeAll(() => {
    stubPage();
    paint = new CabPaint();
  });
  afterAll(async () => {
    await setVrLanguage('en');
    paint.dispose();
    vi.unstubAllGlobals();
  });

  /** What each page draws: the second once for each sample. */
  function pages(): { page: number; sample: number; lines: Drawn[] }[] {
    const nothing = () => undefined;
    const world = new PrologueWorld({
      place: new PlaceSession({ gameplayScene: new THREE.Scene(), rig: new THREE.Group(), room: new THREE.Group(), cabFrame: new THREE.Group(), comfortOverlay: new THREE.Mesh(), xrCamera: new THREE.PerspectiveCamera() }),
      paint, getReach: () => 'normal', isReducedMotion: () => true, isPassthrough: () => false, onComplete: nothing, pulseUiTap: nothing,
    });
    const idle: PrologueStepContext = { dt: 1 / 72, presenting: true, viewer: { x: 0, y: 1.2, z: 0, yaw: 0 }, rays: [], selectPressed: false, confirmPressed: false, skipPressed: false, handTips: [], leftHand: null, rightHand: null };
    expect(world.begin()).toBe(true);
    const out: { page: number; sample: number; lines: Drawn[] }[] = [];
    for (let page = 0; page < COSMIC_BEATS.length; page++) {
      world.step(idle);
      expect(world.beatIndex).toBe(page);
      for (let sample = 0; sample < (page === 1 ? PROLOGUE_SAMPLES.length : 1); sample++) {
        if (page === 1) world.step({ ...idle, handTips: [world.sampleWorldCentre(sample)!] });
        if (page === 1) expect(world.selectedSample).toBe(sample);
        world.step(idle);
        out.push({ page, sample, lines: [...drawn] });
      }
      if (page < COSMIC_BEATS.length - 1) world.step({ ...idle, confirmPressed: true });
    }
    world.exit();
    return out;
  }

  it.each(LANGUAGES)('fits every text on every page, whole and large, in %s', async (lang) => {
    await setVrLanguage(lang);
    const sizes = new Set<number>();
    for (const { page, sample, lines } of pages()) {
      const where = `page ${page + 1}, sample ${sample}`;
      const at = lines.findIndex((l) => l.text === `${page + 1} / 4`);
      const said = lines.slice(at + 1, -2);
      for (const l of lines) {
        // Inside the card, and never squeezed.
        expect(l.width, `${where}: ${l.text}`).toBeLessThanOrEqual(Math.min(l.room, CARD.right - CARD.left));
        // French sets a space before these: they still never begin a line.
        expect(l.text, where).not.toMatch(/^[:;!?»。、，！？]/);
      }
      // Nothing touches the line below it, and the last one keeps clear of the buttons.
      [lines[at], ...said].reduce((above, l) => {
        expect(l.y - above.y, `${where}: ${l.text}`).toBeGreaterThan((l.px + above.px) / 2);
        return l;
      });
      expect(CARD.buttonsTop - (said.at(-1)!.y + said.at(-1)!.px / 2), where).toBeGreaterThan(12);

      // All of it is there, in the player's language.
      const title = vrT(prologueBeats()[page].title);
      const { name, hardness, formula, note } = PROLOGUE_SAMPLES[sample];
      const texts = [title, prologueBody(page), ...(page === 1 ? [`${vrT(name)} (${hardness} • ${formula})`, vrT(note)] : [])];
      expect(plain(said.map((l) => l.text).join(''))).toBe(plain(texts.join('')));

      let titleLines = 1;
      while (plain(said.slice(0, titleLines).map((l) => l.text).join('')) !== plain(title)) titleLines++;
      const body = said.slice(titleLines);
      sizes.add(body[0].px);
      expect(body[0].px, where).toBeGreaterThanOrEqual(UI_TYPE.floor);
      if (page !== 1) {
        // Open lines, in the middle of the free space.
        body.slice(1).forEach((l, i) => expect((l.y - body[i].y) / l.px).toBeGreaterThan(1.25));
        const above = body[0].y - body[0].px / 2 - (said[titleLines - 1].y + said[titleLines - 1].px / 2);
        const below = CARD.buttonsTop - (body.at(-1)!.y + body.at(-1)!.px / 2);
        expect(Math.abs(above - below), where).toBeLessThanOrEqual(2);
      }
    }
    // One size of type for the whole story.
    expect(sizes.size).toBe(1);
    if (lang === 'en') expect([...sizes][0]).toBeGreaterThanOrEqual(38);
  });

  it('does not move the text when another sample is chosen', async () => {
    await setVrLanguage('de');
    const second = pages().filter((p) => p.page === 1);
    const fixed = second.map(({ lines }) => lines.slice(0, -2).map((l) => ({ px: l.px, y: l.y })));
    for (const f of fixed) f.slice(0, 5).forEach((l, i) => expect(l).toEqual(fixed[0][i]));
  });

  it('says its last page in the player\'s language too, with VR\'s own line about the sink', async () => {
    await setVrLanguage('en');
    const english = prologueBody(3);
    expect(english).toBe(prologueBeats()[3].body);
    for (const lang of LANGUAGES.slice(1)) {
      await setVrLanguage(lang);
      const said = prologueBody(3);
      const sink = vrT('Then take the same care at the sink.');
      expect(sink, lang).not.toMatch(/sink/);
      expect(said.endsWith(sink), lang).toBe(true);
      // Before it: the first of the shared text's two sentences, whole.
      const first = said.slice(0, -sink.length).trimEnd();
      expect(vrT(COSMIC_BEATS[3].body).startsWith(first), lang).toBe(true);
      expect(first, lang).toMatch(/45°.*[.。]$/);
      expect(first, lang).not.toMatch(/Sweep|floss/);
      expect(first.length, lang).toBeLessThan(vrT(COSMIC_BEATS[3].body).length);
    }
  });
});
