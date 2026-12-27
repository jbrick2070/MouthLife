import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SKYLINE_PROP_PLACE, skylineDistrictIndex, skylinePropAnchors, skylinePropPoint, skylinePropStep } from '../src/config/citySkylineGeometry';
import { FINALE_HOST_IDS } from '../src/config/cityFinale';
import { cityArtForHost } from '../src/config/citySkylines';
import { playableBounds } from '../src/engine/physics/CollisionSystem';
import { stageCamera } from '../src/engine/render/brushCamera';
import { runNow } from '../src/engine/render/models/inSteps';
import { decodeMesh, type ModelMesh } from '../src/engine/render/models/modelFile';
import {
  loadStreetProps,
  lampScale,
  landmarkScale,
  STREET_LANDMARKS,
  STREET_PROPS,
  streetLandmarkAt,
  streetPropsSteps,
  streetPropTransform,
  streetPropTurnDeg,
} from '../src/engine/render/models/streetProps';
import { BONUS_WORLD_IDS, PLAYABLE_CARTRIDGES } from '../src/worlds/worldRegistry';

const SWIFT = readFileSync('native-apple/Sources/MouthLifeCore/Config/CityStreetProps.swift', 'utf8');
const SWIFT_LOOK = readFileSync('native-apple/MouthLifeApp/Render/StreetPropModels.swift', 'utf8');
const mesh = (name: string): ModelMesh => decodeMesh(new Uint8Array(readFileSync(`src/assets/models/props/${name}.mlp`)), name);
const lamp = mesh(STREET_PROPS.lampModel);
const bulb = mesh(STREET_PROPS.bulbModel);

/** The world box a prop fills. */
function boxOf(m: ModelMesh, transform: THREE.Matrix4): THREE.Box3 {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < m.vertexCount; i++) box.expandByPoint(v.fromArray(m.positions, i * 3).applyMatrix4(transform));
  return box;
}

describe("the street props are the app's", () => {
  it('in their numbers', () => {
    const text = (name: string): string => SWIFT.match(new RegExp(`static let ${name} = "(\\w+)"`))![1];
    const value = (name: string): number => Number(SWIFT.match(new RegExp(`static let ${name}(?:: Double)? = ([\\d.]+)`))![1]);
    expect(STREET_PROPS.lampModel).toBe(text('lampModel'));
    expect(STREET_PROPS.bulbModel).toBe(text('bulbModel'));
    expect(STREET_PROPS.lampHeight).toBe(value('lampHeight'));
    expect(STREET_PROPS.landmarkSize).toBe(value('landmarkSize'));
    expect(STREET_PROPS.landmarkDepthIndex).toBe(value('landmarkDepthIndex'));
    const landmarks = Object.fromEntries([...SWIFT.matchAll(/case "(\w+)": return "(\w+)"/g)].map((m) => [m[1], m[2]]));
    expect(STREET_LANDMARKS).toEqual(landmarks);
    const [, east, west] = SWIFT.match(/mirrored \? (-?[\d.]+) : (-?[\d.]+)/)!;
    expect([streetPropTurnDeg(true), streetPropTurnDeg(false)]).toEqual([Number(east), Number(west)]);
  });

  it('in their bulbs and their own light', () => {
    const bulbLook = SWIFT_LOOK.slice(SWIFT_LOOK.indexOf('func bulbMaterial'), SWIFT_LOOK.indexOf('func landmarkMaterial'));
    const hexes = [...bulbLook.matchAll(/hex: (0x[0-9A-Fa-f]{6})/g)].map((m) => Number(m[1]));
    expect([STREET_PROPS.bulbHex, STREET_PROPS.bulbGlowHex]).toEqual(hexes);
    const builder = readFileSync('native-apple/MouthLifeApp/Render/CitySkylineBuilder.swift', 'utf8');
    expect(STREET_PROPS.bulbGlow).toBe(Number(builder.match(/emission\.intensity = CGFloat\(level \* ([\d.]+)\)/)![1]));
    expect(STREET_PROPS.landmarkGlow).toBe(Number(SWIFT_LOOK.match(/emission\.intensity = (0\.\d+)/)![1]));
  });
});

describe('the street props', () => {
  it('every campaign city has a landmark with a picture to paint it', () => {
    expect(Object.keys(STREET_LANDMARKS).sort()).toEqual([...FINALE_HOST_IDS].sort());
    for (const name of Object.values(STREET_LANDMARKS)) {
      const m = mesh(name);
      expect(m.uvs, name).not.toBeNull();
      expect(m.indices.length / 3, name).toBeLessThanOrEqual(20_000);
      expect(readFileSync(`src/assets/models/props/${name}.webp`).length, name).toBeGreaterThan(0);
    }
  });

  it('keeps each bonus city’s own light-up drawings on both model tiers', async () => {
    for (const id of BONUS_WORLD_IDS) {
      const { hostId } = PLAYABLE_CARTRIDGES[id];
      expect(cityArtForHost(hostId)?.prop.some((p) => p.light)).toBe(true);
      for (const landmarks of [true, false]) {
        expect(await loadStreetProps(hostId, landmarks, () => true)).toBeNull();
      }
    }
  });

  it('the bulb sits on the post', () => {
    expect(bulb.min[1]).toBeCloseTo(lamp.max[1], 2);
    expect(lamp.min[1]).toBeCloseTo(0, 2);
  });

  it('one landmark stands on each side on the top tier, lamps everywhere else', () => {
    const at = (landmarks: boolean) => skylinePropAnchors(64, 32).map((_a, i) => streetLandmarkAt(i, 'tokyo', landmarks));
    expect(at(true)).toEqual([null, null, null, null, 'tokyo_vending', 'tokyo_vending', null, null]);
    expect(at(false).every((name) => name === null)).toBe(true);
    expect(streetLandmarkAt(4, 'nowhere', true)).toBeNull();
  });

  it('stand on the gum at their size', () => {
    for (const anchor of skylinePropAnchors(64, 32)) {
      const scale = lampScale(lamp, bulb);
      const transform = streetPropTransform(anchor, lamp, scale);
      const box = boxOf(lamp, transform).union(boxOf(bulb, transform));
      expect(box.min.y).toBeCloseTo(SKYLINE_PROP_PLACE.baseY, 3);
      expect(box.max.y - box.min.y).toBeCloseTo(STREET_PROPS.lampHeight, 3);
      expect((box.min.x + box.max.x) / 2).toBeCloseTo(anchor.x, 0);
      expect((box.min.z + box.max.z) / 2).toBeCloseTo(anchor.z, 0);
    }
  });

  // What stands on the tooth can be hidden only by something between it and the camera. Seen from any place
  // the stage camera can be, the ground a prop covers must lie outside the tooth.
  it('never come between the camera and a germ or a sugar crystal', () => {
    for (const cartridge of Object.values(PLAYABLE_CARTRIDGES)) {
      const field = playableBounds(cartridge);
      const name = STREET_LANDMARKS[cartridge.hostId];
      const landmark = name && mesh(name);
      const drawing = cityArtForHost(cartridge.hostId)!.prop;
      skylinePropAnchors(cartridge.worldWidth, cartridge.worldDepth).forEach((anchor, index) => {
        const isLandmark = streetLandmarkAt(index, cartridge.hostId, true) !== null;
        // Include the drawn props on every stage, also used as fallback on low tiers.
        const corners: THREE.Vector3[] = [];
        for (const p of drawing) {
          for (let i = 0; i < p.tris.length; i += 2) {
            const x = anchor.mirrored ? -p.tris[i] : p.tris[i];
            corners.push(new THREE.Vector3(...skylinePropPoint(x, p.tris[i + 1], p.order, anchor.x, anchor.z)));
          }
        }
        if (landmark) {
          const shapes: Array<[ModelMesh, number]> = [[lamp, lampScale(lamp, bulb)], [bulb, lampScale(lamp, bulb)]];
          if (isLandmark) shapes.push([landmark, landmarkScale(landmark)]);
          for (const [shape, scale] of shapes) {
            const origin = shape === bulb ? lamp : shape;
            const transform = streetPropTransform(anchor, origin, scale);
            for (let i = 0; i < shape.vertexCount; i += 7) {
              corners.push(new THREE.Vector3().fromArray(shape.positions, i * 3).applyMatrix4(transform));
            }
          }
        }
        expect(corners.length).toBeGreaterThan(0);
        let inward = anchor.mirrored ? Infinity : -Infinity;
        for (const portrait of [true, false])
          for (const zoom of [1, 2])
            for (let x = field.minX; x <= field.maxX; x += 2)
              for (const z of [field.minZ, (field.minZ + field.maxZ) / 2, field.maxZ]) {
                const eye = stageCamera(x, z, portrait, cartridge.worldWidth, cartridge.worldDepth, zoom, cartridge.hostId).pos;
                for (const corner of corners) {
                  if (corner.y <= 0 || corner.y >= eye.y) continue;
                  // where the line of sight past this point meets the tooth (ground level)
                  const groundX = eye.x + ((corner.x - eye.x) * eye.y) / (eye.y - corner.y);
                  const groundZ = eye.z + ((corner.z - eye.z) * eye.y) / (eye.y - corner.y);
                  if (groundZ < field.minZ || groundZ > field.maxZ) continue;
                  inward = anchor.mirrored ? Math.min(inward, groundX) : Math.max(inward, groundX);
                }
              }
        const where = `${cartridge.id} ${isLandmark ? cartridge.hostId : 'lamp'} ${index}`;
        if (anchor.mirrored) expect(inward, where).toBeGreaterThan(field.maxX);
        else expect(inward, where).toBeLessThan(field.minX);
      });
    }
  });

  it('each bulb burns as its own district and step say', () => {
    const cartridge = PLAYABLE_CARTRIDGES.world_1;
    const props = runNow(streetPropsSteps(cartridge, { lamp, bulb, landmark: null }));
    const steps = cartridge.districts.map((_d, d) => new THREE.Vector4(d + 0.1, d + 0.2, d + 0.3, d + 0.4));
    props.update(steps);
    const meshes = props.group.children as Array<THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>>;
    expect(meshes).toHaveLength(2); // one row of lamps on each side
    const levels = meshes[0].material.uniforms.uBulbs.value as number[];
    const want = skylinePropAnchors(cartridge.worldWidth, cartridge.worldDepth).map((a, i) =>
      steps[skylineDistrictIndex(cartridge.districts, a.x)].getComponent(skylinePropStep(i))
    );
    expect(levels).toEqual(want);
    // every anchor's bulb is in one of the rows, and the posts have none
    const marks = new Set(meshes.flatMap((m) => [...(m.geometry.getAttribute('bulb').array as Float32Array)]));
    expect([...marks].sort((a, b) => a - b)).toEqual([-1, 0, 1, 2, 3, 4, 5, 6, 7]);
    props.dispose();
    expect(props.group.children).toHaveLength(0);
  });

  it('a landmark takes the place of one lamp on each side, and its picture is freed with the props', () => {
    const cartridge = PLAYABLE_CARTRIDGES.world_3;
    const picture = new THREE.Texture();
    let freed = 0;
    picture.addEventListener('dispose', () => freed++);
    const props = runNow(streetPropsSteps(cartridge, { lamp, bulb, landmark: { mesh: mesh('tokyo_vending'), picture } }));
    expect(props.group.children).toHaveLength(4);
    const box = new THREE.Box3().setFromObject(props.group.children[2]);
    expect(Math.max(box.max.y - box.min.y)).toBeCloseTo(STREET_PROPS.landmarkSize, 2);
    expect(box.min.y).toBeCloseTo(SKYLINE_PROP_PLACE.baseY, 2);
    props.dispose();
    expect(freed).toBe(1);
  });
});
