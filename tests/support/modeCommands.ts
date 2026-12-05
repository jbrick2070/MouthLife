// The completion bot's command streams for A14-modes (slice 2.6a), test-only. Each one plays through
// the real controls path: the bot's wishes become presses and releases of today's web keys on the
// resolver, which publishes into the mailbox; each step takes it and merges it into the session
// command (zipActive and surgeAutoReady from the session, as the step does). Movement is the base
// (the HUD stick). Its twin is native-apple/Tests/MouthLifeCoreTests/Support/ModeCommands.swift: the
// same streams, step for step.

import { FLOSS_LENGTH } from '../../src/config/gameConfig';
import { effectiveTable, parseControlModel } from '../../src/engine/controls/controlBindings';
import { ControlMailbox } from '../../src/engine/controls/controlMailbox';
import { emptyMergeState, mergeCommand } from '../../src/engine/controls/controlMerge';
import { ControlResolver, type ResolverSettings } from '../../src/engine/controls/controlResolver';
import type { Vec2 } from '../../src/engine/types';
import type { BotCommandFor } from './completionBot';
import { KEY } from './controlStage';

/** The stick magnitude cycle A14-auto uses: full, then 0.5, just over and just under 0.06. */
export const AUTO_MAGNITUDES: readonly number[] = [...Array<number>(27).fill(1), 0.5, 0.0601, 0.05];
/** A Floss press is held this many steps (0.5 s) past the bot's last wish, so a repeat fires in between. */
export const FLOSS_HOLD_STEPS = 30;

function controls(settings: ResolverSettings) {
  const resolver = new ControlResolver(effectiveTable(parseControlModel(null), 'web', 'legacy'), settings);
  return { resolver, mailbox: new ControlMailbox(), state: emptyMergeState() };
}

/**
 * Toggle (A14-modes): Space is tapped once on the first step and the latch stays on all run, so the
 * brush also scrubs standing still (at a gap mouth, while cracking armour), unlike hold. Floss, Surge
 * and Scan are taps of their keys whenever the bot wants them; movement is the bot's, at full speed.
 */
export function toggleModeCommand(): BotCommandFor {
  const { resolver: r, mailbox, state } = controls({ scrubMode: 'toggle', flossMode: 'tap', surgeMode: 'press' });
  const tap = (token: string) => {
    r.press(token, 'dom', true);
    r.release(token, 'dom');
  };
  let first = true;
  return (intent, session) => {
    if (first) {
      tap(KEY.scrub);
      first = false;
    }
    if (intent.fireFloss) tap(KEY.floss);
    if (intent.fireRinse) tap(KEY.surge);
    if (intent.fireDisclose) tap(KEY.scan);
    r.publish(mailbox);
    return mergeCommand(
      {
        moveX: intent.moveX,
        moveZ: intent.moveZ,
        scrubHeld: false,
        aimWorldPos: intent.aimWorldPos,
        fireFlossRequested: false,
        fireRinseRequested: false,
        fireDiscloseRequested: false,
      },
      mailbox.take(),
      { probe: session.probePos, flossLength: FLOSS_LENGTH, zipActive: session.probeZip !== null, surgeAutoReady: session.surgeAutoFireReady },
      state
    );
  };
}

/**
 * Auto + Floss repeat + Surge auto-fire (A14-modes): scrub comes only from the auto rule (the stick
 * magnitude follows AUTO_MAGNITUDES, as in A14-auto); Floss is pressed when the bot wants it (released
 * and pressed again if it is still held) and held FLOSS_HOLD_STEPS past that wish, so repeats fire at
 * the last aim and a zip made by the hold is not repeated (F13); Surge is never pressed, only
 * auto-fire fires it; Scan is a tap.
 */
export function autoRepeatFireCommand(): BotCommandFor {
  const { resolver: r, mailbox, state } = controls({ scrubMode: 'auto', flossMode: 'repeat', surgeMode: 'autoFire' });
  let step = 0;
  let holding = false;
  let holdUntil = 0;
  let aim: Vec2 | null = null;
  return (intent, session) => {
    const k = AUTO_MAGNITUDES[step % AUTO_MAGNITUDES.length];
    if (intent.fireFloss) {
      if (holding) r.release(KEY.floss, 'dom');
      r.press(KEY.floss, 'dom', true);
      holding = true;
      holdUntil = step + FLOSS_HOLD_STEPS;
      aim = intent.aimWorldPos;
    } else if (holding && step >= holdUntil) {
      r.release(KEY.floss, 'dom');
      holding = false;
      aim = null;
    }
    if (intent.fireDisclose) {
      r.press(KEY.scan, 'dom', true);
      r.release(KEY.scan, 'dom');
    }
    r.publish(mailbox);
    step++;
    return mergeCommand(
      {
        moveX: intent.moveX * k,
        moveZ: intent.moveZ * k,
        scrubHeld: false,
        aimWorldPos: holding ? aim : null,
        fireFlossRequested: false,
        fireRinseRequested: false,
        fireDiscloseRequested: false,
      },
      mailbox.take(),
      { probe: session.probePos, flossLength: FLOSS_LENGTH, zipActive: session.probeZip !== null, surgeAutoReady: session.surgeAutoFireReady },
      state
    );
  };
}
