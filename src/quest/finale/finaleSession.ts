// The end of a run in VR: a short curtain while the ending loads, the first-person flight through the
// city (and, when the fifth city is won, the Grand Ending's flight round all five), then the report with
// the lit city behind it. One scene of its own, drawn by the page's renderer in place of the city.

import * as THREE from 'three';
import {
  CAMPAIGN_PIECES,
  FINALE_HOST_IDS,
  type FinaleNote,
  type MolarFinish,
} from '../../config/cityFinale';
import { cityArtForHost } from '../../config/citySkylines';
import type { SoundEngine } from '../../engine/audio/SoundEngine';
import type { CabAudioController } from '../cabAudio';
import { loadFinaleViewMode, saveFinaleViewMode } from '../comfortPrefs';
import type { QuestHaptics } from '../haptics';
import { DEFAULT_CONTROL_NAMES, type ControlNames } from '../input/controlLabels';
import type { OverlayCard } from '../panel/OverlayCard';
import { VICTORY_SHOW_DELAY_SEC } from '../panel/victoryModel';
import { QUEST_FLIGHT_WORLD_IDS, type QuestMissionReport } from '../run';
import { compileAndWait, instancedStandIn, materialTextures, textureReady } from '../stage/prewarm';
import {
  ENDING_RIDE_RATE,
  endingRideT,
  FinaleDirector,
  FINALE_MAX_DT_SEC,
  PART_OPEN_SEC,
  pickFinaleKind,
  type FinaleFrameOut,
  type FinaleHapticCue,
  type FinaleKind,
} from './finaleDirector';
import { QUEST_FLIGHT_HOST_IDS } from './cityThemes';
import { FinalePlaques, type FinalePillId } from './FinalePlaques';
import { loadHostPortraits } from './hostPortraits';
import { PlaceSession } from '../places/PlaceSession';
import { FinaleSong } from './finaleSong';
import { endingHudPose } from './endingPose';
import { inTime } from '../stage/inTime';
import { acquireRideKit, GRAND_RIDE, releaseRideKit, type SharedRideKit } from './rideKit';
import { arrivalOf, disposeRidePictures, loadRidePictures } from './ridePictures';
import type { RideSky } from './rideSky';
import { RideWorld } from './RideWorld';

/** Far enough for the ride's sky and the water's horizon. */
const RIDE_FAR_M = 900;
const TEST_HOOKS = import.meta.env.DEV || import.meta.env.VITE_TEST_BUILD === '1';

/** Bounded wait for a finale recording during the curtain (matches flat src/main.ts). */
const FINALE_TRACK_WAIT_MS = 1500;
/** A city's models are the flight itself, so a slow line gets time; one that stalls opens the report instead. */
const RIDE_KIT_WAIT_MS = 45_000;

export type FinaleSessionStage = 'idle' | 'curtain' | 'playing' | 'sanctuary';

export interface FinaleSessionDeps {
  renderer: THREE.WebGLRenderer;
  gameplayScene: THREE.Scene;
  rig: THREE.Group;
  room: THREE.Group;
  cabFrame: THREE.Group;
  comfortOverlay: THREE.Object3D;
  xrCamera: THREE.PerspectiveCamera;
  overlayCard: OverlayCard;
  soundEngine: SoundEngine;
  cabAudio: CabAudioController;
  haptics: QuestHaptics;
  isReducedMotion: () => boolean;
  isPassthrough: () => boolean;
  getControlNames?: () => ControlNames;
  onEnterSanctuary: () => void;
  onExitSanctuary: () => void;
  onViewModeChange?: () => void;
  /** H1: shared rig borrower across Finale, Home, and prologue (optional so unit tests keep working). */
  place?: PlaceSession;
  /** The painted sky of the city the player is in, for its flight (without it the flight draws its own). */
  sky?: RideSky;
}

export interface FinaleBeginOptions {
  report: QuestMissionReport;
  finishes: readonly MolarFinish[];
  /** Optional explicit override when user presses "Watch Finale" or "Watch Ending" on the Victory card. */
  forceKind?: 'city' | 'ending';
  /** I2: skip flight completely (used for Acid Rush wins). */
  noFlight?: boolean;
  /** Test builds only: skip curtain delay, force ride mode, and omit launch wait. */
  testRide?: boolean;
}

export interface FinaleStepContext {
  dt: number;
  presenting: boolean;
  /** True only when presenting in XR and SessionLife.isAway (e.g. visible-blurred / hidden / awaiting pose). */
  away?: boolean;
  viewer: { x: number; y: number; z: number; yaw: number } | null;
  bHeld: boolean;
  xHeld: boolean;
  aHeld: boolean;
  ray: { origin: { x: number; y: number; z: number }; direction: { x: number; y: number; z: number } } | null;
  /** H1: optional second bare-hand ray so either hand can point at flight plaque pills. */
  secondaryRay?: { origin: { x: number; y: number; z: number }; direction: { x: number; y: number; z: number } } | null;
  /** H1: true when bare hands are the active input (enables ray-pinch on flight plaque pills). */
  handMode?: boolean;
  /** H1: true while a bare hand holds a pinch (separate from controller A/B/X). */
  handPinchHeld?: boolean;
}

export class FinaleSession {
  stage: FinaleSessionStage = 'idle';
  private kind: FinaleKind = 'none';
  private report: QuestMissionReport | null = null;
  private finishes: MolarFinish[] = [];
  private worldIndex = -1;

  private scene: THREE.Scene | null = null;
  /** The city's flight and the Grand Ending's, and the frame they hang from: the player's seat in HYDRA-1. */
  private ride: RideWorld | null = null;
  private grand: RideWorld | null = null;
  private rideKitName: string | null = null;
  private grandKitName: string | null = null;
  private readonly seat = new THREE.Group();
  private rideClock = 0;
  private shown: RideWorld | null = null;
  private flying = false;
  private speedNow = 0;
  private launchWaits = false;
  private readonly place: PlaceSession;
  private plaques: FinalePlaques | null = null;
  private hoveredPill: FinalePillId | null = null;
  private handPinchSeenReleased = false;
  private prevHandViewsPinch = false;
  private prevWaiting = false;
  private director: FinaleDirector | null = null;
  private readonly song: FinaleSong;
  private readonly directorInputScratch = { bHeld: false, xHeld: false, aHeld: false };
  private readonly celebrateOptsScratch = { won: true, roomShowing: false, still: false };
  private readonly songSyncScratch = {
    part: 'done' as 'city' | 'ending' | 'done',
    partT: 0,
    waiting: false,
    paused: false,
    away: false,
  };

  // Dedicated desktop-preview camera looking out of the cockpit.
  private readonly previewCam = new THREE.PerspectiveCamera(46, 16 / 9, 0.1, 900);

  // Curtain / compile state.
  private gen = 0;
  private curtainLeftSec = 0;
  private compileDone = false;
  private compileFailed = false;
  private paused = false;
  private forceRideMode = false;
  private pinnedFlightSec: number | null = null;

  // World-space anchor captured on entry (or recenter) so plaques & Sanctuary trophy stay level.
  private anchorCaptured = false;
  private anchorX = 0;
  private anchorY = 1.4;
  private anchorZ = 0;
  private anchorYaw = 0;
  private extraFade = 0;

  // Pre-allocated scratch arrays for zero-allocation frame steps.
  private readonly notesOut: FinaleNote[] = [];
  private readonly hapticsOut: FinaleHapticCue[] = [];
  private poked = false;
  /** How long the report has been up: it opens from black, as the flight closed to it. */
  private reportSec = 0;

  constructor(private readonly deps: FinaleSessionDeps) {
    this.song = new FinaleSong(deps.soundEngine);
    this.place =
      deps.place ??
      new PlaceSession({
        gameplayScene: deps.gameplayScene,
        rig: deps.rig,
        room: deps.room,
        cabFrame: deps.cabFrame,
        comfortOverlay: deps.comfortOverlay,
        xrCamera: deps.xrCamera,
      });
  }

  get isActive(): boolean {
    return this.stage === 'playing' || this.stage === 'sanctuary';
  }

  /** Hits one of the flight plaque pills (`'views' | 'skip'`) for confirmed-release gaze activation. */
  hitTestPill(ray: { origin: { x: number; y: number; z: number }; direction: { x: number; y: number; z: number } } | null): 'views' | 'skip' | null {
    return this.plaques ? this.plaques.hitTestPill(ray) : null;
  }

  get isPlayingShow(): boolean {
    return this.stage === 'playing';
  }

  /** The flight's speed while the player is in it (metres a second), or null outside it. */
  get rideSpeedMps(): number | null {
    return this.stage === 'playing' && this.shown ? (this.flying ? this.speedNow : 0) : null;
  }

  /** For the checks: what is on, how far in, and where the seat it hangs from is. */
  get progress(): { stage: FinaleSessionStage; kind: FinaleKind; part: string; seat: { x: number; y: number; z: number; yaw: number } } {
    return {
      stage: this.stage,
      kind: this.kind,
      part: this.director?.currentPart ?? 'none',
      seat: { x: this.seat.position.x, y: this.seat.position.y, z: this.seat.position.z, yaw: this.seat.rotation.y },
    };
  }

  /** True while the flight waits for the player to take off. */
  get isWaitingForLaunch(): boolean {
    return this.launchWaits;
  }

  /** World-space centre of a visible flight plaque pill ('views' | 'skip'), or null when hidden. */
  pillWorldCentre(id: FinalePillId): { x: number; y: number; z: number } | null {
    return this.stage === 'playing' && this.plaques ? this.plaques.pillWorldCentre(id) : null;
  }

  get isInSanctuary(): boolean {
    return this.stage === 'sanctuary';
  }

  get activeScene(): THREE.Scene | null {
    return this.isActive ? this.scene : null;
  }

  get activePreviewCamera(): THREE.PerspectiveCamera {
    return this.previewCam;
  }

  /** Starts the post-mission finale curtain & async shader compile (never blocks gameplay). */
  begin(opts: FinaleBeginOptions): void {
    const gen = ++this.gen;
    const { report, finishes } = opts;
    this.report = report;
    this.finishes = [...finishes];
    this.worldIndex = QUEST_FLIGHT_WORLD_IDS.indexOf(report.worldId);
    this.kind = opts.noFlight ? 'none' : (opts.forceKind ?? pickFinaleKind(report));
    if (TEST_HOOKS) {
      this.forceRideMode = Boolean(opts.testRide);
      this.pinnedFlightSec = opts.testRide ? 0 : null;
    }
    const wantsEnding = this.kind === 'ending' || this.kind === 'city+ending';
    const wantsCity = this.kind === 'city' || this.kind === 'city+ending';
    const prepareWaitMs = TEST_HOOKS && opts.testRide ? 0 : FINALE_TRACK_WAIT_MS;
    const prepareTracks = (): Promise<unknown> => {
      const sound = this.deps.soundEngine;
      if (typeof sound.prepareFinaleTrack !== 'function') return Promise.resolve();
      const tasks: Promise<boolean>[] = [];
      if (wantsCity && this.worldIndex >= 0) {
        tasks.push(sound.prepareFinaleTrack(this.worldIndex, prepareWaitMs).catch(() => false));
      }
      if (wantsEnding) {
        tasks.push(sound.prepareFinaleTrack(-1, prepareWaitMs).catch(() => false));
      }
      return tasks.length > 0 ? Promise.all(tasks) : Promise.resolve();
    };

    // Watching again from the report: what is needed is already built.
    if (opts.forceKind && this.plaques && (!wantsEnding || this.grand) && (!wantsCity || this.ride)) {
      const sound = this.deps.soundEngine;
      const bundled = Number(sound.getDebugInfo?.().bundledTracks ?? 0);
      const cityNeedsPrep = wantsCity && this.worldIndex >= 0 && !sound.hasFinaleTrack?.(this.worldIndex);
      const endingNeedsPrep = wantsEnding && !sound.hasFinaleTrack?.(-1);
      const needsAsyncTrack =
        prepareWaitMs > 0 && bundled > 0 && typeof sound.prepareFinaleTrack === 'function' && (cityNeedsPrep || endingNeedsPrep);
      this.startDirector(this.kind);
      if (!needsAsyncTrack) {
        this.enterPlayingStage();
        return;
      }
      this.deps.overlayCard.hide();
      this.restoreRigToGameplay();
      this.stage = 'curtain';
      this.curtainLeftSec = 0.15;
      this.compileDone = false;
      this.compileFailed = false;
      void prepareTracks().then(() => {
        if (gen !== this.gen) return;
        this.compileDone = true;
      });
      return;
    }

    // Restore rig to gameplay BEFORE disposing the old scene so `scene.clear()` never orphans `rig`.
    this.song.stop(0.2);
    this.deps.overlayCard.hide();
    this.restoreRigToGameplay();
    this.disposeWorldOnly();

    this.stage = 'curtain';
    this.curtainLeftSec = TEST_HOOKS && opts.testRide ? 0 : opts.forceKind ? 0.15 : VICTORY_SHOW_DELAY_SEC;
    this.compileDone = false;
    this.compileFailed = false;
    const trackReady = prepareTracks();

    try {
      const scene = new THREE.Scene();
      scene.add(new THREE.DirectionalLight(0xffffff, 0));
      scene.add(new THREE.HemisphereLight(0xffffff, 0xffffff, 0));
      const plaques = new FinalePlaques(Math.max(0, this.worldIndex), this.finishes, this.deps.renderer.capabilities.getMaxAnisotropy());
      scene.add(plaques.hudMesh, plaques.veilMesh, this.seat);
      this.scene = scene;
      this.plaques = plaques;
      this.startDirector(this.kind);
      // The painted hosts go onto the plaque's canvas only, so the flight need not wait for them.
      if (this.kind !== 'none') {
        void loadHostPortraits().then(
          (portraits) => (this.plaques === plaques ? plaques.setPortraits(portraits) : portraits.dispose()),
          (err: unknown) => console.warn('finale: the hosts keep their drawn faces', err),
        );
      }

      const cam = this.deps.renderer.xr.isPresenting ? this.deps.renderer.xr.getCamera() : this.previewCam;
      // The report after a rescue or a lost run stands before the same lit city, so its kit loads too.
      const hostId = this.worldIndex >= 0 ? QUEST_FLIGHT_HOST_IDS[this.worldIndex] : FINALE_HOST_IDS[0];
      const build = async (name: string) => {
        const loading = loadRidePictures(this.kind === 'none' ? null : arrivalOf(name));
        let kit: SharedRideKit | null;
        try {
          kit = await inTime(acquireRideKit(name), RIDE_KIT_WAIT_MS);
          if (!kit) {
            releaseRideKit(name);
            throw new Error(`ride: the models for ${name} are late`);
          }
        } catch (err) {
          void loading.then(disposeRidePictures);
          throw err;
        }
        const pictures = await loading;
        if (gen !== this.gen) {
          disposeRidePictures(pictures);
          releaseRideKit(name);
          return null;
        }
        try {
          const ride = new RideWorld(name, kit, pictures, this.deps.sky);
          ride.root.visible = false;
          this.seat.add(ride.root);
          return ride;
        } catch (err) {
          disposeRidePictures(pictures);
          releaseRideKit(name);
          throw err;
        }
      };
      const ready = Promise.all([
        this.kind === 'ending'
          ? null
          : build(hostId).then((ride) => {
              if (!ride) return;
              if (gen !== this.gen) {
                ride.dispose();
                releaseRideKit(hostId);
                return;
              }
              this.ride = ride;
              this.rideKitName = hostId;
            }),
        wantsEnding
          ? build(GRAND_RIDE).then((ride) => {
              if (!ride) return;
              if (gen !== this.gen) {
                ride.dispose();
                releaseRideKit(GRAND_RIDE);
                return;
              }
              this.grand = ride;
              this.grandKitName = GRAND_RIDE;
              ride.root.add(plaques.faceMesh);
            })
          : null,
      ]);
      const compilePromise = ready.then(() => {
        if (gen !== this.gen) return;
        const isCurrent = () => gen === this.gen;
        const warmupGroup = new THREE.Group();
        const addStandIns = (root: THREE.Object3D) => {
          root.traverse((o) => {
            const m = o as THREE.Mesh;
            if (m.isMesh && m.geometry && m.material) {
              const standIn =
                m instanceof THREE.InstancedMesh && !Array.isArray(m.material)
                  ? instancedStandIn(m.geometry, m.material, Boolean(m.instanceColor))
                  : new THREE.Mesh(m.geometry, m.material);
              standIn.frustumCulled = false;
              warmupGroup.add(standIn);
            }
          });
        };
        addStandIns(this.deps.comfortOverlay);
        addStandIns(this.deps.cabFrame);
        return Promise.all([
          compileAndWait(this.deps.renderer, scene, cam, null, isCurrent),
          compileAndWait(this.deps.renderer, warmupGroup, cam, scene, isCurrent),
        ]).then(() => {
          warmupGroup.clear();
          if (!isCurrent()) return;
          if (typeof this.deps.renderer.initTexture === 'function') {
            for (const texture of materialTextures(scene)) {
              if (textureReady(texture)) {
                this.deps.renderer.initTexture(texture);
              }
            }
          }
          // #16: Concealed 1x1 offscreen draw of each actual RideWorld (including Grand Ending)
          // so Three.js BatchedMesh internal matrix and indirect textures allocate & upload before the curtain opens.
          if (typeof this.deps.renderer.setRenderTarget === 'function' && typeof this.deps.renderer.render === 'function') {
            const dot = new THREE.WebGLRenderTarget(1, 1);
            // The headset's target takes the renderer's colour space. Drawn as an ordinary (linear) target,
            // every ride material would link a second program here that the flight never shows.
            (dot as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
            dot.texture.colorSpace = this.deps.renderer.outputColorSpace;
            const prevTarget = this.deps.renderer.getRenderTarget?.() ?? null;
            try {
              this.deps.renderer.setRenderTarget(dot);
              for (const world of [this.ride, this.grand]) {
                if (!world) continue;
                const wasVis = world.root.visible;
                world.root.visible = true;
                try {
                  this.deps.renderer.render(scene, cam);
                } finally {
                  world.root.visible = wasVis;
                }
              }
            } finally {
              this.deps.renderer.setRenderTarget(prevTarget);
              dot.dispose();
            }
          }
        });
      });

      Promise.all([compilePromise, trackReady]).then(
        () => {
          if (gen !== this.gen) return;
          this.compileDone = true;
        },
        (err) => {
          if (gen !== this.gen) return;
          console.error('finale: the ending could not be built; opening the report instead', err);
          this.compileFailed = true;
          this.compileDone = true;
        },
      );
    } catch (err) {
      console.error('finale: the ending could not be built; opening the report instead', err);
      this.compileFailed = true;
      this.compileDone = true;
    }
  }

  private startDirector(kind: FinaleKind): void {
    this.director = null;
    if (kind === 'none' || kind === 'pulp') return;
    const hostId = this.worldIndex >= 0 ? QUEST_FLIGHT_HOST_IDS[this.worldIndex] : null;
    const art = hostId ? cityArtForHost(hostId) : null;
    const allPlans = FINALE_HOST_IDS.map((id) => cityArtForHost(id)?.finale).filter(
      (p): p is NonNullable<typeof p> => Boolean(p),
    );
    const rm = !this.forceRideMode && (this.deps.isReducedMotion() || this.deps.isPassthrough());
    // With the real room showing, the world must not rush past it: the still views only.
    const viewMode = this.forceRideMode ? 'ride' : this.deps.isPassthrough() ? 'lookouts' : loadFinaleViewMode(rm);
    const atTop = this.finishes.length >= CAMPAIGN_PIECES && this.finishes.every((f) => f !== 'empty');
    this.director = new FinaleDirector({
      kind,
      worldIndex: Math.max(0, this.worldIndex),
      plan: art?.finale ?? null,
      journeyFinish: this.report?.journeyFinish,
      allPlans,
      finishes: this.finishes,
      reducedMotion: rm,
      viewMode,
      atTop,
      waitForLaunch: this.forceRideMode ? false : this.deps.renderer.xr.isPresenting,
    });
    this.rideClock = 0;
    this.ride?.forgetTouch();
    this.grand?.forgetTouch();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.director?.setPaused(paused);
    if (paused) {
      // Stop immediately so taking the headset off (when rAF pauses) never lets the song run on.
      this.song.stop(0.15);
    }
  }

  /** Applies an external transition or recenter veil opacity on top of the finale's own fade. */
  setExtraFade(fade: number): void {
    this.extraFade = Math.max(0, Math.min(1, fade));
  }

  setReducedMotion(reduced: boolean): void {
    this.director?.setReducedMotion(reduced);
  }

  recenter(viewer: { x: number; y: number; z: number; yaw: number } | null): void {
    if (!viewer) return;
    this.anchorX = viewer.x;
    this.anchorY = viewer.y;
    this.anchorZ = viewer.z;
    this.anchorYaw = viewer.yaw;
    this.anchorCaptured = true;
    if (this.stage === 'sanctuary' && this.scene) {
      this.deps.overlayCard.attachToSanctuary(this.scene, this.anchorX, this.anchorY, this.anchorZ, this.anchorYaw, 0.22);
    }
  }

  private moveRigToFinale(): void {
    if (!this.scene) return;
    this.place.borrow('finale', this.scene, { far: RIDE_FAR_M });
  }

  private restoreRigToGameplay(): void {
    this.place.giveBack('finale');
  }

  /**
   * Runs `fn` with the rig back where the city had it, then takes it again: whatever re-poses the rig for
   * the cab or the table while an ending has it (leaving VR, coming back, a map switch just under way)
   * changes what the ending will hand back, never the ending itself.
   */
  withGameplayRig(fn: () => void): void {
    this.place.withGameplayRig('finale', fn);
  }

  private enterPlayingStage(): void {
    if (!this.scene || !this.plaques) {
      this.enterSanctuaryStage();
      return;
    }
    this.deps.overlayCard.hide();
    this.moveRigToFinale();
    this.anchorCaptured = false;
    this.hoveredPill = null;
    this.handPinchSeenReleased = false;
    this.prevHandViewsPinch = false;
    this.prevWaiting = false;
    const decided = this.song.decide(this.worldIndex, this.kind);
    this.director?.useSongs(decided);
    this.deps.soundEngine.setFinaleDucked(true, this.kind === 'ending' ? decided.ending : decided.city);
    this.stage = 'playing';
  }

  private enterSanctuaryStage(): void {
    this.show(null, false);
    this.song.stop(0.35);
    this.deps.soundEngine.setFinaleDucked(false);
    if (this.scene && !this.compileFailed) {
      this.moveRigToFinale();
      this.plaques?.hideHud();
      this.plaques?.setVeil(this.anchorX, this.anchorY, this.anchorZ, 0);
      this.stage = 'sanctuary';
      this.reportSec = 0;
      // Re-anchor in front of where the player is facing now (they may have turned during the 30-72 s finale).
      if (this.deps.renderer.xr.isPresenting) {
        this.anchorCaptured = false;
      } else if (this.anchorCaptured) {
        this.deps.overlayCard.attachToSanctuary(this.scene, this.anchorX, this.anchorY, this.anchorZ, this.anchorYaw, 0.22);
      }
    } else {
      // Fallback if WebGL shader failed: keep gameplay scene and open Victory card cleanly.
      this.restoreRigToGameplay();
      this.disposeWorldOnly();
      this.stage = 'idle';
    }
    this.deps.onEnterSanctuary();
  }

  /**
   * Advances curtain, 3D Finale playback, or Victory Sanctuary by one frame.
   * Returns `true` when `FinaleSession` owns rendering (`renderer.render(world.scene, cam)`).
   */
  step(ctx: FinaleStepContext): boolean {
    if (this.stage === 'idle') return false;

    // 1. Curtain countdown & async shader compile (frozen while paused).
    if (this.stage === 'curtain') {
      if (!this.paused) this.curtainLeftSec -= Math.max(0, ctx.dt);
      if (!this.paused && this.curtainLeftSec <= 0 && this.compileDone) {
        if (this.compileFailed || this.kind === 'none' || this.kind === 'pulp') {
          this.enterSanctuaryStage();
        } else {
          this.enterPlayingStage();
        }
      }
      // The rig has just moved into the ending's scene: that scene must be the one drawn from this very
      // frame on, or the city's own cab placing would pull the rig back out of it.
      if (!this.isActive) return false;
    }

    if (!this.scene || !this.plaques) return false;

    // A session that has not said where the head is yet: nothing to place the world by, so it stays dark.
    if (!this.anchorCaptured && ctx.presenting && !ctx.viewer) {
      this.show(null, false);
      this.plaques.hideHud();
      return true;
    }
    // The seat is taken from the first posed frame (or a fixed one in the page's preview).
    if (!this.anchorCaptured) {
      if (ctx.presenting && ctx.viewer) {
        this.anchorX = ctx.viewer.x;
        this.anchorY = ctx.viewer.y;
        this.anchorZ = ctx.viewer.z;
        this.anchorYaw = ctx.viewer.yaw;
      } else {
        this.anchorX = 0;
        this.anchorY = 1.45;
        this.anchorZ = 0;
        this.anchorYaw = 0;
      }
      this.anchorCaptured = true;
      if (this.stage === 'sanctuary') {
        this.deps.overlayCard.attachToSanctuary(this.scene, this.anchorX, this.anchorY, this.anchorZ, this.anchorYaw, 0.22);
      }
    }

    const away = Boolean(ctx.presenting && ctx.away);

    // 2. Act A — Playing the 30 s City Finale or 72 s Grand Ending.
    if (this.stage === 'playing' && this.director) {
      if (!this.forceRideMode) {
        this.director.setReducedMotion(this.deps.isReducedMotion() || this.deps.isPassthrough());
      }
      if (away) {
        this.director.suspend();
        this.handPinchSeenReleased = false;
        this.hoveredPill = null;
        this.prevHandViewsPinch = false;
      }
      const handMode = Boolean(ctx.handMode && !away && this.pinnedFlightSec === null);
      const handPinch = Boolean(handMode && ctx.handPinchHeld);
      const pill = handMode ? (this.plaques.hitTestPill(ctx.ray) ?? this.plaques.hitTestPill(ctx.secondaryRay ?? null)) : null;
      this.hoveredPill = pill;
      if (handMode && !handPinch) {
        this.handPinchSeenReleased = true;
      }
      const handOnViews = handMode && pill === 'views' && this.handPinchSeenReleased;
      const handViewsPressed = handOnViews && handPinch && !this.prevHandViewsPinch;
      this.prevHandViewsPinch = handOnViews && handPinch;
      // Only a pinch that began after the plaque appeared counts for Skip (launch pinch cannot skip).
      const handSkipHeld = handMode && pill === 'skip' && handPinch && this.handPinchSeenReleased;

      const stepDt = away || this.pinnedFlightSec !== null ? 0 : ctx.dt;
      const dInput = this.directorInputScratch;
      if (away) {
        dInput.bHeld = true;
        dInput.xHeld = true;
        dInput.aHeld = true;
      } else if (this.pinnedFlightSec !== null) {
        dInput.bHeld = false;
        dInput.xHeld = false;
        dInput.aHeld = false;
      } else {
        dInput.bHeld = ctx.bHeld || handSkipHeld;
        dInput.xHeld = ctx.xHeld || handViewsPressed;
        dInput.aHeld = ctx.aHeld;
      }
      const f = this.director.step(stepDt, dInput, this.notesOut, this.hapticsOut);
      if (this.prevWaiting && !f.waiting) {
        // Re-arm after takeoff so the launch pinch can never roll straight into Skip or Still views.
        this.handPinchSeenReleased = false;
        this.prevHandViewsPinch = false;
      }
      this.prevWaiting = f.waiting;
      if (away) {
        this.director.suspend();
        this.notesOut.length = 0;
        this.hapticsOut.length = 0;
      }

      if (f.viewModeChanged) {
        saveFinaleViewMode(f.viewMode);
        this.deps.onViewModeChange?.();
        if (ctx.presenting && !away) this.deps.haptics.pulseUiTap();
      }
      if (this.notesOut.length > 0) {
        this.deps.soundEngine.playFinaleNotes(this.notesOut);
      }
      if (ctx.presenting && !away && this.hapticsOut.length > 0) {
        for (let i = 0; i < this.hapticsOut.length; i++) {
          const cue = this.hapticsOut[i];
          if (cue === 'ring') this.deps.haptics.pulseStardustTick();
          else if (cue === 'hugSqueeze') this.deps.haptics.pulseHugSqueeze();
          else if (cue === 'endingSnap' || cue === 'summitHop') this.deps.haptics.pulseVictory();
          else if (cue === 'slot' || cue === 'emblemBurst') this.deps.haptics.pulseZoneSeal();
          else this.deps.haptics.pulseSiteRestored();
        }
      }

      if (f.justCompleted) {
        this.enterSanctuaryStage();
        return this.isActive;
      }

      const syncState = this.songSyncScratch;
      syncState.part = f.part;
      syncState.partT = f.partT;
      syncState.waiting = f.waiting;
      syncState.paused = this.paused;
      syncState.away = away;
      this.song.sync(syncState);

      const ride = f.part === 'ending' ? this.grand : this.ride;
      if (!ride) throw new Error(`finale: no flight was built for the ${f.part}`);
      this.flying = f.viewMode === 'ride' && !f.waiting;
      this.launchWaits = f.waiting;
      this.show(ride, true);
      this.stepRide(ctx, f, ride);
      return true;
    }

    // 3. Act B: the report, the lit city across the water behind it and the pearl tooth turning beside it.
    if (this.stage === 'sanctuary') {
      const ride = this.ride ?? this.grand;
      if (!this.paused) this.rideClock += Math.min(FINALE_MAX_DT_SEC, Math.max(0, ctx.dt));
      this.show(ride, false);
      const celOpts = this.celebrateOptsScratch;
      celOpts.won = this.report?.won ?? true;
      celOpts.roomShowing = this.deps.isPassthrough();
      celOpts.still = this.deps.isReducedMotion();
      ride?.celebrate(this.rideClock, celOpts);
      this.placeSeat();
      if (!ctx.presenting) this.placeRidePreview();
      this.plaques.hideHud();
      const eye = ctx.presenting && ctx.viewer ? ctx.viewer : this.previewCam.position;
      if (!away) this.reportSec += Math.max(0, ctx.dt);
      this.plaques.setVeil(eye.x, eye.y, eye.z, Math.max(this.extraFade, 1 - this.reportSec / PART_OPEN_SEC));

      // Pointing at the tooth (not at a button on the report) makes it twirl (disabled while away in a system menu).
      const pointed = !away && ride !== null && ctx.ray !== null && this.deps.overlayCard.hitTest(ctx.ray) === null && ride.poke(ctx.ray, this.rideClock);
      if (pointed && !this.poked && ctx.presenting && !away) this.deps.haptics.pulseStardustTick();
      this.poked = away ? false : pointed;
      return true;
    }

    return false;
  }

  /** Shows one flight (or none), with the cockpit round the player or without. */
  private show(ride: RideWorld | null, cockpit: boolean): void {
    this.shown = ride;
    if (this.ride) this.ride.root.visible = ride === this.ride;
    if (this.grand) this.grand.root.visible = ride === this.grand;
    if (this.place.holder === 'finale') this.deps.cabFrame.visible = cockpit && !this.deps.isPassthrough() && this.deps.renderer.xr.isPresenting;
  }

  /** One frame of a flight: the cockpit and the world both hang from the seat taken at the start. */
  private stepRide(ctx: FinaleStepContext, f: FinaleFrameOut, ride: RideWorld): void {
    if (!this.paused && this.pinnedFlightSec === null) this.rideClock += Math.min(FINALE_MAX_DT_SEC, Math.max(0, ctx.dt));
    const reduced = this.deps.isReducedMotion() || this.deps.isPassthrough();
    const ending = f.part === 'ending';
    const t = ending ? endingRideT(f.partT) : f.partT;
    ride.step(t, this.rideClock, f.rideT, t, reduced);
    this.speedNow = ride.pose.speed * (ending ? ENDING_RIDE_RATE : 1);
    this.placeSeat();
    this.deps.cabFrame.position.copy(this.seat.position);
    this.deps.cabFrame.rotation.copy(this.seat.rotation);
    const plaques = this.plaques!;
    plaques.placeHud(this.anchorX, this.anchorY, this.anchorZ, this.anchorYaw, 2.4);
    // The take-off line is the one thing to read before the flight: it stands larger.
    plaques.hudMesh.scale.setScalar(f.waiting ? 1.7 : 1.2);
    const ctrlNames = this.deps.getControlNames ? this.deps.getControlNames() : DEFAULT_CONTROL_NAMES;
    if (ending && !f.waiting) {
      const pose = endingHudPose(f.partT, reduced, this.finishes.every((x) => x === 'pristine'));
      plaques.updateEndingHud(f.partT, reduced, f.viewMode, f.skipReady, f.skipProgress, pose, ctrlNames, this.hoveredPill);
      ride.hug(pose.faceAlpha, this.rideClock, plaques.faceMesh, reduced);
    } else {
      plaques.updateCityHud(f.partT, reduced, f.viewMode, f.skipReady, f.skipProgress, f.waiting, ctrlNames, this.hoveredPill);
    }
    if (!ctx.presenting) this.placeRidePreview();
    const eye = ctx.presenting && ctx.viewer ? ctx.viewer : this.previewCam.position;
    plaques.setVeil(eye.x, eye.y, eye.z, Math.max(f.fade, this.extraFade));
  }

  private placeSeat(): void {
    this.seat.position.set(this.anchorX, this.anchorY, this.anchorZ);
    this.seat.rotation.set(0, this.anchorYaw, 0);
  }

  private placeRidePreview(): void {
    const cam = this.previewCam;
    cam.aspect = Math.max(0.5, window.innerWidth / Math.max(1, window.innerHeight));
    cam.fov = 72;
    cam.updateProjectionMatrix();
    cam.position.copy(this.seat.position);
    cam.rotation.set(0, this.anchorYaw, 0);
    cam.updateMatrixWorld(true);
  }

  private disposeWorldOnly(): void {
    this.shown = null;
    this.plaques?.faceMesh.removeFromParent();
    this.ride?.dispose();
    this.ride = null;
    if (this.rideKitName) {
      releaseRideKit(this.rideKitName);
      this.rideKitName = null;
    }
    this.grand?.dispose();
    this.grand = null;
    if (this.grandKitName) {
      releaseRideKit(this.grandKitName);
      this.grandKitName = null;
    }
    this.seat.removeFromParent();
    this.plaques?.dispose();
    this.plaques = null;
    if (this.deps.comfortOverlay.parent !== this.deps.gameplayScene) {
      this.deps.gameplayScene.add(this.deps.comfortOverlay);
    }
    this.scene?.clear();
    this.scene = null;
    this.director = null;
  }

  /** Cleanly exits finale/sanctuary, restores rig to gameplay scene, and frees every GPU buffer/material. */
  exit(keepOverlay = false): void {
    this.gen++;
    this.forceRideMode = false;
    this.pinnedFlightSec = null;
    const wasActive = this.isActive;
    this.stage = 'idle';
    this.kind = 'none';
    this.song.stop(0.25);
    this.deps.soundEngine.setFinaleDucked(false);
    if (!keepOverlay) this.deps.overlayCard.hide();
    this.restoreRigToGameplay();
    this.disposeWorldOnly();
    this.anchorCaptured = false;
    if (wasActive && !keepOverlay) this.deps.onExitSanctuary();
  }
}

/** Test-only helper (A2): starts any city's flight ('world_1'..'world_8') or the 'ending' grand flight. */
export function startFinaleFlightForTest(session: FinaleSession, target: string): void {
  session.exit();
  const isEnding = target === 'ending';
  const worldId = isEnding ? 'world_5' : QUEST_FLIGHT_WORLD_IDS.includes(target) ? target : 'world_1';
  const report: QuestMissionReport = {
    mode: 'ARCADE',
    worldId,
    won: true,
    unlockedHistoryNoteId: null,
    breakdown: {
      restorationPts: 5000,
      techniquePts: 4200,
      ecologyPts: 2600,
      parTimePts: 1900,
      totalScore: 13700,
      grade: 'FLUORAPATITE_GOLD',
      cleanlinessPct: 100,
      sitesRestored: 10,
      sitesTotal: 10,
      elapsedSec: 110,
      ionsEarned: 120,
    },
    bonusRescueIons: 0,
    newBest: true,
    nextWorldId: null,
    campaignMastered: true,
    justMastered: isEnding,
    unlockedUpgradeNames: [],
  };
  session.begin({
    report,
    finishes: ['pristine', 'pristine', 'pristine', 'pristine', 'pristine'],
    forceKind: isEnding ? 'ending' : 'city',
    testRide: true,
  });
}

/** Test-only helper (A2): jumps the active flight to `sec` and holds it there (or releases with `null`). */
export function jumpFinaleFlightTimeForTest(session: FinaleSession, sec: number | null): void {
  const priv = session as unknown as {
    pinnedFlightSec: number | null;
    forceRideMode: boolean;
    kind: FinaleKind;
    rideClock: number;
    director: FinaleDirector | null;
    song: FinaleSong;
    notesOut: FinaleNote[];
    hapticsOut: FinaleHapticCue[];
    startDirector(kind: FinaleKind): void;
  };
  priv.pinnedFlightSec = sec;
  if (sec === null || session.stage !== 'playing') return;
  priv.forceRideMode = true;
  priv.startDirector(priv.kind);
  const dir = priv.director;
  if (!dir) return;
  dir.useSongs(priv.song.decision);
  let remaining = Math.max(0, sec);
  const neutral = { bHeld: false, xHeld: false, aHeld: false };
  while (remaining > 1e-6) {
    const dt = Math.min(FINALE_MAX_DT_SEC, remaining);
    dir.step(dt, neutral, priv.notesOut, priv.hapticsOut);
    remaining -= dt;
  }
  priv.notesOut.length = 0;
  priv.hapticsOut.length = 0;
  priv.rideClock = Math.max(0, sec);
}
