import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { DEFAULT_REMINDERS, readIncludeRinse, readReminders } from '../src/engine/persistence/pacerPrefs';
import { SaveSystem } from '../src/engine/persistence/SaveSystem';
import { CompanionHubOverlay, type EraseSaveSteps } from '../src/ui/CompanionHubOverlay';
import { askGrownUp } from '../src/ui/parentGate';

vi.mock('../src/ui/parentGate', () => ({ askGrownUp: vi.fn(), closeParentGate: vi.fn() }));
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

// A real SaveSystem per tab over one storage, with just the fields the real Home handlers use.
function tabs(sheet: 'profile' | 'sync', control = '') {
  const data = new Map<string, string>();
  const store = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
  const other = new SaveSystem(new EventBus(), store);
  other.load().playerProfile.displayName = 'Original';
  other.save();
  const bus = new EventBus();
  const current = new SaveSystem(bus, store);
  current.load();
  const node = (value = '') => Object.assign(new EventTarget(), {
    value, isConnected: true, style: {}, dataset: {} as Record<string,string>, textContent: '', select: vi.fn(), focus: vi.fn(),
  });
  const out = node(current.exportSyncCode());
  const paste = node();
  const copy = node();
  const apply = node();
  const read = node();
  const status = Object.assign(node(), { scrollIntoView: vi.fn() });
  const file = Object.assign(node(), { files: [] as { size: number; text(): Promise<string> }[] });
  const name = Object.assign(new EventTarget(), { value: 'Original', defaultValue: 'Original' });
  const button = Object.assign(node(), { setAttribute: vi.fn(), classList: { toggle: vi.fn() } });
  button.dataset.textSize = 'large';
  const fields: Record<string, unknown> = sheet === 'profile'
    ? { '#inp-host-name': name, [control]: button }
    : { '#txt-sync-export': out, '#btn-copy-sync': copy, '#txt-sync-import': paste,
      '#btn-apply-sync': apply, '#btn-paste-sync': read,
      '#sync-import-status': status, '#file-open-backup': file };
  const container = {
    querySelector: (s: string) => fields[s] ?? null, querySelectorAll: (s: string) => s === control ? [button] : [],
    addEventListener: vi.fn(), remove: vi.fn(),
  };
  vi.stubGlobal('navigator', { platform: 'Win32' });
  vi.stubGlobal('window', { localStorage: store, setInterval: () => 1, clearInterval: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('document', { createElement: () => container, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  const changed = vi.fn();
  const actions = {
    onTabChanged: vi.fn(), onPlayUiTap: vi.fn(), isMuted: () => false, onToggleMute: changed,
    setLanguage: changed, setMusicVolume: changed, setSfxVolume: changed, setTextSize: changed,
    onToggleVibration: changed, onToggleReducedMotion: changed, onToggleLeftHanded: changed,
    onToggleScrubWhileMoving: changed, onSetScrubWithLeftShift: changed,
  };
  const view = new CompanionHubOverlay(bus, current, actions as unknown as ConstructorParameters<typeof CompanionHubOverlay>[2]);
  const hub = view as unknown as {
    activeModal: string;
    statusBanner: string;
    eraseSteps: EraseSaveSteps;
    render(): void;
    bindEvents(): void;
    openModal(name: string, opener: string): void;
    closeActiveModal(): void;
  };
  hub.render = () => undefined;
  view.mount({ appendChild: vi.fn() } as unknown as HTMLElement);
  hub.openModal(sheet, '#opener');
  hub.bindEvents();
  const stored = () => new SaveSystem(new EventBus(), store).load();
  return { hub, current, other, stored, button, changed, bus, name, out, paste, copy, status, file, apply, read, view };
}

describe('Profile and Sync across tabs', () => {
  it('dismisses a stale Profile, including its armed Erase button, when a new identity arrives', () => {
    const { hub, name, other, current, stored, view } = tabs('profile');
    hub.eraseSteps.tap();
    vi.mocked(askGrownUp).mock.calls[0][0]();
    expect(hub.eraseSteps.isArmed()).toBe(true);
    name.value = 'My pending edit';
    other.eraseSaveAndKeptCopies();
    current.refreshFromStorage();
    expect(hub.activeModal).toBe('none');
    expect(hub.eraseSteps.isArmed()).toBe(false);
    name.dispatchEvent(new Event('change'));
    expect(stored().playerProfile.displayName).toBe('Explorer');
    view.dispose();
  });

  it('protects the new profile even if the erase was absorbed before its storage notification', () => {
    const { hub, name, other, current, stored, view } = tabs('profile');
    name.value = 'Pending';
    other.eraseSaveAndKeptCopies();
    current.currentEraseId();
    name.dispatchEvent(new Event('change'));
    hub.closeActiveModal();
    expect(stored().playerProfile.displayName).toBe('Explorer');
    view.dispose();
  });

  it.each([true, false])('respects a real edit, ignoring an untouched name (edited=%s)', edited => {
    const { hub, name, other, current, stored, view } = tabs('profile');
    if (edited) name.value = 'Local';
    other.getSave().playerProfile.displayName = 'Remote';
    other.save();
    current.refreshFromStorage();
    expect(hub.activeModal).toBe('profile');
    hub.closeActiveModal();
    expect(stored().playerProfile.displayName).toBe(edited ? 'Local' : 'Remote');
    view.dispose();
  });

  it.each([
    ['#btn-toggle-rinse'], ['#btn-toggle-vibration'], ['#btn-toggle-reduce-motion'], ['#btn-toggle-reminders'],
    ['#btn-toggle-left-handed'], ['#btn-toggle-auto-scrub'], ['#btn-toggle-left-shift'], ['button[data-text-size]'],
    ['#btn-settings-shift-confirm'], ['#btn-modal-mute'], ['#inp-reminder-morning', 'change', '09:21'],
    ['#inp-reminder-evening', 'change', '21:10'], ['#sel-app-language', 'change', 'de'],
    ['#rng-music', 'input', '84'], ['#rng-sfx', 'input', '58'],
  ])('discards %s while the erase notification is queued', (selector, event = 'click', value = '') => {
    const { other, hub, changed, button, view } = tabs('profile', selector);
    other.eraseSaveAndKeptCopies();
    button.value = value;
    button.dispatchEvent(new Event(event));
    expect(changed).not.toHaveBeenCalled();
    expect(askGrownUp).not.toHaveBeenCalled();
    expect(readReminders()).toEqual(DEFAULT_REMINDERS);
    expect(readIncludeRinse()).toBe(true);
    expect(hub.activeModal).toBe('none');
    view.dispose();
  });

  it('drops a pending reminder approval after erase', () => {
    const { other, button, hub, view } = tabs('profile', '#btn-toggle-reminders');
    button.dispatchEvent(new Event('click'));
    const approve = vi.mocked(askGrownUp).mock.calls[0][0];
    other.eraseSaveAndKeptCopies();
    approve();
    expect(readReminders()).toEqual(DEFAULT_REMINDERS);
    expect(hub.activeModal).toBe('none');
    view.dispose();
  });

  it('publishes a pending same-player change before accepting a setting', () => {
    const { other, bus, changed, button, hub, view } = tabs('profile', '#btn-toggle-vibration');
    const updated = vi.fn();
    bus.on('save:updated', updated);
    other.getSave().playerProfile.displayName = 'New name';
    other.save();
    button.dispatchEvent(new Event('click'));
    expect(updated).toHaveBeenCalledOnce();
    expect(changed).toHaveBeenCalledOnce();
    expect(hub.activeModal).toBe('profile');
    view.dispose();
  });

  it.each([12, 262145])('reveals a rejected backup (%i bytes) without losing progress or a draft', async size => {
    const { file, status, paste, stored, hub, apply, view } = tabs('sync');
    paste.value = 'unfinished code';
    file.files.push({ size, text: async () => '{"truncated"' });
    file.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(status.textContent).not.toBe(''));
    expect(status.style).toMatchObject({ order: '-1' });
    expect(status.scrollIntoView).toHaveBeenCalledWith({ block: 'end' });
    expect(hub.activeModal).toBe('sync');
    expect(paste.value).toBe('unfinished code');
    apply.dispatchEvent(new Event('click'));
    expect(status.style).toMatchObject({ order: '' });
    expect(stored().playerProfile.displayName).toBe('Original');
    view.dispose();
  });

  it('keeps the input while renewing an export, then refuses a file read started before erase', async () => {
    const { hub, file, other, current, stored, out, paste, view } = tabs('sync');
    paste.value = 'draft';
    other.getSave().totalBrushStamps = 18;
    other.save();
    current.refreshFromStorage();
    expect(out.value).toBe(current.exportSyncCode());
    expect(paste.value).toBe('draft');
    const old = out.value;
    file.files.push({ size: old.length, text: async () => old });
    file.dispatchEvent(new Event('change'));
    other.eraseSaveAndKeptCopies();
    await Promise.resolve();
    expect(stored().totalBrushStamps).toBe(0);
    expect(hub.activeModal).toBe('none');
    view.dispose();
  });

  it('leaves a corrected code alone when an earlier Apply is waiting for storage', () => {
    const { paste, apply, status, hub, view } = tabs('sync');
    paste.value = 'bad';
    apply.dispatchEvent(new Event('click'));
    expect(status.textContent).not.toBe('');
    let release!: () => void;
    Object.assign(window, { navigator: { locks: { request: (_key: string, _opts: unknown, run: (lock: object) => void) => {
      release = () => run({});
      return Promise.resolve();
    } } } });
    apply.dispatchEvent(new Event('click'));
    paste.value = 'new draft';
    paste.dispatchEvent(new Event('input'));
    release();
    expect(status.textContent).toBe('');
    expect(hub.activeModal).toBe('sync');
    view.dispose();
  });

  it('ignores a delayed file after a later edit even if the draft ends up identical', async () => {
    const { paste, file, current, hub, view } = tabs('sync');
    file.files.push({ size: 100, text: async () => current.exportSyncCode() });
    file.dispatchEvent(new Event('change'));
    paste.dispatchEvent(new Event('input'));
    await Promise.resolve();
    expect(hub.activeModal).toBe('sync');
    view.dispose();
  });

  it('checks storage at Apply even when a cross-tab notification is queued', () => {
    const { hub, paste, current, other, stored, apply, view } = tabs('sync');
    current.getSave().totalBrushStamps = 6;
    current.save();
    paste.value = current.exportSyncCode();
    other.eraseSaveAndKeptCopies();
    apply.dispatchEvent(new Event('click'));
    expect(stored().totalBrushStamps).toBe(0);
    expect(hub.activeModal).toBe('none');
    view.dispose();
  });

  it('ignores late clipboard results after an erase, including a resolved write', async () => {
    const { hub, current, other, copy, read, paste, status, view } = tabs('sync');
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText, readText: async () => 'secret' } });
    copy.dispatchEvent(new Event('click'));
    read.dispatchEvent(new Event('click'));
    expect(writeText).toHaveBeenCalledWith(current.exportSyncCode());
    other.eraseSaveAndKeptCopies();
    current.refreshFromStorage();
    await Promise.resolve();
    expect(hub.statusBanner).toBe('');
    expect(status.textContent).toBe('');
    expect(paste.value).toBe('');
    view.dispose();
  });

  it('does not replace typed text while waiting for a clipboard read', async () => {
    const { read, paste, view } = tabs('sync');
    vi.stubGlobal('navigator', { clipboard: { readText: async () => 'previous' } });
    read.dispatchEvent(new Event('click'));
    paste.value = 'newer';
    await Promise.resolve();
    expect(paste.value).toBe('newer');
    view.dispose();
  });

  it.each([true, false])('keeps a newer import error and focus when Copy settles late (allowed=%s)', async allowed => {
    const { hub, copy, out, paste, apply, status, view } = tabs('sync');
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => {
      if (!allowed) throw new Error('denied');
    } } });
    copy.dispatchEvent(new Event('click'));
    paste.value = 'bad code';
    paste.dispatchEvent(new Event('input'));
    apply.dispatchEvent(new Event('click'));
    const error = status.textContent;
    expect(error).toContain('Your current progress was not changed.');
    await Promise.resolve();
    expect(status.textContent).toBe(error);
    expect(out.focus).not.toHaveBeenCalled();
    expect(out.select).not.toHaveBeenCalled();
    expect(hub.statusBanner).toBe('');
    view.dispose();
  });

  it('confirms a resolved clipboard write without trying the fallback', async () => {
    const { copy, out, status, view } = tabs('sync');
    vi.stubGlobal('navigator', { clipboard: { writeText: async () => undefined } });
    copy.dispatchEvent(new Event('click'));
    expect(status.textContent).toBe('');
    await Promise.resolve();
    expect(status.textContent).toContain('Copied ML2');
    expect(out.select).not.toHaveBeenCalled();
    view.dispose();
  });

  it.each([true, false])('checks the selected-text fallback result (copied=%s)', async copied => {
    const { hub, copy, out, status, view } = tabs('sync');
    vi.stubGlobal('navigator', { platform: 'Win32', clipboard: { writeText: async () => { throw new Error('denied'); } } });
    document.execCommand = vi.fn(() => copied);
    copy.dispatchEvent(new Event('click'));
    expect(status.textContent).not.toMatch(/copied/i);
    await Promise.resolve();
    await Promise.resolve();
    expect(out.select).toHaveBeenCalled();
    expect(status.textContent).toContain(copied ? 'Copied ML2' : 'Copy failed');
    expect(hub.statusBanner.includes('Copied ML2')).toBe(copied);
    view.dispose();
  });
});
