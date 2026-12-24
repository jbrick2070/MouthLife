// The launch page stays usable without WebGL2 or a working game download. Both
// routes use the same Quest-only storage, grown-up question and confirmation timer.
import * as THREE from 'three';
import { EventBus } from '../engine/EventBus';
import type { SaveSystem } from '../engine/persistence/SaveSystem';
import { withSaveWrite } from '../engine/persistence/saveWrite';
import { eraseIdOf } from '../engine/persistence/watchLocal';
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
  // Closing and reopening Options must not revive an earlier question or queued erase.
  let generation = 0;
  let pending = false;
  function cancelErase(): void {
    generation++;
    pending = false;
    eraseSteps.putBack();
  }
  function available(): boolean {
    return !hooks.sessionActive() && !settingsPanel?.hidden;
  }
  function setOptionsOpen(open: boolean): void {
    if (!open) cancelErase();
    if (settingsPanel) settingsPanel.hidden = !open;
    optionsBtn?.setAttribute('aria-expanded', String(open));
  }
  function syncEraseControl(): void {
    if (eraseBtn) eraseBtn.textContent = vrT(eraseSteps.label());
  }
  function remountAfterErase(): void {
    cancelErase();
    hooks.remount?.();
    hooks.refreshSaveNotice();
  }
  const eraseSteps = new QuestEraseSteps({
    askGrownUp: (onPass) => {
      const opened = generation;
      askQuestGrownUp(() => {
        if (opened === generation && available()) onPass();
      });
    },
    erase: () => {
      if (pending || !available()) return;
      const confirmed = generation;
      const lineage = eraseIdOf(hooks.saves.getSave());
      pending = true;
      type Result = 'erased' | 'replaced' | 'cancelled' | 'failed';
      const result = withSaveWrite<Result>(() => {
        if (confirmed !== generation || !available()) return 'cancelled';
        // Absorb a preceding mission's revision, but never erase a new save on an old confirmation.
        if (hooks.saves.currentEraseId() !== lineage) return 'replaced';
        const storage = pageStorage();
        return storage && eraseQuestSave(hooks.saves, Date.now(), storage) ? 'erased' : 'failed';
      }, () => 'failed');
      // Keep scene work outside the write lock, including the synchronous legacy path.
      function finish(outcome: Result): void {
        if (confirmed !== generation) return;
        pending = false;
        if (outcome === 'cancelled' || !available()) return;
        if (outcome === 'failed') {
          hooks.refreshSaveNotice();
          hooks.setStatus('The save could not be erased. Try again when storage is available.');
          return;
        }
        remountAfterErase();
        if (outcome === 'erased') hooks.setStatus('Save erased.');
      }
      if (typeof result === 'string') finish(result);
      else void result.then(finish, () => finish('failed'));
    },
    onLabelChanged: syncEraseControl,
  });
  optionsBtn?.addEventListener('click', () => setOptionsOpen(Boolean(settingsPanel?.hidden)));
  eraseBtn?.addEventListener('click', () => {
    if (!pending && available()) eraseSteps.tap();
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
