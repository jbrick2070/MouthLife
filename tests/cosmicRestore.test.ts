import { afterEach, expect, it, vi } from 'vitest';
import { CosmicIntroOverlay } from '../src/ui/CosmicIntroOverlay';

afterEach(() => vi.unstubAllGlobals());

function restoreCard() {
  const node = () => Object.assign(new EventTarget(), {
    value: '', focus: vi.fn(), replaceChildren: vi.fn(), scrollIntoView: vi.fn(),
  });
  const close = node(), code = node(), status = node(), paste = node(), apply = node();
  const fields = new Map([
    ['#btn-restore-close', close], ['#txt-restore-code', code], ['#restore-status', status],
    ['#btn-restore-paste', paste], ['#btn-restore-apply', apply],
  ]);
  const sheet = Object.assign(node(), {
    isConnected: true, querySelector: (selector: string) => fields.get(selector),
    contains: (child: unknown) => [...fields.values()].some(el => el === child),
  });
  const doc = { activeElement: code, createElement: (tag: string) => tag === 'div' ? sheet : node() };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('requestAnimationFrame', vi.fn());
  let resolvePaste!: (value: string) => void;
  vi.stubGlobal('navigator', { clipboard: { readText: () => new Promise<string>(resolve => { resolvePaste = resolve; }) } });
  const restoreSyncCode = vi.fn(() => 'Bad code');
  const intro = new CosmicIntroOverlay({
    onBeatChanged: vi.fn(), onFinishOrSkip: vi.fn(), onToggleMute: vi.fn(), isMuted: () => false, restoreSyncCode,
  });
  Object.assign(intro, { container: { appendChild: vi.fn() } });
  const view = intro as unknown as { openRestore(): void; keyHandler(e: Partial<KeyboardEvent>): void };
  view.openRestore();
  const edit = (value: string) => { code.value = value; code.dispatchEvent(new Event('input')); };
  return { close, code, status, apply, paste, edit, doc, view, restoreSyncCode, finishPaste: (v: string) => resolvePaste(v) };
}

it('wraps keyboard focus inside Restore, including repeated Tab', () => {
  const { close, apply, view, doc } = restoreCard();
  doc.activeElement = apply;
  view.keyHandler({ key: 'Tab', repeat: true, preventDefault: vi.fn() });
  expect(close.focus).toHaveBeenCalledOnce();
  doc.activeElement = close;
  view.keyHandler({ key: 'Tab', shiftKey: true, preventDefault: vi.fn() });
  expect(apply.focus).toHaveBeenCalledOnce();
});

it('clears the prior error on correction and ignores a late clipboard reply', async () => {
  const { edit, code, status, apply, paste, finishPaste } = restoreCard();
  edit('bad');
  apply.dispatchEvent(new Event('click'));
  expect(status.replaceChildren).toHaveBeenLastCalledWith(expect.anything(), ' ', expect.anything());
  paste.dispatchEvent(new Event('click'));
  edit('revised');
  finishPaste('old');
  await Promise.resolve();
  expect(code.value).toBe('revised');
  expect(status.replaceChildren).toHaveBeenLastCalledWith();
});

it('drops an obsolete restore when a save lock opens after an edit', () => {
  let release!: () => void;
  const locks = { request: (_key: string, _opts: unknown, run: (lock: object) => void) => {
    release = () => run({});
    return Promise.resolve();
  } };
  vi.stubGlobal('window', { navigator: { locks } });
  const { apply, edit, restoreSyncCode } = restoreCard();
  edit('first');
  apply.dispatchEvent(new Event('click'));
  edit('new draft');
  release();
  expect(restoreSyncCode).not.toHaveBeenCalled();
  apply.dispatchEvent(new Event('click'));
  release();
  expect(restoreSyncCode).toHaveBeenCalledWith('new draft');
});

it('reveals Apply after translation only if the editor fits too', () => {
  const { apply, code, edit } = restoreCard();
  let panelHeight = 230;
  Object.assign(code, { closest: () => ({ clientHeight: panelHeight }), getBoundingClientRect: () => ({ top: 120 }) });
  Object.assign(apply, { getBoundingClientRect: () => ({ bottom: 330 }) });
  edit('bad');
  apply.dispatchEvent(new Event('click'));
  vi.mocked(requestAnimationFrame).mock.calls[0][0](0);
  expect(apply.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' });
  panelHeight = 140;
  apply.dispatchEvent(new Event('click'));
  vi.mocked(requestAnimationFrame).mock.calls[1][0](0);
  expect(apply.scrollIntoView).toHaveBeenCalledOnce();
});
