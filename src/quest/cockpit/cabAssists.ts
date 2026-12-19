// The cab's driving assists and the dash's gap prompt, one sim step at a time (pure: no DOM, no
// three.js, allocates nothing per step). They only shape the player's own move command; the sim makes
// every move, and a gap is crossed by the Floss Zip and nothing else.
// - Press A within the zip's range: hold still for that step, so it always starts from where the dash said.
// - Press A facing a gap 2.2 to 3.8 u away: glide to its mouth, then zip (zipApproach.ts).
// - Push diagonally past a narrow gap's mouth: slide by instead of wedging in it (unwedge.ts).

import type { SessionInputCommand, WorldSession } from '../../engine/sim/WorldSession';
import type { AABB2D, Vec2, WorldCartridge } from '../../engine/types';
import { CabUnwedgeAssist, zipGuidanceFor, type ZipGuidance } from './unwedge';
import { isAimingAtOtherFlossTarget, ZipApproachAssist } from './zipApproach';

/** What the assists read of the run. */
export type AssistSession = Pick<WorldSession, 'probePos' | 'probeZip' | 'flossCooldown' | 'sucroseCrystals' | 'bridges'>;

export interface AssistStep {
  session: AssistSession;
  headingRad: number;
  /** Where the right controller points on the street, shown or not, or null. */
  aim: Readonly<Vec2> | null;
  /** The command length that drives at the player's chosen speed, and how far up to it she is (0 to 1). */
  maxMove: number;
  rampLevel: number;
  /** A germ's knock-back is moving her: the sim refuses a zip until it ends. */
  knockedBack: boolean;
  dt: number;
}

export class CabAssists {
  /** The dash's prompt and reticle for the nearest gap (refreshGuidance), or null. */
  guidance: ZipGuidance | null = null;
  private cartridge: WorldCartridge | null = null;
  private walls: readonly AABB2D[] = [];
  private readonly unwedge = new CabUnwedgeAssist();
  private readonly glide = new ZipApproachAssist();
  private readonly zipAim: Vec2 = { x: 0, z: 0 };
  private readonly glideInput = { dt: 0, probePos: { x: 0, z: 0 } as Vec2, cabHeadingRad: 0, playerMoveX: 0, playerMoveZ: 0, maxMove: 0, flossCooldown: 0, zipping: false, knockedBack: false };
  private readonly out: SessionInputCommand = {
    moveX: 0,
    moveZ: 0,
    scrubHeld: false,
    aimWorldPos: null,
    fireFlossRequested: false,
    fireRinseRequested: false,
    fireDiscloseRequested: false,
    brushSpeed: 0,
  };

  /** A glide into a gap is driving her. */
  get gliding(): boolean {
    return this.glide.isActive;
  }

  /** A city mounts. `walls`: solidCabWalls(cartridge). */
  mount(cartridge: WorldCartridge, walls: readonly AABB2D[]): void {
    this.cartridge = cartridge;
    this.walls = walls;
    this.reset();
  }

  /** Nothing in flight: a new run, a placed HYDRA-1, another view, a pause. */
  reset(): void {
    this.guidance = null;
    this.unwedge.reset();
    this.glide.cancel();
  }

  /** Stops a glide and leaves her where she is. */
  cancelGlide(): void {
    this.glide.cancel();
  }

  /** Works the gap prompt out again (main.ts: 10 times a second). */
  refreshGuidance(s: AssistSession, headingRad: number, knockedBack: boolean, flossButton: 'A' | 'X' = 'A'): ZipGuidance | null {
    this.guidance = this.guidanceAt(s, headingRad, knockedBack, flossButton);
    return this.guidance;
  }

  /** One step's command after the assists: the player's own, or a reused one (do not keep it across steps). */
  shape(cmd: SessionInputCommand, step: AssistStep): SessionInputCommand {
    const s = step.session;
    const zipping = s.probeZip !== null;
    if (cmd.fireFlossRequested && !this.glide.isActive && !zipping && !step.knockedBack) {
      const g = this.guidanceAt(s, step.headingRad, step.knockedBack);
      // The sim moves her before it fires the floss, so a held stick could carry her out of the zip's range
      // on the very step of the press: that step holds still (flossStepCommand does the same for the ray).
      if (g?.kind === 'ready') return this.replace(cmd, 0, 0, cmd.aimWorldPos, true);
      if (g?.kind === 'glide' && !isAimingAtOtherFlossTarget(s.probePos, step.aim, s)) {
        this.glide.begin(g.mouth, cmd.moveX, cmd.moveZ, step.rampLevel);
      }
    }
    if (this.glide.isActive) {
      const i = this.glideInput;
      i.dt = step.dt;
      i.probePos = s.probePos;
      i.cabHeadingRad = step.headingRad;
      i.playerMoveX = cmd.moveX;
      i.playerMoveZ = cmd.moveZ;
      i.maxMove = step.maxMove;
      i.flossCooldown = s.flossCooldown;
      i.zipping = zipping;
      i.knockedBack = step.knockedBack;
      const glide = this.glide.step(i);
      if (glide.fireZip) {
        this.zipAim.x = glide.aimX;
        this.zipAim.z = glide.aimZ;
        return this.replace(cmd, 0, 0, this.zipAim, true);
      }
      if (glide.active) return this.replace(cmd, glide.moveX, glide.moveZ, cmd.aimWorldPos, false);
    }
    if (zipping) {
      this.unwedge.reset();
      return cmd;
    }
    const slid = this.unwedge.shapeCommand(s.probePos, cmd.moveX, cmd.moveZ, this.walls, this.guidance?.mouth ?? null);
    return slid.wedged ? this.replace(cmd, slid.moveX, slid.moveZ, cmd.aimWorldPos, cmd.fireFlossRequested) : cmd;
  }

  private guidanceAt(s: AssistSession, headingRad: number, knockedBack: boolean, flossButton: 'A' | 'X' = 'A'): ZipGuidance | null {
    if (!this.cartridge) return null;
    return zipGuidanceFor(s.probePos, headingRad, this.cartridge.interdentalAlleys, this.walls, s.flossCooldown, s.probeZip !== null, knockedBack, flossButton);
  }

  private replace(cmd: SessionInputCommand, moveX: number, moveZ: number, aim: Vec2 | null, floss: boolean): SessionInputCommand {
    const out = this.out;
    out.moveX = moveX;
    out.moveZ = moveZ;
    out.scrubHeld = cmd.scrubHeld;
    out.aimWorldPos = aim;
    out.fireFlossRequested = floss;
    out.fireRinseRequested = cmd.fireRinseRequested;
    out.fireDiscloseRequested = cmd.fireDiscloseRequested;
    out.brushSpeed = cmd.brushSpeed ?? 0;
    return out;
  }
}
