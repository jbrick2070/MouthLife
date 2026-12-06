import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import type { SessionInputCommand } from '../src/engine/sim/WorldSession';
import { ViewSwitch } from '../src/quest/cockpit/viewSwitch';
import { XR_BUTTON, type PadLike } from '../src/quest/input/QuestInput';
import { PlayClock } from '../src/quest/playClock';
import { QuestRun } from '../src/quest/run';
import { loadQuestSave, memoryStorage } from '../src/quest/save';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q3a (docs/quest-cockpit.md §4): Y takes the player from the cab to the table and back on
// the same live run. The sim keeps stepping through both fades; the session object, its clock, the save
// and the run's awards carry straight across; nothing finishes twice. Driven the way main.ts drives a
// frame: sample, take the view actions (Y holds the controls), step, then the switch's frame.

const IDLE: SessionInputCommand = { moveX: 0, moveZ: 0, scrubHeld: false, aimWorldPos: null, fireFlossRequested: false, fireRinseRequested: false, fireDiscloseRequested: false };
const pad = (axes: number[], pressed: number[] = []): PadLike => ({
  axes,
  buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
});

function quest(id: string) {
  const base = memoryStorage();
  const saveBus = new EventBus();
  const saves = loadQuestSave(saveBus, base, 1_760_000_000_000);
  const run = new QuestRun(saves, saveBus, () => 1_760_000_000_000, true);
  const stage = new QuestStage();
  const city = stage.mount(PLAYABLE_CARTRIDGES[id], saves.getSave());
  run.attach(city.bus, city.cartridge, () => city.session.getElapsedSec());
  const clock = new PlayClock();
  const input = clock.input;
  const view = new ViewSwitch('cab');
  input.setView('cab');
  const heading = city.session.probeFacingRad;
  let t = 0;
  let completes = 0;
  city.bus.on('mission:complete', () => completes++);
  /** One 72 Hz frame: the left stick, Y down or not. */
  const frame = (stick: [number, number], y = false) => {
    const left = pad([0, 0, stick[0], stick[1]], y ? [XR_BUTTON.secondary] : []);
    clock.sample({ left, right: pad([0, 0, 0, 0]), keys: null, head: { x: 32, y: 20, z: 40 }, boardCentre: { x: 32, y: 0, z: 16 }, aim: null, cabHeading: heading });
    if (input.takeViewActions().map && view.press()) input.holdUntilNeutral();
    clock.frame(t, (dt, take) => city.session.step(dt, take()));
    const sw = view.frame(1 / 72);
    if (sw) {
      input.setView(sw);
      input.holdUntilNeutral();
    }
    t += 1000 / 72;
  };
  return { base, saves, run, stage, city, input, view, frame, completes: () => completes, heading };
}

describe('the map room on the same run', () => {
  it('Y to the table and back: the sim never stops, one session, a held stick waits for rest both ways', () => {
    const q = quest('world_1');
    const session = q.city.session;
    for (let i = 0; i < 72; i++) q.frame([0, -1]);
    const x0 = session.probePos.x;
    expect(x0).toBeGreaterThan(9); // drove east along the cab's heading
    // Y with the stick still forward: the fade runs, the switch comes, and the sim steps every frame.
    const sims: number[] = [];
    q.frame([0, -1]);
    q.frame([0, -1], true);
    for (let i = 0; i < 40; i++) {
      q.frame([0, -1]);
      sims.push(session.getElapsedSec());
    }
    expect(q.view.view).toBe('table');
    for (let i = 1; i < sims.length; i++) expect(sims[i]).toBeGreaterThanOrEqual(sims[i - 1]);
    expect(sims[sims.length - 1] - sims[0]).toBeCloseTo(39 / 72, 1);
    // The held stick has not moved HYDRA-1 since Y (beyond the step in flight).
    const held = session.probePos.x;
    for (let i = 0; i < 20; i++) q.frame([0, -1]);
    expect(session.probePos.x).toBeCloseTo(held, 6);
    expect(q.input.neutralWait).toContain('move');
    // Let go, push again: it drives at the table (head-to-board bearing: north, away from the head).
    q.frame([0, 0]);
    const z1 = session.probePos.z;
    for (let i = 0; i < 20; i++) q.frame([0, -1]);
    expect(session.probePos.z).toBeLessThan(z1 - 0.5);
    // Y back with the stick held: the same wait, then the cab's own heading again.
    q.frame([0, -1], true);
    for (let i = 0; i < 40; i++) q.frame([0, -1]);
    expect(q.view.view).toBe('cab');
    const back = { ...session.probePos };
    for (let i = 0; i < 20; i++) q.frame([0, -1]);
    expect(session.probePos).toEqual(back);
    q.frame([0, 0]);
    for (let i = 0; i < 36; i++) q.frame([0, -1]);
    expect(session.probePos.x).toBeGreaterThan(back.x + 1);
    expect(Math.abs(session.probePos.z - back.z)).toBeLessThan(0.05);
    // One session, one run, one mount the whole way.
    expect(q.stage.city!.session).toBe(session);
    expect(session.isRunning()).toBe(true);
    q.stage.dispose();
  });

  it('Pulp Rescue: the rescue clock runs through the fade; a finish at the table is awarded once', () => {
    const q = quest('pulp_rescue');
    const session = q.city.session;
    const ions = q.saves.getSave().fluorideIons;
    for (let i = 0; i < 10; i++) q.frame([0, 0]);
    const before = session.getRemainingRescueSec();
    q.frame([0, 0], true);
    const during: number[] = [];
    for (let i = 0; i < 30; i++) {
      q.frame([0, 0]);
      during.push(session.getRemainingRescueSec());
    }
    expect(q.view.view).toBe('table');
    // The countdown kept going, frame by frame, through the fade and the switch.
    expect(during[0]).toBeLessThan(before);
    expect(before - during[during.length - 1]).toBeCloseTo(31 / 72, 1);
    // Finish at the table.
    session.cartridge.districts.forEach((_d, i) => session.grid.sealDistrict(i));
    q.frame([0, 0]);
    q.frame([0, 0]);
    expect(session.isRunning()).toBe(false);
    expect(q.completes()).toBe(1);
    const r = q.run.report!;
    expect(r).toMatchObject({ mode: 'PULP_RESCUE', won: true });
    const awarded = q.saves.getSave().fluorideIons;
    expect(awarded).toBe(ions + r.bonusRescueIons);
    // Back to the cab and on: nothing finishes or pays out again; the saved copy agrees.
    q.frame([0, 0], true);
    for (let i = 0; i < 60; i++) q.frame([0, 0]);
    expect(q.view.view).toBe('cab');
    expect(q.completes()).toBe(1);
    expect(q.saves.getSave().fluorideIons).toBe(awarded);
    q.saves.flushIfChanged();
    const reloaded = loadQuestSave(new EventBus(), q.base, 1_760_000_000_000).getSave();
    expect(reloaded.fluorideIons).toBe(awarded);
    expect(q.run.events.filter((e) => e.type === 'mission:complete')).toHaveLength(1);
    q.stage.dispose();
  });

  it('a step with IDLE input still runs the sim (sanity: the fixture steps)', () => {
    const q = quest('world_1');
    const t0 = q.city.session.getElapsedSec();
    q.city.session.step(1 / 60, IDLE);
    expect(q.city.session.getElapsedSec()).toBeGreaterThan(t0);
    q.stage.dispose();
  });
});
