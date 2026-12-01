The working tree is **not ready for submission**. I found issues affecting VoiceOver access, Watch data erasure, Health logging, and the widget’s first-brush flow. The App Store copy also makes privacy and Health claims that need qualification.

This was a static, read-only review. I did not run tests or builds, inspect a signed archive, operate the apps, or verify current Apple and Google policies or live store metadata. The review covered the areas below, but it is not proof that the rest of the repository is defect-free. Policy rejection outcomes and device-specific behavior remain **unverified**.

1. **Important — VoiceOver users have no accessible action for steering or flossing.**  
   [ArcadeHudView.swift:675](../../native-apple/MouthLifeApp/UI/ArcadeHudView.swift:675), [ArcadeHudView.swift:751](../../native-apple/MouthLifeApp/UI/ArcadeHudView.swift:751)

   **Trigger:** A player uses VoiceOver to play a city and tries to steer HYDRA-1 or activate Floss. Both controls are custom gesture surfaces; their labels do not provide equivalent accessibility actions.

   **Evidence:**
   ```swift
   .gesture(
       DragGesture(minimumDistance: 0)
           .updating($stickTranslation) { val, state, _ in
               state = val.translation
           }
   )
   .accessibilityLabel(L10n.t("Brush Thumbstick"))
   ```
   The floss control similarly uses `DragGesture(...).onEnded` and ends with only:
   ```swift
   .accessibilityLabel(L10n.t("Floss & Floss Zip"))
   ```

   **Fix:** Provide accessible directional controls or adjustable/custom actions for steering, and a default accessibility action for smart floss. Verify that a VoiceOver player can navigate, clean, and cross a gap without relying on the visual drag gestures. The exact VoiceOver experience on a device is **unverified**.

2. **Important — Erase Save can be followed by old Watch brushes being imported into the fresh game.**  
   [AppCoordinator.swift:663](../../native-apple/MouthLifeApp/AppCoordinator.swift:663), [AppCoordinator.swift:2296](../../native-apple/MouthLifeApp/AppCoordinator.swift:2296), [WatchController.swift:523](../../native-apple/MouthLifeWatch/WatchController.swift:523)

   **Trigger:** Finish a brush on a Watch while its record has not yet reached the phone, erase the phone’s save, then reconnect the devices. The Watch can resend its pending record; because that record was never paid, the retained pay-once ledger has no acknowledgement for it.

   **Evidence:** Erase retains the ledger and resets the phone:
   ```swift
   /// the Apple Watch's pay-once ledger with its settings counter
   ...
   save = saveSystem.eraseAllSavedData()
   ...
   pushWatchSettings()
   ```
   The Watch later sends every unacknowledged record:
   ```swift
   private func flushOutbox() {
       for record in outbox { send(record) }
   }
   ```
   The phone pays an unknown ID:
   ```swift
   if let known = ledger.ack(for: record.sessionId) { return known }
   let ack = ledger.apply(record, to: saveSystem, rinseAllowed: includeRinse) { ledger in
   ```

   **What the user sees:** Old progress can reappear after “starting fresh”; the Watch also retains pending brush records despite the in-app promise that Erase Save can erase all saved data.

   **Fix:** Give the phone and Watch a shared reset generation or erase cutoff, acknowledge and discard records from an earlier generation, and clear the Watch’s queued records when it receives the reset. Account for transfers already queued by WatchConnectivity.

3. **Important — Health entries can be silently lost when the Health store is unavailable.**  
   [HealthBrushLog.swift:60](../../native-apple/MouthLifeApp/Sync/HealthBrushLog.swift:60), [listing.md:25](../../store/app-store/listing.md:25)

   **Trigger:** Health logging is enabled, but `store.save` fails—for example, in the locked-phone condition described by the code. The user is promised that each brush is saved, but the write is discarded without a retry or an error.

   **Evidence:**
   ```swift
   // Health may be locked (the phone locked mid-brush) or turned off since: then the
   // brush just isn't saved there; the game's own record is unaffected.
   try? await store.save(sample)
   ```

   **Fix:** Keep a durable queue of failed Health writes and retry when Health becomes available, using the existing session identifier to prevent duplicates. Show an actionable status for failures that cannot be retried. Until then, qualify the “each brush” claim in the in-app privacy text and permission copy. Actual failure frequency is **unverified**.

4. **Important — A widget can strand the first Health-prompted brush on the Prologue.**  
   [AppCoordinator.swift:443](../../native-apple/MouthLifeApp/AppCoordinator.swift:443), [AppCoordinator.swift:569](../../native-apple/MouthLifeApp/AppCoordinator.swift:569), [AppCoordinator.swift:1514](../../native-apple/MouthLifeApp/AppCoordinator.swift:1514)

   **Trigger:** A returning player who has seen the Prologue but has not answered the Health question cold-launches through the brush widget. For example, they may have completed the Prologue and closed the app before their first brush.

   **Evidence:** Cold launch starts in `.cosmicIntro`; the widget calls `requestBrushAlong()` from that mode without first entering Home:
   ```swift
   if url.host == "brush" {
       ...
       requestBrushAlong()
   }
   ```
   When the Health question is answered, both paths require Home:
   ```swift
   if thenBrush, mode == .hub { startBrushAlong() }
   ...
   guard let self, thenBrush, self.mode == .hub else { return }
   ```

   **What the user sees:** After answering Yes or Not now, the requested brush does not begin. The exact presentation on device is **unverified**, but the mode checks establish the failed start path.

   **Fix:** Move a returning player to Home before invoking the widget’s brush request, or explicitly permit the pending widget request to start from the Prologue after the Health response.

5. **Important — The absolute privacy claims omit optional transfers and retained Health data.**  
   [listing.md:19](../../store/app-store/listing.md:19), [ProfileAndSettingsSheet.swift:581](../../native-apple/MouthLifeApp/UI/Sheets/ProfileAndSettingsSheet.swift:581), [PhoneWatchBridge.swift:39](../../native-apple/MouthLifeApp/Sync/PhoneWatchBridge.swift:39), [HealthBrushLog.swift:6](../../native-apple/MouthLifeApp/Sync/HealthBrushLog.swift:6)

   **Trigger:** A family uses the paired Watch, opts into Health, or erases the game after writing Health entries. The listing says “nothing leaves your device,” while the Watch sends records to the phone; Health data may also be included in the owner’s iCloud. The in-app privacy notice says Erase Save erases “all saved data,” while the implementation expressly keeps Health entries.

   **Evidence:**
   ```swift
   session.transferUserInfo(ack.dictionary)
   ```
   ```swift
   /// entries on the device (and in the owner's iCloud, if they chose that).
   ```
   ```swift
   /// Brushes already written to Apple Health stay there: the app cannot read them.
   ```

   **Fix:** Say that MouthLife does not send data to the developer or run analytics, while explaining the optional paired-device, Health/iCloud, and user-initiated export paths. State that Erase Save does not delete entries already in Apple Health and explain where they can be removed. Whether the existing wording would cause rejection is **unverified**.

6. **Minor — Selecting a large backup can exhaust memory before the size limit is checked.**  
   [SyncSaveSheet.swift:144](../../native-apple/MouthLifeApp/UI/Sheets/SyncSaveSheet.swift:144)

   **Trigger:** A user selects a very large JSON or text file in the backup picker.

   **Evidence:**
   ```swift
   guard let data = try? Data(contentsOf: url), data.count <= 262_144,
         let text = String(data: data, encoding: .utf8)
   ```

   **What the user sees:** The app attempts to load the entire file before rejecting it; a sufficiently large file can cause a long stall or memory termination. Device behavior is **unverified**.

   **Fix:** Check file size before reading, and use a bounded read so files with missing or misleading size metadata cannot exceed the limit.

The repository’s release plan also records that real-browser offline checks, including Safari from the Home Screen, and the Mac click checks were still open. I did not independently verify their present status. The draft listing’s instruction to select “build 6 or later” should be replaced with the actual reviewed release build before submission.

Files read included [AGENTS.md](../../AGENTS.md), [CLAUDE.md](../../CLAUDE.md), [native-apple/README.md](../../native-apple/README.md), [verified prior review](../../docs/reviews/agy-review-2026-11-29-verified.md), [review fixes plan](../../docs/review-fixes-sprint-plan.md), [beta feedback plan](../../docs/beta-feedback-sprint-plan.md), [App Store listing](../../store/app-store/listing.md), [public privacy notice](../../public/privacy.html), the Apple app, Watch and widget Info.plists and privacy manifests, both Apple entitlement files, [Xcode project](../../native-apple/MouthLife.xcodeproj/project.pbxproj), [Android manifest](../../android/app/src/main/AndroidManifest.xml), and the implementation files linked in the findings. I also read selected portions of `MouthLifeApp.swift`, `RootContentView.swift`, `MouthLife3DViewport.swift`, `MouthLifeWidgets.swift`, `BrushReminderScheduler.swift`, `BrushDays.swift`, `WatchRitual.swift`, `parentGate.ts`, `pendingBrush.ts`, `SaveSystem.ts`, and `MouthLifePlugin.java`, plus targeted search results across the native, web and Android source trees.

**Verdict: not ready to submit.**
