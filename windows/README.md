# MouthLife Windows QA installer

This internal x64 setup bundles the shared production web build in Electron and uses a complete, per-user NSIS installer. Setup can run offline. Install and first launch require a logged-in Windows desktop account. The QA package has its own version and unsigned executable. Windows signing and public release have separate acceptance.

## Build

Use Node 22.12 or newer. From the repository root, install the two lockfiles and run the protocol test.

```powershell
npm ci
npm ci --prefix windows
npm test --prefix windows
```

Get the Windows x64 Electron archive from the [pinned Electron release](https://github.com/electron/electron/releases/tag/v45.6.1). Pass its absolute path to the builder. On the first package build, electron-builder downloads the [pinned NSIS toolset](https://github.com/electron-userland/electron-builder-binaries/releases/tag/nsis%401.2.1) for the build host.

```powershell
npm run package:win --prefix windows -- "C:/absolute/path/electron-v45.6.1-win32-x64.zip"
```

The build checks the archive against SHA-256 `e7677a96d51a3c6f4eb6b3d9fc68600f50720e31b9d9ce2f5afab1bbe091348d`. The portable spike verified the upstream build attestation at tag `v45.6.1` against Electron commit `5be310e6f2e0fe786f6496fb7cfbf113f99c8139`. You can repeat the provenance verification with `gh attestation verify <archive> --repo electron/electron`.

Find the setup executable and `build-evidence.json` in `windows/.build/output`. The evidence includes the game source commit and working-tree state, QA and web versions, Electron hash, installer hash, and the packaged asset inventory. It records signing configuration. Confirm the installer, app and uninstaller's actual signature status on Windows with `Get-AuthenticodeSignature`.

## Installed app and saves

The Start menu entry and app are named **MouthLife Windows QA**. The stable Windows app ID is `org.mouthlife.plaque.windowsqa`. The app uses `app://mouthlife/index.html` and stores its Chromium profile under `%LOCALAPPDATA%\MouthLife Windows QA` outside the install directory. It serves local packaged assets and skips the browser service worker. The profile is separate from Edge, the installed PWA and the portable host test. Move progress with the existing ML2 Sync Code or JSON backup. Use normal keyboard paste into the Sync Code field. Use the existing backup action to choose a JSON save location.

An upgrade uses the same identity, origin and profile with an increased QA package version. Uninstall retains the QA profile and its `downloads` subdirectory. Stock NSIS can also leave a cached setup copy in a per-user installer cache. Track any remaining cache separately from user saves when checking uninstall.

## Physical Windows acceptance

1. Under an ordinary desktop user, check a clean offline install. Record executable and uninstaller signature status, elevation prompts, installed files and the Start menu entry. Launch from Start and verify Toronto renders using hardware WebGL. Check local music playback and seek. Record the app's startup and GPU evidence from `host-evidence.jsonl` in the QA profile.
2. Play with keyboard, pointer and the real Xbox. Use a synthetic QA save, quit, and relaunch while offline. Verify the save and settings. Export and import ML2 and JSON through normal in-app controls. Check that canceling the save dialog leaves no file behind. Exercise the existing parent gate before an authored external destination.
3. Build a second higher QA version and install it over the first. Check the shortcut, profile, save and settings after launch. Uninstall and check that app files and shortcuts are removed and the profile remains. Reinstall and verify the retained save.
