#include "noise.glsl"
  // In orbit: the night Earth below (its edge 20 degrees under the level all round), dawn behind the left shoulder, the Milky Way above.
  float tgauss(float x, float w) { return exp(-(x * x) / (w * w)); }
  vec3 sky(vec3 d) {
    const float DIP = 20.0;
    float el = degrees(asin(clamp(d.y, -1.0, 1.0)));
    float az = degrees(atan(d.x, -d.z));
    float e = el + DIP;                                     // degrees above the edge of the Earth
    vec3 sunFlat = tbear(-128.0, 0.0);
    vec3 flat_ = normalize(vec3(d.x, 0.0, d.z) + 1e-6);
    float toSun = degrees(acos(clamp(dot(flat_, sunFlat), -1.0, 1.0)));   // degrees round from the dawn
    float dawn = tgauss(toSun, 46.0);
    float dawnWide = tgauss(toSun, 80.0);

    // Space: navy at the edge to near black overhead.
    vec3 col = mix(vec3(0.0022, 0.0062, 0.0200), vec3(0.0008, 0.0018, 0.0068), smoothstep(-0.2, 0.8, d.y));
    // The Milky Way: a tilted band with a dark rift and a warm middle.
    vec3 pole = tbear(62.0, 28.0);
    vec3 core = normalize(cross(pole, tbear(-30.0, 10.0)));
    float lat = degrees(asin(clamp(dot(d, pole), -1.0, 1.0)));
    float lon = degrees(acos(clamp(dot(normalize(d - pole * dot(d, pole)), core), -1.0, 1.0)));
    vec3 mw = vec3(tfbm3(d * 3.0 + 2.0), tfbm3(d * 3.0 + 13.0), tfbm3(d * 3.0 + 29.0)) - 0.5;
    float latW = lat + 9.0 * mw.x;
    float bulge = tgauss(lon, 55.0);
    float band = tgauss(latW, 8.0 + 6.0 * bulge);
    float clouds = tfbm(d * 9.0 + mw * 3.0);
    float grain = tfbm(d * 42.0);
    float rift = tgauss(latW - 1.0 + 5.0 * mw.y, 2.6 + 1.6 * bulge) * smoothstep(0.34, 0.60, tfbm(d * 6.5 + mw * 5.0 + 7.0));
    vec3 milk = mix(vec3(0.030, 0.050, 0.092), vec3(0.120, 0.082, 0.062), bulge * tgauss(latW, 7.0));
    col += milk * band * (0.25 + 1.5 * smoothstep(0.30, 0.75, clouds)) * (0.55 + 0.9 * grain) * (1.0 - 0.86 * rift);
    // A few far clouds of gas along it.
    col += vec3(0.055, 0.012, 0.032) * tgauss(latW + 4.0, 7.0) * smoothstep(0.62, 0.80, tfbm(d * 5.0 + 51.0));

    // The air over the edge: a thin night glow all round, and the colours of dawn on one side.
    if (e > -0.2) {
      float up = max(e, 0.0);
      col += vec3(0.010, 0.050, 0.120) * exp(-up / 1.3) * (0.55 + 0.6 * dawnWide);
      col += vec3(0.006, 0.040, 0.026) * tgauss(up - 2.4, 0.55) * (1.0 - 0.8 * dawn);
      vec3 low = vec3(0.92, 0.25, 0.022) * tgauss(up - 0.25, 0.50);
      low += vec3(0.84, 0.50, 0.14) * tgauss(up - 0.95, 0.60) * tgauss(toSun, 34.0);
      low += vec3(0.040, 0.215, 0.470) * tgauss(up - 2.5, 1.5);
      low += vec3(0.012, 0.050, 0.200) * exp(-up / 6.0);
      col += low * dawn * 0.80;
      // The sun just clear of the edge: small, round, soft.
      float s = degrees(acos(clamp(dot(d, tbear(-128.0, -DIP + 1.5)), -1.0, 1.0)));
      col += vec3(1.0, 0.80, 0.52) * (1.0 - smoothstep(0.55, 0.85, s)) * 1.1;
      col += vec3(1.0, 0.50, 0.18) * (0.36 * exp(-s / 1.8) + 0.060 * exp(-s / 9.0));
      // Aurora over the far side: curtains standing on the edge.
      float aDeg = az - 96.0;
      float side = tgauss(aDeg, 34.0);
      float foot = 0.45 + 0.35 * sin(aDeg * 0.09) + 0.7 * (tn3(vec3(az * 0.10, 3.0, 1.0)) - 0.5);
      float rays = 0.35 + 0.95 * tfbm3(vec3(az * 0.75, up * 0.05, 5.0)) * tfbm3(vec3(az * 0.16, 1.0, 9.0)) * 2.0;
      float rise = smoothstep(foot - 0.5, foot + 0.3, up) * exp(-max(0.0, up - foot) / 3.6);
      col += (vec3(0.020, 0.360, 0.190) * rise + vec3(0.110, 0.030, 0.180) * smoothstep(foot + 2.0, foot + 6.0, up) * exp(-max(0.0, up - foot) / 5.0)) * rays * side * 0.62;
    }

    // The Earth below.
    float H = 1.0 / cos(radians(DIP));
    float b = H * d.y;
    float disc = b * b - (H * H - 1.0);
    if (disc > 0.0 && b < 0.0) {
      float t = -b - sqrt(disc);
      vec3 p = normalize(vec3(0.0, H, 0.0) + d * t);
      float graze = clamp(-dot(p, d), 0.0, 1.0);             // 1 straight down, 0 at the edge
      vec3 q = p * 9.0 + 3.0;
      vec3 w = vec3(tfbm3(q), tfbm3(q + 7.0), tfbm3(q + 19.0)) - 0.5;
      float landN = tfbm(q * 0.9 + w * 1.4);
      float land = smoothstep(0.485, 0.515, landN);
      float shore = tgauss(landN - 0.50, 0.035);
      vec3 ground = mix(vec3(0.0026, 0.0100, 0.0270), vec3(0.0052, 0.0092, 0.0140), land) * (0.7 + 0.7 * tfbm(p * 60.0));
      // City lights: towns of many small sparks along the shores and roads (the bake takes 16 samples a texel, so far ones average).
      float metro = smoothstep(0.50, 0.74, tfbm(p * 22.0 + w * 1.5 + 40.0));
      float hub = smoothstep(0.60, 0.84, tfbm(p * 34.0 + w * 2.0 + 71.0));
      float sparks = 0.0;
      for (int k = 0; k < 3; k++) {
        float fr = k == 0 ? 430.0 : (k == 1 ? 800.0 : 1500.0);
        vec3 cell = TROT * p * fr + w * 9.0; vec3 id = floor(cell); vec3 f = fract(cell) - 0.5;
        vec3 jit = vec3(th3(id), th3(id + 5.0), th3(id + 9.0)) - 0.5;
        float size = 46.0 + 70.0 * th3(id + 11.0);
        float on = step(k == 0 ? 0.86 : (k == 1 ? 0.70 : 0.55), th3(id + 2.0)) * (0.5 + 1.8 * th3(id + 3.0));
        sparks += exp(-dot(f - jit * 0.75, f - jit * 0.75) * size) * on * 2.6;
      }
      float roads = smoothstep(0.80, 1.05, tridge(p * 46.0 + w * 2.5));
      float lights = land * (sparks * (metro * (0.45 + 2.0 * hub) + 0.55 * shore) + 0.10 * hub * metro + 0.16 * roads * metro);
      ground += vec3(1.0, 0.55, 0.20) * min(lights, 1.5) * 0.60;
      // Clouds, faint in the night, gold where the dawn reaches them.
      float cl = tfbm(p * vec3(17.0, 17.0, 17.0) + w * 5.0);
      float cover = smoothstep(0.50, 0.72, cl);
      float wisps = 0.5 + 0.9 * tfbm(p * 75.0 + w * 9.0);
      ground = mix(ground, vec3(0.0120, 0.0230, 0.0460) * wisps, cover * 0.82);
      float day = smoothstep(-6.0, 1.5, degrees(asin(clamp(dot(p, normalize(tbear(-128.0, -18.6))), -1.0, 1.0))));
      ground += (vec3(0.020, 0.060, 0.120) * (1.0 - land) + vec3(0.035, 0.040, 0.030) * land) * day * 0.6;
      ground += vec3(0.62, 0.27, 0.095) * cover * wisps * day * 0.55;
      // The air in front of the ground, thick at the edge.
      float air = pow(1.0 - graze, 5.0);
      ground = mix(ground, vec3(0.010, 0.042, 0.105) * (0.6 + 0.5 * dawnWide), air * 0.90);
      ground += vec3(0.80, 0.24, 0.050) * dawn * tgauss(e, 1.1) * 0.5;
      ground += vec3(0.010, 0.120, 0.070) * tgauss(az - 96.0, 30.0) * tgauss(e + 1.0, 3.0) * 0.5;
      col = mix(ground, col, smoothstep(-0.10, 0.10, e));
    }
    return col;
  }
