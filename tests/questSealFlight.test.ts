import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SEAL_FLIGHT, SEAL_FLIGHT_SEC, SEAL_FLIGHTS, SealFlight } from '../src/quest/cockpit/sealFlight';
import { BINNACLE } from '../src/quest/cockpit/cabParts';
import { DASH, DashPanel, GAUGES } from '../src/quest/panel/DashPanel';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

// E4: a sealed zone lands in the cab. Twelve gold stars rise from the street on both sides of the road, come in
// below the eye line and slide over the goal card into the zone's segment of the bar, which waits for the last
// one (0.9 s at the most). The game never waits. Measured in the cab's own frame: metres, the eye at the origin.

const DT = 1 / 72;
const segments = (sealed: boolean[]) => sealed.map((s) => ({ fill: 1, sealed: s, here: false, width: 1 / sealed.length }));

interface Seen {
  x: number;
  y: number;
  z: number;
  radius: number;
}

/** The stars drawn now: where each is and its radius (those not out yet, or landed, have none). */
function stars(flight: SealFlight): (Seen | null)[] {
  const m = new THREE.Matrix4();
  return Array.from({ length: flight.mesh.count }, (_v, i) => {
    flight.mesh.getMatrixAt(i, m);
    const radius = Math.hypot(m.elements[0], m.elements[1], m.elements[2]);
    return radius > 1e-6 ? { x: m.elements[12], y: m.elements[13], z: m.elements[14], radius } : null;
  });
}

const deg = THREE.MathUtils.radToDeg;
const azimuth = (s: Seen) => deg(Math.atan2(s.x, -s.z));
const elevation = (s: Seen) => deg(Math.atan2(s.y, Math.hypot(s.x, s.z)));
const distance = (s: Seen) => Math.hypot(s.x, s.y, s.z);
const width = (s: Seen) => deg((2 * s.radius) / distance(s));

describe('a sealed zone lands in the cab', () => {
  const page = globalThis as unknown as { document?: unknown };
  const saved = page.document;
  let dash: DashPanel;

  beforeAll(() => {
    page.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({}) }) };
    dash = new DashPanel(1);
    dash.show({ segments: segments([true, false, false]), goal: '', goalEnglish: '', zoneClean: { pct: 90 } }, null);
  });

  afterAll(() => {
    dash.dispose();
    if (saved === undefined) delete page.document;
    else page.document = saved;
  });

  /** The middle of a zone's segment on the card, in the cab's frame. */
  function segmentAt(zone: number): THREE.Vector3 {
    const b = dash.boxes().segments[zone];
    dash.panel.updateMatrix();
    return new THREE.Vector3(((b.u0 + b.u1) / 2 - 0.5) * DASH.width, (0.5 - (b.v0 + b.v1) / 2) * DASH.height, 0).applyMatrix4(dash.panel.matrix);
  }

  /** Every frame of a flight to `zone`, one entry a frame, each with what every star shows. */
  function fly(zone: number): { frames: (Seen | null)[][]; landedAt: number } {
    const flight = new SealFlight();
    expect(flight.launch(zone, dash)).toBe(true);
    const frames: (Seen | null)[][] = [];
    for (let i = 1; i < 200; i++) {
      if (flight.step(DT, true)) return { frames, landedAt: i * DT };
      frames.push(stars(flight));
    }
    throw new Error('the stars never landed');
  }

  it('the waiting segment, and no other, is drawn unsealed until the last star lands, 0.9 s at the most', () => {
    const flight = new SealFlight();
    const shown = () => {
      const s = segments([true, true, false]);
      flight.hold(s);
      return s.map((x) => x.sealed);
    };
    expect(shown()).toEqual([true, true, false]);
    expect(flight.launch(1, dash)).toBe(true);
    expect(flight.mesh.visible).toBe(true);
    let sec = 0;
    let landings = 0;
    while (sec < 0.9) {
      sec += DT;
      const landed = flight.step(DT, true);
      if (landed) landings++;
      expect(shown(), `${sec.toFixed(2)} s`).toEqual([true, landings > 0, false]);
      expect(flight.mesh.visible).toBe(landings === 0);
    }
    expect(landings).toBe(1);
    expect(SEAL_FLIGHT_SEC).toBeLessThanOrEqual(0.9);
    // It answers once: nothing is left to land.
    for (let i = 0; i < 100; i++) expect(flight.step(DT, true)).toBe(false);
  });

  it('twelve stars, six from each side of the road, rise from the street clear of the goal card', () => {
    const { frames } = fly(0);
    expect(SEAL_FLIGHT.stars).toBe(12);
    const first = Array.from({ length: SEAL_FLIGHT.stars }, (_v, k) => frames.map((f) => f[k]).find((s) => s !== null)!);
    expect(first.filter((s) => azimuth(s) > 0)).toHaveLength(6);
    expect(first.filter((s) => azimuth(s) < 0)).toHaveLength(6);
    // The card's edge is about 18.4 degrees out.
    for (const s of first) {
      expect(Math.abs(azimuth(s))).toBeGreaterThan(24);
      expect(s.y).toBeLessThan(-0.95);
      expect(distance(s)).toBeGreaterThan(1.9);
    }
  });

  it.each([0, 1, 2])('every star comes to the middle of zone %i\'s segment', (zone) => {
    const { frames } = fly(zone);
    const goal = segmentAt(zone);
    const b = dash.boxes().segments[zone];
    const half = ((b.u1 - b.u0) / 2) * DASH.width;
    for (let k = 0; k < SEAL_FLIGHT.stars; k++) {
      const last = frames.map((f) => f[k]).filter((s): s is Seen => s !== null).pop()!;
      expect(Math.abs(last.x - goal.x), `star ${k}`).toBeLessThan(half);
      // Seen from the seat it is on the segment: its last drawn frame is at most a frame's travel short of it.
      const off = new THREE.Vector3(last.x, last.y, last.z).angleTo(goal);
      expect(deg(off), `star ${k}`).toBeLessThan(2.5);
    }
  });

  it('none is ever above the eye line, nearer than the card, behind the card, or growing toward the pilot', () => {
    for (const zone of [0, 1, 2]) {
      const { frames } = fly(zone);
      const face = new THREE.Vector3(0, 0, 1).transformDirection(dash.panel.matrix);
      const p = new THREE.Vector3();
      for (let k = 0; k < SEAL_FLIGHT.stars; k++) {
        const seen = frames.map((f) => f[k]).filter((s): s is Seen => s !== null);
        let widest = 0;
        seen.forEach((s, i) => {
          expect(elevation(s), `star ${k}`).toBeLessThan(-8);
          // The card is 0.83 m from the eye, and the stars slide 3 cm before it.
          expect(distance(s), `star ${k}`).toBeGreaterThan(0.79);
          // In front of the card wherever the card is behind it (its edge about 18.4 degrees out).
          if (Math.abs(azimuth(s)) < 20) {
            p.set(s.x, s.y, s.z).sub(dash.panel.position);
            expect(p.dot(face), `star ${k} at ${azimuth(s).toFixed(0)} degrees`).toBeGreaterThan(0.02);
          }
          expect(width(s), `star ${k}`).toBeLessThan(5);
          // Once it is out (its first tenth of a second) it only ever looks smaller.
          if (i * DT > 0.1) expect(width(s), `star ${k} at ${(i * DT).toFixed(2)} s`).toBeLessThanOrEqual(widest + 1e-6);
          widest = i * DT > 0.1 ? width(s) : Math.max(widest, width(s));
        });
      }
    }
  });

  it.each([0, 1, 2])('none is hidden by the gauges on its way to zone %i: they rise under the gauges\' frame and pass in front of it', (zone) => {
    const { frames } = fly(zone);
    dash.gauges.updateMatrix();
    const inverse = dash.gauges.matrix.clone().invert();
    const eye = new THREE.Vector3().applyMatrix4(inverse);
    let over = 0;
    for (const s of frames.flat()) {
      if (!s) continue;
      // Where the sight line to the star meets the plane of the gauges, and whether that is on their frame.
      const p = new THREE.Vector3(s.x, s.y, s.z).applyMatrix4(inverse);
      const at = eye.clone().lerp(p, eye.z / (eye.z - p.z));
      if (Math.abs(at.x) > GAUGES.width / 2 + BINNACLE.margin || Math.abs(at.y) > GAUGES.height / 2 + BINNACLE.margin) continue;
      over++;
      expect(p.z, 'a star behind the gauges').toBeGreaterThan(BINNACLE.lipProud);
    }
    // They do cross it.
    expect(over).toBeGreaterThan(20);
  });

  it('they do not pile up: on the card at any moment, neighbours of one side stay apart', () => {
    const { frames } = fly(0);
    // From the right they cross the whole bar: at least three stars spread over it at once, 1 cm apart or more.
    const spread = frames.map((f) => {
      const over = f.filter((s, k): s is Seen => s !== null && k % 2 === 0 && azimuth(s) < 15).sort((a, b) => a.x - b.x);
      return { count: over.length, gap: over.slice(1).reduce((g, s, i) => Math.min(g, s.x - over[i].x), Infinity) };
    });
    const busy = spread.filter((s) => s.count >= 3);
    expect(busy.length).toBeGreaterThan(4);
    for (const s of busy) expect(s.gap).toBeGreaterThan(0.01);
  });

  it('when they may not fly on, the segment is gold and the lamps answer in that very frame', () => {
    const flight = new SealFlight();
    flight.launch(0, dash);
    expect(flight.step(DT, true)).toBe(false);
    expect(flight.step(DT, false)).toBe(true);
    const s = segments([true, false, false]);
    flight.hold(s);
    expect(s[0].sealed).toBe(true);
    expect(flight.mesh.visible).toBe(false);
    expect(flight.step(DT, false)).toBe(false);
  });

  it('a new run has no stars and no answer still to come, and a zone the bar does not show starts none', () => {
    const flight = new SealFlight();
    flight.launch(2, dash);
    flight.clear();
    expect(flight.mesh.visible).toBe(false);
    expect(flight.step(DT, true)).toBe(false);
    expect(flight.launch(3, dash)).toBe(false);
    expect(flight.mesh.visible).toBe(false);
  });

  it.each([
    ['in one step', 0],
    ['0.3 s apart', 22],
  ])('two zones sealed %s both land: twelve stars each on its own segment, and an answer for each', (_when, apart) => {
    const alone = [fly(0).frames, fly(1).frames];
    const flight = new SealFlight();
    expect(flight.launch(0, dash)).toBe(true);
    const lands = Math.ceil(SEAL_FLIGHT_SEC / DT);
    const answers: number[] = [];
    for (let i = 0; i < lands + apart + 5; i++) {
      if (i === apart) expect(flight.launch(1, dash)).toBe(true);
      if (flight.step(DT, true)) answers.push(i + 1);
      const s = segments([true, true, false]);
      flight.hold(s);
      expect(s.map((x) => x.sealed), `frame ${i}`).toEqual([i + 1 >= lands, i < apart || i + 1 >= lands + apart, false]);
      // Each flight is what it would be alone, from its first star to its last.
      const seen = stars(flight);
      const none = Array.from({ length: SEAL_FLIGHT.stars }, () => null);
      expect(seen.slice(0, 12), `frame ${i}`).toEqual(alone[0][i] ? alone[0][i].slice(0, 12) : none);
      expect(seen.slice(12), `frame ${i}`).toEqual((i >= apart && alone[1][i - apart]?.slice(0, 12)) || none);
      expect(flight.mesh.visible).toBe(i + 1 < lands + apart);
    }
    // Together they are one answer, in the frame both land.
    expect(answers).toEqual(apart ? [lands, lands + apart] : [lands]);
  });

  it('two flights are enough: every city has at most one zone more, and the one that wins it never flies', () => {
    for (const c of Object.values(PLAYABLE_CARTRIDGES)) expect(c.districts.length - 1).toBeLessThanOrEqual(SEAL_FLIGHTS);
  });

  it('when they may not fly on, or a new run starts, both are over', () => {
    const flight = new SealFlight();
    const waiting = () => {
      const s = segments([true, true, true]);
      flight.hold(s);
      return s.filter((x) => !x.sealed).length;
    };
    for (const end of [() => expect(flight.step(DT, false)).toBe(true), () => flight.clear()]) {
      flight.launch(0, dash);
      flight.launch(1, dash);
      expect(waiting()).toBe(2);
      end();
      expect(waiting()).toBe(0);
      expect(flight.mesh.visible).toBe(false);
      expect(flight.step(DT, true)).toBe(false);
    }
  });
});
