import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CabControls, CONTROLS } from '../src/quest/cockpit/cabControls';
import { LAMPS, lampCentres } from '../src/quest/cockpit/cabLamps';
import { BINNACLE, binnacleStruts, buildBinnacle, cardMatrix, frameLinks, GAUGE_CARD, GOAL_CARD, HOOD, hoodFace, NEEDLE_DIAL, STRUT_RADIUS, type CardSpec } from '../src/quest/cockpit/cabParts';
import { DASH_SHELF } from '../src/quest/cockpit/CabShell';
import { FrameTimerStrip } from '../src/quest/frameTimer';
import { CAPTION_STRIP, CaptionStrip } from '../src/quest/panel/captions';

// What stands round the dash's cards now that they face the eye (tests/questDashFacing.test.ts): how much of
// the street the goal card and its frame cover, the gauges beside them, how near anything comes to the hands,
// and the lamps, the needle's dial, the links and the arm on their frames. The cab's own frame: metres, the
// eye at the origin.

const deg = THREE.MathUtils.radToDeg;
const across = (v: THREE.Vector3) => deg(Math.atan2(v.x, -v.z));
const down = (v: THREE.Vector3) => deg(Math.atan2(-v.y, Math.hypot(v.x, v.z)));

type Tri = [THREE.Vector3, THREE.Vector3, THREE.Vector3];
function triangles(g: THREE.BufferGeometry): Tri[] {
  const pos = g.getAttribute('position');
  const at = (k: number) => new THREE.Vector3().fromBufferAttribute(pos, g.index ? g.index.getX(k) : k);
  return Array.from({ length: (g.index ? g.index.count : pos.count) / 3 }, (_v, t): Tri => [at(t * 3), at(t * 3 + 1), at(t * 3 + 2)]);
}

const built = buildBinnacle(DASH_SHELF);
const parts = (['gloss', 'satin', 'rubber'] as const).flatMap((kind) => built[kind].map((p) => ({ name: p.name, tris: triangles(p.geometry) })));
/** The parts that stand on one card: frame, hood, rivets and, on the goal card, the needle's dial. */
function framing(card: CardSpec): Tri[] {
  const inverse = cardMatrix(card).invert();
  return parts
    .filter((p) => {
      const mid = p.tris.flat().reduce((sum, v) => sum.add(v), new THREE.Vector3()).divideScalar(p.tris.length * 3).applyMatrix4(inverse);
      return p.name !== 'cab-binnacle-strut' && Math.abs(mid.x) <= card.width / 2 + BINNACLE.margin + 0.0015 && Math.abs(mid.y) <= card.height / 2 + 0.05;
    })
    .flatMap((p) => p.tris);
}
const goal = framing(GOAL_CARD);
const gauges = framing(GAUGE_CARD);
const arm = parts.filter((p) => p.name === 'cab-binnacle-strut').flatMap((p) => p.tris);

/** Points all over a set of triangles. */
function surface(tris: Tri[], n = 24): THREE.Vector3[] {
  return tris.flatMap(([a, b, c]) => {
    const out: THREE.Vector3[] = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) out.push(new THREE.Vector3().addScaledVector(a, 1 - (i + j) / n).addScaledVector(b, i / n).addScaledVector(c, j / n));
    return out;
  });
}

type Flat = { x: number; y: number };
/** The outline of points as an eye at `eye` sees them, on a picture 1 m ahead. */
function outline(points: THREE.Vector3[], eye: THREE.Vector3): Flat[] {
  const p = points.map((v) => ({ x: (v.x - eye.x) / (eye.z - v.z), y: (v.y - eye.y) / (eye.z - v.z) })).sort((a, b) => a.x - b.x || a.y - b.y);
  const half = (list: Flat[]) => {
    const h: Flat[] = [];
    for (const q of list) {
      while (h.length > 1 && (h[h.length - 1].x - h[h.length - 2].x) * (q.y - h[h.length - 2].y) <= (h[h.length - 1].y - h[h.length - 2].y) * (q.x - h[h.length - 2].x)) h.pop();
      h.push(q);
    }
    return h.slice(0, -1);
  };
  return [...half(p), ...half([...p].reverse())];
}
/** The width of the straight gap between two outlines (negative: they overlap by that much). */
function gapBetween(A: Flat[], B: Flat[]): number {
  let best = -Infinity;
  for (const [P, Q] of [[A, B], [B, A]]) {
    P.forEach((a, i) => {
      const b = P[(i + 1) % P.length];
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      const out = { x: (b.y - a.y) / l, y: -(b.x - a.x) / l };
      best = Math.max(best, Math.min(...Q.map((q) => (q.x - a.x) * out.x + (q.y - a.y) * out.y)));
    });
  }
  return best;
}

/** Both eyes at the seat and leaning forward to either side, as the headset checks lean. */
const EYES = [[0, 0], [0.12, -0.3], [-0.12, -0.3]].flatMap(([x, z]) => [-0.0315, 0.0315].map((side) => new THREE.Vector3(x + side, 0, z)));

describe('the street in front of the brush', () => {
  /** For each degree across, within 16 either way: how high and how low the goal card's frame reaches (degrees below the eye). */
  const columns = new Map<number, [number, number]>();
  for (const v of surface(goal, 60)) {
    const c = Math.floor(across(v));
    if (c < -16 || c >= 16) continue;
    const had = columns.get(c);
    const d = down(v);
    columns.set(c, had ? [Math.min(had[0], d), Math.max(had[1], d)] : [d, d]);
  }

  it('is covered no more than by the card that leaned the wrong way, though the card now shows its whole height', () => {
    expect(columns.size).toBe(32);
    // The leaning card's frame covered 398 square degrees of these 32 columns, 400 with its needle and lamps
    // (measured the same way), down to 25.5 degrees below the eye.
    const covered = [...columns.values()].reduce((sum, [top, bottom]) => sum + bottom - top, 0);
    expect(covered).toBeGreaterThan(300);
    expect(covered).toBeLessThan(398);
    expect(Math.max(...[...columns.values()].map(([, bottom]) => bottom))).toBeLessThan(25.5);
  });

  it('shows over the hood, a little lower than the old one: only the needle\'s dial stands above it, lower than the old needle\'s tip', () => {
    // The old hood's top was 12.5 degrees down at the sides, the old needle's tip 10.7 in the middle.
    for (const [c, [top]] of columns) expect(top, `${c} degrees across`).toBeGreaterThan(c >= -3 && c <= 2 ? 11.6 : 12.6);
  });
});

describe('the gauges and the goal card', () => {
  it('stand clear of each other for both eyes, at the seat and leaning to either side', () => {
    const [a, b] = [surface(goal, 2), surface(gauges, 2)];
    // On a picture 1 m ahead, 6 mm is a third of a degree.
    for (const eye of EYES) expect(gapBetween(outline(a, eye), outline(b, eye)), `eye at ${eye.toArray()}`).toBeGreaterThan(0.006);
  });

  it('are joined by two short links that stay between the frames', () => {
    const links = frameLinks();
    expect(links).toHaveLength(2);
    for (const { from, to } of links) {
      // Each end is inside a frame's plate, off its card.
      for (const [p, card, side] of [[from, GOAL_CARD, 1], [to, GAUGE_CARD, -1]] as const) {
        const at = p.clone().applyMatrix4(cardMatrix(card).invert());
        expect(at.x * side).toBeGreaterThan(card.width / 2 + 0.005);
        expect(at.x * side).toBeLessThan(card.width / 2 + BINNACLE.margin);
        expect(Math.abs(at.y)).toBeLessThan(card.height / 2);
        expect(at.z).toBeCloseTo(-BINNACLE.back - BINNACLE.plate / 2, 6);
      }
      expect(Math.abs(from.y - to.y)).toBeLessThan(1e-9);
      expect(from.distanceTo(to)).toBeLessThan(0.08);
    }
  });

  it('leave room for the frame timer on the left, and for a caption above the dial', () => {
    const g = new Proxy({}, { get: (_t, k) => (k === 'measureText' ? (s: string) => ({ width: s.length * 20 }) : () => undefined), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => g }) });
    try {
      const corners = (mesh: THREE.Mesh, w: number, h: number) => {
        mesh.updateMatrix();
        return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => new THREE.Vector3((x * w) / 2, (y * h) / 2, 0).applyMatrix4(mesh.matrix));
      };
      const timer = new FrameTimerStrip(1).mesh;
      const caption = new CaptionStrip(1);
      caption.attachToCab(new THREE.Group());
      const frame = surface(goal, 2);
      for (const eye of EYES.slice(0, 2)) {
        const card = outline(frame, eye);
        expect(gapBetween(card, outline(corners(timer, timer.geometry.parameters.width, timer.geometry.parameters.height), eye)), 'the frame timer').toBeGreaterThan(0.006);
        expect(gapBetween(card, outline(corners(caption.mesh, CAPTION_STRIP.width, CAPTION_STRIP.height), eye)), 'a caption').toBeGreaterThan(0);
      }
      caption.dispose();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('the hands\' room', () => {
  let stick: THREE.Vector3[];
  let lever: THREE.Vector3[];

  /** Where a control's surface can be: its points, in each pose of its travel (one for each 4 mm). */
  function swept(mesh: THREE.Mesh, poses: [number, number][]): THREE.Vector3[] {
    const pos = mesh.geometry.getAttribute('position');
    const seen = new Map<string, THREE.Vector3>();
    for (const [x, z] of poses) {
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, 0, z)).setPosition(mesh.position);
      for (let i = 0; i < pos.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m);
        seen.set(v.toArray().map((n) => Math.round(n * 250)).join(), v);
      }
    }
    return [...seen.values()];
  }
  /** The nearest a set of triangles comes to any of the points (metres). */
  function nearest(tris: Tri[], points: THREE.Vector3[]): number {
    const tri = new THREE.Triangle();
    const q = new THREE.Vector3();
    let best = Infinity;
    for (const t of tris) {
      tri.set(...t);
      for (const p of points) best = Math.min(best, tri.closestPointToPoint(p, q).distanceToSquared(p));
    }
    return Math.sqrt(best);
  }
  const mirrored = (points: THREE.Vector3[]) => points.map((p) => new THREE.Vector3(-p.x, p.y, p.z));

  beforeAll(() => {
    const controls = new CabControls(new THREE.MeshBasicMaterial());
    const tilt = THREE.MathUtils.degToRad(CONTROLS.stickTiltDeg);
    stick = swept(controls.stick, [[0, 0], [-tilt, 0], [tilt, 0], [0, -tilt], [0, tilt]]);
    lever = swept(controls.lever, [CONTROLS.leverRestDeg, CONTROLS.leverPulledDeg].map((a): [number, number] => [THREE.MathUtils.degToRad(a), 0]));
  });
  afterAll(() => {
    stick = lever = [];
  });

  it('is no smaller than it was round the leaning cards: nothing is nearer to the stick, the lever or the eye', () => {
    expect(stick.length).toBeGreaterThan(200);
    expect(lever.length).toBeGreaterThan(50);
    // The numbers are what the leaning cards' frames measured, in metres: right-handed, and with the stick and the lever changed over.
    expect(nearest(goal, stick)).toBeGreaterThan(0.363);
    expect(nearest(goal, lever)).toBeGreaterThan(0.337);
    expect(nearest(gauges, lever)).toBeGreaterThan(0.203);
    expect(nearest(goal, mirrored(stick))).toBeGreaterThan(0.34);
    expect(nearest(goal, mirrored(lever))).toBeGreaterThan(0.361);
    expect(nearest(gauges, mirrored(stick))).toBeGreaterThan(0.199);
    expect(nearest(arm, lever)).toBeGreaterThan(0.082);
    expect(nearest(arm, mirrored(stick))).toBeGreaterThan(0.09);
    expect(nearest([...goal, ...gauges], [new THREE.Vector3()])).toBeGreaterThan(0.8);
  });
});

describe('what stands on the frames', () => {
  it('every lamp sits on its hood: sunk a little into its face and wholly on it', () => {
    const centres = lampCentres();
    const lamps: [string, CardSpec, number][] = [
      ...[0, 1, 2, 3, 4].map((i): [string, CardSpec, number] => [`jewel-syn-${i}`, GOAL_CARD, LAMPS.synergy.radius]),
      ...['jewel-surge', 'jewel-floss', 'jewel-city'].map((n): [string, CardSpec, number] => [n, GAUGE_CARD, LAMPS.jewel.radius]),
      ['jewel-cap', GAUGE_CARD, LAMPS.cap.radius],
    ];
    for (const [name, card, radius] of lamps) {
      const at = (centres as Record<string, THREE.Vector3>)[name].clone().applyMatrix4(hoodFace(card).invert());
      expect(at.y, `${name} floats over the hood`).toBeLessThan(radius);
      expect(at.y, `${name} is sunk in the hood`).toBeGreaterThan(0);
      expect(Math.abs(at.z) + radius, `${name} hangs over the hood's edge`).toBeLessThan(HOOD.face / 2 + 1e-6);
      expect(Math.abs(at.x) + radius, `${name} hangs over the hood's end`).toBeLessThan(card.width / 2 + BINNACLE.margin);
      // The first lamp of the goal card is beside the needle's dial, not under it.
      if (card === GOAL_CARD) expect(Math.abs(at.x) - radius, `${name} is under the dial`).toBeGreaterThan(NEEDLE_DIAL.radius + 0.01);
    }
  });

  it('a hood\'s face is turned to the eye, and starts at the bezel\'s top edge', () => {
    for (const card of [GOAL_CARD, GAUGE_CARD]) {
      const m = hoodFace(card);
      const at = new THREE.Vector3().setFromMatrixPosition(m);
      expect(deg(new THREE.Vector3(0, 1, 0).transformDirection(m).angleTo(at.clone().negate()))).toBeLessThan(50);
      const edge = new THREE.Vector3(0, 0, HOOD.face / 2).applyMatrix4(m).applyMatrix4(cardMatrix(card).invert());
      expect(Math.abs(edge.y - (card.height / 2 + BINNACLE.margin))).toBeLessThan(0.002);
      expect(Math.abs(edge.z - BINNACLE.lipProud)).toBeLessThan(0.001);
    }
  });

  it('the needle turns inside its dial\'s rim, just before its face', () => {
    const N = LAMPS.needle;
    const face = NEEDLE_DIAL.radius - NEEDLE_DIAL.rim;
    expect(N.tipLen).toBeLessThan(face);
    expect(Math.hypot(N.wingX, N.tailLen)).toBeLessThan(face);
    expect(N.proud).toBeGreaterThan(0);
    expect(N.proud).toBeLessThan(0.004);
    // The dial's own face is before the hood and the lip it stands on.
    expect(NEEDLE_DIAL.front).toBeGreaterThan(BINNACLE.lipProud);
  });

  it('the arm\'s ball joint is beside the gauges, and does not show through the card', () => {
    const [{ from, to }] = binnacleStruts(DASH_SHELF);
    const inverse = cardMatrix(GAUGE_CARD).invert();
    const at = from.clone().applyMatrix4(inverse);
    const ball = STRUT_RADIUS * 1.75;
    expect(at.x - ball).toBeGreaterThan(GAUGE_CARD.width / 2);
    expect(at.x - ball).toBeLessThan(GAUGE_CARD.width / 2 + BINNACLE.margin);
    expect(at.z + ball).toBeLessThan(BINNACLE.lipProud);
    // From there the arm only leads away from the card.
    expect(to.clone().applyMatrix4(inverse).x).toBeGreaterThan(at.x);
  });
});
