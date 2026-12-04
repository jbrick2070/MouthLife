import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ClockController } from '../src/engine/ClockController';
import { EventBus } from '../src/engine/EventBus';

/**
 * W3: WebKit (every iPhone browser and the Home Screen app) delivers `visibilitychange` as a queued
 * task, so a frame can run with the page already visible before the event's handler. The time away
 * must count once, whichever comes first, and a lost event must never stop the clock.
 *
 * A stand-in page with only `visibilityState`, as in tests/lateBrush.test.ts; frames are fed by hand.
 */

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function phone() {
  const page = { visibilityState: 'visible' as 'visible' | 'hidden', addEventListener: () => {}, removeEventListener: () => {} };
  vi.stubGlobal('document', page);
  const start = new Date(2026, 5, 1, 7, 30).getTime();
  vi.setSystemTime(start);
  const clock = new ClockController(new EventBus());
  let renderFrames = 0;
  let simSteps = 0;
  clock.setCallbacks(
    () => void simSteps++,
    () => void renderFrames++
  );
  let perfMs = 0;
  let wallMs = start;
  clock.tickFrame(perfMs);

  /** The page in view for this long, 60 frames a second. */
  const frames = (sec: number): void => {
    for (let i = 0; i < Math.round(sec * 60); i++) {
      perfMs += 1000 / 60;
      wallMs += 1000 / 60;
      vi.setSystemTime(Math.round(wallMs));
      clock.tickFrame(perfMs);
    }
  };

  /** The phone locked for this long: no frames run, and both clocks move on (audio kept it awake). */
  const locked = (sec: number): void => {
    page.visibilityState = 'hidden';
    clock.noteHidden(Date.now());
    perfMs += sec * 1000;
    wallMs += sec * 1000;
    vi.setSystemTime(Math.round(wallMs));
    page.visibilityState = 'visible';
  };

  /** The visibilitychange handler running (late, as WebKit may deliver it). */
  const visibleEvent = (): void => clock.noteVisible(Date.now(), perfMs);

  return { clock, frames, locked, visibleEvent, counts: () => ({ renderFrames, simSteps }) };
}

describe('W3: the time the page was hidden counts once', () => {
  it('a frame that runs before the late visible event does not count the time away twice', () => {
    const { clock, frames, locked, visibleEvent } = phone();
    clock.startPacer();
    frames(10);
    locked(60);
    frames(1 / 60); // one visible frame before the event
    visibleEvent();
    expect(clock.getPacerElapsedSec()).toBeCloseTo(70, 1);
    frames(5);
    expect(clock.getPacerElapsedSec()).toBeCloseTo(75, 1);
  });

  it('with no visible event at all, the clock keeps running and counts the gap once', () => {
    const { clock, frames, locked, counts } = phone();
    clock.startPacer();
    frames(10);
    locked(60);
    const before = counts();
    frames(5);
    expect(clock.getPacerElapsedSec()).toBeCloseTo(75, 1);
    expect(counts().renderFrames - before.renderFrames).toBe(300);
    expect(counts().simSteps).toBeGreaterThan(before.simSteps);
  });

  it('paused, or waiting between stages, while hidden: nothing is added', () => {
    const paused = phone();
    paused.clock.startPacer();
    paused.frames(10);
    paused.clock.setPacerPaused(true);
    paused.locked(60);
    paused.frames(1 / 60);
    paused.visibleEvent();
    paused.frames(1);
    expect(paused.clock.getPacerElapsedSec()).toBeCloseTo(10, 1);

    const waiting = phone();
    waiting.clock.startPacer();
    waiting.frames(121);
    waiting.clock.holdPacerForNextStage();
    waiting.locked(60);
    waiting.frames(1 / 60);
    waiting.visibleEvent();
    waiting.frames(1);
    expect(waiting.clock.getPacerElapsedSec()).toBe(120);
    expect(waiting.clock.getPacerOverflowSec()).toBe(0);
  });
});
