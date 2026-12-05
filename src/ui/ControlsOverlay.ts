// The web Controls screen (DESIGN §2.13, slice 2.2g-b, K1b): one guide-and-options page, opened from
// Settings and the pause sheet (the Hub shortcut comes in 2.2g-d). A `role="dialog"` modal with a
// tablist and a radiogroup; its markup is controlsScreen.ts. It works by touch, pointer, keyboard alone
// and controller alone: Tab and the arrow keys move, Esc and Done close and focus goes back to the
// opener; on a controller the D-pad or stick moves, A selects, B closes and LB/RB switch input
// (readMenuGamepad with sections, K9). Only the fixed menu controls navigate it, so it always opens.
//
// The host below keeps at most one screen, takes the controller first while it is open
// (InputManager.onOverlayGamepadSample) and decides the connection toasts (K5).

import { type BindingTable, type FlossMode, type ScrubMode, SURGE_AUTOFIRE_AVAILABLE, type SurgeMode } from '../engine/controls/controlBindings';
import { type GuideEnv, guideInputs, type GuideInput, guideOpensOn } from '../engine/controls/controlsGuide';
import type { PadFamily } from '../engine/controls/padGlyphs';
import { webKeyLabels } from '../engine/controls/webKeyLabels';
import { webControlTable, webPadFamily } from './controlLabels';
import type { GamepadSnapshot } from '../engine/GamepadInput';
import { readMenuGamepad } from '../engine/pauseMenuGamepad';
import { globalKeyAction } from './hudHelpers';
import { uiTranslator } from '../i18n/uiTranslator';
import {
  connectionToast,
  type ConnectionToastContext,
  type ControlsFooter,
  controlsFooterText,
  type ControlsScreenModel,
  controlsScreenHtml,
  holdChoices,
  moveFocusIndex,
  padDisplayName,
  tutorialSchemeForInput,
} from './controlsScreen';
import { TutorialOverlay } from './TutorialOverlay';

/** What the screen reads and changes. The web passes InputManager's settings (main.ts). */
export interface ControlsScreenDeps {
  getScrubMode: () => ScrubMode;
  setScrubMode: (mode: ScrubMode) => void;
  /** "How buttons work": Floss and Surge (2.6). Without them the screen reads Tap and Press. */
  getFlossMode?: () => FlossMode;
  setFlossMode?: (mode: FlossMode) => void;
  getSurgeMode?: () => SurgeMode;
  setSurgeMode?: (mode: SurgeMode) => void;
  isLeftShift: () => boolean;
  setLeftShift: (on: boolean) => void;
  /** `InputManager.isPointerSteerEnabled()`: the unset `auto` state reads ON on a coarse pointer (K4). */
  isSteerEnabled: () => boolean;
  /** Writes `mouthlife.pointerSteer`; called only when the player changes it. */
  setSteerEnabled: (on: boolean) => void;
  getEnv: () => GuideEnv;
  getTable: () => BindingTable;
  getPadFamily: () => PadFamily;
  onMac: () => boolean;
  translate?: (english: string) => string;
  playUiTap?: () => void;
}

export interface ControlsOpenOptions {
  /** Called once when the screen closes (Done, Esc, B, Back or a tap outside). */
  onClose?: () => void;
  /** A setting changed: screens showing the same settings refresh. */
  onChanged?: () => void;
  /** Open on this input when the device has it (the pause sheet opened by a controller). */
  startInput?: GuideInput;
  /** Settings' link lands on the "How buttons work" control; otherwise the open tab. */
  focus?: 'scrub' | 'tab';
  /** "Play the tutorial again"; without it the host opens How to Play itself. */
  onPlayTutorial?: (input: GuideInput) => void;
}

const FOCUSABLE_SEL = 'button:not([disabled]), summary, input:not([disabled]), [tabindex]:not([tabindex="-1"])';
const CONTROLLER_FOCUS = 'controller-controls-focus';

function isShown(el: HTMLElement): boolean {
  return !el.closest('[hidden], [inert], [aria-hidden="true"]') && el.getClientRects().length > 0;
}

export class ControlsOverlay {
  private input: GuideInput;
  private footer: ControlsFooter;
  private shiftWarnOpen = false;
  private backdrop: HTMLElement | null = null;
  private returnFocusTo: HTMLElement | null = null;
  private releaseLanguage: (() => void) | null = null;
  private directionHeld = false;
  private padSamples = 0;
  private padWasConnected: boolean | null = null;
  private familyShown: PadFamily | null = null;
  private keyboardSeen: boolean;
  /** A first keyboard was noted on a keydown; the redraw that shows it waits for that key's keyup. */
  private seenRedrawPending = false;
  private controllerFocus: HTMLElement | null = null;
  private closed = false;

  constructor(
    private readonly deps: ControlsScreenDeps,
    private readonly opts: ControlsOpenOptions
  ) {
    const env = deps.getEnv();
    const inputs = guideInputs(env).map((e) => e.input);
    this.input = opts.startInput && inputs.includes(opts.startInput) ? opts.startInput : guideOpensOn(env);
    const touchFirst = env.coarse && !env.fine;
    this.footer = this.input === 'pad' || env.lastGameplayInput === 'pad' ? 'pad' : touchFirst && !env.keyboardSeen ? null : 'keys';
    this.keyboardSeen = env.keyboardSeen;
  }

  model(): ControlsScreenModel {
    const env = this.deps.getEnv();
    return {
      // The screen keeps keys to itself, so it notes a first keyboard itself too.
      env: this.keyboardSeen && !env.keyboardSeen ? { ...env, keyboardSeen: true } : env,
      input: this.input,
      scrubMode: this.deps.getScrubMode(),
      flossMode: this.deps.getFlossMode?.() ?? 'tap',
      surgeMode: this.deps.getSurgeMode?.() ?? 'press',
      surgeAvailable: SURGE_AUTOFIRE_AVAILABLE,
      leftShift: this.deps.isLeftShift(),
      shiftWarnOpen: this.shiftWarnOpen,
      onMac: this.deps.onMac(),
      steer: this.deps.isSteerEnabled(),
      family: this.deps.getPadFamily(),
      table: this.deps.getTable(),
      labels: webKeyLabels.labels(),
      footer: this.footer,
      t: this.deps.translate,
    };
  }

  isOpen(): boolean {
    return this.backdrop !== null;
  }

  // ---------------------------------------------------------------- choices

  chooseScrub(mode: ScrubMode): void {
    if (this.deps.getScrubMode() === mode) return;
    this.deps.setScrubMode(mode);
    this.changed();
  }

  chooseFloss(mode: FlossMode): void {
    if ((this.deps.getFlossMode?.() ?? 'tap') === mode) return;
    this.deps.setFlossMode?.(mode);
    this.changed();
  }

  chooseSurge(mode: SurgeMode): void {
    if ((this.deps.getSurgeMode?.() ?? 'press') === mode) return;
    this.deps.setSurgeMode?.(mode);
    this.changed();
  }

  /** One of the "How buttons work" choices, by its group and value. */
  private chooseHold(group: string, value: string): void {
    if (group === 'scrub') this.chooseScrub(value as ScrubMode);
    else if (group === 'floss') this.chooseFloss(value as FlossMode);
    else if (group === 'surge') this.chooseSurge(value as SurgeMode);
  }

  private holdValue(group: string): string {
    if (group === 'floss') return this.deps.getFlossMode?.() ?? 'tap';
    if (group === 'surge') return this.deps.getSurgeMode?.() ?? 'press';
    return this.deps.getScrubMode();
  }

  /** K4: the shown state flips and is written; opening the screen never writes. */
  toggleSteer(): void {
    this.deps.setSteerEnabled(!this.deps.isSteerEnabled());
    this.changed();
  }

  /** Removing Left Shift happens at once; adding it shows the Shift warning first (slice 1.5). */
  toggleLeftShift(): void {
    if (this.deps.isLeftShift()) {
      this.deps.setLeftShift(false);
      this.changed();
      return;
    }
    this.shiftWarnOpen = true;
    this.render('btn-controls-shift-confirm');
  }

  confirmLeftShift(): void {
    this.shiftWarnOpen = false;
    this.deps.setLeftShift(true);
    this.changed('btn-controls-left-shift');
  }

  cancelLeftShift(): void {
    this.shiftWarnOpen = false;
    this.render('btn-controls-left-shift');
  }

  /** Opens an input's section. */
  selectInput(input: GuideInput, focusTab = true): void {
    if (input === this.input) return;
    this.input = input;
    this.shiftWarnOpen = false;
    this.deps.playUiTap?.();
    this.render(focusTab ? `controls-tab-${input}` : undefined);
  }

  private stepInput(delta: 1 | -1): void {
    const inputs = guideInputs(this.deps.getEnv()).map((e) => e.input);
    const at = Math.max(0, inputs.indexOf(this.input));
    this.selectInput(inputs[(at + delta + inputs.length) % inputs.length]);
  }

  private changed(focusId?: string): void {
    this.deps.playUiTap?.();
    this.opts.onChanged?.();
    this.render(focusId);
  }

  // ---------------------------------------------------------------- controller

  /** Every controller sample while the screen is open. Returns true: the screen owns the controller. */
  handleGamepadSample(snap: GamepadSnapshot): boolean {
    // A controller that connects while the screen is open opens its section (no capture in 2.2g).
    if (this.padWasConnected === false && snap.connected) this.selectInput('pad', false);
    this.padWasConnected = snap.connected;
    // Another family's pad taking over relabels the rows and the footer in place (K10, A36), checked
    // a few times a second.
    if (this.padSamples % 15 === 0 && this.familyShown !== null && this.deps.getPadFamily() !== this.familyShown) this.render();
    // The opening sample belongs to whatever opened the screen (A on the pause sheet's Controls).
    const first = this.padSamples++ === 0;
    const menu = readMenuGamepad(this.directionHeld, first ? { ...snap, baseline: true } : snap, snap.backPressed, true);
    this.directionHeld = menu.directionHeld;
    if (snap.connected && (snap.anyInput || menu.command)) this.setFooter('pad');
    switch (menu.command) {
      case 'back':
        this.close();
        break;
      case 'prevSection':
      case 'nextSection':
        this.stepInput(menu.command === 'prevSection' ? -1 : 1);
        this.markControllerFocus(this.sheet()?.querySelector<HTMLElement>(`#controls-tab-${this.input}`) ?? null);
        break;
      case 'previous':
      case 'next':
        this.moveControllerFocus(menu.command);
        break;
      case 'confirm': {
        const active = this.sheet()?.ownerDocument.activeElement;
        if (active instanceof HTMLElement && this.sheet()?.contains(active) && active.matches(FOCUSABLE_SEL)) active.click();
        else this.moveControllerFocus('next');
        break;
      }
      default:
        break;
    }
    return true;
  }

  private focusables(): HTMLElement[] {
    const sheet = this.sheet();
    return sheet ? Array.from(sheet.querySelectorAll<HTMLElement>(FOCUSABLE_SEL)).filter(isShown) : [];
  }

  private moveControllerFocus(command: 'previous' | 'next'): void {
    const items = this.focusables();
    const active = this.sheet()?.ownerDocument.activeElement;
    const index = items.findIndex((el) => el === active);
    const next = moveFocusIndex(items.length, index, command);
    if (next >= 0) this.markControllerFocus(items[next]);
  }

  private markControllerFocus(el: HTMLElement | null): void {
    this.clearControllerFocus();
    if (!el) return;
    this.controllerFocus = el;
    el.classList.add(CONTROLLER_FOCUS);
    el.focus({ preventScroll: true });
    el.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  private clearControllerFocus(): void {
    this.controllerFocus?.classList.remove(CONTROLLER_FOCUS);
    this.controllerFocus = null;
  }

  private setFooter(footer: ControlsFooter): void {
    if (footer === this.footer) return;
    this.footer = footer;
    const sheet = this.sheet();
    if (!sheet) return;
    const text = controlsFooterText(footer, this.deps.getPadFamily(), this.deps.translate);
    let el = sheet.querySelector<HTMLElement>('.controls-footer');
    if (!text) {
      el?.remove();
      return;
    }
    if (!el) {
      el = sheet.ownerDocument.createElement('p');
      el.className = 'controls-footer';
      sheet.appendChild(el);
    }
    el.textContent = text;
  }

  // ---------------------------------------------------------------- page

  private readonly keyHandler = (e: KeyboardEvent): void => {
    if (!this.backdrop) return;
    if (e.isTrusted) this.clearControllerFocus();
    if (e.isTrusted) this.setFooter('keys');
    // Global M and F keep working; nothing else reaches the HUD, Home or the game under the screen.
    // The host's table is the one in force (InputManager's, also when storage could not keep a change).
    const global = globalKeyAction(e, e.target, this.deps.getTable()) !== null;
    if (!global) e.stopPropagation();
    if (e.isTrusted && !this.keyboardSeen) {
      this.keyboardSeen = true;
      // Redrawn after the key comes up: Space presses the focused button on keyup, so a redraw
      // between keydown and keyup would replace the button and lose the press (Enter presses on keydown).
      this.seenRedrawPending = true;
    }
    if (e.key === 'Escape' || (e.metaKey && e.key === '.')) {
      e.preventDefault();
      this.close();
      return;
    }
    const target = e.target instanceof HTMLElement ? e.target : null;
    if (e.key === 'Tab') {
      const items = this.focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      const inside = !!active && !!this.backdrop.contains(active);
      if (e.shiftKey && (!inside || active === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!inside || active === last)) {
        e.preventDefault();
        first.focus();
      }
      return;
    }
    const arrow = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
    const role = target?.getAttribute('role');
    const edge = ({ Home: 'first', End: 'last' } as Record<string, 'first' | 'last' | undefined>)[e.key];
    if (role === 'tab' && (arrow || edge)) {
      e.preventDefault();
      const inputs = guideInputs(this.deps.getEnv()).map((x) => x.input);
      const at = inputs.indexOf(this.input);
      const next = edge === 'first' ? 0 : edge === 'last' ? inputs.length - 1 : (at + (arrow ?? 0) + inputs.length) % inputs.length;
      this.selectInput(inputs[next]);
    } else if (role === 'radio' && arrow && target?.dataset.group) {
      // A radiogroup's arrows move to the next choice and choose it, wrapping (3 of 3 back to 1).
      e.preventDefault();
      const group = target.dataset.group as 'scrub' | 'floss' | 'surge';
      const choices = holdChoices(group);
      const at = choices.indexOf(this.holdValue(group));
      this.chooseHold(group, choices[(at + arrow + choices.length) % choices.length]);
      this.sheet()?.querySelector<HTMLElement>(`#controls-${group}-${this.holdValue(group)}`)?.focus();
    }
  };

  private readonly keyUpHandler = (e: KeyboardEvent): void => {
    if (!this.backdrop || !e.isTrusted || !this.seenRedrawPending) return;
    this.seenRedrawPending = false;
    // After the keyup's own click on the focused button.
    setTimeout(() => this.render(), 0);
  };

  private readonly pointerHandler = (e: PointerEvent): void => {
    if (!e.isTrusted) return;
    this.clearControllerFocus();
    this.setFooter(e.pointerType === 'mouse' ? 'keys' : null);
  };

  private sheet(): HTMLElement | null {
    return this.backdrop?.querySelector<HTMLElement>('.controls-sheet') ?? null;
  }

  mount(root: HTMLElement): void {
    if (this.backdrop) return;
    const doc = root.ownerDocument;
    this.returnFocusTo = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;
    this.backdrop = doc.createElement('div');
    this.backdrop.className = 'modal-backdrop controls-backdrop ui-interactive';
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });
    this.backdrop.addEventListener('click', (e) => this.onClick(e));
    this.backdrop.addEventListener('pointerdown', this.pointerHandler, true);
    root.appendChild(this.backdrop);
    doc.defaultView?.addEventListener('keydown', this.keyHandler, true);
    doc.defaultView?.addEventListener('keyup', this.keyUpHandler, true);
    const releaseLanguage = uiTranslator.onLanguageChange(() => this.render());
    // A label learned or a layout read while the screen is open shows at once (2.3c).
    const releaseLabels = webKeyLabels.onChange(() => this.render());
    this.releaseLanguage = () => {
      releaseLanguage();
      releaseLabels();
    };
    this.render(this.opts.focus === 'scrub' ? `controls-scrub-${this.deps.getScrubMode()}` : `controls-tab-${this.input}`);
  }

  private onClick(e: MouseEvent): void {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>('button') : null;
    if (!el || !this.backdrop?.contains(el)) return;
    if (e.isTrusted && e.detail > 0) this.clearControllerFocus();
    const id = el.id;
    if (id === 'btn-controls-done') this.close();
    else if (el.getAttribute('role') === 'radio' && el.dataset.group && el.dataset.value) this.chooseHold(el.dataset.group, el.dataset.value);
    else if (id === 'btn-controls-steer') this.toggleSteer();
    else if (id === 'btn-controls-left-shift') this.toggleLeftShift();
    else if (id === 'btn-controls-shift-confirm') this.confirmLeftShift();
    else if (id === 'btn-controls-shift-cancel') this.cancelLeftShift();
    else if (id === 'btn-controls-tutorial') this.playTutorial();
    else if (el.getAttribute('role') === 'tab' && el.dataset.input) this.selectInput(el.dataset.input as GuideInput);
  }

  private playTutorial(): void {
    const input = this.input;
    const play = this.opts.onPlayTutorial;
    this.close();
    if (play) play(input);
    else openHostTutorial(this.returnFocusTo, input);
  }

  /** Redraws the screen, keeping focus and scroll; `focusId` moves focus there instead. */
  private render(focusId?: string): void {
    const backdrop = this.backdrop;
    if (!backdrop) return;
    const doc = backdrop.ownerDocument;
    const active = doc.activeElement;
    const keepId = focusId ?? (active instanceof HTMLElement && backdrop.contains(active) ? active.id : '');
    const keepController = this.controllerFocus !== null;
    const scroll = backdrop.querySelector<HTMLElement>('.controls-body')?.scrollTop ?? 0;
    this.controllerFocus = null;
    const model = this.model();
    this.familyShown = model.family;
    backdrop.innerHTML = controlsScreenHtml(model);
    const body = backdrop.querySelector<HTMLElement>('.controls-body');
    if (body) body.scrollTop = scroll;
    const target = (keepId && backdrop.querySelector<HTMLElement>(`#${keepId}`)) || backdrop.querySelector<HTMLElement>('#btn-controls-done');
    if (!target) return;
    if (keepController) this.markControllerFocus(target);
    else target.focus({ preventScroll: true });
  }

  /** Removes the screen without calling onClose (the screen under it is going away). */
  dispose(): void {
    this.backdrop?.ownerDocument.defaultView?.removeEventListener('keydown', this.keyHandler, true);
    this.backdrop?.ownerDocument.defaultView?.removeEventListener('keyup', this.keyUpHandler, true);
    this.releaseLanguage?.();
    this.releaseLanguage = null;
    this.clearControllerFocus();
    this.backdrop?.remove();
    this.backdrop = null;
  }

  requestClose(): void {
    this.close();
  }

  private close(): void {
    if (this.closed) return;
    this.closed = true;
    const back = this.returnFocusTo;
    this.dispose();
    this.opts.onClose?.();
    if (back?.isConnected) back.focus({ preventScroll: true });
  }
}

// ---------------------------------------------------------------- host

let hostDeps: ControlsScreenDeps | null = null;
let current: ControlsOverlay | null = null;
let tutorial: TutorialOverlay | null = null;
let releaseTutorialGuard: (() => void) | null = null;
/** How the screen was last opened, so the tutorial's "See all controls" can open it the same way. */
let lastOpenOptions: ControlsOpenOptions = {};
const toastsShown = { pad: false, keys: false };

/** main.ts hands the screen the settings it reads and writes, once. */
export function configureControlsScreen(deps: ControlsScreenDeps): void {
  hostDeps = deps;
}

/** Opens the screen over whatever is showing. False when it cannot (not configured, or already open). */
export function openControlsScreen(opts: ControlsOpenOptions = {}, root?: HTMLElement): boolean {
  if (!hostDeps || current || tutorial || typeof document === 'undefined') return false;
  lastOpenOptions = opts;
  const screen = new ControlsOverlay(hostDeps, {
    ...opts,
    onClose: () => {
      if (current === screen) current = null;
      opts.onClose?.();
    },
  });
  current = screen;
  screen.mount(root ?? document.body);
  return true;
}

/** The screen, or the How to Play it opened, is showing. */
export function isControlsScreenOpen(): boolean {
  return current !== null || tutorial !== null;
}

/** Android Back and the like: closes the screen (or its tutorial). False when nothing was open. */
export function closeControlsScreen(): boolean {
  if (tutorial) {
    tutorial.requestClose();
    return true;
  }
  if (current) {
    current.requestClose();
    return true;
  }
  return false;
}

/** The screen under it is going away (a finale, another mode): remove without callbacks. */
export function dismissControlsScreen(): void {
  current?.dispose();
  current = null;
  tutorial?.dispose();
  tutorial = null;
  releaseTutorialGuard?.();
  releaseTutorialGuard = null;
}

/** InputManager.onOverlayGamepadSample: true while the screen owns the controller. */
export function controlsScreenGamepadSample(snap: GamepadSnapshot): boolean {
  if (current) return current.handleGamepadSample(snap);
  return tutorial !== null;
}

/**
 * How to Play opened from the screen where Home's own copy is not there (the pause sheet), on the
 * scheme of the section it was opened from (2.2g-d). Keys stay with it: nothing but M and F reaches
 * the HUD under it. Its "See all controls" opens the screen again as it was opened.
 */
function openHostTutorial(returnFocus: HTMLElement | null, input: GuideInput): void {
  if (!hostDeps || tutorial || typeof document === 'undefined') return;
  const deps = hostDeps;
  const reopen = lastOpenOptions;
  const guard = (e: KeyboardEvent): void => {
    const global = globalKeyAction(e, e.target, deps.getTable()) !== null;
    if (!global) e.stopPropagation();
  };
  window.addEventListener('keydown', guard, true);
  releaseTutorialGuard = () => window.removeEventListener('keydown', guard, true);
  const overlay = new TutorialOverlay({
    scheme: tutorialSchemeForInput(input),
    onSeeAllControls: () => {
      openControlsScreen({ ...reopen, startInput: input });
    },
    onClose: () => {
      if (tutorial === overlay) tutorial = null;
      releaseTutorialGuard?.();
      releaseTutorialGuard = null;
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
    },
    onUiTap: () => hostDeps?.playUiTap?.(),
  });
  tutorial = overlay;
  overlay.mount(document.body);
}

/** The connection toast to show now, once per session per kind (K5); marks it shown. */
export function takeConnectionToast(kind: 'pad' | 'keys', c: Omit<ConnectionToastContext, 'shown' | 'controlsOpen'>): string | null {
  const msg = connectionToast(kind, { ...c, shown: toastsShown[kind], controlsOpen: isControlsScreenOpen() });
  if (msg) toastsShown[kind] = true;
  return msg;
}

/** True when a toast of this kind may still show this session (a cheap check before the full rule). */
export function connectionToastPending(kind: 'pad' | 'keys'): boolean {
  return !toastsShown[kind];
}

// ---------------------------------------------------------------- the web's inputs

/** The table and family the screen reads live with the other legend sources (2.3c). */
export { webControlTable, webPadFamily };

/** The guide's view of this browser. */
export function webGuideEnv(p: {
  keyboardSeen: boolean;
  pad: { id: string; mapping: string } | null;
  lastGameplayInput: GuideInput | null;
}): GuideEnv {
  const media = (q: string) => typeof window !== 'undefined' && Boolean(window.matchMedia?.(q).matches);
  const name = p.pad && p.pad.mapping === 'standard' ? padDisplayName(p.pad.id) || 'Controller' : null;
  return {
    platform: 'web',
    coarse: media('(pointer: coarse)'),
    fine: media('(pointer: fine)'),
    maxTouchPoints: typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints ?? 0,
    keyboardSeen: p.keyboardSeen,
    padName: name,
    lastGameplayInput: p.lastGameplayInput,
    iosKeyboard: false,
    iosController: false,
  };
}
