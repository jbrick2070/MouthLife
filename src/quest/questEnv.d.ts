// Quest-only Vite environment types (kept out of the shared src/virtual-modules.d.ts).

interface ImportMetaEnv {
  /**
   * JSON `{ baseUrl, files }` populated by vite.config.ts only when `MOUTHLIFE_VR_PAGE=1`
   * builds the published website's `vr/` page beside `music/`. Empty string in every other build.
   */
  readonly QUEST_STREAM_MUSIC?: string;
}
