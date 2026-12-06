import { describe, expect, it } from 'vitest';
import { ZoneSweeper } from '../scripts/quest/autopilot.mjs';
import { CELL_SIZE } from '../src/config/gameConfig';
import { createDefaultSave } from '../src/engine/persistence/SaveSystem';
import { horizontalBearing } from '../src/quest/input/mapping';
import { panelModel } from '../src/quest/panel/panelModel';
import { QuestInput, type PadLike } from '../src/quest/input/QuestInput';
import { FixedStepLoop } from '../src/quest/loop';
import { TABLE } from '../src/quest/madeWorld';
import { fitTable, roomToCartridge, standFor } from '../src/quest/rig';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// Quest slice Q2, sim level (no browser): a scripted stick and a held right trigger, through the Quest's
// own input mapping (QuestInput: the head-to-board bearing, the dead zone, the xr-standard buttons) and
// its fixed-step loop at the headset's 72 Hz, drive Toronto's first zone until it seals.

const pad = (axes: number[], pressed: number[] = []): PadLike => ({
  axes,
  buttons: Array.from({ length: 7 }, (_v, i) => ({ pressed: pressed.includes(i), value: pressed.includes(i) ? 1 : 0 })),
});

describe('driving Toronto through the Quest loop and input', () => {
  it('a scripted sweep with the trigger held seals the first zone (district:sealed)', () => {
    const stage = new QuestStage();
    const city = stage.mount(PLAYABLE_CARTRIDGES.world_1, createDefaultSave());
    const { session, bus, cartridge } = city;
    const fit = fitTable(city.boardBox, TABLE.height);
    // A seated player at the table's south edge.
    const head = roomToCartridge(fit, { ...standFor(fit), y: 1.2 });
    const b = city.boardBox;
    const centre = { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2 };
    const forward = horizontalBearing(head, centre)!;
    const sealed: number[] = [];
    bus.on('district:sealed', ({ districtIdx }) => sealed.push(districtIdx));

    const english = (s: string) => s;
    // The scripted transition the browser check also uses: Toronto's goal before and after zone 1 seals.
    expect(panelModel(session, 'ARCADE', english).goalEnglish).toBe('Restore 10 colonies — scrub glowing rings!');

    const loop = new FixedStepLoop();
    const input = new QuestInput();
    // One lawnmower lap of the zone, then on to whatever patch is dirtiest (plaque regrows behind you).
    const sweeper = new ZoneSweeper(cartridge, 0, () => ({ density: session.grid.density, gridW: session.grid.gridW, gridH: session.grid.gridH, cellSize: CELL_SIZE }), { spacing: 1.2, margin: 0.6 });
    let timeMs = 0;
    let frames = 0;
    while (sealed.length === 0 && session.getElapsedSec() < 150) {
      const stick = sweeper.stick(session.probePos, forward);
      input.sampleFrame({ left: pad([0, 0, stick.x, stick.y]), right: pad([0, 0, 0, 0], [0]), keys: null, head, boardCentre: centre, aim: null });
      loop.frame(timeMs, (dt) => session.step(dt, input.command()));
      timeMs += 1000 / 72;
      frames++;
    }
    expect(sealed).toEqual([0]);
    expect(session.sealedDistricts).toEqual([true, false, false]);
    const after = panelModel(session, 'ARCADE', english);
    expect(after.goalEnglish).toBe('Restore 7 colonies — scrub glowing rings!');
    expect(after.segments[0].sealed).toBe(true);
    expect(after.segments.slice(1).map((s) => s.sealed)).toEqual([false, false]);
    // Well inside the limit, so the browser drive (the same sweeper) has room.
    expect(session.getElapsedSec()).toBeLessThan(100);
    // The bearing latched once, pointing north (away from the player), and held.
    expect(input.latchedForward!.z).toBeCloseTo(-1, 6);
    // It took real driving, at the headset's rate: about 72 frames for each 60 steps.
    expect(frames).toBeGreaterThan(72 * 10);
    console.log(`zone 1 sealed after ${session.getElapsedSec().toFixed(1)} s of sim time`);
    stage.dispose();
  });
});
