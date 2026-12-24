import type * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { SAVE_STORAGE_KEY, type StorageLike } from '../src/engine/persistence/SaveSystem';
import * as gate from '../src/ui/parentGate';
import { QUEST_ERASE_CONFIRM_MS, QUEST_ERASE_SETTLE_MS } from '../src/quest/eraseSave';
import { loadQuestSave, memoryStorage, QUEST_KEY_PREFIX } from '../src/quest/save';
import { bindQuestControls, questRenderer, questSaveNotice, startQuest } from '../src/quest/startup';

const questKey = QUEST_KEY_PREFIX + SAVE_STORAGE_KEY;

class PageElement extends EventTarget {
  textContent = '';
  hidden = false;
  disabled = false;
  children: PageElement[] = [];
  attributes = new Map<string, string>();
  remove = vi.fn();
  getContext = vi.fn(() => null);
  setAttribute(name: string, value: string) { this.attributes.set(name, value); }
  replaceChildren(...children: PageElement[]) { this.children = children; }
  click() { this.dispatchEvent(new Event('click')); }
}

// The shared parentGate suite exercises answers, tab order, Escape, and the wrong-answer lock.
// Drive its pass callback separately to test cancellation and the second confirmation here.
function makePage(storage: StorageLike | null) {
  vi.useFakeTimers();
  const reload = vi.fn();
  const ask = vi.spyOn(gate, 'askGrownUp').mockImplementation(() => undefined);
  const elements = new Map<string, PageElement>();
  const el = (id: string) => {
    if (!elements.has(id)) elements.set(id, new PageElement());
    return elements.get(id)!;
  };
  const options = el('quest-options');
  const settings = el('quest-settings');
  const retry = el('quest-enter-vr');
  const erase = el('quest-erase');
  retry.hidden = settings.hidden = true;
  vi.stubGlobal('document', {
    getElementById: el, documentElement: { dataset: {} }, querySelector: () => null,
  });
  vi.stubGlobal('window', { localStorage: storage, location: { reload } });
  const pass = () => {
    erase.click();
    ask.mock.calls.at(-1)![0]();
    expect(erase.textContent).toBe('Tap Again to Erase');
  };
  const confirm = () => {
    pass();
    vi.advanceTimersByTime(QUEST_ERASE_SETTLE_MS + 1);
    erase.click();
  };
  return { options, settings, retry, erase, reload, ask, pass, confirm,
    canvas: el('quest-canvas'), status: el('quest-status'), warning: el('quest-save-status') };
}

function storedProgress() {
  const base = memoryStorage();
  base.setItem(SAVE_STORAGE_KEY, 'ordinary web save');
  const saves = loadQuestSave(new EventBus(), base);
  const save = saves.getSave();
  save.fluorideIons = 485;
  saves.save(save);
  return base;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Quest launch without WebGL2', () => {
  it('keeps native buttons for retry and Options, cancellation, expiry, and confirmed Quest-only erase', async () => {
    const base = storedProgress();
    const prior = base.getItem(questKey);
    const page = makePage(base);
    const loadGame = vi.fn();
    // Exercise the real renderer constructor against a canvas that refuses WebGL2.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await startQuest(loadGame);
    expect(page.canvas.getContext.mock.calls[0]).toContain('webgl2');
    expect(loadGame).not.toHaveBeenCalled();
    expect(page.status.textContent).toBe('This browser cannot show 3D graphics.');
    expect(page.retry.hidden).toBe(false);
    expect(page.retry.textContent).toBe('Try again');
    page.retry.click();
    expect(page.reload).toHaveBeenCalledOnce();
    page.options.click();
    expect(page.settings.hidden).toBe(false);
    expect(page.options.attributes.get('aria-expanded')).toBe('true');
    expect(page.settings.children).toEqual([page.erase]);
    page.erase.click();
    expect(page.ask).toHaveBeenCalledOnce();
    // Dismiss the question without passing, then try again and dismiss Options.
    expect(page.erase.textContent).toBe('Erase Save');
    page.pass();
    page.options.click();
    expect(page.erase.textContent).toBe('Erase Save');
    expect(page.options.attributes.get('aria-expanded')).toBe('false');
    page.options.click();
    page.pass();
    page.erase.click(); // same input landing back on the button
    expect(base.getItem(questKey)).toBe(prior);
    await vi.advanceTimersByTimeAsync(QUEST_ERASE_CONFIRM_MS);
    expect(page.erase.textContent).toBe('Erase Save');
    expect(base.getItem(questKey)).toBe(prior);
    page.confirm();
    expect(page.status.textContent).toBe('Save erased.');
    expect(loadQuestSave(new EventBus(), base).getSave().fluorideIons).toBe(0);
    expect(base.getItem(SAVE_STORAGE_KEY)).toBe('ordinary web save');
  });

  it.each(['throw', 'drop'])('keeps the previous save after a %s on erase, then accepts a retry', async (mode) => {
    const base = storedProgress();
    let writable = false;
    const page = makePage({
      ...base,
      setItem(key, value) {
        if (writable || key !== questKey) return base.setItem(key, value);
        if (mode === 'throw') throw new Error('denied');
      },
    });
    await startQuest(vi.fn(), () => { throw new Error('no graphics'); });
    page.options.click();
    page.confirm();
    expect(page.status.textContent).toBe('The save could not be erased. Try again when storage is available.');
    expect(loadQuestSave(new EventBus(), base).getSave().fluorideIons).toBe(485);
    expect(page.erase.textContent).toBe('Erase Save');
    writable = true;
    page.confirm();
    expect(page.status.textContent).toBe('Save erased.');
    expect(page.warning.hidden).toBe(true);
    expect(loadQuestSave(new EventBus(), base).getSave().fluorideIons).toBe(0);
    expect(base.getItem(SAVE_STORAGE_KEY)).toBe('ordinary web save');
  });

  it('warns about unavailable storage even when the game itself cannot download', async () => {
    const page = makePage(null);
    const renderer = { dispose: vi.fn() } as unknown as THREE.WebGLRenderer;
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await startQuest(async () => {
      expect(questRenderer()).toBe(renderer);
      throw new Error('download refused');
    }, () => renderer);
    expect(renderer.dispose).toHaveBeenCalledOnce();
    expect(page.status.textContent).toBe('Something went wrong. Try the button again.');
    expect(page.warning.textContent).toBe('Progress will not be saved.');
    expect(page.warning.hidden).toBe(false);
    page.options.click();
    page.confirm();
    expect(page.status.textContent).toContain('could not be erased');
  });

  it('warns about a newer save without replacing it when the user cancels', async () => {
    const base = memoryStorage();
    const newer = JSON.stringify({ schemaVersion: 90, fluorideIons: 210 });
    base.setItem(questKey, newer);
    const page = makePage(base);
    await startQuest(vi.fn(), () => { throw new Error('no graphics'); });
    page.options.click();
    page.erase.click();
    expect(page.warning.textContent).toBe('Update MouthLife to save progress.');
    expect(page.warning.hidden).toBe(false);
    expect(base.getItem(questKey)).toBe(newer);
  });
});

describe('Quest launch controls with a mounted city', () => {
  it('disarms on session start and remounts before the refreshed notice and success message', () => {
    const base = storedProgress();
    const page = makePage(base);
    const saves = loadQuestSave(new EventBus(), base);
    let inSession = false;
    let rushFailed = true;
    const events: string[] = [];
    const controls = bindQuestControls({
      saves,
      sessionActive: () => inSession,
      remount: () => {
        events.push('mounted ' + loadQuestSave(new EventBus(), base).getSave().fluorideIons);
        rushFailed = false;
      },
      refreshSaveNotice: () => events.push(questSaveNotice(saves, rushFailed) ?? 'notice cleared'),
      setStatus: (status) => events.push(status),
    });
    page.options.click();
    page.pass();
    inSession = true;
    controls.setOptionsOpen(false);
    expect(controls.eraseSteps.isArmed()).toBe(false);
    page.erase.click();
    expect(page.ask).toHaveBeenCalledOnce();
    expect(events).toEqual([]);
    inSession = false;
    page.options.click();
    page.confirm();
    expect(events).toEqual(['mounted 0', 'notice cleared', 'Save erased.']);
    // Another tab erased: the same ordered reset without a local success message.
    events.length = 0;
    rushFailed = true;
    page.pass();
    controls.remountAfterErase();
    expect(controls.eraseSteps.isArmed()).toBe(false);
    expect(events).toEqual(['mounted 0', 'notice cleared']);
  });
});
