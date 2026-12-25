import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SAVE_STORAGE_KEY, SaveSystem } from '../src/engine/persistence/SaveSystem';
import { CompanionHubOverlay } from '../src/ui/CompanionHubOverlay';

// Claim, Feed Treat and Buy pay nothing while the save cannot be written. The player must be told,
// on the screen they are looking at: Home's banner, or the item's own card in the Upgrade Lab.

const UNCHANGED = 'Your current progress was not changed.';
const ITEM = 'angled_bass_array';

/** The real Home drawn into text; its buttons are made from that text at every redraw. */
function home(locks?: object) {
  const data = new Map<string, string>();
  const real = {
    getItem: (k: string): string | null => data.get(k) ?? null,
    setItem: (k: string, v: string): void => void data.set(k, v),
    removeItem: (k: string): void => void data.delete(k),
  };
  const store = { ...real };
  const none = (): void => undefined;
  let html = '';
  let nodes = new Map<string, EventTarget & { dataset: Record<string, string> }>();
  const find = (selector: string) => {
    const mark = selector.startsWith('#') ? `id="${selector.slice(1)}"` : selector.slice(1, -1);
    if (!html.includes(mark)) return null;
    if (!nodes.has(mark)) nodes.set(mark, Object.assign(new EventTarget(), { dataset: { buyId: ITEM }, focus: none, scrollTop: 0, querySelector: () => null }));
    return nodes.get(mark)!;
  };
  const buy = `[data-buy-id="${ITEM}"]`;
  const drawn = ['#btn-claim-reservoir', '#btn-feed-treat'];
  const container = {
    get innerHTML() { return html; },
    set innerHTML(next: string) { html = next; nodes = new Map(); },
    querySelector: (s: string) => (drawn.includes(s) ? find(s) : null),
    querySelectorAll: (s: string) => (s === '[data-buy-id]' && find(buy) ? [find(buy)] : []),
    addEventListener: none, removeEventListener: none, remove: none,
  };
  vi.stubGlobal('CSS', { escape: (s: string) => s });
  vi.stubGlobal('navigator', { platform: 'Win32', userAgent: '' });
  vi.stubGlobal('window', {
    localStorage: store, navigator: { locks }, setInterval: () => 1, clearInterval: none,
    addEventListener: none, removeEventListener: none, matchMedia: () => ({ matches: false }),
  });
  vi.stubGlobal('document', { createElement: () => container, addEventListener: none, removeEventListener: none });

  const bus = new EventBus();
  const saves = new SaveSystem(bus, store);
  const save = saves.load();
  Object.assign(save, { hasSeenCosmicIntro: true, fluorideIons: 250 });
  save.companion.unclaimedIdleIons = 13;
  data.set(SAVE_STORAGE_KEY, JSON.stringify(save));
  saves.load();
  const actions = { onTabChanged: none, onPlayUiTap: none, onPlaySparkleSfx: none, onPlayTreatSfx: none, isMuted: () => false };
  const hub = new CompanionHubOverlay(bus, saves, actions as unknown as ConstructorParameters<typeof CompanionHubOverlay>[2]);
  hub.mount({ appendChild: none } as unknown as HTMLElement);
  const other = new SaveSystem(new EventBus(), real);
  other.load();
  return {
    hub, saves, store, data, other,
    html: () => html,
    openLab: () => {
      (hub as unknown as { openModal(name: string, opener: string): void }).openModal('lab', '#btn-open-lab');
    },
    tap: async (selector: string) => {
      const button = find(selector);
      if (!button) throw new Error(`${selector} is not on screen`);
      button.dispatchEvent(new Event('click'));
      await new Promise((done) => setTimeout(done));
    },
    buy,
  };
}
type Home = ReturnType<typeof home>;

const TROUBLE: Record<string, (h: Home) => void> = {
  'cannot be read': (h) => { h.store.getItem = () => { throw new Error('blocked'); }; },
  'is full': (h) => { h.store.setItem = () => { throw new Error('QuotaExceededError'); }; },
  'holds a newer version’s save': (h) => h.data.set(SAVE_STORAGE_KEY, JSON.stringify({ schemaVersion: 3 })),
};
const refusedLocks = { request: () => Promise.reject(new Error('Access to the Locks API is denied')) };

afterEach(() => vi.unstubAllGlobals());

describe.each(Object.keys(TROUBLE))('when the store %s', (name) => {
  it.each(['#btn-claim-reservoir', '#btn-feed-treat'])('%s says that nothing was changed', async (button) => {
    const h = home();
    TROUBLE[name](h);
    await h.tap(button);
    expect(h.html()).toMatch(new RegExp(`class="hub-status-banner"[^>]*>${UNCHANGED}`));
    expect(h.saves.getSave()).toMatchObject({ fluorideIons: 250, companion: { unclaimedIdleIons: 13 } });
    h.hub.dispose();
  });

  it('Buy says so in the Lab, on the item’s own card', async () => {
    const h = home();
    h.openLab();
    TROUBLE[name](h);
    await h.tap(h.buy);
    const card = h.html().slice(h.html().indexOf(h.buy.slice(1, -1)));
    expect(card.slice(0, card.indexOf('lab-card'))).toContain(UNCHANGED);
    expect(h.saves.getSave()).toMatchObject({ fluorideIons: 250, unlockedUpgrades: [] });
    h.hub.dispose();
  });
});

it('Buy says so in the Lab when the browser refuses the save lock', async () => {
  const h = home(refusedLocks);
  h.openLab();
  await h.tap(h.buy);
  expect(h.html().split(UNCHANGED)).toHaveLength(2);
  h.hub.dispose();
});

describe('no notice when nothing was refused', () => {
  it('after a claim, a treat and a purchase that worked', async () => {
    const h = home();
    await h.tap('#btn-claim-reservoir');
    await h.tap('#btn-feed-treat');
    h.openLab();
    await h.tap(h.buy);
    expect(h.html()).not.toContain(UNCHANGED);
    expect(h.html()).toContain(`data-equip-id="${ITEM}"`);
    h.hub.dispose();
  });

  it('when another tab already claimed the ions or bought the item', async () => {
    const h = home();
    h.other.claimIdleIons();
    await h.tap('#btn-claim-reservoir');
    expect(h.html()).not.toContain(UNCHANGED);
    h.openLab();
    h.other.purchaseUpgradeWithIons(ITEM);
    await h.tap(h.buy);
    expect(h.html()).not.toContain(UNCHANGED);
    expect(h.html()).toContain(`data-equip-id="${ITEM}"`);
    h.hub.dispose();
  });
});
