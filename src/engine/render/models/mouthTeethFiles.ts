import canineUrl from '../../../assets/models/teeth/canine.mlp?url&no-inline';
import canineStageUrl from '../../../assets/models/teeth/canine_stage.mlp?url&no-inline';
import incisorUrl from '../../../assets/models/teeth/incisor.mlp?url&no-inline';
import incisorStageUrl from '../../../assets/models/teeth/incisor_stage.mlp?url&no-inline';
import molarUrl from '../../../assets/models/teeth/molar.mlp?url&no-inline';
import molarStageUrl from '../../../assets/models/teeth/molar_stage.mlp?url&no-inline';
import premolarUrl from '../../../assets/models/teeth/premolar.mlp?url&no-inline';
import premolarStageUrl from '../../../assets/models/teeth/premolar_stage.mlp?url&no-inline';
import { fetchModelBytes } from './modelFetch';
import { decodeMesh } from './modelFile';
import type { ToothModelName, ToothModels } from './mouthTeeth';

// The teeth's files, apart from what is built with them: the VR edition shares that code and must not pack these.

const URLS: Readonly<Record<ToothModelName, string>> = { incisor: incisorUrl, canine: canineUrl, premolar: premolarUrl, molar: molarUrl };

/** The stage's light copies: some sixty stand round a board at once. */
const STAGE_URLS: Readonly<Record<ToothModelName, string>> = { incisor: incisorStageUrl, canine: canineStageUrl, premolar: premolarStageUrl, molar: molarStageUrl };

/** The four shapes, or null when a file is missing or unreadable. `stage` takes the light copies. */
export async function loadToothModels(stage = false): Promise<ToothModels | null> {
  try {
    const urls = stage ? STAGE_URLS : URLS;
    const names = Object.keys(urls) as ToothModelName[];
    const meshes = await Promise.all(names.map(async (n) => decodeMesh(new Uint8Array(await fetchModelBytes(urls[n])), n)));
    return new Map(names.map((n, i) => [n, meshes[i]]));
  } catch (error) {
    console.warn('models: the teeth could not be loaded; the built-up crowns are used', error);
    return null;
  }
}
