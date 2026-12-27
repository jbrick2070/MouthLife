import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { EnamelBiophysicsMaterial } from '../src/engine/render/EnamelBiophysicsMaterial';
import { SceneManager } from '../src/engine/render/SceneManager';
import { createSlimeDomes, FLOOR_UNDER_DOME, showSlimeDomes, SLIME_DOME, VAULT_SHELL } from '../src/engine/render/slimeDomes';
import { prismVaultCartridge as vault } from '../src/worlds/prismVaultCartridge';
import { orbitalBiofilmDomeCartridge as aurora } from '../src/worlds/orbitalBiofilmDomeCartridge';

describe('Slime domes on the flat stage', () => {
  const enamel = new EnamelBiophysicsMaterial().material.uniforms;
  const domes = createSlimeDomes(aurora, enamel)!;

  it('stands a half sphere over every armoured dome, its rim on the tooth', () => {
    const pos = domes.geometry.getAttribute('position');
    const local = domes.geometry.getAttribute('aLocal');
    const own = domes.geometry.getAttribute('aDome');
    const seen = new Set<string>();
    for (let i = 0; i < pos.count; i++) {
      const [cx, cz, radius] = [own.getX(i), own.getY(i), own.getZ(i)];
      seen.add(`${cx},${cz},${radius.toFixed(1)}`);
      expect(Math.hypot(pos.getX(i) - cx, pos.getZ(i) - cz)).toBeLessThanOrEqual(radius + 1e-3);
      if (local.getY(i) < 1e-6) {
        expect(pos.getY(i)).toBeCloseTo(sampleTerrainHeight(aurora, pos.getX(i), pos.getZ(i)) - SLIME_DOME.sink, 4);
      }
      if (local.getY(i) > 1 - 1e-6) {
        expect(pos.getY(i)).toBeCloseTo(sampleTerrainHeight(aurora, cx, cz) - SLIME_DOME.sink + radius * SLIME_DOME.height, 4);
      }
    }
    expect([...seen].sort()).toEqual(aurora.epsDomes!.map((d) => `${d.cx},${d.cz},${d.radius.toFixed(1)}`).sort());
  });

  it('keeps its top closed: every corner that meets there breathes as one, in both editions', () => {
    const app = readFileSync('native-apple/MouthLifeApp/Render/ProceduralMeshBuilder.swift', 'utf8');
    const angles = [
      domes.material.vertexShader.match(/float around = atan\(aLocal\.z, (.+)\);/)![1].replace('aLocal.x', 'x'),
      app.match(/float turn = atan2\(unit\.z, (.+)\);/)![1].replace('unit.x', 'x'),
    ];
    const local = domes.geometry.getAttribute('aLocal');
    const top = Array.from({ length: SLIME_DOME.around + 1 }, (_, i) => i);
    for (const across of angles) {
      const angle = new Function('x', 'z', `return Math.atan2(z, ${across});`) as (x: number, z: number) => number;
      for (const i of top) {
        expect(local.getY(i)).toBe(1);
        // The corners carry +0 and -0 mixed, which the two-argument arctangent tells apart.
        expect(angle(local.getX(i), local.getZ(i)), across).toBeCloseTo(0, 9);
      }
      // Elsewhere the ribs run where they did.
      expect(angle(0.5, 0.5)).toBeCloseTo(Math.PI / 4, 5);
      expect(angle(-0.5, 0.5)).toBeCloseTo((3 * Math.PI) / 4, 5);
    }
  });

  it('is one see-through layer that opens with the game’s own armour grid', () => {
    expect(domes.material.side).toBe(THREE.FrontSide);
    expect(domes.material.transparent).toBe(true);
    expect(domes.material.depthWrite).toBe(false);
    // The same uniform objects, so a new grid or a cracked cell reaches the shell.
    expect(domes.material.uniforms.uSurfaceTex).toBe(enamel.uSurfaceTex);
    expect(domes.material.uniforms.uMotionTime).toBe(enamel.uMotionTime);
    // A cell with its armour gone is a hole: the grid's own armour channel decides.
    expect(domes.material.fragmentShader).toMatch(/float armour = texture2D\(uSurfaceTex, .*\)\.b;\n\s*if \(armour < 0\.5\) discard;/);
  });

  it('gives way to the floor pattern on the low level, and calms that pattern when it stands', () => {
    showSlimeDomes(domes, enamel, 'low');
    expect([domes.visible, enamel.uEpsFloor.value]).toEqual([false, 1]);
    showSlimeDomes(domes, enamel, 'medium');
    expect([domes.visible, enamel.uEpsFloor.value]).toEqual([true, FLOOR_UNDER_DOME]);
    showSlimeDomes(null, enamel, 'ultra');
    expect(enamel.uEpsFloor.value).toBe(1);
  });

  it('draws none in a city without domes', () => {
    expect(createSlimeDomes({ ...aurora, epsDomes: undefined }, enamel)).toBeNull();
  });

  it('gives every pane in the vault three distinct corners and keeps the shield anchored to its own hill', () => {
    const panes = createSlimeDomes(vault, enamel)!;
    const pos = panes.geometry.getAttribute('position');
    const unit = panes.geometry.getAttribute('aLocal');
    const uv = panes.geometry.getAttribute('uv');
    const index = panes.geometry.index!;
    expect(index.count / 3).toBe(648);
    for (let i = 0; i < index.count; i += 3) {
      const corners = [0, 1, 2].map(k => index.getX(i + k));
      const weights = corners.map(v => uv.getX(v) + 2 * uv.getY(v));
      expect(weights.sort()).toEqual([0, 1, 2]);
    }
    for (let i = 0; i < pos.count; i++) {
      if (unit.getY(i) > 1e-6) continue;
      expect(pos.getY(i)).toBeCloseTo(sampleTerrainHeight(vault, pos.getX(i), pos.getZ(i)) - SLIME_DOME.sink, 4);
    }
    expect(panes.material.uniforms.uSurfaceTex).toBe(enamel.uSurfaceTex);
    expect(panes.material.transparent).toBe(true);
    expect(panes.material.depthWrite).toBe(false);
    expect(panes.material.side).toBe(THREE.FrontSide);
    expect(panes.material.vertexShader + panes.material.fragmentShader).not.toContain('uMotionTime');
    expect(panes.material.fragmentShader).toContain('if (armour < 0.5) discard;');
  });

  describe('on a stage', () => {
    function game(warmed: () => Promise<boolean>, tier: string, city = aurora) {
      const asked = vi.fn(warmed);
      const uniforms = new EnamelBiophysicsMaterial().material.uniforms;
      const stage = { group: new THREE.Group() };
      const scene = Object.assign(Object.create(SceneManager.prototype), {
        webglAvailable: true, activeTier: tier, enamelMat: { material: { uniforms } }, cartridgeStage: stage, domeCity: city, slimeDomes: null, warmed: asked,
      }) as { activeTier: string; cartridgeStage: unknown; slimeDomes: unknown; standSlimeDomes(): Promise<void> };
      return { scene, stage, asked, floor: () => uniforms.uEpsFloor.value as number };
    }

    it('stand only once their shader is known to run; else the floor keeps its pattern', async () => {
      for (const runs of [true, false]) {
        const { scene, stage, floor } = game(async () => (expect(stage.group.children).toHaveLength(0), runs), 'medium');
        await scene.standSlimeDomes();
        expect(stage.group.children.map((c) => c.name)).toEqual(runs ? ['slime-domes'] : []);
        expect(floor()).toBe(runs ? FLOOR_UNDER_DOME : 1);
      }
    });

    it('are not even made on the low level, and come once when it rises', async () => {
      const { scene, stage, asked } = game(async () => true, 'low');
      await scene.standSlimeDomes();
      expect(asked).not.toHaveBeenCalled();
      scene.activeTier = 'medium';
      await Promise.all([scene.standSlimeDomes(), scene.standSlimeDomes()]);
      await scene.standSlimeDomes();
      expect(asked).toHaveBeenCalledTimes(1);
      expect(stage.group.children).toHaveLength(1);
    });

    it('keeps one static vault shell across tier changes, or the full footprint if warming fails', async () => {
      for (const runs of [true, false]) {
        const { scene, stage, asked, floor } = game(async () => runs, 'low', vault);
        const pending = scene.standSlimeDomes();
        scene.activeTier = 'medium';
        await Promise.all([pending, scene.standSlimeDomes()]);
        expect(asked).toHaveBeenCalledTimes(1);
        expect(stage.group.children).toHaveLength(runs ? 1 : 0);
        expect(floor()).toBe(runs ? VAULT_SHELL.floor : 1);
        const shell = stage.group.children[0] ?? null;
        for (const tier of ['low', 'ultra', 'low'] as const) {
          showSlimeDomes(shell, enamel, tier);
          expect(!!shell?.visible).toBe(runs);
          expect(enamel.uEpsFloor.value).toBe(runs ? VAULT_SHELL.floor : 1);
        }
      }
    });

    it('stay away from a stage that has gone meanwhile', async () => {
      const { scene, stage, floor } = game(async () => ((scene.cartridgeStage = null), true), 'medium');
      await scene.standSlimeDomes();
      expect(stage.group.children).toHaveLength(0);
      expect(scene.slimeDomes).toBeNull();
      expect(floor()).toBe(1);
    });
  });
});
