// H2: Home in orbit — a reachable Earth that turns to the chosen city, 5 city pins (Station Aurora
// orbiting above, Pulp Rescue marker beside, all >= 7 cm apart), the Starlight Sparkle above with one
// cusp lit per finished city, Settings / Replay Intro on the left, Results / Continue on the right,
// a sky of stars, and async-loaded Meshy 7.5 room props (`vr_home_{bench,lamp,plant}`).
// One shader program of its own (the globe, earthGlobe.ts); the rest are the cab's and the cards'.

import * as THREE from 'three';
import type { MolarFinish } from '../../config/cityFinale';
import { homeBalloonHat } from '../../config/homeBalloon';
import vrHomeBenchUrl from '../assets/vr/vr_home_bench.mlp?url';
import vrHomeBenchTexUrl from '../assets/vr/vr_home_bench.webp?url';
import vrHomeDeckTexUrl from '../assets/vr/vr_home_deck.webp?url';
import vrHomeLampUrl from '../assets/vr/vr_home_lamp.mlp?url';
import vrHomeLampTexUrl from '../assets/vr/vr_home_lamp.webp?url';
import vrHomePlantUrl from '../assets/vr/vr_home_plant.mlp?url';
import vrHomePlantTexUrl from '../assets/vr/vr_home_plant.webp?url';
import vrTrophyShelfUrl from '../assets/vr/vr_trophy_shelf.mlp?url';
import vrTrophyShelfTexUrl from '../assets/vr/vr_trophy_shelf.webp?url';
import type { StorageLike } from '../../engine/persistence/SaveSystem';
import type { MouthLifeSaveV2 } from '../../engine/types';
import { patchMatcap, type CabPaint, type MatcapKind } from '../cockpit/cabMaterials';
import type { ReachPref } from '../comfortPrefs';
import { vrT, vrTextKey } from '../i18n/vrText';
import { acidRushRules, canPlayAcidRush, loadRushBests, type RushBestsMap } from '../modes/acidRush';
import { PANEL_FONT, roundRect } from '../panel/WorldPanel';
import { TUNING } from '../tuning';
import { WHITE_MAP } from '../stage/streetProps';
import { homeEarth, loadHomeEarth, paintAtmosphere, setHomeEarthClock, setHomeEarthSun } from './earthGlobe';
import { lightMaterial } from './enamelCrystal';
import { createHomeBalloon, type HomeBalloon } from './homeBalloon';
import { buildHomeDeckGeometry, DECK_BELOW_HEAD_M, deckLights, deckMatcap, HOME_FURNITURE, lampMatcap, takeLampBall, type DeckPlacement } from './homeDeck';
import type { HomeStepContext } from './homeInput';
import { buildPropGeo, createHomeMarkers, disposeHomeMarkerModels, fetchPropPair, homeMarkerPictures, loadHomeMarkerModels, pictureTexture, type HomeMarkers, type HomeMarkersFrame, type HomePropEntry } from './homeMarkers';
import {
  globeTurnFor,
  homeDistanceM,
  pickPin,
  pinFacesViewer,
  pinPositions,
  sparkleLit,
  touchPin,
  type HomePin,
} from './homeLayout';
import { createPlaceHands, type PlaceHands } from './placeHands';
import { createHomePrize, loadPrizeTooth, type HomePrize } from './prizeTooth';
import type { PlaceSession } from './PlaceSession';
import type { PrologueHandPose } from './PrologueWorld';
import { createPlaceSky, type PlaceSky } from './placeSky';
import { buildShelf, createShelfStars, loadShelfTimes, type ShelfEntry } from './shelf';

export type HomeButtonId = 'travel' | 'settings' | 'results' | 'continue' | 'replay' | 'acidRush' | 'acidRushStart' | 'acidRushBack' | 'prev' | 'next';

const CAMPAIGN_WORLD_IDS: readonly string[] = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5'];
/** The Starlight Sparkle's height above the globe's radius: clear of the station's vanes when it is chosen. */
export const HOME_SPARKLE_LIFT_M = 0.158;
/** How long the globe takes to bring another city round. */
const GLOBE_TURN_SEC = 0.9;
/** A sky that takes longer than this is not waited for: Home opens under the plain one, and it fades in later. */
const HOME_SKY_WAIT_SEC = 1.5;
/** The side cards: how far round from straight ahead, and from the head. Nearer than their first place, whose outer half lay beyond the view. */
const SIDE_CARD = { wM: 0.34, hM: 0.26, turnRad: (44.5 * Math.PI) / 180, distM: 0.88, y: 0.02, clearRad: (2 * Math.PI) / 180 } as const;
/** The info card: today's 640 px of content, with a strip for `‹` and `›` at each side. */
const INFO_CARD = { wM: 0.56, hM: 0.22, w: 816, h: 320, inner: 640, strip: 88 } as const;
/** The atmosphere quad is this much wider than the globe's outline, with the outline painted at its inverse. */
const AIR_SPREAD = 1.2;
/** The trophy stars, fitted to the shelf model's five round dishes (its own units): how far apart, how deep, how large. */
const SHELF_DISHES = { apart: 0.179, y: 0.236, starScale: 1.9 } as const;
export interface HomeWorldDeps {
  readonly place: PlaceSession;
  readonly paint: CabPaint;
  readonly getSave: () => MouthLifeSaveV2;
  readonly getFinishes: () => readonly MolarFinish[];
  readonly getReach: () => ReachPref;
  readonly isReducedMotion: () => boolean;
  readonly isPassthrough: () => boolean;
  readonly onTravel: (worldId: string) => void;
  readonly onAcidRush?: (worldId: string) => void;
  readonly onOpenSettings: () => void;
  readonly onOpenResults: () => void;
  readonly onContinue: () => void;
  readonly onReplayIntro?: () => void;
  readonly getShelfStorage?: () => StorageLike | null;
  readonly pulseUiTap: () => void;
  readonly maxAnisotropy?: number;
}

// ---------------------------------------------------------------- async Meshy room prop singleton

interface HomePropSet {
  readonly bench: HomePropEntry;
  readonly lamp: HomePropEntry;
  readonly plant: HomePropEntry;
  readonly shelf: HomePropEntry;
}

let homePropsLoading: Promise<HomePropSet | null> | null = null;
let homePropsSet: HomePropSet | null = null;
let homeDeckLoading: Promise<THREE.Texture | null> | null = null;
const homePropTextures: THREE.Texture[] = [];

async function settleBatch<T extends readonly unknown[] | []>(
  jobs: T,
): Promise<{ -readonly [P in keyof T]: Awaited<T[P]> }> {
  await Promise.allSettled(jobs);
  return Promise.all(jobs);
}

/**
 * The deck's picture, by itself: the furniture stands without it. Null where pictures cannot be decoded or it did
 * not load, and then the deck stays away; a failed one is asked for again next time.
 */
function loadHomeDeckOnce(maxAniso: number): Promise<THREE.Texture | null> {
  homeDeckLoading ??= (async () => {
    try {
      const res = await fetch(vrHomeDeckTexUrl);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${vrHomeDeckTexUrl}`);
      const picture = await pictureTexture(res, maxAniso);
      if (picture) homePropTextures.push(picture);
      return picture;
    } catch (err) {
      console.warn('home: the deck did not load; the furniture stands without it', err);
      homeDeckLoading = null;
      return null;
    }
  })();
  return homeDeckLoading;
}

/** Home's furniture, its pictures and the deck's, the prize and the markers' models: fetched once and kept. */
export function loadHomePropsOnce(maxAniso: number): Promise<HomePropSet | null> {
  void loadHomeDeckOnce(maxAniso);
  if (homePropsLoading) return homePropsLoading;
  void loadPrizeTooth();
  loadHomeMarkerModels(maxAniso);
  homePropsLoading = (async () => {
    const got: THREE.Texture[] = [];
    const fetchOne = (mlp: string, webp: string, aniso: number) =>
      fetchPropPair(mlp, webp, aniso).then((entry) => {
        if (entry.color) got.push(entry.color);
        return entry;
      });
    try {
      const [bench, lamp, plant, shelf] = await settleBatch([
        fetchOne(vrHomeBenchUrl, vrHomeBenchTexUrl, maxAniso),
        fetchOne(vrHomeLampUrl, vrHomeLampTexUrl, maxAniso),
        fetchOne(vrHomePlantUrl, vrHomePlantTexUrl, maxAniso),
        fetchOne(vrTrophyShelfUrl, vrTrophyShelfTexUrl, maxAniso),
      ]);
      homePropTextures.push(...got);
      homePropsSet = { bench, lamp, plant, shelf };
    } catch (err) {
      console.warn('home: room props did not load; continuing with minimal orbital room', err);
      for (const t of got) t.dispose();
      homePropsLoading = null;
    }
    return homePropsSet;
  })();
  return homePropsLoading;
}

/** Their pictures once loaded, to be uploaded before a player can meet them. */
export const homePropPictures = (): readonly THREE.Texture[] => [...homePropTextures, ...homeMarkerPictures()];

interface HomeCard {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly tex: THREE.CanvasTexture;
  readonly wM: number;
  readonly hM: number;
  readonly buttons: Array<{ id: HomeButtonId; x0?: number; x1?: number; y0: number; y1: number; label: string }>;
}

function makeHomeCard(name: string, wM: number, hM: number, pxW: number, pxH: number, aniso: number): HomeCard {
  const canvas = document.createElement('canvas');
  canvas.width = pxW;
  canvas.height = pxH;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = Math.min(4, Math.max(1, aniso));
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    toneMapped: false,
    fog: false,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wM, hM), mat);
  mesh.name = name;
  mesh.renderOrder = 20;
  return { mesh, canvas, ctx, tex, wM, hM, buttons: [] };
}

function makeOwnedMatcap(
  paint: CabPaint,
  kind: MatcapKind,
  color: number,
  opts: { vertexColors?: boolean; map?: THREE.Texture | null } = {},
): THREE.MeshMatcapMaterial {
  const m = new THREE.MeshMatcapMaterial({
    matcap: paint.matcaps[kind],
    color,
    vertexColors: opts.vertexColors ?? false,
    map: opts.map ?? null,
  });
  m.name = `home-paint-${kind}`;
  patchMatcap(m, paint.tint, paint.tintMix);
  return m;
}

function disposeHomeCard(c: HomeCard): void {
  c.mesh.geometry.dispose();
  c.mesh.material.dispose();
  c.tex.dispose();
}

export class HomeWorld {
  private active = false;
  private hasUnfinishedRun = false;
  private scene: THREE.Scene | null = null;
  private readonly anchorGroup = new THREE.Group();
  private readonly globePivot = new THREE.Group();
  /** The Earth and the city pins: the part that turns. */
  private readonly globeSpin = new THREE.Group();
  private sky: PlaceSky | null = null;
  /** How much longer Home stays dark for a sky that is still loading, seconds. */
  private skyWaitSec = 0;
  private hands: PlaceHands | null = null;
  private air: THREE.Mesh | null = null;
  private airRadius = 0;
  private readonly roomGroup = new THREE.Group();
  private readonly sparkleGroup = new THREE.Group();
  private readonly shelfGroup = new THREE.Group();
  private shelfEntries: ShelfEntry[] = [];
  private rushBests: RushBestsMap = {};
  private readonly previewCam = new THREE.PerspectiveCamera(62, 16 / 9, 0.05, 250);

  private ownedGeos: THREE.BufferGeometry[] = [];
  private ownedMats: THREE.Material[] = [];
  private ownedTexs: THREE.Texture[] = [];
  private leftCard: HomeCard | null = null;
  private rightCard: HomeCard | null = null;
  private infoCard: HomeCard | null = null;
  private readonly cardList: HomeCard[] = [];

  private pins: HomePin[] = [];
  private markers: HomeMarkers | null = null;
  private prize: HomePrize | null = null;
  private balloon: HomeBalloon | null = null;
  private selectedIdx = 0;
  private hoveredPinIdx = -1;
  private hoveredBtn: HomeButtonId | null = null;
  private anchorCaptured = false;
  private anchorPos = new THREE.Vector3(0, 1.45, 0);
  private anchorYaw = 0;
  private clockSec = 0;
  private stickCooldown = 0;
  private stickArmed = true;

  private selectForRush(i: number): boolean {
    const changed = this.selectedIdx !== i;
    this.selectedIdx = i;
    if (!changed || !this.deps.onAcidRush || !canPlayAcidRush(this.pins[i].worldId, this.deps.getSave().worlds)) {
      return false;
    }
    this.prevTouchPin = i;
    this.selectBlocked = true;
    this.prevConfirm = true;
    this.acidRushConfirm = false;
    this.infoPainted = false;
    this.paintCards();
    return true;
  }

  /** True while Home is to be kept dark (main.ts, the veil): its sky is on its way, and has not been for long. */
  get awaitsSky(): boolean {
    return this.skyWaitSec > 0;
  }

  /** Prevents a button, trigger, pinch, or stick held while a card or system menu closes from acting on the next frame. */
  guardInput(): void {
    this.selectBlocked = true;
    this.prevConfirm = true;
    this.touchArmed = false;
    this.stickArmed = false;
  }
  private selectBlocked = false;
  private prevTouchPin = -1;
  private touchArmed = false;
  private prevConfirm = false;
  private gen = 0;
  private propsAttached = false;
  private currentDistM = TUNING.homeGlobeDistM.value;
  private lastLeftLang = '';
  private lastLeftHover: HomeButtonId | null = null;
  private lastLeftReplay = false;
  private leftPainted = false;
  private lastRightLang = '';
  private lastRightHover: HomeButtonId | null = null;
  private lastRightUnfinished = false;
  private rightPainted = false;
  private lastInfoLang = '';
  private lastInfoPinIdx = -1;
  private lastInfoHover: HomeButtonId | null = null;
  private lastInfoCompleted = false;
  private lastInfoGrade = '';
  private lastInfoScore = 0;
  private lastInfoFinish: MolarFinish = 'empty';
  private lastInfoRushMode = false;
  private lastInfoRushBest: RushBestsMap[string] | undefined;
  private acidRushConfirm = false;
  private infoPainted = false;

  private readonly invCardMat = new THREE.Matrix4();
  private readonly tmpOrigin = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpPinVec = new THREE.Vector3();
  private readonly centreWorld = new THREE.Vector3();
  private readonly viewerWorld = new THREE.Vector3();
  /** Handed to the markers each frame, written in place. */
  private readonly markerFrame: { -readonly [K in keyof HomeMarkersFrame]: HomeMarkersFrame[K] } = {
    clockSec: 0,
    reducedMotion: false,
    selectedIdx: 0,
    hoveredIdx: -1,
    worldPins: [],
    centre: this.centreWorld,
    viewer: this.viewerWorld,
  };
  private readonly turnFrom = { x: 0, y: 0 };
  private readonly turnTo = { x: 0, y: 0 };
  private turnT = 1;
  private turnedIdx = -1;
  /** The pins a ray or a fingertip may pick: not the ones gone round the back of the globe. */
  private pickable: HomePin[] = [];
  private worldPinsScratch: Array<HomePin & { pos: { x: number; y: number; z: number } }> = [];

  constructor(private readonly deps: HomeWorldDeps) {
    this.anchorGroup.name = 'quest-home-root';
    this.globePivot.name = 'quest-home-globe';
    this.globeSpin.name = 'quest-home-globe-spin';
    this.roomGroup.name = 'quest-home-room';
    this.sparkleGroup.name = 'quest-home-sparkle';
    this.shelfGroup.name = 'quest-home-shelf';
  }

  get isActive(): boolean {
    return this.active;
  }

  get anchorObject(): THREE.Group {
    return this.anchorGroup;
  }

  get activeScene(): THREE.Scene | null {
    return this.active ? this.scene : null;
  }

  get activePreviewCamera(): THREE.PerspectiveCamera {
    return this.previewCam;
  }

  get selectedWorldId(): string {
    return this.pins[this.selectedIdx]?.worldId ?? 'world_1';
  }

  get globeDistanceM(): number {
    return this.currentDistM;
  }

  get pinCount(): number {
    return this.pins.length;
  }

  /** True once the station and rescue models have replaced their stand-ins. */
  get hasMarkerModels(): boolean {
    return this.markers?.modelsShown ?? false;
  }

  get hasRoomProps(): boolean {
    return this.propsAttached;
  }

  /** The balloon as last stepped: whether it is out, its distance from the head, and the seconds since Home opened. */
  get balloonState(): { out: boolean; sec: number; distM: number } {
    const b = this.balloon;
    const out = b !== null && b.object.visible && b.object.scale.x > 0;
    return { out, sec: b?.sec ?? 0, distM: out ? b.object.position.length() : 0 };
  }

  /** Returns the world-space centre of a pin by `worldId` (for tests / `homeRound`). */
  pinWorldCentre(worldId: string): { x: number; y: number; z: number } | null {
    const idx = this.pins.findIndex((p) => p.worldId === worldId);
    if (idx < 0 || !this.active) return null;
    this.anchorGroup.updateMatrixWorld(true);
    const p = this.pins[idx].pos;
    const v = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(this.pinSpace(idx));
    return { x: v.x, y: v.y, z: v.z };
  }

  /** The group a pin belongs to: the cities turn with the globe, the station and the rescue marker do not. */
  private pinSpace(idx: number): THREE.Matrix4 {
    return (this.pins[idx].kind === 'earth' ? this.globeSpin : this.globePivot).matrixWorld;
  }

  /** Starts the globe turning to the selected city, the short way round (`atOnce`: no easing). */
  private aimGlobe(atOnce: boolean): void {
    this.turnedIdx = this.selectedIdx;
    const pin = this.pins[this.selectedIdx];
    if (!pin || pin.kind !== 'earth') return;
    const to = globeTurnFor(pin.latDeg, pin.lonDeg);
    const rot = this.globeSpin.rotation;
    this.turnFrom.x = rot.x;
    this.turnFrom.y = rot.y;
    this.turnTo.x = to.x;
    this.turnTo.y = rot.y + Math.atan2(Math.sin(to.y - rot.y), Math.cos(to.y - rot.y));
    this.turnT = atOnce ? 1 : 0;
    if (atOnce) rot.set(this.turnTo.x, this.turnTo.y, 0);
  }

  private easeGlobe(dt: number, reduced: boolean): void {
    if (this.selectedIdx !== this.turnedIdx) this.aimGlobe(reduced);
    if (this.turnT >= 1) return;
    this.turnT = reduced ? 1 : Math.min(1, this.turnT + dt / GLOBE_TURN_SEC);
    const k = this.turnT * this.turnT * (3 - 2 * this.turnT);
    this.globeSpin.rotation.set(this.turnFrom.x + (this.turnTo.x - this.turnFrom.x) * k, this.turnFrom.y + (this.turnTo.y - this.turnFrom.y) * k, 0);
  }

  private cycleSelection(dir: 1 | -1): void {
    if (this.pins.length > 0) this.selectedIdx = (this.selectedIdx + dir + this.pins.length) % this.pins.length;
  }

  /** Turns the air to face the viewer and fits it to the globe's outline as seen from there. */
  private faceAir(): void {
    if (!this.air) return;
    const d = this.viewerWorld.distanceTo(this.centreWorld);
    const ratio = Math.min(0.9, this.airRadius / Math.max(1e-3, d));
    this.air.scale.setScalar(1 / Math.sqrt(1 - ratio * ratio));
    this.air.lookAt(this.viewerWorld);
  }

  /** Returns the world-space centre of one Home card button (for tests / `homeRound`). */
  cardButtonWorldCentre(id: HomeButtonId): { x: number; y: number; z: number } | null {
    if (!this.active) return null;
    this.anchorGroup.updateMatrixWorld(true);
    for (const card of [this.leftCard, this.rightCard, this.infoCard]) {
      if (!card) continue;
      const b = card.buttons.find((x) => x.id === id);
      if (!b) continue;
      const cy = (b.y0 + b.y1) * 0.5;
      const cx = ((b.x0 ?? 0) + (b.x1 ?? card.canvas.width)) * 0.5;
      const lx = (cx / card.canvas.width - 0.5) * card.wM;
      const ly = (0.5 - cy / card.canvas.height) * card.hM;
      const v = new THREE.Vector3(lx, ly, 0).applyMatrix4(card.mesh.matrixWorld);
      return { x: v.x, y: v.y, z: v.z };
    }
    return null;
  }

  begin(opts: { readonly hasUnfinishedRun: boolean }): boolean {
    this.exit();
    const gen = ++this.gen;
    const scene = new THREE.Scene();
    scene.name = 'quest-home-scene';
    if (!this.deps.place.borrow('home', scene, { far: 250 })) {
      return false;
    }

    this.scene = scene;
    this.hasUnfinishedRun = opts.hasUnfinishedRun;
    this.active = true;
    this.anchorCaptured = false;
    this.clockSec = 0;
    this.stickCooldown = 0;
    // Require release before accepting trigger/pinch or A/X that opened Home.
    this.selectBlocked = true;
    this.prevTouchPin = -1;
    this.touchArmed = false;
    this.prevConfirm = true;
    this.leftPainted = false;
    this.rightPainted = false;
    this.infoPainted = false;
    this.propsAttached = false;
    this.hoveredPinIdx = -1;
    this.hoveredBtn = null;
    this.acidRushConfirm = false;

    this.anchorGroup.traverse((node) => {
      if (node instanceof THREE.InstancedMesh) node.dispose();
    });
    this.anchorGroup.clear();
    this.globePivot.clear();
    this.globeSpin.clear();
    this.roomGroup.clear();
    this.sparkleGroup.clear();
    const radius = TUNING.homeGlobeRadiusM.value;
    this.currentDistM = homeDistanceM(this.deps.getReach());
    this.pins = pinPositions(radius, { x: 0, y: 0, z: 0 });
    this.worldPinsScratch = this.pins.map((p) => ({ ...p, pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z } }));
    this.pickable = [];
    // The city the save says is next, else Toronto; the globe already faces it.
    const worlds = this.deps.getSave().worlds;
    const next = CAMPAIGN_WORLD_IDS.find((id) => !worlds[id]?.completed) ?? 'world_1';
    this.selectedIdx = 0;
    this.globeSpin.rotation.set(0, 0, 0);
    this.aimGlobe(true);
    this.selectedIdx = Math.max(0, this.pins.findIndex((p) => p.worldId === next));
    this.aimGlobe(true);

    // Match gameplayScene's light signature (1 dir + 1 hemi, zero intensity) so Three.js r174
    // reuses the exact same cached shader programs (0 new programs for Home).
    scene.add(new THREE.DirectionalLight(0xffffff, 0));
    scene.add(new THREE.HemisphereLight(0xffffff, 0xffffff, 0));

    // 1. The sky (hidden in passthrough).
    this.sky = createPlaceSky('home');
    this.skyWaitSec = this.sky.settled || this.deps.isPassthrough() ? 0 : HOME_SKY_WAIT_SEC;

    // 2. The Earth, and the air just outside its edge.
    const earth = homeEarth();
    void loadHomeEarth(this.deps.maxAnisotropy);
    setHomeEarthClock(0);
    const globeMesh = new THREE.Mesh(earth.geometry, earth.material);
    globeMesh.name = 'quest-home-earth';
    this.globeSpin.add(globeMesh);
    this.globePivot.add(this.globeSpin);

    const airCanvas = document.createElement('canvas');
    airCanvas.width = 256;
    airCanvas.height = 256;
    paintAtmosphere(airCanvas, 1 / AIR_SPREAD);
    const airTex = new THREE.CanvasTexture(airCanvas);
    airTex.colorSpace = THREE.SRGBColorSpace;
    // The cards' flags, so their program draws it.
    const airMat = new THREE.MeshBasicMaterial({ map: airTex, transparent: true, toneMapped: false, fog: false, depthWrite: false, blending: THREE.AdditiveBlending });
    const airGeo = new THREE.PlaneGeometry(2 * radius * AIR_SPREAD, 2 * radius * AIR_SPREAD);
    this.air = new THREE.Mesh(airGeo, airMat);
    this.air.name = 'quest-home-air';
    this.air.renderOrder = 1;
    this.airRadius = radius;
    this.globePivot.add(this.air);
    this.ownedGeos.push(airGeo);
    this.ownedMats.push(airMat);
    this.ownedTexs.push(airTex);

    // 3. The markers: city pins on the globe, the station and the rescue molar beside it (all >= 7 cm apart).
    this.markers = createHomeMarkers({
      pins: this.pins,
      paint: this.deps.paint,
      spin: this.globeSpin,
      still: this.globePivot,
      root: this.anchorGroup,
      maxAnisotropy: this.deps.maxAnisotropy ?? 4,
    });

    // 4. The Starlight Sparkle above the globe: the tooth, and a star round its crown for each finished city.
    this.prize = createHomePrize(this.deps.paint, sparkleLit(this.deps.getFinishes()));
    this.sparkleGroup.add(this.prize.group);
    // Now and then a tooth drifts past in a balloon, out beyond the deck; with its hat by today's date.
    const today = new Date();
    this.balloon = createHomeBalloon(this.deps.paint, homeBalloonHat(today.getMonth() + 1, today.getDate()));

    // 4b. I1 trophy shelf stars on the rear shelf (1 InstancedMesh, 0 new shader programs).
    this.shelfGroup.clear();
    this.shelfEntries = buildShelf(this.deps.getSave(), loadShelfTimes(this.deps.getShelfStorage?.()));
    this.rushBests = loadRushBests(this.deps.getShelfStorage?.());
    const shelfStars = createShelfStars(this.shelfEntries, (SHELF_DISHES.apart * HOME_FURNITURE.vr_trophy_shelf.scale) / SHELF_DISHES.starScale);
    this.shelfGroup.add(shelfStars);
    this.layDeck(this.anchorPos.y);
    this.ownedGeos.push(shelfStars.geometry);
    this.ownedMats.push(shelfStars.material as THREE.Material);

    // 5. Three interactive CanvasTexture cards (left: Settings/Replay, right: Results/Continue, centre: Pin readout/Travel).
    const aniso = this.deps.maxAnisotropy ?? 4;
    this.leftCard = makeHomeCard('quest-home-left-card', SIDE_CARD.wM, SIDE_CARD.hM, 512, 392, aniso);
    this.rightCard = makeHomeCard('quest-home-right-card', SIDE_CARD.wM, SIDE_CARD.hM, 512, 392, aniso);
    this.infoCard = makeHomeCard('quest-home-info-card', INFO_CARD.wM, INFO_CARD.hM, INFO_CARD.w, INFO_CARD.h, aniso);
    this.cardList.length = 0;
    this.cardList.push(this.leftCard, this.rightCard, this.infoCard);

    this.anchorGroup.add(this.sky.group, this.roomGroup, this.globePivot, this.sparkleGroup, this.shelfGroup, this.balloon.object, this.leftCard.mesh, this.rightCard.mesh, this.infoCard.mesh);
    this.hands = createPlaceHands(this.deps.paint);
    scene.add(this.anchorGroup, this.hands.group);
    this.layoutForReach(this.currentDistM);
    this.paintCards();

    // 6. Async load Meshy 7.5 room props (non-blocking, graceful fallback, 0 new shader programs).
    void loadHomePropsOnce(aniso).then((set) => {
      if (!set || gen !== this.gen || !this.active || !this.scene) return;
      this.attachRoomProps(set);
    });
    void loadHomeDeckOnce(aniso).then((picture) => {
      if (!picture || gen !== this.gen || !this.active || !this.scene) return;
      this.showProp('quest-home-deck', buildHomeDeckGeometry(), this.litPaint(deckMatcap(), picture));
    });
    return true;
  }

  private showProp(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, at?: DeckPlacement): void {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    if (at) {
      mesh.position.set(...at.pos);
      mesh.rotation.y = at.yaw;
      mesh.scale.setScalar(at.scale);
    }
    this.roomGroup.add(mesh);
    this.ownedGeos.push(geo);
    this.ownedMats.push(mat);
  }

  /** The furniture's own paint with another light on it, so its program draws these too. */
  private litPaint(light: THREE.DataTexture, map: THREE.Texture): THREE.MeshMatcapMaterial {
    const mat = makeOwnedMatcap(this.deps.paint, 'satin', 0xffffff, { vertexColors: true, map });
    mat.matcap = light;
    this.ownedTexs.push(light);
    return mat;
  }

  private attachRoomProps(set: HomePropSet): void {
    if (this.propsAttached) return;
    const lamp = buildPropGeo(set.lamp.mesh);
    const ball = takeLampBall(lamp);
    const models = { vr_home_bench: set.bench, vr_home_lamp: set.lamp, vr_home_plant: set.plant, vr_trophy_shelf: set.shelf } as const;
    for (const name of Object.keys(HOME_FURNITURE) as Array<keyof typeof HOME_FURNITURE>) {
      const { mesh, color } = models[name];
      const mat = makeOwnedMatcap(this.deps.paint, 'satin', 0xffffff, { vertexColors: true, ...(color ? { map: color } : {}) });
      this.showProp(`quest-home-prop-${name}`, name === 'vr_home_lamp' ? lamp : buildPropGeo(mesh), mat, HOME_FURNITURE[name]);
    }
    this.showProp('quest-home-lamp-ball', ball, this.litPaint(lampMatcap(), WHITE_MAP), HOME_FURNITURE.vr_home_lamp);
    const lights = deckLights();
    this.ownedTexs.push(lights.texture);
    this.showProp('quest-home-deck-lights', lights.geometry, lightMaterial(lights.texture));
    this.propsAttached = true;
  }

  /** Puts the deck and all that stands on it under a head at this height above the real floor. */
  private layDeck(headM: number): void {
    const y = -THREE.MathUtils.clamp(headM, DECK_BELOW_HEAD_M.min, DECK_BELOW_HEAD_M.max);
    const shelf = HOME_FURNITURE.vr_trophy_shelf;
    this.roomGroup.position.set(0, y, 0);
    this.shelfGroup.position.set(shelf.pos[0], y + shelf.pos[1] + SHELF_DISHES.y * shelf.scale, shelf.pos[2]);
    this.shelfGroup.rotation.y = shelf.yaw;
    this.shelfGroup.scale.setScalar(SHELF_DISHES.starScale);
  }

  private layoutForReach(distM: number): void {
    this.globePivot.position.set(0, -0.05, -distM);
    this.sparkleGroup.position.set(0, TUNING.homeGlobeRadiusM.value + HOME_SPARKLE_LIFT_M, -distM - 0.02);
    // Farther round only when a nearer globe would cover their inner edge.
    const turn = Math.max(SIDE_CARD.turnRad, Math.asin(TUNING.homeGlobeRadiusM.value / distM) + Math.asin(SIDE_CARD.wM / 2 / SIDE_CARD.distM) + SIDE_CARD.clearRad);
    for (const [card, side] of [[this.leftCard, -1], [this.rightCard, 1]] as const) {
      card?.mesh.position.set(side * Math.sin(turn) * SIDE_CARD.distM, SIDE_CARD.y, -Math.cos(turn) * SIDE_CARD.distM);
      card?.mesh.rotation.set(0, -side * turn, 0);
    }
    if (this.infoCard) {
      // As high as the globe allows: its lower edge would hide the card's upper one.
      this.infoCard.mesh.position.set(0, -TUNING.homeGlobeRadiusM.value - 0.148, -distM + 0.14);
      this.infoCard.mesh.rotation.set(-0.22, 0, 0);
    }
  }

  recenter(viewer: { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number } | null): void {
    if (!viewer) return;
    this.anchorPos.set(viewer.x, viewer.y, viewer.z);
    this.anchorYaw = viewer.yaw;
    this.anchorCaptured = true;
    this.anchorGroup.position.copy(this.anchorPos);
    this.anchorGroup.rotation.set(0, this.anchorYaw, 0);
    this.layDeck(viewer.y);
    this.anchorGroup.updateMatrixWorld(true);
    setHomeEarthSun(this.anchorYaw);
  }

  /** The gloves, once a frame, under an open card too. */
  stepHands(dt: number, left: PrologueHandPose | null, right: PrologueHandPose | null): void {
    this.hands?.step(dt, left, right, this.deps.isPassthrough(), 1, this.deps.isReducedMotion());
  }

  step(ctx: HomeStepContext): boolean {
    if (!this.active || !this.scene) return false;
    if (!this.anchorCaptured) {
      if (ctx.presenting && ctx.viewer) {
        this.recenter(ctx.viewer);
      } else {
        this.recenter({ x: 0, y: 1.45, z: 0, yaw: 0 });
      }
    }

    const dist = homeDistanceM(this.deps.getReach());
    if (Math.abs(dist - this.currentDistM) > 1e-4) {
      this.currentDistM = dist;
      this.layoutForReach(dist);
    }

    const reduced = this.deps.isReducedMotion();
    const passthrough = this.deps.isPassthrough();
    this.roomGroup.visible = !passthrough;
    // The shelf's stars go with the shelf model: they would hang alone in the real room.
    this.shelfGroup.visible = !passthrough;
    if (this.sky) this.sky.group.visible = !passthrough;
    if (!reduced) {
      this.clockSec += Math.min(0.05, Math.max(0, ctx.dt));
      this.prize?.step(this.clockSec);
      this.sparkleGroup.position.y = TUNING.homeGlobeRadiusM.value + HOME_SPARKLE_LIFT_M + Math.sin(this.clockSec * 1.6) * 0.012;
      setHomeEarthClock(this.clockSec);
    }
    if (this.awaitsSky) {
      const here = this.sky?.settled ?? true;
      // One that came while all was dark is there at once, without its fade.
      if (here) this.sky?.finish();
      this.skyWaitSec = here ? 0 : Math.max(0, this.skyWaitSec - Math.max(0, ctx.dt));
      // Nothing can be seen yet, so nothing can be pressed.
      this.guardInput();
    }
    this.sky?.update(this.clockSec, reduced);
    this.balloon?.step(ctx.dt, reduced, passthrough || this.awaitsSky);

    // Stick left/right cycles city selection cleanly.
    this.stickCooldown = Math.max(0, this.stickCooldown - Math.max(0, ctx.dt));
    if (Math.abs(ctx.stickX) <= 0.6) this.stickArmed = true;
    if (this.stickArmed && Math.abs(ctx.stickX) > 0.6 && this.stickCooldown <= 0 && this.pins.length > 0) {
      this.cycleSelection(ctx.stickX > 0 ? 1 : -1);
      this.stickCooldown = 0.26;
      if (ctx.presenting) this.deps.pulseUiTap();
    }

    this.easeGlobe(Math.min(0.05, Math.max(0, ctx.dt)), reduced);

    // Transform pins into world space for ray picking and direct fingertip touch (zero per-frame allocs).
    this.anchorGroup.updateMatrixWorld(true);
    this.centreWorld.setFromMatrixPosition(this.globePivot.matrixWorld);
    if (ctx.viewer) this.viewerWorld.set(ctx.viewer.x, ctx.viewer.y, ctx.viewer.z);
    else this.viewerWorld.copy(this.anchorPos);
    this.faceAir();
    const worldPins = this.worldPinsScratch;
    for (let i = 0; i < this.pins.length; i++) {
      const p = this.pins[i];
      this.tmpPinVec.set(p.pos.x, p.pos.y, p.pos.z).applyMatrix4(this.pinSpace(i));
      worldPins[i].pos.x = this.tmpPinVec.x;
      worldPins[i].pos.y = this.tmpPinVec.y;
      worldPins[i].pos.z = this.tmpPinVec.z;
    }
    const pickable = this.pickable;
    pickable.length = 0;
    for (let i = 0; i < worldPins.length; i++) {
      if (worldPins[i].kind !== 'earth' || pinFacesViewer(worldPins[i].pos, this.centreWorld, this.viewerWorld)) pickable.push(worldPins[i]);
    }

    // While pointing, show the first hit. On an action, test only its source, even if
    // another ray hits first or the pressing hand is aiming at empty space.
    const selectRising = ctx.selectPressed && !this.selectBlocked && ctx.actionRay !== null;
    if (!ctx.selectPressed) this.selectBlocked = false;
    const confirmRising = ctx.confirmPressed && !this.prevConfirm && !ctx.selectPressed && ctx.actionRay !== null;
    this.prevConfirm = ctx.confirmPressed;
    const acting = selectRising || confirmRising;
    let hoveredPin = -1;
    let hoveredBtn: HomeButtonId | null = null;
    for (const ray of ctx.rays) {
      if (acting && ray !== ctx.actionRay) continue;
      const hitBtn = this.hitTestCards(ray);
      if (hitBtn) {
        hoveredBtn = hitBtn;
        break;
      }
      const hitPin = pickPin(ray.origin, ray.direction, pickable, TUNING.homePinHitRadiusM.value);
      if (hitPin) {
        hoveredPin = (worldPins as readonly HomePin[]).indexOf(hitPin);
        break;
      }
    }
    this.hoveredPinIdx = hoveredPin;
    this.hoveredBtn = hoveredBtn;

    // Direct fingertip touch on a pin selects & enters that city.
    let touchedPinIdx = -1;
    for (const tip of ctx.handTips) {
      const tp = touchPin(tip, pickable, TUNING.homePinHitRadiusM.value * 1.25);
      if (tp) {
        touchedPinIdx = (worldPins as readonly HomePin[]).indexOf(tp);
        break;
      }
    }
    // A turning globe must not sweep a pin through a resting fingertip.
    if (this.turnT < 1) this.touchArmed = false;
    if (!this.touchArmed) {
      if (touchedPinIdx < 0) this.touchArmed = true;
    } else if (touchedPinIdx >= 0 && touchedPinIdx !== this.prevTouchPin) {
      if (this.selectForRush(touchedPinIdx)) return true;
      this.prevTouchPin = touchedPinIdx;
      if (ctx.presenting) this.deps.pulseUiTap();
      this.deps.onTravel(this.pins[touchedPinIdx].worldId);
      return true;
    }
    this.prevTouchPin = touchedPinIdx;

    if (acting) {
      if (hoveredBtn) {
        if (ctx.presenting) this.deps.pulseUiTap();
        this.activateButton(hoveredBtn);
        return true;
      }
      if (hoveredPin >= 0) {
        if (this.selectForRush(hoveredPin)) return true;
        if (ctx.presenting) this.deps.pulseUiTap();
        this.deps.onTravel(this.pins[hoveredPin].worldId);
        return true;
      }
      // A/X also deliberately confirms the displayed selection with the ray off target.
      if (confirmRising) {
        if (ctx.presenting) this.deps.pulseUiTap();
        this.activateButton('travel');
        return true;
      }
    }

    const frame = this.markerFrame;
    frame.clockSec = this.clockSec;
    frame.reducedMotion = reduced;
    frame.selectedIdx = this.selectedIdx;
    frame.hoveredIdx = this.hoveredPinIdx;
    frame.worldPins = worldPins;
    this.markers?.update(frame);

    this.paintCards();

    if (!ctx.presenting) {
      this.previewCam.aspect = Math.max(0.5, window.innerWidth / Math.max(1, window.innerHeight));
      this.previewCam.updateProjectionMatrix();
      this.previewCam.position.copy(this.anchorPos);
      this.previewCam.rotation.set(0, this.anchorYaw, 0);
      this.previewCam.updateMatrixWorld(true);
    }
    return true;
  }

  private activateButton(id: HomeButtonId): void {
    // Hit tests use the painted card. The stick may have changed the selection
    // earlier this frame, or an erase may have revoked the city's completion.
    if (id === 'travel' || id === 'acidRush' || id === 'acidRushStart') {
      if (this.lastInfoPinIdx !== this.selectedIdx ||
          (id !== 'travel' && !canPlayAcidRush(this.selectedWorldId, this.deps.getSave().worlds)) ||
          (id === 'acidRushStart' && !this.acidRushConfirm)) {
        this.acidRushConfirm = false;
        this.infoPainted = false;
        this.paintCards();
        return;
      }
    }
    switch (id) {
      case 'prev':
        this.cycleSelection(-1);
        break;
      case 'next':
        this.cycleSelection(1);
        break;
      case 'travel':
        this.deps.onTravel(this.selectedWorldId);
        break;
      case 'settings':
        this.deps.onOpenSettings();
        break;
      case 'results':
        this.deps.onOpenResults();
        break;
      case 'continue':
        this.deps.onContinue();
        break;
      case 'replay':
        this.deps.onReplayIntro?.();
        break;
      case 'acidRush':
        this.acidRushConfirm = true;
        this.infoPainted = false;
        break;
      case 'acidRushBack':
        this.acidRushConfirm = false;
        this.infoPainted = false;
        break;
      case 'acidRushStart':
        this.acidRushConfirm = false;
        this.deps.onAcidRush?.(this.selectedWorldId);
        break;
    }
  }

  /** J1: Returns true if a world-space ray intersects any Home card button or city pin. */
  hitTestTarget(ray: {
    readonly origin: { readonly x: number; readonly y: number; readonly z: number };
    readonly direction: { readonly x: number; readonly y: number; readonly z: number };
  }): boolean {
    if (this.hitTestCards(ray) !== null) return true;
    return pickPin(ray.origin, ray.direction, this.pickable, TUNING.homePinHitRadiusM.value) !== null;
  }

  private hitTestCards(ray: {
    readonly origin: { readonly x: number; readonly y: number; readonly z: number };
    readonly direction: { readonly x: number; readonly y: number; readonly z: number };
  }): HomeButtonId | null {
    for (let i = 0; i < this.cardList.length; i++) {
      const card = this.cardList[i];
      this.invCardMat.copy(card.mesh.matrixWorld).invert();
      this.tmpOrigin.set(ray.origin.x, ray.origin.y, ray.origin.z).applyMatrix4(this.invCardMat);
      this.tmpDir.set(ray.direction.x, ray.direction.y, ray.direction.z);
      if (this.tmpDir.length() < 1e-6) continue;
      this.tmpDir.transformDirection(this.invCardMat);
      if (Math.abs(this.tmpDir.z) < 1e-6) continue;
      const t = -this.tmpOrigin.z / this.tmpDir.z;
      if (t < 0) continue;
      const lx = this.tmpOrigin.x + this.tmpDir.x * t;
      const ly = this.tmpOrigin.y + this.tmpDir.y * t;
      const cx = (lx / card.wM + 0.5) * card.canvas.width;
      const cy = (0.5 - ly / card.hM) * card.canvas.height;
      if (cx < 0 || cx > card.canvas.width || cy < 0 || cy > card.canvas.height) continue;
      for (const b of card.buttons) {
        const bx0 = b.x0 ?? 0;
        const bx1 = b.x1 ?? card.canvas.width;
        if (cx >= bx0 && cx <= bx1 && cy >= b.y0 && cy <= b.y1) return b.id;
      }
    }
    return null;
  }

  private paintCards(): void {
    const lang = vrTextKey();
    const save = this.deps.getSave();
    const pinIdx = this.hoveredPinIdx >= 0 ? this.hoveredPinIdx : this.selectedIdx;
    const pin = this.pins[pinIdx] ?? this.pins[0];
    const rec = pin ? save.worlds[pin.worldId] : undefined;
    const campIdx = pin ? CAMPAIGN_WORLD_IDS.indexOf(pin.worldId) : -1;
    const entry = campIdx >= 0 ? this.shelfEntries[campIdx] : undefined;
    const finish: MolarFinish = entry?.finish ?? 'empty';

    // Left card: Settings + Replay Intro (when H3 is wired).
    if (this.leftCard) {
      const hasReplay = Boolean(this.deps.onReplayIntro);
      if (!this.leftPainted || lang !== this.lastLeftLang || this.hoveredBtn !== this.lastLeftHover || hasReplay !== this.lastLeftReplay) {
        this.leftPainted = true;
        this.lastLeftLang = lang;
        this.lastLeftHover = this.hoveredBtn;
        this.lastLeftReplay = hasReplay;
        const btns: HomeCard['buttons'] = [{ id: 'settings', y0: 112, y1: 214, label: vrT('Settings') }];
        if (hasReplay) btns.push({ id: 'replay', y0: 238, y1: 340, label: vrT('Replay intro') });
        this.drawCard(this.leftCard, vrT('Home'), btns, '#38bdf8');
      }
    }

    // Right card: Results/Cities + Continue when unfinished run exists.
    if (this.rightCard) {
      if (!this.rightPainted || lang !== this.lastRightLang || this.hoveredBtn !== this.lastRightHover || this.hasUnfinishedRun !== this.lastRightUnfinished) {
        this.rightPainted = true;
        this.lastRightLang = lang;
        this.lastRightHover = this.hoveredBtn;
        this.lastRightUnfinished = this.hasUnfinishedRun;
        const btns: HomeCard['buttons'] = [{ id: 'results', y0: 112, y1: 214, label: vrT('All cities') }];
        if (this.hasUnfinishedRun) btns.push({ id: 'continue', y0: 238, y1: 340, label: vrT('Continue') });
        this.drawCard(this.rightCard, vrT('Your progress'), btns, '#5eead4');
      }
    }

    // Centre info card under globe: selected/hovered city + best + Travel (+ Acid Rush on finished campaign cities).
    if (this.infoCard && pin) {
      if (pinIdx !== this.lastInfoPinIdx && this.acidRushConfirm) {
        this.acidRushConfirm = false;
      }
      const completed = Boolean(rec?.completed);
      const bestGrade = completed && entry ? vrT(entry.gradeLabel) : '—';
      const bestScore = rec?.bestScore ?? 0;
      const offerRush = Boolean(this.deps.onAcidRush) && canPlayAcidRush(pin.worldId, save.worlds);
      const rushMode = this.acidRushConfirm && offerRush;
      if (this.acidRushConfirm && !offerRush) this.acidRushConfirm = false;
      const rushBestEntry = offerRush ? this.rushBests[pin.worldId] : undefined;
      const rushBestKey = rushBestEntry;
      if (
        !this.infoPainted ||
        lang !== this.lastInfoLang ||
        pinIdx !== this.lastInfoPinIdx ||
        this.hoveredBtn !== this.lastInfoHover ||
        completed !== this.lastInfoCompleted ||
        bestGrade !== this.lastInfoGrade ||
        bestScore !== this.lastInfoScore ||
        finish !== this.lastInfoFinish ||
        rushMode !== this.lastInfoRushMode ||
        rushBestKey !== this.lastInfoRushBest
      ) {
        this.infoPainted = true;
        this.lastInfoLang = lang;
        this.lastInfoPinIdx = pinIdx;
        this.lastInfoHover = this.hoveredBtn;
        this.lastInfoCompleted = completed;
        this.lastInfoGrade = bestGrade;
        this.lastInfoScore = bestScore;
        this.lastInfoFinish = finish;
        this.lastInfoRushMode = rushMode;
        this.lastInfoRushBest = rushBestKey;
        const c = this.infoCard;
        c.buttons.length = 0;
        const g = c.ctx;
        const H = c.canvas.height;
        g.clearRect(0, 0, c.canvas.width, H);
        roundRect(g, 6, 6, c.canvas.width - 12, H - 12, 28);
        g.fillStyle = 'rgba(7, 17, 34, 0.92)';
        g.fill();
        g.lineWidth = 4;
        g.strokeStyle = rushMode ? '#f59e0b' : pin.accentHex;
        g.stroke();

        g.textAlign = 'center';
        g.textBaseline = 'middle';
        this.drawStepButton(c, 'prev', '‹', 12);
        this.drawStepButton(c, 'next', '›', c.canvas.width - INFO_CARD.strip + 4);
        // Everything else is laid out in the middle; a button's hit box is shifted with it.
        const W = INFO_CARD.inner;
        const dx = INFO_CARD.strip;
        g.save();
        g.translate(dx, 0);
        if (rushMode) {
          const rules = acidRushRules();
          g.fillStyle = '#fde68a';
          g.font = `800 32px ${PANEL_FONT}`;
          const rushHeader = rushBestEntry
            ? `${vrT('Acid Rush')} — ${vrT(pin.cityName)} • ${Math.floor(rushBestEntry.bestTimeSec / 60)}:${String(Math.floor(rushBestEntry.bestTimeSec % 60)).padStart(2, '0')}`
            : `${vrT('Acid Rush')} — ${vrT(pin.cityName)}`;
          g.fillText(rushHeader, W * 0.5, 48, W - 64);
          g.fillStyle = '#e2e8f0';
          g.font = `600 22px ${PANEL_FONT}`;
          g.fillText(rules[0], W * 0.5, 94, W - 64);
          g.fillText(rules[1], W * 0.5, 126, W - 64);
          g.fillText(rules[2], W * 0.5, 158, W - 64);
          const y0 = 196;
          const y1 = 286;
          const backHot = this.hoveredBtn === 'acidRushBack';
          roundRect(g, 36, y0, 224, y1 - y0, 22);
          g.fillStyle = backHot ? '#334155' : '#1e293b';
          g.fill();
          g.lineWidth = backHot ? 5 : 3;
          g.strokeStyle = backHot ? '#cbd5e1' : '#64748b';
          g.stroke();
          g.fillStyle = '#f8fafc';
          g.font = `700 30px ${PANEL_FONT}`;
          g.fillText(vrT('Back'), 148, (y0 + y1) * 0.5, 196);
          c.buttons.push({ id: 'acidRushBack', x0: dx + 36, x1: dx + 260, y0, y1, label: vrT('Back') });

          const goHot = this.hoveredBtn === 'acidRushStart';
          roundRect(g, 280, y0, 324, y1 - y0, 22);
          g.fillStyle = goHot ? '#d97706' : '#b45309';
          g.fill();
          g.lineWidth = goHot ? 5 : 3;
          g.strokeStyle = goHot ? '#fef08a' : '#f59e0b';
          g.stroke();
          g.fillStyle = '#ffffff';
          g.font = `800 30px ${PANEL_FONT}`;
          g.fillText(vrT('Start Acid Rush'), 442, (y0 + y1) * 0.5, 296);
          c.buttons.push({ id: 'acidRushStart', x0: dx + 280, x1: dx + 604, y0, y1, label: vrT('Start Acid Rush') });
        } else {
          const scoreText = bestScore > 0 ? `${bestScore}` : '—';
          const finishText =
            finish === 'pristine'
              ? vrT('Pristine')
              : finish === 'polished'
                ? vrT('Polished')
                : finish === 'clean'
                  ? vrT('Clean')
                  : vrT('Not played yet');
          const sub =
            campIdx < 0
              ? ''
              : `${bestGrade} • ${scoreText} • ${entry?.timeText ?? '–'} • ${finishText}`;
          g.fillStyle = '#f8fafc';
          g.font = `800 44px ${PANEL_FONT}`;
          g.fillText(vrT(pin.cityName), W * 0.5, 46, W - 64);

          // The buttons come before the record: the card's foot lies below the first look.
          g.fillStyle = '#cbd5e1';
          g.font = `600 32px ${PANEL_FONT}`;
          g.fillText(sub, W * 0.5, 240, W - 64);

          const y0 = 80;
          const y1 = 176;
          if (offerRush) {
            const hot = this.hoveredBtn === 'travel';
            roundRect(g, 36, y0, 276, y1 - y0, 22);
            g.fillStyle = hot ? '#0284c7' : '#0369a1';
            g.fill();
            g.lineWidth = hot ? 5 : 3;
            g.strokeStyle = hot ? '#bae6fd' : '#38bdf8';
            g.stroke();
            g.fillStyle = '#ffffff';
            g.font = `800 32px ${PANEL_FONT}`;
            g.fillText(vrT('Travel'), 174, (y0 + y1) * 0.5, 248);
            c.buttons.push({ id: 'travel', x0: dx + 36, x1: dx + 312, y0, y1, label: vrT('Travel') });

            const rushHot = this.hoveredBtn === 'acidRush';
            roundRect(g, 328, y0, 276, y1 - y0, 22);
            g.fillStyle = rushHot ? '#b45309' : '#78350f';
            g.fill();
            g.lineWidth = rushHot ? 5 : 3;
            g.strokeStyle = rushHot ? '#fef08a' : '#f59e0b';
            g.stroke();
            g.fillStyle = '#fffbeb';
            g.font = `800 30px ${PANEL_FONT}`;
            g.fillText(vrT('Acid Rush'), 466, (y0 + y1) * 0.5, 248);
            c.buttons.push({ id: 'acidRush', x0: dx + 328, x1: dx + 604, y0, y1, label: vrT('Acid Rush') });
          } else {
            const hot = this.hoveredBtn === 'travel';
            roundRect(g, 48, y0, W - 96, y1 - y0, 22);
            g.fillStyle = hot ? '#0284c7' : '#0369a1';
            g.fill();
            g.lineWidth = hot ? 5 : 3;
            g.strokeStyle = hot ? '#bae6fd' : '#38bdf8';
            g.stroke();
            g.fillStyle = '#ffffff';
            g.font = `800 36px ${PANEL_FONT}`;
            g.fillText(vrT('Travel'), W * 0.5, (y0 + y1) * 0.5, W - 128);
            c.buttons.push({ id: 'travel', x0: dx + 48, x1: dx + W - 48, y0, y1, label: vrT('Travel') });
          }
        }
        g.restore();
        c.tex.needsUpdate = true;
      }
    }
  }

  /** One of the info card's side buttons, which change the selected city as the stick does. */
  private drawStepButton(card: HomeCard, id: 'prev' | 'next', symbol: string, x: number): void {
    const g = card.ctx;
    const hot = this.hoveredBtn === id;
    const w = INFO_CARD.strip - 16;
    const y0 = 24;
    const y1 = card.canvas.height - 24;
    roundRect(g, x, y0, w, y1 - y0, 20);
    g.fillStyle = hot ? 'rgba(14, 116, 144, 0.94)' : 'rgba(15, 32, 58, 0.95)';
    g.fill();
    g.lineWidth = hot ? 4 : 2;
    g.strokeStyle = hot ? '#bae6fd' : 'rgba(148, 163, 184, 0.55)';
    g.stroke();
    g.fillStyle = '#f8fafc';
    g.font = `800 72px ${PANEL_FONT}`;
    g.fillText(symbol, x + w / 2, (y0 + y1) / 2);
    card.buttons.push({ id, x0: x - 4, x1: x + w + 4, y0, y1, label: symbol });
  }

  private drawCard(card: HomeCard, title: string, btns: HomeCard['buttons'], accent: string): void {
    card.buttons.length = 0;
    const g = card.ctx;
    const W = card.canvas.width;
    const H = card.canvas.height;
    g.clearRect(0, 0, W, H);
    roundRect(g, 6, 6, W - 12, H - 12, 28);
    g.fillStyle = 'rgba(7, 17, 34, 0.9)';
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = accent;
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#f8fafc';
    g.font = `800 38px ${PANEL_FONT}`;
    g.fillText(title, W * 0.5, 58, W - 48);

    for (const b of btns) {
      const hot = this.hoveredBtn === b.id;
      roundRect(g, 36, b.y0, W - 72, b.y1 - b.y0, 20);
      g.fillStyle = hot ? 'rgba(14, 116, 144, 0.94)' : 'rgba(15, 32, 58, 0.95)';
      g.fill();
      g.lineWidth = hot ? 4 : 2;
      g.strokeStyle = hot ? '#bae6fd' : 'rgba(148, 163, 184, 0.55)';
      g.stroke();
      g.fillStyle = '#f8fafc';
      g.font = `700 32px ${PANEL_FONT}`;
      g.fillText(b.label, W * 0.5, (b.y0 + b.y1) * 0.5, W - 96);
      card.buttons.push(b);
    }
    card.tex.needsUpdate = true;
  }

  exit(): void {
    this.gen++;
    if (!this.active && !this.scene) return;
    this.active = false;
    this.propsAttached = false;
    this.deps.place.giveBack('home');
    // Out before the traverse below, which would release the kept sky's instance buffers.
    this.sky?.dispose();
    this.sky = null;
    this.skyWaitSec = 0;
    this.hands?.dispose();
    this.hands = null;
    this.anchorGroup.traverse((node) => {
      if (node instanceof THREE.InstancedMesh) node.dispose();
    });
    this.anchorGroup.clear();
    this.globePivot.clear();
    this.globeSpin.clear();
    this.roomGroup.clear();
    this.sparkleGroup.clear();
    this.shelfGroup.clear();
    this.air = null;
    this.markers?.dispose();
    this.markers = null;
    this.prize?.dispose();
    this.prize = null;
    this.balloon?.dispose();
    this.balloon = null;
    this.pickable = [];
    this.shelfEntries = [];
    this.rushBests = {};
    this.worldPinsScratch = [];
    this.cardList.length = 0;
    if (this.leftCard) {
      disposeHomeCard(this.leftCard);
      this.leftCard = null;
    }
    if (this.rightCard) {
      disposeHomeCard(this.rightCard);
      this.rightCard = null;
    }
    if (this.infoCard) {
      disposeHomeCard(this.infoCard);
      this.infoCard = null;
    }
    for (const g of this.ownedGeos) g.dispose();
    this.ownedGeos = [];
    for (const m of this.ownedMats) m.dispose();
    this.ownedMats = [];
    for (const t of this.ownedTexs) t.dispose();
    this.ownedTexs = [];
    this.scene?.clear();
    this.scene = null;
  }
}

/** Disposes singleton-cached Home prop textures (tests / shutdown). */
export function disposeHomePropTextures(): void {
  for (const t of homePropTextures) t.dispose();
  homePropTextures.length = 0;
  homePropsSet = null;
  homePropsLoading = null;
  homeDeckLoading = null;
  disposeHomeMarkerModels();
}
