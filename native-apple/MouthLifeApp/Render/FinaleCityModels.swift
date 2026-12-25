import Foundation
import MouthLifeCore
import SceneKit
import simd

/// A city's ending with the VR edition's 3D models standing along the relief's curve in place of the
/// pushed-out drawing's buildings (docs/apple-models-plan.md, sprint S4). The same files and the same
/// look as the stage's skyline (`CityModelLibrary`); here the walls and windows follow the show's own
/// light: the wave of light that passes along the city, the flash as it passes, the firework wash, the
/// dimming from 14 s on and the haze that lets the stage in front read crisply (`FinaleShaders.relief`
/// does the same for the drawing's pieces). Everything is built before the show clock starts.
enum FinaleCityModels {
    /// A model that moves (the streetcar, the sailboat) on the drawing's own motion.
    struct Mover {
        let motion: SkylineMotion
        let node: SCNNode
        let mirror: SCNNode
        let rest: SIMD3<Float>
        let normal: SIMD3<Float>
        let tangent: SIMD3<Float>
        let material: SCNMaterial
        let twin: SCNMaterial
        let cx: Double
    }

    struct Built {
        /// Everything that stands still: one mesh, one draw.
        let standing: SCNNode?
        /// The same models as light copies (top tier only, hidden to begin with): the show hands over to
        /// them once the camera has left the close views, so the city ending stays under its budget as
        /// the mountain and the portal take over the screen.
        let standingLight: SCNNode?
        /// Switches the nodes above (and the reflection and movers) as the show goes on.
        let showing: Showing
        let standingReflection: SCNNode?
        let standingMaterial: SCNMaterial
        let standingTwin: SCNMaterial
        let movers: [Mover]
        /// What the models draw on screen at once: the models, and their reflection in the water
        /// (`afterHandover`: the models once the light copies have taken over).
        let triangles: (models: Int, reflection: Int, afterHandover: Int)
        /// The city's tallest landmarks again, small, for the mountain's foot during the climb (light
        /// copies, each its foot at its own origin, hidden to begin with; the scene places them), and
        /// their triangles.
        let footLandmarks: [SCNNode]
        let footTriangles: Int
        /// The city the opening flight goes round.
        let tour: Tour?
    }

    /// The opening flight's city (FinaleTour), the same in the water, and their materials.
    struct Tour {
        let city: SCNNode
        let water: SCNNode?
        let materials: [SCNMaterial]
        let triangles: Int
    }

    /// A city's opening flight; nil when the kit lacks one of its landmarks.
    static func tourPlan(worldIndex: Int, library: CityModelLibrary) -> FinaleTour.Plan? {
        guard FinaleTour.cities.indices.contains(worldIndex) else { return nil }
        let city = FinaleTour.cities[worldIndex]
        return city.stops.allSatisfy { library.kit.models[$0.model] != nil } ? FinaleTour.plan(city) : nil
    }

    /// The landmarks of the opening flight in full, and the rest of their city round about.
    private static func buildTour(_ tour: FinaleTour.Plan, plan: SkylineModelPlan, library: CityModelLibrary, haze: NSValue) -> Tour? {
        var land: [CityModelLibrary.Instance] = []
        var water: [CityModelLibrary.Instance] = []
        var triangles = 0
        let fullOnly = Set(plan.placements.filter(\.fullCopyOnly).map(\.model))
        func stand(_ name: String, x: Double, z: Double, size: Double, turnDeg: Double, full: Bool, y: Double) {
            guard let model = library.kit.models[name] else { return }
            func place(_ mesh: ModelMesh) -> CityModelLibrary.Instance {
                let foot = y - CitySkylineModels.finaleFootSink - max(0, Double(mesh.boundsMin.y)) * size
                return CityModelLibrary.Instance(mesh: mesh, transform: CityModelLibrary.transform(
                    position: SIMD3<Float>(Float(x), Float(foot), Float(z)), size: Float(size), turnDeg: Float(turnDeg)
                ))
            }
            let copy = full ? model.near : model.far
            land.append(place(copy))
            // a model whose light copy is broken keeps its full one in the water too
            if !plan.floats { water.append(place(fullOnly.contains(name) ? model.near : model.far)) }
            triangles += copy.triangleCount
        }
        for (i, circle) in tour.circles.enumerated() {
            let stop = tour.city.stops[i]
            stand(stop.model, x: circle.x, z: circle.z, size: stop.size, turnDeg: FinaleTour.stopTurn(tour, i), full: true, y: stop.y)
        }
        for s in tour.city.scenery { stand(s.model, x: s.x, z: s.z, size: s.size, turnDeg: s.turnDeg, full: s.full, y: s.y) }
        func node(_ instances: [CityModelLibrary.Instance], mirror: Bool, name: String) -> SCNNode? {
            guard let geometry = CityModelLibrary.mergedGeometry(instances) else { return nil }
            geometry.materials = [library.finaleMaterial(mirror: mirror, haze: haze, tourLight: tour.light)]
            let node = SCNNode(geometry: geometry)
            node.name = name
            node.castsShadow = false
            return node
        }
        guard let city = node(land, mirror: false, name: "finale_tour") else { return nil }
        let reflection = node(water, mirror: true, name: "finale_tour_reflection")
        return Tour(city: city, water: reflection, materials: [city, reflection].compactMap { $0?.geometry?.firstMaterial }, triangles: triangles)
    }

    // When the models change over (handover to the light copies, the reflection off, the models off) is
    // `CitySkylineModels.finaleHandoverTime` / `finaleReflectionGoneTime` / `finaleGoneTime`, pure and pinned
    // in MouthLifeCore, Reduce Motion included.

    /// Which of the models' nodes are on at a moment of the show: the full copies (or, on the lower
    /// tiers, the only copies) of what stands still, then the light copies from the handover on, the
    /// reflection until the camera lifts off, and nothing from the moment the models are gone.
    /// Everything is built beforehand; this only switches.
    final class Showing {
        private let standing: SCNNode?
        private let light: SCNNode?
        private let upright: [SCNNode]
        private let reflected: [SCNNode]
        private let reflectionAtBurst: Bool
        private let tour: [SCNNode]
        private var phase = -1

        init(standing: SCNNode?, light: SCNNode?, upright: [SCNNode], reflected: [SCNNode], reflectionAtBurst: Bool = false, tour: [SCNNode] = []) {
            self.standing = standing
            self.light = light
            self.upright = upright
            self.reflected = reflected
            self.reflectionAtBurst = reflectionAtBurst
            self.tour = tour
        }

        func update(t: Double, reducedMotion: Bool) {
            let gone = t >= CitySkylineModels.finaleGoneTime(reducedMotion: reducedMotion)
            let handedOver = light != nil && t >= CitySkylineModels.finaleHandoverTime(reducedMotion: reducedMotion)
            let noReflection = t >= CitySkylineModels.finaleReflectionGoneTime(reducedMotion: reducedMotion, atBurst: reflectionAtBurst)
            // behind the camera once the opening flight has handed over to the show
            let flown = t >= FinaleTour.handOver.to
            let next = (gone ? 1 : 0) | (handedOver ? 2 : 0) | (noReflection ? 4 : 0) | (flown ? 8 : 0)
            guard next != phase else { return }
            phase = next
            standing?.isHidden = gone || handedOver
            light?.isHidden = gone || !handedOver
            for node in upright { node.isHidden = gone }
            for node in reflected { node.isHidden = gone || noReflection }
            for node in tour { node.isHidden = flown }
        }
    }

    /// Which copy each tier draws: the full copy of a model (and light copies in the water, where a rippling
    /// dim reflection needs no more). Only the trees along the water stay light below the top tier. The lowest
    /// tier has no models.
    static func usesFullCopies(_ tier: QualityTier) -> Bool { tier != .low && !testLightCopies }

    /// Test builds only (`--finale-copies=light`): every tier stands the light copies, to see the medium
    /// tier's ending on the top tier's screen.
    nonisolated(unsafe) static var testLightCopies = false

    /// Stands the plan's models along the relief. `haze` is the relief's far haze (rgb, weight).
    /// `footCount`: how many small landmarks to make for the mountain's foot, the tallest models first,
    /// each `footHeight` tall (none for a city in orbit, which has no water to stand them on).
    /// `handsOver`: whether the show lasts until the light copies take over (the credits' does not).
    static func build(
        plan: SkylineModelPlan, library: CityModelLibrary, art: CityArt, tier: QualityTier, haze: NSValue,
        footCount: Int = 0, footHeight: Float = 3.2, tour: FinaleTour.Plan? = nil,
        handsOver: Bool = true
    ) -> Built? {
        let full = usesFullCopies(tier)
        var standing: [CityModelLibrary.Instance] = []
        var reflected: [CityModelLibrary.Instance] = []
        var handedOver: [CityModelLibrary.Instance] = []
        var movers: [Mover] = []
        var shown = 0
        var mirrored = 0
        var light = 0
        let lean = Float(plan.leanDeg)

        func make(_ p: SkylineModelPlacement) -> (
            stand: CitySkylineModels.FinaleStand, near: CityModelLibrary.Instance, far: CityModelLibrary.Instance,
            handedOver: CityModelLibrary.Instance, shown: Int
        )? {
            guard let model = library.kit.models[p.model] else { return nil }
            let fullOnly = CitySkylineModels.finaleUsesFullCopyOnly(p)
            let copy = CitySkylineModels.finaleStartsFull(p, fullTier: full) ? model.near : model.far
            // every copy stands where the shown copy's footprint puts it, lowered to touch the water
            // (a light copy of a bridge stops its piers short of its foot)
            func stand(of mesh: ModelMesh) -> CitySkylineModels.FinaleStand {
                CitySkylineModels.finaleStand(
                    p, width: Double(copy.size.x), depth: Double(copy.size.z), height: Double(copy.size.y),
                    lowestShare: Double(mesh.boundsMin.y), plan: plan
                )
            }
            let shownStand = stand(of: copy)
            func instance(_ mesh: ModelMesh) -> CityModelLibrary.Instance {
                let s = stand(of: mesh)
                return CityModelLibrary.Instance(
                    mesh: mesh,
                    transform: CityModelLibrary.transform(
                        position: SIMD3<Float>(Float(s.position.x), Float(s.position.y), Float(s.position.z)),
                        size: Float(s.size), turnDeg: Float(p.turnDeg), leanDeg: lean + Float(s.leanDeg), outerTurnDeg: Float(s.facingDeg)
                    )
                )
            }
            // a model whose light copy is broken (`fullCopyOnly`) never uses it, in the water too; one whose
            // light copy goes lumpy keeps its full copy after the handover
            let lightCopy = fullOnly ? model.near : model.far
            let handed = fullOnly || CitySkylineModels.finaleKeepsFullCopy.contains(p.model) ? model.near : model.far
            return (shownStand, instance(copy), instance(lightCopy), instance(handed), copy.triangleCount)
        }

        var moving: [(placement: SkylineModelPlacement, stand: CitySkylineModels.FinaleStand)] = []
        for p in plan.placements {
            guard let made = make(p) else { continue }
            if p.group > 0, p.group <= art.motions.count {
                moving.append((p, made.stand))
                continue
            }
            standing.append(made.near)
            handedOver.append(made.handedOver)
            shown += made.shown
            light += made.handedOver.mesh.triangleCount
            // a station in orbit has no water to show it in
            if !plan.floats {
                reflected.append(made.far)
                mirrored += made.far.mesh.triangleCount
            }
        }

        // the trees along the waterfront, each turned its own way
        if let road = plan.finaleRoadside, let name = road.model, let model = library.kit.models[name] {
            for (i, spot) in CitySkylineModels.finaleRoadsideSpots().enumerated() {
                func tree(_ mesh: ModelMesh) -> CityModelLibrary.Instance {
                    let foot = -CitySkylineModels.finaleFootSink - max(0, Double(mesh.boundsMin.y)) * road.size
                    let at = Finale3D.skylineWorld(spot.x + road.x * CitySkylineModels.finaleRoadsideScale, foot, 0, back: -spot.row)
                    return CityModelLibrary.Instance(mesh: mesh, transform: CityModelLibrary.transform(
                        position: SIMD3<Float>(Float(at.x), Float(at.y), Float(at.z)), size: Float(road.size), turnDeg: Float((i * 73) % 360)
                    ))
                }
                let copy = full && tier == .ultra ? model.near : model.far
                standing.append(tree(copy))
                handedOver.append(tree(model.far))
                reflected.append(tree(model.far))
                shown += copy.triangleCount
                light += model.far.triangleCount
                mirrored += model.far.triangleCount
            }
        }

        let main = library.finaleMaterial(mirror: false, haze: haze)
        let twin = library.finaleMaterial(mirror: true, haze: haze)
        var standingNode: SCNNode?
        var lightNode: SCNNode?
        var reflectionNode: SCNNode?
        if let geometry = CityModelLibrary.mergedGeometry(standing) {
            geometry.materials = [main]
            let node = SCNNode(geometry: geometry)
            node.name = "finale_models"
            node.castsShadow = false
            standingNode = node
        }
        if full, handsOver, let geometry = CityModelLibrary.mergedGeometry(handedOver) {
            // the light copies (the full ones for the few that need them), standing in the air, for after the handover
            geometry.materials = [main]
            let node = SCNNode(geometry: geometry)
            node.name = "finale_models_light"
            node.castsShadow = false
            node.isHidden = true
            lightNode = node
        }
        if let geometry = CityModelLibrary.mergedGeometry(reflected) {
            geometry.materials = [twin]
            let node = SCNNode(geometry: geometry)
            node.name = "finale_models_reflection"
            node.castsShadow = false
            reflectionNode = node
        }

        for (p, stand) in moving {
            guard let model = library.kit.models[p.model] else { continue }
            let fullOnly = CitySkylineModels.finaleUsesFullCopyOnly(p)
            let copy = CitySkylineModels.finaleStartsFull(p, fullTier: full) ? model.near : model.far
            let at = SIMD3<Float>(Float(stand.position.x), Float(stand.position.y), Float(stand.position.z))
            func body(_ mesh: ModelMesh, material: SCNMaterial) -> SCNNode? {
                let instance = CityModelLibrary.Instance(
                    mesh: mesh,
                    transform: CityModelLibrary.transform(
                        position: .zero, size: Float(stand.size), turnDeg: Float(p.turnDeg), leanDeg: lean + Float(stand.leanDeg),
                        outerTurnDeg: Float(stand.facingDeg)
                    )
                )
                guard let geometry = CityModelLibrary.mergedGeometry([instance]) else { return nil }
                geometry.materials = [material]
                let node = SCNNode(geometry: geometry)
                node.castsShadow = false
                return node
            }
            let material = library.finaleMaterial(mirror: false, haze: haze)
            let moverTwin = library.finaleMaterial(mirror: true, haze: haze)
            let lightCopy = fullOnly ? model.near : model.far
            guard let shownBody = body(copy, material: material) else { continue }
            let reflectedBody = plan.floats ? nil : body(lightCopy, material: moverTwin)
            if !plan.floats && reflectedBody == nil { continue }
            let node = SCNNode()
            node.name = "finale_model_moving_\(p.group)"
            node.simdPosition = at
            node.addChildNode(shownBody)
            let mirror = SCNNode()
            mirror.simdPosition = at
            if let reflectedBody { mirror.addChildNode(reflectedBody) }
            let a = Finale3D.skylineAngle(p.x)
            movers.append(Mover(
                motion: art.motions[p.group - 1], node: node, mirror: mirror, rest: at,
                normal: SIMD3<Float>(Float(sin(a)), 0, Float(cos(a))), tangent: SIMD3<Float>(Float(cos(a)), 0, Float(-sin(a))),
                material: material, twin: moverTwin, cx: p.x
            ))
            shown += copy.triangleCount
            light += copy.triangleCount
            if !plan.floats { mirrored += lightCopy.triangleCount }
        }
        // the landmarks at the foot: the tallest distinct models that stand still, light copies
        var footNodes: [SCNNode] = []
        var footTriangles = 0
        if footCount > 0 && !plan.floats {
            var seen = Set<String>()
            var tallest: [(placement: SkylineModelPlacement, mesh: ModelMesh, height: Float)] = []
            for p in plan.placements where p.group == 0 && !seen.contains(p.model) {
                guard let model = library.kit.models[p.model] else { continue }
                seen.insert(p.model)
                let mesh = CitySkylineModels.finaleUsesFullCopyOnly(p) ? model.near : model.far
                let side = max(mesh.size.x, mesh.size.y, mesh.size.z)
                guard side > 0, mesh.size.y > 0 else { continue }
                // tall and slender first: a tower reads at a small size, a stadium does not
                tallest.append((p, mesh, Float(p.size) * mesh.size.y / side))
            }
            tallest.sort { $0.height > $1.height }
            for (i, pick) in tallest.prefix(footCount).enumerated() {
                let scale = footHeight / pick.mesh.size.y
                let foot = SIMD3<Float>(0, -pick.mesh.boundsMin.y * scale, 0)
                let instance = CityModelLibrary.Instance(
                    mesh: pick.mesh,
                    transform: CityModelLibrary.transform(position: foot, size: scale, turnDeg: Float(pick.placement.turnDeg))
                )
                guard let geometry = CityModelLibrary.mergedGeometry([instance]) else { continue }
                // the standing city's material (fed each frame with it); the fade is the node's opacity
                geometry.materials = [main]
                let node = SCNNode(geometry: geometry)
                node.name = "finale_foot_landmark_\(i)"
                node.castsShadow = false
                node.isHidden = true
                footNodes.append(node)
                footTriangles += pick.mesh.triangleCount
            }
        }
        guard standingNode != nil || !movers.isEmpty else { return nil }
        let flight = tour.flatMap { buildTour($0, plan: plan, library: library, haze: haze) }
        let showing = Showing(
            standing: standingNode, light: lightNode,
            upright: movers.map(\.node), reflected: [reflectionNode].compactMap { $0 } + movers.map(\.mirror),
            reflectionAtBurst: plan.finaleReflectionEndsAtBurst, tour: [flight?.city, flight?.water].compactMap { $0 }
        )
        return Built(
            standing: standingNode, standingLight: lightNode, showing: showing, standingReflection: reflectionNode,
            standingMaterial: main, standingTwin: twin,
            movers: movers, triangles: (shown, mirrored, light), footLandmarks: footNodes, footTriangles: footTriangles, tour: flight
        )
    }
}

// MARK: - The look in the ending

extension CityModelLibrary {
    /// A material for this city's models in its ending. Fed the relief's own values (`showTime`,
    /// `cityLook`, `cityHaze`, `burstA`, `burstB`) each frame, as the drawn relief's materials are. The
    /// reflection twin (`mirror`) is drawn double-sided (the water flips it inside out) and rippled.
    /// `tourLight`: when the lights of the opening flight's city come on (FinaleTour.Plan.light).
    func finaleMaterial(mirror: Bool, haze: NSValue, tourLight: SIMD3<Double>? = nil) -> SCNMaterial {
        let material = SCNMaterial()
        material.lightingModel = .constant
        material.diffuse.contents = RenderBridge.color(hex: 0xFFFFFF)
        material.locksAmbientWithDiffuse = false
        material.ambient.contents = RenderBridge.color(hex: 0x000000)
        material.isDoubleSided = mirror
        if mirror { material.transparencyMode = .singleLayer }
        material.shaderModifiers = mirror
            ? [.geometry: FinaleCityShaders.geometry(mirror: true, tour: tourLight != nil), .surface: FinaleCityShaders.surface, .fragment: FinaleShaders.mirror]
            : [.geometry: FinaleCityShaders.geometry(mirror: false, tour: tourLight != nil), .surface: FinaleCityShaders.surface]
        let zero = NSValue(scnVector4: SCNVector4(0, 0, 0, 0))
        material.setValue(picture, forKey: Self.pictureKey)
        material.setValue(NSValue(scnVector4: SCNVector4(0, 0, -1, 0)), forKey: "showTime")
        material.setValue(NSValue(scnVector4: SCNVector4(0, 1, 0, 0)), forKey: "cityLook")
        material.setValue(haze, forKey: "cityHaze")
        material.setValue(zero, forKey: "burstA")
        material.setValue(zero, forKey: "burstB")
        if let l = tourLight { material.setValue(NSValue(scnVector4: SCNVector4(Float(l.x), Float(l.y), Float(l.z), 0)), forKey: "cityTour") }
        return material
    }
}

private enum FinaleCityShaders {
    /// Per vertex: where the wave of light is (the drawing's x of this spot, from the relief's curve),
    /// the walls' level, the dimming and haze, and the firework wash. The surface shader below reads them.
    /// `tour`: for the opening flight's own city, lit just before the camera comes to each place.
    static func geometry(mirror: Bool, tour: Bool = false) -> String {
        let vary = mirror ? "float4 reliefInfo;\n" : ""
        let ripple = mirror
            ? """
            if (wp.y < 0.0 && uRm < 0.5) {
                float wd = -wp.y;
                float shift = (sin(wd * 2.6 - uT * 1.8 + wp.x * 0.22) * 0.11 + sin(wd * 5.2 + uT * 1.3 - wp.x * 0.35) * 0.045) * smoothstep(0.0, 1.5, wd);
                _geometry.position.x += shift;
                wp.x += shift;
            }
            out.reliefInfo = float4(uT, uRm, 0.0, 0.0);
            """
            : ""
        return """
        #pragma arguments
        float4 showTime;
        float4 cityLook;
        float4 cityHaze;
        float4 burstA;
        float4 burstB;
        \(tour ? "float4 cityTour;" : "")

        #pragma varyings
        float3 cityLocalPos;
        float2 cityUV;
        float4 cityWave;
        float4 cityFx;
        float4 cityHazeMix;
        float3 cityWash;
        \(vary)
        #pragma body
        float uT = showTime.x;
        float uRm = showTime.y;
        float uOverride = showTime.z;
        float3 wp = (scn_node.modelTransform * float4(_geometry.position.xyz, 1.0)).xyz;
        \(ripple)
        // the drawing's x of this spot: the inverse of Finale3D.skylineWorld's curve
        float cx = 32.0 + atan2(wp.x, wp.z + 70.0) * 70.0;
        float pass = uRm > 0.5 ? \(CityFinale.riseEnd + 1) : \(CityFinale.riseEnd) + (clamp(cx, -3.0, 67.0) + 3.0) / 70.0 * \(CityFinale.waveEnd - CityFinale.riseEnd);
        \(tour ? "pass = uRm > 0.5 ? -1000.0 : cityTour.x * wp.x + cityTour.y * wp.z + cityTour.z;" : "")
        float age = uT - pass;
        float night = 0.34;
        float ramp = 0.7 * (uRm > 0.5 ? 3.0 : 1.0);
        float s = clamp(age / ramp, 0.0, 1.0);
        s = s * s * (3.0 - 2.0 * s);
        float level = age <= 0.0 ? night : night + (1.0 - night) * s;
        float d = clamp(uT - 14.0, 0.0, 1.0);
        float dim = 1.0 - 0.35 * d * d * (3.0 - 2.0 * d);
        level *= dim;
        if (uOverride >= 0.0) { level = uOverride; }
        // soft coloured wash from bursting firework shells
        float hCatch = 0.45 + 0.55 * clamp(abs(wp.y) / 5.5, 0.0, 1.0);
        float dA = (cx - burstA.w) / 15.0;
        float dB = (cx - burstB.w) / 15.0;
        float3 burstWash = burstA.rgb * exp(-dA * dA) + burstB.rgb * exp(-dB * dB);
        // atmospheric twilight haze, and the stage in front taking the focus from 14 s
        float camDist = length((scn_node.modelViewTransform * float4(_geometry.position.xyz, 1.0)).xyz);
        float distHaze = smoothstep(34.0, 96.0, camDist) * 0.24;
        float sf = clamp((uT - 14.0) / 1.4, 0.0, 1.0);
        float stageFocus = uOverride >= 0.0 ? 0.0 : sf * sf * (3.0 - 2.0 * sf);
        float lowMist = 1.0 - clamp(abs(wp.y) / 7.0, 0.0, 1.0);
        float hazeAmt = clamp((distHaze + stageFocus * (0.34 + 0.14 * lowMist)) * cityHaze.w, 0.0, 0.58);
        float hazeLit = uOverride >= 0.0 ? uOverride * uOverride : (0.25 + 0.75 * smoothstep(2.5, 7.5, uT));
        out.cityLocalPos = _geometry.position.xyz;
        out.cityUV = _geometry.texcoords[0];
        out.cityWave = float4(age, dim, level, uRm);
        out.cityFx = float4(uOverride, cityLook.y, 0.0, 0.0);
        out.cityHazeMix = float4(cityHaze.rgb * hazeLit, hazeAmt);
        out.cityWash = burstWash * hCatch;
        """
    }

    /// The stage's own look (sky and sun on the walls, lamplight in the windows, signs in their own
    /// colour, a gloss and a cool edge), with the walls following the show's level and each window
    /// coming on a moment after the wave reaches it, as the stage's windows switch on one by one.
    static let surface = """
    #pragma arguments
    texture2d<float> cityPicture;

    #pragma body
    \(CityModelLibrary.lookSample)
    // each window comes on up to half a second after the wave passes it
    float cityWindowAge = in.cityWave.x - cityOwn * 0.5;
    float cityRamp = 0.18 * (in.cityWave.w > 0.5 ? 3.0 : 1.0);
    float cityWs = clamp(cityWindowAge / cityRamp, 0.0, 1.0);
    cityWs = cityWs * cityWs * (3.0 - 2.0 * cityWs);
    float cityWindowLevel = (cityWindowAge <= 0.0 ? 0.06 : 0.06 + 0.94 * cityWs) * in.cityWave.y;
    if (in.cityFx.x >= 0.0) { cityWindowLevel = in.cityFx.x; }
    float cityOn = clamp((cityWindowLevel - 0.14) / 0.68, 0.0, 1.12) * in.cityFx.y;
    \(CityModelLibrary.lookShine)
    // the walls, in the level the wave has brought them to (the drawing's levels were made for screen
    // colours; in linear light their squares match)
    float cityWall = in.cityWave.z * in.cityWave.z;
    cityCol *= cityWall * 0.75;
    // An unlit window is dark glass, not a painted square.
    cityCol = mix(cityCol, cityCol * 0.55, cityGlow * (1.0 - min(1.0, cityOn)));
    cityCol = mix(cityCol, cityShine, cityGlow * min(1.0, cityOn));
    cityCol += cityShine * cityGlow * max(0.0, cityOn - 1.0);
    // a flash as the wave passes a window
    float cityFlash = (cityWindowAge > 0.0 && in.cityWave.w < 0.5) ? 0.75 * exp(-cityWindowAge / 0.16) : 0.0;
    cityCol += (float3(1.0) - min(cityCol, float3(1.0))) * cityFlash * cityGlow;

    \(CityModelLibrary.lookGloss(strength: "cityWall"))

    // firework wash, then the far haze
    cityCol += in.cityWash * mix(0.44, 0.14, cityGlow) * (0.35 + 0.65 * cityTex.rgb);
    cityCol = mix(cityCol, in.cityHazeMix.rgb, in.cityHazeMix.a * mix(1.0, 0.62, cityGlow));

    _surface.diffuse = float4(cityCol, 1.0);
    _surface.emission = float4(0.0);
    _surface.specular = float4(0.0);
    """
}
