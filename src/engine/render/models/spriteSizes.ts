// Sizes and counts of the 3D ship's neighbours, apart from the models themselves (spriteModels.ts): the VR edition
// shares EntityBatchRenderer, and must not pull the flat game's model files into its own app.

/** The rolling germ's wheel radius (`SpriteModels.germRadius` in the app). */
export const GERM_RADIUS = 0.55;
/** How far the drawn wheel's middle keeps from a tooth wall: its radius and the few percent teeth are drawn fuller. */
export const GERM_CLEARANCE = 0.62;
/** How much of the city's own colour goes over the crystal and the flower. */
export const SUGAR_TINT = 0.35;
export const COLONY_TINT = 0.08;
export const COMPACT_SPRITES = ['sugar', 'germ', 'colony'] as const;
export type CompactSprite = typeof COMPACT_SPRITES[number];
export const MAX_GERMS = 16;
export const MAX_SUGARS = 8;
export const MAX_COLONIES = 16;
