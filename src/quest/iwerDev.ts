// Development only: Meta's Immersive Web Emulation Runtime pretends to be a Quest 3 so a desktop
// browser can start a session. main.ts loads this module only from the dev server with `?iwer=1`,
// so it never reaches dist-quest/ (the smoke script checks).
//
// While a session runs, IWER lays its own view over the page (as a headset would hide it), so the
// smoke script ends the session through the emulated device, kept on window for that purpose.

import { metaQuest3, XRDevice } from 'iwer';

declare global {
  interface Window {
    __MOUTHLIFE_IWER__?: XRDevice;
  }
}

export function installEmulatedQuest(): XRDevice {
  const device = new XRDevice(metaQuest3);
  // Desktop Chromium already has a navigator.xr with no headset behind it; replace it.
  device.installRuntime({ forceInstall: true });
  // The headset starts at standing eye height, a step back from the table.
  device.position.set(0, 1.6, 0);
  window.__MOUTHLIFE_IWER__ = device;
  return device;
}
