#if os(macOS)
import MouthLifeCore
import SwiftUI

/// The Mac's note on Home that a newer version is in the App Store (owner's approval, 2026-12-18):
/// "MouthLife 1.2.0 is in the App Store", with Update and a close button. It sits at the bottom of
/// Home, beside the ? and clear of the mouth and the buttons, and only while nothing else is in that
/// row. Update asks the grown-up question first, like every link that leaves the app, then opens the
/// App Store page; the close button waves this version away for good (`StoreUpdateChecker`).
///
/// One line when it fits; with large text or a narrow window the words go above the buttons.
struct StoreUpdateNotice: View {
    let version: String
    let onUpdate: () -> Void
    let onDismiss: () -> Void
    @State private var askingGrownUp = false

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 10) {
                icon
                message
                    .lineLimit(1)
                    .fixedSize()
                updateButton
                closeButton
            }
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    icon
                    message
                        .fixedSize(horizontal: false, vertical: true)
                }
                HStack(spacing: 10) {
                    updateButton
                    Spacer(minLength: 0)
                    closeButton
                }
            }
        }
        .padding(.leading, 12)
        .padding(.trailing, 6)
        .padding(.vertical, 6)
        .background(RoundedRectangle(cornerRadius: 22, style: .continuous).fill(MLTheme.cardElevated))
        .overlay(RoundedRectangle(cornerRadius: 22, style: .continuous).strokeBorder(MLTheme.cyanAccent.opacity(0.45), lineWidth: 1))
        .shadow(color: Color.black.opacity(0.3), radius: 8, x: 0, y: 4)
        .accessibilityElement(children: .contain)
        .sheet(isPresented: $askingGrownUp) {
            ParentGateView(note: L10n.t("Opens the App Store.")) {
                onUpdate()
            }
            .presentationDetents([.medium, .large])
        }
    }

    private var icon: some View {
        Image(systemName: "arrow.down.circle.fill")
            .font(.system(.body, design: .rounded, weight: .semibold))
            .foregroundStyle(MLTheme.cyanAccent)
            .accessibilityHidden(true)
    }

    private var message: some View {
        Text(L10n.t("MouthLife \(version) is in the App Store"))
            .font(.system(.subheadline, design: .rounded, weight: .semibold))
            .foregroundStyle(MLTheme.textPrimary)
    }

    private var updateButton: some View {
        Button {
            askingGrownUp = true
        } label: {
            Text(L10n.t("Update"))
                .lineLimit(1)
                .fixedSize()
        }
        .buttonStyle(MLPrimaryButtonStyle(accent: MLTheme.mintClean, darkText: true))
        .accessibilityHint(Text(L10n.t("Opens the App Store.")))
    }

    private var closeButton: some View {
        Button(action: onDismiss) {
            Image(systemName: "xmark")
                .font(.system(.footnote, design: .rounded, weight: .bold))
                .foregroundStyle(MLTheme.textSecondary)
                .frame(width: 32, height: 32)
                .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(Text(L10n.t("Not Now")))
        .help(L10n.t("Not Now"))
    }
}
#endif
