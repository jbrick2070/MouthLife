import Foundation
import Metal
import ModelIO
import MouthLifeCore
import os
import SceneKit
import SceneKit.ModelIO
import simd

#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

/// What the player is telling a stage: the stick, a finger on the tooth, and floss, Surge or Scan
/// waiting for the next step. Written by the main thread (touches, the HUD's buttons) and taken
/// by SceneKit's render thread once per step, so it lives behind one lock (`stageInput`): a tap
/// that lands while a step is being put together is kept for the next step, never lost.
private struct StageInput: Sendable {
    var stickMoveX: Double = 0
    var stickMoveZ: Double = 0
    var stickScrubHeld: Bool = false
    var directTouchWorldPos: Vec2?
    var pendingFlossFire: Bool = false
    /// Floss toward this point (the Mac's right-click) ...
    var pendingFlossAimPos: Vec2?
    /// ... or this way from wherever HYDRA-1 is when the step runs (the HUD's direction pad).
    var pendingFlossAimDir: Vec2?
    var pendingRinseFire: Bool = false
    var pendingDiscloseFire: Bool = false
    /// The keyboard, the other mouse buttons and the controller, through the live table (slice 2.4;
    /// iPad and iPhone since 3.3 and 3.4): the main actor's `StageControls` publishes into this
    /// plain-value mailbox, and the step takes it (levels stay; edges are cleared by `take()`). It also
    /// carries the auto-scrub and Fire when full settings, which `clear()` keeps.
    var controls = ControlMailbox()

    /// Forgets the one-shot requests, once a step has taken them.
    mutating func clearPending() {
        pendingFlossFire = false
        pendingFlossAimPos = nil
        pendingFlossAimDir = nil
        pendingRinseFire = false
        pendingDiscloseFire = false
    }
}

public final class MouthLifeSceneController: NSObject, SCNSceneRendererDelegate {
    public let scene = SCNScene()
    public let cameraNode = SCNNode()
    public let camera = SCNCamera()

    // Separate Enamel Material Controllers so Companion Arch & Arcade Stage never contend
    public let companionEnamelController: EnamelMaterialController
    public let arcadeEnamelController: EnamelMaterialController

    public let cosmicNodes: CosmicBackdropNodes
    public let companionNodes: CompanionArchNodes
    public let probeRig: HydraProbeRig
    private let hydraFoils = HydraFoils()
    private var zipLandingTarget: SIMD3<Float>?
    private var stageDeckTop: Float = 0
    private let zipLanding: SCNNode = {
        let ring = SCNTorus(ringRadius: 0.49, pipeRadius: 0.05)
        ring.ringSegmentCount = 32
        ring.pipeSegmentCount = 5
        let gold = SCNMaterial()
        gold.lightingModel = .constant
        gold.diffuse.contents = RenderBridge.color(hex: 0xFFF4B0)
        ring.materials = [gold]
        let node = SCNNode(geometry: ring)
        node.castsShadow = false
        node.isHidden = true
        return node
    }()
    /// The biting edge of a front tooth: the lower end of Home's sky.
    private let homeFrontTeethTop: SIMD3<Double>
    private let companionCrownAnchors: [TouchHit]

    private var activeStageNodes: CartridgeStageNodes?
    /// The stage's city skyline; a child of the stage, rebuilt with it.
    private var activeSkyline: CitySkylineNodes?
    private var activeCartridgeId: String?
    private var cachedArcadeSnapshot: SessionSnapshot?
    private var cachedDistrictBoxes: [AABB2D] = []
    /// A germ's node, with its wheel found once.
    private struct GermNode {
        let node: SCNNode
        let roll: SCNNode?
    }
    private var mutansPool: [Int: GermNode] = [:]
    /// Hidden germ and acid pool nodes, made with the stage: none is built in the middle of play.
    private var popBursts: PopBursts?
    /// Germs popped and crystals shattered since the last frame, filled by the session's events on
    /// the render thread.
    private var pendingPops: [(kind: PopBursts.Kind, pos: Vec2)] = []
    private var stopListeningForPops: (() -> Void)?
    private var spareGerms = Spares<GermNode>()
    private var sparePools = Spares<SCNNode>()
    /// The spares drawn for the stage's first frames (`warmUpEffects`).
    private var warmFramesLeft = 0
    private var warmGerm: GermNode?
    private var warmPool: SCNNode?
    private struct AcidPoolFootprint: Equatable {
        let x: Double
        let z: Double
        let radius: Double
    }
    private var acidPoolNodes: [Int: SCNNode] = [:]
    private var acidPoolFootprints: [Int: AcidPoolFootprint] = [:]
    private var liveMutansIds = Set<Int>(minimumCapacity: 16)
    private var livePoolIds = Set<Int>(minimumCapacity: 16)
    private var deadEntityIds: [Int] = []
    private var districtSealBirthSec: [Float] = [-1, -1, -1, -1]
    private var foamTrail: [FoamTrailSample] = []
    private var lastFoamSampleSec: Float = -10

    // Bound Simulation & Touch State
    public weak var activeSession: WorldSession?
    /// Rubbed from the main thread (UIKit / AppKit input, the coordinator) and stepped and read by
    /// SceneKit's render thread; `CompanionTouchSystem` locks every call, so both sides may use it.
    public let touchSystem = CompanionTouchSystem()
    // Reused every frame for the tooth ripples and sugar splats (no per-frame heap allocation).
    private var rippleScratch: [ActiveTouchRipple] = []
    private var splatScratch: [RenderSplat] = []
    private var rippleUpload = ShadowSafeFrameBuffer<CrownTouchRipple>(capacity: CompanionTouchSystem.maxRipples)
    private var splatUpload = ShadowSafeFrameBuffer<SugarPlaqueSplat>(capacity: CompanionTouchSystem.maxSplats)

    // Camera & Mode State
    public private(set) var appMode: AppMode = .hub
    public var cosmicBeatIndex: Int = 0 {
        didSet {
            cosmicNodes.setCosmicIntroState(visible: appMode == .cosmicIntro, beatIndex: cosmicBeatIndex)
        }
    }
    /// The part of the arrival's picture its bar and story card leave free, from the top left (shares of its width and
    /// height). The screen measures it; the render thread reads it.
    public let cosmicFreeArea = OSAllocatedUnfairLock(initialState: CGRect(x: 0, y: 0.1, width: 1, height: 0.52))

    /// Home upright: the picture's free space for the Earth, in shares of the screen's height: `top` under the top row
    /// (nil: not measured, or a Duo's page; the Earth hangs as it does sideways), `panelTop` the top edge of a panel
    /// that covers the teeth (nil: none).
    public struct HomeSky: Equatable, Sendable {
        public var top: Double?
        public var panelTop: Double?
        /// The left edge of Home's panel where it stands beside the mouth (a phone held sideways; nil: none).
        public var deckLeft: Double?
    }
    public let homeSky = OSAllocatedUnfairLock(initialState: HomeSky())
    /// The last `homeSky` the camera read: the render thread only tries that lock. (The main thread reads it too,
    /// but only before the first frame.)
    private var homeSkySeen = HomeSky()
    /// The Earth's lift and size as shown, eased (render thread only).
    private var homeEarthShown = (lift: 0.0, scale: BrushCamera.homeEarthScale)
    private var homeEarthSnap = true
    private var besideLensKey: SIMD2<Double>?
    /// Home's balloon: built once, off the main thread, when Home has been up a moment; then only ever tried by the
    /// render thread, which keeps what it found.
    private let homeBalloonBuilt = OSAllocatedUnfairLock<HomeBalloonNodes?>(uncheckedState: nil)
    private var homeBalloon: HomeBalloonNodes?
    private var homeBalloonAsked = false
    /// Render thread only: seconds since Home opened.
    private var homeBalloonSec = 0.0
    /// Read from the device's date when Home opens.
    private let homeBalloonHat = OSAllocatedUnfairLock(initialState: HomeBalloonNodes.hatToday())
    public var reducedMotion: Bool = false
    private let requestedQualityTier = OSAllocatedUnfairLock(initialState: QualityTier.ultra)
    public var qualityTier: QualityTier {
        get { requestedQualityTier.withLock { $0 } }
        set {
            requestedQualityTier.withLock { $0 = newValue }
            applyDiveSunQuality()
        }
    }

    /// Test builds only (`--gum-tier=medium|ultra`): the gum's detail, whatever the device's level.
    nonisolated(unsafe) static var testGumTier: QualityTier?
    private var companionGumTier: QualityTier?
    private var stageGumTier: QualityTier?
    private var companionGumShadow = EnamelShaders.GumShadow()
    private var stageGumShadow = EnamelShaders.GumShadow()
    /// Whether the stage gum's haze stands where the score screen wants it.
    private var stageGumHazed = false
    /// The last clock the acid puddles and slime domes were given (nil: this stage's have none yet), and that stage's domes.
    private var effectsClock: Float?
    private weak var effectsStage: CartridgeStageNodes?
    private var domeMaterials: [SCNMaterial] = []
    private var lastVaultArmor: Double?

    /// The gum follows the quality level as the enamel does; written only when it changes.
    private func syncGumTier(_ material: SCNMaterial?, applied: inout QualityTier?) {
        let tier = Self.testGumTier ?? qualityTier
        guard tier != applied, let material else { return }
        applied = tier
        EnamelShaders.setQualityTier(material: material, tier: tier)
    }

    /// A dive's sun: see `setupDiveSun`. Points from the ground toward the sun.
    /// Web twin: DIVE_KEY_DIRECTION in OralLighting.ts (the enamel and gum shaders use it too).
    static let diveKeyDirection = simd_normalize(SIMD3<Float>(-0.25, 0.70, -0.67))
    private let diveSunNode = SCNNode()
    private let diveSun = SCNLight()

    // Companion Sync State
    public var companionSmoothness: Double = 92.0
    public var companionAcidStress: Float = 0.0
    public var pacerElapsedSec: Double = 0.0
    public var pacerInFlossBonus: Bool = false
    /// True while the arcade's pause card is up: the mission does not step (its clock stops too).
    public var arcadePaused: Bool = false
    public var pacerStage: PacerStage = .brushing
    public var pacerFlossToolStyle: FlossToolStyle = .flossPick
    public var pacerMouthwashDurationSec: Double = GameConfig.brushAlongMouthwashBonusSec
    /// True while the brush is paused or a Start card is up (the coordinator keeps it in step): the
    /// Brush-Along camera's clock and the rinse tilt it reads hold still, so the picture stands still
    /// (the brush and the floss pick keep their own motion). Web twin: `PacerVisualState.paused`.
    public var pacerCameraHeld: Bool = false
    private let requestedCrownHighlight = OSAllocatedUnfairLock(initialState: Optional<Int>.none)
    public var highlightedCrownIndex: Int? {
        get { requestedCrownHighlight.withLock { $0 } }
        set { requestedCrownHighlight.withLock { $0 = newValue } }
    }

    // Input State (120Hz Direct Touch Steering + Thumbstick + Orbit)
    // The camera's numbers (limits, gains, framing, follow rates) are `BrushCamera`'s, shared with
    // the web's brushCamera.ts.
    private var hubOrbitYaw = Float(BrushCamera.hubRestYaw)
    private var hubOrbitPitch = Float(BrushCamera.hubRestPitch)
    private var cosmicOrbitYaw: Float = 0.0
    private var brushOrbitOffsetYaw: Float = 0.0
    private var brushOrbitOffsetPitch: Float = 0.0
    private var brushUserDragging: Bool = false
    /// The Brush-Along camera's own clock and its copy of the rinse tilt (see `pacerCameraHeld`). The
    /// clock is the frame's (`sceneNowSec`) less `brushCameraHeldSec`, the time spent held, so it
    /// keeps step with the brush's own motion until the first pause and stands exactly still while held.
    private var brushCameraClockSec: Double = 0
    private var brushCameraHeldSec: Double = 0
    private let rinseBackdrop = RinseBackdrop()
    private var brushCameraSlosh: Float = 0
    private var brushCameraHandheld01: Float = 0
    private var latestPacerCoachState: PacerCoachVisualState?
    private var hasRenderedFirstFrame: Bool = false
    /// A change of screen asked for the camera to snap (not glide) to its new place; the render
    /// thread does it at its next frame, trying this lock, never waiting on it.
    private let snapCameraPending = OSAllocatedUnfairLock(initialState: false)
    /// The stick, the finger on the tooth and the queued floss, Surge and Scan (see `StageInput`).
    /// Created once; taking it never allocates.
    private let stageInput = OSAllocatedUnfairLock(initialState: StageInput())
    /// The stage's controls runtime (slice 2.4; iPad and iPhone since 3.3): the one owner of the live
    /// table, the resolver and the legend signals. Main actor only (the `@MainActor` methods below); the
    /// render thread sees only the mailbox in `StageInput`.
    #if os(macOS)
    private var stageControls = StageControls(stored: ControlSettingsStore().raw(), platform: .mac)
    #else
    private var stageControls = StageControls(stored: ControlSettingsStore().raw(), platform: .ios)
    #endif
    /// Render thread only: the merge's own state (a held Floss's zip; zero again once Floss is let go).
    private var controlsMergeState = ControlMergeState()
    /// iPhone Duo: the hinge's latest pose for Home's mouth, set by the main thread
    /// (`setHingeMouth`) and only ever tried by the render thread, which eases toward it.
    private let hingeMouthTarget = OSAllocatedUnfairLock(initialState: DuoHingeMouth.Pose.away)
    /// Render thread only: the last target read, and what Home's jaws show now.
    private var hingeMouthTargetSeen = DuoHingeMouth.Pose.away
    private var hingeMouthShown = DuoHingeMouth.Pose.away
    /// Render thread only: whether the last frame was Home, so coming back to Home starts the jaw
    /// from nothing (not the pose it had when Home was left).
    private var hingeMouthOnHub = false
    /// Held by the main thread for the whole of `mountStage`, and only ever *tried* by the render
    /// thread around a stage's frame. Mounting swaps what that frame reads and writes (the
    /// session, the stage's nodes, the germ and acid-pool tables, the foam trail), and it can
    /// happen while a stage is on screen: the score screen's next city, a replay. The render
    /// thread never waits for it: while a stage is being mounted it draws the frame it already
    /// has. So the main thread may call SceneKit while holding it without any risk of the two
    /// threads waiting for each other.
    private let stageLock = NSLock()
    private var lastTapTimeSec: Double?
    private var lastTapPt: CGPoint = .zero
    /// Bumped by `resetStageInput` (mode changes, pause, finales, a new stage, a Duo fold). A finger or
    /// mouse button that went down before the bump no longer steers, scrubs or rubs; the viewport
    /// waits for a fresh touch (main thread only).
    public private(set) var pointerEpoch: Int = 0

    // 60Hz Fixed-Step Accumulator + 120Hz Sub-Frame Interpolation State
    private let fixedDt = GameConfig.stageStepSec
    private var accumulator: Double = 0.0
    private var lastRenderTime: TimeInterval?
    /// Seconds drawn since launch, added up as a Double: a Float sum loses the frames' small steps
    /// after hours on screen and the decoration slows, then stops.
    private var sceneClockSec: Double = 0.0
    private var sceneNowSec: Float = 0.0
    private var prevProbePos: Vec2 = Vec2(x: 8, z: 16)
    private var currProbePos: Vec2 = Vec2(x: 8, z: 16)
    private var prevProbeY: Double = 0.5
    private var currProbeY: Double = 0.5
    private var prevProbeFacing: Double = 0
    private var currProbeFacing: Double = 0
    private var prevMutansPos: [Int: Vec2] = [:]
    /// The player's city-stage zoom (1 or 2; the HUD's zoom button sets it and it is kept between
    /// launches under `stageZoomKey`), and the zoom now drawn, which eases toward it.
    nonisolated(unsafe) static var stageZoomChoice: Double = {
        let saved = UserDefaults.standard.double(forKey: stageZoomKey)
        return BrushCamera.stageZoomLevels.contains(saved) ? saved : 1
    }()
    static let stageZoomKey = "mouthlife.stageZoom"
    private var stageZoomShown: Double = 0
    /// Where each rolling germ was last drawn and how far its wheel has turned (radians).
    private var mutansRollState: [Int: SIMD3<Float>] = [:]

    // Smooth Camera Interpolation Vectors
    private var camCurrentPos = SIMD3<Float>(32.0, 26.0, 42.0)
    private var camCurrentLookAt = SIMD3<Float>(32.0, 1.2, 16.0)
    private var viewportHeightPoints: Float = 0
    private var viewportAspect: Float = 0.50 // Portrait default on iPhone

    // Rolling ProMotion Frame Rate Counter, 120Hz Audio Envelope & Gyro Slosh Physics
    private var fpsFrameCount: Int = 0
    private var fpsWindowStart: TimeInterval = 0
    public private(set) var measuredFps: Int = 120
    /// Late frames, for the test diary (test builds only; render thread only).
    private let frameMeterOn = AppDiagnostics.isTestBuild
    private var frameMeter = FrameMeter()
    /// Every `FrameMeter.windowSec`: the summary and the screen it was measured on (main thread).
    public var onFrameMeterSummary: ((FrameMeter.Summary, AppMode) -> Void)?
    private var smoothedAudioBands = SIMD4<Float>.zero
    private var gyroSim = GyroSloshSim()
    private var latestGyroSnapshot: GyroSloshSnapshot = .idle
    private var lastGyroUiPublishSec: Float = -10
    private var lastPublishedHandheld: Bool = false

    // Callbacks to Coordinator (invoked on MainActor)
    public var onSessionStepped: ((SessionSnapshot) -> Void)?
    public var onCompanionCrownRubbed: ((Int?, TouchFeedback) -> Void)?
    public var onCosmicMohsSelected: ((Int) -> Void)?
    public var onFpsUpdated: ((Int) -> Void)?
    public var onMouthwashGyroUpdated: ((GyroSloshSnapshot) -> Void)?

    public func resetMouthwashGyroSession() {
        gyroSim.resetMouthwashSession()
        latestGyroSnapshot = .idle
        lastGyroUiPublishSec = -10
        lastPublishedHandheld = false
    }

    public override init() {
        let device = MTLCreateSystemDefaultDevice()
        self.companionEnamelController = EnamelMaterialController(
            gridWidth: 64,
            gridHeight: 64,
            qualityTier: .ultra,
            device: device
        )
        self.arcadeEnamelController = EnamelMaterialController(
            gridWidth: 256,
            gridHeight: 128,
            qualityTier: .ultra,
            device: device
        )

        self.cosmicNodes = ProceduralMeshBuilder.buildCosmicBackdropNodes(
            cities: HostsAndHistory.allCities
        )
        let builtCompanion = ProceduralMeshBuilder.buildCompanionArchSceneNodes(
            enamelMaterial: companionEnamelController.material
        )
        self.companionNodes = builtCompanion
        let front = builtCompanion.crownFrames[builtCompanion.crownFrames.count / 2]
        self.homeFrontTeethTop = SIMD3<Double>(front.worldPosition) + SIMD3(0, Double(front.halfHeight), 0)
        self.companionCrownAnchors = builtCompanion.crownFrames.map { frame in
            TouchHit(
                x: Double(frame.worldPosition.x),
                y: Double(frame.worldPosition.y + frame.halfHeight * 0.35),
                z: Double(frame.worldPosition.z),
                crownIndex: frame.index
            )
        }
        self.probeRig = ProceduralMeshBuilder.buildHydraProbe()

        super.init()

        // A remap edit on the Controls screen reaches the stage at once (§5.6: setTable lets go).
        NotificationCenter.default.addObserver(self, selector: #selector(controlsEdited), name: ControlsRemap.changedNotification, object: nil)

        // Stage enamel takes the dive's shadows (the companion arch keeps `.constant`).
        Self.useShadowReceivingLighting(arcadeEnamelController.material)
        rippleScratch.reserveCapacity(CompanionTouchSystem.maxRipples)
        splatScratch.reserveCapacity(CompanionTouchSystem.maxSplats)
        setupSceneAndLighting()
    }

    private func setupSceneAndLighting() {
        scene.background.contents = RenderBridge.color(hex: 0x04101C)

        // Camera Configuration
        camera.fieldOfView = CGFloat(GameConfig.cameraBaseFovDeg)
        camera.zNear = GameConfig.cameraNear
        camera.zFar = GameConfig.cameraFar
        // Disable EDR/HDR nit overdrive so highlights stay silky-pearlescent on Apple XDR/HDR displays
        camera.wantsHDR = false
        cameraNode.camera = camera
        cameraNode.simdPosition = camCurrentPos
        scene.rootNode.addChildNode(cameraNode)
        cameraNode.addChildNode(rinseBackdrop.node)
        scene.lightingEnvironment.intensity = 0.30
        // A soft procedural sky for image-based lighting. Without any contents the line above did
        // nothing, so glossy props (gold seals, the glass rinse cup, the probe hull) had nothing to
        // reflect and looked flat. This affects physically based props only; enamel, gums and Earth
        // use their own shaders. To switch it off, delete the next two statements.
        let reflectionSky = MDLSkyCubeTexture(
            name: nil,
            channelEncoding: .uInt8,
            textureDimensions: vector_int2(64, 64),
            turbidity: 0.35,
            sunElevation: 0.62,
            upperAtmosphereScattering: 0.25,
            groundAlbedo: 0.18
        )
        scene.lightingEnvironment.contents = reflectionSky

        // 3-Point Studio Lighting for Arcade Props (HYDRA-1, Sucrose Crystals, Mutans)
        let keyLightNode = SCNNode()
        let keyLight = SCNLight()
        keyLight.type = .directional
        keyLight.intensity = 540
        keyLight.color = RenderBridge.color(hex: 0xFFF7EB)
        keyLightNode.light = keyLight
        keyLightNode.simdEulerAngles = SIMD3<Float>(-0.92, 0.48, 0)
        scene.rootNode.addChildNode(keyLightNode)

        let rimLightNode = SCNNode()
        let rimLight = SCNLight()
        rimLight.type = .directional
        rimLight.intensity = 220
        rimLight.color = RenderBridge.color(hex: 0x38E3F0)
        rimLightNode.light = rimLight
        rimLightNode.simdEulerAngles = SIMD3<Float>(-0.45, -2.45, 0)
        scene.rootNode.addChildNode(rimLightNode)

        let fillLightNode = SCNNode()
        let fillLight = SCNLight()
        fillLight.type = .ambient
        fillLight.intensity = 120
        fillLight.color = RenderBridge.color(hex: 0x7EB8DC)
        fillLightNode.light = fillLight
        scene.rootNode.addChildNode(fillLightNode)
        setupDiveSun()

        // Mount Cosmic Backdrop, Companion Arch, and HYDRA-1 Probe
        scene.rootNode.addChildNode(cosmicNodes.rootNode)
        scene.rootNode.addChildNode(companionNodes.rootNode)
        scene.rootNode.addChildNode(probeRig.rootNode)
        scene.rootNode.addChildNode(probeRig.flossBeamNode)
        Self.configureShadowCasting(probeRig.rootNode)
        probeRig.hullNode.addChildNode(hydraFoils.wings)
        probeRig.flossBeamNode.enumerateHierarchy { node, _ in node.castsShadow = false }
        probeRig.rootNode.isHidden = true
        probeRig.flossBeamNode.isHidden = true
        // The model's soft ground shadow belongs on the stage's tooth only (not the ending's flight).
        probeRig.hullNode.childNode(withName: HydraModel.groundShadowName, recursively: false)?.isHidden = false

        // Initialize Companion Arch in glossy wet Smooth Bask mode with clear portrait/landscape visibility
        companionEnamelController.setHeadlamp(
            worldPos: SIMD3<Float>(32.0, 14.0, 44.0),
            weight: 0.16,
            depthStart: 54.0,
            depthDensity: 0.018
        )
        companionNodes.gingivaMaterial.setValue(
            NSValue(scnVector4: RenderBridge.scnVec4(54.0, 0.018, 0, 0)),
            forKey: "depthCueVec"
        )
        companionEnamelController.setCompanionOverride(
            active: true,
            smoothness01: 0.92,
            fluorideGlow01: 0.40,
            acidStress01: 0.0,
            activeQuadrant: -1
        )
    }

    /// A dive's sun sits low on the far side of the tooth, where the stage's dusk sky glows, so the
    /// shadows it casts fall toward the player instead of hiding behind what cast them. It lights
    /// nothing: the enamel and gum shaders do their own lighting with the same direction, and the
    /// props keep their studio lights. It only casts shadows, drawn by SceneKit in deferred mode as a
    /// darkening pass over the finished frame. That pass skips constant-lit materials, so the stage
    /// enamel and gum are switched to lambert with a black diffuse (see `useShadowReceivingLighting`):
    /// SceneKit's lights then add nothing and the shaders' emission still sets every colour.
    /// Web twin: SunShadowPass.ts. Off on the low tier and outside stages.
    private func setupDiveSun() {
        diveSun.type = .directional
        // SceneKit skips a light at zero intensity, shadows and all; 1 lumen is invisible next to
        // the 540-lumen studio key light on the props.
        diveSun.intensity = 1
        diveSun.castsShadow = true
        diveSun.shadowMode = .deferred
        // Measured off screen: 0.72 darkens shade to about the web's (its shade multiplies by
        // 0.5-0.74); the touch of blue keeps it cool, as shade under an open sky is.
        diveSun.shadowColor = RenderBridge.color(hex: 0x050F29, alpha: 0.72)
        diveSun.shadowRadius = 3
        diveSun.shadowCascadeCount = 1
        diveSun.automaticallyAdjustsShadowProjection = true
        diveSun.maximumShadowDistance = 48
        diveSunNode.name = "DiveSun"
        diveSunNode.light = diveSun
        // A directional light shines along its node's -Z, so it looks from the sun toward the ground.
        diveSunNode.simdLook(at: -Self.diveKeyDirection, up: SIMD3<Float>(0, 1, 0), localFront: SIMD3<Float>(0, 0, -1))
        diveSunNode.isHidden = true
        scene.rootNode.addChildNode(diveSunNode)
        applyDiveSunQuality()
    }

    private func applyDiveSunQuality() {
        let ultra = qualityTier == .ultra
        diveSun.shadowMapSize = ultra ? CGSize(width: 2048, height: 2048) : CGSize(width: 1024, height: 1024)
        diveSun.shadowSampleCount = ultra ? 12 : 6
        syncDiveSunVisibility()
    }

    private func syncDiveSunVisibility() {
        let inStage = appMode == .arcade || appMode == .pulpRescue || appMode == .report
        diveSunNode.isHidden = !inStage || qualityTier == .low
    }

    /// Makes a self-lit shader material (black diffuse, colour written as emission) take the dive's
    /// deferred shadows. Measured off screen: unshadowed, it draws exactly as with `.constant`.
    static func useShadowReceivingLighting(_ material: SCNMaterial?) {
        guard let material else { return }
        material.lightingModel = .lambert
        material.diffuse.contents = PlatformColor.black
        material.ambient.contents = PlatformColor.black
        material.specular.contents = PlatformColor.black
    }

    /// Solid things cast the dive's shadows; glows, rings of light and see-through or additive parts
    /// do not (they are light, not objects). Shader-driven materials (the enamel and gum) are solid;
    /// plain constant materials without a shader are the glows.
    static func configureShadowCasting(_ root: SCNNode) {
        root.enumerateHierarchy { node, _ in
            guard let geometry = node.geometry else { return }
            let isLight = geometry.materials.contains { material in
                material.transparency < 0.999
                    || material.blendMode == .add
                    || !material.writesToDepthBuffer
                    || (material.lightingModel == .constant && material.shaderModifiers == nil)
            }
            if isLight { node.castsShadow = false }
        }
    }

    // MARK: - Mode & Stage Management

    @MainActor public func setMode(_ mode: AppMode, selectedCityId: String = "toronto") {
        let prevMode = appMode
        appMode = mode
        if mode == .hub {
            let hat = HomeBalloonNodes.hatToday()
            homeBalloonHat.withLock { $0 = hat }
        }
        syncDiveSunVisibility()
        let inStage = (mode == .arcade || mode == .pulpRescue || mode == .report)
        let inCompanion = (mode == .hub || mode == .brushAlong)

        companionNodes.rootNode.isHidden = !inCompanion
        activeStageNodes?.rootNode.isHidden = !inStage
        probeRig.rootNode.isHidden = !inStage
        // The Earth backdrop belongs to the hub sky. During Brush-Along the close mirror camera would
        // see it hanging over the teeth (seen in the simulator screenshots), so hide it there.
        cosmicNodes.rootNode.isHidden = inStage || mode == .brushAlong
        if !inStage {
            probeRig.flossBeamNode.isHidden = true
        }
        // A thumb or button held on the way out of a stage never carries into the next screen.
        if prevMode != mode { resetStageInput() }
        // Off the stage screens, the city's skyline and its picture (about 22 MB of graphics memory)
        // go: every stage mounts afresh (`mountStage`), which loads them again.
        if !inStage, activeSkyline != nil {
            stageLock.lock()
            activeSkyline?.rootNode.removeFromParentNode()
            activeSkyline = nil
            stageLock.unlock()
            CityModelLibrary.unload()
        }

        cosmicNodes.setCosmicIntroState(visible: mode == .cosmicIntro, beatIndex: cosmicBeatIndex)
        // Home and the opening stand in a soft night sky; everywhere else keeps the plain dark.
        let night: CGImage? = mode == .hub || mode == .cosmicIntro ? IntroArt.nightSky : nil
        scene.background.contents = night ?? RenderBridge.color(hex: 0x04101C) as Any
        if mode == .cosmicIntro {
            cosmicOrbitYaw = 0
            cosmicNodes.rootNode.simdPosition = SIMD3<Float>(
                Float(GameConfig.earthBackdropPos.x),
                Float(GameConfig.earthBackdropPos.y),
                Float(GameConfig.earthBackdropPos.z)
            )
            cosmicNodes.rootNode.simdScale = SIMD3<Float>(repeating: 1.0)
            cosmicNodes.starfieldNode.simdTransform = matrix_identity_float4x4
            cosmicNodes.enableGentleAutoSpin()
        } else if inCompanion {
            // Frame the glowing 3D Orbital Earth & city beacons calmly in deep space behind the 14-crown arch
            cosmicNodes.rootNode.simdPosition = SIMD3<Float>(32.0, 6.2, -44.0)
            cosmicNodes.rootNode.simdScale = SIMD3<Float>(repeating: Float(BrushCamera.homeEarthScale))
            cosmicNodes.focusOnCity(selectedCityId)
            if mode == .hub {
                companionNodes.setHubModeLayout()
            } else if mode == .brushAlong {
                brushOrbitOffsetYaw = 0
                brushOrbitOffsetPitch = 0
                brushUserDragging = false
                latestPacerCoachState = companionNodes.updatePacerCoaching(
                    elapsedSec: pacerElapsedSec,
                    inFlossBonus: pacerInFlossBonus,
                    pacerStage: pacerStage,
                    flossToolStyle: pacerFlossToolStyle,
                    mouthwashDurationSec: pacerMouthwashDurationSec,
                    nowSec: sceneNowSec,
                    reducedMotion: reducedMotion,
                    cameraClockSec: brushCameraClockSec,
                    cameraRinseSlosh: brushCameraSlosh,
                    cameraRinseHandheld01: brushCameraHandheld01
                )
            }
        }

        if !hasRenderedFirstFrame {
            snapCameraToTarget()
        } else if prevMode != mode {
            // Once frames run the camera is the render thread's: it snaps at its next frame rather
            // than being moved from here mid-frame (agy review BUG-02).
            snapCameraPending.withLock { $0 = true }
        }
    }

    /// Update the ship circling the report with the discovery just earned.
    @MainActor func setHydraInlays(_ inlays: HydraInlays) {
        stageLock.lock()
        defer { stageLock.unlock() }
        hydraFoils.apply(inlays)
    }

    @MainActor public func mountStage(for session: WorldSession, inlays: HydraInlays = HydraInlays()) {
        // The render thread may be in the middle of the old stage's frame (see `stageLock`): wait
        // for that frame to end, then keep it out until the new stage is whole.
        stageLock.lock()
        defer { stageLock.unlock() }
        self.activeSession = session
        listenForPops(session.events)
        stageControls.stageMounted()
        resetStageInput()
        let cart = session.cartridge

        // Tear down old stage nodes
        activeStageNodes?.rootNode.removeFromParentNode()
        for (_, germ) in mutansPool { germ.node.removeFromParentNode() }
        spareGerms = Spares()
        sparePools = Spares()
        warmGerm = nil
        warmPool = nil
        for (_, node) in acidPoolNodes { node.removeFromParentNode() }
        mutansPool.removeAll()
        mutansRollState.removeAll()
        acidPoolNodes.removeAll()
        acidPoolFootprints.removeAll()
        foamTrail.removeAll()
        districtSealBirthSec = [-1, -1, -1, -1]
        // Test builds only (`--sealed=<district>`): that district's gold seal plays 2 s after the stage opens.
        if let district = CitySkylineBuilder.testSealDistrict, district >= 0, district < 4 {
            districtSealBirthSec[district] = sceneNowSec + 2
        }

        if let share = CitySkylineBuilder.testCleanShare {
            _ = session.grid.applyBrush(BrushApplyParams(
                cx: 0, cz: cart.worldDepth / 2, facingRad: 0, arcRad: 7, radius: cart.worldWidth * share, removalPerSec: 1000, dt: 1,
                hasBassUpgrade: true, hasHydroSonicUpgrade: true, sulcusIrritationPerSec: 0, isMovingSweep: true, convertToFluorapatite: false
            ))
        }
        // Initial RGBA upload + stage mesh creation
        _ = session.grid.syncRgbaBuffer(bChannelMode: cart.bChannelMode, chemistry: session.chemistry)
        arcadeEnamelController.bindCartridge(
            cartridge: cart,
            rgbaBytes: session.grid.rgbaBuffer,
            gridWidth: session.grid.gridW,
            gridHeight: session.grid.gridH
        )

        SpriteModels.useModels = qualityTier != .low
        SpriteModels.preload()
        if session.hydraII { hydraFoils.apply(inlays) }
        hydraFoils.wings.isHidden = !session.hydraII
        hydraFoils.drive(speed: 0, zip: false, charged: false, still: true)
        HydraModel.setStageLook(aurora: cart.hostId == "orbit_aurora", on: probeRig)
        let stage = ProceduralMeshBuilder.buildCartridgeStageNodes(
            cartridge: cart,
            enamelMaterial: arcadeEnamelController.material
        )
        Self.useShadowReceivingLighting(stage.gingivaBedNode.geometry?.firstMaterial)
        Self.configureShadowCasting(stage.rootNode)
        if let spray = ReefSpray(city: cart) {
            stage.reefSpray = spray
            stage.rootNode.addChildNode(spray.node)
        }
        zipLandingTarget = nil
        zipLanding.removeFromParentNode()
        zipLanding.isHidden = true
        if session.hydraII { stage.rootNode.addChildNode(zipLanding) }
        // A dome reads the enamel's own plaque grid, so it opens exactly where the armour is cracked; the floor
        // under it keeps a faint footprint.
        for dome in stage.epsDomeNodes.values {
            guard let shell = dome.childNodes.first else { continue }
            shell.castsShadow = false
            shell.geometry?.firstMaterial?.setValue(arcadeEnamelController.uploader.materialProperty, forKey: "surfaceMap")
        }
        if !stage.epsDomeNodes.isEmpty {
            // SceneKit takes the last material given a property as its owner, without keeping it alive: set on the
            // enamel again, or a dome freed with this stage is what a later grid size is reported to.
            arcadeEnamelController.material.setValue(arcadeEnamelController.uploader.materialProperty, forKey: "surfaceMap")
            EnamelShaders.setStageSky(material: arcadeEnamelController.material, hostId: cart.hostId,
                                      gumHex: cart.palette.gingivaHex, domeCalm: cart.hostId == "prism_vault" ? 0.42 : 0.7)
        }
        // Tells the stage gum's shader to take the dive's far-side sun (see gingivaSurfaceModifierMSL).
        stage.gingivaBedNode.geometry?.firstMaterial?.setValue(
            NSValue(scnVector4: RenderBridge.scnVec4(18.0, 0.085, 1.0, CitySkylineBuilder.testOldGum ? 0 : 1)),
            forKey: "depthCueVec"
        )
        stageGumTier = nil
        stageGumShadow = EnamelShaders.GumShadow()
        stageGumHazed = false
        syncGumTier(stage.gingivaBedNode.geometry?.firstMaterial, applied: &stageGumTier)
        if session.hydraII && !SpriteModels.useModels && !SpriteModels.testUseOld {
            stage.compactGerm = SpriteModels.lightGerm
        }
        spareGerms = Spares((0..<GameConfig.maxMutansGlobal).map { _ in Self.makeGerm(on: stage) })
        sparePools = Spares((0..<GameConfig.maxMutansGlobal).map { _ in Self.makeAcidPool(on: stage) })
        let bursts = PopBursts(germHex: 0x84CC16, sugarHex: stage.landmarkColors.sucroseHex)
        stage.rootNode.addChildNode(bursts.rootNode)
        popBursts = bursts
        warmFramesLeft = 3
        scene.rootNode.addChildNode(stage.rootNode)
        self.activeStageNodes = stage
        let skyline = CitySkylineBuilder.build(
            cartridge: cart, models: CitySkylineBuilder.models(for: cart, tier: qualityTier), fine: qualityTier != .low,
            streetProps: qualityTier != .low && !CitySkylineBuilder.testForceFlat, landmarks: qualityTier == .ultra
        )
        if let skyline { stage.rootNode.addChildNode(skyline.rootNode) }
        self.activeSkyline = skyline
        self.activeCartridgeId = cart.id
        self.cachedDistrictBoxes = cart.districts.map(\.bounds)
        arcadeEnamelController.setDistrictSeals(boxes: cachedDistrictBoxes, sealAges: districtSealBirthSec)

        let snap = session.makeSnapshot()
        self.cachedArcadeSnapshot = snap
        prevProbePos = snap.probePos
        currProbePos = snap.probePos
        prevProbeY = snap.probeY
        currProbeY = snap.probeY
        prevProbeFacing = snap.probeFacingRad
        currProbeFacing = snap.probeFacingRad
        accumulator = 0
        // Put the ship's model at this stage's start now. The camera aims at the model, and it
        // would otherwise open on where the last stage's ship stood and pan across the tooth.
        probeRig.rootNode.simdPosition = SIMD3<Float>(Float(snap.probePos.x), Float(snap.probeY + 0.52), Float(snap.probePos.z))
        probeRig.rootNode.simdEulerAngles = SIMD3<Float>(0, Float(-snap.probeFacingRad), 0)

        // Hand the finished stage to SceneKit before `stageLock` lets a frame draw it. Changes made here
        // wait in this thread's transaction until its run loop turns, and a slow first screen can hold that
        // up for several frames. A morpher whose targets are still waiting crashes the render thread when
        // it sets a weight (`warmUpEffects`; seen on an iPhone, 1.3.0 build 27, 2026-12-29).
        // Safe under the lock: the render thread only ever tries it.
        SCNTransaction.flush()
    }

    // MARK: - Queued Actuator Actions From SwiftUI HUD

    // Nothing queues while the stage is paused: a finger lifted after the pause card opened must
    // not fire on Resume (the web's pause card covers the buttons).
    public func requestSmartFloss() {
        guard !arcadePaused else { return }
        stageInput.withLock {
            $0.pendingFlossFire = true
            $0.pendingFlossAimPos = nil
            $0.pendingFlossAimDir = nil
        }
    }

    /// The aim point is worked out by the step that fires it, from where HYDRA-1 is then: the
    /// session belongs to the render thread and is not read from here.
    public func requestDirectionalFloss(dir: Vec2) {
        guard !arcadePaused, activeSession != nil else { return }
        stageInput.withLock {
            $0.pendingFlossFire = true
            $0.pendingFlossAimPos = nil
            $0.pendingFlossAimDir = dir
        }
    }

    public func requestIonRinse() {
        guard !arcadePaused else { return }
        stageInput.withLock { $0.pendingRinseFire = true }
    }

    public func requestDiscloseScan() {
        guard !arcadePaused else { return }
        stageInput.withLock { $0.pendingDiscloseFire = true }
    }

    /// iPhone Duo: how Home's mouth should look for the hinge (`.away` everywhere else).
    public func setHingeMouth(_ pose: DuoHingeMouth.Pose) {
        hingeMouthTarget.withLock { $0 = pose }
    }

    public func setVirtualStick(moveX: Double, moveZ: Double, held: Bool) {
        stageInput.withLock {
            $0.stickMoveX = moveX
            $0.stickMoveZ = moveZ
            $0.stickScrubHeld = held
        }
    }

    // MARK: Controls (slice 2.4; iPad and iPhone since 3.3 and 3.4; main actor only)

    /// The live table the stage plays with (the HUD's legends and the Controls screen read the same).
    @MainActor var controlsTable: BindingTable { stageControls.table }
    /// The stage's controls runtime as it is now (legend signals, the model in force).
    @MainActor var controls: StageControls { stageControls }

    /// The action a token does in the live table, or nil (the adapters pass unbound input on).
    @MainActor func controlAction(_ token: String) -> ControlAction? {
        stageControls.action(token)
    }

    /// A press of a physical token on a lane; returns the immediate actions to act on now. With
    /// `dropEdges`, the edges the press raised on its lane go before they are published (a right-click
    /// bound to Floss fires through its own aimed request, never a second mailbox Floss).
    @MainActor func pressControl(_ token: String, lane: ControlLane, fresh: Bool, aim: Vec2? = nil, dropEdges: Bool = false) -> [ImmediateAction] {
        let out = stageControls.press(token, lane: lane, fresh: fresh, aim: aim)
        if dropEdges { stageControls.dropEdges(lane: lane) }
        publishControls()
        return out
    }

    @MainActor func releaseControl(_ token: String, lane: ControlLane) {
        stageControls.release(token, lane: lane)
        publishControls()
    }

    /// One controller update (slice 2.4): presses, releases and the sticks; returns the immediates.
    @MainActor func applyPadControls(_ out: PadSampler.Output) -> [ImmediateAction] {
        let immediate = stageControls.applyPad(out)
        publishControls()
        return immediate
    }

    /// The controller is armed again (every control seen at rest): no button waits for a release.
    @MainActor func rearmPadControls() {
        stageControls.rearm(.pad, tokens: PadSampler.allTokens)
    }

    /// A let-go of one lane (the keyboard lost focus, a controller lifecycle change, the mouse left the
    /// window), or of every lane when `lane` is nil (a live resize). The pointer and the HUD stay.
    @MainActor func letGoControls(lane: ControlLane? = nil) {
        if let lane { stageControls.letGo(lane: lane) } else { stageControls.letGo() }
        publishControls()
    }

    /// The pointer pressed in the stage (the legends show mouse slots for a while).
    @MainActor func noteControlsPointer() {
        stageControls.notePointer(nowMs: ProcessInfo.processInfo.systemUptime * 1000)
    }

    /// The stored controls settings changed (the Ship 1 toggles; the toggleAutoScrub action): the
    /// table and the hold options follow at once and every hold is kept (a Left Shift already down
    /// starts scrubbing).
    @MainActor func retableControls() {
        stageControls.retable(stored: ControlSettingsStore().raw())
        publishControls()
        onControlsRetabled?()
    }

    /// A remap edit on the Controls screen (2.8: rows, resets, Button names, Swap sticks): the stage
    /// takes the new table at once through `setTable`, which lets go of every hold (§5.6), so a key or
    /// button held through the change counts again only once pressed again. The controller adapter
    /// routes again (its source and stick roles may change).
    @MainActor func setControlsTable() {
        stageControls.setTable(stored: ControlSettingsStore().raw())
        publishControls()
        onControlsRetabled?()
    }

    @objc private func controlsEdited() {
        MainActor.assumeIsolated { setControlsTable() }
    }

    /// The live table changed (slice 2.9): the controller adapter checks which view it reads (mapped
    /// with no controller overrides, unmapped with them) and re-baselines when that changes.
    @MainActor var onControlsRetabled: (() -> Void)?

    /// The toggleAutoScrub action (§2.7): the stored value to write and the new mode, after the
    /// scrub-only reset (never a let-go). The caller stores it and calls `retableControls()`.
    @MainActor func toggleAutoScrubControls() -> (raw: String, scrubMode: ScrubMode) {
        let out = stageControls.toggleAutoScrub(stored: ControlSettingsStore().raw())
        publishControls()
        return out
    }

    @MainActor func setControlsPaused(_ paused: Bool) {
        stageControls.setPaused(paused)
    }

    /// The immediate actions other than Pause (toggleAutoScrub; controlsOverlay from 2.8), from the
    /// keyboard, a mouse button or the controller, with the lane that pressed (the toast names the way
    /// back in that lane's labels). The coordinator acts on them.
    @MainActor var onControlsImmediate: ((ImmediateAction, ControlLane) -> Void)?
    /// Scrub mode Toggle's latch went on or off (the HUD's "Scrub on" pill).
    @MainActor var onScrubLatchChanged: ((Bool) -> Void)?
    private var scrubLatchOn = false

    @MainActor func controlsImmediate(_ action: ImmediateAction, lane: ControlLane) {
        onControlsImmediate?(action, lane)
    }

    /// Hands the resolver's levels and edges to the step, under the one lock. After a let-go the
    /// mailbox is cleared first, so an edge published but not yet taken goes with it.
    @MainActor private func publishControls() {
        let (clear, update) = stageControls.takeUpdate()
        stageInput.withLock {
            if clear { $0.controls.clear() }
            $0.controls.merge(update)
        }
        noteScrubLatch(update)
    }

    /// In scrub mode Toggle the published scrub level is the latch.
    @MainActor private func noteScrubLatch(_ update: ControlMailbox) {
        let on = stageControls.settings.scrubMode == .toggle && update.scrubHeld
        guard on != scrubLatchOn else { return }
        scrubLatchOn = on
        onScrubLatchChanged?(on)
    }

    /// The Prologue's hardness chips pick a 3D crystal.
    public func selectCosmicMohs(_ index: Int) {
        cosmicNodes.selectMohsSpecimen(index)
    }

    /// Lets go of everything a stage was being told: the stick, a finger on the tooth and any floss,
    /// Surge or Scan still waiting for the next step. Called on pause, on leaving a stage, when a
    /// finale starts and when a new stage mounts (web twin: `InputManager.releaseAllInput`, with
    /// `releaseHeldControls` in `TelemetryHudOverlay.setPaused`). On the Mac the controls runtime lets
    /// go too, so a key still down does nothing until pressed again; the auto-scrub and Fire when full
    /// settings are not input and stay (`ControlMailbox.clear`).
    @MainActor public func resetStageInput() {
        stageControls.letGo()
        let (_, update) = stageControls.takeUpdate()
        stageInput.withLock {
            var controls = $0.controls
            controls.clear()
            controls.merge(update)
            $0 = StageInput()
            $0.controls = controls
        }
        noteScrubLatch(update)
        lastTapTimeSec = nil
        pointerEpoch &+= 1
        touchSystem.endTouch()
    }

    /// The Mac's right-click: floss toward the point under the pointer, as on the web (a click with
    /// no ground under it falls back to the automatic aim).
    public func requestFlossToward(_ point: CGPoint, in scnView: SCNView) {
        guard !arcadePaused, appMode == .arcade || appMode == .pulpRescue else { return }
        // The hit test is a SceneKit call: done before the lock is taken, never inside it.
        let aim = arcadeGroundPoint(at: point, in: scnView)
        stageInput.withLock {
            $0.pendingFlossFire = true
            $0.pendingFlossAimPos = aim
            $0.pendingFlossAimDir = nil
        }
    }

    public func spawnCompanionTreatSplats() {
        touchSystem.spawnTreatSplats(anchors: companionCrownAnchors, count: 3)
    }

    // MARK: - Direct Viewport Touch / Pointer Handling (120Hz Responsive)

    public func updateViewportSize(_ size: CGSize, safeBottom: CGFloat = 0) {
        guard size.width > 1, size.height > 1 else { return }
        viewportHeightPoints = Float(size.height)
        // ArcadeHudView puts the 82-point stick and action buttons 12 points above the safe edge.
        stageDeckTop = viewportHeightPoints - Float(safeBottom) - 82 - 12
        viewportAspect = Float(size.width / size.height)
        // Automatically widen vertical FOV in portrait on iPhone so the full 14-crown arch stays lushly framed
        camera.fieldOfView = CGFloat(BrushCamera.fovDeg(aspect: Double(viewportAspect)))
        if !hasRenderedFirstFrame {
            snapCameraToTarget()
        }
    }

    public func handlePointerDown(at point: CGPoint, in scnView: SCNView) {
        let now = Double(sceneNowSec)
        if appMode == .arcade || appMode == .pulpRescue {
            guard !arcadePaused else { return }
            if isDoubleTap(
                prevTimeSec: lastTapTimeSec,
                prevX: Double(lastTapPt.x),
                prevY: Double(lastTapPt.y),
                nowTimeSec: now,
                nowX: Double(point.x),
                nowY: Double(point.y)
            ) {
                requestSmartFloss()
                lastTapTimeSec = nil
            } else {
                lastTapTimeSec = now
                lastTapPt = point
            }
            updateArcadeGroundTarget(at: point, in: scnView)
        } else if appMode == .hub {
            _ = tryRubCompanionCrown(at: point, in: scnView, phase: .down)
        } else if appMode == .cosmicIntro && cosmicBeatIndex == 1 {
            let hits = scnView.hitTest(sceneKitPoint(point, in: scnView), options: [.boundingBoxOnly: false])
            for hit in hits {
                var cur: SCNNode? = hit.node
                while let n = cur {
                    if let name = n.name, name.hasPrefix("mohs_"),
                       let idx = Int(name.replacingOccurrences(of: "mohs_", with: "")),
                       (0...4).contains(idx) {
                        cosmicNodes.selectMohsSpecimen(idx)
                        let cb = onCosmicMohsSelected
                        DispatchQueue.main.async { cb?(idx) }
                        return
                    }
                    cur = n.parent
                }
            }
        } else if appMode == .brushAlong {
            brushUserDragging = true
        }
    }

    public func handlePointerMove(at point: CGPoint, delta: CGSize, in scnView: SCNView) {
        if appMode == .arcade || appMode == .pulpRescue {
            guard !arcadePaused else { return }
            updateArcadeGroundTarget(at: point, in: scnView)
        } else if appMode == .hub {
            if !tryRubCompanionCrown(at: point, in: scnView, phase: .move) {
                // Smoothly orbit the 14-crown arch & 3D Earth sky when dragging open space
                let turned = BrushCamera.hubOrbitDrag(
                    yaw: Double(hubOrbitYaw),
                    pitch: Double(hubOrbitPitch),
                    dxPoints: Double(delta.width),
                    dyPoints: Double(delta.height)
                )
                hubOrbitYaw = Float(turned.yaw)
                hubOrbitPitch = Float(turned.pitch)
            }
        } else if appMode == .cosmicIntro {
            cosmicOrbitYaw = Float(BrushCamera.arrivalOrbitDrag(yaw: Double(cosmicOrbitYaw), dxPoints: Double(delta.width)))
        } else if appMode == .brushAlong {
            brushUserDragging = true
            let turned = BrushCamera.brushOrbitDrag(
                yaw: Double(brushOrbitOffsetYaw),
                pitch: Double(brushOrbitOffsetPitch),
                dxPoints: Double(delta.width),
                dyPoints: Double(delta.height)
            )
            brushOrbitOffsetYaw = Float(turned.yaw)
            brushOrbitOffsetPitch = Float(turned.pitch)
        }
    }

    public func handlePointerUp() {
        stageInput.withLock { $0.directTouchWorldPos = nil }
        brushUserDragging = false
        if appMode == .hub {
            touchSystem.endTouch()
        }
    }

    private func updateArcadeGroundTarget(at point: CGPoint, in scnView: SCNView) {
        guard let target = arcadeGroundPoint(at: point, in: scnView) else { return }
        stageInput.withLock { $0.directTouchWorldPos = target }
    }

    /// Pointer points arrive measured from the view's top-left on every platform (UIKit's way, and
    /// what the Mac view sends so drags orbit the same way as on iPhone). SceneKit's `hitTest` and
    /// `unprojectPoint` on the Mac count from the bottom-left (an unflipped `NSView`), so the point
    /// is turned back before either call. Without this, Mac clicks landed mirrored top to bottom:
    /// a click above HYDRA-1 steered it down (agy review BUG-07, 29 November).
    /// The arithmetic lives in MouthLifeCore (`ScenePoint`, tested); iOS views count from the top-left
    /// like the pointer, so only the Mac's unflipped view turns the point.
    private func sceneKitPoint(_ point: CGPoint, in scnView: SCNView) -> CGPoint {
        #if os(macOS)
        let p = ScenePoint.forSceneKit(x: Double(point.x), y: Double(point.y), viewHeight: Double(scnView.bounds.height), viewIsFlipped: scnView.isFlipped)
        return CGPoint(x: p.x, y: p.y)
        #else
        return point
        #endif
    }

    /// Where a screen point lands on the stage's tooth surface (kept inside the stage), or nil.
    private func arcadeGroundPoint(at point: CGPoint, in scnView: SCNView) -> Vec2? {
        guard let cart = activeSession?.cartridge else { return nil }
        let point = sceneKitPoint(point, in: scnView)
        let nearPt = scnView.unprojectPoint(SCNVector3(Float(point.x), Float(point.y), 0.0))
        let farPt = scnView.unprojectPoint(SCNVector3(Float(point.x), Float(point.y), 1.0))
        let rayOrigin = SIMD3<Float>(Float(nearPt.x), Float(nearPt.y), Float(nearPt.z))
        let rayEnd = SIMD3<Float>(Float(farPt.x), Float(farPt.y), Float(farPt.z))
        let dir = rayEnd - rayOrigin
        guard abs(dir.y) > 1e-4 else { return nil }
        let planeY: Float = 0.55
        let t = (planeY - rayOrigin.y) / dir.y
        guard t > 0 else { return nil }
        let hit = rayOrigin + dir * t
        let wx = max(1.0, min(cart.worldWidth - 1.0, Double(hit.x)))
        let wz = max(1.0, min(cart.worldDepth - 1.0, Double(hit.z)))
        return Vec2(x: wx, z: wz)
    }

    @discardableResult
    private func tryRubCompanionCrown(at point: CGPoint, in scnView: SCNView, phase: TouchPhase) -> Bool {
        let hits = scnView.hitTest(sceneKitPoint(point, in: scnView), options: [.boundingBoxOnly: false])
        guard let hit = hits.first(where: { ($0.node.name ?? "").hasPrefix("crown_") }),
              let name = hit.node.name,
              let idx = Int(name.replacingOccurrences(of: "crown_", with: ""))
        else {
            return false
        }

        let wp = hit.worldCoordinates
        let touchHit = TouchHit(
            x: Double(wp.x),
            y: Double(wp.y),
            z: Double(wp.z),
            crownIndex: idx
        )
        let feedback = touchSystem.registerTouch(
            hit: touchHit,
            phase: phase,
            nowSec: Double(sceneNowSec),
            smoothness: companionSmoothness
        )
        highlightedCrownIndex = idx

        let cb = onCompanionCrownRubbed
        DispatchQueue.main.async {
            cb?(idx, feedback)
        }
        return true
    }

    // MARK: - 120Hz Metal Render Delegate Loop

    public func renderer(_ renderer: any SCNSceneRenderer, updateAtTime time: TimeInterval) {
        // Test builds: how long this frame's own update takes (`FrameMeter`).
        let workStart = frameMeterOn ? ProcessInfo.processInfo.systemUptime : 0
        defer {
            if frameMeterOn { frameMeter.addWork(sec: ProcessInfo.processInfo.systemUptime - workStart) }
        }
        let rawDt: Double
        if let prev = lastRenderTime {
            rawDt = max(0.0, min(0.1, time - prev))
            if frameMeterOn, let summary = frameMeter.add(gapSec: time - prev, at: time) {
                let cb = onFrameMeterSummary
                let mode = appMode
                DispatchQueue.main.async { cb?(summary, mode) }
            }
        } else {
            rawDt = 1.0 / 120.0
            fpsWindowStart = time
        }
        lastRenderTime = time
        let dtFloat = Float(rawDt)
        sceneClockSec += rawDt
        sceneNowSec = Float(sceneClockSec)
        let inRinse = appMode == .brushAlong && pacerStage == .mouthwashBonus
        rinseBackdrop.setVisible(inRinse)
        let holdRinse = inRinse && pacerCameraHeld
        // The Brush-Along camera's clock stands still while the brush is paused or a Start card is
        // up, and runs on from where it stopped afterwards.
        if appMode == .brushAlong && pacerCameraHeld {
            brushCameraHeldSec = Double(sceneNowSec) - brushCameraClockSec
        } else {
            brushCameraClockSec = Double(sceneNowSec) - brushCameraHeldSec
        }

        let motionTime = reducedMotion ? Float(0) : (inRinse ? Float(brushCameraClockSec) : sceneNowSec)

        // 120Hz asymmetric smoothing over 3-band Suno + Synth/SFX audio levels (auto-zeroed for Reduce Motion)
        if reducedMotion {
            smoothedAudioBands = .zero
        } else if !holdRinse {
            let audioStart = frameMeterOn ? ProcessInfo.processInfo.systemUptime : 0
            let target = NativeSoundEngine.shared.sampleAudioReactiveBands().simd
            if frameMeterOn { frameMeter.addAudio(sec: ProcessInfo.processInfo.systemUptime - audioStart) }
            let atk = 1.0 - exp(-28.0 * max(0.001, dtFloat))
            let rel = 1.0 - exp(-8.5 * max(0.001, dtFloat))
            for c in 0..<4 {
                let k = target[c] > smoothedAudioBands[c] ? atk : rel
                smoothedAudioBands[c] += (target[c] - smoothedAudioBands[c]) * k
            }
        }

        // Measure real ProMotion Hz
        fpsFrameCount += 1
        if time - fpsWindowStart >= 0.5 {
            let fps = Int((Double(fpsFrameCount) / (time - fpsWindowStart)).rounded())
            fpsFrameCount = 0
            fpsWindowStart = time
            if fps != measuredFps {
                measuredFps = fps
                let cb = onFpsUpdated
                DispatchQueue.main.async { cb?(fps) }
            }
        }

        // Step 120Hz CoreMotion gyro/gravity slosh & handheld wet-enamel parallax (0-cost no-op when inactive)
        if !holdRinse || reducedMotion {
            let rawMotion = MotionTiltMonitor.shared.latestSample()
            latestGyroSnapshot = gyroSim.step(
                dt: dtFloat,
                gravityX: rawMotion.screenGravityX,
                gravityY: rawMotion.screenGravityY,
                rotationRateMag: rawMotion.rotationRateMag,
                userAccelX: rawMotion.screenUserAccelX,
                userAccelY: rawMotion.screenUserAccelY,
                sensorAvailable: rawMotion.available,
                reducedMotion: reducedMotion
            )
        }

        // Update Cosmic Orbital Earth + Mohs Showcase only when visible
        if !cosmicNodes.rootNode.isHidden {
            cosmicNodes.update(
                dt: dtFloat,
                nowSec: sceneNowSec,
                reducedMotion: reducedMotion,
                audioBands: smoothedAudioBands
            )
        }

        if appMode != .hub { hingeMouthOnHub = false }
        if appMode == .arcade || appMode == .pulpRescue || appMode == .report {
            // Tried, never waited for: while the main thread mounts a new stage, this frame is
            // drawn as it stands (the stage's camera too: it reads the same state).
            if stageLock.try() {
                arcadeEnamelController.setQualityTier(qualityTier)
                syncGumTier(activeStageNodes?.gingivaBedNode.geometry?.firstMaterial, applied: &stageGumTier)
                updateArcadeFrame(rawDt: rawDt, dtFloat: dtFloat, motionTime: motionTime)
                updateCameraRig(dt: dtFloat)
                updateZipLanding()
                stageLock.unlock()
            }
        } else {
            if appMode == .hub || appMode == .brushAlong {
                companionEnamelController.setQualityTier(qualityTier)
                syncGumTier(companionNodes.gingivaMaterial, applied: &companionGumTier)
                updateCompanionFrame(dt: dtFloat, motionTime: motionTime)
            }
            updateCameraRig(dt: dtFloat)
        }
        updateHomeBalloon(dt: rawDt, renderer: renderer)
        hasRenderedFirstFrame = true
    }

    /// The tooth in its balloon, drifting past Home's Earth (see `HomeBalloon`). Nothing is allocated here but the
    /// one request to build it.
    private func updateHomeBalloon(dt: Double, renderer: any SCNSceneRenderer) {
        if homeBalloon == nil, let built = homeBalloonBuilt.withLockIfAvailableUnchecked({ $0 }) { homeBalloon = built }
        guard appMode == .hub, qualityTier != .low else {
            if appMode != .hub { homeBalloonSec = 0 }
            if let balloon = homeBalloon, !balloon.node.isHidden { balloon.node.isHidden = true }
            return
        }
        homeBalloonSec += dt
        guard let balloon = homeBalloon else {
            if !homeBalloonAsked && homeBalloonSec > 2 { buildHomeBalloon(for: renderer) }
            return
        }
        let held = HomeBalloonNodes.testAt
        let progress = held ?? HomeBalloon.at(sec: homeBalloonSec, reducedMotion: reducedMotion)
        guard progress >= 0 else {
            if !balloon.node.isHidden { balloon.node.isHidden = true }
            return
        }
        let pose = HomeBalloon.pose(progress: progress, sec: homeBalloonSec, reducedMotion: reducedMotion)
        let radius = Float(GameConfig.earthBackdropRadius) * cosmicNodes.rootNode.simdScale.x
        let right = cameraNode.simdWorldRight, up = cameraNode.simdWorldUp, back = -cameraNode.simdWorldFront
        let earth = cosmicNodes.rootNode.simdPosition
        var at = earth + (right * Float(pose.offset.x) + up * Float(pose.offset.y) + back * Float(pose.offset.z)) * radius

        // where things land in the picture
        let aspect = Double(viewportAspect)
        let fov = BrushCamera.fovDeg(aspect: aspect)
        let shift = BrushCamera.homeBesideShift(deckLeft: homeDeckBeside, aspect: aspect)
        let seen = cameraNode.simdConvertPosition(at, from: nil)
        let ahead = Double(-seen.z)
        let drawn = HomeBalloon.drawnHeight(radius: Double(radius), ahead: ahead, verticalFovDeg: fov)
        let size = radius * Float(drawn)
        func across(_ right: Double, _ ahead: Double) -> Double {
            HomeBalloon.across(right: right, ahead: ahead, aspect: aspect, verticalFovDeg: fov, shift: shift)
        }
        let halfWidth = across(Double(seen.x) + balloon.width * Double(size) / 2, ahead) - across(Double(seen.x), ahead)
        var grown = 1.0
        if reducedMotion {
            // it stands still: all of it in the picture, beside the Earth, or none
            let middle = cameraNode.simdConvertPosition(earth, from: nil)
            let earthAcross = across(Double(middle.x), Double(-middle.z))
            let earthHalf = across(Double(middle.x + radius), Double(-middle.z)) - earthAcross
            guard let move = HomeBalloon.stillShift(
                across: across(Double(seen.x), ahead), halfWidth: halfWidth, earthAcross: earthAcross, earthHalf: earthHalf
            ) else {
                if !balloon.node.isHidden { balloon.node.isHidden = true }
                return
            }
            at += right * Float(move * ahead * tan(fov * .pi / 360) * aspect)
        } else {
            // an end of the way in view: it grows out of it, or shrinks into it
            let tanHalf = tan(fov * .pi / 360)
            func inView(_ end: SIMD3<Double>) -> Bool {
                let place = earth + (right * Float(end.x) + up * Float(end.y) + back * Float(end.z)) * radius
                let p = cameraNode.simdConvertPosition(place, from: nil)
                return abs(across(Double(p.x), Double(-p.z))) < 1 + halfWidth && abs(Double(p.y)) < 1.2 * Double(-p.z) * tanHalf
            }
            if progress < HomeBalloon.growShare, inView(HomeBalloon.from) { grown = HomeBalloon.grown(along: progress) }
            if progress > 1 - HomeBalloon.growShare, inView(HomeBalloon.to) { grown = HomeBalloon.grown(along: 1 - progress) }
        }
        let scale = size * Float(grown)
        let hidden = scale < size * 0.02
        if balloon.node.isHidden != hidden { balloon.node.isHidden = hidden }
        if let hat = homeBalloonHat.withLockIfAvailable({ $0 }), balloon.hat.isHidden == hat { balloon.hat.isHidden = !hat }
        balloon.node.simdPosition = at
        balloon.node.simdScale = SIMD3<Float>(repeating: max(scale, size * 0.02))
        balloon.node.simdOrientation = cameraNode.simdWorldOrientation * simd_quatf(angle: Float(pose.lean), axis: SIMD3<Float>(0, 0, 1))
    }

    /// Its shapes and shaders are readied before it joins the scene, so its first frame costs no more than the next.
    private func buildHomeBalloon(for renderer: any SCNSceneRenderer) {
        homeBalloonAsked = true
        nonisolated(unsafe) weak let view: (any SCNSceneRenderer)? = renderer
        DispatchQueue.global(qos: .utility).async { [weak self] in
            guard let built = HomeBalloonNodes() else { return }
            nonisolated(unsafe) let balloon = built
            DispatchQueue.main.async {
                view?.prepare([balloon.node]) { _ in
                    DispatchQueue.main.async {
                        guard let self else { return }
                        balloon.node.isHidden = true
                        self.scene.rootNode.addChildNode(balloon.node)
                        self.homeBalloonBuilt.withLockUnchecked { $0 = balloon }
                    }
                }
            }
        }
    }

    private func updateCompanionFrame(dt: Float, motionTime: Float) {
        touchSystem.step(dt: Double(dt), nowSec: Double(sceneNowSec))
        if appMode == .hub {
            if !hingeMouthOnHub {
                hingeMouthShown = .away
                hingeMouthTargetSeen = .away
                hingeMouthOnHub = true
            }
            updateHingeMouth(dt: Double(dt))
        }

        // Subtle 120Hz wet-enamel specular glint as the user naturally tilts the iPhone in hand
        let gyro = latestGyroSnapshot
        companionEnamelController.setHeadlamp(
            worldPos: SIMD3<Float>(
                32.0 + gyro.parallaxX * 12.5,
                14.0 + gyro.parallaxY * 7.0,
                44.0
            ),
            weight: 0.16,
            depthStart: 54.0,
            depthDensity: 0.018
        )

        let activeQuad: Int
        var completedQuadMask: Int = 0
        var activeSurfaceIdx: Int = -1
        var preEcho01: Float = 0.0
        var upcomingQuad: Int = -1
        var pacerFoamOrigin: Vec2 = .zero
        var pacerFoamStrength: Float = 0
        var flossCue = SIMD4<Float>.zero
        var rinseGyroEncoding: Vec2 = .zero

        if appMode == .brushAlong {
            touchSystem.fadeSplatsForPacer(elapsedSec: pacerElapsedSec)
            if !brushUserDragging {
                // Let go, a finger's turn eases back to the guided view.
                brushOrbitOffsetYaw = Float(BrushCamera.easeBackOffset(Double(brushOrbitOffsetYaw), dt: Double(dt)))
                brushOrbitOffsetPitch = Float(BrushCamera.easeBackOffset(Double(brushOrbitOffsetPitch), dt: Double(dt)))
            }
            // The camera keeps the tilt it last read while held, so a paused rinse stands still.
            if !pacerCameraHeld {
                brushCameraSlosh = gyro.sloshPosition
                brushCameraHandheld01 = gyro.handheldBlend01
            }
            let coach = companionNodes.updatePacerCoaching(
                elapsedSec: pacerElapsedSec,
                inFlossBonus: pacerInFlossBonus,
                pacerStage: pacerStage,
                flossToolStyle: pacerFlossToolStyle,
                mouthwashDurationSec: pacerMouthwashDurationSec,
                gyroSloshX: gyro.sloshPosition,
                gyroPump01: gyro.pumpPulse01,
                gyroHandheld01: gyro.handheldBlend01,
                nowSec: sceneNowSec,
                reducedMotion: reducedMotion,
                cameraClockSec: brushCameraClockSec,
                cameraRinseSlosh: brushCameraSlosh,
                cameraRinseHandheld01: brushCameraHandheld01,
                previousRinse: latestPacerCoachState?.rinse
            )
            latestPacerCoachState = coach
            activeQuad = coach.activeQuadrant
            completedQuadMask = coach.completedQuadMask
            activeSurfaceIdx = coach.activeSurfaceIdx
            preEcho01 = coach.preEcho01
            upcomingQuad = coach.upcomingQuadrant
            companionEnamelController.setHighlightedCrown(
                index: coach.activeCrownIndex >= 0 ? coach.activeCrownIndex : nil,
                pulse01: 1.0
            )
            pacerFoamOrigin = Vec2(x: Double(coach.contactWorldPos.x), z: Double(coach.contactWorldPos.z))
            switch pacerStage {
            case .brushing:
                pacerFoamStrength = 0.90
            case .flossBonus:
                if coach.flossCue.w != 0 && !pacerCameraHeld {
                    flossCue = coach.flossCue
                    flossCue.w *= 0.5 * viewportHeightPoints
                }
                pacerFoamStrength = 0.42
            case .mouthwashBonus:
                rinseBackdrop.update(
                    dt: dt, finish: Float(coach.rinse?.finish01 ?? 0),
                    target: Float(RinseFrame.slosh(elapsedSec: pacerElapsedSec, gyro: gyro)),
                    held: pacerCameraHeld, reducedMotion: reducedMotion
                )
                pacerFoamStrength = 0.64 + gyro.pumpPulse01 * gyro.handheldBlend01 * 0.30
                rinseGyroEncoding = Vec2(x: Double(gyro.sloshPosition), z: Double(gyro.handheldBlend01))
                let handheldChanged = (gyro.isHandheld != lastPublishedHandheld)
                if gyro.didTriggerSplash || handheldChanged || (sceneNowSec - lastGyroUiPublishSec >= 0.045) {
                    lastGyroUiPublishSec = sceneNowSec
                    lastPublishedHandheld = gyro.isHandheld
                    if let cb = onMouthwashGyroUpdated {
                        DispatchQueue.main.async { cb(gyro) }
                    }
                }
            }
        } else {
            activeQuad = -1
            companionEnamelController.setHighlightedCrown(index: highlightedCrownIndex, pulse01: 1.0)
            companionNodes.updatePolishHalo(
                smoothnessIndex: companionSmoothness,
                nowSec: sceneNowSec,
                reducedMotion: reducedMotion,
                audioBands: smoothedAudioBands
            )
        }

        let smooth01 = CitySkylineBuilder.testMouthSmoothness ?? Float(min(1.0, max(0.0, companionSmoothness / 100.0)))
        companionEnamelController.setCompanionOverride(
            active: true,
            smoothness01: smooth01,
            fluorideGlow01: smooth01 > 0.84 ? 0.55 : 0.15,
            acidStress01: companionAcidStress,
            activeQuadrant: activeQuad,
            completedQuadMask: completedQuadMask,
            activeSurfaceIdx: activeSurfaceIdx,
            preEcho01: preEcho01,
            upcomingQuadrant: upcomingQuad
        )
        companionEnamelController.setFlossCue(flossCue)
        companionEnamelController.updateFrameUniforms(
            EnamelFrameUniforms(
                nowSec: sceneNowSec,
                motionTimeSec: motionTime,
                rinseOrigin: rinseGyroEncoding,
                probePosition: pacerFoamOrigin,
                probeFoamRadius: 1.55,
                probeFoamStrength: pacerFoamStrength,
                audioBands: smoothedAudioBands
            )
        )

        // Ripples and splats: copied out of the touch system under its lock into reused buffers, then
        // into the shader slots, without a heap allocation per frame.
        let rippleNowSec = Double(sceneNowSec)
        touchSystem.fillActiveRipples(nowSec: rippleNowSec, into: &rippleScratch)
        rippleUpload.refill(
            with: { out in
                for r in self.rippleScratch {
                    out.append(
                        CrownTouchRipple(
                            position: SIMD3<Float>(Float(r.x), Float(r.y), Float(r.z)),
                            // The ripple's own start (now - age): steady from frame to frame, so the
                            // shader's shadow check does not re-upload an unchanged ripple.
                            startTime: Float(rippleNowSec - r.ageSec)
                        )
                    )
                }
            },
            deliver: { ripples in
                self.companionEnamelController.setTouchRipples(ripples)
            }
        )

        touchSystem.fillRenderSplats(into: &splatScratch)
        splatUpload.refill(
            with: { out in
                for s in self.splatScratch {
                    out.append(
                        SugarPlaqueSplat(
                            position: SIMD3<Float>(Float(s.x), Float(s.y), Float(s.z)),
                            amount: Float(s.amount)
                        )
                    )
                }
            },
            deliver: { splats in
                self.companionEnamelController.setSugarSplats(splats)
                self.companionNodes.updateSugarSplats(splats)
            }
        )
        EnamelShaders.updateGingivaMaterial(
            companionNodes.gingivaMaterial,
            shadow: &companionGumShadow,
            motionTimeSec: motionTime,
            audioBass: smoothedAudioBands.x,
            audioHigh: smoothedAudioBands.z
        )
    }

    private func updateArcadeFrame(rawDt: Double, dtFloat: Float, motionTime: Float) {
        guard let session = activeSession else { return }
        let cart = session.cartridge

        if arcadePaused {
            accumulator = 0
        }
        if appMode != .report && !session.isCompleted && !arcadePaused {
            accumulator = min(0.12, accumulator + rawDt)
            var didStep = false
            var steppedSnapshot: SessionSnapshot?

            while accumulator >= fixedDt && !session.isCompleted {
                prevProbePos = currProbePos
                prevProbeY = currProbeY
                prevProbeFacing = currProbeFacing
                prevMutansPos.removeAll(keepingCapacity: true)
                for m in session.mutans {
                    prevMutansPos[m.id] = m.pos
                }

                // Taken and cleared in one go, so a tap from the main thread is in this step or
                // the next, never dropped between the two.
                let held = stageInput.withLock { input -> StageInput in
                    var taken = input
                    taken.controls = input.controls.take()
                    input.clearPending()
                    return taken
                }
                var aimWorldPos = held.pendingFlossAimPos
                if aimWorldPos == nil, let dir = held.pendingFlossAimDir {
                    aimWorldPos = Vec2(
                        x: session.probePos.x + dir.x * GameConfig.flossLength,
                        z: session.probePos.z + dir.z * GameConfig.flossLength
                    )
                }
                let input = SessionInputCommand(
                    moveX: held.stickMoveX,
                    moveZ: held.stickMoveZ,
                    directTargetWorldPos: held.directTouchWorldPos,
                    scrubHeld: held.stickScrubHeld || (held.directTouchWorldPos != nil),
                    aimWorldPos: aimWorldPos,
                    fireFlossRequested: held.pendingFlossFire,
                    fireRinseRequested: held.pendingRinseFire,
                    fireDiscloseRequested: held.pendingDiscloseFire
                )
                // The keyboard, the other mouse buttons and the controller through the live table (on
                // every OS since 3.3 and 3.4; an empty mailbox leaves the touch command as it is): the
                // digital move wins, then the stick, then the base; auto-scrub on the final move; Fire
                // when full only once the meter filled during play (ControlMerge.merge).
                let merged = ControlMerge.merge(input, held.controls, probe: session.probePos, flossLength: GameConfig.flossLength,
                                                zipActive: session.probeZip != nil, surgeAutoReady: session.surgeAutoFireReady,
                                                state: &controlsMergeState)
                session.step(dt: fixedDt, input: merged)
                accumulator -= fixedDt
                didStep = true

                let snap = session.makeSnapshot()
                currProbePos = snap.probePos
                currProbeY = snap.probeY
                currProbeFacing = snap.probeFacingRad
                steppedSnapshot = snap
                cachedArcadeSnapshot = snap

                if let beam = snap.flossBeamSegment, snap.flossBeamRemaining > 0.16 {
                    let yA = Float(sampleTerrainHeight(cartridge: cart, x: beam.a.x, z: beam.a.z) + 0.45)
                    let yB = Float(sampleTerrainHeight(cartridge: cart, x: beam.b.x, z: beam.b.z) + 0.45)
                    probeRig.triggerFlossBeam(
                        from: SIMD3<Float>(Float(beam.a.x), yA, Float(beam.a.z)),
                        to: SIMD3<Float>(Float(beam.b.x), yB, Float(beam.b.z)),
                        zipped: snap.probeZip != nil
                    )
                }
            }

            if didStep, let snap = steppedSnapshot {
                // Upload only the dirty RGBA sub-rectangle to Metal shared memory (~0.005 ms)
                if session.grid.syncRgbaBuffer(bChannelMode: cart.bChannelMode, chemistry: session.chemistry) {
                    arcadeEnamelController.uploadDirtySurface(
                        rgbaBytes: session.grid.rgbaBuffer,
                        width: session.grid.gridW,
                        height: session.grid.gridH,
                        dirtyRect: session.grid.lastSyncedRect
                    )
                }

                // Track newly sealed 24k Gold districts
                for (i, sealed) in snap.sealedDistricts.enumerated() where i < 4 {
                    if sealed && districtSealBirthSec[i] < 0 {
                        districtSealBirthSec[i] = sceneNowSec
                    }
                }

                let cb = onSessionStepped
                DispatchQueue.main.async { cb?(snap) }
            }
        }

        // Sub-Frame 120Hz Interpolation (alpha in 0..1)
        let alpha = appMode == .report ? 1.0 : max(0.0, min(1.0, accumulator / fixedDt))
        let interpX = prevProbePos.x + (currProbePos.x - prevProbePos.x) * alpha
        let interpZ = prevProbePos.z + (currProbePos.z - prevProbePos.z) * alpha
        let interpY = prevProbeY + (currProbeY - prevProbeY) * alpha
        let interpFacing = interpolateAngle(from: prevProbeFacing, to: currProbeFacing, t: alpha)

        // The ship's model rides over the bumps under its whole hull, not just the point under its middle
        // (owner, 2026-12-18): look only, the play keeps the point.
        let hullGround = groundUnder(cartridge: cart, x: interpX, z: interpZ, radius: GameConfig.probeRadius)
        let hullHeight = Float(max(interpY, hullGround) + 0.52)
        probeRig.rootNode.simdPosition = SIMD3<Float>(Float(interpX), hullHeight, Float(interpZ))
        arcadeEnamelController.setHydraSight(active: appMode == .arcade && session.hydraII,
                                             height: hullHeight, facing: Float(interpFacing))
        probeRig.rootNode.simdEulerAngles = SIMD3<Float>(0, Float(-interpFacing), 0)

        let snap = cachedArcadeSnapshot ?? session.makeSnapshot()
        if appMode == .arcade, snap.vaultGoal == .closer || snap.vaultGoal == .edges {
            arcadeEnamelController.setVaultRim(cart.epsDomes?.first {
                hypot(snap.probePos.x - $0.cx, snap.probePos.z - $0.cz) < 5.2
            })
        } else {
            arcadeEnamelController.setVaultRim(nil)
        }
        activeSkyline?.update(
            dt: dtFloat,
            nowSec: motionTime,
            cleanRatios: snap.districtCleanRatios,
            sealed: snap.sealedDistricts,
            reducedMotion: reducedMotion
        )
        if cachedArcadeSnapshot == nil {
            cachedArcadeSnapshot = snap
        }
        hydraFoils.drive(speed: snap.probeSpeed, zip: snap.probeZip != nil, charged: snap.hydraCharge > 0,
                         still: reducedMotion || arcadePaused || appMode == .report)
        probeRig.updateAnimation(
            dt: dtFloat,
            nowSec: sceneNowSec,
            probeSpeed: Float(snap.probeSpeed),
            isScrubbing: snap.scrubActive && !arcadePaused,
            surgeFraction01: Float(snap.surgeMeter / GameConfig.surgeMax),
            audioBass: smoothedAudioBands.x,
            reducedMotion: reducedMotion
        )

        // No brushing foam behind the pause card (web twin: scrubbingActive in main.ts).
        if snap.scrubActive && !arcadePaused && sceneNowSec - lastFoamSampleSec > 0.09 {
            lastFoamSampleSec = sceneNowSec
            foamTrail.insert(
                FoamTrailSample(
                    x: Float(interpX),
                    z: Float(interpZ),
                    birthTime: sceneNowSec,
                    strength: 1.0
                ),
                at: 0
            )
            if foamTrail.count > 6 { foamTrail.removeLast() }
        }

        // Update Enamel Biophysics Uniforms (Disclosing Scan, Fluoride Rinse Wave, Gold Seals, Foam, 3-Band Audio)
        let discloseProg = snap.discloseActiveRemaining > 0
            ? Float(1.0 - snap.discloseActiveRemaining / GameConfig.discloseDurationSec)
            : 0
        let rinseProg = snap.rinseWaveRemaining > 0
            ? Float(1.0 - snap.rinseWaveRemaining / GameConfig.rinseWaveDurationSec)
            : 0

        arcadeEnamelController.updateFrameUniforms(
            EnamelFrameUniforms(
                nowSec: sceneNowSec,
                motionTimeSec: motionTime,
                discloseOrigin: snap.discloseOrigin,
                discloseRadius: discloseProg * Float(GameConfig.discloseWaveRadius),
                discloseStrength: snap.discloseActiveRemaining > 0 ? 1.0 : 0.0,
                rinseOrigin: snap.rinseWaveOrigin,
                rinseRadius: rinseProg * Float(snap.rinseWaveRadius),
                rinseStrength: snap.rinseWaveRemaining > 0 ? Float(snap.rinseWaveRemaining / GameConfig.rinseWaveDurationSec) : 0.0,
                bufferedRinse: snap.bufferedRinse,
                probePosition: Vec2(x: interpX, z: interpZ),
                probeFoamRadius: Float(snap.effectiveBrushRadius),
                // No brushing glow behind the pause card (the last snapshot may still say scrubbing).
                probeFoamStrength: snap.scrubActive && !arcadePaused ? 1.0 : 0.2,
                acidStress: snap.stephanTimerSec > 0 ? 0.65 : 0.0,
                audioBands: smoothedAudioBands
            )
        )
        if let arcadeGumMat = activeStageNodes?.gingivaBedNode.geometry?.firstMaterial {
            EnamelShaders.updateGingivaMaterial(
                arcadeGumMat,
                shadow: &stageGumShadow,
                motionTimeSec: motionTime,
                audioBass: smoothedAudioBands.x,
                audioHigh: smoothedAudioBands.z,
                headlamp: SIMD4<Float>(Float(interpX), Float(interpY + 2.4), Float(interpZ), 0.85)
            )
        }
        arcadeEnamelController.setHeadlamp(
            worldPos: SIMD3<Float>(Float(interpX), Float(interpY + 2.4), Float(interpZ)),
            weight: 0.85,
            depthStart: appMode == .report ? Float(BrushCamera.reportHazeStart) : 28.0,
            depthDensity: appMode == .report || !session.hydraII ? 0.045
                : (cart.hostId == "geyser_reef" ? 0.055 : cart.hostId == "prism_vault" ? 0.036 : 0.049)
        )
        // The score screen's camera stands farther off than a dive's: the gum's haze starts past the board too,
        // or restored teeth and gum read olive grey.
        let gumHazed = appMode == .report
        if gumHazed != stageGumHazed, let gum = activeStageNodes?.gingivaBedNode.geometry?.firstMaterial {
            stageGumHazed = gumHazed
            gum.setValue(
                NSValue(scnVector4: RenderBridge.scnVec4(
                    gumHazed ? Float(BrushCamera.reportHazeStart) : 18.0, 0.085, 1.0, CitySkylineBuilder.testOldGum ? 0 : 1
                )),
                forKey: "depthCueVec"
            )
        }
        arcadeEnamelController.setFoamSamples(foamTrail)

        if districtSealBirthSec.contains(where: { $0 >= 0 }) {
            // A fixed-size value, no array each frame; an age is held at 6 s once its four sweeps are over
            // (the shader draws anything past 5.2 s the same), so the material is written only while
            // a seal sweeps. Under Reduce Motion a seal turns gold with no sweep, as on the web
            // (agy review BUG-18 and BUG-20, 29 November).
            var ages = SIMD4<Float>(repeating: -1)
            for i in 0..<min(4, districtSealBirthSec.count) where districtSealBirthSec[i] >= 0 {
                ages[i] = reducedMotion ? 99 : min(6, max(0, sceneNowSec - districtSealBirthSec[i]))
            }
            arcadeEnamelController.setDistrictSealAges(ages)
        }

        // Use the simulation clock, including while the pause card is up.
        activeStageNodes?.reefSpray?.update(age: appMode == .arcade ? session.erosionWashAgeSec : -1,
            sealed: snap.sealedDistricts, still: reducedMotion, warm: warmFramesLeft > 1)
        syncStageEntities(snap: snap, cart: cart, alpha: alpha)
        updatePopBursts(dt: rawDt)
        warmUpEffects()
    }

    /// Not isolated to the main thread: the session emits pops on the render thread. The main thread
    /// emits other events on the same bus, so only a pop may touch `pendingPops`.
    private func listenForPops(_ events: EventBus) {
        stopListeningForPops?()
        pendingPops.removeAll(keepingCapacity: true)
        pendingPops.reserveCapacity(16)
        stopListeningForPops = events.subscribe { [weak self] event in
            guard let self else { return }
            switch event {
            case .mutansPopped(let pos, _) where self.pendingPops.count < 16: self.pendingPops.append((.germ, pos))
            case .sucroseShattered(_, let pos, _) where self.pendingPops.count < 16: self.pendingPops.append((.sugar, pos))
            default: break
            }
        }
    }

    private func updatePopBursts(dt: Double) {
        guard let popBursts, let cart = activeSession?.cartridge else { return }
        popBursts.update(dt: arcadePaused ? 0 : dt, reducedMotion: reducedMotion)
        for pop in pendingPops {
            let ground = Float(groundUnder(cartridge: cart, x: pop.pos.x, z: pop.pos.z, radius: 0.9))
            popBursts.pop(pop.kind, x: Float(pop.pos.x), height: ground + (pop.kind == .germ ? 0.45 : 0.6),
                          ground: ground + 0.07, z: Float(pop.pos.z), reducedMotion: reducedMotion)
        }
        pendingPops.removeAll(keepingCapacity: true)
    }

    /// A hidden germ, a child of the stage (whose root sits at the world origin, so world placement
    /// is unchanged): hidden with it on Home and torn down with it on the next mount.
    private static func makeGerm(on stage: CartridgeStageNodes) -> GermNode {
        let node = ProceduralMeshBuilder.buildMutansNode(compact: stage.compactGerm)
        configureShadowCasting(node)
        node.isHidden = true
        stage.rootNode.addChildNode(node)
        return GermNode(node: node, roll: node.childNode(withName: SpriteModels.germRollName, recursively: false))
    }

    private static func makeAcidPool(on stage: CartridgeStageNodes) -> SCNNode {
        let node = ProceduralMeshBuilder.buildAcidPoolNode(geometry: stage.acidPuddle)
        node.isHidden = true
        stage.rootNode.addChildNode(node)
        return node
    }

    /// SceneKit builds a material's pipeline the first time it draws it, and draws nothing that is
    /// hidden. So for a new stage's first two frames one spare of each is drawn at the ship, far too
    /// small to see, solid and then see-through: none of them is compiled in the middle of play.
    private func warmUpEffects() {
        guard warmFramesLeft > 0, let stage = activeStageNodes else { return }
        warmFramesLeft -= 1
        let tiny = SIMD3<Float>(repeating: 0.001)
        let ship = SIMD3<Float>(Float(currProbePos.x), Float(currProbeY) + 0.5, Float(currProbePos.z))
        if warmFramesLeft == 0 {
            if let germ = warmGerm {
                germ.node.isHidden = true
                germ.node.simdScale = SIMD3<Float>(repeating: 1)
                spareGerms.giveBack(germ)
            }
            if let pool = warmPool {
                pool.isHidden = true
                pool.simdScale = SIMD3<Float>(repeating: 1)
                pool.opacity = 1
                sparePools.giveBack(pool)
            }
            warmGerm = nil
            warmPool = nil
            popBursts?.endWarmUp()
        } else if warmGerm == nil {
            let germ = spareGerms.take { Self.makeGerm(on: stage) }
            let pool = sparePools.take { Self.makeAcidPool(on: stage) }
            for node in [germ.node, pool] {
                node.simdPosition = ship
                node.simdScale = tiny
                node.isHidden = false
            }
            warmGerm = germ
            warmPool = pool
            popBursts?.warmUp(at: ship, scale: tiny)
        } else {
            // the second frame: fading, as a burst and an acid pool are drawn in play
            warmPool?.opacity = 0.82
            popBursts?.warmFading()
        }
    }

    private func syncStageEntities(snap: SessionSnapshot, cart: WorldCartridge, alpha: Double) {
        guard let stage = activeStageNodes else { return }

        stage.updateSalivaSprings(audioBands: smoothedAudioBands, cooldowns: activeSession?.springCooldowns ?? [])

        for site in snap.sites {
            stage.updateCommensalSite(
                id: site.id,
                restored: site.restored,
                localCleanRatio: site.localCleanRatio,
                // Reduce Motion: the beacons hold still (no spin, no pulse).
                nowSec: reducedMotion ? 0 : sceneNowSec,
                audioBands: smoothedAudioBands
            )
        }

        for crystal in snap.sucroseCrystals {
            if let node = stage.sucroseCrystalNodes[crystal.id] {
                if node.isHidden == crystal.intact {
                    node.isHidden = !crystal.intact
                }
                if crystal.intact {
                    node.simdEulerAngles.y = (reducedMotion ? 0 : sceneNowSec) * 0.9 + smoothedAudioBands.z * 0.32
                }
            }
        }

        for bridge in snap.bridges {
            if let bNode = stage.biofilmBridgeNodes[bridge.id], bNode.isHidden == bridge.intact {
                bNode.isHidden = !bridge.intact
            }
        }

        if let domes = cart.epsDomes, !domes.isEmpty, let mask = snap.activeEpsDomeMask {
            for (di, dome) in domes.enumerated() {
                if let dNode = stage.epsDomeNodes[dome.id] {
                    let cleared = di < 64 && (mask & (UInt64(1) << di)) == 0
                    if dNode.isHidden != cleared {
                        dNode.isHidden = cleared
                    }
                }
            }
        }

        for beacon in snap.beacons {
            if beacon.index < stage.relayBeaconNodes.count {
                let bNode = stage.relayBeaconNodes[beacon.index]
                if bNode.isHidden != beacon.collected {
                    bNode.isHidden = beacon.collected
                }
                if !beacon.collected {
                    let stone = stage.relayBeaconStones[beacon.index]
                    // Bobs and spins as on the web; Reduce Motion: it holds still.
                    let clock = reducedMotion ? 0 : sceneNowSec
                    stone.simdPosition.y = reducedMotion ? 0 : sin(clock * 4.2 + Float(beacon.index)) * 0.18
                    stone.simdEulerAngles.y = clock * 2.2
                }
            }
        }

        zipLandingTarget = nil
        if let zipHint = snap.nearestZipMouth, zipHint.distToEntry <= GameConfig.zipPromptRadius {
            if !hydraFoils.wings.isHidden && snap.probeZip == nil && zipHint.inZipRange && appMode != .report {
                let p = zipHint.exit
                let h = groundUnder(cartridge: cart, x: p.x, z: p.z, radius: 0.6) + 0.35
                zipLandingTarget = SIMD3<Float>(Float(p.x), Float(h), Float(p.z))
            }
            if stage.zipReticleNode.isHidden { stage.zipReticleNode.isHidden = false }
            let y = Float(groundUnder(cartridge: cart, x: zipHint.entry.x, z: zipHint.entry.z, radius: 0.6) + 0.35)
            stage.zipReticleNode.simdPosition = SIMD3<Float>(Float(zipHint.entry.x), y, Float(zipHint.entry.z))
            // The chevrons point through the gap (as on the web), whichever way the gap runs.
            stage.zipReticleNode.simdEulerAngles.y = Float(-zipHint.heading)
        } else if !stage.zipReticleNode.isHidden {
            stage.zipReticleNode.isHidden = true
        }

        // Dynamic S. mutans Hopping Cocci Pool (120Hz Interpolated, Zero-Alloc Set Reuse!)
        liveMutansIds.removeAll(keepingCapacity: true)
        for m in snap.mutans {
            liveMutansIds.insert(m.id)
            let germ: GermNode
            if let existing = mutansPool[m.id] {
                germ = existing
            } else {
                germ = spareGerms.take { Self.makeGerm(on: stage) }
                // as new: a used one keeps the turn it had
                germ.node.simdOrientation = simd_quatf(angle: 0, axis: SIMD3<Float>(0, 1, 0))
                germ.roll?.simdEulerAngles = .zero
                germ.node.isHidden = false
                mutansPool[m.id] = germ
            }
            let node = germ.node
            let prev = prevMutansPos[m.id] ?? m.pos
            var mx = prev.x + (m.pos.x - prev.x) * alpha
            var mz = prev.z + (m.pos.z - prev.z) * alpha
            let germRoll = germ.roll
            if germRoll != nil {
                // The play bounces a germ off the teeth at 0.45; the wheel is drawn wider and the teeth a
                // little fuller than their walls, so the drawn wheel keeps clear of them (look only).
                let clear = resolveCircleCollisions(
                    pos: Vec2(x: mx, z: mz),
                    radius: SpriteModels.germClearance,
                    worldWidth: cart.worldWidth,
                    worldDepth: cart.worldDepth,
                    walls: activeSession?.allCollisionWalls ?? cart.wallBoxes
                )
                mx = clear.x; mz = clear.z
            }
            // The wheel rides over the bumps under it (owner, 2026-12-18), not through their uphill side.
            let groundY = groundUnder(cartridge: cart, x: mx, z: mz, radius: Double(SpriteModels.germRadius))
            if let roll = germRoll {
                // The germ is a wheel (owner, 2026-12-17): it rolls along the ground instead of hopping,
                // turning as far as it travels, with a face side always toward the camera.
                node.simdPosition = SIMD3<Float>(Float(mx), Float(groundY + 0.34), Float(mz))
                let facingAway = m.vel.x < 0
                if hypot(m.vel.x, m.vel.z) > 0.05 {
                    let heading = facingAway ? atan2(-m.vel.z, -m.vel.x) : atan2(m.vel.z, m.vel.x)
                    node.simdEulerAngles.y = Float(-heading)
                }
                var state = mutansRollState[m.id] ?? SIMD3<Float>(Float(mx), Float(mz), 0)
                let travelled = hypot(Float(mx) - state.x, Float(mz) - state.y)
                // Reduce Motion: the germ still moves, but its wheel does not spin.
                if travelled < 2, !reducedMotion { state.z += (facingAway ? 1 : -1) * travelled / SpriteModels.germRadius }
                state.x = Float(mx); state.y = Float(mz)
                mutansRollState[m.id] = state
                roll.simdEulerAngles.z = state.z
            } else {
                let hop = abs(sin(m.hopPhase)) * 0.48 + Double(smoothedAudioBands.w) * 0.09
                node.simdPosition = SIMD3<Float>(Float(mx), Float(groundY + 0.34 + hop), Float(mz))
                if hypot(m.vel.x, m.vel.z) > 0.05 {
                    node.simdEulerAngles.y = Float(-atan2(m.vel.z, m.vel.x))
                }
            }
        }
        if mutansPool.count > liveMutansIds.count {
            deadEntityIds.removeAll(keepingCapacity: true)
            for id in mutansPool.keys where !liveMutansIds.contains(id) {
                deadEntityIds.append(id)
            }
            for id in deadEntityIds {
                if let germ = mutansPool.removeValue(forKey: id) {
                    germ.node.isHidden = true
                    spareGerms.giveBack(germ)
                }
                mutansRollState.removeValue(forKey: id)
            }
        }

        // Dynamic Acid Pools (Zero-Alloc Set Reuse!)
        livePoolIds.removeAll(keepingCapacity: true)
        // The puddles and the domes move on the scene's clock: the shader's own is the system uptime as a 32-bit
        // float, which goes in steps on a phone that has been on for days. Under Reduce Motion it stands at 0.
        if effectsStage !== stage {
            effectsStage = stage
            effectsClock = nil
            lastVaultArmor = nil
            domeMaterials = stage.epsDomeNodes.values.compactMap { $0.childNodes.first?.geometry?.firstMaterial }
        }
        // A static pane has no clock to refresh its binding when the uploader swaps
        // images. Rebind only when the armor changes, leaving the enamel as owner.
        let vault = cart.hostId == "prism_vault"
        if vault, !domeMaterials.isEmpty, lastVaultArmor != snap.epsArmorRemainingRatio {
            lastVaultArmor = snap.epsArmorRemainingRatio
            let map = arcadeEnamelController.uploader.materialProperty
            for material in domeMaterials { material.setValue(map, forKey: "surfaceMap") }
            arcadeEnamelController.material.setValue(map, forKey: "surfaceMap")
        }
        let effectsNow = reducedMotion ? 0 : sceneNowSec
        if effectsClock != effectsNow, !snap.acidPools.isEmpty || (!vault && !domeMaterials.isEmpty) {
            effectsClock = effectsNow
            let time = NSNumber(value: effectsNow)
            stage.acidPuddle?.firstMaterial?.setValue(time, forKey: "acidTime")
            if !vault {
                for material in domeMaterials { material.setValue(time, forKey: "domeTime") }
            }
        }
        // at most as many as the web draws
        for p in snap.acidPools.prefix(12) {
            livePoolIds.insert(p.id)
            let node: SCNNode
            let footprint = AcidPoolFootprint(x: p.pos.x, z: p.pos.z, radius: p.radius)
            let needsPlace: Bool
            if let existing = acidPoolNodes[p.id] {
                node = existing
                needsPlace = acidPoolFootprints[p.id] != footprint
            } else {
                let created = sparePools.take { Self.makeAcidPool(on: stage) }
                created.isHidden = false
                acidPoolNodes[p.id] = created
                node = created
                needsPlace = true
            }
            if needsPlace {
                let py = groundUnder(cartridge: cart, x: p.pos.x, z: p.pos.z, radius: p.radius) + 0.06
                node.simdPosition = SIMD3<Float>(Float(p.pos.x), Float(py), Float(p.pos.z))
                acidPoolFootprints[p.id] = footprint
            }
            let swell = reducedMotion ? 1 : 1 + sin(sceneNowSec * 3 + Float(p.id)) * 0.05
            let size = Float(p.radius) * swell
            node.simdScale = SIMD3<Float>(size, 1, size)
            node.opacity = CGFloat(min(1, p.remainingSec / 1.5))
        }
        if acidPoolNodes.count > livePoolIds.count {
            deadEntityIds.removeAll(keepingCapacity: true)
            for id in acidPoolNodes.keys where !livePoolIds.contains(id) {
                deadEntityIds.append(id)
            }
            for id in deadEntityIds {
                if let pool = acidPoolNodes.removeValue(forKey: id) {
                    pool.isHidden = true
                    sparePools.giveBack(pool)
                }
                acidPoolFootprints.removeValue(forKey: id)
            }
        }
    }

    // MARK: - Bounded Powers-of-Ten Smooth 120Hz Camera Rig

    /// Where the camera wants to be on this screen. The numbers are `BrushCamera`'s (MouthLifeCore),
    /// which the web's brushCamera.ts shares.
    private func computeCameraTargets(dt: Double = 0) -> (pos: SIMD3<Float>, look: SIMD3<Float>) {
        let isPortrait = BrushCamera.isPortrait(aspect: Double(viewportAspect))

        switch appMode {
        case .cosmicIntro:
            // The crystal, the hardness line-up, fluorapatite, then the Earth; a held phone's tilt
            // turns and lifts it a little.
            let free = cosmicFreeArea.withLock { $0 }
            let aspect = Double(viewportAspect)
            let fov = BrushCamera.fovDeg(aspect: aspect)
            let pose = BrushCamera.movedInPicture(
                BrushCamera.arrivalCameraInBand(
                    beat: cosmicBeatIndex,
                    yaw: Double(cosmicOrbitYaw),
                    portrait: isPortrait,
                    band01: BrushCamera.arrivalBand(width: free.width, height: free.height, aspect: aspect),
                    verticalFovDeg: fov,
                    aspect: aspect,
                    parallaxX: Double(latestGyroSnapshot.parallaxX),
                    parallaxY: Double(latestGyroSnapshot.parallaxY)
                ),
                up: 0.5 - free.midY,
                right: (free.midX - 0.5) * aspect,
                verticalFovDeg: fov
            )
            return (SIMD3<Float>(pose.pos), SIMD3<Float>(pose.look))

        case .hub:
            let pose = BrushCamera.hubCamera(
                yaw: Double(hubOrbitYaw),
                pitch: Double(hubOrbitPitch),
                portrait: isPortrait,
                parallaxX: Double(latestGyroSnapshot.parallaxX),
                parallaxY: Double(latestGyroSnapshot.parallaxY),
                dolly: homeDeckBeside == nil ? 1 : BrushCamera.homeBesideDolly,
                aspect: Double(viewportAspect)
            )
            return (SIMD3<Float>(pose.pos), SIMD3<Float>(pose.look))

        case .brushAlong:
            let coach = latestPacerCoachState ?? companionNodes.updatePacerCoaching(
                elapsedSec: pacerElapsedSec,
                inFlossBonus: pacerInFlossBonus,
                flossToolStyle: pacerFlossToolStyle,
                nowSec: sceneNowSec,
                reducedMotion: reducedMotion,
                cameraClockSec: brushCameraClockSec,
                cameraRinseSlosh: brushCameraSlosh,
                cameraRinseHandheld01: brushCameraHandheld01
            )
            let dist = isPortrait ? coach.camDistPortrait : coach.camDistLandscape
            let yaw = coach.camYaw + brushOrbitOffsetYaw
            let pitchClamp = Float(BrushCamera.brushPitchClamp)
            let pitch = max(-pitchClamp, min(pitchClamp, coach.camPitch + brushOrbitOffsetPitch))
            let focus = coach.focusWorldPos
            let pos = BrushCamera.orbitPosition(
                look: SIMD3<Double>(focus),
                yaw: Double(yaw),
                pitch: Double(pitch),
                dist: Double(dist)
            )
            return (SIMD3<Float>(pos), focus)

        case .arcade, .pulpRescue:
            let px = currProbePos.x
            let pz = currProbePos.z
            var probeX = probeRig.rootNode.isHidden ? Float(px) : probeRig.rootNode.simdPosition.x
            var probeZ = probeRig.rootNode.isHidden ? Float(pz) : probeRig.rootNode.simdPosition.z
            // Test builds only (`--camera-at=x,z`): the camera holds over one spot, for like-for-like screenshots.
            if let pinned = CitySkylineBuilder.testCameraAt {
                probeX = Float(pinned.x)
                probeZ = Float(pinned.y)
            }
            let zoomTarget = Self.stageZoomChoice
            stageZoomShown = AppFeel.stageZoom(shown: stageZoomShown, target: zoomTarget, dt: dt, reducedMotion: reducedMotion)
            let pose = BrushCamera.stageCamera(
                probeX: Double(probeX), probeZ: Double(probeZ), portrait: isPortrait,
                stageWidth: activeSession?.cartridge.worldWidth ?? 64.0,
                stageDepth: activeSession?.cartridge.worldDepth ?? 32.0,
                zoom: stageZoomShown, hostId: activeSession?.cartridge.hostId,
                aspect: Double(viewportAspect), height: Double(viewportHeightPoints), deckTop: Double(stageDeckTop)
            )
            // Test builds only: `--camera-pitch=degrees` looks at the same spot from lower down, and
            // `--camera-zoom=factor` moves the camera that much nearer (0.8 = 20% closer).
            if CitySkylineBuilder.testCameraPitchDeg != nil || CitySkylineBuilder.testCameraZoom != nil {
                let look = SIMD3<Float>(pose.look)
                let offset = SIMD3<Float>(pose.pos) - look
                let distance = simd_length(offset) * Float(CitySkylineBuilder.testCameraZoom ?? 1)
                guard let pitch = CitySkylineBuilder.testCameraPitchDeg else {
                    return (look + simd_normalize(offset) * distance, look)
                }
                let radians = Float(pitch) * .pi / 180
                return (look + SIMD3<Float>(0, sin(radians), cos(radians)) * distance, look)
            }
            return (SIMD3<Float>(pose.pos), SIMD3<Float>(pose.look))

        case .report:
            // Circles the city stage just played (held at one angle under Reduce Motion).
            let pose = BrushCamera.reportCamera(
                stageWidth: activeSession?.cartridge.worldWidth ?? 64.0,
                stageDepth: activeSession?.cartridge.worldDepth ?? 32.0,
                clockSec: Double(sceneNowSec),
                reducedMotion: reducedMotion
            )
            return (SIMD3<Float>(pose.pos), SIMD3<Float>(pose.look))
        }
    }

    public func snapCameraToTarget() {
        seeHomeSky()
        let targets = computeCameraTargets()
        camCurrentPos = targets.pos
        camCurrentLookAt = targets.look
        fitHydraFrame()
        cameraNode.simdPosition = camCurrentPos
        cameraNode.look(
            at: RenderBridge.scnVec3(camCurrentLookAt),
            up: RenderBridge.scnVec3(0, 1, 0),
            localFront: RenderBridge.scnVec3(0, 0, -1)
        )
        applyHomeLens()
    }

    /// Allow 82 points for the top strip and goal or auto-scrub pill.
    private func fitHydraFrame() {
        guard appMode == .arcade, let session = activeSession, session.hydraII, CitySkylineBuilder.testCameraAt == nil else { return }
        let ship = probeRig.rootNode.simdPosition
        let aspect = Double(viewportAspect)
        let move = SIMD3<Float>(BrushCamera.hydraFrameOffset(
            pos: SIMD3<Double>(camCurrentPos), look: SIMD3<Double>(camCurrentLookAt),
            probeZ: Double(ship.z), hullY: Double(ship.y), aspect: aspect, height: Double(viewportHeightPoints),
            bottom: BrushCamera.isPortrait(aspect: aspect) ? Double(stageDeckTop) : nil,
            overdrive: session.overdriveActive, top: 82
        ))
        camCurrentPos += move
        camCurrentLookAt += move
    }

    private func seeHomeSky() {
        if let sky = homeSky.withLockIfAvailable({ $0 }) { homeSkySeen = sky }
    }

    /// The left edge of a panel standing beside Home's mouth, while Home is shown sideways.
    private var homeDeckBeside: Double? {
        guard appMode == .hub, !BrushCamera.isPortrait(aspect: Double(viewportAspect)) else { return nil }
        return homeSkySeen.deckLeft
    }

    /// Puts the camera that looks past a panel in place, or the plain one back. It is a camera of its own because
    /// SceneKit keeps a hand-set lens: the plain camera's field of view and depth range stay in charge elsewhere.
    private func applyHomeLens() {
        let aspect = Double(viewportAspect)
        let shift = BrushCamera.homeBesideShift(deckLeft: homeDeckBeside, aspect: aspect)
        guard shift != 0 else {
            if cameraNode.camera !== camera { cameraNode.camera = camera }
            besideLensKey = nil
            return
        }
        let key = SIMD2<Double>(aspect, shift)
        guard besideLensKey != key, let lens = camera.copy() as? SCNCamera else { return }
        besideLensKey = key
        lens.projectionTransform = SCNMatrix4(BrushCamera.offCentreProjection(
            verticalFovDeg: BrushCamera.fovDeg(aspect: aspect), aspect: aspect,
            near: camera.zNear, far: camera.zFar, shiftX: shift
        ))
        cameraNode.camera = lens
    }

    private func updateCameraRig(dt: Float) {
        let snapNow = snapCameraPending.withLockIfAvailable { pending -> Bool in
            defer { pending = false }
            return pending
        }
        seeHomeSky()
        if snapNow == true {
            // a change of screen never glides; the Earth below is placed in the same frame
            snapCameraToTarget()
        } else {
            let targets = computeCameraTargets(dt: Double(dt))
            // Brush-Along follows a little softer (and slowly under Reduce Motion)
            let rate = BrushCamera.followRate(brushAlong: appMode == .brushAlong, reducedMotion: reducedMotion)
            let k = Float(BrushCamera.followFactor(rate: rate, dt: Double(dt)))
            camCurrentPos += (targets.pos - camCurrentPos) * k
            camCurrentLookAt += (targets.look - camCurrentLookAt) * k
            if appMode == .arcade, activeSession?.hydraII == true,
               let zip = cachedArcadeSnapshot?.probeZip, CitySkylineBuilder.testCameraAt == nil {
                let z = probeRig.rootNode.isHidden ? currProbePos.z : Double(probeRig.rootNode.simdPosition.z)
                let move = Float(BrushCamera.lockFollowZ(
                    zip: zip, probeZ: z, lookZ: Double(camCurrentLookAt.z), targetZ: Double(targets.look.z), dt: Double(dt)
                ))
                camCurrentPos.z += move
                camCurrentLookAt.z += move
            }
            fitHydraFrame()
            if appMode == .arcade, activeSession?.hydraII == true, CitySkylineBuilder.testCameraAt == nil {
                let host = activeSession?.cartridge.hostId
                let extra: Float
                if host == "geyser_reef" {
                    extra = Float(BrushCamera.followFactor(rate: 18, dt: Double(dt)))
                } else if host == "prism_vault" {
                    let node = probeRig.rootNode
                    let x = node.isHidden ? currProbePos.x : Double(node.simdPosition.x)
                    let z = node.isHidden ? currProbePos.z : Double(node.simdPosition.z)
                    extra = Float(BrushCamera.vaultPanCatchUp(x: x, z: z, dt: Double(dt)))
                } else if host == "lantern_canals", BrushCamera.isPortrait(aspect: Double(viewportAspect)) {
                    extra = Float(BrushCamera.canalPanCatchUp(
                        lookZ: Double(targets.look.z), zoom: stageZoomShown, dt: Double(dt)
                    ))
                } else {
                    extra = 0
                }
                camCurrentPos.x += (targets.pos.x - camCurrentPos.x) * extra
                camCurrentLookAt.x += (targets.look.x - camCurrentLookAt.x) * extra
            }
            cameraNode.simdPosition = camCurrentPos
            cameraNode.look(
                at: RenderBridge.scnVec3(camCurrentLookAt),
                up: RenderBridge.scnVec3(0, 1, 0),
                localFront: RenderBridge.scnVec3(0, 0, -1)
            )
            applyHomeLens()
        }

        // Keep 3D Orbital Earth & starfield gracefully framed behind the arch with cosmic parallax as user orbits
        if appMode == .hub || appMode == .brushAlong { placeHomeEarth(dt: dt, snap: snapNow == true) }
    }

    /// Project the near rim after the camera follows the ship, including during a zoom.
    private func updateZipLanding() {
        guard let target = zipLandingTarget, appMode == .arcade else {
            if !zipLanding.isHidden { zipLanding.isHidden = true }
            return
        }
        let alpha = BrushCamera.zipLandingOpacity(
            at: SIMD3<Double>(target),
            pose: CameraPose(pos: SIMD3<Double>(camCurrentPos), look: SIMD3<Double>(camCurrentLookAt)),
            aspect: Double(viewportAspect), height: Double(viewportHeightPoints), deckTop: Double(stageDeckTop)
        )
        if zipLanding.isHidden != (alpha == 0) { zipLanding.isHidden = alpha == 0 }
        if alpha > 0 {
            if zipLanding.simdPosition != target { zipLanding.simdPosition = target }
            if zipLanding.opacity != CGFloat(alpha) { zipLanding.opacity = CGFloat(alpha) }
        }
    }

    private func placeHomeEarth(dt: Float, snap: Bool) {
        let aspect = Double(viewportAspect)
        let upright = BrushCamera.isPortrait(aspect: aspect)
        let sky = homeSkySeen
        let skyTop = upright ? sky.top : nil
        var target = (lift: 0.0, scale: BrushCamera.homeEarthScale)
        if let skyTop {
            let fov = BrushCamera.fovDeg(aspect: aspect)
            let rest = BrushCamera.hubCamera(yaw: BrushCamera.hubRestYaw, pitch: BrushCamera.hubRestPitch, portrait: true, aspect: aspect)
            let teeth = BrushCamera.picturePart(of: homeFrontTeethTop, pose: rest, verticalFovDeg: fov).down
            // a panel pulled all the way up leaves no sky: the Earth stays where it was
            target = BrushCamera.homeEarthFit(top: skyTop, bottom: min(teeth, sky.panelTop ?? 1), aspect: aspect, verticalFovDeg: fov)
                ?? homeEarthShown
        }
        let k = snap || homeEarthSnap || reducedMotion ? 1 : BrushCamera.followFactor(rate: 5, dt: Double(dt))
        // until Home's layout has reported its sky the Earth does not glide: it appears in its place
        if !upright || skyTop != nil { homeEarthSnap = false }
        homeEarthShown.lift += (target.lift - homeEarthShown.lift) * k
        homeEarthShown.scale += (target.scale - homeEarthShown.scale) * k
        let place = BrushCamera.homeEarthPlace(sight: SIMD3<Double>(camCurrentLookAt - camCurrentPos))
        let lift = cameraNode.simdWorldUp * Float(homeEarthShown.lift)
        let scale = Float(homeEarthShown.scale)
        cosmicNodes.rootNode.simdPosition = SIMD3<Float>(place) + lift
        cosmicNodes.rootNode.simdScale = SIMD3<Float>(repeating: scale)
        // the stars hang on the same node: they keep their own place and size
        cosmicNodes.starfieldNode.simdPosition = -lift / scale
        cosmicNodes.starfieldNode.simdScale = SIMD3<Float>(repeating: Float(BrushCamera.homeEarthScale) / scale)
    }

    /// iPhone Duo, Home: eases the mouth toward the hinge's pose and shows it. The target is tried,
    /// never waited on. Reduce Motion puts Home back as it always was at once, with no easing.
    private func updateHingeMouth(dt: Double) {
        if let target = hingeMouthTarget.withLockIfAvailable({ $0 }) { hingeMouthTargetSeen = target }
        let next = reducedMotion
            ? DuoHingeMouth.Pose.away
            : DuoHingeMouth.eased(hingeMouthShown, toward: hingeMouthTargetSeen, dt: dt)
        hingeMouthShown = next
        // Leaving Home places the jaws from the main thread (`setMode`); a frame that began on Home
        // must not write over them, so look again right before touching the node.
        guard appMode == .hub else { return }
        companionNodes.setHubUpperJaw(
            lift: Float(DuoHingeMouth.upperLift(next)),
            pitchDegrees: Float(DuoHingeMouth.upperPitchDegrees(next)),
            opacity: Float(next.upperOpacity)
        )
    }

    private func interpolateAngle(from a: Double, to b: Double, t: Double) -> Double {
        var diff = b - a
        while diff > .pi { diff -= .pi * 2 }
        while diff < -.pi { diff += .pi * 2 }
        return a + diff * t
    }
}

/// Hands a shader setter this frame's values in a reused array without copying it.
///
/// `EnamelMaterialController.setTouchRipples` and `setSugarSplats` keep the last array they accepted
/// (their shadow copy, compared to skip unchanged uploads). Refilling that same array next frame
/// would copy it first (copy-on-write): a heap allocation at 120 Hz. So two buffers take turns: the
/// one the setter holds is never written, and the other is emptied and refilled in place.
private struct ShadowSafeFrameBuffer<Element: Equatable> {
    private var bufferA: [Element] = []
    private var bufferB: [Element] = []
    /// The buffer the setter holds: true = A, false = B, nil = neither yet (it holds nil or nothing).
    private var setterHoldsA: Bool?

    init(capacity: Int) {
        bufferA.reserveCapacity(capacity)
        bufferB.reserveCapacity(capacity)
    }

    /// Empties the buffer the setter does not hold, lets `fill` append this frame's values, then
    /// passes it to `deliver`, which must hand it to a setter that keeps it only when it differs from
    /// the array it kept last time (as the enamel setters do).
    mutating func refill(with fill: (inout [Element]) -> Void, deliver: ([Element]) -> Void) {
        if setterHoldsA == true {
            bufferB.removeAll(keepingCapacity: true)
            fill(&bufferB)
            let changed = bufferB != bufferA
            deliver(bufferB)
            if changed { setterHoldsA = false }
        } else {
            bufferA.removeAll(keepingCapacity: true)
            fill(&bufferA)
            let changed = setterHoldsA == nil || bufferA != bufferB
            deliver(bufferA)
            if changed { setterHoldsA = true }
        }
    }
}

/// One opaque camera-space quad behind both jaws. As in the finale's StardustSwarm, the three
/// additive weights pass numbers directly to the vertex shader without boxing each frame.
private final class RinseBackdrop {
    let node: SCNNode
    private let inputs = SCNMorpher()
    private var time: Float = 0
    private var tilt: Float = 0
    private var previous = SIMD3<Float>(repeating: .nan)

    func setVisible(_ visible: Bool) {
        guard node.isHidden == visible else { return }
        node.isHidden = !visible
        time = 0
        tilt = 0
    }

    init() {
        let faces = SCNGeometryElement(indices: [Int32(0), 1, 2, 0, 2, 3], primitiveType: .triangles)
        func positions(_ x: Float, _ y: Float, _ z: Float) -> SCNGeometrySource {
            SCNGeometrySource(vertices: Array(repeating: RenderBridge.scnVec3(SIMD3<Float>(x, y, z)), count: 4))
        }
        let corners = SCNGeometrySource(textureCoordinates: [
            CGPoint(x: -1, y: -1), CGPoint(x: 1, y: -1), CGPoint(x: 1, y: 1), CGPoint(x: -1, y: 1)
        ])
        let plane = SCNGeometry(sources: [positions(0, 0, 0), corners], elements: [faces])
        plane.boundingBox = (SCNVector3(-512, -128, -65), SCNVector3(512, 128, -63))
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.writesToDepthBuffer = false
        material.shaderModifiers = [.geometry: Self.vertex, .fragment: Self.fragment]
        plane.materials = [material]
        node = SCNNode(geometry: plane)
        node.name = "RinseWater"
        // Render after opaque geometry so covered pixels can fail the depth test first.
        node.renderingOrder = 1
        node.castsShadow = false
        node.isHidden = true
        inputs.targets = [positions(1, 0, 0), positions(0, 1, 0), positions(0, 0, 1)].map {
            SCNGeometry(sources: [$0], elements: [faces])
        }
        inputs.calculationMode = .additive
        node.morpher = inputs
    }

    func update(dt: Float, finish: Float, target: Float, held: Bool, reducedMotion: Bool) {
        if reducedMotion {
            // Negative clock means an already full, still pool. No camera movement or drain.
            time = -1
            tilt = 0
        } else if !held {
            time = max(0, time) + dt
            tilt += (target - tilt) * (1 - exp(-10 * dt))
        }
        let finishWeight = reducedMotion ? 0 : finish
        let values = SIMD3<Float>(time, tilt, finishWeight)
        for i in 0..<3 where values[i] != previous[i] {
            inputs.setWeight(CGFloat(values[i]), forTargetAt: i)
        }
        previous = values
    }

    private static let vertex = """
    #pragma varyings
    float3 rinseFx;
    float2 rinsePoint;
    float rinseAspect;
    #pragma body
    out.rinseFx = _geometry.position.xyz;
    float2 corner = _geometry.texcoords[0];
    float2 axis = float2(scn_frame.projectionTransform[0].x, scn_frame.projectionTransform[1].y);
    out.rinseAspect = axis.y / axis.x;
    out.rinsePoint = corner * float2(axis.y / axis.x, 1.0) * 0.5;
    _geometry.position = float4(corner * 64.0 / axis, -64.0, 1.0);
    """

    // Twin of src/engine/render/RinseBackdrop.ts. Only the last 4.5 seconds use polar repetition.
    private static let fragment = """
    #pragma declaration
      float2 mlRinseHash(float2 cell) {
        float3 q = fract(cell.xyx * float3(.1031, .1030, .0973));
        q += dot(q, q.yzx + 33.33);
        return fract((q.xx + q.yz) * q.zy);
      }
      float2x2 mlRinseTurn(float a) {
        float c = cos(a), s = sin(a);
        return float2x2(float2(c, s), float2(-s, c));
      }
      // Five points, tip up, rounded. Its scale (.835, and .54 for the round one) keeps the light
      // each gives the same as the shape it replaced. (The star fold is Inigo Quilez's.)
      float mlRinseStar(float2 q) {
        float2 k1 = float2(.809017, -.587785);
        float2 k2 = float2(-k1.x, k1.y);
        q.x = abs(q.x);
        q -= 2.0 * max(dot(k1, q), 0.0) * k1;
        q -= 2.0 * max(dot(k2, q), 0.0) * k2;
        float d = max(q.y + 2.405 * abs(q.x), length(q) / .9) / .835;
        return 1.0 - smoothstep(.06, .98, d);
      }
      float mlRinseDot(float2 q) {
        return 1.0 - smoothstep(.06, .98, length(q) / .54);
      }
      float mlRinseBubbles(float2 q, float clock) {
        float2 seed = mlRinseHash(floor(q));
        float2 v = fract(q) - (.2 + .6 * seed);
        v /= .028 + .083 * seed.x * seed.x;
        float r = length(v);
        float body = 1.0 - smoothstep(.84, 1.08, r);
        float rim = smoothstep(.55, .88, r) * (.53 + v.x * .28);
        float light = 1.0 - smoothstep(.08, .35, length(v - float2(-.31, .43)));
        // The highlights travel with the bubbles and catch the light at different times.
        float twinkle = smoothstep(.53, .98, sin(clock * 3.1 + seed.y * 23.0));
        float2 glint = (v - float2(-.45, .61)) * .55;
        // only the big bubbles' glints are large enough to have points
        float spark = (seed.x > .8 ? mlRinseStar(glint) : mlRinseDot(glint)) * twinkle * smoothstep(.2, .8, seed.x);
        return body * (rim + light - .07) + spark * 1.35;
      }
      // Small lights in the water and in the exposed night sky: a few larger five-point stars, the
      // tiny ones round.
      float mlRinseStars(float2 q) {
        float2 seed = mlRinseHash(floor(q));
        float2 v = fract(q) - (.19 + .62 * seed);
        float2 q2 = v / (.025 + .15 * pow(seed.x, 6.0));
        return (seed.x > .8 ? mlRinseStar(q2) : mlRinseDot(q2)) * (.4 + .6 * seed.y);
      }

      float3 mlRinseNight(float r, float2 p) {
        float3 sky = float3(.033,.041,.132) + float3(.144,.078,.27)*exp(-r*4.9);
        sky += float3(.71,.83,1.0) * (mlRinseStars(p*11.0) + .44*mlRinseStars(p*26.0));
        return sky;
      }

      #pragma body
        float2 p = in.rinsePoint;
        float clock = max(0.0, in.rinseFx.x);
        float t = clock * 1.19;
        float fill = in.rinseFx.x < 0.0 ? 1.0 : smoothstep(0.0, 1.15, clock);
        float slosh = in.rinseFx.y;
        float drain = in.rinseFx.z;
        float d = smoothstep(.0, .96, drain);
        float r = length(p);
        float2 flow = p;
        if (drain > 0.0) {
          // The outer water starts moving first. Stretch the ribbons round the centre as it empties.
          flow = mlRinseTurn(d * (1.6 * log(.063 + r) - 2.2 * d)) * p * (1.0 + .95*d);
        }
        float2 q = flow;
        q.x -= slosh * (.067 + .045 * cos(12.0*q.y)) + .012*sin(t*1.35 + q.y*23.0);
        q.y += .12 * slosh*q.x;
        // Broad rolling eddies, then shallow ripples carried by that same current.
        float2 wave = q*10.4;
        wave += .65 * sin(wave.yx * 1.28 + float2(t*.49, -t*.58));
        wave += .27 * sin(wave.yx * 2.14 - float2(t*.35, t*.71));
        float crest = wave.y + .48 * sin(wave.x + t*.64) + .14 * wave.x;
        float depth = .5 + .5*cos(crest*1.57 + .6*sin(wave.x));
        float channel = depth + .13*sin(wave.x*1.84 + t*.68);
        // An open arc of liquid curls across the slower, deeper current. Vary both its thickness
        // and curvature, leaving the centre and parts of the silhouette clear.
        float2 arc = flow - float2(.048*slosh, .009*cos(t*.88));
        arc.x *= mix(.9, .385, smoothstep(.68, 1.6, in.rinseAspect)*(1.0-d));
        float radius = length(arc);
        float ripple = sin(arc.x*40.0 + arc.y*13.0 + t*1.76);
        float bend = radius - .232 + .032*sin(arc.x*10.0 + t*1.26) + .007*ripple
                     + .002*sin(81.0*arc.x - 3.0*t + 23.0*arc.y)*ripple;
        float width = .032 + .018*cos(arc.x*23.0 - t*1.34 + arc.y*12.0) + .008*sin(wave.y*3.0);
        float band = bend / width;
        float stream = smoothstep(-.16,.085,arc.x*sin(t*.86) + arc.y*.51 + .071);
        float skin = (1.0-smoothstep(.90,1.05,abs(band)))*stream;
        float ribbon = smoothstep(.12,.52,channel);
        float3 water = mix(float3(.012,.009,.046), float3(.21,.045,.52)+float3(.17,.05,.17)*depth, ribbon);
        water *= .42+.58*smoothstep(.02,.17,r);
        // A rounded glassy surface. Derivatives of its height supply a normal for the
        // travelling softbox reflection, the dark underside and the slim backlit rim.
        float body = sqrt(max(.0,1.0-band*band));
        float height = width*body*stream + .018*ribbon + .002*sin(bend*235.0 + wave.x*2.0)*skin
                       + .0014*sin(bend*476.0 + wave.y*2.0)*skin + .004*sin(crest*5.7)*ribbon;
        float pixel = max(fwidth(p.x), .00001);
        // Screen y increases down in Metal, so the vertical derivative has the opposite sign.
        float3 normal = normalize(float3(-dfdx(height), dfdy(height), pixel));
        float light = dot(normal, float3(-.47,.74,.48));
        float fresnel = 1.0-normal.z;
        float glare = max(.0,dot(normal,float3(-.28,.39,.876)));
        float edge = 1.0-smoothstep(.0,.09,abs(abs(band)-.91));
        float3 liquid = mix(float3(.16,.028,.34), float3(.61,.285,.79), .52+.48*light);
        water = mix(water, liquid + .18*water, skin*.88);
        water += float3(.42,.26,.56) * (fresnel + .59*edge*stream);
        water += float3(.85,.76,.81) * (pow(glare, 46.0) + .32*pow(glare, 9.0)) * (.36+.64*skin);
        water += float3(.17,.085,.13)*skin*(.52+.48*sin(band*6.0+wave.x));
        water += float3(.29,.15,.36) * (1.0-smoothstep(.0,.043,abs(channel-.43))) * (.4+.32*sin(wave.x));
        water *= 1.0 - .24 * smoothstep(.25,.78,length(p));

        float2 drift = flow - float2(.044*slosh + .007*sin(11.0*flow.y + t*1.65), 0.0);
        float air = mlRinseBubbles(8.7 * drift - float2(.0, t * .49), clock);
        air += .72 * mlRinseBubbles(14.0 * drift - float2(.21, t * .70), clock);

        // A curling surface with a narrow, broken reflection on the light-facing lip.
        float surface = p.y - mix(-.6, .76, fill) + .10 * slosh*p.x
                        + .019*sin(12.0*p.x + 1.28*t) + .009*sin(20.0*p.x - t*.86);
        float lip = 1.0-smoothstep(.0,.0038,abs(surface));
        water += air*float3(.73,.84,1.0)*(1.0-smoothstep(-.015,.0,surface)*(1.0-d));
        water += float3(.094,.071,.13) * exp(-abs(surface+.013)*48.0)*(1.0-d);
        water = mix(water, float3(.018,.01,.066), smoothstep(-.005,.012,surface)*(1.0-d));
        water += (1.0-d)*float3(.58,.52,.70)*(lip*(.45+.4*sin(wave.x*2.0)) + .21*exp(-abs(surface)*93.0));

        float3 col = water;
        if (drain > 0.0) {
          float a = atan2(p.y, p.x + .000001);
          float lr = log(max(.002, r));
          float spin = a + 1.18 * lr - 2.2*d;
          // Each halving of the radius repeats the folded spiral rosette, like the win sky.
          float petals = cos(5.0*spin + .44*sin(10.0*spin));
          float ring = fract((lr + .13*petals) * 1.442695 + 2.4*d);
          float filament = 1.0-smoothstep(.0,.095,abs(ring-.5));
          float ray = pow(.5 + .5*petals, 6.0);
          float curl = smoothstep(.0,.35,d) * (1.0-smoothstep(.18,.62,r));
          water += curl * (float3(.18,.41,.57)*ray + float3(.57,.42,.33)*filament) * (.51+.49*cos(r*28.0));
          float edge = mix(1.35,-.04,smoothstep(.29,1.0,drain)) * (.82+.13*petals);
          float pool = 1.0-smoothstep(edge-.027,edge+.027,r);
          float rim = 1.0-smoothstep(.0,.019,abs(r-edge));
          col = mix(mlRinseNight(r, p),water,pool) + float3(.47,.5,.77)*rim;
          col += float3(.46,.32,.58)*exp(-11.0*r)*d;
        }
        // The reference colours are display RGB. SceneKit expects linear RGB in the fragment.
        _output.color = float4(pow(saturate(col), float3(2.2)), 1.0);
    """
}
