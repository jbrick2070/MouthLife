/** Pure HUD helpers (no DOM) so timers, wayfinders and hint persistence are unit-testable. */

import { type BindingTable, CONTROL_ACTIONS, type ControlActionName, hidFromCode, hidToken } from '../engine/controls/controlBindings';
import { BONUS_CITIES, bonusCityIndex, HOST_CITIES } from '../config/hostsAndHistory';
import { fillLabels } from '../engine/controls/controlLegend';
import type { WorldSession } from '../engine/sim/WorldSession';

export function formatClock(totalSec: number, pad = false): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${pad ? String(m).padStart(2, '0') : String(m)}:${String(r).padStart(2, '0')}`;
}

export interface TimerPillState {
  text: string;
  warn: boolean; // amber styling
}

/** Pulp Rescue: prominent countdown (amber < 25s). Arcade: elapsed / par. */
export function buildTimerPill(
  mode: 'ARCADE' | 'PULP_RESCUE',
  elapsedSec: number,
  parSec: number,
  remainingRescueSec: number
): TimerPillState {
  if (mode === 'PULP_RESCUE') {
    return { text: `⏱ ${formatClock(Math.ceil(remainingRescueSec), true)}`, warn: remainingRescueSec < 25 };
  }
  return {
    text: `⏱ ${formatClock(elapsedSec)} / ${formatClock(parSec)}`,
    warn: elapsedSec > parSec,
  };
}

export type WayfinderKind = 'site' | 'crystal' | 'dome';
export interface WayfinderTarget {
  x: number;
  z: number;
  kind: WayfinderKind;
}

export interface WayfinderInput {
  sites: Array<{ pos: { x: number; z: number }; districtIdx: number; restored: boolean }>;
  sealedDistricts: boolean[];
  crystals: Array<{ pos: { x: number; z: number }; intact: boolean }>;
  domes: Array<{ cx: number; cz: number }>;
  domesRemaining: boolean;
  scanActive: boolean;
  probe: { x: number; z: number };
}

/**
 * Remaining-objective wayfinders: unrestored Commensal Sites when < 3 remain in an unsealed
 * district, or everything (sites, crystals, EPS domes) while the Dye Bio-Scan is active.
 */
export function selectWayfinderTargets(inp: WayfinderInput, maxSlots: number): WayfinderTarget[] {
  const out: WayfinderTarget[] = [];
  const byDistrict = new Map<number, typeof inp.sites>();
  for (const s of inp.sites) {
    if (s.restored) continue;
    const arr = byDistrict.get(s.districtIdx) ?? [];
    arr.push(s);
    byDistrict.set(s.districtIdx, arr);
  }
  for (const [d, arr] of byDistrict) {
    const open = !inp.sealedDistricts[d];
    if (inp.scanActive || (open && arr.length < 3)) {
      for (const s of arr) out.push({ x: s.pos.x, z: s.pos.z, kind: 'site' });
    }
  }
  if (inp.scanActive) {
    for (const c of inp.crystals) if (c.intact) out.push({ x: c.pos.x, z: c.pos.z, kind: 'crystal' });
    if (inp.domesRemaining) for (const d of inp.domes) out.push({ x: d.cx, z: d.cz, kind: 'dome' });
  }
  out.sort(
    (a, b) =>
      Math.hypot(a.x - inp.probe.x, a.z - inp.probe.z) - Math.hypot(b.x - inp.probe.x, b.z - inp.probe.z)
  );
  return out.slice(0, maxSlots);
}

export interface ClampedPoint {
  x: number;
  y: number;
  onScreen: boolean;
  angleRad: number; // direction from screen centre toward the target
}

export interface ScreenBox {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
}

/** Keep the entire wayfinder pill between the top HUD and bottom thumb deck, including its padding. */
export function wayfinderLabelY(
  projectedY: number,
  hudBottom: number,
  labelHeight: number,
  deckTop: number = Number.POSITIVE_INFINITY
): number {
  const minY = hudBottom + labelHeight / 2 + 4;
  const maxY = deckTop - labelHeight / 2 - 6;
  return Math.min(Math.max(minY, maxY), Math.max(minY, projectedY));
}

/** Find the closest free position at this anchor. Omit the pill if every slot is occupied. */
export function findWayfinderLabelY(
  anchor: ScreenBox,
  hudBottom: number,
  deckTop: number,
  occupied: readonly ScreenBox[]
): number | null {
  const top = hudBottom + anchor.halfH + 4;
  const bottom = deckTop - anchor.halfH - 6;
  if (top > bottom) return null;

  const blockers = occupied.filter(box => Math.abs(anchor.cx - box.cx) < anchor.halfW + box.halfW + 6);
  const target = Math.max(top, Math.min(bottom, anchor.cy));
  const candidates = [target, top, bottom];
  for (const box of blockers) {
    const gap = box.halfH + anchor.halfH + 5;
    candidates.push(box.cy - gap, box.cy + gap);
  }
  let best: number | null = null;
  for (const y of candidates) {
    if (y < top || y > bottom || blockers.some(box => Math.abs(y - box.cy) < box.halfH + anchor.halfH + 4)) continue;
    if (best === null || Math.abs(y - target) < Math.abs(best - target)) best = y;
  }
  return best;
}

/**
 * Clamps a floating world callout (anchored at bottom-centre `(x, bottomY)`) inside the safe
 * gameplay band between the top HUD/toast and bottom thumb/hotkey deck, dodging occupied pills.
 */
export function placeWorldCallout(params: {
  x: number;
  bottomY: number;
  width: number;
  height: number;
  viewportW: number;
  hudBottom: number;
  deckTop: number;
  occupied?: ReadonlyArray<ScreenBox>;
}): { x: number; bottomY: number } {
  const halfW = Math.min(params.viewportW * 0.46, Math.max(24, params.width * 0.5));
  const h = Math.max(20, params.height);
  const halfH = h * 0.5;
  const x = Math.max(halfW + 8, Math.min(params.viewportW - halfW - 8, params.x));
  const minBottomY = params.hudBottom + h + 6;
  const maxBottomY = Math.max(minBottomY, params.deckTop - 8);
  let cy = Math.max(minBottomY, Math.min(maxBottomY, params.bottomY)) - halfH;

  if (params.occupied) {
    for (const box of params.occupied) {
      if (
        Math.abs(x - box.cx) < box.halfW + halfW + 6 &&
        Math.abs(cy - box.cy) < box.halfH + halfH + 4
      ) {
        const aboveCy = box.cy - box.halfH - halfH - 5;
        const belowCy = box.cy + box.halfH + halfH + 5;
        if (aboveCy - halfH >= params.hudBottom + 6) {
          cy = aboveCy;
        } else if (belowCy + halfH <= params.deckTop - 8) {
          cy = belowCy;
        }
      }
    }
  }
  return { x, bottomY: cy + halfH };
}

/** Clamps a projected point to the viewport edge (with margin), preserving direction. */
export function clampToScreen(x: number, y: number, w: number, h: number, margin: number, forceOff = false): ClampedPoint {
  const cx = w / 2;
  const cy = h / 2;
  const dx = x - cx;
  const dy = y - cy;
  const angleRad = Math.atan2(dy, dx);
  const inside = x >= margin && x <= w - margin && y >= margin && y <= h - margin;
  if (inside && !forceOff) return { x, y, onScreen: true, angleRad };
  const hx = w / 2 - margin;
  const hy = h / 2 - margin;
  const sx = dx === 0 ? Infinity : hx / Math.abs(dx);
  const sy = dy === 0 ? Infinity : hy / Math.abs(dy);
  const k = Math.min(sx, sy);
  const kk = Number.isFinite(k) ? k : 0;
  return { x: cx + dx * kk, y: cy + dy * kk, onScreen: false, angleRad };
}

export const HINTS_STORAGE_KEY = 'mouthlife.hintsSeen';

type MiniStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function loadSeenHints(storage?: MiniStorage | null): Set<string> {
  try {
    const s = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    const arr = JSON.parse(s?.getItem(HINTS_STORAGE_KEY) ?? '[]');
    return new Set(Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveSeenHints(seen: Set<string>, storage?: MiniStorage | null): void {
  try {
    const s = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    s?.setItem(HINTS_STORAGE_KEY, JSON.stringify([...seen]));
  } catch {
    /* non-fatal */
  }
}

/** True when a keyboard event target is a text-entry control where single-letter shortcuts must not fire. */
export function isEditableEventTarget(target: unknown): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: unknown; isContentEditable?: unknown; type?: unknown };
  if (el.isContentEditable === true) return true;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = typeof el.type === 'string' ? el.type.toLowerCase() : 'text';
    // Range sliders / checkboxes / buttons are not text-typing fields; text/search/etc. are.
    return type !== 'range' && type !== 'checkbox' && type !== 'radio' && type !== 'button';
  }
  return false;
}

/** What a key event needs for the global and pause key rules. */
interface KeyChord {
  code: string;
  repeat?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}

/** The table's action for a physical key (`KeyboardEvent.code`), or null. */
function boundAction(table: BindingTable, code: string): ControlActionName | null {
  const hid = hidFromCode(code);
  if (hid === null) return null;
  const token = hidToken(hid);
  return CONTROL_ACTIONS.find((a) => table.kbm[a.name].includes(token))?.name ?? null;
}

/**
 * The global keys (DESIGN §2.11): Mute or Full screen when the physical key is bound to one, on
 * every screen and with a modal open, but never while typing in a field, never on a repeat and
 * never with Ctrl, Meta or Alt (Shift does not block). The table cannot put Space, Enter, Esc, Tab
 * or an arrow on them (2-Min Brush and menus own those keys).
 */
export function globalKeyAction(e: KeyChord, target: unknown, table: BindingTable): 'mute' | 'fullscreen' | null {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return null;
  if (isEditableEventTarget(target)) return null;
  const action = boundAction(table, e.code);
  return action === 'mute' || action === 'fullscreen' ? action : null;
}

/**
 * Whether a key toggles the stage's Pause: a key bound to Pause (outside a text field; Esc
 * anywhere), and Esc on the pause sheet, which always resumes as a fixed menu control.
 * `action` is what the table binds the key to.
 */
export function pauseKeyToggles(e: KeyChord, target: unknown, paused: boolean, action: ControlActionName | null): boolean {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return false;
  if (e.code === 'Escape' && paused) return true;
  if (action !== 'pause') return false;
  return e.code === 'Escape' || !isEditableEventTarget(target);
}

/** Enamel stays armored. Only the reef brush counts down. Twin in HudHelpers.swift. */
export function reefArmorLabel(ratio: number, infusionSec: number): string {
  const percent = Math.round(ratio * 100);
  return infusionSec > 0 ? `Armor ${percent}% • Brush ${Math.ceil(infusionSec)}s` : `Fluoride armor ${percent}%`;
}

/**
 * Progressive onboarding: on a new player's very first dive into World 1, suppress the
 * multi-mechanic intro toast on frame 0 so the single top objective ("Restore 10 colonies —
 * scrub glowing rings!") has zero competition until they restore their first colony.
 */
export function shouldShowDiveIntroToast(
  mode: 'ARCADE' | 'PULP_RESCUE',
  worldId: string,
  world1Completed: boolean
): boolean {
  if (mode === 'PULP_RESCUE') return true;
  if (worldId !== 'world_1') return true;
  return world1Completed;
}

type VaultGoal = 'closer' | 'edges' | 'ring' | 'restored';

/** Shared by the flat renderer and objective. Only the center read runs at frame rate. */
export function openVaultDome({ cartridge, probePos, grid }: WorldSession) {
  if (cartridge.hostId !== 'prism_vault' || !cartridge.epsDomes) return;
  for (const dome of cartridge.epsDomes) {
    const dx = probePos.x - dome.cx, dz = probePos.z - dome.cz;
    if (dx * dx + dz * dz < 5.2 * 5.2) { // same reach as smart dome aim
      return grid.isEpsArmoredAt(dome.cx, dome.cz) ? undefined : dome;
    }
  }
}

/** Each Vault dome covers one helper. A center hit opens a lane, not necessarily the rim.
 * Only check the nearby footprint at HUD refresh rate. Swift twin: vaultGoal(for:). */
export function vaultGoal(session: WorldSession): VaultGoal | undefined {
  const dome = openVaultDome(session);
  if (!dome) return;
  const { cx, cz, radius } = dome;
  // At the limit of smart aim, the far side can still be out of reach.
  if (session.grid.hasEpsArmorIn(cx, cz, radius)) {
    return Math.hypot(session.probePos.x - cx, session.probePos.z - cz) > radius ? 'closer' : 'edges';
  }
  const site = session.sites.find(s => s.pos.x === cx && s.pos.z === cz);
  if (site) return site.restored || session.sealedDistricts[site.districtIdx] ? 'restored' : 'ring';
}

export interface ObjectiveInput {
  mode: 'ARCADE' | 'PULP_RESCUE';
  worldCleanRatio: number;
  districtClean: number[];
  sealed: boolean[];
  /** Unrestored Commensal sites located in districts that are not yet sealed. */
  sitesLeftOpen: number;
  domesRemaining: boolean;
  vaultGoal?: VaultGoal;
  surgeReady: boolean;
  sealRatio?: number;
  rescueTargetRatio?: number;
  rescueRemainingSec?: number;
  acidLockSec?: number;
}

/** The labels the goal line names (2.3c): the legend's Floss and Surge. */
export interface ObjectiveKeys {
  floss: string;
  surge: string;
}

/** `keys: true`: the legacy keys, as before 2.3c. */
const LEGACY_OBJECTIVE_KEYS: ObjectiveKeys = { floss: 'E', surge: 'Q' };

/**
 * One-line, always-truthful breadcrumb naming the single next thing a stage still needs.
 * Pure + deterministic so it is unit-testable; never blocks gameplay (it only advises).
 * `keys: false` gives the lines without keyboard hints ("[Q]"), for touch screens and the native
 * app: they are whole sentences of their own, so every language translates them cleanly (cutting
 * "[Q]" out of a translated line left Japanese starting mid-sentence). Labels (2.3c, A11) go into
 * the key lines in place of the legacy E and Q: "🛡️ Crack the dome: Floss [L] or Surge [;]!". A
 * line with labels is a template filled after translation: the matcher translates it by pattern.
 */
export function computeObjectiveBreadcrumb(inp: ObjectiveInput, keys: boolean | ObjectiveKeys = true): string {
  const k = keys === true ? LEGACY_OBJECTIVE_KEYS : keys === false ? null : keys;
  if (inp.mode === 'PULP_RESCUE') {
    const target = inp.rescueTargetRatio ?? 0.85;
    const left = Math.max(0, Math.ceil((target - inp.worldCleanRatio) * 100));
    if (left <= 0) return 'Patching… the pulp is safe!';
    if (inp.rescueRemainingSec === undefined) return `Pulp: ${left}% more, scrub!`;
    const secLeft = Math.max(0, Math.ceil(inp.rescueRemainingSec));
    return `Pulp: ${left}% more • ${secLeft}s left, scrub!`;
  }
  const seal = inp.sealRatio ?? 0.9;
  const openIdx: number[] = [];
  inp.sealed.forEach((s, i) => {
    if (!s) openIdx.push(i);
  });
  if (inp.sealed.length > 0 && openIdx.length === 0) return '✨ All zones sealed, you did it!';
  if ((inp.acidLockSec ?? 0) > 0) return `Acid clock ${Math.ceil(inp.acidLockSec!)}s, use Saliva Spring!`;
  if (inp.vaultGoal === 'ring') return 'Scrub the glowing ring!';
  if (!inp.surgeReady) {
    if (inp.vaultGoal === 'closer') return 'Move closer to the dome';
    if (inp.vaultGoal === 'edges') return k ? fillLabels('Floss [{0}] around the edges!', [k.floss]) : 'Floss around the edges!';
  }
  if (inp.domesRemaining && (inp.vaultGoal !== 'restored' || !inp.sitesLeftOpen)) return k ? fillLabels('🛡️ Crack the dome: Floss [{0}] or Surge [{1}]!', [k.floss, k.surge]) : '🛡️ Crack the dome: Floss or Surge!';
  if (inp.sitesLeftOpen === 1) return '1 helper colony left, follow ➤ Colony!';
  if (inp.sitesLeftOpen > 1) return `Restore ${inp.sitesLeftOpen} colonies, scrub glowing rings!`;
  const worst = openIdx.reduce(
    (best, i) => (inp.districtClean[i] < inp.districtClean[best] ? i : best),
    openIdx[0] ?? 0
  );
  const worstPct = Math.round((inp.districtClean[worst] ?? 0) * 100);
  const nearly = openIdx.every((i) => (inp.districtClean[i] ?? 0) >= seal - 0.12);
  if (nearly && inp.surgeReady) {
    if (openIdx.length > 1) return k ? fillLabels('Almost clean! Fire Fluoride Surge [{0}] to seal!', [k.surge]) : 'Almost clean! Fire Fluoride Surge to seal!';
    return k ? fillLabels('Fire Fluoride Surge [{0}] to seal final district!', [k.surge]) : 'Fire Fluoride Surge to seal final district!';
  }
  if (nearly) return `Sweep D${worst + 1} (${worstPct}% → ${Math.round(seal * 100)}%) to seal it!`;
  if (inp.surgeReady) return k ? fillLabels('Scrub enamel → fire Surge [{0}] to seal!', [k.surge]) : 'Scrub enamel → fire Surge to seal!';
  return k ? fillLabels('Scrub enamel → bring back colonies → Surge [{0}]!', [k.surge]) : 'Scrub enamel → bring back colonies → Surge!';
}

/**
 * The goal line for a phone's one-line HUD, where the full sentence was cut off mid-word
 * ("Restore 10 colonie…"): just the goal. The how-to half stays on wider screens and in the
 * pause card, which always shows the full line.
 */
export function compactObjectiveBreadcrumb(inp: ObjectiveInput, keys: boolean | ObjectiveKeys = true): string {
  const full = computeObjectiveBreadcrumb(inp, keys);
  const n = inp.sitesLeftOpen;
  if (full === `Restore ${n} colonies, scrub glowing rings!`) return `Restore ${n} colonies`;
  if (full === '1 helper colony left, follow ➤ Colony!') return '1 colony left, follow ➤';
  return full;
}

/** A zone's rectangle on the tooth, as a stage declares it. */
export interface ZoneRect {
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

/**
 * The zone a point on the tooth belongs to: the first one it is inside, else the nearest.
 * -1 when the stage has no zones. Swift twin: `zoneIndexAt` in `HudHelpers.swift`.
 */
export function zoneIndexAt(x: number, z: number, districts: readonly ZoneRect[]): number {
  let best = -1;
  let bestDistSq = Infinity;
  for (let i = 0; i < districts.length; i++) {
    const b = districts[i].bounds;
    const dx = x < b.minX ? b.minX - x : x > b.maxX ? x - b.maxX : 0;
    const dz = z < b.minZ ? b.minZ - z : z > b.maxZ ? z - b.maxZ : 0;
    const d = dx * dx + dz * dz;
    if (d < bestDistSq) {
      bestDistSq = d;
      best = i;
    }
  }
  return best;
}

/** One segment of the HUD's zone bar. */
export interface ZoneBarSegment {
  /** 0..1: how far the zone is toward the clean share that seals it (1 once sealed). */
  fill: number;
  sealed: boolean;
  /** The zone HYDRA-1 is in. */
  here: boolean;
}

/** How full one zone's segment is: its clean share toward the share that seals it (1 once sealed). */
export function zoneSegmentFill(clean: number, sealed: boolean, sealRatio = 0.9): number {
  if (sealed) return 1;
  const share = Number.isFinite(clean) && sealRatio > 0 ? clean / sealRatio : 0;
  return Math.min(1, Math.max(0, share));
}

/**
 * The zone bar: one segment per zone, in the stage's own order (left to right). A segment is full
 * when its zone is clean enough to seal, and sealed once its helper spots are back too.
 * Pure, so both editions draw the same bar. Swift twin: `zoneBarModel` in `HudHelpers.swift`.
 */
export function zoneBarModel(
  districtClean: readonly number[],
  sealed: readonly boolean[],
  hereIndex: number,
  sealRatio = 0.9
): ZoneBarSegment[] {
  return districtClean.map((clean, i) => {
    const isSealed = Boolean(sealed[i]);
    return { fill: zoneSegmentFill(clean, isSealed, sealRatio), sealed: isSealed, here: i === hereIndex };
  });
}

/** A cast that cracks armor or fires while the alley Zip prompt is already visible needs no extra miss callout. */
export function shouldHintFlossMiss(
  zipped: boolean,
  targetsHit: number,
  epsCellsCracked: number,
  zipPromptActive = false
): boolean {
  return !zipped && targetsHit === 0 && epsCellsCracked === 0 && !zipPromptActive;
}

/**
 * Landscape phones place the hub/report deck in a right-hand column. Returns how far to shift the
 * 3D view left and how much to back the camera off so the arch fits the free left side.
 */
export function sideLayoutFraming(
  viewW: number,
  viewH: number,
  deckLeft: number,
  deckRight: number,
  archFraction = 0.52
): { sideFrac: number; shiftX: number; dolly: number } | null {
  if (!(viewW > viewH) || deckLeft <= viewW * 0.3 || deckLeft >= viewW) return null;
  // A side column hugs the right edge. A bottom card centred on a wide window can also start past
  // 30% of the width, but it leaves as much room on its right as on its left: keep that one centred.
  const rightGap = viewW - deckRight;
  if (rightGap < 0 || rightGap > deckLeft * 0.5) return null;
  const sideFrac = deckLeft / viewW;
  return {
    sideFrac,
    shiftX: deckLeft * 0.5 - viewW * 0.5,
    dolly: Math.max(1, archFraction / (sideFrac * 0.92)),
  };
}

/**
 * Matches the mobile/compact HUD media query: narrow portrait/phablet (`<= 700px`) or
 * short-height landscape phone (`viewW > viewH && viewH <= 520`).
 */
export function isCompactViewport(viewW: number, viewH: number): boolean {
  return viewW <= 700 || (viewW > viewH && viewH <= 520);
}

/**
 * On a touch screen the fixed thumbstick is always there, bottom-left, as in the native app: steering
 * with a finger on the tooth would otherwise compete with the ability buttons. Touching the tooth
 * still steers too. With a mouse the stick appears only when the player turns Steer OFF.
 */
export function shouldShowVirtualThumbPad(params: {
  pointerSteerEnabled: boolean;
  compactViewport: boolean;
  coarsePointer: boolean;
}): boolean {
  return params.coarsePointer || !params.pointerSteerEnabled;
}

/**
 * Concise touch-first prompt on mobile so the floating interdental Zip pill never covers the alley,
 * while preserving the full keyboard/mouse prompt on desktop.
 */
export function formatZipPromptText(
  inZipRange: boolean,
  compactViewport: boolean,
  /** The table's Zip line (`zipReadyText`). */
  desktopReadyText: string
): string {
  if (compactViewport) {
    return inZipRange ? '🧵 Tap to Zip!' : '🦷 Closer to Zip';
  }
  return inZipRange ? desktopReadyText : '🦷 Narrow Alley - Move Closer to Zip';
}

/**
 * Strips desktop keyboard bracket hints (`[Q]`, `[;]`, `[ù]`, `(E)`, `WASD + Space`) on compact touch screens
 * so transient gameplay toasts stay short and never wrap into multi-line banners.
 */
export function compactToastText(msg: string, compactViewport: boolean): string {
  if (!compactViewport || !msg) return msg;
  return msg
    .replace(/\s*\(or WASD \+ Space\)/gi, '')
    .replace(/Press Q\s*(?:\/|or)\s*tap Surge/gi, 'Tap Surge')
    .replace(/E\s*\/\s*🧵 Floss/g, '🧵 Floss')
    .replace(/\s*\[[^\]\s]{1,12}\]/gu, '') // key and button labels: [E], [;], [Ù], [Esc], [LB] (2.3c: up to 12)
    .replace(/\s*\([EQ]\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Emoji runs (with their variation selectors, skin tones and joiners). They decorate toasts and
 * banners; a screen reader would read each one out by name ("rotating light", "seedling").
 */
const EMOJI_RUN = /(?:\p{Extended_Pictographic}(?:\uFE0F|\uFE0E|[\u{1F3FB}-\u{1F3FF}]|\u200D\p{Extended_Pictographic})*)+/gu;

/** Splits text into plain words and decorative emoji, in order; empty pieces are dropped. */
export function splitDecorativeEmoji(text: string): { text: string; emoji: boolean }[] {
  const out: { text: string; emoji: boolean }[] = [];
  let at = 0;
  for (const m of text.matchAll(EMOJI_RUN)) {
    const start = m.index ?? 0;
    if (start > at) out.push({ text: text.slice(at, start), emoji: false });
    out.push({ text: m[0], emoji: true });
    at = start + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), emoji: false });
  return out;
}

/**
 * Writes `text` into `el` with every emoji in an `aria-hidden` span: seen, but not read out.
 * DOM nodes, not HTML, so the text is never parsed as markup.
 */
export function setTextHidingEmoji(el: HTMLElement, text: string): void {
  const doc = el.ownerDocument ?? document;
  el.replaceChildren(
    ...splitDecorativeEmoji(text).map((part) => {
      if (!part.emoji) return doc.createTextNode(part.text);
      const span = doc.createElement('span');
      span.setAttribute('aria-hidden', 'true');
      span.textContent = part.text;
      return span;
    })
  );
}

export interface RecommendedDiveChoice {
  worldId: string;
  stageNumber: number | null; // 1..N when recommending next uncleared campaign stage; null when all cleared
}

/**
 * True when a campaign world can be launched: World 1 is always open; Worlds 2..5 unlock when
 * already marked unlocked/completed, when the preceding campaign stage is cleared, or when the
 * city's Habit Stamp milestone is met.
 */
export function isCampaignWorldUnlocked(
  worldId: string,
  worlds: Readonly<Record<string, { unlocked?: boolean; completed?: boolean } | undefined>>,
  totalBrushStamps = 0,
  unlockStampsRequired = Number.POSITIVE_INFINITY,
  campaignWorldIds: readonly string[] = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5']
): boolean {
  if (worldId === 'world_1') return true;
  const rec = worlds[worldId];
  if (rec?.unlocked || rec?.completed) return true;
  const stop = bonusCityIndex(worldId);
  if (stop >= 0) {
    return HOST_CITIES.every((c) => worlds[c.worldId]?.completed)
      && BONUS_CITIES.slice(0, stop).every((c) => worlds[c.worldId]?.completed);
  }
  if (totalBrushStamps >= unlockStampsRequired) return true;
  const idx = campaignWorldIds.indexOf(worldId);
  if (idx > 0 && worlds[campaignWorldIds[idx - 1]]?.completed) return true;
  return false;
}

/**
 * Picks the next uncleared (and unlocked) campaign world for the primary Hub Dive CTA so players
 * advance through Worlds 1..5 in one tap without hunting through the Globe strip; falls back to the
 * player's Home City world once all campaign worlds are cleared.
 */
export function pickRecommendedDiveWorld(
  completedWorlds: Readonly<Record<string, { unlocked?: boolean; completed?: boolean } | undefined>>,
  homeWorldId: string,
  campaignWorldIds: readonly string[] = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5']
): RecommendedDiveChoice {
  for (let i = 0; i < campaignWorldIds.length; i++) {
    const id = campaignWorldIds[i];
    if (!completedWorlds[id]?.completed && isCampaignWorldUnlocked(id, completedWorlds, 0, Number.POSITIVE_INFINITY, campaignWorldIds)) {
      return { worldId: id, stageNumber: i + 1 };
    }
  }
  const homeUnlocked = isCampaignWorldUnlocked(
    homeWorldId,
    completedWorlds,
    0,
    Number.POSITIVE_INFINITY,
    campaignWorldIds
  );
  return { worldId: homeUnlocked ? homeWorldId : (campaignWorldIds[0] ?? 'world_1'), stageNumber: null };
}

/**
 * Where to go after winning `worldId`: the first campaign city not cleaned yet, or, once all five are
 * clean, the one after it. Null after the last city with all five clean, and for a world outside the
 * campaign. Native twin: `cityAfterWin` in HudHelpers.swift.
 */
export function cityAfterWin(
  worldId: string,
  worlds: Readonly<Record<string, { completed?: boolean } | undefined>>,
  campaignWorldIds: readonly string[] = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5']
): string | null {
  const place = campaignWorldIds.indexOf(worldId);
  if (place < 0) return null;
  const unfinished = campaignWorldIds.find((id) => id !== worldId && !worlds[id]?.completed);
  return unfinished ?? campaignWorldIds[place + 1] ?? null;
}

// The victory screen offers a side trip once all five campaign cities are clean.
export function reportNextCity(
  worldId: string,
  worlds: Readonly<Record<string, { completed?: boolean } | undefined>>,
  campaignIds: readonly string[],
  bonusIds: readonly string[]
): string | null {
  if (campaignIds.includes(worldId) && campaignIds.every((id) => worlds[id]?.completed)) {
    return bonusIds.find((id) => !worlds[id]?.completed) ?? bonusIds[0] ?? null;
  }
  return cityAfterWin(worldId, worlds, bonusIds.includes(worldId) ? bonusIds : campaignIds);
}

/**
 * A campaign city's place (1-5) for the Home button's "Dive 4 of 5", taken from the world the button
 * launches; null for anything outside the campaign. Native twin: `campaignStageNumber` in HudHelpers.swift.
 */
export function campaignStageNumber(
  worldId: string,
  campaignWorldIds: readonly string[] = ['world_1', 'world_2', 'world_3', 'world_4', 'world_5']
): number | null {
  const idx = campaignWorldIds.indexOf(worldId);
  return idx >= 0 ? idx + 1 : null;
}

/**
 * "Accra & Colorado Springs" -> "Accra", "Station Aurora (408 km LEO)" -> "Station Aurora": the city's
 * short name for the Home Dive button. Native twin: `shortCityName` in HudHelpers.swift.
 */
export function shortCityName(city: string): string {
  return city.split(' & ')[0].replace(/\s*\(.*\)\s*$/, '').trim();
}

/**
 * Counts how many locked Lab upgrades the player can currently afford with Fluoride Ions,
 * surfacing a subtle badge on the collapsed mobile `▴ More` / Upgrades buttons.
 */
export function countAffordableLockedUpgrades(
  fluorideIons: number,
  unlockedIds: readonly string[],
  catalog: ReadonlyArray<{ id: string; ionCost: number }>
): number {
  const unlocked = new Set(unlockedIds);
  let count = 0;
  for (const item of catalog) {
    if (!unlocked.has(item.id) && fluorideIons >= item.ionCost) {
      count++;
    }
  }
  return count;
}

/**
 * Pure threshold rule for bottom-sheet drag-to-dismiss on mobile headers:
 * dismiss if pulled down >= 56px or flicked downward quickly (>= 28px at >= 0.45 px/ms).
 */
export function shouldDismissSheetSwipe(deltaY: number, elapsedMs: number): boolean {
  if (deltaY >= 56) return true;
  if (deltaY >= 28 && elapsedMs > 0 && deltaY / elapsedMs >= 0.45) return true;
  return false;
}

/**
 * Attaches touch/pointer pull-down-to-dismiss to a `.modal-header-sticky` inside `.modal-sheet`.
 * Ignores taps/drags starting on interactive buttons inside the header.
 */
export function bindBottomSheetSwipeClose(
  headerEl: HTMLElement | null | undefined,
  sheetEl: HTMLElement | null | undefined,
  onDismiss: () => void
): void {
  if (!headerEl || !sheetEl) return;
  let activePointerId: number | null = null;
  let startY = 0;
  let startMs = 0;
  let lastDy = 0;

  headerEl.addEventListener('pointerdown', (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest('button, a, input, select, textarea')) return;
    activePointerId = e.pointerId;
    startY = e.clientY;
    startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    lastDy = 0;
    sheetEl.style.transition = 'none';
    try {
      headerEl.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  });

  headerEl.addEventListener('pointermove', (e: PointerEvent) => {
    if (activePointerId !== e.pointerId) return;
    lastDy = Math.max(0, e.clientY - startY);
    sheetEl.style.transform = lastDy > 0 ? `translate3d(0, ${lastDy.toFixed(1)}px, 0)` : '';
  });

  const finish = (e: PointerEvent, cancelled: boolean) => {
    if (activePointerId !== e.pointerId) return;
    activePointerId = null;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dy = Math.max(0, e.clientY - startY, lastDy);
    sheetEl.style.transition = 'transform 0.18s ease-out';
    sheetEl.style.transform = '';
    if (!cancelled && shouldDismissSheetSwipe(dy, nowMs - startMs)) {
      onDismiss();
    }
  };

  headerEl.addEventListener('pointerup', (e) => finish(e, false));
  headerEl.addEventListener('pointercancel', (e) => finish(e, true));
  headerEl.addEventListener('lostpointercapture', (e) => finish(e, true));
}

/**
 * The Floss ring: a tap flosses with automatic aim (`null`), a drag flosses the way it was
 * dragged. One finger at a time holds the ring. Returns `release`, which lets go of that finger
 * without flossing (pause, a hidden page, a lost window, the HUD going away): the ring would
 * otherwise wait for a "lifted" that may never come and take no other finger meanwhile, and a
 * finger lifted after the pause card opened must not floss on Resume.
 */
export function bindFlossRing(
  ring: HTMLElement,
  onFloss: (aim: { x: number; z: number } | null) => void
): () => void {
  let flossPid: number | null = null;
  let startX = 0;
  let startY = 0;

  const release = (): void => {
    flossPid = null;
    ring.style.removeProperty('border-color');
  };

  ring.addEventListener('pointerdown', (e: PointerEvent) => {
    if (flossPid !== null || e.button !== 0) return;
    flossPid = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    try {
      ring.setPointerCapture(e.pointerId);
    } catch {
      /* the ring works without it; a throw here must not leave the finger half taken */
    }
    ring.style.borderColor = '#2dd4bf';
  });

  const clearRing = (e: PointerEvent): boolean => {
    if (e.pointerId !== flossPid) return false;
    release();
    return true;
  };

  ring.addEventListener('pointerup', (e: PointerEvent) => {
    if (!clearRing(e)) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    const dist = Math.hypot(dx, dy);
    onFloss(dist > 14 ? { x: dx / dist, z: dy / dist } : null);
  });
  ring.addEventListener('pointercancel', clearRing);
  ring.addEventListener('lostpointercapture', clearRing);
  return release;
}
