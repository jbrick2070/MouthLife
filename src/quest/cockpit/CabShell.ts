// HYDRA-1's cab (docs/quest-cockpit.md §1): a plain, opaque shell round the seat, drawn before the
// world, so from the seat the outside hull is never seen (QuestStage hides it in the cab). A low dash,
// two slim pillars and a roof ring, the sills, the side pods with their floss spools, and a low nose
// from which the boom reaches out to the brush head; the bristles stay HYDRA-1's own, ahead and below.
// No floor: one would lie on the enamel under the seat and flicker against it (or cut through it on a
// slope).
//
// Everything here is in the cab's own frame: metres, the calibrated eye at the origin, forward −z.
// Also here: the Porthole glass (a closed pod with one fixed round window), the head-locked overlay
// that draws the vignette and every fade (blink, map, lean), and the floss reticle (cartridge units).
// The overlay is one quad drawn in clip space: whatever camera or eye draws it, it covers that view
// exactly and measures angles from that view's own axis, so it can never be left in another view.
// Colours are HYDRA-1's own (HYDRA_COLORS). Five-point stars only, never four-point sparkles.

import * as THREE from 'three';
import { HYDRA_COLORS } from '../../engine/render/EntityBatchRenderer';
import { CabPaint } from './cabMaterials';
import { CabControls, controlPieces } from './cabControls';
import { CabLamps, lampPieces } from './cabLamps';
import { buildBinnacle, buildCabBody, buildFrame, buildShelf, buildTub, CARD_PARTS, cardsLast, joinPieces, type CabBody } from './cabParts';
import { dashButtonPieces } from './cabDashButtons';
import { dashFacePieces } from './cabDashFace';
import { fivePointStarShape } from './fivePointStar';
import { vignetteInnerDeg, vignetteTans } from './comfort';
import { BRUSH_COLLAR, BRUSH_HEAD_TURN, buildBrushHeadGeometry, pearlMatcap, PLAIN_BRUSH_COLLAR, plainBrushHead, withBrushNeck } from './brushHead';
import { buildMeshyBoomGeometry, type VrCabModelSet } from './vrCabModels';
import { CAB_BODY_PARTS, CAB_BODY_WHITE, cabBodyPieces, type CabBodyModel } from './cabBodyModel';

export type GlassMode = 'canopy' | 'porthole';

/** The dash shelf: its top and its front edge (metres from the eye), kept below the bristles' sight line. */
export const DASH_SHELF = { topY: -0.5, frontZ: -0.44, backZ: -0.26, halfWidth: 0.56 } as const;
/** Where the boom leaves the nose (cab frame, metres). */
export const BOOM_PIVOT = new THREE.Vector3(0, -0.8, -0.32);
/** The Porthole: one round window this wide (degrees across), its axis this far below the horizon. */
export const PORTHOLE = { radius: 0.62, apertureDeg: 45, tiltDeg: 15 } as const;
/**
 * The floss reticle's marker: this angular radius at any distance (about 22 pixels across in an
 * emulated Quest 3 eye), its dark disc this much wider, floating this many radii over the street.
 */
export const RETICLE = { markerDeg: 2, minRadius: 0.12, haloScale: 1.35, lift: 2.8, color: 0x5eead4, halo: 0x041019 } as const;

/** The marker's radius (cartridge units) at `distance` from the eye: a fixed angular size, never tiny. */
export function reticleMarkerRadius(distance: number): number {
  return Math.max(RETICLE.minRadius, distance * Math.tan(THREE.MathUtils.degToRad(RETICLE.markerDeg)));
}

/** A cab-frame point's angle off the Porthole window's axis, degrees (the eye at the origin). */
export function portholeOffAxisDeg(p: { x: number; y: number; z: number }): number {
  const t = THREE.MathUtils.degToRad(PORTHOLE.tiltDeg);
  const len = Math.hypot(p.x, p.y, p.z);
  if (len < 1e-9) return 0;
  const cos = (p.y * -Math.sin(t) + p.z * -Math.cos(t)) / len;
  return THREE.MathUtils.radToDeg(Math.acos(Math.max(-1, Math.min(1, cos))));
}

/** The brush at work, by the names of its meshes: put away for the ending's flight (setFlightView). */
const BRUSH_PARTS: readonly string[] = ['cab-boom', 'cab-collar', 'cab-brush-head'];

/** The shell draws before the sky (−2), the Porthole's pod after it, the world after both. */
const SHELL_ORDER = -10;
const POD_ORDER = -1.5;

function part(geometry: THREE.BufferGeometry, material: THREE.Material, name: string): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = name;
  mesh.renderOrder = SHELL_ORDER;
  mesh.frustumCulled = false;
  return mesh;
}

const OVERLAY_VERT = /* glsl */ `
  varying vec2 vTan;
  void main() {
    // The quad's corners are the view's corners in clip space. Back through this view's projection,
    // each corner's direction gives the tangents of its angle off the view's axis (an eye's view may be
    // off-centre); tangents vary linearly across a perspective view, so the interpolation is exact.
    vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
    vec3 d = v.xyz / v.w;
    vTan = d.xy / -d.z;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;
const OVERLAY_FRAG = /* glsl */ `
  uniform float uVignette;
  uniform float uInnerTan;
  uniform float uOuterTan;
  uniform float uFade;
  varying vec2 vTan;
  void main() {
    float edge = uVignette > 0.0 ? smoothstep(uInnerTan, uOuterTan, length(vTan)) : 0.0;
    gl_FragColor = vec4(0.008, 0.016, 0.035, max(edge, uFade));
  }
`;

export class CabShell {
  /** The shell, the boom and the Porthole's pod: hang it from the cab's frame. */
  readonly group = new THREE.Group();
  /** The floss reticle, in cartridge units: add it to the scene at identity. */
  readonly reticle = new THREE.Group();
  /** The reticle's eye-facing marker and its stem (inside `reticle`). */
  private readonly marker = new THREE.Group();
  private stem!: THREE.Mesh;
  /** What the reticle drew last (for the test hook): drawn or not, the marker's centre and radius (cartridge units), its angle off the Porthole's axis. */
  readonly reticleState = { drawn: false, marker: { x: 0, y: 0, z: 0 }, radius: 0, porthole: null as number | null };
  /** The boom, from the nose to the brush head's collar. */
  readonly boom: THREE.Mesh;
  readonly collar: THREE.Mesh;
  /** The toothbrush head on the bristles' roots, at the end of the boom (brushHead.ts). */
  readonly head: THREE.Mesh;
  /** The Porthole's closed pod with its window (hidden for the Canopy). */
  readonly pod = new THREE.Group();
  private readonly overlayMaterial: THREE.ShaderMaterial;
  /** The vignette and fade overlay (clip space): add it once, anywhere in the scene. */
  readonly overlay: THREE.Mesh;
  private glassMode: GlassMode = 'canopy';
  /** What the overlay draws now (for the test hook). */
  readonly overlayState = { vignette: 0, fade: 0, innerDeg: 90 };
  private readonly up = new THREE.Vector3(0, 1, 0);
  /** G1.2: the shell's matcap paint (its three matcaps, the city tint and every painted material). */
  readonly paint = new CabPaint();
  /** G1.3: the static shell, merged (one mesh per paint; owns its geometry and the livery atlas). */
  readonly body: CabBody;
  /** G1.4: the headlamp lenses, the antenna star and the gauge jewels, and their halos. */
  readonly lamps: CabLamps;
  /** G1.5: the drive stick and the scrub lever, with their gloves. */
  readonly controls: CabControls;
  /** Scratch vectors for setBoom and showReticle, which run every frame and allocate nothing. */
  private readonly boomDir = new THREE.Vector3();
  private readonly boomTarget = new THREE.Vector3();
  private readonly headTurn = new THREE.Quaternion();
  private readonly headCollar = new THREE.Vector3();
  private readonly headScale = new THREE.Vector3(1, 1, 1);
  private pearl: THREE.Texture | null = null;
  private readonly toCab = new THREE.Matrix4();
  private readonly reticleGround = new THREE.Vector3();
  private readonly reticleMarker = new THREE.Vector3();
  private readonly reticleLocal = new THREE.Vector3();
  private readonly vignetteSpan: [number, number] = [0, 0];
  private boomModelAttached = false;
  private headModelAttached = false;
  private boomTexturesList: THREE.Texture[] = [];
  private flightView = false;
  /** What setFlightView hid, so it brings back exactly that. */
  private readonly putAway: THREE.Object3D[] = [];
  private bodyPicture: THREE.Texture | null = null;

  constructor() {
    this.group.name = 'quest-cab';
    this.reticle.name = 'quest-reticle';
    // G1.2: gloss paint on the hull and pods, satin metal on the trim and spools, rubber on the struts
    // and the boom; each part keeps its HYDRA-1 colour.
    const paint = this.paint;
    const neck = paint.material('rubber', HYDRA_COLORS.neck);
    // The collar where the boom meets the brush head, in the trim's light cyan: in HYDRA-1's own dark
    // collar colour it read from the seat as a dark ring round the brush head.
    const collar = paint.material('satin', HYDRA_COLORS.trim);
    const g = this.group;
    const D = DASH_SHELF;

    // G1.3: the static shell (the dash shelf with its rounded edge, trim and grip tape; the tub's sills,
    // pods, spools and nose; the pillars and roof ring; the dash binnacle round the cards) merged into one
    // mesh per paint, drawn first and never culled, as the parts were. A ray that meets it still names
    // the part (body.partOf).
    this.body = buildCabBody(
      cardsLast(joinPieces(
        buildShelf(D),
        buildTub(),
        buildFrame(D),
        buildBinnacle(D),
        lampPieces(),
        controlPieces(),
        dashButtonPieces(),
        dashFacePieces(D),
      )),
      paint,
      SHELL_ORDER,
    );
    g.add(this.body.group);
    // G1.4: the lamps on the headlamp pods, the antenna and the gauge hood (their housings are in the body).
    this.lamps = new CabLamps(SHELL_ORDER);
    g.add(this.lamps.group);
    // G1.5: the stick and the lever, on a plain rubber paint (the paint owns it). It is only compiled if
    // their models don't load; the body's own rubber has the livery on it.
    this.controls = new CabControls(paint.material('rubber', 0xffffff, { vertexColors: true }), SHELL_ORDER);
    g.add(this.controls.group);

    // The boom and its collar: placed each frame by setBoom().
    this.boom = part(new THREE.CylinderGeometry(0.032, 0.04, 1, 10), neck, 'cab-boom');
    this.collar = part(new THREE.TorusGeometry(0.06, 0.022, 8, 18), collar, 'cab-collar');
    // The brush head: placed each frame, with the boom's end, by setBrush().
    this.head = part(plainBrushHead(), paint.material('gloss', 0xe3e9ef), 'cab-brush-head');
    this.head.matrixAutoUpdate = false;
    g.add(this.boom, this.collar, this.head);
    this.setBrush(new THREE.Vector3(0, -0.94, -1.4), new THREE.Quaternion().setFromAxisAngle(this.up, Math.PI / 2));

    this.buildPod();
    g.add(this.pod);
    this.pod.visible = false;

    // The head-locked overlay: one clip-space quad, drawn last by whichever camera (or eye) renders.
    this.overlayMaterial = new THREE.ShaderMaterial({
      uniforms: { uVignette: { value: 0 }, uInnerTan: { value: 1 }, uOuterTan: { value: 2 }, uFade: { value: 0 } },
      vertexShader: OVERLAY_VERT,
      fragmentShader: OVERLAY_FRAG,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.overlay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.overlayMaterial);
    this.overlay.name = 'cab-overlay';
    this.overlay.renderOrder = 1000;
    this.overlay.frustumCulled = false;
    this.overlay.visible = false;

    this.buildReticle();
  }

  /** The Porthole's pod: a closed sphere round the eye, one round window, a trim ring round the window. */
  private buildPod(): void {
    const P = PORTHOLE;
    const half = THREE.MathUtils.degToRad(P.apertureDeg / 2);
    // A sphere about +y with a hole of the window's half-angle round its pole, turned to look forward
    // and tipped down; drawn from inside, opaque and plain, so nothing outside the window moves.
    const shellGeo = new THREE.SphereGeometry(P.radius, 40, 24, 0, Math.PI * 2, half, Math.PI - half);
    const shell = new THREE.Mesh(shellGeo, new THREE.MeshBasicMaterial({ color: 0x0b1530, side: THREE.BackSide }));
    shell.name = 'cab-porthole-pod';
    const rim = new THREE.Mesh(new THREE.TorusGeometry(P.radius * Math.sin(half), 0.012, 8, 48), new THREE.MeshBasicMaterial({ color: HYDRA_COLORS.trim }));
    rim.name = 'cab-porthole-rim';
    rim.position.y = P.radius * Math.cos(half);
    rim.rotation.x = Math.PI / 2;
    const aim = new THREE.Group();
    aim.add(shell, rim);
    // +y to forward (−z), then down by the tilt.
    aim.rotation.x = -Math.PI / 2 - THREE.MathUtils.degToRad(P.tiltDeg);
    for (const m of [shell, rim]) {
      m.renderOrder = POD_ORDER;
      m.frustumCulled = false;
    }
    this.pod.name = 'cab-porthole';
    this.pod.add(aim);
  }

  private buildReticle(): void {
    // Drawn over the street (no depth test): the destination is often past a bend or a crown that hides
    // the ground there, and the mark must still show where A goes. Over the dash too (it draws at 900):
    // a destination a few metres ahead, or where the street falls away, can sit behind the dash panel
    // from the seat. Only the fades and the vignette (1000) cover it.
    const teal = new THREE.MeshBasicMaterial({ color: RETICLE.color, transparent: true, opacity: 0.95, depthWrite: false, depthTest: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false });
    const halo = new THREE.MeshBasicMaterial({ color: RETICLE.halo, transparent: true, opacity: 0.88, depthWrite: false, depthTest: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false });
    // On the street: a flat ring round the destination (cartridge units).
    const ground = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 40), teal);
    ground.rotation.x = -Math.PI / 2;
    ground.name = 'reticle-ground';
    // Above it, joined by a stem: a marker that always faces the eye and keeps its size at any distance,
    // a dark disc behind a teal rim and a five-point star (never a four-point sparkle). Built at a
    // radius of 1 and scaled each frame.
    const disc = new THREE.Mesh(new THREE.CircleGeometry(RETICLE.haloScale, 32), halo);
    disc.name = 'reticle-halo';
    const rim = new THREE.Mesh(new THREE.RingGeometry(0.84, 1, 40), teal);
    rim.name = 'reticle-rim';
    const starMesh = new THREE.Mesh(new THREE.ShapeGeometry(fivePointStarShape(0.62, 0.25)), teal);
    starMesh.name = 'reticle-star';
    disc.renderOrder = 949;
    this.marker.add(disc, rim, starMesh);
    this.stem = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 8), teal);
    this.stem.name = 'reticle-stem';
    for (const m of [ground, rim, starMesh, this.stem]) m.renderOrder = 950;
    for (const m of [ground, disc, rim, starMesh, this.stem]) m.frustumCulled = false;
    this.reticle.add(ground, this.stem, this.marker);
    this.reticle.visible = false;
  }

  get glass(): GlassMode {
    return this.glassMode;
  }

  /** Canopy (the open view, vignette while moving) or Porthole (a closed pod, one fixed window). */
  setGlass(mode: GlassMode): void {
    this.glassMode = mode;
    this.pod.visible = mode === 'porthole';
  }

  /**
   * The ending's flight is the player's reward, so the cockpit's work is put away for it: the two cards'
   * frames with their rods, the jewels and needle that sit on them, the brush and the pilot's gloves, and the
   * stick and the lever go to rest: nothing moves them again before the cab is back. The roof ring with its
   * star, the pillars and the dash shelf stay round the player.
   */
  setFlightView(on: boolean): void {
    if (this.flightView === on) return;
    this.flightView = on;
    for (const kind of ['gloss', 'satin', 'rubber'] as const) {
      const { names, starts } = this.body.ranges[kind];
      const card = names.findIndex((name) => CARD_PARTS.includes(name));
      this.body.meshes[kind].geometry.setDrawRange(0, on && card >= 0 ? starts[card] * 3 : Infinity);
    }
    this.lamps.setCardLamps(!on);
    if (on) {
      this.controls.rest();
      for (const o of this.group.children) {
        if (!o.visible || !BRUSH_PARTS.includes(o.name)) continue;
        o.visible = false;
        this.putAway.push(o);
      }
    } else {
      for (const o of this.putAway) o.visible = true;
      this.putAway.length = 0;
    }
  }

  get hasMeshyBoom(): boolean {
    return this.boomModelAttached;
  }

  /** Baked Meshy boom texture attached to the shell (for prewarm upload, 0 mid-play uploads). */
  get boomTextures(): readonly THREE.Texture[] {
    return this.boomTexturesList;
  }

  /**
   * F2: Upgrades the procedural cylinder boom + torus collar to the Meshy 7.5 baked `vr_cab_boom`
   * model on `CabPaint`'s shared satin matcap+map shader (0 extra draw calls, 0 extra WebGL programs).
   */
  attachBoomModel(models: VrCabModelSet): void {
    if (!models.boom) return;
    if (!this.boomModelAttached) this.wearBoom(models);
    // The head by itself: one that came late goes on the boom that is already there.
    if (!this.headModelAttached && models.brushHead) this.wearHead(models);
  }

  private wearBoom(models: VrCabModelSet): void {
    if (!models.boom) return;
    this.boomModelAttached = true;
    this.boomTexturesList = models.boomTexture ? [models.boomTexture] : [];
    const oldGeo = this.boom.geometry;
    this.boom.geometry = buildMeshyBoomGeometry(models.boom);
    oldGeo.dispose();
    this.boom.material = this.paint.material('satin', 0xffffff, {
      vertexColors: true,
      map: models.boomTexture,
    });
    // The sculpted Meshy boom carries its own cyan glowing collar ring; keep collar transform updated
    // for tests/queries, but take the redundant torus out of the scene: a hidden mesh is compiled too.
    this.collar.visible = false;
    this.collar.removeFromParent();
  }

  private wearHead(models: VrCabModelSet): void {
    if (!models.brushHead) return;
    this.headModelAttached = true;
    if (models.brushHeadTexture) this.boomTexturesList.push(models.brushHeadTexture);
    // The boom's end makes way for the head's collar (the whole boom's shape is let go).
    this.boom.geometry = withBrushNeck(this.boom.geometry);
    const plain = this.head.geometry;
    this.head.geometry = buildBrushHeadGeometry(models.brushHead);
    plain.dispose();
    // The boom's own variant of the paint with a light of its own, so the head adds no program.
    const pearl = this.paint.material('gloss', 0xffffff, { vertexColors: true, map: models.brushHeadTexture ?? null, relief: false });
    pearl.matcap = this.pearl = pearlMatcap();
    this.head.material = pearl;
  }

  get hasBodyModel(): boolean {
    return this.bodyPicture !== null;
  }

  /** The cockpit model's picture (for the prewarm's upload), once it is attached. */
  get bodyTextures(): readonly THREE.Texture[] {
    return this.bodyPicture ? [this.bodyPicture] : [];
  }

  /**
   * Swaps the code-built dash, sills and nose for the moulded ones (cabBodyModel.ts), in the same three
   * meshes. Everything the model has no part for stays as it was: the pontoons and spools, the pillars and
   * the ring, the lamps, the four buttons, and the cards' frames, still last for setFlightView.
   */
  attachBodyModel(model: CabBodyModel): void {
    if (this.bodyPicture) return;
    this.bodyPicture = model.texture;
    const D = DASH_SHELF;
    const kept = joinPieces(buildTub(), buildFrame(D), buildBinnacle(D), lampPieces(), dashButtonPieces());
    for (const kind of ['gloss', 'satin', 'rubber'] as const) kept[kind] = kept[kind].filter((p) => !CAB_BODY_PARTS.some((part) => part.name === p.name));
    this.body.adopt(cardsLast(joinPieces(cabBodyPieces(model.mesh), kept)), model.texture, CAB_BODY_WHITE);
  }

  /**
   * Puts the brush head on the bristles and the boom's end in the head's collar (in the plain head's back, without its model). `root` is the middle of
   * the bristles at their roots and `turn` the brush's turn (x ahead, y up, z to the right), both in the
   * world, as the bristles themselves are placed.
   */
  setBrush(root: THREE.Vector3, turn: THREE.Quaternion): void {
    const m = this.head.matrix.compose(root, this.headTurn.copy(turn).multiply(BRUSH_HEAD_TURN), this.headScale);
    m.premultiply(this.toCab.copy(this.group.matrixWorld).invert());
    this.head.matrixWorldNeedsUpdate = true;
    this.setBoom(this.headCollar.copy(this.headModelAttached ? BRUSH_COLLAR : PLAIN_BRUSH_COLLAR).applyMatrix4(m));
  }

  /** Points the boom from the nose to the brush head's collar (cab frame, metres), with optional hand sway. */
  setBoom(collar: THREE.Vector3, sway?: Readonly<{ x: number; y: number; z: number }>): void {
    const target = this.boomTarget.copy(collar);
    if (sway) {
      target.x += sway.x;
      target.y += sway.y;
      target.z += sway.z;
    }
    const dir = this.boomDir.copy(target).sub(BOOM_PIVOT);
    const len = Math.max(0.01, dir.length());
    this.boom.position.copy(BOOM_PIVOT).addScaledVector(dir, 0.5);
    this.boom.quaternion.setFromUnitVectors(this.up, dir.normalize());
    this.boom.scale.set(1, len, 1);
    this.collar.position.copy(target);
    this.collar.quaternion.copy(this.boom.quaternion);
  }

  /**
   * The overlay this frame: the vignette's strength (0 none, 0.5 medium, 1 tight; the Canopy only) and
   * the fade over the whole view (the largest of the blink, the map switch and the lean).
   */
  setOverlay(vignette: number, fade: number): void {
    const v = this.glassMode === 'canopy' ? Math.max(0, Math.min(1, vignette)) : 0;
    const f = Math.max(0, Math.min(1, fade));
    const inner = v > 0.001 ? vignetteInnerDeg(v) : 90;
    const u = this.overlayMaterial.uniforms;
    u.uVignette.value = v > 0.001 ? 1 : 0;
    const span = vignetteTans(inner, this.vignetteSpan);
    u.uInnerTan.value = span[0];
    u.uOuterTan.value = span[1];
    u.uFade.value = f;
    this.overlayState.vignette = v;
    this.overlayState.fade = f;
    this.overlayState.innerDeg = inner;
    this.overlay.visible = v > 0.001 || f > 0.001;
  }

  /**
   * Shows the reticle at a destination (cartridge units, on the surface) seen from `eye` (cartridge
   * units), or hides it. The marker keeps RETICLE.markerDeg of angular radius. In the Porthole, a mark
   * that would fall outside the window (on the pod's wall) is not drawn. Returns whether it is drawn.
   */
  showReticle(at: { x: number; y: number; z: number } | null, eye: THREE.Vector3): boolean {
    this.reticleState.drawn = false;
    this.reticleState.porthole = null;
    if (!at) {
      this.reticle.visible = false;
      return false;
    }
    const ground = this.reticleGround.set(at.x, at.y + 0.06, at.z);
    const size = reticleMarkerRadius(ground.distanceTo(eye));
    const markerAt = this.reticleMarker.copy(ground);
    markerAt.y += size * RETICLE.lift;
    if (this.glassMode === 'porthole') {
      // Both the ground point and the marker (with its own size) must be inside the window.
      this.group.updateWorldMatrix(true, false);
      const local = this.reticleLocal;
      const offGround = portholeOffAxisDeg(this.group.worldToLocal(local.copy(ground)));
      const offMarker = portholeOffAxisDeg(this.group.worldToLocal(local.copy(markerAt)));
      const margin = THREE.MathUtils.radToDeg(Math.atan(size * RETICLE.haloScale / markerAt.distanceTo(eye)));
      const off = Math.max(offGround, offMarker + margin);
      this.reticleState.porthole = off;
      if (off > PORTHOLE.apertureDeg / 2) {
        this.reticle.visible = false;
        return false;
      }
    }
    this.reticle.visible = true;
    this.reticle.position.copy(ground);
    this.marker.position.set(0, size * RETICLE.lift, 0);
    this.marker.scale.setScalar(size);
    this.marker.lookAt(eye);
    const stemTop = size * (RETICLE.lift - RETICLE.haloScale);
    this.stem.position.set(0, stemTop / 2, 0);
    this.stem.scale.set(size * 0.09, Math.max(0.001, stemTop), size * 0.09);
    this.reticleState.drawn = true;
    const mk = this.reticleState.marker;
    mk.x = markerAt.x;
    mk.y = markerAt.y;
    mk.z = markerAt.z;
    this.reticleState.radius = size;
    return true;
  }

  /** G1.2: the city's key colour (its horizon sky), which the paint leans toward. */
  setCity(keyHex: number): void {
    this.paint.setCity(keyHex);
  }

  dispose(): void {
    const seen = new Set<{ dispose(): void }>();
    for (const root of [this.group, this.reticle, this.collar]) {
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        // The merged body releases its own geometry and livery, the lamps theirs.
        if (o.parent === this.body.group || o.parent === this.lamps.group || o.parent === this.controls.group) return;
        if (mesh.geometry) seen.add(mesh.geometry);
        // The painted materials and their matcaps belong to the paint, which releases them once.
        const m = mesh.material as THREE.Material | undefined;
        if (m && !this.paint.owns(m)) seen.add(m);
      });
    }
    this.overlay.geometry.dispose();
    this.overlay.removeFromParent();
    this.overlayMaterial.dispose();
    for (const r of seen) r.dispose();
    this.body.dispose();
    this.lamps.dispose();
    this.controls.dispose();
    this.pearl?.dispose();
    this.paint.dispose();
  }
}
