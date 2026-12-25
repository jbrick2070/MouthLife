#!/usr/bin/env node
// Packs the hosts' portraits and waving arms for an ending's thank-you badge: node scripts/quest/packHosts.mjs
// (needs `cwebp` and `dwebp`)
//
// In:  assets-src/vr/hosts/host_portraits.webp and host_arms.webp, two generated sheets of the same six people in the
//      same places (three across, two down): Maya, Marcus, Celine; Kenji, Amara, Tariq.
// Out: src/quest/assets/ride/host_portraits.webp, 768 x 768: the six portraits, 256 x 256 each, in two rows; under them
//      the six arms, 124 x 248 each at the foot of a 128 x 256 place, in the same order. The clear gap round them keeps
//      the portraits' last row out of the arms' picture. src/quest/finale/hostPortraits.ts reads it.
//
// The skin colours are the game's own (src/config/hostsAndHistory.ts): the generated sheet was corrected to them.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const FROM = join(root, 'assets-src/vr/hosts');
const TO = process.env.HOSTS_OUT ?? join(root, 'src/quest/assets/ride/host_portraits.webp');
const SIZE = 768;
const CELL = 512;

/**
 * Left, top and side of each portrait's square on the sheet: the whole head and the shoulders inside the badge's circle,
 * the eyes at one height. Celine stands behind Marcus in the badge, who covers the right half of the circle, so Celine's
 * face sits in the left half.
 */
const FACES = [[30, 6, 452], [553, 8, 424], [1164, 6, 424], [55, 520, 424], [560, 520, 416], [1073, 520, 422]];
/** Each arm's place in its cell: left edge and width; it uses the cell's whole height. */
const ARM = [116, 256];

const work = mkdtempSync(join(tmpdir(), 'hosts-'));
try {
  /** A sheet as RGBA bytes. */
  const open = (name) => {
    const pam = join(work, `${name}.pam`);
    execFileSync('dwebp', ['-quiet', join(FROM, `${name}.webp`), '-pam', '-o', pam]);
    const b = readFileSync(pam);
    const head = b.toString('latin1', 0, 200);
    const [w, h] = ['WIDTH', 'HEIGHT'].map((k) => Number(new RegExp(`${k} (\\d+)`).exec(head)[1]));
    return { w, h, px: b.subarray(head.indexOf('ENDHDR\n') + 7) };
  };
  const out = Buffer.alloc(SIZE * SIZE * 4);
  /** Shrinks a part of a sheet into the picture. Places outside the part's own cell repeat the cell's edge. */
  const put = ({ w, px }, cell, [x, y, wide, tall], [tx, ty, tw, th]) => {
    const [cx, cy] = [(cell % 3) * CELL, Math.floor(cell / 3) * CELL];
    for (let j = 0; j < th; j++) for (let i = 0; i < tw; i++) {
      const sum = [0, 0, 0, 0];
      let n = 0;
      for (let v = Math.floor(y + (j * tall) / th); v < y + ((j + 1) * tall) / th; v++) for (let u = Math.floor(x + (i * wide) / tw); u < x + ((i + 1) * wide) / tw; u++) {
        const at = (Math.min(cy + CELL - 5, Math.max(cy + 4, v)) * w + Math.min(cx + CELL - 5, Math.max(cx + 4, u))) * 4;
        for (let k = 0; k < 3; k++) sum[k] += px[at + k] * px[at + 3];
        sum[3] += px[at + 3];
        n++;
      }
      const to = ((ty + j) * SIZE + tx + i) * 4;
      for (let k = 0; k < 3; k++) out[to + k] = sum[3] ? Math.round(sum[k] / sum[3]) : 0;
      out[to + 3] = Math.round(sum[3] / n);
    }
  };
  const [portraits, arms] = [open('host_portraits'), open('host_arms')];
  FACES.forEach(([x, y, side], i) => put(portraits, i, [x, y, side, side], [(i % 3) * 256, Math.floor(i / 3) * 256, 256, 256]));
  for (let i = 0; i < 6; i++) put(arms, i, [(i % 3) * CELL + ARM[0], Math.floor(i / 3) * CELL, ARM[1], CELL], [i * 128 + 2, 520, 124, 248]);
  const pam = join(work, 'out.pam');
  writeFileSync(pam, Buffer.concat([Buffer.from(`P7\nWIDTH ${SIZE}\nHEIGHT ${SIZE}\nDEPTH 4\nMAXVAL 255\nTUPLTYPE RGB_ALPHA\nENDHDR\n`), out]));
  execFileSync('cwebp', ['-quiet', '-q', '88', '-alpha_q', '100', '-m', '6', '-sharp_yuv', '-metadata', 'none', pam, '-o', TO]);
  const bytes = readFileSync(TO);
  console.log(`host_portraits.webp ${bytes.length} B sha256 ${createHash('sha256').update(bytes).digest('hex')}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
