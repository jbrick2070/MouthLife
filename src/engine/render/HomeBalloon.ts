import * as THREE from 'three';
import molarUrl from '../../assets/models/teeth/molar_stage.mlp?url&no-inline';
import { EARTH_BACKDROP_RADIUS } from '../../config/gameConfig';
import { HOME_BALLOON, homeBalloonAt } from '../../config/homeBalloon';
import { buildHomeBalloonShapes, HOME_BALLOON_HALF_WIDTH } from './models/homeBalloonShape';
import { fetchModelBytes } from './models/modelFetch';
import { decodeMesh, type ModelMesh } from './models/modelFile';

/** Lit from the player's side, so the face reads however Home's view is turned; never bright enough to glow. */
const VERT = /* glsl */ `
  attribute vec3 color;
  varying vec3 vColor;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vColor = color;
    vNormal = normalMatrix * normal;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vView = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vec3 N = normalize(vNormal);
    float day = max(dot(N, normalize(vec3(0.45, 0.5, 0.74))), 0.0);
    float edge = 1.0 - clamp(dot(N, normalize(vView)), 0.0, 1.0);
    // the Earth's blue at the edges, as round the globe
    gl_FragColor = vec4(vColor * (0.24 + 0.66 * day) + vec3(0.02, 0.07, 0.18) * edge * edge * edge, 1.0);
    #include <colorspace_fragment>
  }
`;

/** The share of the way over which it grows and shrinks, where the way's ends are in view. */
const GROW = 0.08;
/**
 * The tallest it is drawn, as a share of the picture's height. Over the teeth it stays under this; on the globe's own
 * screen, where coming towards the player magnifies it far more, it would fill half the picture and lift its brightness.
 */
export const HOME_BALLOON_MOST_OF_PICTURE = 0.18;
const smooth = (x: number): number => {
  const k = Math.min(1, Math.max(0, x));
  return k * k * (3 - 2 * k);
};

/**
 * Home's balloon. It hangs in the Earth backdrop's own group (so it takes the globe's place and size), placed on the
 * screen's axes: right, up and towards the player, in Earth radii. Nothing is made while it flies.
 */
export class HomeBalloon {
  readonly group = new THREE.Group();
  private readonly body: THREE.Mesh;
  private readonly hat: THREE.Mesh;
  private readonly material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG });
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly back = new THREE.Vector3();
  private readonly point = new THREE.Vector3();
  private readonly roll = new THREE.Quaternion();
  private static readonly AXIS = new THREE.Vector3(0, 0, 1);

  constructor(molar: ModelMesh) {
    const shapes = buildHomeBalloonShapes(molar);
    this.body = new THREE.Mesh(shapes.body, this.material);
    this.hat = new THREE.Mesh(shapes.hat, this.material);
    this.group.add(this.body, this.hat);
    this.group.visible = false;
  }

  wearHat(on: boolean): void {
    this.hat.visible = on;
  }

  hide(): void {
    this.group.visible = false;
  }

  /**
   * Where it is `sec` after Home opened. `earth` is the backdrop's group (the Earth's middle at its origin, never
   * turned); `camera` must stand where this frame is drawn from.
   */
  update(camera: THREE.PerspectiveCamera, earth: THREE.Object3D, sec: number, reducedMotion: boolean): void {
    const at = homeBalloonAt(sec, reducedMotion);
    if (at < 0) return this.hide();
    camera.updateMatrixWorld();
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    this.up.setFromMatrixColumn(camera.matrixWorld, 1);
    this.back.setFromMatrixColumn(camera.matrixWorld, 2);
    const { from, to, height, bob, sway, swaySec } = HOME_BALLOON;
    const turn = reducedMotion ? 0 : (sec / swaySec) * 2 * Math.PI;
    let x = from[0] + (to[0] - from[0]) * at;
    const y = from[1] + (to[1] - from[1]) * at + (reducedMotion ? 0 : bob * Math.sin(turn));
    const z = from[2] + (to[2] - from[2]) * at;
    // (screen y runs from -1 to 1, so half the difference is the share of the picture)
    const tall = Math.abs(this.project(camera, earth, x, y + height / 2, z).y - this.project(camera, earth, x, y - height / 2, z).y) / 2;
    const drawn = height * Math.min(1, HOME_BALLOON_MOST_OF_PICTURE / tall);
    const wide = drawn * HOME_BALLOON_HALF_WIDTH;
    let size = drawn * EARTH_BACKDROP_RADIUS;

    if (reducedMotion) {
      // Standing still it must be in the picture, and beside the Earth: a narrow screen brings it in from the edge,
      // and where the globe leaves no room beside it, there is none.
      const earthX = this.screenX(camera, earth, 0, 0, 0);
      const earthHalf = Math.abs(this.screenX(camera, earth, 1, 0, 0) - earthX);
      let here = this.screenX(camera, earth, x, y, z);
      const perRadius = this.screenX(camera, earth, x + 1, y, z) - here;
      const half = Math.abs(perRadius) * wide;
      const over = here + half - 0.94;
      if (over > 0) {
        x -= over / perRadius;
        here -= over;
      }
      if (here - half < earthX + earthHalf) return this.hide();
    } else {
      if (this.inView(camera, earth, from[0], from[1], from[2], wide)) size *= smooth(at / GROW);
      if (this.inView(camera, earth, to[0], to[1], to[2], wide)) size *= smooth((1 - at) / GROW);
    }

    this.place(x, y, z, this.group.position);
    this.group.quaternion.copy(camera.quaternion);
    if (!reducedMotion) this.group.quaternion.multiply(this.roll.setFromAxisAngle(HomeBalloon.AXIS, sway * Math.cos(turn)));
    this.group.scale.setScalar(Math.max(size, 1e-4));
    this.group.visible = true;
  }

  /** A point in Earth radii on the screen's axes, in the backdrop's own space. */
  private place(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3 {
    const r = EARTH_BACKDROP_RADIUS;
    return out.set(0, 0, 0).addScaledVector(this.right, x * r).addScaledVector(this.up, y * r).addScaledVector(this.back, z * r);
  }

  private project(camera: THREE.Camera, earth: THREE.Object3D, x: number, y: number, z: number): THREE.Vector3 {
    return this.place(x, y, z, this.point).multiply(earth.scale).add(earth.position).project(camera);
  }

  private screenX(camera: THREE.Camera, earth: THREE.Object3D, x: number, y: number, z: number): number {
    return this.project(camera, earth, x, y, z).x;
  }

  /** Whether any of the balloon, `wide` Earth radii to each side, would show at this point of its way. */
  private inView(camera: THREE.Camera, earth: THREE.Object3D, x: number, y: number, z: number, wide: number): boolean {
    const middle = this.screenX(camera, earth, x, y, z);
    const half = Math.abs(this.screenX(camera, earth, x + wide, y, z) - middle);
    return Math.abs(middle) < 1 + half && Math.abs(this.point.y) < 1.2;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.body.geometry.dispose();
    this.hat.geometry.dispose();
    this.material.dispose();
  }
}

/** The balloon, or null when the tooth's file does not come: then there is none. */
export async function loadHomeBalloon(): Promise<HomeBalloon | null> {
  try {
    return new HomeBalloon(decodeMesh(new Uint8Array(await fetchModelBytes(molarUrl)), 'molar'));
  } catch (error) {
    console.warn('models: no balloon on Home', error);
    return null;
  }
}
