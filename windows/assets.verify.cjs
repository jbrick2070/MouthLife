const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { localAddress, serveAsset, startURL } = require('./assets.cjs');

test('only local files are served and typical media requests support byte ranges', async (context) => {
  const fixture = await fs.mkdtemp(path.join(os.tmpdir(), 'mouthlife-assets-'));
  context.after(() => fs.rm(fixture, { recursive: true, force: true }));
  const root = path.join(fixture, 'dist');
  await fs.mkdir(path.join(root, 'music'), { recursive: true });
  const installed = await fs.realpath(root);
  await fs.writeFile(path.join(installed, 'index.html'), '<!doctype html>');
  await fs.writeFile(path.join(installed, 'music', 'toronto.m4a'), '0123456789');
  await fs.mkdir(path.join(root, 'assets'));
  await fs.writeFile(path.join(installed, 'assets', 'germ.webp'), 'RIFF');
  await fs.writeFile(path.join(fixture, 'outside.html'), 'outside');
  await fs.writeFile(path.join(installed, 'sw.js'), 'throw new Error();');
  await fs.symlink(fixture, path.join(installed, 'escape'), 'junction');

  const get = (url, options) => serveAsset(new Request(url, options), installed);
  const html = await get(startURL);
  assert.equal(html.headers.get('Content-Type'), 'text/html; charset=utf-8');
  assert.match(html.headers.get('Content-Security-Policy'), /script-src-attr 'unsafe-hashes' 'sha256-/);
  assert.equal(await html.text(), '<!doctype html>');
  const picture = await get('app://mouthlife/assets/germ.webp');
  assert.equal(picture.headers.get('Content-Type'), 'image/webp');
  assert.equal(await picture.text(), 'RIFF');

  assert.equal(localAddress('app://user@mouthlife/index.html'), null);

  const audio = 'app://mouthlife/music/toronto.m4a';
  const cases = [
    ['bytes=2-4', 206, '234', 'bytes 2-4/10'],
    ['bytes=7-', 206, '789', 'bytes 7-9/10'],
    ['bytes=-2', 206, '89', 'bytes 8-9/10'],
    ['bytes=8-99', 206, '89', 'bytes 8-9/10'],
    ['bytes=10-', 416, '', 'bytes */10'],
    ['bytes=-0', 416, '', 'bytes */10'],
    ['bytes=1-4,8-9', 416, '', 'bytes */10'],
  ];
  for (const [Range, status, body, contentRange] of cases) {
    const response = await get(audio, { headers: { Range } });
    assert.equal(response.status, status, Range);
    assert.equal(response.headers.get('Content-Type'), 'audio/mp4');
    assert.equal(response.headers.get('Content-Range'), contentRange);
    assert.equal(await response.text(), body);
  }

  const head = await get(audio, { method: 'HEAD', headers: { Range: 'bytes=0-3' } });
  assert.equal(head.status, 206);
  assert.equal(head.headers.get('Content-Length'), '4');
  assert.equal(await head.text(), '');
  const full = await get(audio);
  assert.equal(full.status, 200);
  assert.equal(await full.text(), '0123456789');
  assert.equal((await get(audio, { method: 'POST' })).status, 405);
  for (const url of [
    'https://mouthlife/index.html',
    'app://other/index.html',
    'app://mouthlife:80/index.html',
    'app://mouthlife/music%5c..%5coutside.html',
    'app://mouthlife/%2F..%2Foutside.html',
    'app://mouthlife/index.html%3Aoverlay',
    'app://mouthlife/%3Findex.html',
    'app://mouthlife/%00index.html',
    'app://mouthlife/escape/outside.html',
    'app://mouthlife/music%2ftoronto.m4a',
    'app://mouthlife/sw.js',
    'app://mouthlife/s%77.js',
  ]) {
    assert.equal((await get(url)).status, 404, url);
  }
});
