// The Quest stage presenter (docs/quest-plan.md §3.3): the least of SceneManager's per-frame glue
// that draws a city correctly with no play running. A copy, not an extraction, so the web edition is
// untouched; if the web route wins at Q5, a reviewed shared extraction replaces it. Copied from
// src/engine/render/SceneManager.ts at the Q1 base (4f22df5):
// - mount: mountCartridgeMesh, lines 531-563 (grid sync, bindGridBuffer, stage group, skyline);
// - update: renderFrame's ARCADE / PULP_RESCUE branch, lines 752-807 (skyline update, grid upload,
//   empty foam / ripples / splats, frame uniforms, district seals), contact shadows (875, none yet),
//   the rinse wash (896, off);
// - seals: syncDistrictSeals, lines 915-928;
// - lighting: applySunUniforms (1027-1038, dive look on, no shadow map) and updateOralLighting
//   (1040-1060) with the table view's own depth cue and headlamp (tableLook.ts).
// Not copied: GlowPass, SunShadowPass, the camera rig and its juice, entities (Q2), the companion.

import * as THREE from 'three';
import { EventBus } from '../../engine/EventBus';
import { CitySkylineBackdrop } from '../../engine/render/CitySkylineBackdrop';
import { buildCartridgeStageGroup } from '../../engine/render/CartridgeMeshBuilder';
import { EnamelBiophysicsMaterial } from '../../engine/render/EnamelBiophysicsMaterial';
import { createDefaultSave } from '../../engine/persistence/SaveSystem';
import { WorldSession } from '../../engine/sim/WorldSession';
import type { WorldCartridge } from '../../engine/types';
import type { Box3Like, Vec3 } from '../rig';
import { depthCueFor, headlampFor, TABLE_DETAIL } from './tableLook';

export interface MountedCity {
  readonly cartridge: WorldCartridge;
  readonly session: WorldSession;
  readonly enamel: EnamelBiophysicsMaterial;
  /** The stage group (board, gum, and the skyline inside it): always at identity. */
  readonly group: THREE.Group;
  readonly skyline: CitySkylineBackdrop;
  /** Enamel and every gingiva material: the ones that read the oral lighting uniforms. */
  readonly materials: readonly THREE.ShaderMaterial[];
  /** The board's drawn box (crowns, ridges, gum skirt), cartridge units. */
  readonly boardBox: Box3Like;
  /** The skyline's drawn box, or null for a city with no drawing. */
  readonly skylineBox: Box3Like | null;
  dispose(): void;
}

export interface StageFrame {
  nowSec: number;
  frameDt: number;
  /** The eye in cartridge units (the camera's world position). */
  eye: Vec3;
  /** Metres per cartridge unit at the table (RigFit.metresPerUnit). */
  metresPerUnit: number;
  reducedMotion: boolean;
}

const plainBox = (b: THREE.Box3): Box3Like => ({
  min: { x: b.min.x, y: b.min.y, z: b.min.z },
  max: { x: b.max.x, y: b.max.y, z: b.max.z },
});

/** The play mode a cartridge loads in (Pulp Rescue has its own). */
export function modeFor(cartridge: WorldCartridge): 'ARCADE' | 'PULP_RESCUE' {
  return cartridge.id === 'pulp_rescue' ? 'PULP_RESCUE' : 'ARCADE';
}

export class QuestStage {
  /** Parent of the mounted city; never moved, so the city's world matrix is identity. */
  readonly root = new THREE.Group();
  private mounted: MountedCity | null = null;
  private readonly sealStartSec: number[] = [];
  /**
   * A 1x1 depth texture standing in for the sun's shadow map, which Q1 does not draw. The shaders
   * skip the lookup while uSunShadow.x is 0, but WebGL still requires a depth texture with
   * comparison on the shadow sampler; three.js's own fallback is never uploaded, so it binds a plain
   * texture and every draw fails ("Mismatch between texture format and sampler type").
   */
  private readonly noShadow = (() => {
    const t = new THREE.DepthTexture(1, 1);
    t.compareFunction = THREE.LessEqualCompare;
    t.needsUpdate = true;
    return t;
  })();

  constructor() {
    this.root.name = 'quest-stage';
  }

  get city(): MountedCity | null {
    return this.mounted;
  }

  /** Loads a cartridge at its starting state and shows it, disposing whatever was shown before. */
  mount(cartridge: WorldCartridge): MountedCity {
    this.unmount();
    const session = new WorldSession(new EventBus());
    session.loadCartridge(cartridge, createDefaultSave(), modeFor(cartridge));

    const enamel = new EnamelBiophysicsMaterial();
    session.grid.syncRgbaBuffer(session.chemistry, cartridge.bChannelMode);
    enamel.bindGridBuffer(
      session.grid.rgbaBuffer,
      session.grid.gridW,
      session.grid.gridH,
      cartridge.worldWidth,
      cartridge.worldDepth,
      cartridge.palette,
      cartridge.bChannelMode,
    );
    enamel.setCompanionOverride({ active: false });
    enamel.setHighlightedTooth(null);

    const stage = buildCartridgeStageGroup(cartridge, enamel.material);
    stage.group.name = `quest-city-${cartridge.id}`;
    const boardBox = plainBox(new THREE.Box3().setFromObject(stage.group));
    const skyline = new CitySkylineBackdrop(cartridge);
    const skyBox = new THREE.Box3().setFromObject(skyline.group);
    stage.group.add(skyline.group);
    // three.js builds an XR frame's culling frustum from both eyes' positions in world units but
    // their near planes in metres, which goes wrong under the rig's 30-60x scale and culls the whole
    // board. The city is a handful of draws that are always in view, so it is never culled.
    stage.group.traverse((o) => {
      o.frustumCulled = false;
    });
    this.root.add(stage.group);
    this.root.updateMatrixWorld(true);

    const materials = [enamel.material, ...stage.gingivaMaterials];
    for (const m of materials) {
      // The dive look: the far-side key light and fill, and film-style tone, without its shadow map.
      m.uniforms.uDiveLook.value = 1;
      m.uniforms.uSunShadowMap.value = this.noShadow;
      (m.uniforms.uSunShadow.value as THREE.Vector4).set(0, 0, 0, 0);
      m.uniforms.uDetail.value = TABLE_DETAIL;
    }

    this.sealStartSec.length = 0;
    const root = this.root;
    const city: MountedCity = {
      cartridge,
      session,
      enamel,
      group: stage.group,
      skyline,
      materials,
      boardBox,
      skylineBox: skyBox.isEmpty() ? null : plainBox(skyBox),
      dispose() {
        root.remove(stage.group);
        skyline.dispose();
        stage.dispose();
        enamel.dispose();
      },
    };
    this.mounted = city;
    return city;
  }

  unmount(): void {
    this.mounted?.dispose();
    this.mounted = null;
  }

  /** Per-frame glue: grid upload, frame uniforms, seals, skyline, lighting. No sim stepping (Q2). */
  update(frame: StageFrame): void {
    const city = this.mounted;
    if (!city) return;
    const { session, enamel, cartridge } = city;
    city.skyline.update(frame.frameDt, frame.nowSec, session, frame.reducedMotion);
    if (session.grid.syncRgbaBuffer(session.chemistry, cartridge.bChannelMode)) enamel.markTextureNeedsUpdate();
    enamel.setFoamSamples([]);
    enamel.setRipples([]);
    enamel.setSplats([]);
    enamel.updateFrameUniforms({
      nowSec: frame.nowSec,
      discloseOriginX: 0,
      discloseOriginZ: 0,
      discloseRadius: 0,
      discloseStrength: 0,
      rinseOriginX: 0,
      rinseOriginZ: 0,
      rinseRadius: 0,
      rinseStrength: 0,
      bufferedRinse: session.hasBicarbRinseUpgrade,
    });
    this.syncDistrictSeals(frame.nowSec, frame.reducedMotion);
    enamel.setContactShadows([], 0);
    enamel.setRinseWash(0, 0);

    const cue = depthCueFor(frame.eye, city.boardBox, frame.metresPerUnit);
    const lamp = headlampFor(session.probePos, session.probeY, session.probeFacingRad);
    const motionTime = frame.reducedMotion ? 0 : frame.nowSec;
    for (const m of city.materials) {
      const u = m.uniforms;
      u.uMotionTime.value = motionTime;
      (u.uDepthCue.value as THREE.Vector2).set(cue.start, cue.density);
      (u.uHeadlamp.value as THREE.Vector4).set(...lamp);
    }
  }

  /** The on-surface seal sweep and the steady gold edge afterwards (SceneManager.syncDistrictSeals). */
  private syncDistrictSeals(nowSec: number, reducedMotion: boolean): void {
    const city = this.mounted;
    if (!city) return;
    const districts = city.cartridge.districts;
    const ages: number[] = [];
    for (let i = 0; i < 4; i++) {
      if (districts[i] && city.session.sealedDistricts[i]) {
        if (this.sealStartSec[i] === undefined) this.sealStartSec[i] = nowSec;
        ages[i] = reducedMotion ? 99 : Math.max(0, nowSec - this.sealStartSec[i]);
      } else {
        delete this.sealStartSec[i];
        ages[i] = -1;
      }
    }
    city.enamel.setDistrictSeals(
      districts.map((d) => d.bounds),
      ages,
    );
  }
}
