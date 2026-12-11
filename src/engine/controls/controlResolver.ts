// The controls resolver (DESIGN §2.5; twin:
// native-apple/Sources/MouthLifeCore/Controls/ControlResolver.swift), pinned by
// tests/fixtures/controlBindings.json, resolver and pad.
//
// Pure and main-thread only: input adapters report presses and releases of physical tokens per lane,
// the resolver turns them into actions with the live table, and publish() hands levels and edges to
// the mailbox the fixed step reads.
//
// - A token is held while any lane holds it; an edge happens only when no lane held it before.
// - One hold per action: a tap action fires again only after all of its tokens are released.
// - A press that is not fresh (a key repeat; a polled input not yet seen released) does nothing.
// - Polled lanes (controller, GCKeyboard) are unarmed for a token still down at a let-go until it
//   is seen released, and an action with an unarmed token waits until all of its tokens on that
//   lane are released (A handing off to RT, or X to RB, does not count as a fresh press).
// - A token that is bound to nothing is held too, so a table change that keeps holds (retable, the
//   Ship 1 toggles) can bind a key that is already down.
// - Edges stay here until publish(); each remembers the lanes that raised or joined it, so one lane
//   going away (letGoLane, dropEdges) takes back only what it alone asked for.
// - Immediate actions come back from press() for the adapter to act on: pause (which also lets go),
//   controlsOverlay, toggleAutoScrub, and on the web the global mute and fullscreen.
// - While paused, stage presses are ignored; global presses work, and pause itself resumes.
// - Each class has its own scrub mode (DESIGN-212 §2.2a): `scrubMode` for keys and mouse buttons,
//   `padScrubMode` for the controller, each with its own toggle latch and suppressions.

import { type ControlMailbox, emptyMailbox, type ControlMailboxState } from './controlMailbox';
import {
  type BindingClass,
  type BindingTable,
  CONTROL_ACTIONS,
  CONTROLS_DEFAULTS_VERSION,
  type ControlsDefaultsVersion,
  type ControlActionName,
  type FlossMode,
  parseControlModel,
  type ScrubMode,
  surgeModeInForce,
  type SurgeMode,
  withToggledAutoScrub,
} from './controlBindings';

export type ControlLane = 'dom' | 'mouse' | 'pad' | 'appkit' | 'gckeyboard' | 'uipress' | 'pointer';
export type ImmediateAction = 'pause' | 'controlsOverlay' | 'toggleAutoScrub' | 'mute' | 'fullscreen';

const POLLED_LANES: ReadonlySet<ControlLane> = new Set(['pad', 'gckeyboard']);
const IMMEDIATE: ReadonlySet<ControlActionName> = new Set(['pause', 'controlsOverlay', 'toggleAutoScrub', 'mute', 'fullscreen']);
const SCOPE = new Map(CONTROL_ACTIONS.map((a) => [a.name, a.scope] as const));

export interface ResolverSettings {
  /** The keyboard and mouse scrub mode. */
  scrubMode: ScrubMode;
  /** The controller's scrub mode (DESIGN-212 §2.2a); hold when left out. */
  padScrubMode?: ScrubMode;
  flossMode: FlossMode;
  surgeMode: SurgeMode;
}

/** A token's class: `p:` is the controller's, `k:` and `m:` the keyboard and mouse's. */
const classOf = (token: string): BindingClass => (token.startsWith('p:') ? 'pad' : 'kbm');
const MOVE_ACTIONS: readonly ControlActionName[] = ['moveUp', 'moveDown', 'moveLeft', 'moveRight'];

/** The analog levels the controller adapter reads itself (after its dead zones). */
export interface AnalogLevels {
  stickX: number;
  stickZ: number;
  aimX: number;
  aimZ: number;
  aimLive: boolean;
}

const NO_ANALOG: AnalogLevels = { stickX: 0, stickZ: 0, aimX: 0, aimZ: 0, aimLive: false };

type TapEdge = 'floss' | 'surge' | 'scan';

export class ControlResolver {
  private actionOf = new Map<string, ControlActionName>();
  private tokensOf = new Map<ControlActionName, string[]>();
  private settings: Required<ResolverSettings>;
  private readonly held = new Map<string, Set<ControlLane>>();
  /** `lane|token` pairs on polled lanes still down at a let-go: a press needs a release first. */
  private readonly unarmed = new Set<string>();
  /** Scrub tokens a resetScrub() let go of: they count again only once pressed again. */
  private readonly scrubSuppressed = new Set<string>();
  /** Each class's "Tap on, tap off" latch. */
  private readonly toggleLatch: Record<BindingClass, boolean> = { kbm: false, pad: false };
  private paused = false;
  private clearOnPublish = false;
  private readonly edges = { flossFire: false, flossAimSet: false, flossAimX: 0, flossAimZ: 0, surgeFire: false, scanFire: false };
  /** The lanes that raised or joined each pending edge, and the lane whose stick gave the Floss its aim. */
  private readonly edgeLanes: Record<TapEdge, Set<ControlLane>> = { floss: new Set(), surge: new Set(), scan: new Set() };
  private flossAimLane: ControlLane | null = null;
  private readonly update: ControlMailboxState = emptyMailbox();

  constructor(table: BindingTable, settings: ResolverSettings) {
    this.settings = withPad(settings);
    this.indexTable(table);
  }

  /** A class's scrub mode. */
  private modeOf(cls: BindingClass): ScrubMode {
    return cls === 'pad' ? this.settings.padScrubMode : this.settings.scrubMode;
  }

  private indexTable(table: BindingTable): void {
    this.actionOf = new Map();
    this.tokensOf = new Map();
    for (const { name } of CONTROL_ACTIONS) {
      const tokens = [...table.kbm[name], ...table.pad[name]];
      this.tokensOf.set(name, tokens);
      for (const t of tokens) if (!this.actionOf.has(t)) this.actionOf.set(t, name);
    }
  }

  /** The action a token is bound to, or null. */
  action(token: string): ControlActionName | null {
    return this.actionOf.get(token) ?? null;
  }

  private actionHeld(action: ControlActionName, except?: string): boolean {
    for (const t of this.tokensOf.get(action) ?? []) {
      if (t !== except && (this.held.get(t)?.size ?? 0) > 0) return true;
    }
    return false;
  }

  /**
   * A press of a physical token on a lane. `aim` is the controller's right-stick direction at the
   * press, kept by the first Floss before a step. Returns the immediate actions to act on now.
   */
  press(token: string, lane: ControlLane, fresh: boolean, aim: { x: number; z: number } | null = null): ImmediateAction[] {
    if (!fresh) return [];
    const polled = POLLED_LANES.has(lane);
    if (polled && this.unarmed.has(`${lane}|${token}`)) return [];
    const action = this.actionOf.get(token);
    if (this.paused && (!action || (SCOPE.get(action) === 'stage' && action !== 'pause'))) return [];
    if (polled && action && (this.tokensOf.get(action) ?? []).some((t) => this.unarmed.has(`${lane}|${t}`))) {
      // The action is still down from before a let-go on this lane: this token waits with it.
      this.unarmed.add(`${lane}|${token}`);
      return [];
    }
    let lanes = this.held.get(token);
    if (!lanes) {
      lanes = new Set();
      this.held.set(token, lanes);
    }
    const tokenWasHeld = lanes.size > 0;
    lanes.add(lane);
    if (!action) return [];
    if (tokenWasHeld || this.actionHeld(action, token)) {
      this.joinPendingEdge(action, lane);
      return [];
    }
    if (IMMEDIATE.has(action)) {
      if (action === 'pause') this.letGo();
      return [action as ImmediateAction];
    }
    switch (action) {
      case 'floss':
        if (!this.edges.flossFire) {
          this.edges.flossFire = true;
          this.edges.flossAimSet = aim !== null;
          this.edges.flossAimX = aim?.x ?? 0;
          this.edges.flossAimZ = aim?.z ?? 0;
          this.flossAimLane = aim !== null ? lane : null;
        }
        this.edgeLanes.floss.add(lane);
        break;
      case 'surge':
        this.edges.surgeFire = true;
        this.edgeLanes.surge.add(lane);
        break;
      case 'scan':
        this.edges.scanFire = true;
        this.edgeLanes.scan.add(lane);
        break;
      case 'scrub': {
        const cls = classOf(token);
        if (this.modeOf(cls) === 'toggle') this.toggleLatch[cls] = !this.toggleLatch[cls];
        break;
      }
      default:
        break; // movement is a level
    }
    return [];
  }

  /** A press of an action already held joins its edge while that edge is still pending. */
  private joinPendingEdge(action: ControlActionName, lane: ControlLane): void {
    if (action === 'floss' && this.edges.flossFire) this.edgeLanes.floss.add(lane);
    else if (action === 'surge' && this.edges.surgeFire) this.edgeLanes.surge.add(lane);
    else if (action === 'scan' && this.edges.scanFire) this.edgeLanes.scan.add(lane);
  }

  private clearEdges(): void {
    this.edges.flossFire = false;
    this.edges.flossAimSet = false;
    this.edges.flossAimX = 0;
    this.edges.flossAimZ = 0;
    this.edges.surgeFire = false;
    this.edges.scanFire = false;
    this.edgeLanes.floss.clear();
    this.edgeLanes.surge.clear();
    this.edgeLanes.scan.clear();
    this.flossAimLane = null;
  }

  /** A release of a physical token on a lane. A release on a polled lane arms that token again. */
  release(token: string, lane: ControlLane): void {
    this.unarmed.delete(`${lane}|${token}`);
    const lanes = this.held.get(token);
    if (!lanes || !lanes.delete(lane)) return;
    if (lanes.size === 0) {
      this.held.delete(token);
      this.scrubSuppressed.delete(token);
    }
  }

  /** A polled lane attaches or recovers with these tokens already down: none of them fires until released. */
  baseline(lane: ControlLane, downTokens: readonly string[]): void {
    for (const t of downTokens) this.unarmed.add(`${lane}|${t}`);
  }

  /** Every let-go trigger (§5.6): held set, toggle latch, levels and edges go; polled lanes re-baseline. */
  letGo(): void {
    for (const [token, lanes] of this.held) {
      for (const lane of lanes) if (POLLED_LANES.has(lane)) this.unarmed.add(`${lane}|${token}`);
    }
    this.held.clear();
    this.scrubSuppressed.clear();
    this.toggleLatch.kbm = false;
    this.toggleLatch.pad = false;
    this.clearEdges();
    this.clearOnPublish = true;
  }

  /**
   * One lane goes on its own while the others stay (Android gives another window the controller;
   * the controller is suspended): its tokens are released, unarmed if it is polled, and the edges
   * only it raised or joined since the last publish are dropped.
   */
  letGoLane(lane: ControlLane): void {
    for (const [token, lanes] of this.held) {
      if (!lanes.delete(lane)) continue;
      if (POLLED_LANES.has(lane)) this.unarmed.add(`${lane}|${token}`);
      if (lanes.size === 0) {
        this.held.delete(token);
        this.scrubSuppressed.delete(token);
      }
    }
    if (lane === 'pad') this.clearPadLatch();
    this.dropEdges(lane);
  }

  /** A scrub the controller tapped on ends with it: nothing is left to tap it off. */
  clearPadLatch(): void {
    this.toggleLatch.pad = false;
  }

  /** The edges only this lane raised or joined since the last publish are dropped; its holds stay. */
  dropEdges(lane: ControlLane): void {
    const drop = (kind: TapEdge): boolean => {
      const lanes = this.edgeLanes[kind];
      return lanes.delete(lane) && lanes.size === 0;
    };
    if (drop('floss')) {
      this.edges.flossFire = false;
      this.edges.flossAimSet = false;
      this.edges.flossAimX = 0;
      this.edges.flossAimZ = 0;
      this.flossAimLane = null;
    } else if (this.flossAimLane === lane) {
      this.edges.flossAimSet = false;
      this.edges.flossAimX = 0;
      this.edges.flossAimZ = 0;
      this.flossAimLane = null;
    }
    if (drop('surge')) this.edges.surgeFire = false;
    if (drop('scan')) this.edges.scanFire = false;
  }

  /**
   * After toggleAutoScrub: that class's scrub holds and toggle latch go; movement, the other class's
   * scrub and other held tokens keep going. A scrub token of the class still held counts again only
   * once pressed again, unless the new mode is auto.
   */
  resetScrub(scrubMode: ScrubMode, cls: BindingClass = 'kbm'): void {
    if (cls === 'pad') this.settings.padScrubMode = scrubMode;
    else this.settings.scrubMode = scrubMode;
    this.toggleLatch[cls] = false;
    if (scrubMode === 'auto') return;
    for (const t of this.tokensOf.get('scrub') ?? []) if (classOf(t) === cls && this.held.has(t)) this.scrubSuppressed.add(t);
  }

  /**
   * The toggleAutoScrub action (§2.7, F5), in this order: the read-modify-write of the stored value
   * (`raw`, null when no key is stored) under the defaults version, for the class of the token pressed
   * (DESIGN-212 §2.2a), first; then resetScrub of that class with its new mode, never a let-go. The
   * adapter stores the returned value and shows the toast that names the way back.
   */
  toggleAutoScrub(
    raw: string | null,
    version: ControlsDefaultsVersion = CONTROLS_DEFAULTS_VERSION,
    cls: BindingClass = 'kbm'
  ): { raw: string; scrubMode: ScrubMode } {
    const next = withToggledAutoScrub(raw, version, cls);
    const model = parseControlModel(next, version);
    const scrubMode = cls === 'pad' ? model.padScrubMode : model.scrubMode;
    this.resetScrub(scrubMode, cls);
    return { raw: next, scrubMode };
  }

  /** A new table or settings: implies letGo(). */
  setTable(table: BindingTable, settings: ResolverSettings): void {
    this.indexTable(table);
    this.settings = withPad(settings);
    this.letGo();
  }

  /**
   * A new table or settings that keeps every hold: the Ship 1 toggles (auto-scrub, Left Shift), which
   * take effect at once, even on a key already down. A change of a class's scrub mode turns that
   * class's toggle latch off.
   */
  retable(table: BindingTable, settings: ResolverSettings): void {
    this.indexTable(table);
    const next = withPad(settings);
    if (next.scrubMode !== this.settings.scrubMode) this.toggleLatch.kbm = false;
    if (next.padScrubMode !== this.settings.padScrubMode) this.toggleLatch.pad = false;
    this.settings = next;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  /** The keyboard and mouse scrub mode. */
  get scrubMode(): ScrubMode {
    return this.settings.scrubMode;
  }

  /** The controller's scrub mode. */
  get padScrubMode(): ScrubMode {
    return this.settings.padScrubMode;
  }

  /** A class's part of the scrub level: its latch in toggle mode, else one of its scrub tokens held and not suppressed. */
  private scrubPart(cls: BindingClass): boolean {
    if (this.modeOf(cls) === 'toggle') return this.toggleLatch[cls];
    return (this.tokensOf.get('scrub') ?? []).some((t) => classOf(t) === cls && this.held.has(t) && !this.scrubSuppressed.has(t));
  }

  /** A move token of the class is held. */
  private moveHeld(cls: BindingClass): boolean {
    return MOVE_ACTIONS.some((a) => (this.tokensOf.get(a) ?? []).some((t) => classOf(t) === cls && (this.held.get(t)?.size ?? 0) > 0));
  }

  /**
   * Auto-scrub applies to the move in use (DESIGN-212 §2.2a): the keyboard mode is auto and a key or
   * mouse button moves, or the controller mode is auto and the D-pad or the stick moves. With no key or
   * button move and the stick centred (the touch stick, pointer steering, which scrub by themselves),
   * the keyboard and mouse mode applies, as the device's own setting.
   */
  private autoScrubLevel(analog: AnalogLevels): boolean {
    const kbmMove = this.moveHeld('kbm');
    const padMove = this.moveHeld('pad') || analog.stickX !== 0 || analog.stickZ !== 0;
    if (!kbmMove && !padMove) return this.settings.scrubMode === 'auto';
    return (this.settings.scrubMode === 'auto' && kbmMove) || (this.settings.padScrubMode === 'auto' && padMove);
  }

  /** The levels now, edges excluded. */
  levels(analog: AnalogLevels = NO_ANALOG): ControlMailboxState {
    const u = this.update;
    const h = (a: ControlActionName) => (this.actionHeld(a) ? 1 : 0);
    u.moveX = h('moveRight') - h('moveLeft');
    u.moveZ = h('moveDown') - h('moveUp');
    u.stickX = analog.stickX;
    u.stickZ = analog.stickZ;
    u.aimX = analog.aimX;
    u.aimZ = analog.aimZ;
    u.aimLive = analog.aimLive;
    u.scrubHeld = this.scrubPart('kbm') || this.scrubPart('pad');
    u.scrubWhileMoving = this.autoScrubLevel(analog);
    u.flossHeld = this.settings.flossMode === 'repeat' && this.actionHeld('floss');
    u.surgeAuto = surgeModeInForce(this.settings.surgeMode) === 'autoFire';
    u.flossFire = false;
    u.flossAimSet = false;
    u.flossAimX = 0;
    u.flossAimZ = 0;
    u.surgeFire = false;
    u.scanFire = false;
    return u;
  }

  /** Hands levels and pending edges to the mailbox. After a let-go the mailbox is cleared first. */
  publish(mailbox: ControlMailbox, analog: AnalogLevels = NO_ANALOG): void {
    if (this.clearOnPublish) {
      mailbox.clear();
      this.clearOnPublish = false;
    }
    const u = this.levels(analog);
    Object.assign(u, this.edges);
    mailbox.merge(u);
    this.clearEdges();
  }
}

/** Settings with the controller's scrub mode filled in (hold when left out). */
function withPad(settings: ResolverSettings): Required<ResolverSettings> {
  return { ...settings, padScrubMode: settings.padScrubMode ?? 'hold' };
}

// ---------------------------------------------------------------- the controller's buttons

/** Trigger hysteresis (Mac's proven values, adopted by the web): press above 0.35, release at or below 0.25. */
export const TRIGGER_ENGAGE = 0.35;
export const TRIGGER_RELEASE = 0.25;
/** Standard-mapping indices read through the hysteresis: LT and RT. */
export const ANALOG_TRIGGER_INDICES: readonly number[] = [6, 7];

export function nextTriggerHeld(held: boolean, value: number): boolean {
  if (value > TRIGGER_ENGAGE) return true;
  if (value <= TRIGGER_RELEASE) return false;
  return held;
}

/**
 * Which of the standard buttons 0–15 are held, as a bit mask, from their values: LT and RT through
 * the hysteresis, every other button at 0.5 or more.
 */
export function nextPadHeld(previous: number, values: readonly number[]): number {
  let mask = 0;
  for (let i = 0; i < 16; i++) {
    const v = values[i] ?? 0;
    const on = ANALOG_TRIGGER_INDICES.includes(i) ? nextTriggerHeld((previous & (1 << i)) !== 0, v) : v >= 0.5;
    if (on) mask |= 1 << i;
  }
  return mask;
}
