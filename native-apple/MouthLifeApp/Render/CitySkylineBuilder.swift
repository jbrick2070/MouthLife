import Foundation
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
        bulbs: [StreetPropModels.Bulb] = []
    ) {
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
            }
        }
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
            let place: (Double, Double) -> SIMD3<Double> = { x, y in
                CitySkyline.point(x: x, y: y, order: piece.order, worldWidth: cartridge.worldWidth) + shift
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
                add(piece, to: &skies[districtOf(piece.centerX)], origin: nil, place: place)
            } else {
                let step = CitySkyline.lightStep(pieceIndex: index)
                add(piece, to: &stepped[districtOf(piece.centerX)][step], origin: nil, place: place)
            }
        }
        let props = streetProps ? StreetPropModels.build(cartridge: cartridge, landmarks: landmarks) : nil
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
                let tint = linearRGB(cartridge.palette.skyHorizonHex)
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
            bulbs: props?.bulbs ?? []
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
