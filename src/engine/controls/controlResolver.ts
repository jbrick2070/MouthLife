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
//   is seen released.
// - Immediate actions come back from press() for the adapter to act on: pause (which also lets go),
//   controlsOverlay, toggleAutoScrub, and on the web the global mute and fullscreen.
// - While paused, stage presses are ignored; global presses work, and pause itself resumes.

import { type ControlMailbox, emptyMailbox, type ControlMailboxState } from './controlMailbox';
import {
  type BindingTable,
  CONTROL_ACTIONS,
  type ControlActionName,
  type FlossMode,
  type ScrubMode,
  type SurgeMode,
} from './controlBindings';

export type ControlLane = 'dom' | 'mouse' | 'pad' | 'appkit' | 'gckeyboard' | 'uipress' | 'pointer';
export type ImmediateAction = 'pause' | 'controlsOverlay' | 'toggleAutoScrub' | 'mute' | 'fullscreen';

const POLLED_LANES: ReadonlySet<ControlLane> = new Set(['pad', 'gckeyboard']);
const IMMEDIATE: ReadonlySet<ControlActionName> = new Set(['pause', 'controlsOverlay', 'toggleAutoScrub', 'mute', 'fullscreen']);
const SCOPE = new Map(CONTROL_ACTIONS.map((a) => [a.name, a.scope] as const));

export interface ResolverSettings {
  scrubMode: ScrubMode;
  flossMode: FlossMode;
  surgeMode: SurgeMode;
}

/** The analog levels the controller adapter reads itself (after its dead zones). */
export interface AnalogLevels {
  stickX: number;
  stickZ: number;
  aimX: number;
  aimZ: number;
  aimLive: boolean;
}

const NO_ANALOG: AnalogLevels = { stickX: 0, stickZ: 0, aimX: 0, aimZ: 0, aimLive: false };

export class ControlResolver {
  private actionOf = new Map<string, ControlActionName>();
  private tokensOf = new Map<ControlActionName, string[]>();
  private settings: ResolverSettings;
  private readonly held = new Map<string, Set<ControlLane>>();
  /** `lane|token` pairs on polled lanes still down at a let-go: a press needs a release first. */
  private readonly unarmed = new Set<string>();
  /** Scrub tokens a resetScrub() let go of: they count again only once pressed again. */
  private readonly scrubSuppressed = new Set<string>();
  private toggleLatch = false;
  private paused = false;
  private clearOnPublish = false;
  private readonly edges = { flossFire: false, flossAimSet: false, flossAimX: 0, flossAimZ: 0, surgeFire: false, scanFire: false };
  private readonly update: ControlMailboxState = emptyMailbox();

  constructor(table: BindingTable, settings: ResolverSettings) {
    this.settings = { ...settings };
    this.indexTable(table);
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
    if (POLLED_LANES.has(lane) && this.unarmed.has(`${lane}|${token}`)) return [];
    const action = this.actionOf.get(token);
    if (!action) return [];
    if (this.paused && SCOPE.get(action) === 'stage' && action !== 'pause') return [];
    let lanes = this.held.get(token);
    if (!lanes) {
      lanes = new Set();
      this.held.set(token, lanes);
    }
    const tokenWasHeld = lanes.size > 0;
    lanes.add(lane);
    if (tokenWasHeld || this.actionHeld(action, token)) return [];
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
        }
        break;
      case 'surge':
        this.edges.surgeFire = true;
        break;
      case 'scan':
        this.edges.scanFire = true;
        break;
      case 'scrub':
        if (this.settings.scrubMode === 'toggle') this.toggleLatch = !this.toggleLatch;
        break;
      default:
        break; // movement is a level
    }
    return [];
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
    this.toggleLatch = false;
    this.edges.flossFire = false;
    this.edges.flossAimSet = false;
    this.edges.flossAimX = 0;
    this.edges.flossAimZ = 0;
    this.edges.surgeFire = false;
    this.edges.scanFire = false;
    this.clearOnPublish = true;
  }

  /**
   * After toggleAutoScrub: scrub holds and the toggle latch go, movement and other held tokens keep
   * going. A scrub token still held counts again only once pressed again, unless the new mode is auto.
   */
  resetScrub(scrubMode: ScrubMode): void {
    this.settings.scrubMode = scrubMode;
    this.toggleLatch = false;
    if (scrubMode === 'auto') return;
    for (const t of this.tokensOf.get('scrub') ?? []) if (this.held.has(t)) this.scrubSuppressed.add(t);
  }

  /** A new table or settings: implies letGo(). */
  setTable(table: BindingTable, settings: ResolverSettings): void {
    this.indexTable(table);
    this.settings = { ...settings };
    this.letGo();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  get scrubMode(): ScrubMode {
    return this.settings.scrubMode;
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
    if (this.settings.scrubMode === 'toggle') {
      u.scrubHeld = this.toggleLatch;
    } else {
      u.scrubHeld = (this.tokensOf.get('scrub') ?? []).some((t) => this.held.has(t) && !this.scrubSuppressed.has(t));
    }
    u.scrubWhileMoving = this.settings.scrubMode === 'auto';
    u.flossHeld = this.settings.flossMode === 'repeat' && this.actionHeld('floss');
    u.surgeAuto = this.settings.surgeMode === 'autoFire';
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
    this.edges.flossFire = false;
    this.edges.flossAimSet = false;
    this.edges.flossAimX = 0;
    this.edges.flossAimZ = 0;
    this.edges.surgeFire = false;
    this.edges.scanFire = false;
  }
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
