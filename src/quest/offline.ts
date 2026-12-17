// The VR page's offline copy. The published build carries its own worker (offlineWorker.js, written as
// sw.js by vite.config.ts), which stores every file of the build on the first visit. The dev server has
// no worker, so nothing is registered there.

export type OfflineState = 'saving' | 'ready' | 'unavailable';

/** What the page says about playing without a connection. */
export const OFFLINE_TEXT: Readonly<Record<OfflineState, string>> = {
  saving: 'Saving the game for offline play…',
  ready: 'Ready to play offline.',
  unavailable: 'Offline play is not available in this browser. You can play while connected.',
};

/** The parts of `navigator.serviceWorker` used here. */
export interface WorkerHost {
  register(url: string): Promise<{ active: unknown; installing: WorkerLike | null; waiting: unknown }>;
}

interface WorkerLike {
  readonly state: string;
  addEventListener(type: 'statechange', listener: () => void): void;
}

/**
 * Registers the worker and reports each change. A build is ready once its worker has stored every
 * file; if a file could not be stored the browser drops the worker, and the page says so.
 */
export async function keepForOffline(host: WorkerHost | undefined, report: (state: OfflineState) => void): Promise<void> {
  if (!host) {
    report('unavailable');
    return;
  }
  try {
    const registration = await host.register('./sw.js');
    // An earlier visit already stored a build that starts; a newer one replaces it when it is complete.
    if (registration.active || registration.waiting) {
      report('ready');
      return;
    }
    const worker = registration.installing;
    if (!worker) {
      report('unavailable');
      return;
    }
    report('saving');
    const settle = () => {
      if (worker.state === 'installed' || worker.state === 'activating' || worker.state === 'activated') report('ready');
      else if (worker.state === 'redundant') report('unavailable');
    };
    worker.addEventListener('statechange', settle);
    settle();
  } catch {
    report('unavailable');
  }
}
