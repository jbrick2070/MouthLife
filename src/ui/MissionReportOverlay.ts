import { brushResultParts } from '../config/brushResultCard';
import { SMILE_ON_U_CHARITY } from '../config/charityInfo';
import { getWorldDentalLesson } from '../config/dentalChart';
import { homeBrushLabelLines } from '../config/homeDeck';
import { HOME_ICON_SVG, SOUND_OFF_ICON_SVG, SOUND_ON_ICON_SVG } from './homeIcon';
import { BONUS_CITIES, bonusCityIndex, getHistoryNoteById } from '../config/hostsAndHistory';
import { DisposerBag, type EventBus } from '../engine/EventBus';
import type { GamepadSnapshot } from '../engine/GamepadInput';
import { readMenuGamepad } from '../engine/pauseMenuGamepad';
import type { OverlayView, ScoreBreakdown } from '../engine/types';
import { uiTranslator } from '../i18n/uiTranslator';
import { formatClock, isEditableEventTarget } from './hudHelpers';
import { currentLegendContext, muteButtonLabel } from './controlLabels';
import { isGraphicsFailureCardOpen } from './graphicsFailureCard';

export interface MissionReportData {
  mode: 'ARCADE' | 'PULP_RESCUE';
  worldId: string;
  won: boolean;
  breakdown: ScoreBreakdown;
  unlockedHistoryNoteId: string | null;
  bonusRescueIons: number;
  worldTitle?: string;
  hostCityLabel?: string;
  newBest?: boolean;
  nextWorldId?: string | null;
  nextWorldTitle?: string | null;
  /** The next city's short name, for "Next World · New Orleans". */
  nextCityName?: string | null;
  /** Home's 2-Minute Brush label, in English ("2-Min Brush • Floss"). */
  brushLabel?: string;
  campaignMastered?: boolean;
  journeyClears?: readonly string[];
  unlockedUpgradeNames?: string[];
}

const esc = (t: string): string =>
  t.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] ?? ch);

/** Top view of the new ship. Each inlay lights from the same saved clear as its route mark.
 * SwiftUI twin in MissionReportView. The text and ticks work without colour or motion. */
function hydraInsignia(clears: readonly string[]): string {
  const facet = (i: number, color: string) => clears.includes(BONUS_CITIES[i].worldId) ? color : '#334268';
  const foil = (color: string) => `
      <path fill="#ffe3a0" d="M2 30L25 7L32 14L29 32L12 38L4 37Z"/>
      <path fill="${color}" d="M5 30L25 10L30 15L27 30L12 36L6 35Z"/>
      <path fill="#fff" opacity=".55" d="M5 30L25 10L19 23Z"/>
      <path fill="#0a1133" opacity=".45" d="M5 30L19 23L27 30L12 36Z"/>
      <path fill="#ccfaff" d="M13 35L22 32L19 40L14 40Z"/>`;
  return `<svg class="journey-ship" viewBox="0 0 80 44" aria-hidden="true" focusable="false">
    ${foil(facet(0, '#39edcc'))}
    <g transform="translate(80 0) scale(-1 1)">${foil(facet(2, '#ffb437'))}</g>
    <path fill="#ffe3a0" d="M40 1L53 19L49 34L40 42L31 34L27 19Z"/>
    <path fill="${facet(1, '#cb9cff')}" d="M40 5L51 19L47 33L40 39L33 33L29 19Z"/>
    <path fill="#fff" opacity=".68" d="M40 5L40 22L29 19Z"/>
    <path fill="#0a1133" opacity=".52" d="M29 19L40 22L51 19L40 39Z"/>
    <path fill="#efffff" d="M40 11L44 18L40 24L36 18Z"/>
  </svg>`;
}

const REPORT_REVEAL_MS = 520;
const REPORT_FOCUSABLE_SEL =
  'button:not([disabled]), summary, a[href], [tabindex]:not([tabindex="-1"])';
const REPORT_CONTROLLER_TARGETS = '#btn-report-next, #btn-report-brush, #btn-report-replay, #btn-report-hub';
const REPORT_CONTROLLER_FOCUS = 'controller-report-focus';

function isVisible(element: Element): boolean {
  return element.isConnected && !element.closest('[hidden], [inert], [aria-hidden="true"]')
    && element.getClientRects().length > 0
    && element.ownerDocument.defaultView?.getComputedStyle(element).visibility === 'visible';
}

function isReachableReportButton(button: HTMLButtonElement): boolean {
  const doc = button.ownerDocument;
  const view = doc.defaultView;
  if (!view) return false;
  const { left, top, right, bottom, width, height } = button.getBoundingClientRect();
  const viewport = view.visualViewport;
  const viewLeft = viewport?.offsetLeft ?? 0;
  const viewTop = viewport?.offsetTop ?? 0;
  if (width <= 0 || height <= 0 || left < viewLeft || top < viewTop
    || right > viewLeft + (viewport?.width ?? view.innerWidth)
    || bottom > viewTop + (viewport?.height ?? view.innerHeight)) return false;

  const x = left + width / 2;
  const y = top + height / 2;
  // Verify interior hits as well as viewport bounds. The report card itself can clip an action.
  const dx = Math.min(8, width / 4);
  const dy = Math.min(8, height / 4);
  return [[x, y], [x - dx, y], [x + dx, y], [x, y - dy], [x, y + dy]].every(
    ([atX, atY]) => button.contains(doc.elementFromPoint(atX, atY)),
  );
}

/** Headline celebrating the actual cleared world (pure, unit-testable). */
export function buildReportHeadline(r: MissionReportData): string {
  if (r.mode === 'PULP_RESCUE') {
    return r.won
      ? '🎉 Tooth Saved! The pulp is safe!'
      : '🛡️ Safe Patch Applied';
  }
  if (!r.won) return '🌱 Dive Done - Keep Healing!';
  const place = r.hostCityLabel ? ` • ${r.hostCityLabel}` : '';
  return `✨ ${r.worldTitle ?? 'Plaque City'} is clean${place}! Smooth Bask is back!`;
}

/**
 * The badge under a finished city's big name: the first part of "ARCH RESTORED • {0}", already
 * translated whole (so it needs no new text; every language keeps the " • "). Native twin:
 * `MissionReportView.cityHero`.
 */
export function reportRestoredWords(translatedWhole: string): string {
  return translatedWhole.split(' • ')[0] ?? translatedWhole;
}

/** Which report button should receive keyboard focus first (pure, unit-testable). */
export function pickReportPrimaryButtonId(
  r: Pick<MissionReportData, 'won' | 'mode' | 'nextWorldId' | 'nextWorldTitle'>
): string {
  if (r.won && r.mode === 'ARCADE' && r.nextWorldId && r.nextWorldTitle) return 'btn-report-next';
  return r.won ? 'btn-report-hub' : 'btn-report-replay';
}

/** Ease-out cubic score reveal sampler; returns target immediately under reduced motion. */
export function sampleScoreReveal(target: number, progress01: number, reducedMotion: boolean): number {
  if (reducedMotion || progress01 >= 1) return Math.round(target);
  const u = Math.max(0, Math.min(1, progress01));
  const eased = 1 - Math.pow(1 - u, 3);
  return Math.round(target * eased);
}

export class MissionReportOverlay implements OverlayView {
  private disposers = new DisposerBag();
  private container: HTMLElement | null = null;
  private revealRafId: number | null = null;
  private controllerSurface: HTMLElement | null = null;
  private controllerFocus: HTMLButtonElement | null = null;
  private controllerDirectionHeld = false;
  private controllerArmed = false;
  private controllerInvoked = false;

  private supportsController(): boolean {
    return this.report.mode === 'ARCADE';
  }

  private clearControllerFocus(): void {
    this.controllerFocus?.classList.remove(REPORT_CONTROLLER_FOCUS);
    this.controllerFocus = null;
  }

  private readonly releaseControllerOnOtherInput = (event: Event): void => {
    if (event.isTrusted) this.clearControllerFocus();
  };

  private getControllerSurface(covered: boolean): HTMLElement | null {
    const container = this.container;
    if (!container || covered || !isVisible(container) || container.querySelector('details.report-lesson[open]')) return null;
    const doc = container.ownerDocument;
    const focused = doc.activeElement;
    if (focused?.matches('input') || isEditableEventTarget(focused)) return null;
    const modals = doc.querySelectorAll('[aria-modal="true"], dialog[open]');
    return Array.from(modals).some((modal) => modal !== container && isVisible(modal)) ? null : container;
  }

  handleGamepadSample(sample: GamepadSnapshot, covered: boolean): void {
    if (!this.supportsController() || this.controllerInvoked) return;
    const surface = sample.connected ? this.getControllerSurface(covered) : null;
    const baseline = sample.baseline || surface !== this.controllerSurface;
    this.controllerSurface = surface;
    if (!surface || baseline) {
      this.clearControllerFocus();
      this.controllerArmed = false;
    }

    const menu = readMenuGamepad(
      this.controllerDirectionHeld,
      baseline ? { ...sample, baseline: true } : sample,
      sample.backHeld || sample.backPressed,
    );
    this.controllerDirectionHeld = menu.directionHeld;
    if (!surface) return;
    // A and RT share the gameplay scrub level. Observe both released on this report before use.
    if (!sample.scrubHeld) this.controllerArmed = true;
    if (!this.controllerArmed || !menu.command || menu.command === 'back') return;

    const targets = Array.from(surface.querySelectorAll<HTMLButtonElement>(REPORT_CONTROLLER_TARGETS))
      .filter((button) => !button.matches(':disabled, [aria-disabled="true"]') && isVisible(button));
    const primary = targets.find((button) => button.id === pickReportPrimaryButtonId(this.report));
    const current = targets.find((button) => button === this.controllerFocus && button === button.ownerDocument.activeElement);
    if (menu.command === 'confirm' && current && isReachableReportButton(current)) {
      this.controllerInvoked = true;
      current.click();
      return;
    }

    let target = current ?? primary;
    if (menu.command === 'previous' || menu.command === 'next') {
      const index = targets.findIndex((button) => button === target);
      const offset = menu.command === 'previous' ? -1 : 1;
      target = targets[Math.min(targets.length - 1, Math.max(0, index + offset))];
      if (target === current) return;
    }
    if (!target) return;
    target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    if (!isReachableReportButton(target)) return;
    this.clearControllerFocus();
    this.controllerFocus = target;
    target.classList.add(REPORT_CONTROLLER_FOCUS);
    target.focus({ preventScroll: true });
  }

  /** Android Back button: closes an expanded lesson card first, otherwise returns to Hub. */
  handleBackPress(): boolean {
    if (!this.container) return false;
    const openLesson = this.container.querySelector<HTMLDetailsElement>('details.report-lesson[open]');
    if (openLesson) {
      openLesson.open = false;
      openLesson.querySelector<HTMLElement>('summary')?.focus();
    } else {
      this.callbacks.onReturnToHub();
    }
    return true;
  }

  private readonly keyHandler = (e: KeyboardEvent): void => {
    if (!this.container || isGraphicsFailureCardOpen()) return;
    this.releaseControllerOnOtherInput(e);
    if (e.key === 'Escape') {
      const openLesson = this.container.querySelector<HTMLDetailsElement>('details.report-lesson[open]');
      e.preventDefault();
      if (openLesson) {
        openLesson.open = false;
        openLesson.querySelector<HTMLElement>('summary')?.focus();
      } else {
        this.callbacks.onReturnToHub();
      }
      return;
    }
    if (e.key === 'Tab') {
      const items = Array.from(this.container.querySelectorAll<HTMLElement>(REPORT_FOCUSABLE_SEL));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (!active || !this.container.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  constructor(
    private readonly report: MissionReportData,
    private readonly callbacks: {
      onReturnToHub: () => void;
      onReplay: () => void;
      onNextDive: (worldId: string) => void;
      /** The 2-Minute Brush, offered after a win. */
      onBrush?: () => void;
      isMuted?: () => boolean;
      onToggleMute?: () => void;
      isReducedMotion?: () => boolean;
      bus?: EventBus;
    }
  ) {}

  private isReducedMotionActive(): boolean {
    if (this.callbacks.isReducedMotion?.()) return true;
    if (typeof document !== 'undefined' && document.documentElement.classList.contains('reduced-motion')) {
      return true;
    }
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return false;
  }

  private syncMuteUi(): void {
    const btn = this.container?.querySelector<HTMLButtonElement>('#btn-report-mute');
    if (!btn) return;
    const muted = this.callbacks.isMuted?.() ?? false;
    btn.innerHTML = muted ? SOUND_OFF_ICON_SVG : SOUND_ON_ICON_SVG;
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }

  mount(root: HTMLElement): void {
    this.controllerInvoked = false;
    this.container = document.createElement('div');
    this.container.className = 'hub-shell companion-hub mission-report-shell';
    root.appendChild(this.container);

    const { breakdown, won, mode } = this.report;
    const stop = bonusCityIndex(this.report.worldId);
    const journey = won && mode === 'ARCADE' && (stop >= 0 || this.report.campaignMastered);
    if (journey) this.container.classList.add('journey-report');
    const clears = this.report.journeyClears ?? [];
    const complete = journey && BONUS_CITIES.every(({ worldId }) => clears.includes(worldId));
    const invitation = this.report.campaignMastered && !complete;
    const nextLabel = this.report.nextWorldId && clears.includes(this.report.nextWorldId)
      ? 'Replay' : invitation ? 'Keep exploring' : 'Next World';
    const route = journey ? `<div class="journey-route${complete ? ' journey-complete' : ''}">
        <div class="journey-top">${hydraInsignia(clears)}
          <div><strong data-no-translate>HYDRA-II</strong>
            <span>${complete ? 'You found all three stories!' : invitation ? 'For the bold adventurer' : 'Explore the Dental Universe.'}</span>
          </div>
        </div>
        <ol>${BONUS_CITIES.map((city) => {
          const done = clears.includes(city.worldId);
          const next = city.worldId === this.report.nextWorldId;
          return `<li class="${done ? 'charted' : next ? 'up-next' : ''}">
            <b aria-hidden="true">${done ? '✓' : '◆'}</b>
            <span>${esc(city.city)}</span></li>`;
        }).join('')}</ol>
        ${invitation ? '<span>Zip through a new gap to gain up to 6% Surge.</span>' : ''}
      </div>` : '';
    const note = this.report.unlockedHistoryNoteId
      ? getHistoryNoteById(this.report.unlockedHistoryNoteId)
      : undefined;
    const dentalLesson = getWorldDentalLesson(this.report.worldId, mode);

    // In the card below, a word that sits beside numbers or beside another line gets its own
    // <span> ("Total Score:", "95% Clean", the field note's date). The page is translated piece by piece,
    // and a piece such as "Total Score: 8500" or "(95% Clean)" matches nothing in the language files.
    const headline = esc(buildReportHeadline(this.report));
    // A city finished: its name, big and gold, with "✓ Arch restored" and the host city under it
    // ("it should be like hey wow you did it": the owner, 28 November).
    const worldTitle = this.report.worldTitle;
    const restored =
      won && mode === 'ARCADE' && worldTitle
        ? reportRestoredWords(uiTranslator.t(`ARCH RESTORED • ${uiTranslator.t(worldTitle).toUpperCase()}`))
        : '';
    const cityHero =
      won && mode === 'ARCADE' && worldTitle
        ? `<div id="report-city" class="report-city-hero${this.isReducedMotionActive() ? '' : ' report-city-pop'}" role="heading" aria-level="1">
            <div class="report-city-name" data-no-translate>${esc(uiTranslator.t(worldTitle))}</div>
            <div class="report-city-under">
              <span class="report-city-badge" data-no-translate><span aria-hidden="true">✓</span> ${esc(restored)}</span>${
                this.report.hostCityLabel
                  ? `<span class="report-city-place" data-no-translate>${esc(uiTranslator.t(this.report.hostCityLabel))}</span>`
                  : ''
              }
            </div>
          </div>`
        : '';
    const discovery = note
              ? `<details id="report-field-note" class="report-lesson" open>
                  <summary>📜 Field note unlocked: ${esc(note.title)}</summary>
                  <div class="report-lesson-body">
                    <div style="font-size:0.7rem;color:#38bdf8;font-weight:700;">${stop >= 0 ? '' : `<span>${esc(note.yearLabel)}</span> • `}<span>${esc(dentalLesson.focusTeethBadge)}</span></div>
                    <div style="font-size:0.76rem;color:#cbd5e1;margin-top:3px;">${esc(note.summary)}</div>
                  </div>
                </details>`
              : `<details id="report-dental-lesson" class="report-lesson"${journey ? ' open' : ''}>
                  <summary>🦷 Dental pearl: ${esc(dentalLesson.headline)}</summary>
                  <div class="report-lesson-body">
                    <div style="font-size:0.7rem;color:#5eead4;font-weight:700;">${esc(dentalLesson.focusTeethBadge)}</div>
                    <div style="font-size:0.75rem;color:#cbd5e1;line-height:1.36;margin-top:3px;">${esc(dentalLesson.lesson)}</div>
                  </div>
                </details>`;
    const upgrades = this.report.unlockedUpgradeNames ?? [];
    const nextDive =
      won && mode === 'ARCADE' && this.report.nextWorldId && this.report.nextWorldTitle
        ? `<button type="button" id="btn-report-next" class="btn btn-primary" style="grid-column:1 / -1;"><span>${nextLabel}</span>${
            this.report.nextCityName ? ` <span aria-hidden="true">·</span> <span>${esc(this.report.nextCityName)}</span>` : ''
          } <span aria-hidden="true">→</span></button>`
        : '';
    // "Either brush or go to the next city" (the owner, 17 December): Home's brush button, its first
    // line only, after any win.
    const brushLines = homeBrushLabelLines(uiTranslator.t(this.report.brushLabel ?? ''));
    const brush =
      won && this.callbacks.onBrush && brushLines.headline
        ? `<button type="button" id="btn-report-brush" class="btn" data-no-translate style="grid-column:1 / -1;" aria-label="${esc(
            brushResultParts(brushLines.headline).headline
          )}">${esc(brushLines.headline)}</button>`
        : '';

    const gradeLabel =
      breakdown.grade === 'FLUORAPATITE_GOLD' ? '★ FLUORIDE GOLD' : `GRADE ${breakdown.grade}`;
    const muted = this.callbacks.isMuted?.() ?? false;
    const reduced = this.isReducedMotionActive();
    const revealCls = reduced ? '' : ' report-grade-reveal';

    this.container.innerHTML = `
      <div class="hub-top-bar glass-card ui-interactive row-between">
        <strong style="color:#5eead4;font-size:0.86rem;">🦷 CLINICAL MISSION REPORT</strong>
        <div class="row-wrap" style="flex-wrap:nowrap;">
          <span id="report-grade-pill" class="pill-badge report-grade-pill grade-${esc(breakdown.grade)}${revealCls}" style="border-color:#fbbf24;color:#fde68a;">${gradeLabel}</span>
          <button
            type="button"
            id="btn-report-mute"
            class="btn btn-sm btn-icon"
            aria-label="${muteButtonLabel(currentLegendContext())}"
            aria-pressed="${muted ? 'true' : 'false'}"
            title="${muteButtonLabel(currentLegendContext())}"
          >${muted ? SOUND_OFF_ICON_SVG : SOUND_ON_ICON_SVG}</button>
        </div>
      </div>

      <div class="cosmic-card glass-card ui-interactive report-flex-card">
        <div class="report-scroll-body">
          ${cityHero}
          ${route}
          ${journey && stop >= 0 ? discovery : ''}
          <h2 id="report-headline" tabindex="-1" style="margin:0 0 6px 0;font-size:1.1rem;color:#fff;">${headline}</h2>
          ${
            this.report.newBest
              ? '<div class="row-wrap" style="margin-bottom:6px;"><span id="pill-new-best" class="pill-badge" style="border-color:#fbbf24;color:#fde68a;">🏆 NEW BEST SCORE!</span></div>'
              : ''
          }
          ${
            this.report.campaignMastered
              ? '<div id="badge-campaign-mastery" class="pill-badge" style="border-color:#5eead4;color:#99f6e4;margin-bottom:6px;display:inline-block;">🛰️ ALL 5 WORLDS CLEAN - You did it!</div>'
              : ''
          }
          ${
            upgrades.length
              ? `<div id="report-upgrades" style="background:rgba(4,16,28,0.78);border:1px solid rgba(251,191,36,0.4);border-radius:10px;padding:7px 10px;margin-bottom:8px;font-size:0.76rem;color:#fde68a;">🔧 New Lab Upgrade: <strong>${upgrades.map(esc).join(', ')}</strong>, ready in the Bio-Actuator Lab!</div>`
              : ''
          }

          <div class="shield-grid report-pillars" style="margin:8px 0;">
            <div class="mini-meter">
              <div class="mini-meter-label"><span>Surface Restoration</span></div>
              <strong id="report-pts-restoration" class="report-num" style="font-size:0.84rem;color:#5eead4;">${sampleScoreReveal(breakdown.restorationPts, 0, reduced)}</strong>
            </div>
            <div class="mini-meter">
              <div class="mini-meter-label"><span>Gentle Brushing & Combos</span></div>
              <strong id="report-pts-technique" class="report-num" style="font-size:0.84rem;color:#38bdf8;">${sampleScoreReveal(breakdown.techniquePts, 0, reduced)}</strong>
            </div>
            <div class="mini-meter">
              <div class="mini-meter-label"><span>Helper Germs (${breakdown.sitesRestored}/${breakdown.sitesTotal})</span></div>
              <strong id="report-pts-ecology" class="report-num" style="font-size:0.84rem;color:#34d399;">${sampleScoreReveal(breakdown.ecologyPts, 0, reduced)}</strong>
            </div>
            <div class="mini-meter">
              <div class="mini-meter-label"><span>Par Time (${formatClock(breakdown.elapsedSec)})</span></div>
              <strong id="report-pts-partime" class="report-num" style="font-size:0.84rem;color:#fbbf24;">${sampleScoreReveal(breakdown.parTimePts, 0, reduced)}</strong>
            </div>
          </div>

          <div class="row-between" style="font-size:0.8rem;margin-bottom:8px;">
            <span>Total Score: <strong id="report-total-score" class="report-num">${sampleScoreReveal(breakdown.totalScore, 0, reduced)}</strong> (<span>${breakdown.cleanlinessPct}% Clean</span>)</span>
            <span style="color:#99f6e4;font-weight:700;">
              ✦ +${mode === 'PULP_RESCUE' ? this.report.bonusRescueIons : breakdown.ionsEarned} Fluoride Ions
            </span>
          </div>

          ${journey && stop >= 0 ? '' : discovery}

          <div id="report-charity-cta" class="charity-cta-strip">
            <span class="charity-cta-copy">
              💛 <strong>Enjoyed MouthLife?</strong> Help fund free 501(c)(3) dental relief through <strong>${esc(SMILE_ON_U_CHARITY.name)}</strong>.
            </span>
            <div class="row-wrap">
              <a
                id="lnk-report-donate"
                class="btn btn-sm btn-charity-pill"
                href="${esc(SMILE_ON_U_CHARITY.donateUrl)}"
                target="_blank"
                rel="noopener noreferrer"
              >💛 Donate ↗</a>
              <a
                id="lnk-report-site"
                class="btn btn-sm"
                href="${esc(SMILE_ON_U_CHARITY.websiteUrl)}"
                target="_blank"
                rel="noopener noreferrer"
              >SmileOnU.org ↗</a>
            </div>
          </div>
        </div>

        <div class="hub-actions-primary report-sticky-actions">
          <button type="button" id="btn-report-hub" class="btn btn-home" aria-label="Home">${HOME_ICON_SVG}<span>Home</span></button>
          <button type="button" id="btn-report-replay" class="btn"><span aria-hidden="true">↺</span> <span>Replay</span></button>
          ${nextDive}
          ${brush}
        </div>
      </div>
    `;

    this.container.querySelector('#btn-report-mute')?.addEventListener('click', () => {
      this.callbacks.onToggleMute?.();
      this.syncMuteUi();
    });
    if (this.callbacks.bus) {
      this.disposers.add(this.callbacks.bus.on('audio:changed', () => this.syncMuteUi()));
    }
    this.container
      .querySelector('#btn-report-hub')
      ?.addEventListener('click', () => this.callbacks.onReturnToHub());
    this.container.querySelector('#btn-report-next')?.addEventListener('click', () => {
      if (this.report.nextWorldId) this.callbacks.onNextDive(this.report.nextWorldId);
    });
    this.container.querySelector('#btn-report-brush')?.addEventListener('click', () => this.callbacks.onBrush?.());
    this.container
      .querySelector('#btn-report-replay')
      ?.addEventListener('click', () => this.callbacks.onReplay());

    window.addEventListener('keydown', this.keyHandler);
    if (this.supportsController()) {
      this.container.addEventListener('click', this.releaseControllerOnOtherInput, true);
      window.addEventListener('pointerdown', this.releaseControllerOnOtherInput, true);
    }

    if (!reduced && typeof requestAnimationFrame === 'function') {
      this.startScoreReveal(breakdown);
    }

    requestAnimationFrame(() => {
      if (this.controllerFocus) return;
      const primary = this.container?.querySelector<HTMLElement>(`#${pickReportPrimaryButtonId(this.report)}`);
      const button = primary?.getBoundingClientRect();
      const card = this.container?.querySelector('.cosmic-card')?.getBoundingClientRect();
      const primaryVisible = button && card && button.top >= card.top && button.bottom <= card.bottom;
      const target = primaryVisible ? primary : this.container?.querySelector<HTMLElement>('#report-headline');
      target?.focus({ preventScroll: true });
    });
  }

  private startScoreReveal(breakdown: ScoreBreakdown): void {
    const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const restEl = this.container?.querySelector<HTMLElement>('#report-pts-restoration');
    const techEl = this.container?.querySelector<HTMLElement>('#report-pts-technique');
    const ecoEl = this.container?.querySelector<HTMLElement>('#report-pts-ecology');
    const parEl = this.container?.querySelector<HTMLElement>('#report-pts-partime');
    const totEl = this.container?.querySelector<HTMLElement>('#report-total-score');

    const step = (nowMs: number) => {
      if (!this.container) return;
      const reducedNow = this.isReducedMotionActive();
      const progress = Math.min(1, Math.max(0, (nowMs - startMs) / REPORT_REVEAL_MS));
      if (restEl) restEl.textContent = String(sampleScoreReveal(breakdown.restorationPts, progress, reducedNow));
      if (techEl) techEl.textContent = String(sampleScoreReveal(breakdown.techniquePts, progress, reducedNow));
      if (ecoEl) ecoEl.textContent = String(sampleScoreReveal(breakdown.ecologyPts, progress, reducedNow));
      if (parEl) parEl.textContent = String(sampleScoreReveal(breakdown.parTimePts, progress, reducedNow));
      if (totEl) totEl.textContent = String(sampleScoreReveal(breakdown.totalScore, progress, reducedNow));
      if (progress < 1 && !reducedNow) {
        this.revealRafId = requestAnimationFrame(step);
      } else {
        this.revealRafId = null;
      }
    };
    this.revealRafId = requestAnimationFrame(step);
  }

  dispose(): void {
    window.removeEventListener('keydown', this.keyHandler);
    window.removeEventListener('pointerdown', this.releaseControllerOnOtherInput, true);
    this.clearControllerFocus();
    this.controllerSurface = null;
    this.controllerDirectionHeld = false;
    this.controllerArmed = false;
    if (this.revealRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.revealRafId);
      this.revealRafId = null;
    }
    this.disposers.disposeAll();
    this.container?.remove();
    this.container = null;
  }
}
