import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string): string => readFileSync(join(__dirname, '..', path), 'utf8');

describe('the version the website names in Settings', () => {
  it('is the Android app version, so it moves with each release', () => {
    const versionName = /^\s*versionName "([^"]+)"/m.exec(read('android/app/build.gradle'))?.[1];
    expect(versionName).toMatch(/^\d+\.\d+\.\d+$/);
    expect(JSON.parse(read('package.json')).version).toBe(versionName);
    const lock = JSON.parse(read('package-lock.json'));
    expect([lock.version, lock.packages[''].version]).toEqual([versionName, versionName]);
  });
});
