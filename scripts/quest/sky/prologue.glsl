#include "noise.glsl"
// Inside a dying star's last breath: a boiling ember star ahead and above, a hollow round it, and glowing threads of its
// gas all round the player, dark at the feet.
const vec3 TO_STAR = vec3(0., .5736, -.8192);  // 35 degrees up, over the crystal
vec3 sky(vec3 d) {
  float ahead = dot(d, TO_STAR);
  // Big quiet gaps between the clouds: the eye needs somewhere dark, and the stars somewhere to shine.
  float open = smoothstep(.36, .62, fbm(d * 1.25 + 4.2, 3) + .20 * smoothstep(.2, 1., ahead));
  vec3 sum = vec3(0.); float through = 1.;
  const int STEPS = 110;
  for (int i = 0; i < STEPS; i++) {
    float t = 1.0 + 2.6 * (float(i) + h13(d * 9000. + float(i))) / float(STEPS);
    vec3 p = d * t - TO_STAR * .55;
    vec3 w = vec3(fbm(p * .95 + 3., 5), fbm(p * .95 + 21., 5), fbm(p * .95 + 47., 5)) - .5;
    vec3 q = p + w * 1.7;
    float r = length(p);
    float shell = exp(-pow((r - 1.95) / .62, 2.)) * open;
    float body = fbm(q * 1.35 + 5., 6);
    float thread = ridged(q * 1.45 + 11., 6);
    float gas = smoothstep(.46, .86, body) * shell;
    float fil = pow(smoothstep(.50, 1.0, thread), 2.6) * shell * smoothstep(.34, .60, body);
    // Inside out, as real ones are: blue and teal near the star, rose, then ember at the rim.
    float out1 = (r - 1.35) / 1.3 + (fbm(q * .8 + 31., 3) - .5) * 1.5;
    vec3 glow = mix(vec3(.05, .42, 1.), vec3(.02, .85, .72), smoothstep(.0, .30, out1));
    glow = mix(glow, vec3(1., .10, .42), smoothstep(.34, .60, out1));
    glow = mix(glow, vec3(1., .40, .06), smoothstep(.68, .98, out1));
    float dt = 2.6 / float(STEPS);
    sum += through * dt * (glow * gas * .20 + (glow + .05) * fil * 3.0);
    through *= exp(-dt * (gas * .9 + fil * .8));
  }
  float bright = mix(.34, 1.25, smoothstep(-.45, .95, ahead)) * mix(.35, 1., smoothstep(-.85, .0, d.y));
  vec3 col = vec3(.0011, .0018, .0062) * (.4 + .6 * through) + sum * bright;
  float th = degrees(acos(clamp(ahead, -1., 1.)));
  vec3 e1 = normalize(cross(TO_STAR, vec3(0., 1., 0.))), e2 = cross(e1, TO_STAR);
  vec2 ph = normalize(vec2(dot(d, e1), dot(d, e2)) + 1e-5);
  vec3 warp = vec3(tfbm3(d * 2.1 + 3.1), tfbm3(d * 2.1 + 17.7), tfbm3(d * 2.1 + 41.3)) - .5;
  // The hollow the star has blown round itself, and the ragged teal ring where it meets the gas.
  col = mix(vec3(.0011, .0018, .0062) * .5, col, .10 + .90 * smoothstep(10., 25. + 12. * warp.y, th));
  float ringR = 17.5 + 9. * warp.y + 5. * warp.z, fineStreak = tridge(vec3(ph * 9., th * .055) + warp * 2.2);
  float ring = exp(-pow((th - ringR) / 2.4, 2.)) + .40 * exp(-pow((th - ringR - 6.) / 6.5, 2.));
  col += vec3(.014, .170, .160) * ring * (.15 + 1.35 * fineStreak) * (.35 + 1.3 * smoothstep(.35, .65, tfbm3(vec3(ph * 1.7, 2.))));
  col += dust(d, 230., .16) * .16 * through * smoothstep(8., 14., th);
    // The star: a swollen, boiling ember ball with a dark red rim, ragged tongues and a warm glow.
    float R = 5.4;
    float r = th / R;
    float limb = sqrt(max(0.0, 1.0 - min(r * r, 1.0)));
    vec3 ball = vec3(ph * min(r, 1.0), limb);                    // a point on the star's face
    float boil = tfbm(ball * 5.5 + 4.0);
    float veins = tridge(ball * 4.2 + 1.7);
    float heat = clamp(0.20 + 0.62 * limb + 0.95 * (boil - 0.5) + 0.35 * (veins - 0.35), 0.0, 1.0);
    vec3 face = mix(vec3(0.20, 0.016, 0.004), vec3(0.80, 0.19, 0.026), smoothstep(0.05, 0.55, heat));
    face = mix(face, vec3(1.0, 0.60, 0.20), smoothstep(0.55, 1.0, heat));
    float edge = 1.0 + 0.06 * (tn3(vec3(ph * 7.0, 1.0)) - 0.5);
    float disc = 1.0 - smoothstep(0.96 * edge, 1.02 * edge, r);
    float out1 = max(0.0, th - R);
    float tongues = 0.45 + 1.1 * tridge(vec3(ph * 5.0, th * 0.10) + warp);
    vec3 glow = vec3(1.0, 0.30, 0.070) * 0.42 * exp(-out1 / 1.5) * tongues
              + vec3(0.85, 0.27, 0.085) * 0.100 * exp(-out1 / 5.0)
              + vec3(0.50, 0.17, 0.090) * 0.030 * exp(-out1 / 15.0);
    col += glow * (1.0 - disc);
    return mix(col, face, disc);
  }

