import * as THREE from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { EventBus } from '../src/engine/EventBus';
import { buildAlleyWalls, sampleTerrainHeight } from '../src/engine/physics/CollisionSystem';
import { buildCartridgeStageGroup, createGingivaMaterial } from '../src/engine/render/CartridgeMeshBuilder';
import { EnamelBiophysicsMaterial } from '../src/engine/render/EnamelBiophysicsMaterial';
import type { AABB2D } from '../src/engine/types';
import { crescentSulcusCartridge } from '../src/worlds/crescentSulcusCartridge';
import { plaqueCityCartridge } from '../src/worlds/plaqueCityCartridge';
import { DEFAULT_COMFORT_PREFS } from '../src/quest/comfortPrefs';
import { buildSettingsRows } from '../src/quest/panel/victoryModel';
import { loadQuestSave, memoryStorage, QUEST_KEY_PREFIX } from '../src/quest/save';
import { applyGumPatch, setGumMuseum } from '../src/quest/stage/gumShader';
import { buildMuseumArchStageGroup, supportsMuseumArch } from '../src/quest/stage/museumArch';
import {
  LOWER_ARCH_PITCHES,
  sampleArchCenterline,
  UPPER_ARCH_PITCHES,
  UPPER_OVERJET,
} from '../src/quest/stage/museumGallery';
import { QuestStage } from '../src/quest/stage/QuestStage';
import { applyStreetPatch, setStreetMuseumArch } from '../src/quest/stage/streetShader';
import {
  DEFAULT_STAGE_LOOK,
  loadStageLook,
  parseStageLookQuery,
  resolveStageLook,
  saveStageLook,
  STAGE_LOOK_SUBKEY,
  stageLookLabel,
  toggleStageLook,
} from '../src/quest/stageLook';

function inBox(b: AABB2D, x: number, z: number, pad = 0): boolean {
  return x >= b.minX - pad && x <= b.maxX + pad && z >= b.minZ - pad && z <= b.maxZ + pad;
}

function triangleCount(geo: THREE.BufferGeometry): number {
  return geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
}

describe('Museum Arch Round 2 (world_1 giant hinged typodont)', () => {
  const enamel = new EnamelBiophysicsMaterial();
  const classic = buildCartridgeStageGroup(plaqueCityCartridge, enamel.material);
  const museum = buildMuseumArchStageGroup(plaqueCityCartridge, enamel.material);
  afterAll(() => {
    classic.dispose();
    museum.dispose();
    enamel.dispose();
  });

  const museumMeshes: THREE.Mesh[] = [];
  museum.group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) museumMeshes.push(o as THREE.Mesh);
  });

  const playableMesh = museumMeshes.find((m) => m.name === 'museum-playable-enamel')!;
  const lowerBaseMesh = museumMeshes.find((m) => m.name === 'museum-lower-base')!;
  const lowerGalleryMesh = museumMeshes.find((m) => m.name === 'museum-lower-gallery-enamel')!;
  const upperEnamelMesh = museumMeshes.find((m) => m.name === 'museum-upper-enamel')!;
  const upperBaseMesh = museumMeshes.find((m) => m.name === 'museum-upper-base')!;

  it('meets the stage budget: <= 6 meshes (5), <= 80k triangles, 1 gingiva material, Classic material types', () => {
    expect(museumMeshes.length).toBeLessThanOrEqual(6);
    expect(museumMeshes.length).toBe(5);
    expect(museum.gingivaMaterials.length).toBe(1);
    expect(lowerBaseMesh.material).toBe(upperBaseMesh.material);

    const totalTris = museumMeshes.reduce((sum, m) => sum + triangleCount(m.geometry), 0);
    expect(totalTris).toBeGreaterThan(35_000);
    expect(totalTris).toBeLessThanOrEqual(80_000);

    const classicTypes = new Set<string>();
    classic.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) classicTypes.add((m.material as THREE.Material).type);
    });
    const museumTypes = new Set(museumMeshes.map((m) => (m.material as THREE.Material).type));
    expect(museumTypes).toEqual(classicTypes);
  });

  it('keeps every playable top-surface vertex inside playableMaskBoxes within +-0.18u and ny >= 0.70', () => {
    const pos = playableMesh.geometry.getAttribute('position');
    const norm = playableMesh.geometry.getAttribute('normal');
    const col = playableMesh.geometry.getAttribute('color');
    const wallAndAlleyBoxes = [...plaqueCityCartridge.wallBoxes, ...buildAlleyWalls(plaqueCityCartridge)];

    let checkedTopVerts = 0;
    let maxErr = 0;
    let minTableNy = 1;
    let ring12Verts = 0;
    let deepFlankVerts = 0;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = norm.getY(i);
      const g = col.getY(i);

      if (g > -1.99 && g < -1.01) ring12Verts++;
      else if (g <= -1.99) deepFlankVerts++;

      if (g >= -1.01) {
        // Playable table + rim rows carry g = -1.0 and analytical shading normals with ny >= 0.70
        if (ny < minTableNy) minTableNy = ny;

        const insidePlayable = plaqueCityCartridge.playableMaskBoxes.some((b) => inBox(b, x, z));
        if (!insidePlayable) continue;
        if (wallAndAlleyBoxes.some((w) => inBox(w, x, z, 0.02))) continue;

        const terrainY = sampleTerrainHeight(plaqueCityCartridge, x, z);
        const err = Math.abs(y - terrainY);
        if (err > maxErr) maxErr = err;
        checkedTopVerts++;
      }
    }

    expect(checkedTopVerts).toBeGreaterThan(2000);
    expect(maxErr).toBeLessThanOrEqual(0.18);
    expect(minTableNy).toBeGreaterThanOrEqual(0.70);
    expect(ring12Verts).toBeGreaterThan(400);
    expect(deepFlankVerts).toBeGreaterThan(4000);
  });

  it('gives each hero crown realistic anatomical height (y_rim - y_cej)/22 >= 0.30', () => {
    const pos = playableMesh.geometry.getAttribute('position');
    const spans: ReadonlyArray<[number, number]> = [
      [3, 22],
      [22, 32],
      [32, 42],
      [42, 61],
    ];
    for (const [x0, x1] of spans) {
      let maxY = -Infinity;
      let minY = Infinity;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        if (x < x0 + 0.5 || x > x1 - 0.5) continue;
        const y = pos.getY(i);
        if (y > maxY) maxY = y;
        if (y < minY) minY = y;
      }
      expect((maxY - minY) / 22.0, `crown [${x0}..${x1}] height ratio`).toBeGreaterThanOrEqual(0.30);
    }
  });

  it('keeps every enamel vertex in the two Premolar zip lanes and Molar crevice <= terrain + 0.2', () => {
    const enamelMeshes = [playableMesh, lowerGalleryMesh, upperEnamelMesh];
    let checkedLaneVerts = 0;

    for (const mesh of enamelMeshes) {
      const pos = mesh.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        for (const alley of plaqueCityCartridge.interdentalAlleys) {
          const minX = Math.min(alley.endpointA.x, alley.endpointB.x);
          const maxX = Math.max(alley.endpointA.x, alley.endpointB.x);
          const cz = 0.5 * (alley.endpointA.z + alley.endpointB.z);
          const halfGap = alley.width * 0.5;
          if (x >= minX && x <= maxX && Math.abs(z - cz) <= halfGap) {
            const terrainY = sampleTerrainHeight(plaqueCityCartridge, x, z);
            expect(y, `${mesh.name} vertex at (${x.toFixed(2)}, ${z.toFixed(2)})`).toBeLessThanOrEqual(terrainY + 0.2);
            checkedLaneVerts++;
          }
        }
      }
    }

    expect(checkedLaneVerts).toBeGreaterThan(40);
  });

  it('keeps lower soft tissue below playable enamel and encodes soft/plaster/walnut/brass zones cleanly', () => {
    const pos = lowerBaseMesh.geometry.getAttribute('position');
    const col = lowerBaseMesh.geometry.getAttribute('color');
    let softVerts = 0;
    let plasterVerts = 0;
    let walnutVerts = 0;
    let brassVerts = 0;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const g = col.getY(i);
      const b = col.getZ(i);
      if (b < 0.2) softVerts++;
      else if (g < 0.2) plasterVerts++;
      else if (g < 0.7) walnutVerts++;
      else brassVerts++;

      // Lower gum/plinth (y < 4) must never poke through playable crowns
      if (y < 4 && plaqueCityCartridge.playableMaskBoxes.some((box) => inBox(box, x, z))) {
        const terrainY = sampleTerrainHeight(plaqueCityCartridge, x, z);
        expect(y, `lower-base vertex at (${x.toFixed(2)}, ${z.toFixed(2)})`).toBeLessThanOrEqual(terrainY - 0.3);
      }
    }

    expect(softVerts).toBeGreaterThan(3000);
    expect(plasterVerts).toBeGreaterThan(200);
    expect(walnutVerts).toBeGreaterThan(150);
    expect(brassVerts).toBeGreaterThan(400);
  });

  it('gives free flanks outward normals, keeps upper jaw x >= 62 in z=[4.5..27.5], keeps gallery hFrac <= 0.52 (>=85%), and maintains tight arch contacts', () => {
    // 1. Hero convex flank outward normals
    const pos = playableMesh.geometry.getAttribute('position');
    const norm = playableMesh.geometry.getAttribute('normal');
    let buccalFlanks = 0;
    let lingualFlanks = 0;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const nz = norm.getZ(i);
      if (y < -1.5 && y > -7.0) {
        if (z > 28.5) {
          expect(nz).toBeGreaterThan(0.15);
          buccalFlanks++;
        } else if (z < 3.5) {
          expect(nz).toBeLessThan(-0.15);
          lingualFlanks++;
        }
      }
    }
    expect(buccalFlanks).toBeGreaterThan(100);
    expect(lingualFlanks).toBeGreaterThan(100);

    // 2. Gallery enamel off-district clearance, non-negative g, upper jaw x >= 62 in z=[4.5..27.5], and hFrac <= 0.52 (>= 85%)
    let galleryTotal = 0;
    let galleryWarmBody = 0;
    for (const mesh of [lowerGalleryMesh, upperEnamelMesh]) {
      const p = mesh.geometry.getAttribute('position');
      const c = mesh.geometry.getAttribute('color');
      for (let i = 0; i < p.count; i++) {
        galleryTotal++;
        expect(c.getY(i)).toBeGreaterThanOrEqual(0);
        if (c.getZ(i) <= 0.5201) galleryWarmBody++;
        const x = p.getX(i);
        const z = p.getZ(i);
        const inDistricts = x > 2.5 && x < 61.5 && z > 4.5 && z < 27.5;
        expect(inDistricts, `${mesh.name} vertex (${x.toFixed(2)}, ${z.toFixed(2)}) overlaps districts`).toBe(false);
        if (mesh === upperEnamelMesh && z >= 4.5 && z <= 27.5) {
          expect(x, `upper enamel vertex at z=${z.toFixed(2)}`).toBeGreaterThanOrEqual(62.0);
        }
      }
    }
    expect(galleryWarmBody / galleryTotal).toBeGreaterThanOrEqual(0.85);

    // 3. Adjacent tooth contacts along both 14-tooth arches meet within 0.25u
    for (const [pitches, overjet] of [
      [LOWER_ARCH_PITCHES, 0],
      [UPPER_ARCH_PITCHES, UPPER_OVERJET],
    ] as const) {
      expect(pitches.length).toBe(14);
      for (let i = 0; i < pitches.length - 1; i++) {
        const aEnd = sampleArchCenterline(pitches[i].s1, overjet);
        const bStart = sampleArchCenterline(pitches[i + 1].s0, overjet);
        const gap = Math.hypot(aEnd.x - bStart.x, aEnd.z - bStart.z);
        expect(gap, `contact ${pitches[i].fdi}-${pitches[i + 1].fdi}`).toBeLessThanOrEqual(0.25);
      }
    }
  });

  it('persists StageLook under Quest-prefixed storage, defaults to classic, and honors ?look= query', () => {
    const store = memoryStorage();
    expect(DEFAULT_STAGE_LOOK).toBe('classic');
    expect(loadStageLook(store)).toBe('classic');
    expect(parseStageLookQuery('?look=museum')).toBe('museum');
    expect(parseStageLookQuery('?look=classic')).toBe('classic');
    expect(parseStageLookQuery('?look=invalid')).toBeNull();
    expect(resolveStageLook('?look=museum', store)).toBe('museum');

    saveStageLook('museum', store);
    expect(store.keys()).toEqual([QUEST_KEY_PREFIX + STAGE_LOOK_SUBKEY]);
    expect(loadStageLook(store)).toBe('museum');
    expect(resolveStageLook('?look=classic', store)).toBe('classic');
    expect(resolveStageLook('', store)).toBe('museum');

    expect(toggleStageLook('classic')).toBe('museum');
    expect(toggleStageLook('museum')).toBe('classic');
    expect(stageLookLabel('classic')).toBe('Classic');
    expect(stageLookLabel('museum')).toBe('Museum Arch');
  });

  it('toggles museum uniforms cleanly on enamel/gingiva shaders and exposes the settings row only when supplied', () => {
    const e = new EnamelBiophysicsMaterial();
    const street = applyStreetPatch(e.material);
    expect(e.material.defines ?? {}).not.toHaveProperty('QUEST_MUSEUM');
    setStreetMuseumArch(e.material, street, true, { minX: 3, maxX: 61, minZ: 5, maxZ: 27 });
    expect(e.material.defines).toHaveProperty('QUEST_MUSEUM');
    expect(street.uMuseumBoard.value.toArray()).toEqual([3.2, 5.2, 60.8, 26.8]);
    setStreetMuseumArch(e.material, street, false);
    expect(e.material.defines ?? {}).not.toHaveProperty('QUEST_MUSEUM');

    const gMat = createGingivaMaterial(0xe66c7e);
    applyGumPatch(gMat);
    setGumMuseum(gMat, true);
    expect(gMat.defines).toHaveProperty('QUEST_MUSEUM');
    setGumMuseum(gMat, false);
    expect(gMat.defines ?? {}).not.toHaveProperty('QUEST_MUSEUM');

    const baseRows = buildSettingsRows(DEFAULT_COMFORT_PREFS, false, 'Plaque City');
    expect(baseRows.map((r) => r.id)).toEqual([
      'hand',
      'oneHanded',
      'fullSpeed',
      'speed',
      'quality',
      'turn',
      'vignette',
      'glass',
      'ending',
      'seatHeight',
      'resetSeat',
      'musicVolume',
      'sfxVolume',
      'mono',
      'sound',
      'haptics',
      'musicSource',
      'textSize',
      'highContrast',
      'captions',
      'reach',
      'language',
    ]);

    const withLookRows = buildSettingsRows(DEFAULT_COMFORT_PREFS, false, 'Plaque City', 'Museum Arch');
    expect(withLookRows.map((r) => r.id)).toEqual([
      'hand',
      'oneHanded',
      'fullSpeed',
      'speed',
      'quality',
      'look',
      'turn',
      'vignette',
      'glass',
      'ending',
      'seatHeight',
      'resetSeat',
      'musicVolume',
      'sfxVolume',
      'mono',
      'sound',
      'haptics',
      'musicSource',
      'textSize',
      'highContrast',
      'captions',
      'reach',
      'language',
    ]);
    expect(withLookRows.find((r) => r.id === 'look')?.value).toBe('Museum Arch');
  });

  it('mounts world_1 in Museum mode via QuestStage, hides city scenery, and falls back to Classic on other cities', () => {
    expect(supportsMuseumArch('world_1')).toBe(true);
    expect(supportsMuseumArch('world_2')).toBe(false);

    const bus = new EventBus();
    const saves = loadQuestSave(bus, memoryStorage());
    const qs = new QuestStage();

    const mCity = qs.mount(plaqueCityCartridge, saves.getSave(), 'museum');
    expect(mCity.museumMode).toBe(true);
    const museumEnamel = mCity.enamel.material;
    expect(museumEnamel.defines).toHaveProperty('QUEST_MUSEUM');
    const freed: string[] = [];
    museumEnamel.addEventListener('dispose', () => freed.push('enamel'));
    expect(mCity.beacons).toEqual([]);
    expect(mCity.stageBox.max.y).toBeGreaterThan(mCity.boardBox.max.y + 40);
    expect(mCity.skylineBox!.max.y).toBeLessThan(15);
    expect(mCity.skyline.group.visible).toBe(false);
    expect(mCity.cabSkyline.group.visible).toBe(false);
    expect(mCity.haze.mesh.visible).toBe(false);
    expect(mCity.skyGlow.mesh.visible).toBe(false);
    expect(mCity.searchlights.mesh.visible).toBe(false);

    qs.setCabView(true);
    expect(mCity.skyline.group.visible).toBe(false);
    expect(mCity.cabSkyline.group.visible).toBe(false);
    expect(mCity.searchlights.mesh.visible).toBe(false);

    const c2 = qs.mount(crescentSulcusCartridge, saves.getSave(), 'museum');
    expect(c2.museumMode).toBe(false);
    expect(c2.enamel.material.defines ?? {}).not.toHaveProperty('QUEST_MUSEUM');
    expect(freed, 'the museum stage is freed with its city').toEqual(['enamel']);

    qs.dispose();
  });

  it('every wall that stops HYDRA-1 stands tall enough to see, right up to the gaps', () => {
    const pos = playableMesh.geometry.getAttribute('position');
    for (const box of [...plaqueCityCartridge.wallBoxes, ...buildAlleyWalls(plaqueCityCartridge)]) {
      // Along the wall's length, in half-unit slices: something over 0.45 m tall in each.
      for (let z = box.minZ + 0.4; z <= box.maxZ - 0.4; z += 0.5) {
        let tall = 0;
        for (let i = 0; i < pos.count; i++) {
          const [x, pz] = [pos.getX(i), pos.getZ(i)];
          if (x < box.minX - 0.05 || x > box.maxX + 0.05 || Math.abs(pz - z) > 0.3) continue;
          tall = Math.max(tall, pos.getY(i) - sampleTerrainHeight(plaqueCityCartridge, x, pz));
        }
        expect(tall, `wall ${JSON.stringify(box)} at z ${z.toFixed(1)}`).toBeGreaterThan(0.45);
      }
    }
  });

  it('aligns upper maxillary gingiva tightly to upper crown necks and disposes owned GPU resources cleanly', () => {
    // Check that upper soft tissue overlaps upper crown bounding box tightly (no 9-12u floating gap!)
    upperEnamelMesh.geometry.computeBoundingBox();
    upperBaseMesh.geometry.computeBoundingBox();
    const uEnamelBB = upperEnamelMesh.geometry.boundingBox!;
    const uBaseBB = upperBaseMesh.geometry.boundingBox!;
    // (and neither stands off from the other along any axis: moved away, the gum fails here)
    for (const axis of ['x', 'y', 'z'] as const) {
      expect(uEnamelBB.min[axis], axis).toBeLessThan(uBaseBB.max[axis] + 1);
      expect(uBaseBB.min[axis], axis).toBeLessThan(uEnamelBB.max[axis] + 1);
    }
    // In the 86-deg opened pose, crowns sit slightly west (-X) of the maxillary cast and overlap along X & Y
    expect(uEnamelBB.max.x).toBeGreaterThan(uBaseBB.min.x);
    expect(uBaseBB.min.x - uEnamelBB.min.x).toBeLessThan(12);

    // Verify buildMuseumArchStageGroup.dispose() releases all 5 geometries + 1 gingiva material, leaving shared enamel alive
    const e2 = new EnamelBiophysicsMaterial();
    const built = buildMuseumArchStageGroup(plaqueCityCartridge, e2.material);
    const disposed = new Set<string>();
    built.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.addEventListener('dispose', () => disposed.add(m.geometry.uuid));
    });
    built.gingivaMaterials[0].addEventListener('dispose', () => disposed.add(built.gingivaMaterials[0].uuid));
    let enamelDisposed = false;
    e2.material.addEventListener('dispose', () => {
      enamelDisposed = true;
    });
    built.dispose();
    expect(disposed.size).toBe(6); // 5 geometries + 1 gingiva material
    expect(enamelDisposed).toBe(false);
    e2.dispose();
  });
});
