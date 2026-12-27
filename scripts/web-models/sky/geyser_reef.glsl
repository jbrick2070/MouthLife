// Geyser Reef: blue-green northern night with gold light along the vent field.
#define HORIZON 0x77e3db
#define LOW 0x288594
#define MID 0x137568
#define ZENITH 0x071329
#define RIM 0xfeb993
#define RIM_GAIN 1.12
#define BODY 0x9cd7dd
#define GLOW_AZ 70.
#define CLOUD .44
#define CLOUD_SCALE .63
#define SEED vec3(37.2, 16.8, 12.2)
#define MILKY .09
#define AURORA 3.4
#define AURORA_LOW 0x72ffd2
#define AURORA_HIGH 0x6078ea
#define AURORA_AZ 104.
#define RAYS .17
#define NORTH_CLEAR 65.
#define RANGE_H 0.
#define PEAK_AZ 0.
#define PEAK_W 1.
#define PEAK_H 0.
#define CRYSTAL_A 0x98ffdc
#define CRYSTAL_B 0x92d5e9
#define CRYSTAL_GLOW 0xffedac
#define CONE_H 0.
#define CONE_AZ 0.
#define CONE_W 1.
#define sky atmosphere
#include "city.glsl"
#undef sky

// A Julia set folded through four sky sectors. Each return to a ring in the
// complex plane traces a smaller curled jet inside the previous one.
vec3 sky(vec3 d) {
  vec3 col = atmosphere(d);
  if (d.y < .06) return col;
  float a = atan(d.x, -d.z);
  float x = mod(a + PI * .25, PI * .5) - PI * .25;
  vec2 z = vec2(2.2 * x, 4.2 * (d.y - .32) + .15 * sin(a * 5.));
  float veil = smoothstep(.06, .25, d.y) * (1. - smoothstep(.57, .78, abs(x)));
  float glow = 0., edge = 0.;
  for (int i = 0; i < 17; i++) {
    z = vec2(z.x*z.x - z.y*z.y, 2.*z.x*z.y) + vec2(-.745, .115);
    float r = length(z);
    if (r > 2.5) break;
    float ring = exp(-abs(r - .42) * 14.) * exp(-.092 * float(i));
    glow = max(glow, ring);
    edge = max(edge, ring * smoothstep(-.22, .3, z.y));
  }
  vec3 light = mix(srgb(0x46ffe6), srgb(0xff968c), edge);
  return col + veil * (.36 * glow + .12 * edge) * light;
}
