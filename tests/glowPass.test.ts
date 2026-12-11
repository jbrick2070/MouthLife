import { describe, expect, it } from 'vitest';
import { GlowPass } from '../src/engine/render/GlowPass';

describe('GlowPass.strengthFor', () => {
  it('never glows on the low level', () => {
    expect(GlowPass.strengthFor('low', false, false)).toBe(0);
    expect(GlowPass.strengthFor('low', true, true)).toBe(0);
  });

  it('skips the glow on a stage on a touch screen, like the native stage', () => {
    expect(GlowPass.strengthFor('ultra', true, true)).toBe(0);
    expect(GlowPass.strengthFor('medium', true, true)).toBe(0);
  });

  it('keeps the glow on home screens of touch devices and everywhere with a mouse', () => {
    expect(GlowPass.strengthFor('ultra', false, true)).toBe(0.55);
    expect(GlowPass.strengthFor('medium', false, true)).toBe(0.42);
    expect(GlowPass.strengthFor('ultra', true, false)).toBe(0.55);
    expect(GlowPass.strengthFor('medium', true, false)).toBe(0.42);
  });
});
