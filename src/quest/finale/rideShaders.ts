// The VR ending ride's shaders. Nothing here uses scene lights: the night, the moon, the street lamps
// and the fireworks are all worked out here. Every position is in the ride's own metres (the ride's root
// is moved round the player, so world positions would not do).

export const NOISE = /* glsl */ `
  // Whole-number cells in, the same number out on every GPU: a fractional hash here drew hard-edged
  // boxes in the aurora wherever rounding fell the other way in the next cell.
  float hash1(vec3 p) {
    uvec3 q = uvec3(ivec3(floor(p + 0.5))) * uvec3(1597334673u, 3812015801u, 2798796415u);
    uint n = (q.x ^ q.y ^ q.z) * 1597334673u;
    return float((n ^ (n >> 15u)) >> 8u) / 16777216.0;
  }
  float noise2(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash1(vec3(i, 1.0)), hash1(vec3(i + vec2(1.0, 0.0), 1.0)), u.x),
               mix(hash1(vec3(i + vec2(0.0, 1.0), 1.0)), hash1(vec3(i + vec2(1.0, 1.0), 1.0)), u.x), u.y);
  }
  float fbm2(vec2 p) { float s = 0.0; float a = 0.5; for (int i = 0; i < 3; i++) { s += a * noise2(p); p *= 2.03; a *= 0.5; } return s; }
`;

/** The night sky by direction, the same for the dome and for what the water mirrors. */
const SKY = /* glsl */ `
  ${NOISE}
  uniform float uTime;
  uniform vec3 uSkyLow;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyHigh;
  uniform vec3 uAuroraA;
  uniform vec3 uAuroraB;
  uniform float uAurora;
  uniform vec3 uFlash;
  // The city's painted sky (rideSky.ts): how much of it is up, and how it is turned and dimmed.
  uniform float uPaintedOn;
  uniform float uPaintedLight;
  uniform mat3 uPaintedTurn;
  vec3 paintedWay(vec3 d) {
    vec3 q = uPaintedTurn * d;
    #ifndef SPACE
      // Below the horizon the pictures show dark ground. Here is water, which mirrors what is above.
      q.y = max(abs(q.y), 0.015);
    #endif
    return q;
  }
  vec3 starsAt(vec3 d) {
    vec3 g = d * 190.0;
    vec3 cell = floor(g);
    float on = step(0.9955, hash1(cell));
    float far = length(fract(g) - 0.5);
    float tw = 0.65 + 0.35 * sin(uTime * 1.6 + hash1(cell + 3.0) * 40.0);
    return mix(vec3(1.0, 0.85, 0.7), vec3(0.75, 0.86, 1.0), hash1(cell + 5.0)) * on * (1.0 - smoothstep(0.1, 0.42, far)) * tw * smoothstep(0.03, 0.25, abs(d.y)) * 1.5;
  }
  vec3 skyAt(vec3 d) {
    float h = abs(d.y);
    vec3 col = mix(uSkyLow, uSkyMid, smoothstep(0.0, 0.16, h));
    col = mix(col, uSkyHigh, smoothstep(0.12, 0.62, h));
    float az = atan(d.x, -d.z);
    col += uFlash * exp(-h * 3.0) * 0.22;
    if (uAurora > 0.0 && h > 0.06 && h < 0.8) {
      float warp = fbm2(vec2(az * 2.2 + uTime * 0.03, h * 2.0));
      float fold = abs(sin(az * 3.0 + warp * 5.0 + uTime * 0.1));
      float ribbon = pow(1.0 - fold, 4.0) + 0.18 * (1.0 - fold);
      float rays = 0.6 + 0.4 * noise2(vec2(az * 60.0, uTime * 0.4));
      float foot = 0.16 + 0.07 * sin(az * 2.0 + warp * 2.0);
      float band = smoothstep(foot - 0.05, foot + 0.04, h) * (1.0 - smoothstep(foot + 0.08, foot + 0.5, h));
      col += mix(uAuroraA, uAuroraB, smoothstep(foot, foot + 0.35, h)) * ribbon * rays * band * uAurora;
    }
    return col;
  }
`;

/** The swirl between two cities: how much of it is there `out1` radians away from straight ahead. */
const TUNNEL = /* glsl */ `
  uniform float uTunnel;
  // How far its middle has opened, in the same radians (below 0: closed).
  uniform float uIris;
  float tunnelAt(float out1) { return uTunnel * clamp((out1 - uIris) * 3.0 + 0.5, 0.0, 1.0); }
  #define WALL_Z -700.0
`;

export const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    // At the far end of the depth range: the dome is drawn after the city and shades only what is left of the sky.
    gl_Position.z = gl_Position.w;
  }
`;

export const DOME_FRAG = /* glsl */ `
  ${SKY}
  ${TUNNEL}
  uniform samplerCube uPaintedSky;
  uniform vec3 uEye;
  varying vec3 vDir;
  #ifndef SPACE
    uniform sampler2D uAhead;
    uniform float uArrive;
    // The far wall the next city is painted on: its width and height, and how high its foot hangs over the sea.
    uniform vec3 uAheadWall;
    // What a look from the ship finds on that wall, or under the waterline the same picture upside down in the sea.
    // The station hangs far above the sea, so the sea shows the sky's lights and not the station.
    vec4 ahead(vec3 sight) {
      vec2 q = uEye.xy + sight.xy * ((WALL_Z - uEye.z) / min(-0.02, sight.z));
      float sea = step(q.y, 0.0);
      q.y = abs(q.y);
      q.x += sea * (sin(q.y * 0.55 + uTime * 1.3) * 1.6 + sin(q.y * 1.7 - uTime * 2.1) * 0.7);
      q = vec2(q.x / uAheadWall.x + 0.5, (q.y - uAheadWall.z) / uAheadWall.y);
      // Looked up first and its edges tested after: the other way round leaves faint dashes along its top.
      vec4 a = texture2D(uAhead, vec2(q.x, 1.0 - q.y), -0.5);
      return vec4(a.rgb * mix(1.0, 0.62, sea), a.a * smoothstep(0.0, 0.03, q.x) * (1.0 - smoothstep(0.97, 1.0, q.x)) * step(0.0, q.y) * step(q.y, 1.0) * step(sight.z, -0.02) * (1.0 - sea * step(0.5, uAheadWall.z)));
    }
  #endif
  // The sky the flight draws itself, for when no painted one is up.
  vec3 drawnSky(vec3 d) {
    vec3 col = skyAt(d) + starsAt(d);
    #ifdef SPACE
      // Station Aurora: the Earth turns below, its cities lit, under a thin bright line of air.
      float b = dot(d, vec3(0.0, 0.82, 0.57));
      float c = 0.5;
      float disc = b * b - c;
      vec3 space = uSkyHigh * 0.5;
      vec3 g = d * 190.0;
      vec3 cellS = floor(g);
      float onS = step(0.994, hash1(cellS)) * (1.0 - smoothstep(0.1, 0.42, length(fract(g) - 0.5)));
      space += vec3(0.85, 0.9, 1.0) * onS + mix(uAuroraB, vec3(0.75, 0.3, 0.95), fbm2(d.yz * 1.7 + 4.0)) * pow(fbm2(d.xy * 2.2 + d.z), 3.0) * 1.1;
      col = space;
      if (disc > 0.0 && b < 0.0) {
        vec3 hit = d * (-b - sqrt(disc)) + vec3(0.0, 0.82, 0.57);
        vec3 nE = normalize(hit);
        vec2 map = vec2(nE.x, dot(nE, vec3(0.0, -0.57, 0.82))) * 8.0 + vec2(uTime * 0.008, 30.0);
        float land = smoothstep(0.46, 0.54, fbm2(map * 1.3));
        float cloud = smoothstep(0.5, 0.75, fbm2(map * 2.6 + 9.0));
        vec3 sunE = normalize(vec3(-0.75, 0.55, 0.35));
        float day = smoothstep(0.25, 0.85, dot(nE, sunE));
        vec3 earth = mix(vec3(0.02, 0.10, 0.32), vec3(0.07, 0.24, 0.13), land);
        earth = mix(earth, vec3(0.75, 0.82, 0.92), cloud * 0.75) * (0.10 + 1.05 * day);
        earth += vec3(1.0, 0.68, 0.3) * land * (1.0 - day) * (1.0 - cloud) * smoothstep(0.62, 0.8, noise2(map * 26.0)) * 0.9;
        float brink = 1.0 - abs(dot(nE, d));
        col = earth + vec3(0.25, 0.6, 1.0) * pow(brink, 3.0) * 0.9;
      } else if (b < 0.0) {
        col += vec3(0.25, 0.65, 1.0) * exp(disc * 60.0) * 0.8;
      }
    #endif
    return col;
  }
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = uPaintedOn < 1.0 ? drawnSky(d) : vec3(0.0);
    if (uPaintedOn > 0.0) {
      vec3 painted = textureCube(uPaintedSky, paintedWay(d)).rgb * uPaintedLight;
      #ifndef SPACE
        // The stars twinkle where the painted sky is dark and clear, never on its clouds or peaks.
        painted += starsAt(d) * smoothstep(0.1, 0.35, abs(d.y)) * (1.0 - smoothstep(0.02, 0.06, dot(painted, vec3(0.2126, 0.7152, 0.0722))));
        // The fireworks light the air along the horizon; round the station there is none.
        painted += uFlash * exp(-abs(d.y) * 3.0) * 0.22;
      #else
        // The night side's clouds and the dust between the stars are painted grey. They lie in moonlight here: blue over
        // the Earth, violet above it. What has a colour of its own, or the sun on it, stays as it is painted.
        float most = max(painted.r, max(painted.g, painted.b));
        float grey = 1.0 - smoothstep(0.35, 0.75, (most - min(painted.r, min(painted.g, painted.b))) / max(most, 1e-4));
        vec3 moonlit = mix(vec3(0.5, 0.95, 1.9), vec3(1.05, 0.8, 2.1), smoothstep(-0.25, 0.05, d.y));
        painted *= mix(vec3(1.0), moonlit, grey * (1.0 - smoothstep(0.12, 0.4, most)));
      #endif
      col = mix(col, painted, uPaintedOn);
    }
    // The line of sight: the dome's middle lies at the sea's level, the ship high above it.
    vec3 sight = normalize(vDir - vec3(0.0, uEye.y, 0.0));
    #ifndef SPACE
      if (uArrive > 0.0) {
        vec4 city = ahead(sight);
        col = mix(col, city.rgb, city.a * uArrive);
      }
    #endif
    if (uTunnel > 0.0) {
      // Between cities: a slow swirl of colour round the way ahead, darkest at its rim. It opens from the light in its middle.
      float out1 = acos(clamp(-sight.z, -1.0, 1.0));
      float turn = atan(sight.y, sight.x);
      float arms = fbm2(vec2(turn * 1.9 + out1 * 2.6 - uTime * 0.12, out1 * 2.2 + uTime * 0.25));
      arms = mix(arms, fbm2(vec2((turn - 6.2831853) * 1.9 + out1 * 2.6 - uTime * 0.12, out1 * 2.2 + uTime * 0.25)), smoothstep(2.2, 3.14159, turn));
      vec3 swirl = mix(uAuroraA, uAuroraB, smoothstep(0.25, 0.7, arms)) * pow(arms, 1.6) * 1.5;
      swirl += vec3(1.0, 0.93, 0.8) * (exp(-out1 * out1 * 190.0) * 0.7 + exp(-out1 * out1 * 22.0) * 0.22);
      col = mix(col, uSkyHigh * 0.5 + swirl * exp(-out1 * 0.55), tunnelAt(out1));
    }
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Buildings: one BatchedMesh, or its upside-down twin in the water (MIRROR). */
export const CITY_VERT = /* glsl */ `
  #include <batching_pars_vertex>
  uniform float uTime;
  varying vec3 vPos;
  varying vec3 vNor;
  varying vec2 vUv;
  varying float vSeed;
  void main() {
    #include <batching_vertex>
    vec4 p = batchingMatrix * vec4(position, 1.0);
    vPos = p.xyz;
    vNor = normalize(mat3(batchingMatrix) * normal);
    vUv = uv;
    vSeed = fract(batchingMatrix[3].x * 0.731 + batchingMatrix[3].z * 0.417);
    #ifdef MIRROR
      float sway = sin(p.y * 1.9 + uTime * 1.7 + p.z * 0.6) * 0.10 + sin(p.y * 4.3 - uTime * 2.3 + p.x) * 0.05;
      p.x += sway * min(1.0, p.y * 0.4);
    #endif
    gl_Position = projectionMatrix * modelViewMatrix * p;
  }
`;

export const CITY_FRAG = /* glsl */ `
  ${NOISE}
  uniform sampler2D uPicture;
  uniform float uTime;
  uniform vec3 uEye;
  uniform float uWave;
  uniform vec3 uFlash;
  uniform vec3 uFlashFrom;
  uniform vec3 uHaze;
  uniform vec3 uRim;
  varying vec3 vPos;
  varying vec3 vNor;
  varying vec2 vUv;
  varying float vSeed;
  void main() {
    vec4 tex = texture2D(uPicture, vUv);
    float glow = max(0.0, tex.a * 2.0 - 1.0);
    vec3 n = normalize(vNor);
    vec3 toEye = uEye - vPos;
    float away = length(toEye);
    vec3 v = toEye / away;
    // The city wakes as the player comes: uWave is how far along the lights have reached.
    float lit = smoothstep(uWave - 5.0, uWave + 7.0, vPos.z + (vSeed - 0.5) * 6.0);
    vec3 moon = normalize(vec3(-0.45, 0.62, 0.64));
    vec3 light = mix(vec3(0.05, 0.06, 0.15), vec3(0.11, 0.15, 0.32), n.y * 0.5 + 0.5);
    light += vec3(0.52, 0.60, 0.88) * max(0.0, dot(n, moon)) * 0.42;
    // Street lamps wash the walls from below.
    #ifdef SPACE
      light += vec3(0.10, 0.22, 0.42) * max(0.0, -n.y) * 1.4 + vec3(0.9, 0.86, 0.78) * max(0.0, dot(n, normalize(vec3(-0.75, 0.55, 0.35)))) * 0.55;
    #else
    light += vec3(1.0, 0.58, 0.26) * lit * exp(-max(0.0, vPos.y - 0.9) * 0.13) * (1.05 - 0.5 * n.y);
    #endif
    vec3 fromBurst = uFlashFrom - vPos;
    light += uFlash * max(0.0, dot(n, normalize(fromBurst)) * 0.75 + 0.25) * 0.95;
    vec3 col = tex.rgb * light;
    // Each window on its own switch; a few stay dark and a few flicker on late.
    vec3 cell = floor(vPos * vec3(0.55, 0.62, 0.55) + vSeed * 31.0);
    float own = hash1(cell);
    float on = lit * step(0.16, own) * (0.82 + 0.18 * sin(uTime * (0.4 + own) + own * 40.0));
    // Far away a window is a deep amber speck and nothing is polished: the full light and shine are for what is near.
    float close1 = 1.0 - smoothstep(14.0, 32.0, away);
    vec3 lamp = mix(vec3(0.62, 0.58, 0.55), vec3(1.0), close1) * mix(vec3(1.0, 0.70, 0.30), mix(vec3(1.0, 0.80, 0.46), vec3(0.46, 0.86, 1.0), step(0.62, fract(own * 7.3))), smoothstep(0.0, 0.08, tex.b - tex.r));
    float vivid = max(tex.r, max(tex.g, tex.b)) - min(tex.r, min(tex.g, tex.b));
    // A neon sign or a lantern balloon shines whole, in its own colour; a plain window in lamplight.
    float sign1 = smoothstep(0.28, 0.5, vivid);
    col = mix(col, mix(lamp * (1.0 + 0.45 * tex.g), tex.rgb * (1.2 - 0.35 * n.y) + 0.04, sign1), glow * mix(on, lit, sign1));
    // The toy gloss: a moon highlight and a coloured edge.
    vec3 hv = normalize(v + moon);
    float polish = 0.5 * close1;
    #ifdef SPACE
      polish *= 0.36; // its walls are white already
    #endif
    col += vec3(0.75, 0.85, 1.0) * pow(max(0.0, dot(n, hv)), 42.0) * polish;
    col += uRim * pow(1.0 - max(0.0, dot(n, v)), 3.2) * (0.16 + 0.16 * lit) * (0.35 + 0.65 * close1);
    #ifndef SPACE
    col = mix(col, uHaze, 1.0 - exp(-away * 0.0055));
    #endif
    #ifdef MIRROR
      col *= 0.62 * exp(-vPos.y * 0.012);
    #endif
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

export const WATER_VERT = /* glsl */ `
  varying vec3 vPos;
  void main() {
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** Laid over the upside-down city: it hides more of it the steeper you look, and adds ripples and glints. */
export const WATER_FRAG = /* glsl */ `
  ${SKY}
  ${TUNNEL}
  uniform samplerCube uPaintedSmall;
  uniform float uArrive;
  uniform vec3 uEye;
  uniform float uWave;
  varying vec3 vPos;
  void main() {
    vec3 v = uEye - vPos;
    float away = length(v);
    v /= away;
    vec2 p = vPos.xz;
    float fine = exp(-away * 0.022);
    vec2 slope = vec2(noise2(p * 0.8 + vec2(uTime * 0.35, uTime * 0.2)) - 0.5, noise2(p * 0.8 + vec2(7.0 - uTime * 0.28, uTime * 0.31)) - 0.5) * 0.26;
    // Waves finer than a pixel would flicker as white dots: they grow calm where that begins (sooner from low down).
    float fits = 620.0 * max(1.0, uEye.y) / (away * away);
    slope *= min(1.0, fits);
    slope += (vec2(noise2(p * 2.9 + uTime * 0.7), noise2(p * 2.9 + 11.0 - uTime * 0.6)) - 0.5) * 0.16 * fine * min(1.0, fits * 0.28);
    vec3 n = normalize(vec3(slope.x, 1.0, slope.y));
    float facing = max(0.0, dot(n, v));
    float fresnel = 0.05 + 0.95 * pow(1.0 - facing, 4.0);
    vec3 r = reflect(-v, n);
    r.y += 0.10 * (1.0 - min(1.0, fits));
    vec3 deep = vec3(0.004, 0.018, 0.05);
    vec3 up = normalize(vec3(r.x, max(0.015, r.y), r.z));
    vec3 sky = uPaintedOn < 1.0 ? skyAt(up) : vec3(0.0);
    if (uPaintedOn > 0.0) {
      vec3 painted = textureLod(uPaintedSmall, paintedWay(up), mix(2.5, 1.0, min(1.0, fits))).rgb * uPaintedLight;
      sky = mix(sky, painted + uFlash * exp(-up.y * 3.0) * 0.22, uPaintedOn);
    }
    float glint = pow(max(0.0, dot(r, normalize(vec3(-0.45, 0.42, -0.79)))), 260.0) * fine;
    vec3 col = deep + sky * (0.25 + 0.5 * fresnel) + vec3(0.85, 0.92, 1.0) * glint * 0.16;
    col += uFlash * 0.10 * (0.4 + fresnel);
    // There is no sea in the tunnel, nor behind the wall the next city is painted on: it would lie over its feet.
    float there = (1.0 - tunnelAt(acos(clamp(v.z, -1.0, 1.0)))) * mix(1.0, step(WALL_Z, vPos.z), uArrive);
    gl_FragColor = vec4(col, (mix(0.72, 0.30, fresnel) + glint * 0.06) * there);
    #include <colorspace_fragment>
  }
`;

export const GROUND_VERT = /* glsl */ `
  varying vec3 vPos;
  varying vec3 vNor;
  void main() {
    vPos = position;
    vNor = normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** The quays: stone, with a pool of lamplight under every lamp (they stand every uLampStep metres). */
export const GROUND_FRAG = /* glsl */ `
  ${NOISE}
  uniform vec3 uEye;
  uniform float uWave;
  uniform float uLampStep;
  uniform vec3 uFlash;
  uniform vec3 uHaze;
  varying vec3 vPos;
  varying vec3 vNor;
  float edge(float z) { float s = clamp((-z - 6.0) / 16.0, 0.0, 1.0); return 15.0 - 6.5 * s * s * (3.0 - 2.0 * s); }
  void main() {
    float away = length(uEye - vPos);
    float inland = abs(vPos.x) - edge(vPos.z);
    vec2 slab = vNor.y > 0.5 ? vPos.xz * 0.8 : vec2(vPos.z * 0.8, vPos.y * 2.2);
    slab.x += 0.5 * mod(floor(slab.y), 2.0);
    vec2 f = abs(fract(slab) - 0.5);
    float gap = 1.0 - smoothstep(0.44, 0.49, max(f.x, f.y)) ;
    vec3 stone = mix(vec3(0.16, 0.16, 0.2), vec3(0.34, 0.33, 0.38), hash1(vec3(floor(slab), 4.0))) * mix(0.55, 1.0, mix(1.0, gap, exp(-away * 0.03)));
    float lit = smoothstep(uWave - 5.0, uWave + 7.0, vPos.z);
    float along = abs(fract(vPos.z / uLampStep + 0.5) - 0.5) * uLampStep;
    float pool = exp(-(along * along + (inland - 0.8) * (inland - 0.8)) * 0.16);
    vec3 col = stone * (vec3(0.26, 0.31, 0.52) + vec3(1.0, 0.66, 0.32) * lit * (0.28 + 1.9 * pool) + uFlash * 0.6);
    col = mix(col, uHaze, 1.0 - exp(-away * 0.0055));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Every soft light in one draw: lamps, their reflections, and the fireworks' sparks, all moved here. */
export const SPARK_VERT = /* glsl */ `
  attribute vec3 aFrom;
  attribute vec3 aGo;
  attribute vec4 aLife;
  attribute vec3 aColorA;
  attribute vec3 aColorB;
  uniform float uT;
  uniform float uTime;
  uniform float uWave;
  // How far (metres) the fireworks stand further to their own side, for the tooth between them.
  uniform float uApart;
  varying vec2 vAt;
  varying vec3 vColor;
  // How white the middle is: a lamp has a white heart, a spark keeps its own colour.
  varying float vHeart;
  void main() {
    vAt = position.xy * 2.0;
    vHeart = 0.35;
    float birth = aLife.x;
    float life = aLife.y;
    float size = aLife.z;
    vec3 p = aFrom;
    vec3 tail = vec3(0.0);
    float level = 0.0;
    vColor = aColorA;
    if (life <= 0.0) {
      // A lamp: lit for good once the wave of light has reached it.
      level = smoothstep(uWave - 2.0, uWave + 3.0, p.z) * (0.92 + 0.08 * sin(uTime * 3.0 + aLife.w * 40.0));
      // Far lamps are softer, or a whole street of them runs together into white.
      level *= mix(0.42, 1.0, exp(-max(0.0, length((modelViewMatrix * vec4(p, 1.0)).xyz) - 14.0) * 0.06));
    } else {
      vHeart = 0.04;
      float age = uT - birth;
      float f = age / life;
      if (f > 0.0 && f < 1.0) {
        // rideFireworks.ts marks a willow's sparks from 1 (they fall sooner) and a drawn shape's from 2
        // (their tails are short, so its outline stays clear).
        float drawn = step(2.0, aLife.w);
        float willow = step(1.0, aLife.w) - drawn;
        float drop = 0.75 + 1.6 * willow;
        float go = (1.0 - exp(-2.6 * age)) / 2.6;
        p += aGo * go;
        p.x += sign(aFrom.x) * uApart;
        p.y -= drop * age * age;
        // The streak: from where the spark was a moment ago to where it is.
        float was = max(0.0, age - mix(0.34, 0.09, drawn));
        tail = aGo * (go - (1.0 - exp(-2.6 * was)) / 2.6) - vec3(0.0, drop * (age * age - was * was), 0.0);
        level = min(1.0, f * 14.0) * pow(1.0 - f, 1.3) * (0.8 + 0.2 * sin(uTime * 12.0 + aLife.w * 60.0));
        // A young burst is a dense knot: it opens dim and comes up to its full light as it spreads
        // (a willow, which is pale gold all through, more slowly).
        level *= mix(0.34 - 0.2 * willow, 1.0, mix(smoothstep(0.05, 0.42, age), smoothstep(0.1, 0.9, age), willow));
        vColor = mix(aColorA, aColorB, smoothstep(0.15, 0.75, f));
        size *= 0.85 - 0.38 * f;
      }
    }
    vColor *= level;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vec2 back = (mat3(modelViewMatrix) * tail).xy;
    float reach = length(back);
    vec2 dir = reach > 0.001 ? back / reach : vec2(1.0, 0.0);
    mv.xy += (dir * (position.x * (size + reach) - 0.5 * reach) + vec2(-dir.y, dir.x) * position.y * size) * step(0.002, level);
    gl_Position = projectionMatrix * mv;
  }
`;

export const SPARK_FRAG = /* glsl */ `
  varying vec2 vAt;
  varying vec3 vColor;
  varying float vHeart;
  void main() {
    float d = length(vAt);
    if (d > 1.0) discard;
    float soft = pow(1.0 - d, 2.4);
    float core = 1.0 - smoothstep(0.0, 0.30, d);
    float lamp = step(0.1, vHeart);
    vec3 heart = vColor * mix(0.55, 1.0, lamp) + vHeart * max(vColor.r, max(vColor.g, vColor.b));
    // A spark is brightest at its head and thins out along its tail.
    float comet = mix(0.3 + 0.9 * smoothstep(-1.0, 0.6, vAt.x), 1.0, lamp);
    gl_FragColor = vec4((vColor * soft * 0.85 + heart * core) * comet, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Enamel and crystal: instanced shapes with a fake studio light, so they look polished at night. */
export const GLOSS_VERT = /* glsl */ `
  uniform float uRise;
  varying vec3 vPos;
  varying vec3 vNor;
  varying vec3 vTint;
  varying float vUp;
  #ifdef TEXTURED
    varying vec2 vUv;
  #endif
  void main() {
    #ifdef TEXTURED
      vUv = uv;
    #endif
    mat4 m = mat4(1.0);
    #ifdef USE_INSTANCING
      m = instanceMatrix;
    #endif
    vTint = vec3(1.0);
    #ifdef USE_INSTANCING_COLOR
      vTint = instanceColor;
    #endif
    #ifdef USE_COLOR
      vTint *= color;
    #endif
    vec4 p = m * vec4(position, 1.0);
    vUp = position.y;
    p.y = mix(-2.0, p.y, uRise);
    vPos = p.xyz;
    mat3 mm = mat3(m);
    vNor = normalize(mm * (normal / vec3(dot(mm[0], mm[0]), dot(mm[1], mm[1]), dot(mm[2], mm[2]))));
    gl_Position = projectionMatrix * modelViewMatrix * p;
  }
`;

export const GLOSS_FRAG = /* glsl */ `
  uniform vec3 uEye;
  uniform vec3 uAuroraA;
  uniform vec3 uAuroraB;
  uniform vec3 uFlash;
  uniform float uCrystal;
  uniform float uGlow;
  uniform float uPolish;
  uniform float uPearl;
  uniform float uTime;
  uniform vec3 uHaze;
  varying vec3 vPos;
  varying vec3 vNor;
  varying vec3 vTint;
  varying float vUp;
  #ifdef TEXTURED
    uniform sampler2D uPicture;
    varying vec2 vUv;
  #endif
  void main() {
    vec3 n = normalize(vNor);
    vec3 toEye = uEye - vPos;
    float away = length(toEye);
    vec3 v = toEye / away;
    vec3 r = reflect(-v, n);
    // A tooth of the rings takes its gum's colour at the neck and turns to pearl toward its crown.
    vec3 tint = mix(vTint, vec3(0.745, 0.745, 0.79), uPearl * smoothstep(0.48, 0.96, vUp));
    #ifdef TEXTURED
      vec3 painted = texture2D(uPicture, vUv).rgb;
      if (uCrystal > 0.0) {
        // The crystals' picture is a grey one of veins and clouds. It is seen twice: on the face, and again
        // deeper in, shifted by where the eye stands, so that each eye looks into the crystal.
        vec3 side = normalize(vec3(n.z, 0.0, -n.x) + vec3(1e-4, 0.0, 0.0));
        vec2 in1 = vec2(-dot(v, side), dot(v, cross(n, side))) / max(0.3, dot(v, n));
        float deep = texture2D(uPicture, vUv + in1 * vec2(0.07, 0.05) + vec2(0.31, -0.13)).g;
        float veins = 0.62 * painted.g + 0.9 * deep * sqrt(deep);
        tint *= 3.6 * veins / (1.0 + 1.1 * veins);
      } else {
        // The portal's crowns: the shade in their grooves is in the lower half of the picture's alpha (scripts/quest/paintTooth.mjs).
        vec3 groove = mix(vec3(0.34, 0.30, 0.52), vec3(1.0), min(1.0, texture2D(uPicture, vUv).a * 2.0));
        tint *= painted * mix(vec3(1.0), groove, uPearl);
      }
    #endif
    float rim = pow(1.0 - max(0.0, dot(n, v)), 2.6);
    vec3 moon = normalize(vec3(-0.35, 0.7, 0.62));
    float key = max(0.0, dot(n, moon));
    vec3 body = tint * (vec3(0.30, 0.36, 0.58) + vec3(0.72, 0.70, 0.66) * key + uFlash * 0.4);
    // A soft studio window and the sky, seen in the polish.
    float win = smoothstep(0.80, 0.93, dot(r, moon));
    vec3 sky = mix(uAuroraB, uAuroraA, smoothstep(-0.3, 0.7, r.y));
    vec3 col = body + sky * (0.10 + 0.75 * rim) + vec3(1.0, 0.98, 0.94) * win * uPolish;
    if (uCrystal > 0.0) {
      // Crystal glows from inside, brightest at its tips. Its polish keeps its colour: a face is flat, so all of it shines at once.
      float inner = pow(max(0.0, dot(n, v)), 1.5);
      col = tint * (0.12 + 0.40 * key) + sky * (0.12 + 0.8 * rim) + tint * inner * (0.22 + 0.42 * smoothstep(0.35, 1.0, vUp)) + mix(tint, vec3(1.0), 0.25) * win * 0.22;
      col += tint * 0.10 * sin(uTime * 0.8 + vPos.x * 0.7 + vPos.z * 0.5);
    }
    col += tint * uGlow;
    col = mix(col, uHaze, 1.0 - exp(-away * 0.004));
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;
