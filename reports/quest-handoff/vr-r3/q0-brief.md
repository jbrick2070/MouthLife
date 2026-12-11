# Coding task: slice Q0, the Quest build skeleton

You are the coder for slice Q0 of MouthLife for Meta Quest. Work only in the git worktree
`/private/tmp/mouthlife-quest` (branch `quest`). Read `docs/quest-plan.md` (especially §3.2, §3.3,
§3.5 and the Q0 row of §4) and `AGENTS.md` first. Do not touch `native-apple/`, `android/`,
`windows/`, or any shipping web code under `src/` outside `src/quest/`, except the minimum in
`vite.config.ts`, `package.json`, `.gitignore` and tests listed below.

## Build

1. **`quest.html`** at the repo root: a minimal page (dark background, a `<canvas>`, the Enter VR
   and Passthrough buttons, a small status line) loading `src/quest/main.ts`. No web manifest, no
   service worker registration.
2. **`src/quest/main.ts`** plus small modules under `src/quest/` as you see fit:
   - A `THREE.WebGLRenderer` (WebGL2, antialias) with `renderer.xr.enabled = true`, driven by
     `renderer.setAnimationLoop` (not window rAF).
   - A placeholder made world: a starry sky (simple points or a gradient dome) and a table top, so a
     frame is visibly drawn in preview and in VR. No city yet (that is Q1).
   - A desktop preview camera when not presenting (a fixed view of the table; optional simple
     orbit by mouse).
   - Feature-detect `navigator.xr.isSessionSupported('immersive-vr')` and `('immersive-ar')`. Show
     each button only when supported. Request the session from the click (a user gesture), with
     `optionalFeatures` suitable for Quest (`local-floor`, `hand-tracking`), handle rejection, and
     show a short status message. On `end`, return to the preview cleanly. For `immersive-ar`, use a
     transparent clear colour and hide the sky.
   - Expose a small read-only test hook **only in dev and test builds** (pattern:
     `import.meta.env.DEV || import.meta.env.VITE_TEST_BUILD`), e.g. `window.__MOUTHLIFE_QUEST__`
     with `{ frames, xrFrames, presenting, lastError }`, so the browser script can observe frames.
3. **`vite.config.ts`**: in `mode === 'quest'` (and a `quest-dev` path for the dev server if
   needed): `build.rollupOptions.input = quest.html`, `build.outDir = 'dist-quest'`,
   `publicDir = 'public-quest'`, keep the bundled-music plugin and the version/revision defines.
   Other modes must behave exactly as today.
4. **`public-quest/`**: create it with a `.gitkeep` (or a tiny placeholder icon), nothing from
   `public/`.
5. **`package.json` scripts**: `dev:quest` (vite dev server opening `/quest.html`) and
   `build:quest` (`tsc --noEmit && vite build --mode quest`). **IWER**: add `"iwer": "2.8.0"`
   (exact) to devDependencies. Import it only from the dev entry path (dynamic import guarded by
   `import.meta.env.DEV` and an opt-in query like `?iwer=1`) and from the browser script, so it can
   never reach `dist-quest/`. Run `npm install` to update the lockfile.
6. **`.gitignore`**: add `dist-quest/`.

## Tests (vitest, part of `npm test`)

- `tests/questIsolation.test.ts`:
  - walks static and dynamic imports from `src/main.ts` (resolve relative specifiers, follow
    `.ts`), and fails if any reaches `src/quest/`;
  - checks `vite.config.ts` resolves the quest mode to input `quest.html`, outDir `dist-quest`,
    publicDir `public-quest` (import the config function and call it with `{ mode: 'quest' }`, and
    with the default mode to confirm it is unchanged: no input override, outDir default, publicDir
    default).
- Unit tests for any pure helper you write (e.g. session-support → button state).

## Browser script (not part of `npm test`)

`scripts/quest/smoke.mjs`, using `loadPlaywright()` from `scripts/ms-store/browser.mjs`
(`PLAYWRIGHT_DIR=/private/tmp/pw` has playwright 1.65.1 and Chromium installed). It:
1. builds nothing itself; it starts `vite` dev for `quest.html` on a free port (or serves
   `dist-quest/` with `vite preview` when passed `--dist`);
2. opens the page in headless Chromium with software WebGL (`--use-angle=swiftshader` or
   `--enable-unsafe-swiftshader`), fails on any console error or page error;
3. waits until the hook shows preview frames > 10;
4. with `?iwer=1` in dev: IWER installs an emulated Quest 3; click Enter VR, wait for
   `xrFrames > 10` and `presenting === true`, end the session through the hook or IWER, and confirm
   preview frames resume;
5. with `--dist`: checks the built page loads and renders, and that no file in `dist-quest/`
   contains the string `iwer` (case-insensitive) or a `sw.js` / `manifest.webmanifest`.
Print a short PASS/FAIL report and exit non-zero on failure.

## Exit (all must hold; run them yourself and paste the output in your report)

- `npx tsc --noEmit` clean.
- `npm test`: all tests pass (baseline was 4,249 passed, 1 skipped) plus your new ones.
- `npm run build`: succeeds; `dist/` file list identical to before (compare against
  `/private/tmp/claude-501/-Users-jab-MouthLife/11062a83-a16b-46ec-b95b-96a83a3e219d/scratchpad/vr-r3/web-dist-baseline.txt`,
  file names only: the JS hash changes because the embedded revision changes).
- `npm run build:quest`: succeeds into `dist-quest/`; `dist/` not touched by it.
- `PLAYWRIGHT_DIR=/private/tmp/pw node scripts/quest/smoke.mjs` and `... --dist` both PASS.

## Rules

- All-ages wording in any user-facing text; no four-point sparkle shapes; nothing leaves the device
  (no network calls, analytics or external URLs in the Quest page).
- Small, readable code with brief comments where intent is not obvious, matching the repo's style.
- Commit on branch `quest` in small logical commits, each message ending with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push. Do not merge.
- If IWER 2.8.0 cannot do what step 4 needs, say exactly what failed and fall back to a minimal
  hand-written `navigator.xr` stub in the script only; do not upgrade IWER without saying so.

Report: files changed, commands run with their output (trimmed), anything you could not do, and
any deviation from this brief.
