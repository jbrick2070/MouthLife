import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BRUSH_RESULT_FLOSS_OFFER_SEC,
  BRUSH_RESULT_HOLD_SEC,
  BRUSH_RESULT_SEPARATOR,
  brushResultFlossOfferOpen,
  brushResultInvitesFloss,
  brushResultParts,
} from '../src/config/brushResultCard';
import { BRUSH_ALONG_STAGE_WAIT_SEC } from '../src/config/gameConfig';
import { CatalogMatcher } from '../src/i18n/uiTranslator';

/**
 * The card a finished brush shows on Home: the pill's own words, laid out as an emoji, a headline
 * and a second line. Twin of native-apple/Tests/MouthLifeCoreTests/BrushResultCardTests.swift: the
 * same cases, one for one.
 */
describe('brush result card', () => {
  it('stays eight seconds', () => {
    expect(BRUSH_RESULT_HOLD_SEC).toBe(8);
    expect(BRUSH_RESULT_SEPARATOR).toBe(' • ');
  });

  it('splits a good try with ions at the bullet', () => {
    const card = brushResultParts('🌱 Good try! +12 Fluoride Ions • Brush the whole 2 minutes to earn a Habit Stamp.');
    expect(card.icon).toBe('🌱');
    expect(card.headline).toBe('Good try! +12 Fluoride Ions');
    expect(card.detail).toBe('Brush the whole 2 minutes to earn a Habit Stamp.');
    expect(card.text).toBe('🌱 Good try! +12 Fluoride Ions • Brush the whole 2 minutes to earn a Habit Stamp.');
  });

  it('keeps a message without a bullet as all headline', () => {
    const goodTry = brushResultParts('🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp.');
    expect(goodTry.icon).toBe('🌱');
    expect(goodTry.headline).toBe('Good try! Brush the whole 2 minutes to earn a Habit Stamp.');
    expect(goodTry.detail).toBeNull();

    const full = brushResultParts('🦷 Great job! +100 Fluoride Ions & +1 Habit Stamp!');
    expect(full.icon).toBe('🦷');
    expect(full.headline).toBe('Great job! +100 Fluoride Ions & +1 Habit Stamp!');
    expect(full.detail).toBeNull();
  });

  it('splits the rinse seal', () => {
    const card = brushResultParts('💜 Rinse done! +100 Fluoride Ions • Spit out and skip water for 30 minutes.');
    expect(card.icon).toBe('💜');
    expect(card.headline).toBe('Rinse done! +100 Fluoride Ions');
    expect(card.detail).toBe('Spit out and skip water for 30 minutes.');
  });

  it('splits translations the same way', () => {
    const zh = brushResultParts('🌱 不错哦，继续加油！+12 F⁻ • 刷满整整 2 分钟，就能获得习惯印章。');
    expect(zh.icon).toBe('🌱');
    expect(zh.headline).toBe('不错哦，继续加油！+12 F⁻');
    expect(zh.detail).toBe('刷满整整 2 分钟，就能获得习惯印章。');

    const fr = brushResultParts("💜 Bain de bouche fluoré ! +100 F⁻ • Recrache, pas d'eau pendant 30 min !");
    expect(fr.icon).toBe('💜');
    expect(fr.headline).toBe('Bain de bouche fluoré ! +100 F⁻');
    expect(fr.detail).toBe("Recrache, pas d'eau pendant 30 min !");
  });

  it('takes only a word without letters or digits as the icon', () => {
    const words = brushResultParts('Code imported! Your save is updated.');
    expect(words.icon).toBeNull();
    expect(words.headline).toBe('Code imported! Your save is updated.');
    expect(words.detail).toBeNull();

    const number = brushResultParts('+12 F⁻ • Brush again tonight');
    expect(number.icon).toBeNull();
    expect(number.headline).toBe('+12 F⁻');
    expect(number.detail).toBe('Brush again tonight');

    // an emoji with its variation selector is still one icon
    const watch = brushResultParts('⌚️ Brushed on Apple Watch!');
    expect(watch.icon).toBe('⌚️');
    expect(watch.headline).toBe('Brushed on Apple Watch!');
  });

  it('handles the edges', () => {
    const alone = brushResultParts('🌱');
    expect(alone.icon).toBeNull();
    expect(alone.headline).toBe('🌱');
    expect(alone.detail).toBeNull();

    const padded = brushResultParts('  🦷 Done!  ');
    expect(padded.icon).toBe('🦷');
    expect(padded.headline).toBe('Done!');
    expect(padded.text).toBe('🦷 Done!');

    // only the first bullet splits
    const three = brushResultParts('💜 One • Two • Three');
    expect(three.headline).toBe('One');
    expect(three.detail).toBe('Two • Three');

    // a bullet at the very end is no break
    const trailing = brushResultParts('🌱 Good try! • ');
    expect(trailing.headline).toBe('Good try! •');
    expect(trailing.detail).toBeNull();

    const empty = brushResultParts('');
    expect(empty.icon).toBeNull();
    expect(empty.headline).toBe('');
    expect(empty.detail).toBeNull();
  });

  it('every language keeps the emoji and the break, so the card needs no new text', () => {
    const dir = join(__dirname, '..', 'src/i18n/locales');
    const catalogs = readdirSync(dir)
      .filter((f) => /^[a-z]{2}\.json$/.test(f))
      .map((f) => [f.slice(0, 2), new CatalogMatcher(JSON.parse(readFileSync(join(dir, f), 'utf8')))] as const);
    const english = { translate: (s: string) => s };
    for (const [code, matcher] of [['en', english] as const, ...catalogs]) {
      const split: [string, string][] = [
        ['🌱', matcher.translate('🌱 Good try! +12 Fluoride Ions • Brush the whole 2 minutes to earn a Habit Stamp.')],
        ['💜', matcher.translate('💜 Rinse done! +100 Fluoride Ions • Spit out and skip water for 30 minutes.')],
      ];
      for (const [icon, text] of split) {
        const card = brushResultParts(text);
        expect(card.icon, `${code}: ${text}`).toBe(icon);
        expect(card.detail, `${code}: ${text}`).not.toBeNull();
        expect(card.headline, `${code}: ${text}`).toContain('+');
      }
      const whole: [string, string][] = [
        ['🌱', matcher.translate('🌱 Good try! Brush the whole 2 minutes to earn a Habit Stamp.')],
        ['🦷', matcher.translate('🦷 Great job! +100 Fluoride Ions & +1 Habit Stamp!')],
      ];
      for (const [icon, text] of whole) {
        const card = brushResultParts(text);
        expect(card.icon, `${code}: ${text}`).toBe(icon);
        expect(card.headline.length, `${code}: ${text}`).toBeGreaterThan(0);
      }
    }
  });
});

/**
 * The floss offer (the owner, 28 November: "after you brush it asks you to floss even if it's a
 * partial brush"; "you can't just initiate a floss, you need to start with brushing first"). Twin of
 * the floss-offer cases in BrushResultCardTests.swift.
 */
describe('Start Flossing on a brush card', () => {
  it('only a good try that never reached floss invites flossing', () => {
    expect(brushResultInvitesFloss({ fullBrush: false, flossDone: false, flossStarted: false })).toBe(true);
    // a full brush was offered floss on the brush screen
    expect(brushResultInvitesFloss({ fullBrush: true, flossDone: false, flossStarted: false })).toBe(false);
    expect(brushResultInvitesFloss({ fullBrush: true, flossDone: true, flossStarted: true })).toBe(false);
    // floss done, or started (the early "Floss ›") and then left or skipped
    expect(brushResultInvitesFloss({ fullBrush: false, flossDone: true, flossStarted: true })).toBe(false);
    expect(brushResultInvitesFloss({ fullBrush: false, flossDone: false, flossStarted: true })).toBe(false);
    expect(brushResultInvitesFloss({ fullBrush: false, flossDone: true, flossStarted: false })).toBe(false);
  });

  it('is on offer for as long as the floss Start card waits, and no longer', () => {
    expect(BRUSH_RESULT_FLOSS_OFFER_SEC).toBe(BRUSH_ALONG_STAGE_WAIT_SEC);
    expect(BRUSH_RESULT_FLOSS_OFFER_SEC).toBe(600);
    const ended = 1_000_000;
    expect(brushResultFlossOfferOpen(ended, ended)).toBe(true);
    expect(brushResultFlossOfferOpen(ended, ended + 599_000)).toBe(true);
    expect(brushResultFlossOfferOpen(ended, ended + 600_000)).toBe(false);
    expect(brushResultFlossOfferOpen(ended, ended + 3_600_000)).toBe(false);
    // a clock that went backwards opens nothing
    expect(brushResultFlossOfferOpen(ended, ended - 1_000)).toBe(false);
  });

  const ROOT = join(__dirname, '..');
  const read = (path: string) => readFileSync(join(ROOT, path), 'utf8').replace(/\r\n/g, '\n');
  /** The text of a method, from its first line to the next method at the same indent. */
  const method = (src: string, head: string): string => {
    const at = src.indexOf(head);
    expect(at, head).toBeGreaterThan(-1);
    const end = src.indexOf('\n  }\n', at);
    return src.slice(at, end < 0 ? undefined : end);
  };

  it('exists only on the brush card on the web, never on another Home card, the status pill or a menu', () => {
    const hub = read('src/ui/CompanionHubOverlay.ts');
    // the button is built in one place: inside showBrushResult, and only when the card offers floss
    const show = method(hub, '  showBrushResult(text: string, offersFloss = false, brushEndedAtMs = Date.now()): void {');
    expect(show).toContain('if (offersFloss) {');
    expect(show).toContain("floss.className = 'btn btn-sm brush-result-floss';");
    expect(hub.split("'btn btn-sm brush-result-floss'").length).toBe(2);
    // its card stays up while it offers floss, until the offer runs out (also checked on coming back)
    expect(show).toMatch(
      /offersFloss\s*\? Math\.max\(0, brushEndedAtMs \+ BRUSH_RESULT_FLOSS_OFFER_SEC \* 1000 - Date\.now\(\)\)\s*: 40 \+ BRUSH_RESULT_HOLD_SEC \* 1000/
    );
    expect(show).toContain('this.flossOfferSince = offersFloss ? brushEndedAtMs : null;');
    expect(method(hub, '  private dropStaleFlossOffer(): void {')).toContain('brushResultFlossOfferOpen(this.flossOfferSince, Date.now())');
    expect(hub).toContain("document.addEventListener('visibilitychange', onVisible);");
    // the one way to a floss on its own, and only while that very card is up
    expect(hub.split('this.actions.onStartFlossOnly').length).toBe(2);
    const start = method(hub, '  private startFlossFromBrushCard(card: HTMLElement): void {');
    expect(start).toContain('if (this.brushResultEl !== card) return;');
    expect(start).toContain('!brushResultFlossOfferOpen(this.flossOfferSince, Date.now())');
    expect(start).toContain('this.actions.onStartFlossOnly?.();');
    expect(hub.split('this.startFlossFromBrushCard(').length).toBe(2);
    expect(method(hub, '  setStatusBanner(text: string): void {')).not.toMatch(/floss/i);

    const main = read('src/main.ts');
    // main.ts opens a floss on its own from that one action, and shows the offer only on a brush's card
    expect(main.split('flossOnly: true').length).toBe(2);
    expect(main).toMatch(/onStartFlossOnly: \(\) => \{\n(?:\s*\/\/.*\n)*?[\s\S]*?switchMode\('BRUSH_ALONG', \{ flossOnly: true \}\);/);
    expect(main.split('showBrushResult(').length).toBe(2);
    expect(main).toContain('if (hubNote) activeHub?.showBrushResult(hubNote, invitesFloss === true, brushEndedAtMs);');

    const brush = read('src/ui/BrushAlongOverlay.ts');
    // the brush screen says so only for a brush left for Home while brushing
    expect(brush.split('this.callbacks.onExitToHub(hubNote, invitesFloss, brushEndedAtMs)').length).toBe(2);
    expect(brush).toContain(
      'brushResultInvitesFloss({ fullBrush: this.fullBrush, flossDone: this.completedFloss, flossStarted: brushingDone })'
    );
  });

  it('exists only on the brush card natively: no other caller starts the floss-only run', () => {
    const view = read('native-apple/MouthLifeApp/UI/CompanionHubView.swift');
    // the button is drawn in one place: inside the brush card, when that card offers floss
    const card = view.slice(view.indexOf('private struct BrushResultCardView: View {'), view.indexOf('private struct HomeActionsLayout: Layout {'));
    expect(card).toContain('if card.offersFloss {');
    expect(card).toContain('Button(action: onStartFlossing)');
    expect(view.split('Button(action: onStartFlossing)').length).toBe(2);

    const root = read('native-apple/MouthLifeApp/UI/RootContentView.swift');
    expect(root).toContain('onStartFlossing: { coordinator.startFlossFromBrushCard() },');
    const coordinator = read('native-apple/MouthLifeApp/AppCoordinator.swift');
    expect(coordinator).toContain('guard mode == .hub, let card = brushResult, card.offersFloss else { return }');
    expect(coordinator).toContain('guard card.flossOfferStillOpen(now: Date()) else { return }');
    // nothing else starts one
    const callers = [root, coordinator, view].join('\n').split('startFlossFromBrushCard()').length - 1;
    expect(callers).toBe(2); // RootContentView's call and the function itself
    for (const rel of ['native-apple/MouthLifeApp/MouthLifeApp.swift', 'native-apple/MouthLifeApp/UI/BrushAlongView.swift']) {
      expect(read(rel), rel).not.toContain('startFlossFromBrushCard');
    }
    expect(coordinator.split('brushRun = .flossOnly').length).toBe(2);
    // the card offers it only for the two good tries, here and from the watch; a toast is only words
    expect(coordinator.split('afterBrush: flossOffer)').length - 1).toBe(4);
    expect(coordinator).toContain('let flossOffer = (fullBrush: false, flossDone: withFlossBonus, flossStarted: flossReached, endedAt: endedAt)');
    // a watch brush counts from when it ended on the watch, so one arriving late offers nothing
    expect(coordinator).toContain(
      'let flossOffer = (fullBrush: false, flossDone: record.rewardInputs.withFloss, flossStarted: false, endedAt: record.completedAt)'
    );
    // back from the background, a card whose offer ran out goes
    expect(coordinator).toContain('if let card = brushResult, card.offersFloss, !card.flossOfferStillOpen(now: Date()) {');
    expect(coordinator).toMatch(/private func showHubToast\(_ text: String\) \{/);
  });
});
