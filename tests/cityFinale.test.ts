import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SKYLINE_HOST_IDS, cityArtForHost, skylineFinaleSlot } from '../src/config/citySkylines';
import { FINALE_SHOW_SECONDS, parseCityArt } from '../src/config/citySkylineGeometry';
import {
  CAMPAIGN_PIECES,
  ENDING_HEART_LIFE,
  ENDING_HEARTS,
  ENDING_HEARTS_PER_SQUEEZE,
  ENDING_SQUEEZES,
  ENDING_TIMES,
  FINALE_EFFECT_VOICES,
  FINALE_HOST_IDS,
  FINALE_TIMES,
  PRIZE_MOLAR,
  MOUNTAIN,
  PORTAL_STAGE,
  checksumFinishes,
  finaleClimbStatus,
  finaleLedge,
  resolveFinaleTrack,
  type MolarFinish,
  ENDING_MOLAR_SWAP,
  endingChecksum,
  endingCredit,
  endingFace,
  endingHeart,
  endingHug,
  endingMolarPlace,
  endingNotePlaysOverSong,
  endingNotes,
  endingPiece,
  finaleBurstSparks,
  finaleNod,
  finaleCityTint,
  finaleEmblemTargets,
  finaleHash,
  finaleNotes,
  finalePassTime,
  finalePiece,
  finaleProbe,
  finaleSlotPosition,
  molarFinishForGrade,
  MOLAR_FINISH_COLORS,
  MOLAR_FINISH_ENAMEL,
  MOLAR_FINISH_GLOW,
  PRIZE_LOOK,
  STARDUST,
  SUMMIT_MOTES,
  SUMMIT_STARS,
  ENDING_CREDIT_TOP,
  ENDING_FLYOVER_MOLAR,
  stardustJoin,
  stardustMote,
  stardustOffset,
  stardustPuff,
  stardustRibbon,
  stardustScatter,
  stardustTwinkle,
  summitMote,
  summitStarTwinkle,
} from '../src/config/cityFinale';
import { getCartridgeById } from '../src/worlds/worldRegistry';

const ROOT = join(__dirname, '..');
const plans = FINALE_HOST_IDS.map((h) => cityArtForHost(h)!.finale!);

describe('city finale drawings', () => {
  // A web view from before 2021 has no Object.hasOwn: winning a bonus city there showed no ending and no score.
  it('finds a bonus city’s show without Object.hasOwn', () => {
    const had = Object.getOwnPropertyDescriptor(Object, 'hasOwn')!;
    Reflect.deleteProperty(Object, 'hasOwn');
    try {
      expect(['geyser_reef', 'lantern_canals', 'prism_vault', 'toronto', 'toString'].map(skylineFinaleSlot)).toEqual([3, 1, 4, 0, -1]);
    } finally {
      Object.defineProperty(Object, 'hasOwn', had);
    }
  });

  it('lists the campaign host cities in campaign order', () => {
    FINALE_HOST_IDS.forEach((host, i) => expect(getCartridgeById(`world_${i + 1}`).hostId).toBe(host));
  });

  it('keeps the bonus signs keyed to hosts when the route changes order', () => {
    for (const [world, sign, slot] of [['world_6', 5, 3], ['world_8', 7, 4], ['world_7', 6, 1]] as const) {
      const { hostId } = getCartridgeById(world);
      expect(SKYLINE_HOST_IDS[sign]).toBe(hostId);
      expect(skylineFinaleSlot(hostId)).toBe(slot);
      expect(hostId).not.toBe(FINALE_HOST_IDS[slot]);
    }
    expect(skylineFinaleSlot('no_city')).toBe(-1);
  });

  it.each(SKYLINE_HOST_IDS)('%s has a sign and a show', (host) => {
    const art = cityArtForHost(host)!;
    expect(art.emblem.length).toBeGreaterThan(3);
    // the sign is drawn round 0,0, about one unit each way
    for (const piece of art.emblem) for (const v of piece.tris) expect(Math.abs(v)).toBeLessThanOrEqual(1.05);
    const plan = art.finale!;
    expect(plan.bursts.length).toBeGreaterThanOrEqual(5);
    for (const b of plan.bursts) {
      expect(b.t).toBeGreaterThanOrEqual(0);
      expect(b.t).toBeLessThanOrEqual(FINALE_SHOW_SECONDS);
      expect(b.x).toBeGreaterThanOrEqual(-2);
      expect(b.x).toBeLessThanOrEqual(66);
    }
    expect(finaleEmblemTargets(art.emblem)).toHaveLength(120);
  });

  it('rejects a finale it cannot read', () => {
    const base = '@skyline\nR 0 0 1 1 #ffffff\n@finale\nvoice rhodes 60\nshow fireworks\nhost left\n';
    expect(parseCityArt(base).finale?.voice).toBe('rhodes');
    expect(() => parseCityArt(base + 'burst 9 10 10 peony #ffffff #000000\n')).toThrow(/during the show/);
    expect(() => parseCityArt(base + 'burst 1 10 10 rocket #ffffff #000000\n')).toThrow(/unknown burst/);
    expect(() => parseCityArt(base + 'sparkle 1\n')).toThrow(/unknown finale setting/);
    expect(() => parseCityArt(base + 'voice bell 60\n')).toThrow(/set twice/);
    expect(() => parseCityArt('@finale\nvoice rhodes 60\nshow fireworks\n')).toThrow(/needs voice, show and host/);
    expect(() => parseCityArt('@finale\nvoice tuba 60\nshow fireworks\nhost left\n')).toThrow(/voice/);
    expect(() => parseCityArt('@emblem\n~spin 0 0 4\nC 0 0 1 #ffffff\n~end\n')).toThrow(/only the panorama/);
  });

  it('generated Swift matches the drawings and finales (run npx vite-node scripts/skyline-native.ts --write)', () => {
    const cli = join(ROOT, 'node_modules', 'vite-node', 'vite-node.mjs');
    const res = spawnSync(process.execPath, [cli, 'scripts/skyline-native.ts', '--check'], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    expect(res.status, res.stderr || res.stdout).toBe(0);
  });
});

describe('city finale timeline', () => {
  it('runs its beats in order', () => {
    const T = FINALE_TIMES;
    const order = [T.hushEnd, T.riseEnd, T.waveEnd, T.blazeEnd, T.showEnd, T.emblemBurst, T.emblemEnd, T.gatherEnd, T.meet, T.prizeEnd, T.slot, T.molarEnd, T.climbHop, T.summitHop, T.climbEnd, T.end];
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1]);
    expect(T.blazeEnd + FINALE_SHOW_SECONDS).toBeLessThanOrEqual(T.showEnd);
  });

  it('lights the city left to right, or all at once with Reduce Motion', () => {
    expect(finalePassTime(0, false)).toBeLessThan(finalePassTime(64, false));
    expect(finalePassTime(0, true)).toBe(finalePassTime(64, true));
    const before = finaleCityTint(2.0, 30, 'light', 'fireworks', false);
    const after = finaleCityTint(FINALE_TIMES.blazeEnd, 30, 'light', 'fireworks', false);
    expect(before.level).toBeLessThan(0.1);
    expect(after.level).toBeGreaterThan(0.95);
    expect(finaleCityTint(5, 30, 'light', 'fireworks', true).flash).toBe(0);
  });

  it('never jumps the probe within one kind of space', () => {
    let prev = finaleProbe(0, false);
    for (let t = 1 / 60; t < FINALE_TIMES.end; t += 1 / 60) {
      const p = finaleProbe(t, false);
      if (p.space === prev.space && p.space !== 'hidden') {
        const limit = p.space === 'city' ? 0.9 : 0.08;
        expect(Math.hypot(p.x - prev.x, p.y - prev.y)).toBeLessThan(limit);
      }
      prev = p;
    }
  });

  it('lands the piece in its own cusp of the molar', () => {
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      const justBefore = finalePiece(FINALE_TIMES.slot - 1e-6, i, false);
      const slot = finaleSlotPosition(i);
      expect(justBefore.x).toBeCloseTo(slot.x, 3);
      expect(justBefore.y).toBeCloseTo(slot.y, 3);
      expect(finalePiece(FINALE_TIMES.slot, i, false).visible).toBe(false);
    }
  });

  it('keeps the molar cusps apart', () => {
    const c = PRIZE_MOLAR.cusps;
    for (let i = 0; i < c.length; i++) {
      for (let j = i + 1; j < c.length; j++) {
        expect(Math.hypot(c[i].x - c[j].x, c[i].y - c[j].y)).toBeGreaterThanOrEqual(PRIZE_MOLAR.cuspRadius * 2 - 0.01);
      }
    }
  });

  it('gives each grade a finish, and nothing for a city not yet cleaned', () => {
    expect(molarFinishForGrade('FLUORAPATITE_GOLD', true)).toBe('pristine');
    expect(molarFinishForGrade('S', true)).toBe('polished');
    expect(molarFinishForGrade('A', true)).toBe('polished');
    expect(molarFinishForGrade('B', true)).toBe('clean');
    expect(molarFinishForGrade('NONE', true)).toBe('clean');
    expect(molarFinishForGrade('FLUORAPATITE_GOLD', false)).toBe('empty');
  });

  it('bursts a firework only after its rocket goes up, and lets it fade', () => {
    const burst = plans[0].bursts[0];
    expect(finaleBurstSparks(burst, 0, burst.t + 0.5, 'fireworks')).toHaveLength(0);
    expect(finaleBurstSparks(burst, 0, burst.t + 1.0, 'fireworks').length).toBeGreaterThan(10);
    expect(finaleBurstSparks(burst, 0, burst.t + 0.1, 'meteors').length).toBeGreaterThan(10);
    expect(finaleBurstSparks(burst, 0, burst.t + 10, 'fireworks')).toHaveLength(0);
  });

  it('has a repeatable hash in [0, 1)', () => {
    for (let i = 0; i < 200; i++) {
      const h = finaleHash(i, i * 7 + 3);
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThan(1);
      expect(finaleHash(i, i * 7 + 3)).toBe(h);
    }
    expect(finaleHash(1, 2)).not.toBe(finaleHash(2, 1));
  });
});

describe('city finale music', () => {
  const voices = new Set(['rhodes', 'marimba', 'kalimba', 'celesta', 'bell', 'pad', 'reed', 'pluck', 'bass', 'kick', 'whistle', 'boom', 'sparkle', 'whoosh']);

  it.each(FINALE_HOST_IDS.map((h, i) => [h, i] as const))('%s plays a sorted score inside the show', (_host, i) => {
    const withFinish = (finish: MolarFinish): MolarFinish[] => checksumFinishes(i).map((f, k) => (k === i ? finish : f));
    for (const finish of ['clean', 'polished', 'pristine'] as const) {
      const notes = finaleNotes(plans[i], withFinish(finish), i, false);
      for (let k = 1; k < notes.length; k++) expect(notes[k].t).toBeGreaterThanOrEqual(notes[k - 1].t);
      for (const n of notes) {
        expect(voices.has(n.voice)).toBe(true);
        expect(n.t).toBeGreaterThanOrEqual(0);
        expect(n.t).toBeLessThan(FINALE_TIMES.end);
        expect(Math.abs(n.pan)).toBeLessThanOrEqual(1);
        expect(n.midi).toBeGreaterThan(20);
        expect(n.midi).toBeLessThan(110);
      }
    }
    // a Pristine piece earns a few more notes than a Clean one
    expect(finaleNotes(plans[i], withFinish('pristine'), i, false).length).toBeGreaterThan(finaleNotes(plans[i], withFinish('clean'), i, false).length);
  });

  it('plays the ending inside its length, with the surprise only for all gold', () => {
    const gold = endingNotes(plans, true);
    const mixed = endingNotes(plans, false);
    expect(gold.length).toBeGreaterThan(mixed.length);
    for (const n of gold) expect(n.t + n.dur, `${n.voice} at ${n.t}`).toBeLessThanOrEqual(ENDING_TIMES.end + 1e-9);
  });

  it('gives the long hug its own lullaby, which still plays after a recorded song', () => {
    const E = ENDING_TIMES;
    const notes = endingNotes(plans, false);
    const lullaby = notes.filter((n) => n.t >= E.songEnd);
    expect(lullaby.filter((n) => n.voice === 'celesta').length).toBeGreaterThanOrEqual(12);
    expect(lullaby.every(endingNotePlaysOverSong)).toBe(true);
    // under the song itself only the effects play
    for (const n of notes.filter((m) => m.t < E.songEnd)) {
      expect(endingNotePlaysOverSong(n)).toBe(FINALE_EFFECT_VOICES.includes(n.voice));
    }
    // every lullaby note sits on the half-beat grid
    for (const n of lullaby) expect((n.t * 2) % 1, `${n.voice} at ${n.t}`).toBeCloseTo(0, 9);
  });
});

describe('the ending', () => {
  it('flies every piece in before the molar snaps together', () => {
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      expect(endingPiece(i, ENDING_TIMES.snap, false).arrived).toBe(true);
      expect(endingPiece(i, 0.5, false).alpha).toBe(0);
    }
  });

  it('rolls a credit for each city in turn', () => {
    const seen = new Set<number>();
    for (let t = ENDING_TIMES.creditsStart; t < ENDING_TIMES.finaleStart; t += 0.25) seen.add(endingCredit(t).index);
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4]);
    expect(endingCredit(ENDING_TIMES.finaleStart + 1).index).toBe(-1);
  });

  it('M11: with Reduce Motion the molar never glides or grows, it fades out and back in at each cut', () => {
    const E = ENDING_TIMES;
    const big = endingMolarPlace(5, true);
    const small = endingMolarPlace(30, true);
    expect(small.y).toBeGreaterThan(big.y);
    expect(small.scale).toBeLessThan(big.scale);
    // every frame is exactly one of the two resting poses
    for (let t = 0; t <= E.end; t += 1 / 60) {
      const p = endingMolarPlace(t, true);
      const atRest = (q: typeof big) => p.x === q.x && p.y === q.y && p.scale === q.scale;
      expect(atRest(big) || atRest(small), `t=${t.toFixed(3)}`).toBe(true);
    }
    // gone at each cut, back to full after it
    for (const cut of [E.creditsStart, E.finaleStart]) {
      expect(endingMolarPlace(cut - ENDING_MOLAR_SWAP - 0.01, true).alpha).toBe(1);
      expect(endingMolarPlace(cut - 0.3, true).alpha).toBeCloseTo(0.5, 5);
      expect(endingMolarPlace(cut - 1e-9, true).alpha).toBeLessThan(1e-6);
      expect(endingMolarPlace(cut, true).alpha).toBe(0);
      expect(endingMolarPlace(cut + 0.3, true).alpha).toBeCloseTo(0.5, 5);
      expect(endingMolarPlace(cut + ENDING_MOLAR_SWAP, true).alpha).toBe(1);
    }
    expect(endingMolarPlace(E.creditsStart - 0.1, true).y).toBe(big.y);
    expect(endingMolarPlace(E.creditsStart + 0.1, true).y).toBe(small.y);
    expect(endingMolarPlace(E.finaleStart - 0.1, true).y).toBe(small.y);
    expect(endingMolarPlace(E.finaleStart + 0.1, true).y).toBe(big.y);
    // without Reduce Motion it still glides between the two
    const mid = endingMolarPlace(E.creditsStart - 0.1, false);
    expect(mid.y).toBeGreaterThan(big.y);
    expect(mid.y).toBeLessThan(small.y);
    expect(mid.alpha).toBe(1);
    // the pieces sit in the molar's sockets wherever it rests
    expect(endingPiece(0, E.creditsStart + 0.1, true).y).toBeGreaterThan(endingPiece(0, E.creditsStart - 0.1, true).y);
  });

  it('L02: the molar smiles at every finisher, but only all gold earns the wink', () => {
    const at = ENDING_TIMES.wink + 0.1;
    expect(endingFace(at, true)).toEqual({ alpha: 1, wink: true });
    expect(endingFace(at, false)).toEqual({ alpha: 1, wink: false });
    expect(endingFace(ENDING_TIMES.wink + 0.5, true).wink).toBe(false);
    expect(endingFace(ENDING_TIMES.face - 0.1, true).alpha).toBe(0);
    // and a goodbye wink near the end of the hug
    expect(endingFace(ENDING_TIMES.goodbyeWink + 0.1, true).wink).toBe(true);
    expect(endingFace(ENDING_TIMES.goodbyeWink + 0.1, false).wink).toBe(false);
    expect(endingFace(ENDING_TIMES.goodbyeWink + 0.5, true).wink).toBe(false);
    // four gold grades and one below (four Pristine pieces, one Clean): still the hug, no wink
    expect(endingHug(at + 0.6, false).fold).toBe(1);
  });

  it('L03: the hug runs its beats (open, fold on the wink, squeeze, happy eyes, hearts), and still with Reduce Motion', () => {
    const E = ENDING_TIMES;
    expect(endingHug(E.face, false).arms).toBe(0);
    expect(endingHug(E.face + 0.4, false).arms).toBeCloseTo(0.5, 5);
    expect(endingHug(E.face + 0.7, false).arms).toBe(1);
    expect(endingHug(E.face + 1.0, false).open).toBe(1);
    expect(endingHug(E.wink, false).fold).toBe(0);
    expect(endingHug(E.wink + 0.35, false).fold).toBeCloseTo(0.5, 5);
    expect(endingHug(E.wink + 0.8, false).fold).toBe(1);
    expect(endingHug(E.wink + 1.5, false).squeeze).toBe(0);
    expect(endingHug(E.wink + 1.5 + 0.225, false).squeeze).toBeCloseTo(1, 5);
    expect(endingHug(E.wink + 0.79, false).happyEyes).toBe(false);
    expect(endingHug(E.wink + 0.8, false).happyEyes).toBe(true);
    expect(endingHug(E.wink + 2.4, false).happyEyes).toBe(false);
    expect(endingHug(E.wink + 1.5, false).hearts).toBe(0);
    expect(endingHug(E.wink + 1.7, false).hearts).toBeCloseTo(0.5, 5);
    expect(endingHug(E.wink + 2.0, false).hearts).toBe(1);
    const rm = endingHug(E.wink + 0.9, true);
    expect(rm.arms).toBeCloseTo(0.5, 5);
    expect([rm.open, rm.fold, rm.squeeze, rm.happyEyes]).toEqual([1, 1, 0, false]);
    for (let t = E.face; t <= E.end; t += 0.05) expect(endingHug(t, true).squeeze).toBe(0);
    expect(endingHug(E.wink + 1.9, true).hearts).toBeCloseTo(0.5, 5);
  });

  it('L04: the hug lasts 18 s: a squeeze, happy eyes and a puff of hearts at 57, 61 and 65 s, breathing in between', () => {
    const E = ENDING_TIMES;
    expect(E.end - E.face).toBe(18);
    expect(ENDING_SQUEEZES[0]).toBe(E.wink + 1.5);
    expect(ENDING_HEARTS).toBe(ENDING_SQUEEZES.length * ENDING_HEARTS_PER_SQUEEZE);
    const visibleHearts = (t: number, rm = false) => {
      let n = 0;
      for (let k = 0; k < ENDING_HEARTS; k++) if (endingHeart(k, t, rm).fade > 0.01) n++;
      return n;
    };
    for (const at of ENDING_SQUEEZES) {
      expect((at * 2) % 1).toBe(0);
      expect(endingHug(at + 0.225, false).squeeze, `squeeze at ${at}`).toBeCloseTo(1, 5);
      expect(endingHug(at, false).happyEyes).toBe(true);
      expect(endingHug(at + 0.9, false).happyEyes).toBe(false);
      expect(visibleHearts(at + 1.2), `hearts after ${at}`).toBeGreaterThanOrEqual(6);
    }
    // the first 60 s hug exactly as before: one squeeze at 57, nothing else moving
    for (let t = E.face; t < E.songEnd; t += 0.05) {
      expect(endingHug(t, false).squeeze, `t=${t.toFixed(2)}`).toBe(finaleNod(t, ENDING_SQUEEZES[0], false));
    }
    // then it breathes between squeezes, and is still for the last two seconds
    expect(endingHug(63.0, false).squeeze).toBeCloseTo(0.3, 9);
    expect(endingHug(67.0, false).squeeze).toBeCloseTo(0.3, 9);
    for (let t = E.end - 2.0; t <= E.end; t += 0.05) expect(endingHug(t, false).squeeze).toBe(0);
    // with Reduce Motion the hug holds perfectly still from the fold to the end
    const still = endingHug(E.wink + 1.4, true);
    for (let t = E.wink + 1.4; t <= E.end; t += 0.1) expect(endingHug(t, true)).toEqual({ ...still, hearts: endingHug(t, true).hearts });
    // the last heart has faded before the show ends
    const lastStart = ENDING_SQUEEZES[ENDING_SQUEEZES.length - 1] + (ENDING_HEARTS_PER_SQUEEZE - 1) * 0.22;
    expect(lastStart + ENDING_HEART_LIFE).toBeLessThan(E.end);
    expect(visibleHearts(E.end - 0.5)).toBe(0);
    // with Reduce Motion only the first puff shows, standing still
    expect(visibleHearts(E.wink + 3, true)).toBe(ENDING_HEARTS_PER_SQUEEZE);
    expect(visibleHearts(E.end - 0.5, true)).toBe(ENDING_HEARTS_PER_SQUEEZE);
    expect(endingHeart(3, E.wink + 3, true)).toEqual(endingHeart(3, E.end - 1, true));
  });

  it('L03: the ending checksum tells gold from mixed and Reduce Motion from full motion', () => {
    const gold = endingChecksum(plans, true, false);
    expect(endingChecksum(plans, false, false)).not.toBe(gold);
    expect(endingChecksum(plans, true, true)).not.toBe(gold);
    expect(endingChecksum(plans, false, true)).not.toBe(endingChecksum(plans, true, true));
  });
});

describe('the climb', () => {
  it('puts every cue on a 120 BPM beat, so songs can be written to the bar', () => {
    for (const v of Object.values(FINALE_TIMES)) expect((v * 2) % 1).toBe(0);
    for (const k of ['snap', 'creditsStart', 'creditSeconds', 'finaleStart', 'face', 'wink', 'songEnd', 'goodbyeWink', 'end'] as const) {
      expect((ENDING_TIMES[k] * 2) % 1).toBe(0);
    }
  });

  it('runs exactly 30 s a city and 72 s for the ending (its song 60 s), so songs can be made to fit', () => {
    expect(FINALE_TIMES.end).toBe(30);
    expect(ENDING_TIMES.end).toBe(72);
    expect(ENDING_TIMES.songEnd).toBe(60);
    expect(ENDING_TIMES.creditsStart + 5 * ENDING_TIMES.creditSeconds).toBe(ENDING_TIMES.finaleStart);
  });

  it('puts the probe on its own ledge, and only the city that completes the set on the summit', () => {
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      const p = finaleProbe(FINALE_TIMES.portalLift - 0.01, false, i, false);
      const ledge = finaleLedge(i, FINALE_TIMES.portalLift - 0.01, false);
      expect(Math.hypot(p.x - ledge.x, p.y - ledge.y)).toBeLessThan(0.03);
    }
    const top = finaleProbe(FINALE_TIMES.portalLift - 0.01, false, 4, true);
    expect(Math.hypot(top.x - MOUNTAIN.summitStand.x, top.y - MOUNTAIN.summitStand.y)).toBeLessThan(0.03);
    // then it flies up into the wormhole's ring and goes in as the camera dives
    const atRing = finaleProbe(FINALE_TIMES.dive - 0.01, false, 2, false);
    expect(Math.hypot(atRing.x - PORTAL_STAGE.x, atRing.y - PORTAL_STAGE.y)).toBeLessThan(0.03);
    expect(finaleProbe(FINALE_TIMES.dive + 0.4, false, 2, false).space).toBe('hidden');
    // the ledges climb upward
    for (let i = 1; i < CAMPAIGN_PIECES; i++) expect(MOUNTAIN.ledges[i].y).toBeGreaterThan(MOUNTAIN.ledges[i - 1].y);
  });

  it('counts the cities still to clean and names the next one', () => {
    expect(finaleClimbStatus(['pristine', 'clean', 'empty', 'polished', 'empty'])).toEqual({ left: 2, next: 2 });
    expect(finaleClimbStatus(['pristine', 'pristine', 'pristine', 'pristine', 'pristine'])).toEqual({ left: 0, next: -1 });
  });

  it('keeps the bonus medal separate from a missing campaign clear', () => {
    const slot = skylineFinaleSlot('geyser_reef');
    for (const count of [0, 4, 5]) {
      const campaign = Array<MolarFinish>(5).fill(count ? 'clean' : 'empty');
      if (count === 4) campaign[slot] = 'empty';
      const medals = campaign.slice();
      medals[slot] = 'polished';
      expect(finaleClimbStatus(campaign).left).toBe(5 - count);
      for (const reduced of [true, false]) {
        const notes = finaleNotes(plans[slot], medals, slot, reduced, campaign);
        expect(notes.some(n => n.t === FINALE_TIMES.summitHop && n.voice === 'boom')).toBe(count === 5);
      }
    }
  });

  it('ends on the home chord only at the top; until then the music hangs', () => {
    const lastChord = (finishes: MolarFinish[], slot: number) =>
      finaleNotes(plans[slot], finishes, slot, false).filter((n) => Math.abs(n.t - FINALE_TIMES.climbEnd) < 1e-9 && n.voice === plans[slot].voice);
    const tonic = (slot: number) => plans[slot].tonic;
    const midway = lastChord(checksumFinishes(2), 2);
    expect(midway.some((n) => n.midi === tonic(2))).toBe(false);
    const top = lastChord(checksumFinishes(4), 4);
    expect(top.some((n) => n.midi === tonic(4))).toBe(true);
  });

  it('finds a finale song by name and never borrows another song', () => {
    const files = ['toronto.m4a', 'background.m4a', 'finale_toronto.mp3', 'finale_toronto.m4a', 'grand_finale.mp3'];
    expect(resolveFinaleTrack(0, files)).toBe('finale_toronto.m4a');
    expect(resolveFinaleTrack(1, files)).toBeNull();
    expect(resolveFinaleTrack(-1, files)).toBe('grand_finale.mp3');
    expect(resolveFinaleTrack(-1, ['finale_ending.wav', 'grand_finale.m4a'])).toBe('finale_ending.wav');
  });
});

// The same cases as native-apple/Tests/MouthLifeCoreTests/PrizeFinishTests.swift.
describe("the prize's piece finishes (twin of the Swift test)", () => {
  it('turns each grade into a finish, and a city not yet cleaned into none', () => {
    const cases: [Parameters<typeof molarFinishForGrade>[0], boolean, MolarFinish][] = [
      ['FLUORAPATITE_GOLD', true, 'pristine'],
      ['S', true, 'polished'],
      ['A', true, 'polished'],
      ['B', true, 'clean'],
      ['C', true, 'clean'],
      ['NONE', true, 'clean'],
      [null, true, 'clean'],
      ['FLUORAPATITE_GOLD', false, 'empty'],
      ['S', false, 'empty'],
      ['C', false, 'empty'],
      [null, false, 'empty'],
    ];
    for (const [grade, completed, finish] of cases) expect(molarFinishForGrade(grade, completed), `${grade} ${completed}`).toBe(finish);
  });

  it('paints white finishes that brighten toward Pristine, never gold', () => {
    expect(MOLAR_FINISH_COLORS).toEqual({
      empty: [0x1e293b, 0x0f172a],
      clean: [0xdfdbd1, 0xaea79a],
      polished: [0xf2f5f3, 0xbfced6],
      pristine: [0xffffff, 0xdceaf1],
    });
    expect(MOLAR_FINISH_ENAMEL).toEqual({
      clean: { base: 0xd5cfc1, roughness: 0.56, clearcoat: 0.1, clearcoatRoughness: 0.42 },
      polished: { base: 0xe8eeeb, roughness: 0.43, clearcoat: 0.19, clearcoatRoughness: 0.33 },
      pristine: { base: 0xf7fafc, roughness: 0.36, clearcoat: 0.25, clearcoatRoughness: 0.28 },
    });
    expect(MOLAR_FINISH_GLOW).toEqual({
      empty: { color: 0x1e293b, peak: 0 },
      clean: { color: 0xdfdbd1, peak: 0.2 },
      polished: { color: 0xf2f5f3, peak: 0.35 },
      pristine: { color: 0xffffff, peak: 0.55 },
    });
    expect([PRIZE_LOOK.starlight, PRIZE_LOOK.crownEdge, PRIZE_LOOK.groove, PRIZE_LOOK.rays, PRIZE_LOOK.raysPeak, PRIZE_LOOK.sweep, PRIZE_LOOK.rim]).toEqual([0xc9eeff, 0x8197a5, 0x526578, 0xeef7ff, 0.3, 0xf3faff, 0xdcefff]);
    expect([PRIZE_LOOK.ledge, PRIZE_LOOK.ledgeGlow, PRIZE_LOOK.link, PRIZE_LOOK.summitCrystal, PRIZE_LOOK.keyline, PRIZE_LOOK.ink]).toEqual([0xdceff7, 0x9ddbf4, 0xa7d8ec, 0xb9daea, 0x456581, 0x17263a]);
    // each step up is lighter, a little shinier and smoother; no finish is yellow (blue never far below red)
    const luma = (hex: number): number => 0.2126 * ((hex >> 16) & 255) + 0.7152 * ((hex >> 8) & 255) + 0.0722 * (hex & 255);
    const order = ['clean', 'polished', 'pristine'] as const;
    for (let k = 1; k < order.length; k++) {
      expect(luma(MOLAR_FINISH_COLORS[order[k]][0])).toBeGreaterThan(luma(MOLAR_FINISH_COLORS[order[k - 1]][0]));
      expect(MOLAR_FINISH_ENAMEL[order[k]].roughness).toBeLessThan(MOLAR_FINISH_ENAMEL[order[k - 1]].roughness);
      expect(MOLAR_FINISH_ENAMEL[order[k]].clearcoat).toBeGreaterThan(MOLAR_FINISH_ENAMEL[order[k - 1]].clearcoat);
      expect(MOLAR_FINISH_GLOW[order[k]].peak).toBeGreaterThan(MOLAR_FINISH_GLOW[order[k - 1]].peak);
    }
    for (const f of order) {
      for (const hex of [...MOLAR_FINISH_COLORS[f], MOLAR_FINISH_ENAMEL[f].base]) expect((hex & 255) - ((hex >> 16) & 255), f).toBeGreaterThanOrEqual(-50);
    }
  });

  it('ends the climb at the stars: seven twinkling round the summit, still under Reduce Motion', () => {
    expect(SUMMIT_STARS).toHaveLength(7);
    for (const st of SUMMIT_STARS) {
      // between 0.2 and 0.55 stage units from the summit, and below the top of the stage
      expect(Math.hypot(st.x - MOUNTAIN.summit.x, st.y - MOUNTAIN.summit.y)).toBeGreaterThan(0.2);
      expect(Math.hypot(st.x - MOUNTAIN.summit.x, st.y - MOUNTAIN.summit.y)).toBeLessThan(0.55);
      expect(st.y).toBeLessThan(1);
    }
    const cases: [number, number, boolean, number][] = [
      [0, 0, false, 0.55],
      [1, 2, false, 0.55 + 0.45 * Math.sin(2 * 2.21 + 1.7)],
      [6, 10, false, 0.55 + 0.45 * Math.sin(10 * (1.9 + 0.31 * 6) + 0.9)],
      [3, 7.5, true, 0.75],
      [9, 1, false, 0],
    ];
    for (const [k, t, rm, want] of cases) expect(summitStarTwinkle(k, t, rm)).toBeCloseTo(want, 9);
  });
});

// The same numbers as the stardust tests in native-apple/Tests/MouthLifeCoreTests/PrizeFinishTests.swift.
describe('the stardust round the prize (twin of the Swift test)', () => {
  const close = (got: number, want: number): void => expect(got).toBeCloseTo(want, 8);

  it('gives Pristine a full school, Polished a few faint motes, the finished tooth one big swarm', () => {
    expect([STARDUST.pristine.count, STARDUST.polished.count, STARDUST.tooth.count, STARDUST.toothMixed.count, STARDUST.ribbon.count]).toEqual([24, 6, 160, 90, 20]);
    expect(STARDUST.polished.alpha).toBeLessThan(STARDUST.pristine.alpha);
    expect(STARDUST.polished.wMax).toBeLessThan(STARDUST.pristine.wMin);
    expect(STARDUST.toothMixed.alpha).toBeLessThan(STARDUST.tooth.alpha);
    expect(STARDUST.colors).toEqual([0xffffff, 0xc9eeff, 0xe9d5ff, 0xffe4d6]);
    // the most motes ever on screen at once: as the finished tooth snaps together, five Pristine
    // schools fading into its swarm, with a ribbon (a city's show has at most five schools and the
    // held prize's, 144)
    expect(5 * STARDUST.pristine.count + STARDUST.tooth.count + STARDUST.ribbon.count).toBe(300);
  });

  it('builds the same motes', () => {
    const m0 = stardustMote(STARDUST.pristine, 0);
    for (const [got, want] of [
      [m0.r, 0.596395879], [m0.w, -1.600872135], [m0.bob, 0.096693833], [m0.f, 0.944130628], [m0.p1, 0.797601292], [m0.p2, 4.559948755],
      [m0.p3, 4.315233795], [m0.p4, 6.139438444], [m0.tiltX, -0.25133499], [m0.tiltY, -0.298735541], [m0.size, 1.363013643],
    ]) close(got, want);
    expect(m0.tint).toBe(2);
    const m1 = stardustMote(STARDUST.pristine, 1);
    for (const [got, want] of [[m1.r, 0.515305101], [m1.w, 1.599744518], [m1.p1, 2.631021499], [m1.size, 0.714933773]]) close(got, want);
    expect(m1.tint).toBe(0);
    const t7 = stardustMote(STARDUST.tooth, 7);
    for (const [got, want] of [[t7.r, 1.661419346], [t7.w, -0.774612272], [t7.bob, 0.353907976], [t7.size, 1.503406671]]) close(got, want);
    // mostly white and starlight blue, a few lilac and peach; about one in five swims the other way
    const tints = [0, 0, 0, 0];
    let counter = 0;
    for (let k = 0; k < STARDUST.tooth.count; k++) {
      const m = stardustMote(STARDUST.tooth, k);
      tints[m.tint]++;
      if (m.w < 0) counter++;
    }
    expect(tints).toEqual([73, 64, 12, 11]);
    expect(counter).toBe(31);
  });

  it('swims them along the same loops, twinkling', () => {
    const cases: [number, number, [number, number, number], number][] = [
      [0, 0, [0.432095768, -0.02162956, 0.420076575], 0.559234554],
      [0, 2.5, [-0.575567355, 0.043761759, -0.15447415], 0.972944095],
      [1, 2.5, [0.346425812, 0.012323239, 0.386853539], 0.988720945],
      [2, 7.25, [-0.233905122, 0.088221145, -0.387899751], 0.853417772],
    ];
    const out = [0, 0, 0];
    for (const [k, t, want, twinkle] of cases) {
      const m = stardustMote(STARDUST.pristine, k);
      stardustOffset(m, t, out);
      want.forEach((v, i) => close(out[i], v));
      close(stardustTwinkle(m, t), twinkle);
    }
  });

  it('puffs, scatters, joins and sends ribbons up the same way, and holds still under Reduce Motion', () => {
    const puffs: [number, boolean, number, number][] = [
      [0.1, false, 0.95625, 0.925925926],
      [0.4, false, 1.8, 1],
      [0.9, false, 1.253125, 1],
      [0.25, true, 1, 0.5],
      [-0.1, false, 0.3, 0],
    ];
    for (const [age, rm, spread, alpha] of puffs) {
      close(stardustPuff(age, rm).spread, spread);
      close(stardustPuff(age, rm).alpha, alpha);
    }
    for (const [age, rm, want] of [[0.1, false, 1.802469136], [0.5, false, 1.85218577], [1.6, false, 1], [0.1, true, 1]] as const) close(stardustScatter(age, rm), want);
    for (const [t, cusps, tooth, spread] of [[8.5, 0.5, 0.216, 0.539504373], [9.0, 0, 0.896, 0.871137026]]) {
      const j = stardustJoin(t, false);
      close(j.cusps, cusps);
      close(j.tooth, tooth);
      close(j.spread, spread);
    }
    expect(stardustJoin(8.5, true).spread).toBe(1);
    const out = [0, 0, 0];
    close(stardustRibbon(3, 11.0, false, out), 0.765207105);
    [-1.079307595, 1.184, 0.096957592].forEach((v, i) => close(out[i], v));
    expect(stardustRibbon(3, 11.0, true, out)).toBe(0);
    // the next ribbon, 4 s later, turned on by the golden angle
    close(stardustRibbon(3, 15.0, false, out), 0.765207105);
    [0.730353734, 1.184, -0.800555483].forEach((v, i) => close(out[i], v));
    close(stardustRibbon(0, 15.5, false, out), 0.970941817);
    [0.913696268, 2.2, 0.299525197].forEach((v, i) => close(out[i], v));
    expect(SUMMIT_MOTES).toBe(8);
    const sm = summitMote(5, 7, false);
    for (const [got, want] of [[sm.x, 0.337444465], [sm.y, 0.744483408], [sm.alpha, 0.60545479], [sm.size, 0.786346347]]) close(got, want);
    expect(summitMote(5, 7, true)).toEqual(summitMote(5, 99, true));
  });

  it('flies the finished tooth over the cities at three quarters of its size, its credit under its crown', () => {
    expect(ENDING_FLYOVER_MOLAR).toEqual({ x: 0, y: 0.324, scale: 0.375 });
    for (const rm of [false, true]) {
      const p = endingMolarPlace(30, rm);
      expect([p.x, p.y, p.scale]).toEqual([0, 0.324, 0.375]);
    }
    expect(ENDING_CREDIT_TOP).toBe(-0.07);
    // the flat crown's lowest edge (a cusp's lobe, 0.81 molar units below its middle) stays above the words
    expect(ENDING_CREDIT_TOP).toBeLessThan(ENDING_FLYOVER_MOLAR.y - 0.81 * ENDING_FLYOVER_MOLAR.scale - 0.05);
  });
});
