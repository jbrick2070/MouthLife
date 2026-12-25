// Station Aurora's sky for the flat game's strip: the Milky Way and gas of orbit_aurora.glsl (the VR sky) with
// northern-lights curtains in front, and no Earth: the stage has a real one of its own.
//! space
const float D2R = PI / 180.;
vec3 bearing(float az, float el) { return vec3(sin(az * D2R) * cos(el * D2R), sin(el * D2R), -cos(az * D2R) * cos(el * D2R)); }
/** A ribbon of northern lights: a bright wandering hem with fine rays fading upward, folded back on itself. */
vec3 curtain(float az, float el, float base, float wave, float slope, float seed) {
  float a = az + 7. * gfbm(vec3(az * .045, el * .07, seed), 3);
  float foot = base + slope * (az - 20.) + wave * gnoise(vec3(a * .05, seed, 1.7)) + wave * .45 * gnoise(vec3(a * .14, seed, 8.1));
  float h = el - foot;
  float rays = .55 + .45 * smoothstep(.15, .9, vnoise(vec3(a * .9, seed, el * .09)));
  rays *= .75 + .25 * vnoise(vec3(a * 3.1, seed + 4., el * .15));
  float hem = smoothstep(-1.5, .5, h) * exp(-max(0., h) / 2.2);
  float veil = smoothstep(-.5, 2.5, h) * exp(-max(0., h) / 8.) * .55;
  float along = .12 + .88 * smoothstep(-.35, .45, gnoise(vec3(az * .038, seed + 11., 2.)));
  vec3 tint = mix(srgb(0x35ffa8), srgb(0x8a4dff), smoothstep(1.5, 8., h));
  return (tint * (hem + veil) * rays + srgb(0xc8ffe8) * pow(hem, 3.) * .25 * rays) * along;
}
vec3 sky(vec3 d) {
  vec3 w = vec3(fbm(d * 1.9 + 3., 5), fbm(d * 1.9 + 19., 5), fbm(d * 1.9 + 43., 5)) - .5;
  vec3 pole = normalize(cross(bearing(-25., 3.), bearing(55., 26.)));
  float lat = asin(clamp(dot(d, pole), -1., 1.)) + w.x * .22;
  float band = exp(-lat * lat / .040);
  float clouds = fbm(d * 7.2 + w * 2.4, 6);
  float dark = exp(-pow((lat + w.y * .2) / .09, 2.)) * smoothstep(.42, .66, fbm(d * 6.4 + w * 3.2 + 7., 7) * .75 + ridged(d * 4.6 + w * 2.6 + 3., 5) * .34);
  vec3 col = vec3(.0022, .0060, .0180) + vec3(.001, .006, .010) * fbm(d * 1.7 + 60., 4);
  col += mix(vec3(.16, .34, .95), vec3(.80, .58, .85), clouds) * band * (.18 + smoothstep(.38, .78, clouds)) * .11;
  float gas = pow(smoothstep(.50, .86, fbm(d * 3.7 + w * 2.6 + 31., 6)), 1.5);
  float thread = pow(smoothstep(.5, 1., ridged(d * 5.2 + w * 3. + 23., 5)), 2.);
  col += mix(vec3(.05, .55, .62), vec3(.55, .18, .85), smoothstep(.42, .60, fbm(d * 2.7 + 90., 3))) * gas * (.08 + .40 * thread);
  col *= 1. - .78 * dark;
  // Stars: round grains, fine ones thick along the band, a few bright ones.
  col += dust(d, 240., .12 + .40 * band * (1. - dark)) * .40;
  col += dust(d, 130., .040 + .05 * band) * .75;
  col += dust(d, 62., .030) * 1.1;
  float az = atan(d.x, -d.z) / D2R, el = asin(clamp(d.y, -1., 1.)) / D2R;
  col += curtain(az, el, 9., 5., .07, 1.) * .36 + curtain(az, el, 15., 6., -.11, 27.) * .20 + curtain(az, el, 4., 3., -.02, 63.) * .09;
  return col;
}
