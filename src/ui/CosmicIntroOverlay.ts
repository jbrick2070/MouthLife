import { withSaveWrite } from '../engine/persistence/saveWrite';
import { DisposerBag, type EventBus } from '../engine/EventBus';
import type { GamepadSnapshot } from '../engine/GamepadInput';
import { readMenuGamepad } from '../engine/pauseMenuGamepad';
import type { OverlayView } from '../engine/types';
import { isEditableEventTarget } from './hudHelpers';
import { currentLegendContext, muteButtonLabel } from './controlLabels';
import { SOUND_OFF_ICON_SVG, SOUND_ON_ICON_SVG } from './homeIcon';
import { SYNC_GUIDANCE } from './syncGuidance';
import { isGraphicsFailureCardOpen } from './graphicsFailureCard';

const PRIMARY_ACTION = '#btn-next-beat, #btn-finish-cosmic';
const INTRO_CONTROLLER_TARGETS = [
  '#btn-cosmic-mute', '#btn-skip-cosmic', '#btn-cosmic-restore',
  '[data-mohs-idx]', '#btn-prev-beat', PRIMARY_ACTION,
].join(', ');

function isVisible(el: Element): boolean {
  return el.isConnected && !el.closest('[hidden], [inert], [aria-hidden="true"]')
    && el.getClientRects().length > 0
    && el.ownerDocument.defaultView?.getComputedStyle(el).visibility === 'visible';
}

function isEligibleButton(el: HTMLButtonElement | null): el is HTMLButtonElement {
  return el !== null && !el.matches(':disabled, [aria-disabled="true"]') && isVisible(el);
}

interface MohsEntry {
  hardness: string;
  name: string;
  /** The chip's label: one short word, so five chips fit a 320 px phone in every language. */
  shortName: string;
  formula: string;
  note: string;
  isEnamel?: boolean;
}

export const MOHS_SPECIMENS: readonly MohsEntry[] = [
  {
    hardness: '2.5',
    name: 'Pure Gold',
    shortName: 'Gold',
    formula: 'Au',
    note: 'Gold is a soft metal. Your tooth enamel can scratch it easily!',
  },
  {
    hardness: '4.0',
    name: 'Iron / Mild Steel',
    shortName: 'Iron',
    formula: 'Fe',
    note: 'Iron and nails are softer than tooth enamel. Yes, your teeth are harder than iron!',
  },
  {
    hardness: '5.0',
    name: 'Tooth Enamel',
    shortName: 'Enamel',
    formula: 'Ca₁₀(PO₄)₆(OH)₂',
    note: 'Enamel is almost all crystal. It is the hardest thing in your whole body!',
    isEnamel: true,
  },
  {
    hardness: '7.0',
    name: 'Crystalline Quartz',
    shortName: 'Quartz',
    formula: 'SiO₂',
    note: 'Quartz is harder than enamel. That is why toothpaste grit must be very fine and round.',
  },
  {
    hardness: '10.0',
    name: 'Diamond',
    shortName: 'Diamond',
    formula: 'C (sp³)',
    note: 'Diamond is the hardest crystal of all. Enamel sits about halfway up the scale!',
  },
];

/**
 * One specimen's line under the Mohs scale. The name and the note are separate text runs so the
 * page translator recognises each of them; the chemical formula is left as written.
 */
function mohsDetailHtml(m: MohsEntry): string {
  return `<strong><span>${m.name}</span> <span data-no-translate>(${m.formula})</span>:</strong> <span>${m.note}</span>`;
}

interface BeatSpec {
  tag: string;
  title: string;
  body: string;
}

export const COSMIC_BEATS: readonly BeatSpec[] = [
  {
    tag: 'PROLOGUE 1 / 4 • STELLAR NUCLEOSYNTHESIS',
    title: 'Your Smile Was Forged Inside Dying Stars',
    body: 'Long before Earth, giant stars made calcium, phosphorus, oxygen and a little fluorine. Today, special cells in your body build those same star atoms into tooth enamel.',
  },
  {
    tag: 'PROLOGUE 2 / 4 • ATOMIC CRYSTALLOGRAPHY',
    title: 'How Hard Is Tooth Enamel?',
    body: 'Enamel ranks 5. Compare the samples.',
  },
  {
    tag: 'PROLOGUE 3 / 4 • THE BIOPHYSICAL PARADOX',
    title: 'How Can Tiny Germs Melt Something Harder Than Iron?',
    body: 'Being hard does not stop acid! Germs turn sugar into acid that pulls minerals out of enamel. Fluoride locks in and makes enamel much harder to melt.',
  },
  {
    tag: 'PROLOGUE 4 / 4 • EARTHRISE TO MICRO-UNIVERSE',
    title: 'Welcome to MouthLife: The Plaque Dimension',
    body: 'Sweep the brush at 45°, zip floss through tight gaps, and fire Fluoride Surges. Then time your real 2-minute brush at the sink.',
  },
];

/**
 * After the overlay re-renders, pick the control that should keep focus (pure, unit-testable).
 * Falls back to the beat's primary action when the previously focused control disappeared.
 */
export function resolveFocusSelector(
  prev: { id?: string; mohsIdx?: string },
  isEligible: (selector: string) => boolean
): string | null {
  const candidates: string[] = [];
  if (prev.mohsIdx !== undefined) candidates.push(`[data-mohs-idx="${prev.mohsIdx}"]`);
  if (prev.id) candidates.push(`#${prev.id}`);
  candidates.push('#btn-next-beat', '#btn-finish-cosmic');
  return candidates.find(isEligible) ?? null;
}

export class CosmicIntroOverlay implements OverlayView {
  private disposers = new DisposerBag();
  private beatIndex = 0;
  private selectedMohsIdx = 2; // Default highlight on Tooth Enamel (5.0)
  private container: HTMLElement | null = null;
  private restoreSheet: HTMLElement | null = null;
  private controllerDirectionHeld = false;
  private controllerSurface: 'covered' | 'editing' | 'restore' | number | null = null;
  private controllerFocus: HTMLButtonElement | null = null;

  constructor(
    private readonly callbacks: {
      onBeatChanged: (beatIdx: number) => void;
      onMohsSelected?: (mohsIdx: number) => void;
      onFinishOrSkip: () => void;
      isMuted: () => boolean;
      onToggleMute: () => void;
      bus?: EventBus;
      /**
       * A new device: offer to restore progress with a Sync Code on the first part. Returns null when
       * the code was imported (the game then goes Home), or what went wrong.
       */
      restoreSyncCode?: (code: string) => string | null;
    }
  ) {}

  private keyHandler = (e: KeyboardEvent): void => {
    if (e.ctrlKey || e.metaKey || e.altKey || isGraphicsFailureCardOpen()) return;
    if (this.restoreSheet) {
      if (e.key === 'Escape' && !e.repeat && !e.isComposing) this.closeRestore();
      if (e.key === 'Tab') {
        const first = this.restoreSheet.querySelector<HTMLButtonElement>('#btn-restore-close');
        const last = this.restoreSheet.querySelector<HTMLButtonElement>('#btn-restore-apply');
        const active = document.activeElement;
        if (!this.restoreSheet.contains(active) || active === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first)?.focus();
        }
      }
      return; // typing a code must not turn the pages
    }
    if (e.repeat) return;
    if (e.key === 'ArrowRight') {
      if (this.beatIndex < COSMIC_BEATS.length - 1) {
        this.changeBeat(1);
      } else {
        this.callbacks.onFinishOrSkip();
      }
    } else if (e.key === 'ArrowLeft' && this.beatIndex > 0) {
      this.changeBeat(-1);
    } else if (e.key === 'Escape') {
      this.callbacks.onFinishOrSkip();
    }
  };

  /** Android Back button: closes the restore card if open, otherwise finishes/skips the intro. */
  handleBackPress(): boolean {
    this.clearControllerFocus();
    if (this.restoreSheet) {
      this.closeRestore();
    } else {
      this.callbacks.onFinishOrSkip();
    }
    return true;
  }

  private changeBeat(direction: -1 | 1): void {
    this.beatIndex += direction;
    this.controllerSurface = null;
    this.callbacks.onBeatChanged(this.beatIndex);
    this.render();
  }

  private clearControllerFocus(): void {
    this.controllerFocus?.classList.remove('controller-intro-focus');
    this.controllerFocus = null;
  }

  private clearControllerFocusOnOtherInput = (event: Event): void => {
    if (event.isTrusted) this.clearControllerFocus();
  };

  private focusFromController(button: HTMLButtonElement): void {
    this.clearControllerFocus();
    this.controllerFocus = button;
    button.classList.add('controller-intro-focus');
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }

  handleGamepadSample(sample: GamepadSnapshot, covered: boolean): void {
    const container = this.container;
    if (!container?.isConnected || !sample.connected) {
      this.controllerDirectionHeld = false;
      return;
    }

    const doc = container.ownerDocument;
    const focused = doc.activeElement;
    const editing = focused?.matches('input') || isEditableEventTarget(focused);
    const otherModal = Array.from(doc.querySelectorAll('[aria-modal="true"]')).some(
      (modal) => !this.restoreSheet?.contains(modal) && isVisible(modal),
    );
    const surface = covered || otherModal ? 'covered' : editing ? 'editing'
      : this.restoreSheet ? 'restore' : this.beatIndex;
    // The controller's button history still advances in an editor or behind a cover. Consume the
    // first sample in each new context too, and keep its held direction latched until neutral.
    const changed = surface !== this.controllerSurface;
    this.controllerSurface = surface;
    const menu = readMenuGamepad(this.controllerDirectionHeld, changed ? { ...sample, baseline: true } : sample);
    this.controllerDirectionHeld = menu.directionHeld;
    if (!menu.command || surface === 'covered' || surface === 'editing') return;

    if (surface === 'restore') {
      const close = this.restoreSheet?.querySelector<HTMLButtonElement>('#btn-restore-close') ?? null;
      if (!isEligibleButton(close)) return;
      if (menu.command === 'back' || (menu.command === 'confirm' && focused === close)) {
        this.focusFromController(close);
        close.click();
      } else if (menu.command === 'confirm') {
        this.focusFromController(close);
      }
      return;
    }

    const targets = Array.from(container.querySelectorAll<HTMLButtonElement>(INTRO_CONTROLLER_TARGETS))
      .filter(isEligibleButton);
    const current = targets.findIndex((button) => button === focused);
    const primary = targets.find((button) => button.matches(PRIMARY_ACTION));
    if (menu.command === 'back') {
      const back = targets.find((button) => button.id === 'btn-prev-beat');
      if (back) {
        this.focusFromController(targets[current] ?? back);
        back.click();
      }
    } else if (current === -1) {
      if (primary) this.focusFromController(primary);
    } else if (menu.command === 'confirm') {
      const target = targets[current];
      this.focusFromController(target);
      if (target.id === 'btn-cosmic-restore') this.openRestore('controller');
      else target.click();
    } else {
      const offset = menu.command === 'previous' ? -1 : 1;
      this.focusFromController(targets[Math.min(targets.length - 1, Math.max(0, current + offset))]);
    }
  }

  private syncMuteUi(): void {
    const btn = this.container?.querySelector<HTMLButtonElement>('#btn-cosmic-mute');
    if (!btn) return;
    const muted = this.callbacks.isMuted();
    btn.innerHTML = muted ? SOUND_OFF_ICON_SVG : SOUND_ON_ICON_SVG;
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }

  mount(root: HTMLElement): void {
    this.beatIndex = 0;
    this.selectedMohsIdx = 2;
    this.container = document.createElement('div');
    this.container.className = 'hub-shell cosmic-intro-shell';
    root.appendChild(this.container);
    window.addEventListener('keydown', this.keyHandler);
    for (const event of ['keydown', 'pointerdown', 'click']) {
      window.addEventListener(event, this.clearControllerFocusOnOtherInput, true);
      this.disposers.add(() => window.removeEventListener(event, this.clearControllerFocusOnOtherInput, true));
    }
    if (this.callbacks.bus) {
      this.disposers.add(this.callbacks.bus.on('audio:changed', () => this.syncMuteUi()));
    }
    this.callbacks.onBeatChanged(0);
    this.renderMarkup();
    // Keyboard players start on the primary action instead of an unfocused page.
    requestAnimationFrame(() => {
      if (!this.restoreSheet) this.container?.querySelector<HTMLElement>('#btn-next-beat')?.focus({ preventScroll: true });
    });
  }

  private render(): void {
    if (!this.container) return;
    const prevEl = document.activeElement as HTMLElement | null;
    const hadFocus = !!prevEl && this.container.contains(prevEl);
    const wasController = hadFocus && prevEl === this.controllerFocus;
    const prev = { id: prevEl?.id || undefined, mohsIdx: prevEl?.dataset?.mohsIdx };
    this.clearControllerFocus();
    this.renderMarkup();
    if (hadFocus) {
      const sel = resolveFocusSelector(prev, (q) => isEligibleButton(this.container?.querySelector(q) ?? null));
      const target = sel ? this.container.querySelector<HTMLButtonElement>(sel) : null;
      if (target && wasController) this.focusFromController(target);
      else target?.focus({ preventScroll: true });
    }
  }

  private renderMarkup(): void {
    if (!this.container) return;
    const beat = COSMIC_BEATS[this.beatIndex];
    const isLast = this.beatIndex === COSMIC_BEATS.length - 1;
    const mohsActive = MOHS_SPECIMENS[this.selectedMohsIdx];
    this.container.classList.toggle('cosmic-mohs', this.beatIndex === 1);

    const mohsHtml =
      this.beatIndex === 1
        ? `
      <div class="mohs-bar">
        ${MOHS_SPECIMENS.map(
          (m, idx) => `
          <button
            type="button"
            class="mohs-item ${m.isEnamel ? 'enamel-hero' : ''} ${idx === this.selectedMohsIdx ? 'selected' : ''}"
            data-mohs-idx="${idx}"
            aria-pressed="${idx === this.selectedMohsIdx ? 'true' : 'false'}"
            aria-label="Mohs ${m.hardness} ${m.name}"
          >
            <div style="font-size:0.86rem;font-weight:800;color:${m.isEnamel ? '#5eead4' : '#e0f2fe'}">${m.hardness}</div>
            <div class="mohs-chip-name">${m.shortName}</div>
          </button>
        `
        ).join('')}
      </div>
      <div id="mohs-detail" role="status" aria-live="polite" style="font-size:0.76rem;color:#bae6fd;background:rgba(4,16,28,0.68);padding:7px 10px;border-radius:10px;border:1px solid rgba(56,189,248,0.24);">
        ${mohsDetailHtml(mohsActive)}
      </div>
    `
        : '';

    const elementBadges =
      this.beatIndex === 0
        ? `
      <div class="row-wrap" style="margin-top:6px;">
        <span class="pill-badge" style="border-color:#fde68a;color:#fef08a;">⁴⁰Ca Calcium</span>
        <span class="pill-badge" style="border-color:#c084fc;color:#e9d5ff;">³¹P Phosphorus</span>
        <span class="pill-badge" style="border-color:#38bdf8;color:#bae6fd;">¹⁶O Oxygen</span>
        <span class="pill-badge" style="border-color:#2dd4bf;color:#99f6e4;">¹⁹F Fluorine</span>
      </div>
    `
        : this.beatIndex === 2
          ? `
      <div class="row-wrap" style="margin-top:6px;">
        <span class="pill-badge" style="border-color:#fb7185;color:#fecdd3;">Plain enamel: acid wins at pH 5.5</span>
        <span class="pill-badge" style="border-color:#2dd4bf;color:#99f6e4;">With fluoride: safe down to pH 4.5</span>
      </div>
    `
          : '';

    this.container.innerHTML = `
      <div class="hub-top-bar cosmic-top-bar glass-card ui-interactive row-between">
        <div class="row-wrap" style="min-width:0;flex-wrap:nowrap;">
          <span class="cosmic-title" style="font-weight:800;font-size:0.84rem;line-height:1.2;letter-spacing:0.03em;color:#5eead4;min-width:0;overflow-wrap:anywhere;">✦ COSMIC ENAMEL</span>
          ${this.beatIndex <= 2 ? '<span class="pill-badge cosmic-inspect-badge">Drag 3D Crystal to Inspect</span>' : ''}
        </div>
        <div class="row-wrap" style="flex-wrap:nowrap;flex-shrink:0;">
          <button
            type="button"
            id="btn-cosmic-mute"
            class="btn btn-sm btn-icon"
            aria-label="${muteButtonLabel(currentLegendContext())}"
            aria-pressed="${this.callbacks.isMuted() ? 'true' : 'false'}"
            title="${muteButtonLabel(currentLegendContext())}"
          >
            ${this.callbacks.isMuted() ? SOUND_OFF_ICON_SVG : SOUND_ON_ICON_SVG}
          </button>
          <button type="button" id="btn-skip-cosmic" class="btn btn-sm">Skip Intro</button>
        </div>
      </div>

      <div class="hub-center-callout"></div>

      <div class="cosmic-card glass-card ui-interactive">
        <div class="cosmic-beat-copy">
        <div class="cosmic-beat-tag" style="font-size:0.68rem;font-weight:700;letter-spacing:0.08em;color:#38bdf8;margin-bottom:4px;">
          ${beat.tag}
        </div>
        <h2 style="margin:0 0 6px 0;font-size:1.12rem;line-height:1.25;color:#ffffff;">
          ${beat.title}
        </h2>
        <p style="margin:0;font-size:0.83rem;line-height:1.45;color:#cbd5e1;">
          ${beat.body}
        </p>
        ${elementBadges}
        ${mohsHtml}
        </div>

        ${
          this.beatIndex === 0 && this.callbacks.restoreSyncCode
            ? '<button type="button" id="btn-cosmic-restore" class="cosmic-restore-link">☁️ Have a Sync Code?</button>'
            : ''
        }
        <div class="row-between cosmic-beat-actions" style="margin-top:12px;">
          <button
            type="button"
            id="btn-prev-beat"
            class="btn btn-sm"
            ${this.beatIndex === 0 ? 'disabled style="opacity:0.4;pointer-events:none;"' : ''}
          >
            ← Back
          </button>
          <div class="row-wrap">
            ${COSMIC_BEATS.map(
              (_, i) =>
                `<span style="width:8px;height:8px;border-radius:50%;background:${i === this.beatIndex ? '#2dd4bf' : 'rgba(255,255,255,0.22)'};display:inline-block;"></span>`
            ).join('')}
          </div>
          <button
            type="button"
            id="${isLast ? 'btn-finish-cosmic' : 'btn-next-beat'}"
            class="btn btn-primary"
          >
            ${isLast ? 'Get Started' : '<span>Next</span> <span aria-hidden="true">→</span>'}
          </button>
        </div>
      </div>
    `;

    this.container.querySelector('#btn-cosmic-mute')?.addEventListener('click', () => {
      this.callbacks.onToggleMute();
      this.render();
    });

    this.container
      .querySelector('#btn-skip-cosmic')
      ?.addEventListener('click', () => this.callbacks.onFinishOrSkip());

    this.container.querySelector('#btn-prev-beat')?.addEventListener('click', () => {
      if (this.beatIndex > 0) {
        this.changeBeat(-1);
      }
    });

    this.container.querySelector('#btn-next-beat')?.addEventListener('click', () => {
      if (this.beatIndex < COSMIC_BEATS.length - 1) {
        this.changeBeat(1);
      }
    });

    this.container
      .querySelector('#btn-finish-cosmic')
      ?.addEventListener('click', () => this.callbacks.onFinishOrSkip());

    this.container.querySelector('#btn-cosmic-restore')?.addEventListener('click', () => this.openRestore());

    const specimenButtons = this.container.querySelectorAll<HTMLButtonElement>('[data-mohs-idx]');
    const specimenDetail = this.container.querySelector('#mohs-detail');
    specimenButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        this.selectedMohsIdx = Number(btn.dataset.mohsIdx ?? 2);
        this.callbacks.onMohsSelected?.(this.selectedMohsIdx);
        for (const specimen of specimenButtons) {
          const selected = specimen === btn;
          specimen.classList.toggle('selected', selected);
          specimen.setAttribute('aria-pressed', String(selected));
        }
        if (specimenDetail) specimenDetail.innerHTML = mohsDetailHtml(MOHS_SPECIMENS[this.selectedMohsIdx]);
      });
    });
  }

  /**
   * A small sheet over the Prologue for a returning player on a new device: paste the Sync Code from
   * the other device and the progress comes across (merged, never overwritten), then Home.
   */
  private openRestore(modality: 'controller' | 'default' = 'default'): void {
    if (!this.container || this.restoreSheet) return;
    this.controllerSurface = null;
    const sheet = document.createElement('div');
    this.restoreSheet = sheet;
    sheet.className = 'modal-backdrop ui-interactive';
    sheet.id = 'cosmic-restore';
    sheet.innerHTML = `
      <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="cosmic-restore-title" style="max-width:440px;">
        <div class="row-between" style="margin-bottom:8px;">
          <h3 id="cosmic-restore-title" style="margin:0;font-size:1rem;">☁️ Have a Sync Code?</h3>
          <button type="button" id="btn-restore-close" class="btn btn-sm" aria-label="Close Dialog">✕ Close</button>
        </div>
        <p style="font-size:0.8rem;color:var(--text-muted);margin:0 0 8px 0;">Paste the Sync Code from your other phone or computer to bring your progress here.</p>
        <p id="restore-guidance" style="font-size:0.82rem;line-height:1.45;color:#cbd5e1;margin:0 0 8px;">${SYNC_GUIDANCE}</p>
        <textarea id="txt-restore-code" aria-describedby="restore-guidance" placeholder="Paste ML2:... code here" rows="3" aria-label="Import ML2 Sync Code"
          style="width:100%;border-radius:10px;border:1px solid var(--glass-border);background:#041320;color:#fff;font-size:1rem;padding:8px;"></textarea>
        <div id="restore-status" role="alert" style="min-height:1.1em;margin-top:6px;font-size:0.76rem;color:#fca5a5;"></div>
        <div class="row-wrap" style="justify-content:flex-end;gap:6px;margin-top:8px;">
          <button type="button" id="btn-restore-paste" aria-describedby="restore-guidance" class="btn btn-sm">📋 Paste</button>
          <button type="button" id="btn-restore-apply" aria-describedby="restore-guidance" class="btn btn-gold btn-sm">Apply Sync Code</button>
        </div>
      </div>`;
    this.container.appendChild(sheet);
    const txt = sheet.querySelector<HTMLTextAreaElement>('#txt-restore-code');
    const status = sheet.querySelector<HTMLElement>('#restore-status');
    sheet.addEventListener('click', (e) => {
      if (e.target === sheet) this.closeRestore();
    });
    const close = sheet.querySelector<HTMLButtonElement>('#btn-restore-close');
    close?.addEventListener('click', () => this.closeRestore());
    // Edits and later requests supersede clipboard reads and writes waiting on another tab.
    let revision = 0;
    const current = (request: number) => sheet.isConnected && request === revision;
    const edited = () => {
      revision++;
      status?.replaceChildren();
    };
    txt?.addEventListener('input', edited);
    sheet.querySelector('#btn-restore-paste')?.addEventListener('click', async () => {
      const request = ++revision;
      let pasted = '';
      try {
        pasted = (await navigator.clipboard?.readText())?.trim() ?? '';
      } catch {
        // Manual paste remains available when the clipboard permission is denied.
      }
      if (!current(request) || !txt) return;
      if (pasted) {
        txt.value = pasted;
        edited();
      }
      txt.focus();
    });
    const apply = sheet.querySelector<HTMLButtonElement>('#btn-restore-apply');
    apply?.addEventListener('click', () => {
      const code = txt?.value.trim() ?? '';
      const request = ++revision;
      void withSaveWrite(() => {
        if (current(request)) showResult(this.callbacks.restoreSyncCode?.(code) ?? null);
      }, () => {
        if (current(request)) showResult('Could not save the imported progress on this device.');
      });
    });
    const showResult = (problem: string | null) => {
      if (problem === null) return; // imported: the game has moved on to Home
      if (status) {
        // two text runs, so each one is translated
        const what = document.createElement('span');
        what.textContent = problem;
        const kept = document.createElement('span');
        kept.textContent = 'Your current progress was not changed.';
        status.replaceChildren(what, ' ', kept);
      }
      txt?.focus();
      // A translated error can push Apply below the fold. Keep the editor visible too.
      const request = revision;
      requestAnimationFrame(() => {
        if (!current(request) || !txt || !apply || document.activeElement !== txt) return;
        const panel = txt.closest('.modal-sheet');
        if (panel && apply.getBoundingClientRect().bottom - txt.getBoundingClientRect().top <= panel.clientHeight) {
          apply.scrollIntoView({ block: 'nearest' });
        }
      });
    };
    if (modality === 'controller' && close) this.focusFromController(close);
    else txt?.focus();
  }

  private closeRestore(): void {
    const wasController = this.controllerFocus?.id === 'btn-restore-close'
      && this.controllerFocus.ownerDocument.activeElement === this.controllerFocus;
    this.clearControllerFocus();
    this.controllerSurface = null;
    this.restoreSheet?.remove();
    this.restoreSheet = null;
    const opener = this.container?.querySelector<HTMLButtonElement>('#btn-cosmic-restore');
    if (opener && wasController) this.focusFromController(opener);
    else opener?.focus({ preventScroll: true });
  }

  dispose(): void {
    window.removeEventListener('keydown', this.keyHandler);
    this.disposers.disposeAll();
    this.clearControllerFocus();
    this.controllerSurface = null;
    this.controllerDirectionHeld = false;
    this.restoreSheet = null;
    this.container?.remove();
    this.container = null;
  }
}
