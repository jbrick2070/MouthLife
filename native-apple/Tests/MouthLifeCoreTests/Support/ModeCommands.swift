import Foundation
@testable import MouthLifeCore

// The completion bot's command streams for A14-modes (slice 2.6a), test-only. Each one plays through
// the real controls path: the bot's wishes become presses and releases of today's web keys on the
// resolver, which publishes into the mailbox; each step takes it and merges it into the session
// command (zipActive and surgeAutoReady from the session, as the step does). Movement is the base
// (the HUD stick). Its twin is tests/support/modeCommands.ts: the same streams, step for step.

/// The stick magnitude cycle A14-auto uses: full, then 0.5, just over and just under 0.06.
let modeAutoMagnitudes: [Double] = Array(repeating: 1, count: 27) + [0.5, 0.0601, 0.05]
/// A Floss press is held this many steps (0.5 s) past the bot's last wish, so a repeat fires in between.
let flossHoldSteps = 30

/// The controls a command stream drives, kept between its steps.
private final class ModeControls: @unchecked Sendable {
    var resolver: ControlResolver
    var mailbox = ControlMailbox()
    var state = ControlMergeState()
    var step = 0
    var first = true
    var holding = false
    var holdUntil = 0
    var aim: Vec2?

    init(_ settings: ControlResolver.Settings) {
        resolver = ControlResolver(table: ControlBindings.effectiveTable(ControlModel.parse(nil), platform: .web, version: .legacy), settings: settings)
    }

    func tap(_ token: String) {
        _ = resolver.press(token, lane: .dom, fresh: true)
        resolver.release(token, lane: .dom)
    }

    func merge(_ base: SessionInputCommand, _ session: WorldSession) -> SessionInputCommand {
        resolver.publish(into: &mailbox)
        return ControlMerge.merge(base, mailbox.take(), probe: session.probePos, flossLength: GameConfig.flossLength,
                                  zipActive: session.probeZip != nil, surgeAutoReady: session.surgeAutoFireReady, state: &state)
    }
}

/// Toggle (A14-modes): Space is tapped once on the first step and the latch stays on all run, so the
/// brush also scrubs standing still (at a gap mouth, while cracking armour), unlike hold. Floss, Surge
/// and Scan are taps of their keys whenever the bot wants them; movement is the bot's, at full speed.
func toggleModeCommand() -> BotCommandFor {
    let c = ModeControls(.init(scrubMode: .toggle, flossMode: .tap, surgeMode: .press))
    return { intent, session in
        if c.first {
            c.tap(StageKey.scrub)
            c.first = false
        }
        if intent.fireFloss { c.tap(StageKey.floss) }
        if intent.fireRinse { c.tap(StageKey.surge) }
        if intent.fireDisclose { c.tap(StageKey.scan) }
        return c.merge(SessionInputCommand(moveX: intent.moveX, moveZ: intent.moveZ, aimWorldPos: intent.aimWorldPos), session)
    }
}

/// Auto + Floss repeat + Surge auto-fire (A14-modes): scrub comes only from the auto rule (the stick
/// magnitude follows modeAutoMagnitudes, as in A14-auto); Floss is pressed when the bot wants it
/// (released and pressed again if it is still held) and held flossHoldSteps past that wish, so repeats
/// fire at the last aim and a zip made by the hold is not repeated (F13); Surge is never pressed, only
/// auto-fire fires it; Scan is a tap.
func autoRepeatFireCommand() -> BotCommandFor {
    let c = ModeControls(.init(scrubMode: .auto, flossMode: .repeat, surgeMode: .autoFire))
    return { intent, session in
        let k = modeAutoMagnitudes[c.step % modeAutoMagnitudes.count]
        if intent.fireFloss {
            if c.holding { c.resolver.release(StageKey.floss, lane: .dom) }
            _ = c.resolver.press(StageKey.floss, lane: .dom, fresh: true)
            c.holding = true
            c.holdUntil = c.step + flossHoldSteps
            c.aim = intent.aimWorldPos
        } else if c.holding && c.step >= c.holdUntil {
            c.resolver.release(StageKey.floss, lane: .dom)
            c.holding = false
            c.aim = nil
        }
        if intent.fireDisclose { c.tap(StageKey.scan) }
        c.step += 1
        return c.merge(SessionInputCommand(moveX: intent.moveX * k, moveZ: intent.moveZ * k, aimWorldPos: c.holding ? c.aim : nil), session)
    }
}
