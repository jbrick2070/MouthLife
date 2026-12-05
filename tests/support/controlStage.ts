// A stage driven through the real controls path, test-only: physical presses go to the resolver,
// the resolver publishes into the mailbox, each fixed step takes it, merges it into the session
// command (zipActive and surgeAutoReady read from the session, as the step does) and steps the real
// WorldSession at 60 Hz. Its twin is native-apple/Tests/MouthLifeCoreTests/Support/ControlStage.swift.
// Used by the 2.6a session vectors (A7 Floss repeat, A8 Surge auto-fire, hands-free).

import { FLOSS_LENGTH } from '../../src/config/gameConfig';
import { effectiveTable, parseControlModel } from '../../src/engine/controls/controlBindings';
import { ControlMailbox } from '../../src/engine/controls/controlMailbox';
import { emptyMergeState, type MergeCommand, mergeCommand } from '../../src/engine/controls/controlMerge';
import { type AnalogLevels, ControlResolver, type ResolverSettings } from '../../src/engine/controls/controlResolver';
import { EventBus } from '../../src/engine/EventBus';
import { SaveSystem } from '../../src/engine/persistence/SaveSystem';
import { WorldSession } from '../../src/engine/sim/WorldSession';
import type { MouthLifeSaveV2, WorldCartridge } from '../../src/engine/types';

export const STAGE_DT = 1 / 60;
/** Today's web keys (legacy table): E Floss, Q Surge, R Scan, Space scrub, W up. */
export const KEY = { floss: 'k:8', surge: 'k:20', scan: 'k:21', scrub: 'k:44', up: 'k:26' } as const;

const IDLE: MergeCommand = {
  moveX: 0,
  moveZ: 0,
  scrubHeld: false,
  aimWorldPos: null,
  fireFlossRequested: false,
  fireRinseRequested: false,
  fireDiscloseRequested: false,
};

export class ControlStage {
  readonly bus = new EventBus();
  readonly session = new WorldSession(this.bus);
  readonly resolver: ControlResolver;
  readonly mailbox = new ControlMailbox();
  readonly mergeState = emptyMergeState();
  analog: AnalogLevels = { stickX: 0, stickZ: 0, aimX: 0, aimZ: 0, aimLive: false };
  steps = 0;
  /** Step numbers (1-based count after the step) of each Floss slice, and whether it zipped. */
  readonly slices: { step: number; zipped: boolean }[] = [];
  readonly rinses: number[] = [];
  readonly readies: number[] = [];

  constructor(cart: WorldCartridge, mode: 'ARCADE' | 'PULP_RESCUE', settings: ResolverSettings, editSave?: (save: MouthLifeSaveV2) => void) {
    const save = new SaveSystem(this.bus).load(1_700_000_000_000);
    editSave?.(save);
    this.bus.on('floss:sliced', (e) => this.slices.push({ step: this.steps + 1, zipped: e.zipped }));
    this.bus.on('rinse:surged', () => this.rinses.push(this.steps + 1));
    this.bus.on('surge:ready', () => this.readies.push(this.steps + 1));
    this.session.loadCartridge(cart, save, mode);
    this.resolver = new ControlResolver(effectiveTable(parseControlModel(null), 'web', 'legacy'), settings);
  }

  press(token: string, aim: { x: number; z: number } | null = null): void {
    this.resolver.press(token, 'dom', true, aim);
  }

  release(token: string): void {
    this.resolver.release(token, 'dom');
  }

  /** A let-go (pause, a mode change, a screen change): the resolver and the merge state. */
  letGo(): void {
    this.resolver.letGo();
    this.mergeState.zipConsumedHold = false;
  }

  /** One fixed step through the controls path; returns the command the session got. */
  step(base: MergeCommand = IDLE): MergeCommand {
    this.resolver.publish(this.mailbox, this.analog);
    const cmd = mergeCommand(
      base,
      this.mailbox.take(),
      {
        probe: this.session.probePos,
        flossLength: FLOSS_LENGTH,
        zipActive: this.session.probeZip !== null,
        surgeAutoReady: this.session.surgeAutoFireReady,
      },
      this.mergeState
    );
    this.session.step(STAGE_DT, cmd);
    this.steps++;
    return cmd;
  }

  run(n: number, base: MergeCommand = IDLE): void {
    for (let i = 0; i < n; i++) this.step(base);
  }
}
