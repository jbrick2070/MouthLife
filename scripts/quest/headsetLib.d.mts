import type { SceneTimingStats } from '../../src/quest/frameTimer';

export interface AdbDevice {
  serial: string;
  state: string;
  manufacturer?: string;
}
export function parseAdbDevices(text: string): AdbDevice[];
export function chooseHeadset(devices: AdbDevice[]): { serial: string; error: null } | { serial: null; error: string };
export function devtoolsSockets(procNetUnix: string): string[];
export const PAGE_SNAPSHOT: string;
export function entryScript(html: string): string | null;
export function buildAction(served: string | null, shown: string | null, presenting: boolean): 'same' | 'reload' | 'wait' | 'unknown';
export const PAGE_BUILD: string;

export interface Snapshot {
  now: number;
  loadedAt: number;
  presenting: boolean;
  frames: number;
  xrFrames: number;
  cityId: string | null;
  home: boolean;
  prologue: boolean;
  lastError: string | null;
  drawBudget: { calls: number; triangles: number; programs: number };
  hands: unknown;
  timer: { enabled: boolean; current: SceneTimingStats | null };
  readMs: number;
}
export interface Reading {
  type: 'reading';
  t: string;
  run: number;
  place: string;
  presenting: boolean;
  held: boolean;
  fps: number | null;
  onTimePct: number | null;
  targetHz: number | null;
  totalFrames: number;
  overBudgetFrames: number | null;
  missedFrames: number;
  medianMs: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  calls: number;
  triangles: number;
}
export interface ReaderState {
  run: number;
  place: string;
}
export function readLine(snap: Snapshot, before: ReaderState | null, time: string): { reading: Reading; state: ReaderState; reloaded: boolean };
export function formatLine(reading: Reading): string;

export interface LogEntry {
  type: string;
  t: string;
  [key: string]: unknown;
}
export function parseLog(text: string): LogEntry[];
export interface SummaryRow {
  place: string;
  samples: number;
  medianMs: number | null;
  p95Ms: number | null;
  p99Ms: number | null;
  onTimePct: number | null;
  missedFrames: number;
  worst: { t: string; p99Ms: number | null; fps: number | null };
}
export function summarize(entries: readonly object[]): { rows: SummaryRow[]; notes: LogEntry[] };
export function formatSummary(summary: ReturnType<typeof summarize>): string;
export function tuneHint(name: string): string | null;
