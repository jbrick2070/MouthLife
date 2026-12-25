import * as THREE from 'three';
import dyingStarUrl from '../../../assets/models/dying_star.webp?url&no-inline';
import { buildEnamelRodGeometry, ENAMEL_ATOMS, ENAMEL_RODS, orbitPoint, ORBITS, SLOTS_PER_RING, type EnamelElement } from './enamelCrystal';
import { gemMatcap, gemVeils } from './gemPaint';
import { fetchModelTexture } from './modelFetch';

/**
 * The opening's crystal in the flat game: the VR edition's cluster of enamel rods with the atoms that build it
 * running round on faint rings, a soft glow behind it and the dying star that made them, painted dim.
 */

/** The VR rods are 0.2 m tall; here they stand 5.2 units. */
export const CRYSTAL_SCALE = 26;
export const CRYSTAL_HEIGHT = 0.2 * CRYSTAL_SCALE;
/** Ring radii, wider while the atoms gather, closer once fluoride locks on. Wider ones are cut on an upright phone. */
export const RING_RADII: readonly number[] = [2.7, 3.1, 3.5];
export const FLUORIDE_RING_RADII: readonly number[] = [2.3, 2.65, 3.0];
export const ATOM_RADIUS = 0.3;
/** How much of the picture's height the crystal takes, and of half its width the outermost atom may reach. */
export const CRYSTAL_SHARE = 0.31;
/** At most this much of the space the bar and the story card leave free, where that is lower still. */
const BAND_SHARE = 0.9;
const WIDTH_SHARE = 0.95;

/** The same colours as the story card's chips. */
const ELEMENT_HEX: Record<EnamelElement, number> = { calcium: 0xfde68a, phosphate: 0xc084fc, oxygen: 0x38bdf8, fluoride: 0x2dd4bf };
const GLOW_HEX = [0x3b82f6, 0x3b82f6, 0x14b8a6] as const;
const GLOW_STRENGTH = [0.6, 0.45, 0.65] as const;
const TRACK_STEPS = 96;

const BALL_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vToEye;
  varying vec3 vTint;
  void main() {
    vTint = instanceColor;
    vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vNormal = mat3(modelMatrix) * mat3(instanceMatrix) * normal;
    vToEye = cameraPosition - wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
/** A glossy ball: two lights, a soft edge glow and one highlight that stays under white. */
const BALL_FRAG = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vToEye;
  varying vec3 vTint;
  void main() {
    vec3 N = normalize(vNormal);
    vec3 V = normalize(vToEye);
    vec3 key = normalize(vec3(0.45, 0.75, 0.5));
    vec3 back = normalize(vec3(-0.7, -0.15, -0.3));
    float facing = clamp(dot(N, V), 0.0, 1.0);
    vec3 col = vTint * (0.16 + 0.74 * max(dot(N, key), 0.0) + 0.22 * max(dot(N, back), 0.0));
    col += vTint * pow(1.0 - facing, 2.4) * 0.6;
    col += vec3(0.5) * pow(max(dot(N, normalize(key + V)), 0.0), 60.0);
    gl_FragColor = vec4(min(col, vec3(0.9)), 1.0);
    #include <colorspace_fragment>
  }
`;

/** A soft round light on a square that always faces the player, at its instance's place and size. */
const SPOT_VERT = /* glsl */ `
  varying vec2 vAt;
  varying vec3 vTint;
  void main() {
    vAt = position.xy * 2.0;
    vTint = vec3(1.0);
    #ifdef USE_INSTANCING_COLOR
      vTint = instanceColor;
    #endif
    mat4 at = modelMatrix;
    #ifdef USE_INSTANCING
      at = modelMatrix * instanceMatrix;
    #endif
    vec4 mv = viewMatrix * at * vec4(0.0, 0.0, 0.0, 1.0);
    mv.xy += position.xy * length(at[0].xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const SPOT_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uStrength;
  varying vec2 vAt;
  varying vec3 vTint;
  void main() {
    float fall = max(0.0, 1.0 - length(vAt));
    // Additive light adds its alpha to the canvas too: a square of alpha 1 would blot out the page behind.
    gl_FragColor = vec4(uColor * vTint, fall * fall * uStrength);
    #include <colorspace_fragment>
  }
`;

function spotMaterial(color: number, strength: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uStrength: { value: strength } },
    vertexShader: SPOT_VERT,
    fragmentShader: SPOT_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

/** The VR gem's matcap and veils; the matcap's alpha is the highlight, added as there. */
export function createCrystalMaterial(): THREE.MeshMatcapMaterial {
  const material = new THREE.MeshMatcapMaterial({ matcap: gemMatcap(), map: gemVeils(), vertexColors: true, toneMapped: false, fog: false });
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      'vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;',
      'vec3 outgoingLight = min( diffuseColor.rgb * matcapColor.rgb + vec3( 0.7, 0.85, 1.0 ) * matcapColor.a, vec3( 0.9 ) );'
    );
  };
  material.customProgramCacheKey = () => 'intro-gem';
  return material;
}

/** Where each of the six fluoride atoms locks on: the outward side of an outer rod, near its shoulder. */
function fluorideSeats(ranges: ReadonlyArray<{ centre: THREE.Vector3 }>): THREE.Vector3[] {
  return ENAMEL_RODS.slice(1).map((rod, k) => {
    const out = new THREE.Vector3(Math.cos(rod.heading), 0, Math.sin(rod.heading));
    return ranges[k + 1].centre.clone().addScaledVector(out, rod.radius * 1.05).multiplyScalar(CRYSTAL_SCALE).setY((ranges[k + 1].centre.y + rod.height * 0.15) * CRYSTAL_SCALE);
  });
}

export class IntroCrystal {
  /** Everything that is sized to the picture; the caller places it. */
  readonly group = new THREE.Group();
  /** Stands in the group once `loadCrystal` has painted it. */
  readonly crystal: THREE.Mesh;
  readonly atoms: THREE.InstancedMesh;
  private readonly halos: THREE.InstancedMesh;
  private readonly tracks: THREE.LineSegments;
  private readonly glow: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly star: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly seats: THREE.Vector3[];
  private readonly radii = [...RING_RADII];
  /** 0 on the ring, 1 locked on the crystal (fluoride only). */
  private locked = 0;
  private arrived = 0;
  private beat = 0;
  private readonly at = new THREE.Object3D();
  private readonly point = new THREE.Vector3();

  constructor() {
    const rods = buildEnamelRodGeometry();
    this.seats = fluorideSeats(rods.ranges);
    rods.geometry.scale(CRYSTAL_SCALE, CRYSTAL_SCALE, CRYSTAL_SCALE);
    this.crystal = new THREE.Mesh(rods.geometry);

    this.star = new THREE.Mesh(
      new THREE.PlaneGeometry(17, 17),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false })
    );
    this.star.position.set(0, 1.4, -7);
    this.star.renderOrder = -2;
    this.star.visible = false;

    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), spotMaterial(GLOW_HEX[0], GLOW_STRENGTH[0]));
    this.glow.position.set(0, 0.3, -2);
    this.glow.scale.setScalar(10);
    this.glow.renderOrder = -1;

    this.atoms = new THREE.InstancedMesh(
      new THREE.SphereGeometry(ATOM_RADIUS, 24, 16),
      new THREE.ShaderMaterial({ vertexShader: BALL_VERT, fragmentShader: BALL_FRAG }),
      ENAMEL_ATOMS.length
    );
    this.halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), spotMaterial(0xffffff, 0.34), ENAMEL_ATOMS.length);
    ENAMEL_ATOMS.forEach((atom, i) => {
      const color = new THREE.Color(ELEMENT_HEX[atom.element]);
      this.atoms.setColorAt(i, color);
      this.halos.setColorAt(i, color);
    });
    // They move every frame and are on screen whenever the group is.
    this.atoms.frustumCulled = false;
    this.halos.frustumCulled = false;

    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ORBITS.length * TRACK_STEPS * 6), 3));
    this.tracks = new THREE.LineSegments(
      lines,
      new THREE.LineBasicMaterial({ color: 0x6f93d0, transparent: true, opacity: 0.34, depthWrite: false })
    );
    this.tracks.frustumCulled = false;
    this.group.add(this.star, this.glow, this.tracks, this.halos, this.atoms);
    this.drawTracks();
    this.update(0, 0, true);
  }

  /**
   * Paints the crystal's two pictures (tens of milliseconds, more on a slow phone: not before the opening is shown) and
   * stands it once `ready` says it can be drawn. Answers whether it stands.
   */
  async loadCrystal(ready: (object: THREE.Object3D) => Promise<boolean> = () => Promise.resolve(true)): Promise<boolean> {
    if (this.crystal.parent) return true;
    const material = createCrystalMaterial();
    this.crystal.material = material;
    if (await ready(this.crystal)) this.group.add(this.crystal);
    else material.dispose();
    return this.crystal.parent !== null;
  }

  /**
   * Fetches the painted star and shows it once `ready` says it can be drawn; without it the night stays plain.
   * Answers whether it shows.
   */
  async loadStar(ready: (object: THREE.Object3D) => Promise<boolean> = () => Promise.resolve(true)): Promise<boolean> {
    if (this.star.visible) return true;
    try {
      const map = await fetchModelTexture(dyingStarUrl, 'colour');
      // A plane's v runs up, the picture's rows run down.
      map.repeat.set(1, -1);
      map.offset.set(0, 1);
      this.star.material.map = map;
      this.star.material.needsUpdate = true;
      this.star.visible = await ready(this.star);
    } catch (error) {
      console.warn('The opening keeps its plain night:', error);
    }
    return this.star.visible;
  }

  /** The point atom `i` runs through on its ring, at `clock` seconds. */
  private ringPoint(i: number, clock: number, out: THREE.Vector3): THREE.Vector3 {
    const atom = ENAMEL_ATOMS[i];
    const orbit = ORBITS[atom.ring];
    const angle = (atom.slot / SLOTS_PER_RING) * Math.PI * 2 + atom.ring * 0.33 + clock * orbit.speed * 0.7;
    return orbitPoint(atom.ring, angle, out).multiplyScalar(this.radii[atom.ring] / orbit.r);
  }

  private drawTracks(): void {
    const at = this.tracks.geometry.getAttribute('position') as THREE.BufferAttribute;
    let n = 0;
    ORBITS.forEach((orbit, ring) => {
      for (let i = 0; i < TRACK_STEPS; i++) {
        for (const step of [i, i + 1]) {
          orbitPoint(ring, (step / TRACK_STEPS) * Math.PI * 2, this.point).multiplyScalar(this.radii[ring] / orbit.r);
          at.setXYZ(n++, this.point.x, this.point.y, this.point.z);
        }
      }
    });
    at.needsUpdate = true;
  }

  /** The story's part: 0 the atoms gather, 1 the crystal over the hardness samples, 2 and 3 fluoride locks on. */
  setBeat(beat: number): void {
    this.beat = Math.min(2, Math.max(0, beat));
    const bare = this.beat === 1;
    this.atoms.visible = this.halos.visible = this.tracks.visible = !bare;
    this.glow.material.uniforms.uColor.value.setHex(GLOW_HEX[this.beat]);
    this.glow.material.uniforms.uStrength.value = GLOW_STRENGTH[this.beat];
  }

  /** `still` (Reduce Motion) places everything at once and holds it. */
  update(dt: number, clock: number, still: boolean): void {
    const t = still ? 0 : clock;
    const step = still ? 1 : Math.min(1, dt * 2.5);
    this.arrived = still ? 1 : Math.min(1, this.arrived + dt / 1.6);
    const wanted = this.beat === 2 ? FLUORIDE_RING_RADII : RING_RADII;
    let moved = false;
    for (let r = 0; r < this.radii.length; r++) {
      const next = this.radii[r] + (wanted[r] - this.radii[r]) * step;
      if (Math.abs(next - this.radii[r]) > 0.001) moved = true;
      this.radii[r] = next;
    }
    if (moved) this.drawTracks();
    this.locked += ((this.beat === 2 ? 1 : 0) - this.locked) * step;
    this.crystal.rotation.y = t * 0.3;
    this.crystal.rotation.z = Math.sin(t * 0.6) * 0.05;
    this.crystal.updateMatrix();

    let fluoride = 0;
    for (let i = 0; i < ENAMEL_ATOMS.length; i++) {
      this.ringPoint(i, t, this.at.position);
      if (ENAMEL_ATOMS[i].element === 'fluoride') {
        this.point.copy(this.seats[fluoride++]).applyMatrix4(this.crystal.matrix);
        this.at.position.lerp(this.point, this.locked);
      }
      this.at.scale.setScalar(this.arrived);
      this.at.updateMatrix();
      this.atoms.setMatrixAt(i, this.at.matrix);
      this.at.scale.setScalar(this.arrived * ATOM_RADIUS * 5);
      this.at.updateMatrix();
      this.halos.setMatrixAt(i, this.at.matrix);
    }
    this.atoms.instanceMatrix.needsUpdate = true;
    this.halos.instanceMatrix.needsUpdate = true;
  }

  /** Atoms gather again the next time the story opens. */
  restart(): void {
    this.arrived = 0;
  }

  /**
   * The size that makes the crystal `CRYSTAL_SHARE` of the picture's height, smaller if the atoms would be cut or the
   * free band, `band01` of the picture's height, is too low for it.
   */
  static fitScale(viewHeight: number, aspect: number, band01 = 1): number {
    const tall = (Math.min(CRYSTAL_SHARE, BAND_SHARE * band01) * viewHeight) / CRYSTAL_HEIGHT;
    const wide = (WIDTH_SHARE * viewHeight * aspect) / 2 / (RING_RADII[2] + ATOM_RADIUS);
    return Math.min(tall, wide);
  }
}
