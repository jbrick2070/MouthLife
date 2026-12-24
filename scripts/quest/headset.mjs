#!/usr/bin/env node
// Links a Quest headset to this Mac for a test: builds the test version, opens it on the headset,
// prints live frame times and changes settings while it is worn. Everything stays on this Mac.
//
//   node scripts/quest/headset.mjs start [--fake <DevTools port>]
//   node scripts/quest/headset.mjs tune <name> <value> | tune list [text]
//   node scripts/quest/headset.mjs note "<text>"
//   node scripts/quest/headset.mjs summary [file]

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildAction,
  chooseHeadset,
  devtoolsSockets,
  entryScript,
  formatLine,
  formatSummary,
  PAGE_BUILD,
  PAGE_SNAPSHOT,
  parseAdbDevices,
  parseLog,
  readLine,
  summarize,
  tuneHint,
} from './headsetLib.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const OUT = join(ROOT, 'reports/vr-headset');
const LINK = join(OUT, 'link.json');
const ADB = process.env.ADB || join(homedir(), 'Library/Android/sdk/platform-tools/adb');
const APP_PORT = 4173;
const PAGE_URL = `http://localhost:${APP_PORT}/?timer=1`;
const READ_EVERY_MS = 2000;
const CALL_TIMEOUT_MS = 5000;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 23);
};
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const adb = (...args) => execFileSync(ADB, args, { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'pipe'] });

function findHeadset() {
  if (!existsSync(ADB)) throw new Error(`adb not found at ${ADB}. Install Android platform-tools or set ADB.`);
  const devices = parseAdbDevices(adb('devices')).map((d) =>
    d.state === 'device' ? { ...d, manufacturer: adb('-s', d.serial, 'shell', 'getprop', 'ro.product.manufacturer') } : d,
  );
  const { serial, error } = chooseHeadset(devices);
  if (error) throw new Error(error);
  return serial;
}

/** A DevTools connection to one page. Every call gives up after a while: a sleeping headset just stops answering. */
async function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  const waiting = new Map();
  let nextId = 0;
  await new Promise((ok, no) => {
    const timer = setTimeout(() => {
      ws.close();
      no(new Error('The page did not answer.'));
    }, CALL_TIMEOUT_MS);
    ws.onopen = () => (clearTimeout(timer), ok());
    ws.onerror = () => (clearTimeout(timer), no(new Error('Could not connect to the page.')));
  });
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    waiting.get(msg.id)?.(msg);
  };
  const send = (method, params) =>
    new Promise((ok, no) => {
      if (ws.readyState !== WebSocket.OPEN) return no(new Error('The page connection closed.'));
      const id = ++nextId;
      const timer = setTimeout(() => (waiting.delete(id), no(new Error('The page did not answer.'))), CALL_TIMEOUT_MS);
      waiting.set(id, (msg) => {
        clearTimeout(timer);
        waiting.delete(id);
        if (msg.error) no(new Error(msg.error.message));
        else ok(msg.result);
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
  return {
    async evaluate(expression) {
      const out = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description ?? out.exceptionDetails.text);
      return out.result.value;
    },
    close: () => ws.close(),
  };
}

/** The game's page behind a DevTools port; with several tabs, the one that is showing. */
async function findPage(port) {
  const list = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(CALL_TIMEOUT_MS) })
    .then((r) => r.json())
    .catch(() => {
      throw new Error(`Waiting for the browser. Open ${PAGE_URL} in the headset's browser.`);
    });
  const ours = list.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl && /^http:\/\/(localhost|127\.0\.0\.1):4173\//.test(t.url));
  let found = null;
  for (const target of ours) {
    let page = null;
    try {
      page = await connect(target.webSocketDebuggerUrl);
      const at = await page.evaluate('({ hook: Boolean(window.__MOUTHLIFE_QUEST__), visible: document.visibilityState === "visible" })');
      if (at.hook && (at.visible || !found)) {
        found?.page.close();
        found = { page, visible: at.visible };
        if (at.visible) break;
        continue;
      }
    } catch {
      /* a tab that does not answer */
    }
    page?.close();
  }
  if (!found) throw new Error(`Waiting for the game. Open ${PAGE_URL} in the headset's browser.`);
  return found.page;
}

/**
 * The page keeps an offline copy of itself and would show the build before this one. Drops that copy
 * and loads again; saves stay. Not while the headset is in VR.
 */
async function loadNewBuild(page) {
  const reloading = await page.evaluate(`(async () => {
    if (window.__MOUTHLIFE_QUEST__.presenting) return false;
    for (const r of await navigator.serviceWorker?.getRegistrations() ?? []) await r.unregister();
    for (const key of await caches.keys()) if (key.startsWith('mouthlife-vr-')) await caches.delete(key);
    setTimeout(() => location.reload(), 50);
    return true;
  })()`);
  return reloading;
}

function readLink() {
  if (!existsSync(LINK)) return null;
  const link = JSON.parse(readFileSync(LINK, 'utf8'));
  try {
    process.kill(link.pid, 0);
  } catch {
    return null;
  }
  return link;
}

const append = (file, entry) => appendFileSync(file, `${JSON.stringify(entry)}\n`);

function newestLog() {
  const logs = existsSync(OUT) ? readdirSync(OUT).filter((f) => f.endsWith('.jsonl')).sort() : [];
  return logs.length ? join(OUT, logs[logs.length - 1]) : null;
}

const portIsFree = (port) =>
  new Promise((ok) => {
    const s = createServer();
    s.once('error', () => ok(false));
    s.listen(port, '127.0.0.1', () => s.close(() => ok(true)));
  });

async function start(args) {
  const fakeAt = args.indexOf('--fake');
  const fake = fakeAt >= 0 ? Number(args[fakeAt + 1]) : null;
  if (fakeAt >= 0 && !(fake > 0)) fail('--fake needs a DevTools port.');
  if (readLink()) fail('A link is already running. Stop it with Ctrl+C first.');
  // Before the build, so that a missing headset is said at once.
  if (fake === null) {
    try {
      findHeadset();
    } catch (e) {
      fail(e.message);
    }
  }
  if (!(await portIsFree(APP_PORT))) fail(`Port ${APP_PORT} is in use. Stop what is using it, then run this again.`);
  const build = spawnSync('npm', ['run', 'build:quest:test'], { cwd: ROOT, stdio: 'inherit' });
  if (build.status !== 0) fail('The test build failed.');

  mkdirSync(OUT, { recursive: true });
  // The log is of the owner's own test: it must never be committed.
  writeFileSync(join(OUT, '.gitignore'), '*\n');
  const log = join(OUT, `${stamp().slice(0, 19).replace(/:/g, '-')}.jsonl`);

  let server = null;
  let page = null;
  // What this run added to adb, so that only that is taken away.
  const made = { serial: null, reverse: false, forward: null };
  let stopped = false;
  const stop = (code = 0) => {
    if (stopped) return;
    stopped = true;
    page?.close();
    const undo = (...a) => {
      try {
        adb('-s', made.serial, ...a);
      } catch {
        /* unplugged: adb has already dropped it */
      }
    };
    if (made.forward) undo('forward', '--remove', `tcp:${made.forward}`);
    if (made.reverse) undo('reverse', '--remove', `tcp:${APP_PORT}`);
    server?.kill();
    rmSync(LINK, { force: true });
    if (existsSync(log)) console.log(`\nLog: ${log}`);
    process.exit(code);
  };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => stop());
  process.on('exit', () => server?.kill());

  server = spawn(
    join(ROOT, 'node_modules/.bin/vite'),
    ['preview', '--mode', 'quest-test', '--host', '127.0.0.1', '--port', String(APP_PORT), '--strictPort'],
    { cwd: ROOT, stdio: 'ignore' },
  );
  for (let i = 0; ; i++) {
    if (server.exitCode !== null || i > 100) {
      console.error('The preview server did not start.');
      stop(1);
    }
    try {
      if ((await fetch(`http://127.0.0.1:${APP_PORT}/`)).ok) break;
    } catch {
      /* not up yet */
    }
    await wait(100);
  }

  /** Cable links to the headset, made again after it was unplugged or slept; the DevTools port on this Mac. */
  async function link(open, onOpened) {
    const serial = findHeadset();
    if (made.serial !== serial) Object.assign(made, { serial, reverse: false, forward: null });
    if (!adb('-s', serial, 'reverse', '--list').includes(`tcp:${APP_PORT}`)) {
      adb('-s', serial, 'reverse', `tcp:${APP_PORT}`, `tcp:${APP_PORT}`);
      made.reverse = true;
    }
    if (open) {
      adb('-s', serial, 'shell', `am start -a android.intent.action.VIEW -d '${PAGE_URL}'`);
      onOpened();
    }
    if (made.forward) {
      try {
        adb('-s', serial, 'forward', '--remove', `tcp:${made.forward}`);
      } catch {
        /* already gone */
      }
      made.forward = null;
    }
    const sockets = devtoolsSockets(adb('-s', serial, 'shell', 'cat', '/proc/net/unix'));
    for (const socket of sockets) {
      const port = Number(adb('-s', serial, 'forward', 'tcp:0', `localabstract:${socket}`).trim());
      made.forward = port;
      try {
        (await findPage(port)).close();
        return port;
      } catch (e) {
        if (socket === sockets[sockets.length - 1]) throw e;
        adb('-s', serial, 'forward', '--remove', `tcp:${port}`);
        made.forward = null;
      }
    }
    throw new Error(`The headset's browser is not open yet. Put the headset on and open ${PAGE_URL}.`);
  }

  const writeLink = (port) => writeFileSync(LINK, JSON.stringify({ pid: process.pid, port, log }));
  let port = fake;
  writeLink(port);
  console.log(fake === null ? 'Opening the game on the headset…' : `Open http://127.0.0.1:${APP_PORT}/?timer=1 in the browser on port ${fake}.`);

  let state = null;
  let said = null;
  let lastError = null;
  let opened = false;
  const served = entryScript(await (await fetch(`http://127.0.0.1:${APP_PORT}/?timer=1`)).text());
  if (!served) console.log('Could not tell which build was made; reload the headset page yourself if it looks old.');
  // Whether the page is known to show this build; asked again whenever it is a page not yet seen.
  let fresh = !served;
  let toldOld = false;
  let reloads = 0;
  for (;;) {
    const began = Date.now();
    try {
      if (!page) {
        if (fake === null) {
          port = await link(!opened, () => (opened = true));
          writeLink(port);
        }
        page = await findPage(port);
        fresh = !served;
        console.log(`Linked. Readings go to ${log}. Ctrl+C stops.`);
      }
      if (!fresh) {
        const at = await page.evaluate(PAGE_BUILD);
        const action = buildAction(served, entryScript(at.script), at.presenting);
        if (action === 'same') {
          fresh = true;
          toldOld = false;
          reloads = 0;
        } else if (action === 'reload' && reloads < 2) {
          if (await loadNewBuild(page)) {
            console.log('The headset is showing an older build: loading the new one.');
            reloads++;
            page.close();
            page = null;
            await wait(READ_EVERY_MS);
            continue;
          }
        } else if (action === 'reload') {
          console.log('The headset still shows an older build. Reload the page in the headset yourself.');
          fresh = true;
        } else if (action === 'wait' && !toldOld) {
          console.log('The headset is showing an older build. Leave VR once and I will load the new one.');
          toldOld = true;
        }
      }
      const snap = await page.evaluate(PAGE_SNAPSHOT);
      if (!snap) throw new Error('Waiting for the game to load…');
      const read = readLine(snap, state, stamp());
      state = read.state;
      said = null;
      if (read.reloaded) {
        fresh = !served;
        append(log, { type: 'reload', t: read.reading.t });
        console.log('The page reloaded: settings are back to their defaults.');
      }
      append(log, read.reading);
      console.log(formatLine(read.reading));
      if (read.reading.lastError && read.reading.lastError !== lastError) console.log(`Game error: ${read.reading.lastError}`);
      lastError = read.reading.lastError;
    } catch (e) {
      page?.close();
      page = null;
      const message = String(e.stderr || e.message).trim();
      if (message !== said) console.log(message);
      said = message;
    }
    await wait(Math.max(0, READ_EVERY_MS - (Date.now() - began)));
  }
}

async function tune([name, value]) {
  if (!name || (name !== 'list' && value === undefined)) fail('Use: tune <name> <value>, or tune list [text]');
  if (name !== 'list' && (value.trim() === '' || !Number.isFinite(Number(value)))) fail(`Not a number: ${value}`);
  const link = readLink();
  if (!link) fail('Nothing is linked. Run: node scripts/quest/headset.mjs start');
  const page = await findPage(link.port).catch((e) => fail(e.message));
  const values = () => page.evaluate('window.__MOUTHLIFE_QUEST__.tuningState.values');
  if (name === 'list') {
    const wanted = (value ?? '').toLowerCase();
    for (const [n, v] of Object.entries(await values())) if (n.toLowerCase().includes(wanted)) console.log(`${n} ${v}`);
  } else {
    const before = (await values())[name];
    const error = await page.evaluate(`window.__MOUTHLIFE_QUEST__.setTuning(${JSON.stringify(name)}, ${Number(value)})`);
    if (error) {
      console.error(error);
      process.exitCode = 1;
    } else {
      const now = (await values())[name];
      append(link.log, { type: 'tune', t: stamp(), name, asked: Number(value), before, value: now });
      console.log(`${name}: ${before} -> ${now}${now === Number(value) ? '' : ` (asked for ${value}; held to what is allowed)`}`);
      const hint = tuneHint(name);
      if (hint) console.log(hint);
    }
  }
  page.close();
}

function note(words) {
  const text = words.join(' ').trim();
  if (!text) fail('Use: note "<text>"');
  const file = readLink()?.log ?? newestLog();
  if (!file) fail('There is no log yet. Run start first.');
  const readings = existsSync(file) ? parseLog(readFileSync(file, 'utf8')).filter((e) => e.type === 'reading') : [];
  const reading = readings[readings.length - 1] ?? null;
  append(file, { type: 'note', t: stamp(), text, place: reading?.place ?? null, reading });
  console.log(`Noted${reading ? ` at ${reading.place}` : ''}.`);
}

function summary([named]) {
  const file = named ? resolve(named) : newestLog();
  if (!file || !existsSync(file)) fail('No log to summarise.');
  console.log(`${file}\n`);
  console.log(formatSummary(summarize(parseLog(readFileSync(file, 'utf8')))));
}

const [command, ...args] = process.argv.slice(2);
const commands = { start, tune, note, summary };
if (!Object.hasOwn(commands, command ?? '')) fail('Use: headset.mjs start [--fake <port>] | tune <name> <value> | tune list [text] | note "<text>" | summary [file]');
await commands[command](args);
