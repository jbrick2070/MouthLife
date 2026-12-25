import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { CabShell, DASH_SHELF, PORTHOLE, portholeOffAxisDeg, RETICLE, reticleMarkerRadius } from '../src/quest/cockpit/CabShell';
import { dashFacePieces } from '../src/quest/cockpit/cabDashFace';
import { lampCentres } from '../src/quest/cockpit/cabLamps';
import { binnacleStruts, buildBinnacle, buildShelf, GOAL_CARD, joinPieces, onCard, pillarAt, type PiecesByKind } from '../src/quest/cockpit/cabParts';
import { decodeProp } from '../src/quest/stage/propAssets';
import type { VrCabModelSet } from '../src/quest/cockpit/vrCabModels';

// Quest slice Q3a (docs/quest-cockpit.md §1, §3): the cab's one head-locked comfort overlay, and the
// floss reticle's marker (a fixed angular size from the seat) and its Porthole rule (hidden when the
// destination is outside the window, so it never draws on the pod's wall).

const deg = THREE.MathUtils.degToRad;
/** A cab-local point `d` metres out, `offDeg` from the Porthole's axis (15° down), turned toward +x. */
function offAxis(d: number, offDeg: number): THREE.Vector3 {
  const axis = new THREE.Vector3(0, -Math.sin(deg(PORTHOLE.tiltDeg)), -Math.cos(deg(PORTHOLE.tiltDeg)));
  const side = new THREE.Vector3(1, 0, 0);
  return axis.multiplyScalar(Math.cos(deg(offDeg))).add(side.multiplyScalar(Math.sin(deg(offDeg)))).multiplyScalar(d);
}

describe('the reticle marker', () => {
  it('is 2° in radius from the eye at any distance, and never under its smallest size', () => {
    for (const d of [5, 8, 20]) expect(Math.atan(reticleMarkerRadius(d) / d)).toBeCloseTo(deg(RETICLE.markerDeg), 9);
    expect(reticleMarkerRadius(1)).toBe(RETICLE.minRadius);
  });

  it('measures the angle off the Porthole\'s axis', () => {
    expect(portholeOffAxisDeg(offAxis(3, 0))).toBeCloseTo(0, 9);
    expect(portholeOffAxisDeg(offAxis(3, 22.5))).toBeCloseTo(22.5, 9);
    expect(portholeOffAxisDeg({ x: 0, y: 0, z: 1 })).toBeCloseTo(180 - PORTHOLE.tiltDeg, 9);
  });

  it('in the Porthole, shows a destination inside the window and hides one outside it', () => {
    const shell = new CabShell();
    shell.setGlass('porthole');
    const eye = new THREE.Vector3(0, 0, 0);
    // The ground point at the window's centre, 6 m out: the marker above it is still inside.
    const inside = offAxis(6, 0);
    expect(shell.showReticle(inside, eye)).toBe(true);
    expect(shell.reticle.visible).toBe(true);
    expect(shell.reticleState.drawn).toBe(true);
    expect(shell.reticleState.porthole!).toBeLessThanOrEqual(PORTHOLE.apertureDeg / 2);
    // 30° off the axis: outside the 22.5° half-aperture, so nothing is drawn (it would be on the wall).
    const outside = offAxis(6, 30);
    expect(shell.showReticle(outside, eye)).toBe(false);
    expect(shell.reticle.visible).toBe(false);
    expect(shell.reticleState.drawn).toBe(false);
    expect(shell.reticleState.porthole!).toBeGreaterThan(PORTHOLE.apertureDeg / 2);
    // The rim counts the marker's own size: a ground point just inside the edge still hides.
    expect(shell.showReticle(offAxis(6, 21), eye)).toBe(false);
    // Under the open canopy the same destination shows.
    shell.setGlass('canopy');
    expect(shell.showReticle(outside, eye)).toBe(true);
    expect(shell.reticleState.porthole).toBeNull();
    // The marker sits above the ground point, faces the eye and keeps its 2° size.
    const m = new THREE.Vector3(shell.reticleState.marker.x, shell.reticleState.marker.y, shell.reticleState.marker.z);
    expect(m.y).toBeGreaterThan(outside.y);
    expect(shell.reticleState.radius / m.distanceTo(eye)).toBeGreaterThan(Math.tan(deg(RETICLE.markerDeg)) * 0.95);
    shell.dispose();
  });
});

describe('the comfort overlay', () => {
  it('is one quad drawn in clip space (head-locked for whichever camera draws it), on top, never culled', () => {
    const shell = new CabShell();
    const o = shell.overlay;
    const mat = o.material as THREE.ShaderMaterial;
    expect(mat.vertexShader).toContain('gl_Position = vec4(position.xy, 0.0, 1.0)');
    expect(mat.vertexShader).toContain('inverse(projectionMatrix)');
    expect([mat.depthTest, mat.depthWrite, o.frustumCulled, o.renderOrder]).toEqual([false, false, false, 1000]);
    expect(o.visible).toBe(false);
    shell.setOverlay(0.6, 0);
    expect(o.visible).toBe(true);
    shell.setOverlay(0, 0);
    expect(o.visible).toBe(false);
    shell.setOverlay(0, 0.5);
    expect(o.visible).toBe(true);
    // The Porthole has no vignette (its window is the comfort); the fade still covers it.
    shell.setGlass('porthole');
    shell.setOverlay(0.8, 0);
    expect(o.visible).toBe(false);
    // Nothing named cab-floor in the shell (it sat on the enamel and poked through on slopes).
    const names: string[] = [];
    shell.group.traverse((x) => names.push(x.name));
    expect(names).not.toContain('cab-floor');
    shell.dispose();
  });
});

describe('the shell allocates nothing per frame (G1.1)', () => {
  it('places the boom and shows the reticle with its own scratch vectors, and keeps one marker object', () => {
    const shell = new CabShell();
    const eye = new THREE.Vector3(0, 1, 0);
    const collar = new THREE.Vector3(0.05, -0.7, -0.95);
    shell.showReticle({ x: 2, y: 0, z: -6 }, eye);
    const marker = shell.reticleState.marker;
    const clone = vi.spyOn(THREE.Vector3.prototype, 'clone');
    try {
      for (const glass of ['canopy', 'porthole'] as const) {
        shell.setGlass(glass);
        for (let i = 0; i < 5; i++) {
          shell.setBoom(collar);
          shell.showReticle({ x: 0.2 * i, y: 0, z: -5 - i }, eye);
        }
      }
      expect(clone).not.toHaveBeenCalled();
    } finally {
      clone.mockRestore();
    }
    // The marker is written in place, and the collar handed in is left as it was.
    expect(shell.reticleState.marker).toBe(marker);
    expect(collar.toArray()).toEqual([0.05, -0.7, -0.95]);
    shell.setGlass('canopy');
    shell.showReticle({ x: 1, y: 0, z: -7 }, eye);
    expect(marker.z).toBeCloseTo(-7, 9);
    expect(marker.y).toBeCloseTo(0.06 + shell.reticleState.radius * RETICLE.lift, 9);
    expect(shell.collar.position.toArray()).toEqual(collar.toArray());

    // F2: boom sway shifts boom & collar cleanly without mutating collar or allocating Vector3 clones.
    const sway = { x: 0.12, y: -0.04, z: 0.08 };
    const clone2 = vi.spyOn(THREE.Vector3.prototype, 'clone');
    try {
      shell.setBoom(collar, sway);
      expect(clone2).not.toHaveBeenCalled();
    } finally {
      clone2.mockRestore();
    }
    expect(collar.toArray()).toEqual([0.05, -0.7, -0.95]);
    expect(shell.collar.position.x).toBeCloseTo(0.17, 9);
    expect(shell.collar.position.y).toBeCloseTo(-0.74, 9);
    expect(shell.collar.position.z).toBeCloseTo(-0.87, 9);
  });
});

describe('the paint job (G1.2)', () => {
  it('paints every shell part with a matcap of the shared paint, and leaves the Porthole, reticle and overlay as they were', () => {
    const shell = new CabShell();
    const painted: string[] = [];
    const notPainted: string[] = [];
    shell.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const inPod = (() => {
        for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === shell.pod) return true;
        return false;
      })();
      // The lamps are lights, not paint (G1.4): their own unlit materials.
      if (o.parent === shell.lamps.group) return;
      const m = mesh.material as THREE.Material;
      if (inPod) notPainted.push(m.type);
      else {
        expect(m).toBeInstanceOf(THREE.MeshMatcapMaterial);
        expect(shell.paint.owns(m)).toBe(true);
        expect((m as THREE.MeshMatcapMaterial).matcap).toBe(shell.paint.matcaps[m.name.replace('cab-paint-', '') as 'gloss' | 'satin' | 'rubber']);
        painted.push(mesh.name);
      }
    });
    expect(painted.length).toBeGreaterThanOrEqual(3);
    expect(notPainted).toEqual(['MeshBasicMaterial', 'MeshBasicMaterial']);
    shell.reticle.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) expect((o as THREE.Mesh).material).toBeInstanceOf(THREE.MeshBasicMaterial);
    });
    expect(shell.overlay.material).toBeInstanceOf(THREE.ShaderMaterial);
  });

  it('disposes the paint once, and every other geometry and material once', () => {
    const shell = new CabShell();
    const counts = new Map<object, number>();
    const watched = new Set<object>();
    const watch = (r: THREE.EventDispatcher<{ dispose: object }>) => {
      if (watched.has(r)) return;
      watched.add(r);
      counts.set(r, 0);
      r.addEventListener('dispose', () => counts.set(r, (counts.get(r) ?? 0) + 1));
    };
    for (const root of [shell.group, shell.reticle, shell.overlay]) {
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) watch(mesh.geometry);
        if (mesh.material) watch(mesh.material as THREE.Material);
      });
    }
    for (const t of Object.values(shell.paint.matcaps)) watch(t);
    shell.dispose();
    expect(counts.size).toBeGreaterThan(10);
    for (const n of counts.values()) expect(n).toBe(1);
  });

  it('upgrades the boom to the Meshy 7.5 vr_cab_boom model cleanly with CabPaint ownership', () => {
    const shell = new CabShell();
    const raw = readFileSync(resolve(__dirname, '../src/quest/assets/vr/vr_cab_boom.mlp'));
    const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    const boomMesh = decodeProp(ab, 'vr_cab_boom');
    const models: VrCabModelSet = {
      glove: boomMesh,
      stick: boomMesh,
      lever: boomMesh,
      boom: boomMesh,
      gloveTexture: null,
      stickTexture: null,
      leverTexture: null,
      boomTexture: null,
    };
    shell.attachBoomModel(models);
    expect(shell.hasMeshyBoom).toBe(true);
    expect(shell.boom.geometry.index?.count).toBe(1499 * 3);
    expect(shell.paint.owns(shell.boom.material as THREE.Material)).toBe(true);
    expect(shell.collar.visible).toBe(false);
    shell.dispose();
  });

  it('wears one shader once its models are on: every painted part has vertex colours and a picture', () => {
    const load = (name: string) => {
      const raw = readFileSync(resolve(__dirname, `../src/quest/assets/vr/${name}.mlp`));
      return decodeProp(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer, name);
    };
    const picture = new THREE.Texture();
    const models: VrCabModelSet = {
      glove: load('vr_cab_glove'),
      stick: load('vr_cab_stick'),
      lever: load('vr_cab_lever'),
      boom: load('vr_cab_boom'),
      gloveTexture: picture,
      stickTexture: picture,
      leverTexture: picture,
      boomTexture: picture,
      brushHead: load('vr_cab_brush_head'),
      brushHeadTexture: picture,
    };
    const shell = new CabShell();
    let torus = 0;
    let builtIn = 0;
    shell.collar.geometry.addEventListener('dispose', () => torus++);
    (shell.controls.stick.material as THREE.Material).addEventListener('dispose', () => builtIn++);
    shell.controls.attachModels(models, shell.paint);
    expect(builtIn).toBe(1);
    shell.attachBoomModel(models);
    shell.attachBodyModel({ mesh: load('vr_cab_body'), texture: picture });
    // A mesh in the scene is compiled even while it is hidden, so a hidden one counts too.
    const plain: string[] = [];
    let painted = 0;
    shell.group.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!(m instanceof THREE.MeshMatcapMaterial)) return;
      painted++;
      if (!m.vertexColors || !m.map) plain.push(o.name);
    });
    expect(painted).toBeGreaterThanOrEqual(8);
    expect(plain).toEqual([]);
    shell.dispose();
    expect(torus).toBe(1);
  });
});

describe('the cockpit in the ending\'s flight', () => {
  /** The named part a ray from the seat meets first, through every mesh of the shell that is drawn. */
  const seen = (shell: CabShell, to: THREE.Vector3): string | null => {
    shell.group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(), to.clone().normalize());
    const drawn: THREE.Object3D[] = [];
    shell.group.traverseVisible((o) => drawn.push(o));
    const hit = ray.intersectObjects(drawn, false)[0];
    if (!hit) return null;
    return shell.body.partOf(hit.object, hit.faceIndex!) ?? hit.object.name;
  };

  it('puts the cards\' frames, their rods, the jewels and the brush away, and brings all of it back', () => {
    const shell = new CabShell();
    const rods = binnacleStruts(DASH_SHELF).map((s) => s.from.clone().lerp(s.to, 0.5));
    const card = onCard(GOAL_CARD, 0, 0, 0);
    const jewel = lampCentres()['jewel-floss'];
    const boom = new THREE.Vector3(0, -0.745, -0.86);
    const roof = new THREE.Vector3(0, 0.4, -0.3);
    const before = { card: seen(shell, card), rods: rods.map((r) => seen(shell, r)), boom: seen(shell, boom), roof: seen(shell, roof) };
    expect(before.card).toBe('cab-binnacle');
    expect(before.rods.length).toBeGreaterThan(0);
    for (const rod of before.rods) expect(rod).toBe('cab-binnacle-strut');
    expect(before.boom).toBe('cab-boom');
    expect(seen(shell, jewel)).not.toBeNull();

    shell.setFlightView(true);
    for (const at of [card, jewel, boom, ...rods]) expect(seen(shell, at)).toBeNull();
    // The frame round the player stays: the roof ring, a pillar, the dash shelf and the star on its mast.
    expect(seen(shell, roof)).toBe(before.roof);
    expect(seen(shell, pillarAt(DASH_SHELF, 1, 0.1))).toBe('cab-pillar');
    expect(seen(shell, new THREE.Vector3(0.3, DASH_SHELF.topY, -0.35))).toMatch(/^cab-/);
    expect(seen(shell, lampCentres().star)).toBe('cab-lamp-lenses');
    expect(shell.lamps.halos.count).toBe(3);

    shell.setFlightView(false);
    expect({ card: seen(shell, card), rods: rods.map((r) => seen(shell, r)), boom: seen(shell, boom), roof: seen(shell, roof) }).toEqual(before);
    expect(seen(shell, jewel)).not.toBeNull();
    expect(shell.lamps.halos.count).toBe(shell.lamps.halos.instanceMatrix.count);
    shell.dispose();
  });

  it('takes only the cards\' parts away: the whole shelf and the name plate stay, with every screw in them', () => {
    const shell = new CabShell();
    const at = (g: THREE.BufferGeometry, i: number) => {
      const pos = g.getAttribute('position');
      return `${pos.getX(i).toFixed(5)},${pos.getY(i).toFixed(5)},${pos.getZ(i).toFixed(5)}`;
    };
    /** The corners of every triangle the shell draws now. */
    const drawn = () => {
      const out = new Set<string>();
      for (const { geometry } of Object.values(shell.body.meshes)) {
        const index = geometry.index!;
        const end = Math.min(index.count, geometry.drawRange.start + geometry.drawRange.count);
        for (let i = geometry.drawRange.start; i < end; i++) out.add(at(geometry, index.getX(i)));
      }
      return out;
    };
    const corners = (pieces: PiecesByKind) => Object.values(pieces).flat().flatMap(({ geometry }) => Array.from({ length: geometry.getAttribute('position').count }, (_v, i) => at(geometry, i)));
    const dash = corners(joinPieces(buildShelf(DASH_SHELF), dashFacePieces(DASH_SHELF)));
    const cards = corners(buildBinnacle(DASH_SHELF));
    const before = drawn();
    expect([...dash, ...cards].filter((k) => !before.has(k))).toHaveLength(0);

    shell.setFlightView(true);
    const left = drawn();
    expect(dash.filter((k) => !left.has(k))).toHaveLength(0);
    expect(cards.filter((k) => left.has(k))).toHaveLength(0);
    shell.dispose();
  });

  it('puts the gloves away and the stick and lever to rest, and shows the gloves again on the first frame after', () => {
    const shell = new CabShell();
    const { controls } = shell;
    const pose = { visible: true, snapped: true, alpha: 1, position: { x: 0, y: 0, z: 0 }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } };
    const rest = controls.state();
    controls.update(1, { x: 0.8, y: -1 }, true);
    controls.updateGloves(pose, pose);
    expect(controls.state().lever.level).toBeGreaterThan(0.9);

    // Nothing steps the controls while the flight plays: what stands here stands for all of it.
    shell.setFlightView(true);
    expect([controls.gloveDrive.visible, controls.gloveTool.visible]).toEqual([false, false]);
    expect(controls.state()).toEqual(rest);

    shell.setFlightView(false);
    controls.updateGloves(pose, pose);
    expect([controls.gloveDrive.visible, controls.gloveTool.visible]).toEqual([true, true]);
    shell.dispose();
  });

  it('brings back only what it hid: a collar the moulded boom replaced stays hidden', () => {
    const shell = new CabShell();
    shell.collar.visible = false;
    shell.setFlightView(true);
    shell.setFlightView(true);
    shell.setFlightView(false);
    expect(shell.boom.visible).toBe(true);
    expect(shell.collar.visible).toBe(false);
    shell.dispose();
  });
});
