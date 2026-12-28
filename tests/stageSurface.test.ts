import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { hazeStart } from '../src/engine/render/OralLighting';
import { EnamelBiophysicsMaterial } from '../src/engine/render/EnamelBiophysicsMaterial';
import * as modelFetch from '../src/engine/render/models/modelFetch';
import { createStageSurface, loadStageFilm, setStageSky, shadowsInView, stageSurfaceShader, stageSurfaceVertex, STAGE_SURFACE_EDITS } from '../src/engine/render/stageSurface';

describe('the city stage\'s cheaper surface shader', () => {
  const shared = new EnamelBiophysicsMaterial().material;

  it('finds every line it changes in the shared shader, once', () => {
    for (const [from] of STAGE_SURFACE_EDITS) expect(shared.fragmentShader.split(from).length - 1, from).toBe(1);
    const text = stageSurfaceShader(shared.fragmentShader);
    expect(text).not.toBeNull();
    expect(text).not.toContain('uniform float uDiveLook');
    const braces = (s: string) => [s.split('{').length, s.split('}').length, s.split('(').length, s.split(')').length];
    const [open, close, left, right] = braces(text as string);
    expect(open).toBe(close);
    expect(left).toBe(right);
  });

  it('keeps the projected HYDRA-II silhouette identical on Metal and WebGL', () => {
    const metal = readFileSync('native-apple/MouthLifeApp/Render/EnamelShaders.swift', 'utf8');
    const pixel = stageSurfaceShader(shared.fragmentShader)!;
    const strokes = (text: string) => {
      const block = text.match(/float hydraStroke\([\s\S]*?return mix\(mark, enamel,[^;]+;/)?.[0];
      expect(block).toBeDefined();
      return block!.replace(/float([23])\b/g, 'vec$1').replace(/\s+/g, ' ');
    };
    expect(strokes(pixel)).toBe(strokes(metal));
    expect(pixel).toContain('if (crownSide && uHydraCenter.x > 0.0');
    expect(metal).toContain('!mouth && !rim && toothId >= 0.0');
  });

  it('lights surviving Vault glass on both flat floors from the same unwarped cell sample', () => {
    const pixel = stageSurfaceShader(shared.fragmentShader)!;
    const metal = readFileSync('native-apple/MouthLifeApp/Render/EnamelShaders.swift', 'utf8');
    const edge = (s: string) => s.match(/vaultEdge\([^}]+}/)?.[0].replace(/float3/g, 'vec3').replace(/\s+/g, ' ');
    expect(edge(pixel)).toBeDefined();
    expect(edge(pixel)).toBe(edge(metal));
    for (const text of [pixel, metal]) {
      expect(text).toContain('1.0 - smoothstep(4.0, 5.2, distance(');
      expect(text).toContain('bVal = mix(bVal, surf.b, vaultFocus)');
      expect(text).toContain('if (vaultFocus > 0.0 && surf.b > 0.0)');
      expect(text).toContain('mix(baseColor, vaultEdge(baseColor, surf.b), vaultFocus)');
    }
    expect(pixel).toContain('uVaultRim.z > 0.0 && !rim && !crownSide');
    expect(metal).toContain('vaultRim.z > 0.0 && stageFloor');
    expect(shared.fragmentShader).not.toContain('vaultEdge');
  });

  it('declares every value its edits bring before anything reads it', () => {
    const text = stageSurfaceShader(shared.fragmentShader) as string;
    const main = text.slice(text.indexOf('void main()')).replace(/\/\/.*$/gm, '');
    const brought = new Set<string>();
    for (const [from, to] of STAGE_SURFACE_EDITS) {
      for (const [, name] of to.matchAll(/^ *(?:float|bool|vec2|vec3|mat2) (\w+) =/gm)) if (!new RegExp(`\\b${name} =`).test(from)) brought.add(name);
    }
    expect([...brought]).toEqual(expect.arrayContaining(['film', 'filmOn', 'filmGround', 'polish', 'polishTilt', 'perikFine']));
    for (const name of brought) {
      const first = main.search(new RegExp(`\\b${name}\\b(?!\\()`));
      const declared = main.search(new RegExp(`\\b(?:float|bool|vec2|vec3|mat2) ${name}\\b`));
      expect(main.slice(declared, first + name.length), name).toMatch(new RegExp(`^(?:float|bool|vec2|vec3|mat2) ${name}$`));
    }
  });

  it('works out ultra\'s slow noises at the floor\'s corners, never at a pixel', () => {
    const vertex = stageSurfaceVertex(shared.vertexShader) as string;
    const pixel = stageSurfaceShader(shared.fragmentShader) as string;
    for (const text of [vertex, pixel]) expect(text.split('varying vec3 vStageWander;').length - 1).toBe(1);
    expect(vertex).toMatch(/vStageWander = uDetail > 1\s+\? vec3\(stageNoise/);
    expect(vertex.split('{').length).toBe(vertex.split('}').length);
    expect(pixel).toContain('vStageWander.xy');
    expect(pixel).toContain('vStageWander.z');
    // the two noises that cost a phone the most
    expect(pixel).not.toContain('valueNoise(vWorldPos.xz * 1.3');
    expect(pixel).not.toContain('valueNoise(vWorldPos.xz * 0.23)');
    // the same noise as the shared shader's
    const body = (text: string, from: string, to: string) => text.slice(text.indexOf(from) + from.length, text.indexOf(to, text.indexOf(from)));
    expect(body(vertex, 'float stageHash(vec2 p) {', '}')).toBe(body(shared.fragmentShader, 'float hash21(vec2 p) {', '}'));
    expect(stageSurfaceVertex(shared.vertexShader.replace('* viewMatrix *', '*'))).toBeNull();
  });

  it('dyes a crown only where its plaque is drawn, at the collar', () => {
    const text = stageSurfaceShader(shared.fragmentShader) as string;
    expect(text).toMatch(/plaqueMask \*= collar;/);
    expect(text).toMatch(/float dyeAmount = smoothstep\([^;]*rawPlaque\)[^;]*\* collar;/);
  });

  it('gives way to the shared shader when a line it needs is gone', () => {
    const [from] = STAGE_SURFACE_EDITS[STAGE_SURFACE_EDITS.length - 1];
    expect(stageSurfaceShader(shared.fragmentShader.replace(from, ''))).toBeNull();
    expect(stageSurfaceShader(shared.fragmentShader + from)).toBeNull();
    const changed = shared.clone();
    changed.fragmentShader = 'void main() {}';
    expect(createStageSurface(changed)).toBeNull();
    const other = shared.clone();
    other.vertexShader = 'void main() {}';
    expect(createStageSurface(other)).toBeNull();
  });

  it('builds in only settings the stage really has', () => {
    // SceneManager on a stage: no companion override; uStageLook and uDiveLook on.
    const enamel = new EnamelBiophysicsMaterial();
    enamel.setCompanionOverride({ active: true, smoothness01: 0.5, fluorideGlow01: 0.3, activeQuadrant: 2 });
    enamel.setCompanionOverride({ active: false });
    enamel.setHighlightedTooth(null);
    const u = enamel.material.uniforms;
    expect([u.uGlobalSmoothnessOverride.value, u.uGlobalFluorideGlow.value, u.uActiveQuadrant.value, u.uHighlightedTooth.value]).toEqual([-1, 0, -1, -1]);
  });

  it('shares every live value with the shared material', () => {
    const stage = createStageSurface(shared) as THREE.ShaderMaterial;
    shared.uniforms.uTime.value = 12.5;
    expect(stage.uniforms.uTime.value).toBe(12.5);
    expect(stage.uniforms.uFoam.value).toBe(shared.uniforms.uFoam.value);
    expect(stage.defaultAttributeValues).toBe(shared.defaultAttributeValues);
    expect(stage.vertexColors).toBe(true);
  });
});

describe('the sky the cleared enamel mirrors', () => {
  const low = (material: THREE.ShaderMaterial) => (material.uniforms.uStageSkyLow.value as THREE.Color).getHex(THREE.LinearSRGBColorSpace);

  it('is each city\'s own, on a surface made before or after the city is set', () => {
    const shared = new EnamelBiophysicsMaterial().material;
    const before = createStageSurface(shared) as THREE.ShaderMaterial;
    const seen = ['toronto', 'new_orleans', 'tokyo', 'accra', 'orbit_aurora'].map((host) => {
      setStageSky(host, 0xcc6677);
      expect((before.uniforms.uStageGum.value as THREE.Color).getHex(THREE.LinearSRGBColorSpace)).toBe(0xcc6677);
      expect(low(before), host).toBe(low(createStageSurface(shared) as THREE.ShaderMaterial));
      // gold plaque under two pictures looked alight: only Accra's folds are shallower
      expect((before.uniforms.uStageFolds.value as number) < 1, host).toBe(host === 'accra');
      return low(before);
    });
    expect(new Set(seen).size).toBe(5);
  });
});

describe('the stage surface\'s two pictures', () => {
  it('turns each on by itself, so one that does not arrive leaves the other', async () => {
    const stage = createStageSurface(new EnamelBiophysicsMaterial().material) as THREE.ShaderMaterial;
    const film = new THREE.Texture();
    const fetching = vi.spyOn(modelFetch, 'fetchModelTexture').mockImplementation(async (url) => {
      if (url.includes('enamel_polish')) throw new Error('offline');
      return film;
    });
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await loadStageFilm(stage);
    expect(stage.uniforms.uStageFilm.value).toBe(film);
    expect((stage.uniforms.uStageFilmLook.value as THREE.Vector2).x).toBe(1);
    expect(stage.uniforms.uStagePolishOn.value).toBe(0);
    fetching.mockResolvedValue(film);
    await loadStageFilm(stage);
    expect(stage.uniforms.uStagePolishOn.value).toBe(1);
    expect(film.wrapS).toBe(THREE.RepeatWrapping);
    fetching.mockRestore();
    warned.mockRestore();
  });
});

describe('a stage picture that gets no answer', () => {
  it('does not hold the surface back, and is turned on when it comes, or freed if the surface has gone', async () => {
    vi.useFakeTimers();
    const fetching = vi.spyOn(modelFetch, 'fetchModelTexture');
    try {
      for (const gone of [false, true]) {
        const stage = createStageSurface(new EnamelBiophysicsMaterial().material) as THREE.ShaderMaterial;
        const polish = new THREE.Texture();
        const freed = vi.fn();
        polish.addEventListener('dispose', freed);
        let answer = (): void => undefined;
        fetching.mockImplementation((url) =>
          url.includes('enamel_polish') ? new Promise((resolve) => (answer = () => resolve(polish))) : Promise.resolve(new THREE.Texture())
        );
        let ready = false;
        void loadStageFilm(stage).then(() => (ready = true));
        await vi.advanceTimersByTimeAsync(modelFetch.OPTIONAL_PICTURE_MS - 100);
        expect(ready, 'a little patience').toBe(false);
        await vi.advanceTimersByTimeAsync(200);
        expect(ready).toBe(true);
        expect((stage.uniforms.uStageFilmLook.value as THREE.Vector2).x).toBe(1);
        expect(stage.uniforms.uStagePolishOn.value).toBe(0);
        if (gone) stage.dispose();
        answer();
        await vi.advanceTimersByTimeAsync(1);
        expect(stage.uniforms.uStagePolishOn.value).toBe(gone ? 0 : 1);
        expect(freed).toHaveBeenCalledTimes(gone ? 1 : 0);
      }
    } finally {
      fetching.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe('the soft shadows the camera can see', () => {
  const camera = new THREE.PerspectiveCamera(40, 0.5, 0.1, 200);
  camera.position.set(0, 12, 10);
  camera.lookAt(0, 0, 0);
  const out = Array.from({ length: 16 }, () => new THREE.Vector3(9, 9, 9));

  it('keeps those on screen, in order, and drops the rest and the empty ones', () => {
    const spots = [[0, 0, 1], [60, 0, 1], [1, -1, 0.6], [0, 0, 0], [0, 80, 1], [-1, 1, 0.8]].map(([x, z, r]) => new THREE.Vector3(x, z, r));
    const count = shadowsInView(spots, spots.length, camera, out);
    expect(count).toBe(3);
    expect(out.slice(0, count).map((v) => v.toArray())).toEqual([[0, 0, 1], [1, -1, 0.6], [-1, 1, 0.8]]);
  });

  it('never drops a spot that darkens ground in view', () => {
    // every spot whose edge, at any height the ground has, lands inside the picture
    const spot = new THREE.Vector3();
    const p = new THREE.Vector3();
    for (let x = -14; x <= 14; x += 1) {
      for (let z = -20; z <= 12; z += 1) {
        spot.set(x, z, 1);
        let lands = false;
        for (let a = 0; a < 8 && !lands; a++) {
          for (const y of [-2, 0, 2, 4]) {
            p.set(x + 0.1 + Math.cos((a * Math.PI) / 4), y, z + 0.24 + Math.sin((a * Math.PI) / 4)).project(camera);
            if (Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && Math.abs(p.z) < 1) lands = true;
          }
        }
        if (lands) expect(shadowsInView([spot], 1, camera, out), `${x} ${z}`).toBe(1);
      }
    }
  });
});

describe('the haze in the distance', () => {
  it('starts behind the middle of the stage on the score screen, and close to the ship while playing', () => {
    expect(hazeStart('report', 32)).toBeGreaterThan(32);
    expect(hazeStart('stage', 32)).toBe(16);
    expect(hazeStart('mouth', 32)).toBe(25);
    expect(hazeStart('mouth', 5)).toBe(14);
  });
});
