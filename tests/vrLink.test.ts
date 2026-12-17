import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { findHeadset, VR_PAGE_PUBLISHED, vrLinkHtml } from '../src/ui/vrLink';

const ROOT = join(__dirname, '..');
const supports = (answer: boolean) => ({ isSessionSupported: vi.fn(async () => answer) });

describe('the link from the web game to the VR edition', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('is not in any build but the website', () => {
    expect(VR_PAGE_PUBLISHED).toBe(false);
    const scripts = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts as Record<string, string>;
    // The app packages wrap `npm run build`; only the website's build sets the flag.
    expect(scripts.build).toBe('tsc --noEmit && vite build');
    expect(scripts['build:pages']).toContain('scripts/build-pages.mjs');
    expect(readFileSync(join(ROOT, 'scripts/build-pages.mjs'), 'utf8')).toContain("MOUTHLIFE_VR_PAGE: '1'");
    expect(readFileSync(join(ROOT, '.github/workflows/deploy-pages.yml'), 'utf8')).toContain('run: npm run build:pages');
  });

  it('never asks about headsets where the VR page is not published', async () => {
    const xr = supports(true);
    const onFound = vi.fn();
    await findHeadset(onFound, xr, false);
    expect(xr.isSessionSupported).not.toHaveBeenCalled();
    expect(onFound).not.toHaveBeenCalled();
    expect(vrLinkHtml()).toBe('');
  });

  it('stays hidden with no WebXR, no headset, or a browser that refuses to say', async () => {
    vi.stubGlobal('navigator', {}); // a browser without WebXR; Node 20, which deploys the site, has no navigator at all
    const onFound = vi.fn();
    await findHeadset(onFound, undefined, true);
    await findHeadset(onFound, supports(false), true);
    await findHeadset(onFound, { isSessionSupported: async () => Promise.reject(new DOMException('no', 'SecurityError')) }, true);
    expect(onFound).not.toHaveBeenCalled();
    expect(vrLinkHtml()).toBe('');
  });

  it('appears once a headset is found, and is announced only once', async () => {
    const onFound = vi.fn();
    const xr = supports(true);
    await findHeadset(onFound, xr, true);
    await findHeadset(onFound, xr, true);
    expect(xr.isSessionSupported).toHaveBeenCalledTimes(1);
    expect(xr.isSessionSupported).toHaveBeenCalledWith('immersive-vr');
    expect(onFound).toHaveBeenCalledTimes(1);
    expect(vrLinkHtml()).toContain('href="./vr/"');
    expect(vrLinkHtml()).toContain('Play in VR');
  });
});
