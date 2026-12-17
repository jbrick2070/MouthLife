import {
  DUO_FOLD_SEEN_KEY,
  DUO_LEFT_HANDED_KEY,
  duoSplitEquals,
  duoSplitForMode,
  foldRectInSafeArea,
  foldsFromViewportSegments,
  HINGE_MOUTH_AWAY,
  hingeMouthPose,
  hingeStatusFromAndroid,
  type DuoRect,
  type DuoSafeInsets,
  type DuoSplit,
  type HingeMouthPose,
} from '../config/duoSplit';
import { onNativeFoldLayoutChanged, type NativeFoldFeature } from './nativePlatform';
import type { AppMode } from './types';

interface ViewportWithSegments extends VisualViewport {
  segments?: DOMRect[];
}

export function readDuoLeftHanded(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(DUO_LEFT_HANDED_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeDuoLeftHanded(leftHanded: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(DUO_LEFT_HANDED_KEY, leftHanded ? '1' : '0');
    }
  } catch {
    // ignore storage failures
  }
}

export function readDuoFoldSeen(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(DUO_FOLD_SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function markDuoFoldSeen(): void {
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(DUO_FOLD_SEEN_KEY) !== '1') {
      localStorage.setItem(DUO_FOLD_SEEN_KEY, '1');
    }
  } catch {
    // ignore storage failures
  }
}

/**
 * Monitors foldable crease bounds and hinge posture across:
 * 1. Native Android Jetpack WindowManager (`FoldingFeature` + `TYPE_HINGE_ANGLE` via Capacitor)
 * 2. Browser Viewport Segments API (`visualViewport.segments` on foldable Android/Windows browsers)
 * 3. Dev / test query preview (`?duoTest=book` or `?duoTest=tabletop` in DEV or test builds only)
 *
 * Publishes active `DuoSplit | null` and `HingeMouthPose` changes without per-frame allocations.
 */
export class FoldMonitor {
  private nativeFolds: NativeFoldFeature[] = [];
  private nativeHingeAngle: number | null = null;
  private hasNativeReport = false;
  private mode: AppMode = 'HUB';
  private finaleActive = false;
  private reducedMotion = false;
  private leftHanded = readDuoLeftHanded();
  private currentSplit: DuoSplit | null = null;
  private currentHingeTarget: HingeMouthPose = HINGE_MOUTH_AWAY;
  private safeProbe: HTMLElement | null = null;
  private readonly splitListeners = new Set<(split: DuoSplit | null) => void>();
  private readonly hingeListeners = new Set<(pose: HingeMouthPose) => void>();
  private readonly disposers: Array<() => void> = [];

  constructor(private readonly win: Window = window) {
    this.disposers.push(
      onNativeFoldLayoutChanged((layout) => {
        this.hasNativeReport = true;
        this.nativeFolds = layout.folds;
        this.nativeHingeAngle = layout.hingeAngle;
        this.recompute();
      })
    );

    const onResize = () => this.recompute();
    this.win.addEventListener('resize', onResize);
    this.disposers.push(() => this.win.removeEventListener('resize', onResize));

    const vv = this.win.visualViewport;
    if (vv) {
      vv.addEventListener('resize', onResize);
      this.disposers.push(() => vv.removeEventListener('resize', onResize));
    }
  }

  getSplit(): DuoSplit | null {
    return this.currentSplit;
  }

  getHingeTarget(): HingeMouthPose {
    return this.currentHingeTarget;
  }

  isLeftHanded(): boolean {
    return this.leftHanded;
  }

  setLeftHanded(leftHanded: boolean): void {
    if (this.leftHanded === leftHanded) return;
    this.leftHanded = leftHanded;
    writeDuoLeftHanded(leftHanded);
    this.recompute();
  }

  setContext(mode: AppMode, finaleActive: boolean, reducedMotion: boolean): void {
    if (
      this.mode === mode &&
      this.finaleActive === finaleActive &&
      this.reducedMotion === reducedMotion
    ) {
      return;
    }
    this.mode = mode;
    this.finaleActive = finaleActive;
    this.reducedMotion = reducedMotion;
    this.recompute();
  }

  onSplitChanged(fn: (split: DuoSplit | null) => void): () => void {
    this.splitListeners.add(fn);
    return () => this.splitListeners.delete(fn);
  }

  onHingeTargetChanged(fn: (pose: HingeMouthPose) => void): () => void {
    this.hingeListeners.add(fn);
    return () => this.hingeListeners.delete(fn);
  }

  recompute(): void {
    const outerW = Math.max(0, this.win.innerWidth || 0);
    const outerH = Math.max(0, this.win.innerHeight || 0);
    const safe = this.readSafeInsets();
    const innerSize = {
      width: Math.max(0, outerW - (safe.left ?? 0) - (safe.right ?? 0)),
      height: Math.max(0, outerH - (safe.top ?? 0) - (safe.bottom ?? 0)),
    };

    const outerFolds = this.collectOuterFolds(outerW, outerH);
    const safeFolds = outerFolds.map((f) => foldRectInSafeArea(f, safe));
    const nextSplit = duoSplitForMode(
      safeFolds,
      innerSize,
      safe,
      this.mode,
      this.finaleActive,
      this.leftHanded
    );

    if (nextSplit) markDuoFoldSeen();

    if (!duoSplitEquals(this.currentSplit, nextSplit)) {
      this.currentSplit = nextSplit;
      for (const fn of this.splitListeners) fn(nextSplit);
    }

    const nextHinge = this.computeHingePose();
    if (
      Math.abs(nextHinge.open01 - this.currentHingeTarget.open01) > 1e-4 ||
      Math.abs(nextHinge.upperOpacity - this.currentHingeTarget.upperOpacity) > 1e-4
    ) {
      this.currentHingeTarget = nextHinge;
      for (const fn of this.hingeListeners) fn(nextHinge);
    }
  }

  dispose(): void {
    for (const d of this.disposers.splice(0)) d();
    this.splitListeners.clear();
    this.hingeListeners.clear();
    this.safeProbe?.remove();
    this.safeProbe = null;
  }

  private collectOuterFolds(outerW: number, outerH: number): DuoRect[] {
    if (this.hasNativeReport && this.nativeFolds.length > 0) {
      return this.nativeFolds;
    }
    const vv = this.win.visualViewport as ViewportWithSegments | null;
    if (vv?.segments && vv.segments.length === 2) {
      return foldsFromViewportSegments(vv.segments);
    }
    // Dev / test-build preview query (?duoTest=book | ?duoTest=tabletop) — disabled in production.
    if (import.meta.env.DEV || import.meta.env.VITE_TEST_BUILD === '1') {
      try {
        const param = new URLSearchParams(this.win.location.search).get('duoTest');
        if (param === 'book' && outerW > 0 && outerH > 0) {
          return [{ x: Math.round(outerW / 2), y: 0, width: 0, height: outerH }];
        }
        if (param === 'tabletop' && outerW > 0 && outerH > 0) {
          return [{ x: 0, y: Math.round(outerH / 2), width: outerW, height: 0 }];
        }
      } catch {
        // ignore URL parsing errors
      }
    }
    return [];
  }

  private computeHingePose(): HingeMouthPose {
    if (this.mode !== 'HUB' || this.finaleActive || this.reducedMotion) {
      return HINGE_MOUTH_AWAY;
    }
    const primaryFold = this.nativeFolds[0] ?? null;
    const foldState = primaryFold?.state ?? null;
    const status = hingeStatusFromAndroid(foldState, this.nativeHingeAngle);
    const angle =
      this.nativeHingeAngle ?? (foldState === 'HALF_OPENED' ? 110 : Number.NaN);
    return hingeMouthPose(status, angle, this.reducedMotion);
  }

  private readSafeInsets(): DuoSafeInsets {
    if (typeof document === 'undefined' || !document.body) return {};
    if (!this.safeProbe || !this.safeProbe.isConnected) {
      const el = document.createElement('div');
      el.setAttribute('aria-hidden', 'true');
      el.style.cssText =
        'position:fixed;pointer-events:none;visibility:hidden;width:0;height:0;' +
        'padding:var(--safe-top,0px) var(--safe-right,0px) var(--safe-bottom,0px) var(--safe-left,0px);';
      document.body.appendChild(el);
      this.safeProbe = el;
    }
    const cs = this.win.getComputedStyle(this.safeProbe);
    const px = (v: string) => {
      const n = Number.parseFloat(v);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    return {
      top: px(cs.paddingTop),
      right: px(cs.paddingRight),
      bottom: px(cs.paddingBottom),
      left: px(cs.paddingLeft),
    };
  }
}
