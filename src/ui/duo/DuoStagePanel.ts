import { DISCLOSE_DURATION_SEC, DISCLOSE_WAVE_RADIUS, SURGE_MAX } from '../../config/gameConfig';
import { stageMapArea } from '../../config/mouthMapGeometry';
import type { DuoAxis } from '../../config/duoSplit';
import { buildAlleyWalls } from '../../engine/physics/CollisionSystem';
import type { InputManager } from '../../engine/InputManager';
import type { WorldSession } from '../../engine/sim/WorldSession';
import type { AABB2D } from '../../engine/types';
import { uiTranslator } from '../../i18n/uiTranslator';
import { FLOSS_ICON_SVG, SCAN_ICON_SVG, SURGE_ICON_SVG } from '../homeIcon';
import { bindFlossRing, buildTimerPill } from '../hudHelpers';

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Draws the top-down 2D city minimap (twin of Swift `StageMapView` in `ArcadeHudView.swift`):
 * `+x` to the right and `+z` downward matching the stage camera, districts brightening from dim to
 * mint as they clean, gold fill + gold checkmark once sealed, walls, floss alleys, Scan's growing
 * magenta wave ring, and HYDRA-1 with its heading wedge.
 */
export function drawStageMap(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  session: WorldSession
): void {
  ctx.clearRect(0, 0, width, height);
  if (width < 20 || height < 20) return;

  const cartridge = session.cartridge;
  const area = stageMapArea(cartridge);
  const worldW = area.maxX - area.minX;
  const worldD = area.maxZ - area.minZ;
  if (worldW <= 0 || worldD <= 0) return;

  const pad = 8;
  const availW = Math.max(1, width - pad * 2);
  const availH = Math.max(1, height - pad * 2);
  const scale = Math.min(availW / worldW, availH / worldD);
  const ox = pad + (availW - worldW * scale) / 2 - area.minX * scale;
  const oy = pad + (availH - worldD * scale) / 2 - area.minZ * scale;

  const pt = (x: number, z: number) => ({ x: ox + x * scale, y: oy + z * scale });
  const box = (b: AABB2D) => ({
    x: ox + b.minX * scale,
    y: oy + b.minZ * scale,
    w: (b.maxX - b.minX) * scale,
    h: (b.maxZ - b.minZ) * scale,
  });

  // 1. Playable ground mask
  const traceGround = () => {
    ctx.beginPath();
    if (cartridge.playableMaskBoxes.length > 0) {
      for (const b of cartridge.playableMaskBoxes) {
        const r = box(b);
        roundRectPath(ctx, r.x, r.y, r.w, r.h, 3);
      }
    } else {
      const r = box(area);
      roundRectPath(ctx, r.x, r.y, r.w, r.h, 4);
    }
  };

  traceGround();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.fill();

  // 2. Districts clipped to ground: dim to mint as they clean, fluorapatite gold once sealed
  ctx.save();
  traceGround();
  ctx.clip();
  for (let i = 0; i < cartridge.districts.length; i++) {
    const d = cartridge.districts[i];
    const clean = Math.min(1, Math.max(0, session.grid.getDistrictCleanRatio(i)));
    const sealed = Boolean(session.sealedDistricts[i]);
    const r = box(d.bounds);
    ctx.fillStyle = sealed
      ? 'rgba(251, 191, 36, 0.42)'
      : `rgba(45, 212, 191, ${(0.08 + 0.42 * clean).toFixed(3)})`;
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
  ctx.restore();

  // District borders & gold seal checkmarks
  for (let i = 0; i < cartridge.districts.length; i++) {
    const r = box(cartridge.districts[i].bounds);
    ctx.beginPath();
    roundRectPath(ctx, r.x + 1, r.y + 1, Math.max(0, r.w - 2), Math.max(0, r.h - 2), 4);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (session.sealedDistricts[i]) {
      const s = Math.max(10, Math.min(r.w, r.h) * 0.28);
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.5, cy);
      ctx.lineTo(cx - s * 0.12, cy + s * 0.38);
      ctx.lineTo(cx + s * 0.55, cy - s * 0.4);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = Math.max(2.5, s * 0.16);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
  }

  // 3. Walls (dividers, sideways walls, core walls)
  ctx.save();
  traceGround();
  ctx.clip();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.50)';
  const walls = [...cartridge.wallBoxes, ...buildAlleyWalls(cartridge)];
  for (const wBox of walls) {
    const r = box(wBox);
    ctx.beginPath();
    roundRectPath(ctx, r.x, r.y, r.w, r.h, 2);
    ctx.fill();
  }
  ctx.restore();

  // 4. Interdental floss alleys
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
  ctx.lineCap = 'round';
  for (const alley of cartridge.interdentalAlleys) {
    const a = pt(alley.endpointA.x, alley.endpointA.z);
    const b = pt(alley.endpointB.x, alley.endpointB.z);
    ctx.lineWidth = Math.max(1.5, alley.width * scale * 0.5);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();

  // 5. Disclose Scan expanding magenta wave ring
  if (session.discloseActiveRemaining > 0) {
    const progress = Math.max(0, 1 - session.discloseActiveRemaining / DISCLOSE_DURATION_SEC);
    const rad = progress * DISCLOSE_WAVE_RADIUS * scale;
    const o = pt(session.discloseOrigin.x, session.discloseOrigin.z);
    const alpha = Math.max(0.05, 0.85 * (1 - progress * 0.6));
    ctx.beginPath();
    ctx.arc(o.x, o.y, rad, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(232, 121, 249, ${alpha.toFixed(3)})`;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // 6. HYDRA-1 scrubber + heading wedge
  const p = pt(session.probePos.x, session.probePos.z);
  const hx = Math.cos(session.probeFacingRad);
  const hy = Math.sin(session.probeFacingRad);
  const r = Math.max(6, scale * 1.1);

  ctx.beginPath();
  ctx.moveTo(p.x + hx * r * 2.1, p.y + hy * r * 2.1);
  ctx.lineTo(p.x - hy * r * 0.9, p.y + hx * r * 0.9);
  ctx.lineTo(p.x + hy * r * 0.9, p.y - hx * r * 0.9);
  ctx.closePath();
  ctx.fillStyle = 'rgba(56, 189, 248, 0.78)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#38bdf8';
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/**
 * Companion stage page on the Duo's non-steering half:
 * - Top-down 2D `StageMap` canvas
 * - Overall Clean %, Timer, Synergy multiplier, and per-district seal cards
 * - In Book (`sideBySide`) mode, hosts Floss, Surge, and Scan at the companion thumb's outer edge.
 */
export class DuoStagePanel {
  readonly root: HTMLElement;
  private readonly cleanEl: HTMLElement;
  private readonly timerEl: HTMLElement;
  private readonly multEl: HTMLElement;
  private readonly mapCanvas: HTMLCanvasElement;
  private readonly districtsEl: HTMLElement;
  private readonly controlsRow: HTMLElement;
  private readonly scanBtn: HTMLButtonElement;
  private readonly surgeBtn: HTMLButtonElement;
  private readonly surgeTextEl: HTMLElement;
  private readonly flossRing: HTMLButtonElement;
  private readonly releaseFloss: () => void;
  private renderedCartridgeId = '';
  private renderedLanguage = '';
  private districtCardEls: Array<{ card: HTMLElement; pctEl: HTMLElement }> = [];

  constructor(private readonly input: InputManager) {
    this.root = document.createElement('div');
    this.root.className = 'duo-stage-panel';

    // Top summary row
    const stats = document.createElement('div');
    stats.className = 'duo-stage-stats glass-card';
    this.cleanEl = document.createElement('span');
    this.cleanEl.className = 'pill-badge';
    this.timerEl = document.createElement('span');
    this.timerEl.className = 'pill-badge';
    this.multEl = document.createElement('span');
    this.multEl.className = 'pill-badge';
    stats.append(this.cleanEl, this.timerEl, this.multEl);

    // 2D city map card (read-only)
    const mapCard = document.createElement('div');
    mapCard.className = 'duo-stage-map-card glass-card';
    mapCard.setAttribute('aria-hidden', 'true');
    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.className = 'duo-stage-map-canvas';
    mapCard.appendChild(this.mapCanvas);

    // Per-district status cards
    this.districtsEl = document.createElement('div');
    this.districtsEl.className = 'duo-district-grid';

    // Book-only companion thumb actuators (Floss at outer edge, Surge, Scan)
    this.controlsRow = document.createElement('div');
    this.controlsRow.className = 'duo-stage-actuators ui-interactive';

    this.flossRing = document.createElement('button');
    this.flossRing.type = 'button';
    this.flossRing.className = 'floss-ring duo-floss-ring';
    this.flossRing.innerHTML = `<span class="act-icon">${FLOSS_ICON_SVG}</span><span>FLOSS</span>`;
    this.flossRing.setAttribute('aria-label', 'Floss');
    this.releaseFloss = bindFlossRing(this.flossRing, (aim) => this.input.triggerVirtualFloss(aim));
    this.flossRing.addEventListener('click', (ev) => {
      // Keyboard / Switch Access activation triggers smart floss (pointerdown already handled touch/mouse).
      if (ev.detail === 0) this.input.triggerVirtualFloss(null);
    });

    this.surgeBtn = document.createElement('button');
    this.surgeBtn.type = 'button';
    this.surgeBtn.className = 'btn btn-sm duo-surge-btn';
    this.surgeTextEl = document.createElement('span');
    this.surgeBtn.innerHTML = SURGE_ICON_SVG;
    this.surgeBtn.appendChild(this.surgeTextEl);
    this.surgeBtn.addEventListener('click', () => this.input.triggerVirtualRinse());

    this.scanBtn = document.createElement('button');
    this.scanBtn.type = 'button';
    this.scanBtn.className = 'btn btn-sm duo-scan-btn';
    this.scanBtn.innerHTML = `${SCAN_ICON_SVG}<span>${uiTranslator.t('SCAN')}</span>`;
    this.scanBtn.addEventListener('click', () => this.input.triggerVirtualDisclose());

    this.controlsRow.append(this.flossRing, this.surgeBtn, this.scanBtn);
    this.root.append(stats, mapCard, this.districtsEl, this.controlsRow);
  }

  update(
    session: WorldSession,
    mode: 'ARCADE' | 'PULP_RESCUE',
    axis: DuoAxis,
    leftHanded: boolean
  ): void {
    const cartridge = session.cartridge;
    const currentLang = uiTranslator.getLanguage();
    if (this.renderedCartridgeId !== cartridge.id || this.renderedLanguage !== currentLang) {
      this.renderedCartridgeId = cartridge.id;
      this.renderedLanguage = currentLang;
      this.rebuildDistrictCards(session);
    }

    const cleanPct = Math.round(Math.min(1, Math.max(0, session.grid.getWorldCleanRatio())) * 100);
    this.cleanEl.textContent = uiTranslator.t(`${cleanPct}% Clean`);
    const timer = buildTimerPill(
      mode,
      session.getElapsedSec(),
      cartridge.parTimeSec,
      session.getRemainingRescueSec()
    );
    this.timerEl.textContent = timer.text;
    this.multEl.textContent = `${session.scoring.getSynergyMultiplier().toFixed(2)}×`;

    for (let i = 0; i < this.districtCardEls.length; i++) {
      const entry = this.districtCardEls[i];
      const sealed = Boolean(session.sealedDistricts[i]);
      const dPct = Math.round(Math.min(1, Math.max(0, session.grid.getDistrictCleanRatio(i))) * 100);
      entry.card.classList.toggle('is-sealed', sealed);
      entry.pctEl.textContent = sealed ? '✓ 100%' : `${dPct}%`;
    }

    // Book mode: show companion thumb buttons (Floss at outer edge); Tabletop keeps buttons on flat 3D page
    const showActuators = axis === 'sideBySide';
    this.controlsRow.hidden = !showActuators;
    this.controlsRow.classList.toggle('is-left-handed', leftHanded);
    if (showActuators) {
      const surgeReady = session.surgeMeter >= SURGE_MAX;
      const surgePct = surgeReady ? 100 : Math.min(99, Math.round((session.surgeMeter / SURGE_MAX) * 100));
      this.surgeBtn.setAttribute('aria-disabled', surgeReady ? 'false' : 'true');
      this.surgeBtn.classList.toggle('btn-primary', surgeReady);
      this.surgeTextEl.textContent = surgeReady
        ? uiTranslator.t('SURGE!')
        : uiTranslator.t(`Surge ${surgePct}%`);
    }

    const mapRect = this.mapCanvas.parentElement?.getBoundingClientRect();
    const cssW = Math.max(180, Math.round(mapRect?.width || 300));
    const cssH = Math.max(110, Math.round(mapRect?.height || 170));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pxW = Math.round(cssW * dpr);
    const pxH = Math.round(cssH * dpr);
    if (this.mapCanvas.width !== pxW || this.mapCanvas.height !== pxH) {
      this.mapCanvas.width = pxW;
      this.mapCanvas.height = pxH;
    }
    const ctx = this.mapCanvas.getContext('2d');
    if (!ctx) return;
    ctx.save();
    ctx.scale(dpr, dpr);
    drawStageMap(ctx, cssW, cssH, session);
    ctx.restore();
  }

  releaseHeldControls(): void {
    this.releaseFloss();
  }

  dispose(): void {
    this.releaseFloss();
  }

  private rebuildDistrictCards(session: WorldSession): void {
    this.districtsEl.innerHTML = '';
    this.districtCardEls = [];
    for (const d of session.cartridge.districts) {
      const card = document.createElement('div');
      card.className = 'duo-district-card glass-card';
      const nameEl = document.createElement('span');
      nameEl.className = 'duo-district-name';
      nameEl.textContent = uiTranslator.t(d.name);
      const pctEl = document.createElement('strong');
      pctEl.className = 'duo-district-pct';
      card.append(nameEl, pctEl);
      this.districtsEl.appendChild(card);
      this.districtCardEls.push({ card, pctEl });
    }
  }
}
