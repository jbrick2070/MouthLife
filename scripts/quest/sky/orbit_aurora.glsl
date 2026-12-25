//! map uEarth ../../../src/quest/assets/vr/vr_home_earth.webp
//! map uMask ../../../src/quest/assets/vr/vr_home_earth_mask.webp
// Station Aurora: in orbit, the Earth coming up in the west with the northern lights seen from above.
const float D2R = PI / 180.;
vec3 bearing(float az, float el) { return vec3(sin(az * D2R) * cos(el * D2R), sin(el * D2R), -cos(az * D2R) * cos(el * D2R)); }
const float EARTH_R = .7071;                      // the sine of the angle it covers from its middle (45 degrees)
#define EARTH_C bearing(234., -12.)
#define SUN normalize(bearing(134., 15.) + .10 * EARTH_C)
#define POLE normalize(vec3(0., .84, 0.) - .52 * EARTH_C + .10 * bearing(324., 0.))
vec3 earthLook(vec3 n, vec3 v) {
  vec3 px = normalize(cross(POLE, vec3(.35, .1, 1.))), pz = cross(px, POLE);
  vec2 uv = vec2(atan(dot(n, pz), -dot(n, px)) / (2. * PI) + .42, .5 - asin(clamp(dot(n, POLE), -1., 1.)) / PI);
  vec3 albedo = textureLod(uEarth, uv, 0.).rgb; albedo = mix(albedo / 12.92, pow((albedo + .055) / 1.055, vec3(2.4)), step(.04045, albedo));
  vec3 mask = textureLod(uMask, uv, 0.).rgb;
  float soft = fbm(n * 5.5 + 3., 6), swirl = fbm(n * 11. + vec3(soft * 3.) + 9., 6);
  float cloud = smoothstep(.52, .78, soft * .55 + swirl * .55) * .9;
  float lit = dot(n, SUN) + (soft - .5) * .03, day = smoothstep(-.06, .22, lit), nv = max(dot(n, v), 0.);
  vec3 c = mix(albedo, vec3(.72, .78, .86), cloud) * (.012 + .78 * pow(max(lit, 0.), .8));
  c += vec3(1., .62, .26) * mask.g * (1. - day) * (1. - cloud * .7) * 1.5;
  vec3 h = normalize(SUN + v);
  c += vec3(.6, .82, 1.) * pow(max(dot(n, h), 0.), 60.) * .35 * (1. - mask.b) * day;
  float edge = 1. - nv;
  c += vec3(.10, .42, 1.) * pow(edge, 3.2) * (.05 + .75 * day);
  c *= mix(vec3(1.), vec3(1.10, .86, .84), smoothstep(-.02, .06, lit) * (1. - smoothstep(.06, .26, lit)) * .6);          // the low sun's colour
  c += vec3(1., .46, .40) * exp(-pow((lit - .02) / .045, 2.)) * (.002 + .14 * pow(edge, 2.));
  return c;
}
vec3 sky(vec3 d) {
  vec3 w = vec3(fbm(d * 1.9 + 3., 5), fbm(d * 1.9 + 19., 5), fbm(d * 1.9 + 43., 5)) - .5;
  vec3 pole = normalize(vec3(.55, .70, -.35));
  float lat = asin(clamp(dot(d, pole), -1., 1.)) + w.x * .22;
  float band = exp(-lat * lat / .065);
  float clouds = fbm(d * 5.2 + w * 2.4, 6);
  float dark = exp(-pow((lat + w.y * .2) / .15, 2.)) * smoothstep(.42, .66, fbm(d * 4.4 + w * 3.2 + 7., 7) * .75 + ridged(d * 3.2 + w * 2.6 + 3., 5) * .34);
  vec3 col = vec3(.0012, .0036, .0105) + vec3(.001, .006, .010) * fbm(d * 1.7 + 60., 4);
  col += mix(vec3(.24, .40, .80), vec3(.80, .60, .75), clouds) * band * (.2 + smoothstep(.32, .74, clouds)) * .055;
  float gas = pow(smoothstep(.52, .86, fbm(d * 2.7 + w * 2.6 + 31., 6)), 1.5);
  float thread = pow(smoothstep(.5, 1., ridged(d * 4.2 + w * 3. + 23., 5)), 2.);
  col += mix(vec3(.05, .55, .62), vec3(.42, .18, .85), smoothstep(.42, .60, fbm(d * 1.7 + 90., 3))) * gas * (.05 + .22 * thread);
  col *= 1. - .82 * dark;
  col += dust(d, 240., .10 + .30 * band * (1. - dark)) * .22;
  col += dust(d, 130., .025 + .03 * band) * .45;
  // The Earth, its air, and the lights round its pole.
  vec3 c = EARTH_C;
  float b = dot(d, c), q = b * b - (1. - EARTH_R * EARTH_R), miss = sqrt(max(0., 1. - b * b));
  vec3 near = d * b - c;                         // where the ray passes closest, from the Earth's middle
  vec3 limb = normalize(near);
  float day = smoothstep(-.25, .45, dot(limb, SUN));
  if (b > 0. && q > 0.) { vec3 n = normalize(d * (b - sqrt(q)) - c); col = earthLook(n, -d); }
  if (b > 0.) {
    float up = (miss - EARTH_R) / EARTH_R;
    float air = up > 0. ? exp(-up * 62.) : 0.;
    col += vec3(.14, .46, 1.) * air * (.05 + .75 * day) + vec3(.55, .85, 1.) * (up > 0. ? exp(-up * 260.) : 0.) * day * .55;
    col += vec3(.10, .55, .26) * exp(-pow((up - .030) / .006, 2.)) * (1. - day) * .10;      // the night air's own faint line
    // The lights: a ring of curtains standing on the pole's circle, marched through the thin shell they fill.
    vec3 px = normalize(cross(POLE, vec3(.35, .1, 1.))), pz = cross(px, POLE);
    const float TOP = 1.085; float q2 = b * b - (1. - EARTH_R * EARTH_R * TOP * TOP);
    if (q2 > 0.) {
      float t0 = b - sqrt(q2), t1 = q > 0. ? b - sqrt(q) : b + sqrt(q2); const int M = 160; float dt = (t1 - t0) / float(M);
      vec3 sum = vec3(0.);
      for (int i = 0; i < M; i++) {
        vec3 p = (d * (t0 + dt * (float(i) + h13(d * 8000. + float(i)))) - c) / EARTH_R; float r = length(p); vec3 n = p / r;
        float h = (r - 1.) / (TOP - 1.);
        float a = acos(clamp(dot(n, POLE), -1., 1.)) / D2R;
        vec3 ring = vec3(dot(n, px), dot(n, pz), 0.) * 4.;
        a += gfbm(ring * .9 + 3., 4) * 13.;
        float sheet = exp(-pow((a - 25.) / .75, 2.)) + .55 * exp(-pow((a - 28.5 - 3. * gnoise(ring * .6)) / .6, 2.)) + .10 * exp(-pow((a - 26.) / 4., 2.));
        float rays = .5 + .5 * smoothstep(.2, .8, vnoise(vec3(n * 90.)));
        float night = 1. - .8 * smoothstep(-.10, .25, dot(n, SUN));
        vec3 tint = mix(srgb(0x35ffa8), srgb(0x9a4dff), smoothstep(.18, .75, h));
        sum += tint * sheet * rays * night * exp(-h * 3.4) * smoothstep(.0, .10, h);
      }
      col += sum * dt * 34.;
    }
  }
  // The sun itself: small, with a soft ring of light.
  float s = acos(clamp(dot(d, SUN), -1., 1.)) / D2R;
  col += vec3(1., .86, .62) * (smoothstep(1.0, .75, s) * .75 + exp(-s * .55) * .30 + exp(-s * .11) * .035);
  return col;
}
