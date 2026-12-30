import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rideKitMock = vi.hoisted(() => ({
  failNext: false,
  acquires: 0,
  releases: 0,
  deferred: null as null | { resolve: () => void; reject: (err: Error) => void },
}));

vi.mock('../src/quest/finale/rideKit', () => ({
  GRAND_RIDE: 'grand',
  loadRideKit: () => {
    if (rideKitMock.failNext) {
      rideKitMock.failNext = false;
      return Promise.reject(new Error('simulated rideKit compile failure'));
    }
    const makeKit = () => ({ picture: { close: () => undefined }, models: new Map() });
    if (rideKitMock.deferred) {
      const d = rideKitMock.deferred;
      return new Promise((res, rej) => {
        d.resolve = () => res(makeKit());
        d.reject = (err: Error) => rej(err);
      });
    }
    return Promise.resolve(makeKit());
  },
  acquireRideKit: (city: string) => {
    if (rideKitMock.failNext) {
      rideKitMock.failNext = false;
      return Promise.reject(new Error('simulated rideKit compile failure'));
    }
    rideKitMock.acquires++;
    const makeKit = () => ({
      city,
      picture: { close: () => undefined },
      texture: new THREE.Texture(),
      models: new Map(),
    });
    if (rideKitMock.deferred) {
      const d = rideKitMock.deferred;
      return new Promise((res, rej) => {
        d.resolve = () => res(makeKit());
        d.reject = (err: Error) => rej(err);
      });
    }
    return Promise.resolve(makeKit());
  },
  releaseRideKit: () => {
    rideKitMock.releases++;
  },
  markRideKitTexturesDirty: () => undefined,
}));

vi.mock('../src/quest/finale/RideWorld', () => ({
  RideWorld: class {
    readonly root = new THREE.Group();
    readonly pose = { x: 0, y: 3, z: 0, yaw: 0, speed: 9.5 };
    pokedAt = -1;
    forgetTouch(): void {
      this.pokedAt = -1;
    }
    step(): void {}
    celebrate(): void {}
    hug(): void {}
    poke(): boolean {
      return false;
    }
    dispose(): void {
      this.root.removeFromParent();
    }
  },
}));

import {
  ENDING_SQUEEZES,
  ENDING_TIMES,
  FINALE_HOST_IDS,
  FINALE_TIMES,
  endingNotes,
  finaleNotes,
  type FinaleNote,
  type MolarFinish,
} from '../src/config/cityFinale';
import { tourNotes } from '../src/config/finaleTour';
import { cityArtForHost } from '../src/config/citySkylines';
import { VR_TOUR_LEAD, VR_TOUR_START, VR_TOUR_STILLS } from '../src/quest/finale/vrTour';
import { EventBus } from '../src/engine/EventBus';
import {
  endingRideT,
  FinaleDirector,
  SKIP_HOLD_SEC,
  ringNotes,
  LAUNCH_WAIT_SEC,
  pickFinaleKind,
  type FinaleHapticCue,
} from '../src/quest/finale/finaleDirector';
import { computeVictoryHitRects } from '../src/quest/panel/cards/victoryCard';
import { validateButtonRects } from '../src/quest/panel/uiKit';
import {
  OverlayInputGuard,
  REPORT_COUNTUP_SEC,
  VICTORY_ARM_SEC,
  buildVictoryViewModel,
  reportCountUp,
  revealedStarCount,
} from '../src/quest/panel/victoryModel';
import { QUEST_CAMPAIGN_WORLD_IDS, QUEST_FLIGHT_WORLD_IDS, questMolarFinishes, recordQuestMission, type QuestMissionReport } from '../src/quest/run';
import { loadQuestSave, memoryStorage } from '../src/quest/save';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

function makeDone(worldId: string, grade: QuestMissionReport['breakdown']['grade'] = 'FLUORAPATITE_GOLD', mode: 'ARCADE' | 'PULP_RESCUE' = 'ARCADE', won = true) {
  return {
    mode,
    worldId,
    won,
    unlockedHistoryNoteId: null,
    breakdown: {
      restorationPts: 5000,
      techniquePts: 4200,
      ecologyPts: 2600,
      parTimePts: 1900,
      totalScore: 13700,
      grade,
      cleanlinessPct: 97,
      sitesRestored: 10,
      sitesTotal: 10,
      elapsedSec: 155,
      ionsEarned: 120,
    },
  };
}

import { RIDE_END_SEC, RING_FLIGHT } from '../src/quest/finale/ridePath';

describe('Quest Finale trigger rules & Starlight Sparkle finishes', () => {
  it('sets justMastered only on the run that newly completes the 5th campaign city, and reflects finishes immediately', () => {
    const bus = new EventBus();
    const saves = loadQuestSave(bus, memoryStorage(), 1_760_000_000_000);

    // Clear cities 1..4 -> city finale only, never ending yet.
    for (let i = 0; i < 4; i++) {
      const id = QUEST_CAMPAIGN_WORLD_IDS[i];
      const rep = recordQuestMission(saves, makeDone(id, i === 0 ? 'FLUORAPATITE_GOLD' : 'A'), PLAYABLE_CARTRIDGES[id], [], 1_760_000_000_000 + i * 1000);
      expect(rep.campaignMastered).toBe(false);
      expect(rep.justMastered).toBe(false);
      expect(pickFinaleKind(rep)).toBe('city');
    }

    const midFinishes = questMolarFinishes(saves.getSave());
    expect(midFinishes).toEqual(['pristine', 'polished', 'polished', 'polished', 'empty']);

    // Clear city 5 for the first time -> justMastered = true -> city+ending!
    const rep5 = recordQuestMission(saves, makeDone('world_5', 'FLUORAPATITE_GOLD'), PLAYABLE_CARTRIDGES.world_5, [], 1_760_000_010_000);
    expect(rep5.campaignMastered).toBe(true);
    expect(rep5.justMastered).toBe(true);
    expect(pickFinaleKind(rep5)).toBe('city+ending');
    expect(questMolarFinishes(saves.getSave())).toEqual(['pristine', 'polished', 'polished', 'polished', 'pristine']);

    // Re-clearing city 1 after mastery -> campaignMastered stays true, justMastered is false -> city only!
    const repRepeat = recordQuestMission(saves, makeDone('world_1', 'S'), PLAYABLE_CARTRIDGES.world_1, [], 1_760_000_020_000);
    expect(repRepeat.campaignMastered).toBe(true);
    expect(repRepeat.justMastered).toBe(false);
    expect(pickFinaleKind(repRepeat)).toBe('city');

    // Pulp Rescue -> pulp (never city skyline finale); Arcade non-campaign loss -> none.
    expect(pickFinaleKind({ mode: 'PULP_RESCUE', worldId: 'pulp_rescue', won: true, justMastered: false })).toBe('pulp');
    expect(pickFinaleKind({ mode: 'PULP_RESCUE', worldId: 'pulp_rescue', won: false, justMastered: false })).toBe('pulp');
    expect(pickFinaleKind({ mode: 'ARCADE', worldId: 'world_1', won: false, justMastered: false })).toBe('none');
  });
});

describe('FinaleDirector timeline, audio cursor, haptics, pause, and B-hold skip guard', () => {
  const torontoPlan = cityArtForHost('toronto')!.finale!;
  const allPlans = FINALE_HOST_IDS.map((id) => cityArtForHost(id)!.finale!);
  const allGold: MolarFinish[] = ['pristine', 'pristine', 'pristine', 'pristine', 'pristine'];

  it('scores the extra flight from its own medal without changing campaign medals', () => {
    const score = (journeyFinish: MolarFinish) => {
      const dir = new FinaleDirector({
        kind: 'city', worldIndex: QUEST_FLIGHT_WORLD_IDS.indexOf('world_7'),
        plan: cityArtForHost('lantern_canals')!.finale!, finishes: allGold,
        journeyFinish, reducedMotion: false, viewMode: 'lookouts', atTop: true,
      });
      const played: FinaleNote[] = [];
      for (let i = 0; i < 31 * 72 && !dir.isDone; i++) {
        const notes: FinaleNote[] = [];
        dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: false }, notes, []);
        played.push(...notes);
      }
      expect(dir.finishes).toEqual(Array(5).fill('pristine'));
      return played;
    };
    expect(score('pristine')).not.toEqual(score('clean'));
  });

  it.each(['world_6', 'world_8', 'world_7'])('%s earns a 30-second flight in either view and leaves all five cusps unchanged', (id) => {
    const saves = loadQuestSave(new EventBus(), memoryStorage(), 1_760_000_000_000);
    const city = PLAYABLE_CARTRIDGES[id];
    const rep = recordQuestMission(saves, makeDone(id, 'S'), city, [], 1_760_000_001_000);
    expect(pickFinaleKind(rep)).toBe('city');
    expect(rep.campaignMastered).toBe(false);
    expect(rep.journeyFinish).toBe('polished');
    const replay = recordQuestMission(saves, makeDone(id, 'B'), city, [], 1_760_000_002_000);
    expect(replay.journeyFinish).toBe('polished');
    expect(questMolarFinishes(saves.getSave())).toEqual(Array(5).fill('empty'));
    const plan = cityArtForHost(city.hostId)!.finale!;
    for (const viewMode of ['lookouts', 'ride'] as const) {
      const dir = new FinaleDirector({
        kind: 'city', worldIndex: QUEST_FLIGHT_WORLD_IDS.indexOf(id), plan, finishes: questMolarFinishes(saves.getSave()),
        journeyFinish: rep.journeyFinish,
        reducedMotion: false, viewMode, atTop: false,
      });
      const released = { bHeld: false, xHeld: false, aHeld: false };
      const notes: FinaleNote[] = [];
      const haptics: FinaleHapticCue[] = [];
      const felt: FinaleHapticCue[] = [];
      let frames = 0;
      while (!dir.isDone && frames < 31 * 72) {
        dir.step(1 / 72, released, notes, haptics);
        felt.push(...haptics);
        frames++;
      }
      expect(frames / 72).toBeCloseTo(30, 1);
      expect(dir.isDone).toBe(true);
      expect(felt).toContain('meet');
      // it ends before the ring lap: no chimes, so no buzz
      expect(felt).not.toContain('ring');
    }
  });

  it('emits every tourNotes and finaleNotes note once in order across a full City Finale and hands off exactly once', () => {
    const dir = new FinaleDirector({
      kind: 'city',
      worldIndex: 0,
      plan: torontoPlan,
      finishes: ['pristine', 'empty', 'empty', 'empty', 'empty'],
      reducedMotion: false,
      viewMode: 'lookouts',
      atTop: false,
    });
    const expectedTour = tourNotes(torontoPlan.tonic, VR_TOUR_LEAD, false);
    const expected = finaleNotes(torontoPlan, ['pristine', 'empty', 'empty', 'empty', 'empty'], 0, false);
    // The still views end with the show: of the flight's own notes they reach only those before 30 s.
    const ringsHeard = ringNotes(torontoPlan.tonic).filter((n) => n.t < FINALE_TIMES.end).length;
    const emitted: FinaleNote[] = [];
    const haptics: FinaleHapticCue[] = [];
    const notesBuf: FinaleNote[] = [];
    const hapBuf: FinaleHapticCue[] = [];
    let completedCount = 0;

    for (let i = 0; i < Math.ceil((VR_TOUR_LEAD + 31) * 72); i++) {
      const f = dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: false }, notesBuf, hapBuf);
      emitted.push(...notesBuf);
      haptics.push(...hapBuf);
      if (f.justCompleted) completedCount++;
    }

    expect(completedCount).toBe(1);
    expect(dir.isDone).toBe(true);
    expect(emitted.length).toBe(expectedTour.length + expected.length + ringsHeard);
    expect(emitted.some((n) => n.t < 0)).toBe(true);
    for (let i = 1; i < emitted.length; i++) {
      expect(emitted[i].t).toBeGreaterThanOrEqual(emitted[i - 1].t);
    }
    expect(haptics).toContain('emblemBurst');
    expect(haptics).toContain('meet');
    expect(haptics).toContain('slot');
    expect(haptics).toContain('climbHop');
    expect(haptics).not.toContain('summitHop');
  });

  it('plays city+ending seamlessly, fires all 3 ending hug squeezes, and pauses cleanly without note backlog', () => {
    const dir = new FinaleDirector({
      kind: 'city+ending',
      worldIndex: 4,
      plan: allPlans[4],
      allPlans,
      finishes: allGold,
      reducedMotion: false,
      viewMode: 'lookouts',
      atTop: true,
    });
    const expectedEnd = endingNotes(allPlans, true);
    const notesBuf: FinaleNote[] = [];
    const hapBuf: FinaleHapticCue[] = [];
    let enteredEndingCount = 0;
    let endingNoteCount = 0;
    let hugCount = 0;
    let inEnding = false;

    for (let i = 0; i < Math.ceil((VR_TOUR_LEAD + 105) * 60); i++) {
      // Simulate a 2-second headset-removal pause mid-ending (no notes or time advance).
      if (i === 3300) dir.setPaused(true);
      if (i === 3420) dir.setPaused(false);
      const f = dir.step(1 / 60, { bHeld: false, xHeld: false, aHeld: false }, notesBuf, hapBuf);
      if (i >= 3300 && i < 3420) {
        expect(notesBuf.length).toBe(0);
      }
      if (f.enteredEnding) {
        enteredEndingCount++;
        inEnding = true;
      }
      // The frame that crosses over may still carry the city's last note.
      if (inEnding && !f.enteredEnding) {
        endingNoteCount += notesBuf.length;
        for (const h of hapBuf) if (h === 'hugSqueeze') hugCount++;
      }
      if (f.justCompleted) break;
    }

    expect(enteredEndingCount).toBe(1);
    expect(endingNoteCount).toBe(expectedEnd.length);
    expect(hugCount).toBe(ENDING_SQUEEZES.length);
  });

  it('skip requires B release + 0.5 s hold after 1.5 s, jumps city->ending in city+ending, and drops skipped notes', () => {
    const dir = new FinaleDirector({
      kind: 'city+ending',
      worldIndex: 0,
      plan: torontoPlan,
      allPlans,
      finishes: allGold,
      reducedMotion: false,
      viewMode: 'lookouts',
      atTop: true,
    });
    const n: FinaleNote[] = [];
    const h: FinaleHapticCue[] = [];

    // Holding B continuously from t=0 across skipAfter (1.5 s) must NEVER skip!
    for (let i = 0; i < 180; i++) {
      const f = dir.step(1 / 60, { bHeld: true, xHeld: false, aHeld: false }, n, h);
      expect(f.part).toBe('city');
      expect(f.skipProgress).toBe(0);
    }

    // Release B for 1 frame, then hold B for SKIP_HOLD_SEC (0.5 s) -> jumps cleanly to 'ending'!
    dir.step(1 / 60, { bHeld: false, xHeld: false, aHeld: false }, n, h);
    let jumped = false;
    for (let i = 0; i < Math.ceil((SKIP_HOLD_SEC + 0.1) * 60); i++) {
      const f = dir.step(1 / 60, { bHeld: true, xHeld: false, aHeld: false }, n, h);
      if (f.enteredEnding) {
        jumped = true;
        break;
      }
    }
    expect(jumped).toBe(true);
    expect(dir.currentPart).toBe('ending');

    // Inside ending: cannot skip before ENDING_TIMES.skipAfter (1.0 s), then release+hold B finishes cleanly!
    for (let i = 0; i < 70; i++) {
      dir.step(1 / 60, { bHeld: false, xHeld: false, aHeld: false }, n, h);
    }
    let done = false;
    for (let i = 0; i < Math.ceil((SKIP_HOLD_SEC + 0.1) * 60); i++) {
      const f = dir.step(1 / 60, { bHeld: true, xHeld: false, aHeld: false }, n, h);
      if (f.justCompleted) {
        done = true;
        break;
      }
    }
    expect(done).toBe(true);
    expect(dir.isDone).toBe(true);
  });
});

describe('Quest VR Finale comfort (still views, glide and launch)', () => {
  const torontoPlan = cityArtForHost('toronto')!.finale!;
  const allPlans = FINALE_HOST_IDS.map((id) => cityArtForHost(id)!.finale!);
  const finishes: MolarFinish[] = ['pristine', 'polished', 'clean', 'clean', 'pristine'];

  it('Lookouts only moves eye behind a full fade (fade >= 0.99), and Reduce Motion locks out the flight', () => {
    const dir = new FinaleDirector({
      kind: 'city+ending',
      worldIndex: 0,
      plan: torontoPlan,
      allPlans,
      finishes,
      reducedMotion: true,
      viewMode: 'ride', // Must be forced to 'lookouts' under Reduce Motion.
      atTop: true,
    });
    expect(dir.currentViewMode).toBe('lookouts');

    const n: FinaleNote[] = [];
    const h: FinaleHapticCue[] = [];
    let prev = dir.step(0, { bHeld: false, xHeld: true, aHeld: false }, n, h);
    expect(prev.viewMode).toBe('lookouts');

    const seenTourStills = new Set<number>();
    for (let i = 0; i < Math.ceil((VR_TOUR_LEAD + FINALE_TIMES.end + ENDING_TIMES.end + 2) * 72); i++) {
      const cur = dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: false }, n, h);
      if (cur.justCompleted) break;
      if (cur.part === 'city' && cur.rideT < 0) seenTourStills.add(Number(cur.rideT.toFixed(2)));
      const moved = Math.abs(cur.rideT - prev.rideT);
      if (moved > 1e-4 && !cur.enteredEnding) {
        expect(cur.fade).toBeGreaterThanOrEqual(0.99);
      }
      prev = { ...cur };
    }
    expect(seenTourStills.size).toBe(VR_TOUR_STILLS.length);
  });

  it('the Grand Ending flies the whole route, slower than a city, and arrives as the molar opens its eyes', () => {
    const dir = new FinaleDirector({ kind: 'ending', worldIndex: 0, plan: torontoPlan, allPlans, finishes, reducedMotion: false, viewMode: 'ride', atTop: false });
    const n: FinaleNote[] = [];
    const h: FinaleHapticCue[] = [];
    let rings = 0;
    let last = 0;
    for (let i = 0; i < ENDING_TIMES.face * 72; i++) {
      const f = dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: false }, n, h);
      expect(f.rideT).toBeGreaterThanOrEqual(last);
      expect(f.rideT - last).toBeLessThanOrEqual(1 / 72);
      last = f.rideT;
      rings += h.filter((c) => c === 'ring').length;
    }
    expect(last).toBeCloseTo(RIDE_END_SEC, 1);
    expect(endingRideT(ENDING_TIMES.end)).toBe(RIDE_END_SEC);
    expect(rings).toBe(RING_FLIGHT.count);
  });

  it('opens every part from black, even while the flight waits', () => {
    const dir = new FinaleDirector({ kind: 'city+ending', worldIndex: 0, plan: torontoPlan, allPlans, finishes, reducedMotion: false, viewMode: 'ride', atTop: false, waitForLaunch: true });
    const n: FinaleNote[] = [];
    const h: FinaleHapticCue[] = [];
    const idle = { bHeld: false, xHeld: false, aHeld: false };
    expect(dir.step(0, idle, n, h).fade).toBe(1);
    let f = dir.step(1 / 72, idle, n, h);
    for (let i = 0; i < 72; i++) f = dir.step(1 / 72, idle, n, h);
    expect(f.waiting).toBe(true);
    expect(f.fade).toBe(0);
    f = dir.step(1 / 72, { ...idle, aHeld: true }, n, h);
    for (let i = 0; i < (VR_TOUR_LEAD + RIDE_END_SEC + 1) * 72 && !f.enteredEnding; i++) f = dir.step(1 / 72, idle, n, h);
    expect(f.enteredEnding).toBe(true);
    expect(f.fade).toBeGreaterThan(0.9);
    expect(f.waiting).toBe(false);
  });

  it('in a headset the flight waits for a fresh press of A, then flies the whole route', () => {
    const make = () => new FinaleDirector({ kind: 'city', worldIndex: 0, plan: torontoPlan, finishes, reducedMotion: false, viewMode: 'ride', atTop: false, waitForLaunch: true });
    const n: FinaleNote[] = [];
    const h: FinaleHapticCue[] = [];
    const dir = make();
    // A still held from the game must not launch it.
    for (let i = 0; i < 100; i++) expect(dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: true }, n, h).waiting).toBe(true);
    for (let i = 0; i < 200; i++) expect(dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: false }, n, h).partT).toBe(VR_TOUR_START);
    let f = dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: true }, n, h);
    expect(f.waiting).toBe(false);
    const rings: FinaleHapticCue[] = [];
    let last = VR_TOUR_START;
    for (let i = 0; i < (VR_TOUR_LEAD + 40) * 72 && !f.justCompleted; i++) {
      f = dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: false }, n, h);
      if (!f.justCompleted) expect(f.rideT).toBe(f.partT);
      rings.push(...h.filter((c) => c === 'ring'));
      last = f.partT;
    }
    expect(f.justCompleted).toBe(true);
    expect(last).toBeGreaterThanOrEqual(RIDE_END_SEC);
    expect(rings).toHaveLength(RING_FLIGHT.count);
  });

  it('without a press the still views begin by themselves, so nobody is stuck without buttons', () => {
    const dir = new FinaleDirector({ kind: 'city', worldIndex: 0, plan: torontoPlan, finishes, reducedMotion: false, viewMode: 'ride', atTop: false, waitForLaunch: true });
    const n: FinaleNote[] = [];
    const h: FinaleHapticCue[] = [];
    let f = dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: false }, n, h);
    for (let i = 0; i < (LAUNCH_WAIT_SEC + 1) * 72; i++) f = dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: false }, n, h);
    expect(f.viewMode).toBe('lookouts');
    expect(f.partT).toBeGreaterThan(VR_TOUR_START);
  });

  it('X at the start chooses the still views, which then begin by themselves', () => {
    const dir = new FinaleDirector({ kind: 'city', worldIndex: 0, plan: torontoPlan, finishes, reducedMotion: false, viewMode: 'ride', atTop: false, waitForLaunch: true });
    const n: FinaleNote[] = [];
    const h: FinaleHapticCue[] = [];
    dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: false }, n, h);
    const f = dir.step(1 / 72, { bHeld: false, xHeld: true, aHeld: false }, n, h);
    expect(f.viewMode).toBe('lookouts');
    expect(f.waiting).toBe(false);
    expect(dir.step(1 / 72, { bHeld: false, xHeld: true, aHeld: false }, n, h).partT).toBeGreaterThan(VR_TOUR_START);
  });
});

describe('Mobile-parity Victory Report model, 4 score pillars, count-up, lessons & Watch Finale', () => {
  const cities = [
    { id: 'world_1', label: 'Plaque City' },
    { id: 'world_2', label: 'Gumline Crescent' },
    { id: 'world_5', label: 'Station Aurora' },
    { id: 'pulp_rescue', label: 'Pulp Rescue' },
  ];

  const baseReport = (overrides: Partial<QuestMissionReport> = {}): QuestMissionReport => ({
    ...makeDone('world_1', 'FLUORAPATITE_GOLD'),
    bonusRescueIons: 0,
    newBest: true,
    nextWorldId: 'world_2',
    campaignMastered: false,
    justMastered: false,
    unlockedUpgradeNames: ['Angled Bass Array'],
    ...overrides,
  });

  it('builds City Hero, 4 score pillars, Field Note vs Dental Pearl, Starlight Sparkle summary, and Watch Finale', () => {
    const withNote = buildVictoryViewModel(
      baseReport({ unlockedHistoryNoteId: '1498_beijing_1683_delft' }),
      cities[0],
      cities,
      true,
      true,
      ['pristine', 'polished', 'empty', 'empty', 'empty'],
      true,
    );
    expect(withNote.heroBadge).toBe('✓ ARCH RESTORED');
    expect(withNote.hostCityLabel).toBe('Toronto, Canada');
    expect(withNote.subtitle).toContain('Smooth Bask is back');
    expect(withNote.pillars.map((p) => p.id)).toEqual(['restoration', 'technique', 'ecology', 'partime']);
    expect(withNote.pillars[0].value).toBe(5000);
    expect(withNote.pillars[2].label).toBe('Helper Germs (10/10)');
    expect(withNote.lesson.kind).toBe('note');
    expect(withNote.lesson.badge).toBe('FIELD NOTE UNLOCKED');
    expect(withNote.lesson.title).toContain('Bristle Brush');
    expect(withNote.sparkleSummary).toBe('Starlight Sparkle: 2/5 Cusps • 1 Pristine');
    expect(withNote.buttons.map((b) => b.id)).toEqual(['primary', 'secondary', 'more']);
    expect(withNote.buttons[0]).toMatchObject({ label: 'Next city', action: { kind: 'city', cityId: 'world_2' } });
    expect(withNote.upgradesText).toBe('New Lab Upgrade: Angled Bass Array');
    expect(withNote.moreButtons?.find((b) => b.id === 'finale')).toMatchObject({
      label: 'Watch the flight again',
      hint: 'X',
      action: { kind: 'watchFinale', ending: false },
    });
    expect(withNote.moreButtons?.find((b) => b.id === 'cities')).toMatchObject({
      label: 'All cities',
      action: { kind: 'openCities' },
    });
    expect(withNote.moreButtons?.find((b) => b.id === 'view')).toMatchObject({
      label: 'Map Room',
      action: { kind: 'toggleView' },
    });
    expect(withNote.moreButtons?.find((b) => b.id === 'back')).toMatchObject({
      label: 'Back',
      action: { kind: 'closeMore' },
    });

    // Opened in the Map Room (inCab = false) -> More view toggle offers 'Back to Cab'
    const inMapRoom = buildVictoryViewModel(baseReport(), cities[0], cities, false, true, ['pristine', 'empty', 'empty', 'empty', 'empty'], true);
    expect(inMapRoom.moreButtons?.find((b) => b.id === 'view')?.label).toBe('Back to Cab');

    // Without newly unlocked history note -> falls back to Dental Pearl; mastered -> Try Pulp Rescue + ending flight!
    const mastered = buildVictoryViewModel(
      baseReport({ worldId: 'world_5', nextWorldId: null, campaignMastered: true, unlockedHistoryNoteId: null }),
      cities[2],
      cities,
      true,
      true,
      ['pristine', 'pristine', 'pristine', 'pristine', 'pristine'],
      true,
    );
    expect(mastered.lesson.kind).toBe('pearl');
    expect(mastered.lesson.badge).toBe('DENTAL PEARL');
    expect(mastered.buttons[0]).toMatchObject({ label: 'Try Pulp Rescue', action: { kind: 'city', cityId: 'pulp_rescue' } });
    expect(mastered.moreButtons?.find((b) => b.id === 'finale')).toMatchObject({
      label: 'Watch the flight again',
      action: { kind: 'watchFinale', ending: true },
    });

    // Lost Pulp Rescue: primary is 'Try again', never shows Watch the flight again, keeps non-punitive stabilization copy.
    const pulpLost = buildVictoryViewModel(
      baseReport({ mode: 'PULP_RESCUE', worldId: 'pulp_rescue', won: false, nextWorldId: null, bonusRescueIons: 35, unlockedUpgradeNames: [] }),
      cities[3],
      cities,
      true,
      true,
      ['pristine', 'empty', 'empty', 'empty', 'empty'],
      true,
    );
    expect(pulpLost.heroBadge).toBe('SAFE PATCH APPLIED');
    expect(pulpLost.upgradesText).toBeNull();
    expect(pulpLost.buttons[0]).toMatchObject({ label: 'Try again', action: { kind: 'replay' } });
    expect(pulpLost.moreButtons?.find((b) => b.id === 'finale')).toBeUndefined();

    // Every edge-case view model produces non-overlapping >= 96 px hit boxes in both main and More views.
    for (const vm of [withNote, inMapRoom, mastered, pulpLost]) {
      expect(validateButtonRects(computeVictoryHitRects(vm, false))).toEqual({ ok: true, errors: [] });
      expect(validateButtonRects(computeVictoryHitRects(vm, true))).toEqual({ ok: true, errors: [] });
    }
  });

  it('revealedStarCount lands stars one by one below 3 Hz and shows all immediately under Reduce Motion', () => {
    expect(revealedStarCount(0, 5, true)).toBe(5);
    expect(revealedStarCount(0, 5, false)).toBe(0);
    expect(revealedStarCount(0.2, 5, false)).toBe(1);
    expect(revealedStarCount(0.56, 5, false)).toBe(2);
    expect(revealedStarCount(2.0, 5, false)).toBe(5);
  });

  it('reportCountUp eases smoothly to 1 at 1.6 s and jumps immediately to 1 under Reduce Motion', () => {
    expect(reportCountUp(0, false)).toBe(0);
    expect(reportCountUp(REPORT_COUNTUP_SEC * 0.5, false)).toBeGreaterThan(0.7);
    expect(reportCountUp(REPORT_COUNTUP_SEC, false)).toBe(1);
    expect(reportCountUp(0, true)).toBe(1);
  });

  it('OverlayInputGuard release-gates X (Watch Finale) cleanly alongside A/B/Y/Trigger', () => {
    const g = new OverlayInputGuard();
    g.open(VICTORY_ARM_SEC);
    for (let i = 0; i < 25; i++) {
      expect(g.update(0.05, { a: false, b: false, x: true, y: false, trigger: false, stickY: 0 }).x).toBe(false);
    }
    expect(g.update(0.02, { a: false, b: false, x: false, y: false, trigger: false, stickY: 0 }).x).toBe(false);
    expect(g.update(0.02, { a: false, b: false, x: true, y: false, trigger: false, stickY: 0 }).x).toBe(true);
    expect(g.update(0.02, { a: false, b: false, x: true, y: false, trigger: false, stickY: 0 }).x).toBe(false);
  });
});

import { FinalePlaques } from '../src/quest/finale/FinalePlaques';
import { FinaleSession } from '../src/quest/finale/finaleSession';

describe('A3: comfortOverlay scene parenting & flight draw order', () => {
  const savedDoc = globalThis.document;

  beforeEach(() => {
    rideKitMock.failNext = false;
    rideKitMock.deferred = null;
    const noopCtx = {
      clearRect() {},
      fillRect() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      arc() {},
      arcTo() {},
      strokeRect() {},
      measureText: () => ({ width: 0 }),
      ellipse() {},
      closePath() {},
      fill() {},
      stroke() {},
      clip() {},
      save() {},
      restore() {},
      fillText() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    };
    (globalThis as unknown as { document: unknown }).document = {
      createElement: (tag: string) =>
        tag === 'canvas'
          ? { width: 0, height: 0, getContext: () => noopCtx }
          : {},
    };
  });

  afterEach(() => {
    (globalThis as unknown as { document: unknown }).document = savedDoc;
  });

  function makeHarness(rendererExtra: Record<string, unknown> = {}) {
    const gameplayScene = new THREE.Scene();
    const rig = new THREE.Group();
    const room = new THREE.Group();
    const cabFrame = new THREE.Group();
    rig.add(room, cabFrame);
    const comfortOverlay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial());
    comfortOverlay.renderOrder = 1000;
    gameplayScene.add(rig, comfortOverlay);
    const xrCamera = new THREE.PerspectiveCamera(75, 1, 0.05, 320);
    const renderer = {
      capabilities: { getMaxAnisotropy: () => 8 },
      compile: () => new Set(),
      compileAsync: () => Promise.resolve(),
      xr: { isPresenting: true, getCamera: () => xrCamera },
      ...rendererExtra,
    } as unknown as THREE.WebGLRenderer;
    const overlayCard = {
      hide: () => undefined,
      attachToSanctuary: () => undefined,
      hitTest: () => null,
    };
    const soundEngine = {
      setFinaleDucked: () => undefined,
      playFinaleNotes: () => undefined,
      hasFinaleTrack: () => false,
      prepareFinaleTrack: () => Promise.resolve(false),
      playFinaleTrack: () => undefined,
      stopFinaleTrack: () => undefined,
    };
    const haptics = {
      pulseUiTap: () => undefined,
      pulseStardustTick: () => undefined,
      pulseHugSqueeze: () => undefined,
      pulseVictory: () => undefined,
      pulseZoneSeal: () => undefined,
      pulseSiteRestored: () => undefined,
    };
    const session = new FinaleSession({
      renderer,
      gameplayScene,
      rig,
      room,
      cabFrame,
      comfortOverlay,
      xrCamera,
      overlayCard: overlayCard as never,
      soundEngine: soundEngine as never,
      cabAudio: {} as never,
      haptics: haptics as never,
      isReducedMotion: () => false,
      isPassthrough: () => false,
      onEnterSanctuary: () => undefined,
      onExitSanctuary: () => undefined,
    });
    const report: QuestMissionReport = {
      ...makeDone('world_1', 'FLUORAPATITE_GOLD'),
      bonusRescueIons: 0,
      newBest: true,
      nextWorldId: 'world_2',
      campaignMastered: false,
      justMastered: false,
      unlockedUpgradeNames: [],
    };
    return { gameplayScene, rig, comfortOverlay, session, report };
  }

  const flushAsync = async () => {
    for (let i = 0; i < 16; i++) await Promise.resolve();
  };

  it('warms the ride through a target with the headset colour space, so the programs are the shown ones (E2)', async () => {
    let target: THREE.WebGLRenderTarget | null = null;
    const drawnInto: { xr: boolean; colorSpace: string }[] = [];
    const { session, report } = makeHarness({
      outputColorSpace: THREE.SRGBColorSpace,
      getRenderTarget: () => null,
      setRenderTarget: (t: THREE.WebGLRenderTarget | null) => {
        target = t;
      },
      render: () => {
        const t = target as (THREE.WebGLRenderTarget & { isXRRenderTarget?: boolean }) | null;
        drawnInto.push({ xr: t?.isXRRenderTarget === true, colorSpace: t?.texture.colorSpace ?? 'none' });
      },
    });
    session.begin({ report, finishes: ['pristine', 'empty', 'empty', 'empty', 'empty'] });
    for (let i = 0; i < 40 && drawnInto.length === 0; i++) await flushAsync();
    expect(drawnInto).toEqual([{ xr: true, colorSpace: THREE.SRGBColorSpace }]);
    // The page's own target is put back.
    expect(target).toBeNull();
    session.exit();
  });

  it('watching the ending alone again clears an old touch on the city world, which that playback never flies', async () => {
    const { session, report } = makeHarness();
    const finishes: MolarFinish[] = ['pristine', 'pristine', 'pristine', 'pristine', 'pristine'];
    session.begin({ report: { ...report, campaignMastered: true, justMastered: true }, finishes });
    await flushAsync();
    const own = session as unknown as { ride: { pokedAt: number }; grand: unknown };
    expect(own.ride).toBeTruthy();
    expect(own.grand).toBeTruthy();
    const never = own.ride.pokedAt;
    own.ride.pokedAt = 5;
    session.begin({ report, finishes, forceKind: 'ending' });
    expect(own.ride.pokedAt).toBe(never);
    session.exit();
  });

  it('orders vignette (1000) below Finale HUD (1002) and black veil (1005)', () => {
    const plaques = new FinalePlaques(0, ['pristine', 'empty', 'empty', 'empty', 'empty'], 8);
    expect(plaques.hudMesh.renderOrder).toBe(1002);
    expect(plaques.veilMesh.renderOrder).toBe(1005);
    plaques.dispose();
  });

  it('keeps comfortOverlay in gameplayScene during curtain, moves it with rig in playing & sanctuary, and restores it on withGameplayRig, watch-twice, and exit()', async () => {
    const { gameplayScene, comfortOverlay, session, report } = makeHarness();
    const finishes: MolarFinish[] = ['pristine', 'empty', 'empty', 'empty', 'empty'];
    const ctx = (dt: number, bHeld = false, aHeld = false) => ({
      dt,
      presenting: true,
      viewer: { x: 0, y: 1.4, z: 0, yaw: 0 },
      bHeld,
      xHeld: false,
      aHeld,
      ray: null,
    });

    expect(comfortOverlay.parent).toBe(gameplayScene);
    session.begin({ report, finishes });
    expect(session.stage).toBe('curtain');
    // Must stay in gameplayScene during the curtain while the city still draws!
    expect(comfortOverlay.parent).toBe(gameplayScene);

    await flushAsync();
    session.step(ctx(0.5));
    expect(session.stage).toBe('curtain');
    expect(comfortOverlay.parent).toBe(gameplayScene);

    // Finish curtain -> moves into finale scene together with rig.
    expect(session.step(ctx(1.5))).toBe(true);
    expect(session.stage).toBe('playing');
    expect(comfortOverlay.parent).toBe(session.activeScene);
    expect(comfortOverlay.parent).not.toBe(gameplayScene);

    // withGameplayRig temporarily returns comfortOverlay to gameplayScene (e.g. leaving/re-entering VR mid-flight).
    let parentInsideCallback: THREE.Object3D | null = null;
    session.withGameplayRig(() => {
      parentInsideCallback = comfortOverlay.parent;
    });
    expect(parentInsideCallback).toBe(gameplayScene);
    expect(comfortOverlay.parent).toBe(session.activeScene);

    // Take off and skip to Sanctuary -> comfortOverlay stays in activeScene for fades, then watched a second time.
    session.step(ctx(0.02, false, false));
    session.step(ctx(0.02, false, true));
    for (let i = 0; i < 40; i++) session.step(ctx(0.05, false, false));
    for (let i = 0; i < 20; i++) session.step(ctx(0.05, true, false));
    expect(session.stage).toBe('sanctuary');
    expect(comfortOverlay.parent).toBe(session.activeScene);

    // Watched twice from Sanctuary.
    session.begin({ report, finishes, forceKind: 'city' });
    expect(session.stage).toBe('playing');
    expect(comfortOverlay.parent).toBe(session.activeScene);

    // exit() returns comfortOverlay to gameplayScene.
    session.exit();
    expect(session.stage).toBe('idle');
    expect(comfortOverlay.parent).toBe(gameplayScene);
  });

  it('keeps comfortOverlay in gameplayScene on exit() during curtain, a second begin() during curtain, or a failed compile', async () => {
    const { gameplayScene, comfortOverlay, session, report } = makeHarness();
    const finishes: MolarFinish[] = ['pristine', 'empty', 'empty', 'empty', 'empty'];
    const ctx = (dt: number) => ({
      dt,
      presenting: true,
      viewer: { x: 0, y: 1.4, z: 0, yaw: 0 },
      bHeld: false,
      xHeld: false,
      aHeld: false,
      ray: null,
    });

    // 1. exit() during curtain (rig never moved).
    rideKitMock.acquires = 0;
    rideKitMock.releases = 0;
    const d1 = { resolve: () => undefined, reject: () => undefined };
    rideKitMock.deferred = d1;
    session.begin({ report, finishes });
    expect(session.stage).toBe('curtain');
    expect(comfortOverlay.parent).toBe(gameplayScene);
    session.exit();
    expect(comfortOverlay.parent).toBe(gameplayScene);
    d1.resolve();
    await flushAsync();
    expect(rideKitMock.releases).toBe(rideKitMock.acquires);

    // 2. Second begin() during curtain, then play and exit.
    const d2 = { resolve: () => undefined, reject: () => undefined };
    rideKitMock.deferred = d2;
    session.begin({ report, finishes });
    expect(comfortOverlay.parent).toBe(gameplayScene);
    rideKitMock.deferred = null;
    session.begin({ report, finishes });
    expect(comfortOverlay.parent).toBe(gameplayScene);
    d2.resolve();
    await flushAsync();
    session.step(ctx(2.0));
    expect(session.stage).toBe('playing');
    expect(comfortOverlay.parent).toBe(session.activeScene);
    session.exit();
    expect(comfortOverlay.parent).toBe(gameplayScene);
    expect(rideKitMock.releases).toBe(rideKitMock.acquires);

    // 3. Failed compile during curtain falls back to idle with comfortOverlay in gameplayScene.
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    rideKitMock.failNext = true;
    session.begin({ report, finishes });
    await flushAsync();
    expect(session.step(ctx(2.0))).toBe(false);
    expect(session.stage).toBe('idle');
    expect(comfortOverlay.parent).toBe(gameplayScene);
    expect(rideKitMock.releases).toBe(rideKitMock.acquires);
    errSpy.mockRestore();
  });

  it('opens the report when the models of an ending stall, after giving a slow line time', async () => {
    const { session, report } = makeHarness();
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.useFakeTimers();
    try {
      rideKitMock.acquires = 0;
      rideKitMock.releases = 0;
      const stalled = { resolve: () => undefined, reject: () => undefined };
      rideKitMock.deferred = stalled;
      const frame = { dt: 1, presenting: true, viewer: { x: 0, y: 1.4, z: 0, yaw: 0 }, bHeld: false, xHeld: false, aHeld: false, ray: null };
      session.begin({ report, finishes: ['pristine', 'pristine', 'pristine', 'pristine', 'pristine'] });
      for (let sec = 0; sec < 30; sec++) {
        await vi.advanceTimersByTimeAsync(1000);
        session.step(frame);
      }
      expect(session.stage).toBe('curtain');
      for (let sec = 0; sec < 20; sec++) {
        await vi.advanceTimersByTimeAsync(1000);
        session.step(frame);
      }
      expect(session.stage).toBe('idle'); // the report is open over the city
      expect(rideKitMock.releases).toBe(rideKitMock.acquires);
      // what comes after all changes nothing
      stalled.resolve();
      await flushAsync();
      expect(session.stage).toBe('idle');
      expect(rideKitMock.releases).toBe(rideKitMock.acquires);
    } finally {
      vi.useRealTimers();
      errSpy.mockRestore();
      session.exit();
    }
  });
});

describe('A4: OverlayInputGuard.suspend, FinaleDirector.suspend, and away gating', () => {
  const savedDoc = globalThis.document;
  const savedWin = (globalThis as unknown as { window: unknown }).window;

  beforeEach(() => {
    (globalThis as unknown as { window: unknown }).window = { innerWidth: 1280, innerHeight: 720 };
    rideKitMock.failNext = false;
    rideKitMock.deferred = null;
    const noopCtx = {
      clearRect() {},
      fillRect() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      arc() {},
      arcTo() {},
      strokeRect() {},
      measureText: () => ({ width: 0 }),
      ellipse() {},
      closePath() {},
      fill() {},
      stroke() {},
      clip() {},
      save() {},
      restore() {},
      fillText() {},
      createLinearGradient: () => ({ addColorStop() {} }),
      createRadialGradient: () => ({ addColorStop() {} }),
    };
    (globalThis as unknown as { document: unknown }).document = {
      createElement: (tag: string) =>
        tag === 'canvas'
          ? { width: 0, height: 0, getContext: () => noopCtx }
          : {},
    };
  });

  afterEach(() => {
    (globalThis as unknown as { document: unknown }).document = savedDoc;
    (globalThis as unknown as { window: unknown }).window = savedWin;
  });

  it('OverlayInputGuard.suspend preserves arming time and blocks buttons and stick held through suspend until released', () => {
    const g = new OverlayInputGuard();
    g.open(1.0);
    g.update(0.6, { a: false, b: false, x: false, y: false, trigger: false, stickY: 0 });
    expect(g.armProgress).toBeCloseTo(0.6, 5);
    expect(g.isArmed).toBe(false);

    // Suspend preserves arming progress.
    g.suspend();
    expect(g.armProgress).toBeCloseTo(0.6, 5);

    // Finish arming while all buttons + stick are already held from the system menu -> nothing fires!
    const heldAll = { a: true, b: true, x: true, y: true, trigger: true, stickY: 0.9, stickX: 0.9 };
    for (let i = 0; i < 10; i++) {
      const p = g.update(0.1, heldAll);
      expect(p).toEqual({ a: false, b: false, x: false, y: false, trigger: false, navDir: 0, horizDir: 0 });
    }
    expect(g.isArmed).toBe(true);

    // Suspend again when already armed; keep holding -> still nothing fires on resume.
    g.suspend();
    expect(g.isArmed).toBe(true);
    expect(g.update(0.05, heldAll)).toEqual({ a: false, b: false, x: false, y: false, trigger: false, navDir: 0, horizDir: 0 });

    // Once released to neutral, the next press / stick push acts cleanly.
    expect(g.update(0.05, { a: false, b: false, x: false, y: false, trigger: false, stickY: 0 })).toEqual({
      a: false,
      b: false,
      x: false,
      y: false,
      trigger: false,
      navDir: 0,
      horizDir: 0,
    });
    const fired = g.update(0.05, { a: true, b: true, x: true, y: true, trigger: true, stickY: -0.85, stickX: 0.85 });
    expect(fired).toEqual({ a: true, b: true, x: true, y: true, trigger: true, navDir: -1, horizDir: 1 });
  });

  it('FinaleDirector.suspend keeps A, B and X inert on return until let go', () => {
    const torontoPlan = cityArtForHost(FINALE_HOST_IDS[0])!.finale;
    const finishes: MolarFinish[] = ['pristine', 'empty', 'empty', 'empty', 'empty'];
    const dir = new FinaleDirector({
      kind: 'city',
      worldIndex: 0,
      plan: torontoPlan,
      finishes,
      reducedMotion: false,
      viewMode: 'ride',
      atTop: false,
      waitForLaunch: true,
    });
    const n: FinaleNote[] = [];
    const h: FinaleHapticCue[] = [];

    // Release A at start, then suspend while A is pulled in system menu -> must NOT launch on resume while A stays held.
    dir.step(0.02, { aHeld: false, bHeld: false, xHeld: false }, n, h);
    dir.suspend();
    for (let i = 0; i < 10; i++) {
      const f = dir.step(0.02, { aHeld: true, bHeld: false, xHeld: false }, n, h);
      expect(f.waiting).toBe(true);
    }
    // Let go of A, then press A -> launches!
    dir.step(0.02, { aHeld: false, bHeld: false, xHeld: false }, n, h);
    expect(dir.step(0.02, { aHeld: true, bHeld: false, xHeld: false }, n, h).waiting).toBe(false);

    // Fly past skipAfter (1.5 s) with B and X released.
    for (let i = 0; i < 40; i++) dir.step(0.05, { aHeld: false, bHeld: false, xHeld: false }, n, h);
    // Suspend while B and X are held in system menu -> neither toggles viewMode nor skips on return!
    dir.suspend();
    for (let i = 0; i < 20; i++) {
      const f = dir.step(0.05, { aHeld: false, bHeld: true, xHeld: true }, n, h);
      expect(f.viewModeChanged).toBe(false);
      expect(f.viewMode).toBe('ride');
      expect(f.skipProgress).toBe(0);
      expect(f.justCompleted).toBe(false);
    }
    // Release B and X, then hold B for SKIP_HOLD_SEC -> skips cleanly.
    dir.step(0.02, { aHeld: false, bHeld: false, xHeld: false }, n, h);
    let completed = false;
    for (let i = 0; i < 15; i++) {
      if (dir.step(0.05, { aHeld: false, bHeld: true, xHeld: false }, n, h).justCompleted) completed = true;
    }
    expect(completed).toBe(true);
  });

  it('freezes reportSec and blocks poke/haptics while presenting & away, but opens the report veil after leaving VR', async () => {
    const gameplayScene = new THREE.Scene();
    const rig = new THREE.Group();
    const room = new THREE.Group();
    const cabFrame = new THREE.Group();
    const comfortOverlay = new THREE.Object3D();
    gameplayScene.add(rig, comfortOverlay);
    const xrCamera = new THREE.PerspectiveCamera();
    let stardustTicks = 0;
    const session = new FinaleSession({
      renderer: {
        capabilities: { getMaxAnisotropy: () => 8 },
        compile: () => new Set(),
        xr: { isPresenting: true, getCamera: () => xrCamera },
      } as unknown as THREE.WebGLRenderer,
      gameplayScene,
      rig,
      room,
      cabFrame,
      comfortOverlay,
      xrCamera,
      overlayCard: { hide: () => undefined, attachToSanctuary: () => undefined, hitTest: () => null } as never,
      soundEngine: {
        setFinaleDucked: () => undefined,
        playFinaleNotes: () => undefined,
        hasFinaleTrack: () => false,
        prepareFinaleTrack: () => Promise.resolve(false),
        playFinaleTrack: () => undefined,
        stopFinaleTrack: () => undefined,
      } as never,
      cabAudio: {} as never,
      haptics: {
        pulseUiTap: () => undefined,
        pulseStardustTick: () => {
          stardustTicks++;
        },
        pulseHugSqueeze: () => undefined,
        pulseVictory: () => undefined,
        pulseZoneSeal: () => undefined,
        pulseSiteRestored: () => undefined,
      } as never,
      isReducedMotion: () => false,
      isPassthrough: () => false,
      onEnterSanctuary: () => undefined,
      onExitSanctuary: () => undefined,
    });
    const pulpReport: QuestMissionReport = {
      ...makeDone('pulp_rescue', 'A', 'PULP_RESCUE'),
      bonusRescueIons: 25,
      newBest: true,
      nextWorldId: null,
      campaignMastered: false,
      justMastered: false,
      unlockedUpgradeNames: [],
    };
    session.begin({ report: pulpReport, finishes: ['pristine', 'empty', 'empty', 'empty', 'empty'] });
    for (let i = 0; i < 16; i++) await Promise.resolve();
    // Finish curtain in small frames -> enters sanctuary directly (pulp kind) with veil still 2/3 closed (reportSec = 0.2 / 0.6).
    while (session.stage === 'curtain') {
      session.step({ dt: 0.2, presenting: true, away: false, viewer: { x: 0, y: 1.4, z: 0, yaw: 0 }, bHeld: false, xHeld: false, aHeld: false, ray: null });
    }
    expect(session.stage).toBe('sanctuary');

    const veil = session.activeScene!.getObjectByName('quest-finale-veil') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    expect(veil).toBeTruthy();
    const frozenOpacity = veil.material.opacity;
    expect(frozenOpacity).toBeGreaterThan(0.6);

    // While presenting and away: reportSec stands still (veil stays at 1) and ray poke triggers 0 haptics.
    for (let i = 0; i < 10; i++) {
      session.step({
        dt: 0.2,
        presenting: true,
        away: true,
        viewer: { x: 0, y: 1.4, z: 0, yaw: 0 },
        bHeld: false,
        xHeld: false,
        aHeld: false,
        ray: { origin: { x: 0, y: 1.4, z: 0 }, direction: { x: 0, y: 0, z: -1 } },
      });
    }
    expect(veil.material.opacity).toBeCloseTo(frozenOpacity, 5);
    expect(stardustTicks).toBe(0);

    // After leaving VR (presenting = false): even though SessionLife.isAway is true when exited, away rule
    // applies ONLY while presenting, so the report's veil opens completely on the desktop page!
    for (let i = 0; i < 10; i++) {
      session.step({
        dt: 0.15,
        presenting: false,
        away: false,
        viewer: null,
        bHeld: false,
        xHeld: false,
        aHeld: false,
        ray: null,
      });
    }
    expect(veil.material.opacity).toBe(0);
    expect(veil.visible).toBe(false);
    session.exit();
  });
});
