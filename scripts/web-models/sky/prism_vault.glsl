//! space
// Prism Vault: two intertwined strands of ionized gas with a cold dust lane between.
vec3 sky(vec3 d) {
  vec3 w = vec3(gfbm(d * 4.3 + 13.1, 5), gfbm(d * 6.8 + 4.7, 4), gfbm(d * 2.9, 5));
  vec3 q = d * 6.0 + w * 2.1;
  float detail = fbm(q * 3.9 + 9.4, 6);
  float folds = ridged(q + 2.3, 6);
  float lat = dot(d, normalize(vec3(.18, 1., .19))) + w.z * .26;
  float band = exp(-lat * lat * 16.);
  float lane = exp(-pow(abs(lat + w.x * .21) * 22., 2.));
  vec3 tint = mix(srgb(0x52c9ff), srgb(0xda63ff), smoothstep(-.15, .14, w.y + lat));
  vec3 nebula = (.18 + .72 * folds * folds) * smoothstep(.13, .78, detail) * tint * band;
  vec3 base = mix(srgb(0x080923), srgb(0x5538a2), exp(-d.y * d.y * 19.));
  vec3 col = base + nebula * (1. - .79 * lane);
  // Resolve the fine, bright dust along the galactic plane. Let the poles
  // fall back to larger, more widely spaced stars for a quiet periphery.
  col += dust(d, 188., .143 * band) * .45;
  col += dust(d, 97., .029 + .064 * band) * .78;
  col += dust(d, 49., .016) * 1.1;
  // Nested triangular folds in the dust, cut by the same gas that shapes the
  // two ribbons. Mirroring about each edge makes the pattern seamless.
  float a = atan(d.x, -d.z);
  float x = mod(6. * a / PI + 1., 2.) - 1.;
  vec2 p = vec2(abs(x), abs((d.y - .325) * 3.7 + .19 * sin(7.*a)));
  float mask = (1. - smoothstep(.62, .965, p.x + p.y)) * smoothstep(.065, .24, d.y);
  vec3 facets = vec3(0.);
  for (int i = 0; i < 6; i++) {
    float seam = abs(p.x + p.y - .5);
    float beam = (exp(-seam * 80.) + .18 * exp(-seam * 15.)) * pow(.62, float(i));
    vec3 hue = mix(srgb(0x50fcff), srgb(0xff7dd5), .5 + .5 * sin(float(i)*1.21 + a*8.));
    facets += hue * beam;
    p *= 2.;
    if (p.x > 1.) p.x -= 1.;
    else if (p.y > 1.) p.y -= 1.;
    else if (p.x + p.y > 1.) p = vec2(1.) - p.yx;
  }
  return col + facets * mask * (.15 + .44 * detail);
}
