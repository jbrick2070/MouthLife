import Foundation
import simd

// MARK: - The camera: Brush-Along moment by moment, and the numbers every other screen reads
//
// Web twin: `src/engine/render/brushCamera.ts`. Same function names, same numbers; a constant here
// is the same words in SCREAMING_CASE there (`followRateBrush` = `FOLLOW_RATE_BRUSH`). The same test
// cases run on both sides (`BrushCameraTests.swift`, `tests/brushCamera.test.ts`): change both files
// together, then run both suites.
//
// Conventions (both editions). The camera orbits a look point:
// `pos = look + dist * (sin(yaw) cos(pitch), sin(pitch), cos(yaw) cos(pitch))`. It sits on +Z looking
// toward -Z, so +X is screen-right. Positive yaw puts the camera on the patient's right, which is
// screen-right, as in a bathroom mirror (AGENTS.md 2.2): never flip it. Positive pitch looks down
// from above (the lower arch), negative looks up from below (the upper arch). Radians, world units,
// seconds; field of view in degrees. "Arch-local" points are measured from the arch's origin
// (32, 0.4, 16); the upper arch is the lower one mirrored at `y = 3.2`.
//
// Pure: plain Double and SIMD values, no state and nothing allocated, so the 120 Hz render loop may
// call any of it every frame. The brush and floss pick themselves are posed by the renderers; this
// file only supplies the point the camera follows on them (`brushContactLocal`, `flossContactLocal`)
// so both editions follow the same point.

/// One jaw in a Brush-Along view: shown or not, where it sits (arch-local) and how solid it is
/// (1 full, 0.38 a dimmed hint of the opposite jaw).
public struct BrushCameraJaw: Equatable, Sendable {
    public var visible: Bool
    public var offset: SIMD3<Double>
    public var opacity: Double

    public init(visible: Bool, offset: SIMD3<Double>, opacity: Double) {
        self.visible = visible
        self.offset = offset
        self.opacity = opacity
    }
}

/// One visual timeline for the opening jaws and the liquid. Changing 30/60 s preserves
/// percentage, so ease out the difference in remaining seconds using the pause-aware camera clock.
public struct RinseFrame: Sendable {
    private let stepDuration: Double
    private let clock: Double
    private let offset: Double
    public let finish01: Double

    public init(phase: BrushPhaseState, clockSec: Double, previous: RinseFrame? = nil) {
        stepDuration = phase.phaseDurationSec
        clock = clockSec
        let raw = BrushCamera.rinseFinish01(phase)
        if let previous {
            offset = previous.stepDuration != stepDuration
                ? previous.finish01 - raw
                : previous.offset * exp(-6 * max(0, clockSec - previous.clock))
        } else {
            offset = 0
        }
        let left = max(0, phase.phaseDurationSec - phase.phaseElapsedSec)
        finish01 = min(1, max(0, raw + offset * min(1, left / 0.45)))
    }

    /// Positive is screen-right, matching the spirit level. The liquid follows with slight inertia.
    public static func slosh(elapsedSec: Double, gyro: GyroSloshSnapshot = .idle) -> Double {
        gyro.isHandheld ? Double(min(1, max(-1, gyro.sloshPosition))) : sin(elapsedSec * 3.2) * 0.68
    }
}

/// What the Brush-Along camera reads in one frame.
public struct BrushCameraInput: Sendable {
    /// Where the session is (`BrushPhaseState.evaluate`).
    public var phase: BrushPhaseState
    public var reducedMotion: Bool
    /// The camera's own clock (the rinse's slow sway runs on it). The caller holds it still while
    /// the brush is paused or a Start card is up (`advanceCameraClock`), so the picture stands still.
    public var clockSec: Double
    /// The brush or floss contact the close-up follows, arch-local (`brushContactLocal`,
    /// `flossContactLocal`); nil when there is none (then the close-up looks at the arch's middle).
    public var contactLocal: SIMD3<Double>?
    /// Floss: the two teeth's average outward direction at the gap, as (x, z).
    public var flossOutwardXZ: SIMD2<Double>?
    /// Rinse: how far the phone is in a hand (`GyroSloshSnapshot.handheldBlend01`, 0 lying down).
    public var rinseHandheld01: Double
    /// Rinse: where the swish is, -1 left cheek .. +1 right cheek (`GyroSloshSnapshot.sloshPosition`).
    public var rinseSlosh: Double

    public init(
        phase: BrushPhaseState,
        reducedMotion: Bool,
        clockSec: Double,
        contactLocal: SIMD3<Double>? = nil,
        flossOutwardXZ: SIMD2<Double>? = nil,
        rinseHandheld01: Double = 0,
        rinseSlosh: Double = 0
    ) {
        self.phase = phase
        self.reducedMotion = reducedMotion
        self.clockSec = clockSec
        self.contactLocal = contactLocal
        self.flossOutwardXZ = flossOutwardXZ
        self.rinseHandheld01 = rinseHandheld01
        self.rinseSlosh = rinseSlosh
    }
}

/// Where the Brush-Along camera wants to be. The renderer adds a finger's turn to `yaw` and `pitch`
/// (`brushPitchClamp` on the sum), picks the distance by `isPortrait`, places the camera with
/// `orbitPosition` round the arch origin + `lookLocal`, and follows at `followRate`.
public struct BrushCameraTarget: Equatable, Sendable {
    public var yaw: Double
    public var pitch: Double
    public var distPortrait: Double
    public var distLandscape: Double
    /// The look point, arch-local.
    public var lookLocal: SIMD3<Double>
    /// 1 while a quadrant or floss arch opens zoomed out on the whole mouth, 0 close up.
    public var intro01: Double
    public var upperJaw: BrushCameraJaw
    public var lowerJaw: BrushCameraJaw

    public init(
        yaw: Double,
        pitch: Double,
        distPortrait: Double,
        distLandscape: Double,
        lookLocal: SIMD3<Double>,
        intro01: Double,
        upperJaw: BrushCameraJaw,
        lowerJaw: BrushCameraJaw
    ) {
        self.yaw = yaw
        self.pitch = pitch
        self.distPortrait = distPortrait
        self.distLandscape = distLandscape
        self.lookLocal = lookLocal
        self.intro01 = intro01
        self.upperJaw = upperJaw
        self.lowerJaw = lowerJaw
    }
}

/// A camera's place and the point it looks at, in world space.
public struct CameraPose: Equatable, Sendable {
    public var pos: SIMD3<Double>
    public var look: SIMD3<Double>

    public init(pos: SIMD3<Double>, look: SIMD3<Double>) {
        self.pos = pos
        self.look = look
    }
}

/// The floss's motion through one gap (`flossGapMotion`): how deep it is in the gap (along the
/// arch's gum direction), which tooth wall it leans on (+1 the right-hand tooth, -1 the left) and
/// its small saw toward the cheek.
public struct FlossGapMotion: Equatable, Sendable {
    public var depthIntoGap: Double
    public var leanSide: Double
    public var sawZ: Double

    public init(depthIntoGap: Double, leanSide: Double, sawZ: Double) {
        self.depthIntoGap = depthIntoGap
        self.leanSide = leanSide
        self.sawZ = sawZ
    }
}

public enum BrushCamera {
    // MARK: The picture (every screen)

    /// Narrower than this (width / height) is a portrait picture: a phone or an iPad upright. A
    /// foldable's near-square inner screen (about 0.9) gets the landscape framing.
    public static let portraitAspect: Double = 0.85
    /// Degrees of field of view added per unit of aspect below `portraitAspect`, so an upright phone
    /// still shows the whole arch ...
    public static let portraitFovGainDeg: Double = 46.0
    /// ... up to this.
    public static let maxFovDeg: Double = 64.5

    // MARK: Following (each frame: `pos += (target - pos) * followFactor`)

    public static let followRateBrush: Double = 6.8
    /// Reduce Motion while brushing, flossing and rinsing: a slow, calm follow.
    public static let followRateBrushReducedMotion: Double = 2.4
    /// Arrival, Home, a city stage and the score screen.
    public static let followRateOther: Double = 7.5

    // MARK: A finger turning the view (Home and Brush-Along; points, or CSS pixels on the web)

    public static let dragYawPerPoint: Double = -0.0055
    public static let dragPitchPerPoint: Double = 0.0035
    /// Brush-Along: how far a finger may turn the view from the guided angle.
    public static let brushOrbitYawLimit: Double = 0.85
    public static let brushOrbitPitchLimit: Double = 0.45
    /// Brush-Along: the guided pitch plus the finger's never goes past this either way.
    public static let brushPitchClamp: Double = 0.92
    /// Brush-Along: let go, the finger's turn eases back by `exp(-easeBackRate * dt)` a frame.
    public static let easeBackRate: Double = 2.2

    // MARK: Home (the companion arch)

    public static let hubCenter = SIMD3<Double>(32.0, 1.4, 15.6)
    /// Upright, the camera stands where the whole arch is just inside the picture's sides (`hubDistPortrait`):
    /// this much of the width stays free at each side.
    public static let hubSideAir: Double = 0.03
    /// The companion arch's widest places (the gum's outer edge), in the world: how far each is from the middle,
    /// its height and its depth. The web holds the same numbers (brushCamera.ts).
    public static let hubArchOutline: [SIMD3<Double>] = [
        SIMD3(12.45, -0.15, 14.6), SIMD3(12.35, -0.15, 16.1), SIMD3(12.1, -0.15, 17.0), SIMD3(11.55, -0.15, 18.1),
    ]
    public static let hubDistLandscape: Double = 22.0
    /// The look point sits this far above the orbit centre (portrait / landscape) and 1 behind it.
    public static let hubLookLiftPortrait: Double = 1.8
    public static let hubLookLiftLandscape: Double = 0.9
    public static let hubLookBack: Double = -1.0
    public static let hubRestYaw: Double = 0.0
    public static let hubRestPitch: Double = 0.34
    public static let hubYawLimit: Double = 0.85
    public static let hubPitchMin: Double = 0.18
    public static let hubPitchMax: Double = 0.82
    /// The phone's tilt in a hand (`GyroSloshSnapshot.parallaxX/Y`, -1..1) turns Home a little.
    public static let hubGyroYawGain: Double = 0.085
    public static let hubGyroPitchGain: Double = 0.048
    public static let hubGyroPitchMin: Double = 0.08
    public static let hubGyroPitchMax: Double = 0.88

    // MARK: Arrival (the crystal, the hardness line-up, fluorapatite, the Earth)

    public static let arrivalYawLimit: Double = 0.75
    public static let arrivalDragYawPerPoint: Double = -0.005
    /// The crystal showcase floats this far above the Earth.
    public static let arrivalShowcaseLift: Double = 38.0
    public static let arrivalGyroYawGain: Double = 0.085
    public static let arrivalGyroLiftGain: Double = 0.85

    // MARK: A city stage (upright and sideways): looks down from the south, never turns

    // Upright 35 degrees down and 11.2 from the look point; sideways 28 degrees and 11.75: 20% nearer
    // and lower than the 40 degrees of 2026-12-17, so the ship is a quarter bigger, shows more of its
    // side, and a full row of the city's street shows above the tooth (Fable, owner, 2026-12-18).
    public static let stageHeightPortrait: Double = 7.03
    public static let stageBackPortrait: Double = 8.18
    public static let stageHeightLandscape: Double = 6.12
    public static let stageBackLandscape: Double = 7.38
    public static let stageLookY: Double = 0.6
    public static let stageLookAhead: Double = -1.0
    /// Upright: the camera stops following the ship this far from the stage's north edge (z = 0, the
    /// skyline), south edge (z = its depth) and sides, so the tall picture stays on the tooth. The
    /// tooth is smaller than the stage (z 4.5 to 27.5 of 32, x 2.5 to 61.5 of 64) and gum fills the
    /// rest (`stageGumSouth`, `stageGumSide`). It stops early enough that the gum shows as a strip behind
    /// the thumb controls and at the side, not a third of the screen (owner, 2026-12-18), with the ship
    /// still above the controls.
    public static let stageFollowNorthMargin: Double = 10.4
    public static let stageFollowSouthMargin: Double = 9.6
    public static let stageFollowSideMargin: Double = 4.8
    public static let stageGumSouth: Double = 4.5
    public static let stageGumSide: Double = 2.5
    /// Sideways the screen is wider, so the camera stops further from the sides (any further and the
    /// ship hides under the thumb stick), and as near the south edge as ever: the gum is a thin strip there. And it looks a
    /// little further ahead (north), so the city's skyline clears the top bar (2026-12-17).
    public static let stageFollowSideMarginLandscape: Double = 7.2
    public static let stageFollowSouthMarginLandscape: Double = 7.2
    public static let stageLookAheadLandscape: Double = -3.0

    // MARK: The score screen: circles the city stage

    public static let reportRadius: Double = 22.0
    public static let reportHeight: Double = 24.0
    public static let reportLookY: Double = 0.5
    public static let reportTurnRate: Double = 0.22
    /// Reduce Motion: the score screen holds this angle instead of circling.
    public static let reportReducedMotionYaw: Double = 0.2

    // MARK: - The picture

    public static func isPortrait(aspect: Double) -> Bool {
        aspect < portraitAspect
    }

    public static func fovDeg(aspect: Double) -> Double {
        min(maxFovDeg, GameConfig.cameraBaseFovDeg + max(0, portraitAspect - aspect) * portraitFovGainDeg)
    }

    /// The camera's place on its orbit round `look`.
    public static func orbitPosition(look: SIMD3<Double>, yaw: Double, pitch: Double, dist: Double) -> SIMD3<Double> {
        look + SIMD3<Double>(
            sin(yaw) * cos(pitch) * dist,
            sin(pitch) * dist,
            cos(yaw) * cos(pitch) * dist
        )
    }

    // MARK: - Following

    public static func followRate(brushAlong: Bool, reducedMotion: Bool) -> Double {
        if brushAlong { return reducedMotion ? followRateBrushReducedMotion : followRateBrush }
        return followRateOther
    }

    /// How much of the way to its target the camera moves in a frame of `dt` seconds. A change of
    /// screen is a cut instead (the renderer snaps to the target).
    public static func followFactor(rate: Double, dt: Double) -> Double {
        1.0 - exp(-rate * max(0.001, dt))
    }

    /// The camera's own clock: runs with the frame, stands still while `held` (the brush paused, a
    /// Start card up), so nothing the camera follows moves then.
    public static func advanceCameraClock(_ clockSec: Double, dt: Double, held: Bool) -> Double {
        held ? clockSec : clockSec + dt
    }

    // MARK: - A finger turning the view

    /// Brush-Along: the finger's turn after a drag of (dx, dy) points, within its limits.
    public static func brushOrbitDrag(yaw: Double, pitch: Double, dxPoints: Double, dyPoints: Double) -> (yaw: Double, pitch: Double) {
        (
            clamp(yaw + dxPoints * dragYawPerPoint, -brushOrbitYawLimit, brushOrbitYawLimit),
            clamp(pitch + dyPoints * dragPitchPerPoint, -brushOrbitPitchLimit, brushOrbitPitchLimit)
        )
    }

    /// Brush-Along: the finger's turn after a frame with no finger on the screen.
    public static func easeBackOffset(_ offset: Double, dt: Double) -> Double {
        offset * exp(-easeBackRate * max(0.001, dt))
    }

    /// Home: the view's turn and tilt after a drag of (dx, dy) points across open space.
    public static func hubOrbitDrag(yaw: Double, pitch: Double, dxPoints: Double, dyPoints: Double) -> (yaw: Double, pitch: Double) {
        (
            clamp(yaw + dxPoints * dragYawPerPoint, -hubYawLimit, hubYawLimit),
            clamp(pitch + dyPoints * dragPitchPerPoint, hubPitchMin, hubPitchMax)
        )
    }

    /// Arrival: the turn round the crystal (or the Earth) after a drag of `dx` points.
    public static func arrivalOrbitDrag(yaw: Double, dxPoints: Double) -> Double {
        clamp(yaw + dxPoints * arrivalDragYawPerPoint, -arrivalYawLimit, arrivalYawLimit)
    }

    // MARK: - The other screens

    /// How far an upright Home's camera stands (at rest) so the arch fills the width of a picture this shape.
    public static func hubDistPortrait(aspect: Double) -> Double {
        let tanAcross = tan(fovDeg(aspect: aspect) * .pi / 360) * aspect * (1 - 2 * hubSideAir)
        let look = hubCenter + SIMD3<Double>(0, hubLookLiftPortrait, hubLookBack)
        var dist = 40.0
        // Each round moves by what the widest place still lacks in depth; the sight turns so little that four are plenty.
        for _ in 0..<4 {
            let pos = orbitPosition(look: hubCenter, yaw: hubRestYaw, pitch: hubRestPitch, dist: dist)
            let sy = look.y - pos.y
            let sz = look.z - pos.z
            let length = hypot(sy, sz)
            var short = -Double.infinity
            for p in hubArchOutline {
                let depth = ((p.y - pos.y) * sy + (p.z - pos.z) * sz) / length
                short = max(short, p.x / tanAcross - depth)
            }
            dist += short
        }
        return dist
    }

    /// Home: orbits the companion arch. `parallaxX/Y` is the phone's tilt in a hand (0 without a
    /// gyroscope); `dolly` (1 here) lets the web back off to fit its own panels.
    public static func hubCamera(
        yaw: Double,
        pitch: Double,
        portrait: Bool,
        parallaxX: Double = 0,
        parallaxY: Double = 0,
        dolly: Double = 1,
        aspect: Double = arrivalPhoneAspect
    ) -> CameraPose {
        let dist = (portrait ? hubDistPortrait(aspect: aspect) : hubDistLandscape) * dolly
        let effYaw = yaw + parallaxX * hubGyroYawGain
        let effPitch = clamp(pitch - parallaxY * hubGyroPitchGain, hubGyroPitchMin, hubGyroPitchMax)
        return CameraPose(
            pos: orbitPosition(look: hubCenter, yaw: effYaw, pitch: effPitch, dist: dist),
            look: hubCenter + SIMD3<Double>(0, portrait ? hubLookLiftPortrait : hubLookLiftLandscape, hubLookBack)
        )
    }

    /// Home's Earth hangs this far behind the arch's centre, and `homeEarthRest` high.
    public static let homeEarthDist: Double = 59.0
    public static let homeEarthRest: Double = 6.2
    /// Its size as it always was, and the reach of the ring round it, in the Earth's own units.
    public static let homeEarthScale: Double = 0.64
    public static let homeEarthReach: Double = GameConfig.earthBackdropRadius + 2.7

    /// Where Home's Earth hangs for a camera looking along `sight`: behind the arch, following the turn.
    public static func homeEarthPlace(sight: SIMD3<Double>) -> SIMD3<Double> {
        let d = sight / (sight.x * sight.x + sight.y * sight.y + sight.z * sight.z).squareRoot()
        return SIMD3(
            hubCenter.x + d.x * homeEarthDist, homeEarthRest + d.y * homeEarthDist * 0.45, hubCenter.z + d.z * homeEarthDist
        )
    }

    /// How far down the picture `point` is, from 0 at its top edge to 1 at its bottom edge, and how deep into it.
    public static func picturePart(of point: SIMD3<Double>, pose: CameraPose, verticalFovDeg: Double) -> (down: Double, depth: Double) {
        let sight = pose.look - pose.pos
        let f = sight / (sight.x * sight.x + sight.y * sight.y + sight.z * sight.z).squareRoot()
        let level = max(1e-9, (f.x * f.x + f.z * f.z).squareRoot())
        let up = SIMD3(-f.x * f.y / level, level, -f.z * f.y / level)
        let to = point - pose.pos
        let depth = max(1e-6, to.x * f.x + to.y * f.y + to.z * f.z)
        let high = to.x * up.x + to.y * up.y + to.z * up.z
        return (0.5 - high / (depth * 2 * tan(verticalFovDeg * .pi / 360)), depth)
    }

    /// Home on a phone held sideways: the panel stands at the right, from `deckLeft` (0 at the picture's left edge,
    /// 1 at its right) on. The camera looks as it always does, `homeBesideDolly` further back, and its lens moves the
    /// whole picture left by this much (in -1...1 picture units), so the mouth is in the middle of what is left.
    /// Turning or moving the camera instead would hang the arch askew. Nothing moves upright.
    public static func homeBesideShift(deckLeft: Double?, aspect: Double) -> Double {
        guard let deckLeft, !isPortrait(aspect: aspect) else { return 0 }
        return clamp(deckLeft, 0.2, 1) - 1
    }
    public static let homeBesideDolly: Double = 1.8

    /// A perspective lens (column-major, as `SCNMatrix4` takes it) with its picture moved `shiftX` to the right.
    /// The vertical term is the plain lens's, which the flossing cue reads.
    public static func offCentreProjection(verticalFovDeg: Double, aspect: Double, near: Double, far: Double, shiftX: Double) -> simd_float4x4 {
        let f = 1 / tan(verticalFovDeg * .pi / 360)
        return simd_float4x4(columns: (
            SIMD4<Float>(Float(f / aspect), 0, 0, 0),
            SIMD4<Float>(0, Float(f), 0, 0),
            SIMD4<Float>(Float(-shiftX), 0, Float(-(far + near) / (far - near)), -1),
            SIMD4<Float>(0, 0, Float(-2 * far * near / (far - near)), 0)
        ))
    }

    /// Home upright: the Earth in the middle of the free space over the teeth (or over a panel that covers them),
    /// and filling it. `top` and `bottom` are that space's edges, from 0 at the picture's top to 1 at its bottom.
    /// Answers how far to lift the Earth from `homeEarthPlace` along the camera's up, and its scale; nil if the
    /// space is too low for it.
    public static func homeEarthFit(top: Double, bottom: Double, aspect: Double, verticalFovDeg: Double) -> (lift: Double, scale: Double)? {
        guard bottom - top > 0.12 else { return nil }
        let rest = hubCamera(yaw: hubRestYaw, pitch: hubRestPitch, portrait: true, aspect: aspect)
        let now = picturePart(of: homeEarthPlace(sight: rest.look - rest.pos), pose: rest, verticalFovDeg: verticalFovDeg)
        let pictureHeight = 2 * tan(verticalFovDeg * .pi / 360) * now.depth
        let across = min((bottom - top) * 0.92, aspect * 0.80)
        return ((now.down - (top + bottom) / 2) * pictureHeight, across * pictureHeight / 2 / homeEarthReach)
    }

    /// Arrival, one framing per beat (0 the crystal, 1 the hardness line-up, 2 fluorapatite, 3 the
    /// Earth). `yaw` is the finger's turn; `parallaxX/Y` the phone's tilt in a hand (0 without a
    /// gyroscope). On the line-up the turn only slides the camera sideways a little (0.45 of the
    /// way), so all five specimens stay in view.
    public static func arrivalCamera(
        beat: Int,
        yaw: Double,
        portrait: Bool,
        parallaxX: Double = 0,
        parallaxY: Double = 0
    ) -> CameraPose {
        let earth = SIMD3<Double>(GameConfig.earthBackdropPos.x, GameConfig.earthBackdropPos.y, GameConfig.earthBackdropPos.z)
        let showcase = earth + SIMD3<Double>(0, arrivalShowcaseLift, 0)
        let lift = parallaxY * arrivalGyroLiftGain
        let turn = yaw + parallaxX * arrivalGyroYawGain
        let s = sin(turn)
        let c = cos(turn)
        switch beat {
        case 0:
            // The hydroxyapatite crystal, centred about a quarter of the way down (the top third).
            let dist = portrait ? 20.0 : 15.5
            return CameraPose(
                pos: showcase + SIMD3<Double>(s * dist, (portrait ? -4.2 : 0.4) + lift, c * dist),
                look: showcase + SIMD3<Double>(0, portrait ? -6.2 : -1.8, 0)
            )
        case 1:
            // The crystal and the five Mohs specimens, from about 13% to 36% down, above the story card.
            let dist = portrait ? 21.5 : 15.0
            return CameraPose(
                pos: showcase + SIMD3<Double>(s * dist * 0.45, (portrait ? -6.4 : -2.6) + lift, 2.2 + c * dist),
                look: showcase + SIMD3<Double>(0, portrait ? -8.4 : -4.8, 2.2)
            )
        case 2:
            // Fluorapatite close up, in the upper third (about 14% to 37% down).
            let dist = portrait ? 17.5 : 13.5
            return CameraPose(
                pos: showcase + SIMD3<Double>(s * dist, (portrait ? -3.6 : 0.2) + lift, c * dist),
                look: showcase + SIMD3<Double>(0, portrait ? -5.4 : -1.5, 0)
            )
        default:
            // The whole Earth with its aurora and Station Aurora, filling about 10% to 51% down.
            let dist = portrait ? 74.0 : 48.0
            return CameraPose(
                pos: earth + SIMD3<Double>(s * dist, (portrait ? -11.5 : -1.0) + lift * 2.0, c * dist),
                look: earth + SIMD3<Double>(0, portrait ? -18.5 : -6.5, 0)
            )
        }
    }

    /// What each arrival beat shows: how far its middle floats above the Earth's, how tall it is (world units), and how
    /// near an upright phone may come, as a share of `arrivalCamera`'s distance: the crystal with its atoms, the crystal
    /// over the specimens (as wide as the screen already), fluorapatite, and the Earth, its sides just past the screen's.
    static let arrivalSubjects: [(lift: Double, tall: Double, near: Double)] = [
        (lift: arrivalShowcaseLift, tall: 5.4, near: 0.7),
        (lift: arrivalShowcaseLift - 1.1, tall: 8, near: 1),
        (lift: arrivalShowcaseLift, tall: 6.8, near: 0.68),
        (lift: 0, tall: 2 * GameConfig.earthBackdropRadius, near: 0.86),
    ]
    /// The phone held upright that `near` was set on.
    public static let arrivalPhoneAspect: Double = 0.46

    /// Arrival on a real screen, where the story card and bar leave a free band across the picture `band01` of its
    /// height: `arrivalCamera` seen from the same side, but aimed at the subject itself (`movedInPicture` then puts the
    /// picture in the middle of the band) and as near as lets it fill the band.
    public static func arrivalCameraInBand(
        beat: Int,
        yaw: Double,
        portrait: Bool,
        band01: Double,
        verticalFovDeg: Double,
        aspect: Double = arrivalPhoneAspect,
        parallaxX: Double = 0,
        parallaxY: Double = 0
    ) -> CameraPose {
        let pose = arrivalCamera(beat: beat, yaw: yaw, portrait: portrait, parallaxX: parallaxX, parallaxY: parallaxY)
        let subject = arrivalSubjects[min(max(0, beat), arrivalSubjects.count - 1)]
        let at = SIMD3<Double>(pose.look.x, GameConfig.earthBackdropPos.y + subject.lift, GameConfig.earthBackdropPos.z)
        let offset = pose.pos - at
        let away = (offset.x * offset.x + offset.y * offset.y + offset.z * offset.z).squareRoot()
        let fits = subject.tall / (0.9 * max(0.2, band01) * 2 * tan(verticalFovDeg * .pi / 360))
        // a tablet held upright is wider than a phone: it may come nearer still, until the subject is as wide in the picture
        func halfWide(_ fov: Double, _ a: Double) -> Double { tan(fov * .pi / 360) * a }
        let wider = min(1, halfWide(fovDeg(aspect: arrivalPhoneAspect), arrivalPhoneAspect) / halfWide(verticalFovDeg, aspect))
        let near = max(portrait ? subject.near * wider : 1, fits / away)
        return CameraPose(pos: at + offset * near, look: at)
    }

    /// The pose moved so that what it looks at stands `up` picture heights above the middle of the picture, and `right`
    /// picture heights to the right of it.
    public static func movedInPicture(_ pose: CameraPose, up: Double, right: Double = 0, verticalFovDeg: Double) -> CameraPose {
        let d = pose.look - pose.pos
        let away = (d.x * d.x + d.y * d.y + d.z * d.z).squareRoot()
        let height = 2 * tan(verticalFovDeg * .pi / 360) * away
        let level = max(1e-9, (d.x * d.x + d.z * d.z).squareRoot())
        let move = SIMD3<Double>(-d.z / level * right * height, up * height, d.x / level * right * height)
        return CameraPose(pos: pose.pos - move, look: pose.look - move)
    }

    /// How much of the picture's height a subject may fill in a free space `size` (shares of the picture's width and
    /// height): the hardness line-up is the widest, under twice as wide as it is tall.
    public static func arrivalBand(width: Double, height: Double, aspect: Double) -> Double {
        isPortrait(aspect: aspect) ? height : min(height, width * aspect * 0.55)
    }

    /// The fixed south view puts the near rim at +Z. Include the thickness of the torus below it.
    public static func zipLandingOpacity(
        at center: SIMD3<Double>, pose: CameraPose, aspect: Double, height: Double, deckTop: Double
    ) -> Double {
        let rim = center + SIMD3(0, -0.05, 0.54)
        let projected = picturePart(of: rim, pose: pose, verticalFovDeg: fovDeg(aspect: aspect))
        return zipLandingOpacity(rimY: projected.down * height, deckTop: deckTop)
    }

    /// Fade the landing ring over the last 16 points before the controls, leaving 4 clear.
    /// Distance only, so it stays still when the player stops. Web twin in brushCamera.ts.
    public static func zipLandingOpacity(rimY: Double, deckTop: Double) -> Double {
        clamp((deckTop - rimY - 4) / 16, 0, 1)
    }

    /// A city stage, upright or sideways: south of the ship, looking down and a little ahead of it.
    /// The player's zoom choices for a city stage, as the button shows them: 1x is the camera above; 2x
    /// is the close-up (owner, 2026-12-17; 3x was tried and was too close).
    public static let stageZoomLevels: [Double] = [1, 2]
    /// How much nearer the camera comes for a zoom choice: 2x comes 1.6 times as near. With 1x itself
    /// 20% nearer (2026-12-18), the close-up keeps 2x's old distance (7.0) and margins, now seen from
    /// 35 degrees rather than 40; any nearer was too close.
    public static func stageZoomNearness(_ zoom: Double) -> Double {
        1 + (max(1, zoom) - 1) * 0.6
    }

    /// Ease toward the end of the lane. Reserve room for a wing and the steering pad.
    private static func canalFollowX(_ x: Double, width: Double, near: Double, aspect: Double, height: Double) -> Double {
        let room = 7.25 * (aspect * 0.5 - 145 / max(1, height))
        // A turned wing needs more space on screen in the close-up.
        let stop = clamp(3.65 + room - 1.4 * (near - 1), 4.9, 8.3)
        let side = stageGumSide + (stop - stageGumSide) / near
        let edge = min(x, width - x)
        let ramp = 4.5 / near
        let overlap = max(0, ramp - abs(edge - side))
        let center = max(side, edge) + overlap * overlap / (4 * ramp)
        return x < width * 0.5 ? center : width - center
    }

    /// Leave half a unit of sideways lag at speed on the upper canal, without
    /// hurrying the descent. Apply to eye and aim after their normal glide.
    public static func canalPanCatchUp(lookZ: Double, zoom: Double, dt: Double) -> Double {
        let lane = 1 - smoothstep(10.5, 16, lookZ)
        return followFactor(rate: 11 * lane * clamp(zoom - 1, 0, 1), dt: dt)
    }

    /// Apply the same Z correction to eye and aim after the walking glide.
    /// Rendered travel keeps it continuous between simulation steps.
    public static func lockFollowZ(zip: ProbeZipState, probeZ: Double, lookZ: Double, targetZ: Double, dt: Double) -> Double {
        let span = zip.to.z - zip.from.z
        guard abs(span) > abs(zip.to.x - zip.from.x), dt > 0 else { return 0 }
        let t = clamp((probeZ - zip.from.z) / span, 0, 1)
        // Give the brush more room on the near bank. Take up walking lag over the first fifth.
        let room = abs(span) * t * (1 - t) * 0.9 * (span > 0 ? 1 - t : t)
        return (targetZ - lookZ + room) * followFactor(rate: 95, dt: dt) * min(1, 5 * t)
    }

    /// Apply this translation to eye and aim together. Reserve the turning radius
    /// of both foils, so changing heading or pressing Scrub cannot move the camera.
    public static func hydraFrameOffset(
        pos: SIMD3<Double>, look: SIMD3<Double>, probeZ: Double, hullY: Double,
        aspect: Double, height: Double, bottom: Double? = nil, overdrive: Bool = false, top: Double = 0
    ) -> SIMD3<Double> {
        let up = pos.y - look.y
        let back = pos.z - look.z
        let fov = tan(fovDeg(aspect: aspect) * .pi / 360)
        let upper = clamp(1 - 2 * (top + 6) / max(height, 1), 0.4, 1) * fov
        let lower = clamp(2 * ((bottom ?? height) - 8) / max(height, 1) - 1, 0.6, 1) * fov
        let slope = max(0, (up - back * upper) / (back + up * upper))
        let reach = (back - up * lower) / (up + back * lower)
        let radius = GameConfig.brushBaseRadius * (overdrive ? GameConfig.brushOverdriveRadiusMult : 1)

        // The highest foil is 0.611 above the hull origin and turns within 1.73.
        // Where both edges constrain us, solve the two rays together.
        let farWing = 0.62 + slope * 1.73
        let both = (farWing + slope * (radius + 0.38 * reach)) / (1 - slope * reach)
        let lift = max(0, hullY + max(farWing + slope * (pos.z - probeZ), both) - pos.y)
        let move = max(0, probeZ + radius + (pos.y + lift - hullY + 0.38) * reach - pos.z)
        return SIMD3(0, lift, move)
    }

    /// East–west approaches on the two vault floors. Leave Star Dock alone.
    private static func vaultLane(x: Double, z: Double) -> Double {
        let south = z >= 16
        let row = 1 - smoothstep(1.6, 4, abs(z - (south ? 22 : 10)))
        return row * (south ? smoothstep(18, 28, x) : 1 - smoothstep(40, 45, x))
    }

    public static func vaultPanCatchUp(x: Double, z: Double, dt: Double) -> Double {
        followFactor(rate: 18 * vaultLane(x: x, z: z), dt: dt)
    }

    /// Show both ends of a crossing on the same bearing. Keep in step with brushCamera.ts.
    private static func horizontalZipCamera(
        look base: SIMD3<Double>, offset: SIMD3<Double>, probeX: Double, probeZ: Double,
        portrait: Bool, zoom: Double, aspect: Double, height: Double, vaultRow: Double? = nil
    ) -> CameraPose {
        var look = base, up = offset.y, back = offset.z
        let south = probeZ >= 16
        let center = vaultRow != nil ? (south ? 45.0 : 19.0) : (probeX < 32 ? 21.3 : 42.7)
        let dx = probeX - center
        let dz = probeZ - (south ? 22 : 10)
        let lane = vaultRow ?? (1 - smoothstep(1.8, 5.8, abs(dz)))
        let approach = (1 - smoothstep(4.7, 10.6, abs(dx))) * lane
        let close = clamp(zoom - 1, 0, 1)
        let slope = max(0.21, aspect * tan(fovDeg(aspect: aspect) * .pi / 360))
        let distance = hypot(up, back)
        // The zip is armed 1.65 units from the entry, 3.45 from the middle.
        let lead = portrait ? 2.05 : clamp(7.95 - slope * distance, 0, 1.7)
        look.x -= clamp(dx / 3.25, -1, 1) * lead * (1 - smoothstep(3.45, 10.6, abs(dx))) * lane
        if portrait {
            let span = (4.75 - 0.48 * close) / slope
            let turnRoom = 1 + max(0, ((2.45 - 0.2 * close) / slope + 0.65) / distance - 1) * (vaultRow ?? 1)
            let along = south ? -2.6 : 1.0
            let sinPitch = 0.74, cosPitch = sqrt(1 - sinPitch * sinPitch)
            let length = span - cosPitch * along + 0.35
            look.z = mix(look.z, probeZ + along, approach)
            up = mix(up * turnRoom, length * sinPitch, approach)
            back = mix(back * turnRoom, length * cosPitch, approach)
        } else {
            // Leave the landing visible above the thumb deck on short phones.
            let short = clamp((430 - height) / 110, 0, 1)
            let fit = (4.95 - 0.45 * close) / slope + 1.7 + 1.4 * short
            let gain = 1 + max(0, fit / distance - 1) * approach
            look.z += short * (1.5 - 0.75 * close) * approach
            up *= gain
            back *= gain
        }
        return CameraPose(pos: look + SIMD3(0, up, back), look: look)
    }

    public static func stageCamera(
        probeX: Double, probeZ: Double, portrait: Bool, stageWidth: Double = 64.0, stageDepth: Double = 32.0,
        zoom: Double = 1, hostId: String? = nil, aspect: Double = 16.0 / 9.0, height: Double = 720,
        deckTop: Double? = nil
    ) -> CameraPose {
        // What the camera follows is clamped (see `stageFollowNorthMargin`), so it never shows past the
        // world's edge; zoomed in, it sees less, so it follows the ship that much nearer the edges (south
        // and sideways the tooth's own edges, so the gum takes the same share of the picture).
        let z1 = stageZoomNearness(zoom)
        var side = stageGumSide + ((portrait ? stageFollowSideMargin : stageFollowSideMarginLandscape) - stageGumSide) / z1
        // See over the two canal banks from the south, keeping the first bridge in frame.
        let canals = !portrait && hostId == "lantern_canals"
        // Keep the far bank in view at 2× and leave room below the HUD on short screens.
        let tight = canals ? clamp(max((1.6 - aspect) / 0.4, (430 - height) / 110), 0, 1) : 0
        let north = canals
            ? min(9.45 / z1 + (3 - tight) * (1 - 1 / z1), probeZ + 3.8 - tight)
            : stageFollowNorthMargin / z1
        let south = stageGumSouth + ((portrait ? stageFollowSouthMargin : canals ? 6.6 : stageFollowSouthMarginLandscape) - stageGumSouth) / z1
        var z = max(north, min(probeZ, stageDepth - south) + 0.7 * tight / z1)
        let approach = stageDepth - stageFollowSouthMargin - 2
        if portrait && hostId == "lantern_canals" && probeZ > approach {
            // Trace the ray at the top of the controls to the low tip of HYDRA-II.
            // Follow only as far as needed, keeping pitch and zoom fixed.
            let bank = stageDepth - 5.65
            let up = stageHeightPortrait - stageLookY
            let back = stageBackPortrait - stageLookAhead
            let row = clamp(2 * (deckTop ?? (height - 94)) / max(1, height) - 1, 0, 1)
            let slope = row * tan(fovDeg(aspect: aspect) * .pi / 360)
            let reach = (stageLookY + up / z1 - 0.15) * (back - up * slope) / (up + back * slope)
            let stop = max(stageDepth - south, bank + 1.24 + reach - stageBackPortrait / z1)
            // A tall stack of controls may need up to a quarter unit past the bank.
            let entering = smoothstep(approach, bank, probeZ)
            if stop < bank {
                let ramp = min(bank - stop, 2 / z1)
                let overlap = max(0, ramp - abs(probeZ - stop))
                z = min(probeZ, stop) - overlap * overlap / (4 * ramp)
            } else {
                z = probeZ + entering * min(stop - bank, 0.25)
            }
            // Bring the outer wing inside a narrow screen on the way into the corner.
            let room = max(0, 5 * (aspect - 0.35) - (z1 - 1))
            side -= max(0, side - 3.65 - room) * entering
        }
        var x = canals
            ? canalFollowX(probeX, width: stageWidth, near: z1, aspect: aspect, height: height)
            : clamp(probeX, side, max(side, stageWidth - side))
        let ahead = portrait ? stageLookAhead : canals ? -1.4 : stageLookAheadLandscape
        // See the shielded gem at Star Dock without changing pitch. Ease out
        // of the wider view before the first gate, as in brushCamera.ts.
        var rise = 0.0
        if hostId == "prism_vault" && probeZ > 14 && probeX < 18 {
            let lane = 1 - smoothstep(11, 18, probeX)
            let dock = smoothstep(14, 25, probeZ) * lane
            let close = min(1, (1 - 1 / z1) / (1 - 1 / stageZoomNearness(2)))
            let short = clamp((680 - height) / 112, 0, 1)
            // On tall phones at 2×, bring the view back to the ship before
            // lowering it. End the lead at the south clamp so the camera cannot reverse.
            let hold = portrait ? close * (1 - smoothstep(0.46, 0.57, aspect)) : 0
            let lift = mix(dock, smoothstep(14, 20, probeZ) * lane, hold)
            let lead = mix(dock, smoothstep(20, stageDepth - south, probeZ) * lane, hold)
            rise = lift * (portrait ? 2.25 - 0.4 * close + 0.9 * short : 1.45 * close)
            z -= lead * (portrait ? 0.65 + 0.45 * (close - short) : 1.25 * close)
        }
        let away = SIMD3<Double>(
            0,
            (portrait ? stageHeightPortrait : canals ? 9.2 : stageHeightLandscape) - stageLookY,
            (portrait ? stageBackPortrait : canals ? 6 : stageBackLandscape) - ahead
        )
        // See both the first gem and green lock at College Wharf. Keep the
        // opening shot and its release in step with brushCamera.ts.
        if hostId == "lantern_canals" && probeX > 4 && probeX < 17.5 && probeZ < (portrait ? 22 : 16) {
            let close = min(1, (1 - 1 / z1) / (1 - 1 / stageZoomNearness(2)))
            let thin = portrait ? clamp((0.36 - aspect * tan(fovDeg(aspect: aspect) * .pi / 360)) / 0.08, 0, 1) : 0
            let compact = 1 - smoothstep(1.1, 1.65, aspect)
            let keys = smoothstep(440, 520, height)
            // Climb with the helper's hill. Wide views need headroom under the HUD,
            // narrow ones need room for the outside wing opposite the lock.
            let hill = smoothstep(9, 13, probeX)
            let eye = portrait
                ? 9.0 + (1.35 - 0.4 * hill) * thin - close
                : 9.2 + 0.4 * keys + 2.4 * compact - 0.75 * close + hill * (1 + 0.9 * tight + 0.4 * keys - 1.2 * compact)
            let aim = portrait
                ? 9.32 + 0.76 * thin + hill * (1.85 * thin - 0.7)
                : 8.05 + 0.24 * close + keys * (0.27 - 0.43 * compact) - hill * (0.68 + 0.5 * compact)
            // Keep the north stop fixed through a zoom so the camera cannot reverse.
            let start = portrait ? stageFollowNorthMargin : 9.45 - 0.7 * tight
            let wharf = smoothstep(4, 9, probeX) * (1 - smoothstep(start, portrait ? 22 : 16, probeZ))
            // Keep the green bar at x=10 in sight while reaching the gem at x=15.
            // Start following the ship sideways just before the gem, then lower
            // the camera. On the way south, recenter as the ship crosses the lock.
            let center = portrait
                ? min(x + 2.4, 11.4 + 0.8 * hill)
                : clamp(canalFollowX(probeX, width: stageWidth, near: 1, aspect: aspect, height: height), 9.2 + 1.6 * compact * compact, 12.2)
            let pan = wharf * (1 - smoothstep(14.3, 17.5, probeX))
            x += (center - x) * pan * (portrait || center < x ? 1 - smoothstep(7.9, 13.4, probeZ) : 1)
            let hold = wharf * (1 - smoothstep(15, 17.5, probeX))
            rise = hold * (eye - stageLookY - away.y / z1)
            z += hold * (aim + max(0, probeZ - start) + min(0, probeZ - 7.4) - ahead / z1 - z)
        }
        // Allow 2.8 units either side of the aim over the second hill. Cap
        // the height gain below the 2.41-unit difference between zooms.
        if portrait && hostId == "lantern_canals" && probeX > 15 && probeZ < 18 && z1 > 1 {
            let slope = aspect * tan(fovDeg(aspect: aspect) * .pi / 360)
            let full = stageZoomNearness(2)
            let sinPitch = away.y / hypot(away.y, away.z)
            let lift = clamp(2.8 * sinPitch / max(0.01, slope) - away.y / full, 0, 2.1)
            let lane = smoothstep(15, 17.5, probeX) * (1 - smoothstep(10, 18, probeZ))
            rise += lift * lane * (1 - 1 / z1) / (1 - 1 / full)
        }
        let look = SIMD3<Double>(x, stageLookY, z + ahead / z1)
        if hostId == "geyser_reef" {
            return horizontalZipCamera(look: look, offset: away / z1, probeX: probeX, probeZ: probeZ,
                                       portrait: portrait, zoom: zoom, aspect: aspect, height: height)
        }
        if hostId == "prism_vault" {
            let row = vaultLane(x: probeX, z: probeZ)
            // Show both banks on approach. Leave room for the east turn into the last gate.
            let turn = 1 - smoothstep(3.5, probeZ < 16 ? 9 : 7, abs(probeZ - 16))
            let drop = turn * (1 - smoothstep(1.7, 5, abs(probeX - 38)))
            if row > 0 || drop > 0 {
                var pose = horizontalZipCamera(look: look, offset: away / z1, probeX: probeX, probeZ: probeZ,
                                               portrait: portrait, zoom: zoom, aspect: aspect, height: height, vaultRow: row)
                if drop > 0 {
                    // Short screens and the narrower vertical FOV on portrait tablets need extra room.
                    let clearance = portrait
                        ? max(clamp((680 - height) / 112, 0, 1), smoothstep(0.6, 0.8, aspect))
                        : clamp((430 - height) / 110, 0, 1)
                    let length = (portrait ? 15.0 : 18.0) - 1.8 * (zoom - 1) + 1.5 * clearance
                    let scale = length / hypot(away.y, away.z)
                    let target = probeZ + 0.35 + clamp(16 - probeZ, -3, 3) * (portrait ? 0.35 : 0.7)
                        + clearance * (1 - smoothstep(13, 19, probeZ))
                    pose.look.x = mix(pose.look.x, x, drop)
                    pose.pos.x = pose.look.x
                    pose.look.z = mix(pose.look.z, target, drop)
                    pose.pos.y = mix(pose.pos.y, look.y + away.y * scale, drop)
                    pose.pos.z = mix(pose.pos.z, target + away.z * scale, drop)
                }
                return pose
            }
        }
        var pos = look + away / z1
        pos.y += rise
        pos.z += rise * away.z / away.y
        return CameraPose(pos: pos, look: look)
    }

    /// The score screen circles the city stage just played (`stageWidth` x `stageDepth`, 64 x 32).
    /// `dolly` (1 here) lets the web back off to fit its own panels, keeping the angle.
    /// Where the haze starts on the score screen: just past the middle of the board (web: `hazeStart`).
    public static var reportHazeStart: Double {
        let up = reportHeight - reportLookY
        return (reportRadius * reportRadius + up * up).squareRoot() + 4
    }

    public static func reportCamera(
        stageWidth: Double,
        stageDepth: Double,
        clockSec: Double,
        reducedMotion: Bool,
        dolly: Double = 1
    ) -> CameraPose {
        let look = SIMD3<Double>(stageWidth * 0.5, reportLookY, stageDepth * 0.5)
        let turn = reducedMotion ? reportReducedMotionYaw : clockSec * reportTurnRate
        let offset = SIMD3<Double>(sin(turn) * reportRadius, reportHeight - reportLookY, cos(turn) * reportRadius)
        return CameraPose(pos: look + offset * dolly, look: look)
    }

    // MARK: - Brush-Along: the moments

    /// The zoom-out as each quadrant starts (its outside step): 1 whole mouth, 0 close up. Holds
    /// wide for 1.05 s, then eases in by 2.75 s. Never under Reduce Motion.
    public static func quadrantIntro01(surface: Int, phaseElapsedSec: Double, reducedMotion: Bool) -> Double {
        if reducedMotion || surface != 0 { return 0 }
        if phaseElapsedSec <= 1.05 { return 1 }
        if phaseElapsedSec >= 2.75 { return 0 }
        return 1.0 - smoothstep(1.05, 2.75, phaseElapsedSec)
    }

    /// The zoom-out as each floss arch starts: holds 0.55 s, eased in by 1.75 s. Never under Reduce
    /// Motion.
    public static func flossArchIntro01(archElapsedSec: Double, reducedMotion: Bool) -> Double {
        if reducedMotion { return 0 }
        if archElapsedSec <= 0.55 { return 1 }
        if archElapsedSec >= 1.75 { return 0 }
        return 1.0 - smoothstep(0.55, 1.75, archElapsedSec)
    }

    /// Floss: the close-up's turn at the gap after crown `contactCIdx` (0 the patient's left back
    /// tooth .. 12 the right; the floss starts at 12, on screen-right), seen about 24 degrees off the
    /// teeth's own outward direction.
    public static func flossCloseYaw(contactCIdx: Int, outwardXZ: SIMD2<Double>) -> Double {
        let baseYaw = atan2(outwardXZ.x, outwardXZ.y)
        if contactCIdx >= 7 { return clamp(baseYaw - 0.42, -0.85, 0.92) }
        if contactCIdx == 6 { return 0.38 }
        return clamp(baseYaw + 0.42, -0.92, 0.85)
    }

    /// Where the brush touches the tooth the camera follows, arch-local. `toothCenter`, `outwardXZ`
    /// (unit, x and z), `halfDepth` and `halfHeight` describe the tooth under the brush (the upper
    /// arch already mirrored); `distFromBack` counts teeth from the back molar (0..6). The brush's
    /// small scrub runs on `clockSec` (none under Reduce Motion).
    public static func brushContactLocal(
        toothCenter: SIMD3<Double>,
        outwardXZ: SIMD2<Double>,
        halfDepth: Double,
        halfHeight: Double,
        surface: Int,
        isUpper: Bool,
        distFromBack: Double,
        clockSec: Double,
        reducedMotion: Bool
    ) -> SIMD3<Double> {
        let outward = SIMD3<Double>(outwardXZ.x, 0, outwardXZ.y)
        let tangent = SIMD3<Double>(outwardXZ.y, 0, -outwardXZ.x)
        let gum: Double = isUpper ? 1 : -1
        let microSweep = reducedMotion ? 0 : sin(clockSec * 9.0) * 0.26
        let microVert = reducedMotion ? 0 : cos(clockSec * 9.0) * 0.08
        switch surface {
        case 0:
            // Outside: tucked into the gumline at the 45-degree angle.
            return toothCenter
                + outward * (halfDepth * 0.98)
                + SIMD3<Double>(0, gum * (halfHeight * 0.38) + microVert, 0)
                + tangent * microSweep
        case 1:
            // Chewing tops: flat on the biting surface.
            return toothCenter
                + SIMD3<Double>(0, -gum * (halfHeight * 1.02), 0)
                + tangent * (microSweep * 1.35)
        default:
            // Inside: the inner gumline; behind the front teeth the brush stands upright.
            let frontBlend = smoothstep(2.8, 4.5, distFromBack)
            return toothCenter
                - outward * (halfDepth * 0.96)
                + SIMD3<Double>(0, gum * (halfHeight * 0.28) + microVert, 0)
                + tangent * (microSweep * (1.0 - 0.5 * frontBlend))
        }
    }

    /// Floss: how far through the current gap the floss is, 0..1 (`phase` in the floss stage).
    public static func flossGapFrac(_ phase: BrushPhaseState) -> Double {
        let halfNorm = clamp(phase.phaseElapsedSec / max(0.001, phase.phaseDurationSec), 0, 0.999)
        let contactProg = clamp(halfNorm * 13.0, 0, 12.999)
        return contactProg - floor(contactProg)
    }

    /// Side of the tooth wall in mirror view. Insertion and the inter-stage card have no arrow.
    public static func flossCueDirection(_ phase: BrushPhaseState) -> Float {
        guard phase.stage == .flossBonus, phase.phaseElapsedSec < phase.phaseDurationSec else { return 0 }
        switch phase.flossStepIndex {
        case 1: return 1
        case 2: return -1
        default: return 0
        }
    }

    /// The floss's motion through one gap, `gapFrac` 0..1: slide in with a gentle saw (to 0.30),
    /// lean on the right-hand tooth (to 0.65), lean on the left-hand one, then lift out.
    public static func flossGapMotion(gapFrac: Double, halfHeight: Double, reducedMotion: Bool) -> FlossGapMotion {
        if gapFrac < 0.30 {
            let t = gapFrac / 0.30
            let ease = smoothstep(0.0, 1.0, t)
            return FlossGapMotion(
                depthIntoGap: mix(-(halfHeight + 0.18), halfHeight * 0.10, ease),
                leanSide: 0,
                sawZ: reducedMotion ? 0 : sin(t * .pi * 4.0) * 0.15
            )
        }
        if gapFrac < 0.65 {
            let t = (gapFrac - 0.30) / 0.35
            return FlossGapMotion(
                depthIntoGap: halfHeight * (0.10 + 0.28 * sin(t * .pi)),
                leanSide: smoothstep(0.0, 0.22, t) * (1.0 - 0.35 * smoothstep(0.80, 1.0, t)),
                sawZ: reducedMotion ? 0 : sin(t * .pi * 2.0) * 0.05
            )
        }
        let t = (gapFrac - 0.65) / 0.35
        if t < 0.72 {
            let sub = t / 0.72
            return FlossGapMotion(
                depthIntoGap: halfHeight * (0.10 + 0.28 * sin(sub * .pi)),
                leanSide: -smoothstep(0.0, 0.25, sub),
                sawZ: reducedMotion ? 0 : sin(sub * .pi * 2.0) * 0.05
            )
        }
        let lift = smoothstep(0.0, 1.0, (t - 0.72) / 0.28)
        return FlossGapMotion(
            depthIntoGap: mix(halfHeight * 0.10, -(halfHeight + 0.20), lift),
            leanSide: -(1.0 - lift),
            sawZ: 0
        )
    }

    /// Where the floss is in the gap, arch-local: `gapMid` between the two crowns (upper arch already
    /// mirrored), `outwardXZ` their average outward direction, `archDirXZ` along the arch toward the
    /// right-hand tooth.
    public static func flossContactLocal(
        gapMid: SIMD3<Double>,
        outwardXZ: SIMD2<Double>,
        archDirXZ: SIMD2<Double>,
        isUpper: Bool,
        motion: FlossGapMotion
    ) -> SIMD3<Double> {
        let gum: Double = isUpper ? 1 : -1
        return gapMid
            + SIMD3<Double>(0, gum * motion.depthIntoGap, 0)
            + SIMD3<Double>(archDirXZ.x, 0, archDirXZ.y) * (motion.leanSide * 0.15)
            + SIMD3<Double>(outwardXZ.x, 0, outwardXZ.y) * motion.sawZ
    }

    /// The Brush-Along camera for this moment: brushing, floss or the rinse.
    public static func brushCameraTarget(_ input: BrushCameraInput, rinse: RinseFrame? = nil) -> BrushCameraTarget {
        switch input.phase.stage {
        case .mouthwashBonus:
            return rinseTarget(input, finish01: rinse?.finish01 ?? rinseFinish01(input.phase))
        case .flossBonus:
            return flossTarget(input)
        case .brushing:
            return brushingTarget(input)
        }
    }

    // MARK: - Brush-Along, stage by stage

    private static let shownJaw = BrushCameraJaw(visible: true, offset: .zero, opacity: 1)
    /// How far the opposite jaw is swung open, so it never hides the teeth being cleaned.
    private static let oppositeJawGapY: Double = 3.8

    /// The 2-minute brush: 4 quadrants x outside, chewing tops, inside (10 s each).
    private static func brushingTarget(_ input: BrushCameraInput) -> BrushCameraTarget {
        let phase = input.phase
        let isUpper = phase.quadrant.isUpper
        // Patient's right (quadrants 0 and 3) is screen-right: positive yaw.
        let side: Double = phase.quadrant.isPatientRight ? 1 : -1
        let surface = phase.surface.rawValue
        let sFrac = clamp(phase.phaseElapsedSec / max(1.0, phase.phaseDurationSec), 0, 0.999)
        // 0 at the back molar .. 1 at the front tooth (the chewing tops sweep front to back).
        let frontProg = surface == 1 ? 1.0 - sFrac : sFrac
        let archMid = SIMD3<Double>(0, isUpper ? 1.9 : 1.3, 0.9)
        let intro = quadrantIntro01(surface: surface, phaseElapsedSec: phase.phaseElapsedSec, reducedMotion: input.reducedMotion)

        // On the outside step the opposite jaw stays in view, swung open (brighter while zoomed out);
        // on the chewing tops and the inside it is hidden so the steep views stay clear.
        let opposite = BrushCameraJaw(
            visible: surface == 0,
            offset: SIMD3<Double>(0, isUpper ? -oppositeJawGapY : oppositeJawGapY, -0.7 + 0.25 * intro),
            opacity: 0.38 + 0.48 * intro
        )
        let upperJaw = isUpper ? shownJaw : opposite
        let lowerJaw = isUpper ? opposite : shownJaw

        if input.reducedMotion {
            // Reduce Motion fades and never flies: straight on (no swing between steps, no sweep),
            // a little further back, the look leaning only a quarter of the way to the brush.
            var look = archMid
            if let contact = input.contactLocal { look = mix(archMid, contact, 0.25) }
            return BrushCameraTarget(
                yaw: 0,
                pitch: isUpper ? -0.10 : 0.20,
                distPortrait: 22.8,
                distLandscape: 16.8,
                lookLocal: look,
                intro01: 0,
                upperJaw: upperJaw,
                lowerJaw: lowerJaw
            )
        }

        let closeYaw: Double
        let closePitch: Double
        let closeDistP: Double
        let closeDistL: Double
        switch surface {
        case 0:
            // Outside: from the cheek's side (never flips left and right).
            closeYaw = side * (0.78 - 0.48 * frontProg)
            closePitch = isUpper ? -0.15 : 0.22
            closeDistP = 19.6
            closeDistL = 14.8
        case 1:
            // Chewing tops: steeply from below (upper) or above (lower), into the grooves.
            closeYaw = side * (0.36 - 0.20 * frontProg)
            closePitch = isUpper ? -0.72 : 0.76
            closeDistP = 19.0
            closeDistL = 14.2
        default:
            // Inside: from across the mouth, onto the inner wall.
            closeYaw = -side * (0.48 - 0.34 * frontProg)
            closePitch = isUpper ? -0.58 : 0.62
            closeDistP = 19.4
            closeDistL = 14.6
        }

        var closeLook = archMid
        if let contact = input.contactLocal { closeLook = mix(archMid, contact, 0.62) }
        let wideLook = SIMD3<Double>(side * 1.35, isUpper ? 0.25 : 3.05, 0.8)
        return BrushCameraTarget(
            yaw: mix(closeYaw, side * 0.22, intro),
            pitch: mix(closePitch, isUpper ? -0.04 : 0.08, intro),
            distPortrait: mix(closeDistP, 29.8, intro),
            distLandscape: mix(closeDistL, 22.4, intro),
            lookLocal: mix(closeLook, wideLook, intro),
            intro01: intro,
            upperJaw: upperJaw,
            lowerJaw: lowerJaw
        )
    }

    /// Floss: the upper arch then the lower, 13 gaps each from the patient's right to the left.
    private static func flossTarget(_ input: BrushCameraInput) -> BrushCameraTarget {
        let phase = input.phase
        let isUpper = phase.flossIsUpper
        let cIdx = 12 - min(12, max(0, phase.flossContactIndex))
        // Which half of the arch the floss is on: the patient's right (screen-right) first.
        let wideSide: Double = cIdx >= 6 ? 1 : -1
        let archMid = SIMD3<Double>(0, isUpper ? 1.85 : 1.35, 1.0)
        let intro = flossArchIntro01(archElapsedSec: phase.phaseElapsedSec, reducedMotion: input.reducedMotion)

        // The opposite jaw shows only while the arch opens zoomed out.
        let opposite = BrushCameraJaw(
            visible: intro > 0.04,
            offset: SIMD3<Double>(0, isUpper ? -oppositeJawGapY : oppositeJawGapY, -0.6),
            opacity: 0.18 + 0.56 * intro
        )
        let upperJaw = isUpper ? shownJaw : opposite
        let lowerJaw = isUpper ? opposite : shownJaw

        if input.reducedMotion {
            // Keep the wide, straight-on view. Only follow the row far enough to see the back teeth.
            var look = archMid
            if let contact = input.contactLocal {
                look = mix(archMid, contact, 0.28)
                look.x = contact.x * 0.72
            }
            return BrushCameraTarget(
                yaw: 0,
                pitch: isUpper ? -0.14 : 0.18,
                distPortrait: 22.0,
                distLandscape: 16.0,
                lookLocal: look,
                intro01: 0,
                upperJaw: upperJaw,
                lowerJaw: lowerJaw
            )
        }

        let closeYaw: Double
        if let outward = input.flossOutwardXZ {
            closeYaw = flossCloseYaw(contactCIdx: cIdx, outwardXZ: outward)
        } else {
            closeYaw = wideSide * 0.42
        }
        var closeLook = archMid
        if let contact = input.contactLocal { closeLook = mix(archMid, contact, 0.68) }
        let wideLook = SIMD3<Double>(wideSide * 1.1, isUpper ? 1.8 : 1.4, 0.9)
        var look = mix(closeLook, wideLook, intro)
        if let contact = input.contactLocal {
            // Keep the gap in frame on narrow screens, without tracking the up/down floss stroke.
            let focus = 0.40 * (1 - intro)
            look.x = mix(look.x, contact.x, focus)
            look.z = mix(look.z, contact.z, focus)
            look.x = mix(look.x, contact.x * 0.72, intro)
        }
        return BrushCameraTarget(
            yaw: mix(closeYaw, wideSide * (input.contactLocal == nil ? 0.18 : 0.81), intro),
            pitch: mix(isUpper ? -0.26 : 0.30, isUpper ? -0.06 : 0.10, intro),
            distPortrait: mix(17.13, 27.0, intro),
            distLandscape: mix(13.2, 20.6, intro),
            lookLocal: look,
            intro01: intro,
            upperJaw: upperJaw,
            lowerJaw: lowerJaw
        )
    }

    /// Only the last 4.5 s of an active rinse. The clock already accounts for pauses and the
    /// selected 30 or 60 seconds. No separate timer or change to when the session completes.
    public static func rinseFinish01(_ phase: BrushPhaseState) -> Double {
        guard phase.stage == .mouthwashBonus, phase.mouthwashStepIndex == 2 else { return 0 }
        return clamp(1 - (phase.phaseDurationSec - phase.phaseElapsedSec) / 4.5, 0, 1)
    }

    /// The rinse: both jaws open a little, a slow sway; a phone held in a hand swings the view
    /// toward the cheek the rinse has sloshed to (right cheek, screen-right).
    private static func rinseTarget(_ input: BrushCameraInput, finish01: Double) -> BrushCameraTarget {
        let yaw: Double
        if input.reducedMotion {
            yaw = 0
        } else {
            let handheld = clamp(input.rinseHandheld01, 0, 1)
            let sway = sin(input.clockSec * 0.52) * 0.16
            yaw = sway * (1.0 - handheld * 0.65) + input.rinseSlosh * handheld * 0.10
        }
        // The opposing canine tips reach 4.038 and -0.838 before placement. Separate them
        // without shifting the midpoint (1.85), then open the view for the last swirl.
        let t = input.reducedMotion ? 0 : clamp(finish01 / 0.55, 0, 1)
        let reveal = t * t * t * (t * (t * 6 - 15) + 10)
        let lift = 1.42 * reveal
        return BrushCameraTarget(
            yaw: yaw * (1 - reveal),
            pitch: 0.04 * (1 - reveal),
            distPortrait: 26.5 + 2.5 * reveal,
            distLandscape: 25.6 + 3.0 * reveal,
            lookLocal: SIMD3<Double>(0, 1.85, 1.1),
            intro01: 0,
            upperJaw: BrushCameraJaw(visible: true, offset: SIMD3<Double>(0, 2.38 + lift, 0.55), opacity: 1),
            lowerJaw: BrushCameraJaw(visible: true, offset: SIMD3<Double>(0, -1.88 - lift, -0.55), opacity: 1)
        )
    }

    // MARK: - Small helpers

    private static func clamp(_ v: Double, _ lo: Double, _ hi: Double) -> Double {
        min(hi, max(lo, v))
    }

    private static func smoothstep(_ e0: Double, _ e1: Double, _ x: Double) -> Double {
        let t = clamp((x - e0) / (e1 - e0), 0, 1)
        return t * t * (3 - 2 * t)
    }

    private static func mix(_ a: Double, _ b: Double, _ t: Double) -> Double {
        a + (b - a) * t
    }

    private static func mix(_ a: SIMD3<Double>, _ b: SIMD3<Double>, _ t: Double) -> SIMD3<Double> {
        a + (b - a) * t
    }
}
