// A sealed zone lands in the cab: twelve gold stars rise from the street on both sides of the road, come in
// below the eye line beside the goal card (on the right, in front of the gauges, never behind them) and
// slide over its zone bar into that zone's segment. The segment
// turns gold as the last one lands, and then the cab's lamps answer (main.ts). Only the drawing waits, never
// the game: at most 0.9 s, and not at all for the zone that wins the city, at the table, while paused or
// under Reduce Motion. One Surge can seal two zones together, so two flights fit in the air at once: the third
// zone wins the city, and never flies.
//
// The stars fly in the cab's own frame (metres, the eye at the origin, forward −z), so they meet the dash
// wherever the cab drives. They are the street's stars (streetProps.ts): their shape, and their shader's program.
import * as THREE from 'three';
import type { DashPanel } from '../panel/DashPanel';
import { starPropGeometry } from '../stage/propShapes';
import { GLINT_COLORS, propStarMaterial } from '../stage/streetProps';

export const SEAL_FLIGHT = { stars: 12, everySec: 0.028, flySec: 0.58 } as const;
/** Flights in the air at once: every zone of a city but the one that wins it. */
export const SEAL_FLIGHTS = 2;
/** How long the zone's segment waits (seconds): until the last star has landed. */
export const SEAL_FLIGHT_SEC = (SEAL_FLIGHT.stars - 1) * SEAL_FLIGHT.everySec + SEAL_FLIGHT.flySec;

const RAD = Math.PI / 180;
/** The stars slide this far in front of the goal card and the gauges (metres), clear of their frames. */
const OVER_CARD = 0.03;
/** The street lies about this far below the eye (metres). */
const STREET_BELOW = 1.2;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One zone's stars on their way. */
interface Flight {
  /** The zone whose segment waits for these stars, or -1. */
  zone: number;
  age: number;
  /** Where the segment is seen from the seat: to the right and up (radians). */
  az: number;
  el: number;
}

export class SealFlight {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly flights: readonly Flight[] = Array.from({ length: SEAL_FLIGHTS }, () => ({ zone: -1, age: 0, az: 0, el: 0 }));
  /** The goal card's normal and the gauges', toward the eye, and where along both the stars' planes lie (metres, the eye at 0). */
  private readonly face = new THREE.Vector3();
  private readonly gaugesFace = new THREE.Vector3();
  private plane = 0;
  private readonly spot = new THREE.Vector3();
  private readonly matrix = new THREE.Matrix4();

  constructor() {
    const n = SEAL_FLIGHTS * SEAL_FLIGHT.stars;
    const geometry = starPropGeometry();
    // Each one faces the eye and lives until it lands (streetProps.ts, aStar).
    geometry.setAttribute('aStar', new THREE.InstancedBufferAttribute(new Float32Array(n * 3).map((_v, i) => (i % 3 === 0 ? 1 : 0)), 3));
    this.mesh = new THREE.InstancedMesh(geometry, propStarMaterial({ value: new THREE.Vector2(1e6, 0) }), n);
    this.mesh.name = 'quest-seal-flight';
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const gold = new THREE.Color(GLINT_COLORS.seal);
    for (let i = 0; i < n; i++) this.mesh.setColorAt(i, gold);
    // Over the dash's cards (900, drawn without a depth test), under everything that is drawn over those.
    this.mesh.renderOrder = 901;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** The stars set out for a zone's segment of the bar as the dash shows it now; false when the dash has none, or no flight is free. */
  launch(zone: number, dash: Pick<DashPanel, 'boxes' | 'panel' | 'gauges'>): boolean {
    const box = dash.boxes().segments[zone];
    const flight = this.flights.find((f) => f.zone < 0);
    if (!box || !flight) return false;
    const { width, height } = dash.panel.geometry.parameters;
    dash.panel.updateMatrix();
    dash.gauges.updateMatrix();
    this.face.set(0, 0, 1).transformDirection(dash.panel.matrix);
    this.gaugesFace.set(0, 0, 1).transformDirection(dash.gauges.matrix);
    this.plane = this.face.dot(dash.panel.position) + OVER_CARD;
    const { spot } = this;
    spot.set(((box.u0 + box.u1) / 2 - 0.5) * width, (0.5 - (box.v0 + box.v1) / 2) * height, 0).applyMatrix4(dash.panel.matrix);
    flight.az = Math.atan2(spot.x, -spot.z);
    flight.el = Math.asin(spot.y / spot.length());
    flight.zone = zone;
    flight.age = 0;
    this.place();
    return true;
  }

  /** A segment that waits is drawn as it was before the seal. */
  hold(segments: { sealed: boolean }[]): void {
    for (let i = 0; i < SEAL_FLIGHTS; i++) {
      const waits = segments[this.flights[i].zone];
      if (waits) waits.sealed = false;
    }
  }

  /** Moves the stars on. True once for each launch: as its last one lands, or at once when they may not fly on. */
  step(dt: number, mayFly: boolean): boolean {
    let flying = false;
    let landed = false;
    for (let i = 0; i < SEAL_FLIGHTS; i++) {
      const f = this.flights[i];
      if (f.zone < 0) continue;
      f.age += dt;
      if (!mayFly || f.age >= SEAL_FLIGHT_SEC) {
        f.zone = -1;
        landed = true;
      } else flying = true;
    }
    if (flying || landed) this.place();
    return landed;
  }

  /** No stars, and nothing waits for them (a new run). */
  clear(): void {
    for (let i = 0; i < SEAL_FLIGHTS; i++) this.flights[i].zone = -1;
    this.mesh.visible = false;
  }

  /** Every flight's stars where they are now; a flight that is not in the air has none. */
  private place(): void {
    const { spot, matrix, mesh } = this;
    mesh.visible = false;
    for (let i = 0; i < SEAL_FLIGHTS; i++) {
      const f = this.flights[i];
      if (f.zone >= 0) mesh.visible = true;
      for (let k = 0; k < SEAL_FLIGHT.stars; k++) {
        const s = (f.age - k * SEAL_FLIGHT.everySec) / SEAL_FLIGHT.flySec;
        const radius = f.zone < 0 || s <= 0 || s >= 1 ? 0 : this.starAt(f, k, s);
        matrix.makeScale(radius, radius, radius).setPosition(spot);
        mesh.setMatrixAt(i * SEAL_FLIGHT.stars + k, matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Puts star `k` of a flight, a share `s` along its way, into `spot`; returns its radius (metres). It leaves the street
   * where the gauges do not cover it (under their frame, about 26° down), comes close beside the card first,
   * and only then rises and moves over it. It looks smaller all the way, so it does not loom.
   */
  private starAt(f: Flight, k: number, s: number): number {
    const side = k % 2 === 0 ? 1 : -1;
    const pair = k >> 1;
    const from = side * (27 + 13 * ((pair * 0.618) % 1)) * RAD;
    const out = 1.95 + 0.3 * ((pair * 0.382) % 1);
    const low = -Math.atan(STREET_BELOW / out);
    // Still on the move as it lands, so the twelve do not pile up on the segment.
    const az = from + (f.az - from) * (smooth(0.3, 1.3, s) / smooth(0.3, 1.3, 1));
    const el = low + (f.el - low) * smooth(0.15, 0.7, s) + 1.5 * RAD * Math.sin(Math.PI * s);
    this.spot.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    // From the street to the plane in front of the card (or of the gauges, where that one is nearer), and then along it.
    const card = this.plane / Math.min(this.spot.dot(this.face), this.spot.dot(this.gaugesFace));
    const away = out + (card - out) * smooth(0, 0.3, s);
    this.spot.multiplyScalar(away);
    return away * (0.042 - 0.025 * smooth(0.1, 0.9, s)) * smooth(0, 0.12, s);
  }
}
