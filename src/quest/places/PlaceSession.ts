// H1: Shared rig borrower for VR places outside the active city (Finale, Home in orbit, prologue).
// Generalises FinaleSession's borrow / restore / withGameplayRig logic so only one place holds
// the XR rig at a time, and leaving VR or changing views halfway always restores the exact saved state.

import * as THREE from 'three';

export interface PlaceSessionDeps {
  readonly gameplayScene: THREE.Scene;
  readonly rig: THREE.Group;
  readonly room: THREE.Group;
  readonly cabFrame: THREE.Group;
  readonly comfortOverlay: THREE.Object3D;
  readonly xrCamera: THREE.PerspectiveCamera;
}

export interface PlaceBorrowOptions {
  readonly far?: number;
}

export class PlaceSession {
  private activeHolder: string | null = null;
  private activeScene: THREE.Scene | null = null;
  private activeFar: number | undefined = undefined;

  private readonly savedRigPos = new THREE.Vector3();
  private readonly savedRigRot = new THREE.Euler();
  private readonly savedRigScale = new THREE.Vector3(1, 1, 1);
  private savedRoomVis = true;
  private savedCabVis = true;
  private readonly savedCabPos = new THREE.Vector3();
  private readonly savedCabRot = new THREE.Euler();
  private savedFar = 100;

  constructor(private readonly deps: PlaceSessionDeps) {}

  /** Name of the place currently holding the rig, or null when gameplay owns it. */
  get holder(): string | null {
    return this.activeHolder;
  }

  /**
   * Moves the rig and comfort overlay into `scene` for `holder`.
   * Returns `false` (making no changes) when another holder already owns the rig.
   */
  borrow(holder: string, scene: THREE.Scene, opts?: PlaceBorrowOptions): boolean {
    if (this.activeHolder !== null && this.activeHolder !== holder) return false;
    const { rig, room, cabFrame, comfortOverlay, xrCamera } = this.deps;

    if (this.activeHolder === holder) {
      if (rig.parent !== scene) scene.add(rig);
      if (comfortOverlay.parent !== scene) scene.add(comfortOverlay);
      if (opts?.far !== undefined && xrCamera.far !== opts.far) {
        xrCamera.far = opts.far;
        xrCamera.updateProjectionMatrix();
      }
      this.activeScene = scene;
      this.activeFar = opts?.far ?? this.activeFar;
      rig.updateMatrixWorld(true);
      return true;
    }

    this.savedRigPos.copy(rig.position);
    this.savedRigRot.copy(rig.rotation);
    this.savedRigScale.copy(rig.scale);
    this.savedRoomVis = room.visible;
    this.savedCabVis = cabFrame.visible;
    this.savedCabPos.copy(cabFrame.position);
    this.savedCabRot.copy(cabFrame.rotation);
    this.savedFar = xrCamera.far;

    if (opts?.far !== undefined) {
      xrCamera.far = opts.far;
      xrCamera.updateProjectionMatrix();
    }

    room.visible = false;
    cabFrame.visible = false;
    rig.position.set(0, 0, 0);
    rig.rotation.set(0, 0, 0);
    rig.scale.setScalar(1);
    scene.add(rig, comfortOverlay);
    rig.updateMatrixWorld(true);

    this.activeHolder = holder;
    this.activeScene = scene;
    this.activeFar = opts?.far;
    return true;
  }

  /**
   * Restores the rig, room, cab frame, camera far plane, and comfort overlay back to gameplay.
   * No-op when `holder` is not the current owner.
   */
  giveBack(holder: string): void {
    if (this.activeHolder !== holder) return;
    const { gameplayScene, rig, room, cabFrame, comfortOverlay, xrCamera } = this.deps;

    rig.position.copy(this.savedRigPos);
    rig.rotation.copy(this.savedRigRot);
    rig.scale.copy(this.savedRigScale);
    room.visible = this.savedRoomVis;
    cabFrame.visible = this.savedCabVis;
    cabFrame.position.copy(this.savedCabPos);
    cabFrame.rotation.copy(this.savedCabRot);
    xrCamera.far = this.savedFar;
    xrCamera.updateProjectionMatrix();
    gameplayScene.add(rig, comfortOverlay);
    rig.updateMatrixWorld(true);

    this.activeHolder = null;
    this.activeScene = null;
    this.activeFar = undefined;
  }

  /**
   * Temporarily hands the rig back to gameplay to run `fn`, then re-borrows it for `holder`.
   * Whatever `fn` changes on the gameplay rig/room/cab updates what `giveBack` will later restore.
   */
  withGameplayRig(holder: string, fn: () => void): void {
    if (this.activeHolder !== holder || !this.activeScene) {
      fn();
      return;
    }
    const scene = this.activeScene;
    const far = this.activeFar;
    this.giveBack(holder);
    fn();
    this.borrow(holder, scene, far !== undefined ? { far } : undefined);
  }
}
