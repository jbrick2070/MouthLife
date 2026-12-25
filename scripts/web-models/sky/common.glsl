#define PI 3.14159265359
float h13(vec3 p) { uvec3 q = uvec3(ivec3(floor(p))) * uvec3(1597334673u, 3812015801u, 2798796415u); uint n = (q.x ^ q.y ^ q.z) * 1597334673u; n ^= n >> 15u; n *= 2246822519u; n ^= n >> 13u; return float(n >> 8u) / 16777216.; }
vec3 h33(vec3 p) { return vec3(h13(p), h13(p + 71.3), h13(p + 143.7)); }
float vnoise(vec3 p) { vec3 i = floor(p), f = fract(p); vec3 u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(mix(h13(i), h13(i + vec3(1, 0, 0)), u.x), mix(h13(i + vec3(0, 1, 0)), h13(i + vec3(1, 1, 0)), u.x), u.y),
             mix(mix(h13(i + vec3(0, 0, 1)), h13(i + vec3(1, 0, 1)), u.x), mix(h13(i + vec3(0, 1, 1)), h13(i + vec3(1, 1, 1)), u.x), u.y), u.z); }
const mat3 ROT = mat3(0., .8, .6, -.8, .36, -.48, -.6, -.48, .64);
float fbm(vec3 p, int n) { float s = 0., a = .5; for (int i = 0; i < n; i++) { s += a * vnoise(p); p = ROT * p * 2.02 + 17.1; a *= .5; } return s; }
/** Thin bright threads where the noise crosses its middle. */
float ridged(vec3 p, int n) { float s = 0., a = .5, w = 1.; for (int i = 0; i < n; i++) { float r = 1. - abs(2. * vnoise(p) - 1.); r *= r; s += a * r * w; w = clamp(r * 1.6, 0., 1.); p = ROT * p * 2.07 + 9.7; a *= .52; } return s; }
float worley(vec3 p) { vec3 i = floor(p), f = fract(p); float d = 1.; for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(x, y, z); vec3 r = g + h33(i + g) - f; d = min(d, dot(r, r)); } return 1. - sqrt(d); }
vec3 srgb(int hex) { vec3 c = vec3((hex >> 16) & 255, (hex >> 8) & 255, hex & 255) / 255.; return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
float sat(float x) { return clamp(x, 0., 1.); }
/** Star dust: faint round grains, more of them where `many` is higher. */
vec3 dust(vec3 d, float scale, float many) { vec3 g = d * scale, i = floor(g); float s = 0.; vec3 tint = vec3(0.);
  float on = h13(i + 3.1); if (on < many) { vec3 o = .25 + .5 * h33(i); float r = length(fract(g) - o); float b = (1. - smoothstep(.05, .28, r)) * pow(h13(i + 9.7), 3.); s += b; tint += b * mix(vec3(1., .82, .66), vec3(.7, .84, 1.), h13(i + 5.5)); } return tint; }
/** Gradient noise about 0 (-1..1): no blocks in it, for slow soft shapes. */
vec3 grad3(vec3 i) { vec3 g = h33(i) * 2. - 1.; return g / max(length(g), .2); }
float gnoise(vec3 p) { vec3 i = floor(p), f = fract(p); vec3 u = f * f * f * (f * (f * 6. - 15.) + 10.); vec2 o = vec2(0., 1.);
  return 1.4 * mix(mix(mix(dot(grad3(i), f), dot(grad3(i + o.yxx), f - o.yxx), u.x), mix(dot(grad3(i + o.xyx), f - o.xyx), dot(grad3(i + o.yyx), f - o.yyx), u.x), u.y),
             mix(mix(dot(grad3(i + o.xxy), f - o.xxy), dot(grad3(i + o.yxy), f - o.yxy), u.x), mix(dot(grad3(i + o.xyy), f - o.xyy), dot(grad3(i + o.yyy), f - o.yyy), u.x), u.y), u.z); }
float gfbm(vec3 p, int n) { float s = 0., a = .5; for (int i = 0; i < n; i++) { s += a * gnoise(p); p = ROT * p * 2.02 + 11.3; a *= .5; } return s; }
