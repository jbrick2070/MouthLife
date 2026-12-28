import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MUSIC_TRACK_CANDIDATES, resolveMusicTrack } from '../src/engine/audio/musicTracks';
import { THEMES, selectTheme, type ThemeId } from '../src/engine/audio/musicTheory';
import { CAMPAIGN_PIECES, resolveFinaleTrack } from '../src/config/cityFinale';
import { BONUS_WORLD_IDS, getCartridgeById } from '../src/worlds/worldRegistry';

/** Original set, also a fixture for packs without the extra cities. */
const SHIPPED = [
  'accra.m4a',
  'aurora.m4a',
  'brush_along.m4a',
  'cosmic.m4a',
  'new_orleans.m4a',
  'pulp.m4a',
  'report.m4a',
  'sanctuary.m4a',
  'tokyo.m4a',
  'toronto.m4a',
];

describe('bundled soundtrack resolution (matches the native SunoStreamDeck)', () => {
  it('has a candidate list for every theme', () => {
    for (const id of Object.keys(THEMES) as ThemeId[]) {
      expect(MUSIC_TRACK_CANDIDATES[id].length).toBeGreaterThan(0);
    }
  });

  it('maps every theme to one of the shipped recordings', () => {
    expect(resolveMusicTrack('brush_along', SHIPPED)).toBe('brush_along.m4a');
    expect(resolveMusicTrack('hub', SHIPPED)).toBe('sanctuary.m4a');
    expect(resolveMusicTrack('hub_globe', SHIPPED)).toBe('sanctuary.m4a');
    expect(resolveMusicTrack('hub_ready', SHIPPED)).toBe('sanctuary.m4a');
    expect(resolveMusicTrack('world_1', SHIPPED)).toBe('toronto.m4a');
    expect(resolveMusicTrack('world_2', SHIPPED)).toBe('new_orleans.m4a');
    expect(resolveMusicTrack('world_3', SHIPPED)).toBe('tokyo.m4a');
    expect(resolveMusicTrack('world_4', SHIPPED)).toBe('accra.m4a');
    expect(resolveMusicTrack('world_5', SHIPPED)).toBe('aurora.m4a');
    expect(resolveMusicTrack('cosmic', SHIPPED)).toBe('cosmic.m4a');
    expect(resolveMusicTrack('pulp', SHIPPED)).toBe('pulp.m4a');
    expect(resolveMusicTrack('report', SHIPPED)).toBe('report.m4a');
  });

  it('ships a distinct dive and victory file for each extra city in flight order', () => {
    const files = readdirSync('native-apple/MouthLifeApp/Music');
    BONUS_WORLD_IDS.forEach((worldId, i) => {
      const { hostId } = getCartridgeById(worldId);
      const theme = selectTheme({ mode: 'ARCADE', worldId });
      const flight = CAMPAIGN_PIECES + i;
      expect(resolveMusicTrack(theme, files, null, worldId)).toBe(`${hostId}.m4a`);
      expect(resolveFinaleTrack(flight, files)).toBe(`finale_${hostId}.m4a`);
      // A missing song leaves the dive's original fallback and the flight's own synth intact.
      expect(resolveMusicTrack(theme, SHIPPED, null, worldId)).toBe(resolveMusicTrack(theme, SHIPPED));
      expect(resolveFinaleTrack(flight, files.filter(f => f !== `finale_${hostId}.m4a`))).toBeNull();
      expect(resolveMusicTrack(theme, files)).toBe(resolveMusicTrack(theme, SHIPPED));
    });
  });

  it('prefers canonical ids over friendly names and m4a over mp3', () => {
    expect(resolveMusicTrack('world_1', ['toronto.m4a', 'world_1.mp3'])).toBe('world_1.mp3');
    expect(resolveMusicTrack('world_1', ['toronto.mp3', 'toronto.m4a'])).toBe('toronto.m4a');
    expect(resolveMusicTrack('brush_along', ['Brush.MP3'])).toBe('Brush.MP3');
  });

  it('gives floss and rinse their own music, preferring a dedicated file', () => {
    expect(resolveMusicTrack('brush_along', SHIPPED, 'floss')).toBe('accra.m4a');
    expect(resolveMusicTrack('brush_along', SHIPPED, 'rinse')).toBe('aurora.m4a');
    expect(resolveMusicTrack('brush_along', [...SHIPPED, 'floss.mp3'], 'floss')).toBe('floss.mp3');
    expect(resolveMusicTrack('brush_along', [...SHIPPED, 'rinse.m4a'], 'rinse')).toBe('rinse.m4a');
    // The stage only matters during Brush-Along.
    expect(resolveMusicTrack('hub', SHIPPED, 'floss')).toBe('sanctuary.m4a');
    // Without any stage track, the brushing track keeps playing.
    expect(resolveMusicTrack('brush_along', ['brush_along.m4a'], 'rinse')).toBe('brush_along.m4a');
  });

  it('falls back to background.* and otherwise hands the theme to the synth', () => {
    expect(resolveMusicTrack('pulp', ['background.m4a', 'toronto.m4a'])).toBe('background.m4a');
    expect(resolveMusicTrack('pulp', ['toronto.m4a'])).toBeNull();
    expect(resolveMusicTrack('pulp', [])).toBeNull();
    expect(resolveMusicTrack('pulp', ['pulp.caf', 'notes.txt'])).toBeNull();
  });

  it('keeps only audio in the music folder: the native app ships every file in it', () => {
    // Notes about the music live in docs/music/. A stray document here would be copied into the
    // app that goes to the App Store.
    const files = readdirSync('native-apple/MouthLifeApp/Music').filter((f) => !f.startsWith('.'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(f, f).toMatch(/\.(m4a|mp3|caf|wav)$/);
  });
});
