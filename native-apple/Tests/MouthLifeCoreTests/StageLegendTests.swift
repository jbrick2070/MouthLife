import Foundation
import XCTest
@testable import MouthLifeCore

/// Slice 2.5: the Mac's labels and legends (legacy defaults). The legend twin of the web's
/// src/ui/controlLabels.ts (`StageLegend`), the Mac's printable-key normalisation (A10), the goal line's
/// labels (A11, `ObjectiveKeys`), the tutorial's keycaps from the live table, and the source checks
/// that the HUD, the tutorial and the providers use them (A31: no literal key or button names).
final class StageLegendTests: XCTestCase {
    private static let fixture: [String: Any] = {
        let data = try! Data(contentsOf: ControlMergeTests.root.appendingPathComponent("tests/fixtures/controlBindings.json"))
        return try! JSONSerialization.jsonObject(with: data) as! [String: Any]
    }()
    private static var labels: [String: Any] { fixture["labels"] as! [String: Any] }

    private func ctx(_ scheme: ControlLegend.Scheme, stored: String? = nil, version: ControlModel.Version = .legacy, family: PadFamily = .xbox,
                     learned: [String: String] = [:]) -> StageLegend.Context {
        StageLegend.Context(
            table: StageControls.table(stored: stored, platform: .mac, version: version),
            scheme: scheme,
            labeler: ControlLabeler(family: family, learned: learned),
            defaults: StageControls.defaultsTable(model: ControlModel.parse(stored), platform: .mac, version: version)
        )
    }

    // MARK: A10: labels

    func testMacPrintableKeysAreNormalisedLikeTheLearnedLabels() {
        XCTAssertEqual(ControlLegend.macKeyLabel("ù"), "Ù")
        XCTAssertEqual(ControlLegend.macKeyLabel("a"), "A")
        XCTAssertEqual(ControlLegend.macKeyLabel("é"), "É")
        XCTAssertEqual(ControlLegend.macKeyLabel(";"), ";")
        XCTAssertEqual(ControlLegend.macKeyLabel("ß"), "ß", "one character in, one out")
        XCTAssertEqual(ControlLegend.macKeyLabel("ı"), "ı", "Turkish dotless i is not upper-cased to I")
        XCTAssertNil(ControlLegend.macKeyLabel(""), "empty falls back to the US label")
        XCTAssertNil(ControlLegend.macKeyLabel("\u{7}"), "a control character falls back")
        XCTAssertNil(ControlLegend.macKeyLabel("\u{10}"))
        XCTAssertNil(ControlLegend.macKeyLabel("ab"))
        XCTAssertNil(ControlLegend.macKeyLabel(" "))
    }

    func testTheLabelerGivesTheFixtureLabels() {
        let us = Self.labels["us"] as! [[String]]
        for pair in us { XCTAssertEqual(ControlLabeler().label(pair[0]), pair[1], pair[0]) }
        for c in Self.labels["shown"] as! [[String: Any]] {
            let labeler = ControlLabeler(learned: c["learned"] as! [String: String])
            XCTAssertEqual(labeler.label(c["token"] as! String), c["expect"] as? String)
        }
        let de = ControlLabeler(translate: { ["Space": "Leertaste", "Right-click": "Rechtsklick", "Left bumper": "LB-x"][$0] ?? $0 })
        XCTAssertEqual(de.label("k:44"), "Leertaste", "special names are translated")
        XCTAssertEqual(de.label("m:2"), "Rechtsklick")
        XCTAssertEqual(de.label("k:80"), "←", "arrows are symbols")
        XCTAssertEqual(ControlLabeler(family: .generic).label("p:0"), "bottom face button")
        XCTAssertEqual(ControlLabeler(family: .playstation).label("p:9"), "Options")
    }

    func testSpokenNamesReadThePrintedLabelUnlessTheTableNamesIt() {
        for row in Self.labels["spoken"] as! [[String]] {
            let labeler = ControlLabeler(learned: row[0] == "k:52" ? ["k:52": "Ù"] : [:])
            XCTAssertEqual(StageLegend.spokenLabel(row[0], labeler: labeler), row[2], row[0])
        }
        XCTAssertEqual(StageLegend.spokenLabel("p:4", labeler: ControlLabeler(family: .xbox)), "Left bumper")
    }

    // MARK: A9: the legend's slot, with the pad case

    func testThePadCaseOfTheV2TableReadsAYXAndRB() {
        let pad = ctx(.pad, version: .v2)
        XCTAssertEqual(StageLegend.actionLabel(.floss, pad), "A")
        XCTAssertEqual(StageLegend.actionLabel(.surge, pad), "Y")
        XCTAssertEqual(StageLegend.actionLabel(.scan, pad), "X")
        XCTAssertEqual(StageLegend.actionLabel(.toggleAutoScrub, pad), "RB")
        XCTAssertNil(StageLegend.actionLabel(.toggleAutoScrub, ctx(.wasd, version: .v2)))
        XCTAssertEqual(StageLegend.label(.toggleAutoScrub, ctx(.wasd, version: .v2)), "Not set")
    }

    // MARK: Templated lines (legacy Mac table)

    func testTheMoveLegendNamesTheLiveKeysAndButtons() {
        XCTAssertEqual(StageLegend.moveHint(ctx(.wasd), scrubAuto: false), "WASD + Click/Space: Scrub")
        XCTAssertEqual(StageLegend.moveHint(ctx(.arrows), scrubAuto: false), "↑←↓→ + Click/Space: Scrub")
        XCTAssertEqual(StageLegend.moveHint(ctx(.wasd), scrubAuto: true), "WASD: Scrubs while you move")
        XCTAssertEqual(StageLegend.moveHint(ctx(.pad), scrubAuto: false), "🎮 Stick + A: Scrub • X Floss • Y Surge • B Scan • Menu Pause")
        XCTAssertEqual(StageLegend.moveHint(ctx(.pad), scrubAuto: true), "🎮 Stick: Scrubs while you move • X Floss • Y Surge • B Scan • Menu Pause")
        XCTAssertEqual(StageLegend.moveHint(ctx(.pad, family: .playstation), scrubAuto: false), "🎮 Stick + ✕: Scrub • □ Floss • △ Surge • ○ Scan • Options Pause")
        // A French layout: the layout's labels, never the US ones.
        let azerty = ["k:26": "Z", "k:4": "Q", "k:22": "S", "k:7": "D"]
        XCTAssertEqual(StageLegend.moveHint(ctx(.wasd, learned: azerty), scrubAuto: false), "ZQSD + Click/Space: Scrub")
        // Left Shift on: the scrub legend still shows the first slot.
        let shift = #"{"v":1,"kbm":{"scrub":["k:44","k:225"]}}"#
        XCTAssertEqual(StageLegend.moveHint(ctx(.wasd, stored: shift), scrubAuto: false), "WASD + Click/Space: Scrub")
    }

    func testTheMoveLegendIsTranslatedWholeThenFilled() {
        let de = StageLegend.Context(
            table: StageControls.table(stored: nil, platform: .mac, version: .legacy),
            scheme: .wasd,
            labeler: ControlLabeler(translate: { ["{0} + Click/{1}: Scrub": "{0} + Klick/{1}: Schrubben", "Space": "Leertaste"][$0] ?? $0 })
        )
        XCTAssertEqual(StageLegend.moveHint(de, scrubAuto: false), "WASD + Klick/Leertaste: Schrubben")
    }

    func testTheZipPromptNamesTheLiveFlossSlot() {
        XCTAssertEqual(StageLegend.zipReadyText(ctx(.wasdMouse)), "🧵 Right-click to Zip!", "the legacy right-click, as before")
        XCTAssertEqual(StageLegend.zipReadyText(ctx(.wasd)), "🧵 E to Zip!")
        XCTAssertEqual(StageLegend.zipReadyText(ctx(.pad)), "🧵 X to Zip!")
        // Right-click taken by another action: no right-click Floss.
        let surgeRight = #"{"v":1,"kbm":{"surge":["k:20","m:2"]}}"#
        XCTAssertFalse(ctx(.wasdMouse, stored: surgeRight).rightClickFlosses)
        XCTAssertEqual(StageLegend.zipReadyText(ctx(.wasdMouse, stored: surgeRight)), "🧵 E to Zip!")
        // v2: right-click is a bound slot; the legacy fallback is off.
        XCTAssertTrue(ctx(.wasdMouse, version: .v2).rightClickFlosses)
    }

    // MARK: A11: the goal line

    private func domeInput() -> ObjectiveInput {
        ObjectiveInput(mode: .arcade, worldCleanRatio: 0.2, districtClean: [0.2], sealed: [false], sitesLeftOpen: 0, domesRemaining: true, surgeReady: false)
    }

    func testTheGoalLineNamesKeysOnlyOnceAKeyboardOrControllerIsInUse() {
        XCTAssertNil(StageLegend.goalKeys(keysInUse: false, ctx(.wasdMouse)), "pointer-only so far: keys false")
        XCTAssertEqual(StageLegend.goalKeys(keysInUse: true, ctx(.wasd)), ObjectiveKeys(floss: "E", surge: "Q"))
        XCTAssertEqual(StageLegend.goalKeys(keysInUse: true, ctx(.pad)), ObjectiveKeys(floss: "X", surge: "Y"))
        XCTAssertEqual(computeObjectiveBreadcrumb(domeInput(), keys: nil as ObjectiveKeys?), "🛡️ Crack the dome: Floss or Surge!")
        XCTAssertEqual(computeObjectiveBreadcrumb(domeInput(), keys: true), "🛡️ Crack the dome: Floss [E] or Surge [Q]!", "true keeps the legacy keys")
        XCTAssertEqual(computeObjectiveBreadcrumb(domeInput(), keys: false), "🛡️ Crack the dome: Floss or Surge!")
        XCTAssertEqual(computeObjectiveBreadcrumb(domeInput(), keys: ObjectiveKeys(floss: "L", surge: ";")), "🛡️ Crack the dome: Floss [L] or Surge [;]!")
        var ready = domeInput()
        ready.domesRemaining = false
        ready.surgeReady = true
        XCTAssertEqual(computeObjectiveBreadcrumb(ready, keys: ObjectiveKeys(floss: "L", surge: "Ù")), "Scrub enamel → fire Surge [Ù] to seal!")
        XCTAssertEqual(compactObjectiveBreadcrumb(ready, keys: ObjectiveKeys(floss: "L", surge: "LB")), "Scrub enamel → fire Surge [LB] to seal!")
        for pair in Self.labels["compactToast"] as! [[String]] {
            XCTAssertEqual(compactToastText(pair[0], compactViewport: true), pair[1])
        }
    }

    func testAFilledGoalLineTranslatesByPatternInGermanAndJapanese() throws {
        for code in ["de", "ja"] {
            let json = try XCTUnwrap(L10nCatalogs.json(for: code))
            let catalog = try XCTUnwrap(try JSONSerialization.jsonObject(with: Data(json.utf8)) as? [String: String])
            let m = L10nMatcher(catalog: catalog)
            let template = try XCTUnwrap(catalog["🛡️ Crack the dome: Floss [{0}] or Surge [{1}]!"])
            let filled = computeObjectiveBreadcrumb(domeInput(), keys: ObjectiveKeys(floss: "Ù", surge: ";"))
            XCTAssertEqual(m.translate(filled), ControlLegend.fillLabels(template, ["Ù", ";"]), code)
        }
    }

    // MARK: The tutorial's keycaps

    func testTheTutorialKeycapsComeFromTheLiveTable() {
        let keys = ctx(.wasd)
        XCTAssertEqual(TutorialGuide.buttonCaps(for: .move, scrubMode: .hold), [.move, .scrub])
        XCTAssertEqual(StageLegend.tutorialKeycaps(TutorialGuide.buttonCaps(for: .move, scrubMode: .hold), scheme: .keys, keys, swapSticks: false), ["W", "A", "S", "D", "Space"])
        XCTAssertEqual(StageLegend.tutorialKeycaps([.floss], scheme: .keys, keys, swapSticks: false), ["E"], "right-click has its own words on the card")
        XCTAssertEqual(StageLegend.tutorialKeycaps([.surge], scheme: .keys, keys, swapSticks: false), ["Q"])
        XCTAssertEqual(StageLegend.tutorialKeycaps([.scan], scheme: .keys, keys, swapSticks: false), ["R"])
        XCTAssertEqual(StageLegend.tutorialKeycaps([.pause], scheme: .keys, keys, swapSticks: false), ["Esc"], "the Mac legacy table has no P")
        XCTAssertEqual(StageLegend.tutorialKeycaps([.move, .scrub], scheme: .pad, keys, swapSticks: false), ["L-Stick", "A"])
        XCTAssertEqual(StageLegend.tutorialKeycaps([.pause], scheme: .pad, keys, swapSticks: false), ["Menu"], "Menu, not Start")
        XCTAssertEqual(StageLegend.tutorialKeycaps([.floss], scheme: .pad, ctx(.wasd, family: .generic), swapSticks: false), ["left face button"])
        XCTAssertEqual(StageLegend.tutorialKeycapSlots([.move, .scrub], scheme: .pad, keys, swapSticks: false), [.init(label: "L-Stick"), .init(label: "A", token: "p:0")])
        XCTAssertEqual(StageLegend.tutorialKeycapSlots([.surge], scheme: .keys, keys, swapSticks: false), [.init(label: "Q")])
        XCTAssertEqual(StageLegend.tutorialKeycaps([.floss], scheme: .touch, keys, swapSticks: false), [])
        XCTAssertEqual(StageLegend.tutorialKeycaps([.floss], scheme: .mouse, keys, swapSticks: false), [])
        let dive = TutorialGuide.pages[TutorialGuide.pageIndex(of: .dive)]
        XCTAssertEqual(TutorialGuide.controls(for: dive, scheme: .keys, scrubMode: .hold).map(\.caps), [[.move], [.scrub]])
        XCTAssertEqual(TutorialGuide.controls(for: dive, scheme: .keys, scrubMode: .hold).map(\.label), ["Move", "Hold to scrub"])
        // iPhone and iPad: US labels and the generic family from the fallback context.
        let ios = StageLegend.Context.fallback(platform: .ios)
        XCTAssertEqual(ios.labeler.family, .generic)
        XCTAssertEqual(StageLegend.tutorialKeycaps([.pause], scheme: .pad, ios, swapSticks: false), ["right menu button"])
    }

    // MARK: Source checks (the HUD, the tutorial, the providers)

    private func source(_ path: String) throws -> String {
        try String(contentsOf: ControlMergeTests.root.appendingPathComponent(path), encoding: .utf8)
    }

    func testTheHudTemplatesItsLegendsAndNamesNoKeys() throws {
        let hud = try source("native-apple/MouthLifeApp/UI/ArcadeHudView.swift")
        XCTAssertFalse(hud.contains("Hold Space to scrub"), "no call site of the literal scrub legend is left")
        XCTAssertFalse(hud.contains("Right-click to Zip!"))
        XCTAssertTrue(hud.contains("StageLegend.moveHint("), "pause legend and focus pill")
        XCTAssertTrue(hud.contains("StageLegend.zipReadyText("))
        XCTAssertTrue(hud.contains("StageLegend.goalKeys(keysInUse:"), "the goal line names keys once in use")
        XCTAssertFalse(hud.contains("keys: false)"), "the goal line no longer drops the keys outright on the Mac")
        let root = try source("native-apple/MouthLifeApp/UI/RootContentView.swift")
        XCTAssertTrue(root.contains("legend: coordinator.stageLegend"))
    }

    func testTheTutorialDrawsTheLiveKeycaps() throws {
        let guide = try source("native-apple/Sources/MouthLifeCore/Config/TutorialGuide.swift")
        XCTAssertFalse(guide.contains("TutorialControlHint(keys:"), "no key or button names in the guide")
        XCTAssertFalse(guide.contains("\"Start\""))
        XCTAssertFalse(guide.contains("\"L-Stick\""))
        let view = try source("native-apple/MouthLifeApp/UI/TutorialView.swift")
        XCTAssertTrue(view.contains("StageLegend.tutorialKeycapSlots("))
        XCTAssertFalse(view.contains("buttonKeys("))
    }

    func testTheLayoutIsReadOnlyByTheKeyLabelProvider() throws {
        let fm = FileManager.default
        var offenders: [String] = []
        for dir in ["native-apple/MouthLifeApp", "native-apple/Sources"] {
            let base = ControlMergeTests.root.appendingPathComponent(dir)
            let files = fm.enumerator(at: base, includingPropertiesForKeys: nil)!.compactMap { $0 as? URL }.filter { $0.pathExtension == "swift" }
            for file in files where file.lastPathComponent != "MacKeyLabelProvider.swift" {
                let text = try String(contentsOf: file, encoding: .utf8)
                if text.contains("UCKeyTranslate") || text.contains("TISCopy") || text.contains("kTISProperty") { offenders.append(file.lastPathComponent) }
            }
        }
        XCTAssertEqual(offenders, [])
        let provider = try source("native-apple/MouthLifeApp/Render/MacKeyLabelProvider.swift")
        XCTAssertTrue(provider.contains("@MainActor"))
        XCTAssertTrue(provider.contains("keyboardSelectionDidChangeNotification"), "the cache is cleared when the input source changes")
        XCTAssertTrue(provider.contains("TISCopyCurrentASCIICapableKeyboardLayoutInputSource"), "IMEs with no layout data fall back")
        XCTAssertTrue(provider.contains("kUCKeyTranslateNoDeadKeysBit"), "a dead key gives its base character")
        XCTAssertTrue(provider.contains("ControlLegend.macKeyLabel("))
        let glyphs = try source("native-apple/MouthLifeApp/Render/PadGlyphProvider.swift")
        XCTAssertTrue(glyphs.contains("sfSymbolsName"), "element symbols on the mapped path first")
        XCTAssertTrue(glyphs.contains("PadGlyphTable.family(productCategory:"))
        XCTAssertTrue(glyphs.contains("GCController.current"), "the controller last used")
        XCTAssertTrue(glyphs.contains("PadGlyphTable.resolve(choice:"), "a stored choice overrides detection")
        let project = try source("native-apple/MouthLife.xcodeproj/project.pbxproj")
        for name in ["MacKeyLabelProvider.swift", "PadGlyphProvider.swift"] {
            XCTAssertTrue(project.contains("/* \(name) in Sources */"), name)
        }
    }
}
