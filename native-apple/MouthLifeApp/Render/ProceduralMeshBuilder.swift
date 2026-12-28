import Foundation
import MouthLifeCore
import SceneKit
import simd

// MARK: - Tooth Anatomy & Return Container Types

public enum ToothKind: String, CaseIterable, Codable, Sendable {
    case centralIncisor
    case lateralIncisor
    case canine
    case premolar
    case molar
}

public struct CompanionCrownFrame: Equatable, Sendable {
    public let index: Int
    public let name: String
    public let kind: ToothKind
    public let quadrantIndex: Int
    public let localPosition: SIMD3<Float>
    public let worldPosition: SIMD3<Float>
    public let halfWidth: Float
    public let halfDepth: Float
    public let halfHeight: Float
    public let yawRadians: Float
    public let outwardXZ: SIMD2<Float>
}

public struct PacerCoachVisualState: Sendable {
    public let activeCrownIndex: Int
    public let activeQuadrant: Int
    public let completedQuadMask: Int
    public let activeSurfaceIdx: Int
    public let preEcho01: Float
    public let upcomingQuadrant: Int
    public let contactWorldPos: SIMD3<Float>
    public let focusWorldPos: SIMD3<Float>
    public let camYaw: Float
    public let camPitch: Float
    public let camDistPortrait: Float
    public let camDistLandscape: Float
    public var rinse: RinseFrame?
    /// Anchor on the highlighted crown in world coordinates and the direction to hug, if any.
    public var flossCue = SIMD4<Float>.zero
}

public final class CompanionArchNodes {
    public static let upperMirrorY: Float = 3.20

    public let rootNode: SCNNode
    public let lowerJawNode: SCNNode
    public let upperJawNode: SCNNode
    public let archContainerNode: SCNNode
    public let crownNodes: [SCNNode]
    public let crownFrames: [CompanionCrownFrame]
    public let gingivaNode: SCNNode
    public let gingivaMaterial: SCNMaterial
    private let enamelMaterial: SCNMaterial
    private var jawShade = SIMD4<Float>(0, 0, 0, 0)
    public let sugarSplatNodes: [SCNNode]
    public let polishHaloNode: SCNNode
    public let coachBrushNode: SCNNode
    public let coachBristlesNode: SCNNode
    public let coachFlossNode: SCNNode
    public let coachFlossPickNode: SCNNode
    public let coachMouthwashNode: SCNNode

    private var hadVisibleSplats: Bool = true
    private var lastHaloOpacity: CGFloat = -1

    public init(
        rootNode: SCNNode,
        lowerJawNode: SCNNode,
        upperJawNode: SCNNode,
        archContainerNode: SCNNode,
        crownNodes: [SCNNode],
        crownFrames: [CompanionCrownFrame],
        gingivaNode: SCNNode,
        gingivaMaterial: SCNMaterial,
        enamelMaterial: SCNMaterial,
        sugarSplatNodes: [SCNNode],
        polishHaloNode: SCNNode,
        coachBrushNode: SCNNode,
        coachBristlesNode: SCNNode,
        coachFlossNode: SCNNode,
        coachFlossPickNode: SCNNode,
        coachMouthwashNode: SCNNode
    ) {
        self.rootNode = rootNode
        self.lowerJawNode = lowerJawNode
        self.upperJawNode = upperJawNode
        self.archContainerNode = archContainerNode
        self.crownNodes = crownNodes
        self.crownFrames = crownFrames
        self.gingivaNode = gingivaNode
        self.gingivaMaterial = gingivaMaterial
        self.enamelMaterial = enamelMaterial
        self.sugarSplatNodes = sugarSplatNodes
        self.polishHaloNode = polishHaloNode
        self.coachBrushNode = coachBrushNode
        self.coachBristlesNode = coachBristlesNode
        self.coachFlossNode = coachFlossNode
        self.coachFlossPickNode = coachFlossPickNode
        self.coachMouthwashNode = coachMouthwashNode
    }

    public func setHubModeLayout() {
        shadeJaws(upper: 1, lower: 1)
        lowerJawNode.isHidden = false
        lowerJawNode.simdPosition = .zero
        lowerJawNode.opacity = 1.0
        upperJawNode.isHidden = true
        upperJawNode.simdPosition = .zero
        upperJawNode.simdOrientation = simd_quatf(ix: 0, iy: 0, iz: 0, r: 1)
        upperJawNode.opacity = 1.0
        coachBrushNode.isHidden = true
        coachFlossNode.isHidden = true
        coachFlossPickNode.isHidden = true
        coachMouthwashNode.isHidden = true
    }

    /// iPhone Duo, Home: the upper jaw above the lower one as the hinge opens (`DuoHingeMouth`):
    /// swung up `pitchDegrees` about the jaw's hinge behind the back teeth, lifted `lift`, at
    /// `opacity`; nearly 0 opacity hides it (Home as it always was).
    public func setHubUpperJaw(lift: Float, pitchDegrees: Float, opacity: Float) {
        let show = opacity > 0.01
        if upperJawNode.isHidden == show { upperJawNode.isHidden = !show }
        guard show else { return }
        // a turn about the hinge: orientation R, position (hinge - R * hinge) plus the lift
        let rotation = simd_quatf(angle: -pitchDegrees * .pi / 180, axis: SIMD3<Float>(1, 0, 0))
        let hinge = SIMD3<Float>(0, Float(DuoHingeMouth.hingeY), Float(DuoHingeMouth.hingeZ))
        upperJawNode.simdOrientation = rotation
        upperJawNode.simdPosition = hinge - rotation.act(hinge) + SIMD3<Float>(0, lift, 0)
        upperJawNode.opacity = CGFloat(opacity)
    }

    /// Drives Upper/Lower jaw visibility, smooth tooth-by-tooth 3D Sonic Toothbrush / Y-Bow Floss Pick / Purple Total Care Swish choreography,
    /// and dynamic 3D orbital camera targets for the 3-Stage Hands-Free Ritual (2:00 Brush + 0:45 Floss Pick + 1:00 Purple Fluoride Rinse).
    /// The camera and the jaws come from `BrushCamera` (MouthLifeCore, shared with the web's
    /// `brushCamera.ts`). The brush and pick move on `nowSec` and the live tilt; the camera
    /// reads `cameraClockSec` and the camera's copy of the tilt, which the scene controller holds
    /// still while the brush is paused or a Start card is up (nil: the same as the props').
    public func updatePacerCoaching(
        elapsedSec: Double,
        inFlossBonus: Bool = false,
        pacerStage: PacerStage? = nil,
        flossToolStyle: FlossToolStyle = .flossPick,
        mouthwashDurationSec: Double = GameConfig.brushAlongMouthwashBonusSec,
        gyroSloshX: Float = 0,
        gyroPump01: Float = 0,
        gyroHandheld01: Float = 0,
        nowSec: Float,
        reducedMotion: Bool,
        cameraClockSec: Double? = nil,
        cameraRinseSlosh: Float? = nil,
        cameraRinseHandheld01: Float? = nil,
        previousRinse: RinseFrame? = nil
    ) -> PacerCoachVisualState {
        if !polishHaloNode.isHidden {
            polishHaloNode.isHidden = true
        }
        let rootOrigin = rootNode.simdPosition
        guard !crownFrames.isEmpty else {
            return PacerCoachVisualState(
                activeCrownIndex: 0,
                activeQuadrant: 0,
                completedQuadMask: 0,
                activeSurfaceIdx: 0,
                preEcho01: 0,
                upcomingQuadrant: -1,
                contactWorldPos: rootOrigin,
                focusWorldPos: rootOrigin,
                camYaw: 0,
                camPitch: 0.35,
                camDistPortrait: 20.0,
                camDistLandscape: 14.0
            )
        }

        let resolvedStage = pacerStage ?? (inFlossBonus ? .flossBonus : .brushing)
        let phase = BrushPhaseState.evaluate(
            elapsedSec: elapsedSec,
            stage: resolvedStage,
            mouthwashDurationSec: mouthwashDurationSec
        )
        let cameraClock = cameraClockSec ?? Double(nowSec)

        if resolvedStage == .mouthwashBonus {
            coachBrushNode.isHidden = true
            coachFlossNode.isHidden = true
            coachFlossPickNode.isHidden = true
            coachMouthwashNode.isHidden = false

            let rinse = RinseFrame(phase: phase, clockSec: cameraClock, previous: previousRinse)
            // Both jaws open together so all 28 teeth bathe in the rinse; the held phone's tilt
            // swings the camera toward the cheek the rinse went to.
            let cam = BrushCamera.brushCameraTarget(BrushCameraInput(
                phase: phase,
                reducedMotion: reducedMotion,
                clockSec: cameraClock,
                rinseHandheld01: Double(cameraRinseHandheld01 ?? gyroHandheld01),
                rinseSlosh: Double(cameraRinseSlosh ?? gyroSloshX)
            ), rinse: rinse)
            applyJaws(cam)

            let mwStart = GameConfig.brushAlongTotalSec + GameConfig.brushAlongFlossBonusSec
            let mwElapsed = Float(max(0.0, elapsedSec - mwStart))
            let animT = reducedMotion ? 0 : Float(cameraClock)

            // 1) First 4.2s: 10 mL Purple Total Care Dosage Cap tips & pours an amethyst ribbon into the arch!
            if let capNode = coachMouthwashNode.childNode(withName: "mouthwash_cap", recursively: false) {
                if mwElapsed < 4.2 && !reducedMotion {
                    capNode.isHidden = false
                    let pourIn = simd_smoothstep(0.0, 0.75, mwElapsed)
                    let pourOut = 1.0 - simd_smoothstep(3.1, 4.2, mwElapsed)
                    let vis = pourIn * pourOut
                    capNode.opacity = CGFloat(vis)
                    let tipAngle: Float = -0.35 - 0.82 * simd_smoothstep(0.25, 1.8, mwElapsed)
                    capNode.simdPosition = SIMD3<Float>(0, 3.35 + (1.0 - vis) * 1.1, 7.6 + (1.0 - vis) * 1.6)
                    capNode.simdEulerAngles = SIMD3<Float>(tipAngle, 0, 0)
                    if let stream = capNode.childNode(withName: "mouthwash_pour_stream", recursively: false) {
                        let streamVis = simd_smoothstep(0.45, 1.0, mwElapsed) * (1.0 - simd_smoothstep(2.8, 3.6, mwElapsed))
                        stream.isHidden = streamVis <= 0.02
                        stream.opacity = CGFloat(streamVis * 0.90)
                    }
                } else {
                    capNode.isHidden = true
                }
            }

            // The liquid lives behind the jaws. Keep the phase-specific foam contact on the
            // enamel and let the phone steer it, without drawing a tube across the front teeth.
            let contact: SIMD3<Float>
            switch phase.mouthwashStepIndex {
            case 0: contact = SIMD3<Float>(reducedMotion ? 0 : Float(RinseFrame.slosh(elapsedSec: elapsedSec)) * 3.8, 1.85, 1.2)
            case 1: contact = SIMD3<Float>(sin(animT * 3.1) * 2.6, 1.85, 2.0 + sin(animT * 6.2) * 1.2)
            default: contact = SIMD3<Float>(sin(animT * 3.0) * 2.08, 1.85, 1.8 + cos(animT * 3.0) * 0.38)
            }
            let live = SIMD3<Float>(gyroSloshX * 4.4, 1.85, 1.5 + gyroPump01 * 1.1)
            let blend: Float = reducedMotion ? 0 : min(1, max(0, gyroHandheld01))
            let contactWorld = rootOrigin + simd_mix(contact, live, SIMD3<Float>(repeating: blend))
            return PacerCoachVisualState(
                activeCrownIndex: -1,
                activeQuadrant: 0,
                completedQuadMask: 0b1111,
                activeSurfaceIdx: -2,
                preEcho01: phase.mouthwashProgress01,
                upcomingQuadrant: -1,
                contactWorldPos: contactWorld,
                focusWorldPos: rootOrigin + SIMD3<Float>(cam.lookLocal),
                camYaw: Float(cam.yaw),
                camPitch: Float(cam.pitch),
                camDistPortrait: Float(cam.distPortrait),
                camDistLandscape: Float(cam.distLandscape),
                rinse: rinse
            )
        }

        coachMouthwashNode.isHidden = true
        if resolvedStage == .flossBonus {
            coachBrushNode.isHidden = true
            let usePick = (flossToolStyle == .flossPick)
            coachFlossPickNode.isHidden = !usePick
            coachFlossNode.isHidden = usePick

            let flossElapsed = max(0.0, elapsedSec - GameConfig.brushAlongTotalSec)
            let bonusTotal = max(1.0, GameConfig.brushAlongFlossBonusSec)
            let norm = Float(min(0.999, max(0.0, flossElapsed / bonusTotal)))
            let isUpper = norm < 0.5
            let halfNorm = isUpper ? (norm * 2.0) : ((norm - 0.5) * 2.0)

            // Sweep Mirror-Right -> Mirror-Left (cIdx 12 -> 0) so Screen-Right = Your Right in the bathroom mirror!
            let contactCount = max(1, crownFrames.count - 1) // 13 interdental contacts (0..12) per arch
            let contactProg = min(Float(contactCount) - 0.001, max(0.0, halfNorm * Float(contactCount)))
            let stepIdx = min(contactCount - 1, max(0, Int(floor(contactProg))))
            let cIdx = (contactCount - 1) - stepIdx
            let gapFrac = contactProg - Float(stepIdx)
            let rightCrownIdx = min(crownFrames.count - 1, cIdx + 1)
            let fA = crownFrames[cIdx]
            let fB = crownFrames[rightCrownIdx]

            let posA = isUpper ? SIMD3<Float>(fA.localPosition.x, Self.upperMirrorY - fA.localPosition.y, fA.localPosition.z) : fA.localPosition
            let posB = isUpper ? SIMD3<Float>(fB.localPosition.x, Self.upperMirrorY - fB.localPosition.y, fB.localPosition.z) : fB.localPosition
            let mid = (posA + posB) * 0.5
            let halfH = (fA.halfHeight + fB.halfHeight) * 0.5
            let outAvg = simd_normalize(SIMD3<Float>(fA.outwardXZ.x + fB.outwardXZ.x, 0, fA.outwardXZ.y + fB.outwardXZ.y))
            let archSpan = SIMD3<Float>(posB.x - posA.x, 0, posB.z - posA.z)
            let archDir = simd_length_squared(archSpan) > 1e-5
                ? simd_normalize(archSpan)
                : SIMD3<Float>(outAvg.z, 0, -outAvg.x)
            let gumSign: Float = isUpper ? 1.0 : -1.0

            // 3-Phase Mirror-Aligned Floss Pick Technique per gap (`BrushCamera.flossGapMotion`, which
            // the web's camera follows too):
            //   1) 0.00..<0.30: Gentle saw-wiggle in-and-out past tight contact (never snap!)
            //   2) 0.30..<0.65: Lean right (+archDir) onto Right Tooth wall & sweep sulcus
            //   3) 0.65...1.00: Lean left (-archDir) onto Left Tooth wall, sweep & lift out over cusp
            let motion = BrushCamera.flossGapMotion(
                gapFrac: Double(gapFrac),
                halfHeight: Double(halfH),
                reducedMotion: reducedMotion
            )
            let leanSide = Float(motion.leanSide)
            let hugLeft = phase.flossStepIndex == 2
            let spotlightCrown = hugLeft ? cIdx : rightCrownIdx
            // Project a point toward the cheek surface rather than the buried centre. A pick
            // crosses the latter at the premolars, especially when looking at the lower jaw.
            let selected = hugLeft ? fA : fB
            let cheek = SIMD3<Float>(selected.outwardXZ.x, 0, selected.outwardXZ.y)
            let cueCenter = rootOrigin + (hugLeft ? posA : posB) + cheek * (0.56 * selected.halfDepth)
            let outAvgXZ = SIMD2<Double>(Double(outAvg.x), Double(outAvg.z))
            let contactLocal = SIMD3<Float>(BrushCamera.flossContactLocal(
                gapMid: SIMD3<Double>(mid),
                outwardXZ: outAvgXZ,
                archDirXZ: SIMD2<Double>(Double(archDir.x), Double(archDir.z)),
                isUpper: isUpper,
                motion: motion
            ))

            let pickScale: Float = 1.16
            if usePick {
                var yAxis = SIMD3<Float>(0, -gumSign, 0) + archDir * (leanSide * 0.25)
                yAxis = simd_normalize(yAxis - outAvg * simd_dot(yAxis, outAvg))
                let xAxis = simd_normalize(simd_cross(yAxis, outAvg)) * pickScale
                let yScaled = yAxis * pickScale
                let zScaled = outAvg * pickScale
                coachFlossPickNode.simdTransform = simd_float4x4(
                    SIMD4<Float>(xAxis.x, xAxis.y, xAxis.z, 0),
                    SIMD4<Float>(yScaled.x, yScaled.y, yScaled.z, 0),
                    SIMD4<Float>(zScaled.x, zScaled.y, zScaled.z, 0),
                    SIMD4<Float>(contactLocal.x, contactLocal.y, contactLocal.z, 1)
                )
            } else {
                let slideY: Float = reducedMotion ? 0 : sin(Float(cameraClock) * 6.2) * 0.28
                let flossLocal = mid + SIMD3<Float>(0, gumSign * 0.18 + slideY, 0) + archDir * (leanSide * 0.12)
                coachFlossNode.simdPosition = flossLocal
                let yaw = atan2(outAvg.x, outAvg.z) + leanSide * 0.18
                coachFlossNode.simdEulerAngles = SIMD3<Float>(isUpper ? .pi : 0, yaw, 0)
            }

            // Crisp ~24° three-quarter oblique angle from 3 feet away so the Floss Pick's U-bow, horns
            // & string pop, with a zoom-out as each arch starts (and straight on under Reduce Motion).
            // The pick follows phase progress and the string uses the held camera clock.
            let cam = BrushCamera.brushCameraTarget(BrushCameraInput(
                phase: phase,
                reducedMotion: reducedMotion,
                clockSec: cameraClock,
                contactLocal: SIMD3<Double>(contactLocal),
                flossOutwardXZ: outAvgXZ
            ))
            applyJaws(cam)

            let activeQuad = isUpper ? (cIdx >= 6 ? 0 : 1) : (cIdx >= 6 ? 3 : 2)
            return PacerCoachVisualState(
                activeCrownIndex: spotlightCrown,
                activeQuadrant: activeQuad,
                completedQuadMask: 0b1111,
                activeSurfaceIdx: -1,
                preEcho01: phase.preEcho01,
                upcomingQuadrant: -1,
                contactWorldPos: rootOrigin + contactLocal,
                focusWorldPos: rootOrigin + SIMD3<Float>(cam.lookLocal),
                camYaw: Float(cam.yaw),
                camPitch: Float(cam.pitch),
                camDistPortrait: Float(cam.distPortrait),
                camDistLandscape: Float(cam.distLandscape),
                flossCue: SIMD4<Float>(cueCenter, BrushCamera.flossCueDirection(phase))
            )
        }

        // Standard 2-Minute 4-Quadrant x 3-Surface Mirror-Matched Guided Brushing
        coachFlossNode.isHidden = true
        coachFlossPickNode.isHidden = true
        coachBrushNode.isHidden = false

        let qIdx = phase.quadrant.rawValue
        let isUpper = phase.quadrant.isUpper
        let isRightSide = phase.quadrant.isPatientRight
        let sIdx = phase.surface.rawValue
        let sFrac = Float(min(0.999, max(0.0, phase.phaseElapsedSec / 10.0)))

        // Mirror-Matched Sweep:
        //   - Patient Right (Q1, Q4) = Screen-Right (+X, crowns 13 -> 7: back right molar -> right front incisor)
        //   - Patient Left  (Q2, Q3) = Screen-Left  (-X, crowns 0 -> 6:  back left molar -> left front incisor)
        let u = (sIdx == 1) ? (1.0 - sFrac) : sFrac
        let crownProgress: Float = isRightSide ? (13.0 - u * 6.0) : (u * 6.0)
        let distFromBack: Float = isRightSide ? (13.0 - crownProgress) : crownProgress
        let i0 = min(13, max(0, Int(floor(crownProgress))))
        let i1 = min(13, i0 + 1)
        let alpha = crownProgress - Float(i0)
        let activeCrownIdx = min(13, max(0, Int(crownProgress.rounded())))

        let f0 = crownFrames[i0]
        let f1 = crownFrames[i1]
        let p0 = isUpper ? SIMD3<Float>(f0.localPosition.x, Self.upperMirrorY - f0.localPosition.y, f0.localPosition.z) : f0.localPosition
        let p1 = isUpper ? SIMD3<Float>(f1.localPosition.x, Self.upperMirrorY - f1.localPosition.y, f1.localPosition.z) : f1.localPosition
        let toothCenter = simd_mix(p0, p1, SIMD3<Float>(repeating: alpha))
        let halfD = f0.halfDepth * (1.0 - alpha) + f1.halfDepth * alpha
        let halfH = f0.halfHeight * (1.0 - alpha) + f1.halfHeight * alpha

        let out2 = simd_normalize(f0.outwardXZ * (1.0 - alpha) + f1.outwardXZ * alpha)
        let outward = SIMD3<Float>(out2.x, 0, out2.y)
        let inward = -outward
        let gumSign: Float = isUpper ? 1.0 : -1.0

        coachBristlesNode.simdPosition.x = reducedMotion ? 0 : sin(nowSec * 42.0) * 0.045

        // Where the bristles touch (`BrushCamera.brushContactLocal`, the point the web's camera
        // follows too), with the small scrub on `clock`: the brush's own on `nowSec`, the camera's
        // on its clock, which stands still while paused or on a Start card.
        let toothCenterD = SIMD3<Double>(toothCenter)
        let outwardXZ = SIMD2<Double>(Double(out2.x), Double(out2.y))
        let propClock = Double(nowSec)
        let propContact = BrushCamera.brushContactLocal(
            toothCenter: toothCenterD,
            outwardXZ: outwardXZ,
            halfDepth: Double(halfD),
            halfHeight: Double(halfH),
            surface: sIdx,
            isUpper: isUpper,
            distFromBack: Double(distFromBack),
            clockSec: propClock,
            reducedMotion: reducedMotion
        )
        let contactLocal = SIMD3<Float>(propContact)
        let cameraContact = cameraClock == propClock
            ? propContact
            : BrushCamera.brushContactLocal(
                toothCenter: toothCenterD,
                outwardXZ: outwardXZ,
                halfDepth: Double(halfD),
                halfHeight: Double(halfH),
                surface: sIdx,
                isUpper: isUpper,
                distFromBack: Double(distFromBack),
                clockSec: cameraClock,
                reducedMotion: reducedMotion
            )

        let zAxis: SIMD3<Float>
        let handleHint: SIMD3<Float>

        switch sIdx {
        case 0:
            // OUTER — The Crescent: 45° Bass angle tucked gently into the gingival collar
            zAxis = simd_normalize(outward + SIMD3<Float>(0, -gumSign * 0.84, 0))
            handleHint = simd_normalize(SIMD3<Float>(outward.x * 0.24, -gumSign * 0.08, 1.0))

        case 1:
            // CHEWING — The Grooves: Bristles flat onto occlusal cusps & fissures
            zAxis = simd_normalize(SIMD3<Float>(outward.x * 0.14, -gumSign, 0.10))
            handleHint = simd_normalize(SIMD3<Float>(outward.x * 0.15, 0, 1.0))

        default:
            // INNER — The Portal: 45° inside collar on molars -> rotates vertically heel-to-toe behind front teeth!
            let frontBlend = simd_smoothstep(2.8, 4.5, distFromBack)
            zAxis = simd_normalize(inward + SIMD3<Float>(0, -gumSign * (0.76 - 0.22 * frontBlend), 0))
            let molarHandle = simd_normalize(SIMD3<Float>(-outward.x * 0.20, -gumSign * 0.18, 1.0))
            let verticalFrontHandle = simd_normalize(SIMD3<Float>(0, -gumSign * 0.88, 0.48))
            handleHint = simd_normalize(simd_mix(molarHandle, verticalFrontHandle, SIMD3<Float>(repeating: frontBlend)))
        }

        // Build clean right-handed orthonormal basis for coachBrushNode (scaled 1.18x for 3-foot mirror visibility!)
        var yAxis = handleHint - zAxis * simd_dot(handleHint, zAxis)
        if simd_length_squared(yAxis) < 1e-5 {
            yAxis = SIMD3<Float>(0, 0, 1) - zAxis * zAxis.z
        }
        yAxis = simd_normalize(yAxis)
        let xAxis = simd_normalize(simd_cross(yAxis, zAxis))
        yAxis = simd_normalize(simd_cross(zAxis, xAxis))
        let brushScale: Float = 1.18

        coachBrushNode.simdTransform = simd_float4x4(
            SIMD4<Float>(xAxis.x * brushScale, xAxis.y * brushScale, xAxis.z * brushScale, 0),
            SIMD4<Float>(yAxis.x * brushScale, yAxis.y * brushScale, yAxis.z * brushScale, 0),
            SIMD4<Float>(zAxis.x * brushScale, zAxis.y * brushScale, zAxis.z * brushScale, 0),
            SIMD4<Float>(contactLocal.x, contactLocal.y, contactLocal.z, 1)
        )

        // Settled, high-clarity 3-foot cutaway camera framing per step (never flips left and right),
        // a zoom-out -> zoom-in establish beat at the start of every quadrant, and the opposite jaw
        // hinged open on the outside step; straight on under Reduce Motion (`BrushCamera`).
        let cam = BrushCamera.brushCameraTarget(BrushCameraInput(
            phase: phase,
            reducedMotion: reducedMotion,
            clockSec: cameraClock,
            contactLocal: cameraContact
        ))
        applyJaws(cam)

        return PacerCoachVisualState(
            activeCrownIndex: activeCrownIdx,
            activeQuadrant: qIdx,
            completedQuadMask: phase.completedQuadrantsMask,
            activeSurfaceIdx: sIdx,
            preEcho01: phase.preEcho01,
            upcomingQuadrant: phase.upcomingQuadrantIndex,
            contactWorldPos: rootOrigin + contactLocal,
            focusWorldPos: rootOrigin + SIMD3<Float>(cam.lookLocal),
            camYaw: Float(cam.yaw),
            camPitch: Float(cam.pitch),
            camDistPortrait: Float(cam.distPortrait),
            camDistLandscape: Float(cam.distLandscape)
        )
    }

    /// Shows, places and dims both jaws as the Brush-Along camera asks (`BrushCameraTarget`).
    private func applyJaws(_ cam: BrushCameraTarget) {
        Self.apply(cam.upperJaw, to: upperJawNode)
        Self.apply(cam.lowerJaw, to: lowerJawNode)
        shadeJaws(upper: cam.upperJaw.opacity, lower: cam.lowerJaw.opacity)
    }

    private static func apply(_ jaw: BrushCameraJaw, to node: SCNNode) {
        // Home may have left the upper jaw swung open on an iPhone Duo (`setHubUpperJaw`)
        if node.simdOrientation != simd_quatf(ix: 0, iy: 0, iz: 0, r: 1) {
            node.simdOrientation = simd_quatf(ix: 0, iy: 0, iz: 0, r: 1)
        }
        node.isHidden = !jaw.visible
        node.simdPosition = SIMD3<Float>(jaw.offset)
        // The jaw stays solid: see-through, its teeth and gum showed doubled through each other.
        // Its dimming is in the enamel and gum paint (`jawShade`).
        node.opacity = 1
    }

    /// How far each jaw is turned toward the dark (0 as it is), for the enamel and the gum.
    private func shadeJaws(upper: Double, lower: Double) {
        let shade = SIMD4<Float>(Float(1 - min(1, max(0, upper))), Float(1 - min(1, max(0, lower))), 0, 0)
        guard shade != jawShade else { return }
        jawShade = shade
        let value = NSValue(scnVector4: RenderBridge.scnVec4(shade))
        enamelMaterial.setValue(value, forKey: "jawShade")
        gingivaMaterial.setValue(value, forKey: "jawShade")
    }

    /// Updates 3D sticky sugar-plaque overlay blobs on the Companion Arch (0..6 active splats).
    public func updateSugarSplats(_ splats: [SugarPlaqueSplat]) {
        if splats.isEmpty && !hadVisibleSplats { return }
        var anyVisible = false
        let rootPos = rootNode.simdPosition
        for (idx, node) in sugarSplatNodes.enumerated() {
            guard idx < splats.count, splats[idx].amount > 0.01 else {
                if !node.isHidden { node.isHidden = true }
                continue
            }
            anyVisible = true
            let sp = splats[idx]
            if node.isHidden { node.isHidden = false }
            node.simdPosition = sp.position - rootPos
            let scale = 0.42 + 0.58 * sp.amount
            node.simdScale = SIMD3<Float>(scale, scale * 0.55, scale)
            node.opacity = CGFloat(min(0.88, 0.30 + sp.amount * 0.60))
        }
        hadVisibleSplats = anyVisible
    }

    /// Animates the floating Smooth Bask crystalline motes halo above the arch when smoothness >= 85%.
    public func updatePolishHalo(
        smoothnessIndex: Double,
        nowSec: Float,
        reducedMotion: Bool = false,
        audioBands: SIMD4<Float> = .zero
    ) {
        let visible = smoothnessIndex >= GameConfig.smoothBaskThreshold
        if polishHaloNode.isHidden == visible {
            polishHaloNode.isHidden = !visible
        }
        guard visible else { return }
        if !reducedMotion {
            polishHaloNode.simdEulerAngles = SIMD3<Float>(0, sin(nowSec * 0.35) * 0.08, 0)
            polishHaloNode.simdPosition.y = sin(nowSec * 1.15) * 0.035 + audioBands.x * 0.065
        } else {
            polishHaloNode.simdPosition.y = 0
        }
        let norm = Float(min(1.0, max(0.0, (smoothnessIndex - 84.0) / 16.0)))
        let nextOpacity = CGFloat(min(1.0, 0.42 + 0.44 * norm + 0.16 * audioBands.z))
        if abs(nextOpacity - lastHaloOpacity) > 0.002 {
            lastHaloOpacity = nextOpacity
            polishHaloNode.opacity = nextOpacity
        }
    }
}

public struct MohsSpecimenDescriptor: Equatable, Sendable {
    public let index: Int
    public let name: String
    public let mohsLabel: String
    public let accentHex: UInt32
    public let localCenter: SIMD3<Float>
}

public final class CosmicBackdropNodes {
    public let rootNode: SCNNode
    public let starfieldNode: SCNNode
    private lazy var starGroups = starfieldNode.childNodes
    public let earthPivotNode: SCNNode
    public let earthGlobeNode: SCNNode
    public let earthGlobeMaterial: SCNMaterial
    public let atmosphereHaloNode: SCNNode
    public let atmosphereHaloMaterial: SCNMaterial?
    private var earthValueWritten: SIMD4<Float>?
    private var atmosphereValueWritten: SIMD4<Float>?
    public let cityBeaconNodes: [String: SCNNode]
    public let stationOrbitPivotNode: SCNNode
    public let stationAuroraNode: SCNNode
    public let cosmicShowcaseNode: SCNNode
    let introCrystal: IntroCrystal
    public let mohsLineupNode: SCNNode
    public let mohsSpecimenNodes: [SCNNode]
    public let mohsCompanionMineralNodes: [SCNNode]
    public let mohsSelectionRingNode: SCNNode
    public let mohsDescriptors: [MohsSpecimenDescriptor]

    public private(set) var selectedCityId: String = "toronto"
    public private(set) var selectedMohsIndex: Int = 2
    public var autoSpin: Bool = true
    private var targetEarthRotY: Float = -0.35
    private var targetEarthRotX: Float = 0.28
    private var cosmicBeatIndex: Int = 0
    private let cities: [HostCityDef]

    public init(
        rootNode: SCNNode,
        starfieldNode: SCNNode,
        earthPivotNode: SCNNode,
        earthGlobeNode: SCNNode,
        earthGlobeMaterial: SCNMaterial,
        atmosphereHaloNode: SCNNode,
        cityBeaconNodes: [String: SCNNode],
        stationOrbitPivotNode: SCNNode,
        stationAuroraNode: SCNNode,
        cosmicShowcaseNode: SCNNode,
        introCrystal: IntroCrystal,
        mohsLineupNode: SCNNode,
        mohsSpecimenNodes: [SCNNode],
        mohsCompanionMineralNodes: [SCNNode],
        mohsSelectionRingNode: SCNNode,
        mohsDescriptors: [MohsSpecimenDescriptor],
        cities: [HostCityDef]
    ) {
        self.rootNode = rootNode
        self.starfieldNode = starfieldNode
        self.earthPivotNode = earthPivotNode
        self.earthGlobeNode = earthGlobeNode
        self.earthGlobeMaterial = earthGlobeMaterial
        self.atmosphereHaloNode = atmosphereHaloNode
        self.atmosphereHaloMaterial = atmosphereHaloNode.geometry?.firstMaterial
        self.cityBeaconNodes = cityBeaconNodes
        self.stationOrbitPivotNode = stationOrbitPivotNode
        self.stationAuroraNode = stationAuroraNode
        self.cosmicShowcaseNode = cosmicShowcaseNode
        self.introCrystal = introCrystal
        self.mohsLineupNode = mohsLineupNode
        self.mohsSpecimenNodes = mohsSpecimenNodes
        self.mohsCompanionMineralNodes = mohsCompanionMineralNodes
        self.mohsSelectionRingNode = mohsSelectionRingNode
        self.mohsDescriptors = mohsDescriptors
        self.cities = cities
        focusOnCity("toronto")
    }

    public func focusOnCity(_ cityId: String) {
        let city = cities.first(where: { $0.id == cityId }) ?? cities.first
        selectedCityId = city?.id ?? cityId
        autoSpin = false
        if let city {
            let lonRad = Float((city.lon + 180.0) * .pi / 180.0)
            let latRad = Float(city.lat * .pi / 180.0)
            targetEarthRotY = -lonRad + .pi * 0.5
            targetEarthRotX = latRad * 0.55
        }
    }

    public func enableGentleAutoSpin() {
        autoSpin = true
    }

    public func setCosmicIntroState(visible: Bool, beatIndex: Int = 0) {
        if visible && cosmicShowcaseNode.isHidden { introCrystal.restart() }
        cosmicShowcaseNode.isHidden = !(visible && beatIndex < 3)
        // Until the opening comes to the Earth (its last page), Home's globe, ring and pins stay out of the picture.
        earthPivotNode.isHidden = visible && beatIndex < 3
        cosmicBeatIndex = beatIndex
        introCrystal.setBeat(beatIndex)
        mohsLineupNode.isHidden = !(visible && beatIndex == 1)
    }

    public func selectMohsSpecimen(_ index: Int) {
        let clamped = min(max(0, index), max(0, mohsDescriptors.count - 1))
        selectedMohsIndex = clamped
        guard clamped < mohsDescriptors.count else { return }
        let desc = mohsDescriptors[clamped]
        mohsSelectionRingNode.simdPosition = SIMD3<Float>(desc.localCenter.x, desc.localCenter.y - IntroArt.sampleHalf - 0.05, desc.localCenter.z)
        if let mat = mohsSelectionRingNode.geometry?.firstMaterial {
            mat.emission.contents = RenderBridge.color(hex: desc.accentHex)
            mat.diffuse.contents = RenderBridge.color(hex: desc.accentHex)
        }
    }

    public func cityWorldPosition(_ cityId: String) -> SIMD3<Float>? {
        guard let node = cityBeaconNodes[cityId] else { return nil }
        let wt = node.simdWorldTransform
        return SIMD3<Float>(wt.columns.3.x, wt.columns.3.y, wt.columns.3.z)
    }

    public func update(
        dt: Float,
        nowSec: Float,
        reducedMotion: Bool = false,
        audioBands: SIMD4<Float> = .zero
    ) {
        let t = reducedMotion ? Float(0) : nowSec
        let audio = reducedMotion ? SIMD4<Float>.zero : audioBands
        // each group's opacity is its twinkle
        var group = 0
        while group < starGroups.count {
            starGroups[group].opacity = CGFloat(AppFeel.starTwinkle(group: group, timeSec: Double(t), reducedMotion: reducedMotion))
            group += 1
        }
        EnamelShaders.updateEarthGlobeTime(earthGlobeMaterial, timeSec: t, audioBands: audio, last: &earthValueWritten)
        if let atmoMat = atmosphereHaloMaterial {
            EnamelShaders.updateAtmosphereHalo(atmoMat, audioBands: audio, last: &atmosphereValueWritten)
        }
        let haloBreath: Float = 1.0 + audio.x * 0.022 + audio.w * 0.014
        atmosphereHaloNode.simdScale = SIMD3<Float>(repeating: haloBreath)

        // Orbit Station Aurora along 408 km LEO inclined ring
        stationOrbitPivotNode.simdEulerAngles.z = t * 0.38

        for city in cities {
            guard let pin = cityBeaconNodes[city.id] else { continue }
            let isSel = (city.id == selectedCityId)
            let base: Float = city.isOrbital ? 1.0 : (city.playableInSlice ? 1.32 : 0.95)
            let pulse: Float = isSel ? (1.16 + 0.12 * sin(t * 5.0) + 0.18 * audio.w) : (1.0 + 0.05 * audio.z)
            pin.simdScale = SIMD3<Float>(repeating: base * pulse)
        }

        if autoSpin {
            if !reducedMotion {
                earthPivotNode.simdEulerAngles.y += dt * 0.08
            }
            earthPivotNode.simdEulerAngles.x += (0.24 - earthPivotNode.simdEulerAngles.x) * min(1.0, dt * 2.5)
        } else {
            earthPivotNode.simdEulerAngles.y += (targetEarthRotY - earthPivotNode.simdEulerAngles.y) * min(1.0, dt * 4.2)
            earthPivotNode.simdEulerAngles.x += (targetEarthRotX - earthPivotNode.simdEulerAngles.x) * min(1.0, dt * 4.2)
        }

        guard !cosmicShowcaseNode.isHidden else { return }

        introCrystal.update(dt: dt, clock: nowSec, still: reducedMotion)

        if !mohsLineupNode.isHidden {
            mohsSelectionRingNode.simdEulerAngles.y = t * 1.2
            for (idx, specNode) in mohsSpecimenNodes.enumerated() {
                let isSel = (idx == selectedMohsIndex)
                let baseCenter = mohsDescriptors[idx].localCenter
                let lift: Float = isSel ? (0.34 + 0.08 * sin(t * 3.0)) : 0.0
                specNode.simdPosition = SIMD3<Float>(baseCenter.x, baseCenter.y + lift, baseCenter.z)
                specNode.simdEulerAngles.y = t * (isSel ? 1.45 : 0.55) + Float(idx) * 1.1
                specNode.simdScale = SIMD3<Float>(repeating: isSel ? 1.35 : 1.0)
            }
            for (idx, compNode) in mohsCompanionMineralNodes.enumerated() {
                compNode.simdEulerAngles.y = -t * 0.48 + Float(idx) * 0.9
            }
        }
    }
}

public final class CartridgeStageNodes {
    public let rootNode: SCNNode
    public let enamelTerrainNode: SCNNode
    public let contactRidgesNode: SCNNode?
    public let gingivaBedNode: SCNNode
    public let salivaSpringNodes: [SCNNode]
    public let commensalSiteNodes: [String: SCNNode]
    public let sucroseCrystalNodes: [String: SCNNode]
    public let biofilmBridgeNodes: [String: SCNNode]
    public let epsDomeNodes: [String: SCNNode]
    public let relayBeaconNodes: [SCNNode]
    /// Each beacon's stone, in the same order: the frame update bobs it without asking for `childNodes`.
    var relayBeaconStones: [SCNNode] = []
    public let zipReticleNode: SCNNode
    /// The acid puddles' one shape and material, made for this city's hills.
    var acidPuddle: SCNGeometry?
    var reefSpray: ReefSpray?
    var compactGerm: SCNGeometry?
    public let landmarkColors: LandmarkPaletteColors

    private struct ColonyNodeCache {
        let core: SCNNode?
        let halo: SCNNode?
        let material: SCNMaterial?
        /// The sleeping colony's ring and how far it is filled; nil where the built-up shapes are kept.
        let fill: SCNMaterial?
        /// The discovery flower has its own gold rim. Keep the guide for the shard fallback.
        let sleepRing: SCNNode?
        var filled: Float? = nil
        var wasRestored: Bool?
    }

    private var colonyCache: [String: ColonyNodeCache]
    private var springCooling: [Bool]
    private let springRings: [SCNGeometry?]
    private let springCores: [SCNNode?]
    private let springLiveMaterials: [SCNMaterial]
    private let springSpentMaterials: [SCNMaterial]
    private let restoredDiffuseColor: PlatformColor
    private let restoredEmissionColor: PlatformColor
    private let beaconDiffuseColor: PlatformColor
    private let beaconEmissionColor: PlatformColor

    public init(
        rootNode: SCNNode,
        enamelTerrainNode: SCNNode,
        contactRidgesNode: SCNNode?,
        gingivaBedNode: SCNNode,
        salivaSpringNodes: [SCNNode],
        commensalSiteNodes: [String: SCNNode],
        hasDiscoveryFlower: Bool = false,
        sucroseCrystalNodes: [String: SCNNode],
        biofilmBridgeNodes: [String: SCNNode],
        epsDomeNodes: [String: SCNNode],
        relayBeaconNodes: [SCNNode],
        zipReticleNode: SCNNode,
        landmarkColors: LandmarkPaletteColors
    ) {
        self.rootNode = rootNode
        self.enamelTerrainNode = enamelTerrainNode
        self.contactRidgesNode = contactRidgesNode
        self.gingivaBedNode = gingivaBedNode
        self.salivaSpringNodes = salivaSpringNodes
        self.commensalSiteNodes = commensalSiteNodes
        self.sucroseCrystalNodes = sucroseCrystalNodes
        self.biofilmBridgeNodes = biofilmBridgeNodes
        self.epsDomeNodes = epsDomeNodes
        self.relayBeaconNodes = relayBeaconNodes
        self.zipReticleNode = zipReticleNode
        self.landmarkColors = landmarkColors

        self.restoredDiffuseColor = RenderBridge.color(hex: landmarkColors.colonyRestoredHex)
        self.restoredEmissionColor = RenderBridge.color(hex: landmarkColors.colonyRestoredHex, alpha: 0.55)
        self.beaconDiffuseColor = RenderBridge.color(hex: landmarkColors.colonyBeaconHex)
        self.beaconEmissionColor = RenderBridge.color(hex: landmarkColors.colonyBeaconHex, alpha: 0.25)

        var cache: [String: ColonyNodeCache] = [:]
        cache.reserveCapacity(commensalSiteNodes.count)
        for (id, siteRoot) in commensalSiteNodes {
            let core = siteRoot.childNode(withName: "colony_core", recursively: false)
            let halo = siteRoot.childNode(withName: "colony_halo", recursively: false)
            let fill = siteRoot.childNode(withName: "colony_fill", recursively: false)
            cache[id] = ColonyNodeCache(
                core: core,
                halo: halo,
                material: core?.geometry?.firstMaterial,
                fill: fill?.geometry?.firstMaterial,
                sleepRing: hasDiscoveryFlower ? fill : nil,
                wasRestored: nil
            )
        }
        self.colonyCache = cache

        let rings = salivaSpringNodes.map { $0.childNodes.first?.geometry }
        self.springRings = rings
        self.springCores = salivaSpringNodes.map { $0.childNode(withName: "spring_core", recursively: false) }
        self.springCooling = Array(repeating: false, count: salivaSpringNodes.count)
        self.springLiveMaterials = rings.first??.materials ?? []
        self.springSpentMaterials = [ProceduralMeshBuilder.makeGlossyPropMaterial(hex: 0x64748B, roughness: 0.14)]
    }

    public func updateCommensalSite(
        id: String,
        restored: Bool,
        localCleanRatio: Double,
        nowSec: Float,
        audioBands: SIMD4<Float> = .zero
    ) {
        guard var entry = colonyCache[id] else { return }
        let restored = restored || SpriteModels.testShowRestored
        if entry.wasRestored != restored {
            entry.wasRestored = restored
            // the gem's colour is set below, from how clean its patch is
            if entry.fill == nil, let mat = entry.material {
                mat.diffuse.contents = restored ? restoredDiffuseColor : beaconDiffuseColor
                mat.emission.contents = restored ? restoredEmissionColor : beaconEmissionColor
            }
            entry.halo?.isHidden = !restored
            entry.sleepRing?.isHidden = restored
            // the gem has woken into the flower (the built-up crystal stays, recoloured)
            if entry.fill != nil { entry.core?.isHidden = restored }
            colonyCache[id] = entry
        }
        if restored {
            entry.halo?.simdEulerAngles.y = -nowSec * 0.95
            entry.halo?.simdScale = SIMD3<Float>(repeating: 1.0 + audioBands.w * 0.10)
            if entry.sleepRing != nil { return }
        }
        let clean01 = Float(min(1.0, max(0.0, localCleanRatio)))
        let filled = restored ? 1 : (min(1, clean01 / Float(GameConfig.siteRestoreCleanRatio)) * 50).rounded() / 50
        if let ring = entry.fill, entry.filled != filled {
            entry.filled = filled
            ring.setValue(NSNumber(value: filled), forKey: "ringFill")
            // the gem takes on its colony's awake colour as the patch comes clean (mixed as light, as on the web)
            let t = 0.15 + clean01 * 0.72
            let asleep = RenderBridge.srgbSIMD3(hex: landmarkColors.colonyBeaconHex)
            let awake = RenderBridge.srgbSIMD3(hex: landmarkColors.colonyRestoredHex)
            func mixed(_ i: Int) -> UInt32 {
                let light = pow(asleep[i], 2.2) * (1 - t) + pow(awake[i], 2.2) * t
                return UInt32((pow(light, 1 / 2.2) * 255).rounded())
            }
            entry.material?.diffuse.contents = RenderBridge.color(hex: mixed(0) << 16 | mixed(1) << 8 | mixed(2))
            colonyCache[id] = entry
        }
        let beatScale = audioBands.x * 0.09 + audioBands.z * 0.05
        let scale: Float = restored
            ? (1.10 + 0.07 * sin(nowSec * 3.4) + beatScale)
            : (0.85 + 0.20 * clean01 + audioBands.w * 0.05)
        if entry.fill != nil {
            entry.core?.simdScale = SIMD3<Float>(repeating: 0.9 + clean01 * 0.22)
            entry.core?.simdEulerAngles.y = nowSec * 0.35
        } else {
            entry.core?.simdScale = SIMD3<Float>(repeating: scale)
            entry.core?.simdEulerAngles.y = nowSec * (restored ? 1.5 : 0.65)
        }
    }

    /// Springs pulse with the music. One that has just healed shrinks, greys and loses its bright
    /// core until its cooldown is over, as on the web.
    public func updateSalivaSprings(audioBands: SIMD4<Float>, cooldowns: [Double]) {
        guard !salivaSpringNodes.isEmpty else { return }
        let s = 1.0 + audioBands.x * 0.075 + audioBands.w * 0.045
        let live = SIMD3<Float>(s, 1.0, s)
        let spent = SIMD3<Float>(0.72, 0.72, 0.72)
        for (i, node) in salivaSpringNodes.enumerated() {
            let cooling = i < cooldowns.count && cooldowns[i] > 0
            node.simdScale = cooling ? spent : live
            guard cooling != springCooling[i] else { continue }
            springCooling[i] = cooling
            springRings[i]?.materials = cooling ? springSpentMaterials : springLiveMaterials
            springCores[i]?.isHidden = cooling
        }
    }
}

public final class HydraProbeRig {
    public let rootNode: SCNNode
    public let hullNode: SCNNode
    public let outerEmitterRingNode: SCNNode
    public let innerEmitterRingNode: SCNNode
    public let surgeCoreNode: SCNNode
    public let bristleGroupNode: SCNNode
    public let sweepConeNode: SCNNode
    public let flossBeamNode: SCNNode

    private var flossRemainingSec: Float = 0

    public init(
        rootNode: SCNNode,
        hullNode: SCNNode,
        outerEmitterRingNode: SCNNode,
        innerEmitterRingNode: SCNNode,
        surgeCoreNode: SCNNode,
        bristleGroupNode: SCNNode,
        sweepConeNode: SCNNode,
        flossBeamNode: SCNNode
    ) {
        self.rootNode = rootNode
        self.hullNode = hullNode
        self.outerEmitterRingNode = outerEmitterRingNode
        self.innerEmitterRingNode = innerEmitterRingNode
        self.surgeCoreNode = surgeCoreNode
        self.bristleGroupNode = bristleGroupNode
        self.sweepConeNode = sweepConeNode
        self.flossBeamNode = flossBeamNode
    }

    public func triggerFlossBeam(from startWorld: SIMD3<Float>, to endWorld: SIMD3<Float>, zipped: Bool = false) {
        let delta = endWorld - startWorld
        let dist = max(0.05, simd_length(delta))
        let mid = (startWorld + endWorld) * 0.5
        flossBeamNode.isHidden = false
        flossBeamNode.simdPosition = mid
        flossBeamNode.simdScale = SIMD3<Float>(zipped ? 1.45 : 1.0, dist, zipped ? 1.45 : 1.0)

        let up = SIMD3<Float>(0, 1, 0)
        let dir = delta / dist
        if abs(simd_dot(up, dir)) > 0.999 {
            flossBeamNode.simdOrientation = simd_quatf(angle: 0, axis: SIMD3<Float>(1, 0, 0))
        } else {
            flossBeamNode.simdOrientation = simd_quatf(from: up, to: dir)
        }
        flossRemainingSec = zipped ? 0.30 : 0.20
    }

    public func updateAnimation(
        dt: Float,
        nowSec: Float,
        probeSpeed: Float,
        isScrubbing: Bool,
        surgeFraction01: Float,
        audioBass: Float = 0,
        reducedMotion: Bool = false
    ) {
        let spinRate: Float = (isScrubbing ? 12.0 : 3.2) + probeSpeed * 0.85 + audioBass * 1.4
        outerEmitterRingNode.simdEulerAngles.x += dt * spinRate
        innerEmitterRingNode.simdEulerAngles.x -= dt * spinRate * 1.35

        // Sonic micro-oscillation on front bristle head when scrubbing
        if isScrubbing {
            bristleGroupNode.simdPosition.z = sin(nowSec * 52.0) * 0.045
            sweepConeNode.opacity = CGFloat(0.42 + 0.14 * sin(nowSec * 18.0) + 0.08 * audioBass)
        } else {
            bristleGroupNode.simdPosition.z = 0
            sweepConeNode.opacity = CGFloat(0.22 + 0.06 * audioBass)
        }

        // Surge core brightness & scale inside the translucent cockpit canopy
        let coreScale = AppFeel.surgeCoreScale(surge: surgeFraction01, nowSec: nowSec, audioBass: audioBass, reducedMotion: reducedMotion)
        surgeCoreNode.simdScale = SIMD3<Float>(repeating: coreScale)

        if flossRemainingSec > 0 {
            flossRemainingSec -= dt
            if flossRemainingSec <= 0 {
                flossBeamNode.isHidden = true
            } else {
                flossBeamNode.opacity = CGFloat(min(1.0, flossRemainingSec / 0.20))
            }
        }
    }
}

// MARK: - Procedural 3D Mesh Builder

public enum ProceduralMeshBuilder {

    // MARK: Built-in Default Host Cities (matches hostsAndHistory.ts)

    public static let defaultHostCities: [HostCityDef] = [
        HostCityDef(
            id: "toronto",
            worldId: "world_1",
            city: "Toronto",
            country: "Canada",
            lat: 43.65,
            lon: -79.38,
            isOrbital: false,
            hostName: "Maya Lin-Okafor",
            hostRole: "Civic Wood & Glass Architect",
            hostSkinToneHex: "#844D2E",
            hostAccentHex: "#38bdf8",
            unlockStampsRequired: 0,
            playableInSlice: true,
            scenarioSummary: "Morning pellicle & first-molar fissure colonies.",
            historyNoteId: "1498_beijing_1683_delft",
            signatureTreat: RegionalTreatDef(
                id: "treat_toronto_espresso",
                name: "Maple Oat Cortado & Croissant",
                city: "Toronto",
                emoji: "☕",
                phDropNote: "Warm pastry starches lodge in molar fissures."
            )
        ),
        HostCityDef(
            id: "new_orleans",
            worldId: "world_2",
            city: "New Orleans",
            country: "United States",
            lat: 29.95,
            lon: -90.07,
            isOrbital: false,
            hostName: "Marcus & Celine Beaumont",
            hostRole: "Brass & Acoustic Luthiers",
            hostSkinToneHex: "#5D331E",
            hostAccentHex: "#fb7185",
            unlockStampsRequired: 4,
            playableInSlice: true,
            scenarioSummary: "Delicate gingival sulcus pockets & tight interdental contacts.",
            historyNoteId: "1819_1948_new_orleans",
            signatureTreat: RegionalTreatDef(
                id: "treat_nola_beignet",
                name: "Powdered Café Beignet",
                city: "New Orleans",
                emoji: "🍩",
                phDropNote: "Fine sucrose dissolves into narrow gingival margins."
            )
        ),
        HostCityDef(
            id: "tokyo",
            worldId: "world_3",
            city: "Tokyo & Chicago",
            country: "Japan / USA",
            lat: 35.66,
            lon: 139.70,
            isOrbital: false,
            hostName: "Kenji Sato",
            hostRole: "Acoustic Synth Engineer",
            hostSkinToneHex: "#DFA982",
            hostAccentHex: "#c084fc",
            unlockStampsRequired: 8,
            playableInSlice: true,
            scenarioSummary: "Repeated sweet studio sips restart the Stephan Curve acid clock.",
            historyNoteId: "1940_chicago_stephan",
            signatureTreat: RegionalTreatDef(
                id: "treat_tokyo_melon",
                name: "Craft Yuzu-Melon Fizz",
                city: "Tokyo",
                emoji: "🍈",
                phDropNote: "Sweet carbonated sips hold plaque pH below 5.5."
            )
        ),
        HostCityDef(
            id: "accra",
            worldId: "world_4",
            city: "Accra & Colorado Springs",
            country: "Ghana / USA",
            lat: 5.60,
            lon: -0.19,
            isOrbital: false,
            hostName: "Dr. Amara Mensah",
            hostRole: "Coastal Marathon Physiologist",
            hostSkinToneHex: "#3B1F14",
            hostAccentHex: "#fbbf24",
            unlockStampsRequired: 14,
            playableInSlice: true,
            scenarioSummary: "Tart hibiscus hydration & botanical Miswak fluorapatite conversion.",
            historyNoteId: "1901_colorado_accra_miswak",
            signatureTreat: RegionalTreatDef(
                id: "treat_accra_sobolo",
                name: "Chilled Spiced Hibiscus Sobolo",
                city: "Accra",
                emoji: "🌺",
                phDropNote: "Tangy organic hibiscus acids temporarily soften outer enamel."
            )
        ),
        HostCityDef(
            id: "orbit_aurora",
            worldId: "world_5",
            city: "Station Aurora (408 km LEO)",
            country: "Low-Earth Orbit",
            lat: 29.55,
            lon: -95.09,
            isOrbital: true,
            hostName: "Specialist Tariq Al-Mansoor",
            hostRole: "Orbital Micro-Ecology Mission Specialist",
            hostSkinToneHex: "#C98E63",
            hostAccentHex: "#34d399",
            unlockStampsRequired: 20,
            playableInSlice: true,
            scenarioSummary: "Zero-gravity quorum-sensing EPS biofilm domes.",
            historyNoteId: "1973_skylab_orbit",
            signatureTreat: RegionalTreatDef(
                id: "treat_orbit_berry",
                name: "Zero-G Freeze-Dried Berry Bar",
                city: "Station Aurora",
                emoji: "🚀",
                phDropNote: "Dehydrated fruit sugars cling tenaciously in microgravity."
            )
        )
    ]

    // MARK: - Math & Terrain Helpers (Matches CollisionSystem.ts & OralSurfaceGrid.ts)

    @inline(__always)
    public static func smoothstep(_ e0: Float, _ e1: Float, _ x: Float) -> Float {
        let t = min(1.0, max(0.0, (x - e0) / max(1e-6, e1 - e0)))
        return t * t * (3.0 - 2.0 * t)
    }

    public static func sampleTerrainHeight(cartridge: WorldCartridge, x: Double, z: Double) -> Double {
        var y = 0.25
        for h in cartridge.heightCuspHills {
            let dx = x - h.cx
            let dz = z - h.cz
            let dSq = dx * dx + dz * dz
            let rSq = h.radius * h.radius
            if dSq < rSq {
                let t = 1.0 - dSq / rSq
                y += h.height * t * t
            }
        }
        return y
    }

    public static func buildAlleyWalls(cartridge: WorldCartridge) -> [AABB2D] {
        var result: [AABB2D] = []
        let margin = GameConfig.probeRadius * 0.85
        for alley in cartridge.interdentalAlleys {
            let dx = abs(alley.endpointB.x - alley.endpointA.x)
            let dz = abs(alley.endpointB.z - alley.endpointA.z)
            let halfGap = alley.width * 0.5
            let thick = alley.wallThickness

            if dz >= dx {
                let cx = (alley.endpointA.x + alley.endpointB.x) * 0.5
                let minZ = min(alley.endpointA.z, alley.endpointB.z) + margin
                let maxZ = max(alley.endpointA.z, alley.endpointB.z) - margin
                if maxZ > minZ {
                    result.append(AABB2D(minX: cx - halfGap - thick, minZ: minZ, maxX: cx - halfGap, maxZ: maxZ))
                    result.append(AABB2D(minX: cx + halfGap, minZ: minZ, maxX: cx + halfGap + thick, maxZ: maxZ))
                }
            } else {
                let cz = (alley.endpointA.z + alley.endpointB.z) * 0.5
                let minX = min(alley.endpointA.x, alley.endpointB.x) + margin
                let maxX = max(alley.endpointA.x, alley.endpointB.x) - margin
                if maxX > minX {
                    result.append(AABB2D(minX: minX, minZ: cz - halfGap - thick, maxX: maxX, maxZ: cz - halfGap))
                    result.append(AABB2D(minX: minX, minZ: cz + halfGap, maxX: maxX, maxZ: cz + halfGap + thick))
                }
            }
        }
        return result
    }

    @inline(__always)
    public static func distancePointToSegmentSq2D(
        px: Double, pz: Double,
        ax: Double, az: Double,
        bx: Double, bz: Double
    ) -> Double {
        let abx = bx - ax
        let abz = bz - az
        let lenSq = abx * abx + abz * abz
        if lenSq <= 1e-12 {
            let dx = px - ax
            let dz = pz - az
            return dx * dx + dz * dz
        }
        let t = min(1.0, max(0.0, ((px - ax) * abx + (pz - az) * abz) / lenSq))
        let cx = ax + t * abx
        let cz = az + t * abz
        let dx = px - cx
        let dz = pz - cz
        return dx * dx + dz * dz
    }

    @inline(__always)
    public static func latLonToUnitSIMD3(lat: Double, lon: Double) -> SIMD3<Float> {
        let phi = Float((90.0 - lat) * .pi / 180.0)
        let theta = Float((lon + 180.0) * .pi / 180.0)
        return SIMD3<Float>(
            -sin(phi) * cos(theta),
            cos(phi),
            sin(phi) * sin(theta)
        )
    }

    // MARK: - 1. Anatomical Crown Sculptor

    /// Sculpts a single anatomical human crown (`centralIncisor`, `lateralIncisor`, `canine`,
    /// `premolar`, `molar`) with superellipse proximal contacts, CEJ neck taper, labial convexity,
    /// palatal concavity, mamelons/cusps & occlusal fissures.
    public static func sculptCrownGeometry(
        kind: ToothKind,
        width: Float,
        height: Float,
        depth: Float,
        segments: Int = 28,
        quadrantIndex: Int? = nil,
        crownIndex: Int? = nil,
        seed: Float = 0,
        invertVertically: Bool = false
    ) -> SCNGeometry {
        let radialSegs = max(12, segments)
        let ringSegs = max(12, Int(round(Float(radialSegs) * 0.76)))

        let halfW = max(0.05, width * 0.5)
        let halfH = max(0.05, height * 0.5)
        let halfD = max(0.05, depth * 0.5)
        let minHalf = min(halfW, halfD)

        let encodedQuad: Float
        if let q = quadrantIndex, (0...3).contains(q) {
            encodedQuad = (Float(q) + 0.5) / 4.0
        } else {
            encodedQuad = 0.0
        }
        let crownCode: Float
        if let ci = crownIndex, ci >= 0, ci < 16 {
            crownCode = (Float(ci) + 1.0) * 0.05 // 0.05 .. 0.70 (< 0.95 sentinel)
        } else {
            crownCode = 0.0
        }

        let cols = radialSegs + 1
        let rows = ringSegs + 1
        let vertCount = cols * rows

        var positions = [Float](repeating: 0, count: vertCount * 3)
        var uvs = [Float](repeating: 0, count: vertCount * 2)
        var colors = [Float](repeating: 0, count: vertCount * 4)

        for iy in 0...ringSegs {
            let v = Float(iy) / Float(ringSegs)
            let phi = v * .pi // 0 (+Y top) -> pi (-Y bottom)
            let uy = cos(phi)
            let sinPhi = sin(phi)
            let h = (uy + 1.0) * 0.5 // 0 at cervical base -> 1 at occlusal/incisal top

            for ix in 0...radialSegs {
                let u = Float(ix) / Float(radialSegs)
                let theta = u * (.pi * 2.0)
                let ux = sinPhi * cos(theta)
                let uz = sinPhi * sin(theta)

                let rxz = hypot(ux, uz)
                let ang = atan2(uz, ux)

                // Superellipse (p = 2.7) squares off proximal & labial faces for natural tight contacts
                let ca = abs(cos(ang))
                let sa = abs(sin(ang))
                let pe: Float = 2.7
                let denom = pow(pow(ca, pe) + pow(sa, pe), 1.0 / pe)
                let k = denom > 1e-6 ? (1.0 / denom) : 1.0
                let radial = rxz > 1e-6 ? pow(rxz, 0.42) : 0.0

                let neck = 0.70 + 0.30 * smoothstep(0.02, 0.42, h)
                let topNarrowW: Float
                switch kind {
                case .molar: topNarrowW = 0.88
                case .premolar: topNarrowW = 0.84
                default: topNarrowW = 0.94
                }
                let topNarrowD: Float
                switch kind {
                case .centralIncisor, .lateralIncisor: topNarrowD = 0.42
                case .canine: topNarrowD = 0.62
                case .premolar, .molar: topNarrowD = 0.80
                }

                let occl = smoothstep(0.50, 1.0, h)
                let sx = neck * (1.0 - (1.0 - topNarrowW) * occl)
                let sz = neck * (1.0 - (1.0 - topNarrowD) * occl)

                let x = cos(ang) * k * radial * halfW * sx
                var z = sin(ang) * k * radial * halfD * sz
                var y = uy * halfH

                // Labial convexity (+Z) & palatal/lingual fossa concavity + basal cingulum (-Z)
                if z > 0 {
                    z *= 1.0 + 0.065 * sin(.pi * h)
                } else {
                    let cingulum = (1.0 - h) * (kind == .molar ? 0.04 : 0.10)
                    let palatalScoop: Float
                    if kind == .centralIncisor || kind == .lateralIncisor || kind == .canine {
                        palatalScoop = -0.08 * smoothstep(0.35, 0.88, h) * max(0, 1.0 - abs(x / halfW))
                    } else {
                        palatalScoop = 0
                    }
                    z *= 1.0 + cingulum + palatalScoop
                }

                let nx = x / halfW
                let nz = z / halfD
                let t = smoothstep(0.32, 1.0, uy)
                var fissureAo: Float = 1.0

                switch kind {
                case .centralIncisor, .lateralIncisor:
                    // Straight chisel incisal edge with 3 subtle mamelons
                    y += t * 0.05 * minHalf * cos(nx * .pi * 1.5 + seed)
                    y -= t * t * 0.18 * minHalf * nx * nx
                case .canine:
                    // Pointed canine cusp with mesial & distal cusp ridges
                    let cusp = max(0.0, 1.0 - 1.25 * abs(nx)) * max(0.0, 1.0 - 0.60 * nz * nz)
                    y += t * cusp * 0.62 * minHalf
                    y -= t * 0.12 * minHalf * abs(nx)
                case .premolar:
                    // Taller buccal cusp + lingual cusp separated by central mesiodistal groove
                    let buccal = exp(-pow(nz - 0.42, 2.0) / 0.09) * 0.52
                    let lingual = exp(-pow(nz + 0.45, 2.0) / 0.09) * 0.36
                    let groove = exp(-(nz * nz) / 0.035) * 0.22
                    y += t * (buccal + lingual - groove - 0.10) * minHalf * (1.0 - 0.35 * nx * nx)
                    fissureAo = 1.0 - groove * 1.6 * t
                case .molar:
                    // 4-cusp molar with cruciform central fossa & buccal developmental groove
                    var cusps: Float = 0
                    for cx: Float in [-0.46, 0.46] {
                        for cz: Float in [-0.44, 0.46] {
                            let tall: Float = cz > 0 ? 1.0 : 0.85
                            let distSq = (nx - cx) * (nx - cx) + (nz - cz) * (nz - cz)
                            cusps += tall * exp(-distSq / 0.075)
                        }
                    }
                    let cross = exp(-(nx * nx) / 0.02) * (1.0 - abs(nz) * 0.4)
                              + exp(-(nz * nz) / 0.02) * (1.0 - abs(nx) * 0.4)
                    y += t * (cusps * 0.38 - cross * 0.16 - 0.08) * minHalf
                    fissureAo = 1.0 - min(0.32, cross * 0.30) * t
                }

                let idx = iy * cols + ix
                positions[idx * 3] = x
                positions[idx * 3 + 1] = invertVertically ? -y : y
                positions[idx * 3 + 2] = z

                uvs[idx * 2] = u
                uvs[idx * 2 + 1] = 1.0 - v

                let cervicalAo: Float = h < 0.22 ? (0.60 + 0.40 * (h / 0.22)) : 1.0
                let proxAo: Float = abs(nx) > 0.82 ? (0.84 + 0.16 * (1.0 - (abs(nx) - 0.82) / 0.40)) : 1.0
                let ao = max(0.45, cervicalAo * proxAo * fissureAo)
                let hFrac = min(1.0, max(0.0, (h - 0.18) / 0.80))

                colors[idx * 4] = ao
                colors[idx * 4 + 1] = encodedQuad
                colors[idx * 4 + 2] = hFrac
                colors[idx * 4 + 3] = crownCode
            }
        }

        // CCW outward winding (reverse triangle order when mirrored vertically so normals stay outward!)
        var indices = [UInt32]()
        indices.reserveCapacity(radialSegs * ringSegs * 6)
        for iy in 0..<ringSegs {
            for ix in 0..<radialSegs {
                let i00 = UInt32(iy * cols + ix)
                let i10 = i00 + 1
                let i01 = UInt32((iy + 1) * cols + ix)
                let i11 = i01 + 1
                if invertVertically {
                    indices.append(contentsOf: [i00, i01, i10, i10, i01, i11])
                } else {
                    indices.append(contentsOf: [i00, i10, i01, i10, i11, i01])
                }
            }
        }

        let normals = computeSmoothNormals(positions: positions, indices: indices)
        return makeSCNGeometry(positions: positions, normals: normals, uvs: uvs, colors: colors, indices: indices)
    }

    // MARK: - 2. 14-Crown Pocket Companion Arch Builder

    private static let archRx: Double = 9.6
    private static let archRz: Double = 8.4
    private static let archZOffset: Double = -1.6
    private static let archTMax: Double = .pi * 0.62

    private struct ArchSample {
        let x: Double
        let z: Double
        let tx: Double
        let tz: Double
    }

    private struct ArchTable {
        let ts: [Double]
        let lens: [Double]
        let total: Double
    }

    private static func archPoint(_ t: Double) -> ArchSample {
        let x = sin(t) * archRx
        let z = cos(t) * archRz + archZOffset
        let dx = cos(t) * archRx
        let dz = -sin(t) * archRz
        let len = max(1e-9, hypot(dx, dz))
        return ArchSample(x: x, z: z, tx: dx / len, tz: dz / len)
    }

    private static func buildArcTable(samples: Int = 720) -> ArchTable {
        var ts = [Double](repeating: 0, count: samples + 1)
        var lens = [Double](repeating: 0, count: samples + 1)
        var acc = 0.0
        var prev = archPoint(-archTMax)
        for i in 0...samples {
            let t = -archTMax + (2.0 * archTMax * Double(i)) / Double(samples)
            let p = archPoint(t)
            if i > 0 {
                acc += hypot(p.x - prev.x, p.z - prev.z)
            }
            ts[i] = t
            lens[i] = acc
            prev = p
        }
        return ArchTable(ts: ts, lens: lens, total: acc)
    }

    private static func tAtArcLength(_ table: ArchTable, _ s: Double) -> Double {
        if s <= 0 { return table.ts[0] }
        if s >= table.total { return table.ts[table.ts.count - 1] }
        var lo = 0
        var hi = table.lens.count - 1
        while hi - lo > 1 {
            let mid = (lo + hi) >> 1
            if table.lens[mid] < s { lo = mid } else { hi = mid }
        }
        let span = max(1e-9, table.lens[hi] - table.lens[lo])
        let u = (s - table.lens[lo]) / span
        return table.ts[lo] + (table.ts[hi] - table.ts[lo]) * u
    }

    /// Builds the 14 sculpted anatomical Lower Companion crowns (`"crown_0"` .. `"crown_13"`),
    /// matching 14 sculpted Upper Maxillary crowns + upper gingival collar for 2-Minute Brush-Along,
    /// guided 3D Sonic Toothbrush & C-Curve Floss ribbon, sugar-splat blobs, and Smooth Bask motes.
    public static func buildCompanionArchSceneNodes(
        enamelMaterial: SCNMaterial,
        gingivaMaterial: SCNMaterial? = nil,
        segments: Int = 28
    ) -> CompanionArchNodes {
        let rootNode = SCNNode()
        rootNode.name = "CompanionArchRoot"
        let rootOrigin = SIMD3<Float>(32.0, 0.4, 16.0)
        rootNode.simdPosition = rootOrigin

        let lowerJawNode = SCNNode()
        lowerJawNode.name = "CompanionLowerJaw"
        rootNode.addChildNode(lowerJawNode)

        let upperJawNode = SCNNode()
        upperJawNode.name = "CompanionUpperJaw"
        upperJawNode.isHidden = true
        rootNode.addChildNode(upperJawNode)

        let crownsContainer = SCNNode()
        crownsContainer.name = "CompanionCrownsContainer"
        lowerJawNode.addChildNode(crownsContainer)

        let upperCrownsContainer = SCNNode()
        upperCrownsContainer.name = "CompanionUpperCrownsContainer"
        upperJawNode.addChildNode(upperCrownsContainer)

        let halfArchSpecs: [(kind: ToothKind, w: Double, d: Double, h: Double)] = [
            (.centralIncisor, 8.6, 7.0, 10.4),
            (.lateralIncisor, 6.6, 6.2, 9.2),
            (.canine, 7.6, 8.0, 10.2),
            (.premolar, 7.0, 9.0, 8.4),
            (.premolar, 6.6, 9.0, 7.8),
            (.molar, 10.2, 11.0, 7.4),
            (.molar, 9.2, 10.6, 7.0)
        ]
        let orderedSpecs = Array(halfArchSpecs.reversed()) + halfArchSpecs // 14 crowns: left 2nd molar (screen left) -> right 2nd molar
        let totalMm = orderedSpecs.reduce(0.0) { $0 + $1.w }
        let table = buildArcTable()
        let contactGap = 0.015
        let mmToU = (table.total - contactGap * Double(orderedSpecs.count)) / totalMm

        var crownNodes: [SCNNode] = []
        var crownFrames: [CompanionCrownFrame] = []
        var contactArcPositions: [Double] = []
        var toothArcSpans: [(s0: Double, s1: Double, halfD: Double)] = []

        var cursor = contactGap * 0.5
        for (ti, spec) in orderedSpecs.enumerated() {
            let width = spec.w * mmToU
            let sCenter = cursor + width * 0.5
            let t = tAtArcLength(table, sCenter)
            let ap = archPoint(t)

            let halfW = Float(width * 0.5 * 1.02)
            let halfD = Float(spec.d * mmToU * 0.5 * 0.92)
            let halfH = Float(spec.h * mmToU * 0.5 * 1.05)
            let segCount = (spec.kind == .molar || spec.kind == .premolar) ? max(28, segments) : max(24, segments - 2)

            // Bathroom Mirror Orientation: Screen-Right (ti >= 7) = Patient Right (Q1/Q4); Screen-Left (ti < 7) = Patient Left (Q2/Q3)
            let lowerQuadIdx = (ti >= 7) ? 3 : 2
            let toothName: ToothModels.Name = switch spec.kind {
            case .centralIncisor, .lateralIncisor: .incisor
            case .canine: .canine
            case .premolar: .premolar
            case .molar: .molar
            }
            let half = SIMD3<Float>(halfW, halfH, halfD)
            let crownGeo = ToothModelLibrary.crown(toothName, half: half, quadrant: lowerQuadIdx, index: ti, flipped: false) ?? sculptCrownGeometry(
                kind: spec.kind,
                width: halfW * 2.0,
                height: halfH * 2.0,
                depth: halfD * 2.0,
                segments: segCount,
                quadrantIndex: lowerQuadIdx,
                crownIndex: ti,
                seed: Float(ti) * 0.37,
                invertVertically: false
            )
            crownGeo.materials = [enamelMaterial]

            // Upper Arch: Screen-Right (ti >= 7) = Q1 (Top Right, quadIdx 0); Screen-Left (ti < 7) = Q2 (Top Left, quadIdx 1)
            let upperQuadIdx = (ti >= 7) ? 0 : 1
            let upperCrownGeo = ToothModelLibrary.crown(toothName, half: half, quadrant: upperQuadIdx, index: ti, flipped: true) ?? sculptCrownGeometry(
                kind: spec.kind,
                width: halfW * 2.0,
                height: halfH * 2.0,
                depth: halfD * 2.0,
                segments: segCount,
                quadrantIndex: upperQuadIdx,
                crownIndex: ti,
                seed: Float(ti) * 0.37,
                invertVertically: true
            )
            upperCrownGeo.materials = [enamelMaterial]

            let yaw = Float(atan2(-ap.tz, ap.tx))
            let outXZ = simd_normalize(SIMD2<Float>(Float(-ap.tz), Float(ap.tx)))
            let centerY: Float = 0.62 + 0.64 * halfH
            let localPos = SIMD3<Float>(Float(ap.x), centerY, Float(ap.z))

            let node = SCNNode(geometry: crownGeo)
            node.name = "crown_\(ti)"
            node.simdPosition = localPos
            node.simdEulerAngles = SIMD3<Float>(0, yaw, 0)
            crownsContainer.addChildNode(node)

            let upperNode = SCNNode(geometry: upperCrownGeo)
            upperNode.name = "upper_crown_\(ti)"
            upperNode.simdPosition = SIMD3<Float>(localPos.x, CompanionArchNodes.upperMirrorY - centerY, localPos.z)
            upperNode.simdEulerAngles = SIMD3<Float>(0, yaw, 0)
            upperCrownsContainer.addChildNode(upperNode)

            crownNodes.append(node)
            crownFrames.append(
                CompanionCrownFrame(
                    index: ti,
                    name: "crown_\(ti)",
                    kind: spec.kind,
                    quadrantIndex: lowerQuadIdx,
                    localPosition: localPos,
                    worldPosition: rootOrigin + localPos,
                    halfWidth: halfW,
                    halfDepth: halfD,
                    halfHeight: halfH,
                    yawRadians: yaw,
                    outwardXZ: outXZ
                )
            )

            toothArcSpans.append((s0: cursor, s1: cursor + width, halfD: Double(halfD)))
            if ti > 0 {
                contactArcPositions.append(cursor - contactGap * 0.5)
            }
            cursor += width + contactGap
        }

        // Swept scalloped gingival collars (Lower & Upper) with interdental papillae
        let resolvedGumMat = gingivaMaterial ?? EnamelShaders.makeGingivaMaterial(gingivaHex: 0xD4526A)
        let gumGeo = buildScallopedGingivaCollarGeometry(
            table: table,
            spans: toothArcSpans,
            contacts: contactArcPositions,
            invertVertically: false
        )
        gumGeo.materials = [resolvedGumMat]
        let gingivaNode = SCNNode(geometry: gumGeo)
        gingivaNode.name = "CompanionGingivaArch"
        lowerJawNode.addChildNode(gingivaNode)

        let upperGumGeo = buildScallopedGingivaCollarGeometry(
            table: table,
            spans: toothArcSpans,
            contacts: contactArcPositions,
            invertVertically: true
        )
        upperGumGeo.materials = [resolvedGumMat]
        let upperGingivaNode = SCNNode(geometry: upperGumGeo)
        upperGingivaNode.name = "CompanionUpperGingivaArch"
        upperJawNode.addChildNode(upperGingivaNode)

        // Sticky Regional Treat sugar-plaque splat overlay nodes (hidden until active)
        let splatMat = makeGlossyPropMaterial(hex: 0xEAB308, emissionHex: 0xCA8A04, roughness: 0.48, opacity: 0.72)
        var splatNodes: [SCNNode] = []
        for si in 0..<6 {
            let sphere = SCNSphere(radius: 0.58)
            sphere.segmentCount = 16
            sphere.materials = [splatMat]
            let sNode = SCNNode(geometry: sphere)
            sNode.name = "sugar_splat_\(si)"
            sNode.isHidden = true
            rootNode.addChildNode(sNode)
            splatNodes.append(sNode)
        }

        // Smooth Bask floating turquoise crystal motes arc (matches Hub screenshot!)
        let polishHaloNode = SCNNode()
        polishHaloNode.name = "CompanionPolishHalo"
        let moteMat = makeUnlitGlowMaterial(hex: 0x99F6E4, opacity: 0.92)
        let moteCount = 11
        for mi in 0..<moteCount {
            let frac = Double(mi) / Double(moteCount - 1)
            let t = -archTMax * 0.85 + (2.0 * archTMax * 0.85) * frac
            let ap = archPoint(t)
            let moteGeo = SCNSphere(radius: 0.11)
            moteGeo.segmentCount = 10
            moteGeo.materials = [moteMat]
            let mNode = SCNNode(geometry: moteGeo)
            mNode.simdPosition = SIMD3<Float>(
                Float(ap.x * 0.92),
                3.4 + sin(Float(frac) * .pi) * 0.65,
                Float(ap.z * 0.92)
            )
            polishHaloNode.addChildNode(mNode)
        }
        rootNode.addChildNode(polishHaloNode)

        // 3D Guided Sonic Toothbrush + Y-Bow Floss Pick + C-Curve Silk + Purple Total Care Rinse Swish Rig
        let (coachBrushNode, coachBristlesNode, coachFlossNode, coachFlossPickNode) = buildPacerCoachRig()
        let coachMouthwashNode = buildPurpleMouthwashSwishNode()
        rootNode.addChildNode(coachBrushNode)
        rootNode.addChildNode(coachFlossNode)
        rootNode.addChildNode(coachFlossPickNode)
        rootNode.addChildNode(coachMouthwashNode)

        return CompanionArchNodes(
            rootNode: rootNode,
            lowerJawNode: lowerJawNode,
            upperJawNode: upperJawNode,
            archContainerNode: crownsContainer,
            crownNodes: crownNodes,
            crownFrames: crownFrames,
            gingivaNode: gingivaNode,
            gingivaMaterial: resolvedGumMat,
            enamelMaterial: enamelMaterial,
            sugarSplatNodes: splatNodes,
            polishHaloNode: polishHaloNode,
            coachBrushNode: coachBrushNode,
            coachBristlesNode: coachBristlesNode,
            coachFlossNode: coachFlossNode,
            coachFlossPickNode: coachFlossPickNode,
            coachMouthwashNode: coachMouthwashNode
        )
    }

    /// Builds a 3-foot-glanceable 3D Purple Total Care Fluoride Mouthwash Swish rig:
    /// - `"mouthwash_cap"`: Translucent lavender-amethyst `10 mL` (`2 tsp`) dosage cup with a 24k Gold `10 mL` fill ring & pouring stream
    /// - `"mouthwash_swirl"`: Twin arched Royal Amethyst (`0x9333EA` / `0xA855F7` / `0xC084FC`) liquid vortex ribbons + 24 effervescent `F⁻` bubbles & crystals
    private static func buildPurpleMouthwashSwishNode() -> SCNNode {
        let mwRoot = SCNNode()
        mwRoot.name = "PacerCoachMouthwash"
        mwRoot.isHidden = true

        // 1. Translucent 10 mL Purple Total Care Dosage Cup (tips & pours during first 4.2s)
        let capRoot = SCNNode()
        capRoot.name = "mouthwash_cap"
        capRoot.simdPosition = SIMD3<Float>(0, 3.4, 7.6)

        let cupGlassMat = makeGlossyPropMaterial(hex: 0xDDD6FE, emissionHex: 0x7C3AED, roughness: 0.08, metalness: 0.10, opacity: 0.52)
        let purpleLiquidMat = makeUnlitGlowMaterial(hex: 0x9333EA, opacity: 0.88, additive: true)
        let lavenderGlowMat = makeUnlitGlowMaterial(hex: 0xC084FC, opacity: 0.82, additive: true)
        let goldLineMat = makeGlossyPropMaterial(hex: 0xFBBF24, emissionHex: 0xD97706, roughness: 0.16, metalness: 0.86)

        let cupOuter = SCNCone(topRadius: 0.86, bottomRadius: 0.64, height: 1.56)
        cupOuter.radialSegmentCount = 24
        cupOuter.materials = [cupGlassMat]
        capRoot.addChildNode(SCNNode(geometry: cupOuter))

        let liquidFill = SCNCone(topRadius: 0.72, bottomRadius: 0.58, height: 0.82)
        liquidFill.radialSegmentCount = 20
        liquidFill.materials = [purpleLiquidMat]
        let liquidNode = SCNNode(geometry: liquidFill)
        liquidNode.simdPosition = SIMD3<Float>(0, -0.26, 0)
        capRoot.addChildNode(liquidNode)

        // Glowing 24k Gold "10 mL" dosage indicator ring around the cup
        let fillRing = SCNTorus(ringRadius: 0.76, pipeRadius: 0.036)
        fillRing.ringSegmentCount = 28
        fillRing.materials = [goldLineMat]
        let ringNode = SCNNode(geometry: fillRing)
        ringNode.simdPosition = SIMD3<Float>(0, 0.14, 0)
        capRoot.addChildNode(ringNode)

        // Pouring amethyst stream ribbon flowing from cup rim toward open dental arch
        let streamCone = SCNCone(topRadius: 0.18, bottomRadius: 0.34, height: 3.4)
        streamCone.radialSegmentCount = 16
        streamCone.materials = [lavenderGlowMat]
        let streamNode = SCNNode(geometry: streamCone)
        streamNode.name = "mouthwash_pour_stream"
        streamNode.simdPosition = SIMD3<Float>(0, 1.55, -1.35)
        streamNode.simdEulerAngles = SIMD3<Float>(-0.78, 0, 0)
        capRoot.addChildNode(streamNode)

        mwRoot.addChildNode(capRoot)

        return mwRoot
    }

    /// Builds a sleek, high-visibility 3D Sonic Toothbrush (`local origin = bristle tips`, `+Z = bristle-to-back`,
    /// `+Y = handle shaft out of lips`), a sculpted 3D Mint-Pearl Dental Floss Pick, and a C-Shape Floss Silk guide.
    private static func buildPacerCoachRig() -> (brush: SCNNode, bristles: SCNNode, floss: SCNNode, flossPick: SCNNode) {
        let brushRoot = SCNNode()
        brushRoot.name = "PacerCoachToothbrush"
        brushRoot.isHidden = true

        // 3 x 6 soft tapered sonic bristle tufts (tips at z=0, bases at z=+0.84)
        let bristlesGroup = SCNNode()
        bristlesGroup.name = "PacerCoachBristles"
        let whiteTuftMat = makeGlossyPropMaterial(hex: 0xF8FAFC, emissionHex: 0x38BDF8, roughness: 0.16)
        let cyanTuftMat = makeUnlitGlowMaterial(hex: 0x5EEAD4, opacity: 0.96)
        let tuftCone = SCNCone(topRadius: 0.048, bottomRadius: 0.072, height: 0.84)
        tuftCone.radialSegmentCount = 10
        let model = PacerToolModels.toothbrush()
        if let model {
            bristlesGroup.addChildNode(SCNNode(geometry: model.bristles))
            brushRoot.addChildNode(SCNNode(geometry: model.body))
        }
        for row in 0..<(model == nil ? 6 : 0) {
            for col in 0..<3 {
                let isIndicator = (row == 0 || row == 5 || col == 1)
                let tGeo = tuftCone.copy() as? SCNGeometry ?? tuftCone
                tGeo.materials = [isIndicator ? cyanTuftMat : whiteTuftMat]
                let tNode = SCNNode(geometry: tGeo)
                // SCNCone axis is +Y; rotate -pi/2 around X so topRadius (tip) points toward -Z (into tooth)!
                tNode.simdEulerAngles = SIMD3<Float>(-.pi * 0.5, 0, 0)
                tNode.simdPosition = SIMD3<Float>(
                    Float(col - 1) * 0.22,
                    Float(row) * 0.26 - 0.62,
                    0.42
                )
                bristlesGroup.addChildNode(tNode)
            }
        }
        brushRoot.addChildNode(bristlesGroup)

        if model == nil {
            // Sleek pearlescent sonic brush head plate (at z = +0.94)
            let bodyMat = makeGlossyPropMaterial(hex: 0xF0F9FF, emissionHex: 0x0EA5E9, roughness: 0.12, metalness: 0.18)
            let cyanTrimMat = makeUnlitGlowMaterial(hex: 0x38BDF8, opacity: 0.94)
            let goldRingMat = makeGlossyPropMaterial(hex: 0xFBBF24, emissionHex: 0xD97706, roughness: 0.18, metalness: 0.85)

            let headPlate = SCNCapsule(capRadius: 0.44, height: 1.95)
            headPlate.materials = [bodyMat]
            let headNode = SCNNode(geometry: headPlate)
            headNode.simdScale = SIMD3<Float>(1.0, 1.0, 0.42)
            headNode.simdPosition = SIMD3<Float>(0, 0.05, 0.95)
            brushRoot.addChildNode(headNode)

            // Tapered sonic neck extending along +Y out of the mouth
            let neck = SCNCone(topRadius: 0.26, bottomRadius: 0.17, height: 2.6)
            neck.radialSegmentCount = 16
            neck.materials = [bodyMat]
            let neckNode = SCNNode(geometry: neck)
            neckNode.simdPosition = SIMD3<Float>(0, 2.15, 1.02)
            neckNode.simdEulerAngles = SIMD3<Float>(0.06, 0, 0)
            brushRoot.addChildNode(neckNode)

            // Glowing 45° smart pressure sensor ring (like premium electric sonic brushes!)
            let sensorRing = SCNTorus(ringRadius: 0.28, pipeRadius: 0.055)
            sensorRing.materials = [cyanTrimMat]
            let sensorNode = SCNNode(geometry: sensorRing)
            sensorNode.simdPosition = SIMD3<Float>(0, 3.45, 1.10)
            brushRoot.addChildNode(sensorNode)

            let goldCollar = SCNTorus(ringRadius: 0.27, pipeRadius: 0.03)
            goldCollar.materials = [goldRingMat]
            let collarNode = SCNNode(geometry: goldCollar)
            collarNode.simdPosition = SIMD3<Float>(0, 3.60, 1.11)
            brushRoot.addChildNode(collarNode)

            // Ergonomic Sonic Handle Grip extending along +Y
            let handle = SCNCapsule(capRadius: 0.34, height: 4.4)
            handle.materials = [bodyMat]
            let handleNode = SCNNode(geometry: handle)
            handleNode.simdPosition = SIMD3<Float>(0, 5.55, 1.18)
            brushRoot.addChildNode(handleNode)
        }

        // C-Curve Polymer Floss Silk Guide Node
        let flossRoot = SCNNode()
        flossRoot.name = "PacerCoachFloss"
        flossRoot.isHidden = true

        let silkCoreMat = makeUnlitGlowMaterial(hex: 0xFFFFFF, opacity: 0.96, additive: true)
        let silkHaloMat = makeUnlitGlowMaterial(hex: 0x2DD4BF, opacity: 0.72, additive: true)
        let cSegments = 9
        let cRadius: Float = 0.82
        for i in 0..<cSegments {
            let f0 = Float(i) / Float(cSegments)
            let f1 = Float(i + 1) / Float(cSegments)
            let a0 = -1.25 + f0 * 2.50
            let a1 = -1.25 + f1 * 2.50
            let p0 = SIMD3<Float>(sin(a0) * 0.42, 0, cos(a0) * cRadius - 0.15)
            let p1 = SIMD3<Float>(sin(a1) * 0.42, 0, cos(a1) * cRadius - 0.15)
            let seg = p1 - p0
            let len = max(0.02, simd_length(seg))
            let mid = (p0 + p1) * 0.5
            let up = SIMD3<Float>(0, 1, 0)
            let dir = seg / len

            let coreCyl = SCNCylinder(radius: 0.042, height: CGFloat(len + 0.03))
            coreCyl.materials = [silkCoreMat]
            let cNode = SCNNode(geometry: coreCyl)
            cNode.simdPosition = mid
            if abs(simd_dot(up, dir)) < 0.999 {
                cNode.simdOrientation = simd_quatf(from: up, to: dir)
            }
            flossRoot.addChildNode(cNode)

            let haloCyl = SCNCylinder(radius: 0.11, height: CGFloat(len + 0.03))
            haloCyl.materials = [silkHaloMat]
            let hNode = SCNNode(geometry: haloCyl)
            hNode.simdPosition = mid
            hNode.simdOrientation = cNode.simdOrientation
            flossRoot.addChildNode(hNode)
        }

        // Extend tensioned floss tails forward & inward so user clearly sees the C-hug pull direction
        for side: Float in [-1, 1] {
            let tail = SCNCylinder(radius: 0.035, height: 2.2)
            tail.materials = [silkHaloMat]
            let tNode = SCNNode(geometry: tail)
            tNode.simdPosition = SIMD3<Float>(side * 0.46, 0.25, 1.45)
            tNode.simdEulerAngles = SIMD3<Float>(.pi * 0.46, side * 0.12, 0)
            flossRoot.addChildNode(tNode)
        }

        let flossPickRoot = buildFlossPickGuideNode()
        return (brushRoot, bristlesGroup, flossRoot, flossPickRoot)
    }

    /// The floss pick: the sculpted model with a glowing strand, or this built-up one if its file is missing:
    /// - Local origin `(0, 0, 0)` = center of the taut PTFE floss string right inside the interdental gap
    /// - `Z` (`-1.08 ... +1.08`) = Lingual-to-Buccal span across the gap (`+Z` extends handle out through cheek/lips)
    /// - `+Y` = Bite-opening direction (`0 -> +1.68` U-bow arch cleanly clear of tooth cusps!)
    /// - `X` = Flat-molded ribbon thickness along the dental arch
    private static func buildFlossPickGuideNode() -> SCNNode {
        let pickRoot = SCNNode()
        pickRoot.name = "PacerCoachFlossPick"
        pickRoot.isHidden = true

        let mintPolymerMat = makeGlossyPropMaterial(hex: 0xCCFBF1, emissionHex: 0x0D9488, roughness: 0.14, metalness: 0.12)
        let cyanGripMat = makeUnlitGlowMaterial(hex: 0x2DD4BF, opacity: 0.94)
        let goldAccentMat = makeGlossyPropMaterial(hex: 0xFBBF24, emissionHex: 0xD97706, roughness: 0.18, metalness: 0.85)
        let ptfeCoreMat = makeUnlitGlowMaterial(hex: 0xFFFFFF, opacity: 0.98, additive: true)
        let ptfeHaloMat = makeUnlitGlowMaterial(hex: 0x5EEAD4, opacity: 0.72, additive: true)

        // 1. Taut glowing PTFE floss string spanning z = -1.08 ... +1.08 through the tooth contact
        let model = PacerToolModels.flossPick()
        let threadCore = SCNCylinder(radius: 0.042, height: model == nil ? 2.16 : 1.86)
        threadCore.materials = [ptfeCoreMat]
        let coreNode = SCNNode(geometry: threadCore)
        coreNode.simdEulerAngles = SIMD3<Float>(.pi * 0.5, 0, 0)
        pickRoot.addChildNode(coreNode)

        let threadHalo = SCNCylinder(radius: 0.098, height: model == nil ? 2.12 : 1.82)
        threadHalo.materials = [ptfeHaloMat]
        let haloCylNode = SCNNode(geometry: threadHalo)
        haloCylNode.simdEulerAngles = SIMD3<Float>(.pi * 0.5, 0, 0)
        pickRoot.addChildNode(haloCylNode)

        // Subtle glowing interdental contact ring right where the taut string hugs the tooth wall
        let gapHalo = SCNTorus(ringRadius: 0.34, pipeRadius: 0.032)
        gapHalo.ringSegmentCount = 28
        gapHalo.materials = [makeUnlitGlowMaterial(hex: 0x2DD4BF, opacity: 0.80, additive: true)]
        let gapHaloNode = SCNNode(geometry: gapHalo)
        gapHaloNode.simdEulerAngles = SIMD3<Float>(0, 0, .pi * 0.5)
        pickRoot.addChildNode(gapHaloNode)

        if let model {
            pickRoot.addChildNode(SCNNode(geometry: model))
            return pickRoot
        }

        // 2. Twin molded inner (z = -1.08) & outer (z = +1.08) fork horns rising cleanly past tooth cusps
        for sideZ: Float in [-1.08, 1.08] {
            let prongTip = SCNSphere(radius: 0.088)
            prongTip.segmentCount = 14
            prongTip.materials = [cyanGripMat]
            let tipNode = SCNNode(geometry: prongTip)
            tipNode.simdScale = SIMD3<Float>(0.65, 1.0, 1.0)
            tipNode.simdPosition = SIMD3<Float>(0, 0, sideZ)
            pickRoot.addChildNode(tipNode)

            // Tapered horn: narrow (0.075) at floss tip (y=0), wider (0.17) where it joins the U-bow (y=1.54)
            let horn = SCNCone(topRadius: 0.168, bottomRadius: 0.074, height: 1.54)
            horn.radialSegmentCount = 16
            horn.materials = [mintPolymerMat]
            let hornNode = SCNNode(geometry: horn)
            hornNode.simdScale = SIMD3<Float>(0.58, 1.0, 1.08)
            hornNode.simdPosition = SIMD3<Float>(0, 0.77, sideZ)
            hornNode.simdEulerAngles = SIMD3<Float>(sideZ < 0 ? 0.04 : -0.04, 0, 0)
            pickRoot.addChildNode(hornNode)
        }

        // 3. Arched U-Bow spine bridging z = -1.08 ... +1.08 cleanly above/below the biting cusps
        let bowSegments = 6
        let up = SIMD3<Float>(0, 1, 0)
        for i in 0..<bowSegments {
            let f0 = Float(i) / Float(bowSegments)
            let f1 = Float(i + 1) / Float(bowSegments)
            let z0 = -1.08 + f0 * 2.16
            let z1 = -1.08 + f1 * 2.16
            let y0: Float = 1.50 + sin(f0 * .pi) * 0.22
            let y1: Float = 1.50 + sin(f1 * .pi) * 0.22
            let p0 = SIMD3<Float>(0, y0, z0)
            let p1 = SIMD3<Float>(0, y1, z1)
            let seg = p1 - p0
            let len = max(0.05, simd_length(seg))
            let dir = seg / len

            let bowCap = SCNCapsule(capRadius: 0.165, height: CGFloat(len + 0.30))
            bowCap.materials = [mintPolymerMat]
            let bNode = SCNNode(geometry: bowCap)
            bNode.simdPosition = (p0 + p1) * 0.5
            if abs(simd_dot(up, dir)) < 0.999 {
                bNode.simdOrientation = simd_quatf(from: up, to: dir)
            }
            bNode.simdScale = SIMD3<Float>(0.58, 1.0, 1.0)
            pickRoot.addChildNode(bNode)
        }

        // 4. Flat-molded ergonomic Thumb-Pinch Pad + Handle extending outward along +Z (out through open lips)
        let pinchPad = SCNCapsule(capRadius: 0.34, height: 1.55)
        pinchPad.materials = [mintPolymerMat]
        let pinchNode = SCNNode(geometry: pinchPad)
        pinchNode.simdEulerAngles = SIMD3<Float>(.pi * 0.5, 0, 0)
        pinchNode.simdScale = SIMD3<Float>(0.34, 1.0, 1.0)
        pinchNode.simdPosition = SIMD3<Float>(0, 1.50, 1.98)
        pickRoot.addChildNode(pinchNode)

        // 3 raised glowing tactile grip ribs + 24k gold collar accent on the thumb-pinch pad
        for rIdx in 0..<3 {
            let rib = SCNCapsule(capRadius: 0.036, height: 0.44)
            rib.materials = [rIdx == 1 ? goldAccentMat : cyanGripMat]
            let rNode = SCNNode(geometry: rib)
            rNode.simdScale = SIMD3<Float>(3.6, 1.0, 1.0)
            rNode.simdPosition = SIMD3<Float>(0, 1.50, 1.72 + Float(rIdx) * 0.26)
            pickRoot.addChildNode(rNode)
        }

        let handleStem = SCNCapsule(capRadius: 0.21, height: 2.35)
        handleStem.materials = [mintPolymerMat]
        let stemNode = SCNNode(geometry: handleStem)
        stemNode.simdEulerAngles = SIMD3<Float>(.pi * 0.5, 0, 0)
        stemNode.simdScale = SIMD3<Float>(0.42, 1.0, 1.0)
        stemNode.simdPosition = SIMD3<Float>(0, 1.48, 3.55)
        pickRoot.addChildNode(stemNode)

        // 5. Signature curved interdental pick tail at the far end of the handle
        let tailPick = SCNCone(topRadius: 0.022, bottomRadius: 0.115, height: 1.08)
        tailPick.radialSegmentCount = 14
        tailPick.materials = [cyanGripMat]
        let tailNode = SCNNode(geometry: tailPick)
        tailNode.simdPosition = SIMD3<Float>(0, 1.66, 5.02)
        tailNode.simdEulerAngles = SIMD3<Float>(1.18, 0, 0)
        pickRoot.addChildNode(tailNode)

        return pickRoot
    }

    private static func buildScallopedGingivaCollarGeometry(
        table: ArchTable,
        spans: [(s0: Double, s1: Double, halfD: Double)],
        contacts: [Double],
        invertVertically: Bool = false
    ) -> SCNGeometry {
        let along = 200
        enum ProfileKey { case base, mid, crestOuter, crest, inner }
        let profile: [(Double, ProfileKey)] = [
            (2.35, .base),
            (2.00, .mid),
            (1.42, .crestOuter),
            (1.06, .crest),
            (0.70, .inner),
            (0.00, .inner),
            (-0.70, .inner),
            (-1.06, .crest),
            (-1.42, .crestOuter),
            (-2.00, .mid),
            (-2.35, .base)
        ]
        let rows = profile.count
        let extra = 1.6
        let sStart = -extra
        let sEnd = table.total + extra

        let vertCount = (along + 1) * rows
        var positions = [Float](repeating: 0, count: vertCount * 3)
        var uvs = [Float](repeating: 0, count: vertCount * 2)
        var colors = [Float](repeating: 0, count: vertCount * 4)

        for a in 0...along {
            let uFrac = Double(a) / Double(along)
            let s = sStart + (sEnd - sStart) * uFrac
            let sClamped = min(table.total, max(0.0, s))
            let t = tAtArcLength(table, sClamped)
            let ap = archPoint(t)
            let nx = -ap.tz
            let nz = ap.tx

            var neckD = 0.9
            var zenith = 0.0
            var rootU = 0.0
            // A column in the gap between two teeth takes the nearer one: left unclaimed, it stood out as a fin.
            for (i, sp) in spans.enumerated() where sClamped >= sp.s0 - 0.0076 && sClamped <= sp.s1 + 0.0076 {
                rootU = min(1.0, max(0.0, (sClamped - sp.s0) / max(1e-6, sp.s1 - sp.s0)))
                // eased from tooth to tooth, so the ridge's edge has no steps
                let beside = i + (rootU < 0.5 ? -1 : 1)
                let next = spans.indices.contains(beside) ? spans[beside] : sp
                let away = simd_smoothstep(0.0, 1.0, abs(rootU - 0.5))
                neckD = (sp.halfD + (next.halfD - sp.halfD) * away) * 0.78
                zenith = sin(.pi * rootU)
                break
            }

            var papilla = 0.0
            for cs in contacts {
                let d = (sClamped - cs) / 0.32
                papilla = max(papilla, exp(-d * d))
            }

            // Behind the last molars the ridge runs on along the arch and rounds off to a closed end.
            let past = s < 0 ? s : max(0, s - table.total)
            let endShare = min(1.0, abs(past) / extra)
            let endFade = sqrt(max(0.0, 1.0 - endShare * endShare))
            let px = ap.x + ap.tx * past
            let pz = ap.z + ap.tz * past
            let crestY = 0.66 + 0.50 * papilla - 0.08 * zenith

            for r in 0..<rows {
                let (factor, key) = profile[r]
                let rootOut = (key == .mid) ? (1.0 + 0.07 * sin(.pi * rootU)) : 1.0
                let off = factor * neckD * endFade * rootOut

                var y: Double
                var ao: Float = 0.95
                var marginal: Float = 0.0
                switch key {
                case .base:
                    y = -0.55
                    ao = 0.78
                case .mid:
                    y = 0.05 + 0.10 * papilla
                    let rootBulge = 0.5 + 0.5 * sin(.pi * rootU)
                    y += 0.07 * rootBulge * endFade - 0.03 * papilla
                case .crestOuter:
                    y = crestY - 0.32
                    marginal = 0.45
                case .crest:
                    y = crestY
                    marginal = 1.0
                case .inner:
                    y = crestY - 0.06
                    ao = 0.48
                    marginal = 1.0
                }
                y = -0.55 + (y + 0.55) * endFade

                let idx = a * rows + r
                positions[idx * 3] = Float(px + nx * off)
                positions[idx * 3 + 1] = invertVertically ? (CompanionArchNodes.upperMirrorY - Float(y)) : Float(y)
                positions[idx * 3 + 2] = Float(pz + nz * off)

                uvs[idx * 2] = Float(uFrac)
                uvs[idx * 2 + 1] = Float(r) / Float(rows - 1)

                colors[idx * 4] = ao
                colors[idx * 4 + 1] = marginal
                colors[idx * 4 + 2] = invertVertically ? 1.0 : 0.0 // which jaw, for `jawShade`
                colors[idx * 4 + 3] = 0.0 // < 0.95 sentinel
            }
        }

        // Outward CCW winding (reversed when mirrored vertically for Upper Maxillary Gingiva!)
        var indices = [UInt32]()
        indices.reserveCapacity(along * (rows - 1) * 6)
        for a in 0..<along {
            for r in 0..<(rows - 1) {
                let i0 = UInt32(a * rows + r)
                let i1 = i0 + 1
                let i2 = i0 + UInt32(rows)
                let i3 = i2 + 1
                if invertVertically {
                    indices.append(contentsOf: [i0, i1, i2, i1, i3, i2])
                } else {
                    indices.append(contentsOf: [i0, i2, i1, i1, i2, i3])
                }
            }
        }

        let normals = computeSmoothNormals(positions: positions, indices: indices)
        return makeSCNGeometry(positions: positions, normals: normals, uvs: uvs, colors: colors, indices: indices)
    }

    // MARK: - 3. Cosmic Backdrop, Orbital Earth, City Beacons & Mohs Specimens

    public static func buildCosmicBackdropNodes(
        cities: [HostCityDef] = defaultHostCities,
        earthMaterial: SCNMaterial? = nil,
        atmosphereMaterial: SCNMaterial? = nil
    ) -> CosmicBackdropNodes {
        let rootNode = SCNNode()
        rootNode.name = "CosmicBackdropRoot"
        rootNode.simdPosition = SIMD3<Float>(
            Float(GameConfig.earthBackdropPos.x),
            Float(GameConfig.earthBackdropPos.y),
            Float(GameConfig.earthBackdropPos.z)
        )

        // 1. 340-Star Golden-Angle Spherical Starfield (1 Point Primitive Draw Call)
        let starfieldNode = buildStarfieldNode(starCount: 340)
        rootNode.addChildNode(starfieldNode)

        // 2. 3D Orbital Earth Globe + Rayleigh Atmosphere Halo + 5 Host City Beacons
        let earthPivotNode = SCNNode()
        earthPivotNode.name = "EarthPivot"
        rootNode.addChildNode(earthPivotNode)

        let earthRadius = CGFloat(GameConfig.earthBackdropRadius)
        let resolvedEarthMat = earthMaterial ?? EnamelShaders.makeEarthGlobeMaterial()
        let earthSphere = SCNSphere(radius: earthRadius)
        earthSphere.segmentCount = 56
        earthSphere.materials = [resolvedEarthMat]
        let earthGlobeNode = SCNNode(geometry: earthSphere)
        earthGlobeNode.name = "OrbitalEarthGlobe"
        earthPivotNode.addChildNode(earthGlobeNode)

        let resolvedAtmoMat = atmosphereMaterial ?? EnamelShaders.makeAtmosphereHaloMaterial()
        let atmoSphere = SCNSphere(radius: earthRadius * 1.075)
        atmoSphere.segmentCount = 48
        atmoSphere.materials = [resolvedAtmoMat]
        let atmosphereHaloNode = SCNNode(geometry: atmoSphere)
        atmosphereHaloNode.name = "OrbitalAtmosphereHalo"
        atmosphereHaloNode.renderingOrder = 10
        earthPivotNode.addChildNode(atmosphereHaloNode)

        var cityBeaconNodes: [String: SCNNode] = [:]
        let rFloat = Float(GameConfig.earthBackdropRadius)

        for city in cities where !city.isOrbital {
            let accentHex = RenderBridge.parseHex(city.hostAccentHex)
            let dir = latLonToUnitSIMD3(lat: city.lat, lon: city.lon)

            let pinRoot = SCNNode()
            pinRoot.name = "city_pin_\(city.id)"
            pinRoot.simdPosition = dir * (rFloat + 0.36)

            IntroArt.pin(accentHex).forEach(pinRoot.addChildNode)
            pinRoot.simdOrientation = simd_quatf(from: SIMD3<Float>(0, 1, 0), to: dir)

            earthPivotNode.addChildNode(pinRoot)
            cityBeaconNodes[city.id] = pinRoot
        }

        // Orbital LEO Ring + Station Aurora Micro-Satellite (408 km LEO)
        let leoRadius = rFloat + 2.6
        let leoTorus = SCNTorus(ringRadius: CGFloat(leoRadius), pipeRadius: 0.09)
        leoTorus.ringSegmentCount = 192
        leoTorus.pipeSegmentCount = 10
        leoTorus.materials = [makeUnlitGlowMaterial(hex: 0x34D399, opacity: 0.48, additive: true)]
        let leoRingNode = SCNNode(geometry: leoTorus)
        // SCNTorus lies in XZ plane; tilt to match orbital inclination
        leoRingNode.simdEulerAngles = SIMD3<Float>(.pi * 0.36, 0.25, 0)
        earthPivotNode.addChildNode(leoRingNode)

        let stationOrbitPivotNode = SCNNode()
        stationOrbitPivotNode.name = "StationAuroraOrbitPivot"
        stationOrbitPivotNode.simdEulerAngles = SIMD3<Float>(.pi * 0.36 - .pi * 0.5, 0.25, 0)
        earthPivotNode.addChildNode(stationOrbitPivotNode)

        let stationAuroraNode = buildStationAuroraMicroSatelliteNode()
        stationAuroraNode.name = "city_pin_orbit_aurora"
        stationAuroraNode.simdPosition = SIMD3<Float>(leoRadius, 0, 0)
        stationOrbitPivotNode.addChildNode(stationAuroraNode)
        cityBeaconNodes["orbit_aurora"] = stationAuroraNode
        if let vault = cities.first(where: { $0.id == "prism_vault" }) {
            let pin = SCNNode()
            pin.name = "city_pin_prism_vault"
            pin.simdPosition = SIMD3<Float>(-leoRadius, 0, 0)
            IntroArt.pin(RenderBridge.parseHex(vault.hostAccentHex)).forEach(pin.addChildNode)
            pin.simdEulerAngles.z = .pi / 2
            stationOrbitPivotNode.addChildNode(pin)
            cityBeaconNodes[vault.id] = pin
        }

        // 3. Cosmic Intro Showcase (World 32, 148, 16)
        let cosmicShowcaseNode = SCNNode()
        cosmicShowcaseNode.name = "CosmicShowcase"
        cosmicShowcaseNode.simdPosition = SIMD3<Float>(0, 38.0, 0)
        cosmicShowcaseNode.isHidden = true
        rootNode.addChildNode(cosmicShowcaseNode)

        let introCrystal = IntroCrystal()
        cosmicShowcaseNode.addChildNode(introCrystal.backdropNode)
        cosmicShowcaseNode.addChildNode(introCrystal.crystalNode)
        cosmicShowcaseNode.addChildNode(introCrystal.orbitNode)

        // Mohs Scale Hardness Specimens Lineup (5 interactive benchmark pillars + Talc/Gypsum/Calcite/Fluorite mineral accents)
        let (mohsLineupNode, mohsSpecNodes, mohsCompNodes, mohsRingNode, mohsDescs) = buildMohsSpecimensLineup()
        cosmicShowcaseNode.addChildNode(mohsLineupNode)
        IntroArt.dress(mohsSpecNodes)
        mohsCompNodes.forEach { $0.isHidden = true }

        let backdrop = CosmicBackdropNodes(
            rootNode: rootNode,
            starfieldNode: starfieldNode,
            earthPivotNode: earthPivotNode,
            earthGlobeNode: earthGlobeNode,
            earthGlobeMaterial: resolvedEarthMat,
            atmosphereHaloNode: atmosphereHaloNode,
            cityBeaconNodes: cityBeaconNodes,
            stationOrbitPivotNode: stationOrbitPivotNode,
            stationAuroraNode: stationAuroraNode,
            cosmicShowcaseNode: cosmicShowcaseNode,
            introCrystal: introCrystal,
            mohsLineupNode: mohsLineupNode,
            mohsSpecimenNodes: mohsSpecNodes,
            mohsCompanionMineralNodes: mohsCompNodes,
            mohsSelectionRingNode: mohsRingNode,
            mohsDescriptors: mohsDescs,
            cities: cities
        )
        backdrop.selectMohsSpecimen(2)
        return backdrop
    }

    /// The sky: round stars, a few larger and many faint, in groups that twinkle apart
    /// (`CosmicBackdropNodes.update` sets each group's opacity).
    private static func buildStarfieldNode(starCount: Int) -> SCNNode {
        let groups = 4
        let root = SCNNode()
        root.name = "CosmicStarfield"
        let mat = SCNMaterial()
        mat.lightingModel = .constant
        mat.diffuse.contents = PlatformColor.white
        mat.writesToDepthBuffer = false
        mat.isDoubleSided = true
        mat.shaderModifiers = [.geometry: starCornerModifierMSL, .fragment: starRoundModifierMSL]

        for group in 0..<groups {
            var positions: [SCNVector3] = []
            var corners: [CGPoint] = []
            var radii: [CGPoint] = []
            var colors: [Float] = []
            var indices: [UInt32] = []
            for i in stride(from: group, to: starCount, by: groups) {
                let r = Float(95 + (i % 7) * 14)
                let dir = SIMD3<Float>(AppFeel.starDirection(i))
                let at = SIMD3<Float>(dir.x * r, dir.y * r * 0.75 + 10.0, dir.z * r)

                // the radius in screen pixels (as the square points it replaces), and how bright
                let radius: CGFloat
                let light: Float
                switch AppFeel.starSize(i) {
                case .bright: (radius, light) = (5.7, 1.0)
                case .middle: (radius, light) = (3.5, 0.82)
                case .faint: (radius, light) = (2.5, 0.52)
                }
                let tint = i % 3
                let rgb = SIMD3<Float>(tint == 0 ? 0.85 : (tint == 1 ? 1.0 : 0.75), tint == 0 ? 0.94 : (tint == 1 ? 0.92 : 0.88), 1.0)
                let base = UInt32(positions.count)
                for (x, y) in [(-1, -1), (1, -1), (1, 1), (-1, 1)] {
                    positions.append(RenderBridge.scnVec3(at))
                    corners.append(CGPoint(x: x, y: y))
                    radii.append(CGPoint(x: radius, y: 0))
                    colors += [rgb.x * light, rgb.y * light, rgb.z * light, 1]
                }
                indices += [base, base + 1, base + 2, base, base + 2, base + 3]
            }
            let colSrc = SCNGeometrySource(
                data: colors.withUnsafeBufferPointer { Data(buffer: $0) }, semantic: .color, vectorCount: positions.count,
                usesFloatComponents: true, componentsPerVector: 4, bytesPerComponent: 4,
                dataOffset: 0, dataStride: 16
            )
            let geo = SCNGeometry(
                sources: [SCNGeometrySource(vertices: positions), SCNGeometrySource(textureCoordinates: corners),
                          SCNGeometrySource(textureCoordinates: radii), colSrc],
                elements: [SCNGeometryElement(indices: indices, primitiveType: .triangles)]
            )
            geo.materials = [mat]
            let node = SCNNode(geometry: geo)
            node.castsShadow = false
            root.addChildNode(node)
        }
        return root
    }

    /// Opens each star's four corners (all at its centre) into a small square facing the camera,
    /// its radius a count of screen pixels.
    static let starCornerModifierMSL = """
    #pragma varyings
    float2 starCorner;
    #pragma body
    out.starCorner = _geometry.texcoords[0];
    float4 seen = scn_node.modelViewTransform * float4(_geometry.position.xyz, 1.0);
    seen.xy += _geometry.texcoords[0] * _geometry.texcoords[1].x * 2.0 * scn_frame.inverseResolution.y * max(0.0, -seen.z) / scn_frame.projectionTransform[1].y;
    float3x3 turn = float3x3(scn_node.modelViewTransform[0].xyz, scn_node.modelViewTransform[1].xyz, scn_node.modelViewTransform[2].xyz);
    float3 shift = seen.xyz - scn_node.modelViewTransform[3].xyz;
    float3 size2 = float3(length_squared(turn[0]), length_squared(turn[1]), length_squared(turn[2]));
    _geometry.position.xyz = (transpose(turn) * shift) / size2;
    """

    /// A round star with a soft edge.
    static let starRoundModifierMSL = """
    #pragma transparent
    #pragma body
    float cover = 1.0 - smoothstep(0.45, 1.0, length(in.starCorner));
    _output.color *= cover;
    """

    private static func buildStationAuroraMicroSatelliteNode() -> SCNNode {
        let root = SCNNode()
        let bodyGeo = makeOctahedronGeometry(radius: 0.72)
        bodyGeo.materials = [makeGlossyPropMaterial(hex: 0x6EE7B7, emissionHex: 0x34D399, roughness: 0.18, metalness: 0.45)]
        root.addChildNode(SCNNode(geometry: bodyGeo))

        let panelMat = makeGlossyPropMaterial(hex: 0x0EA5E9, emissionHex: 0x0284C7, roughness: 0.15, metalness: 0.65)
        for side: Float in [-1, 1] {
            let panel = SCNBox(width: 1.05, height: 0.05, length: 0.42, chamferRadius: 0.02)
            panel.materials = [panelMat]
            let pNode = SCNNode(geometry: panel)
            pNode.simdPosition = SIMD3<Float>(0, 0, side * 0.95)
            root.addChildNode(pNode)
        }
        return root
    }

    private static func buildMohsSpecimensLineup() -> (
        root: SCNNode,
        specimens: [SCNNode],
        companions: [SCNNode],
        ring: SCNNode,
        descriptors: [MohsSpecimenDescriptor]
    ) {
        let lineupRoot = SCNNode()
        lineupRoot.name = "MohsLineupGroup"

        let descriptors: [MohsSpecimenDescriptor] = [
            MohsSpecimenDescriptor(index: 0, name: "Gold Nugget (2.5) / Talc (1)", mohsLabel: "Mohs 1–2.5", accentHex: 0xFBBF24, localCenter: SIMD3<Float>(-5.0, -3.7, 2.2)),
            MohsSpecimenDescriptor(index: 1, name: "Forged Iron (4.0) / Fluorite (4)", mohsLabel: "Mohs 4.0", accentHex: 0xCBD5E1, localCenter: SIMD3<Float>(-2.5, -3.7, 2.2)),
            MohsSpecimenDescriptor(index: 2, name: "Hydroxyapatite Enamel (5.0)", mohsLabel: "Mohs 5.0", accentHex: 0x5EEAD4, localCenter: SIMD3<Float>(0.0, -3.7, 2.2)),
            MohsSpecimenDescriptor(index: 3, name: "Quartz Crystal (7.0)", mohsLabel: "Mohs 7.0", accentHex: 0xC4B5FD, localCenter: SIMD3<Float>(2.5, -3.7, 2.2)),
            MohsSpecimenDescriptor(index: 4, name: "Brilliant Diamond (10.0)", mohsLabel: "Mohs 10.0", accentHex: 0x67E8F9, localCenter: SIMD3<Float>(5.0, -3.7, 2.2))
        ]

        var specNodes: [SCNNode] = []

        // 0: Lumpy 24k Gold Nugget (Mohs 2.5)
        let goldNode = SCNNode()
        goldNode.name = "mohs_0"
        let goldGeo = makeLumpyNuggetGeometry(radius: 0.62)
        goldGeo.materials = [makeGlossyPropMaterial(hex: 0xFBBF24, emissionHex: 0xD97706, roughness: 0.18, metalness: 0.88)]
        goldNode.addChildNode(SCNNode(geometry: goldGeo))
        goldNode.simdPosition = descriptors[0].localCenter
        lineupRoot.addChildNode(goldNode)
        specNodes.append(goldNode)

        // 1: Chunky Hex-Head Forged Iron Bolt (Mohs 4.0)
        let ironNode = SCNNode()
        ironNode.name = "mohs_1"
        let ironMat = makeGlossyPropMaterial(hex: 0xD6DDE6, emissionHex: 0x475569, roughness: 0.28, metalness: 0.82)
        let hexHead = makeHexagonalPrismGeometry(radius: 0.44, height: 0.26)
        hexHead.materials = [ironMat]
        let headN = SCNNode(geometry: hexHead)
        headN.simdPosition = SIMD3<Float>(0, 0.36, 0)
        ironNode.addChildNode(headN)
        let shank = SCNCylinder(radius: 0.20, height: 0.88)
        shank.radialSegmentCount = 14
        shank.materials = [ironMat]
        let shankN = SCNNode(geometry: shank)
        shankN.simdPosition = SIMD3<Float>(0, -0.18, 0)
        ironNode.addChildNode(shankN)
        ironNode.simdPosition = descriptors[1].localCenter
        lineupRoot.addChildNode(ironNode)
        specNodes.append(ironNode)

        // 2: Sculpted 4-Cusp Hydroxyapatite Enamel Molar + Bifurcated Anatomical Roots (Mohs 5.0!)
        let enamelSpecNode = SCNNode()
        enamelSpecNode.name = "mohs_2"
        let molarCrown = sculptCrownGeometry(kind: .molar, width: 1.08, height: 0.88, depth: 1.12, segments: 28)
        molarCrown.materials = [makeGlossyPropMaterial(hex: 0xF0F9FF, emissionHex: 0x38BDF8, roughness: 0.06, metalness: 0.05)]
        let crownN = SCNNode(geometry: molarCrown)
        crownN.simdPosition = SIMD3<Float>(0, 0.26, 0)
        enamelSpecNode.addChildNode(crownN)

        let cementumMat = makeGlossyPropMaterial(hex: 0xE7CA9E, emissionHex: 0x92400E, roughness: 0.36, metalness: 0.02)
        let rootTrunk = SCNCone(topRadius: 0.38, bottomRadius: 0.30, height: 0.22)
        rootTrunk.materials = [cementumMat]
        let trunkN = SCNNode(geometry: rootTrunk)
        trunkN.simdPosition = SIMD3<Float>(0, -0.14, 0)
        enamelSpecNode.addChildNode(trunkN)

        for side: Float in [-1, 1] {
            let prong = SCNCone(topRadius: 0.145, bottomRadius: 0.055, height: 0.48)
            prong.materials = [cementumMat]
            let prongN = SCNNode(geometry: prong)
            prongN.simdPosition = SIMD3<Float>(side * 0.22, -0.40, 0)
            prongN.simdEulerAngles = SIMD3<Float>(0, 0, side * 0.16)
            enamelSpecNode.addChildNode(prongN)
        }
        enamelSpecNode.simdPosition = descriptors[2].localCenter
        lineupRoot.addChildNode(enamelSpecNode)
        specNodes.append(enamelSpecNode)

        // 3: Hexagonal Twin Quartz Prism + Pyramidal Terminations (Mohs 7.0)
        let quartzNode = SCNNode()
        quartzNode.name = "mohs_3"
        let quartzMat = makeGlossyPropMaterial(hex: 0xDDD6FE, emissionHex: 0x8B5CF6, roughness: 0.06, opacity: 0.88)
        let qPrism = makeHexagonalPrismGeometry(radius: 0.30, height: 0.88)
        qPrism.materials = [quartzMat]
        quartzNode.addChildNode(SCNNode(geometry: qPrism))
        let qCap = SCNCone(topRadius: 0, bottomRadius: 0.30, height: 0.42)
        qCap.radialSegmentCount = 6
        qCap.materials = [quartzMat]
        let qCapN = SCNNode(geometry: qCap)
        qCapN.simdPosition = SIMD3<Float>(0, 0.65, 0)
        quartzNode.addChildNode(qCapN)

        let twinPivot = SCNNode()
        twinPivot.simdPosition = SIMD3<Float>(0.30, -0.14, 0.12)
        twinPivot.simdEulerAngles = SIMD3<Float>(0, 0, -0.48)
        let tPrism = makeHexagonalPrismGeometry(radius: 0.15, height: 0.48)
        tPrism.materials = [quartzMat]
        twinPivot.addChildNode(SCNNode(geometry: tPrism))
        let tCap = SCNCone(topRadius: 0, bottomRadius: 0.15, height: 0.24)
        tCap.radialSegmentCount = 6
        tCap.materials = [quartzMat]
        let tCapN = SCNNode(geometry: tCap)
        tCapN.simdPosition = SIMD3<Float>(0, 0.36, 0)
        twinPivot.addChildNode(tCapN)
        quartzNode.addChildNode(twinPivot)
        quartzNode.simdPosition = descriptors[3].localCenter
        lineupRoot.addChildNode(quartzNode)
        specNodes.append(quartzNode)

        // 4: Round Brilliant-Cut Diamond (Mohs 10.0)
        let diamondNode = SCNNode()
        diamondNode.name = "mohs_4"
        let diaMat = makeGlossyPropMaterial(hex: 0xA5F3FC, emissionHex: 0x38BDF8, roughness: 0.03, metalness: 0.15, opacity: 0.90)
        let crownCut = SCNCone(topRadius: 0.36, bottomRadius: 0.62, height: 0.24)
        crownCut.radialSegmentCount = 8
        crownCut.materials = [diaMat]
        let ccN = SCNNode(geometry: crownCut)
        ccN.simdPosition = SIMD3<Float>(0, 0.20, 0)
        diamondNode.addChildNode(ccN)
        let pavilion = SCNCone(topRadius: 0.62, bottomRadius: 0.0, height: 0.66)
        pavilion.radialSegmentCount = 8
        pavilion.materials = [diaMat]
        let pavN = SCNNode(geometry: pavilion)
        pavN.simdPosition = SIMD3<Float>(0, -0.25, 0)
        diamondNode.addChildNode(pavN)
        diamondNode.simdPosition = descriptors[4].localCenter
        lineupRoot.addChildNode(diamondNode)
        specNodes.append(diamondNode)

        // Companion Mineral Reference Crystals (Talc 1, Gypsum 2, Calcite 3, Fluorite 4 octahedron)
        var compNodes: [SCNNode] = []
        let mineralSpecs: [(name: String, hex: UInt32, pos: SIMD3<Float>)] = [
            ("mohs_ref_talc_1", 0xD1FAE5, SIMD3<Float>(-4.2, -4.55, 0.85)),
            ("mohs_ref_gypsum_2", 0xFEF3C7, SIMD3<Float>(-1.6, -4.55, 0.85)),
            ("mohs_ref_calcite_3", 0xFDE68A, SIMD3<Float>(1.6, -4.55, 0.85)),
            ("mohs_ref_fluorite_4", 0xA78BFA, SIMD3<Float>(4.2, -4.55, 0.85))
        ]
        for (idx, ms) in mineralSpecs.enumerated() {
            let mGeo: SCNGeometry
            if idx == 3 {
                mGeo = makeOctahedronGeometry(radius: 0.28) // Classic octahedral Fluorite 4!
            } else if idx == 2 {
                let box = SCNBox(width: 0.36, height: 0.32, length: 0.34, chamferRadius: 0.02) // Rhombohedral Calcite 3
                mGeo = box
            } else {
                mGeo = makeHexagonalPrismGeometry(radius: 0.22, height: idx == 1 ? 0.44 : 0.18) // Tabular Talc 1 / Selenite Gypsum 2
            }
            mGeo.materials = [makeGlossyPropMaterial(hex: ms.hex, emissionHex: ms.hex, roughness: 0.16, opacity: 0.84)]
            let mNode = SCNNode(geometry: mGeo)
            mNode.name = ms.name
            mNode.simdPosition = ms.pos
            mNode.simdEulerAngles = SIMD3<Float>(0.22, Float(idx) * 0.7, 0.18)
            lineupRoot.addChildNode(mNode)
            compNodes.append(mNode)
        }

        // Glowing Selection Pedestal Ring
        let selTorus = SCNTorus(ringRadius: 0.95, pipeRadius: 0.06)
        selTorus.ringSegmentCount = 48
        selTorus.pipeSegmentCount = 10
        selTorus.materials = [makeUnlitGlowMaterial(hex: 0x5EEAD4, opacity: 0.90, additive: true)]
        let selRingNode = SCNNode(geometry: selTorus)
        selRingNode.name = "MohsSelectionRing"
        lineupRoot.addChildNode(selRingNode)

        return (lineupRoot, specNodes, compNodes, selRingNode, descriptors)
    }

    // MARK: - 4. Plaque City Cartridge Stage Builder

    private static func computeToothSeamsX(_ cartridge: WorldCartridge) -> [Double] {
        ToothSeams.seamsX(cartridge)
    }

    public static func buildCartridgeStageNodes(
        cartridge: WorldCartridge,
        enamelMaterial: SCNMaterial,
        gingivaMaterial: SCNMaterial? = nil,
        landmarkColors: LandmarkPaletteColors? = nil
    ) -> CartridgeStageNodes {
        let rootNode = SCNNode()
        rootNode.name = "CartridgeStage_\(cartridge.id)"

        let colors = landmarkColors ?? LandmarkPaletteColors.resolve(for: cartridge.palette)
        let resolvedGumMat = gingivaMaterial ?? EnamelShaders.makeGingivaMaterial(gingivaHex: cartridge.palette.gingivaHex)

        // 1. Continuous Heightfield Enamel Terrain Mesh (World XZ UVs in 0..1!)
        let terrainGeo = buildCartridgeEnamelTerrainGeometry(cartridge: cartridge)
        terrainGeo.materials = [enamelMaterial]
        let terrainNode = SCNNode(geometry: terrainGeo)
        terrainNode.name = "EnamelTerrainMesh"
        rootNode.addChildNode(terrainNode)

        // 2. Sculpted Interdental Contact Ridges along wallBoxes + alley walls
        let allWalls = cartridge.wallBoxes + buildAlleyWalls(cartridge: cartridge)
        var contactRidgesNode: SCNNode?
        if !allWalls.isEmpty {
            let ridgesGeo = ToothModelLibrary.stageCrowns(cartridge) ?? buildMergedContactRidgesGeometry(cartridge: cartridge, walls: allWalls)
            ridgesGeo.materials = [enamelMaterial]
            let rNode = SCNNode(geometry: ridgesGeo)
            rNode.name = "InterdentalContactRidges"
            rootNode.addChildNode(rNode)
            contactRidgesNode = rNode
        }

        // 3. Surrounding Scalloped Coral Gingiva Bed
        let gumGeo = buildCartridgeGingivaBedGeometry(cartridge: cartridge)
        gumGeo.materials = [resolvedGumMat]
        let gumNode = SCNNode(geometry: gumGeo)
        gumNode.name = "CartridgeGingivaBed"
        rootNode.addChildNode(gumNode)

        // 4. Saliva Spring Fountains
        var salivaSpringNodes: [SCNNode] = []
        let springMat = makeGlossyPropMaterial(hex: colors.springHex, emissionHex: colors.springHex, roughness: 0.14)
        let bubbleCoreMat = makeUnlitGlowMaterial(hex: 0x67E8F9, opacity: 0.78, additive: true)
        for (idx, pos) in cartridge.salivaSprings.enumerated() {
            // Everything wide on the hills stands at the highest ground under it (owner, 2026-12-18).
            let y = Float(groundUnder(cartridge: cartridge, x: pos.x, z: pos.z, radius: 0.99))
            let sRoot = SCNNode()
            sRoot.name = "saliva_spring_\(idx)"
            sRoot.simdPosition = SIMD3<Float>(Float(pos.x), y + 0.14, Float(pos.z))

            let torus = SCNTorus(ringRadius: 0.85, pipeRadius: 0.14)
            torus.ringSegmentCount = 28
            torus.pipeSegmentCount = 12
            torus.materials = [springMat]
            sRoot.addChildNode(SCNNode(geometry: torus))

            let core = SCNSphere(radius: 0.34)
            core.segmentCount = 14
            core.materials = [bubbleCoreMat]
            let cNode = SCNNode(geometry: core)
            cNode.name = "spring_core"
            cNode.simdPosition = SIMD3<Float>(0, 0.22, 0)
            sRoot.addChildNode(cNode)

            rootNode.addChildNode(sRoot)
            salivaSpringNodes.append(sRoot)
        }

        // 5. Commensal Colony Ring Beacons (S. sanguinis)
        // The cut stone is just 48 triangles. Keep it for HYDRA-II even when the
        // larger sprite pack and the high-detail bridge strands are off.
        let journey = WorldRegistry.bonusWorldIds.contains(cartridge.id)
        let gems = !SpriteModels.testUseOld && (SpriteModels.useModels || journey)
        let discovery = journey ? HostsAndHistory.host(forWorldId: cartridge.id).map { RenderBridge.parseHex($0.hostAccentHex) } : nil
        let flower = SpriteModels.colonyHalo(lift: 0.18, tintHex: colors.colonyRestoredHex, discovery: discovery)
        var commensalSiteNodes: [String: SCNNode] = [:]
        for spawn in cartridge.commensalSiteSpawns {
            let y = Float(groundUnder(cartridge: cartridge, x: spawn.pos.x, z: spawn.pos.z, radius: 1.05))
            let siteRoot = SCNNode()
            siteRoot.name = "commensal_site_\(spawn.id)"
            siteRoot.simdPosition = SIMD3<Float>(Float(spawn.pos.x), y + 0.52, Float(spawn.pos.z))

            if gems {
                let gem = SCNNode(geometry: SpriteModels.cutStone(radius: 0.66, hex: colors.colonyBeaconHex))
                gem.name = "colony_core"
                gem.simdPosition = SIMD3<Float>(0, -0.14, 0)
                gem.castsShadow = false
                siteRoot.addChildNode(gem)
            } else {
                let oct = makeOctahedronGeometry(radius: 0.56)
                oct.materials = [makeGlossyPropMaterial(hex: colors.colonyBeaconHex, emissionHex: colors.colonyBeaconHex, roughness: 0.12)]
                let coreNode = SCNNode(geometry: oct)
                coreNode.name = "colony_core"
                siteRoot.addChildNode(coreNode)
            }

            let haloNode = flower?.clone() ?? buildCommensalCrystalHaloNode(tintHex: colors.colonyRestoredHex)
            haloNode.name = "colony_halo"
            haloNode.simdPosition = SIMD3<Float>(0, -0.34, 0)
            haloNode.isHidden = true
            siteRoot.addChildNode(haloNode)

            let ringNode: SCNNode
            if gems {
                ringNode = SCNNode(geometry: makeFillingRingGeometry(hex: colors.colonyBeaconHex))
                ringNode.name = "colony_fill"
                // drawn after the floor: it writes no depth, so a floor drawn later painted over it
                ringNode.renderingOrder = 5
            } else {
                let guideRing = SCNTorus(ringRadius: 0.96, pipeRadius: 0.055)
                guideRing.materials = [makeGlossyPropMaterial(hex: 0x0F172A, emissionHex: colors.colonyBeaconHex, roughness: 0.25)]
                ringNode = SCNNode(geometry: guideRing)
            }
            // the flat ring lies higher than the thin torus did, or the floor's humps cover it
            ringNode.simdPosition = SIMD3<Float>(0, gems ? -0.3 : -0.44, 0)
            siteRoot.addChildNode(ringNode)

            rootNode.addChildNode(siteRoot)
            commensalSiteNodes[spawn.id] = siteRoot
        }

        // 6. Faceted Purple Sucrose Crystals with Tilted Spiked Orbital Rings
        var sucroseCrystalNodes: [String: SCNNode] = [:]
        for spawn in cartridge.sucroseSpawns {
            let y = Float(groundUnder(cartridge: cartridge, x: spawn.pos.x, z: spawn.pos.z, radius: 0.88))
            let crystalNode = buildSucroseCrystalNode(tintHex: colors.sucroseHex, journey: journey)
            crystalNode.name = "sucrose_\(spawn.id)"
            crystalNode.simdPosition = SIMD3<Float>(Float(spawn.pos.x), y + 0.58, Float(spawn.pos.z))
            rootNode.addChildNode(crystalNode)
            sucroseCrystalNodes[spawn.id] = crystalNode
        }

        // 7. Sticky Biofilm Bridges spanning interdental alleys
        var biofilmBridgeNodes: [String: SCNNode] = [:]
        let bridgeMat = makeGlossyPropMaterial(hex: colors.bridgeHex, emissionHex: colors.bridgeHex, roughness: 0.35)
        for bridge in cartridge.biofilmBridges {
            let ya = sampleTerrainHeight(cartridge: cartridge, x: bridge.a.x, z: bridge.a.z)
            let yb = sampleTerrainHeight(cartridge: cartridge, x: bridge.b.x, z: bridge.b.z)
            let pa = SIMD3<Float>(Float(bridge.a.x), Float(ya) + 0.32, Float(bridge.a.z))
            let pb = SIMD3<Float>(Float(bridge.b.x), Float(yb) + 0.32, Float(bridge.b.z))
            let delta = pb - pa
            let len = max(0.2, simd_length(delta))

            let cap = SCNCapsule(capRadius: 0.16, height: CGFloat(len + 0.32))
            cap.materials = [bridgeMat]
            let bNode = SCNNode(geometry: cap)
            bNode.name = "bridge_\(bridge.id)"
            bNode.simdPosition = (pa + pb) * 0.5
            let up = SIMD3<Float>(0, 1, 0)
            let dir = delta / len
            if abs(simd_dot(up, dir)) < 0.999 {
                bNode.simdOrientation = simd_quatf(from: up, to: dir)
            }
            bNode.isHidden = !bridge.intact
            rootNode.addChildNode(bNode)
            biofilmBridgeNodes[bridge.id] = bNode
        }

        // 8. EPS Quorum-Sensing Domes (World 5): medium and ultra stand a real dome over each; low keeps the
        // pattern on the floor alone.
        var epsDomeNodes: [String: SCNNode] = [:]
        if let domes = cartridge.epsDomes,
           SpriteModels.useModels || cartridge.hostId == "prism_vault", !SpriteModels.testUseOld {
            for (index, dome) in domes.enumerated() {
                let dNode = buildSlimeDome(cartridge: cartridge, dome: dome, phase: Float(index) * 1.7)
                dNode.name = "eps_dome_\(dome.id)"
                rootNode.addChildNode(dNode)
                epsDomeNodes[dome.id] = dNode
            }
        }

        // 9. Supply Relay Beacons
        var relayBeaconNodes: [SCNNode] = []
        var relayBeaconStones: [SCNNode] = []
        var beaconGeo = makeOctahedronGeometry(radius: 0.62)
        // Picked per city so the pickup stands out from that city's plaque (it used to be a fixed
        // yellow, which vanished on yellow plaque). Same rule as the web edition.
        let supplyBeaconHex = pickSupplyBeaconTint(cartridge.palette)
        if gems {
            beaconGeo = SpriteModels.cutStone(radius: 0.72 * 1.05, hex: supplyBeaconHex)
        } else {
            beaconGeo.materials = [makeGlossyPropMaterial(hex: supplyBeaconHex, emissionHex: supplyBeaconHex, roughness: 0.14, metalness: 0.35)]
        }
        for (idx, pos) in cartridge.beaconDropSlots.enumerated() {
            let y = Float(groundUnder(cartridge: cartridge, x: pos.x, z: pos.z, radius: 0.5))
            let bNode = SCNNode()
            bNode.name = "relay_beacon_\(idx)"
            bNode.simdPosition = SIMD3<Float>(Float(pos.x), y + 0.88, Float(pos.z))
            bNode.isHidden = true // Shown when pendingSupplyBeacons > idx
            let stone = SCNNode(geometry: beaconGeo)
            stone.castsShadow = false
            bNode.addChildNode(stone)
            rootNode.addChildNode(bNode)
            relayBeaconNodes.append(bNode)
            relayBeaconStones.append(stone)
        }

        // 10. Interdental Tether-Zip Reticle
        let zipReticleNode = buildZipReticleNode(tintHex: colors.alleyReticleHex)
        zipReticleNode.name = "ZipPromptReticle"
        zipReticleNode.isHidden = true
        rootNode.addChildNode(zipReticleNode)

        let nodes = CartridgeStageNodes(
            rootNode: rootNode,
            enamelTerrainNode: terrainNode,
            contactRidgesNode: contactRidgesNode,
            gingivaBedNode: gumNode,
            salivaSpringNodes: salivaSpringNodes,
            commensalSiteNodes: commensalSiteNodes,
            hasDiscoveryFlower: discovery != nil && flower != nil,
            sucroseCrystalNodes: sucroseCrystalNodes,
            biofilmBridgeNodes: biofilmBridgeNodes,
            epsDomeNodes: epsDomeNodes,
            relayBeaconNodes: relayBeaconNodes,
            zipReticleNode: zipReticleNode,
            landmarkColors: colors
        )
        nodes.relayBeaconStones = relayBeaconStones
        nodes.acidPuddle = buildAcidPuddleGeometry(hills: cartridge.heightCuspHills, tintHex: colors.acidPoolHex)
        return nodes
    }

    private static func buildCartridgeEnamelTerrainGeometry(cartridge: WorldCartridge) -> SCNGeometry {
        let segX = min(144, max(32, Int((cartridge.worldWidth * 2.0).rounded())))
        let segZ = min(96, max(24, Int((cartridge.worldDepth * 2.0).rounded())))
        let cols = segX + 1
        let rows = segZ + 1
        let vertCount = cols * rows

        let allWalls = cartridge.wallBoxes + buildAlleyWalls(cartridge: cartridge)
        let seams = computeToothSeamsX(cartridge)

        var maxHill = 0.25
        for h in cartridge.heightCuspHills {
            maxHill = max(maxHill, 0.25 + h.height)
        }

        var positions = [Float](repeating: 0, count: vertCount * 3)
        var uvs = [Float](repeating: 0, count: vertCount * 2)
        var colors = [Float](repeating: 0, count: vertCount * 4)

        for iz in 0...segZ {
            let v = Double(iz) / Double(segZ)
            let z = v * cartridge.worldDepth

            for ix in 0...segX {
                let u = Double(ix) / Double(segX)
                let x = u * cartridge.worldWidth

                var marginDist = GumBed.inside(cartridge.playableMaskBoxes, x: x, z: z)
                var y = sampleTerrainHeight(cartridge: cartridge, x: x, z: z)

                var seamProx = 0.0
                for sx in seams {
                    let d = (x - sx) / 1.5
                    seamProx = max(seamProx, exp(-d * d))
                }
                if marginDist < 2.2 {
                    marginDist -= 0.95 * seamProx
                }

                var fissureAo = 1.0
                for band in cartridge.marginBands {
                    let dSq = distancePointToSegmentSq2D(
                        px: x, pz: z,
                        ax: band.a.x, az: band.a.z,
                        bx: band.b.x, bz: band.b.z
                    )
                    let rSq = band.radius * band.radius
                    if dSq < rSq {
                        let k = 1.0 - dSq / rSq
                        y -= 0.18 * k
                        fissureAo = min(fissureAo, 1.0 - 0.37 * k)
                    }
                }

                var edgeAo = 1.0
                if marginDist < 0.8 {
                    let t = min(1.0, max(0.0, (0.8 - marginDist) / 2.2))
                    y -= t * t * 2.1
                    edgeAo = 1.0 - 0.32 * t
                }
                // The crease where the crown tucks under the gum collar gathers shade: a soft band
                // along the rim. Web twin: buildCartridgeStageGroup in CartridgeMeshBuilder.ts.
                edgeAo *= 1.0 - 0.3 * (1.0 - simd_smoothstep(0.5, 1.8, marginDist))

                var wallAo = 1.0
                for w in allWalls {
                    let cx = max(w.minX, min(x, w.maxX))
                    let cz = max(w.minZ, min(z, w.maxZ))
                    let d = hypot(x - cx, z - cz)
                    if d < 1.3 {
                        wallAo = min(wallAo, 0.46 + 0.54 * (d / 1.3))
                    }
                }

                let idx = iz * cols + ix
                positions[idx * 3] = Float(x)
                positions[idx * 3 + 1] = Float(y)
                positions[idx * 3 + 2] = Float(z)

                // Exact 0..1 world XZ UVs aligned 1:1 with OralSurfaceGrid!
                uvs[idx * 2] = Float(u)
                uvs[idx * 2 + 1] = Float(v)

                let ao = Float(max(0.33, fissureAo * edgeAo * wallAo))
                let hFrac = Float(min(1.0, max(0.0, (y + 0.4) / (maxHill + 0.4))))

                colors[idx * 4] = ao
                colors[idx * 4 + 1] = 0.0
                colors[idx * 4 + 2] = hFrac
                colors[idx * 4 + 3] = 0.0
            }
        }

        // Upward (+Y) CCW winding: (i00, i01, i10) and (i10, i01, i11)
        var indices = [UInt32]()
        indices.reserveCapacity(segX * segZ * 6)
        for iz in 0..<segZ {
            for ix in 0..<segX {
                let i00 = UInt32(iz * cols + ix)
                let i10 = i00 + 1
                let i01 = UInt32((iz + 1) * cols + ix)
                let i11 = i01 + 1
                indices.append(contentsOf: [i00, i01, i10, i10, i01, i11])
            }
        }

        let normals = computeSmoothNormals(positions: positions, indices: indices)
        return makeSCNGeometry(positions: positions, normals: normals, uvs: uvs, colors: colors, indices: indices)
    }

    private static func buildMergedContactRidgesGeometry(cartridge: WorldCartridge, walls: [AABB2D]) -> SCNGeometry {
        let radialSegs = 24
        let ringSegs = 14
        let cols = radialSegs + 1
        let rows = ringSegs + 1
        let vertsPerRidge = cols * rows

        var allPos = [Float]()
        var allUvs = [Float]()
        var allCols = [Float]()
        var allIdx = [UInt32]()

        allPos.reserveCapacity(walls.count * vertsPerRidge * 3)
        allUvs.reserveCapacity(walls.count * vertsPerRidge * 2)
        allCols.reserveCapacity(walls.count * vertsPerRidge * 4)
        allIdx.reserveCapacity(walls.count * radialSegs * ringSegs * 6)

        let worldW = max(0.01, Float(cartridge.worldWidth))
        let worldD = max(0.01, Float(cartridge.worldDepth))

        // If the kit is missing, the journey still distinguishes walls from the floor for HYDRA-II.
        let crownCode: Float = WorldRegistry.bonusWorldIds.contains(cartridge.id) ? ToothModels.stageCrownCode : 0
        for (wIdx, w) in walls.enumerated() {
            let wallScale = Float(ToothModels.wallHeightScale(cartridge, wall: w))
            let baseOffset = UInt32(wIdx * vertsPerRidge)
            let cx = Float((w.minX + w.maxX) * 0.5)
            let cz = Float((w.minZ + w.maxZ) * 0.5)
            let baseH = Float(sampleTerrainHeight(cartridge: cartridge, x: Double(cx), z: Double(cz)))
            let halfW = max(0.30, Float(w.maxX - w.minX) * 0.5) * 1.06
            let halfD = max(0.30, Float(w.maxZ - w.minZ) * 0.5) * 1.04
            let halfH: Float = 1.45
            let longAxisX = halfW >= halfD
            let seed = Float(wIdx) * 1.7

            for iy in 0...ringSegs {
                let v = Float(iy) / Float(ringSegs)
                let phi = v * .pi
                let uy = cos(phi)
                let sinPhi = sin(phi)
                let h = (uy + 1.0) * 0.5

                for ix in 0...radialSegs {
                    let u = Float(ix) / Float(radialSegs)
                    let theta = u * (.pi * 2.0)
                    let ux = sinPhi * cos(theta)
                    let uz = sinPhi * sin(theta)
                    let rxz = hypot(ux, uz)
                    let ang = atan2(uz, ux)

                    let ca = abs(cos(ang))
                    let sa = abs(sin(ang))
                    let pe: Float = 3.4
                    let denom = pow(pow(ca, pe) + pow(sa, pe), 1.0 / pe)
                    let k = denom > 1e-6 ? (1.0 / denom) : 1.0
                    let radial = rxz > 1e-6 ? pow(rxz, 0.38) : 0.0
                    let taper = 1.0 - 0.14 * smoothstep(0.45, 1.0, h)

                    let lx = cos(ang) * k * radial * halfW * taper
                    let lz = sin(ang) * k * radial * halfD * taper
                    var ly = uy * halfH

                    let along = longAxisX ? (lx / halfW) : (lz / halfD)
                    let across = longAxisX ? (lz / halfD) : (lx / halfW)
                    let t = smoothstep(0.25, 1.0, uy)
                    ly += t * (0.20 * sin(along * .pi * 1.6 + seed) + 0.16 * (1.0 - across * across) - 0.10)

                    let wx = cx + lx
                    // Scale about the buried foot like the sculpted teeth.
                    if wallScale != 1 { ly = (ly + halfH) * wallScale - halfH }
                    let wy = baseH + halfH * 0.42 + ly
                    let wz = cz + lz

                    allPos.append(contentsOf: [wx, wy, wz])
                    allUvs.append(contentsOf: [
                        min(1.0, max(0.0, wx / worldW)),
                        min(1.0, max(0.0, wz / worldD))
                    ])

                    let ao: Float = h < 0.35 ? (0.55 + 0.45 * (h / 0.35)) : 0.98
                    let hFrac = min(1.0, max(0.0, (h - 0.30) / 0.70))
                    allCols.append(contentsOf: [ao, 0.0, hFrac, crownCode])
                }
            }

            for iy in 0..<ringSegs {
                for ix in 0..<radialSegs {
                    let i00 = baseOffset + UInt32(iy * cols + ix)
                    let i10 = i00 + 1
                    let i01 = baseOffset + UInt32((iy + 1) * cols + ix)
                    let i11 = i01 + 1
                    allIdx.append(contentsOf: [i00, i10, i01, i10, i11, i01])
                }
            }
        }

        let normals = computeSmoothNormals(positions: allPos, indices: allIdx)
        return makeSCNGeometry(positions: allPos, normals: normals, uvs: allUvs, colors: allCols, indices: allIdx)
    }

    private static func buildCartridgeGingivaBedGeometry(cartridge: WorldCartridge) -> SCNGeometry {
        let segX = 96
        let segZ = 48
        let cols = segX + 1
        let rows = segZ + 1
        let vertCount = cols * rows
        let pad = 7.0
        let totalW = cartridge.worldWidth + pad * 2.0
        let totalD = cartridge.worldDepth + pad * 2.0
        let seams = computeToothSeamsX(cartridge)

        var positions = [Float](repeating: 0, count: vertCount * 3)
        var uvs = [Float](repeating: 0, count: vertCount * 2)
        var colors = [Float](repeating: 0, count: vertCount * 4)

        for iz in 0...segZ {
            let v = Double(iz) / Double(segZ)
            let z = -pad + v * totalD
            for ix in 0...segX {
                let u = Double(ix) / Double(segX)
                let x = -pad + u * totalW

                let marginDist = GumBed.inside(cartridge.playableMaskBoxes, x: x, z: z)
                let papilla = GumBed.papilla(seams, x: x)
                let collar = GumBed.collar(inside: marginDist)
                var y = GumBed.height(inside: marginDist, papilla: papilla)
                // Dip the seam between adjoining masks below the floss. Rise again
                // under the tall divider, past the two low teeth at the crossing.
                if y > 0.1, cartridge.hostId == "geyser_reef" || cartridge.hostId == "prism_vault" {
                    for gap in cartridge.interdentalAlleys where gap.endpointA.z == gap.endpointB.z {
                        let dz = abs(z - gap.endpointA.z)
                        if dz < 4.6, abs(x - (gap.endpointA.x + gap.endpointB.x) / 2) < 1 {
                            y = 0.1 + (y - 0.1) * simd_smoothstep(3.4, 4.6, dz)
                            break
                        }
                    }
                }

                let idx = iz * cols + ix
                positions[idx * 3] = Float(x)
                positions[idx * 3 + 1] = Float(y)
                positions[idx * 3 + 2] = Float(z)

                uvs[idx * 2] = Float(u)
                uvs[idx * 2 + 1] = Float(v)

                // Shade deepens down the collar's inner slope, darkest in the crease where it meets
                // the crown (web twin: CartridgeMeshBuilder.ts).
                let ao = Float(0.96 - 0.44 * simd_smoothstep(-0.45, 0.6, marginDist))
                let marginal = Float(min(1.0, collar * (0.60 + 0.40 * papilla)))
                colors[idx * 4] = ao
                colors[idx * 4 + 1] = marginal
                colors[idx * 4 + 2] = 0.0
                colors[idx * 4 + 3] = 0.0
            }
        }

        var indices = [UInt32]()
        indices.reserveCapacity(segX * segZ * 6)
        for iz in 0..<segZ {
            for ix in 0..<segX {
                let i00 = UInt32(iz * cols + ix)
                let i10 = i00 + 1
                let i01 = UInt32((iz + 1) * cols + ix)
                let i11 = i01 + 1
                indices.append(contentsOf: [i00, i01, i10, i10, i01, i11])
            }
        }

        let normals = computeSmoothNormals(positions: positions, indices: indices)
        return makeSCNGeometry(positions: positions, normals: normals, uvs: uvs, colors: colors, indices: indices)
    }

    private static func buildCommensalCrystalHaloNode(tintHex: UInt32) -> SCNNode {
        let haloRoot = SCNNode()
        let petalGeo = makeOctahedronGeometry(radius: 0.20)
        let petalMatA = makeGlossyPropMaterial(hex: 0xF0FDFA, emissionHex: tintHex, roughness: 0.08)
        let petalMatB = makeGlossyPropMaterial(hex: 0xE9D5FF, emissionHex: tintHex, roughness: 0.08)
        let petals = 9
        for i in 0..<petals {
            let ang = (Float(i) / Float(petals)) * (.pi * 2.0)
            let pGeo = petalGeo.copy() as? SCNGeometry ?? petalGeo
            pGeo.materials = [i % 2 == 0 ? petalMatA : petalMatB]
            let pNode = SCNNode(geometry: pGeo)
            pNode.simdScale = SIMD3<Float>(0.55, 1.45, 0.55)
            pNode.simdPosition = SIMD3<Float>(cos(ang) * 0.95, 0.16, sin(ang) * 0.95)
            pNode.simdEulerAngles = SIMD3<Float>(0, -ang, -0.55)
            haloRoot.addChildNode(pNode)
        }
        let ring = SCNTorus(ringRadius: 0.95, pipeRadius: 0.038)
        ring.materials = [makeUnlitGlowMaterial(hex: 0xCCFBF1, opacity: 0.9)]
        haloRoot.addChildNode(SCNNode(geometry: ring))
        return haloRoot
    }

    /// Faceted purple/magenta Sucrose Crystal cluster with inner glow core + tilted spiked orbital ring!
    public static func buildSucroseCrystalNode(tintHex: UInt32 = 0x9333EA, journey: Bool = false) -> SCNNode {
        let root = SCNNode()

        // Rich purple-violet refractive crystal material matching polish captures
        let gemHex: UInt32 = tintHex == 0xFFFFFF ? 0x7C3AED : tintHex
        let crystalMat = makeGlossyPropMaterial(
            hex: gemHex,
            emissionHex: 0x6D28D9,
            roughness: 0.06,
            metalness: 0.12,
            opacity: 0.94
        )

        let clusterSpecs: [(x: Float, y: Float, z: Float, s: Float, tilt: Float)] = [
            (0.0, 0.0, 0.0, 1.0, 0.0),
            (0.36, -0.12, 0.20, 0.62, 0.50),
            (-0.32, -0.16, -0.18, 0.55, -0.45),
            (0.05, -0.20, -0.38, 0.46, 0.85)
        ]

        for sp in clusterSpecs {
            let shardPivot = SCNNode()
            shardPivot.simdPosition = SIMD3<Float>(sp.x, sp.y + 0.10, sp.z)
            shardPivot.simdEulerAngles = SIMD3<Float>(0, 0, sp.tilt)

            let body = makeHexagonalPrismGeometry(radius: 0.34 * sp.s, height: 0.68 * sp.s)
            body.materials = [crystalMat]
            shardPivot.addChildNode(SCNNode(geometry: body))

            let topCap = SCNCone(topRadius: 0, bottomRadius: CGFloat(0.34 * sp.s), height: CGFloat(0.42 * sp.s))
            topCap.radialSegmentCount = 6
            topCap.materials = [crystalMat]
            let topN = SCNNode(geometry: topCap)
            topN.simdPosition = SIMD3<Float>(0, 0.55 * sp.s, 0)
            shardPivot.addChildNode(topN)

            root.addChildNode(shardPivot)
        }

        // Inner radiant core
        let core = makeOctahedronGeometry(radius: 0.22)
        core.materials = [makeUnlitGlowMaterial(hex: 0xF5D0FE, opacity: 0.95, additive: true)]
        let coreN = SCNNode(geometry: core)
        coreN.simdPosition = SIMD3<Float>(0, 0.16, 0)
        root.addChildNode(coreN)

        // Tilted orbital ring with crystalline spikes (matches after-seal-world1-390.jpg!)
        let ringPivot = SCNNode()
        ringPivot.name = "sucrose_orbit_ring"
        ringPivot.simdEulerAngles = SIMD3<Float>(0.34, 0.0, -0.26)

        let ringTorus = SCNTorus(ringRadius: 1.05, pipeRadius: 0.035)
        ringTorus.ringSegmentCount = 36
        ringTorus.materials = [makeUnlitGlowMaterial(hex: 0xC084FC, opacity: 0.88)]
        ringPivot.addChildNode(SCNNode(geometry: ringTorus))

        let spikeMatA = makeUnlitGlowMaterial(hex: 0xE879F9, opacity: 0.90)
        let spikeMatB = makeUnlitGlowMaterial(hex: 0x67E8F9, opacity: 0.85)
        let spikes = 8
        for i in 0..<spikes {
            let ang = (Float(i) / Float(spikes)) * (.pi * 2.0)
            let cone = SCNCone(topRadius: 0, bottomRadius: 0.10, height: 0.30)
            cone.radialSegmentCount = 4
            cone.materials = [i % 2 == 0 ? spikeMatA : spikeMatB]
            let sNode = SCNNode(geometry: cone)
            sNode.simdPosition = SIMD3<Float>(cos(ang) * 1.12, 0.08, sin(ang) * 1.12)
            sNode.simdEulerAngles = SIMD3<Float>(0, -ang, -0.45)
            ringPivot.addChildNode(sNode)
        }
        root.addChildNode(ringPivot)

        SpriteModels.dressSugar(root, rootLift: 0.58, tintHex: gemHex, journey: journey)
        return root
    }

    private static func buildZipReticleNode(tintHex: UInt32) -> SCNNode {
        let root = SCNNode()
        let mat = makeUnlitGlowMaterial(hex: tintHex, opacity: 0.88)
        let segs = 10
        for i in 0..<segs {
            let a = (Float(i) / Float(segs)) * (.pi * 2.0)
            let dash = SCNBox(width: 0.32, height: 0.03, length: 0.14, chamferRadius: 0.02)
            dash.materials = [mat]
            let dNode = SCNNode(geometry: dash)
            dNode.simdPosition = SIMD3<Float>(cos(a) * 0.86, 0.05, sin(a) * 0.86)
            dNode.simdEulerAngles = SIMD3<Float>(0, -a, 0)
            root.addChildNode(dNode)
        }
        for off: Float in [0.55, 1.02] {
            let chev = SCNCone(topRadius: 0, bottomRadius: 0.22, height: 0.36)
            chev.radialSegmentCount = 3
            chev.materials = [mat]
            let cNode = SCNNode(geometry: chev)
            cNode.simdPosition = SIMD3<Float>(off, 0.06, 0)
            cNode.simdEulerAngles = SIMD3<Float>(0, 0, -.pi * 0.5)
            root.addChildNode(cNode)
        }
        return root
    }

    // MARK: - 5. Glossy Deep-Blue HYDRA-1 Micro-Submersible Probe
    //
    // The hull is deep blue on purpose: the ship spends its time on yellow plaque and on freshly
    // cleaned white enamel, and the old white hull vanished against both. Blue is the opposite of
    // yellow and dark against white, so it reads on either. Keep the colours in step with
    // `HYDRA_COLORS` in the web edition (`src/engine/render/EntityBatchRenderer.ts`).

    public static func buildHydraProbe() -> HydraProbeRig {
        let root = SCNNode()
        root.name = "HydraProbeRoot"

        let hullContainer = SCNNode()
        hullContainer.name = "hydra_hull"
        root.addChildNode(hullContainer)

        // Glossy deep-blue upper hull (+X = forward)
        let hullSphere = SCNSphere(radius: 0.60)
        hullSphere.segmentCount = 28
        hullSphere.materials = [makeGlossyPropMaterial(hex: 0x1E40AF, emissionHex: 0x1E3A8A, roughness: 0.08, metalness: 0.06)]
        let mainHull = SCNNode(geometry: hullSphere)
        mainHull.simdScale = SIMD3<Float>(1.25, 0.60, 0.92)
        hullContainer.addChildNode(mainHull)

        // Dark navy lower keel
        let keelSphere = SCNSphere(radius: 0.50)
        keelSphere.segmentCount = 20
        keelSphere.materials = [makeGlossyPropMaterial(hex: 0x172554, emissionHex: 0x172554, roughness: 0.14)]
        let keelNode = SCNNode(geometry: keelSphere)
        keelNode.simdScale = SIMD3<Float>(1.10, 0.42, 0.70)
        keelNode.simdPosition = SIMD3<Float>(-0.08, -0.16, 0)
        hullContainer.addChildNode(keelNode)

        // Canopy seat collar + translucent cyan cockpit dome + glowing Surge Core
        let collarTorus = SCNTorus(ringRadius: 0.33, pipeRadius: 0.042)
        collarTorus.materials = [makeGlossyPropMaterial(hex: 0x67E8F9, roughness: 0.22, metalness: 0.35)]
        let collarNode = SCNNode(geometry: collarTorus)
        collarNode.simdScale = SIMD3<Float>(1.25, 1.0, 0.92)
        collarNode.simdPosition = SIMD3<Float>(0.24, 0.20, 0)
        hullContainer.addChildNode(collarNode)

        let surgeCoreGeo = makeOctahedronGeometry(radius: 0.14)
        surgeCoreGeo.materials = [makeUnlitGlowMaterial(hex: 0xFDE047, opacity: 0.98, additive: true)]
        let surgeCoreNode = SCNNode(geometry: surgeCoreGeo)
        surgeCoreNode.name = "hydra_surge_core"
        surgeCoreNode.simdPosition = SIMD3<Float>(0.24, 0.28, 0)
        root.addChildNode(surgeCoreNode)

        let domeGeo = buildHemisphereDomeGeometry(radius: 0.36, segments: 20)
        let domeMat = makeGlossyPropMaterial(hex: 0x67E8F9, emissionHex: 0x22D3EE, roughness: 0.04, opacity: 0.34)
        domeMat.writesToDepthBuffer = false
        domeGeo.materials = [domeMat]
        let domeNode = SCNNode(geometry: domeGeo)
        domeNode.simdScale = SIMD3<Float>(1.25, 0.90, 0.92)
        domeNode.simdPosition = SIMD3<Float>(0.24, 0.20, 0)
        domeNode.renderingOrder = 8
        hullContainer.addChildNode(domeNode)

        // Twin Lateral Thruster Pods + Polymer Floss Spool Pylons
        let podMat = makeGlossyPropMaterial(hex: 0x0EA5E9, emissionHex: 0x0284C7, roughness: 0.12)
        let strutMat = makeGlossyPropMaterial(hex: 0x334155, roughness: 0.28, metalness: 0.55)
        let thrusterGlowMat = makeUnlitGlowMaterial(hex: 0x5EEAD4, opacity: 0.95, additive: true)
        let spoolMat = makeGlossyPropMaterial(hex: 0xFBBF24, roughness: 0.25)
        let silkMat = makeUnlitGlowMaterial(hex: 0x5EEAD4, opacity: 0.92)

        for side: Float in [-1, 1] {
            let pod = SCNCapsule(capRadius: 0.15, height: 0.92)
            pod.materials = [podMat]
            let podNode = SCNNode(geometry: pod)
            podNode.simdEulerAngles = SIMD3<Float>(0, 0, .pi * 0.5)
            podNode.simdPosition = SIMD3<Float>(-0.24, -0.02, side * 0.66)
            hullContainer.addChildNode(podNode)

            let strut = SCNBox(width: 0.34, height: 0.06, length: 0.32, chamferRadius: 0.02)
            strut.materials = [strutMat]
            let strutNode = SCNNode(geometry: strut)
            strutNode.simdPosition = SIMD3<Float>(-0.18, 0.0, side * 0.45)
            hullContainer.addChildNode(strutNode)

            let jet = SCNSphere(radius: 0.11)
            jet.materials = [thrusterGlowMat]
            let jetNode = SCNNode(geometry: jet)
            jetNode.simdPosition = SIMD3<Float>(-0.66, -0.02, side * 0.66)
            hullContainer.addChildNode(jetNode)

            // Floss-spool pylon atop each pod
            let mast = SCNCylinder(radius: 0.04, height: 0.34)
            mast.materials = [strutMat]
            let mastNode = SCNNode(geometry: mast)
            mastNode.simdPosition = SIMD3<Float>(-0.24, 0.20, side * 0.66)
            hullContainer.addChildNode(mastNode)

            let spool = SCNCylinder(radius: 0.13, height: 0.10)
            spool.materials = [spoolMat]
            let spoolNode = SCNNode(geometry: spool)
            spoolNode.simdEulerAngles = SIMD3<Float>(.pi * 0.5, 0, 0)
            spoolNode.simdPosition = SIMD3<Float>(-0.24, 0.40, side * 0.66)
            hullContainer.addChildNode(spoolNode)

            let silkTorus = SCNTorus(ringRadius: 0.11, pipeRadius: 0.035)
            silkTorus.materials = [silkMat]
            let silkNode = SCNNode(geometry: silkTorus)
            silkNode.simdEulerAngles = SIMD3<Float>(.pi * 0.5, 0, 0)
            silkNode.simdPosition = SIMD3<Float>(-0.24, 0.40, side * 0.66)
            hullContainer.addChildNode(silkNode)
        }

        // Forward Sonic Brush Neck + Capsule Plate + 21 Oscillating Bristle Tufts
        let neck = SCNCylinder(radius: 0.085, height: 0.62)
        neck.materials = [strutMat]
        let neckNode = SCNNode(geometry: neck)
        neckNode.simdEulerAngles = SIMD3<Float>(0, 0, .pi * 0.5 - 0.42)
        neckNode.simdPosition = SIMD3<Float>(0.82, -0.20, 0)
        hullContainer.addChildNode(neckNode)

        let headPlate = SCNCapsule(capRadius: 0.16, height: 0.72)
        headPlate.materials = [makeGlossyPropMaterial(hex: 0x0E7490, emissionHex: 0x0E7490, roughness: 0.12)]
        let headNode = SCNNode(geometry: headPlate)
        headNode.simdEulerAngles = SIMD3<Float>(.pi * 0.5, 0, 0)
        headNode.simdScale = SIMD3<Float>(1.25, 1.0, 0.55)
        headNode.simdPosition = SIMD3<Float>(1.12, -0.36, 0)
        hullContainer.addChildNode(headNode)

        let bristleGroupNode = SCNNode()
        bristleGroupNode.name = "hydra_bristles"
        let tuftWhiteMat = makeGlossyPropMaterial(hex: 0xF0FDFA, roughness: 0.2)
        let tuftMintMat = makeUnlitGlowMaterial(hex: 0x5EEAD4, opacity: 0.95)
        let tuftCone = SCNCone(topRadius: 0.042, bottomRadius: 0.026, height: 0.28)
        for row in 0..<7 {
            for col in 0..<3 {
                let idx = row * 3 + col
                let tGeo = tuftCone.copy() as? SCNGeometry ?? tuftCone
                tGeo.materials = [idx % 3 == 1 ? tuftMintMat : tuftWhiteMat]
                let tNode = SCNNode(geometry: tGeo)
                tNode.simdPosition = SIMD3<Float>(
                    1.12 + Float(col - 1) * 0.12,
                    -0.50,
                    Float(row - 3) * 0.085
                )
                bristleGroupNode.addChildNode(tNode)
            }
        }
        root.addChildNode(bristleGroupNode)

        // Counter-Rotating Rear Toothed Sonic Emitter Rings
        let outerEmitterRingNode = buildToothedEmitterRingNode(radius: 0.27, teeth: 12, ringHex: 0x22D3EE, toothHex: 0x67E8F9)
        outerEmitterRingNode.name = "hydra_outer_ring"
        outerEmitterRingNode.simdPosition = SIMD3<Float>(-0.78, 0.02, 0)
        root.addChildNode(outerEmitterRingNode)

        let innerEmitterRingNode = buildToothedEmitterRingNode(radius: 0.16, teeth: 8, ringHex: 0x0EA5E9, toothHex: 0xA5F3FC)
        innerEmitterRingNode.name = "hydra_inner_ring"
        innerEmitterRingNode.simdPosition = SIMD3<Float>(-0.78, 0.02, 0)
        root.addChildNode(innerEmitterRingNode)

        // Translucent Sonic Sweep Cone Fan Indicator under the front brush head
        let sweepFanGeo = buildSweepArcFanGeometry(
            innerRadius: 0.68,
            outerRadius: Float(GameConfig.brushBaseRadius),
            arcRad: Float(GameConfig.brushBaseArcRad)
        )
        let sweepMat = makeUnlitGlowMaterial(hex: 0x2DD4BF, opacity: 0.30, additive: false)
        sweepMat.isDoubleSided = true
        sweepMat.writesToDepthBuffer = false
        sweepFanGeo.materials = [sweepMat]
        let sweepConeNode = SCNNode(geometry: sweepFanGeo)
        sweepConeNode.name = "hydra_sweep_cone"
        sweepConeNode.simdPosition = SIMD3<Float>(0, -0.38, 0)
        sweepConeNode.renderingOrder = 5
        root.addChildNode(sweepConeNode)

        // Dynamic Laser-Silk Polymer Floss Beam Node (positioned in world or stage space when fired)
        let flossBeamNode = SCNNode()
        flossBeamNode.name = "hydra_floss_beam"
        let coreCyl = SCNCylinder(radius: 0.055, height: 1.0)
        coreCyl.materials = [makeUnlitGlowMaterial(hex: 0xFFFFFF, opacity: 0.96, additive: true)]
        flossBeamNode.addChildNode(SCNNode(geometry: coreCyl))
        let haloCyl = SCNCylinder(radius: 0.16, height: 1.0)
        haloCyl.materials = [makeUnlitGlowMaterial(hex: 0x38BDF8, opacity: 0.52, additive: true)]
        flossBeamNode.addChildNode(SCNNode(geometry: haloCyl))
        flossBeamNode.isHidden = true
        flossBeamNode.renderingOrder = 12

        let rig = HydraProbeRig(
            rootNode: root,
            hullNode: hullContainer,
            outerEmitterRingNode: outerEmitterRingNode,
            innerEmitterRingNode: innerEmitterRingNode,
            surgeCoreNode: surgeCoreNode,
            bristleGroupNode: bristleGroupNode,
            sweepConeNode: sweepConeNode,
            flossBeamNode: flossBeamNode
        )
        HydraModel.dress(rig)
        return rig
    }

    /// Convenience factory returning HYDRA-1's root `SCNNode` directly (with `flossBeamNode` attached under `"hydra_floss_beam"`).
    public static func buildHydraProbeNode() -> SCNNode {
        let rig = buildHydraProbe()
        rig.rootNode.addChildNode(rig.flossBeamNode)
        return rig.rootNode
    }

    private static func buildToothedEmitterRingNode(radius: Float, teeth: Int, ringHex: UInt32, toothHex: UInt32) -> SCNNode {
        let node = SCNNode()
        let torus = SCNTorus(ringRadius: CGFloat(radius), pipeRadius: 0.035)
        torus.materials = [makeUnlitGlowMaterial(hex: ringHex, opacity: 0.95)]
        let tNode = SCNNode(geometry: torus)
        tNode.simdEulerAngles = SIMD3<Float>(0, 0, .pi * 0.5) // Axis = local X
        node.addChildNode(tNode)

        let matA = makeUnlitGlowMaterial(hex: toothHex, opacity: 0.95)
        let matB = makeGlossyPropMaterial(hex: 0xF0FDFA, roughness: 0.15)
        for i in 0..<teeth {
            let a = (Float(i) / Float(teeth)) * (.pi * 2.0)
            let box = SCNBox(width: 0.05, height: 0.13, length: 0.035, chamferRadius: 0.01)
            box.materials = [i % 2 == 0 ? matA : matB]
            let bNode = SCNNode(geometry: box)
            let r = radius + 0.055
            bNode.simdPosition = SIMD3<Float>(0, cos(a) * r, sin(a) * r)
            bNode.simdEulerAngles = SIMD3<Float>(a, 0, 0)
            node.addChildNode(bNode)
        }
        return node
    }

    // MARK: - 6. Hopping Chartreuse/Amber S. mutans Cocci Pair & Acid Pool Disc

    /// Builds a cute, expressive hopping `S. mutans` diplococcus/chain node with glossy eyes,
    /// bioluminescent slime aura ring (`"mutans_aura"`), plus companion acid pool builder.
    public static func buildMutansNode(tintHex: UInt32 = 0xA3E635, compact: SCNGeometry? = nil) -> SCNNode {
        let root = SCNNode()
        root.name = "MutansEntity"

        // Try the cloned 3D model before constructing fallback spheres, eyes, and aura geometry.
        if SpriteModels.dressGerm(root, rootLift: 0.34, compact: compact) {
            return root
        }

        let bodyMat = makeGlossyPropMaterial(hex: tintHex, emissionHex: 0x65A30D, roughness: 0.22)
        let budMat = makeGlossyPropMaterial(hex: 0xFACC15, emissionHex: 0xCA8A04, roughness: 0.24)

        // Primary front coccus (+X facing)
        let headSphere = SCNSphere(radius: 0.34)
        headSphere.segmentCount = 18
        headSphere.materials = [bodyMat]
        let headNode = SCNNode(geometry: headSphere)
        headNode.simdPosition = SIMD3<Float>(0.22, 0.34, 0.0)
        headNode.simdScale = SIMD3<Float>(1.05, 0.94, 1.05)
        root.addChildNode(headNode)

        // Secondary budding coccus pair behind
        let rearSphere = SCNSphere(radius: 0.29)
        rearSphere.segmentCount = 16
        rearSphere.materials = [budMat]
        let rearNode = SCNNode(geometry: rearSphere)
        rearNode.simdPosition = SIMD3<Float>(-0.26, 0.30, 0.08)
        root.addChildNode(rearNode)

        let tailSphere = SCNSphere(radius: 0.21)
        tailSphere.segmentCount = 14
        tailSphere.materials = [bodyMat]
        let tailNode = SCNNode(geometry: tailSphere)
        tailNode.simdPosition = SIMD3<Float>(-0.62, 0.24, -0.06)
        root.addChildNode(tailNode)

        // Cute expressive glossy dark eyes + tiny white specular catchlights
        let eyeMat = makeGlossyPropMaterial(hex: 0x0F172A, roughness: 0.04)
        let glintMat = makeUnlitGlowMaterial(hex: 0xFFFFFF, opacity: 1.0)
        for side: Float in [-1, 1] {
            let eye = SCNSphere(radius: 0.068)
            eye.segmentCount = 12
            eye.materials = [eyeMat]
            let eyeNode = SCNNode(geometry: eye)
            eyeNode.simdPosition = SIMD3<Float>(0.52, 0.41, side * 0.14)
            root.addChildNode(eyeNode)

            let glint = SCNSphere(radius: 0.024)
            glint.segmentCount = 8
            glint.materials = [glintMat]
            let glintNode = SCNNode(geometry: glint)
            glintNode.simdPosition = SIMD3<Float>(0.575, 0.435, side * 0.125)
            root.addChildNode(glintNode)
        }

        // Glowing acid-slime base aura ring
        let auraTorus = SCNTorus(ringRadius: 0.72, pipeRadius: 0.055)
        auraTorus.ringSegmentCount = 28
        auraTorus.materials = [makeUnlitGlowMaterial(hex: 0xBEF264, opacity: 0.58, additive: true)]
        let auraNode = SCNNode(geometry: auraTorus)
        auraNode.name = "mutans_aura"
        auraNode.simdPosition = SIMD3<Float>(0, 0.04, 0)
        root.addChildNode(auraNode)

        return root
    }

    /// An acid puddle of radius 1 (the caller scales it to the pool): `geometry` is the stage's `acidPuddle`.
    public static func buildAcidPoolNode(geometry: SCNGeometry?) -> SCNNode {
        let root = SCNNode()
        root.name = "AcidPoolDisc"
        let disc = SCNNode(geometry: geometry)
        // drawn after the floor: it is blended and writes no depth
        disc.renderingOrder = 3
        disc.castsShadow = false
        root.addChildNode(disc)
        return root
    }

    /// The fizzing puddle that lies on the hills: a finely divided disc with a wobbling outline, a dark middle, a
    /// wet rim, slow bubbles and a glint. Blended, never added. Web twin: models/acidPuddle.ts.
    static func buildAcidPuddleGeometry(hills: [HillDef], tintHex: UInt32) -> SCNGeometry {
        let rings = 9, segments = 48
        var positions: [SCNVector3] = []
        var indices: [UInt32] = []
        for ring in 0...rings {
            let r = max(Float(0.001), Float(ring) / Float(rings))
            for seg in 0...segments {
                let a = Float(seg) / Float(segments) * 2 * .pi
                positions.append(SCNVector3(cos(a) * r, 0, sin(a) * r))
            }
        }
        let row = UInt32(segments + 1)
        for ring in 0..<UInt32(rings) {
            for seg in 0..<UInt32(segments) {
                let a = ring * row + seg
                indices += [a, a + 1, a + row, a + row, a + 1, a + row + 1]
            }
        }
        let geometry = SCNGeometry(
            sources: [SCNGeometrySource(vertices: positions)],
            elements: [SCNGeometryElement(indices: indices, primitiveType: .triangles)]
        )
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = RenderBridge.color(hex: 0xFFFFFF)
        material.isDoubleSided = true
        material.writesToDepthBuffer = false
        material.blendMode = .alpha
        material.shaderModifiers = [.geometry: acidPuddleVertex, .fragment: acidPuddleFragment]
        var slots = [SIMD4<Float>](repeating: .zero, count: 12)
        for (i, h) in hills.prefix(12).enumerated() {
            slots[i] = SIMD4<Float>(Float(h.cx), Float(h.cz), Float(h.radius * h.radius), Float(h.height))
        }
        for (i, key) in ["hillsA", "hillsB", "hillsC"].enumerated() {
            let matrix = RenderBridge.scnMat4(slots[i * 4], slots[i * 4 + 1], slots[i * 4 + 2], slots[i * 4 + 3])
            material.setValue(NSValue(scnMatrix4: matrix), forKey: key)
        }
        let tint = RenderBridge.srgbSIMD3(hex: tintHex)
        material.setValue(
            NSValue(scnVector3: SCNVector3(pow(tint.x, 2.2), pow(tint.y, 2.2), pow(tint.z, 2.2))), forKey: "acidTint"
        )
        material.setValue(NSNumber(value: Float(0)), forKey: "acidTime")
        geometry.materials = [material]
        return geometry
    }

    private static var acidPuddleVertex: String {
        """
        #pragma arguments
        float4x4 hillsA;
        float4x4 hillsB;
        float4x4 hillsC;
        float acidTime;
        #pragma varyings
        float2 acidAt;
        float2 acidOff;
        float3 acidWorld;
        float acidSeed;
        float acidClock;
        #pragma body
        float clock = acidTime;
        float2 at = _geometry.position.xz;
        float r = length(at);
        float a = atan2(at.y, at.x);
        float3 middle = scn_node.modelTransform[3].xyz;
        float seed = fract(middle.x * 0.173 + middle.z * 0.319);
        float wob = 0.075 * sin(3.0 * a + clock * 1.1 + seed * 6.3) + 0.045 * sin(5.0 * a - clock * 0.8 + seed * 19.0);
        float2 p = at * (1.0 + wob * r * r);
        float4 world = scn_node.modelTransform * float4(p.x, 0.0, p.y, 1.0);
        float ground = 0.25;
        for (int i = 0; i < 12; i++) {
            float4 h = i < 4 ? hillsA[i] : (i < 8 ? hillsB[i - 4] : hillsC[i - 8]);
            float2 d = world.xz - h.xy;
            float t = max(0.0, 1.0 - dot(d, d) / max(h.z, 0.0001));
            ground += h.w * t * t;
        }
        world.y = ground + 0.08 + 0.1 * (1.0 - r * r);
        _geometry.position = scn_node.inverseModelTransform * world;
        out.acidAt = at;
        out.acidOff = p;
        out.acidWorld = world.xyz;
        out.acidSeed = seed;
        out.acidClock = clock;
        """
    }

    private static var acidPuddleFragment: String {
        """
        #pragma arguments
        float3 acidTint;
        #pragma transparent
        #pragma body
        float r = length(in.acidAt);
        float deep = smoothstep(0.05, 0.85, r);
        float3 col = acidTint * mix(0.18, 0.7, deep);
        // the wet rim, and a thin dark line outside it that cuts the puddle out of any plaque
        float rim = smoothstep(0.74, 0.85, r) * (1.0 - smoothstep(0.86, 0.93, r));
        col = mix(col, mix(acidTint, float3(0.6), 0.4), rim * 0.85);
        col = mix(col, acidTint * 0.25, smoothstep(0.91, 0.96, r));
        // bubbles: each swells for a few seconds, pops and starts again somewhere else
        for (int i = 0; i < 7; i++) {
            float id = float(i) + in.acidSeed * 31.0;
            float period = 2.4 + 1.6 * fract(sin(id * 127.1) * 43758.5453);
            float turn = in.acidClock / period + fract(sin((id + 3.0) * 127.1) * 43758.5453);
            float age = fract(turn);
            float spot = id + floor(turn) * 7.0;
            float ang = 6.2831853 * fract(sin((spot + 5.0) * 127.1) * 43758.5453);
            float2 at = float2(cos(ang), sin(ang)) * 0.62 * sqrt(fract(sin((spot + 9.0) * 127.1) * 43758.5453));
            float size = (0.07 + 0.08 * fract(sin((spot + 11.0) * 127.1) * 43758.5453)) * (0.35 + 0.65 * smoothstep(0.0, 0.8, age));
            float pop = smoothstep(0.82, 1.0, age);
            float d = length(in.acidAt - at) / (size * (1.0 + 0.7 * pop));
            float skin = smoothstep(0.55, 0.85, d) * (1.0 - smoothstep(0.9, 1.05, d));
            float body = (1.0 - smoothstep(0.85, 1.0, d)) * (1.0 - pop);
            col = mix(col, acidTint * 0.85, body * 0.55);
            col = mix(col, mix(acidTint, float3(0.65), 0.55), skin * (1.0 - pop * 0.8));
            float spark = 1.0 - smoothstep(0.12, 0.3, length(in.acidAt - at - float2(-0.3, -0.35) * size) / size);
            col = mix(col, float3(0.66), spark * (1.0 - pop) * 0.8);
        }
        // a soft glint on the swell; it slides as the view moves
        float3 n = normalize(float3(in.acidOff.x * 0.45, 1.0, in.acidOff.y * 0.45));
        float3 eye = normalize(scn_frame.inverseViewTransform[3].xyz - in.acidWorld);
        float3 h = normalize(normalize(float3(-0.35, 0.8, -0.45)) + eye);
        col = mix(col, mix(acidTint, float3(0.65), 0.6), pow(max(dot(n, h), 0.0), 22.0) * 0.6);
        float edge = 1.0 - smoothstep(1.0 - max(fwidth(r) * 1.5, 0.01), 1.0, r);
        float a = mix(0.9, 0.82, deep) * edge * _output.color.a;
        _output.color = float4(min(col, float3(0.68)) * a, a);
        """
    }

    /// The vault has rigid panes. Aurora has soft glass. Both open where the armor grid
    /// is cracked (the game texture's blue channel). Web twin: slimeDomes.ts.
    static func buildSlimeDome(cartridge: WorldCartridge, dome: EpsDomeDef, phase: Float) -> SCNNode {
        let vault = cartridge.hostId == "prism_vault"
        let around = vault ? 18 : 40, up = vault ? 5 : 14
        var corners: [CGPoint] = []
        let middle = sampleTerrainHeight(cartridge: cartridge, x: dome.cx, z: dome.cz)
        var positions: [SCNVector3] = []
        var normals: [SCNVector3] = []
        var indices: [UInt32] = []
        for iy in 0...up {
            let theta = Double(iy) / Double(up) * .pi / 2
            for ix in 0...around {
                let stagger = vault ? 0.5 * Double(iy) : 0
                let phi = (Double(ix) - stagger) / Double(around) * 2 * .pi
                // Every triangle has all three corner weights, including the fan at the top.
                let corner = (ix + iy) % 3
                corners.append(vault ? CGPoint(x: corner == 0 ? 1 : 0, y: corner == 1 ? 1 : 0) : .zero)
                let x = -cos(phi) * sin(theta)
                let y = max(0, cos(theta))
                let z = sin(phi) * sin(theta)
                // the rim follows the cusps; higher up the shell eases back to a true dome over its middle
                let under = sampleTerrainHeight(cartridge: cartridge, x: dome.cx + x * dome.radius, z: dome.cz + z * dome.radius)
                let ground = under + (middle - under) * y
                positions.append(SCNVector3(
                    Float(x * dome.radius), Float(ground - 0.02 + y * dome.radius * 0.8 - middle), Float(z * dome.radius)
                ))
                // the unit direction: the shader makes the dome's own normal and its pattern from it
                normals.append(SCNVector3(Float(x), Float(y), Float(z)))
            }
        }
        let row = UInt32(around + 1)
        for iy in 0..<UInt32(up) {
            for ix in 0..<UInt32(around) {
                let a = iy * row + ix + 1, b = iy * row + ix
                let c = (iy + 1) * row + ix, d = (iy + 1) * row + ix + 1
                indices += [a, b, d, b, c, d]
            }
        }
        let geometry = SCNGeometry(
            // the shared grid texture makes SceneKit ask for texture coordinates, or the shell is not drawn at all
            sources: [
                SCNGeometrySource(vertices: positions), SCNGeometrySource(normals: normals),
                SCNGeometrySource(textureCoordinates: corners)
            ],
            elements: [SCNGeometryElement(indices: indices, primitiveType: .triangles)]
        )
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = RenderBridge.color(hex: 0xFFFFFF)
        material.cullMode = .back
        material.writesToDepthBuffer = false
        material.blendMode = .alpha
        material.shaderModifiers = vault
            ? [.geometry: vaultDomeVertex, .fragment: vaultDomeFragment]
            : [.geometry: slimeDomeVertex, .fragment: slimeDomeFragment]
        material.setValue(
            NSValue(scnVector4: SCNVector4(Float(dome.cx), Float(dome.cz), Float(dome.radius), phase)), forKey: "domeVec"
        )
        material.setValue(
            NSValue(scnVector3: SCNVector3(Float(cartridge.worldWidth), Float(cartridge.worldDepth), 0)), forKey: "domeWorld"
        )
        if !vault { material.setValue(NSNumber(value: Float(0)), forKey: "domeTime") }
        geometry.materials = [material]
        let node = SCNNode()
        node.simdPosition = SIMD3<Float>(Float(dome.cx), Float(middle), Float(dome.cz))
        let shell = SCNNode(geometry: geometry)
        shell.renderingOrder = 6
        shell.castsShadow = false
        node.addChildNode(shell)
        return node
    }

    // The same static, single-sample glass on all graphics tiers. Skip the clock even
    // when Reduce Motion is off. SceneKit expects linear, premultiplied output.
    private static let vaultDomeVertex = """
    #pragma arguments
    float4 domeVec;
    float3 domeWorld;
    #pragma varyings
    float2 paneUV;
    float3 paneCorner;
    float3 paneUnit;
    #pragma body
    float2 corner = _geometry.texcoords[0];
    out.paneCorner = float3(corner, 1.0 - corner.x - corner.y);
    out.paneUnit = _geometry.normal;
    out.paneUV = (domeVec.xy + _geometry.normal.xz * domeVec.z * 0.96) / domeWorld.xy;
    """

    private static let vaultDomeFragment = """
    #pragma arguments
    texture2d<float> surfaceMap;
    #pragma transparent
    #pragma body
    constexpr sampler armourSampler(filter::linear, address::clamp_to_edge);
    float3 pixels = in.paneCorner / max(fwidth(in.paneCorner), float3(0.0001));
    float3 pane = normalize(cross(dfdx(in.paneUnit), dfdy(in.paneUnit)));
    float armour = surfaceMap.sample(armourSampler, in.paneUV).b;
    if (armour < 0.5) { discard_fragment(); }
    float seam = 1.0 - smoothstep(0.18, 1.02, min(pixels.x, min(pixels.y, pixels.z)));
    float foot = 1.0 - smoothstep(0.025, 0.075, in.paneUnit.y);
    float lip = (1.0 - smoothstep(0.57, 0.95, armour)) * smoothstep(0.065, 0.20, in.paneUnit.y);
    float light = abs(dot(pane, float3(-0.50, 0.78, 0.37)));
    float glint = smoothstep(0.90, 0.99, light);
    float3 glass = mix(float3(0.06, 0.21, 0.64), float3(0.08, 0.96, 0.74), light);
    float3 col = mix(glass, float3(0.56, 0.96, 1.0), max(max(seam, foot), glint));
    col = mix(col, float3(1.0, 0.82, 0.33), lip);
    float a = 0.14 + light * 0.17 + 0.27 * seam + 0.54 * foot + 0.53 * lip + 0.20 * glint;
    a = min(a, 0.78) * _output.color.a;
    _output.color = float4(pow(col, float3(2.2)) * a, a);
    """

    private static var slimeDomeVertex: String {
        """
        #pragma arguments
        float4 domeVec;
        float domeTime;
        #pragma varyings
        float3 domeUnit;
        float3 domeAt;
        float domeClock;
        #pragma body
        float clock = domeTime;
        float3 unit = _geometry.normal;
        // at the top both are zero, where the angle has no meaning: the nudge gives it one, or the shell tears there
        float turn = atan2(unit.z, unit.x + 0.000001);
        float breathe = sin(clock * 2.1 + turn * 3.0 + domeVec.w) * sin(clock * 1.4 + unit.y * 5.0 + domeVec.w * 2.0);
        _geometry.position.xyz += unit * domeVec.z * 0.035 * breathe * smoothstep(0.0, 0.35, unit.y);
        out.domeUnit = unit;
        out.domeAt = (scn_node.modelTransform * _geometry.position).xyz;
        out.domeClock = clock;
        """
    }

    /// Screen colours as the web writes them; the brightest is under the near-white mark, and the shell never
    /// covers more than 85 % of what is behind it.
    private static var slimeDomeFragment: String {
        """
        #pragma arguments
        texture2d<float> surfaceMap;
        float4 domeVec;
        float3 domeWorld;
        #pragma transparent
        #pragma body
        constexpr sampler armourSampler(filter::linear, address::clamp_to_edge);
        float2 armourXZ = domeVec.xy + in.domeUnit.xz * domeVec.z * 0.93;
        float2 armourUV = clamp(armourXZ / domeWorld.xy, float2(0.001), float2(0.999));
        float armour = surfaceMap.sample(armourSampler, armourUV).b;
        if (armour < 0.5) { discard_fragment(); }
        float3 n = normalize(float3(in.domeUnit.x, in.domeUnit.y / 0.8, in.domeUnit.z));
        float3 v = normalize(scn_frame.inverseViewTransform[3].xyz - in.domeAt);
        float facing = clamp(dot(n, v), 0.0, 1.0);
        float fres = pow(1.0 - facing, 2.2);
        // a clear line of light round the outline, so the shape reads at once against green plaque
        float outline = 1.0 - smoothstep(0.14, 0.36, facing);
        float turn = atan2(in.domeUnit.z, in.domeUnit.x) / 6.2831853;
        float lon = fract(turn * 12.0);
        float lat = fract(in.domeUnit.y * 2.6 + 0.5);
        float rib = max(1.0 - smoothstep(0.012, 0.045, min(lon, 1.0 - lon)), 1.0 - smoothstep(0.012, 0.045, min(lat, 1.0 - lat)));
        float foot = 1.0 - smoothstep(0.07, 0.17, in.domeUnit.y);
        float lip = 1.0 - smoothstep(0.55, 0.85, armour);
        float band = 0.5 + 0.5 * sin(in.domeUnit.y * 9.0 + turn * 18.85 + in.domeClock * 0.6);
        float glint = smoothstep(0.955, 0.995, dot(n, normalize(v + float3(-0.45, 0.8, 0.2))));
        float3 glass = mix(float3(0.04, 0.48, 0.31), float3(0.14, 0.70, 0.47), band);
        float edge = clamp(fres * 1.2 + outline + foot + lip + rib * 0.55 + glint, 0.0, 1.0);
        float3 col = mix(glass, float3(0.45, 0.86, 0.63), edge);
        float a = min(0.2 + 0.55 * fres + 0.55 * outline + 0.26 * rib + 0.66 * foot + 0.66 * lip + 0.55 * glint, 0.85);
        a *= _output.color.a;
        _output.color = float4(pow(col, float3(2.2)) * a, a);
        """
    }

    // MARK: - Low-Level Procedural Geometry & Material Primitives

    public static func makeGlossyPropMaterial(
        hex: UInt32,
        emissionHex: UInt32? = nil,
        roughness: Float = 0.16,
        metalness: Float = 0.08,
        opacity: Float = 1.0
    ) -> SCNMaterial {
        let mat = SCNMaterial()
        mat.lightingModel = .physicallyBased
        mat.diffuse.contents = RenderBridge.color(hex: hex, alpha: CGFloat(opacity))
        if let emissionHex {
            let emCol = RenderBridge.srgbSIMD3(hex: emissionHex) * 0.28
            #if canImport(UIKit)
            mat.emission.contents = UIColor(red: CGFloat(emCol.x), green: CGFloat(emCol.y), blue: CGFloat(emCol.z), alpha: 1.0)
            #elseif canImport(AppKit)
            mat.emission.contents = NSColor(srgbRed: CGFloat(emCol.x), green: CGFloat(emCol.y), blue: CGFloat(emCol.z), alpha: 1.0)
            #endif
        }
        mat.roughness.contents = NSNumber(value: roughness)
        mat.metalness.contents = NSNumber(value: metalness)
        mat.transparency = CGFloat(opacity)
        return mat
    }

    public static func makeUnlitGlowMaterial(
        hex: UInt32,
        opacity: Float = 1.0,
        additive: Bool = false
    ) -> SCNMaterial {
        let mat = SCNMaterial()
        mat.lightingModel = .constant
        mat.diffuse.contents = RenderBridge.color(hex: hex, alpha: CGFloat(opacity))
        mat.emission.contents = RenderBridge.color(hex: hex, alpha: CGFloat(opacity))
        mat.transparency = CGFloat(opacity)
        if additive {
            mat.blendMode = .add
            mat.writesToDepthBuffer = false
        }
        return mat
    }

    /// A flat soft ring on the ground that fills with light, from the far side round, as its patch gets clean.
    /// Its material takes `ringFill` (0 to 1).
    static func makeFillingRingGeometry(hex: UInt32) -> SCNGeometry {
        let steps = 64
        var positions: [SCNVector3] = []
        var spots: [CGPoint] = []
        var indices: [UInt32] = []
        for i in 0...steps {
            let share = Float(i) / Float(steps)
            let a = share * 2 * .pi
            // clear of the creature's own base
            for (across, r) in [(0, Float(0.88)), (1, Float(1.34))] {
                positions.append(SCNVector3(sin(a) * r, 0, -cos(a) * r))
                spots.append(CGPoint(x: CGFloat(share), y: CGFloat(across)))
            }
            if i < steps {
                let at = UInt32(i * 2)
                indices += [at, at + 1, at + 2, at + 2, at + 1, at + 3]
            }
        }
        let geometry = SCNGeometry(
            sources: [SCNGeometrySource(vertices: positions), SCNGeometrySource(textureCoordinates: spots)],
            elements: [SCNGeometryElement(indices: indices, primitiveType: .triangles)]
        )
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = RenderBridge.color(hex: hex)
        material.isDoubleSided = true
        material.writesToDepthBuffer = false
        material.blendMode = .alpha
        material.shaderModifiers = [
            .geometry: """
            #pragma varyings
            float2 ringSpot;
            #pragma body
            out.ringSpot = _geometry.texcoords[0];
            """,
            .fragment: """
            #pragma arguments
            float ringFill;
            #pragma transparent
            #pragma body
            float soft = 1.0 - smoothstep(0.55, 1.0, abs(in.ringSpot.y * 2.0 - 1.0));
            float lit = 1.0 - smoothstep(ringFill - 0.008, ringFill + 0.008, in.ringSpot.x);
            if (ringFill <= 0.0) { lit = 0.0; }
            // the unfilled part is a darker track, so it shows on a bright cleared floor too
            float share = soft * mix(0.48, 0.95, lit);
            _output.color = float4(_output.color.rgb * mix(0.45, 1.15, lit) * share, share);
            """
        ]
        material.setValue(NSNumber(value: Float(0)), forKey: "ringFill")
        geometry.materials = [material]
        return geometry
    }

    public static func makeOctahedronGeometry(radius r: Float) -> SCNGeometry {
        let verts: [SIMD3<Float>] = [
            SIMD3<Float>(0, r, 0),   // 0 top
            SIMD3<Float>(0, -r, 0),  // 1 bottom
            SIMD3<Float>(r, 0, 0),   // 2 +X
            SIMD3<Float>(0, 0, r),   // 3 +Z
            SIMD3<Float>(-r, 0, 0),  // 4 -X
            SIMD3<Float>(0, 0, -r)   // 5 -Z
        ]
        // 8 flat-shaded CCW faces
        let faces: [(Int, Int, Int)] = [
            (0, 3, 2), (0, 4, 3), (0, 5, 4), (0, 2, 5),
            (1, 2, 3), (1, 3, 4), (1, 4, 5), (1, 5, 2)
        ]
        return makeFlatFacetedGeometry(vertices: verts, faces: faces)
    }

    public static func makeHexagonalPrismGeometry(radius: Float, height: Float) -> SCNGeometry {
        let halfH = height * 0.5
        var verts: [SIMD3<Float>] = [
            SIMD3<Float>(0, halfH, 0),  // 0 top center
            SIMD3<Float>(0, -halfH, 0)  // 1 bottom center
        ]
        for i in 0..<6 {
            let a = (Float(i) / 6.0) * (.pi * 2.0)
            verts.append(SIMD3<Float>(cos(a) * radius, halfH, sin(a) * radius))  // 2..7 top ring
        }
        for i in 0..<6 {
            let a = (Float(i) / 6.0) * (.pi * 2.0)
            verts.append(SIMD3<Float>(cos(a) * radius, -halfH, sin(a) * radius)) // 8..13 bottom ring
        }
        var faces: [(Int, Int, Int)] = []
        for i in 0..<6 {
            let next = (i + 1) % 6
            let t0 = 2 + i
            let t1 = 2 + next
            let b0 = 8 + i
            let b1 = 8 + next
            // Top cap (+Y): sin increases from 0 -> pi/3 (+Z), so (0, t1, t0) has +Y normal
            faces.append((0, t1, t0))
            // Bottom cap (-Y): (1, b0, b1)
            faces.append((1, b0, b1))
            // Side quad outward normal
            faces.append((t0, t1, b0))
            faces.append((t1, b1, b0))
        }
        return makeFlatFacetedGeometry(vertices: verts, faces: faces)
    }

    private static func makeLumpyNuggetGeometry(radius: Float) -> SCNGeometry {
        let segs = 18
        let rings = 12
        let cols = segs + 1
        let rows = rings + 1
        var positions = [Float](repeating: 0, count: cols * rows * 3)
        var uvs = [Float](repeating: 0, count: cols * rows * 2)
        let colors = [Float](repeating: 1, count: cols * rows * 4)

        for iy in 0...rings {
            let v = Float(iy) / Float(rings)
            let phi = v * .pi
            for ix in 0...segs {
                let u = Float(ix) / Float(segs)
                let theta = u * (.pi * 2.0)
                var p = SIMD3<Float>(sin(phi) * cos(theta), cos(phi), sin(phi) * sin(theta)) * radius
                let bump = 1.0 + 0.16 * sin(p.x * 7.1 + 1.3) * sin(p.y * 6.3) + 0.10 * sin(p.z * 9.7 + p.x * 3.0)
                p *= bump
                p.y *= 0.78
                let idx = iy * cols + ix
                positions[idx * 3] = p.x
                positions[idx * 3 + 1] = p.y
                positions[idx * 3 + 2] = p.z
                uvs[idx * 2] = u
                uvs[idx * 2 + 1] = v
            }
        }
        var indices = [UInt32]()
        for iy in 0..<rings {
            for ix in 0..<segs {
                let i00 = UInt32(iy * cols + ix)
                let i10 = i00 + 1
                let i01 = UInt32((iy + 1) * cols + ix)
                let i11 = i01 + 1
                indices.append(contentsOf: [i00, i10, i01, i10, i11, i01])
            }
        }
        let normals = computeSmoothNormals(positions: positions, indices: indices)
        return makeSCNGeometry(positions: positions, normals: normals, uvs: uvs, colors: colors, indices: indices)
    }

    public static func buildHemisphereDomeGeometry(radius: Float, segments: Int = 20) -> SCNGeometry {
        let segs = max(8, segments)
        let rings = max(6, segments / 2)
        let cols = segs + 1
        let rows = rings + 1
        var positions = [Float](repeating: 0, count: cols * rows * 3)
        var uvs = [Float](repeating: 0, count: cols * rows * 2)
        let colors = [Float](repeating: 1, count: cols * rows * 4)

        for iy in 0...rings {
            let v = Float(iy) / Float(rings)
            let phi = v * (.pi * 0.5)
            for ix in 0...segs {
                let u = Float(ix) / Float(segs)
                let theta = u * (.pi * 2.0)
                let idx = iy * cols + ix
                positions[idx * 3] = sin(phi) * cos(theta) * radius
                positions[idx * 3 + 1] = cos(phi) * radius
                positions[idx * 3 + 2] = sin(phi) * sin(theta) * radius
                uvs[idx * 2] = u
                uvs[idx * 2 + 1] = v
            }
        }
        var indices = [UInt32]()
        for iy in 0..<rings {
            for ix in 0..<segs {
                let i00 = UInt32(iy * cols + ix)
                let i10 = i00 + 1
                let i01 = UInt32((iy + 1) * cols + ix)
                let i11 = i01 + 1
                indices.append(contentsOf: [i00, i10, i01, i10, i11, i01])
            }
        }
        let normals = computeSmoothNormals(positions: positions, indices: indices)
        return makeSCNGeometry(positions: positions, normals: normals, uvs: uvs, colors: colors, indices: indices)
    }

    public static func buildSweepArcFanGeometry(innerRadius: Float, outerRadius: Float, arcRad: Float, steps: Int = 24) -> SCNGeometry {
        let n = max(6, steps)
        let vertCount = (n + 1) * 2
        var positions = [Float](repeating: 0, count: vertCount * 3)
        var normals = [Float](repeating: 0, count: vertCount * 3)
        var uvs = [Float](repeating: 0, count: vertCount * 2)
        let colors = [Float](repeating: 1, count: vertCount * 4)

        // Centered along +X (probe forward axis) in XZ plane
        for i in 0...n {
            let u = Float(i) / Float(n)
            let ang = -arcRad * 0.5 + arcRad * u
            let ca = cos(ang)
            let sa = sin(ang)
            let iInner = i * 2
            let iOuter = iInner + 1

            positions[iInner * 3] = ca * innerRadius
            positions[iInner * 3 + 1] = 0
            positions[iInner * 3 + 2] = sa * innerRadius

            positions[iOuter * 3] = ca * outerRadius
            positions[iOuter * 3 + 1] = 0
            positions[iOuter * 3 + 2] = sa * outerRadius

            normals[iInner * 3 + 1] = 1
            normals[iOuter * 3 + 1] = 1

            uvs[iInner * 2] = u; uvs[iInner * 2 + 1] = 0
            uvs[iOuter * 2] = u; uvs[iOuter * 2 + 1] = 1
        }

        var indices = [UInt32]()
        for i in 0..<n {
            let a = UInt32(i * 2)
            let b = a + 1
            let c = a + 2
            let d = a + 3
            indices.append(contentsOf: [a, b, c, b, d, c])
        }
        return makeSCNGeometry(positions: positions, normals: normals, uvs: uvs, colors: colors, indices: indices)
    }

    private static func makeFlatFacetedGeometry(vertices: [SIMD3<Float>], faces: [(Int, Int, Int)]) -> SCNGeometry {
        let vertCount = faces.count * 3
        var positions = [Float](repeating: 0, count: vertCount * 3)
        var normals = [Float](repeating: 0, count: vertCount * 3)
        var uvs = [Float](repeating: 0, count: vertCount * 2)
        let colors = [Float](repeating: 1, count: vertCount * 4)
        var indices = [UInt32](repeating: 0, count: vertCount)

        for (fi, (ia, ib, ic)) in faces.enumerated() {
            let pa = vertices[ia]
            let pb = vertices[ib]
            let pc = vertices[ic]
            let rawN = simd_cross(pb - pa, pc - pa)
            let len = simd_length(rawN)
            let n = len > 1e-7 ? (rawN / len) : SIMD3<Float>(0, 1, 0)

            let tri = [pa, pb, pc]
            for k in 0..<3 {
                let vi = fi * 3 + k
                let p = tri[k]
                positions[vi * 3] = p.x
                positions[vi * 3 + 1] = p.y
                positions[vi * 3 + 2] = p.z
                normals[vi * 3] = n.x
                normals[vi * 3 + 1] = n.y
                normals[vi * 3 + 2] = n.z
                uvs[vi * 2] = Float(k == 1 ? 1 : 0)
                uvs[vi * 2 + 1] = Float(k == 2 ? 1 : 0)
                indices[vi] = UInt32(vi)
            }
        }
        return makeSCNGeometry(positions: positions, normals: normals, uvs: uvs, colors: colors, indices: indices)
    }

    private static func computeSmoothNormals(positions: [Float], indices: [UInt32]) -> [Float] {
        let vertCount = positions.count / 3
        var accum = [Float](repeating: 0, count: positions.count)

        let triCount = indices.count / 3
        for t in 0..<triCount {
            let i0 = Int(indices[t * 3])
            let i1 = Int(indices[t * 3 + 1])
            let i2 = Int(indices[t * 3 + 2])

            let p0 = SIMD3<Float>(positions[i0 * 3], positions[i0 * 3 + 1], positions[i0 * 3 + 2])
            let p1 = SIMD3<Float>(positions[i1 * 3], positions[i1 * 3 + 1], positions[i1 * 3 + 2])
            let p2 = SIMD3<Float>(positions[i2 * 3], positions[i2 * 3 + 1], positions[i2 * 3 + 2])

            let fn = simd_cross(p1 - p0, p2 - p0)
            for iv in [i0, i1, i2] {
                accum[iv * 3] += fn.x
                accum[iv * 3 + 1] += fn.y
                accum[iv * 3 + 2] += fn.z
            }
        }

        for i in 0..<vertCount {
            let v = SIMD3<Float>(accum[i * 3], accum[i * 3 + 1], accum[i * 3 + 2])
            let len = simd_length(v)
            let u = len > 1e-8 ? (v / len) : SIMD3<Float>(0, 1, 0)
            accum[i * 3] = u.x
            accum[i * 3 + 1] = u.y
            accum[i * 3 + 2] = u.z
        }
        return accum
    }

    static func geometry(_ b: ToothModels.Buffers) -> SCNGeometry {
        makeSCNGeometry(positions: b.positions, normals: b.normals, uvs: b.uvs, colors: b.colors, indices: b.indices)
    }

    static func makeSCNGeometry(
        positions: [Float],
        normals: [Float],
        uvs: [Float],
        colors: [Float],
        indices: [UInt32]
    ) -> SCNGeometry {
        let vertCount = positions.count / 3
        let posData = positions.withUnsafeBufferPointer { Data(buffer: $0) }
        let normData = normals.withUnsafeBufferPointer { Data(buffer: $0) }
        let uvData = uvs.withUnsafeBufferPointer { Data(buffer: $0) }
        let colData = colors.withUnsafeBufferPointer { Data(buffer: $0) }
        let idxData = indices.withUnsafeBufferPointer { Data(buffer: $0) }

        let posSrc = SCNGeometrySource(
            data: posData,
            semantic: .vertex,
            vectorCount: vertCount,
            usesFloatComponents: true,
            componentsPerVector: 3,
            bytesPerComponent: 4,
            dataOffset: 0,
            dataStride: 12
        )
        let normSrc = SCNGeometrySource(
            data: normData,
            semantic: .normal,
            vectorCount: vertCount,
            usesFloatComponents: true,
            componentsPerVector: 3,
            bytesPerComponent: 4,
            dataOffset: 0,
            dataStride: 12
        )
        let uvSrc = SCNGeometrySource(
            data: uvData,
            semantic: .texcoord,
            vectorCount: vertCount,
            usesFloatComponents: true,
            componentsPerVector: 2,
            bytesPerComponent: 4,
            dataOffset: 0,
            dataStride: 8
        )
        let colSrc = SCNGeometrySource(
            data: colData,
            semantic: .color,
            vectorCount: vertCount,
            usesFloatComponents: true,
            componentsPerVector: 4,
            bytesPerComponent: 4,
            dataOffset: 0,
            dataStride: 16
        )
        let element = SCNGeometryElement(
            data: idxData,
            primitiveType: .triangles,
            primitiveCount: indices.count / 3,
            bytesPerIndex: 4
        )

        return SCNGeometry(sources: [posSrc, normSrc, uvSrc, colSrc], elements: [element])
    }
}

/// The five acid basins of Geyser Reef. Each district's morph target supplies
/// the wash age to just its own jets. A fourth supplies the common fade, so
/// pausing and Reduce Motion need neither actions nor boxed material updates.
/// Web twin in ReefSpray.ts.
final class ReefSpray {
    let node: SCNNode
    private let inputs = SCNMorpher()
    private var last = SIMD4<Float>(repeating: .nan)

    init?(city: WorldCartridge) {
        guard city.hostId == "geyser_reef", let pools = city.erosionZones, city.districts.count == 3 else { return nil }
        var data: [Float] = []
        var districts: [Int] = []
        var indices: [Int32] = []
        for pool in pools {
            guard let di = city.districts.firstIndex(where: { $0.bounds.contains(x: pool.cx, z: pool.cz) }) else { continue }
            func point(_ angle: Double, _ r: Double) -> SIMD3<Float> {
                let x = pool.cx + cos(angle) * r, z = pool.cz + sin(angle) * r
                let y = ProceduralMeshBuilder.sampleTerrainHeight(cartridge: city, x: x, z: z)
                return [Float(x), Float(y + 0.04), Float(z)]
            }
            for i in 0..<5 {
                let angle = (Double(i * 2) + 0.74) * .pi / 5
                let delay = Double(i * 3 % 5) * 0.028
                let duration = 0.86 - 0.075 * sin(angle) - (i == 1 ? 0.16 : 0)
                let from = point(angle, 0.42 * pool.radius)
                func vertex(_ to: SIMD3<Float>, _ lag: Double, _ life: Double, _ size: Float, _ u: Float, _ v: Float) {
                    data += [from.x, from.y, from.z, to.x, to.y, to.z, Float(delay + lag), Float(life), size, 0, u, v]
                    districts.append(di)
                }
                let end = point(angle, 0.88 * pool.radius)
                for j in 0...16 {
                    let b = Int32(districts.count)
                    vertex(end, 0, duration, -0.145, -1, Float(j) / 16)
                    vertex(end, 0, duration, -0.145, 1, Float(j) / 16)
                    if j > 0 { indices += [b - 2, b, b - 1, b - 1, b, b + 1] }
                }
                for j in 0..<8 {
                    let side = j % 2 == 1 ? -1.0 : 1.0
                    let to = point(angle + side * (0.11 + 0.045 * Double(j)), (j % 3 == 0 ? 0.94 : 0.79) * pool.radius)
                    let lag = Double(j) * 0.069
                    let life = duration * (j % 3 == 0 ? 1.06 : j % 3 == 1 ? 0.79 : 0.55)
                    let size: Float = j % 3 == 0 ? 0.115 : 0.076
                    let b = Int32(districts.count)
                    vertex(to, lag, life, size, -1, -1)
                    vertex(to, lag, life, size, 1, -1)
                    vertex(to, lag, life, size, 1, 1)
                    vertex(to, lag, life, size, -1, 1)
                    indices += [b, b + 1, b + 2, b, b + 2, b + 3]
                }
            }
        }
        guard !indices.isEmpty else { return nil }
        let element = SCNGeometryElement(indices: indices, primitiveType: .triangles)
        let buffer = data.withUnsafeBufferPointer { Data(buffer: $0) }
        var sources = [SCNGeometrySource(vertices: Array(repeating: SCNVector3Zero, count: districts.count))]
        for i in 0..<6 {
            sources.append(SCNGeometrySource(data: buffer, semantic: .texcoord, vectorCount: districts.count,
                usesFloatComponents: true, componentsPerVector: 2, bytesPerComponent: 4, dataOffset: i * 8, dataStride: 48))
        }
        let g = SCNGeometry(sources: sources, elements: [element])
        g.boundingBox = (SCNVector3(0, -1, 0), SCNVector3(64, 8, 32))
        let m = SCNMaterial()
        m.lightingModel = .constant
        m.writesToDepthBuffer = false
        m.isDoubleSided = true
        m.shaderModifiers = [.geometry: Self.vertexShader, .fragment: Self.fragmentShader]
        g.materials = [m]
        node = SCNNode(geometry: g)
        node.name = "ReefSpray"
        node.castsShadow = false
        node.renderingOrder = 3
        node.isHidden = true
        inputs.targets = (0..<4).map { i in
            let positions = districts.map { d in i == 3 ? SCNVector3(0, 1, 0) : SCNVector3(d == i ? 1 : 0, 0, 0) }
            return SCNGeometry(sources: [SCNGeometrySource(vertices: positions)], elements: [element])
        }
        inputs.calculationMode = .additive
        node.morpher = inputs
    }

    func update(age: Double, sealed: [Bool], still: Bool, warm: Bool) {
        guard sealed.count == 3, warm || (age > 0 && age < 1.6 && !(sealed[0] && sealed[1] && sealed[2])) else {
            if !node.isHidden { node.isHidden = true }
            return
        }
        if node.isHidden { node.isHidden = false }
        let t: Float = still || warm ? 0.57 : Float(age)
        let fade: Float = warm ? 0 : Float(0.95 * min(1, age / 0.24, (1.6 - age) / 0.32))
        let values = SIMD4<Float>(sealed[0] ? 0 : t, sealed[1] ? 0 : t, sealed[2] ? 0 : t, fade)
        for i in 0..<4 where values[i] != last[i] {
            inputs.setWeight(CGFloat(values[i]), forTargetAt: i)
        }
        last = values
    }

    private static let vertexShader = """
    #pragma varyings
    float2 jetCorner;
    float jetFade;
    float jetStream;
    #pragma body
    float2 a = _geometry.texcoords[0], b = _geometry.texcoords[1], c = _geometry.texcoords[2];
    float3 start = float3(a.xy, b.x);
    float3 landing = float3(b.y, c.xy);
    float2 timing = _geometry.texcoords[3];
    float size = _geometry.texcoords[4].x;
    float2 corner = _geometry.texcoords[5];
    float age = _geometry.position.x - timing.x;
    float strength = _geometry.position.y;
    float head = saturate(age / timing.y);
    float tail = saturate((age - 0.56) / timing.y);
    bool stream = size < 0.0;
    float t = stream ? clamp(corner.y, tail, head) : head;
    float lift = 9.0 * timing.y * timing.y;
    float3 p = mix(start, landing, t);
    p.y += lift * t * (1.0 - t);
    float4 view = scn_node.modelViewTransform * float4(p, 1.0);
    float2 shift;
    if (stream) {
        float3 tangent = landing - start;
        tangent.y += lift * (1.0 - 2.0 * t);
        float2 dir = (scn_node.modelViewTransform * float4(tangent, 0.0)).xy;
        float2 across = float2(-dir.y, dir.x) / max(length(dir), 0.01);
        float tip = smoothstep(0.0, 0.14, head - t);
        float root = smoothstep(0.0, 0.12, t - (age - 0.56) / timing.y);
        float width = -size * (1.0 - 0.55 * t) * tip * root;
        shift = across * corner.x * width;
    } else {
        float life = smoothstep(0.0, 0.10, t) * (1.0 - smoothstep(0.80, 1.0, t));
        shift = corner * (life * size);
    }
    view.xy += shift;
    float4 clip = scn_frame.projectionTransform * view;
    float screenY = clip.y / max(clip.w, 0.001);
    out.jetFade = strength * smoothstep(-0.64, -0.38, screenY) * (1.0 - smoothstep(0.56, 0.74, screenY));
    out.jetCorner = float2(corner.x, stream ? t : corner.y);
    out.jetStream = stream ? 1.0 : 0.0;
    _geometry.position = scn_node.inverseModelViewTransform * view;
    """

    private static let fragmentShader = """
    #pragma transparent
    #pragma body
    float2 q = in.jetCorner;
    float3 coral = float3(1.0, 0.18, 0.34);
    float rim;
    float3 col;
    if (in.jetStream > 0.5) {
        rim = 0.8 * (1.0 - smoothstep(0.68, 1.0, abs(q.x)));
        col = mix(coral, float3(1.0, 0.65, 0.24), smoothstep(0.05, 0.55, q.y));
        col = mix(col, float3(1.0, 0.95, 0.82), 1.0 - smoothstep(0.06, 0.42, abs(q.x - 0.32)));
    } else {
        float r2 = dot(q, q);
        rim = 1.0 - smoothstep(0.55, 1.0, r2);
        float2 shine = q - float2(-0.29, 0.35);
        col = mix(coral, float3(1.0, 0.89, 0.63), smoothstep(-0.65, 0.58, q.y));
        col = mix(col, float3(1.0), 1.0 - smoothstep(0.03, 0.17, dot(shine, shine)));
    }
    // Match the browser colors in SceneKit's premultiplied linear output.
    float alpha = rim * in.jetFade;
    _output.color = float4(pow(col, float3(2.2)) * alpha, alpha);
    """
}

/// The bursts where a germ popped or a sugar crystal shattered: droplets or shards that fly out and
/// fall, with a thin ring on the enamel. Everything is made with the stage; a pop only moves it.
/// Render thread only.
final class PopBursts {
    enum Kind { case germ, sugar }

    private final class Burst {
        let root = SCNNode()
        let pieces: [SCNNode]
        let rings: [SCNNode]
        var kind = 0
        var age = -1.0

        init(pieces: [SCNNode], rings: [SCNNode]) {
            self.pieces = pieces
            self.rings = rings
            for node in pieces + rings {
                node.isHidden = true
                node.castsShadow = false
                root.addChildNode(node)
            }
            root.isHidden = true
        }
    }

    let rootNode = SCNNode()
    private var bursts: [Burst] = []
    private var next = 0

    /// Germ colour and sugar colour, never white.
    init(germHex: UInt32, sugarHex: UInt32) {
        let hexes = [germHex, sugarHex == 0xFFFFFF ? 0x7C3AED : sugarHex]
        let materials = hexes.map { hex -> SCNMaterial in
            let m = SCNMaterial()
            m.lightingModel = .constant
            let c = RenderBridge.srgbSIMD3(hex: hex) * 0.86
            m.diffuse.contents = PlatformColor(red: CGFloat(c.x), green: CGFloat(c.y), blue: CGFloat(c.z), alpha: 1)
            m.isDoubleSided = true
            m.writesToDepthBuffer = false
            return m
        }
        // round droplets for a germ, long shards for sugar
        let g: Float = 1.618
        let droplet: [SIMD3<Float>] = [
            [-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g],
            [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]
        ].map { (v: SIMD3<Float>) in v * 0.052 }
        let dropletFaces: [Int32] = [
            0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8,
            3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1
        ]
        let shard: [SIMD3<Float>] = [[0, 0.22, 0], [0.08, -0.06, 0.02], [-0.06, -0.07, 0.05], [-0.01, -0.05, -0.08]]
        let shardFaces: [Int32] = [0, 1, 2, 0, 2, 3, 0, 3, 1, 1, 3, 2]

        func pieces(_ shape: [SIMD3<Float>], _ faces: [Int32], _ material: SCNMaterial, turned: Bool) -> (SCNGeometry, [SCNGeometry]) {
            var base: [SCNVector3] = []
            var flown: [SCNVector3] = []
            var fallen: [SCNVector3] = []
            var indices: [Int32] = []
            for i in 0..<12 {
                let angle = Float(i) * (2 * .pi / 12) + Float(i % 3) * 0.17
                let reach = 0.75 + 0.14 * Float((i * 7) % 5)
                let lift = 0.30 + 0.16 * Float((i * 5) % 4)
                let tilt = turned ? simd_quatf(angle: Float(i) * 2.1, axis: simd_normalize(SIMD3<Float>(1, 0.4, 0.7))) : simd_quatf(angle: 0, axis: [0, 1, 0])
                let first = Int32(base.count)
                for v in shape {
                    let p = tilt.act(v)
                    base.append(RenderBridge.scnVec3(p))
                    flown.append(RenderBridge.scnVec3(p + SIMD3<Float>(cos(angle) * reach, lift, sin(angle) * reach)))
                    fallen.append(RenderBridge.scnVec3(p + SIMD3<Float>(0, -0.75, 0)))
                }
                indices += faces.map { $0 + first }
            }
            let element = SCNGeometryElement(indices: indices, primitiveType: .triangles)
            let geometry = SCNGeometry(sources: [SCNGeometrySource(vertices: base)], elements: [element])
            geometry.materials = [material]
            geometry.boundingBox = (SCNVector3(-2, -2, -2), SCNVector3(2, 2, 2))
            return (geometry, [flown, fallen].map { SCNGeometry(sources: [SCNGeometrySource(vertices: $0)], elements: [element]) })
        }
        let drops = pieces(droplet, dropletFaces, materials[0], turned: false)
        let shards = pieces(shard, shardFaces, materials[1], turned: true)

        for _ in 0..<8 {
            let made = [drops, shards].map { mesh, targets -> SCNNode in
                let node = SCNNode(geometry: mesh)
                let morpher = SCNMorpher()
                morpher.targets = targets
                node.morpher = morpher
                return node
            }
            let rings = materials.map { material -> SCNNode in
                let torus = SCNTorus(ringRadius: 0.9, pipeRadius: 0.035)
                torus.ringSegmentCount = 32
                torus.pipeSegmentCount = 6
                torus.materials = [material]
                return SCNNode(geometry: torus)
            }
            let burst = Burst(pieces: made, rings: rings)
            rootNode.addChildNode(burst.root)
            bursts.append(burst)
        }
    }

    /// Starts a burst at a spot: `height` is where the pieces start, `ground` where the ring lies.
    /// With all eight busy the oldest is used again.
    func pop(_ kind: Kind, x: Float, height: Float, ground: Float, z: Float, reducedMotion: Bool) {
        let burst = bursts[next]
        next = (next + 1) % bursts.count
        burst.kind = kind == .germ ? 0 : 1
        burst.age = 0
        burst.root.simdScale = SIMD3<Float>(repeating: 1)
        burst.root.simdPosition = SIMD3<Float>(x, 0, z)
        for i in 0..<2 {
            burst.pieces[i].isHidden = i != burst.kind
            burst.rings[i].isHidden = i != burst.kind
            burst.pieces[i].simdPosition = SIMD3<Float>(0, height, 0)
            burst.rings[i].simdPosition = SIMD3<Float>(0, ground, 0)
        }
        burst.root.isHidden = false
        pose(burst, reducedMotion: reducedMotion)
    }

    /// For a new stage's first frames: one burst of each kind, a speck with its
    /// pieces already moving, so SceneKit builds their pipelines before the first pop.
    func warmUp(at spot: SIMD3<Float>, scale: SIMD3<Float>) {
        for kind in 0..<2 {
            let burst = bursts[kind]
            burst.root.simdPosition = spot
            burst.root.simdScale = scale
            burst.root.opacity = 1
            burst.root.isHidden = false
            burst.pieces[kind].isHidden = false
            burst.rings[kind].isHidden = false
            burst.pieces[kind].morpher?.setWeight(0.01, forTargetAt: 0)
            burst.pieces[kind].morpher?.setWeight(0.01, forTargetAt: 1)
        }
    }

    /// The warm-up's second frame: see-through, as a burst is while it fades.
    func warmFading() {
        for burst in bursts.prefix(2) where burst.age < 0 { burst.root.opacity = 0.99 }
    }

    /// Puts the warm-up's bursts away (one a pop has taken since is left alone).
    func endWarmUp() {
        for burst in bursts where burst.age < 0 {
            burst.root.isHidden = true
            for node in burst.pieces + burst.rings { node.isHidden = true }
        }
    }

    func update(dt: Double, reducedMotion: Bool) {
        for burst in bursts where burst.age >= 0 {
            burst.age += dt
            pose(burst, reducedMotion: reducedMotion)
        }
    }

    private func pose(_ burst: Burst, reducedMotion: Bool) {
        guard let p = AppFeel.popBurst(age: burst.age, reducedMotion: reducedMotion) else {
            burst.age = -1
            burst.root.isHidden = true
            return
        }
        let pieces = burst.pieces[burst.kind]
        pieces.morpher?.setWeight(CGFloat(p.spread), forTargetAt: 0)
        pieces.morpher?.setWeight(CGFloat(p.fall), forTargetAt: 1)
        burst.rings[burst.kind].simdScale = SIMD3<Float>(Float(p.ring), 1, Float(p.ring))
        burst.root.opacity = CGFloat(p.opacity)
    }
}
