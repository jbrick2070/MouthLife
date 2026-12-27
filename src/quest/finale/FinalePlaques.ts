// World-space canvas plaques for the Quest VR City Finale & Grand Ending:
// 1. Floating horizon-level Caption / Host Cameo / Skip-ring HUD plaque (2.4 m ahead, never head-locked).
// 2. 3D Ending Molar Face + Wink + Peach-Mitten Hug Arms decal anchored directly to the 3D Starlight Sparkle.
// 3. Comfort fade veil sphere for Lookout blink fades & finale handoff.
// Zero THREE.Shape, mipmapped anisotropic filtering, repaints at most 20 Hz (or at once on state change).

import * as THREE from 'three';
import {
  ENDING_TIMES,
  CAMPAIGN_PIECES,
  FINALE_TEXT,
  FINALE_TIMES,
  MOLAR_FINISH_COLORS,
  PRIZE_LOOK,
  finaleClimbStatus,
  finaleHost,
  finaleTextVisible,
  type MolarFinish,
} from '../../config/cityFinale';
import { cityArtForHost } from '../../config/citySkylines';
import { ALL_CITIES } from '../../config/hostsAndHistory';
import { PLAYABLE_CARTRIDGES } from '../../worlds/worldRegistry';
import type { FinaleViewMode } from '../comfortPrefs';
import { vrT, vrTextKey } from '../i18n/vrText';
import { DEFAULT_CONTROL_NAMES, formatTakeOffLine, formatViewsButton, type ControlNames } from '../input/controlLabels';
import { PANEL_FONT, roundRect } from '../panel/WorldPanel';
import { QUEST_FLIGHT_WORLD_IDS } from '../run';
import { cityThemeForIndex, QUEST_FLIGHT_HOST_IDS } from './cityThemes';
import type { HostPortraits } from './hostPortraits';

export type FinalePillId = 'views' | 'skip';

interface PillRect {
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
}

const HUD_PLANE_W = 1.92;
const HUD_PLANE_H = 1.44;
/**
 * The plaque stands this much above the place it is given (metres, at scale 1): the title is 19 degrees up,
 * over the flight's subject and under the roof ring, and the buttons are 14 degrees down, under it.
 */
const HUD_RISE = 0.18;
/** The title's top edge on the canvas in the flight, and the lower one of the take-off line, before anything flies. */
const TITLE_Y = 40;
const TAKE_OFF_Y = 302;
/**
 * When the line about the climb shows, in ride seconds: with the way up the mountain, and gone once the
 * rings of teeth open where it stands (the flat game's FINALE_TEXT.climb runs on into them).
 */
const CLIMB_TITLE: readonly [number, number] = [FINALE_TIMES.molarEnd + 0.2, FINALE_TIMES.portalOpen - 0.4];
/** With every city clean the line is about the summit: from its hop, over the show's summit moment, to the lift into the rings. */
const SUMMIT_TITLE: readonly [number, number] = [FINALE_TIMES.climbHop, FINALE_TIMES.portalLift];
const PILL_HIT_PAD_PX = 14;
/** Two hosts of one city stand this far apart on the badge (canvas pixels): their rims overlap a little, their faces not. */
const HOSTS_APART = 118;

function pointInPillRect(r: PillRect, cx: number, cy: number): boolean {
  return (
    r.visible &&
    cx >= r.x - PILL_HIT_PAD_PX &&
    cx <= r.x + r.w + PILL_HIT_PAD_PX &&
    cy >= r.y - PILL_HIT_PAD_PX &&
    cy <= r.y + r.h + PILL_HIT_PAD_PX
  );
}

export interface FinaleHostInfo {
  readonly id: string;
  readonly cityName: string;
  readonly worldTitle: string;
  readonly hostName: string;
  readonly hostRole: string;
  readonly skinHex: string;
  readonly accentHex: string;
  readonly people: number;
  readonly hostSide: 'left' | 'right';
  readonly tagline: string;
  readonly bannerAccent: string;
}

function resolveHostInfo(cityIndex: number): FinaleHostInfo {
  const hostId = QUEST_FLIGHT_HOST_IDS[cityIndex];
  const worldId = QUEST_FLIGHT_WORLD_IDS[cityIndex];
  const host = ALL_CITIES.find((h) => h.id === hostId || h.worldId === worldId);
  const cart = worldId ? PLAYABLE_CARTRIDGES[worldId] : undefined;
  const art = hostId ? cityArtForHost(hostId) : null;
  const theme = cityThemeForIndex(cityIndex);
  const hostName = host?.hostName ?? 'City Host';
  const people = hostName.includes('&') ? 2 : 1;
  return {
    id: hostId ?? '',
    // ("Station Aurora (408 km LEO)" is its address; the banner wants its name.)
    cityName: (host?.city ?? cart?.title ?? 'City').replace(/\s*\(.*\)$/, ''),
    worldTitle: cart?.title ?? host?.city ?? 'City',
    hostName,
    hostRole: host?.hostRole ?? 'Host',
    skinHex: host?.hostSkinToneHex ?? '#c98e63',
    accentHex: host?.hostAccentHex ?? '#38bdf8',
    people,
    hostSide: art?.finale?.hostSide ?? 'left',
    tagline: theme.tagline,
    bannerAccent: theme.accentCss,
  };
}

function finishLabel(finish: MolarFinish): string {
  if (finish === 'pristine') return 'Pristine • Fluoride Gold';
  if (finish === 'polished') return 'Polished • Grade A / S';
  return 'Clean Enamel';
}

function hexCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

export class FinalePlaques {
  readonly hudMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly faceMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly veilMesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;

  private readonly hudCanvas: HTMLCanvasElement;
  private readonly hudCtx: CanvasRenderingContext2D;
  private readonly hudTex: THREE.CanvasTexture;
  private hudMode = 0; // 0 = none, 1 = city, 2 = ending
  private hudLangKey = '';
  private hudControlsKey = '';
  private hudStateBits = -1;
  private hudViewMode: FinaleViewMode | '' = '';
  private hudSlotA = -999; // worldIndex (city) or creditIdx (ending)
  private hudAnimA = -999; // rise100 (city) or creditAlpha100 (ending)
  private hudAnimB = -999; // wave100
  private hudSkip100 = -999;
  private hudHover: FinalePillId | null = null;
  private lastHudDrawMs = -Infinity;
  private readonly viewsPill: PillRect = { x: 0, y: 0, w: 0, h: 0, visible: false };
  private readonly skipPill: PillRect = { x: 0, y: 0, w: 0, h: 0, visible: false };
  private readonly invHudMat = new THREE.Matrix4();
  private readonly rayOriginLocal = new THREE.Vector3();
  private readonly rayDirLocal = new THREE.Vector3();

  private readonly faceCanvas: HTMLCanvasElement;
  private readonly faceCtx: CanvasRenderingContext2D;
  private readonly faceTex: THREE.CanvasTexture;
  private faceStateBits = -1;
  private faceAlpha100 = -999;
  private faceArms100 = -999;
  private faceOpen100 = -999;
  private faceFold100 = -999;
  private faceSqueeze100 = -999;
  private lastFaceDrawMs = -Infinity;

  private readonly nowMs: () => number;
  private readonly veilMat: THREE.MeshBasicMaterial;
  private readonly hosts: readonly FinaleHostInfo[];
  /** The hosts, painted. Until the picture has loaded, and without it, the badge draws simple faces of its own. */
  private portraits: HostPortraits | null = null;
  private readonly allGold: boolean;
  private readonly finishes: readonly MolarFinish[];
  private readonly atSummit: boolean;
  private readonly worldIndex: number;

  constructor(
    worldIndex: number,
    finishes: readonly MolarFinish[],
    anisotropy = 8,
    nowMs: () => number = () => performance.now(),
  ) {
    this.nowMs = nowMs;
    const clampedAniso = Math.min(8, Math.max(1, anisotropy));
    this.worldIndex = worldIndex;
    this.finishes = finishes;
    this.atSummit = finaleClimbStatus(finishes).left === 0;
    this.allGold = finishes.length >= 5 && finishes.every((f) => f === 'pristine');
    this.hosts = QUEST_FLIGHT_HOST_IDS.map((_, i) => resolveHostInfo(i));

    // 1. World-space HUD & Host Cameo plaque (1280x960, placed 2.4 m ahead, 1.92 m wide).
    this.hudCanvas = document.createElement('canvas');
    this.hudCanvas.width = 1280;
    this.hudCanvas.height = 960;
    this.hudCtx = this.hudCanvas.getContext('2d')!;
    this.hudTex = new THREE.CanvasTexture(this.hudCanvas);
    this.hudTex.colorSpace = THREE.SRGBColorSpace;
    this.hudTex.generateMipmaps = true;
    this.hudTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.hudTex.magFilter = THREE.LinearFilter;
    this.hudTex.anisotropy = clampedAniso;
    const hudMat = new THREE.MeshBasicMaterial({
      map: this.hudTex,
      transparent: true,
      toneMapped: false,
      fog: false,
      depthTest: false,
      depthWrite: false,
    });
    this.hudMesh = new THREE.Mesh(new THREE.PlaneGeometry(HUD_PLANE_W, HUD_PLANE_H).translate(0, HUD_RISE, 0), hudMat);
    this.hudMesh.name = 'quest-finale-hud';
    this.hudMesh.renderOrder = 1002;
    this.hudMesh.frustumCulled = false;

    // 2. Ending Starlight Sparkle Face + Peach-Mitten Hug Arms decal (512x512, mounted on molarFaceAnchor).
    this.faceCanvas = document.createElement('canvas');
    this.faceCanvas.width = 512;
    this.faceCanvas.height = 512;
    this.faceCtx = this.faceCanvas.getContext('2d')!;
    this.faceTex = new THREE.CanvasTexture(this.faceCanvas);
    this.faceTex.colorSpace = THREE.SRGBColorSpace;
    this.faceTex.generateMipmaps = true;
    this.faceTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.faceTex.magFilter = THREE.LinearFilter;
    this.faceTex.anisotropy = clampedAniso;
    const faceMat = new THREE.MeshBasicMaterial({
      map: this.faceTex,
      transparent: true,
      toneMapped: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.faceMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), faceMat);
    this.faceMesh.name = 'quest-finale-face';
    this.faceMesh.renderOrder = 14;
    this.faceMesh.visible = false;

    // 3. Comfort fade veil around the viewer's head (hidden unless fade > 0.005).
    this.veilMat = new THREE.MeshBasicMaterial({
      color: 0x020612,
      transparent: true,
      opacity: 0,
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.veilMesh = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), this.veilMat);
    this.veilMesh.name = 'quest-finale-veil';
    this.veilMesh.renderOrder = 1005;
    this.veilMesh.visible = false;
  }

  /** Hands over the painted hosts, which the plaque disposes. It is drawn afresh with them at the next update. */
  setPortraits(portraits: HostPortraits): void {
    this.portraits?.dispose();
    this.portraits = portraits;
    this.hudMode = 0;
  }

  /** Anchors the HUD plaque cleanly 2.4 m ahead of the viewer at horizon eye level (never head-locked). */
  placeHud(anchorX: number, anchorY: number, anchorZ: number, yawRad: number, distanceM = 2.4): void {
    const fx = -Math.sin(yawRad);
    const fz = -Math.cos(yawRad);
    this.hudMesh.position.set(anchorX + fx * distanceM, anchorY - 0.06, anchorZ + fz * distanceM);
    this.hudMesh.rotation.set(0, yawRad, 0);
  }

  /** Positions the comfort veil around the current viewer head position. */
  setVeil(x: number, y: number, z: number, fade: number): void {
    this.veilMesh.position.set(x, y, z);
    const clamped = Math.max(0, Math.min(1, fade));
    this.veilMat.opacity = clamped;
    this.veilMesh.visible = clamped > 0.005;
  }

  hideHud(): void {
    this.hudMesh.visible = false;
    this.faceMesh.visible = false;
    this.viewsPill.visible = false;
    this.skipPill.visible = false;
  }

  /**
   * H1: Tests a world-space ray against the bottom comfort/skip pills on the 2.4 m flight plaque.
   * Zero allocations; shares the exact canvas rects drawn by `drawBottomPills`.
   */
  hitTestPill(
    ray: { readonly origin: { readonly x: number; readonly y: number; readonly z: number }; readonly direction: { readonly x: number; readonly y: number; readonly z: number } } | null,
  ): FinalePillId | null {
    if (!ray || !this.hudMesh.visible || (!this.viewsPill.visible && !this.skipPill.visible)) return null;
    try {
      this.hudMesh.updateMatrixWorld(true);
      this.invHudMat.copy(this.hudMesh.matrixWorld).invert();
      this.rayOriginLocal.set(ray.origin.x, ray.origin.y, ray.origin.z).applyMatrix4(this.invHudMat);
      this.rayDirLocal.set(ray.direction.x, ray.direction.y, ray.direction.z);
      if (this.rayDirLocal.length() < 1e-6) return null;
      this.rayDirLocal.transformDirection(this.invHudMat);
      if (Math.abs(this.rayDirLocal.z) < 1e-6) return null;
      const t = -this.rayOriginLocal.z / this.rayDirLocal.z;
      if (t < 0) return null;
      const lx = this.rayOriginLocal.x + this.rayDirLocal.x * t;
      const ly = this.rayOriginLocal.y + this.rayDirLocal.y * t;
      const W = this.hudCanvas.width;
      const H = this.hudCanvas.height;
      const cx = (lx / HUD_PLANE_W + 0.5) * W;
      const cy = (0.5 - (ly - HUD_RISE) / HUD_PLANE_H) * H;
      if (pointInPillRect(this.skipPill, cx, cy)) return 'skip';
      if (pointInPillRect(this.viewsPill, cx, cy)) return 'views';
      return null;
    } finally {
      this.rayOriginLocal.set(0, 0, 0);
      this.rayDirLocal.set(0, 0, 0);
      this.invHudMat.identity();
    }
  }

  /** Returns the world-space centre of a visible flight plaque pill, or null when hidden. */
  pillWorldCentre(id: FinalePillId): { x: number; y: number; z: number } | null {
    const r = id === 'skip' ? this.skipPill : this.viewsPill;
    if (!this.hudMesh.visible || !r.visible) return null;
    this.hudMesh.updateMatrixWorld(true);
    const W = this.hudCanvas.width;
    const H = this.hudCanvas.height;
    const lx = ((r.x + r.w * 0.5) / W - 0.5) * HUD_PLANE_W;
    const ly = HUD_RISE + (0.5 - (r.y + r.h * 0.5) / H) * HUD_PLANE_H;
    const v = new THREE.Vector3(lx, ly, 0).applyMatrix4(this.hudMesh.matrixWorld);
    return { x: v.x, y: v.y, z: v.z };
  }

  /** Updates the HUD plaque for the 30-second City Finale. */
  updateCityHud(
    t: number,
    reducedMotion: boolean,
    viewMode: FinaleViewMode,
    skipReady: boolean,
    skipProgress: number,
    waiting = false,
    controlNames: ControlNames = DEFAULT_CONTROL_NAMES,
    hoveredPill: FinalePillId | null = null,
  ): void {
    this.hudMesh.visible = true;
    this.faceMesh.visible = false;

    const info = this.hosts[this.worldIndex] ?? this.hosts[0];
    const showCity = finaleTextVisible(FINALE_TEXT.city, t);
    const showMolar = finaleTextVisible(FINALE_TEXT.molar, t);
    const showBubble = finaleTextVisible(FINALE_TEXT.bubble, t);
    const showClimb = finaleTextVisible(this.atSummit ? SUMMIT_TITLE : CLIMB_TITLE, t);
    const host = finaleHost(t, reducedMotion);

    const langKey = vrTextKey();
    const ctrlKey = controlNames.key;
    const stateBits =
      (waiting ? 1 : 0) |
      (showCity ? 2 : 0) |
      (showMolar ? 4 : 0) |
      (showBubble ? 8 : 0) |
      (showClimb ? 16 : 0) |
      (reducedMotion ? 32 : 0) |
      (skipReady ? 64 : 0) |
      (skipProgress > 0.01 ? 128 : 0);
    const rise100 = Math.round(host.rise * 100);
    const wave100 = host.rise > 0.01 ? Math.round(host.wave * 100) : 0;
    const skip100 = skipReady ? Math.round(skipProgress * 100) : -1;
    const sameState =
      this.hudMode === 1 &&
      this.hudLangKey === langKey &&
      this.hudControlsKey === ctrlKey &&
      this.hudStateBits === stateBits &&
      this.hudViewMode === viewMode &&
      this.hudHover === hoveredPill &&
      this.hudSlotA === this.worldIndex;
    if (sameState && this.hudAnimA === rise100 && this.hudAnimB === wave100 && this.hudSkip100 === skip100) {
      return;
    }
    const now = this.nowMs();
    if (sameState && now - this.lastHudDrawMs < 50) return;
    this.hudMode = 1;
    this.hudLangKey = langKey;
    this.hudControlsKey = ctrlKey;
    this.hudStateBits = stateBits;
    this.hudViewMode = viewMode;
    this.hudHover = hoveredPill;
    this.hudSlotA = this.worldIndex;
    this.hudAnimA = rise100;
    this.hudAnimB = wave100;
    this.hudSkip100 = skip100;
    this.lastHudDrawMs = now;

    const g = this.hudCtx;
    const W = this.hudCanvas.width;
    const H = this.hudCanvas.height;
    g.clearRect(0, 0, W, H);

    // Top celebratory banner (City name -> Starlight Sparkle -> Mountain Climb status).
    if (waiting) {
      this.drawBanner(
        g,
        W,
        TAKE_OFF_Y,
        vrT('Ready to Fly?'),
        formatTakeOffLine(controlNames),
        info.bannerAccent,
      );
    } else if (this.worldIndex >= CAMPAIGN_PIECES && (showMolar || showClimb)) {
      // A bonus win celebrates its own city. No sixth cusp or campaign summit is awarded.
      this.drawBanner(g, W, TITLE_Y, vrT(info.cityName), vrT('All zones sealed — Smooth Bask is back!'), info.bannerAccent);
    } else if (showMolar) {
      const f = this.finishes[this.worldIndex] ?? 'clean';
      this.drawBanner(g, W, TITLE_Y, vrT('Starlight Sparkle'), vrT(finishLabel(f)), '#e0f2fe');
    } else if (showCity) {
      this.drawBanner(
        g,
        W,
        TITLE_Y,
        vrT('{0} Shines!', vrT(info.cityName)),
        `${vrT(info.worldTitle)} • ${vrT(info.tagline)}`,
        info.bannerAccent,
      );
    } else if (showClimb) {
      const climb = finaleClimbStatus(this.finishes);
      const headline =
        climb.left === 0
          ? vrT('You Reached the Summit!')
          : climb.left === 1
            ? vrT('1 More City to the Summit!')
            : vrT('{0} More Cities to the Summit!', climb.left);
      const nextCityInfo = climb.next >= 0 ? this.hosts[climb.next] : null;
      const sub = nextCityInfo
        ? vrT('Next Destination: {0}', nextCityInfo.cityName)
        : vrT('All 5 Cities Shining Together!');
      this.drawBanner(g, W, TITLE_Y, headline, sub, '#5eead4');
    }

    // Gold-rimmed waving host cameo (honoring city's hostSide: right for Station Aurora, left for others).
    if (host.rise > 0.02) {
      this.drawHostCameo(g, W, info, host.rise, host.wave, showBubble ? vrT('Thank you from {0}!', vrT(info.cityName)) : null);
    }

    // Bottom comfort & skip controls bar.
    this.drawBottomPills(g, W, H, viewMode, reducedMotion, skipReady, skipProgress, vrT('Hold {0} to skip', controlNames.skip), formatViewsButton(controlNames), hoveredPill);
    this.hudTex.needsUpdate = true;
  }

  /** Updates the HUD plaque and 3D molar face/hug decal for the 72-second Grand Ending. */
  updateEndingHud(
    e: number,
    reducedMotion: boolean,
    viewMode: FinaleViewMode,
    skipReady: boolean,
    skipProgress: number,
    endingPose: {
      faceAlpha: number;
      wink: boolean;
      happyEyes: boolean;
      hugArms: number;
      hugOpen: number;
      hugFold: number;
      hugSqueeze: number;
      creditCityIndex: number;
      creditAlpha: number;
    },
    controlNames: ControlNames = DEFAULT_CONTROL_NAMES,
    hoveredPill: FinalePillId | null = null,
  ): void {
    this.hudMesh.visible = true;

    const showTitle = e >= ENDING_TIMES.snap && e < ENDING_TIMES.creditsStart - 0.3;
    const showThanks = e >= ENDING_TIMES.finaleStart + 0.8 && e < ENDING_TIMES.end - 0.5;
    const showBonus = e >= ENDING_TIMES.face + 0.4 && e < ENDING_TIMES.end - 0.5;
    const creditIdx = endingPose.creditCityIndex;
    const creditVisible = creditIdx >= 0 && endingPose.creditAlpha > 0.25;
    const wave = reducedMotion ? 0 : 0.5 * Math.sin(Math.PI * 2 * 1.4 * e);
    const langKey = vrTextKey();
    const ctrlKey = controlNames.key;
    const stateBits =
      (showTitle ? 1 : 0) |
      (showThanks ? 2 : 0) |
      (showBonus ? 4 : 0) |
      (creditVisible ? 8 : 0) |
      (reducedMotion ? 16 : 0) |
      (skipReady ? 32 : 0) |
      (skipProgress > 0.01 ? 64 : 0);
    const creditAlpha100 = creditVisible ? Math.round(endingPose.creditAlpha * 100) : 0;
    const wave100 = creditVisible ? Math.round(wave * 100) : 0;
    const skip100 = skipReady ? Math.round(skipProgress * 100) : -1;
    const sameState =
      this.hudMode === 2 &&
      this.hudLangKey === langKey &&
      this.hudControlsKey === ctrlKey &&
      this.hudStateBits === stateBits &&
      this.hudViewMode === viewMode &&
      this.hudHover === hoveredPill &&
      this.hudSlotA === creditIdx;
    const sameFull =
      sameState && this.hudAnimA === creditAlpha100 && this.hudAnimB === wave100 && this.hudSkip100 === skip100;
    const now = this.nowMs();
    if (!sameFull && (!sameState || now - this.lastHudDrawMs >= 50)) {
      this.hudMode = 2;
      this.hudLangKey = langKey;
      this.hudControlsKey = ctrlKey;
      this.hudStateBits = stateBits;
      this.hudViewMode = viewMode;
      this.hudHover = hoveredPill;
      this.hudSlotA = creditIdx;
      this.hudAnimA = creditAlpha100;
      this.hudAnimB = wave100;
      this.hudSkip100 = skip100;
      this.lastHudDrawMs = now;
      const g = this.hudCtx;
      const W = this.hudCanvas.width;
      const H = this.hudCanvas.height;
      g.clearRect(0, 0, W, H);

      if (showTitle) {
        this.drawBanner(
          g,
          W,
          TITLE_Y,
          vrT('Starlight Sparkle Complete!'),
          vrT('All 5 Cities Reunited Among the Stars'),
          '#facc15',
        );
      } else if (creditVisible) {
        const info = this.hosts[creditIdx] ?? this.hosts[0];
        this.drawBanner(g, W, TITLE_Y, vrT(info.cityName), `${info.hostName} • ${vrT(info.hostRole)}`, info.bannerAccent);
        this.drawHostCameo(g, W, info, Math.min(1, endingPose.creditAlpha), wave, null);
      } else if (showThanks) {
        const sub = showBonus
          ? this.allGold
            ? vrT('Every city gleaming in Fluoride Gold — a special wink for you!')
            : vrT('A hug from the Starlight Sparkle! Get gold in every city for a surprise.')
          : vrT('A Hug for You!');
        this.drawBanner(g, W, TITLE_Y, vrT('Thank You for Caring for Every Smile!'), sub, '#facc15');
      }

      this.drawBottomPills(g, W, H, viewMode, reducedMotion, skipReady, skipProgress, vrT('Hold {0} to skip', controlNames.skip), formatViewsButton(controlNames), hoveredPill);
      this.hudTex.needsUpdate = true;
    }

    // Update 3D molar face + peach-mitten hug arms decal.
    if (endingPose.faceAlpha > 0.02) {
      this.faceMesh.visible = true;
      const fBits = (endingPose.wink ? 1 : 0) | (endingPose.happyEyes ? 2 : 0);
      const a100 = Math.round(endingPose.faceAlpha * 100);
      const arms100 = Math.round(endingPose.hugArms * 100);
      const open100 = Math.round(endingPose.hugOpen * 100);
      const fold100 = Math.round(endingPose.hugFold * 100);
      const sq100 = Math.round(endingPose.hugSqueeze * 100);
      const sameFaceState = this.faceStateBits === fBits;
      const sameFaceFull =
        sameFaceState &&
        this.faceAlpha100 === a100 &&
        this.faceArms100 === arms100 &&
        this.faceOpen100 === open100 &&
        this.faceFold100 === fold100 &&
        this.faceSqueeze100 === sq100;
      if (!sameFaceFull && (!sameFaceState || now - this.lastFaceDrawMs >= 50)) {
        this.faceStateBits = fBits;
        this.faceAlpha100 = a100;
        this.faceArms100 = arms100;
        this.faceOpen100 = open100;
        this.faceFold100 = fold100;
        this.faceSqueeze100 = sq100;
        this.lastFaceDrawMs = now;
        this.paintFaceAndHug(
          endingPose.faceAlpha,
          endingPose.wink,
          endingPose.happyEyes,
          endingPose.hugArms,
          endingPose.hugOpen,
          endingPose.hugFold,
          endingPose.hugSqueeze,
        );
        this.faceTex.needsUpdate = true;
      }
    } else {
      this.faceMesh.visible = false;
    }
  }

  private drawBanner(
    g: CanvasRenderingContext2D,
    W: number,
    y: number,
    title: string,
    subtitle: string,
    accent: string,
  ): void {
    const bw = 900;
    const bh = 128;
    const bx = (W - bw) * 0.5;
    roundRect(g, bx, y, bw, bh, 26);
    g.fillStyle = 'rgba(5, 14, 30, 0.78)';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = accent;
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = accent;
    g.font = `800 44px ${PANEL_FONT}`;
    g.fillText(title, W * 0.5, y + 46, bw - 48);

    g.fillStyle = '#e2e8f0';
    g.font = `600 25px ${PANEL_FONT}`;
    g.fillText(subtitle, W * 0.5, y + 94, bw - 48);
  }

  private drawHostCameo(
    g: CanvasRenderingContext2D,
    W: number,
    info: FinaleHostInfo,
    rise: number,
    wave: number,
    bubbleText: string | null,
  ): void {
    const onRight = info.hostSide === 'right';
    // Sit cleanly above the bottom comfort/skip pills (y=888) on both left and right sides.
    const footY = 826 + (1 - rise) * 140;
    const baseX = onRight ? W - 165 : 165;
    const dir = onRight ? -1 : 1;
    const s = 230;

    for (let p = info.people - 1; p >= 0; p--) {
      const cx = baseX + dir * (info.people - 1 - p) * HOSTS_APART;
      const ps = p === 0 ? s : s * 0.88;
      const cy = footY - ps * 0.42;
      const r = ps * 0.3;
      const toward = dir * (p === 0 ? 1 : -1);
      const swing = p === 0 ? wave : -wave * 0.8;
      if (this.portraits?.draw(g, info.id, p, { cx, cy, size: ps, toward, wave: swing })) continue;

      g.fillStyle = '#0b1530';
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.fill();

      g.save();
      g.beginPath();
      g.arc(cx, cy, r * 0.96, 0, Math.PI * 2);
      g.clip();
      g.fillStyle = info.accentHex;
      roundRect(g, cx - ps * 0.2, cy + ps * 0.08, ps * 0.4, ps * 0.4, ps * 0.14);
      g.fill();

      const headY = cy - ps * 0.04;
      g.fillStyle = info.skinHex;
      g.beginPath();
      g.arc(cx, headY, ps * 0.12, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = '#1f2937';
      g.beginPath();
      g.arc(cx, headY - ps * 0.02, ps * 0.125, Math.PI, Math.PI * 2);
      g.fill();

      g.fillStyle = '#0f172a';
      g.beginPath();
      g.arc(cx - ps * 0.042, headY + ps * 0.019, ps * 0.015, 0, Math.PI * 2);
      g.arc(cx + ps * 0.042, headY + ps * 0.019, ps * 0.015, 0, Math.PI * 2);
      g.fill();

      g.strokeStyle = '#0f172a';
      g.lineWidth = ps * 0.017;
      g.beginPath();
      g.arc(cx, headY + ps * 0.042, ps * 0.046, 0.15 * Math.PI, 0.85 * Math.PI);
      g.stroke();
      g.restore();

      g.strokeStyle = '#f2bf4f';
      g.lineWidth = ps * 0.035;
      g.beginPath();
      g.arc(cx, cy, r, 0, Math.PI * 2);
      g.stroke();

      // Waving hand reaching inward past the gold cameo rim.
      const shx = cx + toward * ps * 0.17;
      const shy = cy + ps * 0.14;
      const a = -1.0 + swing;
      const hx = shx + toward * Math.cos(a) * ps * 0.3;
      const hy = shy + Math.sin(a) * ps * 0.3;
      g.strokeStyle = info.skinHex;
      g.lineCap = 'round';
      g.lineWidth = ps * 0.07;
      g.beginPath();
      g.moveTo(shx, shy);
      g.lineTo(hx, hy);
      g.stroke();
      g.fillStyle = info.skinHex;
      g.beginPath();
      g.arc(hx, hy, ps * 0.05, 0, Math.PI * 2);
      g.fill();
    }

    if (bubbleText) {
      const hostLine = `${info.hostName} • ${vrT(info.hostRole)}`;
      g.font = `800 24px ${PANEL_FONT}`;
      const bubbleW = g.measureText(bubbleText).width;
      g.font = `600 18px ${PANEL_FONT}`;
      const hostW = g.measureText(hostLine).width;
      const bw = Math.min(540, Math.max(430, Math.ceil(Math.max(bubbleW, hostW)) + 48));
      const bh = 88;
      const beside = 105 + (info.people - 1) * HOSTS_APART;
      const bx = onRight ? baseX - beside - bw : baseX + beside;
      const by = footY - 210;
      roundRect(g, bx, by, bw, bh, 22);
      g.fillStyle = 'rgba(255, 251, 235, 0.96)';
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = info.bannerAccent;
      g.stroke();

      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillStyle = '#0f172a';
      g.font = `800 24px ${PANEL_FONT}`;
      g.fillText(bubbleText, bx + 22, by + 32, bw - 44);
      g.fillStyle = '#475569';
      g.font = `600 18px ${PANEL_FONT}`;
      g.fillText(hostLine, bx + 22, by + 64, bw - 44);
    }
  }

  private drawBottomPills(
    g: CanvasRenderingContext2D,
    W: number,
    H: number,
    viewMode: FinaleViewMode,
    reducedMotion: boolean,
    skipReady: boolean,
    skipProgress: number,
    skipLabel: string,
    viewsButton: string,
    hoveredPill: FinalePillId | null = null,
  ): void {
    const py = H - 72;
    this.viewsPill.visible = false;
    this.skipPill.visible = false;
    if (!reducedMotion) {
      const modeLabel = viewMode === 'lookouts' ? vrT('{0}: View • Still', viewsButton) : vrT('{0}: View • Flight', viewsButton);
      g.font = `700 20px ${PANEL_FONT}`;
      const mw = Math.min(520, Math.max(270, Math.ceil(g.measureText(modeLabel).width) + 44));
      const mx = 40;
      this.viewsPill.x = mx;
      this.viewsPill.y = py;
      this.viewsPill.w = mw;
      this.viewsPill.h = 48;
      this.viewsPill.visible = true;
      roundRect(g, mx, py, mw, 48, 24);
      g.fillStyle = hoveredPill === 'views' ? 'rgba(14, 116, 144, 0.88)' : 'rgba(8, 20, 40, 0.72)';
      g.fill();
      g.lineWidth = hoveredPill === 'views' ? 3 : 2;
      g.strokeStyle = hoveredPill === 'views' ? '#67e8f9' : 'rgba(148, 163, 184, 0.55)';
      g.stroke();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#e2e8f0';
      g.fillText(modeLabel, mx + mw * 0.5, py + 24, mw - 28);
    }

    if (skipReady) {
      g.font = `700 21px ${PANEL_FONT}`;
      const sw = Math.min(520, Math.max(248, Math.ceil(g.measureText(skipLabel).width) + 78));
      const sx = W - sw - 40;
      this.skipPill.x = sx;
      this.skipPill.y = py;
      this.skipPill.w = sw;
      this.skipPill.h = 48;
      this.skipPill.visible = true;
      roundRect(g, sx, py, sw, 48, 24);
      g.fillStyle = hoveredPill === 'skip' ? 'rgba(66, 32, 6, 0.88)' : 'rgba(8, 20, 40, 0.76)';
      g.fill();
      g.lineWidth = hoveredPill === 'skip' || skipProgress > 0.01 ? 3 : 2;
      g.strokeStyle = skipProgress > 0.01 || hoveredPill === 'skip' ? '#facc15' : 'rgba(148, 163, 184, 0.55)';
      g.stroke();

      // Circular B-hold progress ring.
      const rx = sx + 30;
      const ry = py + 24;
      g.strokeStyle = 'rgba(148, 163, 184, 0.35)';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(rx, ry, 13, 0, Math.PI * 2);
      g.stroke();
      if (skipProgress > 0.01) {
        g.strokeStyle = '#facc15';
        g.beginPath();
        g.arc(rx, ry, 13, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * Math.min(1, skipProgress));
        g.stroke();
      }
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillStyle = '#f8fafc';
      g.font = `700 21px ${PANEL_FONT}`;
      g.fillText(skipLabel, sx + 56, py + 24, sw - 74);
    }
  }

  private paintFaceAndHug(
    alpha: number,
    wink: boolean,
    happy: boolean,
    arms: number,
    open: number,
    fold: number,
    squeeze: number,
  ): void {
    const g = this.faceCtx;
    const W = this.faceCanvas.width;
    const H = this.faceCanvas.height;
    g.clearRect(0, 0, W, H);
    const cx = W * 0.5;
    const cy = H * 0.48;
    const u = 135;

    // 1. Face (eyes, wink/happy curve, smile, rosy cheeks — exact mobile parity).
    g.save();
    g.globalAlpha = alpha;
    g.lineCap = 'round';
    const drawEye = (ex: number, closed: boolean) => {
      if (closed) {
        g.strokeStyle = '#422006';
        g.lineWidth = u * 0.06;
        g.beginPath();
        g.arc(ex, cy - u * 0.04, u * 0.11, 1.15 * Math.PI, 1.85 * Math.PI);
        g.stroke();
        return;
      }
      g.fillStyle = '#fffbeb';
      g.strokeStyle = '#422006';
      g.lineWidth = u * 0.045;
      g.beginPath();
      g.ellipse(ex, cy - u * 0.08, u * 0.12, u * 0.14, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.fillStyle = '#422006';
      g.beginPath();
      g.arc(ex + u * 0.02, cy - u * 0.06, u * 0.065, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#fffbeb';
      g.beginPath();
      g.arc(ex - u * 0.004, cy - u * 0.088, u * 0.022, 0, Math.PI * 2);
      g.fill();
    };
    drawEye(cx - u * 0.3, happy);
    drawEye(cx + u * 0.3, wink || happy);

    g.strokeStyle = '#422006';
    g.lineWidth = u * 0.06;
    g.beginPath();
    g.arc(cx, cy + u * 0.05, u * 0.3, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();

    g.fillStyle = 'rgba(251, 113, 133, 0.45)';
    g.beginPath();
    g.arc(cx - u * 0.5, cy + u * 0.12, u * 0.09, 0, Math.PI * 2);
    g.arc(cx + u * 0.5, cy + u * 0.12, u * 0.09, 0, Math.PI * 2);
    g.fill();

    // 2. Peach-mitten hug arms opening wide then folding in for "a hug for you!".
    const armAlpha = arms * alpha;
    if (armAlpha > 0.01) {
      g.globalAlpha = armAlpha;
      const mix = (a: number, b: number, k: number) => a + (b - a) * k;
      const [light, dark] = MOLAR_FINISH_COLORS[this.allGold ? 'pristine' : 'clean'];
      for (const side of [-1, 1]) {
        const sx = cx + side * 0.92 * u;
        const sy = cy + 0.34 * u;
        const hx = cx + side * mix(mix(0.98, 1.56, open), 0.44 - 0.07 * squeeze, fold) * u;
        const hy = cy + mix(mix(0.56, -0.26, open), 0.44, fold) * u;
        const ex = cx + side * mix(mix(1.08, 1.4, open), 1.12, fold) * u;
        const ey = cy + mix(mix(0.7, 0.38, open), 0.94, fold) * u;

        const armGrad = g.createLinearGradient(sx, sy, hx, hy);
        armGrad.addColorStop(0, hexCss(dark));
        armGrad.addColorStop(1, hexCss(light));
        g.strokeStyle = armGrad;
        g.lineWidth = u * (0.18 + 0.02 * squeeze);
        g.beginPath();
        g.moveTo(sx, sy);
        g.quadraticCurveTo(ex, ey, hx, hy);
        g.stroke();

        const mitt = g.createRadialGradient(hx - u * 0.04, hy - u * 0.05, u * 0.02, hx, hy, u * 0.16);
        mitt.addColorStop(0, '#ffedd5');
        mitt.addColorStop(1, '#fb923c');
        g.fillStyle = mitt;
        g.beginPath();
        g.arc(hx, hy, u * 0.15, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
    void PRIZE_LOOK.starlight;
  }

  dispose(): void {
    this.portraits?.dispose();
    this.portraits = null;
    this.hudMesh.geometry.dispose();
    this.hudMesh.material.dispose();
    this.hudTex.dispose();
    this.faceMesh.geometry.dispose();
    this.faceMesh.material.dispose();
    this.faceTex.dispose();
    this.veilMesh.geometry.dispose();
    this.veilMat.dispose();
  }
}
