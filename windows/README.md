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

Find the setup executable and `build-evidence.json` in `windows/.build/output`. The evidence includes the game source commit, where that commit came from (`git` or `git-archive`) and the working-tree state, QA and web versions, Electron hash, installer hash, and the packaged asset inventory. A `git archive` copy has no working-tree state, so it records `null`. The evidence records signing configuration. Confirm the installer, app and uninstaller's actual signature status on Windows with `Get-AuthenticodeSignature`.

A Git checkout or a `git archive` copy of a commit both work, as for the MSIX build below. electron-builder keeps Electron's `resources/default_app.asar` and `version` file when it unpacks a supplied archive. The build removes them from `win-unpacked` in electron-builder's `afterPack` step, before the installer is made. It stops if `win-unpacked` still has them, a service worker or an NSIS helper.

On a Windows build host, electron-builder 26.18 runs the nsis 1.2.1 toolset through its `makensis.cmd` wrapper. `cmd.exe` breaks the quoted arguments, and makensis stops with `unterminated string parsing line at <command line>:36`. The build works around this itself. On Windows, unless you already set `ELECTRON_BUILDER_NSIS_DIR`, it asks electron-builder's own toolset lookup for the nsis 1.2.1 toolset. That lookup uses electron-builder's cache, and on first use it downloads the toolset and checks its SHA-256. The build checks that the toolset's `windows\Bin\makensis.exe` exists. It then sets `ELECTRON_BUILDER_NSIS_DIR` to the toolset's `windows` folder while electron-builder runs, so electron-builder runs `makensis.exe` directly. The build log names the folder. If `makensis.exe` is missing, the build stops and names the path. Delete that toolset folder so electron-builder downloads it again, or set `ELECTRON_BUILDER_NSIS_DIR` yourself to a folder that has `Bin\makensis.exe`. macOS and Linux builds do not change the variable.

This build has run on the Windows test PC from a `git archive` copy with Git off `PATH` and without `ELECTRON_BUILDER_NSIS_DIR` set. The installer was not run. The build set the variable for that build only, and it exited with code 0. `win-unpacked` held 134 files, without `default_app.asar` or `version`. The setup executable and the app are named **MouthLife Windows QA**, version 0.1.2, and both are unsigned. The evidence and the web bundle named the archived commit. With an empty electron-builder cache, the same lookup downloaded the toolset and found `makensis.exe`. An earlier run that set the variable by hand gave the same 134 files, apart from the web bundle that names the commit. In that run, the installer's stored app archive held the same files as `win-unpacked`. The same build call without the cleanup left those two files, and every other file matched in path, size and SHA-256.

The QA package is now version 0.1.3, so the new build installs over 0.1.2 in the upgrade check. The name, app ID, install scope and profile are unchanged. On 2026-12-05 it was built on the Windows test PC from a `git archive` copy of `e19be2a`, again with Git off `PATH`. The installer was not run. `npm test --prefix windows` passed 43 of 44 tests, and the one skipped test needs a Git checkout. `package:win` exited with code 0. `win-unpacked` held 134 files, without `default_app.asar` or `version`. Compared with the 0.1.2 build, only four files changed: the hashed web bundle has a new name, `index.html` names it, and the app executable and `app.asar` carry the new version. Every other file matched in path, size and SHA-256. The setup executable `MouthLife-Windows-QA-Setup-0.1.3-x64.exe` and the app are named **MouthLife Windows QA**, version 0.1.3. Both are unsigned. The setup SHA-256 is `24a71cfb2d1eb1c6870109c9b8d21cf4035ec1956107648ec8dd7e4a1c8a9f2c`. The packed web build has the 1.1.0 controls: the remap capture hint, the How to Play keyboard help and the controls storage key are all in the bundle that names the commit.

## Installed app and saves

The Start menu entry and app are named **MouthLife Windows QA**. The stable Windows app ID is `org.mouthlife.plaque.windowsqa`. The app uses `app://mouthlife/index.html` and stores its Chromium profile under `%LOCALAPPDATA%\MouthLife Windows QA` outside the install directory. It serves local packaged assets and skips the browser service worker. The profile is separate from Edge, the installed PWA and the portable host test. Move progress with the existing ML2 Sync Code or JSON backup. Use normal keyboard paste into the Sync Code field. Use the existing backup action to choose a JSON save location.

An upgrade uses the same identity, origin and profile with an increased QA package version. Uninstall retains the QA profile and its `downloads` subdirectory. Stock NSIS can also leave a cached setup copy in a per-user installer cache. Track any remaining cache separately from user saves when checking uninstall.

## Physical Windows acceptance

1. Under an ordinary desktop user, check a clean offline install. Record executable and uninstaller signature status, elevation prompts, installed files and the Start menu entry. Launch from Start and verify Toronto renders using hardware WebGL. Check local music playback and seek. Record the app's startup and GPU evidence from `host-evidence.jsonl` in the QA profile.
2. Play with keyboard, pointer and the real Xbox. Use a synthetic QA save, quit, and relaunch while offline. Verify the save and settings. Export and import ML2 and JSON through normal in-app controls. Check that canceling the save dialog leaves no file behind. Exercise the existing parent gate before an authored external destination.
3. Build a second higher QA version and install it over the first. Check the shortcut, profile, save and settings after launch. Uninstall and check that app files and shortcuts are removed and the profile remains. Reinstall and verify the retained save.

## Store candidate

The MSIX packaging is under `windows/msix`. `store-identity.json` holds two non-secret identity profiles. Use `scratch` for local signing tests. It must never be submitted to Partner Center. Use `store` for the Microsoft Store candidate. `AppxManifest.template.xml` is filled from the chosen profile. The packaged `package.json` receives the profile's package family as `msixPackageFamilyName`. The MSIX host compares it with the live family from `package-family.exe` before it writes any data. It keeps saves in that family's `LocalState`. It suggests the Windows Downloads folder for JSON backups when that folder is outside the package data. If Downloads resolves inside the package data, it leaves the Save As dialog at its ordinary default.

### Owner inputs

Copy these values exactly from Partner Center > Apps and games > MouthLife > Product identity into the `store` profile. Replace every `REPLACE_WITH_` value.

Done on 2026-12-05: the name MouthLife was reserved in Partner Center as an MSIX or PWA app (Store ID `9NLDHDVWDRL7`). Certification refused that app product under policy 10.1.21 (see "Submission" below), so on 2026-12-06 the game was reserved again as an MSIX or PWA **game**, **MouthLife: Brush & Play** (Store ID `9PJQC97W6XFQ`). The `store` profile now holds the game's Product identity (package family `Fluxxuuss.MouthLifeBrushPlay_nd3weheqf7a06`). At the owner's request the app product was deleted from Partner Center on 2026-12-06, after the game went live. The submission checklist and listing draft are in [`docs/windows-store-listing.md`](../docs/windows-store-listing.md).

| Field | Partner Center value |
| --- | --- |
| `name` | Package/Identity/Name |
| `publisher` | Package/Identity/Publisher (`CN=...`) |
| `publisherDisplayName` | Package/Properties/PublisherDisplayName |
| `displayName` | The reserved app name to show in Start |
| `packageFamilyName` | Package Family Name (PFN) |
| `version` | The next package version. The last part must be `0`, and it must be higher than any earlier submission. |

`npm test --prefix windows` computes the package family from the name and publisher and checks it against the recorded PFN. It also checks that the two profiles share no name, publisher, display name or family. The Store build stops while any placeholder remains. Never commit certificates, private keys, passwords or thumbprints. The signing certificate stays in the Windows certificate store.

### Build on Windows

On a Windows x64 build machine, open an x64 Developer PowerShell for Visual Studio at the repository root, or run `VsDevCmd.bat -arch=amd64 -host_arch=amd64` first. You need Windows PowerShell 5.1 or newer, Node 22.12 or newer, MSVC, the Windows SDK and the pinned Electron archive from the build section above. A Git checkout or a `git archive` copy of a commit both work. `git archive` writes the commit into `.git-archive-revision`, so the archive embeds the same revision as the checkout and stages the same `inputsSHA256`.

```powershell
npm ci
npm ci --prefix windows
npm test --prefix windows
powershell -ExecutionPolicy Bypass -File windows\msix\build-msix.ps1 -IdentityProfile store -ElectronZip "C:/absolute/path/electron-v45.6.1-win32-x64.zip"
```

The script runs these steps:

1. `node windows/msix/stage.cjs --profile store` builds the web payload. It stages the payload without `sw.js`, along with the rendered manifest, the tiles, the host sources with their injected metadata, and the helper source. It writes `windows/.build/msix/store/package-inputs.json`, which records SHA-256 hashes of every file, the source revision and the identity. Staging stops if it finds a certificate, key, password or `.env` file. For the Store profile it also stops when the checkout has uncommitted or untracked files, and with `--web`, whose revision nothing can tell; a `git archive` copy is fine. The script runs on any host, so a Mac staging can be compared with the Windows one through `inputsSHA256`.
2. `cl.exe` compiles `package-family.exe` from the staged source with warnings as errors, a static runtime, ASLR, DEP and Control Flow Guard.
3. `node windows/msix/layout.cjs` uses electron-builder to build the x64 `dir` target from the pinned archive and adds the helper, manifest and tiles. electron-builder keeps Electron's `resources/default_app.asar` and `version` file when it unpacks a supplied archive, so the script removes them. It checks every packaged game file, the manifest, the tiles, the host files inside `app.asar` and the injected family against the staged inputs. It also confirms that no NSIS uninstaller, service worker or Electron default app is present. Then it writes `layout-manifest.json`.
4. `makeappx.exe pack` writes `windows/.build/msix/store/<Name>_<Version>_x64.msix`. This unsigned package is the Partner Center upload. Partner Center signs Store packages.
5. `makeappx.exe unpack` extracts the package to a temporary folder. `node windows/msix/package-check.cjs` compares every file with `layout-manifest.json` and the packaged inputs with `package-inputs.json`. It also checks the packaged identity and package family. Only MakeAppx's own `AppxBlockMap.xml` may be added. It writes `package-check.json` and deletes the folder.
6. `build-receipt.json` records the package SHA-256, the source revision, the input, layout and helper digests and the package check counts. It is UTF-8 without a byte order mark.

The unsigned scratch build has run end to end on the Windows test PC with Windows PowerShell 5.1, Visual Studio 2022 Build Tools and Windows SDK 10.0.26100. The scratch package identity was `MouthLife.MsixScratch_kr4wvfjbyyp6y`. The package passed the layout and package checks, and its `inputsSHA256` matched a Mac staging of the same commit. `dumpbin /headers /loadconfig` showed that `package-family.exe` is an x64 image with Control Flow Guard, dynamic base, NX and high-entropy ASLR. Signing, installation and WACK have not run on this candidate. Later scratch runs, with Git off `PATH`, gave the same package check counts, and their `inputsSHA256` again matched a Mac staging of the same commit. The latest one ran after the NSIS build began setting `ELECTRON_BUILDER_NSIS_DIR` on Windows.

The unsigned Store build ran end to end on 2026-12-05, from a `git archive` copy of `e19be2a` on the Windows test PC with Git off `PATH`. It used no `-SignThumbprint` and no `-Wack`. Staging found no placeholders, and the build exited with code 0. It wrote `windows/.build/msix/store/Fluxxuuss.MouthLife_1.0.0.0_x64.msix` (210,190,209 bytes, SHA-256 `6e6ab838de2633c363eb9b90a3d747042bd186c1a0337f3404273ff2036db758`, unsigned) and `build-receipt.json`. The package check matched 143 package files: the 142 layout files and MakeAppx's `AppxBlockMap.xml`. It also matched 69 staged inputs. Those are the same counts as the scratch package. The receipt's `inputsSHA256` is `0458a945bffd04ea9c2197e3555463fc3bd3fd5c88a6d193cdc0abd61c37eba7`. A Mac staging of the same commit gave the same value and a byte-identical `package-inputs.json`. The `AppxManifest.xml` read from inside the package has exactly the Partner Center identity: Name `Fluxxuuss.MouthLife`, the profile's `publisher`, Version `1.0.0.0` and x64. Its DisplayName is `MouthLife`, and its PublisherDisplayName is the profile's. The package family is `Fluxxuuss.MouthLife_nd3weheqf7a06`. A scratch re-run from the same copy passed with the same counts, and its `inputsSHA256` matched a Mac staging of that commit. Signing, installation, WACK and the physical acceptance checks are still open, and so is the submission, which stays with the owner.

To test a locally signed copy, add `-SignThumbprint <40 hex characters>`. Use a certificate in `Cert:\CurrentUser\My` whose subject equals the profile's `publisher`. The scratch profile needs a development certificate with subject `CN=MouthLife Scratch Signing Test`. The script signs a separate copy in `signed/` and leaves the upload package unsigned. Trust the development certificate before installing. Remove the trust after testing. Pass `-Version a.b.c.d` to build an increasing version for upgrade tests.

### Certification

Run the Windows App Certification Kit on the exact candidate before submission. WACK installs the package, so it needs an elevated PowerShell and a signed copy whose certificate the machine trusts:

```powershell
powershell -ExecutionPolicy Bypass -File windows\msix\build-msix.ps1 -IdentityProfile store -ElectronZip "C:/absolute/path/electron-v45.6.1-win32-x64.zip" -SignThumbprint <thumbprint> -Wack
```

The script runs `appcert.exe reset`, then `appcert.exe test -appxpackagepath <signed copy> -reportoutputpath windows/.build/msix/store/wack-report.xml`. It records the overall result in the receipt. Review any warning or failure before submission. Then repeat the install, upgrade, real Xbox, media, offline, save and backup checks on that exact package. Submission and publication stay with the owner.

WACK ran twice on the Windows test PC on 2026-12-05, from `git archive` copies with Git off `PATH`, each time with a temporary self-signed certificate (subject equal to the `store` profile's `publisher`, two-day lifetime). The certificate was trusted only in `LocalMachine\TrustedPeople` for the run. Its key, certificate, trust entry and the test install were all removed afterwards, and the cleanup check found nothing left.

- **`3a97cbf`: PASS with two optional warnings.** "App resources": `Assets\Square310x310Logo.png` was 288,711 bytes, over the kit's 204,800-byte image limit. The tiles had been written with stored (uncompressed) deflate blocks. `windows/msix/tiles.cjs` now compresses them with a small deterministic deflate, and the 310 x 310 tile is 85,860 bytes. A test keeps every tile under the limit.
- **`a35a899`: PASS with one optional warning.** The App resources warning is gone. The package is 209,811,690 bytes (SHA-256 `2de6422e572d734ae2e7d7fdb6eb9520938259f1c3d1a6787d858920d1cd985a`, unsigned), with `inputsSHA256` `c282a0d08b1d6eb06607d08505a7978c617c6c87bafe1c6b817e52370dca4024`. This unsigned package from the WACK run is the upload candidate.
- **The remaining warning, "Blocked executables" (optional), is a false positive.** The kit scans every file for short byte strings such as `reg`, `cmd`, `csi`, `cdb`, `dnx` and `bash`. It reports Chromium's own `.pak`, `icudtl.dat`, `d3dcompiler_47.dll`, `dxcompiler.dll` and `vk_swiftshader.dll`, the music `.m4a` files (random audio bytes), and Electron's `MouthLife.exe`, which links `CreateProcessW` for Chromium's GPU, renderer and utility helper processes. Besides Electron's own helpers, the app starts only its packaged `package-family.exe`, which reports the live package family at startup (with no shell). It opens the allowlisted charity pages with the default browser through `shell.openExternal`. Microsoft lists this test as optional, and Electron apps in the Store commonly carry it.

### Update note

The Store package tells the player when the Microsoft Store has a newer version (owner, 2026-12-18). The Store installs updates by itself; the note only says so and opens the game's Store page. The Store has no public version lookup for an app to ask, so the website keeps the live version in `store/store-versions.json` (published at `https://jbrick2070.github.io/MouthLife/store-versions.json` by `scripts/build-pages.mjs`, never inside an app package). Change it only after the Store shows the build live; the steps are in [`docs/windows-store-listing.md`](../docs/windows-store-listing.md#after-submission).

- Only a verified Store package asks: `store-identity.json`'s `store` profile carries `storeProductId` (`9PJQC97W6XFQ`), which reaches the packaged `package.json` as `msixStoreProductId`. The NSIS QA build and the `scratch` profile have none and never ask.
- `main.cjs` asks at most once a day (the answer and time are kept in `store-update.json` beside the save), in its own in-memory session that may reach that one address only, with no cookies, no cache and no redirects. Any error is silent and still counts as the day's check. The game's own session still refuses every address outside the package.
- The game asks the host at `app://mouthlife/~host/store-update`, a path no packaged file can have, and gets `{"version":"1.0.6"}` or `{"version":null}`. Home shows the note (`src/ui/storeUpdateNotice.ts`) under the top bar, where the brush reminder shows, and not while the reminder or the How to Play offer is up. Update asks the grown-up question, then opens `ms-windows-store://pdp/?productid=9PJQC97W6XFQ`, which is in `outbound.json` and opens from the Store package only. The close button puts that version away on this PC for good.

### Submission

On 2026-12-06 Submission 1 went to certification in Partner Center, with the owner's approval. It carries the unsigned `a35a899` package from the WACK run (`Fluxxuuss.MouthLife_1.0.0.0_x64.msix`, 209,811,690 bytes, SHA-256 `2de6422e572d734ae2e7d7fdb6eb9520938259f1c3d1a6787d858920d1cd985a`). Partner Center validated it. The Store listing covers ten languages (English (United States), Simplified Chinese, Traditional Chinese for Hong Kong and Taiwan, French, German, Japanese, Korean, Brazilian Portuguese and Spanish). Each has the ten localized screenshots with captions, the poster, box and tile art, the 16:9 super hero art and the trailer with its localized title. The trailer also plays at the top of the listing. The listing comes from [`store/microsoft-store/listing.csv`](../store/microsoft-store/listing.csv). The `runFullTrust` justification is under 500 characters. Publishing is set to start as soon as the package passes certification.

The review finished on 2026-12-06 with "Attention needed" under policy 10.1.21 (Inaccurate Representation). Microsoft's note says the game is assigned to an app category but has game functionality, and asks for a new game in a game category. The package itself raised no finding. The MouthLife reservation is an MSIX or PWA app product, and an app product's category list has no Games category, so the fix is a Game product with its own Product identity. That means a rebuilt package with the new identity, a new WACK run and the listing entered again. The owner chose a new Game product, described next. The app product, its draft submission included, was deleted on 2026-12-06 at the owner's request.

#### Game product: MouthLife: Brush & Play

On 2026-12-06 the owner chose a new Game product, **MouthLife: Brush & Play** (Store ID `9PJQC97W6XFQ`), and its Submission 1 went to certification the same day with the owner's approval. Its category is **Games > Educational**. The package was built and checked by WACK on the Windows test PC from a `git archive` copy of `e69aac8`, with the same temporary self-signed certificate routine as above, removed afterwards (the cleanup check found nothing left). WACK's overall result was **PASS**, again with only the optional Blocked executables false positive. The upload is the unsigned package from that run: `Fluxxuuss.MouthLifeBrushPlay_1.0.0.0_x64.msix`, 209,811,834 bytes, SHA-256 `18862c340fb9ad94c7cc8922565bcd57205e92789ed177784069b78307c4abf7`. Its manifest has Name `Fluxxuuss.MouthLifeBrushPlay`, Version `1.0.0.0`, x64 and DisplayName `MouthLife: Brush & Play`. Partner Center validated it.

The Store listing was entered again in the same ten languages, with the same screenshots, captions, art, trailer, localized trailer titles and top-of-listing trailer as the app product. Every language was checked after saving. The notes for certification (Additional Testing Information) tell testers how to reach the gameplay and that an earlier submission of this software, listed as an app, was refused under 10.1.21. The age rating comes from the IARC questionnaire, which the owner completed. The game passed certification and was **In the Microsoft Store** on 2026-12-06.


On 2026-12-21 Submission 7 went to certification with the owner's approval. It carries `Fluxxuuss.MouthLifeBrushPlay_1.0.6.0_x64.msix`, 223,945,208 bytes, SHA-256 `67a2c4bbfc124db30ffba01ec5ee365c58dbf3e8fcffbf3e4116bea7c8a33a2d`, built on the Windows build PC from a `git archive` copy of `dfe51a42` (Windows tests: 59 passed, 1 skipped; the package check matched 187 layout files and 114 staged inputs). WACK was not run on this package. Partner Center validated it, with the usual `runFullTrust` note, and it replaces the 1.0.5.0 package. Pricing, properties, age rating, Store listings and submission options are unchanged, and it publishes as soon as it passes. Leave `"windows"` in `store/store-versions.json` at its old value until the Store shows 1.0.6.0 live.

Partner Center and the Store's public catalog showed 1.0.6.0 live on 2026-12-21 (`store/store-versions.json` says so since `b79eb048`). The same evening Submission 8 went to certification on the owner's word. It carries `Fluxxuuss.MouthLifeBrushPlay_1.0.7.0_x64.msix`, 224,167,785 bytes, SHA-256 `b7f36921aaa8091d5f677ab1e86adb5e787e6ca38f0f93c29755905ac0f020ff`, built on the Windows build PC from a `git archive` copy of `b79eb048` (Windows tests: 59 passed, 1 skipped; the package check matched 198 layout files and 125 staged inputs). WACK was not run on this package. Partner Center validated it, with the usual `runFullTrust` note, and it replaces the 1.0.6.0 package. Everything else is unchanged, and it publishes as soon as it passes. Leave `"windows"` in `store/store-versions.json` at `1.0.6.0` until the Store shows 1.0.7.0 live.

The Store has since shown 1.0.7.0 live (`store/store-versions.json` says so). On 2026-12-25 Submission 9 went to certification with the owner's approval. It carries `Fluxxuuss.MouthLifeBrushPlay_1.0.8.0_x64.msix`, 225,073,935 bytes, SHA-256 `91b12f50aa360c62540abf9dcf7ef8f453d9857df56beb7419ae347c165b3735`, built on the Windows build PC from a `git archive` copy of `c493f136` (Windows tests: 61 passed, 1 skipped). WACK was not run on this package. Partner Center validated it, and it replaces the 1.0.7.0 package. Everything else is unchanged, and it publishes as soon as it passes. Partner Center and the Store's public catalog showed 1.0.8.0 live the same evening, and `store/store-versions.json` says so.

On 2026-12-30 Submission 10 went to certification with the owner's approval. It carries `Fluxxuuss.MouthLifeBrushPlay_1.0.9.0_x64.msix`, 241,909,732 bytes, SHA-256 `b004e75506cfd63a252131657eb4b6bccec831157f1a1cc1734bf00779d93009`, built on the Windows build PC from `f1ed1e1d`. That same package, signed for the test with a two-day certificate that has since been removed, passed on Windows 11: an update from 1.0.8.0 that kept the save, dives in Toronto and Geyser Reef, a clean install, and WACK (PASS; only the optional Blocked executables test fails, as before). "What's new" is filled in for all ten languages; everything else is unchanged, and it publishes as soon as it passes. Partner Center and the Store's public catalog showed 1.0.9.0 live the same morning, and `store/store-versions.json` says so.

The same day Submission 11 went to certification on the owner's word. It carries `Fluxxuuss.MouthLifeBrushPlay_1.0.10.0_x64.msix`, 241,910,175 bytes, SHA-256 `217a5537f0b1c1bff5128814eba9d977f76d5ec7f4b26d1582f7785f97417c84`, built on the Windows build PC from `3557eff1` (Windows tests: 62 passed, 1 skipped). That same package, signed for the test with a temporary certificate that has since been removed, passed on Windows 11: an update from 1.0.9.0 that kept the save, the Retry link, dives in Toronto and Geyser Reef, a clean install, and WACK (PASS; only the optional Blocked executables test fails, as before). Everything else is unchanged. The Store's public catalog showed 1.0.10.0 live the same day, and `store/store-versions.json` says so.

The next submission is 1.0.11.0 or higher: raise the store profile's `version` in `msix/store-identity.json`, or pass `-Version`.
