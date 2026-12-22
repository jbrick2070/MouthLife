/**
 * Draws the game's own picture characters into one small colour font, so a tooth, a drop or a shield in any line of
 * text looks the same on every phone and computer and matches the drawn buttons (src/ui/homeIcon.ts).
 * The words themselves keep their characters, so no translation changes.
 *
 *   node scripts/icons/buildIconFont.mjs      writes src/assets/fonts/mouthlife-icons.ttf
 *
 * Every icon is a stack of flat shapes on a 24 x 24 board (y down), back to front. No four-point sparkles.
 * The file is a plain TrueType font with the COLR 0 and CPAL colour tables, which every current browser reads.
 */
import { writeFileSync } from 'node:fs';

const PALETTE = {
  white: 'f6fbff', pearl: 'c9dcea', mint: '5eead4', teal: '0fa394', sky: '4cc3fa', blue: '2f6fe4', navy: '12384f', gold: 'fbbf24', amber: 'e8890c',
  red: 'f4606c', crimson: 'c92a3c', pink: 'f9a8d4', purple: 'a78bfa', violet: '7450d8', green: '4ad27f', leaf: '1c9a53', brown: 'a5693a', tan: 'f3c99d',
  grey: '9fb3c4', slate: '4b6377', orange: 'fb923c',
};
const COLOURS = Object.keys(PALETTE);

// ---- shapes: each gives a list of outlines, each a list of [x, y]
const turn = (pts, deg, cx = 12, cy = 12) => {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return pts.map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
};
const oval = (cx, cy, rx, ry = rx, n = 28) => [Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * 2 * Math.PI) * rx, cy + Math.sin((i / n) * 2 * Math.PI) * ry])];
const ring = (cx, cy, r, w) => [oval(cx, cy, r + w / 2)[0], oval(cx, cy, r - w / 2)[0].reverse()];
const poly = (...p) => [p];
const box = (x, y, w, h, r = 0) => {
  if (!r) return [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]];
  const out = [];
  for (const [cx, cy, from] of [[x + w - r, y + r, -90], [x + w - r, y + h - r, 0], [x + r, y + h - r, 90], [x + r, y + r, 180]])
    for (let i = 0; i <= 5; i++) out.push([cx + r * Math.cos(((from + i * 18) * Math.PI) / 180), cy + r * Math.sin(((from + i * 18) * Math.PI) / 180)]);
  return [out];
};
const star = (cx, cy, r, inner = 0.5, points = 5, tilt = 0) => [Array.from({ length: points * 2 }, (_, i) => {
  const a = ((i * 180) / points - 90 + tilt) * (Math.PI / 180), q = i % 2 ? r * inner : r;
  return [cx + Math.cos(a) * q, cy + Math.sin(a) * q];
})];
/** A thick line with round ends. */
const line = (w, ...p) => {
  const out = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const [ax, ay] = p[i], [bx, by] = p[i + 1], a = Math.atan2(by - ay, bx - ax), r = w / 2, cap = [];
    for (let k = 0; k <= 6; k++) cap.push([bx + Math.cos(a - Math.PI / 2 + (k * Math.PI) / 6) * r, by + Math.sin(a - Math.PI / 2 + (k * Math.PI) / 6) * r]);
    for (let k = 0; k <= 6; k++) cap.push([ax + Math.cos(a + Math.PI / 2 + (k * Math.PI) / 6) * r, ay + Math.sin(a + Math.PI / 2 + (k * Math.PI) / 6) * r]);
    out.push(cap);
  }
  return out;
};
const arc = (cx, cy, r, from, to, w) => {
  const n = Math.max(4, Math.ceil(Math.abs(to - from) / 12)), at = (q, i) => { const a = ((from + ((to - from) * i) / n) * Math.PI) / 180; return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]; };
  return [[...Array.from({ length: n + 1 }, (_, i) => at(r + w / 2, i)), ...Array.from({ length: n + 1 }, (_, i) => at(r - w / 2, n - i))]];
};
/** An SVG path of M, L, Q, C and Z, absolute. */
const path = (d) => {
  const t = d.match(/[MLQCZ]|-?[\d.]+/g), out = []; let i = 0, op = '', now = null, at = [0, 0];
  const xy = () => [Number(t[i++]), Number(t[i++])];
  while (i < t.length) {
    if (/[A-Z]/.test(t[i])) op = t[i++];
    if (op === 'Z') { now = null; continue; }
    if (op === 'M') { at = xy(); now = [at]; out.push(now); op = 'L'; continue; }
    if (op === 'L') { at = xy(); now.push(at); continue; }
    const p = op === 'Q' ? [at, xy(), xy()] : [at, xy(), xy(), xy()];
    for (let k = 1; k <= 8; k++) {
      let q = p; const u = k / 8;
      while (q.length > 1) q = q.slice(1).map((b, j) => [q[j][0] + (b[0] - q[j][0]) * u, q[j][1] + (b[1] - q[j][1]) * u]);
      now.push(q[0]);
    }
    at = p[p.length - 1];
  }
  return out;
};
const move = (shape, dx, dy, k = 1) => shape.map((c) => c.map(([x, y]) => [12 + (x - 12) * k + dx, 12 + (y - 12) * k + dy]));
const spin = (shape, deg, cx, cy) => shape.map((c) => turn(c, deg, cx, cy));

const TOOTH = path('M6.6 2.6 C9 1.6 10.3 3.4 12 3.4 C13.7 3.4 15 1.6 17.4 2.6 C21 4 21.2 8.4 19.8 12 C18.7 14.8 18.6 21.8 16.2 21.8 C14 21.8 14.4 15.6 12 15.6 C9.6 15.6 10 21.8 7.8 21.8 C5.4 21.8 5.3 14.8 4.2 12 C2.8 8.4 3 4 6.6 2.6 Z');
const TOOTH_SHADE = path('M17.4 2.6 C21 4 21.2 8.4 19.8 12 C18.7 14.8 18.6 21.8 16.2 21.8 C15.4 21.8 15 21 14.8 20 C16.6 16 17.8 12.4 18 9 C18.2 6 17.8 3.8 16.4 2.5 Z');
const HEART = path('M12 21.4 C7 17 2 13.4 2 8.4 C2 5 4.5 2.9 7.2 2.9 C9.4 2.9 11.2 4.1 12 6 C12.8 4.1 14.6 2.9 16.8 2.9 C19.5 2.9 22 5 22 8.4 C22 13.4 17 17 12 21.4 Z');
const DROP = path('M12 1.8 C15.6 6.6 18.8 10.8 18.8 15 C18.8 19 15.8 22 12 22 C8.2 22 5.2 19 5.2 15 C5.2 10.8 8.4 6.6 12 1.8 Z');
const SHIELD = path('M12 1.8 L20.6 4.8 C20.8 12.4 18.6 18.6 12 22.2 C5.4 18.6 3.2 12.4 3.4 4.8 Z');
const SHIELD_HALF = path('M12 1.8 L20.6 4.8 C20.8 12.4 18.6 18.6 12 22.2 Z');
const FLAME = path('M12.4 1.6 C13 6 18.8 8.6 18.8 14.6 C18.8 19 15.8 22.2 12 22.2 C8.2 22.2 5.2 19.2 5.2 15 C5.2 12 6.8 10 8 8.2 C8.6 9.8 9.2 10.6 10.2 11 C9.8 7.4 10.4 4 12.4 1.6 Z');
const heart = (a, b) => [[a, HEART], [b, oval(7.4, 7.6, 1.9, 1.5)]];
const globe = [['blue', oval(12, 12, 10)], ['green', path('M4 7 C6 3.6 9.4 2.4 11.6 2.6 C11 5 12.6 5.8 11 7.6 C9.4 9 8.8 8.6 8 11 C7 12.6 4.6 11.6 2.4 13 C2 11 2.6 8.8 4 7 Z')], ['green', path('M12.4 11.4 C15 9.8 19 10.4 21.8 12.8 C21.6 16 19.8 18.8 17 20.6 C14.8 19.6 15.4 17.4 14 15.8 C12.6 14.4 11 13 12.4 11.4 Z')], ['white', arc(12, 12, 8.4, 200, 250, 1.1)]];
const clock = (rim) => [[rim, oval(12, 13, 9)], ['white', oval(12, 13, 6.9)], ['navy', line(1.7, [12, 9], [12, 13], [14.8, 14.6])]];
const box3 = (c, lid) => [[c, box(3.2, 8, 17.6, 13, 2)], [lid, box(3.2, 5.4, 17.6, 5, 2)]];
const page = [['pearl', box(4, 2.6, 16, 19.4, 2.2)], ['white', box(4, 2, 16, 18.8, 2.2)]];
const lines = (y0, n) => Array.from({ length: n }, (_, i) => ['grey', line(1.4, [7.4, y0 + i * 3], [i === n - 1 ? 13 : 16.6, y0 + i * 3])]);

/** `ink`: the colour of the words round it. */
const ICONS = {
  '🦷': [['white', TOOTH], ['pearl', TOOTH_SHADE], ['sky', oval(8.2, 6.6, 1.2, 1.9)]],
  '🪥': [['navy', spin(box(1.4, 12.6, 21, 3.4, 1.7), -38)], ['blue', spin(box(1.4, 12.6, 12, 3.4, 1.7), -38)], ['white', spin(box(13.8, 7.6, 7.8, 5.2, 0.8), -38)], ['sky', spin(box(16.3, 7.6, 2.6, 5.2), -38)]],
  '🧵': [['sky', box(6, 6.4, 12, 11.6)], ['blue', [...line(1, [6, 9.4], [18, 8]), ...line(1, [6, 12.6], [18, 11.2]), ...line(1, [6, 15.8], [18, 14.4])]], ['gold', box(4, 3, 16, 4, 1.6)], ['gold', box(4, 17.4, 16, 4, 1.6)], ['sky', arc(18, 13.4, 3, -40, 110, 1.1)]],
  '✨': [['gold', star(10, 13, 8.6)], ['white', star(18.6, 5.4, 4.2)], ['gold', star(19.6, 18.6, 3)]],
  '✦': [['ink', star(12, 12.6, 10.4, 0.52)]],
  '⭐': [['gold', star(12, 12.8, 10.8, 0.52)], ['white', oval(9.4, 10.4, 1.3, 1.1)]],
  '🎯': [['red', oval(11.4, 12.6, 9.4)], ['white', oval(11.4, 12.6, 6.6)], ['red', oval(11.4, 12.6, 3.8)], ['navy', line(1.7, [11.4, 12.6], [19, 5])], ['gold', poly([17, 7], [17.6, 3.6], [20.6, 0.8], [21, 3.4], [23.4, 3.8], [20.6, 6.6])]],
  '⚠': [['gold', path('M10 3.4 C11 1.8 13 1.8 14 3.4 L22.6 18.6 C23.4 20.2 22.4 21.8 20.6 21.8 L3.4 21.8 C1.6 21.8 0.6 20.2 1.4 18.6 Z')], ['navy', line(2.4, [12, 8.4], [12, 14])], ['navy', oval(12, 18.1, 1.5)]],
  '🛡': [['sky', SHIELD], ['blue', SHIELD_HALF], ['white', line(2.2, [8, 11.8], [11, 14.8], [16.2, 8.6])]],
  '💛': heart('gold', 'white'), '❤': heart('red', 'pink'), '💜': heart('purple', 'white'), '🩷': heart('pink', 'white'), '💙': heart('sky', 'white'), '💚': heart('green', 'white'), '💖': [['pink', HEART], ['white', star(12, 11, 4.6)]], '💗': heart('pink', 'white'),
  '🌊': [['blue', path('M1.4 21.6 C1.4 10 6 3.4 13.4 3.4 C18.4 3.4 21.4 6.6 21.4 10 C21.4 12.6 19.4 14.2 17.4 14.2 C15.6 14.2 14.4 13 14.4 11.6 C12.4 13.4 13.4 18 22.6 18.6 L22.6 21.6 Z')], ['sky', path('M1.4 21.6 C2.4 13 6 8 11 7.4 C9 11 9.6 17.6 16 21.6 Z')], ['white', [...oval(14.4, 4.2, 1.9), ...oval(17.8, 5.2, 1.8), ...oval(20.4, 7.8, 1.7), ...oval(20.6, 10.8, 1.4)]]],
  '🌺': [['red', [0, 72, 144, 216, 288].flatMap((d) => spin(oval(12, 6.6, 4.2, 5), d))], ['crimson', oval(12, 12, 3)], ['gold', line(1.8, [12, 12], [16.4, 7])], ['gold', oval(16.8, 6.6, 1.6)]],
  '🌍': globe, '🌎': globe, '🌐': [['sky', oval(12, 12, 10)], ['navy', [...ring(12, 12, 9.2, 1.4), ...line(1.4, [2.8, 12], [21.2, 12]), ...line(1.4, [12, 2.8], [12, 21.2])]], ['navy', [...arc(4.4, 12, 11.6, -50, 50, 1.4), ...arc(19.6, 12, 11.6, 130, 230, 1.4)]]],
  '💎': [['sky', poly([5.6, 3.6], [18.4, 3.6], [23, 9.4], [12, 21.8], [1, 9.4])], ['white', poly([5.6, 3.6], [9, 9.4], [1, 9.4])], ['mint', poly([9, 9.4], [15, 9.4], [12, 21.8])], ['blue', poly([18.4, 3.6], [23, 9.4], [15, 9.4])]],
  '💧': [['sky', DROP], ['white', oval(9, 14.6, 1.4, 2.8)]], '🫧': [['sky', [...ring(9, 14, 6.6, 1.6), ...ring(18.2, 7, 3.6, 1.4), ...ring(18.8, 17.6, 2.2, 1.3)]], ['white', [...oval(6.8, 11.6, 1.6, 1.2), ...oval(17.2, 5.8, 0.9)]]],
  '💥': [['orange', star(12, 12, 11.4, 0.58, 9)], ['gold', star(12, 12, 7.4, 0.6, 9, 12)], ['white', oval(12, 12, 2.4)]],
  '🚨': [['red', path('M5.4 17 L5.4 12.6 C5.4 8.6 8.4 5.8 12 5.8 C15.6 5.8 18.6 8.6 18.6 12.6 L18.6 17 Z')], ['white', oval(9.4, 11.4, 1.2, 2.2)], ['slate', box(3.4, 16.8, 17.2, 4.6, 1.4)], ['gold', [...line(1.7, [12, 0.9], [12, 2.9]), ...line(1.7, [3.6, 4.4], [5, 5.8]), ...line(1.7, [20.4, 4.4], [19, 5.8])]]],
  '🌱': [['leaf', line(2, [12, 21.6], [12, 11])], ['green', path('M12 13 C4.6 13.4 2.2 9 2 4 C8.4 3.8 12 6.6 12 13 Z')], ['green', path('M12 11.6 C12 6 15.4 2.8 22 3 C21.8 8.6 18.6 11.8 12 11.6 Z')]],
  '⏱': [['slate', [...line(2.4, [10, 1.6], [14, 1.6]), ...line(1.8, [12, 2], [12, 5]), ...line(2, [18.6, 4.6], [20, 6])]], ...clock('sky')],
  '⏰': [['amber', [...oval(5, 5, 3.2), ...oval(19, 5, 3.2)]], ['slate', [...line(2, [6.4, 20], [4.6, 22]), ...line(2, [17.6, 20], [19.4, 22])]], ...clock('red')],
  '⏳': [['brown', [...box(4.4, 1.6, 15.2, 3, 1.2), ...box(4.4, 19.4, 15.2, 3, 1.2)]], ['white', path('M6.4 4.6 L17.6 4.6 C17.6 9 14 10 13.4 12 C14 14 17.6 15 17.6 19.4 L6.4 19.4 C6.4 15 10 14 10.6 12 C10 10 6.4 9 6.4 4.6 Z')], ['gold', poly([8.4, 7.6], [15.6, 7.6], [12, 11.6])], ['gold', path('M7.6 19.4 C8 16.6 10.6 15.6 12 15 C13.4 15.6 16 16.6 16.4 19.4 Z')]],
  '🔒': [['grey', [...arc(12, 9, 5, 180, 360, 2.4), ...box(5.8, 9, 2.4, 4), ...box(15.8, 9, 2.4, 4)]], ['gold', box(3.8, 10.6, 16.4, 11.4, 2.2)], ['navy', [...oval(12, 15.2, 1.9), ...line(1.8, [12, 15.4], [12, 18.6])]]],
  '🔍': [['brown', line(3.6, [15.4, 15.4], [21, 21])], ['sky', oval(9.8, 9.8, 6.6)], ['slate', ring(9.8, 9.8, 7.2, 2.2)], ['white', arc(9.8, 9.8, 4.2, 190, 260, 1.4)]],
  '🕹': [['slate', box(2.6, 15.4, 18.8, 6.6, 2.2)], ['grey', line(2.8, [11, 16], [11, 7])], ['red', oval(11, 5.4, 3.9)], ['white', oval(9.6, 4.2, 1.1)], ['gold', oval(18, 18.6, 1.5)]],
  '🎮': [['slate', path('M7 6.4 L17 6.4 C20.4 6.4 21.6 9.4 22.4 14 C23 17.6 22.4 19.6 20.4 19.6 C18.4 19.6 17.4 16 16 16 L8 16 C6.6 16 5.6 19.6 3.6 19.6 C1.6 19.6 1 17.6 1.6 14 C2.4 9.4 3.6 6.4 7 6.4 Z')], ['white', [...line(1.7, [7.6, 8.8], [7.6, 13]), ...line(1.7, [5.5, 10.9], [9.7, 10.9])]], ['red', oval(17.8, 9.6, 1.3)], ['mint', oval(15.4, 12, 1.3)]],
  '🛰': [['blue', [...spin(box(0.6, 8.6, 6.8, 6.8, 0.6), -45), ...spin(box(16.6, 8.6, 6.8, 6.8, 0.6), -45)]], ['white', spin(box(8, 7.4, 8, 9.2, 1.6), -45)], ['gold', spin(box(8, 10.6, 8, 2.4), -45)], ['sky', arc(19.4, 19.4, 3, 0, 90, 1.5)]],
  '📡': [['white', path('M3.4 5 C1 12 7 20.6 16.6 19.8 Z')], ['pearl', path('M3.4 5 C7 8 13 14 16.6 19.8 C12 17 6 11 3.4 5 Z')], ['slate', line(1.8, [10, 12.4], [15, 7.4])], ['red', oval(15.6, 6.8, 1.8)], ['sky', [...arc(15.4, 7, 4.4, -80, -10, 1.4), ...arc(15.4, 7, 7, -80, -10, 1.4)]], ['slate', poly([6, 22.4], [9.6, 17.4], [13.4, 22.4])]],
  '⚡': [['gold', poly([14.4, 0.8], [3.4, 13.6], [10.6, 13.6], [8.8, 23.2], [20.6, 9.6], [13.2, 9.6])]],
  '🚀': [['orange', spin(path('M9.4 18 C9 21 10.6 22.8 12 24 C13.4 22.8 15 21 14.6 18 Z'), 45)], ['red', [...spin(poly([7.4, 12], [3.8, 18.4], [8.6, 17]), 45), ...spin(poly([16.6, 12], [20.2, 18.4], [15.4, 17]), 45)]], ['white', spin(path('M12 0.4 C17 4 17.6 11 15.6 18 L8.4 18 C6.4 11 7 4 12 0.4 Z'), 45)], ['red', spin(path('M12 0.4 C14 1.8 15.2 3.6 15.8 5.6 L8.2 5.6 C8.8 3.6 10 1.8 12 0.4 Z'), 45)], ['sky', spin(oval(12, 10, 2.3), 45)]],
  '🤝': [['blue', poly([0.8, 6], [6, 4.8], [8, 14], [2.6, 16])], ['teal', poly([23.2, 6], [18, 4.8], [16, 14], [21.4, 16])], ['tan', path('M6.4 6.4 C10 5 14 5 17.6 6.4 L16.6 14 C14.6 18 11.4 19.6 9.6 18 L6.6 14 Z')], ['brown', [...line(1.2, [11.4, 7.6], [9.4, 11], [12, 11.4], [16, 15]), ...line(1.1, [10.6, 14], [13.4, 16.8])]]],
  '☁': [['white', [...oval(7.4, 14.6, 5.2, 4.8), ...oval(12.6, 10.6, 6), ...oval(17.6, 14.6, 4.8), ...box(7.4, 13, 10.4, 6.4)]], ['pearl', box(5.6, 17.6, 13.8, 1.8, 0.9)]],
  '📅': [...page.map(([c, s]) => [c, move(s, 0, 1, 0.98)]), ['red', box(4.2, 3.2, 15.6, 5.4, 2)], ['slate', [...line(1.7, [8, 1.8], [8, 5]), ...line(1.7, [16, 1.8], [16, 5])]], ['sky', [...box(7, 11, 2.6, 2.6, 0.5), ...box(10.8, 11, 2.6, 2.6, 0.5), ...box(14.6, 11, 2.6, 2.6, 0.5), ...box(7, 15.4, 2.6, 2.6, 0.5)]], ['green', box(10.8, 15.4, 2.6, 2.6, 0.5)]],
  '📋': [['brown', box(3.4, 3.4, 17.2, 19, 2.2)], ['white', box(5.6, 6, 12.8, 14.4, 0.8)], ['grey', box(8, 1.4, 8, 4.4, 1.4)], ...lines(10.2, 3)],
  '📜': [['tan', box(5, 3.4, 14, 17.2, 1)], ['gold', [...box(3, 1.6, 18, 4, 2), ...box(3, 18.4, 18, 4, 2)]], ['brown', [...line(1.3, [8, 9], [16, 9]), ...line(1.3, [8, 12], [16, 12]), ...line(1.3, [8, 15], [13, 15])]]],
  '📍': [['red', path('M12 23 C8 17.4 4.6 13.6 4.6 9 C4.6 4.6 8 1.4 12 1.4 C16 1.4 19.4 4.6 19.4 9 C19.4 13.6 16 17.4 12 23 Z')], ['white', oval(12, 9, 3.2)]],
  '🦠': [['leaf', Array.from({ length: 8 }, (_, i) => i * 45).flatMap((d) => spin([...line(1.8, [12, 7], [12, 2.6]), ...oval(12, 2.4, 1.6)], d))], ['green', oval(12, 12, 7)], ['navy', [...oval(9.6, 11, 1.2), ...oval(14.4, 11, 1.2)]], ['leaf', oval(12, 15.4, 1.8, 1)]],
  '🥤': [['red', line(1.8, [13, 7], [15, 1.6], [18, 1.6])], ['orange', poly([5, 7.6], [19, 7.6], [17.4, 22.6], [6.6, 22.6])], ['white', poly([5.6, 12], [18.4, 12], [17.9, 17], [6.1, 17])], ['pearl', box(3.8, 5.6, 16.4, 3, 1.4)]],
  '🌙': [['gold', path('M15.6 1.8 C9 2 4 6.8 4 12.6 C4 18.2 8.6 22.4 14 22.4 C17.4 22.4 20 21 21.6 18.6 C14 19 9.6 9.4 15.6 1.8 Z')]],
  '🎉': [['gold', poly([1.6, 22.4], [8, 7.4], [16.6, 16])], ['amber', poly([4.2, 16.4], [6, 12], [12, 18], [7.6, 19.8])], ['red', [...oval(13, 4.4, 1.4), ...oval(20.6, 15.6, 1.4)]], ['sky', [...oval(19, 10.6, 1.4), ...line(1.6, [16, 3], [17.4, 6.4])]], ['green', [...star(20.4, 4.4, 2.6), ...oval(9.6, 3, 1.2)]]],
  '🏆': [['amber', [...ring(5.6, 7, 3.2, 1.8), ...ring(18.4, 7, 3.2, 1.8)]], ['gold', path('M5.6 2.2 L18.4 2.2 C18.4 10 16.4 14 12 14.6 C7.6 14 5.6 10 5.6 2.2 Z')], ['amber', [...box(10.8, 14, 2.4, 4.4), ...box(6.6, 18, 10.8, 3.8, 1)]], ['white', star(12, 7.4, 3)]],
  '🔧': [['grey', path('M21.6 6.6 L18 10.2 L14.6 9.4 L13.8 6 L17.4 2.4 C12.8 1 8.8 5.4 10 9.8 L2.8 17 C0.8 19.4 4.4 23.2 7 21 L14.2 14 C18.6 15.2 23 11.2 21.6 6.6 Z')], ['navy', oval(4.9, 19.1, 1.2)]],
  '⏸': [['ink', [...box(5.6, 3.6, 4.6, 16.8, 0.8), ...box(13.8, 3.6, 4.6, 16.8, 0.8)]]], '⏭': [['ink', [...poly([2.6, 4], [2.6, 20], [10.4, 12]), ...poly([10.4, 4], [10.4, 20], [18.2, 12]), ...box(18.4, 4, 3, 16, 0.6)]]],
  '🔄': [['sky', [...arc(12, 12, 8, 200, 340, 2.8), ...arc(12, 12, 8, 20, 160, 2.8)]], ['sky', [...poly([22.8, 5], [21.6, 12], [15.6, 8.6]), ...poly([1.2, 19], [2.4, 12], [8.4, 15.4])]]],
  '☀': [['orange', star(12, 12, 11.4, 0.7, 12)], ['gold', oval(12, 12, 7)]],
  '📤': [...box3('grey', 'pearl').slice(0, 1), ['white', box(6, 8, 12, 5)], ['sky', [...line(2.6, [12, 13], [12, 5]), ...poly([12, 0.8], [17, 6.6], [7, 6.6])]]],
  '🏥': [['white', box(3.4, 4, 17.2, 18.4, 1.2)], ['red', [...box(10.7, 5.6, 2.6, 7.4), ...box(8.3, 8, 7.4, 2.6)]], ['sky', [...box(5.4, 14.8, 3, 3), ...box(15.6, 14.8, 3, 3)]], ['slate', box(10, 15.6, 4, 6.8)]],
  '💾': [['blue', path('M3 3 L18 3 L21.4 6.4 L21.4 21.4 L3 21.4 Z')], ['white', [...box(6.4, 12.4, 11.6, 9), ...box(7.4, 3, 8.6, 6)]], ['navy', box(12.6, 4, 2.2, 4)]],
  '📂': [['amber', path('M2 5 L9 5 L11 7.4 L20 7.4 L20 20.6 L2 20.6 Z')], ['gold', poly([5.4, 10.6], [23.4, 10.6], [20, 20.8], [2, 20.8])]],
  '🔥': [['orange', FLAME], ['gold', move(FLAME, 0, 4.2, 0.56)]],
  '🔬': [['slate', [...box(4, 19.4, 16, 3, 1.2), ...arc(10.4, 13, 7, -40, 70, 2.6), ...box(6, 15.4, 8, 2, 0.8)]], ['sky', spin(box(8, 1.6, 4.8, 12, 1.2), -24, 10, 8)], ['white', spin(box(8, 5.4, 4.8, 2.2), -24, 10, 8)]],
  '👀': [['white', [...oval(6.4, 12, 5, 7), ...oval(17.6, 12, 5, 7)]], ['navy', [...oval(8, 12.6, 2.5, 3.4), ...oval(19.2, 12.6, 2.5, 3.4)]], ['white', [...oval(8.8, 11.2, 0.8), ...oval(20, 11.2, 0.8)]]],
  '🎓': [['blue', path('M6 11 L18 11 L18 17 C15 19.4 9 19.4 6 17 Z')], ['slate', poly([12, 3.4], [23.4, 9], [12, 14.6], [0.6, 9])], ['gold', [...line(1.4, [12, 9], [20.4, 11], [20.4, 17]), ...oval(20.4, 18.4, 1.7, 2.2)]]],
  '🧭': [['gold', oval(12, 12, 10.4)], ['white', oval(12, 12, 7.8)], ['red', poly([17, 7], [13.4, 13.4], [10.6, 10.6])], ['slate', poly([7, 17], [13.4, 13.4], [10.6, 10.6])]],
  '🟡': [['gold', oval(12, 12, 9.6)]], '🟢': [['green', oval(12, 12, 9.6)]], '🔴': [['red', oval(12, 12, 9.6)]],
  '🪢': [['tan', [...arc(8.4, 12, 5, 40, 320, 2.8), ...arc(15.6, 12, 5, 220, 500, 2.8)]], ['brown', line(2.8, [10, 15.4], [14, 8.6])]],
  '☕': [['sky', ring(18, 13, 3.4, 2)], ['sky', path('M3.4 8.4 L17.6 8.4 L17.6 14 C17.6 18.4 14.6 20.6 10.5 20.6 C6.4 20.6 3.4 18.4 3.4 14 Z')], ['brown', oval(10.5, 9, 6, 1.5)], ['white', [...line(1.4, [8, 5.6], [8.8, 2.4]), ...line(1.4, [12, 5.6], [12.8, 2.4])]]],
  '🍩': [['tan', ring(12, 12, 6.6, 7.2)], ['pink', ring(12, 11.4, 6.4, 5.4)], ['white', [...line(1.2, [6.4, 8], [7.4, 9]), ...line(1.2, [16, 6.8], [17.4, 7.4]), ...line(1.2, [17.4, 14], [18.2, 13])]], ['sky', [...line(1.2, [11.4, 4.8], [12.8, 5]), ...line(1.2, [8, 15.4], [9, 16.4])]]],
  '🍈': [['leaf', line(2, [12, 6], [13.6, 1.8])], ['green', oval(12, 13.4, 9, 8.8)], ['white', [...arc(5, 13.4, 9, -50, 50, 1), ...arc(19, 13.4, 9, 130, 230, 1), ...line(1, [3.6, 13.4], [20.4, 13.4])]]],
  '🚐': [['white', path('M2 6 L15 6 C18 6 20 10 22.4 12 L22.4 18.4 L2 18.4 Z')], ['sky', [...box(4, 8.2, 4, 3.8), ...box(9.2, 8.2, 4, 3.8), ...poly([14.4, 8.2], [16, 8.2], [19, 12], [14.4, 12])]], ['mint', box(2, 13.6, 20.4, 2)], ['slate', [...oval(7, 18.6, 2.6), ...oval(17.6, 18.6, 2.6)]]],
  '🏛': [['white', [...poly([12, 1.6], [22.4, 8], [1.6, 8]), ...box(3.4, 9.6, 2.8, 8.6), ...box(8.2, 9.6, 2.8, 8.6), ...box(13, 9.6, 2.8, 8.6), ...box(17.8, 9.6, 2.8, 8.6)]], ['pearl', [...box(2, 8, 20, 1.8), ...box(1.6, 18.2, 20.8, 3.4)]]],
  '⛺': [['orange', poly([12, 3], [23.4, 21], [0.6, 21])], ['brown', poly([12, 9], [17, 21], [7, 21])], ['gold', line(1.3, [12, 3], [12, 0.9])]],
  '🐞': [['navy', oval(12, 6.4, 4.2)], ['red', oval(12, 13.8, 8.4, 8.2)], ['navy', [...line(1.4, [12, 6], [12, 22]), ...oval(8, 11.6, 1.6), ...oval(16, 11.6, 1.6), ...oval(8.4, 17, 1.5), ...oval(15.6, 17, 1.5)]]],
};

// ---- the font file
const EM = 1024, K = 1130 / 24, TOP = 940, WIDTH = 1200, PAD = 35;
const u8 = (...a) => Buffer.from(a), u16 = (...a) => { const b = Buffer.alloc(a.length * 2); a.forEach((v, i) => b.writeUInt16BE(v & 0xffff, i * 2)); return b; }, u32 = (...a) => { const b = Buffer.alloc(a.length * 4); a.forEach((v, i) => b.writeUInt32BE(v >>> 0, i * 4)); return b; };
const even = (b) => (b.length % 2 ? Buffer.concat([b, u8(0)]) : b);
const area = (c) => c.reduce((s, [x, y], i) => { const [nx, ny] = c[(i + 1) % c.length]; return s + x * ny - nx * y; }, 0);
function glyph(contours, keepWinding) {
  const cs = contours.map((c) => {
    const pts = c.map(([x, y]) => [Math.round(PAD + x * K), Math.round(TOP - y * K)]).filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);
    return !keepWinding && area(pts) > 0 ? pts.reverse() : pts;
  });
  const all = cs.flat(), xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  let last = -1; const ends = cs.map((c) => (last += c.length));
  const delta = (v) => v.map((q, i) => q - (i ? v[i - 1] : 0));
  const box4 = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  return { box: box4, points: all.length, contours: cs.length, data: even(Buffer.concat([u16(cs.length, ...box4, ...ends, 0), Buffer.alloc(all.length, 1), u16(...delta(xs)), u16(...delta(ys))])) };
}
const EMPTY = { box: [0, 0, 0, 0], points: 0, contours: 0, data: Buffer.alloc(0) };
const glyphs = [EMPTY], widths = [WIDTH], chars = [], bases = [], layers = [];
const codes = Object.keys(ICONS).map((c) => [c.codePointAt(0), ICONS[c]]).sort((a, b) => a[0] - b[0]);
for (const [code, art] of codes) {
  chars.push([code, glyphs.length]);
  bases.push([glyphs.length, bases.length ? bases[bases.length - 1][1] + bases[bases.length - 1][2] : 0, art.length]);
  // the plain glyph (where colour is not read): every solid outline as one shape
  glyphs.push(glyph(art[0][1], art[0][1].length === 2)); widths.push(WIDTH);
}
codes.forEach(([, art]) => art.forEach(([colour, shape]) => {
  layers.push([glyphs.length, colour === 'ink' ? 0xffff : COLOURS.indexOf(colour)]);
  if (colour !== 'ink' && !COLOURS.includes(colour)) throw new Error(`no colour ${colour}`);
  // a ring's hole is drawn the other way round, so its winding is kept
  const holes = shape.some((c, i) => i % 2 === 1 && area(c) * area(shape[i - 1]) < 0);
  glyphs.push(glyph(shape, holes)); widths.push(WIDTH);
}));
chars.unshift([0xfe0f, glyphs.length]); glyphs.push(EMPTY); widths.push(0); // the "as a picture" mark takes no room
chars.sort((a, b) => a[0] - b[0]);

const loca = [0]; for (const g of glyphs) loca.push(loca[loca.length - 1] + g.data.length);
const bounds = [0, 1, 2, 3].map((i) => Math[i < 2 ? 'min' : 'max'](...glyphs.filter((g) => g.points).map((g) => g.box[i])));
const names = [[1, 'MouthLife Icons'], [2, 'Regular'], [3, 'MouthLife Icons 1'], [4, 'MouthLife Icons'], [5, 'Version 1.000'], [6, 'MouthLifeIcons-Regular']];
let nameAt = 0; const nameText = names.map(([, t]) => Buffer.from(t, 'utf16le').swap16());
const tables = {
  'COLR': Buffer.concat([u16(0, bases.length), u32(14, 14 + bases.length * 6), u16(layers.length), ...bases.map((b) => u16(...b)), ...layers.map((l) => u16(...l))]),
  'CPAL': Buffer.concat([u16(0, COLOURS.length, 1, COLOURS.length), u32(14), u16(0), ...COLOURS.map((c) => { const [r, g, b] = Buffer.from(PALETTE[c], 'hex'); return u8(b, g, r, 255); })]),
  'OS/2': Buffer.concat([u16(4, WIDTH, 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0), Buffer.alloc(10), u32(0, 0, 0, 0), Buffer.from('MLIF'), u16(0x40, Math.min(0xffff, chars[0][0]), 0xffff, 950, -190 & 0xffff, 0, 950, 200), u32(1, 0), u16(500, 700, 0, 32, 1)]),
  'cmap': Buffer.concat([u16(0, 1, 3, 10), u32(12), u16(12, 0), u32(16 + chars.length * 12, 0, chars.length), ...chars.map(([c, g]) => u32(c, c, g))]),
  'glyf': Buffer.concat(glyphs.map((g) => g.data)),
  'head': Buffer.concat([u32(0x10000, 0x10000, 0, 0x5f0f3cf5), u16(3, EM), u32(0, 0xe0000000, 0, 0xe0000000), u16(...bounds, 0, 8, 2, 1, 0)]),
  'hhea': u16(1, 0, 950, -190, 0, WIDTH, 0, 0, bounds[2], 1, 0, 0, 0, 0, 0, 0, 0, glyphs.length),
  'hmtx': Buffer.concat(glyphs.map((g, i) => u16(widths[i], g.box[0]))),
  'loca': u32(...loca),
  'maxp': Buffer.concat([u32(0x10000), u16(glyphs.length, Math.max(...glyphs.map((g) => g.points)), Math.max(...glyphs.map((g) => g.contours)), 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)]),
  'name': Buffer.concat([u16(0, names.length, 6 + names.length * 12), ...names.map(([id], i) => { const b = u16(3, 1, 0x409, id, nameText[i].length, nameAt); nameAt += nameText[i].length; return b; }), ...nameText]),
  'post': Buffer.concat([u32(0x30000, 0), u16(-100, 50), u32(0, 0, 0, 0, 0)]),
};
const sum = (b) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + ((b[i] << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0))) >>> 0; return s; };
const tags = Object.keys(tables).sort((a, b) => (a < b ? -1 : 1)), log = Math.floor(Math.log2(tags.length));
let at = 12 + tags.length * 16; const dir = [], body = [];
for (const tag of tags) {
  const b = tables[tag], pad = Buffer.alloc((4 - (b.length % 4)) % 4);
  dir.push(Buffer.from(tag), u32(sum(b), at, b.length)); body.push(b, pad); at += b.length + pad.length;
}
const file = Buffer.concat([u32(0x10000), u16(tags.length, 16 << log, log, tags.length * 16 - (16 << log)), ...dir, ...body]);
const headAt = 12 + tags.length * 16 + tags.slice(0, tags.indexOf('head')).reduce((n, t) => n + tables[t].length + ((4 - (tables[t].length % 4)) % 4), 0);
file.writeUInt32BE((0xb1b0afba - sum(file)) >>> 0, headAt + 8);
writeFileSync(new URL('../../src/assets/fonts/mouthlife-icons.ttf', import.meta.url), file);
const range = chars.map(([c]) => `U+${c.toString(16).toUpperCase()}`).join(', ');
console.log(`${codes.length} icons, ${file.length} bytes\nunicode-range: ${range};`);
