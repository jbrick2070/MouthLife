import { describe, expect, it } from 'vitest';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { fitGoalText, panelModel } from '../src/quest/panel/panelModel';
import { PANEL_TURN, panelPlacement, panelText, panelYawToward, turnPanel } from '../src/quest/panel/WorldPanel';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// The world panel (src/quest/panel/): the zone bar and the goal line from the shared HUD helpers,
// the goal fitted to the card without cutting it, and where the panel stands.

/** A stand-in for canvas measureText: every character `0.55 * px` wide. */
const measure = (text: string, px: number) => [...text].length * px * 0.55;

describe('fitting the goal line', () => {
  it('a short line stays one line at the starting size', () => {
    expect(fitGoalText('Restore 7 colonies', 960, measure)).toEqual({ fontPx: 52, lines: ['Restore 7 colonies'] });
  });

  it('a longer line shrinks on one line first', () => {
    const text = 'Restore 10 colonies — scrub glowing rings!'; // 42 characters
    const fit = fitGoalText(text, 960, measure);
    expect(fit.lines).toEqual([text]);
    expect(fit.fontPx).toBeLessThan(52);
    expect(fit.fontPx).toBeGreaterThanOrEqual(34);
    expect(measure(text, fit.fontPx)).toBeLessThanOrEqual(960);
  });

  it('a much longer line (another language) goes to two lines, broken at a space, never cut', () => {
    const text = 'Stelle 10 Kolonien wieder her — schrubbe die leuchtenden Ringe, bis alles glänzt!';
    const fit = fitGoalText(text, 960, measure);
    expect(fit.lines).toHaveLength(2);
    expect(fit.lines.join(' ')).toBe(text);
    for (const l of fit.lines) expect(measure(l, fit.fontPx)).toBeLessThanOrEqual(960);
  });

  it('a script without spaces breaks mid-string and keeps every character', () => {
    const text = '光る輪をこすって10個のコロニーを元に戻そう、全部きれいになるまでがんばろう';
    const fit = fitGoalText(text, 960, (s, px) => [...s].length * px);
    expect(fit.lines).toHaveLength(2);
    expect(fit.lines.join('')).toBe(text);
  });
});

describe('the panel model', () => {
  it("Toronto at the start: three zones as wide as they are, the goal translated through t()", () => {
    const stage = new QuestStage();
    const city = stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    const m = panelModel(city.session, city.mode, (s) => `«${s}»`);
    expect(m.goalEnglish).toBe('Restore 10 colonies, scrub glowing rings!');
    expect(m.goal).toBe('«Restore 10 colonies, scrub glowing rings!»');
    expect(m.segments).toHaveLength(3);
    expect(m.segments.reduce((a, s) => a + s.width, 0)).toBeCloseTo(1, 9);
    expect(m.segments.map((s) => s.sealed)).toEqual([false, false, false]);
    // HYDRA-1 starts in the first zone.
    expect(m.segments.map((s) => s.here)).toEqual([true, false, false]);
    // No keyboard hints on the controller's goal line.
    expect(m.goalEnglish).not.toMatch(/\[/);
    stage.dispose();
  });

  it('Prism Vault: past an open dome the line names its rim, then its helper, as the flat game does', () => {
    const stage = new QuestStage();
    const city = stage.mount(PLAYABLE_CARTRIDGES.world_8, createDefaultSave());
    const { session } = city;
    const goal = () => panelModel(session, city.mode, (s) => s).goalEnglish;
    const dome = session.cartridge.epsDomes![0];
    session.probePos = { x: dome.cx, z: dome.cz };
    expect(goal()).toContain('Crack the dome');
    session.grid.applyFlossSegment(dome.cx, dome.cz, dome.cx, dome.cz, 0.16);
    expect(goal()).toBe('Floss around the edges!');
    session.sites.find((s) => s.pos.x === dome.cx && s.pos.z === dome.cz)!.restored = true;
    expect(goal()).toBe('Floss around the edges!');
    session.surgeMeter = 100;
    session.step(1 / 60, { fireRinseRequested: true } as never);
    expect(goal()).toMatch(/^Restore \d+ colonies/);
    stage.dispose();
  });

  it('Pulp Rescue: the countdown line', () => {
    const stage = new QuestStage();
    const city = stage.mount(PLAYABLE_CARTRIDGES.pulp_rescue, createDefaultSave());
    const m = panelModel(city.session, city.mode, (s) => s);
    expect(m.goalEnglish).toMatch(/^Pulp: \d+% more • \d+s left, scrub!$/);
    stage.dispose();
  });

  it('draws a five-point star where the shared line has a sparkle', () => {
    expect(panelText('✨ All zones sealed — you did it!')).toBe('★ All zones sealed — you did it!');
    expect(panelText('Restore 7 colonies')).toBe('Restore 7 colonies');
  });
});

describe('where the panel stands', () => {
  const table = { width: 1.2, depth: 0.75, height: 0.74 };
  it('just beyond the far edge of the table, its foot above the skyline', () => {
    const p = panelPlacement(table, 0.9);
    expect(p.z).toBeCloseTo(-table.depth / 2 - 0.02, 9);
    expect(p.y - 0.1).toBeGreaterThanOrEqual(0.9 + 0.04 - 1e-9);
  });

  it('with no skyline, a little above the table', () => {
    const p = panelPlacement(table, null);
    expect(p.y - 0.1).toBeGreaterThanOrEqual(table.height + 0.12 - 1e-9);
  });
});

describe('the panel turns to face the player', () => {
  const p = panelPlacement({ depth: 0.75, height: 0.74 }, 0.9);
  /** The panel's facing (its +z normal turned by yaw) on the floor plane. */
  const facing = (yaw: number) => ({ x: Math.sin(yaw), z: Math.cos(yaw) });
  const towards = (hx: number, hz: number) => {
    const d = Math.hypot(hx - p.x, hz - p.z);
    return { x: (hx - p.x) / d, z: (hz - p.z) / d };
  };

  it('faces a head on each side of the table', () => {
    for (const [hx, hz] of [
      [0, 1.1], // south: the seat
      [1.0, 0], // east
      [-1.0, 0], // west
      [0.2, -1.2], // north, behind the panel
    ]) {
      const f = facing(panelYawToward(p.x, p.z, hx, hz));
      const w = towards(hx, hz);
      expect(f.x).toBeCloseTo(w.x, 9);
      expect(f.z).toBeCloseTo(w.z, 9);
    }
    expect(panelYawToward(p.x, p.z, 0, 1.1)).toBeCloseTo(0, 9); // from the seat, straight on
  });

  it('holds still while the head sways a little: no jitter', () => {
    let yaw = 0;
    let turning = false;
    for (let i = 0; i < 600; i++) {
      const sway = Math.sin(i * 0.37) * PANEL_TURN.startRad * 0.9;
      ({ yaw, turning } = turnPanel(yaw, sway, turning, 1 / 72));
    }
    expect(yaw).toBe(0);
    expect(turning).toBe(false);
  });

  it('eases round once the head has gone round, by the shortest way, and settles without overshoot', () => {
    let yaw = 3.0;
    let turning = false;
    const target = -3.0; // 0.28 rad away across ±π
    let last = Infinity;
    for (let i = 0; i < 72 * 3; i++) {
      ({ yaw, turning } = turnPanel(yaw, target, turning, 1 / 72));
      const gap = Math.abs(Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw)));
      expect(gap).toBeLessThanOrEqual(last + 1e-12);
      last = gap;
    }
    expect(last).toBeLessThanOrEqual(PANEL_TURN.stopRad);
    expect(turning).toBe(false);
    // It went the short way (through ±π), never through 0.
    expect(Math.abs(Math.cos(yaw) + 1)).toBeLessThan(0.05);
  });

  it('no time passing, no turn', () => {
    expect(turnPanel(0, 1, true, 0)).toEqual({ yaw: 0, turning: true });
  });
});
