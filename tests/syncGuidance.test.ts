import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SYNC_GUIDANCE } from '../src/ui/syncGuidance';

const read = (file: string) => readFileSync(join(__dirname, '..', file), 'utf8');
const locales = readdirSync(join(__dirname, '../src/i18n/locales')).filter(f => !f.includes('glossary') && f.endsWith('.json'));

describe('Moving progress between five- and eight-city builds', () => {
  it('gives the same guidance before exporting or restoring on both editions', () => {
    expect(SYNC_GUIDANCE).toContain('Keep the original Sync Code or backup and import it directly');
    expect(JSON.parse(read('src/i18n/strings.en.json'))).toContain(SYNC_GUIDANCE);
    const native = read('native-apple/MouthLifeApp/UI/Sheets/SyncSaveSheet.swift');
    expect(native).toContain(SYNC_GUIDANCE);
    expect(native.match(/SyncGuidance\(\)/g)).toHaveLength(2);
    for (const [file, id, controls] of [
      ['CompanionHubOverlay', 'sync-guidance', ['txt-sync-export', 'btn-copy-sync', 'btn-open-backup', 'btn-download-json', 'txt-sync-import', 'btn-paste-sync', 'btn-apply-sync']],
      ['CosmicIntroOverlay', 'restore-guidance', ['txt-restore-code', 'btn-restore-paste', 'btn-restore-apply']],
    ] as const) {
      const html = read('src/ui/' + file + '.ts');
      const start = html.indexOf('id="' + id + '"');
      expect(start).toBeGreaterThan(0);
      expect(html.slice(start, html.indexOf('</p>', start))).toContain('${SYNC_GUIDANCE}');
      for (const control of controls) {
        const field = html.indexOf('id="' + control + '"');
        expect(field).toBeGreaterThan(start);
        expect(html.slice(field, html.indexOf('>', field))).toContain('aria-describedby="' + id + '"');
      }
    }
  });

  it('clears Apple feedback when the draft changes but keeps the successful import confirmation', () => {
    const native = read('native-apple/MouthLifeApp/UI/Sheets/SyncSaveSheet.swift');
    const [sync, restore] = native.split('public struct SyncRestoreSheet');
    expect(sync).toMatch(/\.onChange\(of: importInput\)\s*\{ _, draft in\s*if statusIsError \|\| !draft\.isEmpty \{ statusMessage = nil \}/);
    expect(restore).toMatch(/\.onChange\(of: importInput\)\s*\{ errorMessage = nil \}/);
  });

  it.each(locales)('%s names all three bonus cities in the warning', file => {
    const locale = JSON.parse(read('src/i18n/locales/' + file));
    const warning = locale[SYNC_GUIDANCE];
    expect(warning).not.toBe(SYNC_GUIDANCE);
    for (const city of ['Geyser Reef', 'Prism Vault', 'Baltimore']) expect(warning).toContain(locale[city]);
  });
});
