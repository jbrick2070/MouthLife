import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { TelemetryHudOverlay } from '../src/ui/TelemetryHudOverlay';
import { getCartridgeById } from '../src/worlds/worldRegistry';

// Station Aurora, the only city with slime domes. The app's twin: AuroraDomeTests.swift.
describe('Scan points only at slime domes that still wear armor', () => {
  it('drops the pill of a dome that is cracked through, and keeps one that is half cut', () => {
    const data = new Map<string, string>();
    const save = new SaveSystem(new EventBus(), { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
    const session = new WorldSession(new EventBus());
    session.loadCartridge(getCartridgeById('world_5'), save.load(1_700_000_000_000), 'ARCADE');
    for (const site of session.sites) site.restored = true;
    for (const crystal of session.sucroseCrystals) crystal.intact = false;

    const element = () => ({ style: {} as Record<string, string>, innerHTML: '', textContent: '', firstChild: null, classList: { toggle: () => false } });
    let pointedAt: number[] = [];
    const hud = Object.create(TelemetryHudOverlay.prototype) as { tickWayfinders(): void };
    Object.assign(hud, {
      session,
      paused: false,
      frameBounds: { w: 1280, h: 720, hudBottom: 80, deckTop: 640 },
      zipScreenBox: { cx: 0, cy: 0, halfW: 0, halfH: 0, active: false },
      wayfinders: Array.from({ length: 6 }, () => ({ el: element(), kind: 'site' })),
      isCompactScreen: () => false,
      labelSize: () => ({ w: 84, h: 22 }),
      sceneMgr: { worldToScreen: (x: number) => (pointedAt.push(x), { x: 640, y: 360, visible: true }) },
    });
    const scan = () => {
      pointedAt = [];
      session.discloseActiveRemaining = 3.8;
      hud.tickWayfinders();
      return pointedAt.sort((a, b) => a - b);
    };

    expect(scan()).toEqual([15.5, 27, 37, 55]);
    session.grid.applyFlossSegment(14, 15, 14, 17, 0.4);
    expect(scan()).toEqual([15.5, 27, 37, 55]);
    session.grid.applyIonRinse(15.5, 16, 3.2, session.chemistry);
    expect(scan()).toEqual([27, 37, 55]);
    session.discloseActiveRemaining = 0;
    pointedAt = [];
    hud.tickWayfinders();
    expect(pointedAt).toEqual([]);
  });
});
