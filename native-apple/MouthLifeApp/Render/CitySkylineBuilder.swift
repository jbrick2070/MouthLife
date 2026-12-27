import Foundation
import ImageIO
import MouthLifeCore
import SceneKit
import simd

/// A stage's city skyline (see CitySkylines.swift in MouthLifeCore): one flat-coloured node for the
/// buildings, a sky per district that brightens smoothly, and that district's windows, signs and
/// lamps in a few steps that switch on one after another as it gets clean. The city wakes up as the
/// player cleans it. Groups the drawing marks as moving (a streetcar, clock hands, a blinking
/// beacon) get their own small nodes so they can slide, turn or flash.
/// Web twin: src/engine/render/CitySkylineBackdrop.ts.
public final class CitySkylineNodes {
    /// One dial: a material whose brightness eases toward a target.
    fileprivate struct LightDial {
        let material: SCNMaterial
        let district: Int
        /// -1 for a district's smooth dial (sky, moving lights); else the step it switches on at.
        let step: Int
        var level: Float
        var applied: Float
    }

    fileprivate struct MovingGroup {
        let motion: SkylineMotion
        let node: SCNNode
        /// Where the node rests, in world space (its pivot, or the origin).
        let rest: SIMD3<Float>
        let district: Int
        /// A blinking group's own light material; nil when its lights follow the district's.
        let ownLight: SCNMaterial?
        var appliedGlow: Float
        /// What a turn turns about: the leaning plane's normal for a drawn group, straight at the
        /// camera for a 3D model standing upright.
        let axis: SIMD3<Float>
    }

    /// One district's 3D models share a material; its four window switches ease toward their levels.
    fileprivate struct ModelDial {
        let material: SCNMaterial
        let district: Int
        var levels: SIMD4<Float>
        var applied: SIMD4<Float>
    }

    public let rootNode: SCNNode
    private var sky: CityStageSky?
    private var earth: CityStageEarth?
    private var dials: [LightDial]
    /// Index into `dials` of each district's smooth dial, by district index.
    private let smoothDialIndex: [Int]
    private var moving: [MovingGroup]
    private var modelDials: [ModelDial]
    /// The street lamps' bulbs and how brightly each burns now.
    private let bulbs: [StreetPropModels.Bulb]
    private var bulbLevels: [Float]
    /// The level each lamp's material last took (see `update`).
    private var bulbApplied: [Float]
    /// Whether this skyline stands 3D models in place of some of the drawing.
    public var usesModels: Bool { !modelDials.isEmpty }

    fileprivate init(
        rootNode: SCNNode, dials: [LightDial], smoothDialIndex: [Int], moving: [MovingGroup], modelDials: [ModelDial],
        bulbs: [StreetPropModels.Bulb] = [], sky: CityStageSky? = nil, earth: CityStageEarth? = nil
    ) {
        self.sky = sky
        self.earth = earth
        self.bulbs = bulbs
        self.bulbLevels = Array(repeating: 0, count: bulbs.count)
        self.bulbApplied = Array(repeating: 0, count: bulbs.count)
        self.rootNode = rootNode
        self.dials = dials
        self.smoothDialIndex = smoothDialIndex
        self.moving = moving
        self.modelDials = modelDials
    }

    /// Eases every dial toward where its district's progress puts it, and moves the groups that move.
    public func update(dt: Float, nowSec: Float, cleanRatios: [Double], sealed: [Bool], reducedMotion: Bool) {
        // Skies glide; windows snap on quickly enough to be noticed.
        let glide = 1 - exp(-dt * 2.6)
        let snap = 1 - exp(-dt * 7)
        for i in dials.indices {
            let district = dials[i].district
            let step = dials[i].step
            let ratio = CitySkylineBuilder.testCityLights ?? (district < cleanRatios.count ? cleanRatios[district] : 0)
            let isSealed = CitySkylineBuilder.testCityLights.map { $0 >= 1 } ?? (district < sealed.count ? sealed[district] : false)
            let target = step < 0
                ? Float(CitySkyline.lightLevel(cleanRatio: ratio, sealed: isSealed))
                : Float(CitySkyline.stepLevel(cleanRatio: ratio, sealed: isSealed, step: step))
            dials[i].level += (target - dials[i].level) * (step < 0 ? glide : snap)
            let twinkle: Float = reducedMotion
                ? 1
                : 1 + 0.05 * sin(nowSec * 1.9 + Float(district) * 2.1 + Float(step) * 1.3)
            let shown = min(1, dials[i].level * twinkle)
            // Only touch the material when the change would be visible (keeps the frame loop quiet).
            if abs(shown - dials[i].applied) > 0.01 {
                dials[i].applied = shown
                dials[i].material.setValue(NSNumber(value: shown), forKey: CitySkylineBuilder.lightLevelKey)
            }
        }
        for i in modelDials.indices {
            let district = modelDials[i].district
            let ratio = CitySkylineBuilder.testCityLights ?? (district < cleanRatios.count ? cleanRatios[district] : 0)
            let isSealed = CitySkylineBuilder.testCityLights.map { $0 >= 1 } ?? (district < sealed.count ? sealed[district] : false)
            var target = SIMD4<Float>(repeating: 0)
            for step in 0..<4 { target[step] = Float(CitySkyline.stepLevel(cleanRatio: ratio, sealed: isSealed, step: step)) }
            modelDials[i].levels += (target - modelDials[i].levels) * snap
            let shown = modelDials[i].levels
            if simd_reduce_max(simd_abs(shown - modelDials[i].applied)) > 0.005 {
                modelDials[i].applied = shown
                modelDials[i].material.setValue(
                    NSValue(scnVector4: SCNVector4(shown.x, shown.y, shown.z, shown.w)), forKey: CityModelLibrary.windowStepsKey
                )
            }
        }
        for i in bulbs.indices {
            let district = bulbs[i].district
            let ratio = CitySkylineBuilder.testCityLights ?? (district < cleanRatios.count ? cleanRatios[district] : 0)
            let isSealed = CitySkylineBuilder.testCityLights.map { $0 >= 1 } ?? (district < sealed.count ? sealed[district] : false)
            let target = Float(CitySkyline.stepLevel(cleanRatio: ratio, sealed: isSealed, step: bulbs[i].step))
            // The level always eases; only the material waits for a change worth showing. (Holding the
            // level back as well left a lamp up to a tenth short of its target: near the end each
            // frame's step is smaller than the threshold, so it was never kept.)
            var level = bulbLevels[i] + (target - bulbLevels[i]) * snap
            if abs(level - target) < 0.002 { level = target }
            bulbLevels[i] = level
            if abs(level - bulbApplied[i]) > 0.005 || (level == target && bulbApplied[i] != target) {
                bulbApplied[i] = level
                bulbs[i].material.emission.intensity = CGFloat(level * 1.6)
                bulbs[i].material.setValue(NSNumber(value: 1 - max(0, min(1, (Float(level) - 0.14) / 0.68))), forKey: "bulbCold")
            }
        }
        sky?.update(glide: glide, cleanRatios: cleanRatios, sealed: sealed)
        earth?.update(glide: glide, snap: snap, cleanRatios: cleanRatios, sealed: sealed)
        for i in moving.indices {
            let state = CitySkyline.motionState(moving[i].motion, timeSec: reducedMotion ? nil : Double(nowSec))
            moving[i].node.simdPosition = moving[i].rest + SIMD3<Float>(Float(state.dx), 0, 0)
            moving[i].node.simdOrientation = simd_quatf(angle: Float(state.angleRad), axis: moving[i].axis)
            guard let own = moving[i].ownLight else { continue }
            let district = moving[i].district
            let districtLevel = district < smoothDialIndex.count ? dials[smoothDialIndex[district]].level : 1
            let glow = min(1, districtLevel * Float(state.glow))
            if abs(glow - moving[i].appliedGlow) > 0.01 {
                moving[i].appliedGlow = glow
                own.setValue(NSNumber(value: glow), forKey: CitySkylineBuilder.lightLevelKey)
            }
        }
    }
}

public enum CitySkylineBuilder {
    fileprivate static let lightLevelKey = "skylineLightLevel"

    /// The panorama leans back, so "turning" a group means turning about this, the plane's normal.
    fileprivate static let planeNormal = SIMD3<Float>(0, Float(sin(CitySkyline.tiltRad)), Float(cos(CitySkyline.tiltRad)))

    private struct Bucket {
        var positions: [Float] = []
        var colors: [Float] = []
    }

    /// Test builds only (`--skyline=flat`): keep the flat drawing even where models exist.
    nonisolated(unsafe) static var testForceFlat = false
    /// Test builds only (`--city-lights=0...1`): every district lit as if this clean (1: sealed).
    nonisolated(unsafe) static var testCityLights: Double?
    /// Test builds only (`--skyline-lean=degrees`): lean the models this far back, to compare looks.
    nonisolated(unsafe) static var testLeanDeg: Double?
    /// Test builds only (`--gum=old`): the back gum without its gradient and blotches, to compare.
    nonisolated(unsafe) static var testOldGum = false
    /// Test builds only (`--sealed=<district>`): play that district's gold seal soon after the stage opens.
    nonisolated(unsafe) static var testSealDistrict: Int?
    /// Test builds only (`--clean=<share>`): the stage opens with this share of its width brushed clean.
    nonisolated(unsafe) static var testCleanShare: Double?
    /// Test builds only (`--smooth=<0-1>`): how smooth Home's and 2-Min Brush's teeth look.
    nonisolated(unsafe) static var testMouthSmoothness: Float?
    /// Test builds only (`--camera-zoom=factor`): the stage camera's distance times this.
    nonisolated(unsafe) static var testCameraZoom: Double?
    /// Test builds only (`--camera-pitch=degrees`): the stage camera looks down at this angle instead.
    nonisolated(unsafe) static var testCameraPitchDeg: Double?
    /// Test builds only (`--camera-at=x,z`): the stage camera holds over this spot.
    nonisolated(unsafe) static var testCameraAt: SIMD2<Double>?

    /// The 3D models for a stage's skyline, or nil when the drawing alone is used: no plan for the
    /// city, the low quality tier, or files that cannot be read. Reads files; not for the render thread.
    static func models(for cartridge: WorldCartridge, tier: QualityTier) -> CityModelLibrary? {
        models(forHost: cartridge.hostId, tier: tier)
    }

    /// The same, for a host city: the stage's skyline and (with `ending`) a city's ending share one gate.
    /// `ending`: only the cities whose ending stands the models (`CitySkylineModels.finaleHosts`).
    static func models(forHost hostId: String, tier: QualityTier, ending: Bool = false) -> CityModelLibrary? {
        guard !testForceFlat, tier != .low,
              let plan = ending ? CitySkylineModels.finalePlan(forHost: hostId) : CitySkylineModels.plan(forHost: hostId)
        else { return nil }
        return CityModelLibrary.load(city: plan.kit)
    }

    /// Builds the skyline for a stage, or nil when its host city has no drawing. With `models`, the
    /// city's 3D models stand in for the drawn buildings and what is left of the drawing moves behind them.
    /// `fine` picks each model's full copy over its light far copy (the top quality tier).
    /// `streetProps` stands the VR edition's 3D lamps (and, with `landmarks`, the city's own piece) at
    /// the drawing's prop anchors in place of its flat roadside pieces.
    static func build(
        cartridge: WorldCartridge, models: CityModelLibrary? = nil, fine: Bool = false,
        streetProps: Bool = false, landmarks: Bool = false
    ) -> CitySkylineNodes? {
        guard let art = CitySkyline.art(forHost: cartridge.hostId) else { return nil }
        let plan: SkylineModelPlan? = models.flatMap { library in
            CitySkylineModels.plan(forHost: cartridge.hostId).flatMap { $0.kit == library.city ? $0 : nil }
        }
        let shift = plan?.backdropShift ?? SIMD3<Double>(0, 0, 0)

        let districts = cartridge.districts
        let districtCount = max(1, districts.count)
        let steps = CitySkyline.lightSteps
        let offsetX = (cartridge.worldWidth - CitySkyline.artWidth) * 0.5
        let districtOf: (Double) -> Int = { drawingX in
            districts.isEmpty ? 0 : CitySkyline.districtIndex(districts: districts, worldX: drawingX + offsetX)
        }

        // The journey's low tier needs only the strip, never a full 3D city kit.
        // Use the drawing's own shift, and keep its sky if the image cannot be decoded.
        let compact = plan == nil && !testForceFlat ? StageSky.compactWidth(for: cartridge.id) : nil
        let sky = plan != nil || compact != nil
            ? CityStageSky.build(cartridge: cartridge, shift: shift, maxPixelSize: compact)
            : nil
        let earth = plan.flatMap { $0.finaleEarthBox == nil ? nil : CityStageEarth.build(districts: districts) }
        let hasPlan = CitySkylineModels.plan(forHost: cartridge.hostId) != nil

        var base = Bucket()
        var skies = Array(repeating: Bucket(), count: districtCount)
        var stepped = Array(repeating: Array(repeating: Bucket(), count: steps), count: districtCount)
        var groupBase = Array(repeating: Bucket(), count: art.motions.count)
        var groupLights = Array(repeating: Bucket(), count: art.motions.count)

        // Each moving group is built round its resting point, so turning or sliding it is one transform.
        let rests: [SIMD3<Double>] = art.motions.enumerated().map { index, motion in
            guard let pivot = CitySkyline.motionPivot(motion) else { return SIMD3<Double>(0, 0, 0) }
            let order = art.skyline.first(where: { $0.group == index + 1 })?.order ?? 0
            return CitySkyline.point(x: pivot.x, y: pivot.y, order: order, worldWidth: cartridge.worldWidth) + shift
        }

        for (index, piece) in art.skyline.enumerated() {
            if let plan, CityDistantRow.makesWay(piece, plan: plan) { continue }
            if sky != nil, StageSky.covers(piece, host: cartridge.hostId) { continue }
            if let plan, earth != nil, StageSky.makesWayForEarth(piece, plan: plan) { continue }
            let down = sky == nil ? 0 : StageSky.lowers(piece, host: cartridge.hostId)
            let place: (Double, Double) -> SIMD3<Double> = { x, y in
                CitySkyline.point(x: x, y: y - down, order: piece.order, worldWidth: cartridge.worldWidth) + shift
            }
            if piece.group > 0, piece.group <= art.motions.count {
                let g = piece.group - 1
                if piece.isLight {
                    add(piece, to: &groupLights[g], origin: rests[g], place: place)
                } else {
                    add(piece, to: &groupBase[g], origin: rests[g], place: place)
                }
            } else if !piece.isLight {
                add(piece, to: &base, origin: nil, place: place)
            } else if piece.topColorHex != nil {
                let district = districtOf(piece.centerX)
                if hasPlan {
                    // The sky's bands lie in one plane (a step between them showed as a dark line), and the
                    // lowest goes on below its foot.
                    let flat: (Double, Double) -> SIMD3<Double> = { x, y in
                        CitySkyline.point(x: x, y: y, order: 0, worldWidth: cartridge.worldWidth) + shift
                    }
                    add(piece, to: &skies[district], origin: nil, place: flat)
                    addSkirt(under: piece, to: &skies[district], place: flat)
                } else {
                    add(piece, to: &skies[district], origin: nil, place: place)
                }
            } else {
                let step = CitySkyline.lightStep(pieceIndex: index)
                add(piece, to: &stepped[districtOf(piece.centerX)][step], origin: nil, place: place)
            }
        }
        // Keep the bonus cities' light-up coral, lanterns and prism locks on every tier.
        let useModels = streetProps && CityStreetProps.landmark(forHost: cartridge.hostId) != nil
        let props = useModels ? StreetPropModels.build(cartridge: cartridge, landmarks: landmarks) : nil
        let anchors = props == nil
            ? CitySkyline.propAnchors(worldWidth: cartridge.worldWidth, worldDepth: cartridge.worldDepth)
            : []
        for (anchorIndex, anchor) in anchors.enumerated() {
            let district = districts.isEmpty ? 0 : CitySkyline.districtIndex(districts: districts, worldX: anchor.x)
            let step = CitySkyline.propStep(anchorIndex: anchorIndex)
            for piece in art.prop {
                let place: (Double, Double) -> SIMD3<Double> = { x, y in
                    CitySkyline.propPoint(
                        x: anchor.mirrored ? -x : x, y: y, order: piece.order, anchorX: anchor.x, anchorZ: anchor.z
                    )
                }
                if piece.isLight {
                    add(piece, to: &stepped[district][step], origin: nil, place: place)
                } else {
                    add(piece, to: &base, origin: nil, place: place)
                }
            }
        }

        let root = SCNNode()
        root.name = "CitySkyline_\(cartridge.hostId)"
        if let sky { root.addChildNode(sky.node) }
        if let earth { root.addChildNode(earth.node) }
        let plain = makeMaterial(lightLevel: nil)
        addNode(base, material: plain, name: "skyline_buildings", to: root)

        var dials: [CitySkylineNodes.LightDial] = []
        var smoothDialIndex: [Int] = []
        func makeDial(district: Int, step: Int) -> SCNMaterial {
            let level = step < 0
                ? Float(CitySkyline.lightLevel(cleanRatio: 0, sealed: false))
                : Float(CitySkyline.stepLevel(cleanRatio: 0, sealed: false, step: step))
            let material = makeMaterial(lightLevel: level)
            dials.append(
                CitySkylineNodes.LightDial(material: material, district: district, step: step, level: level, applied: level)
            )
            return material
        }
        for district in 0..<districtCount {
            smoothDialIndex.append(dials.count)
            addNode(skies[district], material: makeDial(district: district, step: -1), name: "skyline_sky_\(district)", to: root)
            for step in 0..<steps where !stepped[district][step].positions.isEmpty {
                addNode(
                    stepped[district][step],
                    material: makeDial(district: district, step: step),
                    name: "skyline_lights_\(district)_\(step)",
                    to: root
                )
            }
        }

        var moving: [CitySkylineNodes.MovingGroup] = []
        for (index, motion) in art.motions.enumerated() {
            let members = art.skyline.filter { $0.group == index + 1 }
            if members.isEmpty { continue }
            if let plan, plan.replacedGroups.contains(index + 1) { continue }
            // every piece of it made way for the Earth and the painted sky
            if groupBase[index].positions.isEmpty, groupLights[index].positions.isEmpty { continue }
            let district = districtOf(members.reduce(0) { $0 + $1.centerX } / Double(members.count))
            let rest = SIMD3<Float>(Float(rests[index].x), Float(rests[index].y), Float(rests[index].z))
            let node = SCNNode()
            node.name = "skyline_moving_\(index)"
            node.simdPosition = rest
            addNode(groupBase[index], material: plain, name: "moving_buildings", to: node)
            let smooth = dials[smoothDialIndex[district]]
            let ownLight = motion.kind == .blink ? makeMaterial(lightLevel: smooth.level) : nil
            addNode(groupLights[index], material: ownLight ?? smooth.material, name: "moving_lights", to: node)
            root.addChildNode(node)
            moving.append(
                CitySkylineNodes.MovingGroup(
                    motion: motion, node: node, rest: rest, district: district, ownLight: ownLight, appliedGlow: smooth.level,
                    axis: planeNormal
                )
            )
        }

        var modelDials: [CitySkylineNodes.ModelDial] = []
        if let plan, let models {
            var dialOfDistrict: [Int: Int] = [:]
            func material(_ district: Int) -> SCNMaterial {
                if let at = dialOfDistrict[district] { return modelDials[at].material }
                var levels = SIMD4<Float>(repeating: 0)
                for step in 0..<4 { levels[step] = Float(CitySkyline.stepLevel(cleanRatio: 0, sealed: false, step: step)) }
                let made = models.material(windowSteps: levels)
                dialOfDistrict[district] = modelDials.count
                modelDials.append(CitySkylineNodes.ModelDial(material: made, district: district, levels: levels, applied: levels))
                return made
            }
            var standing = Array(repeating: [CityModelLibrary.Instance](), count: districtCount)
            let lean = Float(testLeanDeg ?? plan.leanDeg)
            for placement in plan.placements {
                guard let model = models.kit.models[placement.model] else { continue }
                let usesFull = fine || placement.fullCopyOnly
                let mesh = usesFull ? model.near : model.far
                var world = CitySkylineModels.worldPosition(placement, worldWidth: cartridge.worldWidth)
                // a light copy that stops short of its foot (the bridge's piers) is lowered to touch it
                if !usesFull {
                    world.y -= CitySkylineModels.stageGroundingDrop(lowestShare: Double(mesh.boundsMin.y), size: placement.size)
                }
                let district = districts.isEmpty ? 0 : CitySkyline.districtIndex(districts: districts, worldX: world.x)
                let at = SIMD3<Float>(Float(world.x), Float(world.y), Float(world.z))
                if placement.group > 0, placement.group <= art.motions.count {
                    // A model that moves keeps its own node, built round its foot so it slides or rocks there.
                    let instance = CityModelLibrary.Instance(
                        mesh: mesh,
                        transform: CityModelLibrary.transform(
                            position: .zero, size: Float(placement.size), turnDeg: Float(placement.turnDeg), leanDeg: lean
                        )
                    )
                    guard let geometry = CityModelLibrary.mergedGeometry([instance]) else { continue }
                    geometry.materials = [material(district)]
                    let body = SCNNode(geometry: geometry)
                    body.castsShadow = false
                    let node = SCNNode()
                    node.name = "skyline_model_moving_\(placement.group)"
                    node.simdPosition = at
                    node.addChildNode(body)
                    root.addChildNode(node)
                    moving.append(
                        CitySkylineNodes.MovingGroup(
                            motion: art.motions[placement.group - 1], node: node, rest: at, district: district,
                            ownLight: nil, appliedGlow: 1, axis: SIMD3<Float>(0, 0, 1)
                        )
                    )
                } else {
                    standing[district].append(
                        CityModelLibrary.Instance(
                            mesh: mesh,
                            transform: CityModelLibrary.transform(
                                position: at, size: Float(placement.size), turnDeg: Float(placement.turnDeg), leanDeg: lean
                            )
                        )
                    )
                }
            }
            // The models that never move: one mesh, one draw, per district.
            for district in 0..<districtCount {
                guard let geometry = CityModelLibrary.mergedGeometry(standing[district]) else { continue }
                geometry.materials = [material(district)]
                let node = SCNNode(geometry: geometry)
                node.name = "skyline_models_\(district)"
                node.castsShadow = false
                root.addChildNode(node)
            }
            // the rest of the city, far behind in the haze: one more mesh, lit with the middle district
            let far = CityDistantRow.places(kit: plan.kit).compactMap { place -> CityModelLibrary.Instance? in
                guard let model = models.kit.models[place.building.model] else { return nil }
                let mesh = place.building.full ? model.near : model.far
                let foot = place.y - CitySkylineModels.stageGroundingDrop(lowestShare: Double(mesh.boundsMin.y), size: place.size)
                return CityModelLibrary.Instance(mesh: mesh, transform: CityModelLibrary.transform(
                    position: SIMD3<Float>(Float(place.x), Float(foot), Float(place.z)), size: Float(place.size), turnDeg: Float(place.turnDeg)
                ))
            }
            if let geometry = CityModelLibrary.mergedGeometry(far) {
                let middle = districtCount / 2
                var levels = SIMD4<Float>(repeating: 0)
                for step in 0..<4 { levels[step] = Float(CitySkyline.stepLevel(cleanRatio: 0, sealed: false, step: step)) }
                let horizon = sky == nil ? nil : StageSky.stripHaze[cartridge.hostId]
                let tint = linearRGB(horizon ?? cartridge.palette.skyHorizonHex)
                let look = models.material(windowSteps: levels, haze: SIMD4<Float>(tint, Float(CityDistantRow.haze)))
                modelDials.append(CitySkylineNodes.ModelDial(material: look, district: middle, levels: levels, applied: levels))
                geometry.materials = [look]
                let node = SCNNode(geometry: geometry)
                node.name = "skyline_distant_row"
                node.castsShadow = false
                root.addChildNode(node)
            }
        }
        if let props { root.addChildNode(props.node) }
        return CitySkylineNodes(
            rootNode: root, dials: dials, smoothDialIndex: smoothDialIndex, moving: moving, modelDials: modelDials,
            bulbs: props?.bulbs ?? [], sky: sky, earth: earth
        )
    }

    /// The drawings' colours are sRGB; vertex colours reach the renderer as linear values.
    private static func linear(_ channel: UInt32) -> Float {
        let c = Float(channel) / 255
        return c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)
    }

    private static func linearRGB(_ hex: UInt32) -> SIMD3<Float> {
        SIMD3<Float>(linear((hex >> 16) & 0xFF), linear((hex >> 8) & 0xFF), linear(hex & 0xFF))
    }

    private static func add(
        _ piece: SkylinePiece,
        to bucket: inout Bucket,
        origin: SIMD3<Double>?,
        place: (Double, Double) -> SIMD3<Double>
    ) {
        let foot = linearRGB(piece.colorHex)
        let top = piece.topColorHex.map(linearRGB)
        let span = top == nil ? (minY: 0.0, maxY: 1.0) : CitySkyline.pieceSpanY(piece)
        let spanY = max(1e-6, span.maxY - span.minY)
        let shift = origin ?? SIMD3<Double>(0, 0, 0)
        var i = 0
        while i < piece.triangles.count {
            let p = place(piece.triangles[i], piece.triangles[i + 1]) - shift
            bucket.positions += [Float(p.x), Float(p.y), Float(p.z)]
            if let top {
                // A shaded rectangle runs from its foot colour to its top colour.
                let t = Float((piece.triangles[i + 1] - span.minY) / spanY)
                let c = foot + (top - foot) * t
                bucket.colors += [c.x, c.y, c.z, 1]
            } else {
                bucket.colors += [foot.x, foot.y, foot.z, 1]
            }
            i += 2
        }
    }

    private static func addSkirt(under piece: SkylinePiece, to bucket: inout Bucket, place: (Double, Double) -> SIMD3<Double>) {
        guard CitySkyline.pieceSpanY(piece).minY == 0 else { return }
        var minX = Double.infinity, maxX = -Double.infinity
        for i in stride(from: 0, to: piece.triangles.count, by: 2) {
            minX = min(minX, piece.triangles[i])
            maxX = max(maxX, piece.triangles[i])
        }
        let foot = linearRGB(StageSky.darker(piece.colorHex, 0.08))
        let top = linearRGB(StageSky.darker(piece.colorHex, 0.34))
        let low = -StageSky.skirtDepth
        for (x, y) in [(minX, low), (maxX, low), (maxX, 0), (minX, low), (maxX, 0), (minX, 0)] {
            let p = place(x, y)
            let c = y < 0 ? foot : top
            bucket.positions += [Float(p.x), Float(p.y), Float(p.z)]
            bucket.colors += [c.x, c.y, c.z, 1]
        }
    }

    private static func addNode(_ bucket: Bucket, material: SCNMaterial, name: String, to parent: SCNNode) {
        guard let geometry = makeGeometry(bucket) else { return }
        geometry.materials = [material]
        let node = SCNNode(geometry: geometry)
        node.name = name
        node.castsShadow = false
        parent.addChildNode(node)
    }

    private static func makeGeometry(_ bucket: Bucket) -> SCNGeometry? {
        let count = bucket.positions.count / 3
        guard count >= 3 else { return nil }

        // Every piece lies in the same leaning plane, so they all share one normal: toward the camera.
        var normals: [Float] = []
        normals.reserveCapacity(count * 3)
        for _ in 0..<count { normals += [planeNormal.x, planeNormal.y, planeNormal.z] }
        let indices = (0..<UInt32(count)).map { $0 }

        let posData = bucket.positions.withUnsafeBufferPointer { Data(buffer: $0) }
        let normData = normals.withUnsafeBufferPointer { Data(buffer: $0) }
        let colData = bucket.colors.withUnsafeBufferPointer { Data(buffer: $0) }
        let idxData = indices.withUnsafeBufferPointer { Data(buffer: $0) }

        let posSrc = SCNGeometrySource(
            data: posData, semantic: .vertex, vectorCount: count, usesFloatComponents: true,
            componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12
        )
        let normSrc = SCNGeometrySource(
            data: normData, semantic: .normal, vectorCount: count, usesFloatComponents: true,
            componentsPerVector: 3, bytesPerComponent: 4, dataOffset: 0, dataStride: 12
        )
        let colSrc = SCNGeometrySource(
            data: colData, semantic: .color, vectorCount: count, usesFloatComponents: true,
            componentsPerVector: 4, bytesPerComponent: 4, dataOffset: 0, dataStride: 16
        )
        let element = SCNGeometryElement(
            data: idxData, primitiveType: .triangles, primitiveCount: count / 3, bytesPerIndex: 4
        )
        return SCNGeometry(sources: [posSrc, normSrc, colSrc], elements: [element])
    }

    /// Flat, unlit vertex colours. Light meshes also get a brightness dial the frame loop turns.
    private static func makeMaterial(lightLevel: Float?) -> SCNMaterial {
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = RenderBridge.color(hex: 0xFFFFFF)
        // Constant lighting still adds ambient light times the ambient colour; keep that at zero so
        // the drawing's colours come through exactly.
        material.locksAmbientWithDiffuse = false
        material.ambient.contents = RenderBridge.color(hex: 0x000000)
        material.isDoubleSided = true
        if let lightLevel {
            material.shaderModifiers = [
                .fragment: """
                #pragma arguments
                float \(lightLevelKey);

                #pragma body
                _output.color.rgb *= \(lightLevelKey);
                """
            ]
            material.setValue(NSNumber(value: lightLevel), forKey: lightLevelKey)
        }
        return material
    }
}

/// The painted evening behind a city (see `StageSky` in MouthLifeCore). Web twin: models/stageSky.ts.
final class CityStageSky {
    let node: SCNNode
    private let material: SCNMaterial
    /// Each district's light level as it eases, in district order.
    private var levels: [Float]
    /// The districts from west to east: the order the shader blends them in.
    private let order: [Int]
    private var applied = SIMD4<Float>(repeating: -1)

    private init(node: SCNNode, material: SCNMaterial, order: [Int]) {
        self.node = node
        self.material = material
        self.order = order
        levels = Array(repeating: Float(CitySkyline.lightLevel(cleanRatio: 0, sealed: false)), count: order.count)
        setLevels()
    }

    static func picture(host: String, maxPixelSize: Int? = nil) -> CGImage? {
        guard let url = Bundle.main.url(forResource: host, withExtension: "webp", subdirectory: "AppleModels/sky"),
              let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        if let maxPixelSize {
            return CGImageSourceCreateThumbnailAtIndex(source, 0, [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceThumbnailMaxPixelSize: maxPixelSize
            ] as CFDictionary)
        }
        return CGImageSourceCreateImageAtIndex(source, 0, nil)
    }

    static func build(cartridge: WorldCartridge, shift: SIMD3<Double>, maxPixelSize: Int?) -> CityStageSky? {
        let districts = cartridge.districts
        guard !districts.isEmpty,
              let image = picture(host: cartridge.hostId, maxPixelSize: maxPixelSize) else { return nil }
        let (order, edges) = StageSky.districtsAcross(districts)
        let offsetX = (cartridge.worldWidth - CitySkyline.artWidth) * 0.5
        var positions: [SCNVector3] = []
        var spots: [CGPoint] = []
        for y in [-StageSky.deep, StageSky.above] {
            for x in [-StageSky.beside, cartridge.worldWidth + StageSky.beside] {
                let p = CitySkyline.point(x: x - offsetX, y: y, order: 0, worldWidth: cartridge.worldWidth) + shift
                positions.append(SCNVector3(Float(p.x), Float(p.y), Float(p.z)))
                spots.append(CGPoint(x: x, y: y))
            }
        }
        let indices: [UInt32] = [0, 1, 2, 2, 1, 3]
        let geometry = SCNGeometry(
            sources: [SCNGeometrySource(vertices: positions), SCNGeometrySource(textureCoordinates: spots)],
            elements: [SCNGeometryElement(indices: indices, primitiveType: .triangles)]
        )
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = RenderBridge.color(hex: 0xFFFFFF)
        material.locksAmbientWithDiffuse = false
        material.ambient.contents = RenderBridge.color(hex: 0x000000)
        material.isDoubleSided = true
        material.writesToDepthBuffer = false
        material.shaderModifiers = [.geometry: corner, .surface: surface]
        let strip = SCNMaterialProperty(contents: image)
        strip.wrapS = .mirror
        strip.wrapT = .clamp
        strip.mipFilter = .linear
        material.setValue(strip, forKey: "skyPicture")
        material.setValue(NSValue(scnVector4: SCNVector4(edges.x, edges.y, edges.z, Float(cartridge.worldWidth / 2))), forKey: "skyEdges")
        geometry.materials = [material]
        let node = SCNNode(geometry: geometry)
        node.name = "skyline_painted_sky"
        node.castsShadow = false
        node.renderingOrder = -10
        return CityStageSky(node: node, material: material, order: order)
    }

    /// Eases each district's part toward what its cleaning says, as the drawing's skies do.
    func update(glide: Float, cleanRatios: [Double], sealed: [Bool]) {
        for district in levels.indices {
            let ratio = CitySkylineBuilder.testCityLights ?? (district < cleanRatios.count ? cleanRatios[district] : 0)
            let isSealed = CitySkylineBuilder.testCityLights.map { $0 >= 1 } ?? (district < sealed.count ? sealed[district] : false)
            let target = Float(CitySkyline.lightLevel(cleanRatio: ratio, sealed: isSealed))
            levels[district] += (target - levels[district]) * glide
        }
        setLevels()
    }

    private func setLevels() {
        var gains = SIMD4<Float>(repeating: 0)
        for i in 0..<4 { gains[i] = Float(StageSky.gain(Double(levels[order[min(i, order.count - 1)]]))) }
        guard simd_reduce_max(simd_abs(gains - applied)) > 0.005 else { return }
        applied = gains
        material.setValue(NSValue(scnVector4: SCNVector4(gains.x, gains.y, gains.z, gains.w)), forKey: "skyLevels")
    }

    /// Shader text: `name` is each district's light at world x, `levels` from west to east, blending `blend` units
    /// each side of `edges`.
    static func districtLight(_ name: String, levels: String, edges: String, blend: Double, x: String) -> String {
        zip(["y", "z", "w"], ["x", "y", "z"]).reduce("float \(name) = \(levels).x;") { text, next in
            text + "\n\(name) = mix(\(name), \(levels).\(next.0), "
                + "smoothstep(\(edges).\(next.1) - \(blend), \(edges).\(next.1) + \(blend), \(x)));"
        }
    }

    private static var corner: String {
        """
        #pragma varyings
        float2 skySpot;
        #pragma body
        out.skySpot = _geometry.texcoords[0];
        """
    }

    /// `skySpot`: world x and the drawing's y. The picture's first row is its top; `skyEdges.w` is the stage's middle.
    private static var surface: String {
        """
        #pragma arguments
        texture2d<float> skyPicture;
        float4 skyLevels;
        float4 skyEdges;

        #pragma body
        constexpr sampler skySampler(filter::linear, mip_filter::linear, s_address::mirrored_repeat, t_address::clamp_to_edge);
        float2 spot = in.skySpot;
        float eyeX = scn_frame.inverseViewTransform[3].x;
        float u = 0.5 + (spot.x - skyEdges.w - \(StageSky.follow) * (eyeX - skyEdges.w)) / \(StageSky.wide);
        // three quarters of the strip is sky; the water below is squeezed more the farther down it goes
        float v = spot.y >= 0.0
            ? 0.75 - 0.75 * min(spot.y / \(StageSky.top), 1.0)
            : 0.75 + 0.25 * pow(min(-spot.y / \(StageSky.deep), 1.0), 0.7);
        \(districtLight("level", levels: "skyLevels", edges: "skyEdges", blend: StageSky.blend, x: "spot.x"))
        // above the strip (a tall upright screen) the sky goes on into night
        float night = 1.0 - 0.6 * smoothstep(\(StageSky.top - 0.5), \(StageSky.top + 5), spot.y);
        float3 col = skyPicture.sample(skySampler, float2(u, v)).rgb * level * night;
        // half a level of noise in screen colours, so the dimmed dark parts show no steps
        float noise = fract(sin(dot(_surface.position.xy, float2(1291.98, 7823.3))) * 43758.5453) - 0.5;
        col = pow(max(pow(col, float3(1.0 / 2.2)) + noise / 255.0, float3(0.0)), float3(2.2));
        _surface.diffuse = float4(col, 1.0);
        """
    }
}

/// The real night side of the Earth under Station Aurora's stage: the ending's cap and picture, placed for the
/// stage's camera. Town lights wake district by district as the teeth get clean. Web twin: models/stageEarth.ts.
final class CityStageEarth {
    let node: SCNNode
    /// The ground, then its air.
    private let materials: [SCNMaterial]
    /// The air: how clean the whole stage is.
    private var level: Float = 0
    private var applied: Float = 0
    /// Each district's towns as they ease, in district order; the shader reads them from west to east.
    private var towns: [Float]
    private let order: [Int]
    private var appliedTowns = SIMD4<Float>(repeating: 0)

    private init(node: SCNNode, materials: [SCNMaterial], order: [Int]) {
        self.node = node
        self.materials = materials
        self.order = order
        towns = Array(repeating: 0, count: order.count)
    }

    static func build(districts: [DistrictDef]) -> CityStageEarth? {
        guard let image = FinaleEarth.image(),
              let ground = FinaleEarth.geometry(lift: 0, center: StageSky.earthCenter),
              let air = FinaleEarth.geometry(lift: FinaleEarth.air, center: StageSky.earthCenter) else { return nil }
        func material(_ fragment: String) -> SCNMaterial {
            let m = SCNMaterial()
            m.lightingModel = .constant
            m.diffuse.contents = RenderBridge.color(hex: 0xFFFFFF)
            m.locksAmbientWithDiffuse = false
            m.ambient.contents = RenderBridge.color(hex: 0x000000)
            m.writesToDepthBuffer = false
            m.shaderModifiers = [.geometry: corner, .surface: fragment]
            m.setValue(NSNumber(value: Float(0)), forKey: "stageLevel")
            return m
        }
        let (order, edges) = StageSky.districtsAcross(districts)
        let land = material(groundSurface)
        land.setValue(NSValue(scnVector4: SCNVector4(0, 0, 0, 0)), forKey: "townLevels")
        land.setValue(NSValue(scnVector4: SCNVector4(edges.x, edges.y, edges.z, 0)), forKey: "townEdges")
        let map = SCNMaterialProperty(contents: image)
        map.wrapS = .mirror
        map.wrapT = .mirror
        map.mipFilter = .linear
        map.maxAnisotropy = 8
        land.setValue(map, forKey: "earthPicture")
        let halo = material(airSurface)
        halo.cullMode = .front
        halo.blendMode = .add
        let root = SCNNode()
        root.name = "skyline_stage_earth"
        for (index, (geometry, m)) in [(ground, land), (air, halo)].enumerated() {
            geometry.materials = [m]
            let node = SCNNode(geometry: geometry)
            node.castsShadow = false
            node.renderingOrder = -9 + index
            root.addChildNode(node)
        }
        return CityStageEarth(node: root, materials: [land, halo], order: order)
    }

    /// The towns along a district come on with its steps, as fast as its windows; the air brightens with the whole stage.
    func update(glide: Float, snap: Float, cleanRatios: [Double], sealed: [Bool]) {
        for district in towns.indices {
            let ratio = CitySkylineBuilder.testCityLights ?? (district < cleanRatios.count ? cleanRatios[district] : 0)
            let isSealed = CitySkylineBuilder.testCityLights.map { $0 >= 1 } ?? (district < sealed.count ? sealed[district] : false)
            towns[district] += (Float(StageSky.townLevel(cleanRatio: ratio, sealed: isSealed)) - towns[district]) * snap
        }
        var shown = SIMD4<Float>(repeating: 0)
        for i in 0..<4 where !order.isEmpty { shown[i] = towns[order[min(i, order.count - 1)]] }
        if simd_reduce_max(simd_abs(shown - appliedTowns)) > 0.005 {
            appliedTowns = shown
            materials[0].setValue(NSValue(scnVector4: SCNVector4(shown.x, shown.y, shown.z, shown.w)), forKey: "townLevels")
        }
        var clean = 0.0
        for i in sealed.indices { clean += sealed[i] ? 1 : (i < cleanRatios.count ? cleanRatios[i] : 0) }
        let target = CitySkylineBuilder.testCityLights ?? (sealed.isEmpty ? 0 : clean / Double(sealed.count))
        level += (Float(target) - level) * glide
        guard abs(level - applied) > 0.005 else { return }
        applied = level
        for m in materials { m.setValue(NSNumber(value: level), forKey: "stageLevel") }
    }

    private static var corner: String {
        """
        #pragma varyings
        float3 earthWorld;
        float2 earthUV;
        #pragma body
        out.earthWorld = (scn_node.modelTransform * float4(_geometry.position.xyz, 1.0)).xyz;
        out.earthUV = _geometry.texcoords[0];
        """
    }

    private static var groundSurface: String {
        """
        #pragma arguments
        texture2d<float> earthPicture;
        float stageLevel;
        float4 townLevels;
        float4 townEdges;

        #pragma body
        constexpr sampler earthSampler(filter::linear, mip_filter::linear, address::mirrored_repeat, max_anisotropy(8));
        float3 earthDir = normalize(in.earthWorld - scn_frame.inverseViewTransform[3].xyz);
        \(FinaleEarth.airColour)
        float3 earthUp = normalize(in.earthWorld - float3(\(StageSky.earthCenter.x), \(StageSky.earthCenter.y), \(StageSky.earthCenter.z)));
        float earthEdge = 1.0 - max(0.0, dot(earthUp, -earthDir));
        float3 earthTex = earthPicture.sample(earthSampler, in.earthUV).rgb;
        // a few towns burn from the start; the rest wake, and light the land, with the district they lie along
        float earthTowns = smoothstep(0.02, 0.22, earthTex.r - earthTex.b);
        \(CityStageSky.districtLight("earthLit", levels: "townLevels", edges: "townEdges", blend: StageSky.townBlend, x: "in.earthWorld.x"))
        float3 earthCol = earthTex * (0.6 + 0.45 * earthLit) + earthTex * earthTowns * (0.35 + 1.85 * earthLit);
        earthCol = mix(earthCol, earthAir * (0.3 + 0.3 * stageLevel), pow(earthEdge, 5.0) * 0.8);
        _surface.diffuse = float4(earthCol, 1.0);
        """
    }

    /// The thin line of air above the edge; only above it, since the ground writes no depth here.
    private static var airSurface: String {
        """
        #pragma arguments
        float stageLevel;

        #pragma body
        float3 earthEye = scn_frame.inverseViewTransform[3].xyz;
        float3 earthDir = normalize(in.earthWorld - earthEye);
        \(FinaleEarth.airColour)
        float3 earthTo = float3(\(StageSky.earthCenter.x), \(StageSky.earthCenter.y), \(StageSky.earthCenter.z)) - earthEye;
        float earthHeight = (length(cross(earthDir, earthTo)) - \(FinaleEarth.radius)) / \(FinaleEarth.air);
        float above = smoothstep(-0.06, 0.0, earthHeight);
        float earthGlow = above * exp(-max(0.0, earthHeight) * mix(9.0, 6.0, earthSun)) * (1.0 - smoothstep(0.6, 1.0, earthHeight));
        _surface.diffuse = float4(earthAir * earthGlow * (0.5 + 0.35 * stageLevel), 1.0);
        """
    }
}
