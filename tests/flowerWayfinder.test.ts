import { describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { WorldSession } from '../src/engine/sim/WorldSession';
import { TelemetryHudOverlay } from '../src/ui/TelemetryHudOverlay';
import { getCartridgeById } from '../src/worlds/worldRegistry';

// Reproduce the 320 × 568 phone view after cleaning the second helper in the vault.
function phone() {
  const bus = new EventBus();
  const save = new SaveSystem(bus, { getItem: () => null, setItem: () => {} });
  const session = new WorldSession(bus);
  session.loadCartridge(getCartridgeById('world_8'), save.load(1_700_000_000_000), 'ARCADE');
  session.probePos = { x: 15.1, z: 15.43 };
  for (const site of session.sites) site.restored = site !== session.sites[0];
  const edge = { x: -100, y: 150, visible: true };
  const bounds = { w: 320, h: 568, hudBottom: 115, deckTop: 460 };
  const style = { opacity: '', transform: '' };
  const el = { style, firstChild: null, classList: { toggle() {} } };
  const zip = { cx: 54, cy: 160, halfW: 43, halfH: 15, active: false };
  const near = { x: 157, y: 267, visible: true };
  const hud = Object.create(TelemetryHudOverlay.prototype) as { tickWayfinders(): void };
  Object.assign(hud, {
    session, frameBounds: bounds, zipScreenBox: zip, wayfinders: [{ el, kind: 'site' }],
    isCompactScreen: () => true, labelSize: () => ({ w: 82, h: 21 }),
    sceneMgr: { worldToScreen(x: number) {
      if (x === session.sites[0].pos.x) return edge;
      if (x > 52) return { x: 390, y: 225, visible: true };
      const center = x > 40 ? 49 : 14;
      return x < center ? { x: 42, y: 176, visible: true } : near;
    } },
  });
  const labelY = () => {
    hud.tickWayfinders();
    expect(style.opacity).toBe('1');
    return Number.parseFloat(style.transform.split(',')[1]);
  };
  return { session, edge, bounds, zip, near, labelY };
}

describe('Colony arrows beside a restored flower', () => {
  it('keeps the edge arrow clear of the flower and the zip prompt at once', () => {
    const { labelY, zip } = phone();
    expect(labelY()).toBeLessThan(176 - 10.5);
    zip.active = true;
    const y = labelY();
    expect(Math.abs(y - zip.cy)).toBeGreaterThan(25.5);
    expect(y < 176 - 10.5 || y > 267 + 10.5).toBe(true);
  });

  it('keeps the direction when no alternate slot fits and leaves on-screen pins anchored', () => {
    const { labelY, bounds, edge } = phone();
    bounds.hudBottom = 185;
    bounds.deckTop = 265;
    expect(labelY()).toBeCloseTo(229.4, 1);
    Object.assign(bounds, { hudBottom: 115, deckTop: 460 });
    Object.assign(edge, { x: 80, y: 238 });
    expect(labelY()).toBe(220);
  });

  it('keeps the visible flower clear when a closer one is beyond the right edge', () => {
    const { labelY, session } = phone();
    // In reach of both the vault's (54, 13) and (49, 8) helpers.
    session.probePos = { x: 51.75, z: 10.75 };
    expect(labelY()).toBeLessThan(176 - 10.5);
  });

  it('ignores a flower behind the camera, a distant patch and the original campaign', () => {
    const { labelY, session, near } = phone();
    near.visible = false;
    expect(labelY()).toBeCloseTo(229.4, 1);
    near.visible = true;
    session.probePos.x = 20;
    expect(labelY()).toBeCloseTo(229.4, 1);
    session.probePos.x = 15.1;
    session.hydraII = false;
    expect(labelY()).toBeCloseTo(229.4, 1);
  });
});
