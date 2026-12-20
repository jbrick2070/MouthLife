// G1.2: the cab's paint job. Three matcaps painted in code (gloss paint, satin metal, rubber) replace
// the Lambert shell: a soft sky-blue top light, a warm rim from the street below and a highlight that
// slides as the head moves, with no light loop (cheaper than Lambert on the 3S, and the cab no longer
// depends on the room's lights). Each part keeps its HYDRA-1 colour as the material colour (or as vertex
// colours once the shell is merged), and one shared tint moves every matcap 15% toward the city's key
// colour, so the cab picks up the city's mood without reflections.
//
// The matcaps are DataTextures built from plain arithmetic, so they are the same in a test and on the
// headset. One CabPaint owns the three textures, the shared tint and every material it hands out, and
// disposes each exactly once.

import * as THREE from 'three';
import { TUNING } from '../tuning';
import { cabReliefUniforms } from './cabRelief';

export type MatcapKind = 'gloss' | 'satin' | 'rubber';

/** How far each matcap is moved toward the city's key colour. */
export const PAINT_TINT_MIX = 0.15;
/** The matcaps' size (pixels a side). */
export const MATCAP_PX = 128;
/** The Lambert self-glow each kind of part had before the paint job (kept for the smoke's calibration). */
export const LAMBERT_GLOW: Record<MatcapKind, number> = { gloss: 0.18, satin: 0.35, rubber: 0.25 };

interface MatcapLook {
  /** Light from above (linear 0..1, multiplied by the part's colour): sky-blue key, its strength, the shadow floor. */
  key: [number, number, number];
  keyStrength: number;
  floor: number;
  /** The warm rim from the street below. */
  rim: [number, number, number];
  rimStrength: number;
  /** The white highlight (added over the colour, in the alpha channel): its sharpness and peak. */
  shininess: number;
  spec: number;
  /** Satin's soft bands round the rim (metal), 0 for none. */
  bands: number;
}

const LOOKS: Record<MatcapKind, MatcapLook> = {
  gloss: { key: [0.86, 0.94, 1], keyStrength: 0.95, floor: 0.22, rim: [1, 0.74, 0.46], rimStrength: 0.55, shininess: 60, spec: 0.85, bands: 0 },
  satin: { key: [0.9, 0.96, 1], keyStrength: 0.9, floor: 0.3, rim: [1, 0.8, 0.55], rimStrength: 0.45, shininess: 14, spec: 0.55, bands: 0.18 },
  rubber: { key: [0.82, 0.88, 0.96], keyStrength: 0.55, floor: 0.35, rim: [1, 0.78, 0.6], rimStrength: 0.25, shininess: 5, spec: 0.12, bands: 0 },
};

const KEY_DIR = new THREE.Vector3(-0.35, 0.8, 0.5).normalize();
const HALF_DIR = new THREE.Vector3(-0.38, 0.5, 0.78).normalize();

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/**
 * One matcap as RGBA bytes, `px` a side: rgb the light that multiplies the part's colour (sRGB), alpha
 * the white highlight that is added over it (linear). Outside the unit disc it repeats the rim.
 */
export function matcapPixels(kind: MatcapKind, px = MATCAP_PX): Uint8Array {
  const L = LOOKS[kind];
  const out = new Uint8Array(px * px * 4);
  const n = new THREE.Vector3();
  const c = new THREE.Color();
  for (let j = 0; j < px; j++) {
    for (let i = 0; i < px; i++) {
      // The view-space normal this texel stands for (row 0 is the bottom: v grows upward in three's uv).
      let x = ((i + 0.5) / px) * 2 - 1;
      let y = ((j + 0.5) / px) * 2 - 1;
      const r = Math.hypot(x, y);
      if (r > 0.999) {
        x /= r / 0.999;
        y /= r / 0.999;
      }
      n.set(x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y)));
      const lambert = clamp01(n.dot(KEY_DIR));
      let light = L.floor + (1 - L.floor) * L.keyStrength * lambert;
      if (L.bands > 0) light *= 1 - L.bands * 0.5 * (1 + Math.cos(Math.hypot(x, y) * 9.5));
      const rimAmount = L.rimStrength * Math.pow(1 - n.z, 1.6) * smooth(0.25, -0.9, y);
      const lr = clamp01(light * L.key[0] + rimAmount * L.rim[0]);
      const lg = clamp01(light * L.key[1] + rimAmount * L.rim[1]);
      const lb = clamp01(light * L.key[2] + rimAmount * L.rim[2]);
      c.setRGB(lr, lg, lb, THREE.LinearSRGBColorSpace);
      const s = L.spec * Math.pow(clamp01(n.dot(HALF_DIR)), L.shininess);
      const k = (j * px + i) * 4;
      // Stored as sRGB (the texture is decoded on read), so the gradient keeps its steps in the dark.
      out[k] = Math.round(clamp01(srgb(c.r)) * 255);
      out[k + 1] = Math.round(clamp01(srgb(c.g)) * 255);
      out[k + 2] = Math.round(clamp01(srgb(c.b)) * 255);
      out[k + 3] = Math.round(clamp01(s) * 255);
    }
  }
  return out;
}

function srgb(v: number): number {
  return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

/** A matcap texture from pixels (sRGB colour, linear highlight in alpha, linear filtering, mipmapped). */
export function matcapTexture(pixels: Uint8Array, px = MATCAP_PX): THREE.DataTexture {
  const t = new THREE.DataTexture(pixels, px, px, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** A deliberately flat matcap (one grey, no highlight): the smoke's paint check must fail with it. */
export function flatMatcapPixels(px = MATCAP_PX): Uint8Array {
  const out = new Uint8Array(px * px * 4);
  for (let k = 0; k < out.length; k += 4) {
    out[k] = out[k + 1] = out[k + 2] = 170;
    out[k + 3] = 0;
  }
  return out;
}

/** The city's key colour as a tint: its hue at full value (a dark horizon still gives a clear hue). */
export function paintTint(hex: number, out = new THREE.Color()): THREE.Color {
  out.setHex(hex);
  const m = Math.max(out.r, out.g, out.b);
  if (m < 1e-4) return out.setRGB(1, 1, 1);
  return out.multiplyScalar(1 / m);
}

/** Where the matcap normal maps finish (MeshMatcapMaterial's fragment shader, r174). */
export const MATCAP_NORMAL_ANCHOR = '#include <normal_fragment_maps>';
/** Where the matcap is mixed and the highlight added (MeshMatcapMaterial's fragment shader, r174). */
export const MATCAP_ANCHOR = 'vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;';
const MATCAP_VERT_BEGIN_ANCHOR = '#include <begin_vertex>';
const MATCAP_VERT_DECL = /* glsl */ `varying vec3 vQuestObjPos;
varying vec3 vQuestObjNor;
void main() {`;
const MATCAP_VERT_OBJ = /* glsl */ `#include <begin_vertex>
	vQuestObjPos = position;
	vQuestObjNor = normal;`;
const MATCAP_FRAG_DECL = /* glsl */ `uniform vec3 uQuestTint;
uniform float uQuestTintMix;
uniform sampler2D uQuestCabRelief;
uniform vec3 uQuestCabReliefLook;
varying vec3 vQuestObjPos;
varying vec3 vQuestObjNor;
void main() {`;
const MATCAP_NORMAL_PATCH = /* glsl */ `#include <normal_fragment_maps>
	float qRelStr = uQuestCabReliefLook.x * uQuestCabReliefLook.z;
	if ( qRelStr > 0.001 ) {
		vec3 qAbs = abs( vQuestObjNor );
		vec2 qUv = qAbs.y >= qAbs.x && qAbs.y >= qAbs.z ? vQuestObjPos.xz : ( qAbs.x >= qAbs.z ? vQuestObjPos.zy : vQuestObjPos.xy );
		qUv *= uQuestCabReliefLook.y;
		float qH = textureGrad( uQuestCabRelief, qUv, dFdx( qUv ), dFdy( qUv ) ).b * ( 0.45 * qRelStr );
		vec3 qDxPos = dFdx( - vViewPosition );
		vec3 qDyPos = dFdy( - vViewPosition );
		float qLx = length( qDxPos );
		float qLy = length( qDyPos );
		float qDhx = dFdx( qH );
		float qDhy = dFdy( qH );
		if ( qLx > 1e-6 && qLy > 1e-6 ) {
			vec3 qSigmaX = qDxPos / qLx;
			vec3 qSigmaY = qDyPos / qLy;
			vec3 qR1 = cross( qSigmaY, normal );
			vec3 qR2 = cross( normal, qSigmaX );
			float qDet = dot( qSigmaX, qR1 );
			if ( abs( qDet ) > 1e-5 ) {
				vec3 qGrad = sign( qDet ) * ( qDhx * qR1 + qDhy * qR2 );
				float qLim = abs( qDet ) * 0.35;
				float qGm = length( qGrad );
				if ( qGm > qLim ) qGrad *= qLim / qGm;
				normal = normalize( abs( qDet ) * normal - qGrad );
			}
		}
	}`;
const MATCAP_PATCH = /* glsl */ `vec3 questMatcap = mix( matcapColor.rgb, uQuestTint * max( max( matcapColor.r, matcapColor.g ), matcapColor.b ), uQuestTintMix );
	vec3 outgoingLight = diffuseColor.rgb * questMatcap + vec3( matcapColor.a );`;

const NO_RELIEF_LOOK: THREE.IUniform<THREE.Vector3> = { value: new THREE.Vector3(0, 1, 0) };

/** The tint, highlight, and optional triplanar micro-relief patch on one matcap material (cache key: quest-cab-paint-2). */
export function patchMatcap(
  material: THREE.MeshMatcapMaterial,
  tint: THREE.IUniform<THREE.Color>,
  mix: THREE.IUniform<number>,
  reliefLook: THREE.IUniform<THREE.Vector3> = NO_RELIEF_LOOK,
): void {
  material.onBeforeCompile = (shader) => {
    if (!shader.vertexShader.includes(MATCAP_VERT_BEGIN_ANCHOR)) throw new Error('cab paint: the matcap vertex begin anchor moved');
    if (!shader.fragmentShader.includes(MATCAP_NORMAL_ANCHOR)) throw new Error('cab paint: the matcap normal anchor moved');
    if (!shader.fragmentShader.includes(MATCAP_ANCHOR)) throw new Error('cab paint: the matcap shader anchor moved');
    shader.uniforms.uQuestTint = tint;
    shader.uniforms.uQuestTintMix = mix;
    shader.uniforms.uQuestCabRelief = cabReliefUniforms.uQuestCabRelief;
    shader.uniforms.uQuestCabReliefLook = reliefLook;
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', MATCAP_VERT_DECL)
      .replace(MATCAP_VERT_BEGIN_ANCHOR, MATCAP_VERT_OBJ);
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', MATCAP_FRAG_DECL)
      .replace(MATCAP_NORMAL_ANCHOR, MATCAP_NORMAL_PATCH)
      .replace(MATCAP_ANCHOR, MATCAP_PATCH);
  };
  material.customProgramCacheKey = () => 'quest-cab-paint-2';
}

function reliefStrengthFor(kind: MatcapKind): number {
  return kind === 'gloss' ? TUNING.cabReliefGloss.value : kind === 'satin' ? TUNING.cabReliefSatin.value : TUNING.cabReliefRubber.value;
}

/** The cab's paint: three matcaps, the shared tint, and every material made from them (one owner). */
export class CabPaint {
  readonly matcaps: Record<MatcapKind, THREE.DataTexture>;
  /** The city's key colour as a tint (shared by every material), and how far it moves each matcap. */
  readonly tint: THREE.IUniform<THREE.Color> = { value: new THREE.Color(1, 1, 1) };
  readonly tintMix: THREE.IUniform<number> = { value: PAINT_TINT_MIX };
  private readonly made: THREE.Material[] = [];
  private readonly reliefEntries: Array<{ kind: MatcapKind; enabled: boolean; look: THREE.IUniform<THREE.Vector3> }> = [];
  private reliefEnabled = true;
  private disposed = false;

  constructor() {
    this.matcaps = {
      gloss: matcapTexture(matcapPixels('gloss')),
      satin: matcapTexture(matcapPixels('satin')),
      rubber: matcapTexture(matcapPixels('rubber')),
    };
  }

  /** A painted material of one kind in one colour (white with vertex colours, for merged parts). */
  material(kind: MatcapKind, color: number, opts: { vertexColors?: boolean; map?: THREE.Texture | null; relief?: boolean } = {}): THREE.MeshMatcapMaterial {
    const m = new THREE.MeshMatcapMaterial({ matcap: this.matcaps[kind], color, vertexColors: opts.vertexColors ?? false, map: opts.map ?? null });
    m.name = `cab-paint-${kind}`;
    const enabled = opts.relief ?? true;
    const invTile = 1 / Math.max(0.01, TUNING.cabReliefTileM.value);
    const loaded = this.reliefEnabled && enabled ? cabReliefUniforms.uQuestCabReliefLoaded.value : 0;
    const look: THREE.IUniform<THREE.Vector3> = { value: new THREE.Vector3(enabled ? reliefStrengthFor(kind) : 0, invTile, loaded) };
    this.reliefEntries.push({ kind, enabled, look });
    patchMatcap(m, this.tint, this.tintMix, look);
    this.made.push(m);
    return m;
  }

  /** Refreshes every painted material's micro-relief uniforms (after the tile loads or tuning changes). */
  syncRelief(forceOff = false): void {
    this.reliefEnabled = !forceOff;
    const invTile = 1 / Math.max(0.01, TUNING.cabReliefTileM.value);
    const loaded = this.reliefEnabled ? cabReliefUniforms.uQuestCabReliefLoaded.value : 0;
    for (let i = 0; i < this.reliefEntries.length; i++) {
      const e = this.reliefEntries[i];
      e.look.value.set(e.enabled ? reliefStrengthFor(e.kind) : 0, invTile, e.enabled ? loaded : 0);
    }
  }

  /** Whether a material is one this paint made (and will dispose). */
  owns(m: THREE.Material): boolean {
    return this.made.includes(m);
  }

  /** Moves the paint toward a city's key colour (its sky at the horizon). */
  setCity(keyHex: number): void {
    paintTint(keyHex, this.tint.value);
  }

  /** Disposes the three matcaps and every material handed out, once. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const t of Object.values(this.matcaps)) t.dispose();
    for (const m of this.made) m.dispose();
  }
}
