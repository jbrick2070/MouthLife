// E1: Streaming soundtrack config for the website's VR build (docs/vr-sprint-plan.md E1).
// Pure helpers with no DOM/three.js dependencies: parses `import.meta.env.QUEST_STREAM_MUSIC`
// and reports whether VR is currently using streamed songs or the built-in synth (offline).

export interface StreamMusicConfig {
  readonly baseUrl: string;
  readonly files: readonly string[];
}

export type MusicSourceKind = 'songs' | 'offline';

/**
 * Parses the build-time `QUEST_STREAM_MUSIC` string (`JSON.stringify({ baseUrl, files })`).
 * Returns `null` when empty, malformed, or listing no files (so the engine stays synth-only).
 */
export function readStreamMusic(raw: string | undefined): StreamMusicConfig | null {
  if (!raw || typeof raw !== 'string') return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return null;
    const obj = parsed as { baseUrl?: unknown; files?: unknown };
    if (typeof obj.baseUrl !== 'string' || obj.baseUrl.length === 0) return null;
    if (!Array.isArray(obj.files)) return null;
    const files = obj.files.filter((f): f is string => typeof f === 'string' && f.length > 0);
    if (files.length === 0) return null;
    return { baseUrl: obj.baseUrl, files };
  } catch {
    return null;
  }
}

/** Browser online status for gating song requests when offline (defaults to true in Node/tests). */
export function isBrowserOnline(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') return true;
  return navigator.onLine;
}

/** Active music source kind: `'songs'` when streaming recordings are configured and online, else `'offline'`. */
export function musicSource(
  recordings: StreamMusicConfig | null,
  online: boolean = isBrowserOnline(),
): MusicSourceKind {
  return recordings !== null && recordings.files.length > 0 && online ? 'songs' : 'offline';
}

/** Page status text matching E1 ("Music: songs" or "Music: built-in (offline)"). */
export function musicSourcePageLabel(kind: MusicSourceKind): string {
  return kind === 'songs' ? 'Music: songs' : 'Music: built-in (offline)';
}

/** Read-only Sound tab row value in VR Settings (capitalized for i18n extraction & Settings card style). */
export function musicSourceRowValue(kind: MusicSourceKind): string {
  return kind === 'songs' ? 'Songs' : 'Built-in (offline)';
}
