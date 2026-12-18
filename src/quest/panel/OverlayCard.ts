// Single reusable interactive 3D canvas card for Quest VR Victory Sanctuary Report (full mobile
// MissionReportOverlay parity) and in-VR Settings. Hidden during normal play (0 extra draw calls);
// prewarmed once on mount so zero shader compiles happen mid-play.
// Five-point stars only, drawn directly onto canvas (zero THREE.Shape).

import * as THREE from 'three';
import type { AimRay } from '../cockpit/reticle';
import { vrT, vrTextKey } from '../i18n/vrText';
import { placeFacingEye } from './DashPanel';
import { PANEL_FONT, roundRect, turnPanel, panelYawToward, type PanelPlacement } from './WorldPanel';
import type { CityPickerItem, SettingsRowSpec, VictoryViewModel } from './victoryModel';

export const OVERLAY_CARD = {
  width: 1.24,
  height: 0.88,
  px: 1536,
  py: 1088,
  cabDistance: 1.56,
  cabBelowDeg: 5,
  sanctuaryDistance: 1.88,
} as const;

export interface CardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface OverlayHit {
  u: number;
  v: number;
  buttonIndex: number;
}

/** Draws a crisp five-point star centred at (cx, cy) on a 2D canvas (never a 4-point sparkle). */
function drawCanvasFivePointStar(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  fill: string,
  stroke?: string,
): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = 2;
    g.stroke();
  }
}

/**
 * Word-wraps a translated body paragraph cleanly into at most `maxLines` lines inside `maxWidth`
 * pixels, breaking at spaces for spaced scripts and by character for CJK or oversize compound words.
 */
function wrapCanvasLines(g: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return [];
  const pieces: { str: string; sep: string }[] = [];
  for (let wi = 0; wi < rawWords.length; wi++) {
    const w = rawWords[wi];
    const firstSep = wi === 0 ? '' : ' ';
    if (g.measureText(w).width <= maxWidth) {
      pieces.push({ str: w, sep: firstSep });
    } else {
      let first = true;
      for (const ch of [...w]) {
        pieces.push({ str: ch, sep: first ? firstSep : '' });
        first = false;
      }
    }
  }
  const lines: string[] = [];
  let cur = '';
  for (let i = 0; i < pieces.length; i++) {
    const next = cur ? `${cur}${pieces[i].sep}${pieces[i].str}` : pieces[i].str;
    if (!cur || g.measureText(next).width <= maxWidth) {
      cur = next;
    } else if (lines.length < maxLines - 1) {
      lines.push(cur);
      cur = pieces[i].str;
    } else {
      let rest = cur;
      for (let j = i; j < pieces.length; j++) rest += `${pieces[j].sep}${pieces[j].str}`;
      let trimmed = rest;
      while ([...trimmed].length > 2 && g.measureText(`${trimmed}…`).width > maxWidth) {
        const chars = [...trimmed];
        chars.pop();
        trimmed = chars.join('');
      }
      lines.push(trimmed === rest ? rest : `${trimmed.trimEnd()}…`);
      return lines;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

const TEST_HOOKS = import.meta.env.DEV || import.meta.env.VITE_TEST_BUILD === '1';
let overlayTimerLine: string | null = null;

/** Sets the optional one-line frame-timer summary at the foot of the score card (`TEST_HOOKS` + `?timer=1` only). */
export function setOverlayTimerLine(line: string | null): void {
  if (TEST_HOOKS) {
    overlayTimerLine = line;
  }
}

/** Over the dash and the finale's captions, under their fades. */
const CARD_ORDER = 920;
/** In the cab: over the cab's own fades and vignette (CabShell, 1000) too. */
const CARD_OVER_FADES_ORDER = 1010;
/** At most 20 canvas redraws per second for continuous animations; button state changes redraw at once. */
const REDRAW_MIN_INTERVAL_MS = 50;
/** Pointer dot quad size in card-local metres (~42 px across the 1536 px / 1.24 m card). */
const POINTER_QUAD_M = 0.036;

function buildPointerTexture(anisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 64, 64);
  g.beginPath();
  g.arc(32, 32, 26, 0, Math.PI * 2);
  g.fillStyle = 'rgba(94, 234, 212, 0.35)';
  g.fill();
  g.beginPath();
  g.arc(32, 32, 13, 0, Math.PI * 2);
  g.fillStyle = '#5eead4';
  g.fill();
  g.lineWidth = 3.5;
  g.strokeStyle = '#ffffff';
  g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export class OverlayCard {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly pointerMesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private readonly pointerTex: THREE.CanvasTexture;
  private readonly nowMs: () => number;
  private drawnKey = '';
  private drawnStateKey = '';
  private lastDrawMs = -Infinity;
  private hitRects: CardRect[] = [];
  private turning = false;
  private snapYaw = true;

  // Scratch vectors/matrices for zero-allocation per-frame ray hit-testing.
  private readonly invMatrix = new THREE.Matrix4();
  private readonly localOrigin = new THREE.Vector3();
  private readonly localDir = new THREE.Vector3();
  private readonly localTarget = new THREE.Vector3();

  constructor(anisotropy = 8, nowMs: () => number = () => performance.now()) {
    this.nowMs = nowMs;
    const clampedAniso = Math.min(8, Math.max(1, anisotropy));
    this.canvas = document.createElement('canvas');
    this.canvas.width = OVERLAY_CARD.px;
    this.canvas.height = OVERLAY_CARD.py;
    this.g = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.anisotropy = clampedAniso;

    const material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      toneMapped: false,
      fog: false,
      depthTest: false,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(OVERLAY_CARD.width, OVERLAY_CARD.height), material);
    this.mesh.name = 'quest-overlay-card';
    this.mesh.renderOrder = CARD_ORDER;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;

    this.pointerTex = buildPointerTexture(clampedAniso);
    const pointerMat = new THREE.MeshBasicMaterial({
      map: this.pointerTex,
      transparent: true,
      toneMapped: false,
      fog: false,
      depthTest: false,
      depthWrite: false,
    });
    this.pointerMesh = new THREE.Mesh(new THREE.PlaneGeometry(POINTER_QUAD_M, POINTER_QUAD_M), pointerMat);
    this.pointerMesh.name = 'quest-overlay-pointer';
    this.pointerMesh.renderOrder = CARD_ORDER + 1;
    this.pointerMesh.frustumCulled = false;
    this.pointerMesh.visible = false;
    this.mesh.add(this.pointerMesh);
  }

  get canvasTexture(): THREE.CanvasTexture {
    return this.texture;
  }

  private setCardRenderOrder(order: number): void {
    this.mesh.renderOrder = order;
    this.pointerMesh.renderOrder = order + 1;
  }

  private updatePointerQuad(pointer: { u: number; v: number } | null): void {
    this.pointerMesh.renderOrder = this.mesh.renderOrder + 1;
    if (!pointer) {
      this.pointerMesh.visible = false;
      return;
    }
    const u = Math.max(0, Math.min(1, pointer.u));
    const v = Math.max(0, Math.min(1, pointer.v));
    this.pointerMesh.position.set((u - 0.5) * OVERLAY_CARD.width, (0.5 - v) * OVERLAY_CARD.height, 0.001);
    this.pointerMesh.visible = true;
  }

  private shouldRedraw(stateKey: string, fullKey: string): boolean {
    if (fullKey === this.drawnKey) return false;
    const now = this.nowMs();
    const stateChanged = stateKey !== this.drawnStateKey;
    if (!stateChanged && now - this.lastDrawMs < REDRAW_MIN_INTERVAL_MS) {
      return false;
    }
    this.drawnStateKey = stateKey;
    this.drawnKey = fullKey;
    this.lastDrawMs = now;
    return true;
  }

  /** Attaches the card in front of the player inside the cockpit (cab frame, metres). */
  attachToCab(cabFrame: THREE.Object3D): void {
    if (this.mesh.parent !== cabFrame) cabFrame.add(this.mesh);
    // Opened in the middle of a zip, the view stands behind the closed blink: the card must not.
    this.setCardRenderOrder(CARD_OVER_FADES_ORDER);
    placeFacingEye(this.mesh, OVERLAY_CARD.cabDistance, 0, OVERLAY_CARD.cabBelowDeg);
    this.mesh.scale.setScalar(0.84);
    this.snapYaw = true;
  }

  /** Attaches the card above the table in Map Room view (room frame, metres). */
  attachToRoom(room: THREE.Object3D, placement: PanelPlacement): void {
    if (this.mesh.parent !== room) room.add(this.mesh);
    this.setCardRenderOrder(CARD_ORDER);
    this.mesh.position.set(placement.x, placement.y + 0.18, placement.z + 0.08);
    this.mesh.rotation.set(0, 0, 0);
    this.mesh.scale.setScalar(0.76);
    this.snapYaw = true;
  }

  /**
   * Attaches the card world-locked inside the Victory Sanctuary scene, slightly right of center
   * so the live spinning 3D Starlight Sparkle trophy molar floats beside it to the left.
   */
  attachToSanctuary(
    parent: THREE.Object3D,
    anchorX: number,
    anchorY: number,
    anchorZ: number,
    yawRad: number,
    rightOffsetM = 0.22,
  ): void {
    this.setCardRenderOrder(CARD_ORDER);
    if (this.mesh.parent !== parent) parent.add(this.mesh);
    const fx = -Math.sin(yawRad);
    const fz = -Math.cos(yawRad);
    const rx = Math.cos(yawRad);
    const rz = -Math.sin(yawRad);
    const d = OVERLAY_CARD.sanctuaryDistance;
    this.mesh.position.set(anchorX + fx * d + rx * rightOffsetM, anchorY + 0.02, anchorZ + fz * d + rz * rightOffsetM);
    this.mesh.rotation.set(0, yawRad, 0);
    this.mesh.scale.setScalar(1);
    this.snapYaw = true;
  }

  /** Smoothly turns the card toward the player's head when placed in the Table room. */
  faceToward(headInRoom: { x: number; z: number }, dt: number): void {
    const target = panelYawToward(this.mesh.position.x, this.mesh.position.z, headInRoom.x, headInRoom.z);
    if (this.snapYaw) {
      this.snapYaw = false;
      this.turning = false;
      this.mesh.rotation.set(0, target, 0);
      return;
    }
    const next = turnPanel(this.mesh.rotation.y, target, this.turning, dt);
    this.turning = next.turning;
    this.mesh.rotation.set(0, next.yaw, 0);
  }

  hide(): void {
    this.pointerMesh.visible = false;
    if (!this.mesh.visible && this.hitRects.length === 0) return;
    this.mesh.visible = false;
    this.hitRects = [];
    this.drawnKey = '';
    this.drawnStateKey = '';
    this.lastDrawMs = -Infinity;
  }

  /** Pre-paints a blank card frame once so prewarm uploads a valid texture with zero mid-play hitches. */
  prewarmPaint(): void {
    if (this.drawnKey) return;
    this.drawnKey = 'prewarm';
    this.drawnStateKey = 'prewarm';
    const g = this.g;
    g.clearRect(0, 0, OVERLAY_CARD.px, OVERLAY_CARD.py);
    roundRect(g, 10, 10, OVERLAY_CARD.px - 20, OVERLAY_CARD.py - 20, 44);
    g.fillStyle = 'rgba(7, 18, 34, 0.94)';
    g.fill();
    this.texture.needsUpdate = true;
  }

  /** Intersects a world-space controller ray with this card's plane and returns UV + hovered button index. */
  hitTest(ray: AimRay | null): OverlayHit | null {
    if (!ray || !this.mesh.visible) return null;
    this.mesh.updateWorldMatrix(true, false);
    this.invMatrix.copy(this.mesh.matrixWorld).invert();
    this.localOrigin.set(ray.origin.x, ray.origin.y, ray.origin.z).applyMatrix4(this.invMatrix);
    this.localTarget
      .set(ray.origin.x + ray.direction.x, ray.origin.y + ray.direction.y, ray.origin.z + ray.direction.z)
      .applyMatrix4(this.invMatrix);
    this.localDir.subVectors(this.localTarget, this.localOrigin);
    if (Math.abs(this.localDir.z) < 1e-6) return null;
    const t = -this.localOrigin.z / this.localDir.z;
    if (t <= 0 || t > 8) return null;
    const hx = this.localOrigin.x + this.localDir.x * t;
    const hy = this.localOrigin.y + this.localDir.y * t;
    const hw = OVERLAY_CARD.width * 0.5;
    const hh = OVERLAY_CARD.height * 0.5;
    if (hx < -hw || hx > hw || hy < -hh || hy > hh) return null;
    const u = (hx + hw) / OVERLAY_CARD.width;
    const v = 1 - (hy + hh) / OVERLAY_CARD.height;
    const px = u * OVERLAY_CARD.px;
    const py = v * OVERLAY_CARD.py;
    let buttonIndex = -1;
    for (let i = 0; i < this.hitRects.length; i++) {
      const r = this.hitRects[i];
      if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
        buttonIndex = i;
        break;
      }
    }
    return { u, v, buttonIndex };
  }

  showVictory(
    vm: VictoryViewModel,
    armProgress: number,
    selectedIndex: number,
    pointer: { u: number; v: number } | null,
    reveal01 = 1,
    hasTrophyBeside = false,
  ): void {
    this.mesh.visible = true;
    this.updatePointerQuad(pointer);
    const clampedArm = Math.max(0, Math.min(1, armProgress));
    const clampedRev = Math.max(0, Math.min(1, reveal01));
    const armed = clampedArm >= 1 - 1e-4 ? 1 : 0;
    const stateKey = `${vrTextKey()}:V:${vm.title}:${vm.themeAccent}:${vm.gradeLabel}:${vm.starCount}:${vm.won ? 1 : 0}:${vm.buttons.map((b) => `${b.id}:${b.label}:${b.hint}:${b.primary ? 1 : 0}`).join('|')}:${armed}:${selectedIndex}:${hasTrophyBeside ? 1 : 0}`;
    let fullKey = `${stateKey}:${vm.scoreText}:${Math.round(clampedArm * 1000)}:${Math.round(clampedRev * 1000)}`;
    if (TEST_HOOKS) {
      if (overlayTimerLine) fullKey += `:TL=${overlayTimerLine}`;
    }
    if (!this.shouldRedraw(stateKey, fullKey)) return;
    this.drawVictory(vm, clampedArm, selectedIndex, clampedRev, hasTrophyBeside);
    this.texture.needsUpdate = true;
  }

  showSettings(
    rows: readonly SettingsRowSpec[],
    selectedIndex: number,
    pointer: { u: number; v: number } | null,
  ): void {
    this.mesh.visible = true;
    this.updatePointerQuad(pointer);
    const stateKey = `${vrTextKey()}:S:${rows.map((r) => `${r.id}=${r.label}:${r.value}:${r.primary ? 1 : 0}`).join('|')}:${selectedIndex}`;
    if (!this.shouldRedraw(stateKey, stateKey)) return;
    this.drawSettings(rows, selectedIndex);
    this.texture.needsUpdate = true;
  }

  showCities(
    items: readonly CityPickerItem[],
    sparkleSummary: string,
    selectedIndex: number,
    pointer: { u: number; v: number } | null,
  ): void {
    this.mesh.visible = true;
    this.updatePointerQuad(pointer);
    const stateKey = `${vrTextKey()}:C:${items.map((c) => `${c.id}:${c.statusText}:${c.isCurrent ? 1 : 0}`).join('|')}:${sparkleSummary}:${selectedIndex}`;
    if (!this.shouldRedraw(stateKey, stateKey)) return;
    this.drawCities(items, sparkleSummary, selectedIndex);
    this.texture.needsUpdate = true;
  }

  private drawVictory(
    vm: VictoryViewModel,
    armProgress: number,
    selectedIndex: number,
    reveal01: number,
    hasTrophyBeside: boolean,
  ): void {
    const g = this.g;
    const W = OVERLAY_CARD.px;
    const H = OVERLAY_CARD.py;
    g.clearRect(0, 0, W, H);

    // Outer glass shell with per-city theme border (calming clinical mint on non-won rescue).
    const borderAccent = vm.won ? vm.themeAccent : '#5eead4';
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(8, 22, 46, 0.94)');
    bg.addColorStop(1, 'rgba(4, 12, 26, 0.96)');
    roundRect(g, 12, 12, W - 24, H - 24, 44);
    g.fillStyle = bg;
    g.fill();

    // Subtle per-city colored header glow clipped cleanly inside the card shell.
    g.save();
    roundRect(g, 16, 16, W - 32, 240, 40);
    g.clip();
    const wash = g.createLinearGradient(0, 16, W, 248);
    wash.addColorStop(0, borderAccent);
    wash.addColorStop(0.55, vm.themeSecondary);
    wash.addColorStop(1, 'rgba(8, 22, 46, 0)');
    g.globalAlpha = 0.14;
    g.fillStyle = wash;
    g.fillRect(16, 16, W - 32, 240);
    g.restore();

    roundRect(g, 12, 12, W - 24, H - 24, 44);
    g.lineWidth = 8;
    g.strokeStyle = borderAccent;
    g.stroke();

    roundRect(g, 28, 28, W - 56, H - 56, 34);
    g.lineWidth = 2;
    g.save();
    g.globalAlpha = 0.34;
    g.strokeStyle = vm.won ? vm.themeSecondary : '#5eead4';
    g.stroke();
    g.restore();

    // ---- Top Hero Header ----
    // Left-aligned clinical header pill + host city & theme tagline; right-aligned grade pill + 5 stars.
    const topY = 56;
    const heroBadgeText = vrT(vm.heroBadge);
    g.font = `800 22px ${PANEL_FONT}`;
    const badgeW = Math.min(480, Math.max(370, Math.ceil(g.measureText(heroBadgeText).width) + 44));
    roundRect(g, 60, topY, badgeW, 44, 22);
    g.fillStyle = vm.won ? 'rgba(250, 204, 21, 0.18)' : 'rgba(45, 212, 191, 0.18)';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = borderAccent;
    g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = vm.won ? '#fef08a' : '#99f6e4';
    g.fillText(heroBadgeText, 60 + badgeW * 0.5, topY + 23, badgeW - 26);

    const translatedTagline = vrT(vm.themeTagline);
    const cityBanner = vm.hostCityLabel ? `${vrT(vm.hostCityLabel)}  •  ${translatedTagline}` : translatedTagline;
    if (cityBanner) {
      const bannerX = 60 + badgeW + 22;
      const bannerMaxW = Math.max(240, W - 310 - bannerX);
      g.textAlign = 'left';
      g.fillStyle = vm.themeSecondary;
      g.font = `700 23px ${PANEL_FONT}`;
      g.fillText(cityBanner, bannerX, topY + 23, bannerMaxW);
    }

    // Five-point star row + Grade Pill on top right.
    const starGap = 44;
    const starRightX = W - 64;
    for (let i = 0; i < 5; i++) {
      const lit = i < vm.starCount;
      const sx = starRightX - (4 - i) * starGap - 18;
      drawCanvasFivePointStar(
        g,
        sx,
        topY + 22,
        lit ? 19 : 14,
        lit ? 8 : 6,
        lit ? (vm.won ? '#facc15' : '#5eead4') : 'rgba(71, 85, 105, 0.5)',
        lit ? '#fef9c3' : undefined,
      );
    }

    // Big Golden City Name & celebratory headline.
    g.textAlign = 'left';
    g.fillStyle = vm.won ? '#fef08a' : '#ccfbf1';
    g.font = `800 66px ${PANEL_FONT}`;
    g.fillText(vrT(vm.title), 60, 152, W - 460);

    g.fillStyle = '#e2e8f0';
    g.font = `600 29px ${PANEL_FONT}`;
    g.fillText(vrT(vm.subtitle), 60, 212, W - 460);

    // Grade pill (right of title).
    const gradeW = 340;
    const gradeH = 84;
    const gradeX = W - gradeW - 60;
    const gradeY = 124;
    roundRect(g, gradeX, gradeY, gradeW, gradeH, 28);
    g.fillStyle = vm.won ? 'rgba(250, 204, 21, 0.22)' : 'rgba(45, 212, 191, 0.22)';
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = vm.won ? '#facc15' : '#2dd4bf';
    g.stroke();
    g.textAlign = 'center';
    g.fillStyle = vm.won ? '#fef08a' : '#ccfbf1';
    g.font = `800 40px ${PANEL_FONT}`;
    g.fillText(vrT(vm.gradeLabel), gradeX + gradeW * 0.5, gradeY + gradeH * 0.5 + 1, gradeW - 28);

    // Divider hairline.
    g.strokeStyle = 'rgba(148, 163, 184, 0.24)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(60, 250);
    g.lineTo(W - 60, 250);
    g.stroke();

    // ---- Two-Column Clinical Report Body ----
    const leftX = 60;
    const leftW = 688;
    const rightX = 784;
    const rightW = W - rightX - 60;
    const bodyY = 278;

    // LEFT COLUMN: 4 animated score pillars (2x2 grid) + Total Score & Fluoride Ions summary bar.
    const cellGap = 20;
    const cellW = (leftW - cellGap) * 0.5;
    const cellH = 148;
    for (let i = 0; i < vm.pillars.length; i++) {
      const p = vm.pillars[i];
      const col = i % 2;
      const row = Math.floor(i / 2);
      const bx = leftX + col * (cellW + cellGap);
      const by = bodyY + row * (cellH + cellGap);
      roundRect(g, bx, by, cellW, cellH, 22);
      g.fillStyle = 'rgba(14, 32, 60, 0.9)';
      g.fill();
      g.lineWidth = 2.5;
      g.strokeStyle = 'rgba(125, 211, 252, 0.3)';
      g.stroke();

      // Colored accent bar along top edge.
      g.fillStyle = p.accent;
      roundRect(g, bx + 18, by + 16, 48, 6, 3);
      g.fill();

      g.textAlign = 'left';
      g.fillStyle = '#cbd5e1';
      g.font = `600 23px ${PANEL_FONT}`;
      g.fillText(vrT(p.label), bx + 20, by + 54, cellW - 36);

      const shownVal = Math.round(p.value * reveal01).toLocaleString('en-US');
      g.fillStyle = p.accent;
      g.font = `800 46px ${PANEL_FONT}`;
      g.fillText(shownVal, bx + 20, by + 108, cellW - 36);
    }

    // Total Score + % Clean + Fluoride Ions card below the 4 pillars.
    const totY = bodyY + cellH * 2 + cellGap * 2;
    const totH = 146;
    roundRect(g, leftX, totY, leftW, totH, 24);
    g.fillStyle = 'rgba(10, 28, 56, 0.94)';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = vm.won ? 'rgba(250, 204, 21, 0.55)' : 'rgba(94, 234, 212, 0.55)';
    g.stroke();

    g.textAlign = 'left';
    g.fillStyle = '#94a3b8';
    g.font = `700 22px ${PANEL_FONT}`;
    g.fillText(vrT('TOTAL SCORE'), leftX + 28, totY + 38, 320);

    const shownTotal = Math.round(vm.totalScore * reveal01).toLocaleString('en-US');
    g.fillStyle = '#ffffff';
    g.font = `800 58px ${PANEL_FONT}`;
    g.fillText(shownTotal, leftX + 28, totY + 96, 320);

    g.textAlign = 'right';
    g.fillStyle = '#5eead4';
    g.font = `800 42px ${PANEL_FONT}`;
    g.fillText(vm.ionsText, leftX + leftW - 28, totY + 54, 290);

    g.fillStyle = '#fde68a';
    g.font = `700 26px ${PANEL_FONT}`;
    g.fillText(vrT('{0} Clean  •  {1}', vm.cleanText, vm.timeText), leftX + leftW - 28, totY + 106, 310);

    // RIGHT COLUMN: Badges strip + Field Note / Dental Pearl card + Host/Trophy note.
    let ry = bodyY;

    // Badges (NEW BEST, Unlocked Upgrades, ALL 5 CITIES CLEARED / Starlight Sparkle — never silently drops upgrades).
    const badges: { text: string; bg: string; border: string; fg: string }[] = [];
    if (vm.newBest) {
      badges.push({ text: vrT('★ NEW BEST SCORE!'), bg: '#facc15', border: '#fef08a', fg: '#1c1503' });
    }
    if (vm.upgradesText) {
      badges.push({
        text: vrT(vm.upgradesText),
        bg: 'rgba(250, 204, 21, 0.16)',
        border: '#fbbf24',
        fg: '#fde68a',
      });
    }
    if (vm.campaignMastered && vm.sparkleSummary && badges.length >= 2) {
      badges.push({
        text: vrT('ALL 5 CITIES CLEAN • {0}', vrT(vm.sparkleSummary)),
        bg: 'rgba(45, 212, 191, 0.24)',
        border: '#5eead4',
        fg: '#ccfbf1',
      });
    } else {
      if (vm.campaignMastered) {
        badges.push({
          text: vrT('ALL 5 CITIES CLEAN — YOU DID IT!'),
          bg: 'rgba(45, 212, 191, 0.24)',
          border: '#5eead4',
          fg: '#ccfbf1',
        });
      }
      if (vm.sparkleSummary) {
        badges.push({
          text: vrT(vm.sparkleSummary),
          bg: 'rgba(186, 230, 253, 0.16)',
          border: '#7dd3fc',
          fg: '#e0f2fe',
        });
      }
    }

    for (let i = 0; i < Math.min(badges.length, 3); i++) {
      const b = badges[i];
      roundRect(g, rightX, ry, rightW, 50, 16);
      g.fillStyle = b.bg;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = b.border;
      g.stroke();
      g.textAlign = 'left';
      g.fillStyle = b.fg;
      g.font = `800 23px ${PANEL_FONT}`;
      g.fillText(b.text, rightX + 20, ry + 26, rightW - 40);
      ry += 62;
    }

    // Field Note Unlocked or Dental Pearl card (fills remaining right-column height).
    const lessonH = Math.max(220, totY + totH - ry);
    roundRect(g, rightX, ry, rightW, lessonH, 24);
    g.fillStyle = 'rgba(12, 28, 54, 0.92)';
    g.fill();
    g.lineWidth = 2.5;
    g.strokeStyle = vm.lesson.kind === 'note' ? '#fbbf24' : '#38bdf8';
    g.stroke();

    g.textAlign = 'left';
    g.fillStyle = vm.lesson.kind === 'note' ? '#fde68a' : '#7dd3fc';
    g.font = `800 20px ${PANEL_FONT}`;
    g.fillText(vrT(vm.lesson.badge), rightX + 24, ry + 34, rightW - 48);

    g.fillStyle = '#ffffff';
    g.font = `800 28px ${PANEL_FONT}`;
    g.fillText(vrT(vm.lesson.title), rightX + 24, ry + 72, rightW - 48);

    g.fillStyle = '#5eead4';
    g.font = `700 21px ${PANEL_FONT}`;
    g.fillText(vrT(vm.lesson.meta), rightX + 24, ry + 106, rightW - 48);

    g.fillStyle = '#cbd5e1';
    g.font = `500 24px ${PANEL_FONT}`;
    const bodyLines = wrapCanvasLines(g, vrT(vm.lesson.body), rightW - 48, lessonH >= 320 ? 5 : 3);
    for (let li = 0; li < bodyLines.length; li++) {
      g.fillText(bodyLines[li], rightX + 24, ry + 148 + li * 33);
    }

    if (hasTrophyBeside && lessonH >= 280) {
      g.fillStyle = '#bae6fd';
      g.font = `600 20px ${PANEL_FONT}`;
      g.fillText(
        vrT('Tip: Point at the Starlight Sparkle beside you to scatter stardust!'),
        rightX + 24,
        ry + lessonH - 26,
        rightW - 48,
      );
    }

    // ---- Bottom Action Buttons ----
    const armed = armProgress >= 1 - 1e-4;
    const btnY = 828;
    const btnH = 128;
    const btnCount = vm.buttons.length;
    const btnGap = btnCount >= 5 ? 16 : 20;
    const totalBtnW = W - 120;
    const availW = totalBtnW - btnGap * Math.max(0, btnCount - 1);
    const weights = vm.buttons.map((b) => (b.primary && btnCount >= 4 ? 1.38 : 1.0));
    const weightSum = weights.reduce((a, b) => a + b, 0) || 1;
    const rects: CardRect[] = [];

    let curX = 60;
    for (let i = 0; i < btnCount; i++) {
      const b = vm.buttons[i];
      const btnW = (availW * weights[i]) / weightSum;
      const rx = curX;
      curX += btnW + btnGap;
      const rect: CardRect = { x: rx, y: btnY, w: btnW, h: btnH };
      rects.push(rect);
      const focused = i === selectedIndex;

      roundRect(g, rx, btnY, btnW, btnH, 26);
      if (b.primary) {
        g.fillStyle = armed ? (focused ? '#fde047' : '#facc15') : 'rgba(250, 204, 21, 0.36)';
      } else {
        g.fillStyle = focused ? 'rgba(45, 212, 191, 0.34)' : 'rgba(20, 44, 78, 0.92)';
      }
      g.fill();
      g.lineWidth = focused ? 6 : 3;
      g.strokeStyle = b.primary ? '#fef9c3' : focused ? '#5eead4' : 'rgba(148, 163, 184, 0.55)';
      g.stroke();

      if (!armed && b.primary) {
        g.save();
        roundRect(g, rx, btnY, btnW, btnH, 26);
        g.clip();
        g.fillStyle = 'rgba(250, 204, 21, 0.88)';
        g.fillRect(rx, btnY + btnH - 12, btnW * armProgress, 12);
        g.restore();
      }

      g.textAlign = 'center';
      g.fillStyle = b.primary ? '#1a1403' : '#f1f5f9';
      g.font = `800 ${btnCount >= 5 && !b.primary ? 28 : 32}px ${PANEL_FONT}`;
      g.fillText(vrT(b.label), rx + btnW * 0.5, btnY + 48, btnW - 24);
      g.fillStyle = b.primary ? 'rgba(26, 20, 3, 0.72)' : '#94a3b8';
      g.font = `600 21px ${PANEL_FONT}`;
      const hintLine = b.hint === 'Trigger' ? vrT('Point + Trigger') : vrT('[{0}] or Trigger', b.hint);
      g.fillText(hintLine, rx + btnW * 0.5, btnY + 92, btnW - 24);
    }
    this.hitRects = rects;

    // Footer status (plus one extra frame-timer line at the foot when TEST_HOOKS and ?timer=1).
    let footerY = H - 56;
    if (TEST_HOOKS) {
      if (overlayTimerLine) {
        footerY = H - 72;
        g.textAlign = 'center';
        g.fillStyle = '#67e8f9';
        g.font = `600 20px ${PANEL_FONT}`;
        g.fillText(overlayTimerLine, W * 0.5, H - 34, W - 120);
      }
    }
    g.textAlign = 'center';
    g.fillStyle = armed ? '#94a3b8' : '#fde68a';
    g.font = `600 24px ${PANEL_FONT}`;
    g.fillText(
      armed
        ? vrT('Point & pull Trigger, or press A / B / X / Y')
        : vrT('Release buttons — ready in a moment…'),
      W * 0.5,
      footerY,
      W - 120,
    );
  }

  private drawSettings(
    rows: readonly SettingsRowSpec[],
    selectedIndex: number,
  ): void {
    const g = this.g;
    const W = OVERLAY_CARD.px;
    const H = OVERLAY_CARD.py;
    g.clearRect(0, 0, W, H);

    roundRect(g, 14, 14, W - 28, H - 28, 44);
    g.fillStyle = 'rgba(7, 18, 36, 0.96)';
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = '#67e8f9';
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#f8fafc';
    g.font = `800 58px ${PANEL_FONT}`;
    g.fillText(vrT('Cities, Comfort & Sound'), W * 0.5, 86, W - 120);

    g.fillStyle = '#94a3b8';
    g.font = `500 28px ${PANEL_FONT}`;
    g.fillText(vrT('Paused — changes save automatically'), W * 0.5, 140, W - 120);

    const rowGap = rows.length >= 7 ? 14 : rows.length >= 6 ? 18 : 24;
    const rowH = rows.length >= 7 ? 96 : rows.length >= 6 ? 110 : 124;
    const startY = rows.length >= 7 ? 176 : rows.length >= 6 ? 186 : 224;
    const rowX = 110;
    const rowW = W - 220;
    const rects: CardRect[] = [];

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const ry = startY + i * (rowH + rowGap);
      const rect: CardRect = { x: rowX, y: ry, w: rowW, h: rowH };
      rects.push(rect);
      const focused = i === selectedIndex;

      roundRect(g, rowX, ry, rowW, rowH, 26);
      if (row.primary) {
        g.fillStyle = focused ? '#5eead4' : '#2dd4bf';
      } else if (row.id === 'cities' || row.id === 'look') {
        g.fillStyle = focused ? 'rgba(250, 204, 21, 0.28)' : 'rgba(28, 42, 74, 0.94)';
      } else {
        g.fillStyle = focused ? 'rgba(45, 212, 191, 0.28)' : 'rgba(15, 34, 62, 0.92)';
      }
      g.fill();
      g.lineWidth = focused ? 6 : 2.5;
      g.strokeStyle = row.primary
        ? '#ccfbf1'
        : focused
          ? '#5eead4'
          : row.id === 'cities' || row.id === 'look'
            ? 'rgba(250, 204, 21, 0.55)'
            : 'rgba(125, 211, 252, 0.35)';
      g.stroke();

      if (row.primary) {
        g.textAlign = 'center';
        g.fillStyle = '#042f2e';
        g.font = `800 44px ${PANEL_FONT}`;
        g.fillText(vrT(row.label), rowX + rowW * 0.5, ry + rowH * 0.5 + 1, rowW - 88);
      } else {
        g.textAlign = 'left';
        g.fillStyle = '#e2e8f0';
        g.font = `700 40px ${PANEL_FONT}`;
        g.fillText(vrT(row.label), rowX + 44, ry + rowH * 0.5 + 1, rowW * 0.44);

        g.textAlign = 'right';
        g.fillStyle = row.id === 'cities' || row.id === 'look' ? '#fde047' : '#67e8f9';
        g.font = `800 ${rows.length >= 7 ? 36 : 40}px ${PANEL_FONT}`;
        g.fillText(vrT(row.value), rowX + rowW - 44, ry + rowH * 0.5 + 1, rowW * 0.52);
      }
    }
    this.hitRects = rects;

    g.textAlign = 'center';
    g.fillStyle = '#94a3b8';
    g.font = `600 28px ${PANEL_FONT}`;
    g.fillText(vrT('Point + Trigger or Left Stick + A   •   B to Resume'), W * 0.5, H - 56, W - 120);
  }

  private drawCities(
    items: readonly CityPickerItem[],
    sparkleSummary: string,
    selectedIndex: number,
  ): void {
    const g = this.g;
    const W = OVERLAY_CARD.px;
    const H = OVERLAY_CARD.py;
    g.clearRect(0, 0, W, H);

    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(7, 20, 42, 0.96)');
    bg.addColorStop(1, 'rgba(4, 11, 24, 0.98)');
    roundRect(g, 14, 14, W - 28, H - 28, 44);
    g.fillStyle = bg;
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = '#facc15';
    g.stroke();

    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fef9c3';
    g.font = `800 56px ${PANEL_FONT}`;
    g.fillText(vrT('Choose Any City'), W * 0.5, 78, W - 140);

    g.fillStyle = '#bae6fd';
    g.font = `600 26px ${PANEL_FONT}`;
    g.fillText(vrT(sparkleSummary), W * 0.5, 130, W - 140);

    const cols = 2;
    const rows = Math.max(1, Math.ceil(items.length / cols));
    const padX = 64;
    const colGap = 28;
    const rowGap = 22;
    const gridTop = 176;
    const gridBottom = 860;
    const cardW = (W - padX * 2 - colGap) / cols;
    const cardH = Math.min(214, (gridBottom - gridTop - rowGap * (rows - 1)) / rows);
    const rects: CardRect[] = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = padX + col * (cardW + colGap);
      const cy = gridTop + row * (cardH + rowGap);
      rects.push({ x: cx, y: cy, w: cardW, h: cardH });
      const focused = i === selectedIndex;

      roundRect(g, cx, cy, cardW, cardH, 26);
      g.fillStyle = focused ? 'rgba(30, 62, 108, 0.96)' : 'rgba(12, 28, 56, 0.94)';
      g.fill();
      g.lineWidth = focused ? 6 : item.isCurrent ? 4 : 2.5;
      g.strokeStyle = focused ? '#5eead4' : item.isCurrent ? item.accentCss : 'rgba(125, 211, 252, 0.32)';
      g.stroke();

      // Left vertical city theme stripe (gradient between primary & secondary city colors).
      const stripe = g.createLinearGradient(cx, cy + 16, cx, cy + cardH - 16);
      stripe.addColorStop(0, item.accentCss);
      stripe.addColorStop(1, item.secondaryCss);
      roundRect(g, cx + 14, cy + 18, 12, cardH - 36, 6);
      g.fillStyle = stripe;
      g.fill();

      // Top-right status pill (measured after translation so longer locales size cleanly).
      const statusLabel = vrT(item.statusText);
      g.font = `800 ${item.finish === 'pristine' ? 22 : 21}px ${PANEL_FONT}`;
      const basePillW = item.finish === 'pristine' ? 168 : 154;
      const padPill = item.finish === 'pristine' ? 56 : 32;
      const pillW = Math.min(250, Math.max(basePillW, Math.ceil(g.measureText(statusLabel).width) + padPill));
      const pillH = 40;
      const pillX = cx + cardW - pillW - 20;
      const pillY = cy + 22;

      // Slot label (e.g., CITY 2 • NEW ORLEANS).
      const campaignMatch = /^CITY (\d+) • /.exec(item.slotLabel);
      const slotText = campaignMatch
        ? vrT('CITY {0} • {1}', campaignMatch[1], vrT(item.shortCity)).toLocaleUpperCase()
        : /^BONUS • /.test(item.slotLabel)
          ? vrT('BONUS • {0}', vrT(item.shortCity)).toLocaleUpperCase()
          : vrT(item.slotLabel);
      g.textAlign = 'left';
      g.fillStyle = item.accentCss;
      g.font = `800 22px ${PANEL_FONT}`;
      g.fillText(slotText, cx + 44, cy + 44, Math.max(160, cardW - pillW - 84));

      // World name.
      g.fillStyle = '#ffffff';
      g.font = `800 38px ${PANEL_FONT}`;
      g.fillText(vrT(item.label), cx + 44, cy + 98, cardW - 72);

      // Per-city theme tagline.
      g.fillStyle = '#cbd5e1';
      g.font = `600 24px ${PANEL_FONT}`;
      g.fillText(vrT(item.tagline), cx + 44, cy + 148, cardW - 72);

      roundRect(g, pillX, pillY, pillW, pillH, 20);
      if (item.finish === 'pristine') {
        g.fillStyle = 'rgba(250, 204, 21, 0.24)';
        g.strokeStyle = '#facc15';
      } else if (item.finish === 'polished') {
        g.fillStyle = 'rgba(186, 230, 253, 0.2)';
        g.strokeStyle = '#bae6fd';
      } else if (item.finish === 'clean' || item.statusText.startsWith('✓')) {
        g.fillStyle = 'rgba(45, 212, 191, 0.2)';
        g.strokeStyle = '#5eead4';
      } else {
        g.fillStyle = 'rgba(71, 85, 105, 0.35)';
        g.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      }
      g.fill();
      g.lineWidth = 2;
      g.stroke();

      if (item.finish === 'pristine') {
        drawCanvasFivePointStar(g, pillX + 24, pillY + pillH * 0.5, 11, 5, '#facc15', '#fef9c3');
        g.textAlign = 'left';
        g.fillStyle = '#fef08a';
        g.font = `800 22px ${PANEL_FONT}`;
        g.fillText(statusLabel, pillX + 44, pillY + pillH * 0.5 + 1, pillW - 52);
      } else {
        g.textAlign = 'center';
        g.fillStyle = item.finish === 'polished' ? '#e0f2fe' : item.finish === 'clean' ? '#99f6e4' : '#cbd5e1';
        g.font = `800 21px ${PANEL_FONT}`;
        g.fillText(statusLabel, pillX + pillW * 0.5, pillY + pillH * 0.5 + 1, pillW - 18);
      }

      if (item.isCurrent) {
        const hereLabel = vrT('HERE');
        g.font = `800 18px ${PANEL_FONT}`;
        const hereW = Math.min(180, Math.max(94, Math.ceil(g.measureText(hereLabel).width) + 28));
        const hereX = cx + cardW - hereW - 20;
        const hereY = cy + cardH - 52;
        roundRect(g, hereX, hereY, hereW, 34, 17);
        g.fillStyle = item.accentCss;
        g.fill();
        g.textAlign = 'center';
        g.fillStyle = '#0f172a';
        g.fillText(hereLabel, hereX + hereW * 0.5, hereY + 18, hereW - 18);
      }
    }

    // Bottom Back button (index = items.length).
    const backW = 460;
    const backH = 92;
    const backX = (W - backW) * 0.5;
    const backY = 894;
    rects.push({ x: backX, y: backY, w: backW, h: backH });
    const backFocused = selectedIndex === items.length;
    roundRect(g, backX, backY, backW, backH, 26);
    g.fillStyle = backFocused ? '#5eead4' : 'rgba(20, 44, 78, 0.94)';
    g.fill();
    g.lineWidth = backFocused ? 6 : 3;
    g.strokeStyle = backFocused ? '#ccfbf1' : 'rgba(148, 163, 184, 0.55)';
    g.stroke();
    g.textAlign = 'center';
    g.fillStyle = backFocused ? '#042f2e' : '#f1f5f9';
    g.font = `800 36px ${PANEL_FONT}`;
    g.fillText(vrT('Back  [B]'), W * 0.5, backY + backH * 0.5 + 1, backW - 48);
    this.hitRects = rects;

    g.textAlign = 'center';
    g.fillStyle = '#94a3b8';
    g.font = `600 26px ${PANEL_FONT}`;
    g.fillText(vrT('Point + Trigger or Left Stick + A to travel   •   B to go Back'), W * 0.5, H - 48, W - 120);
  }

  dispose(): void {
    this.pointerMesh.removeFromParent();
    this.pointerMesh.geometry.dispose();
    this.pointerMesh.material.dispose();
    this.pointerTex.dispose();
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
