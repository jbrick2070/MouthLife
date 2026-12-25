// A city's sky in every direction. North is ahead (-z), where the real 3D skyline stands: there the picture keeps to
// the plain glow near the horizon. Everywhere else a far range of enamel crystal stands along it.
#ifndef MOON_CLEAR
#define MOON_CLEAR vec2(.20, 24.)   // how much the clouds open round the moon, and how far (degrees)
#endif
const float D2R = PI / 180.;
vec3 bearing(float az, float el) { return vec3(sin(az * D2R) * cos(el * D2R), sin(el * D2R), -cos(az * D2R) * cos(el * D2R)); }
vec3 gradient(float y, float glowSide) {
  vec3 hor = srgb(HORIZON) * mix(.62, 1.12, glowSide);
  vec3 c = mix(hor, srgb(LOW), smoothstep(.0, .20, y));
  c = mix(c, srgb(MID), smoothstep(.12, .50, y));
  return mix(c, srgb(ZENITH), smoothstep(.38, .95, y));
}
// ---- clouds: a real layer of them, marched through and lit from the afterglow, the moon and the city below
const float R0 = 60., C0 = 1.0, C1 = 2.35;
float density(vec3 p, bool fine) {
  float h = (length(p + vec3(0., R0, 0.)) - R0 - C0) / (C1 - C0);
  if (h < 0. || h > 1.) return 0.;
  vec3 q = p * CLOUD_SCALE + SEED;
  float big = fbm(q * .42, 4);
  // The moon (24 degrees round, 44 up) hangs in a gap of its own.
  float off = acos(clamp(dot(normalize(p), bearing(24., 44.)), -1., 1.)) / D2R;
  big -= MOON_CLEAR.x * exp(-pow(off / MOON_CLEAR.y, 2.)) + .10 * exp(-pow(off / 8., 2.));
  float cover = smoothstep(1. - CLOUD, 1. - CLOUD + .22, big + .10);
  if (cover <= 0.) return 0.;
  float puffs = worley(q * 1.25) * .62 + worley(q * 2.6 + 3.1) * .27 + worley(q * 5.3 + 7.7) * .13;
  float shape = smoothstep(0., .12, h) * (1. - smoothstep(.35 + .5 * cover * puffs, 1., h));
  float d = puffs * shape * cover - .22;
  if (d <= 0.) return 0.;
  if (fine) d -= (1. - worley(q * 11. + 1.7)) * .10 + (1. - fbm(q * 19., 3)) * .07;
  return max(0., d) * 5.5;
}
vec2 shell(vec3 d, float r) { float b = d.y * R0, c = R0 * R0 - r * r; float s = b * b - c; return s < 0. ? vec2(-1.) : vec2(-b - sqrt(s), -b + sqrt(s)); }
float toLight(vec3 p, vec3 l, float reach) { float s = 0.; float dt = reach / 7.; for (int i = 0; i < 7; i++) s += density(p + l * dt * (float(i) + .5), false); return s * dt; }
float hg(float c, float g) { return (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5) * .25; }
vec4 clouds(vec3 d, vec3 back) { // light, and how much still shows through
  if (d.y < .012) return vec4(0., 0., 0., 1.);
  float t0 = shell(d, R0 + C0).y, t1 = shell(d, R0 + C1).y;
  const int N = 90; float dt = (t1 - t0) / float(N);
  vec3 sun = bearing(GLOW_AZ, 3.), moon = bearing(24., 44.);
  vec3 sum = vec3(0.); float T = 1.;
  float far = 0.;
  for (int i = 0; i < N && T > .02; i++) {
    float t = t0 + dt * (float(i) + h13(d * 7000. + float(i)));
    vec3 p = d * t;
    float de = density(p, true);
    if (de <= 0.) continue;
    float h = (length(p + vec3(0., R0, 0.)) - R0 - C0) / (C1 - C0);
    float s = toLight(p, sun, 1.3), m = toLight(p, moon, .9);
    vec3 L = srgb(RIM) * RIM_GAIN * (exp(-s * 2.2) + .30 * exp(-s * .6)) * (.55 + 1.7 * hg(dot(d, sun), .55));
    L += vec3(.50, .62, 1.) * .34 * (exp(-m * 2.6) + .25 * exp(-m * .7)) * (.8 + 1.1 * hg(dot(d, moon), .6));
    L += mix(srgb(HORIZON) * .42, srgb(MID) * .55, h);
    float a = 1. - exp(-de * dt * 2.4);
    float haze = 1. - exp(-t * .055);
    sum += T * a * mix(L * srgb(BODY), back, haze);
    T *= 1. - a;
  }
  return vec4(sum, T);
}
// ---- the crystal range: rows of six-sided spires under a slow outline, the nearer rows lower and darker
float outline(float az, float k) { // degrees high at this bearing
  float n = fbm(vec3(cos(az * D2R), sin(az * D2R), 0.) * 2.6 + SEED + k * 7.3, 4);
  float keepNorth = smoothstep(NORTH_CLEAR, NORTH_CLEAR + 34., abs(mod(az + 180., 360.) - 180.));
  float peak = 0.;
  peak += PEAK_H * exp(-pow((mod(az - PEAK_AZ + 180., 360.) - 180.) / PEAK_W, 2.));
  return ((n - .28) * RANGE_H * 2.2 + peak) * keepNorth;
}
vec4 spires(float az, float el, float k, float cellW, float lift) {
  vec4 best = vec4(0.);
  if (el < 0. || el > 60.) return best;
  float c0 = floor(az / cellW);
  for (int pass = 0; pass < 3; pass++) for (int i = -3; i <= 3; i++) {
    float n = 360. / cellW; float cell = c0 + float(i); float id = mod(cell, n);
    vec3 r = h33(vec3(id, k * 31. + float(pass) * 5., 7.));
    float mid = (cell + .15 + .7 * r.x) * cellW;
    float tall = max(0., outline(mid, k)) * (1. - .24 * float(pass)) * (.62 + .5 * r.y) + lift;
    if (tall < .3) continue;
    float lean = (r.z - .5) * .34 + .10 * sign(mid - PEAK_AZ) * step(.5, PEAK_H) * .5;
    float w = cellW * (.30 + .26 * r.y) * (.8 + .5 * h13(vec3(id, k, 3. + float(pass))));
    float y = el / tall;
    float x = (az - mid - lean * el) / w; // -1..1 across the foot
    float taper = mix(1., .72, y);
    float neck = .52 + .22 * r.x;           // where the point begins
    float half1 = y < neck ? taper : taper * (1. - (y - neck) / (1. - neck));
    if (y < 1. && abs(x) < half1) {
      float u = x / max(half1, .001);
      float facet = u < -.34 ? 0. : u < .38 ? 1. : 2.;
      float point = step(neck + abs(u) * .06, y);
      float shade = facet == 0. ? 1. : facet == 1. ? .62 : .34;
      shade = mix(shade, shade * 1.25 + .10, point);
      float seam = smoothstep(.05, .0, min(abs(u + .34), abs(u - .38))) * .35 + smoothstep(.12, 0., 1. - abs(u)) * .25;
      best = vec4(shade + seam, h13(vec3(id, k + 2., float(pass))), y, 1. + float(pass));
    }
  }
  return best;
}
/** A lone mountain with snow on it: how much of it is here, its light side, its snow. */
vec4 cone(float az, float el) {
  float x = mod(az - CONE_AZ + 180., 360.) - 180.; float u = abs(x) / CONE_W;
  if (CONE_H <= 0. || u > 1.) return vec4(0.);
  float h = CONE_H * (pow(1. - u, 1.7) * .92 + .08 * (1. - u)); h = min(h, CONE_H * (.90 + .02 * sin(x * 2.3)));
  h += (gnoise(vec3(az * .9, 3., 7.)) * .22 + gnoise(vec3(az * 3.1, 5., 2.)) * .10) * smoothstep(0., .3, u);
  float in1 = smoothstep(.10, -.10, el - h) * smoothstep(1., .90, u);
  float rib = gfbm(vec3(x * 1.6 / (1.15 - el / CONE_H), el * .35, 4.), 4);
  float snow = smoothstep(-.10, .10, el / CONE_H - .56 + rib * .55);
  return vec4(in1, .5 - .5 * x / CONE_W + rib * .7, snow, 1.);
}
vec3 sky(vec3 d) {
  float az = atan(d.x, -d.z) / D2R, el = asin(clamp(d.y, -1., 1.)) / D2R;
  float y = max(d.y, 0.);
  float glowSide = .5 + .5 * dot(normalize(d.xz + 1e-5), normalize(bearing(GLOW_AZ, 0.).xz));
  vec3 back = gradient(y, glowSide);
  vec3 col = back;
  // The high sky: star dust, thicker along a faint Milky Way.
  vec3 pole = normalize(vec3(.62, .36, .70));
  float lat = asin(clamp(dot(d, pole), -1., 1.));
  float band = exp(-pow((lat + (fbm(d * 2.4 + SEED, 4) - .5) * .35) / .24, 2.)) * smoothstep(.18, .62, y);
  float lane = smoothstep(.46, .66, fbm(d * 5.2 + SEED + 9., 6)) * exp(-pow(lat / .13, 2.));
  col += vec3(.36, .42, .80) * band * (.35 + fbm(d * 7. + 4., 5)) * (1. - .8 * lane) * MILKY;
  col += dust(d, 230., .05 + .30 * band * (1. - lane)) * .22 * smoothstep(.12, .5, y);
  // The moon's own light in the thin air round it: its gap in the clouds is a glow, not a hole.
  float toMoon = acos(clamp(dot(d, bearing(24., 44.)), -1., 1.)) / D2R;
  col += vec3(.46, .60, 1.) * (.085 * exp(-toMoon / 3.2) + .045 * exp(-toMoon / 10.));
  // The northern lights, where a city has them: folded curtains with fine rays, over the northern half.
  if (AURORA > 0. && d.y > .04) {
    vec3 sum = vec3(0.);
    const int M = 72;
    for (int i = 0; i < M; i++) {
      float up = (float(i) + h13(d * 9000. + float(i))) / float(M);
      float t = shell(d, 60. + 1.3 + 2.1 * up).y;      // how far along the ray this height is
      vec3 p = d * t;
      vec2 q = p.xz * .40 + SEED.xy;
      q += 1.1 * vec2(gfbm(vec3(q * .55, 1.), 3), gfbm(vec3(q * .55, 9.), 3));
      float line = gnoise(vec3(q * .75, 3.));
      float sheet = exp(-pow(line / .060, 2.)) + .05 * exp(-pow(line / .26, 2.));
      float along = gnoise(vec3(q * 1.1, 21.)) * .5 + .5;
      float rays = .55 + .45 * smoothstep(.25, .75, vnoise(vec3(q * 13., 2.)));
      float tall = mix(1.8, 5., along);                // some curtains stand taller than others
      vec3 tint = mix(srgb(AURORA_LOW), srgb(AURORA_HIGH), smoothstep(.06, .55, up));
      sum += tint * sheet * rays * smoothstep(.15, .6, along) * exp(-up * tall) * smoothstep(0., .04, up) / float(M);
    }
    float where = mix(.12, 1., smoothstep(-.35, .75, dot(d, bearing(AURORA_AZ, 38.))));
    col += sum * AURORA * where * smoothstep(.05, .22, d.y);
  }
  // Rays from a sun that has just gone.
  if (RAYS > 0.) {
    vec3 s = bearing(GLOW_AZ, -2.); vec3 su = normalize(cross(vec3(0., 1., 0.), s)), sv = cross(s, su);
    float a = atan(dot(d, sv), dot(d, su)), r = acos(clamp(dot(d, s), -1., 1.));
    float fan = smoothstep(.02, .55, gfbm(vec3(cos(a) * 3.4, sin(a) * 3.4, 5.) + SEED, 4) + .16);
    col += srgb(RIM) * fan * exp(-r * 1.7) * smoothstep(.0, .25, r) * RAYS;
    col += srgb(RIM) * exp(-r * 5.5) * RAYS * 1.4;
  }
  vec4 c = clouds(d, back);
  col = col * c.a + c.rgb;
  vec4 m = cone(az, el + .4);
  if (m.a > 0.) {
    vec3 rock = mix(srgb(MID) * .55, srgb(HORIZON) * .30, sat(m.g)), snow = mix(srgb(0x8fa4e8), srgb(RIM), sat(m.g * 1.2)) * mix(.22, .62, sat(m.g));
    col = mix(col, mix(mix(rock, snow, m.b), back, .30 + .5 * smoothstep(4., 0., el)), m.r);
  }
  // The range, far rows first, each fading into the glow behind it.
  for (int k = 0; k < 4; k++) {
    float f = float(k);
    vec4 s = spires(az + f * 3.7, el + .4, f, mix(3.0, 5.2, f / 3.), .0);
    if (s.a > 0.) {
      vec3 tint = mix(srgb(CRYSTAL_A), srgb(CRYSTAL_B), s.g);
      float day = .5 + .5 * dot(normalize(d.xz + 1e-5), normalize(bearing(GLOW_AZ + 180., 0.).xz));
      vec3 lit = tint * s.r * mix(.20, .46, day) + srgb(RIM) * pow(s.r, 3.) * .10;
      lit += srgb(CRYSTAL_GLOW) * exp(-s.b * 3.2) * .16;
      float nearK = f / 3.;
      col = mix(back, lit * mix(1., .62, nearK), mix(.34, .86, nearK) * smoothstep(-.02, .22, s.b));
    }
  }
  float below = smoothstep(.0, -.10, d.y);
  col = mix(col, mix(srgb(HORIZON), srgb(MID), .6) * .10, below);
  return col;
}
