/**
 * The city stage's painted evening (stageSky.ts), seen again in the finale's sky. Only a part of each strip is
 * used: the part without its painted sun, moon or mountain, since the finale has its own sun and repeats the
 * picture round the sky. Station Aurora keeps its sky: its strip is all aurora, and the finale draws its own.
 */

/** `from` and `wide`: the part of the strip used (shares of its width). `repeats`: how often round the circle (even). */
export interface FinaleSky {
  from: number;
  wide: number;
  repeats: number;
}

export const FINALE_SKIES: Readonly<Record<string, FinaleSky>> = {
  toronto: { from: 0, wide: 0.75, repeats: 4 },
  new_orleans: { from: 0, wide: 0.72, repeats: 4 },
  tokyo: { from: 0, wide: 0.34, repeats: 6 },
  accra: { from: 0.32, wide: 0.68, repeats: 4 },
};

/** How high the strip's top reaches (the dome's height, 0 the horizon, 1 straight up). */
export const FINALE_SKY_TOP = 0.44;
