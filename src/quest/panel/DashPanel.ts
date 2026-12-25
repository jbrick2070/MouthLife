// The cab's dash (docs/quest-cockpit.md §1): the world panel's zone bar and goal line on a panel 0.83 m
// from the eye, about 20° below the horizon, and beside it the text-free gauges (Surge, floss ready, and
// the city's own meter where it has one). Both are canvas textures with mipmaps and full anisotropy, sized
// so the eye sees the goal line's Latin caps at least as tall as 14 mm at 0.75 m and CJK glyphs as 18 mm
// (fitDashText's smallest size), wrapping long lines. They hang from the cab (CabShell), in metres, facing
// the eye.
// The table keeps its own yawing WorldPanel.

import * as THREE from 'three';
import { vrT, vrTextKey } from '../i18n/vrText';
import { fitDashText, type DashTextFit, type GaugeModel, type PanelModel } from './panelModel';
import { barBoxes, drawCard, drawGoalLines, drawZoneBar, PANEL_FONT, panelText, rectBox, roundRect, type PanelBox } from './WorldPanel';

/**
 * The dash panel's size (metres) and canvas (pixels): 1850 pixels a metre. It is as wide to the eye as the
 * 0.5 m panel at 0.75 m was, and stands a little further out, because a panel that faces the eye brings its
 * lower edge toward the hands. Its height is the bar and three lines of text and no more: a panel that
 * faces the eye shows all of its height, and what it covers is the street in front of the brush.
 */
export const DASH = { width: 0.5535, height: 0.1427, px: 1024, py: 264, distance: 0.83, belowDeg: 19.7 } as const;
/** The gauges' panel, to the right of the dash panel and clear of its frame. */
export const GAUGES = { width: 0.2324, height: 0.0872, px: 512, py: 192, azimuthDeg: 31.5, belowDeg: 21 } as const;
/** The goal line's sizes on the dash, pixels (46 px shows caps as 15 mm and CJK as 19 mm at 0.75 m; G4 starts at 68 px trying 2 balanced lines at each size). */
export const DASH_TEXT_PX = { startPx: 68, minPx: 46, maxLines: 3 } as const;

const BAR = { x: 22, y: 22, w: 980, h: 52, gap: 8 };
/** Bar layout when the zone clean percentage (`{0}% clean` at >= 46 px) sits to the right on the bar row. */
const BAR_WITH_PCT = { x: 22, y: 22, w: 636, h: 52, gap: 8 };
/** Minimum font size for the F5 zone clean percentage line (keeps >= 14 mm cap height on dash). */
export const DASH_ZONE_PCT_PX = 46;
const DASH_ZONE_PCT_RIGHT_X = 1000;
const DASH_ZONE_PCT_MID_Y = BAR.y + BAR.h / 2;
const DASH_ZONE_PCT_MAX_W = DASH_ZONE_PCT_RIGHT_X - (BAR_WITH_PCT.x + BAR_WITH_PCT.w + 16);
/** The goal line's box on the dash canvas, pixels: 44 px (24 mm) in from each side, so a full line never touches the frame. */
export const DASH_TEXT_BOX = { x: 44, y: 88, w: 936, h: 166 } as const;
const TEXT = DASH_TEXT_BOX;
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
export function placeFacingEye(mesh: THREE.Object3D, distance: number, azimuthDeg: number, belowDeg: number): void {
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const el = THREE.MathUtils.degToRad(-belowDeg);
  mesh.position.set(Math.sin(az) * Math.cos(el) * distance, Math.sin(el) * distance, -Math.cos(az) * Math.cos(el) * distance);
  // Yaw toward the eye, then pitch to face it: the plane's normal points back along the sight line. A turn
  // about x by a negative angle tips the normal up, so a panel below the eye (el < 0) turns by el itself.
  mesh.rotation.set(el, -az, 0, 'YXZ');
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
    if (model && gauges) this.paint(model, gauges);
  }

  /** Both canvas textures (for the prewarm, after their first paint). */
  get canvasTextures(): THREE.CanvasTexture[] {
    return [this.text.texture, this.dial.texture];
  }

  /** Paints a model and gauges onto the canvases where they changed, shown or not (the prewarm paints before the first show). */
  paint(model: PanelModel, gauges: GaugeModel): void {
    const accent = model.accent ?? 'default';
    const pct = model.zoneClean ? model.zoneClean.pct : -1;
    const key = JSON.stringify([vrTextKey(), model.goal, model.goalEnglish, accent, pct, model.segments.map((s) => [Math.round(s.fill * 100), s.sealed, s.here, s.width.toFixed(3)])]);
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
    drawCard(g, DASH.px, DASH.py, model.accent);
    const barRect = model.zoneClean ? BAR_WITH_PCT : BAR;
    drawZoneBar(g, model.segments, barRect);
    if (model.zoneClean) {
      const label = vrT('{0}% clean', model.zoneClean.pct);
      g.save();
      g.font = `700 ${DASH_ZONE_PCT_PX}px ${PANEL_FONT}`;
      g.fillStyle = '#99f6e4';
      g.textAlign = 'right';
      g.textBaseline = 'middle';
      g.fillText(label, DASH_ZONE_PCT_RIGHT_X, DASH_ZONE_PCT_MID_Y, DASH_ZONE_PCT_MAX_W);
      g.restore();
    }
    const goalText = model.goal === model.goalEnglish ? vrT(model.goalEnglish) : model.goal;
    this.fit = fitDashText(panelText(goalText), TEXT.w, (text, px) => {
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
    const barRect = this.model?.zoneClean ? BAR_WITH_PCT : BAR;
    return { segments: barBoxes(this.model?.segments ?? [], barRect, DASH.px, DASH.py), goal: rectBox(TEXT, DASH.px, DASH.py), dials: DIALS.map((_d, i) => dialBox(i)) };
  }

  /** The goal line's drawn width at its fitted size (widest line), pixels, and the line's room. */
  widestLinePx(): { widest: number; max: number } {
    const g = this.text.g;
    g.font = `600 ${this.fit.fontPx}px ${PANEL_FONT}`;
    return { widest: Math.max(0, ...this.fit.lines.map((l) => g.measureText(l).width)), max: TEXT.w };
  }

  /** The goal line's canvas, as drawn (the test hook measures its glyphs: dashGlyphs.ts). */
  get textContext(): CanvasRenderingContext2D {
    return this.text.g;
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
