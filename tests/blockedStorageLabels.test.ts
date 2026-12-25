import { afterEach, expect, it, vi } from 'vitest';
import { webControlTable, webPadFamily, webScrubMode, webSwapSticks } from '../src/ui/controlLabels';

// With site data blocked, naming `localStorage` throws. Every screen asks for its key labels as it
// opens, so an error here left the page empty: no intro, no Home.
afterEach(() => { delete (globalThis as { localStorage?: unknown }).localStorage; vi.unstubAllGlobals(); });

it('key labels fall back to the defaults when the browser blocks site data', () => {
  const defaults = [webControlTable(null), webScrubMode('pad', null), webSwapSticks(null), webPadFamily(null, null)];
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new DOMException('Access is denied for this document.', 'SecurityError'); },
  });
  expect([webControlTable(), webScrubMode('pad'), webSwapSticks(), webPadFamily(null)]).toEqual(defaults);
});
