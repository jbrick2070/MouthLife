/**
 * Plays a city's finale (see config/cityFinale.ts) over the frozen game, and the ending once every
 * city is clean. Everything is drawn on one canvas from the shared timeline; the few words on screen
 * are ordinary page text, so the translator picks them up.
 *
 * The native app draws the same show in native-apple/MouthLifeApp/UI/CityFinaleView.swift.
 */
import { cityArtForHost } from '../config/citySkylines';
import {
  skylineMotionPivot,
  skylineMotionState,
  skylinePieceSpanY,
  type CityArt,
  type CityFinalePlan,
  type SkylinePiece,
} from '../config/citySkylineGeometry';
import {
  CAMPAIGN_PIECES,
  ENDING_BURSTS,
  ENDING_BURST_SCALE,
  ENDING_CREDIT_TOP,
  ENDING_HEARTS,
  ENDING_TIMES,
  FINALE_EFFECT_VOICES,
  FINALE_EMBLEM,
  FINALE_TEXT,
  FINALE_TIMES,
  PRIZE_MOLAR,
  MOUNTAIN,
  MOLAR_FINISH_COLORS,
  MOLAR_FINISH_GLOW,
  PRIZE_LOOK,
  STARDUST,
  SUMMIT_MOTES,
  PIECE_RADIUS,
  PORTAL_STAGE,
  SUMMIT_STARS,
  stardustJoin,
  stardustMotes,
  stardustOffset,
  stardustPuff,
  stardustRibbon,
  stardustScatter,
  stardustTwinkle,
  summitMote,
  summitStarTwinkle,
  type StardustMote,
  endingCityBubbles,
  endingCredit,
  endingHeart,
  endingHug,
  endingEmblemOrbit,
  endingFace,
  endingSparkleRain,
  endingMolarPlace,
  endingNotePlaysOverSong,
  endingNotes,
  endingPiece,
  finaleBackdropDim,
  finaleBalloons,
  finaleBeads,
  finaleBurstSparks,
  finaleCamera,
  finaleCityTint,
  finaleClimbStatus,
  finaleEmblemRocket,
  finaleEmblemShape,
  finaleEmblemSpark,
  finaleEmblemTargets,
  finaleHash,
  finaleHelloBack,
  finaleHost,
  finaleMeteors,
  finaleMolar,
  finaleMountain,
  finaleNotes,
  finalePassTime,
  finalePiece,
  finaleProbe,
  finaleRocket,
  finaleSlotShine,
  finaleTextVisible,
  smooth01,
  type EmblemTarget,
  type FinaleLayer,
  type FinaleNote,
  type MolarFinish,
} from '../config/cityFinale';
import { CREDITS_UPRIGHT, tallness } from '../config/finaleFraming';
import { tourNotes } from '../config/finaleTour';
import { ALL_CITIES } from '../config/hostsAndHistory';
import { getCartridgeById } from '../worlds/worldRegistry';
import type { GamepadSnapshot } from '../engine/GamepadInput';
import type { OverlayView, QualityTier } from '../engine/types';
import { type FinaleLookOptions, FinaleStage3D } from '../engine/render/FinaleStage3D';
import { stardustDebug } from '../engine/render/FinaleStardustGpu';
import { createStardustKillSwitch, stardustKillSwitchFrame, stardustTier, STARDUST_KILL_SWITCH, type StardustSegment } from '../config/stardustSim';
import { isNativeAndroid } from '../engine/nativePlatform';
import * as diary from '../engine/diagnostics/testDiary';
import { isGraphicsFailureCardOpen } from './graphicsFailureCard';
import { fivePointStarPath } from './homeIcon';
import { isEditableEventTarget } from './hudHelpers';

/** The five campaign cities, in order. */
export const FINALE_WORLD_IDS = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5'] as const;
const CONTROLLER_SKIP_FOCUS = 'controller-finale-focus';
/** The opening card fades in over 240 ms in main.css. Give it another frame before building the scene. */
const PREPARE_AFTER_MS = 260;
const CARD_MS = 300;
const HIDDEN_OR_INERT = '[hidden], [inert], [aria-hidden="true"]';

function lerpN(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Overshoots a little and settles: a pop. */
function backOutN(x: number): number {
  const u = Math.max(0, Math.min(1, x)) - 1;
  return 1 + 2.7 * u * u * u + 1.7 * u * u;
}

export interface CityFinaleOptions extends Pick<FinaleLookOptions, 'inlays' | 'compactHull'> {
  /** 'city': one city's finale. 'ending': the ending alone. 'city+ending': the last city, then the ending. */
  kind: 'city' | 'ending' | 'city+ending';
  /** Campaign index (0..4) of the city just cleaned; ignored for 'ending'. */
  worldIndex: number;
  /** Standalone victory using the crew’s camera slot, with its own art and badge. */
  bonusWorldId?: string;
  /** A bonus medal can occupy an uncleared campaign slot on the display. */
  campaign?: readonly MolarFinish[];
  /** Each campaign piece's finish once this clear is counted. */
  finishes: readonly MolarFinish[];
  reducedMotion: boolean;
  /** The game's quality tier as the show starts: the GPU stardust's tier is chosen from it, once. */
  quality?: QualityTier;
  /** Notes whose time has come; play them now. */
  onNotes: (notes: readonly FinaleNote[]) => void;
  /** True once the show fully covers the game (the 3D scene can stop drawing), false as it uncovers. */
  onCovered?: (covered: boolean) => void;
  /**
   * A part of the show starts (or, with null, everything stops): play its song from `offsetSec`.
   * 'city' is the cleaned city's song, 'ending' the grand finale's.
   */
  onTrack?: (part: 'city' | 'ending' | null, offsetSec: number) => void;
  /** Whether a recorded song exists for a part; then only the score's sound effects play over it. */
  hasTrack?: (part: 'city' | 'ending') => boolean;
  onDone: () => void;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

function rgb(hex: number): Rgb {
  return { r: ((hex >> 16) & 255) / 255, g: ((hex >> 8) & 255) / 255, b: (hex & 255) / 255 };
}

function css(c: Rgb, level = 1, flash = 0, alpha = 1): string {
  const f = (v: number): number => Math.round(255 * Math.min(1, v * level + (1 - Math.min(1, v * level)) * flash));
  return alpha >= 1 ? `rgb(${f(c.r)},${f(c.g)},${f(c.b)})` : `rgba(${f(c.r)},${f(c.g)},${f(c.b)},${alpha.toFixed(3)})`;
}

/** A hex colour as CSS, at an opacity. */
function hexCss(hex: number, alpha = 1): string {
  return css(rgb(hex), 1, 0, alpha);
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t };
}

function trianglesPath(path: Path2D, tris: readonly number[]): void {
  for (let i = 0; i + 5 < tris.length; i += 6) {
    path.moveTo(tris[i], tris[i + 1]);
    path.lineTo(tris[i + 2], tris[i + 3]);
    path.lineTo(tris[i + 4], tris[i + 5]);
    path.closePath();
  }
}

/** One drawing line's worth of shapes, filled in one go (so neighbouring triangles never show seams). */
interface Run {
  path: Path2D;
  layer: FinaleLayer;
  cx: number;
  color: Rgb;
  top: Rgb | null;
  minY: number;
  maxY: number;
  /** 0 = still, else 1 + motion index. */
  group: number;
}

function buildRuns(pieces: readonly SkylinePiece[]): Run[] {
  const runs: Run[] = [];
  let current: Run | null = null;
  let currentOrder = -1;
  let lo = 0;
  let hi = 0;
  for (const piece of pieces) {
    if (!current || piece.order !== currentOrder || piece.group !== current.group) {
      if (current) current.cx = (lo + hi) / 2;
      const span = skylinePieceSpanY(piece);
      current = {
        path: new Path2D(),
        layer: !piece.light ? 'scenery' : piece.topColor !== null ? 'sky' : 'light',
        cx: piece.cx,
        color: rgb(piece.color),
        top: piece.topColor !== null ? rgb(piece.topColor) : null,
        minY: span.minY,
        maxY: span.maxY,
        group: piece.group,
      };
      currentOrder = piece.order;
      lo = Infinity;
      hi = -Infinity;
      runs.push(current);
    }
    trianglesPath(current.path, piece.tris);
    for (let i = 0; i < piece.tris.length; i += 2) {
      lo = Math.min(lo, piece.tris[i]);
      hi = Math.max(hi, piece.tris[i]);
    }
  }
  if (current) current.cx = (lo + hi) / 2;
  return runs;
}

interface CityInfo {
  worldId: string;
  art: CityArt;
  plan: CityFinalePlan;
  runs: Run[];
  emblem: Run[];
  targets: EmblemTarget[];
  cityName: string;
  hostName: string;
  hostRole: string;
  skin: Rgb;
  accent: Rgb;
  people: number;
}

const cityCache = new Map<string, CityInfo>();

function cityInfo(worldId: string): CityInfo | null {
  const cached = cityCache.get(worldId);
  if (cached) return cached;
  const cart = getCartridgeById(worldId);
  const art = cityArtForHost(cart.hostId);
  const host = ALL_CITIES.find((h) => h.worldId === worldId);
  if (!art || !art.finale || !host) return null;
  const info: CityInfo = {
    worldId,
    art,
    plan: art.finale,
    runs: buildRuns(art.skyline),
    emblem: buildRuns(art.emblem),
    targets: finaleEmblemTargets(art.emblem),
    cityName: host.city.replace(/\s*\(.*\)\s*$/, ''),
    hostName: host.hostName,
    hostRole: host.hostRole,
    skin: rgb(parseInt(host.hostSkinToneHex.slice(1), 16)),
    accent: rgb(parseInt(host.hostAccentHex.slice(1), 16)),
    people: host.hostName.includes('&') ? 2 : 1,
  };
  cityCache.set(worldId, info);
  return info;
}

type FinalePart = 'city' | 'ending';

/**
 * The show's score: the city's notes (if any), then the ending's (if any) shifted to start where the
 * city part ends. A part whose recorded song is ready keeps only the score's sound effects (and the
 * ending also its lullaby, which starts where the song ends); a part without one (offline, still
 * loading, none bundled) keeps the whole synth score.
 */
export function finaleScore(
  city: { plan: CityFinalePlan; worldIndex: number } | null,
  ending: { plans: readonly CityFinalePlan[]; allGold: boolean } | null,
  finishes: readonly MolarFinish[],
  reducedMotion: boolean,
  songReady: Readonly<Record<FinalePart, boolean>>,
  campaign: readonly MolarFinish[] = finishes
): FinaleNote[] {
  const notes: FinaleNote[] = [];
  if (city) {
    const cityNotes = finaleNotes(city.plan, finishes, city.worldIndex, reducedMotion, campaign);
    notes.push(...cityNotes.filter((n) => !songReady.city || FINALE_EFFECT_VOICES.includes(n.voice)));
  }
  const offset = city ? FINALE_TIMES.end : 0;
  if (ending) {
    for (const n of endingNotes(ending.plans, ending.allGold)) {
      if (!songReady.ending || endingNotePlaysOverSong(n)) notes.push({ ...n, t: n.t + offset });
    }
  }
  return notes.sort((a, b) => a.t - b.t);
}

/**
 * Which recorded song plays under the show. It follows the show's own clock, never what happens to
 * be playing: the opening part's song at the start, and the ending's exactly once, the moment the
 * timeline crosses into the ending (late frames seek into it) or Skip jumps there. A part whose song
 * is not ready plays no recording (its synth score carries it) and stops the one before.
 */
export class FinaleSoundtrack {
  private part: FinalePart | null = null;
  private endingBegun = false;
  private started = false;

  constructor(
    /** Where the ending begins on the show's clock (0 when there is no city part). */
    private readonly cityLength: number,
    private readonly total: number,
    private readonly songReady: Readonly<Record<FinalePart, boolean>>,
    private readonly onTrack?: (part: FinalePart | null, offsetSec: number) => void
  ) {}

  /** Whether a part has started (its song plays, or the synth carries it). */
  get begun(): boolean {
    return this.started;
  }

  /** The song whose recording is playing, or null while the synth carries the show. */
  playing(): FinalePart | null {
    return this.part;
  }

  /** The show starts: the opening part's song. */
  begin(): void {
    this.started = true;
    if (this.cityLength > 0) this.start('city', 0);
    else this.beginEnding(0);
  }

  /** Every frame, with the show's time. */
  update(t: number): void {
    if (this.cityLength > 0 && this.total > this.cityLength && t >= this.cityLength) this.beginEnding(t - this.cityLength);
  }

  /** The ending starts (on time, or by Skip), `offsetSec` into it; only the first call counts. */
  beginEnding(offsetSec: number): void {
    this.started = true;
    if (this.endingBegun || this.total <= this.cityLength) return;
    this.endingBegun = true;
    this.start('ending', Math.max(0, offsetSec));
  }

  stop(): void {
    if (this.part) this.onTrack?.(null, 0);
    this.part = null;
  }

  private start(part: FinalePart, offsetSec: number): void {
    if (this.part === part) return;
    if (!this.songReady[part]) {
      // Skip in the opening flight: the game's music stopped for the city's song, which never began.
      if (part === 'ending' && this.songReady.city && this.part === null) this.onTrack?.(null, 0);
      this.stop();
      return;
    }
    this.part = part;
    this.onTrack?.(part, offsetSec);
  }
}

const FINISH_LABEL: Record<MolarFinish, string> = {
  empty: '',
  clean: 'Clean piece',
  polished: 'Polished piece',
  pristine: 'Pristine piece',
};

export class CityFinaleOverlay implements OverlayView {
  private shell: HTMLDivElement | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  /** The show in 3D (WebGL), under the 2D canvas; null where WebGL is missing (the 2D show plays). */
  private stage3d: FinaleStage3D | null = null;
  private canvas3d: HTMLCanvasElement | null = null;
  private raf = 0;
  private startMs = 0;
  /**
   * The opening card: the city's name on the night sky. Setting the show up holds the page still, for several seconds
   * the first time on a phone (its shader programs are linked then, and kept), and that used to look like a frozen
   * game. Keep the clock and Skip at zero across both setup tasks. The show fades in over the card.
   */
  private card: HTMLElement | null = null;
  private cardTimer: ReturnType<typeof setTimeout> | null = null;
  /**
   * When the show was paused because the page was hidden or the app went to the background, or
   * null while it runs. The sound engine suspends the AudioContext at the same moments, which holds
   * the recorded song where it is, so pausing the clock too keeps picture and song in step. The
   * owner's choice (29 November): an interrupted show carries on from the same moment.
   */
  private pausedAtMs: number | null = null;
  private pageHidden = false;
  private appAway = false;
  private lastT = -1;
  private covered = false;
  private finished = false;
  private controllerSkipTarget: HTMLButtonElement | null = null;
  private controllerSkipOwned = false;
  /** How long before the show's own clock its opening flight round the landmarks starts (0: there is none). */
  private lead = 0;
  /** Time of the city part's end, where the ending (if any) begins. */
  private readonly cityLength: number;
  private readonly total: number;
  private readonly city: CityInfo | null;
  private readonly campaignCities = FINALE_WORLD_IDS.map((id) => cityInfo(id));
  private readonly cities: (CityInfo | null)[];
  private readonly notes: FinaleNote[];
  private noteIdx = 0;
  private readonly allGold: boolean;
  /** Every city is clean once this one is: the probe climbs to the top. */
  private readonly atTop: boolean;
  private readonly climbLeft: number;
  private readonly nextCity: number;
  /** Which part's recorded song plays, handed over to the ending by the show's clock. */
  private readonly soundtrack: FinaleSoundtrack;
  private readonly stars: { x: number; y: number; r: number; p: number }[] = [];
  private readonly textEls = new Map<string, HTMLElement>();
  /** Undoes the modal (page inert, focus inside) and puts focus back on whatever opened the show. */
  private releaseModal: (() => void) | null = null;
  private w = 0;
  private h = 0;
  private dpr = 1;
  /** The stardust for the flat show (the 3D stage swims its own on the GPU): every mote built once. */
  private readonly schoolMotes: Record<'pristine' | 'polished', StardustMote[]> = {
    pristine: stardustMotes(STARDUST.pristine),
    polished: stardustMotes(STARDUST.polished),
  };
  private readonly toothMotes: StardustMote[];
  private readonly toothAlpha: number;
  private readonly tintCss = STARDUST.colors.map((c) => hexCss(c));
  /** When each cusp's piece seats in the city's show and in the ending (null: already there). */
  private readonly citySeats: (number | null)[] = [];
  private readonly endingSeats: number[] = [];
  private readonly moteAt = [0, 0, 0];
  private readonly puffNow = { spread: 1, alpha: 1 };
  private readonly joinNow = { cusps: 1, tooth: 0, spread: 1 };
  private readonly summitNow = { x: 0, y: 0, alpha: 0, size: 0 };
  /** Ending time of the last tap on the finished tooth (its swarm scatters and swims back). */
  private scatterAt = -Infinity;
  /** The finger that drives the GPU stardust (the one that landed on it), or null. */
  private stardustPointer: number | null = null;
  /** The finale's own kill switch and frame counts (RAF gaps; a hidden tab's gap is a break). */
  private readonly killSwitch = createStardustKillSwitch();
  private lastFrameMs = -1;
  private frameCount = 0;
  private framesFrom = -1;
  private lateFrames = 0;
  private stallFrames = 0;
  private longestGapMs = 0;
  private usualGapMs = 1000 / 60;
  private stardustMs = 0;

  private releaseControllerSkipFocus(): void {
    this.controllerSkipTarget?.classList.remove(CONTROLLER_SKIP_FOCUS);
    this.controllerSkipOwned = false;
  }

  private readonly resetControllerSkip = (): void => {
    this.releaseControllerSkipFocus();
    this.controllerSkipTarget = null;
  };

  private getControllerSkipTarget(covered: boolean): HTMLButtonElement | null {
    const shell = this.shell;
    if (covered || this.finished || this.pausedAtMs !== null || !shell?.isConnected) return null;
    const doc = shell.ownerDocument;
    const focused = doc.activeElement;
    if (focused?.matches('input') || isEditableEventTarget(focused)) return null;

    const skip = shell.querySelector<HTMLButtonElement>('.finale-skip.show:enabled');
    if (!skip?.isConnected || skip.matches('[aria-disabled="true"]') || skip.closest(HIDDEN_OR_INERT)) return null;
    const style = doc.defaultView?.getComputedStyle(skip);
    if (style?.visibility !== 'visible' || Number(style.opacity) <= 0) return null;
    const otherDialogs = doc.querySelectorAll('[aria-modal="true"], dialog[open]');
    if (Array.from(otherDialogs).some(
      (dialog) => dialog !== shell && !dialog.closest(HIDDEN_OR_INERT) && dialog.getClientRects().length > 0
        && doc.defaultView?.getComputedStyle(dialog).visibility === 'visible',
    )) return null;

    const box = skip.getBoundingClientRect();
    const hit = doc.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return box.width > 0 && box.height > 0 && skip.contains(hit) ? skip : null;
  }

  /** Every finale's Skip: one A to focus it, another to press it. */
  handleGamepadSample(sample: GamepadSnapshot, covered: boolean): void {
    const skip = sample.connected ? this.getControllerSkipTarget(covered) : null;
    if (skip !== this.controllerSkipTarget || sample.baseline) {
      this.resetControllerSkip();
      this.controllerSkipTarget = skip;
      return;
    }
    if (!skip || !sample.confirmPressed || sample.backHeld || sample.backPressed) return;
    if (this.controllerSkipOwned && skip.ownerDocument.activeElement === skip) {
      skip.click();
      return;
    }
    this.controllerSkipOwned = true;
    skip.classList.add(CONTROLLER_SKIP_FOCUS);
    skip.focus({ preventScroll: true });
  }

  /** Android Back button: skips the finale once Skip is available; otherwise consumes Back. */
  handleBackPress(): boolean {
    if (this.elapsed() >= this.skipAfter()) {
      this.skip();
    }
    return true;
  }

  /**
   * A tap on the finished tooth in the ending's last scene scatters its swarm, which swims back
   * over 1.5 s (nothing happens with Reduce Motion, where the motes hold still).
   */
  private readonly onTap = (e: PointerEvent): void => {
    if (e.isTrusted) this.releaseControllerSkipFocus();
    if ((e.target as HTMLElement | null)?.closest?.('.finale-skip')) return;
    const at = this.elapsed() - this.cityLength;
    if (!this.toothMotes.length || this.opts.reducedMotion || at < ENDING_TIMES.finaleStart || at >= ENDING_TIMES.end) return;
    const rect = this.shell?.getBoundingClientRect();
    if (!rect) return;
    const spot = this.toothOnScreen(at);
    if (!spot) return;
    if (Math.hypot(e.clientX - rect.left - spot.x, e.clientY - rect.top - spot.y) > spot.r) return;
    this.scatterAt = at;
  };

  /** Where the finished tooth is on screen in the ending (CSS pixels), and how near a tap must be. */
  private toothOnScreen(at: number): { x: number; y: number; r: number } | null {
    const face = this.stage3d?.molarFaceOnScreen(this.w, this.h);
    if (face) return { x: face.x, y: face.y, r: Math.max(60, face.u * 2.4) };
    if (this.stage3d) return null;
    const place = endingMolarPlace(at, this.opts.reducedMotion);
    const u = this.unit * place.scale;
    return { x: this.stageX(place.x + PRIZE_MOLAR.bodyCenter.x * place.scale), y: this.stageY(place.y + PRIZE_MOLAR.bodyCenter.y * place.scale), r: Math.max(60, u * 2.2) };
  }

  /**
   * A finger on the GPU stardust round the finished tooth (the ending, once its swarm has gathered):
   * it parts the motes, a slow drag pulls a ribbon, the touch itself taps a burst. Only a finger that
   * lands on the stardust is kept (pointer capture); Skip, the keyboard and Back are never touched.
   */
  private readonly onStardustDown = (e: PointerEvent): void => {
    if ((e.target as HTMLElement | null)?.closest?.('.finale-skip')) return;
    if (this.stardustPointer !== null || !this.stage3d || !this.shell) return;
    const at = this.elapsed() - this.cityLength;
    const rect = this.shell.getBoundingClientRect();
    if (!this.stage3d.stardustTouchStart(e.clientX - rect.left, e.clientY - rect.top, at)) return;
    this.stardustPointer = e.pointerId;
    try {
      this.shell.setPointerCapture(e.pointerId);
    } catch {
      // a pointer that is already gone: the end handlers let go
    }
  };

  private readonly onStardustMove = (e: PointerEvent): void => {
    if (e.pointerId !== this.stardustPointer || !this.shell) return;
    const rect = this.shell.getBoundingClientRect();
    this.stage3d?.stardustTouchMove(e.clientX - rect.left, e.clientY - rect.top);
  };

  private readonly onStardustUp = (e: PointerEvent): void => {
    if (e.pointerId === this.stardustPointer) this.releaseStardust();
  };

  /** Lets go of the stardust: on up, cancel, lost capture, blur, a hidden page, Skip and teardown. */
  private readonly releaseStardust = (): void => {
    const id = this.stardustPointer;
    this.stardustPointer = null;
    this.stage3d?.stardustTouchEnd();
    if (id !== null && this.shell?.hasPointerCapture?.(id)) {
      try {
        this.shell.releasePointerCapture(id);
      } catch {
        // already released
      }
    }
  };

  private readonly onVisibility = (): void => {
    this.pageHidden = document.visibilityState === 'hidden';
    if (document.visibilityState !== 'visible') {
      this.releaseStardust();
      this.resetControllerSkip();
    }
    this.syncAway();
  };

  /** The Android app left the screen (true) or came back (false); main.ts tells the show. */
  setAppAway(away: boolean): void {
    this.appAway = away;
    if (away) {
      this.releaseStardust();
      this.resetControllerSkip();
    }
    this.syncAway();
  }

  private syncAway(): void {
    const away = this.pageHidden || this.appAway;
    if (away) {
      if (this.pausedAtMs === null && !this.finished) this.pausedAtMs = performance.now();
      return;
    }
    if (this.pausedAtMs === null) return;
    this.startMs += performance.now() - this.pausedAtMs;
    this.pausedAtMs = null;
  }

  private readonly onKey = (e: KeyboardEvent): void => {
    if (isGraphicsFailureCardOpen()) return;
    if (e.isTrusted) this.releaseControllerSkipFocus();
    if (e.key === 'Escape' || e.key === ' ') {
      if (this.elapsed() < this.skipAfter()) return;
      e.preventDefault();
      this.skip();
    }
  };

  constructor(private readonly opts: CityFinaleOptions) {
    this.cities = this.campaignCities.slice();
    if (opts.bonusWorldId && opts.kind === 'city') this.cities[opts.worldIndex] = cityInfo(opts.bonusWorldId);
    const hasCity = opts.kind !== 'ending';
    this.city = hasCity ? this.cities[Math.max(0, Math.min(CAMPAIGN_PIECES - 1, opts.worldIndex))] : null;
    this.cityLength = this.city ? FINALE_TIMES.end : 0;
    const hasEnding = opts.kind !== 'city';
    this.total = this.cityLength + (hasEnding ? ENDING_TIMES.end : 0);
    // gold in every city: every piece Pristine, which earns the surprise
    this.allGold = opts.finishes.length === CAMPAIGN_PIECES && opts.finishes.every((f) => f === 'pristine');
    // Whether each part's song is ready to play now (loaded), decided once: a part with a song plays
    // only the score's effects; a part without one (say, offline) keeps the whole synth score.
    const songReady = {
      city: Boolean(this.city && opts.hasTrack?.('city')),
      ending: Boolean(hasEnding && opts.hasTrack?.('ending')),
    };
    this.soundtrack = new FinaleSoundtrack(this.cityLength, this.total, songReady, opts.onTrack);
    const plans = this.cities.map((c) => c?.plan).filter((p): p is CityFinalePlan => Boolean(p));
    this.notes = finaleScore(
      this.city ? { plan: this.city.plan, worldIndex: opts.worldIndex } : null,
      hasEnding ? { plans, allGold: this.allGold } : null,
      opts.finishes,
      opts.reducedMotion,
      songReady,
      opts.campaign
    );
    const complete = opts.finishes.length === CAMPAIGN_PIECES && opts.finishes.every((f) => f !== 'empty');
    const toothKind = this.allGold ? STARDUST.tooth : STARDUST.toothMixed;
    this.toothMotes = complete ? stardustMotes(toothKind) : [];
    this.toothAlpha = toothKind.alpha;
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      this.citySeats.push(hasCity && i === opts.worldIndex ? FINALE_TIMES.slot : null);
      this.endingSeats.push(ENDING_TIMES.firstPiece + i * ENDING_TIMES.pieceGap + ENDING_TIMES.pieceFlight);
    }
    const status = finaleClimbStatus(opts.campaign ?? opts.finishes);
    this.atTop = status.left === 0;
    this.climbLeft = status.left;
    this.nextCity = status.next;
    for (let i = 0; i < 110; i++) {
      // Fixed pattern, so the sky is the same every time.
      const a = Math.sin(i * 12.9898) * 43758.5453;
      const b = Math.sin(i * 78.233) * 12543.1234;
      this.stars.push({ x: a - Math.floor(a), y: b - Math.floor(b), r: 0.6 + ((i * 7) % 5) * 0.25, p: i * 1.7 });
    }
  }

  mount(root: HTMLElement): void {
    const shell = document.createElement('div');
    shell.className = 'finale-shell ui-interactive';
    shell.tabIndex = -1;
    shell.setAttribute('role', 'dialog');
    shell.setAttribute('aria-modal', 'true');
    shell.setAttribute('aria-label', this.city ? this.city.cityName : 'Starlight Sparkle');
    const finish = this.city ? this.opts.finishes[this.opts.worldIndex] ?? 'clean' : 'clean';
    const pieces = this.opts.finishes.filter((f) => f !== 'empty').length;
    const city = this.city;
    const nextName = !this.atTop && this.nextCity >= 0 ? this.campaignCities[this.nextCity]?.cityName ?? '' : '';
    shell.innerHTML = `
      <canvas class="finale-canvas finale-canvas3d" aria-hidden="true"></canvas>
      <canvas class="finale-canvas finale-canvas2d" aria-hidden="true"></canvas>
      <div class="finale-text finale-top">
        <div class="finale-line finale-city" data-text="city">${city ? escapeHtml(city.cityName) : ''}</div>
        <div class="finale-line finale-sub" data-text="molar">${this.opts.bonusWorldId ? 'For the bold adventurer' : `Starlight Sparkle: ${pieces} of 5`}</div>
        <div class="finale-line finale-badge finale-badge-${finish}" data-text="badge">${FINISH_LABEL[finish]}</div>
        <div class="finale-line finale-ending-title" data-text="endingTitle">Starlight Sparkle</div>
      </div>
      <div class="finale-line finale-bubble" data-text="bubble">Thank you!</div>
      <div class="finale-text finale-credit" data-text="credit">
        <div class="finale-credit-city"></div>
        <div class="finale-credit-host"><span class="finale-credit-name" data-no-translate></span> • <span class="finale-credit-role"></span></div>
      </div>
      <div class="finale-text finale-bottom">
        <div class="finale-line finale-climb" data-text="climb">${this.atTop ? 'You made it to the top!' : this.climbLeft === 1 ? 'One more to the top!' : `${this.climbLeft} more to the top`}</div>
        <div class="finale-line finale-next" data-text="next">${nextName ? `Next stop: ${escapeHtml(nextName)}` : ''}</div>
        <div class="finale-line finale-thanks" data-text="thanks">Thanks for playing!</div>
        <div class="finale-line finale-perfect" data-text="perfect">Perfect smile!</div>
        <div class="finale-line finale-hint" data-text="hint">Get gold in every city for a surprise.</div>
      </div>
      <button type="button" class="btn btn-sm finale-skip" aria-label="Skip">Skip ›</button>
    `;
    root.appendChild(shell);
    this.shell = shell;
    shell.querySelectorAll<HTMLElement>('[data-text]').forEach((el) => this.textEls.set(el.dataset.text as string, el));
    shell.querySelector<HTMLButtonElement>('.finale-skip')?.addEventListener('click', () => this.skip());
    shell.addEventListener('pointerdown', this.onTap);
    shell.addEventListener('pointerdown', this.onStardustDown);
    shell.addEventListener('pointermove', this.onStardustMove);
    shell.addEventListener('pointerup', this.onStardustUp);
    shell.addEventListener('pointercancel', this.onStardustUp);
    shell.addEventListener('lostpointercapture', this.onStardustUp);
    window.addEventListener('blur', this.releaseStardust);
    window.addEventListener('blur', this.resetControllerSkip);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('keydown', this.onKey, true);
    // A real modal: everything else on the page (Home under the ending replay) is inert until the
    // show ends, so Tab and Shift+Tab cannot reach a button behind it; focus goes back where it was.
    this.releaseModal = holdModalFocus(shell, document.activeElement as HTMLElement | null);
    const card = document.createElement('div');
    card.className = 'finale-card';
    card.setAttribute('aria-hidden', 'true');
    card.innerHTML = `<div class="finale-card-name">${this.city ? escapeHtml(this.city.cityName) : 'Starlight Sparkle'}</div>`;
    shell.prepend(card);
    this.card = card;
    const earliest = performance.now() + CARD_MS;
    this.cardTimer = setTimeout(() => {
      this.prepareStage();
      // Let the browser handle input and paint between building the reflections and shaders
      // and drawing the first frame. A fast device still gets the full opening card.
      this.cardTimer = setTimeout(() => this.begin(), Math.max(0, earliest - performance.now()));
    }, PREPARE_AFTER_MS);
  }

  private prepareStage(): void {
    const shell = this.shell;
    if (!shell) return;
    this.canvas = shell.querySelector('.finale-canvas2d');
    this.ctx = this.canvas?.getContext('2d') ?? null;
    this.canvas3d = shell.querySelector('.finale-canvas3d');
    if (this.canvas3d) {
      // A new opaque WebGL canvas would cover the card in black between the two tasks.
      this.canvas3d.style.opacity = '0';
      try {
        // the GPU stardust's tier, chosen once from the game's tier (at most Medium on Android)
        const android = isNativeAndroid() || /Android/i.test(navigator.userAgent);
        const tier = stardustTier(this.opts.quality ?? 'medium', 0, false, android ? 'medium' : 'ultra');
        const parts: StardustSegment[] = this.opts.kind === 'city' ? ['city'] : this.opts.kind === 'ending' ? ['ending'] : ['city', 'ending'];
        const stage = new FinaleStage3D(
          this.canvas3d,
          this.cities.map((c) => (c ? { art: c.art, plan: c.plan, hostId: getCartridgeById(c.worldId).hostId } : null)),
          Math.max(0, Math.min(CAMPAIGN_PIECES - 1, this.opts.worldIndex)),
          this.opts.finishes,
          this.opts.reducedMotion,
          { tier: stardustDebug.forceClosedForm ? null : tier, parts },
          {
            campaign: this.opts.campaign,
            quality: this.opts.quality, withEnding: parts.includes('ending'),
            inlays: this.opts.inlays, compactHull: this.opts.compactHull,
          }
        );
        if (stage.ok) {
          this.stage3d = stage;
          const st = stage.stardustStatus();
          stardustDebug.status = st;
          diary.stardustChosen(st.backend, st.tier, st.motes, st.reason);
        } else stage.dispose();
      } catch (err) {
        console.warn('[finale] 3D stage unavailable, drawing the 2D show', err);
        // A stage that threw half-built never reached its own dispose(): let its WebGL context go.
        this.canvas3d.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
        this.stage3d = null;
      }
      if (!this.stage3d) {
        this.canvas3d.remove();
        this.canvas3d = null;
      }
    }
  }

  private begin(): void {
    if (!this.shell) return;
    // Graphics may have been lost while the browser had control. The clock is still at zero.
    if (this.stage3d && !this.stage3d.ok) this.drop3DStage();
    // One hidden frame first, so the GPU sets up its buffers (the glow's among them) before the show's
    // clock starts, not on its first visible frame.
    if (this.stage3d && this.canvas3d) {
      this.resize();
      try {
        if (this.city) this.stage3d.renderCity(-this.stage3d.tourLead, this.w, this.h);
        else this.stage3d.renderEnding(0, this.w, this.h, this.allGold);
      } catch {
        // the first visible frame will do it instead
      }
    }
    this.lead = this.city ? this.stage3d?.tourLead ?? 0 : 0;
    if (this.lead > 0 && this.city) this.notes.unshift(...tourNotes(this.city.plan.tonic, this.lead, this.opts.reducedMotion));
    this.cardTimer = null;
    this.startMs = performance.now() + this.lead * 1000;
    this.lastT = -this.lead - 1;
    this.pausedAtMs = null;
    this.pageHidden = document.visibilityState === 'hidden';
    this.syncAway();
    if (this.lead === 0 && this.pausedAtMs === null) this.soundtrack.begin();
    const frame = (): void => {
      this.raf = requestAnimationFrame(frame);
      this.tick();
    };
    this.raf = requestAnimationFrame(frame);
  }

  private drop3DStage(): void {
    // without the 3D there is no opening flight: the flat show starts at its own beginning
    const left = -this.elapsed();
    if (left > 0) this.startMs -= left * 1000;
    this.releaseStardust();
    this.stage3d?.dispose();
    this.stage3d = null;
    this.canvas3d?.remove();
    this.canvas3d = null;
  }

  dispose(): void {
    this.soundtrack.stop();
    this.resetControllerSkip();
    if (this.cardTimer !== null) clearTimeout(this.cardTimer);
    this.cardTimer = null;
    cancelAnimationFrame(this.raf);
    this.releaseStardust();
    this.noteFrames();
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('blur', this.releaseStardust);
    window.removeEventListener('blur', this.resetControllerSkip);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (this.covered) this.opts.onCovered?.(false);
    this.covered = false;
    this.stage3d?.dispose();
    this.stage3d = null;
    this.shell?.remove();
    this.shell = null;
    const release = this.releaseModal;
    this.releaseModal = null;
    release?.();
  }

  /** Follows a Reduce Motion change mid-show (the system setting or the in-app switch). */
  setReducedMotion(reduced: boolean): void {
    this.opts.reducedMotion = reduced;
    this.stage3d?.setReducedMotion(reduced);
  }

  private elapsed(): number {
    if (this.cardTimer !== null) return 0;
    return ((this.pausedAtMs ?? performance.now()) - this.startMs) / 1000;
  }

  /**
   * Development and test builds only (main.ts's debug hook): goes to show time `t`, forwards or back,
   * and holds the clock there so a picture can be taken, or with `run` plays on from it. The recorded
   * song does not follow.
   */
  seekForTesting(t: number, run = false): void {
    if (!import.meta.env.DEV && !diary.TEST_BUILD) return;
    if (this.cardTimer !== null) {
      clearTimeout(this.cardTimer);
      if (!this.canvas) this.prepareStage();
      this.begin();
    }
    const now = performance.now();
    this.startMs = now - t * 1000;
    this.pausedAtMs = run ? null : now;
    this.lastT = t;
    this.noteIdx = this.notes.findIndex((n) => n.t > t);
    if (this.noteIdx < 0) this.noteIdx = this.notes.length;
  }

  private skipAfter(): number {
    const t = this.elapsed();
    return t < this.cityLength ? FINALE_TIMES.skipAfter - this.lead : this.cityLength + ENDING_TIMES.skipAfter;
  }

  /** Skip jumps over the city's show to the ending, if there is one; otherwise ends. */
  private skip(): void {
    if (this.pausedAtMs !== null) return;
    const t = this.elapsed();
    // Skip works only once it shows (a focused, still-hidden button must not end the show), and a
    // skip anywhere in the city part goes on to the grand finale rather than past it.
    if (t < this.skipAfter()) return;
    this.releaseStardust();
    if (this.city && t < this.cityLength && this.total > this.cityLength) {
      this.startMs = performance.now() - this.cityLength * 1000;
      // the ending's Skip is a new choice: it takes its own focus and press
      this.resetControllerSkip();
      this.soundtrack.beginEnding(0);
      this.lastT = this.cityLength;
      while (this.noteIdx < this.notes.length && this.notes[this.noteIdx].t < this.cityLength) this.noteIdx++;
      return;
    }
    this.finish();
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    this.resetControllerSkip();
    cancelAnimationFrame(this.raf);
    this.opts.onDone();
  }

  private tick(): void {
    const t = this.elapsed();
    if (t >= this.total) {
      this.finish();
      return;
    }
    // Notes whose moment has come (none are replayed after a skip).
    const due: FinaleNote[] = [];
    // After a stall (a hidden tab) only the last moment's notes play, never a pile-up.
    const recent = Math.max(this.lastT - 0.05, t - 0.25);
    while (this.noteIdx < this.notes.length && this.notes[this.noteIdx].t <= t) {
      if (this.notes[this.noteIdx].t >= recent) due.push(this.notes[this.noteIdx]);
      this.noteIdx++;
    }
    if (due.length) this.opts.onNotes(due);
    // the city's song starts with the show's own clock, after the opening flight's first part
    if (!this.soundtrack.begun && this.pausedAtMs === null && t >= 0) this.soundtrack.begin();
    // it hands over to the ending's by the same clock, whichever songs are ready
    this.soundtrack.update(t);
    this.lastT = t;

    const cover = this.coverAlpha(t);
    const isCovered = cover >= 0.999;
    if (isCovered !== this.covered) {
      this.covered = isCovered;
      this.opts.onCovered?.(isCovered);
    }
    if (isCovered && this.card) {
      this.card.remove();
      this.card = null;
    }
    const skipBtn = this.shell?.querySelector<HTMLElement>('.finale-skip');
    const canSkip = t >= this.skipAfter();
    skipBtn?.classList.toggle('show', canSkip);
    if (skipBtn) (skipBtn as HTMLButtonElement).disabled = !canSkip;

    this.resize();
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas!.width, this.canvas!.height);
    ctx.globalAlpha = 1;
    if (this.canvas) this.canvas.style.opacity = cover.toFixed(3);
    if (this.canvas3d) this.canvas3d.style.opacity = cover.toFixed(3);
    const stage = this.stage3d;
    const inCity = this.city && t < this.cityLength;
    if (stage) {
      if (inCity) stage.renderCity(t, this.w, this.h);
      else stage.renderEnding(t - this.cityLength, this.w, this.h, this.allGold, t - this.cityLength - this.scatterAt);
      this.watchFrames(stage, t);
    }
    // A shader that failed on this very draw (three reports it on first use): carry on with the
    // 2D show from this same moment, so no black 3D frame is ever shown.
    if (this.stage3d && !this.stage3d.ok) this.drop3DStage();
    if (this.stage3d) {
      if (inCity) this.drawCityOver3D(ctx, this.stage3d, t);
      else this.drawEndingOver3D(ctx, this.stage3d, t - this.cityLength);
    } else if (inCity) this.drawCityFinale(ctx, t);
    else this.drawEnding(ctx, t - this.cityLength);
    this.updateText(t);
  }

  /**
   * The finale's own frame meter and kill switch: the gap since the last frame (a hidden page's gap
   * is a break, never a pause), counted while the GPU stardust is on screen. Two pauses over 50 ms
   * in one stretch, or 2% late frames in 10 s, put the rest of the show on the closed-form swarm.
   * Plain numbers, nothing made per frame.
   */
  private watchFrames(stage: FinaleStage3D, t: number): void {
    const now = performance.now();
    const gapMs = this.lastFrameMs < 0 ? 0 : now - this.lastFrameMs;
    this.lastFrameMs = now;
    const visible = document.visibilityState === 'visible';
    if (gapMs > 0 && gapMs < STARDUST_KILL_SWITCH.breakSec * 1000 && visible) {
      if (this.framesFrom < 0) this.framesFrom = now;
      this.frameCount++;
      if (gapMs > this.usualGapMs * STARDUST_KILL_SWITCH.lateFactor) this.lateFrames++;
      if (gapMs > STARDUST_KILL_SWITCH.stallSec * 1000) this.stallFrames++;
      this.longestGapMs = Math.max(this.longestGapMs, gapMs);
      this.usualGapMs += (Math.min(gapMs, this.usualGapMs * 2) - this.usualGapMs) * 0.02;
    }
    this.stardustMs = Math.max(this.stardustMs, stage.stardustWorkMs());
    const onScreen = stage.stardustOnScreen && visible;
    const forced = stardustDebug.latchAfterSec >= 0 && t >= stardustDebug.latchAfterSec && onScreen;
    if (stardustKillSwitchFrame(this.killSwitch, gapMs / 1000, now / 1000, onScreen) || forced) {
      if (forced) this.killSwitch.latched = true;
      stage.latchStardust();
      stardustDebug.status = stage.stardustStatus();
      this.releaseStardust();
      diary.stardustLatched(forced ? 'forced' : this.killSwitch.reason, t);
    }
  }

  /** The finale's frame summary for the test diary, once, as it ends. */
  private noteFrames(): void {
    if (this.framesFrom < 0 || this.frameCount < 2) return;
    const seconds = (this.lastFrameMs - this.framesFrom) / 1000;
    diary.finaleFrames(seconds > 0 ? Math.round(this.frameCount / seconds) : 0, this.lateFrames, this.stallFrames, Math.round(this.longestGapMs), this.stardustMs);
    this.framesFrom = -1;
  }

  /** How much the show covers the game: fades in at the start, out at the very end. */
  private coverAlpha(t: number): number {
    return smooth01((t + this.lead) / (this.city ? FINALE_TIMES.hushEnd - 0.2 : ENDING_TIMES.fadeEnd));
  }

  private resize(): void {
    const c = this.canvas;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.clientWidth || window.innerWidth;
    const h = c.clientHeight || window.innerHeight;
    if (w !== this.w || h !== this.h || dpr !== this.dpr) {
      this.w = w;
      this.h = h;
      this.dpr = dpr;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
  }

  // ---------------------------------------------------------------- spaces

  /** Half the shorter side of the screen, in CSS pixels: one stage unit. */
  private get unit(): number {
    return Math.min(this.w, this.h) / 2;
  }

  private stageX(x: number): number {
    return this.w / 2 + x * this.unit;
  }

  private stageY(y: number): number {
    return this.h / 2 - y * this.unit;
  }

  private cityScale(viewW: number): number {
    return Math.max(this.w / viewW, this.h / 34);
  }

  /** Screen mapping for the panorama: drawing units → CSS pixels. */
  private cityView(cx: number, viewW: number): { s: number; ox: number; oy: number } {
    const s = this.cityScale(viewW);
    const halfVisible = this.w / s / 2;
    const center = halfVisible >= 32 ? 32 : Math.max(halfVisible - 2, Math.min(66 - halfVisible, cx));
    return { s, ox: this.w / 2 - center * s, oy: this.h * 0.84 };
  }

  // ---------------------------------------------------------------- shared painting

  private paintSky(ctx: CanvasRenderingContext2D, t: number, alpha = 1): void {
    const d = this.dpr;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, this.h);
    g.addColorStop(0, '#01030c');
    g.addColorStop(0.62, '#08122b');
    g.addColorStop(0.84, '#101d3d');
    g.addColorStop(1, '#030712');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.w, this.h);
    for (const s of this.stars) {
      const tw = this.opts.reducedMotion ? 0.8 : 0.55 + 0.45 * Math.sin(t * 1.7 + s.p);
      ctx.globalAlpha = alpha * tw * 0.85;
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(s.x * this.w, s.y * this.h * 0.8, s.r, s.r);
    }
    ctx.globalAlpha = 1;
  }

  /** Draws a city's panorama. `tintAt(run)` gives each run's brightness; `motionTime(run)` its motion clock. */
  private paintCity(
    ctx: CanvasRenderingContext2D,
    city: CityInfo,
    view: { s: number; ox: number; oy: number },
    tintAt: (run: Run) => { level: number; flash: number },
    motionTime: (run: Run) => number | null
  ): void {
    const d = this.dpr;
    // the ground below the skyline
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const ground = ctx.createLinearGradient(0, view.oy, 0, this.h);
    ground.addColorStop(0, '#0b1324');
    ground.addColorStop(1, '#020617');
    ctx.fillStyle = ground;
    ctx.fillRect(0, view.oy, this.w, this.h - view.oy);

    const motions = city.art.motions;
    for (const run of city.runs) {
      const tint = tintAt(run);
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.translate(view.ox, view.oy);
      let glow = 1;
      if (run.group > 0) {
        const motion = motions[run.group - 1];
        const state = skylineMotionState(motion, motionTime(run));
        const pivot = skylineMotionPivot(motion);
        glow = state.glow;
        const px = pivot?.x ?? 0;
        const py = pivot?.y ?? 0;
        ctx.translate((px + state.dx) * view.s, -py * view.s);
        ctx.rotate(-state.angleRad);
        ctx.scale(view.s, -view.s);
        ctx.translate(-px, -py);
      } else {
        ctx.scale(view.s, -view.s);
      }
      const level = run.layer === 'scenery' ? tint.level : tint.level * glow;
      if (run.top) {
        // A black top melts into the night sky behind instead of ending in a hard edge.
        const blackTop = run.top.r + run.top.g + run.top.b < 0.02;
        const g = ctx.createLinearGradient(0, run.minY, 0, run.maxY);
        g.addColorStop(0, css(run.color, level, tint.flash));
        g.addColorStop(1, blackTop ? 'rgba(0,0,0,0)' : css(run.top, level, tint.flash));
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = css(run.color, level, run.layer === 'light' ? tint.flash : 0);
      }
      ctx.fill(run.path);
    }
  }

  /** The city's sign, centred on (sx, sy) in CSS pixels, `radius` pixels for one emblem unit. */
  private paintEmblem(ctx: CanvasRenderingContext2D, city: CityInfo, sx: number, sy: number, radius: number, widthScale = 1, alpha = 1): void {
    const d = this.dpr;
    ctx.globalAlpha = alpha;
    for (const run of city.emblem) {
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.translate(sx, sy);
      ctx.scale(radius * widthScale, -radius);
      ctx.fillStyle = css(run.color);
      ctx.fill(run.path);
    }
    ctx.globalAlpha = 1;
  }

  /** A round piece of the molar in its finish, with the city's sign on it. */
  private paintPiece(
    ctx: CanvasRenderingContext2D,
    city: CityInfo | null,
    finish: MolarFinish,
    sx: number,
    sy: number,
    radius: number,
    spin = 0,
    alpha = 1,
    shine = 0
  ): void {
    const d = this.dpr;
    const width = Math.cos(spin);
    const front = width >= 0;
    const wx = Math.max(0.04, Math.abs(width));
    const [light, dark] = MOLAR_FINISH_COLORS[finish];
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(wx, 1);
    const g = ctx.createRadialGradient(-radius * 0.35, -radius * 0.4, radius * 0.1, 0, 0, radius);
    g.addColorStop(0, css(rgb(light)));
    g.addColorStop(1, css(rgb(dark)));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    // the enamel's edge; Pristine: a thin white edge just inside
    ctx.lineWidth = Math.max(1, radius * (finish === 'pristine' ? 0.05 : 0.08));
    ctx.strokeStyle = hexCss(light);
    if (finish === 'pristine') {
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.93, 0, Math.PI * 2);
    }
    ctx.stroke();
    if (shine > 0.01) {
      ctx.fillStyle = `rgba(255,255,255,${(0.75 * shine).toFixed(3)})`;
      ctx.fill();
    }
    ctx.restore();
    if (front && city) this.paintEmblem(ctx, city, sx, sy, radius * 0.62, wx, alpha);
    ctx.globalAlpha = 1;
  }

  /**
   * The flat show's stardust: one mote as a soft dot with a bright core, added onto what is under it.
   * The caller sets the transform and 'lighter' compositing once for a whole swarm.
   */
  private paintMote(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, tint: number, alpha: number): void {
    if (alpha <= 0.004 || radius <= 0) return;
    // as the 3D sprite: a faint glow out to the mote's radius and a bright core a third of it
    ctx.fillStyle = this.tintCss[tint] ?? '#ffffff';
    ctx.globalAlpha = alpha * 0.3;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.7, radius * 0.32), 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * A piece's school seen face on (as the flat drawing shows the pieces): its orbits in the picture,
   * `px` pixels per molar unit round (sx, sy). Pristine a full school, Polished a few faint motes.
   */
  private paintSchool(ctx: CanvasRenderingContext2D, finish: MolarFinish, sx: number, sy: number, px: number, t: number, spread: number, alpha: number): void {
    if (alpha <= 0.004 || (finish !== 'pristine' && finish !== 'polished')) return;
    const kind = STARDUST[finish];
    const swim = this.opts.reducedMotion ? STARDUST.stillTime : t;
    const o = this.moteAt;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.schoolMotes[finish]) {
      stardustOffset(m, swim, o);
      this.paintMote(ctx, sx + o[0] * spread * px, sy - o[2] * spread * px, m.size * STARDUST.moteSize * px, m.tint, alpha * kind.alpha * stardustTwinkle(m, swim));
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  /**
   * The finished tooth's swarm round the crown's middle (sx, sy), face on like the flat tooth: the
   * motes behind it (`front` false) before the tooth is drawn, the ones in front after.
   */
  private paintToothSwarm(ctx: CanvasRenderingContext2D, sx: number, sy: number, px: number, t: number, spread: number, alpha: number, front: boolean): void {
    if (alpha <= 0.004) return;
    const swim = this.opts.reducedMotion ? STARDUST.stillTime : t;
    const o = this.moteAt;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    for (const m of this.toothMotes) {
      stardustOffset(m, swim, o);
      if (o[1] >= 0 !== front) continue;
      this.paintMote(ctx, sx + o[0] * spread * px, sy - o[2] * spread * px, m.size * STARDUST.moteSize * px, m.tint, alpha * this.toothAlpha * stardustTwinkle(m, swim));
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  /** A piece's glow in its finish's light colour, at the finish's own brightness. */
  private paintFinishGlow(ctx: CanvasRenderingContext2D, finish: MolarFinish, sx: number, sy: number, radius: number, alpha: number): void {
    const glow = MOLAR_FINISH_GLOW[finish];
    this.paintGlow(ctx, sx, sy, radius, hexCss(glow.color, glow.peak), alpha);
  }

  private paintGlow(ctx: CanvasRenderingContext2D, sx: number, sy: number, radius: number, color: string, alpha: number): void {
    if (alpha <= 0.01) return;
    const d = this.dpr;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = g;
    ctx.fillRect(sx - radius, sy - radius, radius * 2, radius * 2);
    ctx.globalAlpha = 1;
  }

  /** The prize molar at a stage position; `placed` says which cusps are filled right now. */
  private paintMolar(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    scale: number,
    alpha: number,
    placed: (i: number) => MolarFinish,
    shineIndex = -1,
    shine = 0,
    bodyFinish: MolarFinish = 'empty',
    t = 0,
    seats: readonly (number | null)[] = [],
    schools = 1,
    scatter = 1
  ): void {
    if (alpha <= 0.01) return;
    const d = this.dpr;
    const u = this.unit;
    const px = (x: number): number => this.stageX(cx + x * scale);
    const py = (y: number): number => this.stageY(cy + y * scale);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.globalAlpha = alpha;
    // crown: a rounded block with a lobe under each cusp, with a cool grey edge
    const k = scale * u;
    const crownPath = (grow: number): void => {
      const c = PRIZE_MOLAR.core;
      ctx.beginPath();
      ctx.roundRect(px(c.x) - grow * k, py(c.y + c.h) - grow * k, (c.w + grow * 2) * k, (c.h + grow * 2) * k, (c.r + grow) * k);
      for (const cusp of PRIZE_MOLAR.cusps) {
        ctx.moveTo(px(cusp.x) + (PRIZE_MOLAR.lobeRadius + grow) * k, py(cusp.y));
        ctx.arc(px(cusp.x), py(cusp.y), (PRIZE_MOLAR.lobeRadius + grow) * k, 0, Math.PI * 2);
      }
    };
    crownPath(0.05);
    ctx.fillStyle = hexCss(PRIZE_LOOK.crownEdge);
    ctx.fill();
    crownPath(0);
    const bx = px(PRIZE_MOLAR.bodyCenter.x);
    const by = py(PRIZE_MOLAR.bodyCenter.y);
    if (bodyFinish === 'empty') {
      ctx.fillStyle = hexCss(PRIZE_LOOK.recess);
    } else {
      const [light, dark] = MOLAR_FINISH_COLORS[bodyFinish];
      const g = ctx.createRadialGradient(bx - k * 0.35, by - k * 0.35, k * 0.1, bx, by, k * 1.2);
      g.addColorStop(0, css(rgb(light)));
      g.addColorStop(1, css(rgb(dark)));
      ctx.fillStyle = g;
    }
    ctx.fill();
    // groove
    ctx.beginPath();
    PRIZE_MOLAR.groove.forEach((p, i) => (i === 0 ? ctx.moveTo(px(p.x), py(p.y)) : ctx.lineTo(px(p.x), py(p.y))));
    ctx.lineWidth = Math.max(1, u * scale * 0.025);
    ctx.strokeStyle = 'rgba(148,163,184,0.55)';
    ctx.stroke();
    // cusps
    const r = PRIZE_MOLAR.cuspRadius * scale * u;
    PRIZE_MOLAR.cusps.forEach((c, i) => {
      const finish = placed(i);
      const sx = px(c.x);
      const sy = py(c.y);
      if (finish === 'empty') {
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.globalAlpha = alpha * 0.7;
        ctx.setLineDash([Math.max(2, r * 0.18), Math.max(2, r * 0.14)]);
        ctx.beginPath();
        ctx.arc(sx, sy, r * 0.92, 0, Math.PI * 2);
        ctx.lineWidth = Math.max(1, r * 0.07);
        ctx.strokeStyle = 'rgba(226,232,240,0.6)';
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = alpha;
      } else {
        this.paintPiece(ctx, this.cities[i], finish, sx, sy, r, 0, alpha, i === shineIndex ? shine : 0);
        // its school of stardust, puffing out as the piece seats
        const seat = seats[i] ?? null;
        const puff = seat === null ? null : stardustPuff(t - seat, this.opts.reducedMotion, this.puffNow);
        this.paintSchool(ctx, finish, sx, sy, scale * u, t, (puff ? puff.spread : 1) * scatter, alpha * schools * (puff ? puff.alpha : 1));
      }
    });
    ctx.globalAlpha = 1;
  }

  private paintProbe(ctx: CanvasRenderingContext2D, sx: number, sy: number, radius: number, alpha: number, t: number): void {
    if (alpha <= 0.01) return;
    this.paintGlow(ctx, sx, sy, radius * 3.2, 'rgba(94,234,212,0.55)', alpha);
    const d = this.dpr;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.globalAlpha = alpha;
    // bristle tuft
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = Math.max(1, radius * 0.16);
    ctx.lineCap = 'round';
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(sx + k * radius * 0.3, sy + radius * 0.7);
      ctx.lineTo(sx + k * radius * 0.42, sy + radius * 1.25 + Math.sin(t * 20 + k) * radius * 0.06);
      ctx.stroke();
    }
    const g = ctx.createRadialGradient(sx - radius * 0.3, sy - radius * 0.35, radius * 0.1, sx, sy, radius);
    g.addColorStop(0, '#ccfbf1');
    g.addColorStop(0.45, '#2dd4bf');
    g.addColorStop(1, '#0f766e');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = Math.max(1, radius * 0.14);
    ctx.strokeStyle = '#a7f3d0';
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(sx + radius * 0.28, sy - radius * 0.12, radius * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  /** One spark: a faint halo, a short streak and a bright core. Drawn with additive light, so they glow. */
  private paintSpark(ctx: CanvasRenderingContext2D, x: number, y: number, px: number, py: number, color: string, size: number, alpha: number): void {
    if (alpha <= 0.01) return;
    ctx.globalAlpha = alpha * 0.22;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, size * 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(x, y);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, size * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  /**
   * A host (or two) rising at the bottom edge in a gold-rimmed cameo, one hand waving out past its
   * frame. The native app draws the same in FinalePainter.paintHost.
   */
  private paintHost(ctx: CanvasRenderingContext2D, city: CityInfo, side: 'left' | 'right', rise: number, wave: number): { x: number; y: number } | null {
    if (rise <= 0.01) return null;
    const d = this.dpr;
    const u = this.unit;
    const halfW = this.w / 2 / u;
    const halfH = this.h / 2 / u;
    const baseX = side === 'left' ? -halfW + 0.42 : halfW - 0.42;
    const baseY = -halfH - (1 - rise) * 0.8;
    let head: { x: number; y: number } | null = null;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    for (let p = city.people - 1; p >= 0; p--) {
      // the one who waves stands nearer the middle; a second host stands behind, nearer the edge
      const x = baseX + (side === 'left' ? 1 : -1) * (city.people - 1 - p) * 0.34;
      const s = u * (p === 0 ? 1 : 0.9);
      const cx = this.stageX(x);
      const foot = this.stageY(baseY);
      const cy = foot - 0.4 * s;
      const r = 0.3 * s;
      ctx.fillStyle = '#0b1530';
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      const glow = ctx.createRadialGradient(cx, cy - 0.08 * s, 0, cx, cy - 0.08 * s, r);
      glow.addColorStop(0, css(city.accent, 1, 0, 0.55));
      glow.addColorStop(1, css(city.accent, 1, 0, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      // the portrait, inside the frame
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.96, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = css(city.accent);
      ctx.beginPath();
      ctx.roundRect(cx - 0.2 * s, cy + 0.08 * s, 0.4 * s, 0.4 * s, 0.14 * s);
      ctx.fill();
      const headY = cy - 0.04 * s;
      ctx.fillStyle = css(city.skin);
      ctx.beginPath();
      ctx.arc(cx, headY, 0.12 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1f2937';
      ctx.beginPath();
      ctx.arc(cx, headY - 0.02 * s, 0.125 * s, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(cx - 0.042 * s, headY + 0.019 * s, 0.015 * s, 0, Math.PI * 2);
      ctx.arc(cx + 0.042 * s, headY + 0.019 * s, 0.015 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.017 * s;
      ctx.beginPath();
      ctx.arc(cx, headY + 0.042 * s, 0.046 * s, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
      ctx.restore();
      // the frame
      ctx.strokeStyle = '#f2bf4f';
      ctx.lineWidth = 0.035 * s;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,247,214,0.6)';
      ctx.lineWidth = 0.008 * s;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 0.03 * s, 0, Math.PI * 2);
      ctx.stroke();
      // the waving arm, reaching out past the frame toward the middle of the screen
      const toward = (side === 'left' ? 1 : -1) * (p === 0 ? 1 : -1);
      const shx = cx + toward * 0.17 * s;
      const shy = cy + 0.14 * s;
      const a = -1.0 + (p === 0 ? wave : -wave * 0.8);
      const hx = shx + toward * Math.cos(a) * 0.3 * s;
      const hy = shy + Math.sin(a) * 0.3 * s;
      ctx.strokeStyle = css(city.skin);
      ctx.lineCap = 'round';
      ctx.lineWidth = 0.07 * s;
      ctx.beginPath();
      ctx.moveTo(shx, shy);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = css(city.skin);
      ctx.beginPath();
      ctx.arc(hx, hy, 0.05 * s, 0, Math.PI * 2);
      ctx.fill();
      if (p === 0) head = { x: cx, y: foot - 0.76 * s };
    }
    return head;
  }

  // ---------------------------------------------------------------- the city finale

  private drawCityFinale(ctx: CanvasRenderingContext2D, t: number): void {
    const city = this.city!;
    const rm = this.opts.reducedMotion;
    const plan = city.plan;
    const T = FINALE_TIMES;
    this.paintSky(ctx, t);
    const cam = finaleCamera(t, rm);
    const view = this.cityView(cam.cx, cam.viewW);
    const showT = t - T.blazeEnd;
    this.paintCity(
      ctx,
      city,
      view,
      (run) => finaleCityTint(t, run.cx, run.layer, plan.show, rm),
      (run) => {
        if (rm) return null;
        const pass = finalePassTime(run.cx, false);
        return t > pass ? t - pass : null;
      }
    );

    const d = this.dpr;
    const toX = (x: number): number => view.ox + x * view.s;
    const toY = (y: number): number => view.oy - y * view.s;
    const dim = finaleBackdropDim(t);

    // the show (city space)
    this.paintShow(ctx, city, view, showT, rm ? 0 : dim, rm);

    // the mountain the cities climb
    this.paintMountain(ctx, t);

    // the probe, with a short trail (in front of the molar once it lifts off from the summit)
    const drawProbe = (): void => {
      const probe = finaleProbe(t, rm, this.opts.worldIndex, this.atTop);
      if (probe.space !== 'hidden') {
        const toScreen = (p: { space: string; x: number; y: number }): { x: number; y: number } =>
          p.space === 'city' ? { x: toX(p.x), y: toY(p.y) } : { x: this.stageX(p.x), y: this.stageY(p.y) };
        const radius = probe.space === 'city' ? 0.42 * view.s : 0.075 * this.unit;
        if (!rm) {
          ctx.setTransform(d, 0, 0, d, 0, 0);
          for (let k = 8; k >= 1; k--) {
            const past = finaleProbe(t - k * 0.035, rm, this.opts.worldIndex, this.atTop);
            if (past.space !== probe.space) continue;
            const p = toScreen(past);
            ctx.globalAlpha = 0.5 * (1 - k / 9);
            ctx.fillStyle = '#5eead4';
            ctx.beginPath();
            ctx.arc(p.x, p.y, radius * (0.6 - k * 0.04), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.globalAlpha = 1;
        }
        const p = toScreen(probe);
        this.paintProbe(ctx, p.x, p.y, radius, probe.alpha, t);
      }
    };
    if (t < T.climbEnd) drawProbe();

    // the host
    const host = finaleHost(t, rm);
    this.placeBubble(this.paintHost(ctx, city, plan.hostSide, host.rise, host.wave), plan.hostSide);

    // the emblem rocket and its sparks
    const rocket = finaleEmblemRocket(t);
    if (rocket && !rm) this.paintGlow(ctx, this.stageX(rocket.x), this.stageY(rocket.y), 0.06 * this.unit, 'rgba(254,243,199,0.95)', 1);
    if (t >= T.emblemBurst && t < T.gatherEnd) {
      const shape = finaleEmblemShape(t);
      if (shape.alpha > 0.01) {
        const sx = this.stageX(rm ? FINALE_EMBLEM.x : shape.x);
        const sy = this.stageY(rm ? FINALE_EMBLEM.y : shape.y);
        const r = (rm ? FINALE_EMBLEM.scale : shape.scale) * this.unit;
        this.paintGlow(ctx, sx, sy, r * 1.7, 'rgba(255,251,235,0.4)', shape.alpha);
        this.paintEmblem(ctx, city, sx, sy, r, 1, shape.alpha);
      }
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.lineCap = 'round';
      if (!rm) {
        ctx.globalCompositeOperation = 'lighter';
        city.targets.forEach((target, i) => {
          const s = finaleEmblemSpark(target, i, t);
          if (!s) return;
          const x = this.stageX(s.x);
          const y = this.stageY(s.y);
          this.paintSpark(ctx, x, y, x, y, css(rgb(target.color)), Math.max(1.6, 0.0085 * this.unit), s.alpha);
        });
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
    }

    // the molar
    const molar = finaleMolar(t, rm);
    const finish = this.opts.finishes[this.opts.worldIndex] ?? 'clean';
    if (molar.alpha > 0) {
      this.paintGlow(ctx, this.stageX(molar.x), this.stageY(molar.y), 1.1 * molar.scale * this.unit, hexCss(PRIZE_LOOK.rim, 0.22), molar.alpha);
      this.paintMolar(
        ctx,
        molar.x,
        molar.y,
        PRIZE_MOLAR.scale * molar.scale,
        molar.alpha,
        (i) => (i === this.opts.worldIndex ? (t >= T.slot ? finish : 'empty') : this.opts.finishes[i] ?? 'empty'),
        this.opts.worldIndex,
        finaleSlotShine(t),
        'empty',
        t,
        this.citySeats
      );
    }

    // the piece (stage space)
    const piece = finalePiece(t, this.opts.worldIndex, rm);
    if (piece.visible) {
      const sx = this.stageX(piece.x);
      const sy = this.stageY(piece.y);
      const r = PIECE_RADIUS * piece.scale * this.unit;
      const held = t >= T.meet && t < T.prizeEnd;
      if (held && !rm) this.paintRays(ctx, sx, sy, r * 3.2, t);
      this.paintFinishGlow(ctx, finish, sx, sy, r * 2.6 * piece.glow, piece.alpha);
      this.paintPiece(ctx, city, finish, sx, sy, r, piece.spin, piece.alpha);
      // its school puffs out as the probe takes it, in the piece's own units
      const puff = stardustPuff(t - T.meet, rm, this.puffNow);
      this.paintSchool(ctx, finish, sx, sy, r / (PRIZE_MOLAR.cuspRadius * 0.88), t, puff.spread, puff.alpha * piece.alpha);
    }

    if (t >= T.climbEnd) drawProbe();
    this.paintFlatWormhole(ctx, t);
    this.paintCityVeils(ctx, t, 0.7);
  }

  /**
   * The 2D layer over the 3D show: the window at the end of the wormhole, the host and their words;
   * the 3D stage draws the rest.
   */
  private drawCityOver3D(ctx: CanvasRenderingContext2D, stage: FinaleStage3D, t: number): void {
    const city = this.city!;
    const win = stage.wormholeWindowOnScreen(t, this.w, this.h);
    if (win) {
      this.paintWormholeWindow(ctx, win.x, win.y, win.r, this.nextCity, 2, t, win.alpha, 3, true);
      // Reduce Motion: the next city cross-fades up to fill the screen instead of the dive
      if (win.fill > 0.01) this.paintWormholeWindow(ctx, this.w / 2, this.h / 2, Math.hypot(this.w, this.h), this.nextCity, 2, t, win.fill, 3, true);
    }
    const host = finaleHost(t, this.opts.reducedMotion);
    this.placeBubble(this.paintHost(ctx, city, city.plan.hostSide, host.rise, host.wave), city.plan.hostSide);
    // in 3D the bloom carries the moment the probe takes the piece; only a soft flash
    this.paintCityVeils(ctx, t, 0.22);
  }

  /**
   * The flat show's wormhole (no 3D): a ring of teeth opens high over the mountain with the next
   * city inside, then from the dive the picture zooms until that city fills the screen.
   */
  private paintFlatWormhole(ctx: CanvasRenderingContext2D, t: number): void {
    const T = FINALE_TIMES;
    if (t < T.portalOpen || t >= T.end) return;
    const rm = this.opts.reducedMotion;
    const open = rm ? smooth01((t - T.portalOpen) / 0.6) : backOutN((t - T.portalOpen) / 0.6);
    const cover = Math.hypot(this.w, this.h);
    const r0 = 0.32 * this.unit;
    const x0 = this.stageX(PORTAL_STAGE.x);
    const y0 = Math.max(r0 * 1.4, this.stageY(PORTAL_STAGE.y));
    const zoom = rm ? 0 : smooth01((t - T.dive) / (T.end - T.dive));
    const r = r0 * Math.pow(cover / r0, zoom);
    const x = lerpN(x0, this.w / 2, zoom);
    const y = lerpN(y0, this.h / 2, zoom);
    const alpha = smooth01((t - (T.portalOpen + 0.5)) / 0.5);
    this.paintWormholeWindow(ctx, x, y, r * 0.8 * Math.max(0, open), this.nextCity, 2, t, alpha, 3, true);
    this.paintToothRing(ctx, x, y, r * Math.max(0, open), rm ? 0 : (t - T.portalOpen) * 0.8, 1);
    const fill = rm ? smooth01((t - (T.dive + 0.5)) / 1.0) : 0;
    if (fill > 0.01) this.paintWormholeWindow(ctx, this.w / 2, this.h / 2, cover, this.nextCity, 2, t, fill, 3, true);
  }

  /**
   * A round window onto city `cityIndex` (-1: the way to the Starlight Sparkle), lit up under its own
   * sky. In that sky floats a little ring of teeth holding the city after it, which holds the next,
   * `depth` rings down: the wormhole goes on and on.
   */
  private paintWormholeWindow(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    cityIndex: number,
    depth: number,
    t: number,
    alpha: number,
    branches = 3,
    withProbe = false
  ): void {
    if (r < 1.5 || alpha <= 0.01) return;
    const d = this.dpr;
    const city = cityIndex >= 0 ? this.campaignCities[cityIndex] : null;
    ctx.save();
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    // once the window is bigger than the screen the picture inside stops growing: we have arrived
    const rc = Math.min(r, Math.max(this.w, this.h) * 0.6);
    const glow = city ? city.accent : rgb(PRIZE_LOOK.starlight);
    const sky = ctx.createLinearGradient(0, cy - rc, 0, cy + rc);
    sky.addColorStop(0, '#020617');
    sky.addColorStop(0.5, '#0b1a3a');
    sky.addColorStop(0.74, `rgb(${Math.round(30 + glow.r * 90)},${Math.round(30 + glow.g * 70)},${Math.round(60 + glow.b * 80)})`);
    sky.addColorStop(1, '#030712');
    ctx.fillStyle = sky;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    for (let k = 0; k < 28; k++) {
      const sx = cx + (finaleHash(k, 31) * 2 - 1) * rc;
      const sy = cy - rc + finaleHash(k, 37) * rc * 1.1;
      const size = Math.min(2, Math.max(1, rc * 0.006));
      ctx.fillStyle = '#e2e8f0';
      ctx.globalAlpha = alpha * (0.4 + 0.5 * finaleHash(k, 41));
      ctx.fillRect(sx, sy, size, size);
    }
    ctx.globalAlpha = alpha;
    if (city) {
      if (r >= 8) {
        const s = (rc * 2) / 46;
        const view = { s, ox: cx - 32 * s, oy: cy + rc * 0.52 };
        this.paintCity(ctx, city, view, () => ({ level: 1, flash: 0 }), () => (this.opts.reducedMotion ? null : t));
      }
    } else {
      // the last city leads to the Starlight Sparkle: a cool starlight glow, white at its heart
      ctx.setTransform(d, 0, 0, d, 0, 0);
      this.paintGlow(ctx, cx, cy, rc * 0.9, hexCss(PRIZE_LOOK.starlight, 0.85), alpha);
      this.paintGlow(ctx, cx, cy, rc * 0.35, 'rgba(255,255,255,0.95)', alpha);
    }
    if (depth > 0 && city) {
      // little wormholes in this city's sky: to the next city, and (at the top) the ones after it
      const spots = [
        { dx: 0.32, dy: -0.36, size: 0.17 },
        { dx: -0.4, dy: -0.42, size: 0.12 },
        { dx: 0.0, dy: -0.66, size: 0.09 },
      ].slice(0, Math.max(1, branches));
      const spin = this.opts.reducedMotion ? 0 : t * 0.9;
      spots.forEach((spot, n) => {
        const ir = rc * spot.size;
        if (ir < 3) return;
        const ix = cx + rc * spot.dx;
        const iy = cy + rc * spot.dy;
        this.paintWormholeWindow(ctx, ix, iy, ir * 0.8, (cityIndex + 1 + n) % CAMPAIGN_PIECES, depth - 1, t, alpha, 1);
        this.paintToothRing(ctx, ix, iy, ir, n % 2 === 0 ? spin : -spin, alpha);
      });
    }
    if (withProbe && city) {
      // our probe's tiny double, waiting in the next city's sky: it nods back as we fly in
      const nod = finaleHelloBack(t, this.opts.reducedMotion);
      this.paintProbe(ctx, cx - rc * 0.14, cy - rc * 0.05 + nod * rc * 0.03, rc * 0.07, alpha, t);
    }
    ctx.restore();
  }

  /** The glassy edge of a city bubble: a white-to-ice rim and a little shine at the top left. */
  private paintBubbleRim(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number): void {
    if (r < 2 || alpha <= 0.01) return;
    const d = this.dpr;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(1, r * 0.09);
    const rim = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
    rim.addColorStop(0, '#ffffff');
    rim.addColorStop(0.5, hexCss(PRIZE_LOOK.link));
    rim.addColorStop(1, hexCss(PRIZE_LOOK.rain));
    ctx.strokeStyle = rim;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = alpha * 0.55;
    ctx.lineWidth = Math.max(1, r * 0.07);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.72, Math.PI * 1.08, Math.PI * 1.42);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /** A ring of little teeth, crowns pointing in: Clean, every third one Polished. */
  private paintToothRing(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, spin: number, alpha: number): void {
    if (r < 2 || alpha <= 0.01) return;
    const d = this.dpr;
    const u = r * 0.3;
    ctx.globalAlpha = alpha;
    for (let j = 0; j < 12; j++) {
      const a = spin + (j / 12) * Math.PI * 2;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.rotate(a - Math.PI / 2);
      ctx.scale(u, u);
      ctx.beginPath();
      ctx.moveTo(-0.5, 0.05);
      ctx.lineTo(-0.5, -0.32);
      ctx.quadraticCurveTo(-0.5, -0.62, -0.24, -0.6);
      ctx.quadraticCurveTo(0, -0.44, 0.24, -0.6);
      ctx.quadraticCurveTo(0.5, -0.62, 0.5, -0.32);
      ctx.lineTo(0.5, 0.05);
      ctx.quadraticCurveTo(0.46, 0.55, 0.26, 0.68);
      ctx.quadraticCurveTo(0.12, 0.36, 0, 0.26);
      ctx.quadraticCurveTo(-0.12, 0.36, -0.26, 0.68);
      ctx.quadraticCurveTo(-0.46, 0.55, -0.5, 0.05);
      ctx.closePath();
      const [light, dark] = MOLAR_FINISH_COLORS[j % 3 === 0 ? 'polished' : 'clean'];
      const g = ctx.createLinearGradient(0, -0.6, 0, 0.7);
      g.addColorStop(0, hexCss(light));
      g.addColorStop(1, hexCss(dark));
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = 0.06;
      ctx.strokeStyle = 'rgba(100,116,139,0.6)';
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private placeBubble(head: { x: number; y: number } | null, side: 'left' | 'right'): void {
    const bubble = this.textEls.get('bubble');
    if (bubble && head) {
      bubble.style.left = `${head.x}px`;
      bubble.style.top = `${head.y}px`;
      bubble.classList.toggle('finale-bubble-right', side === 'right');
    }
  }

  /** The flash as the probe takes the piece, and the fade at the end (to light, or to the ending). */
  private paintCityVeils(ctx: CanvasRenderingContext2D, t: number, flashStrength: number): void {
    const T = FINALE_TIMES;
    const rm = this.opts.reducedMotion;
    const d = this.dpr;
    const flash = t >= T.meet && !rm ? Math.exp(-(t - T.meet) / 0.12) * flashStrength : 0;
    // only the last moment fades, so the next city at the end of the wormhole stays in sight
    const toLight = this.total > this.cityLength ? 0 : smooth01((t - (T.end - 0.3)) / 0.3);
    const toDark = this.total > this.cityLength ? smooth01((t - (T.end - 0.3)) / 0.3) : 0;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    if (flash > 0.01) {
      ctx.globalAlpha = flash;
      ctx.fillStyle = hexCss(PRIZE_LOOK.flash);
      ctx.fillRect(0, 0, this.w, this.h);
    }
    if (toLight > 0.01) {
      ctx.globalAlpha = toLight;
      ctx.fillStyle = '#e6fffa';
      ctx.fillRect(0, 0, this.w, this.h);
    }
    if (toDark > 0.01) {
      ctx.globalAlpha = toDark;
      ctx.fillStyle = '#01030c';
      ctx.fillRect(0, 0, this.w, this.h);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * The mountain the campaign climbs: a ledge per city with its coin once cleaned, a path that
   * lights up as far as the player has climbed, and the Starlight Sparkle waiting on the peak.
   */
  private paintMountain(ctx: CanvasRenderingContext2D, t: number): void {
    const rm = this.opts.reducedMotion;
    const m = finaleMountain(t, rm);
    if (m.alpha <= 0.01) return;
    const d = this.dpr;
    const T = FINALE_TIMES;
    const X = (x: number): number => this.stageX(x);
    const Y = (y: number): number => this.stageY(y + m.dy);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.globalAlpha = m.alpha;
    // the goal glows on the peak; at the top it blazes
    const blaze = this.atTop && t >= T.summitHop ? Math.min(1, 0.6 + Math.exp(-(t - T.summitHop) / 0.5)) : 0.35 + (rm ? 0 : 0.1 * Math.sin(t * 3));
    this.paintGlow(ctx, X(MOUNTAIN.summit.x), Y(MOUNTAIN.summit.y), (this.atTop && t >= T.summitHop ? 0.9 : 0.5) * this.unit, hexCss(PRIZE_LOOK.starlight, 0.55), m.alpha * blaze);
    // the climb ends at the stars: a few twinkling round the summit (still under Reduce Motion)
    SUMMIT_STARS.forEach((star, k) => {
      const tw = summitStarTwinkle(k, t, rm);
      this.paintGlow(ctx, X(star.x), Y(star.y), 0.045 * star.size * this.unit, hexCss(k % 2 === 0 ? PRIZE_LOOK.starlight : 0xffffff, 0.95), m.alpha * tw);
    });
    // and specks of stardust drift down from the stars beside the tooth (held still under Reduce Motion)
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    for (let j = 0; j < SUMMIT_MOTES; j++) {
      const mote = summitMote(j, t, rm, this.summitNow);
      this.paintMote(ctx, X(mote.x), Y(mote.y), 0.012 * mote.size * this.unit, j % 2 === 0 ? 1 : 0, m.alpha * mote.alpha);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.globalAlpha = m.alpha;
    ctx.beginPath();
    MOUNTAIN.outline.forEach((p, i) => (i === 0 ? ctx.moveTo(X(p.x), Y(p.y)) : ctx.lineTo(X(p.x), Y(p.y))));
    ctx.closePath();
    const body = ctx.createLinearGradient(0, Y(0.5), 0, Y(-1.1));
    body.addColorStop(0, '#5b6b8c');
    body.addColorStop(0.45, '#26324d');
    body.addColorStop(1, '#0b1222');
    ctx.fillStyle = body;
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, this.unit * 0.008);
    ctx.strokeStyle = 'rgba(203,213,225,0.45)';
    ctx.stroke();
    ctx.beginPath();
    MOUNTAIN.snow.forEach((p, i) => (i === 0 ? ctx.moveTo(X(p.x), Y(p.y)) : ctx.lineTo(X(p.x), Y(p.y))));
    ctx.closePath();
    ctx.fillStyle = '#e2e8f0';
    ctx.fill();

    // the path: lit as far as the player has climbed
    const here = this.opts.worldIndex;
    const earned = (i: number): boolean =>
      i === here ? t >= T.climbHop : (this.opts.finishes[i] ?? 'empty') !== 'empty';
    const stops = [MOUNTAIN.foot, ...MOUNTAIN.ledges, MOUNTAIN.summitStand];
    ctx.lineCap = 'round';
    for (let k = 0; k + 1 < stops.length; k++) {
      const done = k < CAMPAIGN_PIECES ? earned(k) : this.atTop && t >= T.summitHop;
      ctx.setLineDash(done ? [] : [Math.max(2, this.unit * 0.012), Math.max(3, this.unit * 0.02)]);
      ctx.lineWidth = Math.max(2, this.unit * (done ? 0.014 : 0.009));
      ctx.strokeStyle = done ? hexCss(PRIZE_LOOK.link) : 'rgba(226,232,240,0.45)';
      ctx.beginPath();
      ctx.moveTo(X(stops[k].x), Y(stops[k].y));
      ctx.lineTo(X(stops[k + 1].x), Y(stops[k + 1].y));
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // the ledges, each with its city's coin beside it once that city is clean
    const coinR = 0.072 * this.unit;
    MOUNTAIN.ledges.forEach((p, i) => {
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.globalAlpha = m.alpha;
      ctx.fillStyle = earned(i) ? hexCss(PRIZE_LOOK.ledge) : '#475569';
      ctx.beginPath();
      ctx.ellipse(X(p.x), Y(p.y) + this.unit * 0.075, this.unit * 0.1, this.unit * 0.025, 0, 0, Math.PI * 2);
      ctx.fill();
      const side = p.x < 0 ? -1 : 1;
      const cx = X(p.x + side * 0.17);
      const cy = Y(p.y + 0.02);
      if (earned(i)) {
        const pop = i === here ? (rm ? 1 : backOutN((t - T.climbHop) / 0.35)) : 1;
        this.paintPiece(ctx, this.cities[i], this.opts.finishes[i] ?? 'clean', cx, cy, coinR * pop, 0, m.alpha);
      } else {
        ctx.setLineDash([Math.max(2, coinR * 0.25), Math.max(2, coinR * 0.2)]);
        ctx.lineWidth = Math.max(1, coinR * 0.12);
        ctx.strokeStyle = 'rgba(226,232,240,0.5)';
        ctx.beginPath();
        ctx.arc(cx, cy, coinR * 0.9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    });
    ctx.globalAlpha = 1;
  }

  /** A city's celebration over its skyline: fireworks and its own special (beads, balloons, shooting stars). */
  private paintShow(ctx: CanvasRenderingContext2D, city: CityInfo, view: { s: number; ox: number; oy: number }, showT: number, dim: number, rm: boolean): void {
    const d = this.dpr;
    const plan = city.plan;
    const toX = (x: number): number => view.ox + x * view.s;
    const toY = (y: number): number => view.oy - y * view.s;
  if (showT >= 0) {
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.lineCap = 'round';
      if (plan.show === 'beads') {
        for (const bead of finaleBeads(showT)) {
          ctx.globalAlpha = dim;
          ctx.fillStyle = css(rgb(bead.color));
          ctx.beginPath();
          ctx.arc(toX(bead.x), toY(bead.y), Math.max(2, 0.17 * view.s), 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255,255,255,0.7)';
          ctx.beginPath();
          ctx.arc(toX(bead.x) - 0.05 * view.s, toY(bead.y) - 0.05 * view.s, Math.max(1, 0.05 * view.s), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (plan.show === 'balloons') {
        for (const b of finaleBalloons(showT)) {
          const bx = toX(b.x);
          const by = toY(b.y);
          const r = 0.75 * view.s;
          ctx.globalAlpha = dim;
          ctx.fillStyle = css(rgb(b.color));
          ctx.beginPath();
          ctx.arc(bx, by, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = css(rgb(b.color2));
          ctx.beginPath();
          ctx.ellipse(bx, by, r * 0.36, r, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = Math.max(1, 0.04 * view.s);
          ctx.beginPath();
          ctx.moveTo(bx - r * 0.45, by + r * 0.85);
          ctx.lineTo(bx - r * 0.25, by + r * 1.45);
          ctx.moveTo(bx + r * 0.45, by + r * 0.85);
          ctx.lineTo(bx + r * 0.25, by + r * 1.45);
          ctx.stroke();
          ctx.fillStyle = '#8b5e34';
          ctx.fillRect(bx - r * 0.3, by + r * 1.45, r * 0.6, r * 0.38);
        }
      }
      // no shooting stars under Reduce Motion, as in the 3D show and the app
      if (plan.show === 'meteors' && !this.opts.reducedMotion) {
        for (const m of finaleMeteors(showT)) {
          const g = ctx.createLinearGradient(toX(m.tailX), toY(m.tailY), toX(m.x), toY(m.y));
          g.addColorStop(0, 'rgba(255,255,255,0)');
          g.addColorStop(1, `rgba(255,255,255,${m.alpha.toFixed(3)})`);
          ctx.globalAlpha = 1;
          ctx.strokeStyle = g;
          ctx.lineWidth = Math.max(1.5, 0.08 * view.s);
          ctx.beginPath();
          ctx.moveTo(toX(m.tailX), toY(m.tailY));
          ctx.lineTo(toX(m.x), toY(m.y));
          ctx.stroke();
        }
      }
      ctx.globalCompositeOperation = 'lighter';
      plan.bursts.forEach((burst, b) => {
        const rocket = finaleRocket(burst, showT, plan.show);
        if (rocket && !rm) {
          this.paintGlow(ctx, toX(rocket.x), toY(rocket.y), 0.6 * view.s, 'rgba(254,243,199,0.9)', 1);
          ctx.setTransform(d, 0, 0, d, 0, 0);
          ctx.lineCap = 'round';
        }
        if (rm) return;
        const c1 = rgb(burst.color);
        const c2 = rgb(burst.color2);
        for (const s of finaleBurstSparks(burst, b, showT, plan.show)) {
          this.paintSpark(ctx, toX(s.x), toY(s.y), toX(s.px), toY(s.py), css(mixRgb(c1, c2, s.mix)), Math.max(1.6, 0.075 * view.s), s.alpha * dim);
        }
      });
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
  }

  private paintRays(ctx: CanvasRenderingContext2D, sx: number, sy: number, radius: number, t: number): void {
    const d = this.dpr;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(t * 0.6);
    ctx.globalAlpha = Math.min(0.28, PRIZE_LOOK.raysPeak);
    ctx.fillStyle = hexCss(PRIZE_LOOK.rays);
    for (let k = 0; k < 12; k++) {
      ctx.rotate((Math.PI * 2) / 12);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(radius, -radius * 0.09);
      ctx.lineTo(radius, radius * 0.09);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- the ending

  private drawEnding(ctx: CanvasRenderingContext2D, t: number): void {
    const E = ENDING_TIMES;
    const rm = this.opts.reducedMotion;
    const d = this.dpr;
    this.paintSky(ctx, t);
    const credit = endingCredit(t);
    if (credit.index >= 0) {
      const city = this.cities[credit.index];
      if (city) {
        const within = t - E.creditsStart - credit.index * E.creditSeconds;
        const view = this.cityView(rm ? 32 : 29 + within * 1.5, 64);
        this.paintCity(ctx, city, view, () => ({ level: credit.alpha, flash: 0 }), () => (rm ? null : t));
        // each city's own celebration plays again under its credit
        this.paintShow(ctx, city, view, within - 0.6, rm ? 0 : credit.alpha, rm);
        const host = this.paintHost(ctx, city, city.plan.hostSide, credit.alpha, rm ? 0 : 0.5 * Math.sin(Math.PI * 2 * 1.4 * t));
        void host;
      }
    }

    const place = endingMolarPlace(t, rm);
    const snapped = t >= E.snap;
    const bodyFinish: MolarFinish = snapped ? (this.allGold ? 'pristine' : 'clean') : 'empty';
    // the stardust: each school puffs out as its piece clicks in; once the tooth snaps together they
    // join into one swarm round the whole tooth (a tap scatters it for a moment)
    const join = stardustJoin(t, rm, this.joinNow);
    const scatter = stardustScatter(t - this.scatterAt, rm);
    const swarmX = this.stageX(place.x + PRIZE_MOLAR.bodyCenter.x * place.scale);
    const swarmY = this.stageY(place.y + PRIZE_MOLAR.bodyCenter.y * place.scale);
    const swarmPx = this.unit * place.scale;
    const swarmAlpha = this.toothMotes.length ? join.tooth * place.alpha : 0;
    this.paintToothSwarm(ctx, swarmX, swarmY, swarmPx, t, join.spread * scatter, swarmAlpha, false);
    if (place.alpha > 0) {
      // the whole tooth's glow: starlight blue once all Pristine, else Clean's light
      const bodyGlow = bodyFinish === 'pristine' ? hexCss(PRIZE_LOOK.starlight, 0.25) : hexCss(MOLAR_FINISH_GLOW.clean.color, MOLAR_FINISH_GLOW.clean.peak);
      this.paintGlow(ctx, this.stageX(place.x), this.stageY(place.y), place.scale * 2.2 * this.unit, bodyGlow, place.alpha * (snapped ? 1 : 0.5));
      this.paintMolar(
        ctx,
        place.x,
        place.y,
        place.scale,
        place.alpha,
        (i) => (endingPiece(i, t, rm).arrived ? this.opts.finishes[i] ?? 'clean' : 'empty'),
        -1,
        0,
        bodyFinish,
        t,
        this.endingSeats,
        this.toothMotes.length ? join.cusps : 1,
        scatter
      );
    }
    this.paintToothSwarm(ctx, swarmX, swarmY, swarmPx, t, join.spread * scatter, swarmAlpha, true);
    // every few seconds a ribbon of motes spirals up toward the stars and fades back into space
    if (swarmAlpha > 0.01) {
      const o = this.moteAt;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.globalCompositeOperation = 'lighter';
      for (let j = 0; j < STARDUST.ribbon.count; j++) {
        const a = stardustRibbon(j, t, rm, o);
        if (a > 0.004) this.paintMote(ctx, swarmX + o[0] * swarmPx, swarmY - o[1] * swarmPx, STARDUST.moteSize * 1.1 * swarmPx, j % 2 === 0 ? 1 : 0, a * swarmAlpha);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    // pieces in flight
    for (let i = 0; i < CAMPAIGN_PIECES; i++) {
      const p = endingPiece(i, t, rm);
      if (p.arrived || p.alpha <= 0) continue;
      const r = PRIZE_MOLAR.cuspRadius * place.scale * p.scale * this.unit;
      const f = this.opts.finishes[i] ?? 'clean';
      this.paintFinishGlow(ctx, f, this.stageX(p.x), this.stageY(p.y), r * 2.4, p.alpha);
      this.paintPiece(ctx, this.cities[i], f, this.stageX(p.x), this.stageY(p.y), r, p.spin, p.alpha);
    }

    // the last scene: signs circling, fireworks, and the surprise
    if (t >= E.finaleStart) {
      const showT = t - E.finaleStart;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.lineCap = 'round';
      if (!rm) {
        ctx.globalCompositeOperation = 'lighter';
        ENDING_BURSTS.forEach((burst, b) => {
          const c1 = rgb(burst.color);
          const c2 = rgb(burst.color2);
          for (const s of finaleBurstSparks(burst, b, showT, 'fireworks', ENDING_BURST_SCALE)) {
            this.paintSpark(ctx, this.stageX(s.x), this.stageY(s.y), this.stageX(s.px), this.stageY(s.py), css(mixRgb(c1, c2, s.mix)), Math.max(1.5, 0.011 * this.unit), s.alpha);
          }
        });
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
      }
      for (let i = 0; i < CAMPAIGN_PIECES; i++) {
        const o = endingEmblemOrbit(i, t, rm);
        const city = this.cities[i];
        if (!city || o.alpha <= 0) continue;
        this.paintGlow(ctx, this.stageX(o.x), this.stageY(o.y), 0.2 * this.unit, hexCss(PRIZE_LOOK.starlight, 0.45), o.alpha);
        this.paintEmblem(ctx, city, this.stageX(o.x), this.stageY(o.y), 0.11 * this.unit, 1, o.alpha);
      }
      // the happy tooth: its face (for everyone who finishes; the wink only for all gold), then "a hug for you"
      const face = endingFace(t, this.allGold);
      if (face.alpha > 0) {
        const fx = this.stageX(place.x + PRIZE_MOLAR.bodyCenter.x * place.scale);
        const fy = this.stageY(place.y + PRIZE_MOLAR.bodyCenter.y * place.scale);
        const fu = this.unit * place.scale;
        const hug = endingHug(t, rm);
        this.paintFaceAt(ctx, fx, fy, fu, face.alpha, face.wink, hug.happyEyes);
        this.paintHugArms(ctx, fx, fy, fu, hug, face.alpha);
        this.paintHearts(ctx, fx, fy, fu, t, hug.hearts);
      }
      if (this.allGold) {
        if (!rm) {
          ctx.setTransform(d, 0, 0, d, 0, 0);
          endingSparkleRain(t, this.w / 2 / this.unit).forEach((drop, k) => {
            ctx.globalAlpha = drop.alpha;
            ctx.fillStyle = hexCss(k % 6 === 0 ? PRIZE_LOOK.starlight : PRIZE_LOOK.rain);
            ctx.fillRect(this.stageX(drop.x), this.stageY(drop.y), 3, 3);
          });
          ctx.globalAlpha = 1;
        }
      }
    }

    this.paintEndingVeils(ctx, t, 0.75);
  }

  /** The 2D layer over the 3D ending: each host under their credit, and the molar's face. */
  private drawEndingOver3D(ctx: CanvasRenderingContext2D, stage: FinaleStage3D, t: number): void {
    const E = ENDING_TIMES;
    const rm = this.opts.reducedMotion;
    const credit = endingCredit(t);
    const city = credit.index >= 0 ? this.cities[credit.index] : null;
    if (city) this.paintHost(ctx, city, city.plan.hostSide, credit.alpha, rm ? 0 : 0.5 * Math.sin(Math.PI * 2 * 1.4 * t));
    // every city the player cleaned, in a little bubble over its own piece: all five inside one tooth
    const homes = endingCityBubbles(t);
    if (homes > 0.01) {
      const bubbles = stage.cuspBubblesOnScreen(this.w, this.h);
      // on a narrow screen the crown of bubbles draws in toward the middle so none is cut off
      const mid = bubbles.reduce((s, b) => s + b.x, 0) / Math.max(1, bubbles.length);
      const reach = Math.max(1, ...bubbles.map((b) => Math.abs(b.x - mid)));
      const widest = Math.max(0, ...bubbles.map((b) => b.r));
      const fit = Math.max(0.3, Math.min(1, (Math.min(mid, this.w - mid) - widest * 1.1 - 6) / reach));
      for (const b of bubbles) {
        const x = mid + (b.x - mid) * fit;
        this.paintWormholeWindow(ctx, x, b.y, b.r, b.index, 0, t, homes);
        this.paintBubbleRim(ctx, x, b.y, b.r, homes);
      }
    }
    // the happy tooth: its face (for everyone who finishes; the wink only for all gold), then "a hug for you"
    if (t >= E.finaleStart) {
      const face = endingFace(t, this.allGold);
      const spot = face.alpha > 0 ? stage.molarFaceOnScreen(this.w, this.h) : null;
      if (spot) {
        const u = spot.u * 0.78;
        const hug = endingHug(t, rm);
        this.paintFaceAt(ctx, spot.x, spot.y, u, face.alpha, face.wink, hug.happyEyes);
        this.paintHugArms(ctx, spot.x, spot.y, u, hug, face.alpha);
        this.paintHearts(ctx, spot.x, spot.y, u, t, hug.hearts);
      }
    }
    this.paintEndingVeils(ctx, t, 0.22);
  }

  /** The flash as the molar snaps together, and the fade out at the very end. */
  private paintEndingVeils(ctx: CanvasRenderingContext2D, t: number, flashStrength: number): void {
    const E = ENDING_TIMES;
    const d = this.dpr;
    const snapFlash = t >= E.snap && !this.opts.reducedMotion ? Math.exp(-(t - E.snap) / 0.15) * flashStrength : 0;
    const fadeOut = smooth01((t - (E.end - 0.6)) / 0.6);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    if (snapFlash > 0.01) {
      ctx.globalAlpha = snapFlash;
      ctx.fillStyle = hexCss(PRIZE_LOOK.flash);
      ctx.fillRect(0, 0, this.w, this.h);
    }
    if (fadeOut > 0.01) {
      ctx.globalAlpha = fadeOut;
      ctx.fillStyle = '#01030c';
      ctx.fillRect(0, 0, this.w, this.h);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * The Starlight Sparkle's arms for "a hug for you": from its sides they open wide toward the player,
   * then fold round its middle, little peach mittens landing just below its cheeks, and squeeze.
   * `u` is the face's size, so the arms grow with the tooth.
   */
  private paintHugArms(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    u: number,
    hug: { arms: number; open: number; fold: number; squeeze: number },
    alpha: number
  ): void {
    const a = hug.arms * alpha;
    if (a <= 0.01 || u < 4) return;
    const d = this.dpr;
    const mix = (p: number, q: number, k: number): number => p + (q - p) * k;
    for (const side of [-1, 1]) {
      // shoulder, elbow (the curve's pull) and hand, in face units: tucked, wide open, hugging
      const sx = x + side * 1.0 * u;
      const sy = y + 0.36 * u;
      const handX = mix(mix(1.05, 1.78, hug.open), 0.44 - 0.07 * hug.squeeze, hug.fold);
      const handY = mix(mix(0.6, -0.32, hug.open), 0.44, hug.fold);
      const elbowX = mix(mix(1.15, 1.55, hug.open), 1.22, hug.fold);
      const elbowY = mix(mix(0.75, 0.42, hug.open), 1.0, hug.fold);
      const hx = x + side * handX * u;
      const hy = y + handY * u;
      const ex = x + side * elbowX * u;
      const ey = y + elbowY * u;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.globalAlpha = a;
      ctx.lineCap = 'round';
      // shaded like the body: Pristine once every piece is, Clean otherwise
      const [light, dark] = MOLAR_FINISH_COLORS[this.allGold ? 'pristine' : 'clean'];
      const arm = ctx.createLinearGradient(sx, sy, hx, hy);
      arm.addColorStop(0, hexCss(dark));
      arm.addColorStop(1, hexCss(light));
      ctx.strokeStyle = arm;
      ctx.lineWidth = u * (0.2 + 0.02 * hug.squeeze);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(ex, ey, hx, hy);
      ctx.stroke();
      // a little peach mitten with a thumb
      const mitt = ctx.createRadialGradient(hx - u * 0.05, hy - u * 0.06, u * 0.02, hx, hy, u * 0.17);
      mitt.addColorStop(0, '#ffedd5');
      mitt.addColorStop(1, '#fb923c');
      ctx.fillStyle = mitt;
      ctx.beginPath();
      ctx.arc(hx, hy, u * 0.16, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(hx - side * u * 0.12, hy - u * 0.1, u * 0.065, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** Little hearts floating up from the hug, a puff at each squeeze, swaying as they rise (still, with Reduce Motion). */
  private paintHearts(ctx: CanvasRenderingContext2D, x: number, y: number, u: number, t: number, amount: number): void {
    if (amount <= 0.01 || u < 4) return;
    const d = this.dpr;
    const rm = this.opts.reducedMotion;
    const colors = ['#fb7185', '#f472b6', hexCss(PRIZE_LOOK.starlight), '#fda4af'];
    for (let k = 0; k < ENDING_HEARTS; k++) {
      const heart = endingHeart(k, t, rm);
      if (heart.fade <= 0.01) continue;
      const age = heart.age;
      const fade = rm ? amount : heart.fade;
      const hx = x + (finaleHash(k, 71) - 0.5) * 3.0 * u + (rm ? 0 : Math.sin(age * 3 + k) * 0.12 * u);
      const hy = y + 0.3 * u - age * 0.95 * u;
      const s = u * (0.14 + 0.08 * finaleHash(k, 73));
      ctx.setTransform(d, 0, 0, d, 0, 0);
      ctx.translate(hx, hy);
      ctx.scale(s, s);
      ctx.globalAlpha = fade * amount;
      ctx.fillStyle = colors[k % colors.length];
      ctx.beginPath();
      ctx.moveTo(0, 0.35);
      ctx.bezierCurveTo(-1.1, -0.35, -0.45, -1.15, 0, -0.45);
      ctx.bezierCurveTo(0.45, -1.15, 1.1, -0.35, 0, 0.35);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** The molar's face round screen point (x, y); `u` is one molar unit in CSS pixels. */
  private paintFaceAt(ctx: CanvasRenderingContext2D, x: number, y: number, u: number, alpha: number, wink: boolean, happy = false): void {
    const d = this.dpr;
    ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#422006';
    ctx.strokeStyle = '#422006';
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, u * 0.06);
    const eye = (ex: number, closed: boolean): void => {
      if (closed) {
        ctx.beginPath();
        ctx.arc(ex, y - u * 0.04, u * 0.11, 1.15 * Math.PI, 1.85 * Math.PI);
        ctx.stroke();
        return;
      }
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.ellipse(ex, y - u * 0.08, u * 0.12, u * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#422006';
      ctx.beginPath();
      ctx.arc(ex + u * 0.02, y - u * 0.06, u * 0.065, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.arc(ex - u * 0.004, y - u * 0.088, u * 0.022, 0, Math.PI * 2);
      ctx.fill();
    };
    ctx.lineWidth = Math.max(2, u * 0.045);
    // `happy`: both eyes curve shut for a moment during the hug's squeeze
    eye(x - u * 0.3, happy);
    eye(x + u * 0.3, wink || happy);
    ctx.lineWidth = Math.max(2, u * 0.06);
    // smile
    ctx.beginPath();
    ctx.arc(x, y + u * 0.05, u * 0.3, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    // rosy cheeks
    ctx.fillStyle = 'rgba(251,113,133,0.45)';
    ctx.beginPath();
    ctx.arc(x - u * 0.5, y + u * 0.12, u * 0.09, 0, Math.PI * 2);
    ctx.arc(x + u * 0.5, y + u * 0.12, u * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- words

  private updateText(t: number): void {
    const show = (key: string, on: boolean): void => {
      this.textEls.get(key)?.classList.toggle('show', on);
    };
    if (this.city && t < this.cityLength) {
      show('city', finaleTextVisible(FINALE_TEXT.city, t));
      show('molar', finaleTextVisible(FINALE_TEXT.molar, t));
      show('badge', finaleTextVisible(FINALE_TEXT.molar, t - 0.3));
      show('bubble', finaleTextVisible(FINALE_TEXT.bubble, t));
      show('climb', finaleTextVisible(FINALE_TEXT.climb, t));
      show('next', finaleTextVisible(FINALE_TEXT.climb, t - 0.5));
      for (const k of ['endingTitle', 'credit', 'thanks', 'perfect', 'hint']) show(k, false);
      return;
    }
    const e = t - this.cityLength;
    const E = ENDING_TIMES;
    for (const k of ['city', 'molar', 'badge', 'bubble', 'climb', 'next']) show(k, false);
    show('endingTitle', e >= E.snap && e < E.creditsStart - 0.3);
    const credit = endingCredit(e);
    const creditEl = this.textEls.get('credit');
    if (creditEl) {
      const city = credit.index >= 0 ? this.cities[credit.index] : null;
      creditEl.classList.toggle('show', Boolean(city) && credit.alpha > 0.3);
      if (city && creditEl.dataset.index !== String(credit.index)) {
        creditEl.dataset.index = String(credit.index);
        creditEl.querySelector('.finale-credit-city')!.textContent = city.cityName;
        creditEl.querySelector('.finale-credit-name')!.textContent = city.hostName;
        creditEl.querySelector('.finale-credit-role')!.textContent = city.hostRole;
      }
      // just under the molar and its swarm (on a tall phone that is lower than 30% down)
      const up = this.stage3d ? CREDITS_UPRIGHT.nameUp * tallness(this.w / this.h) : 0;
      creditEl.style.top = `${Math.max(this.h * 0.3, this.stageY(ENDING_CREDIT_TOP + up) + 8)}px`;
    }
    show('thanks', e >= E.finaleStart + 0.8 && e < E.end - 0.5);
    show('perfect', this.allGold && e >= E.face + 0.3 && e < E.end - 0.5);
    show('hint', !this.allGold && e >= E.face + 0.5 && e < E.end - 0.5);
  }
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

/**
 * Makes `dialog` modal: every other element on the page (each sibling of the dialog and of each of
 * its ancestors, up to <body>) becomes inert, so neither Tab, Shift+Tab, a click nor a screen reader
 * reaches Home underneath, and focus moves into the dialog. The returned function undoes exactly
 * that (anything already inert stays inert), once, and puts focus back on `trigger` if it is still
 * on the page.
 */
export function holdModalFocus(dialog: HTMLElement, trigger: HTMLElement | null): () => void {
  const madeInert: HTMLElement[] = [];
  // Tag names are matched with patterns, not string literals, so the screen-text list skips them.
  const isBody = (el: HTMLElement): boolean => /^body$/i.test(el.tagName);
  for (let node: HTMLElement = dialog; node.parentElement && !isBody(node); node = node.parentElement) {
    const siblings = node.parentElement.children;
    for (let i = 0; i < siblings.length; i++) {
      const el = siblings[i] as HTMLElement;
      if (el === node || el.inert || /^(script|style)$/i.test(el.tagName)) continue;
      el.inert = true;
      madeInert.push(el);
    }
  }
  dialog.focus?.({ preventScroll: true });
  let released = false;
  return () => {
    if (released) return;
    released = true;
    for (const el of madeInert) el.inert = false;
    if (!trigger || trigger === dialog || isBody(trigger)) return;
    // the menu may have redrawn meanwhile: then the button with the same id stands in for it
    const target = trigger.isConnected
      ? trigger
      : trigger.id && typeof document !== 'undefined'
        ? document.getElementById(trigger.id)
        : null;
    target?.focus?.({ preventScroll: true });
  };
}

/** Where the menu icon's sparkle stars sit (SVG units in its 28 x 24 box: x, y, radius), clear of the crown. */
export const PRIZE_ICON_SPARKLES: readonly (readonly [number, number, number])[] = [
  [25.4, 3.2, 2.2],
  [2.4, 3.6, 1.6],
  [26.2, 20.6, 1.5],
  [2.0, 20.4, 1.8],
];

/**
 * The small Starlight Sparkle on the main menu, as inline SVG: a navy well with a cool grey crown
 * edge, each earned cusp a solid fill in its finish. With any Pristine piece, tiny still sparkle
 * stars sit round the crown (three; four once every piece is Pristine), edged in the keyline so they
 * hold on a light surface too.
 */
export function prizeMolarIconSvg(finishes: readonly MolarFinish[], size = 22): string {
  const s = 10; // molar units → SVG units
  const cx = 13.4;
  const cy = 12;
  const color = (hex: number): string => `#${hex.toString(16).padStart(6, '0')}`;
  const cusps = PRIZE_MOLAR.cusps
    .map((c, i) => {
      const f = finishes[i] ?? 'empty';
      const x = (cx + c.x * s).toFixed(2);
      const y = (cy - c.y * s).toFixed(2);
      const r = (PRIZE_MOLAR.cuspRadius * s).toFixed(2);
      if (f === 'empty') return `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="rgba(226,232,240,0.55)" stroke-width="0.9" stroke-dasharray="1.6 1.2"/>`;
      return `<circle cx="${x}" cy="${y}" r="${r}" fill="${color(MOLAR_FINISH_COLORS[f][0])}" stroke="${color(MOLAR_FINISH_COLORS[f][1])}" stroke-width="0.9"/>`;
    })
    .join('');
  const pristine = PRIZE_MOLAR.cusps.filter((_, i) => finishes[i] === 'pristine').length;
  const stars = pristine === 0 ? 0 : pristine === PRIZE_MOLAR.cusps.length ? 4 : 3;
  const sparkle = (x: number, y: number, r: number): string =>
    `<path d="${fivePointStarPath(x, y, r)}" fill="#ffffff" stroke="${color(PRIZE_LOOK.keyline)}" stroke-width="0.35" stroke-linejoin="round"/>`;
  const sparkles = PRIZE_ICON_SPARKLES.slice(0, stars)
    .map(([x, y, r]) => sparkle(x, y, r))
    .join('');
  const core = PRIZE_MOLAR.core;
  const crown = (grow: number, fill: string): string =>
    `<rect x="${(cx + (core.x - grow) * s).toFixed(2)}" y="${(cy - (core.y + core.h + grow) * s).toFixed(2)}" width="${((core.w + grow * 2) * s).toFixed(2)}" height="${((core.h + grow * 2) * s).toFixed(2)}" rx="${((core.r + grow) * s).toFixed(2)}" fill="${fill}"/>` +
    PRIZE_MOLAR.cusps
      .map((c) => `<circle cx="${(cx + c.x * s).toFixed(2)}" cy="${(cy - c.y * s).toFixed(2)}" r="${((PRIZE_MOLAR.lobeRadius + grow) * s).toFixed(2)}" fill="${fill}"/>`)
      .join('');
  return `<svg class="molar-ico" viewBox="0 0 28 24" width="${Math.round((size * 28) / 24)}" height="${size}" aria-hidden="true" focusable="false">
    ${crown(0.09, color(PRIZE_LOOK.crownEdge))}${crown(0, color(PRIZE_LOOK.recess))}
    ${cusps}${sparkles}
  </svg>`;
}
