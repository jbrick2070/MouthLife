import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';
import { SKYLINE_PROP_PLACE } from '../src/config/citySkylineGeometry';
import { PROBE_RADIUS } from '../src/config/gameConfig';
import { UPGRADE_CATALOG } from '../src/config/upgrades';
import { decodeMesh } from '../src/engine/render/models/modelFile';
import { buildAlleyWalls, sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { buildCartridgeStageGroup } from '../src/engine/render/CartridgeMeshBuilder';
import { STAGE_RIM_FLAG, buildModelCrowns, stageCrownPlaces, type ToothModelName, type ToothModels } from '../src/engine/render/models/mouthTeeth';
import { HOST_CITIES } from '../src/config/hostsAndHistory';
// @ts-expect-error a plain script without types
import { LAND_FILE, SETTINGS, earthMap, readLand, readMap } from '../scripts/web-models/buildEarthMap.mjs';
import { chartToothSvg, upgradeArtSvg } from '../src/ui/drawnArt';
import { CATALOG, drawnArtFiles } from '../scripts/apple-models/drawnArt';

const NAMES: ToothModelName[] = ['incisor', 'canine', 'premolar', 'molar'];
const teeth = (end: string): ToothModels =>
  new Map(NAMES.map((n) => [n, decodeMesh(new Uint8Array(readFileSync(`src/assets/models/teeth/${n}${end}.mlp`)), n)]));

describe('the enamel floor and gum', () => {
  it('keeps the closest wall shadow at every vertex, including corners and both sides of floss gaps', () => {
    const city = {
      ...PLAYABLE_CARTRIDGES.world_6,
      // Isolate the shadow channel from fissures and edge shading.
      playableMaskBoxes: [{ minX: -4, maxX: 68, minZ: -4, maxZ: 36 }],
      marginBands: [],
    };
    const walls = [...city.wallBoxes, ...buildAlleyWalls(city)];
    const material = new THREE.ShaderMaterial();
    const stage = buildCartridgeStageGroup(city, material);
    try {
      const { position, color } = (stage.group.children[0] as THREE.Mesh).geometry.attributes;
      let mismatches = 0;
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i), z = position.getZ(i);
        let nearest = Infinity;
        for (const wall of walls) {
          const dx = Math.max(wall.minX - x, 0, x - wall.maxX);
          const dz = Math.max(wall.minZ - z, 0, z - wall.maxZ);
          nearest = Math.min(nearest, Math.hypot(dx, dz));
        }
        const shade = nearest < 1.3 ? 0.46 + 0.54 * (nearest / 1.3) : 1;
        if (color.getX(i) !== Math.fround(shade)) mismatches++;
      }
      expect(mismatches).toBe(0);
    } finally {
      stage.dispose();
      material.dispose();
    }
  });

  it('pinches each row of the crown and the wider gum at the same world x', () => {
    const [left, right] = PLAYABLE_CARTRIDGES.world_6.districts;
    const seam = 3.7;
    const city = {
      ...PLAYABLE_CARTRIDGES.world_6,
      worldWidth: 10.25, worldDepth: 6,
      wallBoxes: [], interdentalAlleys: [], marginBands: [], heightCuspHills: [],
      playableMaskBoxes: [{ minX: -20, maxX: 30, minZ: 0, maxZ: 6 }],
      districts: [left, { ...right, bounds: { ...right.bounds, minX: seam } }],
    };
    const material = new THREE.ShaderMaterial();
    const stage = buildCartridgeStageGroup(city, material);
    try {
      const [floor, gum] = stage.group.children as THREE.Mesh[];
      const crown = floor.geometry.attributes.position;
      const { position, color } = gum.geometry.attributes;
      let mismatches = 0;
      for (let i = 0; i < crown.count; i++) {
        const z = crown.getZ(i);
        const pinch = Math.exp(-Math.pow((crown.getX(i) - seam) / 1.5, 2));
        const margin = Math.min(z, 6 - z) - 0.95 * pinch;
        const bevel = Math.min(1, Math.max(0, (0.8 - margin) / 2.2));
        if (crown.getY(i) !== Math.fround(0.25 - bevel * bevel * 2.1)) mismatches++;
      }
      for (let i = 0; i < position.count; i++) {
        const z = position.getZ(i);
        const papilla = Math.exp(-Math.pow((position.getX(i) - seam) / 1.35, 2));
        const collar = Math.exp(-Math.pow((Math.min(z, 6 - z) + 0.5) / 1.6, 2));
        if (color.getY(i) !== Math.fround(collar * (0.6 + 0.4 * papilla))) mismatches++;
      }
      expect(mismatches).toBe(0);
    } finally {
      stage.dispose();
      material.dispose();
    }
  });
});

describe('the sculpted teeth (docs/graphics-refresh.md)', () => {
  for (const [what, models] of [['close', teeth('')], ['stage', teeth('_stage')]] as const) {
    it(`each ${what} tooth fills the exact place of the crown it stands in for`, () => {
      for (const model of NAMES) {
        const geometry = buildModelCrowns([{ model, x: 3, y: 1, z: -2, halfW: 0.6, halfD: 0.5, halfH: 1, yaw: Math.PI / 2, encodedQuad: 2 }], models);
        const box = new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('position') as THREE.BufferAttribute);
        [2.5, 0, -2.6].forEach((v, i) => expect(box.min.getComponent(i), `${model} min ${i}`).toBeCloseTo(v, 3));
        [3.5, 2, -1.4].forEach((v, i) => expect(box.max.getComponent(i), `${model} max ${i}`).toBeCloseTo(v, 3));
        geometry.dispose();
      }
    });
  }

  it('lowers the flat canal banks around their buried feet with or without the tooth files', () => {
    const material = new THREE.ShaderMaterial();
    const city = PLAYABLE_CARTRIDGES.world_7;
    for (const models of [null, teeth('_stage')]) {
      const flat = buildCartridgeStageGroup(city, material, models, true, 'flat');
      const table = buildCartridgeStageGroup(city, material, models, true);
      const geometry = (stage: typeof flat) => (stage.group.children[1] as THREE.Mesh).geometry;
      const bounds = (g: THREE.BufferGeometry) => {
        const p = g.getAttribute('position');
        const id = g.getAttribute('aToothId');
        const b = new THREE.Box3();
        for (let i = 0; i < p.count; ++i) {
          if (id.getX(i) === 1) b.expandByPoint(new THREE.Vector3().fromBufferAttribute(p, i));
        }
        return b;
      };
      const a = bounds(geometry(flat)), b = bounds(geometry(table));
      expect(a.isEmpty()).toBe(false);
      expect(a.min.toArray()).toEqual(b.min.toArray());
      expect(a.max.x).toBe(b.max.x);
      expect(a.max.z).toBe(b.max.z);
      expect(a.max.y - a.min.y).toBeCloseTo((b.max.y - b.min.y) * 0.65, 5);
      flat.dispose();
      table.dispose();
    }
    material.dispose();
  });

  const wallBounds = (stage: ReturnType<typeof buildCartridgeStageGroup>) => {
    const geo = (stage.group.children[1] as THREE.Mesh).geometry;
    const pos = geo.getAttribute('position'), ids = geo.getAttribute('aToothId');
    const boxes: THREE.Box3[] = [];
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; ++i) {
      (boxes[ids.getX(i) - 1] ??= new THREE.Box3()).expandByPoint(v.fromBufferAttribute(pos, i));
    }
    return boxes;
  };

  it('lowers the three reef shelves and eight zip lips while keeping the dividers and Quest tall', () => {
    const city = PLAYABLE_CARTRIDGES.world_6;
    const shelves = city.wallBoxes.filter(w => w.minZ === 14.59 && w.maxZ === 17.41);
    expect(shelves).toHaveLength(3);
    const material = new THREE.ShaderMaterial();
    for (const models of [null, teeth('_stage')]) {
      const flat = buildCartridgeStageGroup(city, material, models, true, 'flat');
      const quest = buildCartridgeStageGroup(city, material, models, true, 'quest');
      const small = wallBounds(flat), full = wallBounds(quest);
      expect(small).toHaveLength(full.length);
      let lowered = 0, lips = 0;
      full.forEach((box, i) => {
        const center = box.getCenter(new THREE.Vector3());
        const shelf = shelves.some(w => center.x > w.minX && center.x < w.maxX && center.z > w.minZ && center.z < w.maxZ);
        const actual = small[i];
        const lip = city.interdentalAlleys.some(({ endpointA: a, endpointB: b }) =>
          Math.abs(center.x - (a.x + b.x) / 2) < 0.01 && Math.abs(center.z - a.z) < 2);
        if (!shelf && !lip) {
          expect(actual.equals(box)).toBe(true);
          return;
        }
        if (lip) lips++;
        else lowered++;
        expect(actual.min.toArray()).toEqual(box.min.toArray());
        expect([actual.max.x, actual.max.z]).toEqual([box.max.x, box.max.z]);
        expect(box.max.y).toBeGreaterThan(2);
        expect(actual.max.y - actual.min.y).toBeCloseTo((box.max.y - box.min.y) * (lip ? 0.32 : 0.5), 5);
        expect(actual.max.y - sampleTerrainHeight(city, center.x, center.z)).toBeGreaterThan(lip ? 0.1 : 0.45);
      });
      expect(lowered).toBe(models ? 8 : 3);
      expect(lips).toBe(8);
      const collar = (stage: typeof flat) => (stage.group.children[2] as THREE.Mesh).geometry.getAttribute('position');
      const gum = collar(flat), original = collar(quest);
      const seams = new Set<string>();
      for (let i = 0; i < gum.count; i++) {
        if (gum.getY(i) === original.getY(i)) continue;
        const gap = city.interdentalAlleys.find(({ endpointA: a, endpointB: b }) =>
          Math.abs(gum.getX(i) - (a.x + b.x) / 2) < 1 && Math.abs(gum.getZ(i) - a.z) < 4.6);
        expect(gap).toBeDefined();
        expect(gum.getY(i)).toBeLessThan(original.getY(i));
        if (Math.abs(gum.getZ(i) - gap!.endpointA.z) < 0.6) {
          expect(gum.getY(i)).toBeCloseTo(0.1);
          seams.add(gap!.id);
        }
      }
      expect(seams.size).toBe(4);
      flat.dispose();
      quest.dispose();
    }
    material.dispose();
  });

  it('lowers only the flanking pairs at the Baltimore and Prism Vault gaps, including the fallback ridges', () => {
    const material = new THREE.ShaderMaterial();
    for (const city of [PLAYABLE_CARTRIDGES.world_7, PLAYABLE_CARTRIDGES.world_8]) {
      const gaps = city.interdentalAlleys;
      for (const models of [null, teeth('_stage')]) {
        const flat = buildCartridgeStageGroup(city, material, models, true, 'flat');
        const table = buildCartridgeStageGroup(city, material, models, true, 'quest');
        // Each flanking wall fills a single crown. The arch follows the last gap.
        const first = models ? stageCrownPlaces(city).findIndex(p => p.encodedQuad === STAGE_RIM_FLAG) - gaps.length * 2
          : city.wallBoxes.length;
        const small = wallBounds(flat), full = wallBounds(table);
        gaps.forEach((gap, n) => {
          for (const side of [0, 1]) {
            const index = first + 2 * n + side;
            const a = small[index], b = full[index];
            expect(a.min.toArray()).toEqual(b.min.toArray());
            expect([a.max.x, a.max.z]).toEqual([b.max.x, b.max.z]);
            const scale = gap.endpointA.x === gap.endpointB.x ? 0.36 : 0.32;
            expect(a.max.y - a.min.y).toBeCloseTo((b.max.y - b.min.y) * scale, 5);
          }
        });
        flat.dispose();
        table.dispose();
      }
    }
    material.dispose();
  });

  it('leaves clearance for both foils and all eight lanterns at the Baltimore banks', () => {
    const city = PLAYABLE_CARTRIDGES.world_7;
    const sides = stageCrownPlaces(city).filter(p => p.encodedQuad === STAGE_RIM_FLAG && p.yaw !== 0);
    for (const west of [true, false]) {
      const row = sides.filter(p => (p.x < 32) === west);
      expect(row).toHaveLength(8);
      for (const tooth of row) {
        const bank = west ? 3 : 61;
        expect(Math.abs(tooth.x - bank) + PROBE_RADIUS - tooth.halfD).toBeGreaterThanOrEqual(1.79);
        for (const fraction of SKYLINE_PROP_PLACE.depthFractions) {
          expect(Math.abs(tooth.z - fraction * city.worldDepth) - tooth.halfW).toBeGreaterThanOrEqual(0.77);
        }
      }
    }
  });

  it("a stage's arch stands off the board, and its walls stand on it", () => {
    for (const c of Object.values(PLAYABLE_CARTRIDGES)) {
      const places = stageCrownPlaces(c);
      const rim = places.filter((p) => p.encodedQuad === STAGE_RIM_FLAG);
      expect(rim.length).toBeGreaterThan(10);
      expect(places.length).toBeGreaterThan(rim.length);
      for (const p of rim) expect(c.playableMaskBoxes.some((b) => p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ), c.id).toBe(false);
    }
  });

  it('no tooth of the arch is sunk in its gum to a half-moon', () => {
    for (const c of Object.values(PLAYABLE_CARTRIDGES)) {
      const stage = buildCartridgeStageGroup(c, new THREE.MeshBasicMaterial() as unknown as THREE.ShaderMaterial);
      const gum = stage.group.children.find((o) => (o as THREE.Mesh).material === stage.gingivaMaterials[0]) as THREE.Mesh;
      const at = gum.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (const p of stageCrownPlaces(c).filter((place) => place.encodedQuad === STAGE_RIM_FLAG)) {
        let ground = -Infinity;
        for (let i = 0; i < at.count; i++) {
          if (Math.abs(at.getX(i) - p.x) < 0.6 && Math.abs(at.getZ(i) - p.z) < 0.6) ground = Math.max(ground, at.getY(i));
        }
        expect(p.y + p.halfH - ground, `${c.id} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBeGreaterThan(0.4);
      }
      stage.dispose();
    }
  });

  it('the Apple app ships the same files', () => {
    for (const [web, apple] of [['teeth', 'teeth'], ['stage', 'stage']]) {
      for (const f of readdirSync(`src/assets/models/${web}`).filter((n) => !n.startsWith('.'))) {
        expect(readFileSync(`native-apple/MouthLifeApp/AppleModels/${apple}/${f}`).equals(readFileSync(`src/assets/models/${web}/${f}`)), f).toBe(true);
      }
    }
  });
});

describe("the globe's map", () => {
  const map = earthMap(readLand(readFileSync(LAND_FILE)));
  const at = (lat: number, lon: number): { land: number; ice: number; dry: number } => readMap(map, lat, lon);

  it('has land and sea where the world has them', () => {
    const land = { Ohio: [40, -83], Amazon: [-5, -60], Congo: [0, 22], Siberia: [62, 100], Australia: [-25, 134], Madagascar: [-19, 47] };
    const sea = { Pacific: [0, -140], Atlantic: [30, -45], Indian: [-20, 80], Hudson: [60, -86], Mexico: [25, -90], Mediterranean: [35, 18], Caspian: [41, 51] };
    for (const [name, [lat, lon]] of Object.entries(land)) expect(at(lat, lon).land, name).toBeGreaterThan(0.55);
    for (const [name, [lat, lon]] of Object.entries(sea)) expect(at(lat, lon).land, name).toBeLessThan(0.45);
    expect(at(72, -40).ice).toBeGreaterThan(0.8);
    expect(at(-80, 60).ice).toBeGreaterThan(0.8);
    expect(at(23, 8).dry).toBeGreaterThan(0.8);
    expect(at(0, 22).dry).toBeLessThan(0.1);
  });

  it("stands every city's pin on land or its coast", () => {
    for (const c of HOST_CITIES.filter((city) => !city.isOrbital)) expect(at(c.lat, c.lon).land, c.id).toBeGreaterThan(0.45);
  });

  it('has no seam at the date line', () => {
    for (let lat = -85; lat <= 85; lat += 5) expect(Math.abs(at(lat, 179.8).land - at(lat, -179.8).land), `${lat}`).toBeLessThan(0.1);
    // The map's own cut runs through Chukotka and Antarctica there: it must not read as a coast.
    for (const lat of [67, -88]) expect(at(lat, 179.9).land, `${lat}`).toBeGreaterThan(0.55);
  });

  it('was drawn from these settings and coasts (after a change run the script, then put the new values here)', () => {
    const sum = (data: string | Buffer): string => createHash('sha256').update(data).digest('hex').slice(0, 16);
    expect([sum(SETTINGS), sum(readFileSync(LAND_FILE)), sum(readFileSync('src/assets/models/earth_map.webp'))]).toEqual(['2e78dba368b95ca7', '8689e6932b8e370e', '8968b23ea296494d']);
  });

  it('is the same file in the Apple app', () => {
    expect(readFileSync('native-apple/MouthLifeApp/AppleModels/earth_map.webp').equals(readFileSync('src/assets/models/earth_map.webp'))).toBe(true);
  });
});

describe('the drawn icons', () => {
  const font = readFileSync('src/assets/fonts/mouthlife-icons.ttf');
  const table = (tag: string) => {
    for (let i = 0, at = 12; i < font.readUInt16BE(4); i++, at += 16) if (font.toString('latin1', at, at + 4) === tag) return font.readUInt32BE(at + 8);
    throw new Error(`no ${tag}`);
  };
  const cmap = table('cmap') + font.readUInt32BE(table('cmap') + 8);
  const inFont = Array.from({ length: font.readUInt32BE(cmap + 12) }, (_, i) => font.readUInt32BE(cmap + 16 + i * 12));

  it('the font has every icon the page sends to it, and no other', () => {
    const css = readFileSync('src/styles/main.css', 'utf8');
    const range = /unicode-range: ([^;]+);/.exec(css)![1].split(', ').map((u) => parseInt(u.slice(2), 16));
    expect(range).toEqual(inFont);
    expect(inFont.length).toBeGreaterThan(70);
    expect(inFont.some((c) => c < 0x2000), 'letters and digits stay with the text font').toBe(false);
  });

  it('every icon draws its own shapes', () => {
    const colr = table('COLR');
    const first = Array.from({ length: font.readUInt16BE(colr + 2) }, (_, i) => font.readUInt16BE(colr + 14 + i * 6 + 2));
    expect(new Set(first).size).toBe(first.length);
  });
});

describe('the drawn pictures', () => {
  it('every upgrade has its own', () => {
    const pictures = UPGRADE_CATALOG.map((u) => upgradeArtSvg(u.id));
    expect(pictures.every((p) => p.includes('<svg'))).toBe(true);
    expect(new Set(pictures).size).toBe(pictures.length);
    expect(upgradeArtSvg('none such')).toBe('');
  });

  it('every kind of tooth has its own, upper and lower', () => {
    const pictures = NAMES.flatMap((n) => [chartToothSvg(n, false), chartToothSvg(n, true)]);
    expect(new Set(pictures).size).toBe(8);
  });

  it('the Apple app ships the same drawings', () => {
    const files = drawnArtFiles();
    for (const [path, text] of files) expect(readFileSync(`${CATALOG}/${path}`, 'utf8'), path).toBe(text);
    expect(readdirSync(CATALOG).filter((n) => !n.startsWith('.')).length).toBe(files.size / 2 + 0.5);
  });
});
