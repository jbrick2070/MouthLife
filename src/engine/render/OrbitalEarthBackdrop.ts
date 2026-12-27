import * as THREE from 'three';
import earthMapUrl from '../../assets/models/earth_map.webp?url&no-inline';
import {
  EARTH_BACKDROP_POS,
  EARTH_BACKDROP_RADIUS,
} from '../../config/gameConfig';
import { ALL_CITIES } from '../../config/hostsAndHistory';
import { mergeBufferGeometriesSimple, sculptCrownGeometry } from './CartridgeMeshBuilder';
import { IntroCrystal } from './models/introCrystal';
import { loadIntroSamples, SAMPLE_HALF } from './models/introSamples';
import { CLOUD_TURN_SEC, loadHomeEarthMaterial } from './models/homeEarth';
import { buildDropGeometry, buildPoolGeometry, buildStarGeometry, createDropMaterial, createPoolMaterial, roundStars } from './models/homeSky';
import { fetchModelTexture } from './models/modelFetch';

// Mohs specimen lineup: one merged geometry, per-vertex specimen id & pivot, spun in-shader.
const MOHS_VERT = /* glsl */ `
  attribute vec3 aCenter;
  attribute float aSpec;
  uniform float uTime;
  uniform float uSelected;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vColor;
  varying float vSel;
  varying float vSpec;
  void main() {
    float sel = 1.0 - step(0.5, abs(aSpec - uSelected));
    float ang = uTime * (0.55 + 0.9 * sel) + aSpec * 1.3;
    float c = cos(ang);
    float s = sin(ang);
    vec3 local = position - aCenter;
    local *= 1.0 + 0.38 * sel;
    vec3 rp = vec3(c * local.x + s * local.z, local.y, -s * local.x + c * local.z);
    vec3 rn = vec3(c * normal.x + s * normal.z, normal.y, -s * normal.x + c * normal.z);
    vec3 p = aCenter + rp + vec3(0.0, sel * (0.35 + 0.08 * sin(uTime * 3.0)), 0.0);
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * rn);
    vColor = color;
    vSel = sel;
    vSpec = aSpec;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const MOHS_FRAG = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying vec3 vColor;
  varying float vSel;
  varying float vSpec;
  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(vec3(0.42, 0.85, 0.38));
    vec3 H = normalize(L + V);
    float NdotV = max(dot(N, V), 0.0);
    float wrap = max(0.0, (dot(N, L) + 0.45) / 1.45);
    float metal = (vSpec < 1.5) ? 1.0 : 0.0;         // Gold & Iron
    float gem = step(2.5, vSpec);                     // Quartz & Diamond
    float specPow = mix(40.0, 120.0, gem);
    float spec = pow(max(dot(N, H), 0.0), specPow);
    vec3 specCol = mix(vec3(0.95, 0.98, 1.0), vColor * 1.4, metal);
    vec3 col = vColor * (0.34 + 0.75 * wrap) * (1.0 - 0.18 * metal);
    col += specCol * spec * (0.7 + 0.8 * gem + 0.3 * metal);
    // Gem dispersion fringes (diamond strongest)
    if (gem > 0.5) {
      float disp = (vSpec > 3.5) ? 1.0 : 0.45;
      vec3 rainbow = 0.5 + 0.5 * cos(6.2831 * (dot(reflect(-V, N), vec3(0.4, 0.7, 0.3)) * 2.4 + vec3(0.0, 0.33, 0.67)) + uTime);
      col += rainbow * pow(1.0 - NdotV, 1.5) * 0.55 * disp;
    }
    col += vec3(0.9, 0.98, 1.0) * pow(1.0 - NdotV, 2.6) * 0.35;
    col += vColor * vSel * (0.18 + 0.1 * sin(uTime * 4.0));
    gl_FragColor = vec4(col, 1.0);
  }
`;

function paintSolidColor(geo: THREE.BufferGeometry, hex: number): void {
  const n = geo.attributes.position.count;
  const col = new THREE.Color(hex);
  const cols = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    cols[i * 3] = col.r;
    cols[i * 3 + 1] = col.g;
    cols[i * 3 + 2] = col.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
}

function tagSpecimen(
  geo: THREE.BufferGeometry,
  hex: number,
  center: THREE.Vector3,
  smooth: 'flat' | 'indexed' | 'radial' | 'keep',
  preserveColor = false
): THREE.BufferGeometry {
  if (smooth === 'indexed' && geo.index) geo.computeVertexNormals();
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (smooth === 'flat') {
    g.computeVertexNormals();
  } else if (smooth === 'radial') {
    // Smooth organic normals for rounded nuggets (direction from pivot)
    const p = g.attributes.position;
    const n = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.set(p.getX(i), p.getY(i) * 1.25, p.getZ(i)).normalize();
      n[i * 3] = v.x;
      n[i * 3 + 1] = v.y;
      n[i * 3 + 2] = v.z;
    }
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  }
  g.translate(center.x, center.y, center.z);
  if (!preserveColor || !g.getAttribute('color')) {
    paintSolidColor(g, hex);
  }
  return g;
}

/** Five instantly-recognizable Mohs silhouettes merged into one draw call. */
function buildMohsSpecimenGeometry(centers: THREE.Vector3[]): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 0 · Gold 2.5 — soft rounded lumpy nugget
  const nugget = new THREE.IcosahedronGeometry(0.62, 3);
  const np = nugget.attributes.position;
  for (let i = 0; i < np.count; i++) {
    const v = new THREE.Vector3(np.getX(i), np.getY(i), np.getZ(i));
    const bump = 1 + 0.16 * Math.sin(v.x * 7.1 + 1.3) * Math.sin(v.y * 6.3) + 0.1 * Math.sin(v.z * 9.7 + v.x * 3.0);
    v.multiplyScalar(bump);
    v.y *= 0.78;
    np.setXYZ(i, v.x, v.y, v.z);
  }
  parts.push(tagSpecimen(nugget, 0xfbbf24, centers[0], 'radial'));

  // 1 · Iron 4.0 — chunky hex-head forged bolt
  const head = new THREE.CylinderGeometry(0.44, 0.44, 0.26, 6, 1);
  head.translate(0, 0.42, 0);
  const shank = new THREE.CylinderGeometry(0.2, 0.2, 0.9, 14, 6);
  const sp = shank.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const y = sp.getY(i);
    const ang = Math.atan2(sp.getZ(i), sp.getX(i));
    const thread = 1 + 0.12 * Math.max(0, Math.sin(y * 34 + ang));
    sp.setX(i, sp.getX(i) * thread);
    sp.setZ(i, sp.getZ(i) * thread);
  }
  shank.translate(0, -0.15, 0);
  const iron = mergeBufferGeometriesSimple([head.toNonIndexed(), shank.toNonIndexed()]);
  head.dispose();
  shank.dispose();
  parts.push(tagSpecimen(iron, 0xd6dde6, centers[1], 'flat'));

  // 2 · Tooth Enamel 5.0 — 4-cusp pearly molar crown + bifurcated warm-cementum anatomical root
  const crown = sculptCrownGeometry({ kind: 'molar', halfW: 0.54, halfD: 0.56, halfH: 0.44, encodedQuad: 0 });
  crown.translate(0, 0.25, 0);
  crown.computeVertexNormals();
  paintSolidColor(crown, 0xf0f9ff);

  const rootTrunk = new THREE.CylinderGeometry(0.39, 0.31, 0.22, 14, 1);
  rootTrunk.scale(1.0, 1.0, 0.88);
  rootTrunk.translate(0, -0.14, 0);
  rootTrunk.computeVertexNormals();
  paintSolidColor(rootTrunk, 0xedd5af);

  const buildMolarRootProng = (side: -1 | 1): THREE.BufferGeometry => {
    const prong = new THREE.CylinderGeometry(0.145, 0.058, 0.46, 12, 4);
    const pp = prong.attributes.position;
    for (let i = 0; i < pp.count; i++) {
      const y = pp.getY(i); // -0.23..+0.23
      const t = (0.23 - y) / 0.46; // 0 at furcation -> 1 at apex
      // Gentle anatomical root arch: splays outward from furcation then curves slightly at apex
      pp.setX(i, pp.getX(i) + side * (0.12 * Math.sin(t * Math.PI * 0.75)));
      pp.setZ(i, pp.getZ(i) * 0.84);
    }
    prong.translate(side * 0.21, -0.38, 0);
    prong.computeVertexNormals();
    paintSolidColor(prong, 0xe7ca9e);
    return prong;
  };

  const mesialRoot = buildMolarRootProng(-1);
  const distalRoot = buildMolarRootProng(1);
  const molarTooth = mergeBufferGeometriesSimple([crown, rootTrunk, mesialRoot, distalRoot]);
  [crown, rootTrunk, mesialRoot, distalRoot].forEach((g) => g.dispose());
  parts.push(tagSpecimen(molarTooth, 0xf0f9ff, centers[2], 'keep', true));

  // 3 · Quartz 7.0 — hexagonal prism with pyramidal termination (+ a smaller twin point)
  const prism = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 6, 1);
  const cap = new THREE.ConeGeometry(0.3, 0.42, 6, 1);
  cap.translate(0, 0.66, 0);
  const twin = new THREE.CylinderGeometry(0.15, 0.15, 0.5, 6, 1);
  twin.translate(0, 0, 0);
  const twinCap = new THREE.ConeGeometry(0.15, 0.24, 6, 1);
  twinCap.translate(0, 0.37, 0);
  const twinMerged = mergeBufferGeometriesSimple([twin.toNonIndexed(), twinCap.toNonIndexed()]);
  twinMerged.rotateZ(-0.5);
  twinMerged.translate(0.32, -0.15, 0.12);
  const quartz = mergeBufferGeometriesSimple([prism.toNonIndexed(), cap.toNonIndexed(), twinMerged]);
  quartz.translate(0, -0.1, 0);
  [prism, cap, twin, twinCap].forEach((g) => g.dispose());
  parts.push(tagSpecimen(quartz, 0xddd6fe, centers[3], 'flat'));

  // 4 · Diamond 10.0 — round brilliant cut (table, crown facets, pavilion point)
  const crownCut = new THREE.CylinderGeometry(0.36, 0.62, 0.24, 8, 1);
  crownCut.translate(0, 0.12, 0);
  const pavilion = new THREE.ConeGeometry(0.62, 0.66, 8, 1);
  pavilion.rotateX(Math.PI);
  pavilion.translate(0, -0.33, 0);
  const diamond = mergeBufferGeometriesSimple([crownCut.toNonIndexed(), pavilion.toNonIndexed()]);
  diamond.translate(0, 0.08, 0);
  crownCut.dispose();
  pavilion.dispose();
  parts.push(tagSpecimen(diamond, 0xa5f3fc, centers[4], 'flat'));

  // Merge and attach specimen ids + pivots
  let total = 0;
  for (const g of parts) total += g.attributes.position.count;
  const merged = mergeBufferGeometriesSimple(parts);
  const aCenter = new Float32Array(total * 3);
  const aSpec = new Float32Array(total);
  let off = 0;
  parts.forEach((g, idx) => {
    const n = g.attributes.position.count;
    for (let i = 0; i < n; i++) {
      aCenter[(off + i) * 3] = centers[idx].x;
      aCenter[(off + i) * 3 + 1] = centers[idx].y;
      aCenter[(off + i) * 3 + 2] = centers[idx].z;
      aSpec[off + i] = idx;
    }
    off += n;
    g.dispose();
  });
  merged.setAttribute('aCenter', new THREE.BufferAttribute(aCenter, 3));
  merged.setAttribute('aSpec', new THREE.BufferAttribute(aSpec, 1));
  return merged;
}

const EARTH_VERT = /* glsl */ `
  varying vec3 vLocalNormal;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vLocalNormal = normalize(normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const EARTH_FRAG = /* glsl */ `
  uniform float uTime;
  // The world map (scripts/web-models/buildEarthMap.mjs): red the coast, green ice, blue dry land. uMapOn is 1 once it is here.
  uniform sampler2D uMap;
  uniform float uMapOn;
  varying vec3 vLocalNormal;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  float hash3(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash3(i);
    float n100 = hash3(i + vec3(1, 0, 0));
    float n010 = hash3(i + vec3(0, 1, 0));
    float n110 = hash3(i + vec3(1, 1, 0));
    float n001 = hash3(i + vec3(0, 0, 1));
    float n101 = hash3(i + vec3(1, 0, 1));
    float n011 = hash3(i + vec3(0, 1, 1));
    float n111 = hash3(i + vec3(1, 1, 1));
    vec4 nx0 = mix(vec4(n000, n010, n001, n011), vec4(n100, n110, n101, n111), f.x);
    vec2 nxy = mix(nx0.xz, nx0.yw, f.y);
    return mix(nxy.x, nxy.y, f.z);
  }

  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p *= 2.05;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 n = normalize(vLocalNormal);
    float lat = abs(n.y);
    float detail = noise3(n * 8.5);
    vec3 deepOcean = vec3(0.03, 0.16, 0.36);
    vec3 shallowSea = vec3(0.06, 0.38, 0.56);
    vec3 lushLand = vec3(0.14, 0.46, 0.28);
    vec3 aridLand = vec3(0.62, 0.52, 0.34);
    float landMask;
    float shelf;
    float dry;
    float ice;
    if (uMapOn > 0.5) {
      // Longitude and latitude as latLonToUnitVec3 places the pins.
      vec3 map = textureLod(uMap, vec2(atan(-n.z, n.x) / 6.2831853 + 0.5, acos(clamp(n.y, -1.0, 1.0)) / 3.1415927), 0.0).rgb;
      float coast = map.r - 0.5;
      float soft = clamp(fwidth(coast), 0.008, 0.04);
      landMask = smoothstep(-soft, soft, coast);
      shelf = smoothstep(-0.42, 0.0, coast + (detail - 0.5) * 0.16);
      float broken = noise3(n * 21.0);
      dry = smoothstep(0.22, 0.72, map.b + (detail - 0.5) * 0.3 + (broken - 0.5) * 0.22);
      ice = smoothstep(0.36, 0.62, map.g + (broken - 0.5) * 0.22);
      // Rain forest deep green, the far north a paler, greyer green; hills and woods in soft patches.
      lushLand = mix(vec3(0.10, 0.42, 0.22), vec3(0.33, 0.46, 0.34), smoothstep(0.55, 0.92, lat)) * (0.84 + 0.34 * broken);
      aridLand = vec3(0.78, 0.63, 0.40) * (0.88 + 0.24 * broken);
    } else {
      float cont = fbm(n * 2.65 + vec3(1.2, -0.4, 0.8));
      landMask = smoothstep(0.49, 0.54, cont + detail * 0.08 - lat * 0.05);
      shelf = smoothstep(0.36, 0.50, cont);
      dry = smoothstep(0.55, 0.78, cont + detail * 0.15);
      ice = smoothstep(0.76, 0.88, lat + detail * 0.06);
    }
    vec3 albedo = mix(mix(deepOcean, shallowSea, shelf), mix(lushLand, aridLand, dry), landMask);
    albedo = mix(albedo, vec3(0.90, 0.96, 1.0), ice);

    // Drifting orbital cloud swirls, thin enough over the map to read the coasts through
    float clouds = smoothstep(0.54, 0.74, fbm(n * 3.8 + vec3(uTime * 0.015, 0.0, -uTime * 0.01)));
    albedo = mix(albedo, vec3(0.95, 0.98, 1.0), clouds * mix(0.52, 0.34, uMapOn));

    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 sunDir = normalize(vec3(0.55, 0.42, 0.72));
    float NdotL = dot(normalize(vWorldNormal), sunDir);
    float dayTerm = smoothstep(-0.18, 0.25, NdotL);

    vec3 lit = albedo * (0.14 + 0.92 * max(NdotL, 0.0));
    // City lights: clustered speckle on the night side of land (dimmed under clouds, gently twinkling).
    // Their noise is only worked out where they can show: nothing by day or over the sea.
    float nightLand = (1.0 - dayTerm) * landMask;
    if (nightLand > 0.0) {
      float metro = smoothstep(0.52, 0.8, fbm(n * 6.5 + 3.7));
      float dots = smoothstep(0.78, 0.93, noise3(n * 38.0));
      float twinkle = 0.78 + 0.22 * sin(uTime * 2.6 + noise3(n * 55.0) * 40.0);
      float nightGlow = nightLand * (metro * 0.45 + dots * metro * 1.15) * (1.0 - clouds * 0.7);
      lit += vec3(1.0, 0.78, 0.40) * nightGlow * 0.62 * twinkle;
    }

    // Ocean sun glint
    vec3 H = normalize(sunDir + V);
    float spec = pow(max(dot(normalize(vWorldNormal), H), 0.0), 42.0) * (1.0 - landMask) * (1.0 - clouds);
    lit += vec3(0.65, 0.88, 1.0) * spec * 0.45 * dayTerm;

    // Rayleigh atmospheric blue-cyan limb glow
    float rim = pow(1.0 - max(dot(normalize(vWorldNormal), V), 0.0), 2.8);
    lit += vec3(0.22, 0.68, 1.0) * rim * 0.82;
    // Thin bright outer limb line + warm sunset tint hugging the terminator
    float limbLine = pow(1.0 - max(dot(normalize(vWorldNormal), V), 0.0), 7.0);
    lit += vec3(0.55, 0.88, 1.0) * limbLine * 0.55 * (0.35 + 0.65 * dayTerm);
    float terminator = smoothstep(-0.2, 0.0, NdotL) * (1.0 - smoothstep(0.0, 0.3, NdotL));
    lit += vec3(1.0, 0.52, 0.28) * terminator * rim * 0.45;

    gl_FragColor = vec4(lit, 1.0);
  }
`;

export function latLonToUnitVec3(latDeg: number, lonDeg: number): THREE.Vector3 {
  const phi = ((90 - latDeg) * Math.PI) / 180;
  const theta = ((lonDeg + 180) * Math.PI) / 180;
  return new THREE.Vector3(
    -Math.sin(phi) * Math.cos(theta),
    Math.cos(phi),
    Math.sin(phi) * Math.sin(theta)
  );
}

const UP = new THREE.Vector3(0, 1, 0);

export class OrbitalEarthBackdrop {
  readonly rootGroup = new THREE.Group();
  readonly earthPivot = new THREE.Group();
  readonly cosmicShowcaseGroup = new THREE.Group();

  private earthMaterial: THREE.ShaderMaterial;
  readonly introCrystal = new IntroCrystal();
  private mohsLineupGroup = new THREE.Group();
  private mohsMaterial!: THREE.ShaderMaterial;
  private mohsRing!: THREE.Mesh;
  private mohsRingMat!: THREE.MeshBasicMaterial;
  private mohsCenters: THREE.Vector3[] = [];
  private selectedMohsIdx = 2;
  /** The real samples once they are here; until then (and if a file fails) the merged simple shapes. */
  private samples: THREE.Mesh[] | null = null;
  /** Makes an object ready to be drawn (`loadMap`), and whether the opening's art has been asked for. */
  private ready: ((object: THREE.Object3D) => Promise<boolean>) | null = null;
  private openingAsked = false;
  private stationMarkerPivot = new THREE.Group();
  private stationMesh!: THREE.Mesh;
  private vaultMesh!: THREE.Mesh;
  private pinInst!: THREE.InstancedMesh;
  private pinPools!: THREE.InstancedMesh;
  private earthMesh!: THREE.Mesh;
  private paintedEarth: THREE.ShaderMaterial | null = null;
  private lowQuality = false;
  private groundCities = ALL_CITIES.filter((c) => !c.isOrbital);
  private selectedCityId = 'toronto';
  private tmpDummy = new THREE.Object3D();
  private pinDirs = ALL_CITIES.filter((c) => !c.isOrbital).map((c) => latLonToUnitVec3(c.lat, c.lon));

  private targetEarthRotY = -0.35;
  private targetEarthRotX = 0.28;
  private autoSpin = true;
  private cosmicBeatIndex = 0;

  constructor() {
    this.rootGroup.position.set(
      EARTH_BACKDROP_POS.x,
      EARTH_BACKDROP_POS.y,
      EARTH_BACKDROP_POS.z
    );

    // 1. Starfield (1 single Points draw call!)
    const starMat = new THREE.PointsMaterial({
      size: 1.6,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    roundStars(starMat);
    this.rootGroup.add(new THREE.Points(buildStarGeometry(), starMat));

    // 2. 3D Procedural Earth Sphere + City Pins
    this.earthMaterial = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uMap: { value: null }, uMapOn: { value: 0 } },
      vertexShader: EARTH_VERT,
      fragmentShader: EARTH_FRAG,
    });
    const earthGeo = new THREE.SphereGeometry(EARTH_BACKDROP_RADIUS, 72, 48);
    const earthMesh = (this.earthMesh = new THREE.Mesh(earthGeo, this.earthMaterial));
    this.earthPivot.add(earthMesh);

    // City markers batched into one InstancedMesh on Earth + orbital LEO ring
    const groundCities = ALL_CITIES.filter((c) => !c.isOrbital);
    const pinInst = new THREE.InstancedMesh(buildDropGeometry(), createDropMaterial(), groundCities.length);
    this.pinInst = pinInst;
    this.pinPools = new THREE.InstancedMesh(buildPoolGeometry(), createPoolMaterial(), groundCities.length);
    const dummy = new THREE.Object3D();
    groundCities.forEach((city, idx) => {
      const dir = latLonToUnitVec3(city.lat, city.lon);
      dummy.position.copy(dir).multiplyScalar(EARTH_BACKDROP_RADIUS + 0.35);
      dummy.quaternion.setFromUnitVectors(UP, dir);
      dummy.scale.setScalar(city.playableInSlice ? 1.35 : 0.95);
      dummy.updateMatrix();
      pinInst.setMatrixAt(idx, dummy.matrix);
      pinInst.setColorAt(idx, new THREE.Color(city.hostAccentHex));
      this.pinPools.setMatrixAt(idx, dummy.matrix);
      this.pinPools.setColorAt(idx, new THREE.Color(city.hostAccentHex));
    });
    pinInst.instanceMatrix.needsUpdate = true;
    if (pinInst.instanceColor) pinInst.instanceColor.needsUpdate = true;
    this.earthPivot.add(pinInst, this.pinPools);
    dummy.quaternion.identity();

    // Orbital LEO ring + Station Aurora marker (408 km LEO)
    const orbitRingGeo = new THREE.TorusGeometry(EARTH_BACKDROP_RADIUS + 2.6, 0.09, 8, 192);
    const orbitRingMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.48,
    });
    const orbitRing = new THREE.Mesh(orbitRingGeo, orbitRingMat);
    orbitRing.rotation.x = Math.PI * 0.36;
    orbitRing.rotation.y = 0.25;
    this.earthPivot.add(orbitRing);

    const stationMesh = (this.stationMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.75, 0),
      new THREE.MeshBasicMaterial({ color: 0x6ee7b7 })
    ));
    stationMesh.position.set(EARTH_BACKDROP_RADIUS + 2.6, 0, 0);
    this.stationMarkerPivot.rotation.copy(orbitRing.rotation);
    // The cut crystal and Aurora ride opposite sides of the same orbit.
    this.vaultMesh = new THREE.Mesh(stationMesh.geometry, new THREE.MeshBasicMaterial({ color: 0xbd9aff }));
    this.vaultMesh.position.copy(stationMesh.position).negate();
    this.vaultMesh.rotation.z = Math.PI / 4;
    this.stationMarkerPivot.add(stationMesh, this.vaultMesh);
    this.earthPivot.add(this.stationMarkerPivot);

    this.rootGroup.add(this.earthPivot);

    // 3. Cosmic Origins Showcase Group (visible ONLY in COSMIC_INTRO mode!)
    // Positioned at (0, 38, 0) relative to rootGroup => world (32, 148, 16)
    this.cosmicShowcaseGroup.position.set(0, 38, 0);
    this.cosmicShowcaseGroup.visible = false;

    this.cosmicShowcaseGroup.add(this.introCrystal.group);

    // Mohs Scale 5-Specimen lineup (Gold 2.5, Iron 4.0, Enamel 5.0, Quartz 7.0, Diamond 10.0)
    for (let i = 0; i < 5; i++) this.mohsCenters.push(new THREE.Vector3((i - 2) * 2.5, -3.7, 2.2));
    this.mohsMaterial = new THREE.ShaderMaterial({
      vertexColors: true,
      uniforms: { uTime: { value: 0 }, uSelected: { value: 2 } },
      vertexShader: MOHS_VERT,
      fragmentShader: MOHS_FRAG,
    });
    const mohsMesh = new THREE.Mesh(buildMohsSpecimenGeometry(this.mohsCenters), this.mohsMaterial);
    mohsMesh.frustumCulled = false;
    this.mohsLineupGroup.add(mohsMesh);

    // Glowing selection pedestal ring
    const ringGeo = new THREE.TorusGeometry(0.95, 0.06, 8, 48);
    ringGeo.rotateX(Math.PI / 2);
    this.mohsRingMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.mohsRing = new THREE.Mesh(ringGeo, this.mohsRingMat);
    this.mohsLineupGroup.add(this.mohsRing);
    this.setMohsSelected(2);

    this.cosmicShowcaseGroup.add(this.mohsLineupGroup);

    this.rootGroup.add(this.cosmicShowcaseGroup);

    // Default initial orientation facing Toronto / Atlantic
    this.focusOnCity('toronto');
  }

  /** Highlights a Mohs specimen: spins faster, lifts, scales up and gains a glowing pedestal ring. */
  setMohsSelected(idx: number): void {
    this.selectedMohsIdx = Math.max(0, Math.min(4, idx));
    if (this.mohsMaterial) this.mohsMaterial.uniforms.uSelected.value = this.selectedMohsIdx;
    const ringColors = [0xfbbf24, 0xcbd5e1, 0x5eead4, 0xc4b5fd, 0x67e8f9];
    if (this.mohsRing) {
      const c = this.mohsCenters[this.selectedMohsIdx];
      this.mohsRing.position.set(c.x, c.y - (this.samples ? SAMPLE_HALF + 0.05 : 0.72), c.z);
      this.mohsRingMat.color.setHex(ringColors[this.selectedMohsIdx]);
    }
  }

  /** World-space position of a host city's globe pin (or the orbital station marker). */
  getCityWorldPosition(cityId: string, out = new THREE.Vector3()): THREE.Vector3 | null {
    this.rootGroup.updateMatrixWorld(true);
    if (cityId === 'prism_vault') return this.vaultMesh.getWorldPosition(out);
    if (cityId === 'orbit_aurora') {
      return this.stationMesh.getWorldPosition(out);
    }
    const idx = this.groundCities.findIndex((c) => c.id === cityId);
    if (idx < 0) return null;
    const m = new THREE.Matrix4();
    this.pinInst.getMatrixAt(idx, m);
    out.setFromMatrixPosition(m);
    return out.applyMatrix4(this.earthPivot.matrixWorld);
  }

  /** Earth center in world space (used for hemisphere visibility tests). */
  getEarthCenter(out = new THREE.Vector3()): THREE.Vector3 {
    return this.earthPivot.getWorldPosition(out);
  }

  setCosmicIntroState(visible: boolean, beatIndex = 0): void {
    // not on the Earth's own screen, where it would hang over the top edge (as in the app)
    const show = visible && beatIndex < 3;
    if (show && !this.cosmicShowcaseGroup.visible) {
      this.introCrystal.restart();
      void this.loadOpening();
    }
    this.cosmicShowcaseGroup.visible = show;
    this.introCrystal.setBeat(beatIndex);
    this.cosmicBeatIndex = beatIndex;
    this.mohsLineupGroup.visible = visible && beatIndex === 1;
  }

  /** Out in space, where arrival, the globe and a dive's start see it. */
  placeInSpace(): void {
    this.rootGroup.position.set(EARTH_BACKDROP_POS.x, EARTH_BACKDROP_POS.y, EARTH_BACKDROP_POS.z);
    this.rootGroup.scale.setScalar(1);
  }

  /**
   * In the sky over the home screen's teeth, as in the app: it stays ahead of the camera (looking along `sight`) as
   * the player turns the teeth. Upright it is larger and higher than the app's, whose
   * panels leave less sky; sideways a little lower, clear of the bars.
   */
  placeOverTeeth(sight: THREE.Vector3, upright: boolean): void {
    this.rootGroup.position.set(32 + sight.x * 59, (upright ? 10.3 : 4.2) + sight.y * 59 * 0.45, 15.6 + sight.z * 59);
    this.rootGroup.scale.setScalar(upright ? 0.86 : 0.64);
  }

  focusOnCity(cityId: string): void {
    const city = ALL_CITIES.find((c) => c.id === cityId) ?? ALL_CITIES[0];
    this.selectedCityId = city.id;
    this.autoSpin = false;
    // Rotate globe so (lat, lon) faces toward camera direction (+Z / -Y tilt)
    const lonRad = ((city.lon + 180) * Math.PI) / 180;
    const latRad = (city.lat * Math.PI) / 180;
    this.targetEarthRotY = -lonRad + Math.PI * 0.5;
    this.targetEarthRotX = latRad * 0.55;
  }

  enableGentleAutoSpin(): void {
    this.autoSpin = true;
  }

  /** Low quality keeps the noise globe; the others show the painted one once it is here. */
  setLowQuality(low: boolean): void {
    this.lowQuality = low;
    this.earthMesh.material = !low && this.paintedEarth ? this.paintedEarth : this.earthMaterial;
  }

  /**
   * The opening's art: the crystal, the star and the five samples, made the first time the opening is shown, as most
   * visits start at Home and never see it. Each is shown once `ready` says so. What did not come is asked for again
   * the next time the opening is shown.
   */
  private async loadOpening(): Promise<void> {
    const ready = this.ready;
    if (!ready || this.openingAsked) return;
    this.openingAsked = true;
    const all = await Promise.all([this.introCrystal.loadCrystal(ready), this.introCrystal.loadStar(ready), this.loadSamples(ready)]);
    this.openingAsked = all.every((shown) => shown);
  }

  private async loadSamples(ready: (object: THREE.Object3D) => Promise<boolean>): Promise<boolean> {
    if (this.samples) return true;
    const samples = await loadIntroSamples();
    if (!samples || !(await ready(new THREE.Group().add(...samples)))) return false;
    this.samples = samples;
    samples.forEach((sample, i) => sample.position.copy(this.mohsCenters[i]));
    // The pedestal ring stays; the merged shapes go.
    for (const child of [...this.mohsLineupGroup.children]) {
      if (child === this.mohsRing) continue;
      this.mohsLineupGroup.remove(child);
      (child as THREE.Mesh).geometry.dispose();
    }
    this.mohsMaterial.dispose();
    this.mohsLineupGroup.add(...samples);
    this.setMohsSelected(this.selectedMohsIdx);
    return true;
  }

  /**
   * Puts the real coastlines on the globe, and then the painted globe in its place; without the files it keeps its own
   * continents. `ready` compiles an object's shaders in the background and says whether it can be drawn.
   */
  async loadMap(ready: (object: THREE.Object3D) => Promise<boolean> = () => Promise.resolve(true)): Promise<void> {
    this.ready = ready;
    // Small, and what Home's globe needs first.
    const coasts = fetchModelTexture(earthMapUrl, 'normal');
    if (this.cosmicShowcaseGroup.visible) void this.loadOpening();
    void loadHomeEarthMaterial().then(async (painted) => {
      if (!painted || !(await ready(new THREE.Mesh(this.earthMesh.geometry, painted)))) return;
      this.paintedEarth = painted;
      this.setLowQuality(this.lowQuality);
    });
    try {
      const map = await coasts;
      map.wrapS = THREE.RepeatWrapping; // the date line is no edge
      map.generateMipmaps = false;
      map.minFilter = THREE.LinearFilter;
      this.earthMaterial.uniforms.uMap.value = map;
      this.earthMaterial.uniforms.uMapOn.value = 1;
    } catch (error) {
      console.warn('The globe keeps its painted continents:', error);
    }
  }

  /**
   * Sizes the opening's crystal to the picture and to the free band between its bar and card (`band01` of its height):
   * call once the camera stands for the frame. The line-up beat keeps its own size, so the crystal stays clear of the
   * samples under it.
   */
  fitIntro(camera: THREE.PerspectiveCamera, band01: number): void {
    if (!this.cosmicShowcaseGroup.visible) return;
    const group = this.introCrystal.group;
    const lineup = this.cosmicBeatIndex === 1;
    group.position.y = lineup ? 1.0 : 0;
    this.cosmicShowcaseGroup.getWorldPosition(this.tmpDummy.position);
    const away = camera.position.distanceTo(this.tmpDummy.position);
    const viewHeight = 2 * away * Math.tan((camera.fov * Math.PI) / 360);
    group.scale.setScalar(lineup ? 0.95 : IntroCrystal.fitScale(viewHeight, camera.aspect, band01));
  }

  /** When true, decorative spin, pulse and shader time stay frozen. */
  reducedMotion = false;

  update(dt: number, nowSec: number): void {
    const t = this.reducedMotion ? 0 : nowSec;
    this.earthMaterial.uniforms.uTime.value = t;
    if (this.paintedEarth) this.paintedEarth.uniforms.uCloudShift.value = (t / CLOUD_TURN_SEC) % 1;
    this.stationMarkerPivot.rotation.z = t * 0.38;

    // Pulse the selected host city pin
    if (this.rootGroup.visible) {
      this.groundCities.forEach((city, idx) => {
        const dir = this.pinDirs[idx];
        const selected = city.id === this.selectedCityId;
        const base = city.playableInSlice ? 1.35 : 0.95;
        this.tmpDummy.position.copy(dir).multiplyScalar(EARTH_BACKDROP_RADIUS + 0.35);
        this.tmpDummy.quaternion.setFromUnitVectors(UP, dir);
        this.tmpDummy.scale.setScalar(selected ? base * (1.18 + 0.12 * Math.sin(t * 5)) : base);
        this.tmpDummy.updateMatrix();
        this.pinInst.setMatrixAt(idx, this.tmpDummy.matrix);
        this.pinPools.setMatrixAt(idx, this.tmpDummy.matrix);
      });
      this.pinInst.instanceMatrix.needsUpdate = true;
      this.pinPools.instanceMatrix.needsUpdate = true;
      this.tmpDummy.quaternion.identity();
      this.vaultMesh.scale.setScalar(this.selectedCityId === 'prism_vault' ? 1.6 + 0.2 * Math.sin(t * 5) : 1);
      this.stationMesh.scale.setScalar(this.selectedCityId === 'orbit_aurora' ? 1.6 + 0.2 * Math.sin(t * 5) : 1);
    }

    if (this.autoSpin) {
      if (!this.reducedMotion) this.earthPivot.rotation.y += dt * 0.08;
      this.earthPivot.rotation.x += (0.24 - this.earthPivot.rotation.x) * Math.min(1, dt * 2.5);
    } else {
      this.earthPivot.rotation.y +=
        (this.targetEarthRotY - this.earthPivot.rotation.y) * Math.min(1, dt * 4.2);
      this.earthPivot.rotation.x +=
        (this.targetEarthRotX - this.earthPivot.rotation.x) * Math.min(1, dt * 4.2);
    }

    if (this.cosmicShowcaseGroup.visible) {
      this.introCrystal.update(dt, nowSec, this.reducedMotion);
      this.mohsMaterial.uniforms.uTime.value = t;
      this.mohsRing.rotation.y = t * 1.2;
      this.mohsRingMat.opacity = 0.65 + 0.3 * Math.sin(t * 4.0);
      this.samples?.forEach((sample, i) => {
        const chosen = i === this.selectedMohsIdx;
        sample.rotation.y = t * (chosen ? 1.1 : 0.45) + i * 1.3;
        sample.scale.setScalar(chosen ? 1.3 : 1);
        sample.position.y = this.mohsCenters[i].y + (chosen ? 0.35 : 0);
      });
    }
  }
}
