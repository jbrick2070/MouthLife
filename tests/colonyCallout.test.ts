// The floating label where a helper germ comes back.
import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { TelemetryHudOverlay } from '../src/ui/TelemetryHudOverlay';
import fr from '../src/i18n/locales/fr.json';

describe('helper germ callout', () => {
  const calloutsFor = (surgeDelta: number) => {
    const bus = new EventBus();
    const said: string[] = [];
    const hud = Object.create(TelemetryHudOverlay.prototype) as Record<string, unknown> & { bindBusEvents(): void };
    Object.assign(hud, {
      bus,
      disposers: { add: () => undefined },
      seenHints: new Set(['first_colony']),
      coachSaw: () => undefined,
      showToast: () => undefined,
      spawnCallout: (text: string) => said.push(text),
    });
    hud.bindBusEvents();
    bus.emit('site:restored', { siteId: 's1', pos: { x: 0, z: 0 }, districtIdx: 0, surgeDelta });
    return said;
  };

  it('names the gain, and only drops the number when the Surge meter takes nothing more', () => {
    expect(calloutsFor(30)).toEqual(['Colony Restored! +30 Surge']);
    expect(calloutsFor(0)).toEqual(['Colony Restored!']);
    expect((fr as Record<string, string>)['Colony Restored!']).toBe('Colonie rétablie !');
  });
});
