// A one-second echo of the Brush-Along rinse, painted on the enamel inside the Surge wave.
// One world-space patch for both eyes. No screen motion, texture, extra draw or derivative in a branch.
export const RINSE_SURGE_GLSL = /* glsl */ `
  // Five points, the first towards -y: up on the flat game's enamel. From the middle to a tip is .48.
  float rinseStar(vec2 p) {
    const vec2 k = vec2(.809017, -.587785);
    p = vec2(abs(p.x), -p.y);
    p -= 2.0*max(dot(k, p), 0.0)*k;
    p -= 2.0*max(dot(vec2(-k.x, k.y), p), 0.0)*vec2(-k.x, k.y);
    p.x = abs(p.x);
    p.y -= .48;
    vec2 side = .45*vec2(-k.y, k.x) - vec2(0.0, 1.0);
    float h = clamp(dot(p, side)/dot(side, side), 0.0, .48);
    return 1.0 - smoothstep(-.09, .10, length(p - side*h) * sign(p.y*side.x - p.x*side.y));
  }

  // p spans a unit disc, age is normalized wave time. Return straight alpha.
  vec4 rinseSurge(vec2 p, float age, bool quiet) {
    float t = quiet ? .40 : age;
    float swell = smoothstep(.02, .34, t);
    float drain = smoothstep(.46, .82, t);
    float shine = smoothstep(.61, .78, age);
    float envelope = smoothstep(.0, .18, age) * (1.0 - smoothstep(.85, 1.0, age));
    float r = length(p);
    vec3 ink = vec3(.045, .018, .14);
    vec3 col = ink;
    float water = 0.0;
    // Keep the reflected lips curved as the whole current folds in.
    float radius = (.30 + .59*swell) * (1.0 - .91*drain);
    if (r < 1.12 * radius) {
      float u = r / radius;
      float a = 2.3*u - 1.23*t + drain*(1.35*u - 1.9);
      float c = cos(a), s = sin(a);
      vec2 q = mat2(c, s, -s, c) * p / radius;
      vec2 n = q / max(.05, u);
      float curl = n.x * (1.0 - 4.0*n.y*n.y);
      float crest = u - .10*curl - .05*n.y;
      water = 1.0 - smoothstep(.84, .97, crest);
      float band = (crest - .67) / (.145 + .058*n.x);
      float skin = (1.0 - smoothstep(.88, 1.0, abs(band))) * smoothstep(-.98, -.42, n.y);
      float light = .5 + .5*dot(n, vec2(-.62, -.78));
      col += vec3(.28, .065, .46) * (.5 + .5*curl) * smoothstep(.06, .45, u);
      col = mix(col, vec3(.25, .045, .52) + vec3(.37, .26, .32)*light, skin);
      float rim = 1.0 - smoothstep(.0, .15, abs(abs(band) - .88));
      float glare = 1.0 - smoothstep(.0, .30, abs(band + .43 - .31*n.y));
      col += skin * (vec3(.48, .36, .46)*rim + vec3(.86, .82, .97)*glare*light);
      col += vec3(.46, .37, .49) * (1.0 - smoothstep(.0, .046, abs(crest - .84)));

      // Glass bubbles and a few tiny round reflections travel with the current.
      vec2 b = p * (3.1 / radius) + vec2(.37, .61)*t;
      vec2 cell = floor(b);
      float seed = fract(dot(cell, vec2(.357, .731)) + .41);
      vec2 v = (fract(b) - .30 - .40*vec2(seed, fract(3.71*seed))) / (.095 + .15*seed);
      float d = length(v);
      float bubble = smoothstep(.49, .89, d) * (1.0 - smoothstep(.87, 1.14, d));
      float spark = 1.0 - smoothstep(.10, .55, length((v + vec2(.48, .50)) * (.64 + .88*seed)));
      col += vec3(.76, .82, 1.0) * (.61*bubble + 1.25*spark);
    }
    // Side stars still show around HYDRA-1 when parked over the centre.
    // Folded left to right only, so that every one stands the same way up.
    vec2 side = vec2(abs(p.x) - .43, p.y - sign(p.y)*.26);
    float star = rinseStar(p / .51) + rinseStar(side / .20);
    float night = (1.0 - smoothstep(.16, .71, r));
    vec3 reward = mix(ink, vec3(1.0, .66, .12), smoothstep(.0, .56, star)) + vec3(.43, .43, .58)*star*star;
    float pool = .87*water*(1.0 - shine);
    float gold = shine*max(.68*night, star);
    float alpha = pool + gold;
    return vec4((col*pool + reward*gold)/max(.001, alpha), alpha*envelope);
  }
`;
