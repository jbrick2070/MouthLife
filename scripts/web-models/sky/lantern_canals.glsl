// Lantern Canals: warm air above the docks, rose-tinged clouds below a cold violet sky.
#define HORIZON 0xfa7a91
#define LOW 0xae415d
#define MID 0x502753
#define ZENITH 0x1a1236
#define RIM 0xff996c
#define RIM_GAIN 1.19
#define BODY 0xed9ebd
#define GLOW_AZ 95.
#define CLOUD .45
#define CLOUD_SCALE .88
#define SEED vec3(4.7, 13.9, 39.6)
#define MILKY .08
#define AURORA 0.
#define AURORA_LOW 0x36d7c5
#define AURORA_HIGH 0xb67df0
#define AURORA_AZ 16.
#define RAYS .11
#define NORTH_CLEAR 65.
#define RANGE_H 0.
#define PEAK_AZ 0.
#define PEAK_W 1.
#define PEAK_H 0.
#define CRYSTAL_A 0xeb78a1
#define CRYSTAL_B 0xffbe73
#define CRYSTAL_GLOW 0xfdf2ae
#define CONE_H 0.
#define CONE_AZ 0.
#define CONE_W 1.
#define sky atmosphere
#include "city.glsl"
#undef sky

// A shower of lanterns in recursive pairs. Fold across the arch, then
// turn and scale each half toward one of its two smaller child arches.
vec3 sky(vec3 d) {
  vec3 col = atmosphere(d);
  if (d.y < .04) return col;
  float a = atan(d.x, -d.z);
  float x = mod(6. * a / PI + 1., 2.) - 1.;
  vec2 p = vec2(x, (d.y - .31) * 4.4 + .14 * sin(11.*a));
  float fade = smoothstep(.04, .23, d.y) * (1. - smoothstep(.82, 1., abs(x)));
  vec3 lights = vec3(0.);
  for (int i = 0; i < 6; i++) {
    vec2 q = vec2(p.x, p.y * .7);
    float ring = abs(length(q) - .081);
    float rope = abs(length(p + vec2(0., -.91)) - .91);
    float g = .68 * exp(-ring * 64.) + .46 * exp(-length(q) * 11.);
    g += .084 * exp(-rope * 78.) * (1. - smoothstep(.4, .56, abs(p.x)));
    vec3 colour = mix(srgb(0xff9361), srgb(0xffed99), .5 + .5 * cos(float(i) * 2.8));
    lights += colour * g * pow(.82, float(i));
    p = mat2(.9397, -.342, .342, .9397) * (vec2(abs(p.x), p.y) - vec2(.455, .12)) * 1.91;
  }
  return col + fade * lights;
}
