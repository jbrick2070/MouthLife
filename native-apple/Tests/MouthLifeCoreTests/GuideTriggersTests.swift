import Foundation
import XCTest
@testable import MouthLifeCore

/// DESIGN-212 lane G: the How to Play guide triggers on every platform and input, and its cards show
/// the 2.12 keys and the scrub mode in force for the input in use. The vectors are the web's
/// (tests/fixtures/tutorialGuide.json, read by tests/guideTriggers.test.ts); the source checks pin
/// the app's guide, which has no UI test target.
final class GuideTriggersTests: XCTestCase {
    static let root = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()

    lazy var fixture: [String: Any] = {
        let data = try! Data(contentsOf: Self.root.appendingPathComponent("tests/fixtures/tutorialGuide.json"))
        return try! JSONSerialization.jsonObject(with: data) as! [String: Any]
    }()

    private func cases(_ key: String) -> [[String: Any]] { fixture[key] as! [[String: Any]] }
    private func source(_ path: String) throws -> String {
        try String(contentsOf: Self.root.appendingPathComponent(path), encoding: .utf8)
    }
    private func page(_ id: String) -> TutorialPage {
        TutorialGuide.pages[TutorialGuide.pageIndex(of: TutorialPageId(rawValue: id)!)]
    }
    private func mode(_ value: Any?) -> ScrubMode { ScrubMode(rawValue: value as! String)! }

    // MARK: A52, the cards by scrub mode

    func testTheCardsFollowTheScrubMode() {
        for c in cases("hints") {
            let scheme = TutorialInputScheme(rawValue: c["scheme"] as! String)!
            let got = TutorialGuide.controls(for: page(c["page"] as! String), scheme: scheme, scrubMode: mode(c["scrubMode"]))
            let want = (c["expect"] as! [[String: Any]]).map { h in
                TutorialControlHint(caps: (h["caps"] as! [String]).map { TutorialKeyRef(rawValue: $0)! },
                                    label: h["label"] as! String, optional: (h["optional"] as? Bool) ?? false)
            }
            XCTAssertEqual(got, want, "\(c["page"]!) \(c["scheme"]!) \(c["scrubMode"]!)")
        }
    }

    func testTheControlsCardFollowsTheScrubMode() {
        for c in cases("buttonCaps") {
            let action = TutorialButtonAction(rawValue: c["action"] as! String)!
            XCTAssertEqual(TutorialGuide.buttonCaps(for: action, scrubMode: mode(c["scrubMode"])).map(\.rawValue),
                           c["expect"] as! [String], "\(action) \(c["scrubMode"]!)")
        }
    }

    func testTheAutoScrubKeyRefIsItsAction() {
        XCTAssertEqual(TutorialKeyRef.toggleAutoScrub.action, .toggleAutoScrub)
    }

    // MARK: A53, the keycaps from a v2 table

    func testTheGuideDrawsTheV2Keys() {
        for c in cases("keycaps") {
            let name = c["name"] as! String
            let stored = c["stored"] as? String
            let scheme = TutorialInputScheme(rawValue: c["scheme"] as! String)!
            let model = ControlModel.parse(stored, version: .v2)
            var table = StageControls.table(stored: stored, platform: .mac, version: .v2)
            for (cls, actions) in (c["clear"] as? [String: [String]]) ?? [:] {
                for action in actions { table[BindingClass(rawValue: cls)!, ControlAction(rawValue: action)!] = [] }
            }
            let legend = StageLegend.Context(
                table: table,
                scheme: .wasd,
                labeler: ControlLabeler(family: PadFamily(rawValue: c["family"] as! String)!, learned: c["labels"] as! [String: String]),
                defaults: StageControls.defaultsTable(model: model, platform: .mac, version: .v2)
            )
            let scrub = scheme == .pad ? model.padScrubMode : model.scrubMode
            let expect = c["expect"] as! [String: Any]
            let dive = TutorialGuide.drawnHints(for: page("dive"), scheme: scheme, scrubMode: scrub, swapSticks: model.swapSticks, legend)
            let wantDive = (expect["dive"] as! [[String: Any]]).map { ($0["caps"] as! [String], $0["label"] as! String) }
            XCTAssertEqual(dive.map { $0.keys.map(\.label) }, wantDive.map(\.0), name)
            XCTAssertEqual(dive.map(\.label), wantDive.map(\.1), name)
            XCTAssertEqual(StageLegend.tutorialKeycaps(TutorialGuide.buttonCaps(for: .move, scrubMode: scrub), scheme: scheme, legend,
                                                   swapSticks: model.swapSticks),
                           expect["move"] as! [String], name)
            for tool in ["floss", "surge", "scan"] {
                let keys = TutorialGuide.drawnHints(for: page(tool), scheme: scheme, scrubMode: scrub, swapSticks: model.swapSticks, legend).flatMap { $0.keys.map(\.label) }
                XCTAssertEqual(keys, expect[tool] as! [String], "\(name) \(tool)")
            }
            XCTAssertEqual(StageLegend.tutorialKeycaps(TutorialGuide.buttonCaps(for: .pause, scrubMode: scrub), scheme: scheme, legend,
                                                   swapSticks: model.swapSticks),
                           expect["pause"] as! [String], name)
        }
    }

    // MARK: A54, the scheme the guide opens with

    /// An inUse env: unset fields from a desktop web browser that has seen nothing, with the Keyboard &
    /// Mouse and Controller sections on iPhone and iPad.
    private func inUseEnv(_ d: [String: Any]) -> ControlsGuide.Env {
        let platform = ControlsGuide.Platform(rawValue: d["platform"] as! String)!
        var e = ControlsGuide.Env(platform: platform)
        e.coarse = d["coarse"] as? Bool ?? false
        e.fine = d["fine"] as? Bool ?? true
        e.maxTouchPoints = d["maxTouchPoints"] as? Int ?? 0
        e.keyboardSeen = d["keyboardSeen"] as? Bool ?? false
        e.padName = d["padName"] as? String
        e.lastGameplayInput = (d["lastGameplayInput"] as? String).flatMap(ControlsGuide.Input.init(rawValue:))
        let ios = platform == .iphone || platform == .ipad
        e.iosKeyboard = d["iosKeyboard"] as? Bool ?? ios
        e.iosController = d["iosController"] as? Bool ?? ios
        e.padActive = d["padActive"] as? Bool ?? false
        e.touchSeen = d["touchSeen"] as? Bool ?? false
        return e
    }

    func testTheGuideOpensOnTheControlsScreensInput() {
        let all = cases("inUse")
        XCTAssertGreaterThanOrEqual(all.count, 10)
        for c in all {
            let env = inUseEnv(c["env"] as! [String: Any])
            XCTAssertEqual(TutorialGuide.scheme(for: ControlsGuide.opensOn(env)).rawValue, c["expect"] as! String, c["name"] as! String)
        }
    }

    func testTheHomeGuideAndTheControlsScreenReadOneRule() throws {
        let view = try source("native-apple/MouthLifeApp/UI/TutorialView.swift")
        XCTAssertFalse(view.contains("scheme: TutorialInputScheme = "), "every opener states the scheme")
        XCTAssertTrue(view.contains("public static func inUseScheme(lastGameplayInput: ControlsGuide.Input?) -> TutorialInputScheme {"))
        XCTAssertTrue(view.contains("TutorialGuide.scheme(for: ControlsGuide.opensOn("))
        XCTAssertTrue(view.contains("ControlsGuide.nativeEnv("))
        XCTAssertTrue(view.contains("ControlsGuide.padName("))
        XCTAssertFalse(view.contains("pickInputScheme"))
        XCTAssertFalse(view.contains("gamepadConnected"))
        XCTAssertFalse(view.contains("coarsePointer"))
        XCTAssertFalse(view.contains("extendedGamepad != nil }"), "a connected controller alone does not pick the pad cards")
        XCTAssertFalse(view.contains("platformScheme"))
        // The scrub mode of each class comes from the stored controls value.
        XCTAssertTrue(view.contains("ControlSettingsStore().raw()"))
        XCTAssertTrue(view.contains(".padScrubMode"))
        let root = try source("native-apple/MouthLifeApp/UI/RootContentView.swift")
        XCTAssertTrue(root.contains("scheme: TutorialView.inUseScheme(lastGameplayInput: coordinator.lastGameplayInput)"))
        let coordinator = try source("native-apple/MouthLifeApp/AppCoordinator.swift")
        XCTAssertTrue(coordinator.contains("sceneController.controls.lastGameplayFromPad ? .pad : nil"))
        let controls = try source("native-apple/MouthLifeApp/UI/Sheets/ControlsScreen.swift")
        XCTAssertTrue(controls.contains("scheme: ControlsScreenCopy.tutorialScheme(input, platform: platform)"))
        XCTAssertTrue(controls.contains("ControlsGuide.nativeEnv("))
        XCTAssertTrue(controls.contains("lastGameplayInput: startInput"))
        XCTAssertTrue(controls.contains("ControlsGuide.padName("))
        XCTAssertFalse(controls.contains("padName = pad?.vendorName"))
        // Both screens read the same live facts.
        XCTAssertTrue(controls.contains("TutorialView.livePadFacts"))
        XCTAssertTrue(controls.contains("TutorialView.guidePlatform"))
        XCTAssertTrue(controls.contains("TutorialView.keyboardAttached"))
        // Every way into the Controls screen says the last gameplay input.
        XCTAssertTrue(root.contains("lastGameplayInput: coordinator.lastGameplayInput"))
        let settings = try source("native-apple/MouthLifeApp/UI/Sheets/ProfileAndSettingsSheet.swift")
        XCTAssertTrue(settings.contains("let lastGameplayInput: ControlsGuide.Input?"))
        XCTAssertEqual(settings.components(separatedBy: "startInput: lastGameplayInput").count - 1, 2, "both ControlsScreen calls")
        let core = try source("native-apple/Sources/MouthLifeCore/Config/TutorialGuide.swift")
        XCTAssertFalse(core.contains("pickInputScheme"))
    }

    // MARK: F5.3 (DESIGN-212 §4.3), the button picture states its scrub mode

    func testEveryButtonPictureStatesItsScrubMode() throws {
        let view = try source("native-apple/MouthLifeApp/UI/TutorialView.swift")
        let decl = try XCTUnwrap(view.range(of: "struct TutorialButtonPicture: View {"))
        let body = try XCTUnwrap(view.range(of: "var body: some View", range: decl.upperBound..<view.endIndex))
        let fields = String(view[decl.upperBound..<body.lowerBound])
        XCTAssertTrue(fields.contains("let scrubMode: ScrubMode\n"), "the picture's scrub mode has no default")
        XCTAssertFalse(fields.contains("scrubMode: ScrubMode ="))
        let app = Self.root.appendingPathComponent("native-apple/MouthLifeApp")
        let files = try XCTUnwrap(FileManager.default.enumerator(at: app, includingPropertiesForKeys: nil))
        var calls = 0
        for case let url as URL in files where url.pathExtension == "swift" {
            let text = try String(contentsOf: url, encoding: .utf8)
            var from = text.startIndex
            while let hit = text.range(of: "TutorialButtonPicture(", range: from..<text.endIndex) {
                let line = text[hit.lowerBound..<(text[hit.upperBound...].firstIndex(of: "\n") ?? text.endIndex)]
                XCTAssertTrue(line.contains("scrubMode:"), "\(url.lastPathComponent): \(line)")
                calls += 1
                from = hit.upperBound
            }
        }
        XCTAssertEqual(calls, 2, "the guide's controls card and the Controls screen's Touch picture")
    }

    // MARK: A55, the triggers

    func testTheHomeOfferVectors() {
        for c in cases("gate") {
            let start = c["start"] as! [String: Any]
            var progress = TutorialProgress(offers: start["offers"] as! Int, opened: start["opened"] as! Bool)
            for launch in c["launches"] as! [[[String: Any]]] {
                var gate = TutorialGate(progress: progress)
                for step in launch {
                    let op = step["op"] as! String
                    switch op {
                    case "enterHome": gate.enterHome()
                    case "dismissOffer": gate.dismissOffer()
                    case "markOpened": gate.markOpened()
                    default: XCTFail(op)
                    }
                    XCTAssertEqual(gate.isOfferVisible, step["visible"] as! Bool, "\(c["name"]!) \(op)")
                    XCTAssertEqual(gate.progress, TutorialProgress(offers: step["offers"] as! Int, opened: step["opened"] as! Bool), "\(c["name"]!) \(op)")
                }
                progress = gate.progress
            }
        }
    }

    func testEveryHomeEntryAndEveryDiveGoesThroughTheGuide() throws {
        let coordinator = try source("native-apple/MouthLifeApp/AppCoordinator.swift")
        XCTAssertTrue(coordinator.contains("if next == .hub {\n            enterHomeForTutorial()"), "every route into Home offers the guide")
        // The only direct writes are the screenshot launch arguments.
        let writes = coordinator.components(separatedBy: "mode = .hub").count - 1
        XCTAssertEqual(writes, 2)
        let args = try XCTUnwrap(coordinator.range(of: "if arg == \"--mode=hub\" {"))
        let argsEnd = try XCTUnwrap(coordinator.range(of: "hasPrefix(\"--finishes=\")", range: args.upperBound..<coordinator.endIndex))
        var from = coordinator.startIndex
        while let hit = coordinator.range(of: "mode = .hub", range: from..<coordinator.endIndex) {
            XCTAssertTrue(hit.lowerBound > args.lowerBound && hit.lowerBound < argsEnd.lowerBound, "mode = .hub outside the launch arguments")
            from = hit.upperBound
        }
        XCTAssertTrue(coordinator.contains("openTutorial(startingAt: .dive)"))
        XCTAssertTrue(coordinator.contains("tutorialOffersDefaultsKey, tutorialOpenedDefaultsKey, tutorialEditionDefaultsKey"))
        let root = try source("native-apple/MouthLifeApp/UI/RootContentView.swift")
        XCTAssertEqual(root.components(separatedBy: "onLaunchWorld:").count - 1, 1)
        XCTAssertTrue(root.contains("onLaunchWorld: { wid in coordinator.diveFromHome(wid) }"))
    }

    func testAnAppStoreBuildIgnoresTheScreenshotArguments() throws {
        let coordinator = try source("native-apple/MouthLifeApp/AppCoordinator.swift")
        let start = try XCTUnwrap(coordinator.range(of: "private func applyLaunchArgumentsIfPresent() {"))
        let end = try XCTUnwrap(coordinator.range(of: "\n    }\n", range: start.upperBound..<coordinator.endIndex))
        let body = coordinator[start.upperBound..<end.lowerBound]
        let gate = try XCTUnwrap(body.range(of: "guard AppDiagnostics.isTestBuild else { return }"))
        for loop in ["--world=", "--mode=arcade", "--win", "--finale=", "--sheet=", "--tutorial"] {
            let first = try XCTUnwrap(body.range(of: "\"\(loop)"), loop)
            XCTAssertTrue(first.lowerBound > gate.upperBound, "\(loop) is read before the test-build check")
        }
    }

    // MARK: A56, the guide by keyboard

    func testTheGuideWorksByKeyboard() throws {
        let view = try source("native-apple/MouthLifeApp/UI/TutorialView.swift")
        XCTAssertTrue(view.contains(".keyboardShortcut(.defaultAction)"), "Return turns the page")
        XCTAssertTrue(view.contains("@FocusState"))
        XCTAssertTrue(view.contains(".focusable()"))
        XCTAssertTrue(view.contains(".focusEffectDisabled()"))
        XCTAssertTrue(view.contains(".onAppear { cardFocused = true }"))
        XCTAssertTrue(view.range(of: #"\.onKeyPress\(\.escape[^\n]*\{[^}]*onClose\(\)"#, options: .regularExpression) != nil, "Esc closes")
        XCTAssertTrue(view.range(of: #"\.onKeyPress\(\.leftArrow[^\n]*\{[^}]*turn\(-1\)"#, options: .regularExpression) != nil, "Left goes back")
        XCTAssertTrue(view.range(of: #"\.onKeyPress\(\.rightArrow[^\n]*\{[^}]*turn\(1\)"#, options: .regularExpression) != nil, "Right goes on")
        XCTAssertFalse(view.contains(".onExitCommand"))
        XCTAssertFalse(view.contains(".onMoveCommand"))
        // The keys reach the card wherever focus sits in it (the card, Skip, Back or Next): the handlers
        // sit on the one view that holds both layouts, and the focus comes back on every page turn.
        let fits = try XCTUnwrap(view.range(of: "ViewThatFits(in: .vertical) {"))
        let focused = try XCTUnwrap(view.range(of: ".focused($cardFocused)"))
        let escape = try XCTUnwrap(view.range(of: ".onKeyPress(.escape"))
        let placed = try XCTUnwrap(view.range(of: ".placed(inOptional: cardRect)"))
        XCTAssertTrue(fits.lowerBound < focused.lowerBound && focused.lowerBound < escape.lowerBound && escape.lowerBound < placed.lowerBound)
        let turn = try XCTUnwrap(view.range(of: "private func turn(_ delta: Int) {"))
        XCTAssertNotNil(view.range(of: "cardFocused = true", range: turn.upperBound..<view.endIndex), "a page turn keeps the focus")
        XCTAssertTrue(view.contains("Text(L10n.t(TutorialGuide.Copy.skip))"), "Skip stays")
    }

    // MARK: A57, the edition

    func testTheEditionIsTheWebsAndEarlierEditionsAreOfferedAgain() {
        let edition = fixture["edition"] as! Int
        XCTAssertEqual(TutorialGuide.edition, edition)
        for saved in 0..<edition {
            XCTAssertEqual(TutorialGuide.progress(offers: 3, opened: true, savedEdition: saved), TutorialProgress(), "edition \(saved)")
            var gate = TutorialGate(progress: TutorialGuide.progress(offers: 3, opened: true, savedEdition: saved))
            XCTAssertTrue(gate.enterHome())
            XCTAssertTrue(gate.isOfferVisible)
        }
    }
}
