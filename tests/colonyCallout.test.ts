// The floating label where a helper germ comes back.
import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { TelemetryHudOverlay } from '../src/ui/TelemetryHudOverlay';
import { getCartridgeById } from '../src/worlds/worldRegistry';
import fr from '../src/i18n/locales/fr.json';

describe('helper germ callout', () => {
  const calloutsFor = (surgeDelta: number, city = 'world_1') => {
    const bus = new EventBus();
    const said: string[] = [], status: string[] = [];
    const hud = Object.create(TelemetryHudOverlay.prototype) as Record<string, unknown> & { bindBusEvents(): void };
    Object.assign(hud, {
      bus,
      session: { cartridge: getCartridgeById(city) },
      disposers: { add: () => undefined },
      seenHints: new Set(['first_colony']),
      coachSaw: () => undefined,
      showToast: (text: string) => status.push(text),
      spawnCallout: (text: string) => said.push(text),
    });
    hud.bindBusEvents();
    bus.emit('site:restored', { siteId: 's1', pos: { x: 0, z: 0 }, districtIdx: 0, surgeDelta });
    return { said, status };
  };

  it('names the gain, and only drops the number when the Surge meter takes nothing more', () => {
    expect(calloutsFor(30).said).toEqual(['Colony Restored! +30 Surge']);
    expect(calloutsFor(0).said).toEqual(['Colony Restored!']);
    expect((fr as Record<string, string>)['Colony Restored!']).toBe('Colonie rétablie !');
  });

  it('keeps the Vault reward off the flower and the original cities’ labels in place', () => {
    expect(calloutsFor(21, 'world_8')).toEqual({ said: [], status: ['Colony Restored! +21 Surge'] });
    expect(calloutsFor(0, 'world_8')).toEqual({ said: [], status: ['Colony Restored!'] });
    expect(calloutsFor(21, 'world_5').said).toEqual(['Colony Restored! +21 Surge']);
  });
});
