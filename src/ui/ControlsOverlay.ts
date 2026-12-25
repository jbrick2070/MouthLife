// The web Controls screen (DESIGN §2.13, slice 2.2g-b, K1b): one guide-and-options page, opened from
// Settings and the pause sheet (the Hub shortcut comes in 2.2g-d). A `role="dialog"` modal with a
// tablist and a radiogroup; its markup is controlsScreen.ts. It works by touch, pointer, keyboard alone
// and controller alone: Tab and the arrow keys move, Esc and Done close and focus goes back to the
// opener; on a controller the D-pad or stick moves, A selects, B closes and LB/RB switch input
// (readMenuGamepad with sections, K9). Only the fixed menu controls navigate it, so it always opens.
//
// Slice 2.7 makes the Keyboard & Mouse and Controller rows the remap surface: chip buttons (Change)
// with ✕ (Remove), "+ Add", Move's four rows, capture (F14) with "Choose from a list…", conflicts
// (K7), refusals (K6), resets and "Button names" (K10). Results go to a polite live region.
//
// The host below keeps at most one screen, takes the controller first while it is open
// (InputManager.onOverlayGamepadSample) and decides the connection toasts (K5).

import {
  applyBindingEdit,
  type BindingClass,
  type BindingTable,
  type ControlActionName,
  type ControlChanges,
  type ControlPreset,
  CONTROLS_DEFAULTS_VERSION,
  type FlossMode,
  hidFromCode,
  hidToken,
  type PadGlyphs,
  type ScrubMode,
  SURGE_AUTOFIRE_AVAILABLE,
  type SurgeMode,
  validateBinding,
} from '../engine/controls/controlBindings';
import { type GuideEnv, guideInputs, type GuideInput, guideOpensOn } from '../engine/controls/controlsGuide';
import type { PadFamily } from '../engine/controls/padGlyphs';
import { webKeyLabels } from '../engine/controls/webKeyLabels';
import { tokenLabel, webControlTable, webPadFamily } from './controlLabels';
import {
  listTokens,
  overridesFor,
  PRESET_ACTIONS,
  presetChanges,
  presetOfDefaults,
  presetReplacesOwnKeys,
  RESET_ALL_CHANGES,
  remapWarningShown,
} from './controlsRemap';
import { fillLabels } from '../engine/controls/controlLegend';
import type { GamepadSnapshot } from '../engine/GamepadInput';
import { readMenuGamepad } from '../engine/pauseMenuGamepad';
import { globalKeyAction } from './hudHelpers';
import { uiTranslator } from '../i18n/uiTranslator';
import {
  type ChoiceGroup,
  connectionToast,
  type ConnectionToastContext,
  controlActionName,
  controlInputName,
  type ControlsFooter,
  controlsFooterText,
  type ControlsScreenModel,
  controlsScreenHtml,
  holdChoices,
  moveFocusIndex,
  padDisplayName,
  PRESET_DONE,
  type RemapEdit,
  type RemapPanel,
  tutorialSchemeForInput,
} from './controlsScreen';
import { TutorialOverlay } from './TutorialOverlay';
import { isGraphicsFailureCardOpen } from './graphicsFailureCard';

/** What the screen reads and changes. The web passes InputManager's settings (main.ts). */
export interface ControlsScreenDeps {
  /** "How buttons work": Scrub for a class (DESIGN-212 §2.2a: the Controller section's row is `pad`, else `kbm`). */
  getScrubMode: (cls?: BindingClass) => ScrubMode;
  setScrubMode: (mode: ScrubMode, cls?: BindingClass) => void;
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
  /** Remap (2.7): the defaults in force and a change to store; without both the rows are read-only. */
  getDefaultsTable?: () => BindingTable;
  applyControlChanges?: (changes: ControlChanges) => void;
  /** The stored "Button names" choice (K10). */
  getPadGlyphs?: () => PadGlyphs;
  /** The stored Swap sticks choice. */
  getSwapSticks?: () => boolean;
  /** The owning controller's `Gamepad.mapping`: only `standard` can capture. */
  getPadMapping?: () => string | null;
  /** `navigator.keyboard.getLayoutMap` exists (else "Key names fill in as you press them."). */
  hasLayoutMap?: () => boolean;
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

/** The event's target as an element, or null (also where there is no DOM). */
function asElement(target: EventTarget | null): HTMLElement | null {
  return typeof HTMLElement !== 'undefined' && target instanceof HTMLElement ? target : null;
}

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
  // ---- remap (2.7)
  private panel: RemapPanel | null = null;
  private moveOpen = false;
  private announcement = '';
  private live: HTMLElement | null = null;
  /** Codes held now, and those held when capture opened (ignored until released, F14). */
  private readonly keysDown = new Set<string>();
  private captureHeldKeys = new Set<string>();
  private padButtons = 0;
  private captureHeldPad = 0;
  /** Where focus goes back after a panel closes: the control that opened it, then its row. */
  private returnIds: string[] = [];
  /** A right-click was captured: its context menu is swallowed. */
  private swallowContextMenu = false;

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
      scrubMode: this.deps.getScrubMode(this.scrubClass()),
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
      remap: this.canRemap()
        ? {
            panel: this.panel,
            defaults: this.defaults(),
            glyphs: this.deps.getPadGlyphs?.() ?? 'auto',
            swapSticks: this.deps.getSwapSticks?.() ?? false,
            moveOpen: this.moveOpen,
            layoutNamesNote: !(this.deps.hasLayoutMap?.() ?? true),
            ...(this.presetShown() ? { preset: this.currentPreset() } : {}),
          }
        : undefined,
      announcement: this.announcement,
    };
  }

  /** A capture is open: nothing else may take the keys or the controller. */
  isCapturing(): boolean {
    return this.panel?.kind === 'capture';
  }

  isOpen(): boolean {
    return this.backdrop !== null;
  }

  // ---------------------------------------------------------------- choices

  /** The class whose Scrub mode the open section's row shows and writes (DESIGN-212 §2.2a). */
  private scrubClass(): BindingClass {
    return this.input === 'pad' ? 'pad' : 'kbm';
  }

  chooseScrub(mode: ScrubMode): void {
    const cls = this.scrubClass();
    if (this.deps.getScrubMode(cls) === mode) return;
    this.deps.setScrubMode(mode, cls);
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
    else if (group === 'glyphs') this.chooseGlyphs(value as PadGlyphs);
    else if (group === 'preset') this.choosePreset(value as ControlPreset);
  }

  private holdValue(group: string): string {
    if (group === 'floss') return this.deps.getFlossMode?.() ?? 'tap';
    if (group === 'surge') return this.deps.getSurgeMode?.() ?? 'press';
    if (group === 'glyphs') return this.deps.getPadGlyphs?.() ?? 'auto';
    if (group === 'preset') return this.currentPreset();
    return this.deps.getScrubMode(this.scrubClass());
  }

  /** "Button names" (K10): the family the controller's labels use, stored at once. */
  chooseGlyphs(choice: PadGlyphs): void {
    if (!this.deps.applyControlChanges || (this.deps.getPadGlyphs?.() ?? 'auto') === choice) return;
    this.deps.applyControlChanges({ padGlyphs: choice });
    this.changed(`controls-glyphs-${choice}`);
  }

  /** Swap sticks: the right stick moves and the left aims, stored at once. */
  toggleSwapSticks(): void {
    if (!this.deps.applyControlChanges) return;
    this.deps.applyControlChanges({ swapSticks: !(this.deps.getSwapSticks?.() ?? false) });
    this.changed('btn-controls-swap-sticks');
  }

  // ---------------------------------------------------------------- the Right-hand keys preset (DESIGN-212 §6)

  /** The row shows only under the new defaults (under legacy the stored preset is ignored). */
  private presetShown(): boolean {
    return this.canRemap() && CONTROLS_DEFAULTS_VERSION === 'v2';
  }

  /** The preset in force, read from the defaults in force (the host builds them from the stored preset). */
  private currentPreset(): ControlPreset {
    return presetOfDefaults(this.defaults());
  }

  /**
   * A Right-hand keys choice. When Floss, Surge or Scan have keys of the player's own it asks first,
   * because the preset clears them (§5.5); otherwise it switches at once.
   */
  choosePreset(preset: ControlPreset): void {
    if (!this.presetShown() || preset === this.currentPreset()) return;
    if (presetReplacesOwnKeys(this.deps.getTable(), this.defaults())) {
      // Cancel goes back to the choice still in force (the radio that is checked).
      this.returnIds = [`controls-preset-${this.currentPreset()}`];
      this.panel = { kind: 'preset', preset };
      this.render('btn-controls-preset-switch');
      return;
    }
    this.applyPreset(preset);
  }

  /** Switch, under the question. */
  confirmPreset(): void {
    const p = this.panel;
    if (p?.kind !== 'preset') return;
    this.applyPreset(p.preset);
  }

  /** Stores the preset with Floss, Surge and Scan back to its keys, and says the keys now in force. */
  private applyPreset(preset: ControlPreset): void {
    this.panel = null;
    this.deps.applyControlChanges?.(presetChanges(preset));
    const table = this.deps.getTable();
    this.announce(fillLabels(this.t(PRESET_DONE), PRESET_ACTIONS.map((a) => (table.kbm[a][0] ? this.label(table.kbm[a][0]) : ''))));
    this.changed(`controls-preset-${preset}`);
  }

  // ---------------------------------------------------------------- remap (2.7)

  private canRemap(): boolean {
    return Boolean(this.deps.applyControlChanges && this.deps.getDefaultsTable);
  }

  private defaults(): BindingTable {
    return this.deps.getDefaultsTable?.() ?? this.deps.getTable();
  }

  private t(english: string): string {
    return this.deps.translate ? this.deps.translate(english) : english;
  }

  private label(token: string): string {
    return tokenLabel(token, { family: this.deps.getPadFamily(), labels: webKeyLabels.labels(), t: (s) => this.t(s) });
  }

  private activeId(): string | null {
    const active = this.backdrop?.ownerDocument?.activeElement;
    return active && typeof HTMLElement !== 'undefined' && active instanceof HTMLElement && active.id ? active.id : null;
  }

  /**
   * Opens capture for a chip's Change or "+ Add" (F14). What is held now (the Enter, Space or A that
   * opened it) is ignored until it is released. No timeout; Cancel, Esc, Cmd-. and pad B cancel.
   */
  startEdit(cls: BindingClass, action: ControlActionName, mode: 'add' | 'change', oldToken?: string): void {
    if (!this.canRemap()) return;
    const opener = this.activeId();
    this.returnIds = [
      ...(opener && opener.startsWith('controls-') ? [opener] : []),
      `controls-add-${cls}-${action}`,
      `controls-chip-${cls}-${action}-0`,
    ];
    this.panel = { kind: 'capture', cls, action, mode, ...(oldToken !== undefined ? { oldToken } : {}) };
    this.captureHeldKeys = new Set(this.keysDown);
    this.captureHeldPad = this.padButtons;
    if (action === 'moveUp' || action === 'moveDown' || action === 'moveLeft' || action === 'moveRight') this.moveOpen = true;
    this.deps.playUiTap?.();
    this.render('controls-capture-prompt');
  }

  /** Closes the open panel without changing anything; focus goes back to where it started. */
  cancelPanel(): void {
    if (!this.panel) return;
    this.panel = null;
    this.render(this.returnIds);
  }

  /** "Choose from a list…": every input validate accepts for this action and device class (A38). */
  chooseFromList(): void {
    const p = this.panel;
    if (p?.kind !== 'capture') return;
    const tokens = listTokens(this.deps.getTable(), this.defaults(), p.action, p.cls);
    this.panel = { ...this.editOf(p), kind: 'list', tokens };
    this.render(tokens.length > 0 ? 'controls-list-0' : 'btn-controls-panel-cancel');
  }

  pickFromList(token: string): void {
    const p = this.panel;
    if (p?.kind !== 'list') return;
    this.submit(this.editOf(p), token);
  }

  /** A key, mouse button or controller button captured: refused, a conflict, a warning, or done. */
  private submit(edit: RemapEdit, token: string | null, fallbackLabel = ''): void {
    if (token === null) {
      this.refuse(edit, 'unknownToken', fallbackLabel);
      return;
    }
    const v = validateBinding(this.deps.getTable(), this.defaults(), {
      platform: 'web',
      action: edit.action,
      cls: edit.cls,
      token,
      mode: edit.mode,
      oldToken: edit.oldToken,
    });
    if (v.status === 'refused') {
      this.refuse(edit, v.reason, this.label(token));
    } else if (v.status === 'duplicate') {
      // Already this action's: nothing changes, and the result is said as for any other.
      this.finish(edit, token);
    } else if (v.status === 'conflict') {
      this.panel = {
        ...edit,
        kind: 'conflict',
        token,
        other: v.other,
        offers: v.offers,
        replaceBlocked: v.replaceBlocked === 'needsOne',
        ...(v.warning ? { warning: v.warning } : {}),
      };
      const first = v.offers[0];
      this.render(first === 'cancel' ? 'btn-controls-panel-cancel' : `btn-controls-panel-${first}`);
    } else if (v.warning && remapWarningShown(v.warning, this.deps.onMac())) {
      // Shift and Enter everywhere, Space on a Mac (DESIGN-212 §6): "Use {0}" or Cancel first.
      this.panel = { ...edit, kind: 'warning', token, warning: v.warning };
      this.render('btn-controls-panel-use');
    } else {
      this.applyEdit(edit, token);
    }
  }

  private refuse(edit: RemapEdit, reason: Extract<RemapPanel, { kind: 'refused' }>['reason'], label: string): void {
    this.panel = {
      kind: 'refused',
      cls: edit.cls,
      action: edit.action,
      reason,
      label,
      retry: { mode: edit.mode, ...(edit.oldToken !== undefined ? { oldToken: edit.oldToken } : {}) },
    };
    this.render('btn-controls-panel-change');
  }

  private editOf(p: RemapEdit): RemapEdit {
    return { cls: p.cls, action: p.action, mode: p.mode, ...(p.oldToken !== undefined ? { oldToken: p.oldToken } : {}) };
  }

  /** Swap, Replace or Cancel on a conflict (K7); a warning that applies still comes before the edit. */
  resolveConflict(choice: 'swap' | 'replace' | 'cancel'): void {
    const p = this.panel;
    if (p?.kind !== 'conflict') return;
    if (choice === 'cancel') {
      this.cancelPanel();
      return;
    }
    if (!p.offers.includes(choice)) return;
    if (p.warning && remapWarningShown(p.warning, this.deps.onMac())) {
      this.panel = { ...this.editOf(p), kind: 'warning', token: p.token, warning: p.warning, resolve: choice };
      this.render('btn-controls-panel-use');
      return;
    }
    this.applyEdit(this.editOf(p), p.token, choice);
  }

  /** "Use {0}" on a warning (Shift, Space or Enter). */
  confirmWarning(): void {
    const p = this.panel;
    if (p?.kind !== 'warning') return;
    this.applyEdit(this.editOf(p), p.token, p.resolve);
  }

  private applyEdit(edit: RemapEdit, token: string, resolve?: 'swap' | 'replace'): void {
    const defaults = this.defaults();
    const result = applyBindingEdit(this.deps.getTable(), defaults, 'web', {
      op: edit.mode,
      class: edit.cls,
      action: edit.action,
      token,
      ...(edit.oldToken !== undefined ? { oldToken: edit.oldToken } : {}),
      ...(resolve ? { resolve } : {}),
    });
    if (result.status === 'refused') {
      this.refuse(edit, result.reason ?? 'unknownToken', this.label(token));
      return;
    }
    if (result.status !== 'ok') {
      this.cancelPanel();
      return;
    }
    this.deps.applyControlChanges?.({ [edit.cls]: overridesFor(result.table, defaults, edit.cls) });
    this.finish(edit, token);
  }

  /** The result: the live region says it and focus goes back to the row (BP §5). */
  private finish(edit: RemapEdit, token: string): void {
    this.panel = null;
    this.announce(fillLabels(this.t('{0} is now {1}.'), [this.t(controlActionName(edit.action)), this.label(token)]));
    const at = this.deps.getTable()[edit.cls][edit.action].indexOf(token);
    this.changed([...(at >= 0 ? [`controls-chip-${edit.cls}-${edit.action}-${at}`] : []), ...this.returnIds]);
  }

  /** A chip's ✕. The last slot of an action that has a default stays (K6): the reason and Change show. */
  removeChip(cls: BindingClass, action: ControlActionName, token: string): void {
    if (!this.canRemap()) return;
    const defaults = this.defaults();
    const result = applyBindingEdit(this.deps.getTable(), defaults, 'web', { op: 'remove', class: cls, action, token });
    this.returnIds = [`controls-add-${cls}-${action}`, `controls-chip-${cls}-${action}-0`];
    if (result.status === 'refused') {
      this.panel = { kind: 'refused', cls, action, reason: result.reason ?? 'needsOne', label: this.label(token), change: { action, token } };
      this.render('btn-controls-panel-change');
      return;
    }
    this.panel = null;
    this.deps.applyControlChanges?.({ [cls]: overridesFor(result.table, defaults, cls) });
    this.changed([`controls-chip-${cls}-${action}-0`, ...this.returnIds]);
  }

  /** Change on a refusal: capture for that chip (remove) or again for the same edit (capture). */
  changeFromRefusal(): void {
    const p = this.panel;
    if (p?.kind !== 'refused') return;
    if (p.change) this.startEdit(p.cls, p.change.action, 'change', p.change.token);
    else if (p.retry) this.startEdit(p.cls, p.action, p.retry.mode, p.retry.oldToken);
  }

  /** While capturing, a mouse button is the input (the left button and middle click are refused on the web). */
  captureMouse(button: number): void {
    const p = this.panel;
    if (p?.kind !== 'capture' || p.cls !== 'kbm') return;
    this.submit(this.editOf(p), `m:${button}`);
  }

  /** Reset this input or Reset all: asks first (§2.13). */
  requestReset(scope: 'kbm' | 'pad' | 'all'): void {
    if (!this.canRemap()) return;
    this.returnIds = [scope === 'all' ? 'btn-controls-reset-all' : `btn-controls-reset-${scope}`];
    this.panel = { kind: 'reset', scope };
    this.render('btn-controls-reset-confirm');
  }

  confirmReset(): void {
    const p = this.panel;
    if (p?.kind !== 'reset') return;
    this.panel = null;
    if (p.scope === 'all') {
      this.deps.applyControlChanges?.(RESET_ALL_CHANGES);
      this.announce(this.t('All controls are back to the default.'));
    } else {
      this.deps.applyControlChanges?.({ [p.scope]: null });
      this.announce(fillLabels(this.t('{0} controls are back to the default.'), [this.t(controlInputName(p.scope))]));
    }
    this.changed(this.returnIds);
  }

  /** "Reset this row": the action's stored slots go, so it reads its defaults again. */
  resetRow(cls: BindingClass, action: ControlActionName): void {
    if (!this.canRemap()) return;
    this.panel = null;
    this.deps.applyControlChanges?.({ [cls]: { [action]: null } });
    this.changed([`controls-chip-${cls}-${action}-0`, `controls-add-${cls}-${action}`]);
  }

  /** Move's four direction rows (K8). */
  toggleMoveRows(): void {
    this.moveOpen = !this.moveOpen;
    this.render('btn-controls-move-rows');
  }

  private announce(text: string): void {
    this.announcement = text;
    const live = this.live;
    if (!live) return;
    // Cleared first, so the same words twice are said twice.
    live.textContent = '';
    setTimeout(() => {
      if (this.live === live) live.textContent = text;
    }, 50);
  }

  /** A key while capturing: Esc and Cmd-. cancel, Tab moves, the panel's buttons press, anything else is the input. */
  private captureKey(e: KeyboardEvent, p: Extract<RemapPanel, { kind: 'capture' }>): void {
    e.stopPropagation();
    e.stopImmediatePropagation?.();
    if (e.key === 'Escape' || (e.metaKey && e.key === '.')) {
      e.preventDefault();
      this.cancelPanel();
      return;
    }
    const target = asElement(e.target);
    if ((e.key === 'Enter' || e.key === ' ') && target?.closest('.controls-panel-actions')) return;
    e.preventDefault();
    if (e.repeat || this.captureHeldKeys.has(e.code) || p.cls !== 'kbm') return;
    const hid = hidFromCode(e.code);
    this.submit(this.editOf(p), hid === null ? null : hidToken(hid), e.key || e.code);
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

  private changed(focusId?: string | readonly string[]): void {
    this.deps.playUiTap?.();
    this.opts.onChanged?.();
    this.render(focusId);
  }

  // ---------------------------------------------------------------- controller

  /** Every controller sample while the screen is open. Returns true: the screen owns the controller. */
  handleGamepadSample(snap: GamepadSnapshot): boolean {
    const before = this.padButtons;
    this.padButtons = snap.buttons;
    if (this.panel?.kind === 'capture') {
      this.padWasConnected = snap.connected;
      this.padSamples++;
      this.capturePad(snap, before, this.panel);
      return true;
    }
    // A controller that connects while the screen is open opens its section (never during a capture).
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
        // B closes an open panel first, then the screen.
        if (this.panel) this.cancelPanel();
        else this.close();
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
        const active = asElement(this.sheet()?.ownerDocument.activeElement ?? null);
        if (active && this.sheet()?.contains(active) && active.matches(FOCUSABLE_SEL)) active.click();
        else this.moveControllerFocus('next');
        break;
      }
      default:
        break;
    }
    return true;
  }

  /**
   * A controller sample while capturing (F14, A24): buttons held when capture opened are ignored until
   * released; B cancels; the first new button is the input, for a Controller edit on a standard pad.
   */
  private capturePad(snap: GamepadSnapshot, before: number, p: Extract<RemapPanel, { kind: 'capture' }>): void {
    this.captureHeldPad &= snap.buttons;
    const down = snap.buttons & ~before & ~this.captureHeldPad;
    if (down === 0) return;
    if (down & (1 << 1)) {
      this.cancelPanel();
      return;
    }
    if (p.cls !== 'pad' || this.deps.getPadMapping?.() !== 'standard') return;
    for (let i = 0; i < 16; i++) {
      if (down & (1 << i)) {
        this.submit(this.editOf(p), `p:${i}`);
        return;
      }
    }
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
    // The graphics card over this screen owns the keys: Enter presses its Reload.
    if (!this.backdrop || isGraphicsFailureCardOpen()) return;
    if (e.isTrusted) this.clearControllerFocus();
    if (e.isTrusted) this.setFooter('keys');
    if (!e.repeat) this.keysDown.add(e.code);
    // Capture takes every key but Tab first (registered in the capture phase, F14).
    const capture = this.panel?.kind === 'capture' ? this.panel : null;
    if (capture && e.key !== 'Tab') {
      this.captureKey(e, capture);
      return;
    }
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
      // Esc closes an open panel first, then the screen.
      if (this.panel) this.cancelPanel();
      else this.close();
      return;
    }
    const target = asElement(e.target);
    if (e.key === 'Tab') {
      const items = this.focusables();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = this.backdrop.ownerDocument.activeElement as HTMLElement | null;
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
      const group = target.dataset.group as ChoiceGroup;
      const choices = holdChoices(group);
      const at = choices.indexOf(this.holdValue(group));
      this.chooseHold(group, choices[(at + arrow + choices.length) % choices.length]);
      // A preset that asks first has moved focus to its Switch button.
      if (this.panel?.kind !== 'preset') this.sheet()?.querySelector<HTMLElement>(`#controls-${group}-${this.holdValue(group)}`)?.focus();
    }
  };

  private readonly keyUpHandler = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
    this.captureHeldKeys.delete(e.code);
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

  /** A mouse button while capturing is the input; the screen's own buttons still work with the left button. */
  private readonly mouseCaptureHandler = (e: MouseEvent): void => {
    if (!e.isTrusted || this.panel?.kind !== 'capture') return;
    const el = asElement(e.target);
    if (e.button === 0 && el && this.backdrop?.contains(el) && el.closest('button')) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.button === 2) this.swallowContextMenu = true;
    this.captureMouse(e.button);
  };

  private readonly contextMenuHandler = (e: MouseEvent): void => {
    if (!this.swallowContextMenu && this.panel?.kind !== 'capture') return;
    this.swallowContextMenu = false;
    e.preventDefault();
    e.stopPropagation();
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
      // A click outside closes the screen, never while a panel is open (a refused left-click lands here).
      if (e.target === this.backdrop && !this.panel) this.close();
    });
    this.backdrop.addEventListener('click', (e) => this.onClick(e));
    this.backdrop.addEventListener('pointerdown', this.pointerHandler, true);
    root.appendChild(this.backdrop);
    doc.defaultView?.addEventListener('keydown', this.keyHandler, true);
    doc.defaultView?.addEventListener('keyup', this.keyUpHandler, true);
    doc.defaultView?.addEventListener('mousedown', this.mouseCaptureHandler, true);
    doc.defaultView?.addEventListener('contextmenu', this.contextMenuHandler, true);
    // The polite live region for results ("Floss is now L."), kept across redraws.
    this.live = doc.createElement('p');
    this.live.className = 'sr-only';
    this.live.setAttribute('aria-live', 'polite');
    this.live.id = 'controls-live';
    const releaseLanguage = uiTranslator.onLanguageChange(() => this.render());
    // A label learned or a layout read while the screen is open shows at once (2.3c).
    const releaseLabels = webKeyLabels.onChange(() => this.render());
    this.releaseLanguage = () => {
      releaseLanguage();
      releaseLabels();
    };
    this.render(this.opts.focus === 'scrub' ? `controls-scrub-${this.deps.getScrubMode(this.scrubClass())}` : `controls-tab-${this.input}`);
  }

  private onClick(e: MouseEvent): void {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>('button') : null;
    if (!el || !this.backdrop?.contains(el)) return;
    if (e.isTrusted && e.detail > 0) this.clearControllerFocus();
    const id = el.id;
    if (this.onRemapClick(el)) return;
    if (id === 'btn-controls-done') this.close();
    else if (el.getAttribute('role') === 'radio' && el.dataset.group && el.dataset.value) this.chooseHold(el.dataset.group, el.dataset.value);
    else if (id === 'btn-controls-steer') this.toggleSteer();
    else if (id === 'btn-controls-swap-sticks') this.toggleSwapSticks();
    else if (id === 'btn-controls-left-shift') this.toggleLeftShift();
    else if (id === 'btn-controls-shift-confirm') this.confirmLeftShift();
    else if (id === 'btn-controls-shift-cancel') this.cancelLeftShift();
    else if (id === 'btn-controls-tutorial') this.playTutorial();
    else if (el.getAttribute('role') === 'tab' && el.dataset.input) this.selectInput(el.dataset.input as GuideInput);
  }

  /** The remap controls' clicks; true when the click was one of them. */
  private onRemapClick(el: HTMLElement): boolean {
    const id = el.id;
    const cls = el.dataset.cls as BindingClass | undefined;
    const action = el.dataset.action as ControlActionName | undefined;
    const edit = el.dataset.edit;
    if (edit && cls && action) {
      if (edit === 'add') this.startEdit(cls, action, 'add');
      else if (edit === 'change' && el.dataset.token) this.startEdit(cls, action, 'change', el.dataset.token);
      else if (edit === 'remove' && el.dataset.token) this.removeChip(cls, action, el.dataset.token);
      return true;
    }
    if (el.dataset.resetRow && cls && action) this.resetRow(cls, action);
    else if (el.dataset.reset === 'kbm' || el.dataset.reset === 'pad' || el.dataset.reset === 'all') this.requestReset(el.dataset.reset);
    else if (id === 'btn-controls-panel-cancel') this.panel?.kind === 'conflict' ? this.resolveConflict('cancel') : this.cancelPanel();
    else if (id === 'btn-controls-panel-list') this.chooseFromList();
    else if (id === 'btn-controls-panel-swap') this.resolveConflict('swap');
    else if (id === 'btn-controls-panel-replace') this.resolveConflict('replace');
    else if (id === 'btn-controls-panel-use') this.confirmWarning();
    else if (id === 'btn-controls-panel-change') this.changeFromRefusal();
    else if (id === 'btn-controls-reset-confirm') this.confirmReset();
    else if (id === 'btn-controls-preset-switch') this.confirmPreset();
    else if (id === 'btn-controls-move-rows') this.toggleMoveRows();
    else if (el.classList.contains('controls-list-item') && el.dataset.token) this.pickFromList(el.dataset.token);
    else return false;
    return true;
  }

  private playTutorial(): void {
    const input = this.input;
    const play = this.opts.onPlayTutorial;
    this.close();
    if (play) play(input);
    else openHostTutorial(this.returnFocusTo, input);
  }

  /** Redraws the screen, keeping focus and scroll; `focusId` moves focus there instead. */
  private render(focusId?: string | readonly string[]): void {
    const backdrop = this.backdrop;
    if (!backdrop) return;
    const doc = backdrop.ownerDocument;
    const active = doc.activeElement;
    const keep = focusId ?? (typeof HTMLElement !== 'undefined' && active instanceof HTMLElement && backdrop.contains(active) ? active.id : '');
    const keepIds = typeof keep === 'string' ? [keep] : keep;
    const keepController = this.controllerFocus !== null;
    const scroll = backdrop.querySelector<HTMLElement>('.controls-body')?.scrollTop ?? 0;
    this.controllerFocus = null;
    const model = this.model();
    this.familyShown = model.family;
    backdrop.innerHTML = controlsScreenHtml(model);
    if (this.live) backdrop.appendChild(this.live);
    const body = backdrop.querySelector<HTMLElement>('.controls-body');
    if (body) body.scrollTop = scroll;
    const found = keepIds.map((id) => (id ? backdrop.querySelector<HTMLElement>(`#${id}`) : null)).find((el) => el !== null);
    const target = found ?? backdrop.querySelector<HTMLElement>('#btn-controls-done');
    if (!target) return;
    if (keepController) this.markControllerFocus(target);
    else target.focus({ preventScroll: true });
  }

  /** Removes the screen without calling onClose (the screen under it is going away). */
  dispose(): void {
    this.backdrop?.ownerDocument.defaultView?.removeEventListener('keydown', this.keyHandler, true);
    this.backdrop?.ownerDocument.defaultView?.removeEventListener('keyup', this.keyUpHandler, true);
    this.backdrop?.ownerDocument.defaultView?.removeEventListener('mousedown', this.mouseCaptureHandler, true);
    this.backdrop?.ownerDocument.defaultView?.removeEventListener('contextmenu', this.contextMenuHandler, true);
    this.live = null;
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

/** A capture is open on the screen (the connection toasts wait, K5). */
export function isControlsCaptureActive(): boolean {
  return current?.isCapturing() ?? false;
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
  if (current) return isGraphicsFailureCardOpen() || current.handleGamepadSample(snap);
  if (!tutorial) return false;
  // True also for the press that closes the guide, so it cannot act on the pause sheet under it.
  tutorial.handleGamepadSample(snap, isGraphicsFailureCardOpen());
  return true;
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
    controllerPages: true,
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

/**
 * The connection toast to show now, once per session per kind (K5); marks it shown. The controller toast
 * names the first controller slot of the Controls action in the live table, in the family's glyphs
 * (DESIGN-212 §3.4), translated whole and then filled.
 */
export function takeConnectionToast(kind: 'pad' | 'keys', c: Omit<ConnectionToastContext, 'shown' | 'controlsOpen'>): string | null {
  const t = (english: string) => uiTranslator.t(english);
  const slot = kind === 'pad' && !toastsShown.pad ? (webControlTable().pad.controlsOverlay[0] ?? null) : null;
  const viewLabel = slot === null ? null : tokenLabel(slot, { family: hostDeps?.getPadFamily() ?? webPadFamily(null), labels: {}, t });
  const msg = connectionToast(kind, { ...c, shown: toastsShown[kind], controlsOpen: isControlsScreenOpen() }, viewLabel, t);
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

/** The guide's view of this browser: the Controls screen's and the How to Play guide's (F5.1). */
export function webGuideEnv(p: {
  keyboardSeen: boolean;
  pad: { id: string; mapping: string } | null;
  lastGameplayInput: GuideInput | null;
  /** A controller has sent input (the browser exposes it only then). */
  padActive: boolean;
  /** The screen has been touched since the page opened. */
  touchSeen: boolean;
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
    padActive: p.padActive,
    touchSeen: p.touchSeen,
  };
}
