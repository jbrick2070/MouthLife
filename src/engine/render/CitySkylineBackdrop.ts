/**
 * Draws a stage's city skyline (see config/citySkylineGeometry.ts): one flat-coloured mesh for the
 * buildings, a sky per district that brightens smoothly, and that district's windows, signs and
 * lamps in a few steps that switch on one after another as it gets clean. The city wakes up as the
 * player cleans it. Groups the drawing marks as moving (a streetcar, clock hands, a blinking beacon)
 * get their own small meshes so they can slide, turn or flash.
 */
import * as THREE from 'three';
import { cityArtForHost } from '../../config/citySkylines';
import {
  SKYLINE_ART_WIDTH,
  SKYLINE_LIGHT_STEPS,
  SKYLINE_PLACE,
  skylineDistrictIndex,
  skylineLightLevel,
  skylineLightStep,
  skylineMotionPivot,
  skylineMotionState,
  skylinePieceSpanY,
  skylinePoint,
  skylinePropAnchors,
  skylinePropPoint,
  skylinePropStep,
  skylineStepLevel,
  type SkylineMotion,
  type SkylinePiece,
} from '../../config/citySkylineGeometry';
import type { WorldCartridge } from '../types';

interface Bucket {
  positions: number[];
  colors: number[];
  /** Corners of the panorama's pieces that stay when the 3D models stand, then of the roadside props too. */
  kept: number;
  withProps: number;
}

/**
 * What makes way for a stage's 3D models (models/cityStage.ts). The drawing looks the same with it or without
 * until `makeRoom` is called. The VR edition gives none.
 */
export interface SkylineRoom {
  /** Whether a model stands in place of this piece of the panorama (a moving group goes as a whole). */
  replaces(piece: SkylinePiece): boolean;
  /** Whether a painted sky stands in for this piece besides the sky's bands (a drawn sun, moon, water line, ribbon). */
  underSky?(piece: SkylinePiece): boolean;
  /** How far this piece comes down when the painted sky stands (drawing units; 0: not at all). */
  lowered?(piece: SkylinePiece): number;
  /** Whether the real Earth stands in for this still piece. */
  underEarth?(piece: SkylinePiece): boolean;
  /** How far what is left of the panorama moves, to sit behind the models. */
  shift: readonly [number, number, number];
}

/** What the backdrop needs from the running session each frame. */
export interface SkylineProgressSource {
  sealedDistricts: readonly boolean[];
  grid: { getDistrictCleanRatio(districtIndex: number): number };
}

/** One dial: a material whose brightness eases toward a target. */
interface LightDial {
  material: THREE.MeshBasicMaterial;
  district: number;
  /** -1 for a district's smooth dial (sky, moving lights); else the step it switches on at. */
  step: number;
  level: number;
}

interface MovingGroup {
  motion: SkylineMotion;
  node: THREE.Group;
  /** Where the node rests, in world space (its pivot, or the origin). */
  rest: THREE.Vector3;
  district: number;
  /** A blinking group's own light material; null when its lights follow the district's. */
  ownLight: THREE.MeshBasicMaterial | null;
  replaced: boolean;
  underSky: boolean;
  lowered: number;
  /** The paint layer it was drawn in. */
  order: number;
}

type ToWorld = (x: number, y: number, order: number) => [number, number, number];

/** How far below its foot the drawn sky goes on where the stage has room for the painted one (drawing units). */
const SKIRT_DEPTH = 14;

/** A colour (0xRRGGBB) at a share of its brightness. */
function darker(hex: number, share: number): number {
  return (
    (Math.round(((hex >> 16) & 255) * share) << 16) |
    (Math.round(((hex >> 8) & 255) * share) << 8) |
    Math.round((hex & 255) * share)
  );
}

/**
 * The lowest band of a sky once more, downwards: the drawing stops at its foot with a ruler-straight edge, and
 * below it, beside the board, the bare page showed. Dim, as water under an evening sky.
 */
function skirtOf(piece: SkylinePiece): SkylinePiece {
  const xs = piece.tris.filter((_v, i) => i % 2 === 0);
  const [a, b] = [Math.min(...xs), Math.max(...xs)];
  return {
    ...piece,
    color: darker(piece.color, 0.08),
    topColor: darker(piece.color, 0.34),
    order: 0,
    tris: [a, -SKIRT_DEPTH, b, -SKIRT_DEPTH, b, 0, a, -SKIRT_DEPTH, b, 0, a, 0],
  };
}

const footColor = new THREE.Color();
const topColor = new THREE.Color();
/** The panorama leans back, so "turning" a group means turning about this, the plane's normal. */
const PLANE_NORMAL = new THREE.Vector3(0, Math.sin(SKYLINE_PLACE.tiltRad), Math.cos(SKYLINE_PLACE.tiltRad));
/** Up on the leaning panorama. */
const PLANE_UP = new THREE.Vector3(0, Math.cos(SKYLINE_PLACE.tiltRad), -Math.sin(SKYLINE_PLACE.tiltRad));

function emptyBucket(): Bucket {
  return { positions: [], colors: [], kept: 0, withProps: 0 };
}

function addPiece(bucket: Bucket, piece: SkylinePiece, toWorld: ToWorld, origin: THREE.Vector3 | null): void {
  footColor.setHex(piece.color);
  const shaded = piece.topColor !== null;
  let minY = 0;
  let spanY = 1;
  if (shaded) {
    topColor.setHex(piece.topColor as number);
    const span = skylinePieceSpanY(piece);
    minY = span.minY;
    spanY = Math.max(1e-6, span.maxY - span.minY);
  }
  for (let i = 0; i < piece.tris.length; i += 2) {
    const p = toWorld(piece.tris[i], piece.tris[i + 1], piece.order);
    bucket.positions.push(p[0] - (origin?.x ?? 0), p[1] - (origin?.y ?? 0), p[2] - (origin?.z ?? 0));
    if (shaded) {
      const t = (piece.tris[i + 1] - minY) / spanY;
      bucket.colors.push(
        footColor.r + (topColor.r - footColor.r) * t,
        footColor.g + (topColor.g - footColor.g) * t,
        footColor.b + (topColor.b - footColor.b) * t
      );
    } else {
      bucket.colors.push(footColor.r, footColor.g, footColor.b);
    }
  }
}

/** The copy `leaving` makes. `fade`: how much of it shows, where its paint blends. */
export interface Leaving {
  fade(share: number): void;
  dispose(): void;
}
/** What that copy is painted with. */
export const leavingPaint = (blend: THREE.MeshBasicMaterialParameters = {}): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false, toneMapped: false, depthWrite: false, ...blend });

/** Only the unlit shapes keep the same white tint across cities. Windows and sky bands have their own dials. */
function skylinePaint(level: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    vertexColors: true,
    color: new THREE.Color(level, level, level),
    side: THREE.DoubleSide,
    fog: false,
    toneMapped: false,
  });
}

export class CitySkylineBackdrop {
  readonly group = new THREE.Group();
  private readonly dials: LightDial[] = [];
  /** Each district's smooth dial, by district index. */
  private readonly smooth: LightDial[] = [];
  private moving: MovingGroup[] = [];
  private readonly disposables: Array<{ dispose(): void }> = [];
  /** The still meshes and what each is made of, for `makeRoom`. */
  private readonly still: Array<{ mesh: THREE.Mesh; kept: number; withProps: number }> = [];
  /** The sky's band meshes, and the corners of what a painted sky or the real Earth replaces. */
  private readonly skyMeshes: THREE.Mesh[] = [];
  private readonly under: Array<{ bucket: Bucket; by: 'sky' | 'earth'; from: number; to: number; order: number }> = [];
  private readonly underIn: Array<{ mesh: THREE.Mesh; by: 'sky' | 'earth'; from: number; to: number; order: number }> = [];
  /** The corners that come down to the painted water, until they have. */
  private readonly lowered: Array<{ bucket: Bucket; down: number; from: number; to: number }> = [];
  private loweredIn: Array<{ mesh: THREE.Mesh; down: number; from: number; to: number }> = [];

  private plainPaint: THREE.MeshBasicMaterial | null = null;

  constructor(cartridge: WorldCartridge, private readonly room: SkylineRoom | null = null) {
    this.group.name = 'CitySkyline';
    const art = cityArtForHost(cartridge.hostId);
    if (!art) return;

    const districts = cartridge.districts;
    const offsetX = (cartridge.worldWidth - SKYLINE_ART_WIDTH) * 0.5;
    const districtOf = (drawingX: number) => skylineDistrictIndex(districts, drawingX + offsetX);
    const panorama: ToWorld = (x, y, order) => skylinePoint(x, y, order, cartridge.worldWidth);

    const base = emptyBucket();
    const skies: Bucket[] = districts.map(() => emptyBucket());
    const stepped: Bucket[][] = districts.map(() => Array.from({ length: SKYLINE_LIGHT_STEPS }, emptyBucket));
    const groupBase = art.motions.map(() => emptyBucket());
    const groupLights = art.motions.map(() => emptyBucket());

    // Each moving group is built round its resting point, so turning or sliding it is one transform.
    const rests = art.motions.map((motion, i) => {
      const pivot = skylineMotionPivot(motion);
      if (!pivot) return new THREE.Vector3();
      const first = art.skyline.find((p) => p.group === i + 1);
      return new THREE.Vector3(...skylinePoint(pivot.x, pivot.y, first?.order ?? 0, cartridge.worldWidth));
    });

    const stillBuckets = [base, ...skies, ...stepped.flat()];
    const markCorners = (key: 'kept' | 'withProps'): void => {
      for (const bucket of stillBuckets) bucket[key] = bucket.positions.length / 3;
    };
    // Pieces a 3D model will stand in for go last in their mesh, so `makeRoom` only shortens what is drawn.
    const replaced: Array<() => void> = [];
    art.skyline.forEach((piece, index) => {
      if (piece.group > 0) {
        const g = piece.group - 1;
        addPiece(piece.light ? groupLights[g] : groupBase[g], piece, panorama, rests[g]);
        return;
      }
      let bucket = base;
      if (piece.light) {
        const district = districtOf(piece.cx);
        bucket = piece.topColor !== null ? skies[district] : stepped[district][skylineLightStep(index)];
      }
      const add = (drawn: SkylinePiece): void => {
        const from = bucket.positions.length / 3;
        addPiece(bucket, drawn, panorama, null);
        const by = room?.underSky?.(piece) ? 'sky' : room?.underEarth?.(piece) ? 'earth' : null;
        if (by) this.under.push({ bucket, by, from, to: bucket.positions.length / 3, order: drawn.order });
        const down = room?.lowered?.(piece) ?? 0;
        if (down) this.lowered.push({ bucket, down, from, to: bucket.positions.length / 3 });
      };
      if (room?.replaces(piece)) replaced.push(() => add(piece));
      // The sky's bands lie in one plane (the VR edition keeps its layers): a step between them showed as a dark line.
      else if (room && piece.light && piece.topColor !== null) {
        add({ ...piece, order: 0 });
        if (skylinePieceSpanY(piece).minY === 0) add(skirtOf(piece));
      } else add(piece);
    });
    markCorners('kept');
    skylinePropAnchors(cartridge.worldWidth, cartridge.worldDepth).forEach((anchor, anchorIndex) => {
      const district = skylineDistrictIndex(districts, anchor.x);
      const step = skylinePropStep(anchorIndex);
      const stand: ToWorld = (x, y, order) =>
        skylinePropPoint(anchor.mirrored ? -x : x, y, order, anchor.x, anchor.z);
      for (const piece of art.prop) addPiece(piece.light ? stepped[district][step] : base, piece, stand, null);
    });
    markCorners('withProps');
    for (const add of replaced) add();

    const plain = (this.plainPaint = skylinePaint(1));
    this.addMesh(base, plain, this.group);
    districts.forEach((_d, district) => {
      const dial = this.makeDial(district, -1);
      this.smooth.push(dial);
      const sky = this.addMesh(skies[district], dial.material, this.group);
      if (sky) this.skyMeshes.push(sky);
      for (let step = 0; step < SKYLINE_LIGHT_STEPS; step++) {
        if (stepped[district][step].positions.length === 0) continue;
        this.addMesh(stepped[district][step], this.makeDial(district, step).material, this.group);
      }
    });

    art.motions.forEach((motion, i) => {
      const members = art.skyline.filter((p) => p.group === i + 1);
      if (members.length === 0) return;
      const district = districtOf(members.reduce((sum, p) => sum + p.cx, 0) / members.length);
      const node = new THREE.Group();
      node.position.copy(rests[i]);
      this.addMesh(groupBase[i], plain, node);
      const ownLight = motion.kind === 'blink' ? this.makeMaterial(this.smooth[district]?.level ?? 1) : null;
      this.addMesh(groupLights[i], ownLight ?? this.smooth[district].material, node);
      this.group.add(node);
      this.moving.push({
        motion, node, rest: rests[i], district, ownLight, replaced: room?.replaces(members[0]) ?? false, underSky: room?.underSky?.(members[0]) ?? false,
        lowered: room?.lowered?.(members[0]) ?? 0, order: members[0].order,
      });
    });
  }

  private makeDial(district: number, step: number): LightDial {
    const level = step < 0 ? skylineLightLevel(0, false) : skylineStepLevel(0, false, step);
    const dial: LightDial = { material: this.makeMaterial(level), district, step, level };
    this.dials.push(dial);
    return dial;
  }

  private makeMaterial(level: number): THREE.MeshBasicMaterial {
    const material = skylinePaint(level);
    this.disposables.push(material);
    return material;
  }

  private addMesh(bucket: Bucket, material: THREE.Material, parent: THREE.Object3D): THREE.Mesh | null {
    if (bucket.positions.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(bucket.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(bucket.colors, 3));
    this.disposables.push(geometry);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    parent.add(mesh);
    if (parent === this.group) {
      this.still.push({ mesh, kept: bucket.kept, withProps: bucket.withProps });
      for (const hidden of this.under) if (hidden.bucket === bucket) this.underIn.push({ mesh, ...hidden });
      for (const low of this.lowered) if (low.bucket === bucket) this.loweredIn.push({ mesh, ...low });
    }
    return mesh;
  }

  /**
   * The 3D models stand now: the pieces they replace go, and what is left of the panorama moves behind them;
   * with `props`, the flat roadside pieces go too. Call it in the same frame the models are added. The lights
   * keep the brightness they have. With `sky`, a painted sky stands too: the drawn bands, sun, moon and water
   * go; with `earth`, the flat Earth goes. Needs the `SkylineRoom` given when this was built.
   */
  makeRoom(models: boolean, props: boolean, sky = false, earth = false): void {
    const room = this.room;
    if (!room) return;
    for (const { mesh, kept, withProps } of this.still) {
      const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const corners = position.array as Float32Array;
      if (models) {
        for (let i = 0; i < kept * 3; i++) corners[i] += room.shift[i % 3];
        // Nothing stands between the kept pieces and the replaced ones but the roadside props.
        mesh.geometry.setDrawRange(0, props ? kept : withProps);
      } else if (props) {
        // The props sit in the middle of the mesh: fold them into nothing.
        corners.fill(0, kept * 3, withProps * 3);
      }
      position.needsUpdate = true;
      mesh.visible = mesh.geometry.drawRange.count > 0;
    }
    if (sky) for (const mesh of this.skyMeshes) mesh.visible = false;
    for (const { mesh, by, from, to } of this.underIn) {
      if (!(by === 'sky' ? sky : earth)) continue;
      const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const corners = position.array as Float32Array;
      corners.fill(0, from * 3, to * 3);
      position.needsUpdate = true;
      // A mesh with nothing left in it (a district's stars) is no draw call either.
      if (mesh.visible) mesh.visible = corners.subarray(0, Math.min(position.count, mesh.geometry.drawRange.count) * 3).some((v) => v !== 0);
    }
    if (sky) {
      for (const { mesh, down, from, to } of this.loweredIn) {
        const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
        for (let i = from; i < to; i++) position.setXYZ(i, position.getX(i), position.getY(i) - down * PLANE_UP.y, position.getZ(i) - down * PLANE_UP.z);
        position.needsUpdate = true;
      }
      for (const m of this.moving) {
        m.rest.addScaledVector(PLANE_UP, -m.lowered);
        m.lowered = 0;
      }
      this.loweredIn = []; // once: the models can come after the sky, and this is called again
    }
    this.moving = this.moving.filter((m) => {
      const goes = (models && m.replaced) || (sky && m.underSky);
      if (goes) m.node.visible = false;
      else if (models) m.rest.set(m.rest.x + room.shift[0], m.rest.y + room.shift[1], m.rest.z + room.shift[2]);
      return !goes;
    });
  }

  /**
   * For a painted sky or the real Earth that comes after the stage is up: the pieces `makeRoom` is about to take
   * away for it, drawn once more as they are lit now, in one mesh that writes no depth. So the newcomer, which
   * lies at the farthest depth, can rise over them. Take it just before `makeRoom`; dispose it once the newcomer
   * is fully there. A moving piece holds still in it for that moment. With a `material` that blends, the copy can
   * itself fade.
   */
  leaving(sky: boolean, earth: boolean, renderOrder = -1, material = leavingPaint()): Leaving {
    const parts: Array<{ mesh: THREE.Mesh; from: number; to: number; order: number; node: THREE.Object3D | null }> = [];
    const whole = (mesh: THREE.Mesh, order: number, node: THREE.Object3D | null): void => {
      parts.push({ mesh, from: 0, to: mesh.geometry.getAttribute('position').count, order, node });
    };
    if (sky) for (const mesh of this.skyMeshes) if (mesh.visible) whole(mesh, 0, null);
    for (const { mesh, by, from, to, order } of this.underIn) {
      if ((by === 'sky' ? sky : earth) && mesh.visible && !(sky && this.skyMeshes.includes(mesh))) parts.push({ mesh, from, to, order, node: null });
    }
    if (sky) {
      for (const m of this.moving) {
        if (!m.underSky || !m.node.visible) continue;
        m.node.updateMatrix();
        for (const child of m.node.children) whole(child as THREE.Mesh, m.order, m.node);
      }
    }
    parts.sort((a, b) => a.order - b.order); // painted in the drawing's order: it has no depth of its own to sort by

    const positions: number[] = [];
    const colors: number[] = [];
    const at = new THREE.Vector3();
    for (const { mesh, from, to, node } of parts) {
      const position = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
      const paint = mesh.geometry.getAttribute('color') as THREE.BufferAttribute;
      const light = (mesh.material as THREE.MeshBasicMaterial).color;
      const end = Math.min(to, mesh.geometry.drawRange.count);
      for (let i = from; i < end; i++) {
        at.fromBufferAttribute(position, i);
        if (node) at.applyMatrix4(node.matrix);
        positions.push(at.x, at.y, at.z);
        colors.push(paint.getX(i) * light.r, paint.getY(i) * light.g, paint.getZ(i) * light.b);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'LeavingDrawing';
    mesh.renderOrder = renderOrder; // unless told otherwise before the pieces that stay, which then lie over it
    mesh.frustumCulled = false;
    if (positions.length > 0) this.group.add(mesh);
    return {
      fade: (share) => {
        material.opacity = share;
      },
      dispose: () => {
        mesh.removeFromParent();
        geometry.dispose();
        material.dispose();
      },
    };
  }

  /** Eases every dial toward where its district's progress puts it, and moves the groups that move. */
  update(frameDt: number, nowSec: number, progress: SkylineProgressSource, reducedMotion: boolean): void {
    // Skies glide; windows snap on quickly enough to be noticed.
    const glide = 1 - Math.exp(-frameDt * 2.6);
    const snap = 1 - Math.exp(-frameDt * 7);
    for (const dial of this.dials) {
      const ratio = progress.grid.getDistrictCleanRatio(dial.district);
      const sealed = progress.sealedDistricts[dial.district] === true;
      const target = dial.step < 0 ? skylineLightLevel(ratio, sealed) : skylineStepLevel(ratio, sealed, dial.step);
      dial.level += (target - dial.level) * (dial.step < 0 ? glide : snap);
      const twinkle = reducedMotion ? 1 : 1 + 0.05 * Math.sin(nowSec * 1.9 + dial.district * 2.1 + dial.step * 1.3);
      dial.material.color.setScalar(Math.min(1, dial.level * twinkle));
    }
    for (const m of this.moving) {
      const state = skylineMotionState(m.motion, reducedMotion ? null : nowSec);
      m.node.position.set(m.rest.x + state.dx, m.rest.y, m.rest.z);
      m.node.quaternion.setFromAxisAngle(PLANE_NORMAL, state.angleRad);
      m.ownLight?.color.setScalar(Math.min(1, (this.smooth[m.district]?.level ?? 1) * state.glow));
    }
  }

  /** The still pieces share one shader even when lit differently. Pick one that
   * will draw after any arriving models and painted sky have replaced their pieces. */
  arrivalMesh(camera: THREE.Camera): THREE.Mesh | undefined {
    for (let node: THREE.Object3D | null = this.group; node; node = node.parent) {
      if (!node.visible) return;
    }
    for (const { mesh } of this.still) {
      if (!mesh.visible || !mesh.layers.test(camera.layers) || Array.isArray(mesh.material) || !mesh.material.visible) continue;
      const { start, count } = mesh.geometry.drawRange;
      if (count >= 3 && start + 3 <= mesh.geometry.getAttribute('position').count) return mesh;
    }
  }

  /** Transfer just the untextured base material to the renderer before disposing this drawing. */
  takePlainPaint(): THREE.MeshBasicMaterial | null {
    const paint = this.plainPaint;
    this.plainPaint = null;
    return paint;
  }

  dispose(): void {
    this.plainPaint?.dispose();
    this.plainPaint = null;
    for (const d of this.disposables) d.dispose();
    this.group.clear();
  }
}
