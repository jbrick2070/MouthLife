#if os(macOS)
import AppKit
import Carbon.HIToolbox
import MouthLifeCore

/// The printed labels of the printable keys on the Mac's current keyboard layout (slice 2.5; DESIGN
/// §2.9, A10): what each key types with no modifiers, read with `UCKeyTranslate` and normalised by
/// `ControlLegend.macKeyLabel` (so "ù" shows "Ù" and "ß" stays). The legends fall back to the US table
/// for a key with no label here.
///
/// Main actor only (Text Input Sources calls off the main thread race). The labels are read once per
/// layout and cached; the cache is cleared when the input source changes, and the stage lets go of
/// every key at the same moment (X3, `MouthLife3DViewport.inputSourceChanged`). The only file that
/// reads the layout.
@MainActor
final class MacKeyLabelProvider {
    static let shared = MacKeyLabelProvider()

    private var cache: [String: String]?
    private var observer: NSObjectProtocol?

    private init() {
        observer = NotificationCenter.default.addObserver(
            forName: NSTextInputContext.keyboardSelectionDidChangeNotification, object: nil, queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated { self?.cache = nil }
        }
    }

    /// Labels by token (`k:<HID>`) for every printable key the layout types.
    func labels() -> [String: String] {
        if let cache { return cache }
        let fresh = Self.readLayout()
        cache = fresh
        return fresh
    }

    /// The layout's Unicode key data: the current input source's, else the ASCII-capable one (some
    /// input methods carry none), else nil (US labels).
    private static func layoutData() -> Data? {
        if let data = layoutData(TISCopyCurrentKeyboardLayoutInputSource()?.takeRetainedValue()) { return data }
        return layoutData(TISCopyCurrentASCIICapableKeyboardLayoutInputSource()?.takeRetainedValue())
    }

    private static func layoutData(_ source: TISInputSource?) -> Data? {
        guard let source, let raw = TISGetInputSourceProperty(source, kTISPropertyUnicodeKeyLayoutData) else { return nil }
        return Unmanaged<CFData>.fromOpaque(raw).takeUnretainedValue() as Data
    }

    private static func readLayout() -> [String: String] {
        guard let data = layoutData() else { return [:] }
        let keyboardType = UInt32(LMGetKbdType())
        var out: [String: String] = [:]
        data.withUnsafeBytes { (buffer: UnsafeRawBufferPointer) in
            guard let layout = buffer.baseAddress?.assumingMemoryBound(to: UCKeyboardLayout.self) else { return }
            // Letters, digits and punctuation: the keys whose US label is one character.
            for row in ControlBindings.keyRows where row.name.count == 1 {
                var deadKeyState: UInt32 = 0
                var chars = [UniChar](repeating: 0, count: 4)
                var length = 0
                let status = UCKeyTranslate(
                    layout, row.macKeyCode, UInt16(kUCKeyActionDisplay), 0, keyboardType,
                    OptionBits(1 << kUCKeyTranslateNoDeadKeysBit), // a dead key gives its own character
                    &deadKeyState, chars.count, &length, &chars
                )
                guard status == noErr, length > 0 else { continue }
                if let label = ControlLegend.macKeyLabel(String(utf16CodeUnits: chars, count: length)) {
                    out[row.hid.token] = label
                }
            }
        }
        return out
    }
}
#endif
