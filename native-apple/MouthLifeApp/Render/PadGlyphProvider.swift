import GameController
import MouthLifeCore
#if os(macOS)
import AppKit
#else
import UIKit
#endif

/// Controller button names and pictures for the legends (slice 2.5; DESIGN §2.9, K10). The family
/// comes from the stored "Button names" choice, else the controller used last (`GCController.current`,
/// its `productCategory`), else the last family seen this session, else generic. A connected
/// controller's own element symbol comes first for its buttons while the choice is automatic; the
/// family table gives the words, and the picture when the element has none.
@MainActor
enum PadGlyphProvider {
    private static var lastSeen: PadFamily?

    /// The controller to name: the one used last, else the first with a full profile.
    static var controller: GCController? {
        if let current = GCController.current, current.extendedGamepad != nil { return current }
        return GCController.controllers().first { $0.extendedGamepad != nil }
    }

    static func family(choice: PadGlyphs) -> PadFamily {
        let detected = controller.map { PadGlyphTable.family(productCategory: $0.productCategory) }
        if let detected { lastSeen = detected }
        return PadGlyphTable.resolve(choice: choice, detected: detected, lastSeen: lastSeen, host: .apple)
    }

    /// The view the stage reads for a controller (slice 2.9, F9): unmapped once the controls settings
    /// have controller overrides and the controller has an unmapped view, else mapped. iPhone and iPad
    /// have no controller play until 3.4, so theirs is mapped.
    static func source(_ controller: GCController) -> PadInputSource {
        #if os(macOS)
        return PadInputSource.choose(model: ControlModel.parse(ControlSettingsStore().raw()),
                                     unmappedAvailable: controller.input.unmapped != nil)
        #else
        return .mapped
        #endif
    }

    /// The connected controller's own symbol for a `p:<i>` token, or nil (the table's words then).
    /// Only while the button names follow the controller. While the stage reads the unmapped view the
    /// symbol is the button's own (`unmappedSfSymbolsName`), not the one a system remap gave it.
    static func symbolName(_ token: String, choice: PadGlyphs) -> String? {
        guard choice == .auto, let controller, let pad = controller.extendedGamepad, token.hasPrefix("p:"),
              let index = Int(token.dropFirst(2)), let element = element(pad, index) else { return nil }
        let unmapped = source(controller) == .unmapped
        guard let name = unmapped ? element.unmappedSfSymbolsName : element.sfSymbolsName else { return nil }
        #if os(macOS)
        return NSImage(systemSymbolName: name, accessibilityDescription: nil) == nil ? nil : name
        #else
        return UIImage(systemName: name) == nil ? nil : name
        #endif
    }

    /// The element at a standard index (`PadButtons`, the web's standard mapping).
    private static func element(_ pad: GCExtendedGamepad, _ index: Int) -> GCControllerElement? {
        switch index {
        case 0: pad.buttonA
        case 1: pad.buttonB
        case 2: pad.buttonX
        case 3: pad.buttonY
        case 4: pad.leftShoulder
        case 5: pad.rightShoulder
        case 6: pad.leftTrigger
        case 7: pad.rightTrigger
        case 8: pad.buttonOptions
        case 9: pad.buttonMenu
        case 10: pad.leftThumbstickButton
        case 11: pad.rightThumbstickButton
        case 12: pad.dpad.up
        case 13: pad.dpad.down
        case 14: pad.dpad.left
        case 15: pad.dpad.right
        default: nil
        }
    }
}

/// The Controller section's note about System Settings (slice 2.9, F9), for the Controls screen
/// (lane N shows it under the Controller section): the translated note while the stage reads the
/// unmapped view, else nil. A controller with no unmapped view keeps the system remap, so no note.
@MainActor
enum PadSourceNoteProvider {
    static var note: String? {
        guard let controller = PadGlyphProvider.controller else { return nil }
        return ControlsNoticeCopy.padSourceNote(PadGlyphProvider.source(controller), translate: { L10n.t($0) })
    }
}

/// The legends' context (slice 2.5): the live table, the layout's labels, the controller family and
/// the catalog, for a legend scheme. The HUD, the tutorial and the Controls screen read it, so they
/// never disagree with the game. iPhone and iPad (3.3, 3.4): the iOS table, the labels learned from
/// the keys pressed (`IOSKeyLabelProvider`; US labels until then) and the controller's family.
@MainActor
enum ControlLegendProvider {
    private static var cachedRaw: String??
    private static var cachedModel = ControlModel.parse(nil)

    private static func model(_ raw: String?) -> ControlModel {
        if cachedRaw != .some(raw) {
            cachedRaw = .some(raw)
            cachedModel = ControlModel.parse(raw)
        }
        return cachedModel
    }

    /// The stored "Button names" choice.
    static var padGlyphs: PadGlyphs { model(ControlSettingsStore().raw()).padGlyphs }

    static func context(scheme: ControlLegend.Scheme) -> StageLegend.Context {
        #if os(macOS)
        let raw = ControlSettingsStore().raw()
        let model = model(raw)
        let labeler = ControlLabeler(
            family: PadGlyphProvider.family(choice: model.padGlyphs),
            learned: MacKeyLabelProvider.shared.labels(),
            translate: { L10n.t($0) }
        )
        return StageLegend.Context(table: ControlBindings.effectiveTable(model, platform: .mac, version: ControlModel.defaultsVersion),
                                   scheme: scheme, labeler: labeler,
                                   defaults: StageControls.defaultsTable(model: model, platform: .mac))
        #else
        let raw = ControlSettingsStore().raw()
        let model = model(raw)
        let labeler = ControlLabeler(
            family: PadGlyphProvider.family(choice: model.padGlyphs),
            learned: IOSKeyLabelProvider.shared.labels,
            translate: { L10n.t($0) }
        )
        return StageLegend.Context(table: ControlBindings.effectiveTable(model, platform: .ios, version: ControlModel.defaultsVersion),
                                   scheme: scheme, labeler: labeler,
                                   defaults: StageControls.defaultsTable(model: model, platform: .ios))
        #endif
    }
}

#if os(iOS)
/// The printed labels of the keys pressed on an iPad or iPhone keyboard (slice 3.3; DESIGN §2.9, F17):
/// iOS has no API that reads the layout, so the label of each key is learned from
/// `UIKey.charactersIgnoringModifiers` when it is pressed with no modifiers (`IOSKeyboard.learnedLabel`)
/// and kept in memory for this run. Keys not pressed yet show the US label. Main actor only.
@MainActor
final class IOSKeyLabelProvider {
    static let shared = IOSKeyLabelProvider()
    /// Labels by token (`k:<HID>`).
    private(set) var labels: [String: String] = [:]

    func learn(token: String, characters: String, modifierFlags: Int) {
        guard let label = IOSKeyboard.learnedLabel(characters: characters, modifierFlags: modifierFlags),
              labels[token] != label else { return }
        labels[token] = label
    }
}
#endif
