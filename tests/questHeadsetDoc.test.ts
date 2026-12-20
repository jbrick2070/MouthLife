import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TUNING } from '../src/quest/tuning';

describe('J4: docs/vr-headset-test.md TUNING references', () => {
  it('references only real TUNING keys defined in src/quest/tuning.ts', () => {
    const doc = readFileSync(join(process.cwd(), 'docs/vr-headset-test.md'), 'utf8');
    const matches = [...doc.matchAll(/TUNING\.([a-zA-Z0-9_]+)/g)].map((m) => m[1]);
    const unique = [...new Set(matches)];
    expect(unique.length).toBeGreaterThan(20);
    const valid = new Set(Object.keys(TUNING));
    const missing = unique.filter((k) => !valid.has(k));
    expect(missing, `Unknown TUNING keys in docs/vr-headset-test.md: ${missing.join(', ')}`).toEqual([]);
  });
});
