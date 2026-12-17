import { describe, expect, it } from 'vitest';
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
import { cityArtForHost } from '../src/config/citySkylines';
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
import {
  OverlayInputGuard,
  REPORT_COUNTUP_SEC,
  VICTORY_ARM_SEC,
  buildVictoryViewModel,
  reportCountUp,
} from '../src/quest/panel/victoryModel';
import { QUEST_CAMPAIGN_WORLD_IDS, questMolarFinishes, recordQuestMission, type QuestMissionReport } from '../src/quest/run';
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

  it('emits every finaleNotes note once in order across a full 30 s City Finale and hands off exactly once', () => {
    const dir = new FinaleDirector({
      kind: 'city',
      worldIndex: 0,
      plan: torontoPlan,
      finishes: ['pristine', 'empty', 'empty', 'empty', 'empty'],
      reducedMotion: false,
      viewMode: 'lookouts',
      atTop: false,
    });
    const expected = finaleNotes(torontoPlan, ['pristine', 'empty', 'empty', 'empty', 'empty'], 0, false);
    // The still views end with the show: of the flight's own notes they reach only those before 30 s.
    const ringsHeard = ringNotes(torontoPlan.tonic).filter((n) => n.t < FINALE_TIMES.end).length;
    const emitted: FinaleNote[] = [];
    const haptics: FinaleHapticCue[] = [];
    const notesBuf: FinaleNote[] = [];
    const hapBuf: FinaleHapticCue[] = [];
    let completedCount = 0;

    for (let i = 0; i < Math.ceil(31 * 72); i++) {
      const f = dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: false }, notesBuf, hapBuf);
      emitted.push(...notesBuf);
      haptics.push(...hapBuf);
      if (f.justCompleted) completedCount++;
    }

    expect(completedCount).toBe(1);
    expect(dir.isDone).toBe(true);
    expect(emitted.length).toBe(expected.length + ringsHeard);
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

    for (let i = 0; i < Math.ceil(104 * 60); i++) {
      // Simulate a 2-second headset-removal pause mid-ending (no notes or time advance).
      if (i === 2500) dir.setPaused(true);
      if (i === 2620) dir.setPaused(false);
      const f = dir.step(1 / 60, { bHeld: false, xHeld: false, aHeld: false }, notesBuf, hapBuf);
      if (i >= 2500 && i < 2620) {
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

    for (let i = 0; i < Math.ceil((FINALE_TIMES.end + ENDING_TIMES.end) * 72); i++) {
      const cur = dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: false }, n, h);
      if (cur.justCompleted) break;
      const moved = Math.abs(cur.rideT - prev.rideT);
      if (moved > 1e-4 && !cur.enteredEnding) {
        expect(cur.fade).toBeGreaterThanOrEqual(0.99);
      }
      prev = { ...cur };
    }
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
    for (let i = 0; i < (RIDE_END_SEC + 1) * 72 && !f.enteredEnding; i++) f = dir.step(1 / 72, idle, n, h);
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
    for (let i = 0; i < 200; i++) expect(dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: false }, n, h).partT).toBe(0);
    let f = dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: true }, n, h);
    expect(f.waiting).toBe(false);
    const rings: FinaleHapticCue[] = [];
    let last = 0;
    for (let i = 0; i < 40 * 72 && !f.justCompleted; i++) {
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
    expect(f.partT).toBeGreaterThan(0);
  });

  it('X at the start chooses the still views, which then begin by themselves', () => {
    const dir = new FinaleDirector({ kind: 'city', worldIndex: 0, plan: torontoPlan, finishes, reducedMotion: false, viewMode: 'ride', atTop: false, waitForLaunch: true });
    const n: FinaleNote[] = [];
    const h: FinaleHapticCue[] = [];
    dir.step(1 / 72, { bHeld: false, xHeld: false, aHeld: false }, n, h);
    const f = dir.step(1 / 72, { bHeld: false, xHeld: true, aHeld: false }, n, h);
    expect(f.viewMode).toBe('lookouts');
    expect(f.waiting).toBe(false);
    expect(dir.step(1 / 72, { bHeld: false, xHeld: true, aHeld: false }, n, h).partT).toBeGreaterThan(0);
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
    expect(withNote.buttons.find((b) => b.id === 'finale')).toMatchObject({
      label: 'Watch Finale',
      hint: 'X',
      action: { kind: 'watchFinale', ending: false },
    });

    // Without newly unlocked history note -> falls back to Dental Pearl; mastered -> Watch Ending!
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
    expect(mastered.buttons.find((b) => b.id === 'finale')).toMatchObject({
      label: 'Watch Ending',
      action: { kind: 'watchFinale', ending: true },
    });

    // Pulp Rescue never shows Watch Finale, keeps non-punitive stabilization copy.
    const pulpLost = buildVictoryViewModel(
      baseReport({ mode: 'PULP_RESCUE', worldId: 'pulp_rescue', won: false, nextWorldId: null, bonusRescueIons: 35 }),
      cities[3],
      cities,
      true,
      true,
      ['pristine', 'empty', 'empty', 'empty', 'empty'],
      true,
    );
    expect(pulpLost.heroBadge).toBe('SAFE PATCH APPLIED');
    expect(pulpLost.buttons.find((b) => b.id === 'finale')).toBeUndefined();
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
