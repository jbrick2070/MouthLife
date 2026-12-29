import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TUNING } from '../src/quest/tuning';
import { HALO_CORE } from '../src/quest/cockpit/cabLamps';
import { vignetteInnerDeg, vignetteTans } from '../src/quest/cockpit/comfort';
import { QUEST_GUM_M } from '../src/quest/stage/gumShader';
import { STAR_HIDE } from '../src/quest/stage/cabSky';
import { SKY_BANDS } from '../src/quest/stage/skyLook';
import { QUEST_DENSE_PLAQUE, QUEST_POOL, QUEST_SEAL_GOLD, QUEST_STREET_NEAR_M } from '../src/quest/stage/streetShader';
import { MOTE_FADE_M } from '../src/quest/stage/ambientMotes';
import { HAZE_FADE_FROM } from '../src/quest/stage/horizonHaze';
import { MOUND_COLLAR } from '../src/quest/stage/mounds';
import { GLINT } from '../src/quest/stage/streetProps';

// G2 fix round 2: GLSL leaves smoothstep(edge0, edge1, x) undefined when edge0 >= edge1. Most drivers
// return the mirrored curve, but the Quest's GPU is the one nobody can test here, and a driver may give 0
// or a hard step instead. A falling curve is written 1.0 - smoothstep(low, high, x). This scans every
// Quest shader source for smoothstep calls: two literal edges must rise; a call whose edges aren't both
// literal numbers can't be decided from the text, so it is listed, and the list is pinned below with
// each entry's reason (a new one fails until it is looked at and added).

const ROOT = join(__dirname, '..');
const QUEST = join(ROOT, 'src/quest');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|glsl|vert|frag)$/.test(name) ? [path] : [];
  });
}

/**
 * The file's string literals (quoted and template; a template's `${…}` kept as written), with their offsets:
 * the shaders and anchor patches live in them, so JavaScript code and comments aren't read as GLSL.
 */
function stringBodies(text: string): { body: string; at: number }[] {
  const out: { body: string; at: number }[] = [];
  let i = 0;
  const skipQuoted = (q: string, from: number) => {
    let k = from + 1;
    while (k < text.length && text[k] !== q) k += text[k] === '\\' ? 2 : 1;
    return k;
  };
  while (i < text.length) {
    const ch = text[i];
    if (ch === '/' && text[i + 1] === '/') i = text.indexOf('\n', i) < 0 ? text.length : text.indexOf('\n', i);
    else if (ch === '/' && text[i + 1] === '*') i = text.indexOf('*/', i + 2) + 2;
    else if (ch === "'" || ch === '"') {
      const end = skipQuoted(ch, i);
      out.push({ body: text.slice(i + 1, end), at: i + 1 });
      i = end + 1;
    } else if (ch === '`') {
      let k = i + 1;
      while (k < text.length && text[k] !== '`') {
        if (text[k] === '\\') k += 2;
        else if (text[k] === '$' && text[k + 1] === '{') {
          let depth = 0;
          for (k += 1; k < text.length; k++) {
            if (text[k] === "'" || text[k] === '"') k = skipQuoted(text[k], k);
            else if (text[k] === '{') depth++;
            else if (text[k] === '}' && --depth === 0) break;
          }
          k++;
        } else k++;
      }
      out.push({ body: text.slice(i + 1, k), at: i + 1 });
      i = k + 1;
    } else i++;
  }
  return out;
}

/** The call's arguments, split at its top-level commas (template `${…}`, brackets and nested calls kept whole). */
function argsAt(text: string, open: number): string[] | null {
  const args: string[] = [];
  let depth = 0;
  let start = open + 1;
  for (let i = open + 1; i < text.length; i++) {
    const ch = text[i];
    if (ch === '(' || ch === '[' || ch === '{') depth++;
    else if (ch === ')' || ch === ']' || ch === '}') {
      if (depth === 0) {
        if (ch !== ')') return null;
        args.push(text.slice(start, i).trim());
        return args;
      }
      depth--;
    } else if (ch === ',' && depth === 0) {
      args.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  return null;
}

interface Call {
  file: string;
  line: number;
  edge0: string;
  edge1: string;
}

function smoothstepCalls(): Call[] {
  const calls: Call[] = [];
  for (const path of sources(QUEST)) {
    const text = readFileSync(path, 'utf8');
    const glsl = /\.(glsl|vert|frag)$/.test(path) ? [{ body: text, at: 0 }] : stringBodies(text);
    for (const { body, at } of glsl) {
      const re = /\bsmoothstep\s*\(/g;
      for (let m = re.exec(body); m; m = re.exec(body)) {
        const line = text.slice(0, at + m.index).split('\n').length;
        const args = argsAt(body, m.index + m[0].length - 1);
        expect(args, `${relative(ROOT, path)}:${line}: a smoothstep call that doesn't parse`).not.toBeNull();
        expect(args!.length, `${relative(ROOT, path)}:${line}: smoothstep takes three arguments`).toBe(3);
        calls.push({ file: relative(ROOT, path).split(sep).join('/'), line, edge0: args![0], edge1: args![1] });
      }
    }
  }
  return calls;
}

const LITERAL = /^[+-]?(\d+\.?\d*|\.\d+)$/;
const key = (c: Call) => `${c.file}: smoothstep(${c.edge0}, ${c.edge1}, …)`;

/** The calls whose edges aren't both literals, each looked at: why its first edge is the lower. */
const UNDECIDED: Record<string, string> = {
  'src/quest/cockpit/cabLamps.ts: smoothstep(${HALO_CORE.from.toFixed(2)}, ${HALO_CORE.to.toFixed(2)}, …)': 'HALO_CORE.from < HALO_CORE.to (checked below)',
  'src/quest/cockpit/CabShell.ts: smoothstep(uInnerTan, uOuterTan, …)': 'both come from vignetteTans (checked below over every strength and the 90° off value)',
  'src/quest/stage/cabSky.ts: smoothstep(${SKY_BANDS.horizon0.toFixed(3)}, ${SKY_BANDS.horizon1.toFixed(3)}, …)': 'SKY_BANDS rise (checked below)',
  'src/quest/stage/cabSky.ts: smoothstep(${SKY_BANDS.mid0.toFixed(3)}, ${SKY_BANDS.mid1.toFixed(3)}, …)': 'SKY_BANDS rise (checked below)',
  'src/quest/stage/cabSky.ts: smoothstep(${STAR_HIDE.from.toFixed(2)}, ${STAR_HIDE.to.toFixed(2)}, …)': 'STAR_HIDE.from < STAR_HIDE.to (checked below)',
  'src/quest/stage/gumShader.ts: smoothstep(uQuestGumNear.z, uQuestGumNear.w, …)': 'QUEST_GUM_M.fade < QUEST_GUM_M.none, both over the same metres per unit (checked below)',
  'src/quest/stage/gumShader.ts: smoothstep(uQuestGumNear.x, uQuestGumNear.y, …)': 'QUEST_GUM_M.foldFull < QUEST_GUM_M.fold (checked below)',
  'src/quest/finale/rideShaders.ts: smoothstep(foot - 0.05, foot + 0.04, …)': 'the same value, 0.05 under and 0.04 over',
  'src/quest/finale/rideShaders.ts: smoothstep(foot + 0.08, foot + 0.5, …)': 'the same value, 0.08 and 0.5 over',
  'src/quest/finale/rideShaders.ts: smoothstep(foot, foot + 0.35, …)': 'the same value, and 0.35 over',
  'src/quest/finale/rideShaders.ts: smoothstep(uWave - 5.0, uWave + 7.0, …)': 'the same value, 5 under and 7 over',
  'src/quest/finale/rideShaders.ts: smoothstep(uWave - 2.0, uWave + 3.0, …)': 'the same value, 2 under and 3 over',
  'src/quest/stage/mounds.ts: smoothstep(uDiscloseRadius - 1.5, uDiscloseRadius + 0.5, …)': 'the same radius, 1.5 under and 0.5 over',
  'src/quest/stage/streetShader.ts: smoothstep(${QUEST_SEAL_GOLD.whole.toFixed(1)}, ${QUEST_SEAL_GOLD.gone.toFixed(1)}, …)': 'QUEST_SEAL_GOLD.whole < QUEST_SEAL_GOLD.gone (checked below)',
  'src/quest/stage/streetShader.ts: smoothstep(uQuestNear.x, uQuestNear.y, …)': 'QUEST_STREET_NEAR_M.full < QUEST_STREET_NEAR_M.none (checked below)',
  'src/quest/stage/skyGlow.ts: smoothstep(uEnds.x, uEnds.x + uFeather, …)': 'uFeather (GLOW_FEATHER) is positive',
  'src/quest/stage/skyGlow.ts: smoothstep(uEnds.y - uFeather, uEnds.y, …)': 'uFeather (GLOW_FEATHER) is positive',
  'src/quest/stage/skyGlow.ts: smoothstep(0.0, uTopFeather, …)': 'uTopFeather (GLOW_TOP_FEATHER) is positive',
  'src/quest/stage/ambientMotes.ts: smoothstep(${QUEST_POOL.reach[0].toFixed(2)}, ${QUEST_POOL.reach[1].toFixed(2)}, …)': 'QUEST_POOL.reach rises (checked below)',
  'src/quest/stage/ambientMotes.ts: smoothstep(${QUEST_POOL.reach[2].toFixed(2)}, ${QUEST_POOL.reach[3].toFixed(2)}, …)': 'QUEST_POOL.reach rises (checked below)',
  'src/quest/stage/streetShader.ts: smoothstep(${QUEST_POOL.reach[0].toFixed(2)}, ${QUEST_POOL.reach[1].toFixed(2)}, …)': 'QUEST_POOL.reach rises (checked below)',
  'src/quest/stage/streetShader.ts: smoothstep(${QUEST_POOL.reach[2].toFixed(2)}, ${QUEST_POOL.reach[3].toFixed(2)}, …)': 'QUEST_POOL.reach rises (checked below)',
  'src/quest/stage/ambientMotes.ts: smoothstep(${MOTE_FADE_M.near[0].toFixed(2)}, ${MOTE_FADE_M.near[1].toFixed(2)}, …)': 'MOTE_FADE_M.near rises (checked below)',
  'src/quest/stage/ambientMotes.ts: smoothstep(${MOTE_FADE_M.far[0].toFixed(2)}, ${MOTE_FADE_M.far[1].toFixed(2)}, …)': 'MOTE_FADE_M.far rises (checked below)',
  'src/quest/stage/mounds.ts: smoothstep(0.0, ${MOUND_COLLAR.top.toFixed(2)}, …)': 'MOUND_COLLAR.top is positive (checked below)',
  'src/quest/stage/horizonHaze.ts: smoothstep(${HAZE_FADE_FROM.toFixed(4)}, 2.0, …)': 'HAZE_FADE_FROM < 2 (checked below)',
  'src/quest/stage/streetProps.ts: smoothstep(0.0, uGrow, …)': 'uGrow (GLINT.grow) is positive (checked below)',
  'src/quest/stage/streetProps.ts: smoothstep(aStar.z * 0.55, aStar.z, …)': 'only inside `if (aStar.z > 0.0)`: 0.55 of a positive life, under it',
  'src/quest/stage/streetProps.ts: smoothstep(aStar.z * 0.45, aStar.z, …)': 'only inside `if (aStar.z > 0.0)`: 0.45 of a positive life, under it',
  'src/quest/stage/streetShader.ts: smoothstep(${QUEST_DENSE_PLAQUE.from.toFixed(2)}, ${QUEST_DENSE_PLAQUE.to.toFixed(2)}, …)': 'QUEST_DENSE_PLAQUE.from < .to (checked below)',
  'src/quest/stage/streetShader.ts: smoothstep(0.0, uQuestGiveTune.w, …)': 'setStreetGive clamps giveLiftM >= 0.05 (checked below)',
  'src/quest/stage/streetShader.ts: smoothstep(uQuestGiveTune.y, qCrackMid, …)': 'setStreetGive enforces crackHi >= crackLo + 0.01, qCrackMid is midpoint (checked below)',
  'src/quest/stage/streetShader.ts: smoothstep(qCrackMid, uQuestGiveTune.z, …)': 'setStreetGive enforces crackHi >= crackLo + 0.01, qCrackMid is midpoint (checked below)',
  'src/quest/stage/streetShader.ts: smoothstep(0.0, uQuestGiveTune.w * 1.4, …)': 'setStreetGive clamps giveLiftM >= 0.05 (checked below)',
};

describe('Quest shader smoothstep edges', () => {
  it('finds the Quest shaders’ smoothstep calls', () => {
    expect(smoothstepCalls().length).toBeGreaterThanOrEqual(20);
  });

  it('every smoothstep with two literal edges rises (edge0 < edge1); a falling curve is 1.0 - smoothstep(low, high, x)', () => {
    const literal = smoothstepCalls().filter((c) => LITERAL.test(c.edge0) && LITERAL.test(c.edge1));
    expect(literal.length).toBeGreaterThan(5);
    const falling = literal.filter((c) => !(Number(c.edge0) < Number(c.edge1))).map((c) => `${c.file}:${c.line} smoothstep(${c.edge0}, ${c.edge1}, …)`);
    expect(falling).toEqual([]);
  });

  it('lists every call it can’t decide from the text, and each is one already looked at', () => {
    const undecided = smoothstepCalls().filter((c) => !(LITERAL.test(c.edge0) && LITERAL.test(c.edge1)));
    console.info(`smoothstep calls with edges that aren't both literals (${undecided.length}):\n` + undecided.map((c) => `  ${c.file}:${c.line} smoothstep(${c.edge0}, ${c.edge1}, …)`).join('\n'));
    const unknown = [...new Set(undecided.map(key))].filter((k) => !(k in UNDECIDED));
    expect(unknown, 'look at each new call, then add it to UNDECIDED with its reason').toEqual([]);
  });

  it('the constants behind the listed calls rise', () => {
    expect(HALO_CORE.from).toBeLessThan(HALO_CORE.to);
    expect(STAR_HIDE.from).toBeLessThan(STAR_HIDE.to);
    expect(SKY_BANDS.horizon0).toBeLessThan(SKY_BANDS.horizon1);
    expect(SKY_BANDS.mid0).toBeLessThan(SKY_BANDS.mid1);
    expect(QUEST_GUM_M.foldFull).toBeLessThan(QUEST_GUM_M.fold);
    expect(QUEST_GUM_M.fade).toBeLessThan(QUEST_GUM_M.none);
    expect(QUEST_STREET_NEAR_M.full).toBeLessThan(QUEST_STREET_NEAR_M.none);
    expect(QUEST_SEAL_GOLD.whole).toBeLessThan(QUEST_SEAL_GOLD.gone);
    for (let i = 1; i < QUEST_POOL.reach.length; i++) expect(QUEST_POOL.reach[i - 1]).toBeLessThan(QUEST_POOL.reach[i]);
    expect(MOTE_FADE_M.near[0]).toBeLessThan(MOTE_FADE_M.near[1]);
    expect(MOTE_FADE_M.far[0]).toBeLessThan(MOTE_FADE_M.far[1]);
    expect(MOUND_COLLAR.top).toBeGreaterThan(0);
    expect(GLINT.grow).toBeGreaterThan(0);
    expect(HAZE_FADE_FROM).toBeLessThan(2);
    expect(QUEST_DENSE_PLAQUE.from).toBeLessThan(QUEST_DENSE_PLAQUE.to);
    expect(TUNING.giveLiftM.default).toBeGreaterThan(0);
    expect(TUNING.giveCrackLo.default).toBeLessThan(TUNING.giveCrackHi.default);
    // CabShell's vignette: every strength the overlay takes (its own inner angle), the 90° it uses when off, and a sweep past both caps.
    const inners = [90, ...Array.from({ length: 101 }, (_, i) => vignetteInnerDeg(i / 100)), ...Array.from({ length: 181 }, (_, i) => i)];
    for (const inner of inners) {
      const [lo, hi] = vignetteTans(inner);
      expect(Number.isFinite(hi) && lo < hi, `inner ${inner}°: ${lo} < ${hi}`).toBe(true);
    }
  });

  it('catches a reversed pair, and reads only the strings (the scanner itself, on made-up lines)', () => {
    const src = "// smoothstep(9.0, 1.0, x) in a comment\nconst k = smooth(2, 1, x);\nconst F = `float a = smoothstep(${A.b.toFixed(2)}, 0.2, d); ${['x', 'y'].join(', ')}`;\nconst G = 'smoothstep(0.1, 0.2, q)';";
    const bodies = stringBodies(src).map((b) => b.body);
    expect(bodies).toEqual(["float a = smoothstep(${A.b.toFixed(2)}, 0.2, d); ${['x', 'y'].join(', ')}", 'smoothstep(0.1, 0.2, q)']);
    const text = 'float a = smoothstep(1.0, 0.2, d); float b = 1.0 - smoothstep(0.2, 1.0, d);';
    const first = argsAt(text, text.indexOf('('))!;
    expect(first).toEqual(['1.0', '0.2', 'd']);
    expect(Number(first[0]) < Number(first[1])).toBe(false);
    const second = argsAt(text, text.indexOf('(', text.indexOf('1.0 - ')))!;
    expect(Number(second[0]) < Number(second[1])).toBe(true);
  });
});
