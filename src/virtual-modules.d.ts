/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "1" in a build made with `npm run build:test`: the test diary (src/engine/diagnostics/testDiary.ts). */
  readonly VITE_TEST_BUILD?: string;
  /** package.json's version, set in vite.config.ts. */
  readonly VITE_APP_VERSION?: string;
  /** Source commit embedded by Vite, if this bundle was built from a Git checkout. */
  readonly VITE_APP_REVISION?: string;
  /** "1" in the website build, which publishes the VR edition at `vr/` (scripts/build-pages.mjs); else "". */
  readonly VITE_VR_PAGE?: string;
}

declare module 'virtual:bundled-music' {
  /**
   * Bare file names found in native-apple/MouthLifeApp/Music when the app was built. The Vite
   * plugin in vite.config.ts serves that folder as `music/` in dev and copies it into `dist/`.
   */
  export const BUNDLED_MUSIC_FILES: readonly string[];
}
