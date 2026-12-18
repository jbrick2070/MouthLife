import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  dismissStoreUpdate,
  findStoreUpdate,
  isNewerVersion,
  isWindowsAppPage,
  MICROSOFT_STORE_PAGE,
  resetStoreUpdateForTests,
  STORE_UPDATE_DISMISSED_KEY,
  STORE_UPDATE_HOST_URL,
  storeUpdateHtml,
  versionParts,
} from '../src/ui/storeUpdateNotice';

// The Windows Store app's note that a newer version is in the Microsoft Store. The host side (the
// daily website check, the app:// answer, the Store page on the outbound list) is tested in
// windows/main.verify.cjs; the Mac app's twin in StoreUpdateTests.swift.

const ROOT = join(__dirname, '..');
const windowsApp = { protocol: 'app:', host: 'mouthlife' };
const answer = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }));
const memory = (start: Record<string, string> = {}) => {
  const items = new Map(Object.entries(start));
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
};

describe('versions', () => {
  it('reads one to four numbers and compares them number by number', () => {
    expect(versionParts('1.0.5.0')).toEqual([1, 0, 5, 0]);
    expect(versionParts('2')).toEqual([2]);
    for (const bad of ['', '1.', '.1', '1..2', '1.2.3.4.5', 'v1.2', '1.2-beta', '123456', ' 1.2', 12, null]) {
      expect(versionParts(bad), String(bad)).toBeNull();
    }
    expect(isNewerVersion('1.0.6', '1.0.5')).toBe(true);
    expect(isNewerVersion('1.0.10', '1.0.9')).toBe(true);
    expect(isNewerVersion('1.1', '1.0.9.9')).toBe(true);
    expect(isNewerVersion('1.0.5.0', '1.0.5')).toBe(false);
    expect(isNewerVersion('1.0.5', '1.0.5.0')).toBe(false);
    expect(isNewerVersion('1.0.4', '1.0.5')).toBe(false);
    expect(isNewerVersion('1.0.6', 'junk')).toBe(false);
    expect(isNewerVersion('junk', '1.0.5')).toBe(false);
  });
});

describe('the Microsoft Store note on Home', () => {
  afterEach(() => resetStoreUpdateForTests());

  it('is asked for only in the Windows app, once a launch, at the host\'s own address', async () => {
    for (const where of [undefined, { protocol: 'https:', host: 'jbrick2070.github.io' },
      { protocol: 'capacitor:', host: 'localhost' }, { protocol: 'app:', host: 'other' }]) {
      const fetch = answer({ version: '1.0.6' });
      const found = vi.fn();
      await findStoreUpdate(found, { where, fetch, storage: memory() });
      expect(fetch, JSON.stringify(where)).not.toHaveBeenCalled();
      expect(found).not.toHaveBeenCalled();
    }
    expect(isWindowsAppPage(windowsApp)).toBe(true);
    const fetch = answer({ version: '1.0.6' });
    const found = vi.fn();
    await findStoreUpdate(found, { where: windowsApp, fetch, storage: memory() });
    await findStoreUpdate(found, { where: windowsApp, fetch, storage: memory() });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(STORE_UPDATE_HOST_URL, { cache: 'no-store' });
    expect(found).toHaveBeenCalledTimes(1);
    expect(storeUpdateHtml()).toContain('MouthLife 1.0.6 is in the Microsoft Store');
  });

  it('says nothing when the host has no newer version or any answer goes wrong', async () => {
    const replies = [
      answer({ version: null }),
      answer({}),
      answer(null),
      answer({ version: '<b>1</b>' }),
      answer({ version: 106 }),
      answer({ version: '1.0.6' }, false),
      vi.fn(async () => { throw new Error('offline'); }),
      vi.fn(async () => ({ ok: true, json: async () => { throw new SyntaxError('not json'); } })),
    ];
    for (const fetch of replies) {
      resetStoreUpdateForTests();
      const found = vi.fn();
      await findStoreUpdate(found, { where: windowsApp, fetch, storage: memory() });
      expect(found).not.toHaveBeenCalled();
      expect(storeUpdateHtml()).toBe('');
    }
  });

  it('never mentions a version again once it was waved away, and does mention a later one', async () => {
    const storage = memory();
    await findStoreUpdate(() => {}, { where: windowsApp, fetch: answer({ version: '1.0.6' }), storage });
    dismissStoreUpdate(storage);
    expect(storage.items.get(STORE_UPDATE_DISMISSED_KEY)).toBe('1.0.6');
    expect(storeUpdateHtml()).toBe('');

    for (const version of ['1.0.6', '1.0.5']) {
      resetStoreUpdateForTests();
      const found = vi.fn();
      await findStoreUpdate(found, { where: windowsApp, fetch: answer({ version }), storage });
      expect(found, version).not.toHaveBeenCalled();
    }
    resetStoreUpdateForTests();
    const found = vi.fn();
    await findStoreUpdate(found, { where: windowsApp, fetch: answer({ version: '1.0.7' }), storage });
    expect(found).toHaveBeenCalledTimes(1);

    // storage that cannot be read or written does not stop the note, nor its close button
    resetStoreUpdateForTests();
    const broken = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('denied'); },
    };
    await findStoreUpdate(found, { where: windowsApp, fetch: answer({ version: '1.0.8' }), storage: broken });
    expect(storeUpdateHtml()).toContain('1.0.8');
    dismissStoreUpdate(broken);
    expect(storeUpdateHtml()).toBe('');
  });

  it('is short and calm, with an Update button and a labelled close button', () => {
    expect(storeUpdateHtml(null)).toBe('');
    expect(storeUpdateHtml('1.0.6"><script>')).toBe('');
    const html = storeUpdateHtml('1.0.6');
    expect(html).toContain('>MouthLife 1.0.6 is in the Microsoft Store<');
    expect(html).toContain('id="btn-store-update"');
    expect(html).toContain('>Update<');
    expect(html).toContain('aria-label="Not Now"');
    expect(html).toContain('<span aria-hidden="true">×</span>');
    expect(html).not.toMatch(/aria-live|role="alert"|kid|child|parent/i);
  });

  it('opens the Store page that the Windows host allows, after the grown-up question', () => {
    expect(MICROSOFT_STORE_PAGE).toBe('ms-windows-store://pdp/?productid=9PJQC97W6XFQ');
    const outbound = JSON.parse(readFileSync(join(ROOT, 'windows/outbound.json'), 'utf8')) as string[];
    expect(outbound).toContain(MICROSOFT_STORE_PAGE);
    const identity = JSON.parse(readFileSync(join(ROOT, 'windows/msix/store-identity.json'), 'utf8'));
    expect(MICROSOFT_STORE_PAGE).toBe(`ms-windows-store://pdp/?productid=${identity.profiles.store.storeProductId}`);
    const source = readFileSync(join(ROOT, 'src/ui/storeUpdateNotice.ts'), 'utf8');
    expect(source).toContain("askGrownUp(() => void openExternalUrl(MICROSOFT_STORE_PAGE), 'Opens the Microsoft Store.')");
    expect(readFileSync(join(ROOT, 'windows/main.cjs'), 'utf8')).toContain(`'${STORE_UPDATE_HOST_URL}'`);
  });
});

describe('the website\'s list of store versions', () => {
  const versions = JSON.parse(readFileSync(join(ROOT, 'store/store-versions.json'), 'utf8'));
  const identity = JSON.parse(readFileSync(join(ROOT, 'windows/msix/store-identity.json'), 'utf8'));

  it('names the Windows version as a four-number Store package version', () => {
    expect(versions.windows).toMatch(/^\d{1,5}(?:\.\d{1,5}){3}$/);
  });

  it('is never ahead of the Store package this repository builds', () => {
    // The file follows the Store: it names a version only after that package is live there.
    const built = identity.profiles.store.version as string;
    expect(isNewerVersion(versions.windows, built)).toBe(false);
  });

  it('is published with the website only, never inside an app package', () => {
    const pages = readFileSync(join(ROOT, 'scripts/build-pages.mjs'), 'utf8');
    expect(pages).toContain("join(ROOT, 'store', 'store-versions.json')");
    expect(pages).toContain("join(ROOT, 'dist', 'store-versions.json')");
    expect(() => readFileSync(join(ROOT, 'public/store-versions.json'))).toThrow();
    expect(readFileSync(join(ROOT, 'windows/main.cjs'), 'utf8'))
      .toContain("'https://jbrick2070.github.io/MouthLife/store-versions.json'");
  });
});
