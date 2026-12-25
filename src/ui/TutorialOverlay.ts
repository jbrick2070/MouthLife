import {
  TUTORIAL_COPY,
  TUTORIAL_PAGES,
  tutorialButtonCaps,
  tutorialControlsFor,
  tutorialPageIndex,
  type TutorialButtonAction,
  type TutorialInputScheme,
  type TutorialPage,
  type TutorialPageId,
} from '../config/tutorial';
import type { ScrubMode } from '../engine/controls/controlBindings';
import { fillLabels } from '../engine/controls/controlLegend';
import { padGlyph } from '../engine/controls/padGlyphs';
import type { GamepadSnapshot } from '../engine/GamepadInput';
import { readMenuGamepad } from '../engine/pauseMenuGamepad';
import { uiTranslator } from '../i18n/uiTranslator';
import { currentLegendContext, type LegendContext, tutorialKeycaps, webScrubMode, webSwapSticks } from './controlLabels';
import { isCompactViewport, isEditableEventTarget } from './hudHelpers';
import { fivePointStarPath, FLOSS_ICON_SVG, PAUSE_ICON_SVG, SCAN_ICON_SVG, SURGE_ICON_SVG } from './homeIcon';

/**
 * The How to Play guide: one card at a time.
 *
 * Most cards show real pictures of the game, photographed from the running game and played one
 * after another like a flipbook (`src/assets/guide/`). Two cards are field guides: a real close-up
 * of each thing on the tooth, its name, and what to do about it. One card shows the controls for
 * the device in use. Tapping a flipbook plays it again with that control's own game sound, and
 * Reduced Motion holds every picture still.
 */
export interface TutorialOverlayOptions {
  scheme: TutorialInputScheme;
  startPageId?: TutorialPageId;
  /** Only the automatically opened guide can complete a pending Dive with a controller. */
  firstDive?: boolean;
  /**
   * The guide the Controls screen opened over a paused dive: left and right turn the cards, A presses
   * the focused button (Next), B or Start closes. Other guides opened by hand leave the controller alone.
   */
  controllerPages?: boolean;
  /** Called once when the guide closes, by Done, Skip, Escape or a tap outside. */
  onClose: () => void;
  /** The player tapped a demo: play the matching game sound. */
  onDemoSound?: (pageId: TutorialPageId) => void;
  onUiTap?: () => void;
  /** "See all controls" (2.2g-d): close the guide and open the Controls screen. */
  onSeeAllControls?: () => void;
}

const FOCUSABLE_SEL = 'button:not([disabled]), [tabindex]:not([tabindex="-1"])';
const CONTROLLER_TARGETS = '#btn-tutorial-skip, #btn-tutorial-controls, #btn-tutorial-back, #btn-tutorial-next';
const CONTROLLER_FOCUS = 'controller-tutorial-focus';
const CONTROLLER_READ_STEP = 0.60;
const DIALOG_SEL = '[role="dialog"][aria-modal="true"], dialog[open]';
const CUE_SHOWN = '←→ Choose · ↑↓ Read · {0} Focus / Select';
const CUE_SPOKEN = 'Use Left and Right to choose a button and Up and Down to scroll. Press {0} to focus Next or Done, or to activate the button you chose.';

function isVisible(element: Element): boolean {
  return element.isConnected && !element.closest('[hidden], [inert], [aria-hidden="true"]')
    && element.getClientRects().length > 0
    && element.ownerDocument.defaultView?.getComputedStyle(element).visibility === 'visible';
}

function controllerTargetIsUnobscured(button: HTMLButtonElement): boolean {
  const box = button.getBoundingClientRect();
  const hit = button.ownerDocument.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return box.width > 0 && box.height > 0 && button.contains(hit);
}

/** Picture name (no extension) to the address the page can load it from. */
const IMAGE_URLS: Record<string, string> = (() => {
  const found = import.meta.glob('../assets/guide/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<
    string,
    string
  >;
  const byName: Record<string, string> = {};
  for (const [path, url] of Object.entries(found)) {
    const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.jpg$/, '');
    byName[name] = url;
  }
  return byName;
})();

/** Every guide picture's address, so the offline app can fetch them all ahead of time. */
export function allTutorialImageUrls(): string[] {
  return Object.values(IMAGE_URLS);
}

export function tutorialImageUrl(name: string): string | undefined {
  return IMAGE_URLS[name];
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// ---------------------------------------------------------------- pictures

/** Real game frames stacked on top of each other; CSS shows them in turn. */
function flipbookHtml(frames: readonly string[]): string {
  const n = Math.min(frames.length, 3);
  // With motion off, the middle frame is the one that shows the action itself.
  const still = n >= 3 ? 1 : n - 1;
  const imgs = frames
    .slice(0, n)
    .map((name, i) => {
      const url = tutorialImageUrl(name) ?? '';
      return `<img class="tut-frame tut-frame-${i + 1}${i === still ? ' tut-still' : ''}" src="${escapeHtml(url)}" alt="" draggable="false" decoding="async">`;
    })
    .join('');
  return `<span class="tut-flipbook tut-flip-${n}">${imgs}</span>`;
}

const SPARKLE = fivePointStarPath(0, 0, 7);

function sparkle(x: number, y: number, n: number, scale = 1): string {
  return `<g transform="translate(${x} ${y}) scale(${scale})"><path class="tut-sparkle tut-sparkle-${n}" d="${SPARKLE}"/></g>`;
}

/** The closing card's tooth: a molar on two tapered roots (the widget's tooth, scaled to the card). */
const READY_TOOTH =
  'M160 43.84C179.84 26.48 204.64 28.96 213.32 51.28C222 71.12 207.12 86 197.2 100.88C192.24 118.24 189.76 143.04 179.84 143.04C169.92 143.04 169.92 105.84 160 105.84C150.08 105.84 150.08 143.04 140.16 143.04C130.24 143.04 127.76 118.24 122.8 100.88C112.88 86 98 71.12 106.68 51.28C115.36 28.96 140.16 26.48 160 43.84Z';

/** The closing card is the one drawing: a happy tooth, and the ? that brings the guide back. */
function readySceneSvg(): string {
  return `<svg class="tut-scene tut-scene-ready" viewBox="0 0 320 180" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="tut-ready-enamel" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#f4fbff"/><stop offset="0.5" stop-color="#e6eff6"/><stop offset="1" stop-color="#a9c0d2"/>
      </linearGradient>
      <radialGradient id="tut-ready-shade" gradientUnits="userSpaceOnUse" cx="160" cy="80" r="77">
        <stop offset="0.45" stop-color="#466987" stop-opacity="0"/><stop offset="1" stop-color="#466987" stop-opacity="0.38"/>
      </radialGradient>
    </defs>
    <path class="tut-tooth" d="${READY_TOOTH}"/>
    <path class="tut-tooth-shade" d="${READY_TOOTH}"/>
    <circle class="tut-eye" cx="143" cy="68" r="4.5"/>
    <circle class="tut-eye" cx="177" cy="68" r="4.5"/>
    <path class="tut-smile" d="M144 84 Q160 98 176 84"/>
    ${sparkle(84, 50, 1, 1.3)}${sparkle(238, 112, 2, 1.1)}${sparkle(92, 124, 3, 0.9)}
    <g class="tut-help-badge"><circle cx="240" cy="44" r="17"/><text x="240" y="52" text-anchor="middle">?</text></g>
  </svg>`;
}

/** What fills the picture area of a flipbook or drawing card. */
export function buildTutorialStageHtml(page: TutorialPage): string {
  return page.frames.length > 0 ? flipbookHtml(page.frames) : readySceneSvg();
}

// ---------------------------------------------------------------- field guides and controls

/** Keycaps carry labels already translated (key names) or not words at all (letters, button names). */
function keycapsHtml(keys: readonly string[]): string {
  return keys.map((k) => `<kbd class="tutorial-key" data-no-translate>${escapeHtml(k)}</kbd>`).join('');
}

/** A small copy of the real on-screen button, for players who tap or click (also the Controls screen's picture). */
export function tutorialButtonReplicaHtml(action: TutorialButtonAction): string {
  if (action === 'move') return '<span class="tut-btn tut-btn-pad"><span class="tut-btn-knob"></span></span>';
  if (action === 'floss') return `<span class="tut-btn tut-btn-floss">${FLOSS_ICON_SVG}</span>`;
  if (action === 'surge') return `<span class="tut-btn tut-btn-pill">${SURGE_ICON_SVG}</span>`;
  if (action === 'scan') return `<span class="tut-btn tut-btn-pill">${SCAN_ICON_SVG}</span>`;
  return `<span class="tut-btn tut-btn-pill tut-btn-pause">${PAUSE_ICON_SVG}</span>`;
}

/**
 * The links to the Controls screen (2.2g-d, §2.13): "See all controls" on the buttons card and the
 * closing card when the opener can show the screen, and the closing card's last line.
 */
export function tutorialControlsLinkHtml(pageId: TutorialPageId, canOpenControls: boolean): string {
  if (pageId !== 'buttons' && pageId !== 'ready') return '';
  const button = canOpenControls
    ? `<button type="button" id="btn-tutorial-controls" class="btn btn-sm tutorial-controls-link">${TUTORIAL_COPY.seeAllControls}</button>`
    : '';
  const line = pageId === 'ready' ? `<p class="tutorial-change-line">${TUTORIAL_COPY.changeControlsAnyTime}</p>` : '';
  return button || line ? `<div class="tutorial-controls-links">${button}${line}</div>` : '';
}

function rowsHtml(page: TutorialPage, scheme: TutorialInputScheme, legend: LegendContext, scrubMode: ScrubMode, swapSticks: boolean): string {
  if (page.buttonRows) {
    const keyed = scheme === 'keys' || scheme === 'pad' ? scheme : null;
    return page.buttonRows
      .map((row) => {
        const picture = keyed
          ? `<span class="tutorial-row-keys">${keycapsHtml(tutorialKeycaps(tutorialButtonCaps(row.action, scrubMode), keyed, legend, swapSticks))}</span>`
          : `<span class="tutorial-row-pic">${tutorialButtonReplicaHtml(row.action)}</span>`;
        return `<li class="tutorial-row${keyed ? ' tutorial-row-keyed' : ''}">${picture}<span class="tutorial-row-text"><strong>${escapeHtml(row.name)}</strong><span>${escapeHtml(row.tip)}</span></span></li>`;
      })
      .join('');
  }
  return (page.rows ?? [])
    .map((row) => {
      const url = tutorialImageUrl(row.image) ?? '';
      return `<li class="tutorial-row"><span class="tutorial-row-pic"><img class="tutorial-thumb" src="${escapeHtml(url)}" alt="" draggable="false" decoding="async"></span><span class="tutorial-row-text"><strong>${escapeHtml(row.name)}</strong><span>${escapeHtml(row.tip)}</span></span></li>`;
    })
    .join('');
}

/** True for the cards that are a list (field guides, controls) rather than one big picture. */
export function isTutorialListPage(page: TutorialPage): boolean {
  return Boolean(page.rows || page.buttonRows);
}

/**
 * The keys and buttons come from `legend` (2.3c), by default the page's live table, layout and
 * controller; the move row follows `scrubMode`, the mode in force for the scheme's class (DESIGN-212 G1),
 * and the controller's move keycap `swapSticks`, which the caller passes (F5.4).
 */
export function buildTutorialRowsHtml(
  page: TutorialPage,
  scheme: TutorialInputScheme,
  scrubMode: ScrubMode,
  swapSticks: boolean,
  legend: LegendContext = currentLegendContext(),
): string {
  return rowsHtml(page, scheme, legend, scrubMode, swapSticks);
}

/**
 * A picture card's hints as drawn: each with its keycaps on the keyboard and controller guides
 * (2.3c; none on touch and mouse). An optional hint whose keycaps come back empty is left out
 * (DESIGN-212 G1: the controller's Auto-scrub on/off with nothing bound to it).
 * Native twin: `TutorialGuide.drawnHints(for:scheme:scrubMode:swapSticks:_:)`.
 */
export function tutorialHintsDrawn(
  page: TutorialPage,
  scheme: TutorialInputScheme,
  scrubMode: ScrubMode,
  swapSticks: boolean,
  legend: LegendContext,
): { keys: string[]; label: string }[] {
  return tutorialControlsFor(page, scheme, scrubMode)
    .map((h) => ({ h, keys: scheme === 'keys' || scheme === 'pad' ? tutorialKeycaps(h.caps ?? [], scheme, legend, swapSticks) : [] }))
    .filter(({ h, keys }) => !(h.optional && keys.length === 0))
    .map(({ h, keys }) => ({ keys, label: h.label }));
}

/** The first-Dive guide's controller cue, naming the confirm button as this controller prints it. */
function controllerCueHtml(): string {
  const confirm = padGlyph(currentLegendContext().family, 0);
  const line = (english: string, name: string): string =>
    escapeHtml(fillLabels(uiTranslator.t(english), [uiTranslator.t(name)]));
  return `<span aria-hidden="true">${line(CUE_SHOWN, confirm?.label ?? '')}</span><span class="sr-only">${line(CUE_SPOKEN, confirm?.spoken ?? '')}</span>`;
}

// ---------------------------------------------------------------- the guide itself

export class TutorialOverlay {
  private backdrop: HTMLElement | null = null;
  private pageIdx: number;
  private closed = false;
  private swipeStart: { x: number; y: number; id: number } | null = null;
  private returnFocusTo: HTMLElement | null = null;
  private controllerFocus: HTMLButtonElement | null = null;
  private controllerSheet: HTMLElement | null = null;
  private controllerDirectionHeld = false;
  private controllerMode = false;
  private releaseCueLanguage: (() => void) | null = null;
  /** Dialogs that were already on the page under this guide (the pause sheet): they do not cover it. */
  private dialogsBeneath: ReadonlySet<Element> = new Set();
  /** A swipe that ends on the demo must not also count as a tap on it. */
  private ignoreDemoTapUntil = 0;

  private keyHandler = (e: KeyboardEvent): void => {
    if (!this.backdrop) return;
    this.releaseControllerOnOtherInput(e);
    if (e.isTrusted && ['Escape', 'ArrowRight', 'ArrowLeft', 'Tab', 'Enter', ' '].includes(e.key)) {
      this.setControllerMode(false);
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      this.go(1);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      this.go(-1);
    } else if (e.key === 'Tab') {
      const items = Array.from(this.backdrop.querySelectorAll<HTMLElement>(FOCUSABLE_SEL));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = !!active && this.backdrop.contains(active);
      if (e.shiftKey && (!inside || active === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!inside || active === last)) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  constructor(private readonly opts: TutorialOverlayOptions) {
    this.pageIdx = opts.startPageId ? tutorialPageIndex(opts.startPageId) : 0;
  }

  private get takesController(): boolean {
    return Boolean(this.opts.firstDive || this.opts.controllerPages);
  }

  isOpen(): boolean {
    return this.backdrop !== null;
  }

  private clearControllerFocus(): void {
    this.controllerFocus?.classList.remove(CONTROLLER_FOCUS);
    this.controllerFocus = null;
  }

  private ringForController(button: HTMLButtonElement | null): void {
    this.clearControllerFocus();
    this.controllerFocus = button;
    button?.classList.add(CONTROLLER_FOCUS);
  }

  private releaseControllerOnOtherInput = (event: Event): void => {
    if (event.isTrusted) this.clearControllerFocus();
  };

  private readonly leaveControllerModeOnClick = (event: Event): void => {
    if (event.isTrusted) this.setControllerMode(false);
  };

  private setControllerMode(active: boolean): void {
    if (this.controllerMode === active) return;
    this.controllerMode = active;
    this.updateControllerCue();
  }

  private readonly updateControllerCue = (): void => {
    const sheet = this.backdrop?.querySelector<HTMLElement>('.tutorial-sheet');
    const cue = sheet?.querySelector<HTMLElement>('.tutorial-controller-cue');
    const viewport = sheet?.ownerDocument.defaultView;
    if (!sheet || !cue || !viewport) return;
    cue.innerHTML = controllerCueHtml();
    const top = sheet.scrollTop;
    // Measure the card alone. A cue must never be the reason the card starts overflowing.
    cue.hidden = true;
    cue.hidden = !this.controllerMode || !isCompactViewport(viewport.innerWidth, viewport.innerHeight)
      || sheet.scrollHeight <= sheet.clientHeight;
    if (sheet.scrollTop !== top) sheet.scrollTop = top;
  };

  private getControllerSheet(covered: boolean): HTMLElement | null {
    const sheet = this.backdrop?.querySelector<HTMLElement>('.tutorial-sheet');
    if (!sheet || covered || !isVisible(sheet)) return null;
    const doc = sheet.ownerDocument;
    const focused = doc.activeElement;
    if (focused?.matches('input') || isEditableEventTarget(focused)) return null;
    return Array.from(doc.querySelectorAll(DIALOG_SEL))
      .some((dialog) => dialog !== sheet && !this.dialogsBeneath.has(dialog) && isVisible(dialog)) ? null : sheet;
  }

  handleGamepadSample(sample: GamepadSnapshot, covered: boolean): void {
    if (!this.takesController) return;
    const paging = !this.opts.firstDive;
    const sheet = sample.connected ? this.getControllerSheet(covered) : null;
    const changed = sheet !== this.controllerSheet;
    this.controllerSheet = sheet;
    if (!sheet || sample.baseline) this.clearControllerFocus();

    // A guide opening, a replaced card or an uncovered guide eats the first sample.
    // First Dive: B is inert even when held with A, since closing that guide would start the Dive.
    const menu = readMenuGamepad(
      this.controllerDirectionHeld,
      changed ? { ...sample, baseline: true } : sample,
      paging ? sample.backPressed || sample.pausePressed : sample.backHeld || sample.backPressed,
    );
    this.controllerDirectionHeld = menu.directionHeld;
    if (!sheet || !menu.command) return;
    if (menu.command === 'back') {
      if (paging) this.close();
      return;
    }
    this.setControllerMode(true);
    if (menu.axis === 'vertical') {
      const extent = sheet.scrollHeight - sheet.clientHeight;
      if (extent <= 0) return;
      const step = Math.round(sheet.clientHeight * CONTROLLER_READ_STEP) * (menu.command === 'previous' ? -1 : 1);
      this.clearControllerFocus();
      sheet.scrollTo({ top: Math.min(extent, Math.max(0, sheet.scrollTop + step)), behavior: 'instant' });
      return;
    }
    if (paging && menu.command !== 'confirm') {
      // Ring Next on the card that follows (render keeps a ring the controller already owns).
      this.ringForController(sheet.querySelector<HTMLButtonElement>('#btn-tutorial-next'));
      this.go(menu.command === 'previous' ? -1 : 1);
      return;
    }

    const targets = Array.from(sheet.querySelectorAll<HTMLButtonElement>(CONTROLLER_TARGETS))
      .filter((button) => !button.matches(':disabled, [aria-disabled="true"]') && isVisible(button));
    const primary = targets.find((button) => button.id === 'btn-tutorial-next');
    // The pause guide presses what has focus (Next, as each card opens); the first Dive asks for a
    // visible choice first, so that a single A cannot start the Dive.
    const current = targets.find((button) =>
      (paging || button === this.controllerFocus) && button === button.ownerDocument.activeElement);
    if (menu.command === 'confirm' && current && controllerTargetIsUnobscured(current)) {
      if (paging) this.ringForController(current);
      current.click();
      return;
    }

    let target = primary;
    if (menu.command === 'previous' || menu.command === 'next') {
      const index = targets.findIndex((button) => button === (current ?? primary));
      const offset = menu.command === 'previous' ? -1 : 1;
      target = targets[Math.min(targets.length - 1, Math.max(0, index + offset))];
      if (target === current) return;
    }
    if (!target) return;
    target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    if (!controllerTargetIsUnobscured(target)) return;
    this.ringForController(target);
    target.focus({ preventScroll: true });
  }

  mount(root: HTMLElement): void {
    if (this.backdrop) return;
    this.returnFocusTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'modal-backdrop tutorial-backdrop';
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });
    if (this.opts.controllerPages) this.dialogsBeneath = new Set(document.querySelectorAll(DIALOG_SEL));
    if (this.takesController) {
      this.backdrop.addEventListener('click', this.releaseControllerOnOtherInput, true);
      // Let the trusted click finish targeting and reach its action before changing the layout.
      this.backdrop.addEventListener('click', this.leaveControllerModeOnClick);
      this.backdrop.addEventListener('wheel', this.releaseControllerOnOtherInput, { capture: true, passive: true });
      window.addEventListener('pointerdown', this.releaseControllerOnOtherInput, true);
      window.addEventListener('resize', this.updateControllerCue);
      this.releaseCueLanguage = uiTranslator.onLanguageChange(this.updateControllerCue);
    }
    root.appendChild(this.backdrop);
    window.addEventListener('keydown', this.keyHandler, true);
    this.render();
  }

  /** Remove the guide without calling onClose (the screen under it is going away). */
  dispose(): void {
    window.removeEventListener('keydown', this.keyHandler, true);
    if (this.takesController) {
      window.removeEventListener('pointerdown', this.releaseControllerOnOtherInput, true);
      window.removeEventListener('resize', this.updateControllerCue);
      this.releaseCueLanguage?.();
      this.releaseCueLanguage = null;
    }
    this.clearControllerFocus();
    this.controllerSheet = null;
    this.controllerDirectionHeld = false;
    this.controllerMode = false;
    this.backdrop?.remove();
    this.backdrop = null;
  }

  /** Closes the guide and runs its onClose callback (used by Android's Back button). */
  requestClose(): void {
    this.close();
  }

  private close(): void {
    if (this.closed) return;
    this.closed = true;
    const back = this.returnFocusTo;
    this.dispose();
    this.opts.onClose();
    if (back?.isConnected) back.focus({ preventScroll: true });
  }

  private go(delta: number): void {
    const next = this.pageIdx + delta;
    if (next < 0) return;
    if (next >= TUTORIAL_PAGES.length) {
      this.close();
      return;
    }
    this.pageIdx = next;
    this.opts.onUiTap?.();
    this.render();
  }

  private replayDemo(): void {
    const stage = this.backdrop?.querySelector<HTMLElement>('#tutorial-stage');
    if (!stage || performance.now() < this.ignoreDemoTapUntil) return;
    const page = TUTORIAL_PAGES[this.pageIdx];
    // A fresh copy of the pictures starts the flipbook from its first frame.
    stage.innerHTML = buildTutorialStageHtml(page);
    this.opts.onDemoSound?.(page.id);
  }

  private render(): void {
    if (!this.backdrop) return;
    const controllerOwned = !!this.controllerFocus;
    this.clearControllerFocus();
    const page = TUTORIAL_PAGES[this.pageIdx];
    const isFirst = this.pageIdx === 0;
    const isLast = this.pageIdx === TUTORIAL_PAGES.length - 1;
    const isList = isTutorialListPage(page);
    const legend = currentLegendContext();
    // DESIGN-212 G1: the scrub mode in force for this scheme's class, read with the table.
    const scrubMode = webScrubMode(this.opts.scheme);
    // F5.4: the stored Swap sticks, read once and passed to every keycap.
    const swapSticks = webSwapSticks();

    const hintsHtml = tutorialHintsDrawn(page, this.opts.scheme, scrubMode, swapSticks, legend)
      .map((h) => `<span class="tutorial-hint">${keycapsHtml(h.keys)}<span>${escapeHtml(h.label)}</span></span>`)
      .join('');

    const dotsHtml = TUTORIAL_PAGES.map(
      (_, i) => `<span class="tutorial-dot${i === this.pageIdx ? ' active' : ''}"></span>`
    ).join('');

    const pictureHtml = isList
      ? `<ul class="tutorial-rows">${rowsHtml(page, this.opts.scheme, legend, scrubMode, swapSticks)}</ul>`
      : `<button type="button" id="tutorial-stage" class="tutorial-stage" aria-label="${TUTORIAL_COPY.replayDemo}">
          ${buildTutorialStageHtml(page)}
        </button>`;

    this.backdrop.innerHTML = `
      <div class="tutorial-sheet${isList ? ' tutorial-sheet-list' : ''}" role="dialog" aria-modal="true" aria-labelledby="tutorial-title" aria-describedby="tutorial-body">
        <div class="tutorial-top">
          <span class="tutorial-count" aria-hidden="true">${this.pageIdx + 1} / ${TUTORIAL_PAGES.length}</span>
          ${isLast ? '' : `<button type="button" id="btn-tutorial-skip" class="tutorial-skip">${TUTORIAL_COPY.skip}</button>`}
          ${this.opts.firstDive ? `<p class="tutorial-controller-cue" data-no-translate hidden>${controllerCueHtml()}
          </p>` : ''}
        </div>
        ${isList ? '' : pictureHtml}
        <div class="tutorial-copy" aria-live="polite">
          <h2 id="tutorial-title" class="tutorial-title">${escapeHtml(page.title)}</h2>
          <p id="tutorial-body" class="tutorial-body">${escapeHtml(page.body)}</p>
          ${isList ? '' : `<div class="tutorial-hints">${hintsHtml}</div>`}
          ${tutorialControlsLinkHtml(page.id, Boolean(this.opts.onSeeAllControls))}
        </div>
        ${isList ? pictureHtml : ''}
        <div class="tutorial-dots" aria-hidden="true">${dotsHtml}</div>
        <div class="tutorial-nav">
          <button type="button" id="btn-tutorial-back" class="btn tutorial-back" ${isFirst ? 'disabled' : ''}>${TUTORIAL_COPY.back}</button>
          <button type="button" id="btn-tutorial-next" class="btn btn-primary tutorial-next">${isLast ? TUTORIAL_COPY.done : TUTORIAL_COPY.next}</button>
        </div>
      </div>
    `;

    const sheet = this.backdrop.querySelector<HTMLElement>('.tutorial-sheet');
    this.backdrop.querySelector('#btn-tutorial-skip')?.addEventListener('click', () => this.close());
    this.backdrop.querySelector('#btn-tutorial-back')?.addEventListener('click', () => this.go(-1));
    this.backdrop.querySelector('#btn-tutorial-next')?.addEventListener('click', () => this.go(1));
    this.backdrop.querySelector('#tutorial-stage')?.addEventListener('click', () => this.replayDemo());
    this.backdrop.querySelector('#btn-tutorial-controls')?.addEventListener('click', () => {
      const open = this.opts.onSeeAllControls;
      this.close();
      open?.();
    });

    // Swipe sideways to turn the page, like a photo album.
    sheet?.addEventListener('pointerdown', (e) => {
      this.swipeStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    sheet?.addEventListener('pointerup', (e) => {
      const s = this.swipeStart;
      this.swipeStart = null;
      if (!s || s.id !== e.pointerId) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        this.ignoreDemoTapUntil = performance.now() + 400;
        this.go(dx < 0 ? 1 : -1);
        if (e.isTrusted) this.setControllerMode(false);
      }
    });

    const next = this.backdrop.querySelector<HTMLButtonElement>('#btn-tutorial-next');
    next?.focus({ preventScroll: true });
    // Keep the page at its start for reading. An offscreen Next needs a fresh A to reveal it.
    if (controllerOwned && next) {
      this.controllerFocus = next;
      next.classList.add(CONTROLLER_FOCUS);
    }
    if (this.controllerMode) queueMicrotask(this.updateControllerCue);
  }
}
