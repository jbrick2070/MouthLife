// Photographs every picture the How to Play guide uses, from the real running game.
// Run after lib.js (see README.md). Each shot stages the game by hand, so the result is repeatable.
const out = {};
const S = () => D.session;
/** A city's painted sky, models and polish arrive a moment after the city itself. */
const city = async (id) => {
  await G.fresh(id);
  await G.wait(3800);
};
const frame = async (name, o = {}) => {
  out[name] = await G.cap(`${name}.jpg`, o);
};
const small = async (name, cx, cy, frac) => {
  out[name] = await G.cap(`${name}.jpg`, { w: 240, h: 240, cx, cy, frac, q: 0.86 });
};
/** The street's height at a place. `side` steps aside first, where the thing itself would be collected or bumped into. */
const ground = (x, z) => {
  G.at(x, z, 0);
  G.step(1, {});
  return S().probeY;
};
/** A close-up of one thing: parks beside it and crops round it, `up` above the street. */
const look = async (name, x, z, { up = 0.9, dx = 3.2, dz = 0.6, zoom = 1.5, frac = 0.27, ms = 1300, face = Math.PI, side = 0 } = {}) => {
  const y = ground(x + side, z);
  G.zoom(zoom);
  G.at(x + dx, z + dz, face);
  G.step(1, {});
  await G.wait(ms);
  const p = G.scr(x, y + up, z);
  await small(name, p.cx, p.cy, frac);
};

const save = D.getSave();
save.pendingSupplyBeacons = 1; // so the first tooth has a supply beacon to photograph
D.saveSys.save(save);
await city('world_1');

// --- Dive: before, a first sweep, a bigger clean patch. Pulled back, so the tooth, the clean path and the city all show.
G.zoom(1.2);
G.at(8.5, 15.6, 0);
G.step(2, {});
await G.wait(1200);
await frame('dive-1');
G.step(60, { moveX: 1, scrubHeld: true });
await G.wait(1200);
await frame('dive-2');
for (let pass = 0; pass < 3; pass++) {
  G.at(8.5, 14.2 + pass * 1.3, 0);
  G.step(62, { moveX: 1, scrubHeld: true });
}
G.at(14.6, 15.6, 0);
G.step(4, { moveX: 1, scrubHeld: true });
await G.wait(1200);
await frame('dive-3');

// --- Meet HYDRA-1: close-up on open plaque, brush running
G.zoom(3.3);
G.at(15.5, 8.6, 0);
G.step(12, { moveX: 1, scrubHeld: true });
await G.wait(1500);
await frame('cleaner');

// --- Close-ups on the front tooth
await look('t-plaque', 9.5, 24.0, { up: 0.3, frac: 0.24 });
await look('t-helper-asleep', 10.5, 10.0, { up: 1.0 });
const beacon = S().beacons.find((b) => !b.collected);
if (beacon) await look('t-beacon', beacon.pos.x, beacon.pos.z, { side: 3, up: 1.4, frac: 0.3 });
await look('t-sugar', 36.2, 21.5, { up: 1.2, frac: 0.3 });
const slime = S().mutans[0];
if (slime) await look('t-slime', slime.pos.x, slime.pos.z, { up: 0.9 });

// --- Floss through the south gap (x 30.2..33.8, z 21.5)
G.zoom(1.9);
G.at(28.3, 21.5, 0);
G.step(2, {});
await G.wait(1500);
await frame('floss-1', { cx: 0.56 });
G.step(1, { fireFlossRequested: true, aimWorldPos: { x: 33.8, z: 21.5 } });
G.step(3, {});
await G.wait(250);
await frame('floss-2', { cx: 0.56 });
G.step(50, {});
await G.wait(1400);
await frame('floss-3');

// --- Dye Scan on the untouched back tooth
G.zoom(1.35);
G.at(50.5, 16.5, 0);
G.step(2, {});
await G.wait(1500);
await frame('scan-1');
G.step(1, { fireDiscloseRequested: true });
G.step(45, {});
await G.wait(500);
await frame('scan-2');
G.step(260, {});

// --- Fluoride Surge: ready, then the wave growing
G.zoom(1.25);
G.at(15.5, 20.5, 0);
G.step(2, {});
S().surgeMeter = 100;
G.step(2, {});
await G.wait(1500);
await frame('surge-1');
G.step(1, { fireRinseRequested: true });
G.step(14, {});
await G.wait(200);
await frame('surge-2');
G.step(22, {});
await G.wait(200);
await frame('surge-3');
G.step(90, {});

// --- Acid puddle (placed by hand so the shot is repeatable) and a saliva spring
S().acidPools.push({ id: 987654, pos: { x: 14, z: 11.5 }, radius: 1.25, remainingSec: 999 });
await look('t-acid', 14, 11.5, { up: 0, dx: 3.3, dz: 0.4, zoom: 1.15, frac: 0.27, ms: 1500 });
await look('t-spring', 38.5, 16.0, { side: 3, up: 0.8 });

// --- Seal the back tooth: helper germs awake, and the gold edge
S().sealedDistricts[2] = true;
S().grid.sealDistrict(2);
G.zoom(1.2);
G.at(49.5, 19.0, 0);
G.step(2, {});
await G.wait(1900);
await small('t-helper-awake', 0.43, 0.67, 0.31);
await look('t-seal', 45.4, 25.8, { up: 0.2, dx: 3.0, dz: -0.6, frac: 0.36, ms: 1500 });

// --- Home (once any highlighted tooth has faded) and the globe
D.switchMode('HUB');
G.zoom(1);
await G.wait(7000);
await frame('home', { frac: 0.86 });
document.querySelector('#tab-globe')?.click();
await G.wait(3200);
await frame('cities');

// --- 2-Min Brush: the glow and the brush on two different quarters
D.switchMode('BRUSH_ALONG');
await G.wait(1500);
for (const [name, sec] of [['brush-1', 4], ['brush-2', 92]]) {
  D.clock.pacerRawSec = sec;
  await G.wait(3600);
  await frame(name, { frac: 0.8, cy: 0.5 });
}
D.switchMode('HUB');

// --- Slime dome in the space city. Taken last: after this city the Home teeth keep a blue tint.
await city('world_5');
await look('t-dome', 15.5, 16.0, { up: 0.6, dx: 4.9, dz: 1.0, zoom: 1.1, frac: 0.46, ms: 1500 });

D.switchMode('HUB');

const names = Object.keys(out).map((n) => `${n}.jpg`);
await G.montage(names, 'contact-sheet.jpg', 6, 240, 160);
return { count: names.length, bytes: Object.values(out).reduce((a, b) => a + b, 0), out };
