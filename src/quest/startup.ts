// The launch page stays usable without WebGL2 or a working game download. Both
// routes use the same Quest-only storage, grown-up question and confirmation timer.
import * as THREE from 'three';
import { EventBus } from '../engine/EventBus';
import type { SaveSystem } from '../engine/persistence/SaveSystem';
import { askGrownUp } from '../ui/parentGate';
import { loadComfortPrefs } from './comfortPrefs';
import { eraseQuestSave, QuestEraseSteps } from './eraseSave';
import { setVrLanguage, vrT } from './i18n/vrText';
import { loadQuestSave, pageStorage } from './save';

interface LaunchHooks {
  saves: SaveSystem;
  sessionActive: () => boolean;
  remount?: () => void;
  refreshSaveNotice: () => void;
  setStatus: (english: string) => void;
}

export function questSaveNotice(saves: SaveSystem, failed: boolean): string | null {
  if (saves.isPersistenceSuspended()) {
    return saves.getLoadOutcome() === 'unavailable' ? 'Progress will not be saved.' : 'Update MouthLife to save progress.';
  }
  return failed ? 'Progress will not be saved.' : null;
}

function askQuestGrownUp(onPass: () => void): void {
  askGrownUp(onPass);
  const gate = document.querySelector('.parent-gate');
  if (!gate) return;
  const title = vrT('For grown-ups');
  gate.setAttribute('aria-label', title);
  const heading = gate.firstElementChild?.firstElementChild;
  if (heading) heading.textContent = title;
  const close = gate.querySelector('[data-close]');
  if (close) close.textContent = vrT('Not Now');
}

/** Bind the same page controls on both paths. Disarm when leaving Options or entering XR. */
export function bindQuestControls(hooks: LaunchHooks) {
  const optionsBtn = document.getElementById('quest-options');
  const settingsPanel = document.getElementById('quest-settings');
  const eraseBtn = document.getElementById('quest-erase') as HTMLButtonElement | null;
  function setOptionsOpen(open: boolean): void {
    if (!open) eraseSteps.putBack();
    if (settingsPanel) settingsPanel.hidden = !open;
    optionsBtn?.setAttribute('aria-expanded', String(open));
  }
  function syncEraseControl(): void {
    if (eraseBtn) eraseBtn.textContent = vrT(eraseSteps.label());
  }
  function remountAfterErase(): void {
    eraseSteps.putBack();
    hooks.remount?.();
    hooks.refreshSaveNotice();
  }
  const eraseSteps = new QuestEraseSteps({
    askGrownUp: (onPass) => askQuestGrownUp(() => {
      if (!hooks.sessionActive() && !settingsPanel?.hidden) onPass();
    }),
    erase: () => {
      if (hooks.sessionActive()) return;
      if (!eraseQuestSave(hooks.saves, Date.now(), pageStorage())) {
        hooks.refreshSaveNotice();
        hooks.setStatus('The save could not be erased. Try again when storage is available.');
        return;
      }
      remountAfterErase();
      hooks.setStatus('Save erased.');
    },
    onLabelChanged: syncEraseControl,
  });
  optionsBtn?.addEventListener('click', () => setOptionsOpen(Boolean(settingsPanel?.hidden)));
  eraseBtn?.addEventListener('click', () => {
    if (!hooks.sessionActive() && !settingsPanel?.hidden) eraseSteps.tap();
  });
  syncEraseControl();
  return { setOptionsOpen, eraseBtn, eraseSteps, syncEraseControl, remountAfterErase };
}

function showRecovery(message: string): void {
  const retry = document.getElementById('quest-enter-vr') as HTMLButtonElement;
  const status = document.getElementById('quest-status')!;
  const saveStatus = document.getElementById('quest-save-status')!;
  const options = document.getElementById('quest-options')!;
  const erase = document.getElementById('quest-erase')!;
  const settings = document.getElementById('quest-settings')!;
  // Remove the unavailable controls from both keyboard navigation and layout.
  settings.replaceChildren(erase);
  document.getElementById('quest-canvas')?.remove();
  retry.hidden = false;
  retry.disabled = false;
  retry.addEventListener('click', () => window.location.reload());

  let failed = false;
  const saves = loadQuestSave(new EventBus(), pageStorage(), Date.now(), (stored) => { failed = !stored; });
  function refreshSaveNotice(): void {
    const notice = questSaveNotice(saves, failed);
    saveStatus.textContent = notice ? vrT(notice) : '';
    saveStatus.hidden = notice === null;
  }
  const controls = bindQuestControls({
    saves,
    sessionActive: () => false,
    refreshSaveNotice,
    setStatus: (english) => {
      message = english;
      status.textContent = vrT(message);
    },
  });

  function refresh(): void {
    retry.textContent = vrT('Try again');
    options.textContent = vrT('Options');
    status.textContent = vrT(message);
    controls.syncEraseControl();
    refreshSaveNotice();
  }
  const prefs = loadComfortPrefs();
  document.documentElement.dataset.highContrast = prefs.highContrast ? '1' : '0';
  document.documentElement.dataset.textSize = String(prefs.textSize);
  refresh();
  void setVrLanguage(prefs.language).then(refresh);
}

let renderer: THREE.WebGLRenderer | null = null;

/** Only the game module, loaded after successful graphics startup, needs the renderer. */
export function questRenderer(): THREE.WebGLRenderer {
  if (!renderer) throw new Error('WebGL2');
  return renderer;
}

function createRenderer(): THREE.WebGLRenderer {
  const canvas = document.getElementById('quest-canvas') as HTMLCanvasElement;
  // alpha: true so passthrough can clear to transparent. The preview clears opaque.
  return new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
}

export async function startQuest(loadGame: () => Promise<unknown>, create = createRenderer): Promise<void> {
  try {
    renderer = create();
  } catch {
    showRecovery('This browser cannot show 3D graphics.');
    return;
  }
  try {
    await loadGame();
  } catch (error) {
    renderer.dispose();
    renderer = null;
    console.error(error);
    showRecovery('Something went wrong. Try the button again.');
  }
}
