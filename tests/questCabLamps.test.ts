import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CabShell } from '../src/quest/cockpit/CabShell';
import { BEACON_SLOTS, KERB_HALO_SLOTS, CabLamps, FLASH_SEC, lampCentres, HALO_DEG, HALO_TAIL, jewelLooks, LAMP_COLORS, LAMP_ORDER, LAMPS, lampPieces, STAR_PULSE, starGeometry, starLook, type LampLook } from '../src/quest/cockpit/cabLamps';
import { fivePointStar } from '../src/quest/cockpit/fivePointStar';
import type { GaugeModel } from '../src/quest/panel/panelModel';

// Graphics sprint G1.4: HYDRA-1's own lights. The one five-point star (reticle and antenna both made
// from it), the star's pulse and gold flash (Reduce Motion holds the pulse, keeps the flash), the jewels
// from the gauges, and halos that stay small and out of the brush's column.

const deg = THREE.MathUtils.radToDeg;

/**
 * A star geometry's outline in its own plane: the distinct points (front and back faces share them)
 * round `centre`, about `axis`, as [angle, radius] sorted by angle.
 */
function outline(geo: THREE.BufferGeometry, centre: THREE.Vector3, axis: THREE.Vector3): [number, number][] {
  const n = axis.clone().normalize();
  const u = new THREE.Vector3().crossVectors(Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0), n).normalize();
  const w = new THREE.Vector3().crossVectors(n, u);
  const pos = geo.getAttribute('position');
  const seen = new Map<string, [number, number]>();
  const p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).sub(centre);
    const x = p.dot(u);
    const y = p.dot(w);
    const key = `${x.toFixed(6)},${y.toFixed(6)}`;
    if (!seen.has(key)) seen.set(key, [Math.atan2(y, x), Math.hypot(x, y)]);
  }
  return [...seen.values()].sort((a, b) => a[0] - b[0]);
}

/** Ten distinct points, two radii alternating round the centre, five tips 72° apart. */
function expectFivePoint(pts: [number, number][], outer: number, inner: number): void {
  expect(pts.length).toBe(10);
  const tips = pts.filter(([, r]) => Math.abs(r - outer) < 1e-5);
  const valleys = pts.filter(([, r]) => Math.abs(r - inner) < 1e-5);
  expect(tips.length).toBe(5);
  expect(valleys.length).toBe(5);
  for (let k = 0; k < 10; k++) expect(Math.abs(pts[k][1] - pts[(k + 1) % 10][1])).toBeGreaterThan(1e-4);
  for (let k = 0; k < 5; k++) {
    let gap = tips[(k + 1) % 5][0] - tips[k][0];
    if (gap < 0) gap += Math.PI * 2;
    expect(deg(gap)).toBeCloseTo(72, 2);
  }
}

describe('the five-point star (G1.4)', () => {
  it('has ten distinct outline points, alternating two radii, five tips, the first straight up', () => {
    const pts = fivePointStar(1, 0.4);
    expect(new Set(pts.map((p) => `${p.x.toFixed(9)},${p.y.toFixed(9)}`)).size).toBe(10);
    pts.forEach((p, i) => expect(p.length()).toBeCloseTo(i % 2 === 0 ? 1 : 0.4, 12));
    expect(pts[0].x).toBeCloseTo(0, 12);
    expect(pts[0].y).toBeCloseTo(1, 12);
    expectFivePoint(pts.map((p) => [Math.atan2(p.y, p.x), p.length()]), 1, 0.4);
  });

  it('is what the antenna lamp is made from (extruded, facing the seat)', () => {
    const geo = starGeometry();
    const centre = lampCentres().star;
    expectFivePoint(outline(geo, centre, centre.clone().negate()), LAMPS.antenna.outer, LAMPS.antenna.inner);
  });

  it('is what the floss reticle\'s marker is made from', () => {
    const shell = new CabShell();
    const star = shell.reticle.getObjectByName('reticle-star') as THREE.Mesh;
    expectFivePoint(outline(star.geometry, new THREE.Vector3(), new THREE.Vector3(0, 0, 1)), 0.62, 0.25);
    shell.dispose();
  });

  it('guard: every star in the cab is a five-point star, and no Quest file builds a shape of its own', () => {
    const shell = new CabShell();
    const stars: THREE.Mesh[] = [];
    for (const root of [shell.group, shell.reticle]) root.traverse((o) => /star/i.test(o.name) && (o as THREE.Mesh).isMesh && stars.push(o as THREE.Mesh));
    expect(stars.map((s) => s.name)).toEqual(['reticle-star']);
    // The antenna star lives in the lamps' merged mesh: its outline is checked above. Any other star
    // must come through fivePointStar(): no Quest source builds a THREE.Shape by hand.
    // This grep is only a tripwire: a star built from a plain BufferGeometry or a Path would slip past
    // it. The real guard is the outline tests above (ten points, alternating radii, five tips 72° apart)
    // on the helper, the antenna's geometry and the reticle's.
    const root = join(__dirname, '..', 'src', 'quest');
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.ts$/.test(f)) files.push(p);
      }
    };
    walk(root);
    const offenders = files.filter((f) => !f.endsWith('fivePointStar.ts') && /new\s+(THREE\.)?Shape\s*\(/.test(readFileSync(f, 'utf8'))).map((f) => relative(root, f));
    expect(offenders).toEqual([]);
    shell.dispose();
  });
});

describe('the lamps\' looks (G1.4)', () => {
  const look = (): LampLook => ({ color: new THREE.Color(), halo: 0 });
  const gauges = (g: Partial<GaugeModel>): GaugeModel => ({ surge: 0, flossReady: false, flossCharge: 0, city: null, ...g });

  it('the star pulses slowly; Reduce Motion holds it at full', () => {
    const teal = new THREE.Color(LAMP_COLORS.star);
    const a = starLook(0, false, -Infinity, look());
    const b = starLook(Math.PI / 2 / STAR_PULSE.speed, false, -Infinity, look());
    expect(a.color.r).toBeCloseTo(teal.r * STAR_PULSE.base, 9);
    expect(b.color.r).toBeCloseTo(teal.r * (STAR_PULSE.base + STAR_PULSE.swing), 9);
    for (const t of [0, 1.3, 7.9]) expect(starLook(t, true, -Infinity, look()).color.getHex()).toBe(LAMP_COLORS.star);
  });

  it('the star turns gold for a second on a flash, under Reduce Motion too', () => {
    for (const reduced of [false, true]) {
      expect(starLook(10, reduced, 10, look()).color.getHex()).toBe(LAMP_COLORS.gold);
      expect(starLook(10 + FLASH_SEC * 0.9, reduced, 10, look()).color.getHex()).toBe(LAMP_COLORS.gold);
      expect(starLook(10 + FLASH_SEC, reduced, 10, look()).color.getHex()).not.toBe(LAMP_COLORS.gold);
      expect(starLook(9.9, reduced, 10, look()).color.getHex()).not.toBe(LAMP_COLORS.gold);
    }
  });

  it('the jewels mirror the gauges: Surge teal filling then gold, floss lit when ready, the city\'s meter or a dark socket', () => {
    const out = (): [LampLook, LampLook, LampLook] => [look(), look(), look()];
    const half = jewelLooks(gauges({ surge: 0.5 }), out());
    expect(half[0].color.b).toBeGreaterThan(half[0].color.r);
    const full = jewelLooks(gauges({ surge: 1, flossReady: true, city: { kind: 'acid', left: 1 } }), out());
    expect(full[0].color.getHex()).toBe(LAMP_COLORS.gold);
    expect(full[1].color.getHex()).toBe(LAMP_COLORS.floss);
    expect(full[2].color.getHex()).toBe(LAMP_COLORS.acid);
    const none = jewelLooks(null, out());
    expect(none[2].color.getHex()).toBe(LAMP_COLORS.socket);
    expect(none[1].halo).toBe(0);
    expect(none[2].halo).toBe(0);
    expect(jewelLooks(gauges({ city: { kind: 'rescue', left: 1 } }), out())[2].color.getHex()).toBe(LAMP_COLORS.rescue);
  });

  it('Surge filling up flashes the star once (not when a city starts with it full)', () => {
    const lamps = new CabLamps();
    lamps.setGauges(gauges({ surge: 1 }), 1);
    expect(lamps.state().flashes).toBe(0);
    lamps.setGauges(gauges({ surge: 0.4 }), 2);
    lamps.setGauges(gauges({ surge: 1 }), 3);
    lamps.setGauges(gauges({ surge: 1 }), 4);
    expect(lamps.state().flashes).toBe(1);
    expect(lamps.state().flashAtSec).toBe(3);
    lamps.update(3.5, false);
    expect(lamps.state().colors.star).toBe(LAMP_COLORS.gold);
    expect(lamps.state().colors['jewel-surge']).toBe(LAMP_COLORS.gold);
    lamps.dispose();
  });
});

describe('the lamps\' meshes (G1.4)', () => {
  it('two draws: one emissive mesh with a colour range per lamp, one instanced halo batch (additive, depth-tested, no depth write)', () => {
    const lamps = new CabLamps();
    expect(lamps.group.children).toEqual([lamps.emissive, lamps.halos]);
    expect(lamps.emissive.material.vertexColors).toBe(true);
    expect(lamps.emissive.material.toneMapped).toBe(false);
    expect(lamps.emissive.material.transparent).toBe(false);
    const h = lamps.halos.material;
    expect(lamps.halos.count).toBe(LAMP_ORDER.length + BEACON_SLOTS + KERB_HALO_SLOTS);
    expect(h.blending).toBe(THREE.AdditiveBlending);
    expect(h.depthTest).toBe(true);
    expect(h.depthWrite).toBe(false);
    // A flash rewrites the star's colour range only.
    const col = lamps.emissive.geometry.getAttribute('color');
    lamps.update(1, true);
    const before = Array.from(col.array as Float32Array);
    lamps.flash(1);
    lamps.update(1.2, true);
    const after = Array.from(col.array as Float32Array);
    const changed = before.map((v, i) => (v !== after[i] ? Math.floor(i / 3) : -1)).filter((i) => i >= 0);
    const gold = new THREE.Color(LAMP_COLORS.gold);
    expect(changed.length).toBeGreaterThan(20);
    for (const i of changed) expect([col.getX(i), col.getY(i), col.getZ(i)]).toEqual([gold.r, gold.g, gold.b].map((v) => Math.fround(v)));
    lamps.dispose();
  });

  it('each halo is at most 4° across from the seat (lenses 3.8°, star 3.9°, the jewels smaller)', () => {
    const lamps = new CabLamps();
    lamps.setGauges({ surge: 1, flossReady: true, flossCharge: 1, city: { kind: 'acid', left: 1 } }, 0);
    lamps.update(0, true);
    const st = lamps.state();
    // Unlit, a halo still reports its full radius (the smoke's 4° guard reads the worst case, not 0).
    const dark = new CabLamps();
    dark.update(0, true);
    const ds = dark.state();
    expect(ds.halos['jewel-surge'].strength).toBe(0);
    for (const name of LAMP_ORDER) expect(ds.halos[name].radius).toBe(st.halos[name].radius);
    dark.dispose();
    for (const name of LAMP_ORDER) {
      const h = st.halos[name];
      expect(h.radius).toBeGreaterThan(0);
      const across = 2 * deg(Math.atan(h.radius / h.centre.length()));
      expect(across).toBeLessThanOrEqual(4);
      expect(across).toBeLessThanOrEqual((name.startsWith('jewel') ? HALO_DEG.jewel : name === 'star' ? HALO_DEG.star : HALO_DEG.lens) + 1e-9);
    }
    lamps.dispose();
  });

  it('the antenna star reads at a glance (about 5° across, broad arms) and its halo glows in the notches between its arms', () => {
    const lamps = new CabLamps();
    lamps.update(0, true);
    const st = lamps.state();
    const h = st.halos.star;
    const d = h.centre.length();
    const N = LAMPS.antenna;
    const starDeg = 2 * deg(Math.atan(N.outer / d));
    expect(starDeg).toBeGreaterThan(4.5);
    expect(N.inner / N.outer).toBeGreaterThanOrEqual(0.45);
    // The star is larger than its halo, so the halo shows only outside the star: in the notches, from the
    // inner radius out to its rim. That band is at least a third of the halo's radius...
    expect(h.radius).toBeGreaterThan(N.inner);
    expect((h.radius - N.inner) / h.radius).toBeGreaterThan(1 / 3);
    // ...and with the star's long tail (f^0.5) the glow halfway across it is still a fifth of full or more.
    const mid = (N.inner + h.radius) / 2 / h.radius;
    const f = 1 - mid * mid * (3 - 2 * mid);
    expect(f ** HALO_TAIL.star).toBeGreaterThanOrEqual(0.2);
    expect(f ** HALO_TAIL.lens).toBeLessThan(f ** HALO_TAIL.star);
    // The tail reaches the shader per instance, in the lamps' order.
    const tail = lamps.halos.geometry.getAttribute('aTail') as THREE.InstancedBufferAttribute;
    expect(tail.count).toBe(LAMP_ORDER.length + BEACON_SLOTS + KERB_HALO_SLOTS);
    expect(tail.getX(LAMP_ORDER.indexOf('star'))).toBe(HALO_TAIL.star);
    expect(tail.getX(LAMP_ORDER.indexOf('lens-left'))).toBe(HALO_TAIL.lens);
    lamps.dispose();
  });

  it('keeps the headlamps and every halo out of the brush\'s column (more than 16° to the side, or above the bristles)', () => {
    const lamps = new CabLamps();
    lamps.update(0, true);
    for (const [name, h] of Object.entries(lamps.state().halos)) {
      const c = h.centre;
      const az = Math.abs(deg(Math.atan2(c.x, -c.z)));
      const down = deg(Math.atan2(-c.y, Math.hypot(c.x, c.z)));
      const half = deg(Math.atan(h.radius / c.length()));
      expect(az - half > 16 || down + half < 26, name).toBe(true);
    }
    const pieces = lampPieces();
    for (const kind of ['gloss', 'satin', 'rubber'] as const) {
      for (const p of pieces[kind]) {
        if (p.name === 'cab-antenna') continue;
        const pos = p.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) expect(Math.abs(deg(Math.atan2(pos.getX(i), -pos.getZ(i)))), p.name).toBeGreaterThan(16);
      }
    }
    lamps.dispose();
  });

  it('disposes its geometry and materials once', () => {
    const lamps = new CabLamps();
    const counts = new Map<object, number>();
    for (const r of [lamps.emissive.geometry, lamps.emissive.material, lamps.halos.geometry, lamps.halos.material] as THREE.EventDispatcher<{ dispose: object }>[]) {
      counts.set(r, 0);
      r.addEventListener('dispose', () => counts.set(r, counts.get(r)! + 1));
    }
    lamps.dispose();
    lamps.dispose();
    for (const n of counts.values()) expect(n).toBe(1);
  });

  it('the shell carries the lamps in its frame and disposes them with it', () => {
    const shell = new CabShell();
    expect(shell.lamps.group.parent).toBe(shell.group);
    let n = 0;
    shell.lamps.emissive.geometry.addEventListener('dispose', () => n++);
    shell.dispose();
    expect(n).toBe(1);
  });
});
