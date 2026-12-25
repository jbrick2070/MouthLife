// H3: The crystal — interactive 4-beat cosmic prologue in VR where the enamel crystal floats within reach.
// Grab, turn, and pass it between hands; Beat 2 reveals the 5 Mohs hardness samples (`vr_sample_{gold,iron,quartz}`
// plus procedural enamel & diamond). Next (Finish on beat 4) and Skip are always in view.
// Reuses gameplayScene's zero-intensity light signature, default fog:true basic mats, and standalone patchMatcap
// so it adds 0 shader programs (programs === 54) and 0 materials retained in CabPaint.

import * as THREE from 'three';
import vrSampleGoldUrl from '../assets/vr/vr_sample_gold.mlp?url';
import vrSampleGoldTexUrl from '../assets/vr/vr_sample_gold.webp?url';
import vrSampleIronUrl from '../assets/vr/vr_sample_iron.mlp?url';
import vrSampleIronTexUrl from '../assets/vr/vr_sample_iron.webp?url';
import vrSampleQuartzUrl from '../assets/vr/vr_sample_quartz.mlp?url';
import vrSampleQuartzTexUrl from '../assets/vr/vr_sample_quartz.webp?url';
import { patchMatcap, type CabPaint, type MatcapKind } from '../cockpit/cabMaterials';
import { HOLD_SEAT } from '../cockpit/gloveFingers';
import type { ReachPref } from '../comfortPrefs';
import { vrT, vrTextKey } from '../i18n/vrText';
import { canvasTextMeasure } from '../panel/uiKit';
import { PANEL_FONT, roundRect } from '../panel/WorldPanel';
import { decodeProp, type PropMesh } from '../stage/propAssets';
import { WHITE_MAP } from '../stage/streetProps';
import { TUNING } from '../tuning';
import { reachDistanceM } from './homeLayout';
import type { PlaceSession } from './PlaceSession';
import { buildCutDiamondGeometry } from './cutDiamond';
import { buildEnamelCrystal, buildEnamelRodGeometry, gemMaterial, type EnamelCrystal } from './enamelCrystal';
import { OpeningShot, type OpeningLook } from './openingShot';
import { createPlaceHands, type PlaceHands } from './placeHands';
import { createPlaceSky, type PlaceSky } from './placeSky';
import { layoutStoryCard, STORY_CARD, type StoryText } from './storyCard';
import {
  PROLOGUE_SAMPLES,
  PrologueCrystalGrab,
  nextBeat,
  prologueBeats,
  samplePositions,
  type HandSide,
  type PrologueBeat,
  type Vec3Plain,
} from './prologueModel';

export type PrologueButtonId = 'next' | 'skip';

export interface PrologueHandPose {
  readonly pos: { readonly x: number; readonly y: number; readonly z: number };
  /** Between a pinching hand's fingertips: it can take the crystal too. */
  readonly reach?: Vec3Plain | null;
  /** True for a tracked hand, false for a controller: the two sit differently, so a change takes the crystal afresh. */
  readonly tracked?: boolean;
  /** The hand's own axes in the world; while it holds the crystal, the crystal turns as they do. */
  readonly axes?: { readonly right: Vec3Plain; readonly up: Vec3Plain; readonly forward: Vec3Plain } | null;
  readonly held: boolean;
}

export interface PrologueWorldDeps {
  readonly place: PlaceSession;
  readonly paint: CabPaint;
  readonly getReach: () => ReachPref;
  readonly isReducedMotion: () => boolean;
  readonly isPassthrough: () => boolean;
  readonly onComplete: () => void;
  readonly pulseUiTap: () => void;
  readonly maxAnisotropy?: number;
}

export interface PrologueStepContext {
  readonly dt: number;
  readonly presenting: boolean;
  readonly viewer: { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number } | null;
  readonly rays: ReadonlyArray<{
    readonly origin: { readonly x: number; readonly y: number; readonly z: number };
    readonly direction: { readonly x: number; readonly y: number; readonly z: number };
    /** The physical hand the ray comes from; 'none' for look-and-pinch. */
    readonly hand?: 'left' | 'right' | 'none';
    readonly selecting?: boolean;
  }>;
  readonly selectPressed: boolean;
  readonly confirmPressed: boolean;
  readonly skipPressed: boolean;
  readonly handTips: ReadonlyArray<{ readonly x: number; readonly y: number; readonly z: number }>;
  readonly leftHand: PrologueHandPose | null;
  readonly rightHand: PrologueHandPose | null;
}

interface SamplePropEntry {
  readonly mesh: PropMesh;
  readonly color: THREE.Texture | null;
}

interface SamplePropSet {
  readonly gold: SamplePropEntry;
  readonly iron: SamplePropEntry;
  readonly quartz: SamplePropEntry;
}

let samplePropsLoading: Promise<SamplePropSet | null> | null = null;
let samplePropsSet: SamplePropSet | null = null;
const samplePropTextures: THREE.Texture[] = [];

export async function fetchSamplePair(mlpUrl: string, webpUrl: string, maxAniso: number): Promise<SamplePropEntry> {
  const [mRes, tRes] = await Promise.all([fetch(mlpUrl), fetch(webpUrl)]);
  if (!mRes.ok) throw new Error(`HTTP ${mRes.status} for ${mlpUrl}`);
  // A missing picture fails the pair, so it is asked for again and never kept plain white.
  if (!tRes.ok) throw new Error(`HTTP ${tRes.status} for ${webpUrl}`);
  const mesh = decodeProp(await mRes.arrayBuffer());
  let color: THREE.Texture | null = null;
  if (typeof createImageBitmap === 'function') {
    const bmp = await createImageBitmap(await tRes.blob());
    color = new THREE.Texture(bmp);
    color.addEventListener('dispose', () => bmp.close());
    color.colorSpace = THREE.SRGBColorSpace;
    color.flipY = false;
    color.wrapS = THREE.ClampToEdgeWrapping;
    color.wrapT = THREE.ClampToEdgeWrapping;
    color.minFilter = THREE.LinearMipmapLinearFilter;
    color.magFilter = THREE.LinearFilter;
    color.generateMipmaps = true;
    color.anisotropy = Math.max(1, Math.min(4, maxAniso));
    color.needsUpdate = true;
    samplePropTextures.push(color);
  }
  return { mesh, color };
}

async function settleBatch<T extends readonly unknown[] | []>(
  jobs: T,
): Promise<{ -readonly [P in keyof T]: Awaited<T[P]> }> {
  await Promise.allSettled(jobs);
  return Promise.all(jobs);
}

function loadSamplePropsOnce(maxAniso: number): Promise<SamplePropSet | null> {
  if (samplePropsLoading) return samplePropsLoading;
  samplePropsLoading = (async () => {
    try {
      const [gold, iron, quartz] = await settleBatch([
        fetchSamplePair(vrSampleGoldUrl, vrSampleGoldTexUrl, maxAniso),
        fetchSamplePair(vrSampleIronUrl, vrSampleIronTexUrl, maxAniso),
        fetchSamplePair(vrSampleQuartzUrl, vrSampleQuartzTexUrl, maxAniso),
      ]);
      samplePropsSet = { gold, iron, quartz };
    } catch (err) {
      console.warn('prologue: hardness sample props did not load; keeping procedural markers', err);
      disposePrologueSampleTextures();
      samplePropsLoading = null;
    }
    return samplePropsSet;
  })();
  return samplePropsLoading;
}

function buildSampleGeo(pm: PropMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pm.positions.slice(), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(pm.normals.slice(), 3));
  const cols = pm.colors ? pm.colors.slice() : new Float32Array(pm.vertexCount * 3).fill(1);
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  if (pm.uvs) g.setAttribute('uv', new THREE.BufferAttribute(pm.uvs.slice(), 2));
  g.setIndex(new THREE.BufferAttribute(pm.indices.slice(), 1));
  g.computeBoundingSphere();
  return g;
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
  m.name = `prologue-paint-${kind}`;
  patchMatcap(m, paint.tint, paint.tintMix);
  return m;
}

/** While the hardness samples are out, the crystal stands higher and smaller, clear of the row. */
const SAMPLES_CRYSTAL_Y_M = 0.18;
const SAMPLES_CRYSTAL_SCALE = 0.7;
const CRYSTAL_Y_M = 0.08;
const IDLE_TURN_RAD_S = 0.55;
const IDLE_YAW_RAD = 0.35;
/** A held crystal rests this far from the middle of the palm, so the glove never hides it: past the fingertips, or on an open palm. */
const HELD_AHEAD_M = 0.115;
const HELD_ON_PALM_M = 0.12;
/** It is taken as it floats; after this moment it slides there, in this time (Reduce Motion: it is put there). */
const HELD_SETTLE_AFTER_SEC = 0.1;
const HELD_SETTLE_SEC = 0.4;
/** From this strength on the story card can be read, and pressed. */
const CARD_READABLE = 0.5;
/** The two samples drawn here; the other three are models that load. */
const ENAMEL_SAMPLE = 2;
const DIAMOND_SAMPLE = 4;
const DIAMOND_SAMPLE_R_M = 0.032;
/** The crystal's own cluster, at the size of the other samples. */
const ENAMEL_SAMPLE_SCALE = 0.31;

/** Gold, iron and quartz bring a round plinth with them, its foot on the row's line. Enamel and diamond stand on one like it, held by a small cup. */
const PLINTH = { r: 0.039, h: 0.0125, bevel: 0.0016, cupR: 0.0085, cupH: 0.007 } as const;
/** The middle of a sample on its plinth: where it is pointed at and touched. */
const SAMPLE_MID_M = 0.038;

export function samplePlinthGeometry(): THREE.BufferGeometry {
  const { r, h, bevel, cupR, cupH } = PLINTH;
  const edge = [[0, 0], [r - bevel, 0], [r, bevel], [r, h - bevel], [r - bevel, h], [cupR + 0.004, h], [cupR + 0.0015, h + cupH], [cupR - 0.001, h + cupH], [0, h + 0.001]] as const;
  // A point just inside both ends of every side keeps the corners crisp: the normals only blend between those.
  const outline: THREE.Vector2[] = [];
  const colors: THREE.Color[] = [];
  const dark = new THREE.Color(0x10131c);
  const steel = new THREE.Color(0x5b6b86);
  for (let i = 0; i < edge.length - 1; i++) {
    const a = new THREE.Vector2(...edge[i]);
    const b = new THREE.Vector2(...edge[i + 1]);
    for (const t of [0.04, 0.96]) {
      outline.push(a.clone().lerp(b, t));
      colors.push(i >= 5 && i < 7 ? steel : i === 1 || i === 3 ? steel.clone().lerp(dark, 0.45) : dark);
    }
  }
  const g = new THREE.LatheGeometry(outline, 40);
  const at = g.getAttribute('position');
  const color = new Float32Array(at.count * 3);
  for (let v = 0; v < at.count; v++) colors[v % outline.length].toArray(color, v * 3);
  g.setAttribute('color', new THREE.BufferAttribute(color, 3));
  return g;
}

function enamelSampleGeometry(): THREE.BufferGeometry {
  return buildEnamelRodGeometry().geometry.scale(ENAMEL_SAMPLE_SCALE, ENAMEL_SAMPLE_SCALE, ENAMEL_SAMPLE_SCALE).translate(0, PLINTH.h + 0.0302, 0);
}

/** Shown in the other samples' places until their models arrive. */
const FALLBACK_SAMPLE_HEX: readonly number[] = [0xfbbf24, 0x94a3b8, 0xf8fafc, 0xe879f9, 0x38bdf8];

const CARD_W_M = 0.62;
const CARD_H_M = 0.38;
const CARD_PX_W = STORY_CARD.w;
const CARD_PX_H = STORY_CARD.h;
const NEXT_BTN = { x0: 468, x1: 844, y0: STORY_CARD.buttonsY0, y1: STORY_CARD.buttonsY1 };
const SKIP_BTN = { x0: 52, x1: 312, y0: STORY_CARD.buttonsY0, y1: STORY_CARD.buttonsY1 };

export class PrologueWorld {
  private active = false;
  private scene: THREE.Scene | null = null;
  private readonly anchorGroup = new THREE.Group();
  private readonly roomGroup = new THREE.Group();
  private sky: PlaceSky | null = null;
  private readonly shot = new OpeningShot();
  /** The crystal's size for the part of the story; the opening shot's growth comes on top. */
  private crystalSize = 1;
  private readonly sampleGroup = new THREE.Group();
  private readonly previewCam = new THREE.PerspectiveCamera(62, 16 / 9, 0.05, 250);

  private beats: PrologueBeat[] = [];
  private beatIdx = 0;
  private selectedSampleIdx = 2; // Tooth Enamel (5.0)
  private hoveredBtn: PrologueButtonId | null = null;
  private hoveredSampleIdx = -1;
  private grab = new PrologueCrystalGrab();

  private crystal: EnamelCrystal | null = null;
  private crystalMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial> | null = null;
  private crystalHomeLocal = new THREE.Vector3(0, -0.02, -0.55);
  private crystalBaseLocal = new THREE.Vector3(0, -0.02, -0.55);
  private readonly invAnchorQuat = new THREE.Quaternion();
  private sampleRoots: THREE.Group[] = [];
  private sampleLocals: Array<{ x: number; y: number; z: number }> = [];
  private sampleWorldScratch: Array<{ x: number; y: number; z: number }> = [];
  private cardMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> | null = null;
  private cardCtx: CanvasRenderingContext2D | null = null;
  private cardTex: THREE.CanvasTexture | null = null;

  private ownedGeos: THREE.BufferGeometry[] = [];
  private ownedMats: THREE.Material[] = [];

  private anchorCaptured = false;
  private anchorPos = new THREE.Vector3(0, 1.45, 0);
  private anchorYaw = 0;
  private clockSec = 0;
  /** The idle turn's own clock: it waits while the crystal is held, so letting go never snaps it round. */
  private turnSec = 0;
  private readonly idleEuler = new THREE.Euler();
  private readonly idleQuat = new THREE.Quaternion();
  private readonly toViewer = new THREE.Vector3(0, 0, 1);
  /** The hand holding the crystal, and how the crystal sat to it when taken: its place and its turn. */
  private takenBy: HandSide | null = null;
  private takenTurns = false;
  private takenTracked = false;
  private readonly takenOffset = new THREE.Vector3();
  /** Where a held crystal comes to rest, in the holding hand's own frame, and how long this hand has had it. */
  private readonly restOffset = new THREE.Vector3();
  private readonly heldOffset = new THREE.Vector3();
  private heldSec = 0;
  private hands: PlaceHands | null = null;
  private readonly handInv = new THREE.Quaternion();
  /** Each hand's last trigger or pinch level, so that only that hand's new press acts on what it points at. */
  private readonly prevRaySelect = { left: true, right: true };
  private readonly turnFromHand = new THREE.Quaternion();
  private readonly handBasis = new THREE.Matrix4();
  private readonly handRight = new THREE.Vector3();
  private readonly handUp = new THREE.Vector3();
  private readonly handBack = new THREE.Vector3();
  private currentDistM = TUNING.prologueCrystalDistM.value;
  private prevSelect = true;
  private prevConfirm = true;
  private prevSkip = true;

  /** Prevents a button, trigger, pinch, or grab held while a card or system menu closes from acting on the next frame. */
  guardInput(): void {
    this.prevSelect = true;
    this.prevConfirm = true;
    this.prevSkip = true;
    this.prevRaySelect.left = this.prevRaySelect.right = true;
    this.touchArmed = false;
    this.grab.reset();
  }
  private touchArmed = false;
  private prevTouchSample = -1;
  private gen = 0;
  private samplePropsAttached = false;

  // Primitive dirty-check cache (zero per-frame string allocs).
  private cardPainted = false;
  private cardText: readonly StoryText[] = [];
  private lastLang = '';
  private lastBeat = -1;
  private lastSample = -1;
  private lastHoverBtn: PrologueButtonId | null = null;

  private readonly invCardMat = new THREE.Matrix4();
  private readonly invAnchorMat = new THREE.Matrix4();
  private readonly tmpOrigin = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpVec2 = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();

  constructor(private readonly deps: PrologueWorldDeps) {
    this.anchorGroup.name = 'quest-prologue-root';
    this.roomGroup.name = 'quest-prologue-room';
    this.sampleGroup.name = 'quest-prologue-samples';
  }

  get isActive(): boolean {
    return this.active;
  }

  get activeScene(): THREE.Scene | null {
    return this.active ? this.scene : null;
  }

  get anchorObject(): THREE.Group {
    return this.anchorGroup;
  }

  get activePreviewCamera(): THREE.PerspectiveCamera {
    return this.previewCam;
  }

  get beatIndex(): number {
    return this.beatIdx;
  }

  get selectedSample(): number {
    return this.selectedSampleIdx;
  }

  /** Seconds since the opening's star began to light up. */
  get openingSec(): number {
    return this.shot.sec;
  }

  /** True while main.ts is to keep the opening dark: with Reduce Motion it is lit from the start, but its sky is still on its way. */
  get awaitsSky(): boolean {
    return this.active && this.shot.sec > 0 && !this.shot.started;
  }

  /** True once the story card takes presses; until then the opening is too dark to read it. */
  get cardReadable(): boolean {
    return this.active && !this.unread;
  }

  get crystalHeldBy(): HandSide | null {
    return this.grab.holder;
  }

  get hasSampleProps(): boolean {
    return this.samplePropsAttached;
  }

  crystalWorldCentre(): { x: number; y: number; z: number } | null {
    if (!this.active || !this.crystalMesh) return null;
    this.anchorGroup.updateMatrixWorld(true);
    this.tmpVec.copy(this.crystalMesh.position).applyMatrix4(this.anchorGroup.matrixWorld);
    return { x: this.tmpVec.x, y: this.tmpVec.y, z: this.tmpVec.z };
  }

  sampleWorldCentre(idx: number): { x: number; y: number; z: number } | null {
    if (!this.active || idx < 0 || idx >= this.sampleRoots.length) return null;
    this.anchorGroup.updateMatrixWorld(true);
    this.sampleRoots[idx].getWorldPosition(this.tmpVec);
    return { x: this.tmpVec.x, y: this.tmpVec.y + SAMPLE_MID_M, z: this.tmpVec.z };
  }

  buttonWorldCentre(id: PrologueButtonId): { x: number; y: number; z: number } | null {
    if (!this.active || !this.cardMesh) return null;
    this.anchorGroup.updateMatrixWorld(true);
    const b = id === 'next' ? NEXT_BTN : SKIP_BTN;
    const cx = (b.x0 + b.x1) * 0.5;
    const cy = (b.y0 + b.y1) * 0.5;
    const lx = (cx / CARD_PX_W - 0.5) * CARD_W_M;
    const ly = (0.5 - cy / CARD_PX_H) * CARD_H_M;
    this.tmpVec.set(lx, ly, 0).applyMatrix4(this.cardMesh.matrixWorld);
    return { x: this.tmpVec.x, y: this.tmpVec.y, z: this.tmpVec.z };
  }

  begin(): boolean {
    this.exit();
    const gen = ++this.gen;
    const scene = new THREE.Scene();
    scene.name = 'quest-prologue-scene';
    if (!this.deps.place.borrow('prologue', scene, { far: 250 })) {
      return false;
    }

    // Match gameplayScene's light signature (1 dir + 1 hemi, zero intensity) for 0 new shader programs.
    scene.add(new THREE.DirectionalLight(0xffffff, 0));
    scene.add(new THREE.HemisphereLight(0xffffff, 0xffffff, 0));

    this.scene = scene;
    this.active = true;
    this.beats = prologueBeats();
    this.beatIdx = 0;
    this.selectedSampleIdx = 2;
    this.hoveredBtn = null;
    this.hoveredSampleIdx = -1;
    this.grab.reset();
    this.crystalBaseLocal.copy(this.crystalHomeLocal);
    this.anchorCaptured = false;
    this.clockSec = 0;
    this.crystalSize = 1;
    this.shot.begin();
    this.turnSec = IDLE_YAW_RAD / IDLE_TURN_RAD_S;
    this.toViewer.set(0, 0, 1);
    this.takenBy = null;
    this.prevRaySelect.left = this.prevRaySelect.right = true;
    this.prevSelect = true;
    this.prevConfirm = true;
    this.prevSkip = true;
    this.touchArmed = false;
    this.prevTouchSample = -1;
    this.samplePropsAttached = false;
    this.cardPainted = false;

    this.anchorGroup.clear();
    this.roomGroup.clear();
    this.sampleGroup.clear();
    this.sampleRoots = [];
    this.sampleLocals = [];
    this.sampleWorldScratch = [];

    this.currentDistM = reachDistanceM(this.deps.getReach(), TUNING.prologueCrystalDistM.value);

    // 1. The same night sky as Home's.
    this.sky = createPlaceSky('prologue');
    this.roomGroup.add(this.sky.group);

    // 2. Floating enamel crystal cluster, its atoms and glow.
    this.crystal = buildEnamelCrystal(this.deps.paint);
    const crystal = this.crystal.mesh;
    this.crystalMesh = crystal;

    // 3. Beat 2 hardness samples row (5 samples in order: gold, iron, enamel, quartz, diamond).
    const positions = samplePositions(PROLOGUE_SAMPLES.length, TUNING.prologueSampleSpanM.value);
    // The stand-in gem of a sample whose model is not there (yet): its middle where the hand and the ray look for it.
    const sGeo = new THREE.OctahedronGeometry(0.032, 0).translate(0, SAMPLE_MID_M, 0);
    const plinthGeo = samplePlinthGeometry();
    const plinthMat = makeOwnedMatcap(this.deps.paint, 'satin', 0xffffff, { vertexColors: true, map: WHITE_MAP });
    this.ownedGeos.push(sGeo, plinthGeo);
    this.ownedMats.push(plinthMat);
    for (let i = 0; i < PROLOGUE_SAMPLES.length; i++) {
      const root = new THREE.Group();
      root.name = `quest-prologue-sample-${i}`;
      const p = positions[i];
      root.position.set(p.x, p.y, p.z);
      const drawn = i === ENAMEL_SAMPLE ? enamelSampleGeometry() : i === DIAMOND_SAMPLE ? buildCutDiamondGeometry(DIAMOND_SAMPLE_R_M).translate(0, PLINTH.h + 0.0212, 0) : null;
      if (drawn) this.ownedGeos.push(drawn);
      const mat = i === ENAMEL_SAMPLE
        ? gemMaterial(this.deps.paint)
        : drawn
          ? makeOwnedMatcap(this.deps.paint, 'gloss', 0xffffff, { vertexColors: true, map: WHITE_MAP })
          : new THREE.MeshBasicMaterial({ color: FALLBACK_SAMPLE_HEX[i] ?? 0xffffff });
      const marker = new THREE.Mesh(drawn ?? sGeo, mat);
      marker.name = `quest-prologue-sample-marker-${i}`;
      root.add(marker);
      if (drawn) root.add(new THREE.Mesh(plinthGeo, plinthMat));
      this.sampleGroup.add(root);
      this.sampleRoots.push(root);
      this.sampleLocals.push({ x: p.x, y: p.y, z: p.z });
      this.sampleWorldScratch.push({ x: p.x, y: p.y, z: p.z });
      this.ownedMats.push(mat);
    }
    this.sampleGroup.visible = false;

    // 4. Story card with Next (Finish on beat 4) & Skip (matches WorldPanel uv 1,0 program).
    const canvas = document.createElement('canvas');
    canvas.width = CARD_PX_W;
    canvas.height = CARD_PX_H;
    const ctx = canvas.getContext('2d')!;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = Math.min(4, Math.max(1, this.deps.maxAnisotropy ?? 4));
    const cardMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      fog: false,
      toneMapped: false,
      depthWrite: false,
    });
    const cardMesh = new THREE.Mesh(new THREE.PlaneGeometry(CARD_W_M, CARD_H_M), cardMat);
    cardMesh.name = 'quest-prologue-card';
    cardMesh.renderOrder = 20;
    this.cardCtx = ctx;
    this.cardTex = tex;
    this.cardMesh = cardMesh;

    this.anchorGroup.add(this.roomGroup, crystal, this.sampleGroup, cardMesh);
    this.hands = createPlaceHands(this.deps.paint);
    scene.add(this.anchorGroup, this.hands.group);
    this.layoutForReach(this.currentDistM);
    this.applyBeatLook();
    crystal.position.copy(this.crystalHomeLocal);
    crystal.rotation.set(0.18, IDLE_YAW_RAD, 0);
    // Its first look at once: it is drawn before its first step while the head's place is not known yet, and on the
    // frame that opens it from Home.
    const passthrough = this.deps.isPassthrough();
    this.roomGroup.visible = !passthrough;
    this.showOpening(this.shot.step(0, passthrough || this.sky.settled, this.deps.isReducedMotion() || passthrough));
    this.crystal.setHead(this.tmpVec.copy(this.crystalHomeLocal).negate());
    this.crystal.update(0, 0, this.deps.isReducedMotion());
    this.paintCard();

    // 5. Async load Meshy 7.5 hardness sample models (gold, iron, quartz).
    void loadSamplePropsOnce(this.deps.maxAnisotropy ?? 4).then((set) => {
      if (!set || gen !== this.gen || !this.active || !this.scene) return;
      this.attachSampleProps(set);
    });
    return true;
  }

  /** How far the opening's light has come, on everything it falls on. */
  private showOpening(look: Readonly<OpeningLook>): void {
    this.sky?.setFront(look.front);
    if (this.cardMesh) this.cardMesh.material.opacity = look.card;
    this.crystalMesh?.scale.setScalar(this.crystalSize * look.crystalSize);
    this.crystal?.setOpening(look.crystalLight, look.crystalSize);
  }

  private attachSampleProps(set: SamplePropSet): void {
    if (this.samplePropsAttached) return;
    const entries: ReadonlyArray<{ idx: number; entry: SamplePropEntry; scale: number }> = [
      { idx: 0, entry: set.gold, scale: 0.08 },
      { idx: 1, entry: set.iron, scale: 0.08 },
      { idx: 3, entry: set.quartz, scale: 0.085 },
    ];
    for (const item of entries) {
      const root = this.sampleRoots[item.idx];
      if (!root) continue;
      root.clear();
      const geo = buildSampleGeo(item.entry.mesh);
      const mat = makeOwnedMatcap(this.deps.paint, 'satin', 0xffffff, {
        vertexColors: true,
        ...(item.entry.color ? { map: item.entry.color } : {}),
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.scale.setScalar(item.scale);
      root.add(mesh);
      this.ownedGeos.push(geo);
      this.ownedMats.push(mat);
    }
    this.samplePropsAttached = true;
  }

  private layoutForReach(distM: number): void {
    this.crystalHomeLocal.set(0, this.beatIdx === 1 ? SAMPLES_CRYSTAL_Y_M : CRYSTAL_Y_M, -distM);
    if (this.crystalMesh && !this.grab.holder) {
      this.crystalMesh.position.copy(this.crystalHomeLocal);
    }
    this.sampleGroup.position.set(0, -0.02, -distM);
    if (this.cardMesh) {
      this.cardMesh.position.set(0, -0.26, -distM - 0.12);
      this.cardMesh.rotation.set(-0.22, 0, 0);
    }
  }

  private applyBeatLook(): void {
    this.crystal?.setBeat(this.beatIdx);
    this.crystalHomeLocal.y = this.beatIdx === 1 ? SAMPLES_CRYSTAL_Y_M : CRYSTAL_Y_M;
    this.sampleGroup.visible = this.beatIdx === 1;
  }

  recenter(viewer: { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number } | null): void {
    if (!viewer) return;
    this.anchorPos.set(viewer.x, viewer.y, viewer.z);
    this.anchorYaw = viewer.yaw;
    this.anchorCaptured = true;
    this.anchorGroup.position.copy(this.anchorPos);
    this.anchorGroup.rotation.set(0, this.anchorYaw, 0);
    this.anchorGroup.updateMatrixWorld(true);
  }

  step(ctx: PrologueStepContext): boolean {
    if (!this.active || !this.scene) return false;
    if (!this.anchorCaptured) {
      this.recenter(ctx.presenting && ctx.viewer ? ctx.viewer : { x: 0, y: 1.45, z: 0, yaw: 0 });
    }

    const dist = reachDistanceM(this.deps.getReach(), TUNING.prologueCrystalDistM.value);
    if (Math.abs(dist - this.currentDistM) > 1e-4) {
      this.currentDistM = dist;
      this.layoutForReach(dist);
    }

    const reduced = this.deps.isReducedMotion();
    const passthrough = this.deps.isPassthrough();
    this.roomGroup.visible = !passthrough;
    if (!reduced) {
      this.clockSec += Math.min(0.05, Math.max(0, ctx.dt));
    }
    this.sky?.update(this.clockSec, reduced);
    // One that loaded while all was dark is there at once: the shot is its fade.
    if (!this.shot.started && this.sky?.settled) this.sky.finish();
    const opening = this.shot.step(ctx.dt, passthrough || (this.sky?.settled ?? true), reduced || passthrough);
    const size = this.beatIdx === 1 ? SAMPLES_CRYSTAL_SCALE : 1;
    this.crystalSize = reduced ? size : this.crystalSize + (size - this.crystalSize) * Math.min(1, ctx.dt * 6);
    this.showOpening(opening);

    // Grab, turn, and pass the enamel crystal between hands.
    if (this.crystalMesh) {
      this.anchorGroup.updateMatrixWorld(true);
      this.tmpVec.copy(this.crystalMesh.position).applyMatrix4(this.anchorGroup.matrixWorld);
      const heldBy = this.grab.step(
        this.tmpVec,
        ctx.leftHand,
        ctx.rightHand,
        TUNING.prologueGrabRadiusM.value,
      );
      if (heldBy) {
        const hand = heldBy === 'left' ? ctx.leftHand : ctx.rightHand;
        if (hand) {
          this.invAnchorMat.copy(this.anchorGroup.matrixWorld).invert();
          this.tmpVec2.set(hand.pos.x, hand.pos.y, hand.pos.z).applyMatrix4(this.invAnchorMat);
          // With Reduce Motion too: it is the player's own hand that turns it.
          const turns = Boolean(hand.axes);
          this.tmpQuat.identity();
          if (hand.axes && turns) {
            const { right, up, forward } = hand.axes;
            this.handBasis.makeBasis(
              this.handRight.set(right.x, right.y, right.z),
              this.handUp.set(up.x, up.y, up.z),
              this.handBack.set(-forward.x, -forward.y, -forward.z),
            );
            this.tmpQuat.setFromRotationMatrix(this.handBasis);
            this.invAnchorQuat.copy(this.anchorGroup.quaternion).invert();
            this.tmpQuat.premultiply(this.invAnchorQuat);
          }
          const tracked = Boolean(hand.tracked);
          if (this.takenBy !== heldBy || this.takenTurns !== turns || this.takenTracked !== tracked) {
            // Taken as it stands: only the hand's movement from here on moves or turns it.
            this.takenOffset.copy(this.crystalMesh.position).sub(this.tmpVec2);
            this.handInv.copy(this.tmpQuat).invert();
            this.takenOffset.applyQuaternion(this.handInv);
            this.turnFromHand.copy(this.handInv).multiply(this.crystalMesh.quaternion);
            // A palm held up carries it like a tray; any other hand holds it out past the fingertips.
            if (hand.axes) {
              const { up, forward } = hand.axes;
              if (up.y < -0.35) this.restOffset.set(-up.x, -up.y, -up.z).multiplyScalar(HELD_ON_PALM_M);
              else this.restOffset.set(forward.x, forward.y, forward.z).multiplyScalar(HELD_AHEAD_M);
              this.restOffset.applyQuaternion(this.invAnchorQuat.copy(this.anchorGroup.quaternion).invert()).applyQuaternion(this.handInv);
              // As far from the glove as in a bare hand: on a controller the glove sits lower and further back.
              if (hand.tracked === false) this.restOffset.add(HOLD_SEAT);
            } else this.restOffset.copy(this.takenOffset);
            this.heldSec = 0;
            this.takenBy = heldBy;
            this.takenTurns = turns;
            this.takenTracked = tracked;
          }
          // While the other hand is at it, it does not slide on: a hand that reaches for it closes on it.
          if (!this.grab.otherNear) this.heldSec += Math.min(0.05, Math.max(0, ctx.dt));
          const settled = THREE.MathUtils.smoothstep(this.heldSec, HELD_SETTLE_AFTER_SEC, HELD_SETTLE_AFTER_SEC + (reduced ? 1e-3 : HELD_SETTLE_SEC));
          this.heldOffset.lerpVectors(this.takenOffset, this.restOffset, settled);
          this.crystalMesh.position.copy(this.heldOffset).applyQuaternion(this.tmpQuat).add(this.tmpVec2);
          if (turns) this.crystalMesh.quaternion.copy(this.tmpQuat).multiply(this.turnFromHand);
          this.crystalBaseLocal.copy(this.crystalMesh.position);
        }
      } else {
        this.takenBy = null;
        this.crystalBaseLocal.lerp(this.crystalHomeLocal, reduced ? 1 : Math.min(1, ctx.dt * 6));
        this.crystalMesh.position.copy(this.crystalBaseLocal);
        if (!reduced) {
          this.turnSec += Math.min(0.05, Math.max(0, ctx.dt));
          this.idleEuler.set(0.18, this.turnSec * IDLE_TURN_RAD_S, 0.08 * Math.sin(this.turnSec));
          this.crystalMesh.quaternion.slerp(this.idleQuat.setFromEuler(this.idleEuler), Math.min(1, Math.max(0, ctx.dt) * 6));
          this.crystalMesh.position.y += Math.sin(this.clockSec * 1.5) * 0.014;
        } else {
          this.crystalMesh.rotation.set(0.18, IDLE_YAW_RAD, 0);
        }
      }
      // Where the head is, seen from the crystal (the anchor itself when there is no head pose).
      if (ctx.viewer) this.toViewer.set(ctx.viewer.x, ctx.viewer.y, ctx.viewer.z).applyMatrix4(this.invAnchorMat.copy(this.anchorGroup.matrixWorld).invert());
      else this.toViewer.set(0, 0, 0);
      this.toViewer.sub(this.crystalMesh.position);
      // The atoms wait inside the star until it is alight, unless the player has already read on.
      this.crystal?.update(this.clockSec, opening.atoms || this.beatIdx > 0 ? ctx.dt : 0, reduced, heldBy !== null, this.toViewer);
    }

    // Update Beat 2 sample world positions for ray picking & fingertip touch.
    this.hoveredSampleIdx = -1;
    let touchedSampleIdx = -1;
    if (this.beatIdx === 1) {
      this.anchorGroup.updateMatrixWorld(true);
      for (let i = 0; i < this.sampleRoots.length; i++) {
        this.sampleRoots[i].getWorldPosition(this.tmpVec);
        const wp = this.sampleWorldScratch[i];
        wp.x = this.tmpVec.x;
        wp.y = this.tmpVec.y + SAMPLE_MID_M;
        wp.z = this.tmpVec.z;
        const s = i === this.selectedSampleIdx ? 1.32 : 1.0;
        this.sampleRoots[i].scale.setScalar(s);
        if (!reduced) this.sampleRoots[i].rotation.y = this.clockSec * 0.65 + i * 0.5;
      }
      for (let t = 0; t < ctx.handTips.length; t++) {
        const tip = ctx.handTips[t];
        let bestD = 0.055;
        for (let i = 0; i < this.sampleWorldScratch.length; i++) {
          const wp = this.sampleWorldScratch[i];
          const d = Math.hypot(wp.x - tip.x, wp.y - tip.y, wp.z - tip.z);
          if (d <= bestD) {
            bestD = d;
            touchedSampleIdx = i;
          }
        }
      }
      if (!this.touchArmed) {
        if (touchedSampleIdx < 0) this.touchArmed = true;
      } else if (touchedSampleIdx >= 0 && touchedSampleIdx !== this.prevTouchSample) {
        this.selectedSampleIdx = touchedSampleIdx;
        if (ctx.presenting) this.deps.pulseUiTap();
      }
      this.prevTouchSample = touchedSampleIdx;
    }

    // Ray hit test on card buttons (Next/Skip) and Beat 2 samples. Trigger and pinch also hold the crystal,
    // so the holding hand's ray does nothing.
    const holder = this.grab.holder;
    let hoveredBtn: PrologueButtonId | null = null;
    for (let r = 0; r < ctx.rays.length; r++) {
      const ray = ctx.rays[r];
      if (holder !== null && ray.hand === holder) continue;
      const hitBtn = this.hitTestCard(ray);
      if (hitBtn) {
        hoveredBtn = hitBtn;
        break;
      }
      if (this.beatIdx === 1) {
        const hs = this.hitTestSample(ray);
        if (hs >= 0) {
          this.hoveredSampleIdx = hs;
          break;
        }
      }
    }
    this.hoveredBtn = hoveredBtn;

    // With hands or controllers, a press acts only on what that same hand points at.
    let handRays = false;
    let pressedBtn: PrologueButtonId | null = null;
    let pressedSample = -1;
    for (let r = 0; r < ctx.rays.length; r++) {
      const ray = ctx.rays[r];
      if (ray.hand !== 'left' && ray.hand !== 'right') continue;
      handRays = true;
      const selecting = Boolean(ray.selecting);
      const rising = selecting && !this.prevRaySelect[ray.hand];
      this.prevRaySelect[ray.hand] = selecting;
      if (!rising || ray.hand === holder || pressedBtn !== null || pressedSample >= 0) continue;
      pressedBtn = this.hitTestCard(ray);
      if (pressedBtn === null && this.beatIdx === 1) pressedSample = this.hitTestSample(ray);
    }

    const selectRising = ctx.selectPressed && !this.prevSelect;
    this.prevSelect = ctx.selectPressed;
    // A button that goes down in the dark stays that press, however long it is held.
    const deaf = this.unread;
    const confirmRising = ctx.confirmPressed && !this.prevConfirm && !deaf;
    this.prevConfirm = ctx.confirmPressed;
    const skipRising = ctx.skipPressed && !this.prevSkip && !deaf;
    this.prevSkip = ctx.skipPressed;

    if (skipRising) {
      if (ctx.presenting) this.deps.pulseUiTap();
      this.deps.onComplete();
      return true;
    }
    if (!handRays && selectRising) {
      pressedBtn = hoveredBtn;
      if (this.beatIdx === 1) pressedSample = this.hoveredSampleIdx;
    }
    if (pressedBtn !== null || pressedSample >= 0) {
      if (pressedBtn === 'skip') {
        if (ctx.presenting) this.deps.pulseUiTap();
        this.deps.onComplete();
        return true;
      }
      if (pressedBtn === 'next') {
        if (ctx.presenting) this.deps.pulseUiTap();
        this.advance();
        return true;
      }
      if (pressedSample >= 0) {
        this.selectedSampleIdx = pressedSample;
        if (ctx.presenting) this.deps.pulseUiTap();
      }
    } else if (confirmRising) {
      if (hoveredBtn === 'skip') {
        if (ctx.presenting) this.deps.pulseUiTap();
        this.deps.onComplete();
        return true;
      }
      if (ctx.presenting) this.deps.pulseUiTap();
      this.advance();
      return true;
    }

    this.paintCard();

    if (!ctx.presenting) {
      this.previewCam.aspect = Math.max(0.5, window.innerWidth / Math.max(1, window.innerHeight));
      this.previewCam.updateProjectionMatrix();
      this.previewCam.position.copy(this.anchorPos);
      this.previewCam.rotation.set(0, this.anchorYaw, 0);
      this.previewCam.updateMatrixWorld(true);
    }
    return true;
  }

  /** The gloves, once a frame, under an open card too. */
  stepHands(dt: number, left: PrologueHandPose | null, right: PrologueHandPose | null): void {
    this.hands?.step(dt, left, right, this.deps.isPassthrough(), this.shot.look.crystalLight, this.deps.isReducedMotion());
  }

  /** The card has not come up yet: nothing can be pressed, or the first press in the dark would end the opening. */
  private get unread(): boolean {
    return !this.cardMesh || this.awaitsSky || this.cardMesh.material.opacity < CARD_READABLE;
  }

  private advance(): void {
    if (this.beatIdx >= this.beats.length - 1) {
      this.deps.onComplete();
      return;
    }
    this.beatIdx = nextBeat(this.beatIdx, 1, this.beats.length);
    this.applyBeatLook();
    // Under Reduce Motion the new part is in place on this same frame.
    if (this.deps.isReducedMotion()) this.crystal?.update(this.clockSec, 0, true, this.grab.holder !== null, this.toViewer);
    this.cardPainted = false;
  }

  /** J1: Returns true if a world-space ray intersects a Prologue card button or enamel sample. */
  hitTestTarget(ray: {
    readonly origin: { readonly x: number; readonly y: number; readonly z: number };
    readonly direction: { readonly x: number; readonly y: number; readonly z: number };
  }): boolean {
    return this.hitTestCard(ray) !== null || (this.beatIdx === 1 && this.hitTestSample(ray) >= 0);
  }

  private hitTestCard(ray: {
    readonly origin: { readonly x: number; readonly y: number; readonly z: number };
    readonly direction: { readonly x: number; readonly y: number; readonly z: number };
  }): PrologueButtonId | null {
    if (!this.cardMesh || this.unread) return null;
    this.invCardMat.copy(this.cardMesh.matrixWorld).invert();
    this.tmpOrigin.set(ray.origin.x, ray.origin.y, ray.origin.z).applyMatrix4(this.invCardMat);
    this.tmpDir.set(ray.direction.x, ray.direction.y, ray.direction.z);
    if (this.tmpDir.length() < 1e-6) return null;
    this.tmpDir.transformDirection(this.invCardMat);
    if (Math.abs(this.tmpDir.z) < 1e-6) return null;
    const t = -this.tmpOrigin.z / this.tmpDir.z;
    if (t < 0) return null;
    const lx = this.tmpOrigin.x + this.tmpDir.x * t;
    const ly = this.tmpOrigin.y + this.tmpDir.y * t;
    const cx = (lx / CARD_W_M + 0.5) * CARD_PX_W;
    const cy = (0.5 - ly / CARD_H_M) * CARD_PX_H;
    if (cx >= NEXT_BTN.x0 && cx <= NEXT_BTN.x1 && cy >= NEXT_BTN.y0 && cy <= NEXT_BTN.y1) return 'next';
    if (cx >= SKIP_BTN.x0 && cx <= SKIP_BTN.x1 && cy >= SKIP_BTN.y0 && cy <= SKIP_BTN.y1) return 'skip';
    return null;
  }

  private hitTestSample(ray: {
    readonly origin: { readonly x: number; readonly y: number; readonly z: number };
    readonly direction: { readonly x: number; readonly y: number; readonly z: number };
  }): number {
    const len = Math.hypot(ray.direction.x, ray.direction.y, ray.direction.z);
    if (len < 1e-6) return -1;
    const dx = ray.direction.x / len;
    const dy = ray.direction.y / len;
    const dz = ray.direction.z / len;
    let best = -1;
    let bestT = Infinity;
    const r2 = 0.055 * 0.055;
    for (let i = 0; i < this.sampleWorldScratch.length; i++) {
      const p = this.sampleWorldScratch[i];
      const vx = p.x - ray.origin.x;
      const vy = p.y - ray.origin.y;
      const vz = p.z - ray.origin.z;
      const t = vx * dx + vy * dy + vz * dz;
      if (t < 0) continue;
      const cx = ray.origin.x + dx * t - p.x;
      const cy = ray.origin.y + dy * t - p.y;
      const cz = ray.origin.z + dz * t - p.z;
      if (cx * cx + cy * cy + cz * cz <= r2 && t < bestT) {
        bestT = t;
        best = i;
      }
    }
    return best;
  }

  private paintCard(): void {
    if (!this.cardCtx || !this.cardTex || this.beats.length === 0) return;
    const lang = vrTextKey();
    if (
      this.cardPainted &&
      lang === this.lastLang &&
      this.beatIdx === this.lastBeat &&
      this.selectedSampleIdx === this.lastSample &&
      this.hoveredBtn === this.lastHoverBtn
    ) {
      return;
    }
    // Pointing at a button repaints the card, but moves no text.
    if (!this.cardPainted || lang !== this.lastLang || this.beatIdx !== this.lastBeat || this.selectedSampleIdx !== this.lastSample) {
      this.cardText = layoutStoryCard(this.beatIdx, this.selectedSampleIdx, canvasTextMeasure(this.cardCtx));
    }
    this.cardPainted = true;
    this.lastLang = lang;
    this.lastBeat = this.beatIdx;
    this.lastSample = this.selectedSampleIdx;
    this.lastHoverBtn = this.hoveredBtn;

    const g = this.cardCtx;
    g.clearRect(0, 0, CARD_PX_W, CARD_PX_H);
    roundRect(g, 8, 8, CARD_PX_W - 16, CARD_PX_H - 16, 30);
    g.fillStyle = 'rgba(7, 17, 34, 0.93)';
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(94, 234, 212, 0.65)';
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#5eead4';
    g.font = `700 22px ${PANEL_FONT}`;
    g.fillText(`${this.beatIdx + 1} / ${this.beats.length}`, CARD_PX_W * 0.5, 52, CARD_PX_W - 96);

    for (const t of this.cardText) {
      g.fillStyle = t.color;
      g.font = `${t.weight} ${t.px}px ${PANEL_FONT}`;
      t.lines.forEach((line, i) => g.fillText(line, CARD_PX_W * 0.5, t.y + i * t.lead));
    }

    // Skip button (always visible)
    const skipHot = this.hoveredBtn === 'skip';
    roundRect(g, SKIP_BTN.x0, SKIP_BTN.y0, SKIP_BTN.x1 - SKIP_BTN.x0, SKIP_BTN.y1 - SKIP_BTN.y0, 20);
    g.fillStyle = skipHot ? 'rgba(51, 65, 85, 0.96)' : 'rgba(15, 23, 42, 0.94)';
    g.fill();
    g.lineWidth = skipHot ? 4 : 2;
    g.strokeStyle = skipHot ? '#e2e8f0' : 'rgba(148, 163, 184, 0.6)';
    g.stroke();
    g.fillStyle = '#e2e8f0';
    g.font = `700 32px ${PANEL_FONT}`;
    g.fillText(vrT('Skip'), (SKIP_BTN.x0 + SKIP_BTN.x1) * 0.5, (SKIP_BTN.y0 + SKIP_BTN.y1) * 0.5, 232);

    // Next / Finish button (always visible)
    const nextHot = this.hoveredBtn === 'next';
    const nextLabel = this.beatIdx >= this.beats.length - 1 ? vrT('Finish') : vrT('Next');
    roundRect(g, NEXT_BTN.x0, NEXT_BTN.y0, NEXT_BTN.x1 - NEXT_BTN.x0, NEXT_BTN.y1 - NEXT_BTN.y0, 20);
    g.fillStyle = nextHot ? '#0284c7' : '#0369a1';
    g.fill();
    g.lineWidth = nextHot ? 5 : 3;
    g.strokeStyle = nextHot ? '#bae6fd' : '#38bdf8';
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = `800 34px ${PANEL_FONT}`;
    g.fillText(nextLabel, (NEXT_BTN.x0 + NEXT_BTN.x1) * 0.5, (NEXT_BTN.y0 + NEXT_BTN.y1) * 0.5, 320);

    this.cardTex.needsUpdate = true;
  }

  exit(): void {
    this.gen++;
    if (!this.active && !this.scene) return;
    this.active = false;
    this.samplePropsAttached = false;
    this.grab.reset();
    this.deps.place.giveBack('prologue');
    this.sky?.dispose();
    this.sky = null;
    this.hands?.dispose();
    this.hands = null;
    this.anchorGroup.clear();
    this.roomGroup.clear();
    this.sampleGroup.clear();
    this.sampleRoots = [];
    this.sampleLocals = [];
    this.sampleWorldScratch = [];
    this.crystal?.dispose();
    this.crystal = null;
    this.crystalMesh = null;
    this.crystalBaseLocal.copy(this.crystalHomeLocal);
    if (this.cardMesh) {
      this.cardMesh.geometry.dispose();
      this.cardMesh.material.dispose();
      this.cardMesh = null;
    }
    if (this.cardTex) {
      this.cardTex.dispose();
      this.cardTex = null;
    }
    this.cardCtx = null;
    for (const g of this.ownedGeos) g.dispose();
    this.ownedGeos = [];
    for (const m of this.ownedMats) m.dispose();
    this.ownedMats = [];
    this.scene?.clear();
    this.scene = null;
  }
}

export function disposePrologueSampleTextures(): void {
  for (const t of samplePropTextures) t.dispose();
  samplePropTextures.length = 0;
  samplePropsSet = null;
  samplePropsLoading = null;
}
