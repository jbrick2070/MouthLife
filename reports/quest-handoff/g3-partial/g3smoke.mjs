// ---- G3: things in the street ----

/** G3: the materials whose programs the session's prewarm must have linked. */
const G3_PROGRAM_MATERIALS = ['quest-prop', 'quest-prop-glow', 'quest-prop-shadow', 'quest-prop-star', 'quest-ambient-motes'];
/**
 * G3.2: each city's landmark seen from its route (a route point about 12 m off with no wall between,
 * worked out from propRoutes.ts and LANDMARKS; heading towards the landmark).
 */
const LANDMARK_POSES = {
  world_1: { x: 28.76, z: 11.94, heading: 1.845 },
  world_2: { x: 17.9, z: 21.25, heading: -3.079 },
  world_3: { x: 24.5, z: 19.5, heading: 0.519 },
  world_4: { x: 12.75, z: 19.6, heading: 0.466 },
  world_5: { x: 14.89, z: 12.89, heading: 1.309 },
};
const LANDMARK_HEAD = { ...CAB_HEAD, pitch: 0.12 };
/** A landmark's own silhouette in each eye (pixels changed by 30+ with only it left out, 480 x 600 per eye). */
const LANDMARK_MIN_PX = 1500;
/** The head for the seal and gate pictures: up at the keystone. */
const GATE_HEAD = { ...CAB_HEAD, pitch: 0.3 };
/** How far in front of a gate's keystone the seal pictures are taken from (metres = units in the cab). */
const GATE_VIEW_M = 8;
/** A bulb counts as drawn where its own pixels change by this much with the bulbs left out; lit where sealing changes them by this much. */
const BULB_SEEN = 60;
const BULB_LIT = 60;
/** A glint or a gate star: pixels changed by this much with the stars left out make its shape. */
const STAR_PX_MIN = 40;
/** A star's box: width over height (a five-point star is 1.05). */
const STAR_ASPECT = [0.85, 1.15];
/** A crumb at 6 m stands at least this many pixels tall (Neon 3's check, at the smoke's eye resolution). */
const CRUMB_MIN_PX = 14;
/** The contact shadow: share of a lamp foot's ring that its shadow darkens (on against off), at two head heights. */
const SHADOW_RING_SHARE = 0.8;
/** Motes per eye: changed pixels with them on against off, moving pixels between two phases, the largest blob across (px). */
const MOTE_PX = { min: 40, max: 600, moving: 30, diameter: 7, changed: 12 };
/** The light pool: C against B lifts the pool's middle by at least this (luminance ratio), and the sides by at most SIDE. */
const POOL_LIFT = { centre: 1.08, side: 1.03 };
/** The ambient change: B against A over the street (luminance ratio). */
const POOL_AMBIENT = [0.84, 0.96];
/** The rebound: at 4, 13 and 20 m off-axis, the ratio C/A may rise with distance by at most this. */
const POOL_REBOUND_SLACK = 0.02;
/** The quieter dense plaque: dirty plaque's luminance drops this much (ratio off against on). */
const QUIET_DROP = [0.03, 0.2];
/**
 * The far mounds' screen-door checker energy (the mean absolute horizontal second difference of the
 * mounds' own luminance change) in the far kerb band, measured with this smoke at the G2 head (6319cff,
 * the discard dither), per identified mound. G3's sink must take more than 80% off it.
 */
const G2_MOUND_CHECKER = null;
const MOUND_CHECKER_DROP = 0.8;

/** The pixels of a rect changed by at least `min` between two pictures, as a mask over the picture. */
function changeMask(A, B, r, min) {
  const m = new Uint8Array(A.w * A.h);
  let n = 0;
  eachPx(A, r, (x, y, i) => {
    if (pxChange(A, B, i) >= min) {
      m[y * A.w + x] = 1;
      n++;
    }
  });
  return { m, n, w: A.w, h: A.h };
}

/** Four-connected blobs of a mask: each blob's pixel count, bounds and centroid. */
function blobsOf(mask) {
  const { m, w, h } = mask;
  const seen = new Uint8Array(w * h);
  const out = [];
  for (let k = 0; k < w * h; k++) {
    if (!m[k] || seen[k]) continue;
    const stack = [k];
    seen[k] = 1;
    const b = { n: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, cx: 0, cy: 0 };
    while (stack.length) {
      const q = stack.pop();
      const x = q % w;
      const y = (q - x) / w;
      b.n++;
      b.cx += x;
      b.cy += y;
      b.x0 = Math.min(b.x0, x);
      b.y0 = Math.min(b.y0, y);
      b.x1 = Math.max(b.x1, x + 1);
      b.y1 = Math.max(b.y1, y + 1);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nk = ny * w + nx;
        if (m[nk] && !seen[nk]) {
          seen[nk] = 1;
          stack.push(nk);
        }
      }
    }
    b.cx /= b.n;
    b.cy /= b.n;
    out.push(b);
  }
  return out;
}

/**
 * A star's shape from its mask round a point: the blob nearest `p`, its box's aspect, and its tips: the
 * peaks of its outline's radius about its centroid (5-degree bins, smoothed), each well above the
 * notches' level and at least 40 degrees from the next.
 */
function starShape(mask, p) {
  const all = blobsOf(mask).filter((b) => b.n >= 12);
  if (!all.length) return { found: false, tips: 0, aspect: 0, n: 0, radius: 0 };
  const b = all.reduce((a, c) => (Math.hypot(c.cx - p.x, c.cy - p.y) < Math.hypot(a.cx - p.x, a.cy - p.y) ? c : a));
  const bins = new Array(72).fill(0);
  for (let y = b.y0; y < b.y1; y++) {
    for (let x = b.x0; x < b.x1; x++) {
      if (!mask.m[y * mask.w + x]) continue;
      const dx = x + 0.5 - b.cx - 0.5;
      const dy = y + 0.5 - b.cy - 0.5;
      const r = Math.hypot(dx, dy);
      const k = Math.floor(((Math.atan2(dy, dx) / (2 * Math.PI)) * 72 + 72) % 72);
      bins[k] = Math.max(bins[k], r);
    }
  }
  const s = bins.map((_, k) => (bins[(k + 71) % 72] + 2 * bins[k] + bins[(k + 1) % 72]) / 4);
  const hi = Math.max(...s);
  const lo = Math.min(...s);
  const level = lo + (hi - lo) * 0.55;
  const peaks = [];
  for (let k = 0; k < 72; k++) {
    if (s[k] < level) continue;
    let top = true;
    for (let d = 1; d <= 3 && top; d++) if (s[(k + d) % 72] > s[k] || s[(k + 72 - d) % 72] > s[k]) top = false;
    if (top && !peaks.some((q) => Math.min(Math.abs(q - k), 72 - Math.abs(q - k)) < 8)) peaks.push(k);
  }
  return { found: true, tips: peaks.length, aspect: (b.x1 - b.x0) / Math.max(1, b.y1 - b.y0), n: b.n, radius: hi, depth: hi > 0 ? lo / hi : 1, box: { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 } };
}

/** The half of a stereo picture an eye fills. */
const eyeHalf = (img, eye) => ({ x0: eye * (img.w / 2), y0: 0, x1: (eye + 1) * (img.w / 2), y1: img.h });

/** Mean luminance over a pixel box. */
function lumIn(img, r) {
  let t = 0;
  let n = 0;
  eachPx(img, r, (_x, _y, i) => {
    t += lumAt(img, i);
    n++;
  });
  return n ? t / n : 0;
}

/** A small ground box (cartridge points round x, z, half-size `half` units) as a mono pixel box, with whether the cab stands in front of its middle. */
async function groundBox(page, x, z, half = 0.3) {
  const pts = [];
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push(await surface(page, x + dx * half, z + dz * half, 0.01));
  const mid = await surface(page, x, z, 0.01);
  const b = await eyeBox(page, pts);
  const [hit] = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), [mid]);
  return { ...b, hidden: !!(hit && hit.gap > 0.05), name: hit?.name ?? null };
}

const propState = (page) => q2(page, () => window.__MOUTHLIFE_QUEST__.propState);
const layerOn = (page, name, on) => q2(page, ({ name, on }) => window.__MOUTHLIFE_QUEST__.hideLayer(name, !on), { name, on });
/** The street's moving and G3 extras left out (or back), so a picture pair isolates the layer under test. */
async function quietStreet(page, quiet, keep = []) {
  for (const name of ['sparks', 'g3Motes', 'g3Stars', 'g3KerbHalos', 'cabHalos']) if (!keep.includes(name)) await layerOn(page, name, !quiet);
}

/** Pins the render clock at `sec` (sim and effects held) and draws a few frames. */
async function pinClock(page, sec) {
  await q2(page, (sec) => {
    const q = window.__MOUTHLIFE_QUEST__;
    q.holdSim(true);
    q.holdVisuals(true);
    q.pinVisualClock(sec);
  }, sec);
  await xrFrames(page, 4);
}

/**
 * G3's checks (the cab, normal motion): props placed and drawn, each landmark's own silhouette in both
 * eyes, the seal's bulbs, gate stars and glints, a crumb's pop and its glints, the contact shadows, the
 * crumbs' size, the light pool's A/B/C renders, the quieter dense plaque, the far mounds' sink, the
 * motes, Reduce Motion and the table.
 */
async function g3Checks(page, label) {
  // ---- Placed and drawn ----
  await freshCity(page, 'world_1');
  const s0 = await propState(page);
  check(
    `${label}: Toronto's street props are placed and drawn in the cab: at least 12 objects in the static batch (lamps, gates, the landmark), the bulbs, crumbs on dirty ground and their shadows`,
    !!s0 && s0.shown && s0.objects.length >= 12 && s0.lamps.length >= 6 && s0.gates.length >= 1 && !!s0.landmark && s0.draws.batch.visible && s0.draws.bulbs.count === s0.lamps.length && s0.crumbs.length > 0 && s0.draws.shadows.count > 0,
    s0 ? `${s0.objects.length} objects (${s0.lamps.length} lamps, ${s0.gates.length} gates, landmark ${s0.landmark?.asset}), batch ${s0.batchTriangles} triangles, ${s0.crumbs.length} crumbs drawn of ${s0.placedCrumbs}, ${s0.draws.shadows.count} shadows` : 'no prop state',
  );
  const omitted = await q2(page, (id) => {
    const q = window.__MOUTHLIFE_QUEST__;
    const before = q.propState.batchTriangles;
    q.omitProp(id);
    const after = q.propState.batchTriangles;
    q.omitProp(null);
    return { before, after, back: q.propState.batchTriangles };
  }, s0.objects[0].id);
  check(`${label}: omitting one placed object takes exactly its triangles out of the submitted batch, and they come back`, omitted.before - omitted.after === s0.objects[0].triangles && omitted.back === omitted.before, JSON.stringify({ ...omitted, own: s0.objects[0].triangles }));

  // ---- Each landmark: its own silhouette in both eyes, only it left out ----
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = true;
  });
  const lmNotes = [];
  let lmOk = 0;
  for (const [city, pose] of Object.entries(LANDMARK_POSES)) {
    await freshCity(page, city);
    await pinnedAtClock(page, LANDMARK_HEAD, pose);
    await quietStreet(page, true);
    const st = await propState(page);
    const lm = st?.landmark;
    if (!lm) {
      lmNotes.push(`${city}: no landmark`);
      continue;
    }
    const on = await shotAfter(page, `g3-landmark-${city}-on`);
    const off = await shotAfter(page, `g3-landmark-${city}-left-out`, (hover) => (hover ? window.__MOUTHLIFE_QUEST__.hideLayer('g3Hover', true) : window.__MOUTHLIFE_QUEST__.omitProp('landmark')), lm.hover);
    const others = await propState(page);
    await q2(page, (hover) => (hover ? window.__MOUTHLIFE_QUEST__.hideLayer('g3Hover', false) : window.__MOUTHLIFE_QUEST__.omitProp(null)), lm.hover);
    await quietStreet(page, false);
    await unpin(page);
    const px = [0, 1].map((e) => diffIn(on, off, eyeHalf(on, e), 30).count);
    // Only the landmark left the batch: the rest submit what they did.
    const onlyIt = lm.hover ? others.batchTriangles === st.batchTriangles : st.batchTriangles - others.batchTriangles === st.objects.find((o) => o.id === 'landmark').triangles;
    if (px.every((n) => n >= LANDMARK_MIN_PX) && onlyIt) lmOk++;
    lmNotes.push(`${city} ${lm.asset}${lm.hover ? ' (hovering)' : ''}: L ${px[0]} px, R ${px[1]} px${onlyIt ? '' : ', OTHERS CHANGED'}`);
  }
  await q2(page, () => {
    window.__MOUTHLIFE_IWER__.stereoEnabled = false;
  });
  check(`${label}: each city's landmark, seen from its route with only it left out, covers at least ${LANDMARK_MIN_PX} px in each eye`, lmOk === Object.keys(LANDMARK_POSES).length, lmNotes.join('; '));
  {
    await freshCity(page, 'future_city');
    const st = await propState(page);
    check(`${label}: the no-art city has its 16 pylons (one gold, with its finial star) and no landmark`, !!st && st.pylons.length === 16 && st.pylons.filter((p) => p.gold).length === 1 && !st.landmark && st.stars.some((s) => s.group === 'finial'), st ? `${st.pylons.length} pylons, ${st.pylons.filter((p) => p.gold).length} gold, landmark ${st.landmark}, finial ${st.stars.filter((s) => s.group === 'finial').length}` : 'none');
  }

  // ---- The seal: bulbs by district, the earned gate's star, glints lamp to lamp ----
  await sealChecks(page, label);
  // ---- A crumb's pop ----
  await crumbChecks(page, label);
  // ---- The light pool ----
  await poolChecks(page, label);
  // ---- Quieter dense plaque, the far mounds' sink ----
  await plaqueChecks(page, label);
  await moundSinkChecks(page, label);
  // ---- Motes ----
  await moteChecks(page, label);
  // ---- Reduce Motion ----
  await g3StillChecks(page, label);
  await freshCity(page, 'world_1');
}

/** The gate whose keystone the seal pictures look at, and the pose in front of it (`side`: 'front' or 'rear'). */
function gatePose(g, side) {
  const star = g[side];
  const n = Math.hypot(star.normal.x, star.normal.z) || 1;
  const from = { x: star.centre.x + (star.normal.x / n) * GATE_VIEW_M, z: star.centre.z + (star.normal.z / n) * GATE_VIEW_M };
  return { ...from, heading: heading(from, star.centre) };
}

async function sealChecks(page, label) {
  await freshCity(page, 'world_1');
  const st = await propState(page);
  const gate = st.gates[0];
  const d = gate.district;
  const control = st.lamps.find((l) => l.district !== d)?.district ?? -1;
  const T = G2_CLOCK;
  const pose = gatePose(gate, 'front');
  await pinnedAtClock(page, GATE_HEAD, pose, T);
  await quietStreet(page, true);
  const before = await shotAfter(page, 'g3-seal-before');
  // Sealed at T (the stage takes the seal's start from the render clock), pictured 5 s on: every lamp lit, the glints gone.
  await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, true), d);
  await xrFrames(page, 3);
  await pinClock(page, T + 5);
  const lit = await shotAfter(page, 'g3-seal-lit');
  const noBulbs = await shotAfter(page, 'g3-seal-lit-no-bulbs', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Bulbs', true));
  await layerOn(page, 'g3Bulbs', true);
  await layerOn(page, 'g3Stars', true);
  const withStars = await shotAfter(page, 'g3-seal-lit-stars');
  const sLit = await propState(page);
  // Lamps in view (the mono eye), unhidden.
  const px = await eyePx(page, sLit.lamps.map((l) => l.bulb));
  const hits = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), sLit.lamps.map((l) => l.bulb));
  const seen = sLit.lamps.map((l, i) => ({ l, p: px[i], hidden: !!(hits[i] && hits[i].gap > 0.05 && !String(hits[i].name).startsWith('quest-prop')) })).filter((x) => x.p.inView && !x.hidden);
  const rows = seen.map(({ l, p }) => ({ id: l.id, district: l.district, lit: l.lit, own: nearChange(lit, noBulbs, p), change: nearChange(lit, before, p) }));
  const sealed = rows.filter((r) => r.district === d);
  const ctl = rows.filter((r) => r.district !== d);
  check(
    `${label}: sealing district ${d} lights its bulbs in view (each drawn, changing by ${BULB_LIT}+), while a control district's bulbs in view stay dim (drawn, unchanged)`,
    sealed.length >= 2 && ctl.length >= 1 && rows.every((r) => r.own >= BULB_SEEN) && sealed.every((r) => r.lit && r.change >= BULB_LIT) && ctl.every((r) => !r.lit && r.change <= 6),
    `control district ${control}; ` + rows.map((r) => `${r.id} (d${r.district}${r.lit ? ', lit' : ''}): own ${r.own}, sealed change ${r.change}`).join('; '),
  );
  // The earned gate's star: five tips on its projected keystone, only after the seal, only on that gate.
  const keystone = (await eyePx(page, [gate.front.centre]))[0];
  const starMask = changeMask(withStars, lit, box(keystone, 40), STAR_PX_MIN);
  const shape = starShape(starMask, keystone);
  const beforeStars = st.stars.filter((s) => s.group === 'gate').length;
  const gateStars = sLit.stars.filter((s) => s.group === 'gate');
  const preMask = changeMask(withStars, before, box(keystone, 40), STAR_PX_MIN);
  check(
    `${label}: after the seal (only then) the earned gate's keystone shows a five-point star, front and rear, and no other gate gains one`,
    beforeStars === 0 && gateStars.length === 2 && gateStars.every((s) => s.owner.startsWith(`${gate.id}:`)) && shape.found && shape.tips === 5 && shape.aspect >= STAR_ASPECT[0] && shape.aspect <= STAR_ASPECT[1] && preMask.n > 0,
    `gate stars before ${beforeStars}, after ${gateStars.map((s) => s.owner).join(', ')}; keystone at (${keystone.x.toFixed(0)},${keystone.y.toFixed(0)}): ${shape.tips} tips, aspect ${shape.aspect.toFixed(2)}, ${shape.n} px, notch/tip ${shape.depth?.toFixed(2)}`,
  );
  // From behind, the rear star reads as five tips too.
  const rear = gatePose(gate, 'rear');
  await seatAt(page, rear.x, rear.z, rear.heading);
  await xrFrames(page, 3);
  const rOn = await shotAfter(page, 'g3-seal-rear-stars');
  const rOff = await shotAfter(page, 'g3-seal-rear-no-stars', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
  const rk = (await eyePx(page, [gate.rear.centre]))[0];
  const rShape = starShape(changeMask(rOn, rOff, box(rk, 40), STAR_PX_MIN), rk);
  check(`${label}: from the gate's other side the keystone star reads as five tips`, rShape.found && rShape.tips === 5, `${rShape.tips} tips, aspect ${rShape.aspect.toFixed(2)}, ${rShape.n} px`);
  // The kerb halos: the lit bulbs' halos in the cab's halo batch (on against off, near a lit bulb).
  await seatAt(page, pose.x, pose.z, pose.heading);
  await layerOn(page, 'g3KerbHalos', true);
  await layerOn(page, 'cabHalos', true);
  const hOn = await shotAfter(page, 'g3-seal-halos-on');
  const kerbHalos = (await propState(page)).kerbHalos;
  const hOff = await shotAfter(page, 'g3-seal-halos-off', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3KerbHalos', true));
  const haloPx = sealed.length ? diffIn(hOn, hOff, box((await eyePx(page, [sLit.lamps.find((l) => l.id === sealed[0].id).bulb]))[0], 30), 20).count : 0;
  check(`${label}: the lit bulbs carry small halos in the cab's halo batch (no draw of their own)`, kerbHalos > 0 && haloPx >= 20, `${kerbHalos} kerb halos; ${haloPx} px changed round the first lit bulb`);
  await quietStreet(page, true);

  // Glints lamp to lamp: a fresh seal of the same district, pinned at successive moments after its start.
  await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, false), d);
  await pinClock(page, T + 10);
  await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, true), d);
  await pinClock(page, T + 20);
  await layerOn(page, 'g3Stars', true);
  const runs = [];
  for (const k of [0, 1, 2]) {
    await pinClock(page, T + 20 + k * 0.15 + 0.1);
    const ps = await propState(page);
    const glints = ps.stars.filter((s) => s.group === 'glint');
    const newest = glints.reduce((a, b) => (!a || b.birthSec > a.birthSec ? b : a), null);
    if (!newest) {
      runs.push({ k, owner: null });
      continue;
    }
    const p = (await eyePx(page, [newest]))[0];
    const on = await shotAfter(page, `g3-seal-glint-${k}`);
    const off = await shotAfter(page, `g3-seal-glint-${k}-off`, () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
    await layerOn(page, 'g3Stars', true);
    const lamp = ps.lamps.find((l) => l.id === newest.owner);
    runs.push({ k, owner: newest.owner, district: lamp?.district, inView: p.inView, px: p.inView ? changeMask(on, off, box(p, 30), STAR_PX_MIN).n : 0 });
  }
  const owners = runs.map((r) => r.owner);
  check(
    `${label}: the seal's glints run lamp to lamp: at 0.1, 0.25 and 0.4 s the newest glint stands at a different lamp of the sealed district, drawn where it is`,
    runs.every((r) => r.owner && r.district === d) && new Set(owners).size === 3 && runs.filter((r) => r.inView).every((r) => r.px >= 20) && runs.some((r) => r.inView),
    runs.map((r) => `${r.k}: ${r.owner ?? 'none'} (d${r.district}) ${r.inView ? `${r.px} px` : 'out of view'}`).join('; '),
  );
  await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, false), d);
  await quietStreet(page, false);
  await layerOn(page, 'g3Stars', true);
  await unpin(page);
}

async function crumbChecks(page, label) {
  await freshCity(page, 'world_1');
  // The drawn crumb nearest the start; the seat 4 m from it, looking at it.
  const st = await propState(page);
  const near = st.crumbs.slice().sort((a, b) => flatDist(a, TORONTO_START) - flatDist(b, TORONTO_START));
  let pick = null;
  for (const c of near.slice(0, 8)) {
    for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2, Math.PI / 4, -Math.PI / 4, (3 * Math.PI) / 4, (-3 * Math.PI) / 4]) {
      const from = { x: c.x + Math.cos(a) * 4, z: c.z + Math.sin(a) * 4 };
      await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.35 }, { ...from, heading: heading(from, c) });
      const p = (await eyePx(page, [c]))[0];
      const [hit] = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), [{ x: c.x, y: c.y + 0.1, z: c.z }]);
      const still = (await propState(page)).crumbs.some((x) => x.id === c.id);
      if (p.inView && still && !(hit && hit.gap > 0.05 && !String(hit.name).startsWith('quest-prop'))) {
        pick = { c, from };
        break;
      }
    }
    if (pick) break;
  }
  if (!pick) {
    check(`${label}: a dirty crumb near the start can be seen from 4 m`, false, `${st.crumbs.length} crumbs drawn`);
    await unpin(page);
    return;
  }
  const { c } = pick;
  const T = G2_CLOCK;
  await quietStreet(page, true);
  await layerOn(page, 'g3Stars', true);
  const pops0 = (await propState(page)).crumbPops;
  const shown = await shotAfter(page, 'g3-crumb-before');
  // The real clean threshold: the cell wiped, the frame at T sees it clean and pops it.
  await q2(page, (cell) => window.__MOUTHLIFE_QUEST__.setCellDensity(cell, 0), c.cell);
  await xrFrames(page, 2);
  const sPop = await propState(page);
  const popped = sPop.crumbPops - pops0;
  const glints = sPop.stars.filter((s) => s.group === 'glint' && s.owner === c.id);
  await pinClock(page, T + 0.1);
  const at01 = await shotAfter(page, 'g3-crumb-pop-0.1s');
  const at01off = await shotAfter(page, 'g3-crumb-pop-0.1s-no-stars', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
  await layerOn(page, 'g3Stars', true);
  const g0 = glints[0];
  const gp = g0 ? (await eyePx(page, [g0]))[0] : { x: 0, y: 0, inView: false };
  const shape = g0 ? starShape(changeMask(at01, at01off, box(gp, 30), STAR_PX_MIN), gp) : { found: false, tips: 0, aspect: 0, n: 0 };
  await pinClock(page, T + 0.6);
  const s06 = await propState(page);
  const at06 = await shotAfter(page, 'g3-crumb-pop-0.6s');
  const at06off = await shotAfter(page, 'g3-crumb-pop-0.6s-no-stars', () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
  await layerOn(page, 'g3Stars', true);
  const left06 = s06.stars.filter((s) => s.group === 'glint' && s.owner === c.id).length;
  const gone = diffIn(at06, at06off, box(gp, 30), STAR_PX_MIN).count;
  const crumbGone = !s06.crumbs.some((x) => x.id === c.id) && diffIn(shown, at06off, box((await eyePx(page, [c]))[0], 12), 30).count > 0;
  check(
    `${label}: a dirty crumb scrubbed through the real clean threshold pops once at its cell, and goes`,
    popped === 1 && crumbGone && glints.length >= 1,
    `pops ${popped}; crumb ${c.id} on cell ${c.cell} gone ${crumbGone}; ${glints.length} glints on it`,
  );
  check(
    `${label}: the crumb's glint is a camera-facing five-point star at +0.1 s (box ${STAR_ASPECT[0]}-${STAR_ASPECT[1]} wide over tall, five tips) and gone by +0.6 s`,
    gp.inView && shape.found && shape.tips === 5 && shape.aspect >= STAR_ASPECT[0] && shape.aspect <= STAR_ASPECT[1] && left06 === 0 && gone === 0,
    `at (${gp.x.toFixed(0)},${gp.y.toFixed(0)}): ${shape.tips} tips, aspect ${shape.aspect.toFixed(2)}, ${shape.n} px, outer ${shape.radius?.toFixed(1)} px; at 0.6 s ${left06} glints, ${gone} px`,
  );
  // Range exit: a drawn crumb's cell wiped in the same frame the cab leaves its range: no pop.
  const st2 = await propState(page);
  const other = st2.crumbs.find((x) => x.id !== c.id);
  const pops1 = st2.crumbPops;
  if (other) {
    await q2(page, ({ cell }) => {
      const q = window.__MOUTHLIFE_QUEST__;
      q.setCellDensity(cell, 0);
      q.placeCab(60, 16, 0);
    }, { cell: other.cell });
    await xrFrames(page, 4);
  }
  const pops2 = (await propState(page)).crumbPops;
  // City replacement: crumbs drawn, the city changed: no pop.
  await freshCity(page, 'world_1');
  await seatAt(page, TORONTO_START.x, TORONTO_START.z, 0);
  const drawn = (await propState(page)).crumbs.length;
  const pops3 = (await propState(page)).crumbPops;
  await pickCity(page, 'world_3');
  await until(async () => (await q2(page, () => window.__MOUTHLIFE_QUEST__.cityId)) === 'world_3', 5000);
  await xrFrames(page, 8);
  const pops4 = (await propState(page)).crumbPops;
  check(`${label}: leaving a crumb's range as it is cleaned, and replacing the city, pop nothing`, !!other && pops2 === pops1 && drawn > 0 && pops4 === pops3, `range exit ${pops1} -> ${pops2}; city change with ${drawn} crumbs drawn ${pops3} -> ${pops4}`);

  // Crumb size: a drawn crumb 6 m ahead, its own pixels (crumbs on against off).
  await freshCity(page, 'world_1');
  const st3 = await propState(page);
  const sizes = [];
  for (const k of st3.crumbs.slice(0, 6)) {
    const from = { x: k.x - 6, z: k.z };
    await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.15 }, { ...from, heading: 0 });
    if (!(await propState(page)).crumbs.some((x) => x.id === k.id)) continue;
    const p = (await eyePx(page, [k]))[0];
    if (!p.inView) continue;
    const on = await shotAfter(page, `g3-crumb-6m-${k.id}`);
    const off = await shotAfter(page, `g3-crumb-6m-${k.id}-off`, () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Crumbs', true));
    await layerOn(page, 'g3Crumbs', true);
    const b = blobsOf(changeMask(on, off, box(p, 30), 30)).sort((a, q) => q.n - a.n)[0];
    if (b) sizes.push({ id: k.id, kind: k.kind, h: b.y1 - b.y0, w: b.x1 - b.x0 });
    if (sizes.length >= 3) break;
  }
  await unpin(page);
  check(`${label}: a crumb 6 m away stands at least ${CRUMB_MIN_PX} px tall`, sizes.length >= 2 && sizes.every((s) => s.h >= CRUMB_MIN_PX), sizes.map((s) => `${s.id} (${s.kind}) ${s.w} x ${s.h} px`).join('; ') || 'none measured');

  // Contact shadows: the ring round a lamp's foot is darker with them, at two head heights (no z-fighting: every ring pixel darker, both times).
  const lamp = st3.lamps.slice().sort((a, b) => flatDist(a.bulb, TORONTO_START) - flatDist(b.bulb, TORONTO_START))[0];
  const shares = [];
  for (const [n, h] of [['seat', { ...CAB_HEAD, pitch: -0.3 }], ['raised', { ...CAB_HEAD, y: CAB_HEAD.y + 0.07, pitch: -0.3 }]]) {
    const from = { x: lamp.bulb.x - 4, z: lamp.bulb.z };
    await pinnedAtClock(page, h, { ...from, heading: 0 });
    await quietStreet(page, true);
    const on = await shotAfter(page, `g3-shadow-${n}-on`);
    const off = await shotAfter(page, `g3-shadow-${n}-off`, () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Shadows', true));
    await layerOn(page, 'g3Shadows', true);
    // The ring: ground points 0.32-0.45 m out from the foot, all round (the pole itself excluded).
    const ring = [];
    for (let a = 0; a < 16; a++) for (const r of [0.32, 0.4]) ring.push(await surface(page, lamp.bulb.x + Math.cos((a * Math.PI) / 8) * r, lamp.bulb.z + Math.sin((a * Math.PI) / 8) * r, 0.005));
    const rp = (await eyePx(page, ring)).filter((p) => p.inView);
    const hits = await q2(page, (pts) => window.__MOUTHLIFE_QUEST__.xrFirstHit(pts, 0), ring);
    let darker = 0;
    let n2 = 0;
    rp.forEach((p, i) => {
      if (hits[i] && hits[i].gap > 0.05) return;
      const k = (Math.floor(p.y) * on.w + Math.floor(p.x)) * 4;
      n2++;
      if (lumAt(on, k) < lumAt(off, k) - 1) darker++;
    });
    shares.push({ n, share: n2 ? darker / n2 : 0, n2 });
  }
  await quietStreet(page, false);
  await unpin(page);
  check(`${label}: a lamp's contact shadow darkens the ring round its foot (at least ${SHADOW_RING_SHARE * 100}% of ring pixels, at two head heights, so no z-fighting)`, shares.every((s) => s.n2 >= 10 && s.share >= SHADOW_RING_SHARE), shares.map((s) => `${s.n}: ${(s.share * 100).toFixed(0)}% of ${s.n2}`).join('; '));
}

/** The pool's three renders A ('g2'), B ('ambient') and C ('pool') at one frozen pose. */
async function poolRenders(page, name) {
  const out = {};
  for (const look of ['g2', 'ambient', 'pool']) out[look] = await shotAfter(page, `g3-pool-${name}-${look}`, (look) => window.__MOUTHLIFE_QUEST__.lightPoolLook(look), look);
  return out;
}

async function poolChecks(page, label) {
  await freshCity(page, 'world_1');
  const grid = await q2(page, () => window.__MOUTHLIFE_QUEST__.densityGrid());
  const paintable = (x, z) => x >= 0 && z >= 0 && x < grid.gridW * grid.cellSize && z < grid.gridH * grid.cellSize && grid.paintable[Math.floor(z / grid.cellSize) * grid.gridW + Math.floor(x / grid.cellSize)] === 1;
  const seat = { x: TORONTO_START.x, z: TORONTO_START.z, heading: 0 };
  const head = { ...CAB_HEAD, pitch: -0.45 };
  const at = (h, d, l) => ({ x: seat.x + Math.cos(h) * d - Math.sin(h) * l, z: seat.z + Math.sin(h) * d + Math.cos(h) * l });
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(true));
  await pinnedAtClock(page, head, seat);
  await quietStreet(page, true);
  for (const n of ['g3Crumbs', 'g3Shadows', 'g3Batch', 'g3Bulbs', 'tufts']) await layerOn(page, n, false);
  const r0 = await poolRenders(page, 'east');
  const centre = await groundBox(page, ...Object.values(at(0, 3.5, 0)));
  const sides = [await groundBox(page, ...Object.values(at(0, 3.5, 2.6))), await groundBox(page, ...Object.values(at(0, 3.5, -2.6)))];
  const ratio = (A, B, r) => lumIn(A, r) / Math.max(1, lumIn(B, r));
  const cLift = ratio(r0.pool, r0.ambient, centre);
  const sLift = sides.map((s) => ratio(r0.pool, r0.ambient, s));
  check(
    `${label}: the light pool (C against B, wiped enamel): its middle 3.5 m ahead lifts by ${POOL_LIFT.centre}x or more, the sides 2.6 m out by ${POOL_LIFT.side}x at most`,
    !centre.hidden && sides.every((s) => !s.hidden) && cLift >= POOL_LIFT.centre && sLift.every((v) => v <= POOL_LIFT.side),
    `centre ${cLift.toFixed(3)}${centre.hidden ? ' (HIDDEN by ' + centre.name + ')' : ''}; sides ${sLift.map((v) => v.toFixed(3)).join(', ')}${sides.some((s) => s.hidden) ? ' (a side HIDDEN)' : ''}`,
  );
  // A against B: the ambient change (cooler, about 10% dimmer) across the street, the boom's lift gone.
  const wide = { x0: 0, y0: VIEWPORT.height * 0.55, x1: VIEWPORT.width, y1: VIEWPORT.height };
  const amb = ratio(r0.ambient, r0.g2, sides[0]);
  const mA = meanIn(r0.g2, sides[0]);
  const mB = meanIn(r0.ambient, sides[0]);
  const coolerB = mB[2] / Math.max(1, mB[0]) > mA[2] / Math.max(1, mA[0]);
  const ab = diffIn(r0.g2, r0.ambient, wide, 6).count;
  check(`${label}: B against A: the cab street is ${POOL_AMBIENT[0]}-${POOL_AMBIENT[1]} as bright off the pool and cooler (blue over red up), and differs across the street`, amb >= POOL_AMBIENT[0] && amb <= POOL_AMBIENT[1] && coolerB && ab > 1000, `side ratio ${amb.toFixed(3)}; blue/red ${(mA[2] / mA[0]).toFixed(3)} -> ${(mB[2] / mB[0]).toFixed(3)}; ${ab} px changed by 6+ below the horizon`);
  // A 90-degree snap with the boom fixed: the cab turned south, the probe (and its boom headlamp) still facing east.
  await q2(page, ({ x, z }) => {
    const q = window.__MOUTHLIFE_QUEST__;
    q.placeCab(x, z, Math.PI / 2);
    q.placeProbe(x, z, 0);
  }, seat);
  await xrFrames(page, 4);
  const facing = (await sim(page)).probe.facing;
  const r1 = await poolRenders(page, 'snapped');
  const newC = await groundBox(page, ...Object.values(at(Math.PI / 2, 3.5, 0)));
  const nLift = ratio(r1.pool, r1.ambient, newC);
  const oldC = await groundBox(page, ...Object.values(at(0, 3.5, 0)));
  const oLift = oldC.inView ? ratio(r1.pool, r1.ambient, oldC) : 1;
  check(
    `${label}: after a 90-degree snap with the boom fixed (probe still facing east), the pool follows the cab's seat and heading: its new middle lifts ${POOL_LIFT.centre}x or more, the boom's direction does not`,
    Math.abs(facing) < 1e-6 && !newC.hidden && nLift >= POOL_LIFT.centre && oLift <= POOL_LIFT.side,
    `probe facing ${facing.toFixed(3)}; new middle ${nLift.toFixed(3)}; east box ${oldC.inView ? oLift.toFixed(3) : 'out of view'}`,
  );
  await seatAt(page, seat.x, seat.z, seat.heading);
  // The rebound: off-axis boxes at 4, 13 and 20 m, C over A, wiped and dirty enamel.
  let lateral = null;
  for (const l of [-2, -2.5, -1.5, 2, 2.5, 1.5, -3, 3]) if ([4, 13, 20].every((d) => paintable(at(0, d, l).x, at(0, d, l).z))) {
    lateral = l;
    break;
  }
  await setHead(page, { ...CAB_HEAD, pitch: -0.15 });
  const rebound = [];
  for (const [enamel, cleared] of [['wiped', true], ['dirty', false]]) {
    await q2(page, (c) => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(c), cleared);
    await xrFrames(page, 3);
    const r = await poolRenders(page, `rebound-${enamel}`);
    const vals = [];
    for (const d of [4, 13, 20]) {
      const b = await groundBox(page, ...Object.values(at(0, d, lateral ?? 2)), 0.25);
      vals.push({ d, v: ratio(r.pool, r.g2, b), hidden: b.hidden || !b.inView });
    }
    rebound.push({ enamel, vals });
  }
  check(
    `${label}: no rebound: off-axis at 4, 13 and 20 m, the street's change (C over A) never rises with distance by more than ${POOL_REBOUND_SLACK}, wiped and dirty`,
    lateral !== null && rebound.every((r) => r.vals.every((v) => !v.hidden) && r.vals[1].v <= r.vals[0].v + POOL_REBOUND_SLACK && r.vals[2].v <= r.vals[1].v + POOL_REBOUND_SLACK),
    `lateral ${lateral} m; ` + rebound.map((r) => `${r.enamel}: ${r.vals.map((v) => `${v.d} m ${v.v.toFixed(3)}${v.hidden ? ' HIDDEN' : ''}`).join(', ')}`).join('; '),
  );
  // Detail off keeps the accepted path: the three renders match exactly.
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(true));
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ detail: 0 }));
  await xrFrames(page, 4);
  const r2 = await poolRenders(page, 'detail-off');
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setComfort({ detail: 1 }));
  const offDiff = Math.max(diffIn(r2.g2, r2.pool, wholeOf(r2.g2), 1).max, diffIn(r2.g2, r2.ambient, wholeOf(r2.g2), 1).max);
  check(`${label}: with the cab's detail off the street takes its accepted path: A, B and C are the same picture`, offDiff === 0, `max channel-sum change ${offDiff}`);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.lightPoolLook('pool'));
  for (const n of ['g3Crumbs', 'g3Shadows', 'g3Batch', 'g3Bulbs', 'tufts']) await layerOn(page, n, true);
  await quietStreet(page, false);
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(false));
  await unpin(page);
  // The table: the pool's looks do not reach it.
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'table', 3000);
  await xrFrames(page, 30);
  const rel = await freezeFrame(page);
  const tPool = await shotAfter(page, 'g3-table-pool');
  const tG2 = await shotAfter(page, 'g3-table-g2', () => window.__MOUTHLIFE_QUEST__.lightPoolLook('g2'));
  const tQuiet = await shotAfter(page, 'g3-table-plaque-loud', () => window.__MOUTHLIFE_QUEST__.quietPlaqueLook(false));
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.lightPoolLook('pool');
    window.__MOUTHLIFE_QUEST__.quietPlaqueLook(true);
  });
  const mState = await q2(page, () => window.__MOUTHLIFE_QUEST__.moteState);
  const pState = await propState(page);
  await rel();
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'cab', 3000);
  await xrFrames(page, 10);
  const tDiff = Math.max(diffIn(tPool, tG2, wholeOf(tPool), 1).max, diffIn(tPool, tQuiet, wholeOf(tPool), 1).max);
  check(`${label}: at the table the light pool and the quieter plaque change nothing, and the props and motes are not drawn`, tDiff === 0 && !mState.shown && !pState.shown, `max change ${tDiff}; motes shown ${mState.shown}; props shown ${pState.shown}`);
}

async function plaqueChecks(page, label) {
  // On dirty enamel the quieter plaque darkens full plaque near the seat; on wiped enamel it changes nothing.
  const rows = [];
  for (const city of ['world_1', 'world_5']) {
    await freshCity(page, city);
    const s = await sim(page);
    const seat = city === 'world_1' ? { x: TORONTO_START.x, z: TORONTO_START.z, heading: 0 } : { x: s.probe.x, z: s.probe.z, heading: s.probe.facing };
    await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.4 }, seat);
    await quietStreet(page, true);
    const on = await shotAfter(page, `g3-plaque-${city}-quiet`);
    const off = await shotAfter(page, `g3-plaque-${city}-loud`, () => window.__MOUTHLIFE_QUEST__.quietPlaqueLook(false));
    await q2(page, () => window.__MOUTHLIFE_QUEST__.quietPlaqueLook(true));
    // Full plaque's pixels in the lower half: yellow (red and green well over blue) in the loud picture.
    let lOn = 0;
    let lOff = 0;
    let n = 0;
    eachPx(off, { x0: 0, y0: off.h * 0.5, x1: off.w, y1: off.h }, (_x, _y, i) => {
      if (!isPlaquePx(off, i)) return;
      lOn += lumAt(on, i);
      lOff += lumAt(off, i);
      n++;
    });
    // Colony rims against their surround: the rings' edges (closeUpState) from the seat.
    const rings = (await q2(page, () => window.__MOUTHLIFE_QUEST__.closeUpState)).rings;
    const contrast = { on: [], off: [] };
    for (const ring of rings.slice(0, 6)) {
      const rim = [];
      const out = [];
      for (let a = 0; a < 12; a++) {
        const c = Math.cos((a * Math.PI) / 6);
        const sn = Math.sin((a * Math.PI) / 6);
        rim.push(await surface(page, ring.x + c * ring.radius, ring.z + sn * ring.radius, 0.01));
        out.push(await surface(page, ring.x + c * ring.radius * 1.6, ring.z + sn * ring.radius * 1.6, 0.01));
      }
      const pr = (await eyePx(page, rim)).filter((p) => p.inView);
      const po = (await eyePx(page, out)).filter((p) => p.inView);
      if (pr.length < 6 || po.length < 6) continue;
      for (const [k, img] of [['on', on], ['off', off]]) {
        const m = (ps) => ps.reduce((t, p) => t + lumAt(img, (Math.floor(p.y) * img.w + Math.floor(p.x)) * 4), 0) / ps.length;
        contrast[k].push(Math.abs(m(pr) - m(po)));
      }
    }
    const meanOf = (a) => (a.length ? a.reduce((t, v) => t + v, 0) / a.length : 0);
    rows.push({ city, n, drop: n ? 1 - lOn / lOff : 0, rims: contrast.on.length, cOn: meanOf(contrast.on), cOff: meanOf(contrast.off) });
    await quietStreet(page, false);
    await unpin(page);
  }
  check(
    `${label}: the quieter dense plaque lowers full plaque's brightness near the seat by ${QUIET_DROP[0] * 100}-${QUIET_DROP[1] * 100}% in Toronto and Aurora`,
    rows.every((r) => r.n >= 500 && r.drop >= QUIET_DROP[0] && r.drop <= QUIET_DROP[1]),
    rows.map((r) => `${r.city}: ${(r.drop * 100).toFixed(1)}% over ${r.n} plaque px`).join('; '),
  );
  check(
    `${label}: colony rims stand out more against their surround with the quieter plaque, in Toronto and Aurora`,
    rows.every((r) => r.rims >= 1 && r.cOn > r.cOff),
    rows.map((r) => `${r.city}: ${r.rims} rims, contrast ${r.cOff.toFixed(1)} -> ${r.cOn.toFixed(1)}`).join('; '),
  );
  // Wiped enamel: the quieter plaque changes nothing.
  await freshCity(page, 'world_1');
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(true));
  await pinnedAtClock(page, { ...CAB_HEAD, pitch: -0.4 }, { x: TORONTO_START.x, z: TORONTO_START.z, heading: 0 });
  await quietStreet(page, true);
  const wOn = await shotAfter(page, 'g3-plaque-wiped-quiet');
  const wOff = await shotAfter(page, 'g3-plaque-wiped-loud', () => window.__MOUTHLIFE_QUEST__.quietPlaqueLook(false));
  await q2(page, () => {
    window.__MOUTHLIFE_QUEST__.quietPlaqueLook(true);
    window.__MOUTHLIFE_QUEST__.setPlaqueCleared(false);
  });
  await quietStreet(page, false);
  await unpin(page);
  const wDiff = diffIn(wOn, wOff, wholeOf(wOn), 1).max;
  check(`${label}: on wiped enamel the quieter plaque changes nothing (only the plaque change toggled)`, wDiff === 0, `max change ${wDiff}`);
}

/**
 * The far mounds' checker energy in a far kerb band: the mounds' own luminance change (on against off),
 * its mean absolute horizontal second difference over the band's changed pixels, per mound drawn there.
 * Old hooks only (moundState, hideLayer('mounds')), so the same code measures the G2 head.
 */
async function moundFarEnergy(page, name, pose, head) {
  await pinnedAtClock(page, head, pose);
  const ms = await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState);
  const seat = { x: pose.x, z: pose.z };
  const far = ms.drawn.map((m) => ({ ...m, d: flatDist(m, seat) })).sort((a, b) => b.d - a.d);
  const edge = far[0]?.d ?? 0;
  const band = far.filter((m) => m.d >= edge * 0.8);
  const on = await shotAfter(page, `g3-mounds-${name}-on`);
  const off = await shotAfter(page, `g3-mounds-${name}-off`, () => window.__MOUTHLIFE_QUEST__.hideLayer('mounds', true));
  await q2(page, () => window.__MOUTHLIFE_QUEST__.hideLayer('mounds', false));
  const pts = await Promise.all(band.map((m) => surface(page, m.x, m.z, 0.05)));
  const px = await eyePx(page, pts);
  const per = [];
  band.forEach((m, k) => {
    const p = px[k];
    if (!p.inView) return;
    let e = 0;
    let n = 0;
    eachPx(on, box(p, 6), (x, _y, i) => {
      if (x < 1 || x >= on.w - 1) return;
      const dl = (j) => lumAt(on, j) - lumAt(off, j);
      const c = dl(i);
      if (Math.abs(c) < 2 && Math.abs(dl(i - 4)) < 2 && Math.abs(dl(i + 4)) < 2) return;
      e += Math.abs(2 * c - dl(i - 4) - dl(i + 4));
      n++;
    });
    if (n >= 4) per.push({ cell: m.cell, d: m.d, energy: e / n, n });
  });
  await unpin(page);
  return { name, count: ms.count, edge, band: band.length, per, mean: per.length ? per.reduce((t, v) => t + v.energy, 0) / per.length : 0 };
}

/** The far mound poses: an ordinary edge (Toronto's start, east) and a cap-limited one (256 mounds drawn, looking down the board). */
const MOUND_FAR_POSES = [
  { name: 'ordinary', city: 'world_1', pose: { x: TORONTO_START.x, z: TORONTO_START.z, heading: 0 }, head: { ...CAB_HEAD, pitch: -0.08 } },
  { name: 'cap-limited', city: 'world_1', pose: { x: 32, z: 16, heading: 0 }, head: { ...CAB_HEAD, pitch: -0.08 } },
];

async function moundSinkChecks(page, label) {
  const rows = [];
  for (const m of MOUND_FAR_POSES) {
    await freshCity(page, m.city);
    rows.push({ ...(await moundFarEnergy(page, m.name, m.pose, m.head)), cap: (await q2(page, () => window.__MOUTHLIFE_QUEST__.moundState)).cap });
  }
  for (const r of rows) console.log(`      (${label}: far mounds ${r.name}: ${r.count} drawn (cap ${r.cap}), edge ${r.edge.toFixed(1)} units, ${r.band} in the far band, ${r.per.length} measured, mean checker energy ${r.mean.toFixed(2)}; ${r.per.map((p) => `${p.cell}:${p.energy.toFixed(1)}`).join(' ')})`);
  if (!G2_MOUND_CHECKER) {
    check(`${label}: the far mounds' checker energy is measured at both edges (no G2 baseline recorded yet)`, false, 'G2_MOUND_CHECKER is not set');
    return;
  }
  const notes = [];
  let ok = rows.length === MOUND_FAR_POSES.length && rows[1].count === rows[1].cap;
  for (const r of rows) {
    const g2 = G2_MOUND_CHECKER[r.name];
    // Mounds G2 measured with real checker energy, matched by cell.
    const same = r.per.filter((p) => g2.per.some((q) => q.cell === p.cell));
    const before = same.reduce((t, p) => t + g2.per.find((q) => q.cell === p.cell).energy, 0);
    const after = same.reduce((t, p) => t + p.energy, 0);
    const drop = before > 0 ? 1 - after / before : 0;
    if (!(same.length >= 3 && drop > MOUND_CHECKER_DROP && r.count === g2.count)) ok = false;
    notes.push(`${r.name}: ${same.length} mounds matched, energy ${before.toFixed(1)} -> ${after.toFixed(1)} (${(drop * 100).toFixed(0)}% off), mounds ${g2.count} -> ${r.count}`);
  }
  check(`${label}: the far mounds sink instead of dithering: the screen-door checker energy of the same far mounds drops by more than ${MOUND_CHECKER_DROP * 100}% against G2, at an ordinary and a cap-limited edge, the mound counts unchanged`, ok, notes.join('; '));
}

async function moteChecks(page, label) {
  await freshCity(page, 'world_1');
  const seat = { x: TORONTO_START.x, z: TORONTO_START.z, heading: 0 };
  const phase = async (sec, k) => {
    await pinnedAtClock(page, CAB_HEAD, seat, sec);
    await layerOn(page, 'sparks', false);
    const ms = await q2(page, () => window.__MOUTHLIFE_QUEST__.moteState);
    const on = await shotAfter(page, `g3-motes-${k}-on`);
    const off = await shotAfter(page, `g3-motes-${k}-off`, () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Motes', true));
    await layerOn(page, 'g3Motes', true);
    await layerOn(page, 'sparks', true);
    return { ms, mask: changeMask(on, off, wholeOf(on), MOTE_PX.changed) };
  };
  const a = await phase(G2_CLOCK, 'a');
  const b = await phase(G2_CLOCK + 1.5, 'b');
  let moving = 0;
  for (let k = 0; k < a.mask.m.length; k++) if (a.mask.m[k] !== b.mask.m[k]) moving++;
  const widest = Math.max(0, ...[a, b].flatMap((p) => blobsOf(p.mask).map((x) => Math.max(x.x1 - x.x0, x.y1 - x.y0))));
  check(
    `${label}: motes in the cab, at the smoke's eye resolution: ${MOTE_PX.min}-${MOTE_PX.max} pixels changed by them, ${MOTE_PX.moving}+ moving between two pinned phases, none wider than ${MOTE_PX.diameter} px`,
    a.ms.shown && [a, b].every((p) => p.mask.n >= MOTE_PX.min && p.mask.n <= MOTE_PX.max) && moving >= MOTE_PX.moving && widest <= MOTE_PX.diameter,
    `${a.ms.points.length} motes live (cap ${a.ms.cap}); changed ${a.mask.n} and ${b.mask.n} px; moving ${moving} px; widest blob ${widest} px`,
  );
  // Fresh-clean bubbles stay inside the cap: a crumb popped, the motes counted.
  const st = await propState(page);
  const c = st.crumbs[0];
  if (c) {
    await q2(page, (cell) => window.__MOUTHLIFE_QUEST__.setCellDensity(cell, 0), c.cell);
    await xrFrames(page, 2);
  }
  const ms = await q2(page, () => window.__MOUTHLIFE_QUEST__.moteState);
  const bubbles = ms.points.filter((p) => p.kind === 'bubble').length;
  check(`${label}: a fresh clean adds bubbles, and motes and bubbles together stay inside the ${ms.cap}-point cap`, !!c && bubbles > 0 && ms.points.length <= ms.cap, `${bubbles} bubbles, ${ms.points.length} points`);
  await unpin(page);
}

/** Reduce Motion: the cab entered from the table under it; the seal static (bulbs lit, gate star shown, no glints), no motes. */
async function g3StillChecks(page, label) {
  await freshCity(page, 'world_1');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  try {
    await press(page, 'left', 'y-button');
    await until(async () => (await cabState(page)).view === 'table', 3000);
    await xrFrames(page, 10);
    await press(page, 'left', 'y-button');
    const inCab = await until(async () => (await cabState(page)).view === 'cab', 3000);
    await xrFrames(page, 10);
    const st = await propState(page);
    const gate = st.gates[0];
    const T = G2_CLOCK;
    await pinnedAtClock(page, GATE_HEAD, gatePose(gate, 'front'), T);
    await layerOn(page, 'sparks', false);
    await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, true), gate.district);
    await xrFrames(page, 3);
    const rows = [];
    for (const sec of [T + 0.1, T + 1.3]) {
      await pinClock(page, sec);
      const s = await propState(page);
      const ms = await q2(page, () => window.__MOUTHLIFE_QUEST__.moteState);
      const on = await shotAfter(page, `g3-still-${sec - T}`);
      const noMotes = await shotAfter(page, `g3-still-${sec - T}-no-motes`, () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Motes', true));
      await layerOn(page, 'g3Motes', true);
      const noStars = await shotAfter(page, `g3-still-${sec - T}-no-stars`, () => window.__MOUTHLIFE_QUEST__.hideLayer('g3Stars', true));
      await layerOn(page, 'g3Stars', true);
      const kp = (await eyePx(page, [gate.front.centre]))[0];
      const budget = await budgetNow(page);
      rows.push({
        sec: sec - T,
        lit: s.lamps.filter((l) => l.district === gate.district).every((l) => l.lit),
        glints: s.stars.filter((x) => x.group === 'glint').length,
        gateStars: s.stars.filter((x) => x.group === 'gate').length,
        starPx: changeMask(on, noStars, box(kp, 40), STAR_PX_MIN).n,
        motes: ms.points.length,
        moteShown: ms.shown,
        motePx: diffIn(on, noMotes, wholeOf(on), 1).count,
        calls: budget.calls,
        on,
      });
    }
    const still = diffIn(rows[0].on, rows[1].on, wholeOf(rows[0].on), 1).count;
    check(
      `${label}: under Reduce Motion (the cab entered from the table) a seal is static: its bulbs lit at once, the gate star shown, no glints; no motes drawn at two phases`,
      inCab && rows.every((r) => r.lit && r.glints === 0 && r.gateStars === 2 && r.starPx >= 20 && r.motes === 0 && !r.moteShown && r.motePx === 0),
      rows.map((r) => `${r.sec.toFixed(1)} s: lit ${r.lit}, glints ${r.glints}, gate stars ${r.gateStars} (${r.starPx} px), motes ${r.motes} (shown ${r.moteShown}, ${r.motePx} px)`).join('; ') + `; the two phases differ in ${still} px`,
    );
    await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, false), gate.district);
    await layerOn(page, 'sparks', true);
    await unpin(page);
  } finally {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
  }
}

/**
 * The sixth budget row: a dense route pose with props in view (lamps, a gate, crumbs, the landmark's
 * bearing) and seal effects active: every district sealed at the pinned clock, read 0.3 s on (bulbs
 * lighting, the gate stars up, glints running from lamp to lamp, the kerb halos on).
 */
const DENSE_SEAL_POSE = { x: 20.5, z: 16, heading: 0 };
async function denseSealRow(page) {
  const T = G2_CLOCK;
  await pinnedAtClock(page, { ...CAB_HEAD, pitch: 0 }, DENSE_SEAL_POSE, T);
  await q2(page, () => {
    const q = window.__MOUTHLIFE_QUEST__;
    for (let d = 0; d < 4; d++) {
      try {
        q.sealFixture(d, true);
      } catch {
        // A city with fewer districts.
      }
    }
  });
  await xrFrames(page, 3);
  await pinClock(page, T + 0.3);
  const ps = await propState(page);
  await budgetRow(page, BUDGET_POSES[5]);
  const row = budgetRows[budgetRows.length - 1];
  row.note = `${ps.stars.filter((s) => s.group === 'glint').length} glints, ${ps.stars.filter((s) => s.group === 'gate').length} gate stars, ${ps.lamps.filter((l) => l.lit).length} bulbs lit, ${ps.crumbs.length} crumbs, ${ps.kerbHalos} kerb halos`;
  await q2(page, () => {
    const q = window.__MOUTHLIFE_QUEST__;
    for (let d = 0; d < 4; d++) {
      try {
        q.sealFixture(d, false);
      } catch {
        // As above.
      }
    }
  });
  await unpin(page);
}

/**
 * The G3 seat pictures (--only g3shots, with --shots): the same poses before and after the sprint, each
 * on a frozen frame. Hooks G3 added are used only where they exist, so the G2 head takes the same poses.
 */
async function g3Shots(page) {
  const has = (name) => q2(page, (name) => name in window.__MOUTHLIFE_QUEST__, name);
  const g3 = await has('propState');
  const still = async (name, head, pose, sec = G2_CLOCK) => {
    await pinnedAtClock(page, head, pose, sec);
    await shoot(page, name);
  };
  for (const [city, pose] of Object.entries(LANDMARK_POSES)) {
    await freshCity(page, city);
    await still(`g3-landmark-${city}`, LANDMARK_HEAD, pose);
    await unpin(page);
  }
  // Kerb lamps before and after a seal, and the sealed gate, from in front of Toronto's first gate.
  await freshCity(page, 'world_1');
  const gate = g3 ? (await propState(page)).gates[0] : null;
  const gp = gate ? gatePose(gate, 'front') : G3_SHOT_GATE_POSE;
  await still('g3-kerb-lamps-unsealed', GATE_HEAD, gp);
  if (g3) {
    await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, true), gate.district);
    await xrFrames(page, 3);
    await pinClock(page, G2_CLOCK + 0.5);
  }
  await shoot(page, 'g3-kerb-lamps-sealing');
  if (g3) await pinClock(page, G2_CLOCK + 5);
  await shoot(page, 'g3-gate-sealed');
  if (g3) await q2(page, (d) => window.__MOUTHLIFE_QUEST__.sealFixture(d, false), gate.district);
  await unpin(page);
  // Crumbs, and a crumb's pop with its glints.
  await freshCity(page, 'world_1');
  await still('g3-crumbs', { ...CAB_HEAD, pitch: -0.35 }, G3_SHOT_CRUMB_POSE);
  if (g3) {
    const st = await propState(page);
    const near = st.crumbs.slice().sort((a, b) => flatDist(a, G3_SHOT_CRUMB_POSE) - flatDist(b, G3_SHOT_CRUMB_POSE))[0];
    if (near) {
      await q2(page, (cell) => window.__MOUTHLIFE_QUEST__.setCellDensity(cell, 0), near.cell);
      await xrFrames(page, 2);
      await pinClock(page, G2_CLOCK + 0.12);
    }
  }
  await shoot(page, 'g3-crumb-pop');
  await unpin(page);
  // The headlamp pool on wiped enamel, the motes, the no-art ring, the table after Y.
  await freshCity(page, 'world_1');
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(true));
  await still('g3-headlamp-pool', { ...CAB_HEAD, pitch: -0.45 }, { x: TORONTO_START.x, z: TORONTO_START.z, heading: 0 });
  await q2(page, () => window.__MOUTHLIFE_QUEST__.setPlaqueCleared(false));
  await unpin(page);
  await still('g3-motes', CAB_HEAD, { x: TORONTO_START.x, z: TORONTO_START.z, heading: 0 });
  await unpin(page);
  await freshCity(page, 'future_city');
  const noArt = await sim(page);
  await still('g3-no-art-ring', { ...CAB_HEAD, pitch: 0.12 }, { x: noArt.probe.x, z: noArt.probe.z, heading: -Math.PI / 2 });
  await unpin(page);
  await freshCity(page, 'world_1');
  await pinnedAtClock(page, CAB_HEAD, { ...TORONTO_START, heading: 0 });
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'table', 3000);
  await xrFrames(page, 40);
  await shoot(page, 'g3-table-after-y');
  await unpin(page);
  await press(page, 'left', 'y-button');
  await until(async () => (await cabState(page)).view === 'cab', 3000);
  await xrFrames(page, 10);
}
/** The G3 picture poses the G2 head cannot ask for (it has no prop hooks): the same numbers G3 works out. */
const G3_SHOT_GATE_POSE = { x: 0, z: 0, heading: 0 };
const G3_SHOT_CRUMB_POSE = { x: 10.5, z: 17.5, heading: 0 };
