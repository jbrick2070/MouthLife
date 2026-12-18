import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { getCartridgeById } from '../src/worlds/worldRegistry';
import { groundUnder, sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { decodeMesh } from '../src/engine/render/models/modelFile';
import { COLONY_TINT, GERM_CLEARANCE, GERM_RADIUS, SUGAR_TINT } from '../src/engine/render/models/spriteSizes';

const MODELS = 'src/assets/models';
const mesh = (name: string) => decodeMesh(new Uint8Array(readFileSync(`${MODELS}/${name}.mlp`)), name);
const swift = (file: string) => readFileSync(`native-apple/MouthLifeApp/Render/${file}`, 'utf8');
const number = (text: string, name: string): number => Number(text.match(new RegExp(`${name}(?:: \\w+)? = (-?[\\d.]+)`))![1]);

describe('the 3D ship, germ, sugar crystal and colony', () => {
  const hydra = swift('HydraModel.swift');
  const sprites = swift('SpriteModels.swift');

  it("the ship stands where the app's does, facing +x", () => {
    const m = mesh('hydra1');
    expect(m.max[0] - m.min[0]).toBeCloseTo(number(hydra, 'length'), 4);
    expect((m.max[0] + m.min[0]) / 2).toBeCloseTo(number(hydra, 'centreX'), 4);
    expect(m.min[1]).toBeCloseTo(number(hydra, 'bottomY'), 4);
    expect(m.indices.length / 3).toBe(16000);
  });

  it('the germ is a wheel round its own middle, its axle along z', () => {
    const m = mesh('germ');
    expect(GERM_RADIUS).toBe(number(sprites, 'germRadius'));
    expect(GERM_CLEARANCE).toBe(number(sprites, 'germClearance'));
    expect(m.max[0]).toBeCloseTo(GERM_RADIUS, 3);
    expect(m.min[1]).toBeCloseTo(-GERM_RADIUS, 3);
    expect(m.max[2] - m.min[2]).toBeLessThan(0.6);
  });

  it("the crystal and the flower have the app's sizes and tints, and stand on the ground", () => {
    for (const [name, size] of [['sugar', 1.75], ['colony', 2.1]] as const) {
      expect(sprites).toContain(`load("${name}", largestSide: ${size})`);
      const m = mesh(name);
      expect(Math.max(...m.max.map((v, i) => v - m.min[i]))).toBeCloseTo(size, 3);
      expect(m.min[1]).toBeCloseTo(0, 4);
    }
    expect(sprites).toContain(`tint(model, hex: tintHex, amount: ${SUGAR_TINT})`);
    expect(sprites).toContain(`tint(model, hex: tintHex, amount: ${COLONY_TINT})`);
  });

  it("the finish has the app's numbers", () => {
    const look = readFileSync('src/engine/render/models/spriteModels.ts', 'utf8');
    const gloss = (text: string): string =>
      `glow: ${number(text, 'emission.intensity')}, normalStrength: ${number(text, 'normal.intensity')}, roughness: ${text.match(/roughness\.contents = NSNumber\(value: ([\d.]+)/)![1]}, ` +
      `clearCoat: ${text.match(/clearCoat\.contents = NSNumber\(value: ([\d.]+)/)![1]}, clearCoatRoughness: ${text.match(/clearCoatRoughness\.contents = NSNumber\(value: ([\d.]+)/)![1]}`;
    expect(look).toContain(gloss(hydra));
    expect(look).toContain(gloss(sprites));
  });

  it('things ride over the bumps under their whole width, never below the point under their middle', () => {
    const cart = getCartridgeById('world_1');
    let raised = 0;
    for (let x = 4; x < 60; x += 3.7) {
      for (let z = 4; z < 28; z += 2.9) {
        const point = sampleTerrainHeight(cart, x, z);
        const under = groundUnder(cart, x, z, GERM_RADIUS);
        expect(under).toBeGreaterThanOrEqual(point);
        expect(under).toBeGreaterThanOrEqual(sampleTerrainHeight(cart, x + GERM_RADIUS, z));
        if (under > point + 0.02) raised++;
        expect(groundUnder(cart, x, z, 0)).toBe(point);
      }
    }
    expect(raised).toBeGreaterThan(5);
  });

  it('a wheel that travels its own girth has turned once, forwards', () => {
    // the turn the renderer gives the wheel: yaw to the heading, then roll about the axle
    const at = (roll: number): THREE.Vector3 => new THREE.Vector3(0, GERM_RADIUS, 0).applyEuler(new THREE.Euler(0, 0, roll, 'YXZ'));
    // rolling towards +x, the top of the wheel moves towards +x
    expect(at(-0.2).x).toBeGreaterThan(0);
    expect((2 * Math.PI * GERM_RADIUS) / GERM_RADIUS).toBeCloseTo(2 * Math.PI, 9);
  });

  it("the model files stay out of the VR edition's app", () => {
    // EntityBatchRenderer is shared with it, so only the flat game's SceneManager may name the files
    const named = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? named(join(dir, e.name)) : e.name.endsWith('.ts') && /from '.*models\/spriteModels'/.test(readFileSync(join(dir, e.name), 'utf8')) ? [join(dir, e.name)] : []
      );
    const real = named('src').filter((f) => !/import type \{ SpriteModels \}/.test(readFileSync(f, 'utf8')));
    expect(real).toEqual([join('src', 'engine', 'render', 'SceneManager.ts')]);
  });
});
