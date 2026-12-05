// The controls mailbox (DESIGN §2.6, F1; twin:
// native-apple/Sources/MouthLifeCore/Controls/ControlMailbox.swift), pinned by
// tests/fixtures/controlBindings.json, mailbox.
//
// Plain values only. The input side publishes into it after any change; the fixed step takes a
// copy once per step. Levels are overwritten by every publish; edges are OR-merged by publish and
// cleared only by take(), so two edges published between steps both fire.

export interface ControlMailboxState {
  // levels
  /** Digital move (keys and the D-pad). */
  moveX: number;
  moveZ: number;
  /** The analog move stick after its dead zone. */
  stickX: number;
  stickZ: number;
  /** Right-stick live aim, for the Floss-repeat re-aim. */
  aimX: number;
  aimZ: number;
  aimLive: boolean;
  scrubHeld: boolean;
  /**
   * "Scrub automatically while moving", as it applies to the move in use (DESIGN-212 §2.2a): each input
   * class has its own mode (keys and mouse buttons, or the controller), and with nothing else moving the
   * keyboard's mode drives the touch stick and pointer steering. The resolver writes it; clear() keeps it.
   */
  scrubWhileMoving: boolean;
  flossHeld: boolean;
  /** Surge "Fire when full": a setting, kept by clear(). */
  surgeAuto: boolean;
  // edges
  flossFire: boolean;
  flossAimSet: boolean;
  flossAimX: number;
  flossAimZ: number;
  surgeFire: boolean;
  scanFire: boolean;
}

export function emptyMailbox(): ControlMailboxState {
  return {
    moveX: 0, moveZ: 0, stickX: 0, stickZ: 0, aimX: 0, aimZ: 0, aimLive: false,
    scrubHeld: false, scrubWhileMoving: false, flossHeld: false, surgeAuto: false,
    flossFire: false, flossAimSet: false, flossAimX: 0, flossAimZ: 0, surgeFire: false, scanFire: false,
  };
}

export class ControlMailbox {
  private readonly state = emptyMailbox();
  /** take() fills and returns this one object, so a step allocates nothing (A24r). */
  private readonly out = emptyMailbox();

  /** Levels from the update; edges OR-ed in; the first Floss keeps its aim. */
  merge(update: ControlMailboxState): void {
    const s = this.state;
    s.moveX = update.moveX;
    s.moveZ = update.moveZ;
    s.stickX = update.stickX;
    s.stickZ = update.stickZ;
    s.aimX = update.aimX;
    s.aimZ = update.aimZ;
    s.aimLive = update.aimLive;
    s.scrubHeld = update.scrubHeld;
    s.scrubWhileMoving = update.scrubWhileMoving;
    s.flossHeld = update.flossHeld;
    s.surgeAuto = update.surgeAuto;
    if (update.flossFire && !s.flossFire) {
      s.flossFire = true;
      s.flossAimSet = update.flossAimSet;
      s.flossAimX = update.flossAimX;
      s.flossAimZ = update.flossAimZ;
    }
    s.surgeFire = s.surgeFire || update.surgeFire;
    s.scanFire = s.scanFire || update.scanFire;
  }

  /** A copy for one step: edges are cleared here, levels stay. Always the same object. */
  take(): Readonly<ControlMailboxState> {
    Object.assign(this.out, this.state);
    const s = this.state;
    s.flossFire = false;
    s.flossAimSet = false;
    s.flossAimX = 0;
    s.flossAimZ = 0;
    s.surgeFire = false;
    s.scanFire = false;
    return this.out;
  }

  /** Let-go: every held level and edge to zero; the scrubWhileMoving and surgeAuto settings stay. */
  clear(): void {
    const { scrubWhileMoving, surgeAuto } = this.state;
    Object.assign(this.state, emptyMailbox());
    this.state.scrubWhileMoving = scrubWhileMoving;
    this.state.surgeAuto = surgeAuto;
  }

  /** The current contents, for tests. */
  peek(): Readonly<ControlMailboxState> {
    return { ...this.state };
  }
}
