// The cab's dash (docs/quest-cockpit.md §1): the world panel's zone bar and goal line on a panel 0.75 m
// from the eye, 20° below the horizon, and beside it the text-free gauges (Surge, floss ready, and the
// city's own meter where it has one). Both are canvas textures with mipmaps and full anisotropy, sized
// so the goal line's Latin cap height is at least 14 mm and CJK glyphs at least 18 mm (fitDashText's
// smallest size), wrapping long lines. They hang from the cab (CabShell), in metres, facing the eye.
// The table keeps its own yawing WorldPanel.

import * as THREE from 'three';
import { fitDashText, type DashTextFit, type GaugeModel, type PanelModel } from './panelModel';
import { barBoxes, drawCard, drawGoalLines, drawZoneBar, PANEL_FONT, panelText, rectBox, roundRect, type PanelBox } from './WorldPanel';

/** The dash panel's size (metres) and canvas (pixels): 2048 pixels a metre. */
export const DASH = { width: 0.5, height: 0.172, px: 1024, py: 352, distance: 0.75, belowDeg: 20 } as const;
/** The gauges' panel, to the right of the dash panel. */
export const GAUGES = { width: 0.21, height: 0.0788, px: 512, py: 192, azimuthDeg: 27, belowDeg: 22 } as const;
/** The goal line's sizes on the dash, pixels (46 px keeps caps at 15 mm and CJK at 19 mm at 2048 px a metre). */
export const DASH_TEXT_PX = { startPx: 60, minPx: 46, maxLines: 3 } as const;

const BAR = { x: 22, y: 22, w: 980, h: 52, gap: 8 };
const TEXT = { x: 22, y: 92, w: 980, h: 248 };
/** The gauges' three dials (canvas pixels): Surge, floss, the city's meter. */
const DIALS = [
  { cx: 96, cy: 96, r: 64 },
  { cx: 256, cy: 96, r: 64 },
  { cx: 416, cy: 96, r: 64 },
] as const;

/** A dial's square box as fractions of the gauges' canvas. */
function dialBox(i: number): PanelBox {
  const d = DIALS[i];
  return { u0: (d.cx - d.r) / GAUGES.px, v0: (d.cy - d.r) / GAUGES.py, u1: (d.cx + d.r) / GAUGES.px, v1: (d.cy + d.r) / GAUGES.py };
}

/** Where a panel sits on a sphere round the eye (cab frame: eye at the origin, forward −z), facing it. */
function placeFacingEye(mesh: THREE.Object3D, distance: number, azimuthDeg: number, belowDeg: number): void {
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const el = THREE.MathUtils.degToRad(-belowDeg);
  mesh.position.set(Math.sin(az) * Math.cos(el) * distance, Math.sin(el) * distance, -Math.cos(az) * Math.cos(el) * distance);
  // Yaw toward the eye, then pitch up to face it: the plane's normal points back along the sight line.
  mesh.rotation.set(-el, -az, 0, 'YXZ');
}

function canvasTexture(px: number, py: number, anisotropy: number): { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; texture: THREE.CanvasTexture } {
  const canvas = document.createElement('canvas');
  canvas.width = px;
  canvas.height = py;
  const g = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  // Mipmaps (three's default for a canvas texture) and the GPU's full anisotropy: text read at a slant.
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = anisotropy;
  return { canvas, g, texture };
}

function panelMesh(width: number, height: number, texture: THREE.Texture, name: string): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  // Drawn over the cab and the world (no depth test): the dash is the nearest thing, also outside the
  // Porthole's glass, and only the comfort fade covers it.
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false, fog: false, depthTest: false, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.name = name;
  mesh.renderOrder = 900;
  mesh.frustumCulled = false;
  return mesh;
}

export interface GlyphMetrics {
  /** The goal line's size, pixels, and the canvas's pixels per metre. */
  fontPx: number;
  pxPerMetre: number;
  /** The Latin cap height ("H") and a CJK glyph's height ("漢") at that size, millimetres. */
  capMm: number;
  cjkMm: number;
  /** Each drawn line's inked rows on the canvas (top and bottom pixel, inclusive), as drawn. */
  inkRows: { top: number; bottom: number }[];
}

export class DashPanel {
  readonly group = new THREE.Group();
  readonly panel: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  readonly gauges: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly text: ReturnType<typeof canvasTexture>;
  private readonly dial: ReturnType<typeof canvasTexture>;
  private drawnKey = '';
  private dialKey = '';
  fit: DashTextFit = { fontPx: 0, lines: [], overflow: false };
  model: PanelModel | null = null;
  gaugeState: GaugeModel | null = null;

  constructor(anisotropy = 8) {
    this.group.name = 'quest-dash';
    this.text = canvasTexture(DASH.px, DASH.py, anisotropy);
    this.dial = canvasTexture(GAUGES.px, GAUGES.py, anisotropy);
    this.panel = panelMesh(DASH.width, DASH.height, this.text.texture, 'quest-dash-panel');
    this.gauges = panelMesh(GAUGES.width, GAUGES.height, this.dial.texture, 'quest-dash-gauges');
    placeFacingEye(this.panel, DASH.distance, 0, DASH.belowDeg);
    placeFacingEye(this.gauges, DASH.distance, GAUGES.azimuthDeg, GAUGES.belowDeg);
    this.group.add(this.panel, this.gauges);
    this.group.visible = false;
  }

  /** Shows a model and gauges; each canvas is redrawn only when what it shows has changed. */
  show(model: PanelModel | null, gauges: GaugeModel | null): void {
    this.model = model;
    this.gaugeState = gauges;
    this.group.visible = model !== null;
    if (!model || !gauges) return;
    const key = JSON.stringify([model.goal, model.segments.map((s) => [Math.round(s.fill * 100), s.sealed, s.here, s.width.toFixed(3)])]);
    if (key !== this.drawnKey) {
      this.drawnKey = key;
      this.drawText(model);
      this.text.texture.needsUpdate = true;
    }
    const dialKey = JSON.stringify([Math.round(gauges.surge * 50), gauges.flossReady, Math.round(gauges.flossCharge * 20), gauges.city?.kind, Math.round((gauges.city?.left ?? 0) * 50)]);
    if (dialKey !== this.dialKey) {
      this.dialKey = dialKey;
      this.drawDials(gauges);
      this.dial.texture.needsUpdate = true;
    }
  }

  /** Forces both canvases to be drawn again on the next show() (a language change). */
  invalidate(): void {
    this.drawnKey = this.dialKey = '';
  }

  private drawText(model: PanelModel): void {
    const g = this.text.g;
    g.clearRect(0, 0, DASH.px, DASH.py);
    drawCard(g, DASH.px, DASH.py);
    drawZoneBar(g, model.segments, BAR);
    this.fit = fitDashText(panelText(model.goal), TEXT.w, (text, px) => {
      g.font = `600 ${px}px ${PANEL_FONT}`;
      return g.measureText(text).width;
    }, DASH_TEXT_PX);
    drawGoalLines(g, this.fit, TEXT);
  }

  private drawDials(m: GaugeModel): void {
    const g = this.dial.g;
    g.clearRect(0, 0, GAUGES.px, GAUGES.py);
    drawCard(g, GAUGES.px, GAUGES.py);
    const arc = (i: number, frac: number, colour: string) => {
      const d = DIALS[i];
      g.lineCap = 'round';
      g.lineWidth = 16;
      g.strokeStyle = 'rgba(30, 58, 92, 0.95)';
      g.beginPath();
      g.arc(d.cx, d.cy, d.r - 10, 0, Math.PI * 2);
      g.stroke();
      if (frac > 0.001) {
        g.strokeStyle = colour;
        g.beginPath();
        g.arc(d.cx, d.cy, d.r - 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, frac));
        g.stroke();
      }
    };
    // Surge: teal filling, gold and a bright core when full.
    const full = m.surge >= 1;
    arc(0, m.surge, full ? '#facc15' : '#2dd4bf');
    g.fillStyle = full ? '#fde047' : 'rgba(103, 232, 249, 0.55)';
    g.beginPath();
    g.arc(DIALS[0].cx, DIALS[0].cy, full ? 26 : 16, 0, Math.PI * 2);
    g.fill();
    // Floss: the spool's ring comes back after a cast; a lit spool when ready.
    arc(1, m.flossCharge, '#5eead4');
    g.fillStyle = m.flossReady ? '#fbbf24' : 'rgba(251, 191, 36, 0.3)';
    g.beginPath();
    g.arc(DIALS[1].cx, DIALS[1].cy, 22, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = m.flossReady ? '#5eead4' : 'rgba(94, 234, 212, 0.3)';
    g.lineWidth = 6;
    g.beginPath();
    g.arc(DIALS[1].cx, DIALS[1].cy, 30, 0, Math.PI * 2);
    g.stroke();
    // The city's meter (amber for the acid clock, coral for the rescue countdown); an empty socket without one.
    if (m.city) {
      arc(2, m.city.left, m.city.kind === 'acid' ? '#f59e0b' : '#fb7185');
    } else {
      roundRect(g, DIALS[2].cx - 20, DIALS[2].cy - 4, 40, 8, 4);
      g.fillStyle = 'rgba(30, 58, 92, 0.95)';
      g.fill();
    }
  }

  /** Where the zone bar's segments, the goal line and the dials sit, as fractions of their panels (for the test hook). */
  boxes(): { segments: PanelBox[]; goal: PanelBox; dials: PanelBox[] } {
    return { segments: barBoxes(this.model?.segments ?? [], BAR, DASH.px, DASH.py), goal: rectBox(TEXT, DASH.px, DASH.py), dials: DIALS.map((_d, i) => dialBox(i)) };
  }

  /** The goal line's drawn width at its fitted size (widest line), pixels, and the line's room. */
  widestLinePx(): { widest: number; max: number } {
    const g = this.text.g;
    g.font = `600 ${this.fit.fontPx}px ${PANEL_FONT}`;
    return { widest: Math.max(0, ...this.fit.lines.map((l) => g.measureText(l).width)), max: TEXT.w };
  }

  /** The goal line's glyph sizes as drawn (test hook: the 14 mm / 18 mm rule). */
  glyphMetrics(): GlyphMetrics {
    const g = this.text.g;
    g.save();
    g.font = `600 ${this.fit.fontPx}px ${PANEL_FONT}`;
    // Measured from the alphabetic baseline: the cap height is the ascent of "H" above it.
    g.textBaseline = 'alphabetic';
    const pxPerMetre = DASH.px / DASH.width;
    const h = g.measureText('H');
    const k = g.measureText('漢');
    g.restore();
    // Inked rows of the drawn goal lines: rows inside the text box with a near-white text pixel.
    const data = g.getImageData(TEXT.x, TEXT.y, TEXT.w, TEXT.h).data;
    const lineH = this.fit.fontPx * 1.2;
    const top0 = TEXT.h / 2 - (lineH * (this.fit.lines.length - 1)) / 2;
    const inkRows = this.fit.lines.map((_l, i) => {
      const lo = Math.max(0, Math.floor(top0 + i * lineH - lineH / 2));
      const hi = Math.min(TEXT.h - 1, Math.ceil(top0 + i * lineH + lineH / 2));
      let top = -1;
      let bottom = -1;
      for (let y = lo; y <= hi; y++) {
        for (let x = 0; x < TEXT.w; x++) {
          const j = (y * TEXT.w + x) * 4;
          if (data[j] > 200 && data[j + 1] > 200 && data[j + 2] > 200) {
            if (top < 0) top = y;
            bottom = y;
            break;
          }
        }
      }
      return { top: top + TEXT.y, bottom: bottom + TEXT.y };
    });
    return {
      fontPx: this.fit.fontPx,
      pxPerMetre,
      capMm: (h.actualBoundingBoxAscent / pxPerMetre) * 1000,
      cjkMm: ((k.actualBoundingBoxAscent + k.actualBoundingBoxDescent) / pxPerMetre) * 1000,
      inkRows,
    };
  }

  dispose(): void {
    for (const m of [this.panel, this.gauges]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.text.texture.dispose();
    this.dial.texture.dispose();
  }
}
