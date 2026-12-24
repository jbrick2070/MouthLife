// The parts of scripts/quest/headset.mjs that need no headset: choosing the device, reading what the
// page reports into a log line, and the summary table.

const HEADSET_MAKERS = ['oculus', 'meta'];

/** The serial and state of each line of `adb devices`. */
export function parseAdbDevices(text) {
  return text
    .split('\n')
    .map((line) => /^(\S+)\t(\S+)/.exec(line))
    .filter(Boolean)
    .map(([, serial, state]) => ({ serial, state }));
}

/** The headset among the plugged-in devices, told by its maker: a phone is never taken. */
export function chooseHeadset(devices) {
  const headset = devices.find((d) => d.state === 'device' && HEADSET_MAKERS.includes((d.manufacturer ?? '').trim().toLowerCase()));
  if (headset) return { serial: headset.serial, error: null };
  if (devices.some((d) => d.state === 'unauthorized')) {
    return {
      serial: null,
      error: 'A device has not allowed this Mac yet. Put the headset on, tick "Always allow from this computer" on the USB debugging prompt, press Allow, then run this again.',
    };
  }
  return {
    serial: null,
    error: 'No Quest headset found. Plug it in with a data cable, wake it, turn on developer mode (Meta Horizon phone app, headset settings) and run this again.',
  };
}

/** The DevTools sockets in `cat /proc/net/unix`, the browser's usual name first. */
export function devtoolsSockets(procNetUnix) {
  const names = [...new Set([...procNetUnix.matchAll(/@(\S*devtools_remote\S*)/g)].map((m) => m[1]))];
  const rank = (n) => (n === 'chrome_devtools_remote' ? 0 : n.startsWith('webview_') ? 2 : 1);
  return names.sort((a, b) => rank(a) - rank(b));
}

/** The file name of the module script a page loads; null if it names none. The build puts a hash in it. */
export function entryScript(html) {
  const tag = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]).find((t) => /\stype="module"/.test(t) && /\ssrc="/.test(t));
  const src = tag && /\ssrc="([^"]+)"/.exec(tag)[1];
  return src ? src.split(/[?#]/)[0].split('/').pop() || null : null;
}

/**
 * What to do about the build the headset's page shows: nothing ('same'), load the new one ('reload'),
 * or wait for VR to be left ('wait'). 'unknown' means a name could not be read: look again later.
 */
export function buildAction(served, shown, presenting) {
  if (!served || !shown) return 'unknown';
  if (served === shown) return 'same';
  return presenting ? 'wait' : 'reload';
}

/** Runs in the page: the module script it was built with, and whether it is in VR. */
export const PAGE_BUILD = `({
  script: document.querySelector('script[type="module"][src]')?.outerHTML ?? '',
  presenting: Boolean(window.__MOUTHLIFE_QUEST__?.presenting),
})`;

/** Runs in the page: only what a reading needs, so that reading costs the frames as little as it can. */
export const PAGE_SNAPSHOT = `(() => {
  const q = window.__MOUTHLIFE_QUEST__;
  if (!q) return null;
  const now = performance.now();
  const timer = q.frameTimerState;
  const snap = {
    now, loadedAt: performance.timeOrigin, presenting: q.presenting, frames: q.frames, xrFrames: q.xrFrames,
    cityId: q.cityId, home: q.homeState.active, prologue: q.prologueState.active, lastError: q.lastError,
    drawBudget: q.drawBudget, hands: q.handsState, timer: { enabled: timer.enabled, current: timer.current },
  };
  snap.readMs = performance.now() - now;
  return snap;
})()`;

const MAX_GAP_SEC = 5;
const round = (n, places = 1) => (Number.isFinite(n) ? Number(n.toFixed(places)) : null);

// Older logs have only the >1.5-period count. It cannot tell us how many intervals fit one period.
function inBudgetPct(frames, overBudget) {
  if (frames <= 0 || !Number.isFinite(overBudget) || overBudget < 0 || overBudget > frames) return null;
  return round(((frames - overBudget) / frames) * 100);
}

/**
 * One log line from a snapshot and the state left by the one before. The timer's counts run for the
 * whole VR run, so frames a second and the share on time are taken from the change between two reads.
 */
export function readLine(snap, before, time) {
  const reloaded = Boolean(before) && before.loadedAt !== snap.loadedAt;
  const prev = reloaded ? null : before;
  const stats = snap.timer.current;
  const last = stats && prev?.counts[stats.scene];
  // Entering VR clears the timer; so does a reload.
  const newRun = reloaded || (Boolean(prev) && ((snap.presenting && !prev.presenting) || (Boolean(last) && stats.totalFrames < last.frames)));
  const run = before ? before.run + (newRun ? 1 : 0) : 0;
  const counts = { ...(prev && !newRun ? prev.counts : {}) };

  const place = stats?.scene ?? prev?.place ?? (snap.prologue ? 'prologue' : snap.home ? 'home' : (snap.cityId ?? 'page'));
  const seen = counts[place];
  const added = stats && prev ? stats.totalFrames - (seen?.frames ?? 0) : 0;
  const held = added <= 0;
  const overBudgetFrames = stats?.overBudgetFrames ?? null;
  const addedOver = overBudgetFrames === null || seen?.overBudgetFrames === null ? null : overBudgetFrames - (seen?.overBudgetFrames ?? 0);
  if (stats) counts[place] = { frames: stats.totalFrames, overBudgetFrames };

  // Frames a second needs two reads of one steady stretch: not across entering or leaving VR, or a sleep.
  const seconds = prev && !newRun && prev.presenting === snap.presenting ? (snap.now - prev.now) / 1000 : 0;
  const drawn = seconds > 0 ? (snap.presenting ? snap.xrFrames - prev.xrFrames : snap.frames - prev.frames) : 0;

  const reading = {
    type: 'reading',
    t: time,
    run,
    place,
    presenting: snap.presenting,
    held,
    fps: seconds > 0 && seconds <= MAX_GAP_SEC ? round(drawn / seconds) : null,
    onTimePct: inBudgetPct(added, addedOver),
    targetHz: stats?.targetHz ?? null,
    totalFrames: stats?.totalFrames ?? 0,
    overBudgetFrames,
    missedFrames: stats?.missedFrames ?? 0,
    medianMs: round(stats?.frameMs.median),
    p95Ms: round(stats?.frameMs.p95),
    p99Ms: round(stats?.frameMs.p99),
    longestMs: round(stats?.frameMs.longest),
    jsMs: round(stats?.jsMs.median),
    jsP95Ms: round(stats?.jsMs.p95),
    calls: snap.drawBudget.calls,
    triangles: snap.drawBudget.triangles,
    programs: snap.drawBudget.programs,
    cityId: snap.cityId,
    home: snap.home,
    prologue: snap.prologue,
    hands: snap.hands,
    lastError: snap.lastError,
    timerOn: snap.timer.enabled,
    readMs: round(snap.readMs),
  };
  const state = { run, place, counts, now: snap.now, loadedAt: snap.loadedAt, presenting: snap.presenting, frames: snap.frames, xrFrames: snap.xrFrames };
  return { reading, state, reloaded };
}

const show = (n, unit = '') => (n === null || n === undefined ? '--' : `${n}${unit}`);

const SLOW_READ_MS = 2;

/** The short line printed for a reading. */
export function formatLine(r) {
  const head = `${r.t.slice(11, 19)} ${r.place.padEnd(16)}`;
  if (r.held) return `${head} ${r.presenting ? 'paused or in a menu' : 'not in VR'}, nothing timed`;
  return (
    `${head} ${r.presenting ? '' : '(flat page) '}${show(r.fps, ' fps')}  in budget ${show(r.onTimePct, '%')}  >1.5× total ${r.missedFrames}  ` +
    `p95 ${show(r.p95Ms)} p99 ${show(r.p99Ms)} ms  JS ${show(r.jsMs, ' ms')}  calls ${r.calls}  tris ${Math.round(r.triangles / 1000)}k` +
    (r.readMs > SLOW_READ_MS ? `  (this read took ${r.readMs} ms)` : '')
  );
}

/** The entries of a log, leaving out a line cut short. */
export function parseLog(text) {
  const entries = [];
  for (const line of text.split('\n')) {
    try {
      const entry = JSON.parse(line);
      if (entry && typeof entry.type === 'string') entries.push(entry);
    } catch {
      /* a half-written last line */
    }
  }
  return entries;
}

function middle(values) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const half = Math.floor(sorted.length / 2);
  return round(sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2);
}

/** One row per place, from the readings taken in VR while frames were being timed. */
export function summarize(entries) {
  const places = new Map();
  for (const r of entries) {
    if (r.type !== 'reading' || !r.presenting || r.held) continue;
    let p = places.get(r.place);
    if (!p) places.set(r.place, (p = { readings: [], runs: new Map() }));
    p.readings.push(r);
    // Counts are running totals, so the last reading of each run holds that run's figures.
    p.runs.set(r.run, r);
  }
  const rows = [...places].map(([place, { readings, runs }]) => {
    const last = [...runs.values()];
    const frames = last.reduce((sum, r) => sum + r.totalFrames, 0);
    const overBudget = last.reduce((sum, r) => sum + (r.overBudgetFrames ?? NaN), 0);
    const missedFrames = last.reduce((sum, r) => sum + r.missedFrames, 0);
    const worst = readings.reduce((a, b) => ((b.p99Ms ?? 0) > (a.p99Ms ?? 0) ? b : a));
    return {
      place,
      samples: readings.length,
      medianMs: middle(readings.map((r) => r.medianMs)),
      p95Ms: middle(readings.map((r) => r.p95Ms)),
      p99Ms: middle(readings.map((r) => r.p99Ms)),
      onTimePct: inBudgetPct(frames, overBudget),
      missedFrames,
      worst: { t: worst.t, p99Ms: worst.p99Ms, fps: worst.fps },
    };
  });
  return { rows, notes: entries.filter((e) => e.type === 'note') };
}

/** The table and the notes, as printed. */
export function formatSummary({ rows, notes }) {
  const table = [['place', 'samples', 'median ms', 'p95 ms', 'p99 ms', 'in budget', '>1.5× total', 'worst reading']];
  for (const r of rows) {
    table.push([
      r.place,
      String(r.samples),
      show(r.medianMs),
      show(r.p95Ms),
      show(r.p99Ms),
      show(r.onTimePct, '%'),
      show(r.missedFrames),
      `p99 ${show(r.worst.p99Ms)} ms, ${show(r.worst.fps)} fps at ${r.worst.t.slice(11, 19)}`,
    ]);
  }
  const widths = table[0].map((_, i) => Math.max(...table.map((row) => row[i].length)));
  const lines = rows.length ? table.map((row) => row.map((c, i) => c.padEnd(widths[i])).join('  ').trimEnd()) : ['No readings taken in VR.'];
  if (notes.length) lines.push('', 'Notes:', ...notes.map((n) => `  ${n.t.slice(11, 19)} [${n.place ?? '--'}] ${n.text}`));
  return lines.join('\n');
}

/** What to say after a change that cannot be seen at once. */
export function tuneHint(name) {
  if (['standardScale', 'highScale', 'targetFrameRateHz'].includes(name)) {
    return 'Takes effect the next time you enter VR (leave VR and enter again; do not reload the page).';
  }
  if (['homeGlobeRadiusM', 'prologueCrystalRadiusM', 'prologueSampleSpanM'].includes(name)) {
    return 'Takes effect the next time Home or the intro opens.';
  }
  if (name.startsWith('dashButton')) return 'The dash is built once when the page loads, so this changes nothing until it is made the default.';
  return null;
}
