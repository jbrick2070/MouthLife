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

    /// The connected controller's own symbol for a `p:<i>` token on the mapped path, or nil (the
    /// table's words then). Only while the button names follow the controller.
    static func symbolName(_ token: String, choice: PadGlyphs) -> String? {
        guard choice == .auto, let pad = controller?.extendedGamepad, token.hasPrefix("p:"),
              let index = Int(token.dropFirst(2)), let name = element(pad, index)?.sfSymbolsName else { return nil }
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

/// The legends' context (slice 2.5): the live table, the layout's labels, the controller family and
/// the catalog, for a legend scheme. The HUD, the tutorial and the Controls screen read it, so they
/// never disagree with the game. iPhone and iPad: their table, US labels and the generic family.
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
                                   scheme: scheme, labeler: labeler)
        #else
        return StageLegend.Context.fallback(platform: .ios, scheme: scheme, translate: { L10n.t($0) })
        #endif
    }
}
