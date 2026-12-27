// G2.1: the cab's sky, as numbers (pure: no three.js objects, no WebGL). The colours from a city's
// palette, the stars' size from their angle and the eye's pixels per degree, the twinkle's amplitude,
// and where the moon and the feature stars hang (city bearings: 0 north, 90 east).
//
// The table keeps its own sky (madeWorld.ts); none of this reaches it.

/** The gradient's stops (sRGB hex): deep navy overhead, a teal-blue middle; the horizon is the city's own. */
export const SKY_ZENITH = 0x040a20;
export const SKY_MID = 0x0d4058;

/** A colour as 0..1 channels. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

const toRgb = (hex: number): Rgb => ({ r: ((hex >> 16) & 255) / 255, g: ((hex >> 8) & 255) / 255, b: (hex & 255) / 255 });
const toHex = (c: Rgb): number => (Math.round(clamp01(c.r) * 255) << 16) | (Math.round(clamp01(c.g) * 255) << 8) | Math.round(clamp01(c.b) * 255);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** sRGB hue (degrees, 0..360), saturation and lightness (0..1). */
export function hsl(hex: number): { h: number; s: number; l: number } {
  const { r, g, b } = toRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

function fromHsl(h: number, s: number, l: number): number {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex({ r: r + m, g: g + m, b: b + m });
}

/** The warm light every horizon glow leans toward a little (sRGB). */
export const SKY_WARM = 0xffa868;
/** The horizon glow's lightness floor and lift, and how far it leans warm. */
export const HORIZON_GLOW = { minLightness: 0.3, lift: 0.08, warm: 0.14 } as const;

/** G3: per-city time of day (VR-only). Every zenith stays under lightness 0.1; mid stays SKY_MID (hue 182..202). */
export interface CitySkyTime {
  readonly horizonWarm: number;
  readonly zenithHex: number;
  readonly sunHex: number;
}

/** G3: sunrise, lamplight, neon dusk, sea sun, and Earthlight keyed by `cartridge.hostId`. */
export const CITY_SKY_TIME: Readonly<Record<string, CitySkyTime>> = {
  toronto: { horizonWarm: 0.22, zenithHex: 0x050c24, sunHex: 0xffc68a },
  new_orleans: { horizonWarm: 0.28, zenithHex: 0x080a1c, sunHex: 0xffb86c },
  tokyo: { horizonWarm: 0.1, zenithHex: 0x0b061d, sunHex: 0xd8a8ff },
  accra: { horizonWarm: 0.24, zenithHex: 0x040f22, sunHex: 0xffe09c },
  geyser_reef: { horizonWarm: 0.08, zenithHex: 0x031820, sunHex: 0xaaffde },
  lantern_canals: { horizonWarm: 0.36, zenithHex: 0x170819, sunHex: 0xffaf65 },
  prism_vault: { horizonWarm: 0.05, zenithHex: 0x0d0520, sunHex: 0xc6b8ff },
  orbit_aurora: { horizonWarm: 0.06, zenithHex: 0x020718, sunHex: 0x8ae8ff },
};

/** Looks up the VR time-of-day preset for a city host id (undefined falls back to today's default). */
export function skyTimeFor(hostId: string | undefined): CitySkyTime | undefined {
  return hostId ? CITY_SKY_TIME[hostId] : undefined;
}

/** What a city's painted sky lends to what stands under it (sRGB hex). */
export interface CitySkyLight {
  /** Along its lowest three degrees to the north, right behind the towers' feet. */
  readonly horizon: number;
  /** Thirty degrees up, all the way round: what a wet tooth mirrors. */
  readonly up: number;
}

/**
 * Measured from the shipped pictures (scripts/quest/sky/measureSky.mjs prints these lines: run it after a new bake).
 * The plain gradient keeps its own colours above, for the moment before a sky has loaded.
 */
export const CITY_SKY_LIGHT: Readonly<Record<string, CitySkyLight>> = {
  toronto: { horizon: 0x578098, up: 0x3b5171 },
  new_orleans: { horizon: 0xa26478, up: 0x61446e },
  tokyo: { horizon: 0xb454a2, up: 0x4e2b79 },
  accra: { horizon: 0xe5844b, up: 0x945962 },
  geyser_reef: { horizon: 0x75cec7, up: 0x2e7d75 },
  lantern_canals: { horizon: 0xdf697f, up: 0x703458 },
  prism_vault: { horizon: 0x6052b4, up: 0x261a3b },
  orbit_aurora: { horizon: 0x131a28, up: 0x203545 },
};

/**
 * The horizon's glow for a city (sRGB hex): the cartridge's own sky horizon colour, its hue kept, lifted
 * to at least HORIZON_GLOW.minLightness (plus the lift), and leaned a little toward a warm light, so the
 * horizon is always the brightest part of the sky and each city's has its own colour.
 */
export function horizonGlow(skyHorizonHex: number, time?: CitySkyTime): number {
  const { h, s, l } = hsl(skyHorizonHex);
  const lit = toRgb(fromHsl(h, Math.min(1, s * 1.1), Math.min(0.62, Math.max(HORIZON_GLOW.minLightness, l) + HORIZON_GLOW.lift)));
  const w = toRgb(SKY_WARM);
  const k = time ? time.horizonWarm : HORIZON_GLOW.warm;
  return toHex({ r: lit.r + (w.r - lit.r) * k, g: lit.g + (w.g - lit.g) * k, b: lit.b + (w.b - lit.b) * k });
}

/** The cab sky's three stops for a city (sRGB hex), bottom to top. */
export function skyStops(skyHorizonHex: number, time?: CitySkyTime): { horizon: number; mid: number; zenith: number } {
  return { horizon: horizonGlow(skyHorizonHex, time), mid: SKY_MID, zenith: time ? time.zenithHex : SKY_ZENITH };
}

/**
 * Where the stops sit (sin of the elevation): the horizon glow gives way to the middle between .horizon0
 * and .horizon1, the middle to the zenith between .mid0 and .mid1. The shader and the tests share these.
 */
export const SKY_BANDS = { horizon0: 0.02, horizon1: 0.36, mid0: 0.42, mid1: 0.95 } as const;

const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** The gradient's colour (sRGB hex) at an elevation (degrees), as the shader blends it (ribbon left out). */
export function skyColourAt(skyHorizonHex: number, elevationDeg: number, time?: CitySkyTime): number {
  const s = skyStops(skyHorizonHex, time);
  const y = Math.sin((elevationDeg * Math.PI) / 180);
  const lin = (hex: number) => {
    const c = toRgb(hex);
    const f = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return { r: f(c.r), g: f(c.g), b: f(c.b) };
  };
  const mix = (a: Rgb, b: Rgb, t: number): Rgb => ({ r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t });
  let c = mix(lin(s.horizon), lin(s.mid), smooth(SKY_BANDS.horizon0, SKY_BANDS.horizon1, y));
  c = mix(c, lin(s.zenith), smooth(SKY_BANDS.mid0, SKY_BANDS.mid1, y));
  const enc = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  return toHex({ r: enc(c.r), g: enc(c.g), b: enc(c.b) });
}

/** The round stars' size on screen, pixels: their angle times the eye's pixels per degree, held to 2..9. */
export const STAR_PX = { min: 2, max: 9 } as const;
export function starPixels(sizeDeg: number, pxPerDeg: number): number {
  return Math.min(STAR_PX.max, Math.max(STAR_PX.min, sizeDeg * pxPerDeg));
}

/**
 * Pixels per degree at the middle of an eye: half its viewport's height times the projection's vertical
 * focal term (projectionMatrix[5]), per radian, in degrees. The shader computes the same per eye.
 */
export function pxPerDegree(viewportHeight: number, projection11: number): number {
  return (viewportHeight / 2) * projection11 * (Math.PI / 180);
}

/** The round stars' angles (degrees): from .min, most near it, the brightest few up to .max. */
export const STAR_DEG = { min: 0.1, max: 0.42 } as const;

/** The twinkle's swing (±, a share of the brightness) for the round stars and the feature stars; none under Reduce Motion. */
export const TWINKLE = { dots: 0.15, feature: 0.1 } as const;
export function twinkleAmplitude(kind: keyof typeof TWINKLE, reducedMotion: boolean): number {
  return reducedMotion ? 0 : TWINKLE[kind];
}

/**
 * The moon and the feature stars, in city bearings (azimuth from north toward east, elevation, angle
 * across, all degrees). The moon hangs over the north side, east of Toronto's tower, above the skyline's
 * height from the street, so it is a second way to find north; the five-point feature stars are spread
 * round the sky.
 */
export const MOON = { azimuth: 24, elevation: 44, size: 7.5 } as const;
export const FEATURE_STARS: ReadonlyArray<{ azimuth: number; elevation: number; size: number; color: number }> = [
  { azimuth: -38, elevation: 58, size: 2.4, color: 0xfff1c4 },
  { azimuth: 62, elevation: 66, size: 2.0, color: 0xfff7e0 },
  { azimuth: 140, elevation: 40, size: 2.2, color: 0xffe9b0 },
  { azimuth: -120, elevation: 47, size: 1.8, color: 0xfff7e0 },
  { azimuth: 180, elevation: 70, size: 1.6, color: 0xfff1c4 },
  { azimuth: 96, elevation: 32, size: 1.7, color: 0xffe9b0 },
  { azimuth: -80, elevation: 30, size: 1.6, color: 0xfff1c4 },
  { azimuth: 10, elevation: 78, size: 1.8, color: 0xfff7e0 },
  { azimuth: -160, elevation: 28, size: 1.5, color: 0xffe9b0 },
  { azimuth: 115, elevation: 54, size: 1.4, color: 0xfff1c4 },
  { azimuth: -10, elevation: 30, size: 1.4, color: 0xfff7e0 },
  { azimuth: -60, elevation: 82, size: 1.5, color: 0xffe9b0 },
];

/** A city bearing as a unit direction (x east, y up, z south: north is −z). */
export function bearingDirection(azimuthDeg: number, elevationDeg: number): { x: number; y: number; z: number } {
  const a = (azimuthDeg * Math.PI) / 180;
  const e = (elevationDeg * Math.PI) / 180;
  return { x: Math.sin(a) * Math.cos(e), y: Math.sin(e), z: -Math.cos(a) * Math.cos(e) };
}

/**
 * The ribbon (a soft aurora band): its centre's elevation (degrees) at an azimuth (degrees) and time
 * (seconds); time 0 under Reduce Motion. The shader computes the same.
 */
export const RIBBON = { elevation: 52, swing: 7, swing2: 4, drift: 0.035, drift2: 0.021, width: 5.5, strength: 0.16, color: 0x46e0b4 } as const;
export function ribbonElevation(azimuthDeg: number, timeSec: number): number {
  const a = (azimuthDeg * Math.PI) / 180;
  return RIBBON.elevation + RIBBON.swing * Math.sin(2 * a + timeSec * RIBBON.drift) + RIBBON.swing2 * Math.sin(3 * a - timeSec * RIBBON.drift2);
}
