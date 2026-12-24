// Home borrows the router's pooled rays for this frame only. Hover may come from either
// hand, but a trigger, pinch or controller confirmation belongs to exactly one ray.
import { buttonDown, XR_BUTTON } from '../input/QuestInput';
import type { RoutedInput, UiRay } from '../input/router';
import type { Vec3 } from '../rig';

type HomeRay = Pick<UiRay, 'origin' | 'direction'>;

export interface HomeStepContext {
  readonly dt: number;
  readonly presenting: boolean;
  readonly viewer: (Readonly<Vec3> & { readonly yaw: number }) | null;
  readonly rays: readonly HomeRay[];
  /** Physical levels only guard held input on entry and after a menu closes. */
  readonly selectPressed: boolean;
  readonly confirmPressed: boolean;
  /** Null for a held trigger, a missing pose, or a frame with no action. */
  readonly actionRay: HomeRay | null;
  readonly handTips: readonly Vec3[];
  readonly stickX: number;
}

export class HomeInput {
  private readonly tips: Vec3[] = [];
  private readonly frame: { -readonly [K in keyof HomeStepContext]: HomeStepContext[K] } = {
    dt: 0, presenting: false, viewer: null, rays: [], selectPressed: false, confirmPressed: false,
    actionRay: null, handTips: this.tips, stickX: 0,
  };

  sample(
    routed: RoutedInput, dt: number, presenting: boolean, viewer: HomeStepContext['viewer'],
    leftTip: Vec3 | null, rightTip: Vec3 | null,
  ): HomeStepContext {
    this.tips.length = 0;
    if (leftTip) this.tips.push(leftTip);
    if (rightTip) this.tips.push(rightTip);
    const f = this.frame;
    f.dt = dt;
    f.presenting = presenting;
    f.viewer = viewer;
    f.rays = routed.rays;
    const driveX = routed.drive?.axes[2] ?? 0;
    const toolX = routed.tool?.axes[2] ?? 0;
    f.stickX = Math.abs(driveX) >= Math.abs(toolX) ? driveX : toolX;
    f.selectPressed = buttonDown(routed.tool, XR_BUTTON.trigger) ||
      buttonDown(routed.drive, XR_BUTTON.trigger) || routed.handSelect;
    const confirm = routed.modality !== 'controllers' ? null :
      buttonDown(routed.tool, XR_BUTTON.primary) ? 'tool' :
      buttonDown(routed.drive, XR_BUTTON.primary) ? 'drive' : null;
    f.confirmPressed = confirm !== null;
    f.actionRay = null;
    for (let i = 0; i < routed.rays.length; i++) {
      const ray = routed.rays[i];
      if (ray.justSelected) {
        f.actionRay = ray;
        break;
      }
      if (!f.selectPressed && !routed.triggerEdgeMissingRay && confirm && ray.controller === confirm) f.actionRay = ray;
    }
    return f;
  }
}
