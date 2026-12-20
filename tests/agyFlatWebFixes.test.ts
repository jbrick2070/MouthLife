import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function read(rel: string): string {
  return readFileSync(join(process.cwd(), rel), 'utf8');
}

describe('Whole-repo agy flat-web & shared fixes', () => {
  it('#17/#18: SceneManager guards warmObject, disposes stand geometry, and cancels dive on setMode', () => {
    const sm = read('src/engine/render/SceneManager.ts');
    expect(sm).toContain("warmObject(this.renderer, this.scene, this.camera, object, () => this.graphicsState === 'ready')");
    expect(sm).toContain('stand.geometry.dispose();');
    expect(sm).toContain('if (this.diveActive && !SceneManager.showsStage(mode))');
  });

  it('#19: SpriteModels cleans up partial loads and disposes reparented meshes directly', () => {
    const sp = read('src/engine/render/models/spriteModels.ts');
    expect(sp).toContain('const results = await Promise.allSettled([');
    expect(sp).toContain('const meshes: THREE.Mesh[] = [this.ship, this.core, this.germs, this.sugars, this.sugarRings, this.colonies];');
    expect(sp).not.toContain('this.group.traverse((node) => {');
  });

  it('#20/#31: cityStage and streetProps dispose on early exit and drawOnceOffScreen restores target in finally', () => {
    const cs = read('src/engine/render/models/cityStage.ts');
    expect(cs).toContain('} finally {\n    if (!completed) out.dispose();\n  }');
    expect(cs).toContain('renderer.setRenderTarget(before);\n        mesh.frustumCulled = wasCulled;');

    const sp = read('src/engine/render/models/streetProps.ts');
    expect(sp).toContain('if (landmark && !out.disposables.includes(landmark.picture)) landmark.picture.dispose();');
  });

  it('#21/#30: FinaleStardustGpu draws into 1x1 target on smokeTest and GlowStreaks uses count * 4 vertices', () => {
    const gpu = read('src/engine/render/FinaleStardustGpu.ts');
    expect(gpu).toContain('const dot = new THREE.WebGLRenderTarget(1, 1);');
    expect(gpu).toContain('this.renderer.render(scene, camera);');
    expect(gpu).toContain('dot.dispose();');

    const stage3d = read('src/engine/render/FinaleStage3D.ts');
    expect(stage3d).toContain('attr.addUpdateRange(0, Math.max(1, this.count * 4) * attr.itemSize);');
  });

  it('#22/#23: CityFinaleOverlay/SoundEngine respect pause/hidden and SaveSystem guards lineage on clamp', () => {
    const fo = read('src/ui/CityFinaleOverlay.ts');
    expect(fo).toContain('if (this.lead === 0 && this.pausedAtMs === null) this.soundtrack.begin();');
    expect(fo).toContain('if (this.lead > 0 && !this.soundtrack.begun && this.pausedAtMs === null && t >= 0) this.soundtrack.begin();');

    const se = read('src/engine/audio/SoundEngine.ts');
    expect(se).toContain('if (!this.hidden) {\n        this.ctx\n          .resume()');

    const ss = read('src/engine/persistence/SaveSystem.ts');
    expect(ss).toContain('const lineageBefore = eraseIdOf(this.currentSave);');
    expect(ss).toContain('if (this.generation === generationBefore && eraseIdOf(next) === lineageBefore)');
  });

  it('#47/#48: Duo releases held controls on detach/split change and rebuilds districts on language change', () => {
    const host = read('src/ui/duo/DuoScreenHost.ts');
    expect(host).toContain('this.stagePanel.releaseHeldControls();');
    const panel = read('src/ui/duo/DuoStagePanel.ts');
    expect(panel).toContain('const currentLang = uiTranslator.getLanguage();');
    expect(panel).toContain('this.renderedLanguage !== currentLang');
  });
});
