/**
 * Lays out the rest of the city round each opening flight (src/config/finaleTour.ts), clear of the camera's path.
 *
 *   npx vite-node scripts/finale-tour-place.ts --write && npx vite-node scripts/finale-tour-native.ts --write
 *
 * Run it after a change to the flight's stops, to TOUR, or to the hero shot it hands over to (HERO_KEYS). It rewrites the
 * `scenery` tables of src/config/finaleTourCities.ts, the same each time; tests/finaleTour.test.ts checks the result.
 * First come the buildings seen in the middle where the camera crosses from one landmark to the next, then the rest,
 * close to the path. Of several tries it keeps the one with the shortest moment with nothing lit in the middle.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import * as THREE from 'three';
import { finaleCamera3D } from '../src/config/finale3d';
import { cityFraming, finaleLens, heroShot } from '../src/config/finaleFraming';
import { FINALE_TOURS, TOUR, tourHandOver, tourPlan, tourShare, tourShot, type TourPlan, type TourScenery, type TourShot } from '../src/config/finaleTour';
import { runNow } from '../src/engine/render/models/inSteps';
import { decodeKitSteps, type KitModel } from '../src/engine/render/models/modelFile';

const RAD = Math.PI / 180;
const CITIES_PATH = 'src/config/finaleTourCities.ts';
const SCREENS = [0.46, 0.625, 0.75, 1, 1.34, 1.6, 2.16];

/** Each city: how many, and which models at what size, gone round again and again (a little varied after the first time). */
const CITIES: readonly { kit: string; count: number; list: readonly (readonly [string, number])[] }[] = [
  {
    kit: 'toronto',
    count: 34,
    list: [['brick_tower', 6.5], ['maple_tree', 3.4], ['glass_tower', 8], ['row_house', 4.2], ['bank_tower', 9], ['maple_tree', 3.8], ['toronto_watertower', 6], ['sailboat', 3.8], ['row_house', 4], ['glass_tower', 7], ['maple_tree', 3.2], ['brick_tower', 5.6]],
  },
  {
    kit: 'new_orleans',
    count: 30,
    list: [['no_townhouse_teal', 5], ['no_oak', 4.6], ['no_shotgun', 5], ['no_superdome', 9], ['no_townhouse', 5], ['no_oak', 4.2], ['no_shotgun', 4.6], ['no_bridge', 9], ['no_townhouse_teal', 4.6], ['no_oak', 4.8]],
  },
  {
    kit: 'tokyo',
    count: 34,
    list: [['tk_neon_a', 6.5], ['tk_cherry', 4], ['tk_neon_b', 5.4], ['tk_clock', 7], ['tk_neon_a', 5.6], ['tk_cherry', 3.6], ['ch_clock', 9], ['tk_bullet', 8], ['tk_neon_a', 7], ['tk_cherry', 4.2], ['tk_neon_b', 6]],
  },
  {
    kit: 'accra',
    count: 30,
    list: [['ac_palm', 5], ['ac_red_rocks', 5], ['ac_miswak', 5], ['ac_palm', 4.4], ['accra_canoe', 5], ['ac_red_rocks', 4.2], ['ac_palm', 5.4], ['ac_miswak', 4.6], ['ac_palm', 4.8]],
  },
  {
    kit: 'orbit_aurora',
    count: 26,
    list: [['au_module', 5.4], ['aurora_satellite', 4.8], ['au_wing', 6], ['aurora_satellite', 4.4], ['au_module', 5], ['au_cupola', 3.6]],
  },
];

/** The flight's camera with its hand-over, as the stage draws it. */
function shotAt(plan: TourPlan, t: number, aspect: number): TourShot {
  const lens = finaleLens(heroShot(finaleCamera3D(t, false), t, aspect, false), aspect * 100, 100, cityFraming(t, aspect, false));
  return tourHandOver(tourShot(plan, t, aspect, false), lens, tourShare(t, false));
}

function layOut(index: number, models: Map<string, KitModel>, seed: number): { rows: TourScenery[]; gap: number } {
  const random = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const { list, count } = CITIES[index];
  const inOrbit = CITIES[index].kit === 'orbit_aurora';
  const plan = tourPlan(FINALE_TOURS[index]);
  const mesh = (name: string): KitModel['near'] => models.get(name)!.near;
  const footRadius = (name: string, size: number): number => {
    const { min, max } = mesh(name);
    return 0.43 * size * Math.hypot(max[0] - min[0], max[2] - min[2]);
  };

  const path: [number, number][] = [];
  for (let t = plan.start - 0.5; t <= 8.4; t += 0.05) {
    for (const a of t < 5 ? [1] : SCREENS) {
      const s = shotAt(plan, t, a);
      path.push([s.pos[0], s.pos[2]]);
    }
  }
  // what is in the picture as the hand-over ends, when this city goes
  const ends = SCREENS.flatMap((a) =>
    [TOUR.handOver[1] - 0.12, TOUR.handOver[1] + 0.3].map((t) => {
      const s = shotAt(plan, t, a);
      const fx = s.target[0] - s.pos[0];
      const fz = s.target[2] - s.pos[2];
      const l = Math.hypot(fx, fz);
      return { x: s.pos[0], z: s.pos[2], fx: fx / l, fz: fz / l, tan: Math.tan((s.fov * RAD) / 2) * a };
    })
  );
  const taken = plan.circles.map((c, i) => ({ x: c.x, z: c.z, r: footRadius(plan.city.stops[i].model, plan.city.stops[i].size) }));
  /** How far a place is from the camera's path, or -1 when it cannot be used. */
  const clearance = (x: number, z: number, r: number): number => {
    let gap = Infinity;
    for (const [px, pz] of path) gap = Math.min(gap, Math.hypot(px - x, pz - z) - r);
    if (gap < 1.7 || z < 7 + r) return -1;
    for (const o of taken) if (Math.hypot(o.x - x, o.z - z) < o.r + r + 0.7) return -1;
    for (const c of ends) {
      const dx = x - c.x;
      const dz = z - c.z;
      const ahead = dx * c.fx + dz * c.fz;
      const side = Math.abs(dx * c.fz - dz * c.fx);
      if (ahead > -r - 0.5 && side - r - 0.8 < Math.max(0, ahead + r) * c.tan) return -1;
    }
    return gap;
  };

  // what is looked at between the landmarks and on the way out: one thing in the middle, others either side
  const spots: { x: number; z: number }[] = [];
  plan.circles.forEach((o, i) => {
    const out = o.from + o.way * o.sweep;
    const px = o.x + o.radius * Math.sin(out * RAD);
    const pz = o.z + o.radius * Math.cos(out * RAD);
    const last = i === plan.circles.length - 1;
    const around = last ? [[34, 6.5], [-34, 6.5]] : inOrbit ? [[0, 9], [30, 10], [-30, 10], [58, 12], [-58, 12]] : [[0, 10], [38, 11], [-38, 11]];
    for (const [off, far] of around) {
      const way = (out + 90 * o.way + off) * RAD;
      spots.push({ x: px + far * Math.sin(way), z: pz + far * Math.cos(way) });
    }
  });

  const middleX = plan.circles.reduce((s, c) => s + c.x, 0) / plan.circles.length;
  const middleZ = plan.circles.reduce((s, c) => s + c.z, 0) / plan.circles.length;
  const rows: TourScenery[] = [];
  let used = 0;
  for (let n = 0; n < count; n++) {
    const [model, base] = list[used % list.length];
    const size = Number((base * (used < list.length ? 1 : 0.9 + 0.35 * random())).toFixed(1));
    const r = footRadius(model, size);
    const spot = spots[n];
    let best: { x: number; z: number; gap: number; score: number } | null = null;
    for (let k = 0; k < 6000; k++) {
      if (spot && best && k % 1500 === 0) break;
      const angle = random() * Math.PI * 2;
      const far = 46 * Math.sqrt(random());
      // a spot is tried closely at first, then more and more widely
      const wide = k < 1500 ? 2 : k < 3500 ? 4 : 6;
      const x = spot ? spot.x + wide * (random() - 0.5) : middleX + far * Math.sin(angle);
      const z = spot ? spot.z + wide * (random() - 0.5) : middleZ + far * Math.cos(angle);
      const gap = clearance(x, z, r);
      if (gap < 0) continue;
      // close to the path (a station's parts float apart)
      const score = spot ? Math.hypot(x - spot.x, z - spot.z) : Math.abs(gap - 1.8 - (inOrbit ? 4 : 0) * (n % 3)) + 0.05 * far + 0.6 * random();
      if (!best || score < best.score) best = { x, z, gap, score };
    }
    if (!best) {
      if (!spot) used++;
      continue;
    }
    used++;
    const { x, z, gap } = best;
    taken.push({ x, z, r });
    const nearest = path.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - z) < Math.hypot(a[0] - x, a[1] - z) ? b : a));
    const turn = Math.round(Math.atan2(nearest[0] - x, nearest[1] - z) / RAD + (random() - 0.5) * 50);
    const y = inOrbit ? Number(((spot ? 2.2 : 0.5) + (spot ? 1.2 : 6) * random()).toFixed(1)) : 0;
    rows.push([model, Number(x.toFixed(1)), Number(z.toFixed(1)), size, turn, gap < 9 ? 1 : 0, y]);
  }

  // the longest moment with nothing lit near the middle (the scene standard, as the test measures it)
  const all = [...plan.circles.map((c, i) => ({ c, s: plan.city.stops[i] })).map(({ c, s }) => [s.model, c.x, c.z, s.size, 0, 1, s.y ?? 0] as TourScenery), ...rows].map(
    ([model, x, z, size, , , y]) => {
      const { min, max } = mesh(model);
      return {
        on: x * plan.light[0] + z * plan.light[1] + plan.light[2],
        middle: new THREE.Vector3(x, y + ((max[1] - Math.max(0, min[1])) * size) / 2, z),
        half: (Math.min(max[0] - min[0], max[2] - min[2]) / 2) * size,
      };
    }
  );
  let longest = 0;
  for (const aspect of [393 / 852, 1]) {
    const camera = new THREE.PerspectiveCamera(50, aspect, 0.1, 900);
    let gap = 0;
    for (let t = plan.start; t < TOUR.handOver[0]; t += 0.04) {
      const s = tourShot(plan, t, aspect, false);
      camera.fov = s.fov;
      camera.position.set(...s.pos);
      camera.lookAt(...s.target);
      camera.rotateZ(s.roll * RAD);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      const seen = all.some(({ on, middle, half }) => {
        const far = camera.position.distanceTo(middle);
        if (on >= t || far >= 26 || middle.clone().applyMatrix4(camera.matrixWorldInverse).z >= 0) return false;
        const at = middle.clone().project(camera);
        return Math.abs(at.x) - half / (far * Math.tan((camera.fov * RAD) / 2) * aspect) < 0.38 && Math.abs(at.y) < 0.78;
      });
      gap = seen ? 0 : gap + 0.04;
      longest = Math.max(longest, gap);
    }
  }
  return { rows, gap: longest };
}

if (process.argv.includes('--write')) {
  const tables = CITIES.map(({ kit }, i) => {
    const models = runNow(decodeKitSteps(Uint8Array.from(readFileSync(`src/assets/models/cities/${kit}.mlk`)).buffer, kit));
    let best = layOut(i, models, 7 + i * 13);
    for (let s = 1; s < 10 && best.gap >= 0.25; s++) {
      const next = layOut(i, models, 7 + i * 13 + s * 101);
      if (next.gap < best.gap) best = next;
    }
    console.log(`${kit}: ${best.rows.length} placed, the longest moment with nothing in the middle ${best.gap.toFixed(2)} s`);
    return best.rows;
  });
  let i = 0;
  const text = readFileSync(CITIES_PATH, 'utf8').replace(/ {4}scenery: \[[\s\S]*?\],\n {2}\},/g, () => {
    const rows = tables[i++].map((r) => `      ${JSON.stringify(r).replace(/"/g, "'").replace(/,/g, ', ')},\n`);
    return `    scenery: [\n${rows.join('')}    ],\n  },`;
  });
  writeFileSync(CITIES_PATH, text);
}
