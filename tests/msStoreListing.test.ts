// The Microsoft Store listing CSV (store/microsoft-store/listing.csv) must import into Partner Center:
// the export's exact layout, Microsoft's limits, and every file it names (store/microsoft-store/RULES.md).
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain .mjs script, checked at run time
import * as ms from '../scripts/ms-store-listing.mjs';

const templateText = readFileSync(ms.TEMPLATE_PATH, 'utf8');

describe('Microsoft Store listing CSV', () => {
  it('reads and writes the Partner Center export byte for byte', () => {
    const rows = ms.parseCsv(templateText);
    expect(templateText.startsWith('﻿')).toBe(true);
    expect(rows.length).toBe(454);
    expect(rows[0]).toEqual(['Field', 'ID', 'Type (Type)', 'default', ...ms.LANGUAGES]);
    expect(rows.filter((r: string[]) => r[0] !== '').length - 1).toBe(429);
    expect(ms.serializeCsv(rows)).toBe(templateText);
  });

  it('quotes commas, quotes and line breaks so they survive a round trip', () => {
    const tricky = [['a,b', 'say "hi"', 'one\ntwo', 'plain', '']];
    const text = ms.serializeCsv(tricky);
    expect(text).toBe('﻿"a,b","say ""hi""","one\ntwo",plain,');
    expect(ms.parseCsv(text)).toEqual(tricky);
  });

  it('has a listing.csv built from the current text files', () => {
    expect(existsSync(ms.CSV_PATH)).toBe(true);
    expect(readFileSync(ms.CSV_PATH, 'utf8')).toBe(ms.buildCsv());
  });

  it('passes every check: layout, limits and the files it names', () => {
    const csvText = readFileSync(ms.CSV_PATH, 'utf8');
    const res = ms.checkListing({ csvText, templateText, folder: ms.STORE_DIR, requireGenerated: false });
    expect(res.errors).toEqual([]);
    expect(res.counts.languages).toBe(10);
    // Only the trailer video is built rather than committed.
    expect(res.skipped.every((f: string) => ms.GENERATED_ONLY.has(f))).toBe(true);
  });

  it('catches the mistakes the import would reject', () => {
    const csvText = readFileSync(ms.CSV_PATH, 'utf8');
    const rows = ms.parseCsv(csvText);
    const col = rows[0].indexOf('fr-fr');
    const at = (field: string) => rows.findIndex((r: string[]) => r[0] === field);
    const broken = rows.map((r: string[]) => [...r]);
    broken[at('Feature1')][col] = 'x'.repeat(201);
    broken[at('SearchTerm1')][col] = 'one two three four five six seven eight nine ten eleven twelve';
    broken[at('DesktopScreenshot1')][col] = 'screenshots/missing.png';
    broken[at('Title')][2] = 'Changed';
    const res = ms.checkListing({ csvText: ms.serializeCsv(broken), templateText, folder: ms.STORE_DIR, requireGenerated: false });
    const all = res.errors.join('\n');
    expect(all).toMatch(/fr-fr Feature1: 201 characters/);
    expect(all).toMatch(/fr-fr SearchTerm1: \d+ characters/);
    expect(all).toMatch(/fr-fr DesktopScreenshot1: "screenshots\/missing.png" must be a path starting "microsoft-store\/"/);
    expect(all).toMatch(/column Type \(Type\) is "Changed"/);
    const lf = ms.checkListing({ csvText: csvText.replace(/\r\n/g, '\n'), templateText, folder: ms.STORE_DIR, requireGenerated: false });
    expect(lf.errors.join('\n')).toMatch(/CRLF/);
  });
});
