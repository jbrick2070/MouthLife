import { describe, expect, it } from 'vitest';
import { CabLamps, LAMP_COLORS } from '../src/quest/cockpit/cabLamps';
import { QuestHaptics } from '../src/quest/haptics';
import { cockpitDepthCue } from '../src/quest/stage/cockpitLook';

describe('HYDRA-II cockpit', () => {
  it('lights both lenses for a new charge and clears the tint when returning to the campaign', () => {
    const lamps = new CabLamps();
    lamps.setJourneyLight('#b8a6ff');
    lamps.update(2, false);
    expect(lamps.state().colors['lens-right']).toBe(0xb8a6ff);
    lamps.chargeFoils(3);
    lamps.update(3.3, true);
    expect(lamps.state().colors['lens-left']).toBe(0xffedab);
    expect(lamps.state().halos['lens-right'].strength).toBeCloseTo(0.55);
    lamps.update(3.6, false);
    expect(lamps.state().colors['lens-left']).toBe(0xb8a6ff);
    lamps.chargeFoils(4);
    lamps.setJourneyLight(null);
    lamps.update(4.1, false);
    expect(lamps.state().colors['lens-right']).toBe(LAMP_COLORS.lens);
    lamps.dispose();
  });

  it('uses only one pulse per physical pad and a gentler, single landing in Reduce Motion', () => {
    const taps: number[][] = [];
    const pad = { hapticActuators: [{ pulse: (power: number, ms: number) => { taps.push([power, ms]); } }] };
    const h = new QuestHaptics();
    h.frame(0, pad, pad);
    h.pulseCrossing();
    h.frame(0.1, pad, pad);
    expect(taps).toEqual([[0.3, 25], [0.3, 25]]);
    taps.length = 0;
    h.pulseCrossing(true);
    h.frame(0.15, pad, pad);
    expect(taps).toEqual([[0.19, 42]]);
    h.enabled = false;
    h.pulseCrossing();
    h.frame(0.15, pad, pad);
    expect(taps).toHaveLength(1);
  });

  it('keeps the near field clear and changes only the distant haze', () => {
    for (const scale of [0.5, 1, 2]) {
      const cues = ['prism_vault', 'toronto', 'lantern_canals', 'geyser_reef']
        .map((host) => cockpitDepthCue(scale, undefined, host));
      for (const cue of cues) expect(cue.start * scale).toBeCloseTo(25);
      for (let i = 1; i < cues.length; i++) expect(cues[i].density).toBeGreaterThan(cues[i - 1].density);
    }
  });
});
