  // Noise on the sphere of directions, so nothing has a seam (same family as scripts/quest/bakeHomeEarth.mjs).
  float th3(vec3 p) { p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
  float tn3(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = mix(mix(th3(i), th3(i + vec3(1,0,0)), f.x), mix(th3(i + vec3(0,1,0)), th3(i + vec3(1,1,0)), f.x), f.y);
    float b = mix(mix(th3(i + vec3(0,0,1)), th3(i + vec3(1,0,1)), f.x), mix(th3(i + vec3(0,1,1)), th3(i + vec3(1,1,1)), f.x), f.y);
    return mix(a, b, f.z);
  }
  const mat3 TROT = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
  float tfbm(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 6; i++) { v += a * tn3(p); p = TROT * p * 2.03; a *= 0.5; } return v; }
  float tfbm3(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 3; i++) { v += a * tn3(p); p = TROT * p * 2.03; a *= 0.5; } return v / 0.875; }
  // Thin bright threads: a ridged sum.
  float tridge(vec3 p) { float v = 0.0; float a = 0.5; float w = 1.0; for (int i = 0; i < 6; i++) { float n = 1.0 - abs(tn3(p) * 2.0 - 1.0); n *= n; v += a * n * w; w = clamp(n * 1.6, 0.0, 1.0); p = TROT * p * 2.07; a *= 0.5; } return v; }
  vec3 tbear(float az, float el) { az = radians(az); el = radians(el); return vec3(sin(az) * cos(el), sin(el), -cos(az) * cos(el)); }
