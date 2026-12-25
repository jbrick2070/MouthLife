// Test-build frame timer (Task A8, referenced only under TEST_HOOKS so shipping dist-quest/ drops it completely).
// Fixed Float64Array ring buffers per scene (zero per-frame heap allocations, memory only — never stored or sent).

import * as THREE from 'three';
import { DASH, GAUGES, placeFacingEye } from './panel/DashPanel';
import { PANEL_FONT, roundRect } from './panel/WorldPanel';

export const FRAME_TIMER_RING_CAPACITY = 4320; // 60 s at 72 Hz
const STRIP_UPDATE_INTERVAL_MS = 500; // twice a second
const MISSED_FRAME_FACTOR = 1.5; // > 1.5x frame budget counts as a missed VSync

export interface DistributionMs {
  readonly median: number;
  readonly p95: number;
  readonly p99: number;
  readonly longest: number;
}

export interface SceneTimingStats {
  readonly scene: string;
  readonly samples: number;
  readonly totalFrames: number;
  readonly targetHz: number;
  readonly mixedTargets: boolean;
  readonly elapsedMs: number;
  readonly expectedPeriods: number;
  readonly achievedHz: number;
  readonly lostSlots: number;
  /** Intervals longer than their own target period. */
  readonly overBudgetFrames: number;
  /** Intervals longer than 1.5 target periods, kept separately as a late-VSync estimate. */
  readonly missedFrames: number;
  /** Share of intervals at or below one target period across the entire run. */
  readonly onTimePct: number;
  readonly frameMs: DistributionMs;
  readonly jsMs: DistributionMs;
}

interface SceneRing {
  readonly scene: string;
  readonly frameBuf: Float64Array;
  readonly jsBuf: Float64Array;
  writeIdx: number;
  samples: number;
  totalFrames: number;
  missedFrames: number;
  overBudgetFrames: number;
  elapsedMs: number;
  expectedPeriods: number;
  targetHz: number;
  mixedTargets: boolean;
  longestFrameMs: number;
  longestJsMs: number;
}

function createSceneRing(scene: string, capacity: number, targetHz: number): SceneRing {
  return {
    scene,
    frameBuf: new Float64Array(capacity),
    jsBuf: new Float64Array(capacity),
    writeIdx: 0,
    samples: 0,
    totalFrames: 0,
    missedFrames: 0,
    overBudgetFrames: 0,
    elapsedMs: 0,
    expectedPeriods: 0,
    targetHz,
    mixedTargets: false,
    longestFrameMs: 0,
    longestJsMs: 0,
  };
}

function quantileSorted(sorted: Float64Array, n: number, q: number): number {
  if (n <= 0) return 0;
  if (n === 1) return sorted[0];
  const pos = Math.max(0, Math.min(n - 1, q * (n - 1)));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function computeDistribution(buf: Float64Array, n: number, scratch: Float64Array, allTimeLongest: number): DistributionMs {
  if (n <= 0) return { median: 0, p95: 0, p99: 0, longest: 0 };
  for (let i = 0; i < n; i++) scratch[i] = buf[i];
  const sub = scratch.subarray(0, n);
  sub.sort();
  return {
    median: quantileSorted(sub, n, 0.5),
    p95: quantileSorted(sub, n, 0.95),
    p99: quantileSorted(sub, n, 0.99),
    longest: Math.max(allTimeLongest, sub[n - 1]),
  };
}

export function isTimerQueryEnabled(search: string): boolean {
  if (!search) return false;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw = params.get('timer');
  return raw === '1' || raw === 'true';
}

export class FrameTimer {
  readonly capacity: number;
  private readonly scenes = new Map<string, SceneRing>();
  private readonly scratch: Float64Array;
  private allFrameScratch: Float64Array;
  private allJsScratch: Float64Array;
  private prevTimestampMs: number | null = null;
  private lastRunSnapshot: SceneTimingStats[] | null = null;
  private lastRunOverall: SceneTimingStats | null = null;
  private inXrSession = false;
  private lastScene = '';

  constructor(capacity = FRAME_TIMER_RING_CAPACITY) {
    this.capacity = Math.max(8, Math.floor(capacity));
    this.scratch = new Float64Array(this.capacity);
    this.allFrameScratch = new Float64Array(this.capacity * 8);
    this.allJsScratch = new Float64Array(this.capacity * 8);
  }

  /** Resets all live scene rings at the start of a new XR run so 2D preview frames never pollute headset stats. */
  beginXrRun(): void {
    this.scenes.clear();
    this.prevTimestampMs = null;
    this.inXrSession = true;
  }

  /** Freezes a snapshot of the just-ended XR run for the 2D outside-VR table. */
  endXrRun(): void {
    if (this.inXrSession && this.scenes.size > 0) {
      this.lastRunSnapshot = this.sceneStats();
      this.lastRunOverall = this.overallStats();
    }
    this.inXrSession = false;
    this.prevTimestampMs = null;
  }

  get isInXrRun(): boolean {
    return this.inXrSession;
  }

  /** Fast O(1) zero-allocation check: true once an XR run has finished and saved its snapshot. */
  get hasCompletedXrRun(): boolean {
    return this.lastRunSnapshot !== null && this.lastRunSnapshot.length > 0;
  }

  /** Fast O(1) zero-allocation check: true when any scene ring currently holds at least one sample. */
  get hasAnySamples(): boolean {
    for (const ring of this.scenes.values()) {
      if (ring.samples > 0) return true;
    }
    return false;
  }

  /** Clears the previous timestamp anchor across any pause/blur so pause duration never counts as a missed frame. */
  pause(): void {
    this.prevTimestampMs = null;
  }

  reset(): void {
    this.scenes.clear();
    this.prevTimestampMs = null;
    this.lastRunSnapshot = null;
    this.lastRunOverall = null;
    this.inXrSession = false;
  }

  /**
   * Records one completed frame at `timestampMs` with our own JS execution duration `jsMs`.
   * The first frame (and the first frame after a `pause()`) anchors `prevTimestampMs` without recording a bogus interval.
   */
  recordFrame(scene: string, timestampMs: number, jsMs: number, targetHz = 72, paused = false): void {
    if (paused) {
      this.prevTimestampMs = null;
      return;
    }
    if (!Number.isFinite(timestampMs)) return;
    if (this.prevTimestampMs === null) {
      this.prevTimestampMs = timestampMs;
      return;
    }
    const intervalMs = timestampMs - this.prevTimestampMs;
    this.prevTimestampMs = timestampMs;
    if (!(intervalMs > 0) || !Number.isFinite(intervalMs)) return;
    this.recordInterval(scene, intervalMs, Math.max(0, Number.isFinite(jsMs) ? jsMs : 0), targetHz);
  }

  /** Records a known frame interval (`frameMs`) and JS duration (`jsMs`) into `scene`'s fixed ring buffer. */
  recordInterval(scene: string, frameMs: number, jsMs: number, targetHz = 72): void {
    if (!(frameMs > 0) || !Number.isFinite(frameMs)) return;
    const hz = Number.isFinite(targetHz) && targetHz > 0 ? targetHz : 72;
    let ring = this.scenes.get(scene);
    if (!ring) {
      ring = createSceneRing(scene, this.capacity, hz);
      this.scenes.set(scene, ring);
    } else if (ring.targetHz !== hz) {
      ring.mixedTargets = true;
    }
    ring.targetHz = hz;
    const idx = ring.writeIdx;
    const clampedJs = Math.max(0, Number.isFinite(jsMs) ? jsMs : 0);
    ring.frameBuf[idx] = frameMs;
    ring.jsBuf[idx] = clampedJs;
    ring.writeIdx = (idx + 1) % this.capacity;
    if (ring.samples < this.capacity) ring.samples++;
    ring.totalFrames++;
    this.lastScene = scene;
    ring.elapsedMs += frameMs;
    ring.expectedPeriods += (frameMs * hz) / 1000;
    if (frameMs > ring.longestFrameMs) ring.longestFrameMs = frameMs;
    if (clampedJs > ring.longestJsMs) ring.longestJsMs = clampedJs;
    const budgetMs = 1000 / hz;
    if (frameMs > budgetMs) {
      ring.overBudgetFrames++;
    }
    if (frameMs > budgetMs * MISSED_FRAME_FACTOR) {
      ring.missedFrames++;
    }
  }

  statsForScene(scene: string): SceneTimingStats | null {
    const ring = this.scenes.get(scene);
    if (!ring || ring.samples === 0) return null;
    return this.buildStats(ring);
  }

  /** The scene timed last. Sorts that one ring only, so it is cheap enough to read while timing. */
  currentStats(): SceneTimingStats | null {
    return this.statsForScene(this.lastScene);
  }

  sceneStats(): SceneTimingStats[] {
    const out: SceneTimingStats[] = [];
    for (const ring of this.scenes.values()) {
      if (ring.samples > 0) out.push(this.buildStats(ring));
    }
    return out;
  }

  overallStats(): SceneTimingStats | null {
    let neededSamples = 0;
    for (const ring of this.scenes.values()) neededSamples += ring.samples;
    if (neededSamples === 0) return null;
    if (neededSamples > this.allFrameScratch.length) {
      this.allFrameScratch = new Float64Array(neededSamples);
      this.allJsScratch = new Float64Array(neededSamples);
    }
    let totalSamples = 0;
    let totalFrames = 0;
    let missedFrames = 0;
    let overBudgetFrames = 0;
    let elapsedMs = 0;
    let expectedPeriods = 0;
    let lostSlots = 0;
    let targetHz = 72;
    let hasFirstTarget = false;
    let mixedTargets = false;
    let longestFrame = 0;
    let longestJs = 0;
    for (const ring of this.scenes.values()) {
      if (ring.samples === 0) continue;
      if (!hasFirstTarget) {
        targetHz = ring.targetHz;
        hasFirstTarget = true;
      } else if (ring.targetHz !== targetHz) {
        mixedTargets = true;
      }
      if (ring.mixedTargets) mixedTargets = true;
      totalFrames += ring.totalFrames;
      missedFrames += ring.missedFrames;
      overBudgetFrames += ring.overBudgetFrames;
      elapsedMs += ring.elapsedMs;
      expectedPeriods += ring.expectedPeriods;
      lostSlots += Math.max(0, Math.round(ring.expectedPeriods) - ring.totalFrames);
      if (ring.longestFrameMs > longestFrame) longestFrame = ring.longestFrameMs;
      if (ring.longestJsMs > longestJs) longestJs = ring.longestJsMs;
      for (let i = 0; i < ring.samples; i++) {
        this.allFrameScratch[totalSamples + i] = ring.frameBuf[i];
        this.allJsScratch[totalSamples + i] = ring.jsBuf[i];
      }
      totalSamples += ring.samples;
    }
    if (totalSamples === 0) return null;
    const frameSub = this.allFrameScratch.subarray(0, totalSamples);
    frameSub.sort();
    const jsSub = this.allJsScratch.subarray(0, totalSamples);
    jsSub.sort();
    const achievedHz = elapsedMs > 0 ? (1000 * totalFrames) / elapsedMs : 0;
    return {
      scene: 'ALL',
      samples: totalSamples,
      totalFrames,
      targetHz,
      mixedTargets,
      elapsedMs,
      expectedPeriods,
      achievedHz,
      lostSlots,
      overBudgetFrames,
      missedFrames,
      onTimePct: ((totalFrames - overBudgetFrames) / totalFrames) * 100,
      frameMs: {
        median: quantileSorted(frameSub, totalSamples, 0.5),
        p95: quantileSorted(frameSub, totalSamples, 0.95),
        p99: quantileSorted(frameSub, totalSamples, 0.99),
        longest: Math.max(longestFrame, frameSub[totalSamples - 1]),
      },
      jsMs: {
        median: quantileSorted(jsSub, totalSamples, 0.5),
        p95: quantileSorted(jsSub, totalSamples, 0.95),
        p99: quantileSorted(jsSub, totalSamples, 0.99),
        longest: Math.max(longestJs, jsSub[totalSamples - 1]),
      },
    };
  }

  /** Returns the last completed XR run's rows if available, otherwise current in-memory rows. */
  tableRowsForPage(): { rows: SceneTimingStats[]; overall: SceneTimingStats | null; fromXrRun: boolean } {
    if (this.lastRunSnapshot && this.lastRunSnapshot.length > 0) {
      return { rows: this.lastRunSnapshot, overall: this.lastRunOverall, fromXrRun: true };
    }
    return { rows: this.sceneStats(), overall: this.overallStats(), fromXrRun: false };
  }

  formatScoreCardFooter(): string | null {
    const s = this.overallStats() ?? this.lastRunOverall;
    if (!s) return null;
    const tgt = s.mixedTargets ? 'mixed' : `${s.targetHz}`;
    return `${s.achievedHz.toFixed(1)} cb/s vs ${tgt} Hz • lost ${s.lostSlots} • over ${s.overBudgetFrames} (miss ${s.missedFrames}/${s.totalFrames}) • Frm(ret) ${s.frameMs.median.toFixed(1)}/${s.frameMs.p95.toFixed(1)}/${s.frameMs.p99.toFixed(1)}/max ${s.frameMs.longest.toFixed(1)} ms • JS(ret) ${s.jsMs.median.toFixed(1)}/${s.jsMs.p95.toFixed(1)}/${s.jsMs.p99.toFixed(1)}/max ${s.jsMs.longest.toFixed(1)} ms`;
  }

  formatCopyTsv(): string {
    const { rows, overall } = this.tableRowsForPage();
    const lines = [
      'scene\tsamples\ttotal_frames\ttarget_hz\tmixed_targets\tachieved_hz\telapsed_ms\texpected_periods\tlost_slots\tover_budget\tmissed\ton_time_pct\tpercentiles_scope\tframe_p50_ms\tframe_p95_ms\tframe_p99_ms\tframe_max_ms\tjs_p50_ms\tjs_p95_ms\tjs_p99_ms\tjs_max_ms',
    ];
    const list = overall ? [...rows, overall] : rows;
    for (const r of list) {
      lines.push(
        [
          r.scene,
          r.samples,
          r.totalFrames,
          r.mixedTargets ? 'mixed' : r.targetHz,
          r.mixedTargets ? '1' : '0',
          r.achievedHz.toFixed(2),
          r.elapsedMs.toFixed(2),
          r.expectedPeriods.toFixed(2),
          r.lostSlots,
          r.overBudgetFrames,
          r.missedFrames,
          r.onTimePct.toFixed(2),
          'retained',
          r.frameMs.median.toFixed(2),
          r.frameMs.p95.toFixed(2),
          r.frameMs.p99.toFixed(2),
          r.frameMs.longest.toFixed(2),
          r.jsMs.median.toFixed(2),
          r.jsMs.p95.toFixed(2),
          r.jsMs.p99.toFixed(2),
          r.jsMs.longest.toFixed(2),
        ].join('\t'),
      );
    }
    return lines.join('\n');
  }

  private buildStats(ring: SceneRing): SceneTimingStats {
    const achievedHz = ring.elapsedMs > 0 ? (1000 * ring.totalFrames) / ring.elapsedMs : 0;
    const lostSlots = Math.max(0, Math.round(ring.expectedPeriods) - ring.totalFrames);
    return {
      scene: ring.scene,
      samples: ring.samples,
      totalFrames: ring.totalFrames,
      targetHz: ring.targetHz,
      mixedTargets: ring.mixedTargets,
      elapsedMs: ring.elapsedMs,
      expectedPeriods: ring.expectedPeriods,
      achievedHz,
      lostSlots,
      overBudgetFrames: ring.overBudgetFrames,
      missedFrames: ring.missedFrames,
      onTimePct: ((ring.totalFrames - ring.overBudgetFrames) / ring.totalFrames) * 100,
      frameMs: computeDistribution(ring.frameBuf, ring.samples, this.scratch, ring.longestFrameMs),
      jsMs: computeDistribution(ring.jsBuf, ring.samples, this.scratch, ring.longestJsMs),
    };
  }
}

/** Small 3D strip placed to the left of the cockpit dash when `?timer=1`, updated twice a second. */
export class FrameTimerStrip {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private lastPaintMs = -Infinity;
  private lastDrawn = '';

  constructor(anisotropy = 8) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 448;
    this.canvas.height = 176;
    this.g = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.anisotropy = Math.min(8, Math.max(1, anisotropy));

    const mat = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      toneMapped: false,
      fog: false,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.2656, 0.104), mat);
    this.mesh.name = 'quest-timer-strip';
    this.mesh.renderOrder = 900;
    this.mesh.frustumCulled = false;
    // Across from the gauges, clear of the goal card's frame.
    placeFacingEye(this.mesh, DASH.distance, -GAUGES.azimuthDeg, GAUGES.belowDeg);
    this.paintLines('Timer ready', 'Frm -- / -- / -- ms', 'JS  -- / -- / -- ms');
  }

  get lastText(): string {
    return this.lastDrawn;
  }

  update(nowMs: number, timer: FrameTimer, sceneName: string, visible: boolean): void {
    this.mesh.visible = visible;
    if (!visible) return;
    if (nowMs - this.lastPaintMs < STRIP_UPDATE_INTERVAL_MS) return;
    const stats = timer.statsForScene(sceneName) ?? timer.overallStats();
    if (!stats) return;
    this.lastPaintMs = nowMs;
    const tgt = stats.mixedTargets ? 'mix' : `${stats.targetHz}`;
    const l1 = `${stats.scene} • ${stats.achievedHz.toFixed(1)}/${tgt} cb/s • lost ${stats.lostSlots} over ${stats.overBudgetFrames} miss ${stats.missedFrames}`;
    const l2 = `Frm(ret) ${stats.frameMs.median.toFixed(1)}/${stats.frameMs.p95.toFixed(1)}/${stats.frameMs.p99.toFixed(1)} max ${stats.frameMs.longest.toFixed(0)}`;
    const l3 = `JS(ret)  ${stats.jsMs.median.toFixed(1)}/${stats.jsMs.p95.toFixed(1)}/${stats.jsMs.p99.toFixed(1)} max ${stats.jsMs.longest.toFixed(1)}`;
    const key = `${l1}|${l2}|${l3}`;
    if (key === this.lastDrawn) return;
    this.lastDrawn = key;
    this.paintLines(l1, l2, l3);
  }

  private paintLines(l1: string, l2: string, l3: string): void {
    const g = this.g;
    const W = this.canvas.width;
    const H = this.canvas.height;
    g.clearRect(0, 0, W, H);
    roundRect(g, 4, 4, W - 8, H - 8, 20);
    g.fillStyle = 'rgba(6, 18, 36, 0.92)';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(103, 232, 249, 0.7)';
    g.stroke();

    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillStyle = '#67e8f9';
    g.font = `800 24px ${PANEL_FONT}`;
    g.fillText(l1, 20, 38, W - 40);

    g.fillStyle = '#f8fafc';
    g.font = `700 23px ${PANEL_FONT}`;
    g.fillText(l2, 20, 88, W - 40);

    g.fillStyle = '#cbd5e1';
    g.font = `700 23px ${PANEL_FONT}`;
    g.fillText(l3, 20, 136, W - 40);
    this.texture.needsUpdate = true;
  }
}

/** 2D outside-VR panel displaying the last run's per-scene timing table with a Copy button. */
export class FrameTimerPageView {
  readonly root: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly tbody: HTMLElement;
  private readonly copyBtn: HTMLButtonElement;
  private lastHtmlKey = '';
  private lastRefreshMs = -Infinity;
  private readonly timer: FrameTimer;

  constructor(timer: FrameTimer) {
    this.timer = timer;
    const root = document.createElement('section');
    root.id = 'quest-timer-table';
    root.setAttribute('aria-label', 'Frame timer results');
    root.hidden = true;
    root.style.cssText =
      'position:fixed;top:12px;right:12px;z-index:2;max-width:620px;max-height:48vh;overflow:auto;' +
      'padding:10px 12px;border:1px solid rgba(103,232,249,0.55);border-radius:12px;' +
      'background:rgba(5,14,28,0.92);color:#e8f0ff;font:12px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;' +
      'pointer-events:auto;';

    const header = document.createElement('div');
    header.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px;';
    this.titleEl = document.createElement('strong');
    this.titleEl.textContent = 'Frame Timer (ms)';
    this.copyBtn = document.createElement('button');
    this.copyBtn.id = 'quest-timer-copy';
    this.copyBtn.type = 'button';
    this.copyBtn.textContent = 'Copy';
    this.copyBtn.style.cssText =
      'padding:3px 10px;border:1px solid rgba(103,232,249,0.7);border-radius:999px;background:#0a1f3a;color:#e8f0ff;font:inherit;font-weight:700;cursor:pointer;';
    this.copyBtn.addEventListener('click', () => {
      const tsv = this.timer.formatCopyTsv();
      const markCopied = () => {
        this.copyBtn.textContent = 'Copied';
        setTimeout(() => {
          this.copyBtn.textContent = 'Copy';
        }, 1200);
      };
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(tsv).then(markCopied, () => this.fallbackCopy(tsv, markCopied));
      } else {
        this.fallbackCopy(tsv, markCopied);
      }
    });
    header.append(this.titleEl, this.copyBtn);

    const table = document.createElement('table');
    table.style.cssText = 'border-collapse:collapse;width:100%;text-align:right;';
    const thead = document.createElement('thead');
    thead.innerHTML =
      '<tr style="border-bottom:1px solid rgba(148,163,184,0.35);color:#67e8f9;">' +
      '<th style="text-align:left;padding:2px 6px 4px 0;">Scene</th>' +
      '<th style="padding:2px 4px;">N</th>' +
      '<th style="padding:2px 4px;">cb/s / tgt</th>' +
      '<th style="padding:2px 4px;">Lost/Over/Late</th>' +
      '<th style="padding:2px 4px;">Frm(ret) 50/95/99/max</th>' +
      '<th style="padding:2px 0 4px 4px;">JS(ret) 50/95/99/max</th>' +
      '</tr>';
    this.tbody = document.createElement('tbody');
    table.append(thead, this.tbody);
    root.append(header, table);
    document.body.appendChild(root);
    this.root = root;
  }

  private fallbackCopy(text: string, onDone: () => void): void {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      onDone();
    } catch {
      /* clipboard blocked */
    }
  }

  refresh(nowMs: number, presenting: boolean, queryTimerOn: boolean, force = false): void {
    if (presenting) {
      this.root.hidden = true;
      return;
    }
    const shouldShow = this.timer.hasCompletedXrRun || (queryTimerOn && this.timer.hasAnySamples);
    this.root.hidden = !shouldShow;
    if (!shouldShow) return;
    if (!force && nowMs - this.lastRefreshMs < STRIP_UPDATE_INTERVAL_MS) return;
    this.lastRefreshMs = nowMs;
    const { rows, overall, fromXrRun } = this.timer.tableRowsForPage();
    this.titleEl.textContent = fromXrRun
      ? 'Last VR Run Timing (ms; p50/95/99 retained)'
      : 'Live Preview Timing (ms; p50/95/99 retained)';
    const allRows = overall && rows.length > 1 ? [...rows, overall] : rows;
    const key = allRows
      .map((r) => `${r.scene}:${r.totalFrames}:${r.lostSlots}:${r.overBudgetFrames}:${r.missedFrames}:${r.achievedHz.toFixed(1)}:${r.frameMs.p99.toFixed(1)}:${r.jsMs.p99.toFixed(1)}`)
      .join('|');
    if (key === this.lastHtmlKey) return;
    this.lastHtmlKey = key;
    this.tbody.textContent = '';
    for (const r of allRows) {
      const tr = document.createElement('tr');
      if (r.scene === 'ALL') tr.style.borderTop = '1px solid rgba(148,163,184,0.35)';
      const tgt = r.mixedTargets ? 'mixed' : `${r.targetHz}`;
      const cells = [
        r.scene,
        String(r.totalFrames),
        `${r.achievedHz.toFixed(1)}/${tgt}`,
        `${r.lostSlots}/${r.overBudgetFrames}/${r.missedFrames}`,
        `${r.frameMs.median.toFixed(1)}/${r.frameMs.p95.toFixed(1)}/${r.frameMs.p99.toFixed(1)}/${r.frameMs.longest.toFixed(1)}`,
        `${r.jsMs.median.toFixed(1)}/${r.jsMs.p95.toFixed(1)}/${r.jsMs.p99.toFixed(1)}/${r.jsMs.longest.toFixed(1)}`,
      ];
      cells.forEach((txt, idx) => {
        const td = document.createElement('td');
        td.textContent = txt;
        td.style.padding = idx === 0 ? '2px 6px 2px 0' : '2px 4px';
        if (idx === 0) td.style.textAlign = 'left';
        tr.appendChild(td);
      });
      this.tbody.appendChild(tr);
    }
  }
}
