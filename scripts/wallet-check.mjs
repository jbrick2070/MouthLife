// PLAYWRIGHT_DIR=/path/with/playwright node scripts/wallet-check.mjs [production-dist]
// Two real pages share one origin in a disposable Chromium context. The held lock makes
// both payment requests arrive before either tab can receive the other's storage event.
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadPlaywright, ROOT } from './ms-store/browser.mjs';
import assets from '../windows/assets.cjs';

const dist = realpathSync(resolve(ROOT, process.argv[2] ?? 'dist'));
const origin = 'https://wallet.invalid';
const wallet = 'mouthlife-save-write';
const key = 'mouthlife_save_v2';
const browser = await loadPlaywright().chromium.launch({ headless: true, args: [
  '--mute-audio', '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
] });

try {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 900, height: 600 } });
  // Check the rehydrated UI directly. Full load can wait on unrelated assets.
  const navigation = { waitUntil: 'domcontentloaded', timeout: 60000 };
  const errors = [];
  context.on('page', page => page.on('pageerror', error => errors.push(error.message)));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    const response = await assets.serveAsset(new Request('app://mouthlife' + url.pathname + url.search), dist);
    return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
  });
  const a = await context.newPage();
  const b = await context.newPage();
  await a.goto(origin + '/index.html', navigation);
  await a.waitForFunction(key => localStorage.getItem(key) !== null, key);
  await a.evaluate(key => {
    const s = JSON.parse(localStorage.getItem(key));
    s.hasSeenCosmicIntro = true;
    s.fluorideIons = 250;
    s.companion.unclaimedIdleIons = 13;
    s.companion.lastEvaluatedEpochMs = Date.now();
    localStorage.setItem(key, JSON.stringify(s));
  }, key);
  await Promise.all([a.reload(navigation), b.goto(origin + '/index.html', navigation)]);
  const read = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const click = (page, selector) => page.locator(selector).first().evaluate(el => {
    if (el.disabled) throw new Error('Unexpected disabled control');
    el.click();
  });
  const both = selector => Promise.all([click(a, selector), click(b, selector)]);
  const race = async selector => {
    await a.evaluate(name => new Promise(resolve => {
      void navigator.locks.request(name, () => new Promise(release => {
        window.releaseWallet = release;
        resolve();
      }));
    }), wallet);
    try {
      await both(selector);
      const count = await a.evaluate(async name =>
        (await navigator.locks.query()).pending.filter(lock => lock.name === name).length, wallet);
      assert.equal(count, 2, 'Both tabs must serialize their actions before changing the wallet');
    } finally {
      await a.evaluate(() => window.releaseWallet());
    }
    // Join the queue behind both writes.
    await a.evaluate(name => navigator.locks.request(name, () => {}), wallet);
  };

  await race('#btn-claim-reservoir');
  const claimed = await read(a);
  assert.equal(claimed.companion.unclaimedIdleIons, 0);
  assert.equal(claimed.fluorideIons, 263);
  await both('#btn-open-lab');
  await race('[data-buy-id="angled_bass_array"]');
  const bought = await read(b);
  assert.equal(bought.fluorideIons, 163);
  assert.deepEqual(bought.unlockedUpgrades, ['angled_bass_array']);
  await b.reload(navigation);
  await click(b, '#btn-open-lab');
  await b.locator('[data-equip-id="angled_bass_array"]').waitFor({ state: 'visible' });
  assert.deepEqual((await read(b)).unlockedUpgrades, ['angled_bass_array']);
  assert.equal((await read(b)).fluorideIons, 163);
  assert.deepEqual(errors, []);
  console.log('PASS Two-tab Chromium race and relaunch. One 13-ion claim and one 100-ion purchase. Final balance 163.');
} finally {
  await browser.close();
}
