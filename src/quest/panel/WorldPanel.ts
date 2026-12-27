// The world panel: the zone bar and the goal line on a canvas texture, standing just beyond the far
// edge of the table, above the skyline, turned about y to face the player wherever they stand. It lives in the room frame (metres, a child
// of the rig), so it keeps its size however the rig is scaled. Redrawn only when what it shows changes.

import * as THREE from 'three';
import { vrT, vrTextKey } from '../i18n/vrText';
import { fitGoalText, type PanelModel, type TextFit } from './panelModel';

/** The panel's size in the room, metres, and its canvas in pixels (the same 4:1 shape). */
export const PANEL = { width: 0.8, height: 0.2, px: 1024, py: 256 } as const;

/** A box on the panel as fractions of its size: u from the left, v from the top. */
export interface PanelBox {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

/** The panels' typeface (the dash's too): the system UI face, with CJK faces named for Japanese and Chinese. */
export const PANEL_FONT = 'system-ui, -apple-system, "Segoe UI", "Noto Sans", "Noto Sans CJK JP", "Hiragino Sans", sans-serif';
const BAR = { x: 32, y: 26, w: 960, h: 64, gap: 10 };
const TEXT = { x: 32, y: 112, w: 960, h: 128 };

/** The zone bar's place on a canvas (pixels) and the gap between its segments. */
export interface BarRect {
  x: number;
  y: number;
  w: number;
  h: number;
  gap: number;
}

/** A text box on a canvas, pixels. */
export interface TextRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PanelPlacement {
  x: number;
  y: number;
  z: number;
}

/**
 * Where the panel's centre stands in the room (metres): over the table's far edge, its foot a little
 * above the skyline's top (or the table top, for a city with no skyline), so the city never hides it.
 */
export function panelPlacement(table: { depth: number; height: number }, skylineTopY: number | null): PanelPlacement {
  const foot = Math.max(table.height + 0.12, (skylineTopY ?? table.height) + 0.04);
  return { x: 0, y: foot + PANEL.height / 2, z: -table.depth / 2 - 0.02 };
}

/** The panel's yaw (about y, room frame) that faces a head at (hx, hz) from a panel at (px, pz). Yaw 0 faces +z. */
export function panelYawToward(px: number, pz: number, hx: number, hz: number): number {
  return Math.atan2(hx - px, hz - pz);
}

/** How the panel turns to follow the head: it starts once the head is this far round, stops this close. */
export const PANEL_TURN = { startRad: (4 * Math.PI) / 180, stopRad: (0.5 * Math.PI) / 180, timeConstantSec: 0.25 } as const;

/**
 * One frame of the panel turning toward `target` (radians): it holds still while the head moves a
 * little (no jitter from the head's sway), and once the head has gone round past PANEL_TURN.startRad it
 * eases round, by the shortest way, until within PANEL_TURN.stopRad.
 */
export function turnPanel(current: number, target: number, turning: boolean, dt: number): { yaw: number; turning: boolean } {
  let d = target - current;
  d = Math.atan2(Math.sin(d), Math.cos(d)); // shortest way round, in (-π, π]
  const go = turning ? Math.abs(d) > PANEL_TURN.stopRad : Math.abs(d) > PANEL_TURN.startRad;
  if (!go) return { yaw: current, turning: false };
  const k = 1 - Math.exp(-Math.max(0, dt) / PANEL_TURN.timeConstantSec);
  return { yaw: current + d * k, turning: true };
}

export class WorldPanel {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly canvas: HTMLCanvasElement;
  private readonly g: CanvasRenderingContext2D;
  private readonly texture: THREE.CanvasTexture;
  private drawnKey = '';
  /** How the goal line was fitted the last time it was drawn. */
  fit: TextFit = { fontPx: 0, lines: [] };
  model: PanelModel | null = null;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = PANEL.px;
    this.canvas.height = PANEL.py;
    this.g = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    const material = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, toneMapped: false, fog: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.width, PANEL.height), material);
    this.mesh.name = 'quest-world-panel';
    // Never culled: three.js's XR culling frustum is wrong under a scaled rig (see QuestStage).
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  private turning = false;
  private snap = true;

  /** The panel is still easing round toward the head. */
  get isTurning(): boolean {
    return this.turning;
  }

  place(p: PanelPlacement): void {
    this.mesh.position.set(p.x, p.y, p.z);
    this.snap = true;
  }

  /**
   * Turns the panel about y (room frame) toward the head (room metres), so it reads from any side of
   * the table. Straight after place() it faces the head at once; after that it eases round (turnPanel).
   */
  faceToward(head: { x: number; z: number }, dt: number): void {
    const target = panelYawToward(this.mesh.position.x, this.mesh.position.z, head.x, head.z);
    if (this.snap) {
      this.snap = false;
      this.turning = false;
      this.mesh.rotation.set(0, target, 0);
      return;
    }
    const next = turnPanel(this.mesh.rotation.y, target, this.turning, dt);
    this.turning = next.turning;
    this.mesh.rotation.set(0, next.yaw, 0);
  }

  /** Shows a model; redraws only when it differs from what is on the texture. */
  show(model: PanelModel | null): void {
    this.model = model;
    this.mesh.visible = model !== null;
    if (model) this.paint(model);
  }

  /** The panel's canvas texture (for the prewarm, after its first paint). */
  get canvasTexture(): THREE.CanvasTexture {
    return this.texture;
  }

  /** Paints a model onto the texture if it differs from what is there, shown or not (the prewarm paints before the first show). */
  paint(model: PanelModel): void {
    const accent = model.accent ?? 'default';
    const key = JSON.stringify([vrTextKey(), model.goal, model.goalEnglish, accent, model.segments.map((s) => [Math.round(s.fill * 100), s.sealed, s.here, s.width.toFixed(3)])]);
    if (key === this.drawnKey) return;
    this.drawnKey = key;
    this.draw(model);
    this.texture.needsUpdate = true;
  }

  private draw(model: PanelModel): void {
    const g = this.g;
    g.clearRect(0, 0, PANEL.px, PANEL.py);
    drawCard(g, PANEL.px, PANEL.py, model.accent);
    drawZoneBar(g, model.segments, BAR);
    const goalText = model.goal === model.goalEnglish ? vrT(model.goalEnglish) : model.goal;
    // The goal line, fitted to the card after translation (shrunk, then on two lines; never cut).
    this.fit = fitGoalText(panelText(goalText), TEXT.w, (text, px) => {
      g.font = `600 ${px}px ${PANEL_FONT}`;
      return g.measureText(text).width;
    });
    drawGoalLines(g, this.fit, TEXT);
  }

  /** Where the zone bar's segments and the goal line sit, as fractions of the panel (for the test hook). */
  boxes(): { segments: PanelBox[]; goal: PanelBox } {
    return { segments: barBoxes(this.model?.segments ?? [], BAR, PANEL.px, PANEL.py), goal: rectBox(TEXT, PANEL.px, PANEL.py) };
  }

  /** The goal line's drawn width at its fitted size (widest line), pixels. */
  widestLinePx(): number {
    this.g.font = `600 ${this.fit.fontPx}px ${PANEL_FONT}`;
    return Math.max(0, ...this.fit.lines.map((l) => this.g.measureText(l).width));
  }

  dispose(): void {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}


/** The card behind a panel: deep night blue, a soft rim (or bright gold/zip accent when celebrating or prompting). */
export function drawCard(g: CanvasRenderingContext2D, w: number, h: number, accent: 'default' | 'gold' | 'zip' = 'default'): void {
  roundRect(g, 4, 4, w - 8, h - 8, 28);
  g.fillStyle = accent === 'gold' ? 'rgba(28, 24, 10, 0.94)' : 'rgba(8, 20, 38, 0.92)';
  g.fill();
  g.lineWidth = accent === 'default' ? 4 : 8;
  g.strokeStyle =
    accent === 'gold'
      ? 'rgba(250, 204, 21, 0.95)'
      : accent === 'zip'
        ? 'rgba(94, 234, 212, 0.92)'
        : 'rgba(125, 211, 252, 0.55)';
  g.stroke();
}

/** The zone bar: one segment per zone, as wide as its zone (filled teal, gold with a check once sealed, ringed where HYDRA-1 is). */
export function drawZoneBar(g: CanvasRenderingContext2D, segments: PanelModel['segments'], bar: BarRect): void {
  const n = segments.length;
  const usable = bar.w - bar.gap * Math.max(0, n - 1);
  const k = bar.h / 64; // the check mark and rims are drawn for a 64-pixel bar
  let x = bar.x;
  for (const seg of segments) {
    const w = usable * seg.width;
    roundRect(g, x, bar.y, w, bar.h, 14 * k);
    g.fillStyle = 'rgba(30, 58, 92, 0.95)';
    g.fill();
    if (seg.fill > 0) {
      g.save();
      roundRect(g, x, bar.y, w, bar.h, 14 * k);
      g.clip();
      g.fillStyle = seg.sealed ? '#facc15' : '#2dd4bf';
      g.fillRect(x, bar.y, w * seg.fill, bar.h);
      g.restore();
    }
    if (seg.sealed) {
      // A drawn check mark (no font needed).
      g.strokeStyle = '#3b2a05';
      g.lineWidth = 9 * k;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      const cx = x + w / 2;
      const cy = bar.y + bar.h / 2;
      g.beginPath();
      g.moveTo(cx - 20 * k, cy + 1 * k);
      g.lineTo(cx - 6 * k, cy + 15 * k);
      g.lineTo(cx + 22 * k, cy - 15 * k);
      g.stroke();
    }
    if (seg.here) {
      // An ink keyline behind the white rim stays legible against full gold and bright teal.
      roundRect(g, x - 5 * k, bar.y - 5 * k, w + 10 * k, bar.h + 10 * k, 18 * k);
      g.lineWidth = 10 * k;
      g.strokeStyle = '#041425';
      g.stroke();
      roundRect(g, x - 5 * k, bar.y - 5 * k, w + 10 * k, bar.h + 10 * k, 18 * k);
      g.lineWidth = 5 * k;
      g.strokeStyle = '#f8fafc';
      g.stroke();
    }
    x += w + bar.gap;
  }
}

/** Draws fitted goal lines centred in a text box. */
export function drawGoalLines(g: CanvasRenderingContext2D, fit: TextFit, rect: TextRect): void {
  g.font = `600 ${fit.fontPx}px ${PANEL_FONT}`;
  g.fillStyle = '#f1f5f9';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const lineH = fit.fontPx * 1.2;
  const top = rect.y + rect.h / 2 - (lineH * (fit.lines.length - 1)) / 2;
  fit.lines.forEach((line, i) => g.fillText(line, rect.x + rect.w / 2, top + i * lineH));
}

/** The zone bar's segments as fractions of a canvas (u from the left, v from the top). */
export function barBoxes(segments: PanelModel['segments'], bar: BarRect, px: number, py: number): PanelBox[] {
  const usable = bar.w - bar.gap * Math.max(0, segments.length - 1);
  let x = bar.x;
  return segments.map((seg) => {
    const w = usable * seg.width;
    const b = { u0: x / px, v0: bar.y / py, u1: (x + w) / px, v1: (bar.y + bar.h) / py };
    x += w + bar.gap;
    return b;
  });
}

/** A text box as fractions of a canvas. */
export function rectBox(r: TextRect, px: number, py: number): PanelBox {
  return { u0: r.x / px, v0: r.y / py, u1: (r.x + r.w) / px, v1: (r.y + r.h) / py };
}

export function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

/**
 * The goal line as the panel draws it: the shared lines' ✨ (a four-point sparkle in most emoji fonts)
 * becomes a five-point ★, as MouthLife's art asks.
 */
export function panelText(goal: string): string {
  return goal.replace(/\u2728\uFE0F?/g, '\u2605');
}
