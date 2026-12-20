import type { PacerStage } from '../../config/brushCoach';
import type { DuoSplit } from '../../config/duoSplit';
import type { ClockController } from '../../engine/ClockController';
import type { FoldMonitor } from '../../engine/foldMonitor';
import type { InputManager } from '../../engine/InputManager';
import type { SceneManager } from '../../engine/render/SceneManager';
import type { WorldSession } from '../../engine/sim/WorldSession';
import type { AppMode } from '../../engine/types';
import { DuoBrushOverview } from './DuoBrushOverview';
import { DuoStagePanel } from './DuoStagePanel';

export interface DuoHostFrameContext {
  mode: AppMode;
  finaleActive: boolean;
  reducedMotion: boolean;
  session: WorldSession;
  clock: ClockController;
  awaitingBrushStage: PacerStage | null;
}

/**
 * Coordinates the foldable two-page presentation (`#duo-panel-root` + root CSS custom properties)
 * without ever moving or rebuilding `#mouthlife-canvas`.
 */
export class DuoScreenHost {
  private readonly panelRoot: HTMLElement;
  private readonly brushOverview = new DuoBrushOverview();
  private readonly stagePanel: DuoStagePanel;
  private mountedKind: 'none' | 'brush' | 'stage' = 'none';
  private accumSec = 0;
  private currentMode: AppMode = 'HUB';
  private readonly unsubSplit: () => void;
  private readonly unsubHinge: () => void;

  constructor(
    appEl: HTMLElement,
    private readonly foldMonitor: FoldMonitor,
    private readonly sceneMgr: SceneManager,
    input: InputManager,
    private readonly onSplitRelease: () => void
  ) {
    this.stagePanel = new DuoStagePanel(input);
    this.panelRoot = document.createElement('div');
    this.panelRoot.id = 'duo-panel-root';
    this.panelRoot.hidden = true;
    appEl.appendChild(this.panelRoot);

    this.unsubSplit = this.foldMonitor.onSplitChanged((split) => {
      this.stagePanel.releaseHeldControls();
      this.applySplitLayout(split);
      this.onSplitRelease();
      this.sceneMgr.handleResize();
      this.accumSec = 1; // force immediate companion redraw
    });

    this.unsubHinge = this.foldMonitor.onHingeTargetChanged((pose) => {
      this.sceneMgr.setHingeMouthTarget(pose);
    });
  }

  syncContext(mode: AppMode, finaleActive: boolean, reducedMotion: boolean): void {
    const modeChanged = this.currentMode !== mode;
    this.currentMode = mode;
    this.foldMonitor.setContext(mode, finaleActive, reducedMotion);
    if (modeChanged) {
      this.applySplitLayout(this.foldMonitor.getSplit());
      this.sceneMgr.handleResize();
      this.accumSec = 1;
    }
  }

  step(dt: number, ctx: DuoHostFrameContext): void {
    this.syncContext(ctx.mode, ctx.finaleActive, ctx.reducedMotion);
    const split = this.foldMonitor.getSplit();
    if (!split) return;

    this.accumSec += dt;
    if (this.accumSec < 0.066) return; // ~15 Hz companion redraw
    this.accumSec = 0;

    if (ctx.mode === 'BRUSH_ALONG') {
      this.mountKind('brush');
      this.brushOverview.update({
        elapsedSec: ctx.clock.getPacerElapsedSec(),
        stage: ctx.clock.getPacerStage(),
        awaitingStage: ctx.awaitingBrushStage,
        mouthwashDurationSec: ctx.clock.getPacerMouthwashDurationSec(),
        paused: ctx.clock.isPacerPaused(),
        reducedMotion: ctx.reducedMotion,
      });
    } else if (ctx.mode === 'ARCADE' || ctx.mode === 'PULP_RESCUE') {
      this.mountKind('stage');
      this.stagePanel.update(ctx.session, ctx.mode, split.axis, this.foldMonitor.isLeftHanded());
    } else {
      this.mountKind('none');
    }
  }

  dispose(): void {
    this.unsubSplit();
    this.unsubHinge();
    this.stagePanel.dispose();
    this.panelRoot.remove();
    this.clearRootAttributes();
  }

  private mountKind(kind: 'none' | 'brush' | 'stage'): void {
    if (this.mountedKind === kind) return;
    if (this.mountedKind === 'stage') this.stagePanel.releaseHeldControls();
    this.mountedKind = kind;
    this.panelRoot.innerHTML = '';
    if (kind === 'brush') {
      this.panelRoot.classList.add('is-touch-inert');
      this.panelRoot.appendChild(this.brushOverview.root);
    } else if (kind === 'stage') {
      this.panelRoot.classList.remove('is-touch-inert');
      this.panelRoot.appendChild(this.stagePanel.root);
    }
    this.panelRoot.hidden = kind === 'none';
  }

  private applySplitLayout(split: DuoSplit | null): void {
    const root = document.documentElement;
    if (!split) {
      this.mountKind('none');
      this.clearRootAttributes();
      return;
    }

    root.dataset.duoAxis = split.axis;
    root.dataset.duoScene = split.scenePage;
    root.dataset.duoMode = this.currentMode;
    root.dataset.duoLeftHanded = this.foldMonitor.isLeftHanded() ? '1' : '0';

    // 1. 3D Canvas full-bleed viewport insets
    root.style.setProperty('--duo-vp-top', `${Math.round(split.viewportTop)}px`);
    root.style.setProperty('--duo-vp-right', `${Math.round(split.viewportTrailing)}px`);
    root.style.setProperty('--duo-vp-bottom', `${Math.round(split.viewportBottom)}px`);
    root.style.setProperty('--duo-vp-left', `${Math.round(split.viewportLeading)}px`);

    // 2. Primary #ui-root rect: on Home it takes secondRect (deck page); on Brush & Stage it takes sceneRect
    const uiBox = this.currentMode === 'HUB' ? split.secondRect : split.sceneRect;
    root.style.setProperty('--duo-ui-left', `${Math.round(split.safeLeading + uiBox.x)}px`);
    root.style.setProperty('--duo-ui-top', `${Math.round(split.safeTop + uiBox.y)}px`);
    root.style.setProperty('--duo-ui-width', `${Math.round(uiBox.width)}px`);
    root.style.setProperty('--duo-ui-height', `${Math.round(uiBox.height)}px`);

    // 3. Companion #duo-panel-root rect: takes panelRect on Brush & Stage
    const pBox = split.panelRect;
    root.style.setProperty('--duo-panel-left', `${Math.round(split.safeLeading + pBox.x)}px`);
    root.style.setProperty('--duo-panel-top', `${Math.round(split.safeTop + pBox.y)}px`);
    root.style.setProperty('--duo-panel-width', `${Math.round(pBox.width)}px`);
    root.style.setProperty('--duo-panel-height', `${Math.round(pBox.height)}px`);
  }

  private clearRootAttributes(): void {
    const root = document.documentElement;
    delete root.dataset.duoAxis;
    delete root.dataset.duoScene;
    delete root.dataset.duoMode;
    delete root.dataset.duoLeftHanded;
    for (const prop of [
      '--duo-vp-top',
      '--duo-vp-right',
      '--duo-vp-bottom',
      '--duo-vp-left',
      '--duo-ui-left',
      '--duo-ui-top',
      '--duo-ui-width',
      '--duo-ui-height',
      '--duo-panel-left',
      '--duo-panel-top',
      '--duo-panel-width',
      '--duo-panel-height',
    ]) {
      root.style.removeProperty(prop);
    }
  }
}
